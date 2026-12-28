/** Chooses folders, or a file, inside the app. The dialog of the system looks different on each one. */
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { TextField } from '../affect/text-field';
import { Checkbox } from '../affect/checkbox';
import { useTranslation } from 'react-i18next';
import type { Place } from '../../shared/contract';
import { call, useLoad } from '../api';
import { attempt, useApp, type Picking } from '../state';
import { baseName, samePath } from '../paths';
import { Button, cx, Dialog, Failed, field, H2, Icon, IconButton, Skeleton, STEPS, SearchField } from './ui';

const LAST = 'studio.picked';
/** Rows drawn at once. The filter finds the rest. */
const MAX = 400;
const ICON: Record<Place['kind'], string> = {
  work: 'briefcase',
  home: 'home',
  folder: 'folder',
  disk: 'server',
};

export function Picker() {
  const picking = useApp((s) => s.picking);
  return picking && <Browser key={picking.title} {...picking} />;
}
function Browser({ title, yes, many, extension, answer }: Picking) {
  const { t } = useTranslation();
  const [at, setAt] = useState(() => localStorage.getItem(LAST));
  const [typed, setTyped] = useState<string | null>(null);
  const [filter, setFilter] = useState('');
  const [chosen, setChosen] = useState<string[]>([]);
  const [naming, setNaming] = useState(false);
  let hint = many ? 'many' : 'one';
  if (extension) hint = 'file';
  const search = useRef<HTMLInputElement>(null);
  const { data, error, loading, reload } = useLoad(
    () => call('fs.browse', { path: at, extension: extension ?? null }),
    [at],
  );
  const here = data?.path ?? '';
  const go = (path: string) => {
    setAt(path);
    setTyped(null);
    setFilter('');
    setNaming(false);
    search.current?.focus();
  };
  // The folder of the last time can be gone.
  useEffect(() => {
    if (error && !data && at !== null) setAt(null);
  }, [error, data, at]);
  const finish = (paths: string[]) => {
    localStorage.setItem(LAST, here);
    answer(paths);
  };
  const q = filter.trim().toLowerCase();
  const folders = useMemo(
    () => data?.folders.filter((f) => !q || f.name.toLowerCase().includes(q)) ?? [],
    [data, q],
  );
  const files = data?.files.filter((f) => !q || f.name.toLowerCase().includes(q)) ?? [];
  const toggle = (path: string) =>
    setChosen((c) => (c.includes(path) ? c.filter((x) => x !== path) : [...c, path]));
  const arrows = (e: KeyboardEvent<HTMLElement>) => {
    const step = STEPS[e.key] ?? 0;
    if (!step) return;
    e.preventDefault();
    const all = [...e.currentTarget.querySelectorAll<HTMLElement>('input[type="search"], button.enter')];
    all[Math.max(0, all.indexOf(document.activeElement as HTMLElement) + step)]?.focus();
  };
  const make = (form: HTMLFormElement) =>
    attempt(async () => go(await call('fs.makeFolder', { parent: here, name: field(form, 'name').trim() })));
  return (
    <Dialog label={title} onClose={() => answer([])} className="picker">
      <header>
        <H2 icon={extension ? 'file-code' : 'folder-opened'}>{title}</H2>
        <IconButton icon="close" label={t('common.close')} onClick={() => answer([])} />
      </header>
      <form
        className="btns"
        onSubmit={(e) => {
          e.preventDefault();
          if (typed?.trim()) go(typed.trim());
        }}
      >
        <IconButton
          icon="arrow-up"
          label={t('picker.up')}
          disabled={!data?.parent}
          onClick={() => data?.parent && go(data.parent)}
        />
        <TextField
          className="grow"
          inputClassName="mono"
          aria-label={t('picker.path')}
          spellCheck={false}
          value={typed ?? (error && at ? at : here)}
          onChange={(e) => setTyped(e.target.value)}
        />
        {typed !== null && typed !== here && (
          <Button type="submit" icon="arrow-right">
            {t('picker.go')}
          </Button>
        )}
        {!extension && (
          <IconButton
            icon="new-folder"
            label={t('side.newFolder')}
            on={naming}
            disabled={!data}
            onClick={() => setNaming(!naming)}
          />
        )}
      </form>
      {naming && (
        <form
          className="btns"
          onSubmit={(e) => {
            e.preventDefault();
            void make(e.currentTarget);
          }}
        >
          <TextField
            className="grow"
            name="name"
            required
            maxLength={200}
            autoFocus
            aria-label={t('side.newFolder')}
            placeholder={t('side.newFolder')}
          />
          <Button type="submit" icon="check">
            {t('kit.create')}
          </Button>
        </form>
      )}
      <div className="browse">
        <nav aria-label={t('picker.places')}>
          {data?.places.map((p) => (
            <button
              type="button"
              key={p.path}
              className={cx('row', samePath(p.path, here) && 'on')}
              title={p.path}
              onClick={() => go(p.path)}
            >
              <Icon n={ICON[p.kind]} c="mut" />
              <span className="ell">{p.kind === 'home' ? t('picker.home') : baseName(p.path)}</span>
            </button>
          ))}
        </nav>
        <div className="found" onKeyDown={arrows}>
          <SearchField
            ref={search}
            autoFocus
            aria-label={t('picker.filter')}
            placeholder={t('picker.filter')}
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && q && folders[0]) go(folders[0].path);
            }}
          />
          <div className="rows" aria-busy={loading}>
            {error && <Failed error={error} retry={reload} />}
            {!error && !data && <Skeleton n={8} />}
            {!error &&
              folders.slice(0, MAX).map((f) => (
                <div key={f.path} className={cx('row', chosen.includes(f.path) && 'on')}>
                  {many && (
                    <Checkbox
                      aria-label={f.name}
                      checked={chosen.includes(f.path)}
                      onChange={() => toggle(f.path)}
                    />
                  )}
                  <button type="button" className="enter" onClick={() => go(f.path)}>
                    <Icon n={f.isRepo ? 'repo' : 'folder'} c={f.isRepo ? 'acc' : 'mut'} />
                    <span className={cx('ell grow', f.name.startsWith('.') && 'mut')}>{f.name}</span>
                    <Icon n="chevron-right" c="mut" />
                  </button>
                </div>
              ))}
            {!error &&
              files.map((f) => (
                <div key={f.path} className="row">
                  <button type="button" className="enter" onClick={() => finish([f.path])}>
                    <Icon n="file-code" c="acc" />
                    <span className="ell grow">{f.name}</span>
                  </button>
                </div>
              ))}
            {folders.length > MAX && (
              <p className="hint">{t('picker.more', { count: folders.length - MAX })}</p>
            )}
            {!error && data && !folders.length && !files.length && (
              <p className="hint">{t(q ? 'picker.noMatch' : 'picker.empty')}</p>
            )}
          </div>
        </div>
      </div>
      <footer className="btns end">
        <span className="mut ell grow">{t(`picker.hint.${hint}`)}</span>
        <Button onClick={() => answer([])}>{t('common.cancel')}</Button>
        {!extension && (
          <Button
            primary
            icon="check"
            disabled={!chosen.length && (!data || Boolean(error))}
            onClick={() => finish(chosen.length ? chosen : [here])}
          >
            {chosen.length
              ? t('picker.useMany', { count: chosen.length })
              : (yes ?? t('picker.use', { name: baseName(here) }))}
          </Button>
        )}
      </footer>
    </Dialog>
  );
}
