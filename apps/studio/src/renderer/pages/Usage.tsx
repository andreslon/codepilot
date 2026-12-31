/** Usage dashboard. Every number comes from the session files of this computer. */
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { About, SeeAll } from './Home';
import type { Budget, Usage } from '../../shared/contract';
import { call, useLoad } from '../api';
import i18n from '../i18n';
import { useApp, useScope } from '../state';
import { AdviceList } from './Home';
import { AiMark, aiName, compact, H2, Icon, Segmented, whole, Failed, Skeleton, cx } from '../parts/ui';

const SERIES = ['var(--c1)', 'var(--c2)', 'var(--c3)', 'var(--c4)'];
const OTHER = 'var(--c-other)';
const short = (m: string) => m.replace(/^claude-/, '');
const dayName = (d: string, o: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' }) =>
  new Intl.DateTimeFormat(i18n.language, { ...o, timeZone: 'UTC' }).format(new Date(d));
const percent = (n: number, sign = false) =>
  new Intl.NumberFormat(i18n.language, {
    style: 'percent',
    maximumFractionDigits: 0,
    ...(sign ? { signDisplay: 'exceptZero' } : {}),
  }).format(n);

/** A round number at or above the largest value. */
export function ceiling(n: number): number {
  if (n <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(n));
  return ([1, 2, 4, 5, 10].find((m) => m * p >= n) ?? 10) * p;
}
function Tile({
  icon,
  label,
  value,
  was,
  now,
  hint,
}: {
  icon: string;
  label: string;
  value: string;
  was?: number;
  now?: number;
  hint?: string;
}) {
  const { t } = useTranslation();
  return (
    <div className="tile">
      <span className="mut">
        <Icon n={icon} /> {label}
      </span>
      <strong>{value}</strong>
      {was !== undefined && now !== undefined && was > 0 && (
        <small className="mut">{t('usage.vs', { value: percent(now / was - 1, true) })}</small>
      )}
      {hint && <small className="mut">{hint}</small>}
    </div>
  );
}
function Days({ u }: { u: Usage }) {
  const { t } = useTranslation();
  const [table, setTable] = useState(false);
  const [at, setAt] = useState<number | null>(null);
  const names = u.models.map((m) => m.name);
  const top = names.length > 4 ? names.slice(0, 4) : names;
  const other = names.slice(top.length);
  const parts = (d: Usage['days'][number]) => [
    ...top.map((m, i) => ({ name: short(m), color: SERIES[i] as string, n: d.byModel[m] ?? 0 })),
    ...(other.length
      ? [
          {
            name: t('usage.otherModels'),
            color: OTHER,
            n: other.reduce((s, m) => s + (d.byModel[m] ?? 0), 0),
          },
        ]
      : []),
  ];
  const total = (d: Usage['days'][number]) => Object.values(d.byModel).reduce((a, b) => a + b, 0);
  const max = ceiling(Math.max(0, ...u.days.map(total)));
  const step = Math.ceil(u.days.length / 8);
  const hover = at === null ? null : u.days[at];
  return (
    <section>
      <div className="h2row">
        <H2 icon="graph">{t('usage.perDay')}</H2>
        <button type="button" className="link" onClick={() => setTable(!table)}>
          {t(table ? 'usage.chart' : 'usage.table')}
        </button>
      </div>
      {table ? (
        <div className="tablewrap tall">
          <table className="tb">
            <thead>
              <tr>
                <th>{t('usage.day')}</th>
                {parts(u.days[0] as Usage['days'][number]).map((p) => (
                  <th key={p.name} className="r">
                    {p.name}
                  </th>
                ))}
                <th className="r">{t('usage.total')}</th>
              </tr>
            </thead>
            <tbody>
              {[...u.days]
                .reverse()
                .filter(total)
                .map((d) => (
                  <tr key={d.day}>
                    <td>{dayName(d.day)}</td>
                    {parts(d).map((p) => (
                      <td key={p.name} className="r num">
                        {whole(p.n)}
                      </td>
                    ))}
                    <td className="r num">{whole(total(d))}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      ) : (
        <>
          <div className="chart" onMouseLeave={() => setAt(null)}>
            <div className="yaxis">
              {[1, 0.5, 0].map((f) => (
                <span key={f} style={{ bottom: `${f * 100}%` }}>
                  {compact(max * f)}
                </span>
              ))}
            </div>
            <div className="plot">
              {[1, 0.5, 0].map((f) => (
                <i key={f} className="line" style={{ bottom: `${f * 100}%` }} />
              ))}
              {u.days.map((d, i) => (
                <div key={d.day} className="col" onMouseEnter={() => setAt(i)}>
                  <div className="stack" style={{ height: `${(total(d) / max) * 100}%` }}>
                    {parts(d)
                      .filter((p) => p.n > 0)
                      .map((p) => (
                        <b key={p.name} style={{ background: p.color, flexGrow: p.n }} />
                      ))}
                  </div>
                  {i % step === 0 && <span className="xlabel">{dayName(d.day)}</span>}
                </div>
              ))}
              {hover && at !== null && (
                <div
                  className="tip"
                  style={
                    at > u.days.length / 2
                      ? { right: `${(1 - at / u.days.length) * 100 + 1}%` }
                      : { left: `${((at + 1) / u.days.length) * 100 + 1}%` }
                  }
                >
                  <b>{dayName(hover.day, { weekday: 'short', day: 'numeric', month: 'short' })}</b>
                  {parts(hover)
                    .filter((p) => p.n > 0)
                    .map((p) => (
                      <span key={p.name}>
                        <i style={{ background: p.color }} />
                        {p.name}
                        <em className="num">{compact(p.n)}</em>
                      </span>
                    ))}
                  <span>
                    {t('usage.prompts')}
                    <em className="num">{hover.prompts}</em>
                  </span>
                </div>
              )}
            </div>
          </div>
          <div className="legend">
            {u.days[0] &&
              parts(u.days[0]).map((p) => (
                <span key={p.name}>
                  <i style={{ background: p.color }} />
                  {p.name}
                </span>
              ))}
          </div>
        </>
      )}
    </section>
  );
}
function Bars({
  icon,
  title,
  rows,
}: {
  icon: string;
  title: string;
  rows: { key: string; label: string; n: number }[];
}) {
  const max = Math.max(1, ...rows.map((r) => r.n));
  return (
    <section>
      <H2 icon={icon}>{title}</H2>
      {rows.map((r) => (
        <div key={r.key} className="hbar" title={`${r.label}: ${whole(r.n)}`}>
          <span className="ell">{r.label}</span>
          <span className="track">
            <i style={{ width: `${(r.n / max) * 100}%` }} />
          </span>
          <span className="num">{compact(r.n)}</span>
        </div>
      ))}
    </section>
  );
}
function Hours({ hours }: { hours: number[][] }) {
  const { t } = useTranslation();
  const max = Math.max(1, ...hours.flat());
  // 2024-01-01 was a Monday.
  const day = (i: number, weekday: 'short' | 'long') => dayName(`2024-01-0${i + 1}`, { weekday });
  const [at, setAt] = useState('');
  /** The one the arrows are on. */
  const cell = useRef<[number, number]>(null);
  const say = (d: number, h: number) =>
    t('usage.cell', { when: `${day(d, 'long')} ${h}:00`, count: hours[d]?.[h] ?? 0 });
  return (
    <section>
      <H2 icon="clock">{t('usage.when')}</H2>
      <p className="mut" role="status">
        {at || t('usage.whenHint')}
      </p>
      <div
        className="heat"
        role="group"
        tabIndex={0}
        aria-label={t('usage.when')}
        onMouseLeave={() => setAt('')}
        onBlur={() => setAt('')}
        onKeyDown={(e) => {
          const [d = 0, h = 0] =
            { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key] ?? [];
          if (!d && !h) return;
          e.preventDefault();
          const next = cell.current
            ? [(cell.current[0] + d + 7) % 7, (cell.current[1] + h + 24) % 24]
            : [0, 0];
          cell.current = next as [number, number];
          setAt(say(cell.current[0], cell.current[1]));
        }}
      >
        {hours.map((row, d) => (
          <div key={d}>
            <span className="mut">{day(d, 'short')}</span>
            {row.map((n, h) => {
              const text = say(d, h);
              return (
                <i
                  key={h}
                  title={text}
                  onMouseEnter={() => setAt(text)}
                  style={
                    n
                      ? {
                          background: `color-mix(in srgb, var(--c1) ${Math.round(20 + 80 * Math.sqrt(n / max))}%, var(--sf2))`,
                        }
                      : undefined
                  }
                />
              );
            })}
          </div>
        ))}
        <div aria-hidden="true">
          <span />
          {Array.from({ length: 24 }, (_, h) => (
            <small key={h} className="mut">
              {h % 6 === 0 ? h : ''}
            </small>
          ))}
        </div>
      </div>
    </section>
  );
}
function Meter({ used, budget }: { used: number; budget: Budget }) {
  const { t } = useTranslation();
  const share = used / budget.tokens;
  let tone = 'ok';
  if (share >= 1) tone = 'bad';
  else if (share >= 0.8) tone = 'warn';
  return (
    <div
      className={cx('meter', tone)}
      role="meter"
      aria-valuenow={used}
      aria-valuemin={0}
      aria-valuemax={budget.tokens}
    >
      <span>
        {t('budget.meter', {
          used: compact(used),
          limit: compact(budget.tokens),
          period: t(`budget.${budget.per}In`),
        })}
      </span>
      <span className="bar-track">
        <span className="bar-fill" style={{ width: `${Math.min(100, share * 100)}%` }} />
      </span>
    </div>
  );
}
export function UsagePage() {
  const { t } = useTranslation();
  const projects = useApp((s) => s.projects);
  const updated = useApp((s) => s.sessions.reduce((n, x) => Math.max(n, x.updatedAt), 0));
  const [days, setDays] = useState(30);
  const scope = useScope();
  const projectId = scope?.id ?? null;
  const spent = useApp((s) => (projectId ? s.spent[projectId] : undefined));
  const {
    data: u,
    error,
    loading,
    reload,
  } = useLoad(() => call('usage.get', { days, projectId }), [days, projectId, updated, projects]);
  const money = (n: number) =>
    new Intl.NumberFormat(i18n.language, {
      style: 'currency',
      currency: 'USD',
      currencyDisplay: 'narrowSymbol',
      maximumFractionDigits: n < 100 ? 2 : 0,
    }).format(n);
  const read = u ? u.totals.cacheRead + u.totals.cacheWrite + u.totals.input : 0;
  return (
    <div className="card scr page">
      <div className="h2row">
        <h1>{t('usage.title')}</h1>
        <About />
        <span className="sp" />
        <Segmented
          label={t('usage.day')}
          value={days}
          onChange={setDays}
          options={[7, 30, 90].map((d) => [d, t('usage.days', { count: d })])}
        />
      </div>
      {scope?.budget && spent !== undefined && <Meter used={spent} budget={scope.budget} />}
      {error && !u && <Failed error={error} retry={reload} />}
      {!u && !error && (
        <>
          <Skeleton shape="tiles" n={6} />
          <Skeleton shape="cards" n={3} />
        </>
      )}
      {u && u.totals.sessions === 0 && (
        <>
          <p className="mut">{t('usage.none')}</p>
          <SeeAll />
        </>
      )}
      {u && u.totals.sessions > 0 && (
        <div className={cx('stackd', loading && 'stale')} aria-busy={loading}>
          <div className="tiles">
            <Tile
              icon="edit"
              label={t('usage.output')}
              value={compact(u.totals.output)}
              now={u.totals.output}
              was={u.previous.output}
            />
            <Tile
              icon="comment-discussion"
              label={t('usage.sessions')}
              value={whole(u.totals.sessions)}
              now={u.totals.sessions}
              was={u.previous.sessions}
            />
            <Tile
              icon="send"
              label={t('usage.prompts')}
              value={whole(u.totals.prompts)}
              now={u.totals.prompts}
              was={u.previous.prompts}
            />
            <Tile
              icon="credit-card"
              label={t('usage.cost')}
              value={u.totals.cost === null ? '–' : money(u.totals.cost)}
              hint={
                u.totals.cost === null
                  ? t('usage.costNone')
                  : t('usage.costHint', { known: u.totals.costSessions, total: u.totals.sessions })
              }
            />
            <Tile
              icon="database"
              label={t('usage.cache')}
              value={read ? percent(u.totals.cacheRead / read) : '–'}
              hint={t('usage.cacheHint')}
            />
            <Tile icon="git-pull-request" label={t('usage.pulls')} value={whole(u.totals.pulls)} />
          </div>
          <Days u={u} />
          <div className="cols">
            {!projectId && (
              <Bars
                icon="folder-library"
                title={t('usage.byProject')}
                rows={u.projects
                  .slice(0, 8)
                  .map((p) => ({ key: p.id ?? '', label: p.name || t('usage.outside'), n: p.output }))}
              />
            )}
            <Bars
              icon="tools"
              title={t('usage.tools')}
              rows={u.tools.slice(0, 8).map((x) => ({ key: x.name, label: x.name, n: x.count }))}
            />
          </div>
          <div className="cols">
            <Hours hours={u.hours} />
            <section>
              <H2 icon="comment-discussion">{t('usage.byAi')}</H2>
              {u.ais.map((a) => (
                <div key={a.id} className="airow">
                  <AiMark id={a.id} /> {aiName(a.id)}{' '}
                  <span className="mut">{t('home.sessions', { count: a.sessions })}</span>
                </div>
              ))}
            </section>
          </div>
        </div>
      )}
      <section>
        <H2 icon="lightbulb">{t('home.advice')}</H2>
        <AdviceList />
      </section>
      <p className="mut">
        <Icon n="lock" /> {t('usage.local')}
      </p>
    </div>
  );
}
