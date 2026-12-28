/** Agents, skills, rules and instructions: what exists, who reads it, and how to add more. */
import { useRef, useState } from 'react';
import { TextField } from '../affect/text-field';
import { TextArea } from '../affect/text-area';
import { Checkbox } from '../affect/checkbox';
import { Select } from '../affect/select';
import { useTranslation } from 'react-i18next';
import { About } from './Home';
import { KIT_TYPES, type KitItem, type KitType, type Project } from '../../shared/contract';
import { call, useLoad } from '../api';
import {
  pick,
  ask,
  attempt,
  notify,
  openFile,
  preferredAi,
  set,
  startSession,
  useApp,
  useScope,
} from '../state';
import { baseName } from '../paths';
import {
  AiMark,
  Button,
  cx,
  Failed,
  H2,
  Icon,
  IconButton,
  openMenu,
  Segmented,
  Skeleton,
  Empty,
  SearchField,
} from '../parts/ui';

type Made = 'skill' | 'agent' | 'rule' | 'instructions';
const TYPES: Made[] = ['skill', 'agent', 'rule', 'instructions'];
const ICON: Record<KitType, string> = {
  instructions: 'book',
  rule: 'law',
  agent: 'account',
  skill: 'mortar-board',
  command: 'terminal',
  mcp: 'plug',
};

function Create({ project, onClose }: { project: Project; onClose: () => void }) {
  const { t } = useTranslation();
  const draft = useApp((s) => s.kitDraft);
  const [type, setType] = useState<Made>(draft?.type ?? 'skill');
  const [folder, setFolder] = useState<string | null>(draft ? draft.folder : (project.folders[0] ?? null));
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [body, setBody] = useState(draft?.body ?? '');
  const [codex, setCodex] = useState(true);
  const close = () => {
    set({ kitDraft: null });
    onClose();
  };
  const named = type !== 'instructions';
  const described = type === 'skill' || type === 'agent';
  const at = folder && project.folders.includes(folder) ? folder : null;
  const valid = (!named || /^[a-z0-9][a-z0-9-]{0,63}$/.test(name)) && (!described || description.trim());
  const [saving, setSaving] = useState(false);
  const save = async () => {
    setSaving(true);
    await attempt(async () => {
      const made = await call('kit.create', {
        projectId: project.id,
        type,
        folder: at,
        name: named ? name : 'guide',
        description,
        body,
        ais: codex && type !== 'rule' ? ['claude', 'codex'] : ['claude'],
      });
      close();
      if (made[0]) openFile(made[0], undefined, project.id);
    }, t('kit.created'));
    setSaving(false);
  };
  const ai = preferredAi(project);
  return (
    <form
      className="card scr page narrow"
      onSubmit={(e) => {
        e.preventDefault();
        if (!saving) void save();
      }}
    >
      <h1>{t('kit.new', { type: t(`kit.${type}`).toLowerCase() })}</h1>
      <Segmented
        label={t('kit.type')}
        value={type}
        onChange={setType}
        options={TYPES.map((x) => [x, t(`kit.${x}`), ICON[x]])}
      />
      <p className="mut">{t(`kit.about.${type}`)}</p>
      <div className="form2">
        <Select
          label={t('kit.where')}
          value={at ?? ''}
          onChange={(v) => setFolder(v || null)}
          options={[
            ...project.folders.map((f) => ({
              value: f,
              label: `${project.name} · ${baseName(f)}`,
              icon: <Icon n="folder" />,
            })),
            { value: '', label: t('kit.everywhere'), icon: <Icon n="globe" /> },
          ]}
        />
        {named && (
          <TextField
            label={t('common.name')}
            hint={t('kit.nameHint')}
            inputClassName="mono"
            value={name}
            maxLength={64}
            required
            pattern="[a-z0-9][a-z0-9\-]*"
            data-hint={t('kit.nameHint')}
            onChange={(e) => setName(e.target.value.toLowerCase().replace(/[\s_]+/g, '-'))}
          />
        )}
      </div>
      {described && (
        <TextField
          label={t('kit.when')}
          hint={t('kit.whenHint')}
          value={description}
          maxLength={1024}
          required
          onChange={(e) => setDescription(e.target.value)}
        />
      )}
      <TextArea
        label={t('kit.content')}
        inputClassName="mono"
        minRows={12}
        maxRows={24}
        required
        value={body}
        onChange={(e) => setBody(e.target.value)}
      />
      <div className="btns" role="group" aria-label={t('kit.forAi')}>
        <span className="mut">{t('kit.forAi')}</span>
        <Checkbox label="Claude" checked disabled />
        <Checkbox
          label="Codex"
          checked={codex && type !== 'rule'}
          disabled={type === 'rule'}
          onChange={(e) => setCodex(e.target.checked)}
        />
      </div>
      <div className="btns">
        <Button primary icon="check" type="submit" busy={saving}>
          {t('kit.create')}
        </Button>
        {ai && (
          <Button
            icon="edit"
            onClick={(e) => {
              // The AI writes the content, but it needs the rest.
              if (!valid) return e.currentTarget.form?.reportValidity();
              const prompt = t('kit.draftPrompt', {
                type: t(`kit.${type}`),
                name,
                where: at ?? '~/.claude',
                description,
                body,
              });
              close();
              void startSession({ projectId: project.id, ai, prompt, folder: at ?? undefined });
            }}
          >
            {t('kit.draft')}
          </Button>
        )}
        <Button icon="close" onClick={close}>
          {t('common.cancel')}
        </Button>
      </div>
    </form>
  );
}

/** What a new session receives in the main folder, by when it loads. */
function Gets({ items, folder }: { items: KitItem[]; folder: string }) {
  const { t } = useTranslation();
  const mine = items.filter((i) => i.issue !== 'skipped' && (i.shared || i.folder === folder));
  const root = (i: KitItem) =>
    i.type === 'rule' || i.shared || !/[\\/]/.test(i.relative.replace(/^\.claude[\\/]/, ''));
  const groups: [string, KitItem[]][] = [
    [t('kit.always'), mine.filter((i) => (i.type === 'instructions' && root(i)) || i.type === 'rule')],
    [t('kit.nested'), mine.filter((i) => i.type === 'instructions' && !root(i))],
    [
      t('kit.onDemand'),
      mine.filter(
        (i) => i.type === 'skill' || i.type === 'agent' || i.type === 'command' || i.type === 'mcp',
      ),
    ],
  ];
  return (
    <aside className="gets">
      <H2 icon="inbox">{t('kit.gets')}</H2>
      <p className="mut">{t('kit.getsHint', { folder: baseName(folder) })}</p>
      {groups
        .filter(([, l]) => l.length)
        .map(([title, l]) => (
          <div key={title}>
            <h3>
              {title} <span className="mut num">{l.length}</span>
            </h3>
            <p className="chips">
              {l.slice(0, 24).map((i) => (
                <button
                  type="button"
                  key={i.path + i.name}
                  className="tag"
                  title={i.path}
                  onClick={() => openFile(i.path)}
                >
                  <Icon n={ICON[i.type]} />
                  {i.type === 'instructions' ? i.relative : i.name}
                </button>
              ))}
              {l.length > 24 && <span className="mut">{t('common.more', { count: l.length - 24 })}</span>}
            </p>
          </div>
        ))}
    </aside>
  );
}

/** Skills belong to a project, so with all of them chosen it asks for one. */
export function Kit() {
  const project = useScope();
  return project ? <KitOf key={project.id} project={project} /> : <Choose />;
}
function Choose() {
  const { t } = useTranslation();
  const some = useApp((s) => s.projects.length > 0);
  return (
    <div className="card">
      <Empty
        motion="orbit"
        title={t(some ? 'kit.choose' : 'kit.noProject')}
        action={
          some ? (
            <Button primary icon="folder-library" onClick={() => set({ palette: 'projects' })}>
              {t('kit.chooseOne')}
            </Button>
          ) : (
            <Button primary icon="add" onClick={() => set({ editing: 'new', newFolders: [] })}>
              {t('nav.addProject')}
            </Button>
          )
        }
      />
    </div>
  );
}
function KitOf({ project }: { project: Project }) {
  const { t } = useTranslation();
  const draft = useApp((s) => s.kitDraft);
  const [creating, setCreating] = useState(Boolean(draft));
  const [type, setType] = useState<KitType | ''>('');
  const [query, setQuery] = useState('');
  const fresh = useRef(false);
  const { data, error, loading, reload } = useLoad(
    () => call('kit.list', { projectId: project.id, fresh: fresh.current }),
    [project.id, creating],
  );
  if (creating) return <Create project={project} onClose={() => setCreating(false)} />;
  const rescan = () => {
    fresh.current = true;
    reload();
    fresh.current = false;
  };
  const count = (k: KitType) => data?.filter((i) => i.type === k).length ?? 0;
  const q = query.trim().toLowerCase();
  const shown =
    data?.filter(
      (i) => (!type || i.type === type) && (!q || `${i.name} ${i.description}`.toLowerCase().includes(q)),
    ) ?? [];
  const fix = (i: KitItem) =>
    i.issue === 'skipped' && i.folder
      ? attempt(
          () => call('kit.importAgents', { folder: i.path.replace(/[\\/][^\\/]+$/, '') }),
          t('kit.imported'),
        ).then(reload)
      : attempt(() => call('kit.share', { path: i.path }), t('kit.sharedDone')).then(reload);
  const add = (folder: string | null) =>
    attempt(async () => {
      const ai = preferredAi(project) === 'codex' ? 'codex' : 'claude';
      const [from] = await pick({ title: t('kit.addSkills') });
      if (!from) return;
      const made = await call('kit.add', { projectId: project.id, folder, ai, from });
      if (made.length) notify(t('kit.added', { count: made.length }));
    }).then(reload);
  const places = [
    ...project.folders.map((f) => ({
      label: `${project.name} · ${baseName(f)}`,
      icon: 'folder',
      run: () => void add(f),
    })),
    { label: t('kit.everywhere'), icon: 'globe', run: () => void add(null) },
  ];
  const remove = async (i: KitItem) => {
    const yes = await ask({
      title: t('kit.removeTitle', { name: i.name }),
      text: `${t(i.shared ? 'kit.removeShared' : 'kit.removeText')}\n${i.path}`,
      yes: t('kit.remove'),
      danger: true,
    });
    if (yes === null) return;
    await attempt(() => call('kit.remove', { path: i.path }), t('kit.removed'));
    reload();
  };
  return (
    <div className="card scr page">
      <div className="h2row">
        <h1>{t('kit.title')}</h1>
        <About />
        <span className="sp" />
        <Button icon="refresh" busy={loading && Boolean(data)} onClick={rescan}>
          {t('kit.rescan')}
        </Button>
        <Button icon="folder-opened" onClick={(e) => openMenu(e, places)}>
          {t('kit.addSkills')}
        </Button>
        <Button primary icon="add" onClick={() => setCreating(true)}>
          {t('kit.newItem')}
        </Button>
      </div>
      <div className="btns tools">
        <Segmented<KitType | ''>
          label={t('kit.type')}
          value={type}
          onChange={setType}
          options={[
            ['', `${t('common.all')} ${data?.length ?? ''}`, 'layers'],
            ...KIT_TYPES.filter(count).map((k): [KitType, string, string] => [
              k,
              `${t(`kit.${k}_plural`)} ${count(k)}`,
              ICON[k],
            ]),
          ]}
        />
        <SearchField
          className="grow"
          clearable
          aria-label={t('kit.find')}
          placeholder={t('kit.find')}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      <div className={cx('kitcols', loading && data && 'stale')} aria-busy={loading}>
        <div className="tablewrap">
          {!data && !error && <Skeleton n={8} />}
          {error && !data && <Failed error={error} retry={reload} />}
          {data && !shown.length && <p className="mut">{t('kit.empty')}</p>}
          {shown.length > 0 && (
            <table className="tb">
              <thead>
                <tr>
                  <th>{t('common.name')}</th>
                  <th>{t('kit.scope')}</th>
                  <th>{t('kit.readBy')}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {shown.map((i) => (
                  <tr key={`${i.type}${i.path}${i.name}`}>
                    <td className="wide">
                      <button
                        type="button"
                        className="namebtn"
                        onClick={() => openFile(i.path, undefined, project.id)}
                      >
                        <Icon n={ICON[i.type]} c="mut" />
                        <span>
                          <b>{i.name}</b>
                          <small className="mut clamp">{i.description || i.relative}</small>
                        </span>
                      </button>
                    </td>
                    <td className="mut nowrap">{i.shared ? t('common.shared') : baseName(i.folder ?? '')}</td>
                    <td className="nowrap">
                      {i.readBy.map((a) => (
                        <AiMark key={a} id={a} />
                      ))}
                    </td>
                    <td className="r nowrap">
                      {i.issue && (
                        <span
                          className={cx('tag', i.issue === 'skipped' && 'warn')}
                          title={i.issue === 'skipped' ? t('kit.skippedHint') : undefined}
                        >
                          {t(`kit.${i.issue}`)}
                        </span>
                      )}
                      {i.issue === 'skipped' && (
                        <Button icon="desktop-download" onClick={() => fix(i)}>
                          {t('kit.import')}
                        </Button>
                      )}
                      {!i.shared && i.type === 'skill' && (
                        <Button icon="share" onClick={() => fix(i)}>
                          {t('kit.share')}
                        </Button>
                      )}
                      {i.type !== 'mcp' && (
                        <IconButton
                          icon="trash"
                          label={t('kit.removeTitle', { name: i.name })}
                          onClick={() => remove(i)}
                        />
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        {data && data.length > 0 && <Gets items={data} folder={project.folders[0] as string} />}
      </div>
    </div>
  );
}
