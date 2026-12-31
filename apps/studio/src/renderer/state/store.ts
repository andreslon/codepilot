/** The state of the interface, and how components read it. */
import { useEffect, useSyncExternalStore } from 'react';
import type {
  AiInfo,
  Outputs,
  Project,
  Session,
  Settings,
  TermInfo,
  UpdateState,
} from '../../shared/contract';
import { call } from '../api';
import { sync, type Grid } from '../parts/grid';

export type Page =
  | 'home'
  | 'usage'
  | 'pulls'
  | 'kit'
  | 'parallel'
  | 'settings'
  | 'projects'
  | 'project'
  | 'sessions'
  | 'git'
  | 'terms';
export type Tab =
  | { kind: 'file'; path: string }
  | { kind: 'diff'; repo: string; file: string; staged?: boolean; sha?: string }
  | { kind: 'session'; id: string }
  | { kind: 'pull'; repo: string; number: number; title: string; folder: string }
  | { kind: 'commit'; repo: string; sha: string; subject: string };
/** A pull request to look at, also from repositories that are not in a project. */
export interface PullRef {
  repo: string;
  number: number;
  title: string;
  /** Where its code is on this computer. Empty when it is not. */
  folder: string;
  projectId: string | null;
}
export function tabKey(t: Tab): string {
  switch (t.kind) {
    case 'file':
      return `file:${t.path}`;
    case 'session':
      return `session:${t.id}`;
    case 'pull':
      return `pull:${t.repo}#${t.number}`;
    case 'commit':
      return `commit:${t.sha}`;
    case 'diff':
      return `diff:${t.repo}:${t.file}:${t.sha ?? (t.staged ? 'staged' : '')}`;
  }
}

export interface Question {
  title: string;
  text?: string;
  yes: string;
  danger?: boolean;
  /** Present when the dialog asks for a text. */
  value?: string;
  label?: string;
}
export interface State {
  ready: boolean;
  help: 'tour' | 'keys' | null;
  /** The one open in the page of pull requests. */
  pull: PullRef | null;
  info: Outputs['app.info'];
  settings: Settings;
  projects: Project[];
  sessions: Session[];
  terms: TermInfo[];
  ais: AiInfo[];
  page: Page;
  /** The open project. It stays while the person looks at all of them. */
  projectId: string | null;
  /** The pages gather every project instead of the open one. */
  everything: boolean;
  /** Project being edited, or 'new'. */
  editing: string | null;
  newFolders: string[];
  tabs: Record<string, Tab[]>;
  active: Record<string, string | null>;
  /** How each project divides its center. It always matches `tabs` and `active`. */
  grids: Record<string, Grid>;
  dirty: Record<string, true>;
  /** Grows when files of a folder change. */
  touched: Record<string, number>;
  /** Where git works in each project that was opened. */
  repos: Record<string, string[]>;
  /** Last update the person saw of each session. */
  seen: Record<string, number>;
  side: boolean;
  aux: boolean;
  panel: boolean;
  /** Sizes the person gave to the panels, in pixels. */
  sizes: Record<string, number>;
  term: string | null;
  palette: 'files' | 'commands' | 'projects' | 'themes' | null;
  sideView: 'project' | 'search';
  kitDraft: { type: 'skill' | 'agent' | 'rule' | 'instructions'; body: string; folder: string | null } | null;
  reveal: { path: string; line: number } | null;
  /** Where the cursor is, in the editor in use. */
  place: { line: number; column: number; language: string } | null;
  question: (Question & { answer: (v: string | null) => void }) | null;
  notice: { text: string; error: boolean } | null;
  /** The next version of the app. */
  update: UpdateState | null;
  /** The screen stays on. Off each time the app starts. */
  awake: boolean;
  progress: { done: number; total: number };
  /** Output tokens each space with a budget spent in its period. */
  spent: Record<string, number>;
}
let state: State = {
  ready: false,
  help: null,
  pull: null,
  info: { language: 'en', platform: '', version: '', home: '', branches: '' },
  settings: {
    language: 'auto',
    ai: null,
    fontSize: 13,
    notify: true,
    welcomed: true,
    toured: true,
    wrap: false,
    sign: false,
    theme: 'midnight',
    look: null,
    updates: 'ask',
  },
  projects: [],
  sessions: [],
  terms: [],
  ais: [],
  page: 'home',
  projectId: null,
  everything: true,
  editing: null,
  newFolders: [],
  tabs: {},
  active: {},
  grids: {},
  dirty: {},
  touched: {},
  repos: {},
  seen: {},
  side: true,
  aux: innerWidth > 1180,
  panel: false,
  sizes: {},
  term: null,
  palette: null,
  sideView: 'project',
  kitDraft: null,
  reveal: null,
  place: null,
  question: null,
  notice: null,
  awake: false,
  spent: {},
  update: null,
  progress: { done: 0, total: 0 },
};
const listeners = new Set<() => void>();
export const get = (): State => state;
export function set(patch: Partial<State> | ((s: State) => Partial<State>)): void {
  const next = { ...state, ...(typeof patch === 'function' ? patch(state) : patch) };
  if (next.tabs !== state.tabs || next.active !== state.active) next.grids = arrange(next);
  state = next;
  for (const l of listeners) l();
}
function arrange(s: State): State['grids'] {
  const grids = { ...s.grids };
  for (const [id, list] of Object.entries(s.tabs))
    if (list !== state.tabs[id] || s.active[id] !== state.active[id] || !grids[id])
      grids[id] = sync(grids[id], list.map(tabKey), s.active[id] ?? null);
  return grids;
}
export const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
export function useApp<T>(pick: (s: State) => T): T {
  return useSyncExternalStore(subscribe, () => pick(state));
}
export const useProject = (): Project | null =>
  useApp((s) => s.projects.find((p) => p.id === s.projectId) ?? null);
/** The project the pages are about, or nothing when they are about all of them. */
export const useScope = (): Project | null => {
  const project = useProject();
  const everything = useApp((s) => s.everything);
  return everything ? null : project;
};

/** The repositories of a project: its folders, or the ones inside them. */
export function useRepos(project: Project | null): string[] | null {
  const id = project?.id;
  const folders = project?.folders;
  useEffect(() => {
    if (!id) return;
    const keep = (list: string[]) => set((s) => ({ repos: { ...s.repos, [id]: list } }));
    call('projects.repos', { id }).then(keep, () => keep([]));
  }, [id, folders]);
  return useApp((s) => (id && s.repos[id]) || null);
}

/** The sessions of the computer are still being read. */
export const useIndexing = (): boolean => useApp((s) => s.progress.total > s.progress.done);
