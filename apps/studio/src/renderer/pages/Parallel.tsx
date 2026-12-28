/** Every open session side by side, in as many columns as the person wants. */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SessionView } from '../parts/Session';
import { Segmented, Empty } from '../parts/ui';
import { useApp, useScope } from '../state';
import { About, Recent, SeeAll } from './Home';

const SAVED = 'studio.columns';
export function Parallel() {
  const { t } = useTranslation();
  const [columns, setColumns] = useState(Number(localStorage.getItem(SAVED)) || 0);
  const scope = useScope();
  const ids = useApp((s) =>
    s.sessions
      .filter((x) => x.termId && (!scope || x.projectId === scope.id))
      .sort((a, b) => a.startedAt - b.startedAt)
      .map((x) => x.id)
      .join('|'),
  );
  const elsewhere = useApp((s) => s.sessions.some((x) => x.termId && x.projectId !== scope?.id));
  const list = ids ? ids.split('|') : [];
  if (!list.length)
    return (
      <div className="card scr page narrow">
        <h1>{t('nav.parallel')}</h1>
        <About />
        <Empty motion="windows" title={t('parallel.empty')} action={elsewhere && <SeeAll />} />
        <section>
          <Recent limit={10} />
        </section>
      </div>
    );
  return (
    <div className="parallel">
      <div className="h2row">
        <h1>
          {t('nav.parallel')} <span className="mut num">{list.length}</span>
        </h1>
        <About />
        <span className="sp" />
        <Segmented
          label={t('parallel.columns')}
          value={columns}
          onChange={(n) => {
            localStorage.setItem(SAVED, String(n));
            setColumns(n);
          }}
          options={[
            [0, t('parallel.auto'), 'layout'],
            [1, '1'],
            [2, '2'],
            [3, '3'],
          ]}
        />
      </div>
      <div
        className="grid"
        style={columns ? { gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` } : undefined}
      >
        {list.map((id) => (
          <section key={id} className="card">
            <SessionView id={id} compactHead focus={false} />
          </section>
        ))}
      </div>
    </div>
  );
}
