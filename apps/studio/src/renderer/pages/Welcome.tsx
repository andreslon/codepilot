/** First run: language and AI. */
import { useState } from 'react';
import { Motion } from '../parts/Motion';
import { useTranslation } from 'react-i18next';
import type { AiId } from '../../shared/contract';
import { attempt, saveSettings, useApp, set } from '../state';
import { call } from '../api';
import { AiMark, Button, cx, Segmented, Skeleton } from '../parts/ui';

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
export function LanguagePicker() {
  const { t } = useTranslation();
  const language = useApp((s) => s.settings.language);
  return (
    <Segmented
      label={t('settings.language')}
      value={language}
      onChange={(v) => void saveSettings({ language: v })}
      options={[
        ['auto', t('settings.auto')],
        ['en', 'English'],
        ['es', 'Español'],
      ]}
    />
  );
}
export function Welcome() {
  const { t } = useTranslation();
  const best = useApp(
    (s) => [...s.ais].filter((a) => a.installed).sort((a, b) => b.sessions - a.sessions)[0]?.id ?? null,
  );
  const [pick, setPick] = useState<AiId | null>(null);
  return (
    <main className="welcome scr">
      <div className="card box">
        <Motion name="orbit" size={112} />
        <h1>{t('welcome.title')}</h1>
        <p className="mut">{t('welcome.text')}</p>
        <AiPicker value={pick ?? best} onChange={setPick} />
        <div className="btns">
          <LanguagePicker />
          <span className="sp" />
          <Button
            primary
            icon="arrow-right"
            onClick={async () => {
              await saveSettings({ ai: pick ?? best, welcomed: true });
              set({ help: 'tour' });
            }}
          >
            {t('welcome.continue')}
          </Button>
        </div>
      </div>
    </main>
  );
}
