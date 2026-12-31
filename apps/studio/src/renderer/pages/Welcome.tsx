/** First run: the look, the AI, a first space and, if the person wants, GitHub. */
import { useMemo, useState } from 'react';
import { Motion } from '../parts/Motion';
import { useTranslation } from 'react-i18next';
import type { AiId } from '../../shared/contract';
import { attempt, get, saveSettings, set, useApp } from '../state';
import { baseName, samePath } from '../paths';
import { hueOf, initials } from '../parts/SpaceBar';
import { GitHubForm, ThemePicker } from './Settings';
import { call } from '../api';
import { AiMark, Button, cx, H2, Icon, Segmented, Skeleton } from '../parts/ui';

export function AiPicker({ value, onChange }: { value: AiId | null; onChange: (id: AiId) => void }) {
  const { t } = useTranslation();
  const ais = useApp((s) => s.ais);
  const most = [...ais].filter((a) => a.installed).sort((a, b) => b.sessions - a.sessions)[0];
  if (!ais.length) return <Skeleton shape="cards" n={4} />;
  return (
    <div role="radiogroup" aria-label={t('settings.ai')}>
      {ais.map((a) => (
        <div key={a.id} className={cx('pick', a.id === value && 'on', !a.installed && 'off')}>
          <label>
            <input
              type="radio"
              name="ai"
              checked={a.id === value}
              disabled={!a.installed}
              onChange={() => onChange(a.id)}
            />
            <AiMark id={a.id} big />
            <span className="grow">
              <b>{a.name}</b>
              <small className="mut">
                {a.installed
                  ? `${t('settings.installed')}${a.version ? ` ${a.version}` : ''}`
                  : t('settings.notInstalled')}
                {a.sessions > 0 && ` · ${t('home.sessions', { count: a.sessions })}`}
                {a.id === most?.id && most.sessions > 0 && `, ${t('settings.mostUsed')}`}
              </small>
            </span>
          </label>
          {!a.installed && (
            <Button
              icon="link-external"
              onClick={() => attempt(() => call('app.openExternal', { url: a.installUrl }))}
            >
              {t('settings.install')}
            </Button>
          )}
        </div>
      ))}
    </div>
  );
}
/** The language the computer asks for, by its own name. */
const systemLanguage = (): string => (/^es\b/i.test(navigator.language) ? 'Español' : 'English');
export function LanguagePicker() {
  const { t } = useTranslation();
  const language = useApp((s) => s.settings.language);
  return (
    <Segmented
      label={t('settings.language')}
      value={language}
      onChange={(v) => void saveSettings({ language: v })}
      options={[
        ['auto', `${t('settings.auto')} (${systemLanguage()})`],
        ['en', 'English'],
        ['es', 'Español'],
      ]}
    />
  );
}
/** The window in small, painted with the colors of the theme in use. */
function Preview() {
  return (
    <div className="preview" aria-hidden="true">
      <div className="pv-bar">
        {['SH', 'MA', 'PA'].map((x, i) => (
          <span key={x} className={cx('pv-tile', i === 0 && 'on')}>
            {x}
          </span>
        ))}
      </div>
      <div className="pv-side">
        {[70, 52, 80, 46, 64].map((w) => (
          <i key={w} style={{ width: `${w}%` }} />
        ))}
      </div>
      <div className="pv-code">
        <p>
          <b className="k">export</b> <b className="k">async</b> <b className="f">function</b> cancelMany(ids){' '}
          {'{'}
        </p>
        <p>
          {'  '}
          <b className="k">const</b> done = <b className="k">await</b> Promise.all(ids.map(cancel));
        </p>
        <p>
          {'  '}
          <b className="k">return</b> done.length; <b className="c">// 3 tests pass</b>
        </p>
        <p>{'}'}</p>
      </div>
      <div className="pv-chat">
        <span className="pv-me">Cancel orders in batch</span>
        <span className="pv-ai">Done. cancelMany returns what happened with each order.</span>
      </div>
    </div>
  );
}

/** Folders where the person already worked with an AI, to make them spaces in one click. */
function Suggested() {
  const { t } = useTranslation();
  const sessions = useApp((s) => s.sessions);
  const projects = useApp((s) => s.projects);
  const [busy, setBusy] = useState('');
  const folders = useMemo(() => {
    const seen = new Map<string, number>();
    for (const x of sessions) seen.set(x.cwd, Math.max(seen.get(x.cwd) ?? 0, x.updatedAt));
    return [...seen]
      .filter(([f]) => !projects.some((p) => p.folders.some((g) => samePath(f, g))))
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([f]) => f);
  }, [sessions, projects]);
  const add = (folder: string) => {
    setBusy(folder);
    void attempt(async () => {
      await call('projects.save', { name: baseName(folder).slice(0, 80), folders: [folder], ai: null });
      set({ projects: await call('projects.list'), sessions: await call('sessions.list') });
    }).then(() => setBusy(''));
  };
  if (!folders.length) return null;
  return (
    <>
      <p className="mut">{t('welcome.found')}</p>
      <div className="found">
        {folders.map((f) => (
          <button key={f} type="button" className="src" disabled={busy !== ''} onClick={() => add(f)}>
            <Icon n={busy === f ? 'loading' : 'add'} c={cx('mut', busy === f && 'spin')} />
            <b className="ell">{baseName(f)}</b>
            <small className="mut ell">{f}</small>
          </button>
        ))}
      </div>
    </>
  );
}
function Spaces() {
  const { t } = useTranslation();
  const projects = useApp((s) => s.projects);
  const [opening, setOpening] = useState(false);
  const open = () => {
    setOpening(true);
    void attempt(async () => {
      const picked = await call('fs.pick', { title: t('project.openFolder'), many: true });
      for (const f of picked.filter(
        (x) => !get().projects.some((p) => p.folders.some((g) => samePath(x, g))),
      ))
        await call('projects.save', { name: baseName(f).slice(0, 80), folders: [f], ai: null });
      set({ projects: await call('projects.list'), sessions: await call('sessions.list') });
    }).then(() => setOpening(false));
  };
  return (
    <>
      <div className="found">
        <button type="button" className="src" disabled={opening} aria-busy={opening} onClick={open}>
          <Icon n={opening ? 'loading' : 'folder-opened'} c={cx('mut', opening && 'spin')} />
          <b>{t('project.openFolder')}</b>
          <small className="mut">{t('welcome.openText')}</small>
        </button>
      </div>
      {projects.length > 0 && (
        <div className="have">
          {projects.slice(0, 8).map((p) => (
            <span key={p.id} className="space">
              <span className="avatar" style={{ '--h': hueOf(p.id) } as React.CSSProperties}>
                {initials(p.name)}
              </span>
              <small className="ell">{p.name}</small>
            </span>
          ))}
        </div>
      )}
      <Suggested />
    </>
  );
}
function GitHub() {
  const { t } = useTranslation();
  const [login, setLogin] = useState<string | null>(null);
  if (login)
    return (
      <p className="ok">
        <Icon n="check" /> {t('settings.connected', { login })}
      </p>
    );
  return <GitHubForm onDone={() => void call('github.status').then((s) => setLogin(s?.login ?? ''))} />;
}

const STEPS = ['look', 'ai', 'space', 'github'] as const;
type Step = (typeof STEPS)[number];
const ICONS: Record<Step, string> = {
  look: 'symbol-color',
  ai: 'comment-discussion',
  space: 'folder-library',
  github: 'github',
};
export function Welcome() {
  const { t } = useTranslation();
  const best = useApp(
    (s) => [...s.ais].filter((a) => a.installed).sort((a, b) => b.sessions - a.sessions)[0]?.id ?? null,
  );
  const [pick, setPick] = useState<AiId | null>(null);
  const [at, setAt] = useState(0);
  const step = STEPS[at] ?? 'look';
  const last = at === STEPS.length - 1;
  const finish = async () => {
    await saveSettings({ ai: pick ?? best, welcomed: true });
    set({ help: 'tour' });
  };
  return (
    <main className="welcome scr">
      <div className={cx('card box', step === 'look' && 'wide')}>
        <ol className="steps" aria-label={t('welcome.steps')}>
          {STEPS.map((s, i) => (
            <li
              key={s}
              className={cx(i === at && 'on', i < at && 'done')}
              aria-current={i === at ? 'step' : undefined}
            >
              <button type="button" onClick={() => setAt(i)}>
                <Icon n={i < at ? 'check' : ICONS[s]} />
                <span>{t(`welcome.${s}`)}</span>
              </button>
            </li>
          ))}
        </ol>
        {step === 'look' && (
          <>
            <h1>{t('welcome.lookTitle')}</h1>
            <p className="mut">{t('welcome.lookText')}</p>
            <Preview />
            <ThemePicker />
          </>
        )}
        {step === 'ai' && (
          <>
            <Motion name="orbit" size={88} />
            <h1>{t('welcome.title')}</h1>
            <p className="mut">{t('welcome.text')}</p>
            <AiPicker value={pick ?? best} onChange={setPick} />
            <H2 icon="globe">{t('settings.language')}</H2>
            <LanguagePicker />
          </>
        )}
        {step === 'space' && (
          <>
            <h1>{t('welcome.spaceTitle')}</h1>
            <p className="mut">{t('welcome.spaceText')}</p>
            <Spaces />
          </>
        )}
        {step === 'github' && (
          <>
            <h1>{t('welcome.githubTitle')}</h1>
            <p className="mut">{t('welcome.githubText')}</p>
            <ul className="why">
              <li>
                <Icon n="git-pull-request" /> {t('welcome.githubPulls')}
              </li>
              <li>
                <Icon n="eye" /> {t('welcome.githubReview')}
              </li>
            </ul>
            <GitHub />
          </>
        )}
        <div className="btns">
          {at > 0 && (
            <Button icon="arrow-left" onClick={() => setAt(at - 1)}>
              {t('welcome.back')}
            </Button>
          )}
          <span className="sp" />
          {step === 'github' && <span className="mut">{t('welcome.optional')}</span>}
          {last ? (
            <Button primary icon="check" onClick={() => finish()}>
              {t('welcome.start')}
            </Button>
          ) : (
            <Button primary icon="arrow-right" onClick={() => setAt(at + 1)}>
              {t('welcome.continue')}
            </Button>
          )}
        </div>
      </div>
    </main>
  );
}
