/** The files of a commit. */
import { useTranslation } from 'react-i18next';
import { call, useLoad } from '../../api';
import { errorText, openTab, type Tab } from '../../state';
import { baseName } from '../../paths';
import { FileIcon, H2, Skeleton } from '../../parts/ui';

export function CommitTab({ tab }: { tab: Extract<Tab, { kind: 'commit' }> }) {
  const { t } = useTranslation();
  const { data, error } = useLoad(
    () => call('git.commitFiles', { path: tab.repo, sha: tab.sha }),
    [tab.repo, tab.sha],
  );
  return (
    <div className="scr page">
      <h1>{tab.subject}</h1>
      <p className="mut mono">{tab.sha.slice(0, 12)}</p>
      {error && <p className="bad">{errorText(error)}</p>}
      <section>
        <H2 icon="files">{data ? t('pulls.files', { count: data.length }) : t('git.changes')}</H2>
        {!data && !error && <Skeleton />}
        {data?.map((c) => (
          <button
            type="button"
            key={c.file}
            className="row"
            onClick={() => openTab({ kind: 'diff', repo: tab.repo, file: c.file, sha: tab.sha })}
          >
            <FileIcon name={baseName(c.file)} />
            <span className="ell grow mono">{c.file}</span>
            <span className={`mk m-${c.status}`}>{c.status}</span>
          </button>
        ))}
      </section>
    </div>
  );
}
