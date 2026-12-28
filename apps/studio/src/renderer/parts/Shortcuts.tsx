/** Every shortcut, from the same list that runs them. */
import { useTranslation } from 'react-i18next';
import { keys, SHORTCUTS, written } from '../shortcuts';
import { set } from '../state';
import { Button, Dialog, H2, Keys } from './ui';

export function Shortcuts() {
  const { t } = useTranslation();
  const close = () => set({ help: null });
  const rows: [string, string][] = [
    ...SHORTCUTS.map((s): [string, string] => [s.name, written(s)]),
    ['save', keys('S')],
    ['findInFile', keys('F')],
    ['shortcuts', 'F1'],
  ];
  return (
    <Dialog label={t('keys.title')} onClose={close} className="wide">
      <div className="ask-form">
        <H2 icon="keyboard">{t('keys.title')}</H2>
        <dl className="keys">
          {rows.map(([name, combination]) => (
            <div key={combination}>
              <dt>{t(`keys.${name}`)}</dt>
              <dd>
                <Keys of={combination} />
              </dd>
            </div>
          ))}
        </dl>
        <div className="btns end">
          <Button primary autoFocus onClick={close}>
            {t('common.close')}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
