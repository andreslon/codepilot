/** Every project, made to work with hundreds: search first, what is in use on top. */
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { findProjects } from '../parts/Palette';
import { ago, cx, Icon, IconButton, openMenu, SearchField } from '../parts/ui';
import { byActivity, openProject, removeProject, set, startSession, useApp, type ProjectRow } from '../state';
import { Suggest } from './Home';

const PAGE = 100;
/** Waiting or working first, then terminals open, then the last use. */
function Status({ state, running, sessions, lastAt }: Omit<ProjectRow, 'project'>) {
  const { t } = useTranslation();
  if (state)
    return (
      <span className={cx('ell', state === 'waiting' ? 'warn' : 'mut')}>
        <Icon n={state === 'waiting' ? 'bell-dot' : 'loading'} c={cx(state === 'working' && 'spin')} />{' '}
        {t(`state.${state}`)}
      </span>
    );
  if (running)
    return (
      <span className="ell live">
        <span className="dot" /> {t('projects.running', { count: running })}
      </span>
    );
  return (
    <span className="ell mut">
      {lastAt > 0 && `${t('home.sessions', { count: sessions })} · ${ago(lastAt)}`}
    </span>
  );
}
export function Projects() {
  const { t } = useTranslation();
  const projects = useApp((s) => s.projects);
  const sessions = useApp((s) => s.sessions);
  const terms = useApp((s) => s.terms);
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const rows = useMemo(() => byActivity(projects, sessions, terms), [projects, sessions, terms]);
  const found = useMemo(() => findProjects(rows, query), [rows, query]);
  return (
    <div className="card scr page">
      <div className="h2row">
        <h1>
          {t('nav.projects')} {projects.length > 0 && <span className="mut num">{projects.length}</span>}
        </h1>
      </div>
      {!projects.length && <p className="mut">{t('home.emptyText')}</p>}
      {projects.length > 0 && (
        <SearchField
          className="find-project"
          clearable
          autoFocus
          aria-label={t('projects.find')}
          placeholder={t('projects.find')}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setLimit(PAGE);
          }}
          onKeyDown={(e) => e.key === 'Enter' && found[0] && openProject(found[0].project.id)}
        />
      )}
      {projects.length > 0 && !found.length && <p className="mut">{t('search.none')}</p>}
      {found.slice(0, limit).map(({ project: p, state, sessions: n, lastAt, running }) => (
        <div key={p.id} className="prow">
          <button
            type="button"
            onClick={() => openProject(p.id)}
            onContextMenu={(e) =>
              openMenu(e, [
                {
                  label: t('side.newSession'),
                  icon: 'add',
                  run: () => void startSession({ projectId: p.id }),
                },
                { label: t('project.edit'), icon: 'edit', run: () => set({ editing: p.id }) },
                { label: t('project.remove'), icon: 'trash', run: () => void removeProject(p) },
              ])
            }
          >
            <b className="ell named">
              <Icon n={p.folders.length > 1 ? 'root-folder' : 'folder'} c="mut" /> {p.name}
            </b>
            <span className="mut mono ell">
              {p.folders[0]}
              {p.folders.length > 1 && ` +${p.folders.length - 1}`}
            </span>
            <Status state={state} running={running} sessions={n} lastAt={lastAt} />
          </button>
          <IconButton
            icon="edit"
            label={`${t('project.edit')}: ${p.name}`}
            onClick={() => set({ editing: p.id })}
          />
          <IconButton
            icon="trash"
            label={`${t('project.remove')}: ${p.name}`}
            onClick={() => void removeProject(p)}
          />
        </div>
      ))}
      {found.length > limit && (
        <button type="button" className="link pad" onClick={() => setLimit(limit + PAGE)}>
          {t('common.more', { count: found.length - limit })}
        </button>
      )}
      {!query && <Suggest />}
    </div>
  );
}
