/** Recommendations: plain rules over local data. Each one names its evidence and has one action. */
import type { Advice, GitStatus, KitItem, Project, Session } from '../shared/contract';
import type { FileRecord } from './usage/record';

const DAY = 86_400_000;
const REPEAT_MIN = 3;
const LONG_LINES = 300;
const HEAVY_CONTEXT = 150_000;

const words = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** Prompts sent in several sessions with the same words: good candidates for a skill. */
export function repeatedPrompts(
  records: FileRecord[],
  since: number,
): { text: string; times: number; sessions: number }[] {
  const groups = new Map<string, { text: string; times: number; sessions: Set<string> }>();
  for (const r of records)
    for (const [at, text] of r.prompts) {
      if (at < since) continue;
      const key = words(text).slice(0, 90);
      // Short replies such as "yes, go ahead" are conversation, not a procedure.
      if (key.split(' ').length < 6) continue;
      const g = groups.get(key) ?? { text, times: 0, sessions: new Set<string>() };
      g.times++;
      g.sessions.add(r.id);
      groups.set(key, g);
    }
  return [...groups.values()]
    .filter((g) => g.sessions.size >= REPEAT_MIN)
    .map((g) => ({ ...g, sessions: g.sessions.size }))
    .sort((a, b) => b.times - a.times);
}

interface AdviceInput {
  projects: Project[];
  sessions: Session[];
  records: FileRecord[];
  folders: {
    projectId: string;
    path: string;
    name: string;
    exists: boolean;
    git: GitStatus;
    kit: Pick<KitItem, 'type' | 'name' | 'path' | 'relative' | 'lines' | 'issue'>[];
  }[];
  sharedSkills: string[];
  dismissed: string[];
  now?: number;
}
export function buildAdvice(i: AdviceInput): Advice[] {
  const now = i.now ?? Date.now();
  const out: Advice[] = [];
  const add = (
    kind: Advice['kind'],
    key: string,
    projectId: string | null,
    values: Advice['values'],
    target: string | null,
  ) => out.push({ id: `${kind}:${key}`, kind, projectId, values, target });

  for (const s of i.sessions)
    if (s.state === 'waiting') add('waiting', s.id, s.projectId, { title: s.title }, s.id);
  for (const f of i.folders)
    if (!f.exists) add('missingFolder', f.path, f.projectId, { folder: f.name }, f.path);
  for (const p of repeatedPrompts(i.records, now - 60 * DAY).slice(0, 3))
    add(
      'repeatedPrompt',
      words(p.text).slice(0, 90),
      null,
      { text: p.text.slice(0, 90), sessions: p.sessions },
      p.text,
    );

  const holders = new Map<string, typeof i.folders>();
  for (const f of i.folders)
    for (const k of f.kit)
      if (k.type === 'skill') holders.set(k.name, [...(holders.get(k.name) ?? []).filter((x) => x !== f), f]);
  for (const [name, at] of holders)
    if (at.length > 1 && !i.sharedSkills.includes(name))
      add(
        'duplicateSkill',
        name,
        null,
        { name, count: at.length },
        at[0]?.kit.find((k) => k.type === 'skill' && k.name === name)?.path ?? null,
      );

  for (const f of i.folders) {
    if (!f.exists) continue;
    const recent = i.sessions.filter(
      (s) =>
        s.projectId === f.projectId &&
        s.updatedAt > now - 30 * DAY &&
        s.cwd.toLowerCase().startsWith(f.path.toLowerCase()),
    ).length;
    const docs = f.kit.filter((k) => k.type === 'instructions');
    if (!docs.length && recent >= 2)
      add('noInstructions', f.path, f.projectId, { folder: f.name, sessions: recent }, f.path);
    const skipped = docs.find((k) => k.issue === 'skipped' && k.relative === 'AGENTS.md');
    if (skipped) add('agentsSkipped', f.path, f.projectId, { folder: f.name }, f.path);
    for (const k of docs)
      if (k.lines > LONG_LINES)
        add(
          'longInstructions',
          k.path,
          f.projectId,
          { file: k.relative, folder: f.name, lines: k.lines },
          k.path,
        );
    const changed = new Set(f.git.changes.map((c) => c.file)).size;
    if (changed >= 15) add('uncommitted', f.path, f.projectId, { folder: f.name, count: changed }, f.path);
    if (f.git.ahead >= 1)
      add(
        'unpushed',
        f.path,
        f.projectId,
        { folder: f.name, branch: f.git.branch ?? '', count: f.git.ahead },
        f.path,
      );
  }
  for (const s of i.sessions)
    if (s.contextTokens > HEAVY_CONTEXT && s.updatedAt > now - 3 * DAY)
      add('heavySession', s.id, s.projectId, { title: s.title, tokens: s.contextTokens }, s.id);

  const order: Advice['kind'][] = [
    'waiting',
    'missingFolder',
    'repeatedPrompt',
    'agentsSkipped',
    'duplicateSkill',
    'noInstructions',
    'uncommitted',
    'unpushed',
    'heavySession',
    'longInstructions',
  ];
  const hidden = new Set(i.dismissed);
  return out.filter((a) => !hidden.has(a.id)).sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
}
