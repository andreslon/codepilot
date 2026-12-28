/** Every shortcut of the window, in one place: what runs it and how it is shown. */
import { groupOf } from './parts/grid';
import { closeTab, get, goto, newTerminal, set, splitTab, startSession } from './state';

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
  { name: 'settings', key: ',', run: () => goto('settings') },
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
