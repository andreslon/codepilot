/** Spaces on the left edge, as workspaces in a chat app: one click to change, and what each one is doing. */
import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { Outputs, Project } from '../../shared/contract';
import { call } from '../api';
import {
  byActivity,
  get,
  openProject,
  removeProject,
  runTask,
  set,
  startSession,
  useApp,
  type Page,
} from '../state';
import { cx, Icon, openMenu } from './ui';

/** Names longer than this end with an ellipsis, so every tile is as wide as the others. */
const SHORT = 8;
export const shortName = (name: string): string =>
  name.length > SHORT ? `${name.slice(0, SHORT - 1).trimEnd()}…` : name;
/** One or two letters: the first of the first two words, or the first two of a single word. */
export function initials(name: string): string {
  const words = name.split(/[\s_.-]+/).filter(Boolean);
  const first = words[0] ?? '?';
  const second = words[1];
  return (second ? `${first.charAt(0)}${second.charAt(0)}` : first.slice(0, 2)).toUpperCase();
}
/** A steady colour for each space, from its id, among a few calm hues. */
const HUES = [262, 200, 160, 30, 330, 100, 220, 0];
export const hueOf = (id: string): number =>
  HUES[[...id].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7) % HUES.length] ?? 0;

/** Pages that every space has, so changing space keeps the page. */
const SAME: Page[] = ['sessions', 'git', 'terms', 'pulls', 'kit', 'usage'];

type Checks = Outputs['github.checks'];
/** How often the checks of GitHub are asked again: they take minutes. */
const EVERY = 120_000;
/** The checks of the branch in use in each space, asked again now and then and when the window comes back. */
function useChecks(): Checks {
  const [checks, setChecks] = useState<Checks>({});
  useEffect(() => {
    const load = () => void call('github.checks').then(setChecks, () => {});
    load();
    const timer = setInterval(load, EVERY);
    window.addEventListener('focus', load);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', load);
    };
  }, []);
  return checks;
}

function Tile({
  p,
  on,
  state,
  running,
  ci,
}: {
  p: Project;
  on: boolean;
  state: string | null;
  running: number;
  ci: Checks[string] | undefined;
}) {
  const { t } = useTranslation();
  let status = running ? t('projects.running', { count: running }) : '';
  if (state) status = t(`state.${state}`);
  // Only checks that need a look show: passing ones stay quiet.
  const shown = ci === 'failed' || ci === 'running' ? ci : null;
  if (shown) status = [status, t(`ci.${shown}`)].filter(Boolean).join(' · ');
  return (
    <button
      type="button"
      className={cx('space', on && 'on')}
      title={[p.name, status].filter(Boolean).join(' · ')}
      aria-label={[p.name, status].filter(Boolean).join(', ')}
      aria-current={on}
      onClick={() => {
        const { page, everything, editing } = get();
        if (!everything && !editing && SAME.includes(page))
          set({ projectId: p.id, editing: null, pull: null });
        else openProject(p.id);
      }}
      onContextMenu={(e) =>
        openMenu(e, [
          { label: t('side.newSession'), icon: 'add', run: () => void startSession({ projectId: p.id }) },
          ...(p.tasks ?? []).map((x) => ({
            label: x.name,
            icon: 'tasklist',
            run: () => void runTask(p.id, x),
          })),
          { label: t('project.edit'), icon: 'edit', run: () => set({ editing: p.id }) },
          { label: t('project.remove'), icon: 'trash', run: () => void removeProject(p) },
        ])
      }
    >
      <span className="avatar" style={{ '--h': hueOf(p.id) } as React.CSSProperties}>
        {initials(p.name)}
        {(state || running > 0) && <i className={cx(state ?? 'running')} />}
        {shown && <b className={cx('ci', shown)} />}
      </span>
      <small>{shortName(p.name)}</small>
    </button>
  );
}

/** The left edge: the spaces, between what is about all of them. */
export function SpaceBar({
  top,
  bottom,
  active,
}: {
  top: ReactNode;
  bottom: ReactNode;
  active: string | null;
}) {
  const { t } = useTranslation();
  const projects = useApp((s) => s.projects);
  const sessions = useApp((s) => s.sessions);
  const terms = useApp((s) => s.terms);
  const adding = useApp((s) => s.editing === 'new');
  const checks = useChecks();
  // The order the person gave them, so a tile never moves under the mouse.
  const rows = new Map(byActivity(projects, sessions, terms).map((r) => [r.project.id, r]));
  return (
    <nav className="spacebar" aria-label={t('nav.projects')}>
      {top}
      <span className="spacebar-line" />
      <div className="spaces">
        {projects.map((p) => {
          const r = rows.get(p.id);
          return (
            <Tile
              key={p.id}
              p={p}
              on={active === p.id}
              state={r?.state ?? null}
              running={r?.running ?? 0}
              ci={checks[p.id]}
            />
          );
        })}
      </div>
      <button
        type="button"
        className={cx('space add', adding && 'on')}
        title={t('nav.addProject')}
        aria-label={t('nav.addProject')}
        onClick={() => set({ editing: 'new', newFolders: [] })}
      >
        <span className="avatar">
          <Icon n="add" />
        </span>
      </button>
      <span className="spacebar-line" />
      {bottom}
    </nav>
  );
}
