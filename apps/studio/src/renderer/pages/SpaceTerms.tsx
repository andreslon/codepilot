/** Every terminal of the space chosen on the left, side by side: the shells and the AIs. */
import { useTranslation } from 'react-i18next';
import { call } from '../api';
import { TerminalView } from '../parts/Terminal';
import { Button, Empty, Icon, IconButton, AiMark } from '../parts/ui';
import { attempt, newTerminal, useApp, useScope } from '../state';
import { About } from './Home';

export function SpaceTerms() {
  const { t } = useTranslation();
  const scope = useScope();
  const all = useApp((s) => s.terms);
  const list = all.filter((x) => x.projectId === scope?.id);
  if (!scope) return null;
  const add = (
    <Button icon="terminal" onClick={() => void newTerminal()}>
      {t('term.new')}
    </Button>
  );
  if (!list.length)
    return (
      <div className="card scr page narrow">
        <h1>{t('nav.terms')}</h1>
        <About />
        <Empty icon="terminal" title={t('term.empty')} action={add} />
      </div>
    );
  return (
    <div className="parallel">
      <div className="h2row">
        <h1>
          {t('nav.terms')} <span className="mut num">{list.filter((x) => x.alive).length}</span>
        </h1>
        <About />
        <span className="sp" />
        {add}
      </div>
      <div className="grid">
        {list.map((x) => (
          <section key={x.id} className="card termcard">
            <div className="tabs">
              <div className="tab on">
                <span className="tabname">
                  {x.ai ? <AiMark id={x.ai} /> : <Icon n="terminal" c="mut" />}
                  <span className="ell">{x.title}</span>
                  {!x.alive && <span className="mut">{t('term.ended')}</span>}
                </span>
                <IconButton
                  icon="close"
                  className="x"
                  label={t('term.kill', { name: x.title })}
                  onClick={() => attempt(() => call('term.kill', { id: x.id }))}
                />
              </div>
            </div>
            <TerminalView id={x.id} focus={false} />
          </section>
        ))}
      </div>
    </div>
  );
}
