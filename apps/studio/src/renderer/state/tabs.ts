/** Tabs of the center, and the groups that hold them. */
import type { Session, TermInfo } from '../../shared/contract';
import { call } from '../api';
import i18n from '../i18n';
import { groupOf, groups, place, renamed, resize, type Grid, type Zone } from '../parts/grid';
import { isIn } from '../paths';
import { ask } from './messages';
import { get, set, tabKey, type State, type Tab } from './store';

export function openTab(t: Tab, projectId = get().projectId): void {
  if (!projectId) return;
  const key = tabKey(t);
  const list = get().tabs[projectId] ?? [];
  set({
    projectId,
    everything: false,
    page: 'project',
    editing: null,
    tabs: { ...get().tabs, [projectId]: list.some((x) => tabKey(x) === key) ? list : [...list, t] },
    active: { ...get().active, [projectId]: key },
  });
}
export async function closeTab(key: string, projectId = get().projectId): Promise<void> {
  if (!projectId) return;
  if (get().dirty[key]) {
    const ok = await ask({
      title: i18n.t('editor.unsaved'),
      text: key.slice(5),
      yes: i18n.t('editor.discard'),
      danger: true,
    });
    if (ok === null) return;
  }
  const list = get().tabs[projectId] ?? [];
  const rest = list.filter((t) => tabKey(t) !== key);
  const grid = get().grids[projectId];
  const group = groupOf(grid, key);
  // Stay in the same group. When it was its last tab, go to what another group shows.
  const near = group?.tabs.filter((k) => k !== key) ?? [];
  const next =
    near[Math.min(group?.tabs.indexOf(key) ?? 0, near.length - 1)] ??
    (grid && groups(grid.root).find((g) => g.id !== group?.id)?.on) ??
    null;
  set({
    tabs: { ...get().tabs, [projectId]: rest },
    active: {
      ...get().active,
      [projectId]: get().active[projectId] === key ? next : (get().active[projectId] ?? null),
    },
  });
  release(key);
}
/** Frees what a closed tab kept: the text of its file, or the terminal of a session that ended. */
function release(key: string): void {
  if (key.startsWith('file:')) {
    if (Object.values(get().tabs).some((l) => l.some((t) => tabKey(t) === key))) return;
    const { [key]: _, ...dirty } = get().dirty;
    set({ dirty });
    closed.forEach((f) => f(key.slice(5)));
  }
  const ended = key.startsWith('session:') ? endedTerm(get(), key.slice(8)) : undefined;
  if (ended) void call('term.kill', { id: ended.id }).catch(() => {});
}
/** The terminal of a session that ended. It keeps the last screen, which says why. */
export const endedTerm = (s: State, session: string): TermInfo | undefined =>
  s.terms.findLast((t) => t.ai && !t.alive && (t.sessionId === session || `term:${t.id}` === session));
/** Forgets the tabs and the layout of a project that is no longer in the list. */
export function dropProject(id: string): void {
  const { [id]: gone = [], ...tabs } = get().tabs;
  const { [id]: _a, ...active } = get().active;
  const { [id]: _g, ...grids } = get().grids;
  set({ tabs, active, grids });
  gone.forEach((t) => release(tabKey(t)));
  localStorage.removeItem(`studio.open.${id}`);
}
/** Closes several tabs. The ones with unsaved text ask first. */
export async function closeTabs(keys: string[]): Promise<void> {
  const id = get().projectId;
  for (const k of keys) await closeTab(k, id);
}

/* ---------- groups of tabs ---------- */
function setGrid(change: (g: Grid) => Grid): void {
  const id = get().projectId ?? '';
  const grid = get().grids[id];
  if (!grid) return;
  const next = change(grid);
  if (next === grid) return;
  const active = groups(next.root).find((g) => g.id === next.focus)?.on ?? null;
  set({ grids: { ...get().grids, [id]: next }, active: { ...get().active, [id]: active } });
}
/** Puts a tab where it was dropped, and opens it first when it was not. */
export function dropTab(tab: Tab, group: string, zone: Zone, index?: number): void {
  const key = tabKey(tab);
  if (!(get().tabs[get().projectId ?? ''] ?? []).some((t) => tabKey(t) === key)) openTab(tab);
  setGrid((g) => place(g, key, group, zone, index));
}
/** Moves a tab to a new group next to the one it is in. */
export function splitTab(key: string, zone: Zone): void {
  setGrid((g) => place(g, key, groupOf(g, key)?.id ?? '', zone));
}
export function focusGroup(group: string): void {
  if (get().grids[get().projectId ?? '']?.focus !== group) setGrid((g) => ({ ...g, focus: group }));
}
export const resizeSplit = (split: string, index: number, share: number): void =>
  setGrid((g) => resize(g, split, index, share));

/** Files with unsaved text at or below a path. */
export const unsavedIn = (path: string): boolean =>
  Object.keys(get().dirty).some((k) => k.startsWith('file:') && isIn(path, k.slice(5)));
/** Open tabs follow a file that got a new name, and close when it went to the trash. */
export function movedPath(from: string, to: string | null): void {
  const tabs: State['tabs'] = {};
  const active = { ...get().active };
  const names = new Map<string, string>();
  for (const [id, list] of Object.entries(get().tabs)) {
    tabs[id] = list.flatMap((t): Tab[] => {
      if (t.kind !== 'file' || !isIn(from, t.path)) return [t];
      closed.forEach((f) => f(t.path));
      const next: Tab | null = to === null ? null : { kind: 'file', path: to + t.path.slice(from.length) };
      if (next) names.set(tabKey(t), tabKey(next));
      if (active[id] === tabKey(t)) active[id] = next && tabKey(next);
      return next ? [next] : [];
    });
    if (active[id] === null) active[id] = tabs[id]?.[0] ? tabKey(tabs[id][0]) : null;
  }
  const grids = Object.fromEntries(Object.entries(get().grids).map(([id, g]) => [id, renamed(g, names)]));
  set({ tabs, active, grids });
}
/** Codex names its session after it starts. The tab opened for its terminal takes that name. */
export function linkTabs(sessions: Session[]): void {
  const names = new Map<string, string>();
  for (const s of sessions)
    if (s.termId && s.id !== `term:${s.termId}`) names.set(`session:term:${s.termId}`, `session:${s.id}`);
  const old = (t: Tab) => names.has(tabKey(t));
  if (!Object.values(get().tabs).some((list) => list.some(old))) return;
  const of = (key: string) => names.get(key) ?? key;
  const tabs = Object.fromEntries(
    Object.entries(get().tabs).map(([id, list]) => {
      const next = list.map((t): Tab => (old(t) ? { kind: 'session', id: of(tabKey(t)).slice(8) } : t));
      return [id, next.filter((t, i) => next.findIndex((x) => tabKey(x) === tabKey(t)) === i)];
    }),
  );
  const active = Object.fromEntries(Object.entries(get().active).map(([id, key]) => [id, key && of(key)]));
  const grids = Object.fromEntries(Object.entries(get().grids).map(([id, g]) => [id, renamed(g, names)]));
  set({ tabs, active, grids });
}
/** The editor registers here to drop the text of a closed file. */
export const closed = new Set<(path: string) => void>();
export const openFile = (path: string, line?: number, projectId?: string): void => {
  openTab({ kind: 'file', path }, projectId);
  if (line) set({ reveal: { path, line } });
};
