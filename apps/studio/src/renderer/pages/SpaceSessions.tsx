/** Every conversation of the space chosen on the left, to find one by its state, branch or words. */
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Session } from '../../shared/contract';
import { SessionRow } from '../parts/Side';
import { Button, Empty, Icon, SearchField, Segmented } from '../parts/ui';
import { runTask, set, startApart, startSession, useApp, useScope } from '../state';
import { About } from './Home';

type Show = 'all' | 'open' | 'waiting';
const ORDER: Record<Session['state'], number> = { waiting: 0, working: 1, ready: 2, elsewhere: 3, paused: 4 };
const NONE = '';

export function SpaceSessions() {
  const { t } = useTranslation();
  const scope = useScope();
  const all = useApp((s) => s.sessions);
  const [show, setShow] = useState<Show>('all');
  const [words, setWords] = useState('');
  const [branch, setBranch] = useState(NONE);
  const mine = useMemo(() => all.filter((s) => s.projectId === scope?.id), [all, scope?.id]);
  const branches = useMemo(
    () => [...new Set(mine.map((s) => s.branch).filter((b): b is string => Boolean(b)))].sort(),
    [mine],
  );
  const list = useMemo(() => {
    const q = words.trim().toLowerCase();
    return mine
      .filter((s) => show === 'all' || (show === 'open' ? Boolean(s.termId) : s.state === 'waiting'))
      .filter((s) => !branch || s.branch === branch)
      .filter((s) => !q || s.title.toLowerCase().includes(q))
      .sort((a, b) => ORDER[a.state] - ORDER[b.state] || b.updatedAt - a.updatedAt);
  }, [mine, show, branch, words]);
  if (!scope) return null;
  const count = (f: Show) =>
    f === 'all' ? mine.length : mine.filter((s) => (f === 'open' ? s.termId : s.state === 'waiting')).length;
  return (
    <div className="card scr page narrow">
      <div className="h2row">
        <h1>
          {t('nav.sessions')} <span className="mut num">{mine.length}</span>
        </h1>
        <About />
        <span className="sp" />
        <Button icon="git-branch" onClick={() => void startApart(scope.id)}>
          {t('apart.new')}
        </Button>
        <Button icon="add" primary onClick={() => void startSession({ projectId: scope.id })}>
          {t('side.newSession')}
        </Button>
      </div>
      <div className="chips tasks" role="group" aria-label={t('tasks.title')}>
        {(scope.tasks ?? []).map((x) => (
          <button
            key={x.name}
            type="button"
            className="chip"
            title={x.prompt}
            onClick={() => void runTask(scope.id, x)}
          >
            <Icon n="tasklist" /> {x.name}
          </button>
        ))}
        <button type="button" className="chip ghost" onClick={() => set({ editing: scope.id })}>
          <Icon n={scope.tasks?.length ? 'edit' : 'add'} />{' '}
          {t(scope.tasks?.length ? 'tasks.edit' : 'tasks.add')}
        </button>
      </div>
      <div className="filters">
        <Segmented
          label={t('nav.sessions')}
          value={show}
          onChange={setShow}
          options={[
            ['all', `${t('sessions.all')} ${count('all')}`, 'list-flat'],
            ['open', `${t('sessions.open')} ${count('open')}`, 'play-circle'],
            ['waiting', `${t('sessions.waiting')} ${count('waiting')}`, 'bell'],
          ]}
        />
        <SearchField
          aria-label={t('sessions.find')}
          placeholder={t('sessions.find')}
          value={words}
          onChange={(e) => setWords(e.target.value)}
        />
      </div>
      {branches.length > 1 && (
        <div className="chips" role="group" aria-label={t('sessions.branch')}>
          {[NONE, ...branches].map((b) => (
            <button
              key={b || 'all'}
              type="button"
              className={b === branch ? 'chip on' : 'chip'}
              aria-pressed={b === branch}
              onClick={() => setBranch(b)}
            >
              {b || t('sessions.anyBranch')}
            </button>
          ))}
        </div>
      )}
      {list.length ? (
        <div className="list">
          {list.map((s) => (
            <SessionRow key={s.id} s={s} />
          ))}
        </div>
      ) : (
        <Empty icon="comment-discussion" title={t('sessions.none')} />
      )}
    </div>
  );
}
