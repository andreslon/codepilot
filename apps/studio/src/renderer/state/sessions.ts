/** Starts and opens sessions and terminals, and says what waits for the person. */
import type { AiId, Project, Session, Task, TermInfo } from '../../shared/contract';
import { call } from '../api';
import i18n from '../i18n';
import { baseName } from '../paths';
import { ask, attempt, notify } from './messages';
import { goto } from './navigation';
import { get, set, type State } from './store';
import { dropProject, openTab, unsavedIn } from './tabs';

export const preferredAi = (p: Project | null): AiId | null => {
  const ok = (id: AiId | null | undefined) =>
    id && get().ais.some((a) => a.id === id && a.installed) ? id : null;
  return ok(p?.ai) ?? ok(get().settings.ai) ?? get().ais.find((a) => a.installed)?.id ?? null;
};
/** A session needs a project around it. When its folder is not one yet, offer to add it. */
export async function openSession(s: Session): Promise<void> {
  if (s.projectId) return openTab({ kind: 'session', id: s.id }, s.projectId);
  const name = baseName(s.cwd);
  const yes = await ask({
    title: i18n.t('home.addToOpen', { name }),
    text: s.cwd,
    yes: i18n.t('project.add'),
  });
  if (yes === null) return;
  await attempt(async () => {
    const p = await call('projects.save', { name: name.slice(0, 80), folders: [s.cwd] });
    set({ projects: await call('projects.list'), sessions: await call('sessions.list') });
    openTab({ kind: 'session', id: s.id }, p.id);
  });
}
/** Says what is missing instead of doing nothing. */
function needProject(): void {
  goto('projects');
  notify(i18n.t('project.needOne'));
}
/** Returns whether it started. */
/** Asks the name of a new branch, then starts a session there, apart from the files of the person. */
export async function startApart(projectId: string): Promise<boolean> {
  const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');
  const name = await ask({
    title: i18n.t('apart.newTitle'),
    text: i18n.t('apart.newText'),
    yes: i18n.t('side.newSession'),
    value: `ai/${stamp}`,
    label: i18n.t('apart.name'),
  });
  const branch = name?.trim().replace(/\s+/g, '-');
  if (!branch) return false;
  const ok = await startSession({ projectId, branch });
  // Git shows the new branch next to the others.
  if (ok)
    void call('projects.repos', { id: projectId }).then((list) =>
      set((s) => ({ repos: { ...s.repos, [projectId]: list } })),
    );
  return ok;
}
/** Starts a session with a saved prompt of the space. */
export function runTask(projectId: string, task: Task): Promise<boolean> {
  return startSession({ projectId, prompt: task.prompt });
}
export async function startSession(
  o: {
    projectId?: string | undefined;
    ai?: AiId | undefined;
    resume?: string | undefined;
    prompt?: string | undefined;
    folder?: string | undefined;
    branch?: string | undefined;
  } = {},
): Promise<boolean> {
  const projectId = o.projectId ?? get().projectId;
  const project = get().projects.find((p) => p.id === projectId) ?? null;
  const ai = o.ai ?? preferredAi(project);
  if (!project || !projectId) {
    needProject();
    return false;
  }
  if (!ai) {
    notify(i18n.t('session.noAi'), true);
    return false;
  }
  return attempt(async () => {
    const t = await call('sessions.start', {
      projectId,
      ai,
      resume: o.resume,
      prompt: o.prompt,
      folder: o.folder,
      branch: o.branch,
    });
    openTab({ kind: 'session', id: t.sessionId ?? `term:${t.id}` }, projectId);
  });
}
/** Sessions that want something from the person: permission first, then finished turns not seen yet. */
export function needsYou(s: Pick<State, 'sessions' | 'seen'>): Session[] {
  const waiting = s.sessions.filter((x) => x.state === 'waiting');
  const ready = s.sessions.filter(
    (x) => x.state === 'ready' && x.termId && x.prompts > 0 && (s.seen[x.id] ?? 0) < x.updatedAt,
  );
  return [...waiting, ...ready];
}
export async function newTerminal(cwd?: string): Promise<void> {
  const p = get().projects.find((x) => x.id === get().projectId);
  const dir = cwd ?? p?.folders[0];
  if (!p || !dir) return needProject();
  await attempt(async () => {
    const t = await call('term.create', { cwd: dir, projectId: p.id, cols: 120, rows: 20 });
    set({ term: t.id, panel: true });
  });
}

/** Removes a space from the app, never its folders, after closing its terminals. Returns whether it did. */
export async function removeProject(p: Project): Promise<boolean> {
  if (p.folders.some(unsavedIn)) {
    notify(i18n.t('side.saveFirst'), true);
    return false;
  }
  const running = get().terms.filter((x) => x.projectId === p.id);
  if (
    (await ask({
      title: `${i18n.t('project.remove')}: ${p.name}`,
      text: [i18n.t('project.removeText'), running.some((x) => x.alive) && i18n.t('project.removeRunning')]
        .filter(Boolean)
        .join('\n'),
      yes: i18n.t('project.remove'),
      danger: true,
    })) === null
  )
    return false;
  return attempt(async () => {
    for (const x of running) await call('term.kill', { id: x.id });
    await call('projects.remove', { id: p.id });
    dropProject(p.id);
    const projects = await call('projects.list');
    const wasOn = get().projectId === p.id;
    set({
      projects,
      sessions: await call('sessions.list'),
      ...(wasOn ? { projectId: projects[0]?.id ?? null, everything: true } : {}),
      editing: null,
    });
  });
}

export interface ProjectRow {
  project: Project;
  state: 'waiting' | 'working' | null;
  sessions: number;
  lastAt: number;
  /** Terminals open in it, also the ones that run an AI. */
  running: number;
}
/** What waits for the person first, then what works, then what has terminals open, then the most recent. */
export function byActivity(projects: Project[], sessions: Session[], terms: TermInfo[] = []): ProjectRow[] {
  const rows = new Map<string, ProjectRow>(
    projects.map((p) => [p.id, { project: p, state: null, sessions: 0, lastAt: 0, running: 0 }]),
  );
  for (const x of terms) {
    const r = x.alive && x.projectId ? rows.get(x.projectId) : undefined;
    if (r) r.running++;
  }
  for (const s of sessions) {
    const r = s.projectId ? rows.get(s.projectId) : undefined;
    if (!r) continue;
    r.sessions++;
    r.lastAt = Math.max(r.lastAt, s.updatedAt);
    if (s.state === 'waiting') r.state = 'waiting';
    else if (s.state === 'working') r.state ??= 'working';
  }
  const order = ['waiting', 'working'];
  const rank = (r: ProjectRow) => {
    if (r.state && order.includes(r.state)) return order.indexOf(r.state);
    return r.running ? 2 : 3;
  };
  return [...rows.values()].sort(
    (a, b) => rank(a) - rank(b) || b.lastAt - a.lastAt || a.project.name.localeCompare(b.project.name),
  );
}
