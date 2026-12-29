/** Pull requests of the open project, or of all of them. */
import { useState } from 'react';
import { Badge } from '../../affect/badge';
import { useTranslation } from 'react-i18next';
import type { PullRow } from '../../../shared/contract';
import { call, useLoad } from '../../api';
import { attempt, useApp, openPull, useScope, goEverywhere } from '../../state';
import { ago, Button, Failed, H2, Icon, Link, Segmented, Skeleton, Empty, SearchField } from '../../parts/ui';
import { About, SeeAll } from '../Home';
import { GitHubForm, tokenFor } from '../Settings';

const forYou = (p: PullRow) => p.requested || (p.assigned && !p.mine);
const FILTERS = {
  you: forYou,
  mine: (p: PullRow) => p.mine,
  all: () => true,
};
type Filter = keyof typeof FILTERS;
/** Repositories drawn at once. The search finds the rest. */
const MAX = 40;

function Row({ p }: { p: PullRow }) {
  const { t } = useTranslation();
  return (
    <button type="button" className="row two" onClick={() => openPull(p)}>
      <Icon n={p.draft ? 'git-pull-request-draft' : 'git-pull-request'} c={p.draft ? 'mut' : 'ok'} />
      <span className="grow">
        <span className="ell">{p.title}</span>
        <small className="mut ell">
          #{p.number} · {p.author} · {ago(p.updatedAt)}
        </small>
      </span>
      {p.draft && <Badge>{t('pulls.draft')}</Badge>}
      {p.assigned && !p.mine && <Badge>{t('pulls.assigned')}</Badge>}
      {p.requested && <Badge tone="info">{t('pulls.asked')}</Badge>}
      <Icon n="chevron-right" c="mut" />
    </button>
  );
}
function Repo({ repo, list }: { repo: string; list: PullRow[] }) {
  const { t } = useTranslation();
  const scope = useScope();
  const project = useApp((s) => s.projects.find((x) => x.id === list[0]?.projectId));
  return (
    <section className="prs">
      <header>
        <Icon n="repo" c="mut" />
        <b className="ell">{repo}</b>
        <span className="mut num">{list.length}</span>
        <span className="sp" />
        {!scope && <span className="mut ell">{project?.name ?? t('pulls.noProject')}</span>}
      </header>
      {list.map((p) => (
        <Row key={p.number} p={p} />
      ))}
    </section>
  );
}
/** GitHub says "not found" for what a token cannot see. This says what to do about it. */
function NoAccess({ repos, onDone }: { repos: string[]; onDone: () => void }) {
  const { t } = useTranslation();
  const owners = [...Map.groupBy(repos, (r) => r.split('/')[0] ?? r)];
  return (
    <details className="prs denied" open>
      <summary>
        <Icon n="lock" c="warn" />
        <b className="grow">{t('pulls.failed', { count: repos.length })}</b>
        <Icon n="chevron-down" c="mut" />
      </summary>
      <p className="mut">{t('pulls.failedText')}</p>
      {owners.map(([owner, list]) => (
        <div key={owner} className="row two">
          <Icon n="organization" c="mut" />
          <span className="grow">
            <span className="ell">{owner}</span>
            <small className="mut ell">{list.map((r) => r.slice(owner.length + 1)).join(', ')}</small>
          </span>
          <Link url={tokenFor(owner)}>{t('pulls.tokenFor', { owner })}</Link>
        </div>
      ))}
      <GitHubForm onDone={onDone} />
    </details>
  );
}
export function PullList() {
  const { t } = useTranslation();
  const scope = useScope();
  const projects = useApp((s) => s.projects);
  const [filter, setFilter] = useState<Filter | null>(null);
  const [query, setQuery] = useState('');
  const status = useLoad(() => call('github.status'), []);
  const login = status.data?.login;
  const { data, error, loading, reload } = useLoad(
    async () => (login ? call('github.pulls', { projectId: scope?.id ?? null }) : null),
    [login, projects, scope?.id],
  );
  const rejected = login !== undefined && error?.code === 'badToken';
  // Another token can be of the same person, so the name alone would not load the list again.
  const again = () => {
    status.reload();
    reload();
  };
  const pulls = rejected ? [] : (data?.pulls ?? []);
  const count = (f: Filter) => pulls.filter(FILTERS[f]).length;
  // It starts with what waits for the person, when there is something.
  const now = filter ?? (count('you') ? 'you' : 'all');
  const q = query.trim().toLowerCase();
  const shown = pulls
    .filter(FILTERS[now])
    .filter((p) => !q || `${p.title} ${p.repo} #${p.number} ${p.author}`.toLowerCase().includes(q));
  const repos = [...Map.groupBy(shown, (p) => p.repo)];
  return (
    <div className="card scr page mid">
      <div className="h2row">
        <h1>{t('pulls.title')}</h1>
        <About />
        <span className="sp" />
        {login && (
          <Button icon="settings-gear" onClick={() => goEverywhere('settings')}>
            {t('pulls.tokens')}
          </Button>
        )}
        {login && (
          <Button icon="refresh" busy={loading} disabled={loading} onClick={reload}>
            {t('common.refresh')}
          </Button>
        )}
      </div>
      {!status.loading && !login && (
        <section>
          <H2 icon="github">{t('pulls.connect')}</H2>
          <p className="mut">{t('pulls.connectText')}</p>
          <GitHubForm onDone={status.reload} />
        </section>
      )}
      {rejected && (
        <section>
          <H2 icon="warning">{t('pulls.rejected')}</H2>
          <p className="mut">{t('pulls.rejectedText')}</p>
          <GitHubForm onDone={again} />
          <Button icon="trash" onClick={() => attempt(() => call('github.disconnect')).then(again)}>
            {t('settings.disconnect')}
          </Button>
        </section>
      )}
      {error && !data && !rejected && <Failed error={error} retry={reload} />}
      {(status.loading ? !status.data : login && !data && !error) && <Skeleton shape="cards" />}
      {pulls.length > 0 && (
        <div className="btns tools">
          <Segmented
            label={t('pulls.title')}
            value={now}
            onChange={setFilter}
            options={[
              ['you', `${t('pulls.you')} ${count('you')}`, 'eye'],
              ['mine', `${t('pulls.mine')} ${count('mine')}`, 'account'],
              ['all', `${t('pulls.all')} ${pulls.length}`, 'git-pull-request'],
            ]}
          />
          <SearchField
            className="grow"
            clearable
            aria-label={t('pulls.find')}
            placeholder={t('pulls.find')}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
      )}
      {repos.slice(0, MAX).map(([repo, list]) => (
        <Repo key={repo} repo={repo} list={list} />
      ))}
      {repos.length > MAX && <p className="mut">{t('pulls.more', { count: repos.length - MAX })}</p>}
      {data && !rejected && !shown.length && (
        <Empty motion="branch" title={t(pulls.length ? 'pulls.noMatch' : 'pulls.none')} action={<SeeAll />} />
      )}
      {data && !rejected && data.failed.length > 0 && <NoAccess repos={data.failed} onDone={reload} />}
    </div>
  );
}
