/** The changes and the history of the space chosen on the left, with room for both. */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Select } from '../affect/select';
import { Changes, History } from '../parts/Changes';
import { Empty, Icon, Skeleton } from '../parts/ui';
import { baseName } from '../paths';
import { useRepos, useScope } from '../state';

export function SpaceGit() {
  const { t } = useTranslation();
  const scope = useScope();
  const repos = useRepos(scope);
  const [pick, setPick] = useState<string | null>(null);
  if (!scope) return null;
  const repo = repos?.find((r) => r === pick) ?? repos?.[0];
  return (
    <div className="gitpage">
      <section className="card aux">
        <Changes project={scope} alone />
      </section>
      <section className="card history">
        <div className="head">
          <h2 className="ell">
            <Icon n="history" /> {t('git.history')}
          </h2>
          <span className="sp" />
          {(repos?.length ?? 0) > 1 && repo && (
            <Select
              aria-label={t('project.folders')}
              value={repo}
              onChange={setPick}
              options={(repos ?? []).map((r) => ({ value: r, label: baseName(r), icon: <Icon n="repo" /> }))}
            />
          )}
        </div>
        <div className="scr">
          {!repos && <Skeleton n={8} />}
          {repos?.length === 0 && <Empty icon="source-control" title={t('git.none')} />}
          {repo && <History key={repo} path={repo} />}
        </div>
      </section>
    </div>
  );
}
