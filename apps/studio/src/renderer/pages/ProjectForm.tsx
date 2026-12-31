/** Add or edit a project: one or several folders, with or without git. */
import { useEffect, useState } from 'react';
import { TextField } from '../affect/text-field';
import { TextArea } from '../affect/text-area';
import { Select } from '../affect/select';
import { Badge } from '../affect/badge';
import { useTranslation } from 'react-i18next';
import {
  INPUTS,
  type AiId,
  type Budget,
  type Events,
  type FolderInfo,
  type Task,
} from '../../shared/contract';
import { call, useLoad } from '../api';
import { ask, attempt, get, goto, notify, openProject, removeProject, set, useApp } from '../state';
import { baseName, samePath as same } from '../paths';
import { Button, H2, Icon, IconButton, Segmented, Skeleton, cx, AiMark } from '../parts/ui';

/** A project holds up to this many folders. */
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
  const [tasks, setTasks] = useState<Task[]>(old?.tasks ?? []);
  /** Thousands of output tokens; empty means no budget. */
  const [limit, setLimit] = useState(old?.budget ? String(Math.round(old.budget.tokens / 1000)) : '');
  const [per, setPer] = useState<Budget['per']>(old?.budget?.per ?? 'day');
  const thousands = Math.round(Number(limit));
  const editTask = (i: number, patch: Partial<Task>) =>
    setTasks((all) => all.map((x, j) => (j === i ? { ...x, ...patch } : x)));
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
        // A task with no name takes the start of its prompt; one with no prompt is dropped.
        tasks: tasks
          .map((x) => ({ name: (x.name.trim() || x.prompt.trim()).slice(0, 60), prompt: x.prompt.trim() }))
          .filter((x) => x.prompt),
        budget: thousands >= 1 ? { tokens: thousands * 1000, per } : null,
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
    if (old && (await removeProject(old))) set({ page: 'home' });
  };
  const [opening, setOpening] = useState('');
  const [cloning, setCloning] = useState<{ name: string; step: Events['clone.progress'] } | null>(null);
  useEffect(() => {
    const stop = window.studio.on('clone.progress', (step) => setCloning((c) => c && { ...c, step }));
    return stop;
  }, []);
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
            yes: t('project.cloneNext'),
            value: '',
            label: t('project.cloneUrl'),
          });
          const url = typed?.trim();
          if (!url) return;
          const address = /^[\w.-]+\/[\w.-]+$/.test(url) ? `https://github.com/${url}` : url;
          // The folder comes after, so only the address is checked here.
          if (!INPUTS['projects.clone'].shape.url.safeParse(address).success)
            return notify(t('project.cloneBad'), true);
          const [parent] = await call('fs.pick', {
            title: t('project.cloneWhere'),
            yes: t('project.cloneHere'),
          });
          if (!parent) return;
          const repo =
            address
              .replace(/\.git\/?$/, '')
              .split(/[/:]/)
              .pop() ?? address;
          setCloning({ name: repo, step: { phase: 'connect', percent: 0 } });
          try {
            const folder = await call('projects.clone', { url: address, parent });
            add([folder]);
            // The space is named after the repository, unless the person already wrote a name.
            setName((n) => n || baseName(folder));
          } finally {
            setCloning(null);
          }
        })}
        {source('file-code', t('project.import'), t('project.importText'), async () => {
          const [file] = await call('fs.pick', { title: t('project.import'), extension: 'code-workspace' });
          if (!file) return;
          const w = await call('projects.importWorkspace', { file });
          add(w.folders);
          setName((n) => n || w.name);
        })}
      </div>
      {cloning && (
        <div className="cloning" role="status">
          <Icon n="loading" c="spin acc" />
          <span className="grow">
            <b>{t('project.cloning', { name: cloning.name })}</b>
            <small className="mut">
              {t(`project.cloneStep.${cloning.step.phase}`, { percent: cloning.step.percent })}
            </small>
            <span className="bar-track">
              <span
                className={cx('bar-fill', cloning.step.phase === 'connect' && 'wait')}
                style={{ width: `${cloning.step.phase === 'connect' ? 30 : cloning.step.percent}%` }}
              />
            </span>
          </span>
          <Button icon="close" onClick={() => void call('projects.cloneCancel')}>
            {t('project.cloneCancel')}
          </Button>
        </div>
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
      <section>
        <div className="h2row">
          <H2 icon="tasklist">{t('tasks.title')}</H2>
          <span className="sp" />
          <Button
            icon="add"
            disabled={tasks.length >= 30}
            onClick={() => setTasks([...tasks, { name: '', prompt: '' }])}
          >
            {t('tasks.add')}
          </Button>
        </div>
        <p className="mut">{t('tasks.intro')}</p>
        {tasks.map((x, i) => (
          <div key={i} className="task">
            <div className="grow">
              <TextField
                label={t('common.name')}
                value={x.name}
                maxLength={60}
                placeholder={t('tasks.namePlaceholder')}
                onChange={(e) => editTask(i, { name: e.target.value })}
              />
              <TextArea
                label={t('tasks.prompt')}
                value={x.prompt}
                minRows={2}
                maxRows={8}
                maxLength={10_000}
                placeholder={t('tasks.promptPlaceholder')}
                onChange={(e) => editTask(i, { prompt: e.target.value })}
              />
            </div>
            <IconButton
              icon="trash"
              label={t('tasks.remove', { name: x.name || x.prompt.slice(0, 30) })}
              onClick={() => setTasks(tasks.filter((_, j) => j !== i))}
            />
          </div>
        ))}
      </section>
      <section>
        <H2 icon="dashboard">{t('budget.title')}</H2>
        <p className="mut">{t('budget.intro')}</p>
        <div className="budget-row">
          <TextField
            label={t('budget.limit')}
            type="number"
            inputMode="numeric"
            min={1}
            value={limit}
            placeholder={t('budget.none')}
            suffix={t('budget.thousands')}
            onChange={(e) => setLimit(e.target.value)}
          />
          <Segmented
            label={t('budget.per')}
            value={per}
            onChange={setPer}
            options={[
              ['day', t('budget.day')],
              ['week', t('budget.week')],
            ]}
          />
        </div>
      </section>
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
