/** Line parsers for the session files of Claude Code and Codex. Unknown lines are ignored: the formats are not public. */
import { dayOf, type FileRecord, type Tokens } from './record';

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj | null =>
  v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : null;
const str = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const EXCERPT = 240;

const BLOCK = /<(system-reminder|ide_[a-z_]+|local-command-[a-z]+|task-notification)>/g;
/** One pass, also when thousands of blocks never close. */
function withoutBlocks(t: string): string {
  const open = new Set<string>();
  let out = '';
  let from = 0;
  for (const m of t.matchAll(BLOCK)) {
    const close = `</${m[1]}>`;
    if (m.index < from || open.has(close)) continue;
    const end = t.indexOf(close, m.index);
    if (end < 0) open.add(close);
    else {
      out += t.slice(from, m.index);
      from = end + close.length;
    }
  }
  return out + t.slice(from);
}
/** Text a person typed, without the blocks the tools add around it. */
export function promptText(content: unknown): string | null {
  let t = '';
  if (typeof content === 'string') t = content;
  else if (Array.isArray(content)) {
    for (const b of content) {
      const o = obj(b);
      if (o?.type === 'tool_result') return null;
      if ((o?.type === 'text' || o?.type === 'input_text') && typeof o.text === 'string') t += `${o.text}\n`;
    }
  }
  t = withoutBlocks(t).trim();
  if (
    !t ||
    /^(<|\[SYSTEM NOTIFICATION|\[Request interrupted|Caveat: The messages below|# AGENTS\.md instructions)/.test(
      t,
    )
  )
    return null;
  return t;
}

/** One readable line that says what a tool call does. */
export function toolDetail(name: string, input: unknown): string {
  const i = obj(input);
  if (!i) return typeof input === 'string' ? input : '';
  const v =
    i.command ??
    i.file_path ??
    i.path ??
    i.notebook_path ??
    i.pattern ??
    i.query ??
    i.url ??
    i.skill ??
    i.description ??
    i.cmd;
  if (typeof v === 'string') return v;
  if (Array.isArray(v)) return v.join(' ');
  const q = Array.isArray(i.questions) ? obj(i.questions[0]) : null;
  return str(q?.question) ?? '';
}

function addTokens(r: FileRecord, day: string, model: string, t: Tokens): void {
  const models = (r.days[day] ??= {});
  const cur = (models[model] ??= [0, 0, 0, 0, 0]);
  t.forEach((n, i) => (cur[i] = (cur[i] ?? 0) + n));
}
function addTool(r: FileRecord, day: string, name: string): void {
  const tools = (r.tools[day] ??= {});
  tools[name] = (tools[name] ?? 0) + 1;
}
function seen(r: FileRecord, at: number): void {
  if (!at) return;
  if (!r.start || at < r.start) r.start = at;
  if (at > r.end) r.end = at;
}
function addPrompt(r: FileRecord, at: number, text: string): void {
  r.prompts.push([at, text.replace(/\s+/g, ' ').slice(0, EXCERPT)]);
}

export function claudeLine(r: FileRecord, line: string): void {
  // Request dumps are most of the bytes and hold nothing we need.
  if (line.includes('"type":"api-request')) return;
  let d: Obj;
  try {
    d = JSON.parse(line) as Obj;
  } catch {
    return;
  }
  if (!obj(d)) return;
  const at = Date.parse(str(d.timestamp) ?? '') || 0;
  switch (d.type) {
    case 'ai-title':
      r.title = str(d.aiTitle) ?? r.title;
      return;
    case 'custom-title':
      r.title = str(d.customTitle) ?? r.title;
      return;
    case 'pr-link': {
      const url = str(d.prUrl);
      if (url && !r.pulls.includes(url)) r.pulls.push(url);
      return;
    }
    case 'cost-state':
      r.cost = Math.max(r.cost ?? 0, num(d.totalCostUSD));
      return;
    case 'user': {
      seen(r, at);
      r.cwd ??= str(d.cwd);
      r.branch = str(d.gitBranch) ?? r.branch;
      const content = obj(d.message)?.content;
      if (Array.isArray(content))
        for (const b of content)
          if (obj(b)?.type === 'tool_result') delete r.open[String(obj(b)?.tool_use_id)];
      if (d.isMeta || d.isSidechain || d.isCompactSummary || r.parent) return;
      const text = promptText(content);
      if (text) {
        r.open = {};
        addPrompt(r, at, text);
      }
      return;
    }
    case 'assistant': {
      seen(r, at);
      r.cwd ??= str(d.cwd);
      const m = obj(d.message);
      const model = str(m?.model);
      if (!m || !model || model === '<synthetic>') return;
      const u = obj(m.usage);
      const day = dayOf(at || Date.now());
      if (u) {
        const t: Tokens = [
          num(u.output_tokens),
          num(u.input_tokens),
          num(u.cache_read_input_tokens),
          num(u.cache_creation_input_tokens),
          1,
        ];
        const id = str(m.id) ?? String(d.uuid);
        const last = r.lastMessage;
        // One reply spans several lines that repeat its usage: count only what grew.
        if (last && last[0] === id) {
          addTokens(r, day, model, t.map((n, i) => Math.max(0, n - (last[1][i] ?? 0))) as Tokens);
          r.lastMessage = [id, t.map((n, i) => Math.max(n, last[1][i] ?? 0)) as Tokens];
        } else {
          addTokens(r, day, model, t);
          r.lastMessage = [id, t];
        }
        if (!d.isSidechain) {
          r.context = t[1] + t[2] + t[3];
          r.model = model;
        }
      }
      if (Array.isArray(m.content))
        for (const b of m.content) {
          const o = obj(b);
          if (o?.type !== 'tool_use') continue;
          const name = str(o.name) ?? '?';
          addTool(r, day, name);
          r.open[String(o.id)] = `${name}: ${toolDetail(name, o.input)}`.slice(0, 2000);
        }
    }
  }
}

export function codexLine(r: FileRecord, line: string): void {
  let d: Obj;
  try {
    d = JSON.parse(line) as Obj;
  } catch {
    return;
  }
  if (!obj(d)) return;
  const p = obj(d.payload);
  if (!p) return;
  const at = Date.parse(str(d.timestamp) ?? '') || 0;
  seen(r, at);
  const day = dayOf(at || Date.now());
  if (d.type === 'session_meta') {
    r.id = str(p.id) ?? r.id;
    r.cwd = str(p.cwd) ?? r.cwd;
    r.branch = str(obj(p.git)?.branch) ?? r.branch;
  } else if (d.type === 'turn_context') {
    r.model = str(p.model) ?? r.model;
    r.cwd ??= str(p.cwd);
  } else if (d.type === 'event_msg' && p.type === 'user_message') {
    const text = promptText(p.message);
    if (text) addPrompt(r, at, text);
  } else if (d.type === 'event_msg' && p.type === 'token_count') {
    const info = obj(p.info);
    const total = obj(info?.total_token_usage);
    if (!total) return;
    const now: [number, number, number] = [
      num(total.output_tokens),
      num(total.input_tokens),
      num(total.cached_input_tokens),
    ];
    const old = r.total ?? [0, 0, 0];
    const cached = Math.max(0, now[2] - old[2]);
    addTokens(r, day, r.model ?? 'codex', [
      Math.max(0, now[0] - old[0]),
      Math.max(0, now[1] - old[1] - cached),
      cached,
      0,
      now[0] > old[0] ? 1 : 0,
    ]);
    r.total = now;
    r.context = num(obj(info?.last_token_usage)?.input_tokens) || r.context;
  } else if (d.type === 'response_item') {
    if (p.type === 'function_call' || p.type === 'custom_tool_call' || p.type === 'local_shell_call') {
      const name = str(p.name) ?? 'shell';
      addTool(r, day, name);
      let input: unknown = p.arguments ?? p.input ?? p.action;
      if (typeof input === 'string') {
        try {
          input = JSON.parse(input);
        } catch {
          /* plain text input */
        }
      }
      r.open[String(p.call_id)] = `${name}: ${toolDetail(name, input)}`.slice(0, 2000);
    } else if (p.type === 'function_call_output' || p.type === 'custom_tool_call_output')
      delete r.open[String(p.call_id)];
  }
}
