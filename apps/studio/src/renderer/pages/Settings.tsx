import { useState } from 'react';
import { TextField } from '../affect/text-field';
import { Switch } from '../affect/switch';
import { Select } from '../affect/select';
import { useTranslation } from 'react-i18next';
import { About } from './Home';
import { call, useLoad } from '../api';
import { chooseTheme } from '../look';
import { attempt, saveSettings, set, useApp } from '../state';
import { OWN, ownTheme, type OwnTheme } from '../themes';
import { Button, field, H2, IconButton, Link, Skeleton } from '../parts/ui';
import { AiPicker, LanguagePicker } from './Welcome';
import { restartToUpdate } from '../parts/Update';

/** GitHub fills the form with these permissions. Contents to write is what a merge needs. */
export const tokenFor = (owner?: string): string =>
  `https://github.com/settings/personal-access-tokens/new?${new URLSearchParams({
    name: 'CodePilot',
    ...(owner ? { target_name: owner } : {}),
    contents: 'write',
    pull_requests: 'write',
  })}`;
const CLASSIC = 'https://github.com/settings/tokens/new?description=CodePilot&scopes=repo';
export function GitHubForm({ onDone }: { onDone: () => void }) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const token = field(form, 'token');
        setBusy(true);
        void attempt(() => call('github.connect', { token })).then((ok) => {
          setBusy(false);
          if (!ok) return;
          form.reset();
          onDone();
        });
      }}
    >
      <div className="btns">
        <TextField
          className="grow"
          name="token"
          type="password"
          autoComplete="off"
          required
          minLength={10}
          aria-label={t('settings.token')}
          placeholder={t('settings.token')}
        />
        <Button type="submit" primary icon="plug" disabled={busy}>
          {t('settings.addToken')}
        </Button>
      </div>
      <dl className="ways">
        <dt>
          <Link url={CLASSIC}>{t('settings.classic')}</Link>
        </dt>
        <dd>{t('settings.classicHint')}</dd>
        <dt>
          <Link url={tokenFor()}>{t('settings.fine')}</Link>
        </dt>
        <dd>{t('settings.fineHint')}</dd>
      </dl>
      <p className="mut">{t('settings.tokenHint')}</p>
    </form>
  );
}
/** How new versions arrive, and where the next one is. */
function Updates() {
  const { t } = useTranslation();
  const mode = useApp((s) => s.settings.updates);
  const u = useApp((s) => s.update);
  const [busy, setBusy] = useState(false);
  const status =
    u && u.phase !== 'idle' ? t(`update.${u.phase}Status`, { version: u.version, percent: u.percent }) : '';
  return (
    <section>
      <H2 icon="cloud-download">{t('update.title')}</H2>
      <Select
        label={t('update.mode')}
        value={mode}
        onChange={(v) => void saveSettings({ updates: v as typeof mode })}
        options={(['auto', 'ask', 'off'] as const).map((m) => ({ value: m, label: t(`update.${m}`) }))}
      />
      <p className="mut">{t(u?.manual ? 'update.manualHint' : `update.${mode}Hint`)}</p>
      <div className="btns">
        <Button
          icon="refresh"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            void attempt(() => call('update.check')).then(() => setBusy(false));
          }}
        >
          {t('update.check')}
        </Button>
        {u?.phase === 'ready' && (
          <Button primary icon="debug-restart" onClick={() => void restartToUpdate()}>
            {t('update.restart')}
          </Button>
        )}
        {u?.phase === 'available' && u.url && (
          <Button
            primary
            icon="cloud-download"
            onClick={() => void attempt(() => call('app.openExternal', { url: u.url as string }))}
          >
            {t('update.download')}
          </Button>
        )}
      </div>
      {status && (
        <p className="mut" role="status">
          {status}
        </p>
      )}
    </section>
  );
}
/** A small picture of the theme: its background and the colors of its code. */
function Swatch({ id }: { id: OwnTheme }) {
  const { css, code } = ownTheme(id);
  const lines: [string | undefined, string][] = [
    [css.accent, '38%'],
    [code.string, '64%'],
    [code.number, '48%'],
    [css.mut, '56%'],
  ];
  return (
    <span className="swatch" style={{ background: css.sf, border: `1px solid ${css.ln2}` }}>
      {lines.map(([background, width]) => (
        <i key={width} style={{ background, width }} />
      ))}
    </span>
  );
}
export function ThemePicker() {
  const { t } = useTranslation();
  const theme = useApp((s) => s.settings.theme);
  const { data, loading } = useLoad(() => call('themes.list'), []);
  const others = data ?? [];
  const other = others.find((x) => x.id === theme);
  return (
    <>
      <div className="themes" role="radiogroup" aria-label={t('themes.title')}>
        {OWN.map((id) => (
          <button
            type="button"
            key={id}
            role="radio"
            aria-checked={theme === id}
            className="theme"
            onClick={() => void chooseTheme(id)}
          >
            <Swatch id={id} />
            <span>{t(`themes.${id}`)}</span>
          </button>
        ))}
      </div>
      <div className="btns">
        <Button icon="symbol-color" busy={loading} onClick={() => set({ palette: 'themes' })}>
          {t('themes.all', { count: OWN.length + others.length })}
        </Button>
        <Switch
          label={t('themes.auto')}
          checked={theme === 'auto'}
          onChange={(e) => void chooseTheme(e.target.checked ? 'auto' : 'midnight')}
        />
        {other && <span className="mut">{t('themes.using', { name: other.name })}</span>}
      </div>
    </>
  );
}
export function SettingsPage() {
  const { t } = useTranslation();
  const settings = useApp((s) => s.settings);
  const version = useApp((s) => s.info.version);
  const github = useLoad(() => call('github.status'), []);
  const size = (n: number) => void saveSettings({ fontSize: Math.min(24, Math.max(10, n)) });
  return (
    <div className="card scr page narrow">
      <h1>{t('settings.title')}</h1>
      <About all />
      <section>
        <H2 icon="globe">{t('settings.language')}</H2>
        <p className="mut">{t('settings.languageHint')}</p>
        <LanguagePicker />
      </section>
      <section>
        <H2 icon="symbol-color">{t('themes.title')}</H2>
        <p className="mut">{t('themes.hint')}</p>
        <ThemePicker />
      </section>
      <section>
        <H2 icon="comment-discussion">{t('settings.ai')}</H2>
        <p className="mut">{t('settings.aiHint')}</p>
        <AiPicker value={settings.ai} onChange={(ai) => void saveSettings({ ai })} />
      </section>
      <section>
        <H2 icon="github">{t('settings.github')}</H2>
        {github.data ? (
          <div className="btns">
            <span>
              {t('settings.connected', { login: github.data.login })} ·{' '}
              <span className="mut">{t('settings.tokens', { count: github.data.tokens })}</span>
            </span>
            <Button
              icon="debug-disconnect"
              onClick={() => attempt(() => call('github.disconnect')).then(github.reload)}
            >
              {t('settings.disconnect')}
            </Button>
          </div>
        ) : null}
        {github.loading && !github.data && <Skeleton shape="lines" n={1} />}
        {!github.loading && <GitHubForm onDone={github.reload} />}
      </section>
      <section>
        <H2 icon="text-size">{t('settings.font')}</H2>
        <div className="btns">
          <IconButton
            icon="remove"
            label={t('settings.smaller')}
            onClick={() => size(settings.fontSize - 1)}
          />
          <span className="num">{settings.fontSize}</span>
          <IconButton icon="add" label={t('settings.larger')} onClick={() => size(settings.fontSize + 1)} />
        </div>
      </section>
      <section className="switches">
        <H2 icon="settings">{t('settings.behavior')}</H2>
        <Switch
          placement="end"
          label={t('settings.wrap')}
          checked={settings.wrap}
          onChange={(e) => void saveSettings({ wrap: e.target.checked })}
        />
        <Switch
          placement="end"
          label={t('settings.notify')}
          checked={settings.notify}
          onChange={(e) => void saveSettings({ notify: e.target.checked })}
        />
        <Switch
          placement="end"
          label={t('settings.sign')}
          description={t('settings.signHint')}
          checked={settings.sign}
          onChange={(e) => void saveSettings({ sign: e.target.checked })}
        />
      </section>
      <Updates />
      <section>
        <H2 icon="question">{t('settings.help')}</H2>
        <div className="btns">
          <Button icon="compass" onClick={() => set({ help: 'tour' })}>
            {t('tour.title')}
          </Button>
          <Button icon="keyboard" onClick={() => set({ help: 'keys' })}>
            {t('keys.title')}
          </Button>
        </div>
      </section>
      <section>
        <H2 icon="bug">{t('settings.problems')}</H2>
        <p className="mut">{t('settings.problemsHint')}</p>
        <Button icon="output" onClick={() => attempt(() => call('app.showLog'))}>
          {t('settings.showLog')}
        </Button>
      </section>
      <p className="mut">{t('settings.version', { version })}</p>
      <Link url="https://github.com/andreslon">{t('settings.author', { name: 'Andrés Londoño' })}</Link>
    </div>
  );
}
