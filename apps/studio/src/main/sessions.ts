/** Session list and transcripts, joining the files each AI writes with the terminals open here. */
import { open } from 'node:fs/promises';
import type { Message, Project, Session, SessionState, TermInfo } from '../shared/contract';
import { same } from './paths';
import type { FileRecord } from './usage/record';
import { promptText, toolDetail } from './usage/parse';
import { projectOf } from './usage/summary';

/** The tools animate while they work, so silence means they stopped. */
const QUIET_MS = 1800;
const ELSEWHERE_MS = 90_000;
/** The file can carry a time slightly before the start of the terminal. */
const CLOCK_MS = 2000;
const textOf = (v: unknown): string => (typeof v === 'string' ? v : '');
const TAIL = 1024 * 1024;
const MAX_TAIL = 96 * TAIL;
/** How much of each file was enough the last time, so an open conversation is read once per change. */
const enough = new Map<string, number>();

export function stateOf(
  r: Pick<FileRecord, 'open' | 'end' | 'mtime'> | null,
  term: TermInfo | null,
  quietMs: number,
  now: number,
): SessionState {
  if (term?.alive) {
    if (quietMs < QUIET_MS) return 'working';
    return r && Object.keys(r.open).length ? 'waiting' : 'ready';
  }
  return r && now - r.mtime < ELSEWHERE_MS ? 'elsewhere' : 'paused';
}

/** Codex picks its own session id. Its file appears after the start, in the same folder: that joins them. */
export function findLinks(records: FileRecord[], terms: TermInfo[]): { term: string; session: string }[] {
  const taken = new Set(terms.map((t) => t.sessionId));
  return terms
    .filter((t) => t.alive && t.ai === 'codex' && !t.sessionId)
    .sort((a, b) => a.startedAt - b.startedAt)
    .flatMap((t) => {
      const session = records
        .filter((r) => r.ai === t.ai && !r.parent && !taken.has(r.id) && r.start >= t.startedAt - CLOCK_MS)
        .filter((r) => r.cwd !== null && same(r.cwd, t.cwd))
        .sort((a, b) => a.start - b.start)[0]?.id;
      if (!session) return [];
      taken.add(session);
      return [{ term: t.id, session }];
    });
}

export function buildSessions(
  records: FileRecord[],
  terms: TermInfo[],
  projects: Project[],
  quiet: (termId: string) => number,
  now = Date.now(),
): Session[] {
  const byId = new Map(terms.filter((t) => t.sessionId && t.alive).map((t) => [t.sessionId, t]));
  const out: Session[] = [];
  const known = new Set<string>();
  const extraOut = new Map<string, number>();
  for (const r of records) if (r.parent) extraOut.set(r.parent, (extraOut.get(r.parent) ?? 0) + outputOf(r));
  for (const r of records) {
    if (r.parent || (!r.prompts.length && !byId.has(r.id))) continue;
    const term = byId.get(r.id) ?? null;
    known.add(r.id);
    const state = stateOf(r, term, term ? quiet(term.id) : 0, now);
    out.push({
      id: r.id,
      ai: r.ai,
      title: r.title ?? r.prompts[0]?.[1].slice(0, 80) ?? term?.title ?? '',
      cwd: r.cwd ?? term?.cwd ?? '',
      projectId: term?.projectId ?? projectOf(r.cwd, projects)?.id ?? null,
      branch: r.branch,
      model: r.model,
      startedAt: r.start,
      updatedAt: Math.max(r.end, r.prompts.at(-1)?.[0] ?? 0),
      prompts: r.prompts.length,
      outputTokens: outputOf(r) + (extraOut.get(r.id) ?? 0),
      contextTokens: r.context,
      cost: r.cost,
      pulls: r.pulls,
      state,
      termId: term?.id ?? null,
      pending: state === 'waiting' ? (Object.values(r.open).at(-1) ?? null) : null,
    });
  }
  for (const t of terms) {
    if (!t.ai || !t.alive || (t.sessionId && known.has(t.sessionId))) continue;
    out.push({
      id: t.sessionId ?? `term:${t.id}`,
      ai: t.ai,
      title: t.title,
      cwd: t.cwd,
      projectId: t.projectId,
      branch: null,
      model: null,
      startedAt: t.startedAt,
      updatedAt: t.startedAt,
      prompts: 0,
      outputTokens: 0,
      contextTokens: 0,
      cost: null,
      pulls: [],
      state: stateOf(null, t, quiet(t.id), now),
      termId: t.id,
      pending: null,
    });
  }
  return out.sort((a, b) => b.updatedAt - a.updatedAt);
}
const outputOf = (r: FileRecord) =>
  Object.values(r.days).reduce((n, m) => n + Object.values(m).reduce((k, t) => k + t[0], 0), 0);

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj | null =>
  v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : null;

function resultText(content: unknown): string {
  if (typeof content === 'string') return content;
  if (Array.isArray(content))
    return content.map((b) => (typeof obj(b)?.text === 'string' ? String(obj(b)?.text) : '')).join('\n');
  return '';
}
function editLines(input: Obj | null): string[] {
  if (!input) return [];
  const edits = Array.isArray(input.edits) ? input.edits.map(obj) : [input];
  const out: string[] = [];
  for (const e of edits) {
    if (typeof e?.old_string === 'string' && e.old_string)
      out.push(...e.old_string.split('\n').map((l) => `-${l}`));
    if (typeof e?.new_string === 'string' && e.new_string)
      out.push(...e.new_string.split('\n').map((l) => `+${l}`));
  }
  return out.slice(0, 80);
}

/** Messages of a transcript, from raw lines. */
export function toMessages(ai: string, lines: string[]): Message[] {
  const out: Message[] = [];
  const calls = new Map<string, Extract<Message, { kind: 'tool' }>>();
  const finish = (id: unknown, text: string, error: boolean) => {
    const c = calls.get(String(id));
    if (c) Object.assign(c, { output: text.trim().slice(0, 4000), error });
  };
  const call = (id: unknown, name: string, input: unknown, at: number) => {
    const m: Extract<Message, { kind: 'tool' }> = {
      kind: 'tool',
      name,
      detail: toolDetail(name, input).slice(0, 2000),
      diff: editLines(obj(input)),
      output: '',
      error: false,
      at,
    };
    calls.set(String(id), m);
    out.push(m);
  };
  for (const line of lines) {
    if (line.includes('"type":"api-request')) continue;
    let d: Obj;
    try {
      d = JSON.parse(line) as Obj;
    } catch {
      continue;
    }
    if (!obj(d)) continue;
    const at = Date.parse(String(d.timestamp)) || 0;
    if (ai === 'codex') {
      const p = obj(d.payload);
      if (d.type === 'event_msg' && p?.type === 'user_message') {
        const t = promptText(p.message);
        if (t) out.push({ kind: 'user', text: t, at });
      } else if (d.type === 'event_msg' && p?.type === 'agent_message')
        out.push({ kind: 'ai', text: textOf(p.message), at });
      else if (
        d.type === 'response_item' &&
        (p?.type === 'function_call' || p?.type === 'custom_tool_call')
      ) {
        let input: unknown = p.arguments ?? p.input;
        try {
          input = JSON.parse(String(input));
        } catch {
          /* plain text */
        }
        call(p.call_id, textOf(p.name) || 'shell', input, at);
      } else if (d.type === 'response_item' && /_output$/.test(String(p?.type)))
        finish(p?.call_id, resultText(p?.output), false);
      continue;
    }
    if (d.isSidechain || d.isMeta || d.isCompactSummary) continue;
    const content = obj(d.message)?.content;
    if (d.type === 'user') {
      if (Array.isArray(content))
        for (const b of content)
          if (obj(b)?.type === 'tool_result')
            finish(obj(b)?.tool_use_id, resultText(obj(b)?.content), obj(b)?.is_error === true);
      const t = promptText(content);
      if (t) out.push({ kind: 'user', text: t, at });
    } else if (d.type === 'assistant' && Array.isArray(content))
      for (const b of content) {
        const o = obj(b);
        if (o?.type === 'text' && typeof o.text === 'string' && o.text.trim())
          out.push({ kind: 'ai', text: o.text, at });
        else if (o?.type === 'tool_use') call(o.id, String(o.name), o.input, at);
      }
  }
  return out;
}

/** Reads the end of the transcript: enough for the latest messages without loading huge files. */
export async function readTranscript(r: FileRecord, limit: number): Promise<Message[]> {
  const fh = await open(r.file, 'r');
  try {
    const { size } = await fh.stat();
    const key = `${limit} ${r.file}`;
    let len = Math.min(enough.get(key) ?? TAIL, size);
    for (;;) {
      const buf = Buffer.alloc(len);
      await fh.read(buf, 0, len, size - len);
      const lines = buf.toString('utf8').split('\n');
      if (len < size) lines.shift();
      const all = toMessages(r.ai, lines);
      if (all.length >= limit || len === size || len >= MAX_TAIL) {
        enough.set(key, len);
        return all.slice(-limit);
      }
      len = Math.min(len * 4, size);
    }
  } finally {
    await fh.close();
  }
}
