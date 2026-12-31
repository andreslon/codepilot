/** Quick open: files, sessions, projects and commands. */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { call, useLoad } from '../api';
import i18n from '../i18n';
import { chooseTheme, previewTheme } from '../look';
import { OWN, ownTheme } from '../themes';
import {
  byActivity,
  get,
  type ProjectRow,
  type State,
  goto,
  newTerminal,
  openFile,
  choose,
  openProject,
  useScope,
  openSession,
  set,
  runTask,
  startApart,
  startSession,
  useApp,
  saveSettings,
  goEverywhere,
} from '../state';
import { baseName, locate } from '../paths';
import { keys as press } from '../shortcuts';
import { cx, Dialog, FileIcon, Icon, StateIcon, STEPS, Skeleton, Keys } from './ui';

interface Item {
  /** It is the one in use. */
  chosen?: boolean;
  key: string;
  label: string;
  hint?: string | undefined;
  keys?: string;
  icon?: React.ReactNode;
  run: () => void;
}
/** Letters in order; together and near the start or the file name is better. */
export function score(text: string, query: string): number {
  const s = text.toLowerCase().replace(/\\/g, '/');
  const q = query.toLowerCase().replace(/\\/g, '/').replace(/\s+/g, '');
  if (!q) return 1;
  const direct = s.lastIndexOf(q);
  const name = s.lastIndexOf('/') + 1;
  if (direct >= 0) return 1000 - s.length / 10 + (direct >= name ? 300 : 0) + (direct === name ? 300 : 0);
  let at = -1;
  let total = 200;
  for (const ch of q) {
    const next = s.indexOf(ch, at + 1);
    if (next < 0) return 0;
    total -= Math.min(20, next - at - 1);
    at = next;
  }
  return Math.max(1, total - s.length / 10);
}

/** The path from the folder of the project. With several folders, it starts with the name of the folder. */
export function relative(path: string, folders: string[]): string {
  const at = locate(path, folders);
  if (!at) return path;
  const dir = at.rest.replace(/\/?[^/]*$/, '');
  return [folders.length > 1 && baseName(at.root), dir].filter(Boolean).join('/');
}

/** Loose on the name, literal on the path: long paths contain almost any sequence of letters. */
/** What a space is doing: waiting or working first, then terminals open, then where it is. */
function rowLook(r: ProjectRow): { hint: string; icon: ReactNode } {
  if (r.state) return { hint: i18n.t(`state.${r.state}`), icon: <StateIcon state={r.state} /> };
  if (r.running)
    return { hint: i18n.t('projects.running', { count: r.running }), icon: <span className="dot" /> };
  return { hint: r.project.folders[0] ?? '', icon: <Icon n="root-folder" c="mut" /> };
}
export function findProjects(rows: ProjectRow[], query: string): ProjectRow[] {
  const q = query.trim().toLowerCase();
  if (!q) return rows;
  const named = rows
    .map((r) => ({ r, n: score(r.project.name, q) }))
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n)
    .map((x) => x.r);
  const located = rows.filter(
    (r) => !named.includes(r) && r.project.folders.some((f) => f.toLowerCase().includes(q)),
  );
  return [...named, ...located];
}

const HINTS: Partial<Record<string, string>> = { projects: 'projects.find', themes: 'themes.find' };
const NO_THEMES: Item[] = [];
const EVERY = 'every';
/** The themes as a list, the ones of the app first. */
function useThemes(on: boolean): Item[] {
  const { t } = useTranslation();
  const { data } = useLoad(async () => (on ? call('themes.list') : []), [on]);
  return useMemo(() => {
    if (!on) return NO_THEMES;
    const item = (id: string, label: string, hint: string, dark: boolean): Item => ({
      key: id,
      label,
      hint,
      icon: <Icon n={dark ? 'circle-filled' : 'circle-outline'} c="mut" />,
      run: () => void chooseTheme(id),
    });
    return [
      item('auto', t('themes.auto'), '', true),
      ...OWN.map((id) => item(id, t(`themes.${id}`), '', ownTheme(id).dark)),
      ...(data ?? []).map((x) => item(x.id, x.name, x.from, x.dark)),
    ];
  }, [on, data, t]);
}
export function Palette({ mode }: { mode: NonNullable<State['palette']> }) {
  const { t } = useTranslation();
  const [query, setQuery] = useState(mode === 'commands' ? '>' : '');
  const [files, setFiles] = useState<string[] | null>(null);
  const [at, setAt] = useState<number | null>(null);
  const themes = useThemes(mode === 'themes');
  const list = useRef<HTMLDivElement>(null);
  const projects = useApp((s) => s.projects);
  const sessions = useApp((s) => s.sessions);
  const projectId = useApp((s) => s.projectId);
  const project = projects.find((p) => p.id === projectId);
  const scope = useScope();
  useEffect(() => {
    if (project) void call('fs.files', { roots: project.folders }).then(setFiles, () => setFiles([]));
  }, [project]);
  /** Panels only exist while a project is open. */
  const working = useApp((x) => x.page === 'project' && Boolean(x.projectId));
  const items = useMemo((): Item[] => {
    const best = <T,>(all: T[], text: (x: T) => string, q: string, max: number) =>
      all
        .map((x) => ({ x, n: score(text(x), q) }))
        .filter((r) => r.n > 0)
        .sort((a, b) => b.n - a.n)
        .slice(0, max)
        .map((r) => r.x);
    const commands: Item[] = [
      ['newSession', t('side.newSession'), 'add', () => void startSession(), press('Shift+N')],
      [
        'apart',
        `${t('side.newSession')}: ${t('apart.new').toLowerCase()}`,
        'git-branch',
        () => project && void startApart(project.id),
        '',
      ],
      ['terminal', t('term.new'), 'terminal', () => void newTerminal(), press('J')],
      [
        'search',
        t('search.placeholder'),
        'search',
        () => set({ side: true, sideView: 'search', page: 'project' }),
        press('Shift+F'),
      ],
      ['side', t('nav.sidebar'), 'layout-sidebar-left', () => set((s) => ({ side: !s.side })), press('B')],
      [
        'changes',
        t('nav.changes'),
        'layout-sidebar-right',
        () => set((s) => ({ aux: !s.aux })),
        press('Shift+G'),
      ],
      ['switch', t('projects.switch'), 'folder-library', () => set({ palette: 'projects' }), press('O')],
      ['add', t('nav.addProject'), 'folder', () => set({ editing: 'new', newFolders: [] }), ''],
      ['home', t('nav.home'), 'home', () => goEverywhere('home'), ''],
      ['parallel', t('nav.parallel'), 'robot', () => goEverywhere('parallel'), ''],
      ['pulls', t('nav.pulls'), 'git-pull-request', () => goto('pulls'), ''],
      ['kit', t('nav.kit'), 'book', () => goto('kit'), ''],
      ['usage', t('nav.usage'), 'graph', () => goEverywhere('usage'), ''],
      ['theme', t('themes.title'), 'symbol-color', () => set({ palette: 'themes' }), ''],
      [
        'langAuto',
        `${t('settings.language')}: ${t('settings.auto')}`,
        'globe',
        () => void saveSettings({ language: 'auto' }),
        '',
      ],
      [
        'langEn',
        `${t('settings.language')}: English`,
        'globe',
        () => void saveSettings({ language: 'en' }),
        '',
      ],
      [
        'langEs',
        `${t('settings.language')}: Español`,
        'globe',
        () => void saveSettings({ language: 'es' }),
        '',
      ],
      ['wrap', t('settings.wrap'), 'word-wrap', () => void saveSettings({ wrap: !get().settings.wrap }), ''],
      ['tour', t('tour.title'), 'compass', () => set({ help: 'tour' }), ''],
      ['keys', t('keys.title'), 'keyboard', () => set({ help: 'keys' }), 'F1'],
      ['settings', t('nav.settings'), 'settings-gear', () => goEverywhere('settings'), press(',')],
    ]
      .filter(([key]) => working || !['search', 'side', 'changes'].includes(key as string))
      .map(([key, label, icon, run, keys]) => ({
        key: key as string,
        label: label as string,
        icon: <Icon n={icon as string} />,
        run: run as () => void,
        keys: keys as string,
      }));
    // The saved tasks of the space come first: they are what the person runs most.
    if (scope)
      commands.unshift(
        ...(scope.tasks ?? []).map((x, i) => ({
          key: `task${i}`,
          label: `${t('tasks.one')}: ${x.name}`,
          icon: <Icon n="tasklist" />,
          run: () => void runTask(scope.id, x),
          keys: '',
        })),
      );
    if (mode === 'themes') return query ? best(themes, (x) => `${x.label} ${x.hint}`, query, 200) : themes;
    if (query.startsWith('>')) return best(commands, (c) => c.label, query.slice(1).trim(), 30);
    const q = query.trim();
    if (mode === 'projects') {
      const rows = byActivity(projects, sessions, get().terms);
      const all: Item[] = findProjects(rows, q)
        .slice(0, 50)
        .map((r) => ({
          key: r.project.id,
          label: r.project.name,
          ...rowLook(r),
          chosen: r.project.id === scope?.id,
          run: () => choose(r.project.id),
        }));
      const add: Item = {
        key: 'add',
        label: t('nav.addProject'),
        icon: <Icon n="add" />,
        run: () => set({ editing: 'new', newFolders: [] }),
      };
      const every: Item = {
        key: EVERY,
        label: t('scope.all'),
        hint: t('scope.allHint'),
        icon: <Icon n="globe" c="mut" />,
        chosen: !scope,
        run: () => choose(null),
      };
      return q ? [...all, add] : [every, ...all, add];
    }
    const line = /:(\d+)$/.exec(q);
    const name = line ? q.slice(0, line.index) : q;
    const p: Item[] = best(projects, (x) => x.name, q, 4).map((x) => ({
      key: x.id,
      label: x.name,
      hint: t('nav.projects'),
      icon: <Icon n="root-folder" c="mut" />,
      run: () => openProject(x.id),
    }));
    const s: Item[] = best(
      sessions.filter((x) => x.prompts > 0),
      (x) => x.title,
      q,
      5,
    ).map((x) => ({
      key: x.id,
      label: x.title,
      hint: projects.find((y) => y.id === x.projectId)?.name ?? baseName(x.cwd),
      icon: <StateIcon state={x.state} />,
      run: () => void openSession(x),
    }));
    const f: Item[] = best(files ?? [], (x) => x, name, 40).map((x) => ({
      key: x,
      label: baseName(x),
      hint: relative(x, project?.folders ?? []),
      icon: <FileIcon name={baseName(x)} />,
      run: () => openFile(x, line ? Number(line[1]) : undefined),
    }));
    const c = best(commands, (x) => x.label, q, q ? 5 : 30);
    return q
      ? [...f.slice(0, 12), ...p, ...s, ...c, ...f.slice(12)]
      : [...s, ...p, ...f.slice(0, 20), ...(f.length ? [] : c)];
  }, [query, files, projects, project, sessions, themes, t, mode, working, scope]);
  // The lists of themes and projects start at the one in use.
  const inUse = mode === 'themes' ? get().settings.theme : (scope?.id ?? EVERY);
  const first = mode !== 'themes' && mode !== 'projects' ? 0 : items.findIndex((x) => x.key === inUse);
  const cur = Math.min(at ?? Math.max(0, first), Math.max(0, items.length - 1));
  const looked = mode === 'themes' && at !== null ? items[cur]?.key : undefined;
  useEffect(() => {
    if (!looked) return;
    // A pause, so passing over many does not flash them all.
    const timer = setTimeout(() => void previewTheme(looked), 90);
    return () => clearTimeout(timer);
  }, [looked]);
  useEffect(() => void list.current?.children[cur]?.scrollIntoView({ block: 'nearest' }), [cur]);
  const hint = t(HINTS[mode] ?? 'palette.placeholder');
  const close = () => {
    if (mode === 'themes') void previewTheme(get().settings.theme);
    set({ palette: null });
  };
  const run = (i: Item | undefined) => {
    if (!i) return;
    set({ palette: null });
    i.run();
  };
  return (
    <Dialog label={t('nav.search')} onClose={close} className="palette">
      <label className="palin">
        <Icon n="search" c="mut" />
        <input
          className="in"
          autoFocus
          role="combobox"
          aria-expanded="true"
          aria-controls="palette-list"
          aria-activedescendant={items[cur] ? `pal-${cur}` : undefined}
          aria-label={hint}
          placeholder={hint}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setAt(0);
          }}
          onKeyDown={(e) => {
            const step = STEPS[e.key] ?? 0;
            if (step) {
              e.preventDefault();
              setAt((cur + step + items.length) % Math.max(1, items.length));
            } else if (e.key === 'Enter') {
              e.preventDefault();
              run(items[cur]);
            }
          }}
        />
      </label>
      <div id="palette-list" role="listbox" ref={list} aria-label={t('nav.search')}>
        {items.map((i, n) => (
          <div
            key={i.key}
            id={`pal-${n}`}
            role="option"
            aria-selected={n === cur}
            aria-current={i.chosen}
            className={cx('row', n === cur && 'on')}
            onMouseMove={() => n !== at && setAt(n)}
            onClick={() => run(i)}
          >
            {i.icon}
            <span className="ell">{i.label}</span>
            <span className="mut ell grow">{i.hint}</span>
            {i.keys && <Keys of={i.keys} />}
            {i.chosen && <Icon n="check" c="acc" />}
          </div>
        ))}
        {!items.length &&
          (project && !files && mode === 'files' ? (
            <Skeleton n={3} />
          ) : (
            <p className="hint">{t('palette.none')}</p>
          ))}
      </div>
    </Dialog>
  );
}
