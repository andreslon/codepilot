/** Every shortcut of the window, in one place: what runs it and how it is shown. */
import { groupOf } from './parts/grid';
import type { MenuAction } from '../shared/contract';
import { call } from './api';
import {
  attempt,
  closeTab,
  get,
  goEverywhere,
  newTerminal,
  openProject,
  saveSettings,
  set,
  splitTab,
  startSession,
  type Page,
} from './state';

interface Shortcut {
  /** Its text, under `keys`. */
  name: string;
  /** Letter or name of the key, or its place in the keyboard when it changes with the language. */
  key: string;
  /** Left out when it does not matter. */
  shift?: boolean;
  /** Uses Ctrl also on macOS, where the system or the habit keeps Cmd for something else. */
  ctrl?: boolean;
  /** Only while a project is open. */
  inProject?: boolean;
  run: (projectId: string) => void;
}
type Keys = Pick<KeyboardEvent, 'key' | 'code' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'>;

function toggleTerminal(projectId: string): void {
  const s = get();
  if (s.panel) return set({ panel: false });
  if (s.terms.some((t) => !t.ai && t.projectId === projectId)) return set({ panel: true });
  void newTerminal();
}
function split(projectId: string, zone: 'right' | 'bottom'): void {
  const tab = get().active[projectId];
  if (tab) splitTab(tab, zone);
}
function closeActive(projectId: string): void {
  const tab = get().active[projectId];
  if (tab) void closeTab(tab);
}
/** Goes around the tabs of the group in use. */
function nextTab(projectId: string, step: 1 | -1): void {
  const s = get();
  const now = s.active[projectId] ?? null;
  const tabs = groupOf(s.grids[projectId], now)?.tabs ?? [];
  const next = tabs[(tabs.indexOf(now ?? '') + step + tabs.length) % tabs.length];
  if (next) set({ active: { ...s.active, [projectId]: next } });
}

export const SHORTCUTS: Shortcut[] = [
  { name: 'projects', key: 'o', run: () => set({ palette: 'projects' }) },
  { name: 'files', key: 'p', shift: false, run: () => set({ palette: 'files' }) },
  { name: 'commands', key: 'p', shift: true, run: () => set({ palette: 'commands' }) },
  { name: 'session', key: 'n', shift: true, run: () => void startSession() },
  { name: 'settings', key: ',', run: () => goEverywhere('settings') },
  { name: 'side', key: 'b', shift: false, inProject: true, run: () => set((s) => ({ side: !s.side })) },
  {
    name: 'search',
    key: 'f',
    shift: true,
    inProject: true,
    run: () => set({ side: true, sideView: 'search' }),
  },
  { name: 'changes', key: 'g', shift: true, inProject: true, run: () => set((s) => ({ aux: !s.aux })) },
  { name: 'terminal', key: 'j', inProject: true, run: toggleTerminal },
  { name: 'terminal', key: 'Backquote', ctrl: true, inProject: true, run: toggleTerminal },
  { name: 'right', key: 'Backslash', shift: false, inProject: true, run: (id) => split(id, 'right') },
  { name: 'down', key: 'Backslash', shift: true, inProject: true, run: (id) => split(id, 'bottom') },
  { name: 'close', key: 'w', inProject: true, run: closeActive },
  { name: 'next', key: 'tab', shift: false, ctrl: true, inProject: true, run: (id) => nextTab(id, 1) },
  { name: 'previous', key: 'tab', shift: true, ctrl: true, inProject: true, run: (id) => nextTab(id, -1) },
];

export function findShortcut(e: Keys, mac: boolean, inProject: boolean): Shortcut | undefined {
  if (e.altKey) return undefined;
  return SHORTCUTS.find(
    (s) =>
      (s.key === e.key.toLowerCase() || s.key === e.code) &&
      (s.shift === undefined || s.shift === e.shiftKey) &&
      // On macOS, Ctrl belongs to the programs of the terminal.
      (mac && !s.ctrl ? e.metaKey : e.ctrlKey) &&
      (inProject || !s.inProject),
  );
}
export function onKey(e: KeyboardEvent): void {
  if (e.key === 'F1' && !(e.target as Element).closest('.term')) {
    e.preventDefault();
    return set({ help: 'keys' });
  }
  const { page, projectId, info, help } = get();
  // The tour moves through the pages by itself.
  if (help === 'tour') return;
  const found = findShortcut(e, info.platform === 'darwin', page === 'project' && projectId !== null);
  if (!found) return;
  e.preventDefault();
  e.stopPropagation();
  found.run(projectId ?? '');
}
/** How the keys are written for the person: `Ctrl+Shift+F`, or `Cmd+Shift+F` on macOS. */
export const keys = (combination: string): string =>
  `${get().info.platform === 'darwin' ? 'Cmd' : 'Ctrl'}+${combination}`;
const SHOWN: Partial<Record<string, string>> = { Backquote: '`', Backslash: '\\', tab: 'Tab' };
export function written(s: Shortcut): string {
  const key = `${s.shift ? 'Shift+' : ''}${SHOWN[s.key] ?? s.key.toUpperCase()}`;
  return s.ctrl ? `Ctrl+${key}` : keys(key);
}

/** What the menu bar of macOS asks for. The ones about a space need one open. */
export function runMenu(action: MenuAction): void {
  const { page, projectId } = get();
  const id = page === 'project' && projectId ? projectId : null;
  const inSpace = (run: (id: string) => void) => {
    if (id) run(id);
  };
  /** A page of the last space chosen, or the list of spaces when there is none. */
  const ofSpace = (to: Page) => {
    if (!projectId) return set({ palette: 'projects' });
    if (to === 'project') return openProject(projectId);
    set({ projectId, everything: false, page: to, editing: null, pull: null });
  };
  const actions: Record<MenuAction, () => void> = {
    newSpace: () => set({ editing: 'new', newFolders: [] }),
    newSession: () => void startSession(),
    newTerminal: () => void newTerminal(),
    closeTab: () => inSpace(closeActive),
    commands: () => set({ palette: 'commands' }),
    files: () => set({ palette: 'files' }),
    search: () => inSpace(() => set({ side: true, sideView: 'search' })),
    spaces: () => set({ palette: 'projects' }),
    side: () => inSpace(() => set((s) => ({ side: !s.side }))),
    panel: () => inSpace(toggleTerminal),
    changes: () => inSpace(() => set((s) => ({ aux: !s.aux }))),
    right: () => inSpace((x) => split(x, 'right')),
    down: () => inSpace((x) => split(x, 'bottom')),
    theme: () => set({ palette: 'themes' }),
    langAuto: () => void saveSettings({ language: 'auto' }),
    langEn: () => void saveSettings({ language: 'en' }),
    langEs: () => void saveSettings({ language: 'es' }),
    home: () => goEverywhere('home'),
    code: () => ofSpace('project'),
    sessions: () => ofSpace('sessions'),
    git: () => ofSpace('git'),
    terms: () => ofSpace('terms'),
    pulls: () => ofSpace('pulls'),
    skills: () => ofSpace('kit'),
    spaceUsage: () => ofSpace('usage'),
    agents: () => goEverywhere('parallel'),
    usage: () => goEverywhere('usage'),
    settings: () => goEverywhere('settings'),
    next: () => inSpace((x) => nextTab(x, 1)),
    previous: () => inSpace((x) => nextTab(x, -1)),
    tour: () => set({ help: 'tour' }),
    setup: () => void saveSettings({ welcomed: false }),
    keys: () => set({ help: 'keys' }),
    log: () => void attempt(() => call('app.showLog')),
  };
  actions[action]();
}
