/** Turns session records into the numbers of the usage dashboard. */
import type { AiId, Project, Usage } from '../../shared/contract';
import { isInside } from '../paths';
import { dayOf, type FileRecord } from './record';

/** Sessions repeat a few folders thousands of times, so each list of projects keeps its answers. */
const owners = new WeakMap<Project[], Map<string, Project | null>>();
/** The project whose folder is the closest parent of `cwd`. */
export function projectOf(cwd: string | null, projects: Project[]): Project | null {
  if (!cwd) return null;
  const known = owners.get(projects) ?? new Map<string, Project | null>();
  owners.set(projects, known);
  const had = known.get(cwd);
  if (had !== undefined) return had;
  const owner = closest(cwd, projects);
  known.set(cwd, owner);
  return owner;
}
function closest(cwd: string, projects: Project[]): Project | null {
  let best: Project | null = null;
  let len = -1;
  for (const p of projects)
    for (const f of p.folders)
      if (f.length > len && isInside(f, cwd)) {
        best = p;
        len = f.length;
      }
  return best;
}

function lastDays(n: number, now = Date.now()): string[] {
  const d = new Date(now);
  return Array.from({ length: n }, (_, i) =>
    dayOf(new Date(d.getFullYear(), d.getMonth(), d.getDate() - (n - 1 - i), 12).getTime()),
  );
}

export function summarize(
  all: FileRecord[],
  projects: Project[],
  o: { days: number; projectId?: string | null | undefined; now?: number },
): Usage {
  const now = o.now ?? Date.now();
  const range = lastDays(o.days, now);
  const from = range[0] as string;
  const prevFrom = lastDays(o.days * 2, now)[0] as string;
  const cwds = new Map(all.filter((r) => !r.parent).map((r) => [r.id, r.cwd]));
  const ownerOf = (r: FileRecord) => projectOf((r.parent && cwds.get(r.parent)) || r.cwd, projects);
  const days = new Map<string, { day: string; byModel: Record<string, number>; prompts: number }>(
    range.map((day) => [day, { day, byModel: {}, prompts: 0 }]),
  );
  const models = new Map<string, { name: string; output: number; replies: number }>();
  const perProject = new Map<
    string | null,
    {
      id: string | null;
      name: string;
      sessions: Set<string>;
      prompts: number;
      output: number;
      byDay: number[];
    }
  >();
  const tools = new Map<string, number>();
  const ais = new Map<AiId, Set<string>>();
  const pulls = new Set<string>();
  const sessions = new Set<string>();
  const prevSessions = new Set<string>();
  const hours = Array.from({ length: 7 }, () => Array<number>(24).fill(0));
  const t: Usage['totals'] = {
    sessions: 0,
    prompts: 0,
    output: 0,
    input: 0,
    cacheRead: 0,
    cacheWrite: 0,
    cost: null,
    costSessions: 0,
    pulls: 0,
  };
  const previous = { sessions: 0, prompts: 0, output: 0 };

  for (const r of all) {
    const p = ownerOf(r);
    if (o.projectId && p?.id !== o.projectId) continue;
    const session = r.parent ?? r.id;
    const row = perProject.get(p?.id ?? null) ?? {
      id: p?.id ?? null,
      name: p?.name ?? '',
      sessions: new Set<string>(),
      prompts: 0,
      output: 0,
      byDay: range.map(() => 0),
    };
    let used = false;
    for (const [day, byModel] of Object.entries(r.days)) {
      const inRange = day >= from;
      if (!inRange && day < prevFrom) continue;
      if (!inRange) prevSessions.add(session);
      for (const [model, k] of Object.entries(byModel)) {
        if (!inRange) {
          previous.output += k[0];
          continue;
        }
        used = true;
        t.output += k[0];
        t.input += k[1];
        t.cacheRead += k[2];
        t.cacheWrite += k[3];
        row.output += k[0];
        const at = range.indexOf(day);
        if (at >= 0) row.byDay[at] = (row.byDay[at] ?? 0) + k[0];
        const m = models.get(model) ?? { name: model, output: 0, replies: 0 };
        m.output += k[0];
        m.replies += k[4];
        models.set(model, m);
        const d = days.get(day);
        if (d) d.byModel[model] = (d.byModel[model] ?? 0) + k[0];
      }
    }
    for (const [at] of r.prompts) {
      const day = dayOf(at);
      if (day < prevFrom) continue;
      if (day < from) {
        previous.prompts++;
        continue;
      }
      used = true;
      t.prompts++;
      row.prompts++;
      const d = days.get(day);
      if (d) d.prompts++;
      const when = new Date(at);
      const line = hours[(when.getDay() + 6) % 7] as number[];
      line[when.getHours()] = (line[when.getHours()] ?? 0) + 1;
    }
    for (const [day, byTool] of Object.entries(r.tools))
      if (day >= from) for (const [n, c] of Object.entries(byTool)) tools.set(n, (tools.get(n) ?? 0) + c);
    if (!used) continue;
    sessions.add(session);
    row.sessions.add(session);
    perProject.set(row.id, row);
    if (!ais.has(r.ai)) ais.set(r.ai, new Set());
    ais.get(r.ai)?.add(session);
    for (const u of r.pulls) pulls.add(u);
    if (r.cost !== null) {
      t.cost = (t.cost ?? 0) + r.cost;
      t.costSessions++;
    }
  }
  t.sessions = sessions.size;
  t.pulls = pulls.size;
  previous.sessions = prevSessions.size;
  return {
    from,
    totals: t,
    previous,
    days: [...days.values()],
    models: [...models.values()].sort((a, b) => b.output - a.output),
    projects: [...perProject.values()]
      .map((x) => ({ ...x, sessions: x.sessions.size }))
      .sort((a, b) => b.output - a.output),
    ais: [...ais].map(([id, s]) => ({ id, sessions: s.size })).sort((a, b) => b.sessions - a.sessions),
    tools: [...tools]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 12),
    hours,
  };
}
