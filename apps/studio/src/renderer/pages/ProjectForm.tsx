/** Add or edit a project: one or several folders, with or without git. */
import { useEffect, useMemo, useState } from 'react';
import { TextField } from '../affect/text-field';
import { Checkbox } from '../affect/checkbox';
import { Select } from '../affect/select';
import { Badge } from '../affect/badge';
import { useTranslation } from 'react-i18next';
import { INPUTS, type AiId, type FolderInfo } from '../../shared/contract';
import { call, useLoad } from '../api';
import { ask, attempt, dropProject, get, goto, notify, openProject, set, unsavedIn, useApp } from '../state';
import { baseName, samePath as same } from '../paths';
import { Button, H2, Icon, IconButton, Skeleton, cx, AiMark, SearchField } from '../parts/ui';

/** A project holds up to this many folders. */
/** Repositories on screen. The filter finds the others. */
const SHOWN = 200;
const MANY = 30;
function Facts({ f }: { f: FolderInfo }) {
  const { t } = useTranslation();
  if (!f.exists) return <small className="bad">{t('project.missing')}</small>;
  const ai = (['instructions', 'rules', 'agents', 'skills', 'commands'] as const)
    .filter((k) => f.ai[k] > 0)
    .map((k) => t(`project.${k}`, { count: f.ai[k] }));
  let place = t(f.isGit ? 'project.localGit' : 'project.noGit');
  if (f.repos) place = t('project.repos', { count: f.repos });
  return (
    <small className="mut">
      {[f.github ?? place, f.branch, ...f.stack, ai.join(', ') || t('project.noAi')]
        .filter(Boolean)
        .join(' · ')}
    </small>
  );
}
export function ProjectForm({ id }: { id: string }) {
  const { t } = useTranslation();
  const old = useApp((s) => s.projects.find((p) => p.id === id));
  const dropped = useApp((s) => s.newFolders);
  const ais = useApp((s) => s.ais);
  const [name, setName] = useState(old?.name ?? '');
  const [ai, setAi] = useState<AiId | ''>(old?.ai ?? '');
  const [folders, setFolders] = useState<string[]>(old?.folders ?? []);
  const [scan, setScan] = useState<{ root: string; repos: string[] } | null>(null);
  const [filter, setFilter] = useState('');
  const add = (list: string[]) =>
    setFolders((f) => [...f, ...list.filter((x) => !f.some((y) => same(x, y)))]);
  useEffect(() => {
    if (!dropped.length) return;
    add(dropped);
    set({ newFolders: [] });
  }, [dropped]);
  const { data: info } = useLoad(
    () => call('projects.inspect', { paths: folders.slice(0, MANY) }),
    [folders.join('|')],
  );
  const shown = useMemo(
    () => scan?.repos.filter((r) => r.toLowerCase().includes(filter.toLowerCase())) ?? [],
    [scan, filter],
  );
  const addText = folders.length > 1 ? 'project.addOne' : 'project.add';
  const auto = folders[0] ? baseName(folders[0]) : '';
  const close = () => set({ editing: null });
  const save = () =>
    attempt(async () => {
      const p = await call('projects.save', {
        ...(old ? { id: old.id } : {}),
        name: name.trim() || auto,
        folders,
        ai: ai || null,
      });
      set({ projects: await call('projects.list'), sessions: await call('sessions.list') });
      openProject(p.id);
    });
  /** One project per folder, for people who add all their repositories at once. */
  const saveEach = () =>
    attempt(async () => {
      const known = get().projects.flatMap((p) => p.folders);
      const fresh = folders.filter((f) => !known.some((k) => same(k, f)));
      for (const f of fresh)
        await call('projects.save', {
          name: baseName(f).slice(0, 80),
          folders: [f],
          ai: ai || null,
        });
      set({ projects: await call('projects.list'), sessions: await call('sessions.list') });
      goto('projects');
    });
  const remove = async () => {
    if (!old) return;
    if (old.folders.some(unsavedIn)) return notify(t('side.saveFirst'), true);
    const running = get().terms.filter((x) => x.projectId === old.id);
    if (
      (await ask({
        title: `${t('project.remove')}: ${old.name}`,
        text: [t('project.removeText'), running.some((x) => x.alive) && t('project.removeRunning')]
          .filter(Boolean)
          .join('\n'),
        yes: t('project.remove'),
        danger: true,
      })) === null
    )
      return;
    await attempt(async () => {
      for (const x of running) await call('term.kill', { id: x.id });
      await call('projects.remove', { id: old.id });
      dropProject(old.id);
      const projects = await call('projects.list');
      set({
        projects,
        sessions: await call('sessions.list'),
        projectId: projects[0]?.id ?? null,
        everything: true,
        editing: null,
        page: 'home',
      });
    });
  };
  const [opening, setOpening] = useState('');
  const source = (icon: string, title: string, text: string, run: () => Promise<unknown>) => (
    <button
      type="button"
      className="src"
      disabled={opening !== ''}
      aria-busy={opening === icon}
      onClick={() => {
        setOpening(icon);
        void attempt(run).then(() => setOpening(''));
      }}
    >
      <Icon n={opening === icon ? 'loading' : icon} c={cx('mut', opening === icon && 'spin')} />
      <b>{title}</b>
      <small className="mut">{text}</small>
    </button>
  );
  return (
    <div className="card scr page narrow">
      <h1>{t(old ? 'project.edit' : 'nav.addProject')}</h1>
      <p className="mut">{t('project.intro')}</p>
      <div className="srcs">
        {source('folder-opened', t('project.openFolder'), t('project.openFolderText'), async () =>
          add(await call('fs.pick', { title: t('project.openFolder'), many: true })),
        )}
        {source('repo-clone', t('project.clone'), t('project.cloneText'), async () => {
          const typed = await ask({
            title: t('project.clone'),
            text: t('project.cloneHint'),
            yes: t('project.clone'),
            value: '',
            label: t('project.cloneUrl'),
          });
          const url = typed?.trim();
          if (!url) return;
          const address = /^[\w.-]+\/[\w.-]+$/.test(url) ? `https://github.com/${url}` : url;
          if (!INPUTS['projects.clone'].safeParse({ url: address }).success)
            return notify(t('project.cloneBad'), true);
          const [parent] = await call('fs.pick', {
            title: t('project.cloneWhere'),
            yes: t('project.cloneHere'),
          });
          if (parent) add([await call('projects.clone', { url: address, parent })]);
        })}
        {source('repo', t('project.scan'), t('project.scanText'), async () => {
          const [root] = await call('fs.pick', { title: t('project.scan') });
          if (root) setScan(await call('projects.scan', { root }));
        })}
        {source('file-code', t('project.import'), t('project.importText'), async () => {
          const [file] = await call('fs.pick', { title: t('project.import'), extension: 'code-workspace' });
          if (!file) return;
          const w = await call('projects.importWorkspace', { file });
          add(w.folders);
          setName((n) => n || w.name);
        })}
      </div>
      {scan && (
        <section>
          <H2 icon="repo">
            {t('project.found', { count: scan.repos.length, root: baseName(scan.root) || scan.root })}
          </H2>
          <SearchField
            clearable
            aria-label={t('project.filter')}
            placeholder={t('project.filter')}
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
          <button type="button" className="link pad" onClick={() => add(shown)}>
            {t('project.selectAll', { count: shown.length })}
          </button>
          <div className="picklist">
            {shown.slice(0, SHOWN).map((r) => {
              const on = folders.some((f) => same(f, r));
              return (
                <Checkbox
                  key={r}
                  checked={on}
                  onChange={() => (on ? setFolders(folders.filter((f) => !same(f, r))) : add([r]))}
                  label={
                    <>
                      <Icon n="repo" c="mut" />{' '}
                      {r.slice(scan.root.length).replace(/^[\\/]/, '') || baseName(r)}
                    </>
                  }
                />
              );
            })}
            {shown.length > SHOWN && (
              <p className="hint">{t('common.more', { count: shown.length - SHOWN })}</p>
            )}
          </div>
        </section>
      )}
      <section>
        <H2 icon="folder-library">{t('project.folders')}</H2>
        {!folders.length && <p className="mut">{t('project.noFolders')}</p>}
        {folders.slice(0, MANY).map((f, i) => {
          const facts = info?.find((x) => same(x.path, f));
          return (
            <div key={f} className="folder">
              <Icon n={facts?.isGit ? 'repo' : 'folder'} c="mut" />
              <span className="grow">
                <b>{baseName(f)}</b> <span className="mut mono">{f}</span>
                {facts ? <Facts f={facts} /> : <Skeleton shape="line" />}
              </span>
              {folders.length > 1 &&
                (i === 0 ? (
                  <Badge>{t('project.main')}</Badge>
                ) : (
                  <Button onClick={() => setFolders([f, ...folders.filter((x) => x !== f)])}>
                    {t('project.makeMain')}
                  </Button>
                ))}
              <IconButton
                icon="close"
                label={t('project.removeFolder', { name: baseName(f) })}
                onClick={() => setFolders(folders.filter((x) => x !== f))}
              />
            </div>
          );
        })}
        {folders.length > MANY && <p className="mut">{t('common.more', { count: folders.length - MANY })}</p>}
        {folders.length > 1 && <p className="mut">{t('project.mainHint')}</p>}
      </section>
      <div className="form2">
        <TextField
          label={t('common.name')}
          value={name}
          maxLength={80}
          placeholder={auto}
          onChange={(e) => setName(e.target.value)}
        />
        <Select
          label={t('project.ai')}
          value={ai}
          onChange={(v) => setAi(v as AiId | '')}
          options={[
            { value: '', label: t('project.aiDefault'), icon: <Icon n="settings-gear" /> },
            ...ais
              .filter((a) => a.installed || a.id === ai)
              .map((a) => ({ value: a.id, label: a.name, icon: <AiMark id={a.id} /> })),
          ]}
        />
      </div>
      <div className="btns">
        {!old && folders.length > 1 && (
          <Button primary icon="add" onClick={saveEach}>
            {t('project.addEach', { count: folders.length })}
          </Button>
        )}
        <Button
          primary={Boolean(old) || folders.length < 2}
          icon={old ? 'check' : 'add'}
          disabled={!folders.length || folders.length > MANY}
          onClick={save}
        >
          {t(old ? 'common.save' : addText)}
        </Button>
        <Button icon="close" onClick={close}>
          {t('common.cancel')}
        </Button>
        <span className="sp" />
        {old && (
          <Button danger icon="trash" onClick={() => remove()}>
            {t('project.remove')}
          </Button>
        )}
      </div>
    </div>
  );
}
