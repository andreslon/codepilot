/** Frame of the window: title with the attention strip, projects, content and status. */
import { lazy, Suspense, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { call, useLoad } from './api';
import i18n from './i18n';
import { Changes } from './parts/Changes';
import { Motion } from './parts/Motion';
import { Palette } from './parts/Palette';
import { UpdateCard } from './parts/Update';
import { SpaceBar, shortName } from './parts/SpaceBar';
import { Sash } from './parts/Sash';
import { Side } from './parts/Side';
import { Bubbles } from './parts/Bubbles';
import { Shortcuts } from './parts/Shortcuts';
import { Panel } from './parts/Terminal';
import { Tour } from './parts/Tour';
import { takesFiles } from './parts/drop';
import { DRAG, TAB } from './parts/tree';
import {
  aiName,
  Button,
  ContextMenu,
  cx,
  Guard,
  Icon,
  IconButton,
  Notice,
  QuestionDialog,
  StateIcon,
  Skeleton,
  Keys,
} from './parts/ui';
import { Home } from './pages/Home';
import { Kit } from './pages/Kit';
import { Parallel } from './pages/Parallel';
import { ProjectForm } from './pages/ProjectForm';
import { Projects } from './pages/Projects';
import { Pulls } from './pages/pulls';
import { SettingsPage } from './pages/Settings';
import { UsagePage } from './pages/Usage';
import { SpaceGit } from './pages/SpaceGit';
import { SpaceSessions } from './pages/SpaceSessions';
import { SpaceTerms } from './pages/SpaceTerms';
import { Welcome } from './pages/Welcome';
import { keys, onKey, runMenu } from './shortcuts';
import {
  ask,
  attempt,
  get,
  needsYou,
  newTerminal,
  openFile,
  openProject,
  openSession,
  openTab,
  preferredAi,
  set,
  startSession,
  useApp,
  useProject,
  type Page,
  type Tab,
  useRepos,
  useScope,
  goEverywhere,
} from './state';
import { isIn } from './paths';

window.studio.on('menu.run', ({ action }) => runMenu(action));

function Strip() {
  const { t } = useTranslation();
  const count = useApp((s) => needsYou(s).length);
  const first = useApp((s) => needsYou(s)[0]);
  const project = useApp((s) => s.projects.find((p) => p.id === first?.projectId));
  if (!first)
    return (
      <button type="button" className="find" onClick={() => set({ palette: 'files' })}>
        <Icon n="search" /> <span className="ell">{t('strip.find')}</span>
      </button>
    );
  const waiting = first.state === 'waiting';
  return (
    <div className={cx('att', waiting && 'warn')} role="status">
      <StateIcon state={first.state} />
      <b className="ell">{first.title}</b>
      <span className="mut ell">
        {project?.name} {waiting ? t('strip.waiting') : t('strip.ready')}
      </span>
      <Button primary onClick={() => openSession(first)}>
        {t('common.open')}
      </Button>
      {count > 1 && <span className="mut">{t('strip.count', { count })}</span>}
    </div>
  );
}

/** Opens a terminal in the space on screen. The spaces themselves are on the left edge. */
function Scope() {
  const { t } = useTranslation();
  const scope = useScope();
  if (!scope) return null;
  return (
    <Button icon="terminal" className="newproject" title={keys('J')} onClick={() => void newTerminal()}>
      {t('nav.terminal')}
    </Button>
  );
}

/** Pages about every space. */
const GLOBAL: [Page, string, string][] = [
  ['parallel', 'robot', 'nav.parallel'],
  ['usage', 'graph', 'nav.usage'],
];
/** Pages of the space chosen on the left, after its code. */
const OWN: [Page, string, string][] = [
  ['sessions', 'comment-discussion', 'nav.sessions'],
  ['git', 'source-control', 'nav.git'],
  ['terms', 'terminal', 'nav.terms'],
  ['pulls', 'git-pull-request', 'nav.pulls'],
  ['kit', 'book', 'nav.kit'],
  ['usage', 'graph', 'nav.usage'],
];
function RailButton({
  icon,
  label,
  name,
  on,
  run,
  mark,
  count = 0,
  tour,
}: {
  tour: string;
  mark?: boolean;
  /** How many things wait for the person here. */
  count?: number;
  icon: string;
  label: string;
  name: string;
  on: boolean;
  run: () => void;
}) {
  return (
    <button
      type="button"
      className={cx('ringb', on && 'on')}
      data-tour={tour}
      title={label}
      aria-label={label}
      aria-current={on}
      onClick={run}
    >
      <span className="glyph">
        <Icon n={icon} />
        {count > 0 ? <b className="count">{count > 9 ? '9+' : count}</b> : mark && <i />}
      </span>
      <small>{name}</small>
    </button>
  );
}
/** Pages of the space chosen on the left. */
const IN_SPACE: Page[] = ['project', 'pulls', 'kit', 'sessions', 'git', 'terms', 'usage'];

function Nav() {
  const { t } = useTranslation();
  const page = useApp((s) => s.page);
  const editing = useApp((s) => s.editing);
  const awake = useApp((s) => s.awake);
  const scope = useScope();
  const inSpace = useInSpace();
  const edited = editing && editing !== 'new' ? editing : null;
  const active = inSpace ? (edited ?? scope?.id ?? null) : null;
  const waiting = useApp((s) => s.sessions.filter((x) => x.state === 'waiting').length);
  return (
    <SpaceBar
      active={active}
      top={
        <RailButton
          tour="home"
          icon="home"
          label={waiting ? `${t('nav.home')}: ${t('status.waiting', { count: waiting })}` : t('nav.home')}
          name={t('nav.home')}
          count={waiting}
          on={page === 'home' && !editing}
          run={() => goEverywhere('home')}
        />
      }
      bottom={
        <>
          {GLOBAL.map(([key, icon, label]) => (
            <RailButton
              key={key}
              tour={key}
              icon={icon}
              label={t(label)}
              name={t(`short.${key}`)}
              on={page === key && !editing && !inSpace}
              run={() => goEverywhere(key)}
            />
          ))}
          <span className="sp" />
          <RailButton
            tour="awake"
            icon="coffee"
            label={t(awake ? 'nav.awakeOn' : 'nav.awake')}
            name={t('short.awake')}
            on={awake}
            run={() => void attempt(async () => set({ awake: await call('app.awake', { on: !awake }) }))}
          />
          <RailButton
            tour="settings"
            icon="settings-gear"
            label={t('nav.settings')}
            name={t('short.settings')}
            on={page === 'settings' && !editing}
            run={() => goEverywhere('settings')}
          />
        </>
      }
    />
  );
}
/** Whether the page belongs to the space chosen on the left, so its own pages show next to it. */
function useInSpace(): boolean {
  const page = useApp((s) => s.page);
  const editing = useApp((s) => s.editing);
  const scope = useScope();
  return Boolean(scope && (IN_SPACE.includes(page) || (editing && editing !== 'new')));
}
/** The pages of one space, under its name. */
function Rail() {
  const { t } = useTranslation();
  const page = useApp((s) => s.page);
  const editing = useApp((s) => s.editing);
  const scope = useScope();
  const wait = useApp((s) => s.sessions.some((x) => x.projectId === scope?.id && x.state === 'waiting'));
  if (!scope) return null;
  return (
    <nav className="rail" aria-label={scope.name}>
      <small className="rail-head" title={scope.name}>
        {shortName(scope.name)}
      </small>
      <RailButton
        tour="projects"
        icon="code"
        label={t('nav.code')}
        name={t('short.code')}
        on={page === 'project' || editing === scope.id}
        mark={wait}
        run={() => openProject(scope.id)}
      />
      {OWN.map(([key, icon, label]) => (
        <RailButton
          key={key}
          tour={key === 'usage' ? 'space-usage' : key}
          icon={icon}
          label={t(label)}
          name={t(`short.${key}`)}
          on={page === key && !editing}
          run={() => set({ page: key, editing: null, pull: null })}
        />
      ))}
    </nav>
  );
}

function Start() {
  const { t } = useTranslation();
  const project = useProject();
  const ais = useApp((s) => s.ais);
  const ai = preferredAi(project);
  const actions: [string, string, string, () => void][] = [
    ['go-to-file', t('start.file'), keys('P'), () => set({ palette: 'files' })],
    ['search', t('search.placeholder'), keys('Shift+F'), () => set({ side: true, sideView: 'search' })],
    ['terminal', t('term.new'), keys('J'), () => void newTerminal()],
    ['source-control', t('start.changes'), keys('Shift+G'), () => set({ aux: true })],
    ['folder-library', t('projects.switch'), keys('O'), () => set({ palette: 'projects' })],
  ];
  return (
    <div className="empty">
      <Motion name="orbit" size={104} />
      <p>{t('editor.start')}</p>
      {ai && ais.length > 0 && (
        <Button primary icon="add" onClick={() => startSession()}>
          {t('side.newSessionWith', { name: aiName(ai) })}
        </Button>
      )}
      <div className="quick">
        {actions.map(([icon, label, keys, run]) => (
          <button type="button" key={icon} className="row" onClick={run}>
            <Icon n={icon} c="mut" />
            <span className="grow ell">{label}</span>
            <Keys of={keys} />
          </button>
        ))}
      </div>
    </div>
  );
}
const NO_TABS: Tab[] = [];
/** Usual size of each panel, in pixels, until the person changes it. */
const SIZE = { side: 280, aux: 320, panel: 260 };
const overEmpty = (e: React.DragEvent) => {
  if (e.dataTransfer.types.some((x) => x === DRAG || x === TAB)) e.preventDefault();
};
const dropEmpty = (e: React.DragEvent) => {
  const path = e.dataTransfer.getData(DRAG);
  const tab = e.dataTransfer.getData(TAB);
  if (path) openFile(path);
  else if (tab) openTab(JSON.parse(tab) as Tab);
};
/** The editor is most of the code of the interface, so the window does not wait for it. */
const AreaView = lazy(() => import('./parts/Groups').then((m) => ({ default: m.AreaView })));
function Workbench() {
  const { t } = useTranslation();
  const project = useProject();
  const tabs = useApp((s) => s.tabs[s.projectId ?? ''] ?? NO_TABS);
  const grid = useApp((s) => s.grids[s.projectId ?? '']);
  const side = useApp((s) => s.side);
  const aux = useApp((s) => s.aux);
  const panel = useApp((s) => s.panel);
  const sizes = useApp((s) => s.sizes);
  useEffect(() => {
    if (project) void call('projects.watch', { id: project.id }).catch(() => {});
  }, [project]);
  if (!project) return <Home />;
  return (
    <div className="work">
      {side && (
        <>
          <aside
            className="card side"
            aria-label={t('nav.sidebar')}
            style={{ flexBasis: sizes.side ?? SIZE.side }}
          >
            <Side key={project.id} project={project} />
          </aside>
          <Sash
            id="side"
            label={t('nav.resize')}
            axis="x"
            target="before"
            min={190}
            max={620}
            leave={280}
            onHide={() => set({ side: false })}
          />
        </>
      )}
      <div className="center">
        <div className="groups">
          {grid && tabs.length > 0 ? (
            <Suspense fallback={<Skeleton shape="lines" />}>
              <AreaView area={grid.root} tabs={tabs} focus={grid.focus} />
            </Suspense>
          ) : (
            <section className="card group" onDragOver={overEmpty} onDrop={dropEmpty}>
              <Start />
            </section>
          )}
        </div>
        {panel && (
          <>
            <Sash
              id="panel"
              label={t('nav.resize')}
              axis="y"
              target="after"
              min={110}
              max={1200}
              leave={120}
              onHide={() => set({ panel: false })}
            />
            <div className="card panelbox" style={{ flexBasis: sizes.panel ?? SIZE.panel }}>
              <Panel />
            </div>
          </>
        )}
      </div>
      {aux && (
        <>
          <Sash
            id="aux"
            label={t('nav.resize')}
            axis="x"
            target="after"
            min={220}
            max={720}
            leave={280}
            onHide={() => set({ aux: false })}
          />
          <aside
            className="card aux"
            aria-label={t('nav.changes')}
            style={{ flexBasis: sizes.aux ?? SIZE.aux }}
          >
            <Changes key={project.id} project={project} />
          </aside>
        </>
      )}
    </div>
  );
}

function Status() {
  const { t } = useTranslation();
  const project = useProject();
  const page = useApp((s) => s.page);
  const repos = useRepos(project);
  // With several, the one of the file in use.
  const file = useApp((s) => (project && s.active[project.id])?.match(/^file:(.*)/s)?.[1]);
  const main = repos?.length === 1 ? repos[0] : repos?.find((r) => file && isIn(r, file));
  const touched = useApp((s) => s.touched[main ?? '']);
  const { data } = useLoad(async () => (main ? call('git.status', { path: main }) : null), [main, touched]);
  const progress = useApp((s) => s.progress);
  const waiting = useApp((s) => s.sessions.find((x) => x.state === 'waiting'));
  const waitingCount = useApp((s) => s.sessions.filter((x) => x.state === 'waiting').length);
  const working = useApp((s) => s.sessions.filter((x) => x.state === 'working').length);
  const place = useApp((s) => s.place);
  return (
    <footer className="status">
      {project && page === 'project' && (
        <>
          <button type="button" title={t('projects.switch')} onClick={() => set({ palette: 'projects' })}>
            <Icon n="root-folder" /> <b>{project.name}</b>
          </button>
          {!main && repos && repos.length > 1 && (
            <button
              type="button"
              className="mut"
              title={t('nav.changes')}
              onClick={() => set((s) => ({ aux: !s.aux }))}
            >
              <Icon n="repo" /> {t('project.repos', { count: repos.length })}
            </button>
          )}
          {data?.isGit && (
            <button
              type="button"
              className="mut"
              title={t('nav.changes')}
              onClick={() => set((s) => ({ aux: !s.aux }))}
            >
              <Icon n="git-branch" /> {data.branch ?? t('git.detached')}
              {data.ahead > 0 && (
                <>
                  <Icon n="arrow-up" />
                  {data.ahead}
                </>
              )}
              {data.behind > 0 && (
                <>
                  <Icon n="arrow-down" />
                  {data.behind}
                </>
              )}
            </button>
          )}
        </>
      )}
      <span className="sp" />
      {waiting && (
        <button type="button" className="warn" onClick={() => void openSession(waiting)}>
          <Icon n="bell-dot" /> {t('status.waiting', { count: waitingCount })}
        </button>
      )}
      {working > 0 && (
        <button type="button" className="mut" onClick={() => goEverywhere('parallel')}>
          <Icon n="loading" c="spin" /> {t('status.working', { count: working })}
        </button>
      )}
      {place && page === 'project' && (
        <>
          <span className="mut num">{t('status.place', { line: place.line, column: place.column })}</span>
          <span className="mut">{place.language}</span>
        </>
      )}
      {progress.total > 0 && progress.done < progress.total && (
        <span className="mut">{t('home.indexing', progress)}</span>
      )}
    </footer>
  );
}

/** Unsaved files and running sessions stop the window from closing until the person decides. */
function useLeaving() {
  useEffect(() => {
    let sure = false;
    const leave = (e: BeforeUnloadEvent) => {
      const { dirty, sessions } = get();
      const files = Object.keys(dirty).map((d) => d.slice(5));
      const busy = sessions.some((s) => s.termId && (s.state === 'working' || s.state === 'waiting'));
      if (sure || (!files.length && !busy)) return;
      e.preventDefault();
      void ask({
        title: i18n.t(files.length ? 'editor.quit' : 'session.quit'),
        text: [busy && i18n.t('session.quitText'), ...files].filter(Boolean).join('\n'),
        yes: i18n.t('editor.quitYes'),
        danger: true,
      }).then((v) => {
        if (v === null) return;
        sure = true;
        window.close();
      });
    };
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('beforeunload', leave);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('beforeunload', leave);
    };
  }, []);
}

const VIEWS: Record<Page, () => React.ReactNode> = {
  home: Home,
  projects: Projects,
  project: Workbench,
  parallel: Parallel,
  pulls: Pulls,
  kit: Kit,
  usage: UsagePage,
  sessions: SpaceSessions,
  git: SpaceGit,
  terms: SpaceTerms,
  settings: SettingsPage,
};

export function App() {
  const { t } = useTranslation();
  const ready = useApp((s) => s.ready);
  const welcomed = useApp((s) => s.settings.welcomed);
  const page = useApp((s) => s.page);
  const editing = useApp((s) => s.editing);
  const platform = useApp((s) => s.info.platform);
  const palette = useApp((s) => s.palette);
  const help = useApp((s) => s.help);
  const inProject = page === 'project' && !editing;
  const inSpace = useInSpace();
  const layout = useApp((s) => `${Number(s.side)}${Number(s.panel)}${Number(s.aux)}`);
  const [over, setOver] = useState(false);
  useLeaving();
  const View = VIEWS[page];
  if (!ready)
    return (
      <div className={cx('app', platform)}>
        <header className="title" />
        <div className="body">
          <nav className="rail" />
          <main>
            <div className="card scr page">
              <Skeleton shape="tiles" n={4} />
              <Skeleton />
            </div>
          </main>
        </div>
      </div>
    );
  const drop = (e: React.DragEvent) => {
    e.preventDefault();
    setOver(false);
    const paths = [...e.dataTransfer.files].map((f) => window.studio.pathOf(f)).filter(Boolean);
    if (!paths.length) return;
    void attempt(async () => {
      const found = await call('projects.inspect', { paths });
      const folders = found.filter((f) => f.exists).map((f) => f.path);
      if (folders.length) set((s) => ({ editing: s.editing ?? 'new', newFolders: folders }));
    });
  };
  return (
    <div
      className={cx('app', platform, over && 'over')}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        setOver(!takesFiles(e));
      }}
      onDragLeave={(e) => e.relatedTarget === null && setOver(false)}
      onDrop={drop}
    >
      <header className="title">
        <span className="left">
          <span className="logo">
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
              <circle
                cx="12"
                cy="12"
                r="9"
                fill="none"
                stroke="var(--brand)"
                strokeWidth="2"
                strokeDasharray="42 15"
                transform="rotate(-50 12 12)"
              />
              <circle cx="12" cy="12" r="3.2" fill="var(--accent)" />
            </svg>
            <span>CodePilot</span>
          </span>
          {welcomed && <Scope />}
        </span>
        {welcomed && <Strip />}
        <span className="tools">
          {welcomed && inProject && (
            <>
              <IconButton
                icon="layout-sidebar-left"
                label={t('nav.sidebar')}
                on={layout[0] === '1'}
                onClick={() => set((s) => ({ side: !s.side }))}
              />
              <IconButton
                icon="layout-panel"
                label={t('nav.terminal')}
                on={layout[1] === '1'}
                onClick={() => set((s) => ({ panel: !s.panel }))}
              />
              <IconButton
                icon="layout-sidebar-right"
                label={t('nav.changes')}
                on={layout[2] === '1'}
                onClick={() => set((s) => ({ aux: !s.aux }))}
              />
            </>
          )}
        </span>
      </header>
      {welcomed ? (
        <div className={cx('body', !inSpace && 'solo')}>
          <Nav />
          {inSpace && <Rail />}
          <main>
            <Guard id={`${page}${editing}`}>
              {editing ? <ProjectForm key={editing} id={editing} /> : <View />}
            </Guard>
          </main>
        </div>
      ) : (
        <Welcome />
      )}
      <Status />
      {palette && <Palette key={palette} mode={palette} />}
      {help === 'tour' && welcomed && <Tour />}
      {help === 'keys' && <Shortcuts />}
      <QuestionDialog />
      <ContextMenu />
      <Notice />
      <UpdateCard />
      <Bubbles />
    </div>
  );
}
