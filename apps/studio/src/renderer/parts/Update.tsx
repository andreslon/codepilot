/** The next version: shown once it is downloaded, or, where the app cannot replace itself, once it exists. */
import { useTranslation } from 'react-i18next';
import { call } from '../api';
import i18n from '../i18n';
import { ask, attempt, get, useApp } from '../state';
import { Button, Icon, IconButton } from './ui';

/** Restarting ends the terminals and the AI sessions that run in them. */
export async function restartToUpdate(): Promise<void> {
  const t = i18n.t.bind(i18n);
  if (get().terms.some((x) => x.alive)) {
    const yes = await ask({
      title: t('update.restartTitle'),
      text: t('update.restartRunning'),
      yes: t('update.restart'),
    });
    if (yes === null) return;
  }
  await attempt(() => call('update.install', { when: 'now' }));
}

export function UpdateCard() {
  const { t } = useTranslation();
  const u = useApp((s) => s.update);
  if (!u || u.later || (u.phase !== 'ready' && u.phase !== 'available')) return null;
  const later = () => void attempt(() => call('update.install', { when: 'later' }));
  return (
    <div role="status" className="notice update-card">
      <Icon n="cloud-download" c="acc" />
      <div className="grow">
        <b>{t(u.phase === 'ready' ? 'update.ready' : 'update.available', { version: u.version })}</b>
        <p className="mut">{t(u.phase === 'ready' ? 'update.readyText' : 'update.availableText')}</p>
        <div className="btns">
          {u.phase === 'ready' ? (
            <>
              <Button primary icon="debug-restart" onClick={() => void restartToUpdate()}>
                {t('update.restart')}
              </Button>
              <Button onClick={() => void attempt(() => call('update.install', { when: 'quit' }))}>
                {t('update.onQuit')}
              </Button>
            </>
          ) : (
            <Button
              primary
              icon="cloud-download"
              onClick={() => {
                if (u.url) void attempt(() => call('app.openExternal', { url: u.url as string }));
                later();
              }}
            >
              {t('update.download')}
            </Button>
          )}
          <Button onClick={later}>{t('update.later')}</Button>
        </div>
      </div>
      <IconButton icon="close" label={t('common.close')} onClick={later} />
    </div>
  );
}
