/** Changes and history of the repositories of a project. */
import { useMemo, useState } from 'react';
import { TextArea } from '../affect/text-area';
import { Checkbox } from '../affect/checkbox';
import { Select } from '../affect/select';
import { Badge } from '../affect/badge';
import { useTranslation } from 'react-i18next';
import type { Commit, GitChange, Project } from '../../shared/contract';
import { call, useLoad } from '../api';
import {
  ask,
  get,
  set,
  attempt,
  notify,
  openTab,
  preferredAi,
  startSession,
  useApp,
  openPull,
  unsavedIn,
  useRepos,
} from '../state';
import { baseName, isIn, joinPath } from '../paths';
import { NewPull, type Prepared } from './NewPull';
import { gitLetter } from './tree';
import {
  ago,
  aiName,
  Button,
  cx,
  Failed,
  FileIcon,
  Icon,
  IconButton,
  openMenu,
  Segmented,
  Skeleton,
} from './ui';

/** Rows of a list of changes. */
const MANY = 400;

function ChangeRow({
  c,
  repo,
  act,
}: {
  c: GitChange;
  repo: string;
  act: (what: 'stage' | 'unstage' | 'discard', c: GitChange) => void;
}) {
  const { t } = useTranslation();
  const dir = c.file.includes('/') ? c.file.slice(0, c.file.lastIndexOf('/')) : '';
  return (
    <div className="chg">
      <button
        type="button"
        className="row"
        title={c.file}
        onClick={() => openTab({ kind: 'diff', repo, file: c.file, staged: c.staged })}
      >
        <FileIcon name={baseName(c.file)} />
        <span className="ell">
          {baseName(c.file)} <span className="mut">{dir}</span>
        </span>
      </button>
      <span className="acts">
        {!c.staged && (
          <IconButton
            icon="discard"
            label={`${t('git.discard')}: ${c.file}`}
            onClick={() => act('discard', c)}
          />
        )}
        <IconButton
          icon={c.staged ? 'remove' : 'add'}
          label={`${t(c.staged ? 'git.unstage' : 'git.stage')}: ${c.file}`}
          onClick={() => act(c.staged ? 'unstage' : 'stage', c)}
        />
      </span>
      <span className={cx('mk', `m-${c.status === '?' ? 'A' : c.status}`)}>{gitLetter(c.status)}</span>
    </div>
  );
}

const refIcon = (remote: boolean) => (remote ? 'cloud' : 'git-branch');
/** Branches that fit in the menu. */
const MENU = 40;
const messages = new Map<string, string>();
function Repo({ path, alone, projectId }: { path: string; alone: boolean; projectId: string }) {
  const { t } = useTranslation();
  const touched = useApp((s) => s.touched[path]);
  const { data, error, reload } = useLoad(() => call('git.status', { path }), [path, touched]);
  const [message, setText] = useState(messages.get(path) ?? '');
  const [busy, setBusy] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [writing, setWriting] = useState(false);
  const ai = useApp((s) => preferredAi(s.projects.find((p) => p.id === projectId) ?? null));
  const [pull, setPull] = useState<Prepared | null>(null);
  const branchesHome = useApp((s) => s.info.branches);
  /** A branch where an AI works apart, in a folder the app made. */
  const apart = Boolean(branchesHome) && isIn(branchesHome, path);
  const setMessage = (v: string) => {
    messages.set(path, v);
    setText(v);
  };
  if (error && !data) return <Failed error={error} retry={reload} />;
  if (!data) return <Skeleton n={4} />;
  if (!data.isGit) return null;
  const staged = data.changes.filter((c) => c.staged);
  const rest = data.changes.filter((c) => !c.staged);
  const branch = data.branch ?? t('git.detached');
  const doing = async (run: () => Promise<unknown>, done?: string) => {
    setBusy(true);
    const ok = await attempt(run, done);
    setBusy(false);
    reload();
    return ok;
  };
  const act = async (what: 'stage' | 'unstage' | 'discard', c: GitChange) => {
    if (
      what === 'discard' &&
      (await ask({
        title: t('git.discardTitle', { file: c.file }),
        text: t('git.discardText'),
        yes: t('git.discard'),
        danger: true,
      })) === null
    )
      return;
    await doing(() => call(`git.${what}`, { path, files: [c.file] }));
  };
  const commit = async () => {
    setCommitting(true);
    const ok = await doing(async () => {
      if (!staged.length) await call('git.stage', { path, files: rest.map((c) => c.file) });
      await call('git.commit', { path, message });
    }, t('git.committed'));
    setCommitting(false);
    // What the person writes meanwhile stays.
    if (ok && messages.get(path) === message) setMessage('');
  };
  const write = async () => {
    if (!ai) return notify(t('session.noAi'), true);
    setWriting(true);
    await attempt(async () => setMessage(await call('git.message', { path, ai })));
    setWriting(false);
  };
  const sync = async (action: 'fetch' | 'pull' | 'push') => {
    if (
      action === 'push' &&
      (await ask({ title: t('git.pushTitle', { branch }), text: t('git.pushText'), yes: t('git.push') })) ===
        null
    )
      return;
    await doing(() => call('git.sync', { path, action }), t('git.synced'));
  };
  const create = async () => {
    const name = await ask({
      title: t('git.newBranch'),
      yes: t('git.newBranch'),
      value: '',
      label: t('common.name'),
    });
    if (name?.trim()) await doing(() => call('git.switch', { path, branch: name.trim(), create: true }));
  };
  const other = async () => {
    const name = await ask({
      title: t('git.switchTo'),
      yes: t('git.switch'),
      value: '',
      label: t('common.name'),
    });
    if (name?.trim()) await doing(() => call('git.switch', { path, branch: name.trim() }));
  };
  const branches = async (e: React.MouseEvent) => {
    const at = { clientX: e.clientX, clientY: e.clientY, preventDefault: () => {} };
    await attempt(async () => {
      const list = await call('git.branches', { path });
      openMenu(at, [
        {
          label: t('git.newBranch'),
          icon: 'add',
          run: () => void create(),
        },
        ...(list.length > MENU
          ? [
              {
                label: t('git.otherBranch', { count: list.length - MENU }),
                icon: 'search',
                run: () => void other(),
              },
            ]
          : []),
        ...list.slice(0, MENU).map((b) => ({
          label: b.name,
          icon: b.current ? 'check' : refIcon(b.remote),
          run: () => void (b.current || doing(() => call('git.switch', { path, branch: b.name }))),
        })),
      ]);
    });
  };
  const putAway = async () => {
    const files = data.changes.map((c) => c.file);
    if (files.some((f) => unsavedIn(joinPath(path, f)))) return notify(t('side.saveFirst'), true);
    const name = await ask({
      title: t('git.stash'),
      text: t('git.stashText'),
      yes: t('git.stash'),
      value: t('git.stashName', { branch }),
      label: t('common.name'),
    });
    if (name !== null) await doing(() => call('git.stash', { path, message: name }), t('git.stashed'));
  };
  const kept = async (e: React.MouseEvent) => {
    const at = { clientX: e.clientX, clientY: e.clientY, preventDefault: () => {} };
    await attempt(async () => {
      const list = await call('git.stashes', { path });
      if (!list.length && !data.changes.length) return notify(t('git.noStash'));
      openMenu(at, [
        ...(data.changes.length
          ? [{ label: t('git.stash'), icon: 'archive', run: () => void putAway() }]
          : []),
        ...list.slice(0, MENU).map((s) => ({
          label: `${t('git.unstash')}: ${s.subject.replace(/^(?:WIP )?[Oo]n [^:]+: /, '')} · ${ago(s.at)}`,
          icon: 'discard',
          run: () => void doing(() => call('git.unstash', { path, sha: s.sha }), t('git.unstashed')),
        })),
      ]);
    });
  };
  /** The folder goes; the branch and its commits stay, to merge or to open a pull request. */
  const dropApart = async () => {
    const dirty = data.changes.length > 0;
    const yes = await ask({
      title: t('apart.dropTitle', { branch }),
      text: t(dirty ? 'apart.dropDirty' : 'apart.dropText', { branch }),
      yes: t('apart.drop'),
      danger: dirty,
    });
    if (yes === null) return;
    const ok = await attempt(() => call('git.dropBranch', { path, force: dirty }), t('apart.dropped'));
    if (ok)
      set({
        repos: { ...get().repos, [projectId]: (get().repos[projectId] ?? []).filter((r) => r !== path) },
      });
  };
  const all = (what: 'stage' | 'unstage', list: GitChange[]) =>
    void doing(() => call(`git.${what}`, { path, files: list.map((c) => c.file) }));
  return (
    <section className={cx('repo', !data.changes.length && 'clean')}>
      {pull && <NewPull path={path} projectId={projectId} ready={pull} onClose={() => setPull(null)} />}
      {(!alone || apart) && (
        <b className="ell">
          <Icon n={apart ? 'git-branch' : 'repo'} c="mut" /> {baseName(path)}
          {apart && <Badge>{t('apart.badge')}</Badge>}
        </b>
      )}
      <div className="repoh">
        <button
          type="button"
          className="branch ell"
          title={t('git.branches')}
          onClick={(e) => void branches(e)}
        >
          <Icon n="git-branch" /> <span className="ell">{branch}</span> <Icon n="chevron-down" />
        </button>
        <span className="sp" />
        <IconButton
          icon="git-pull-request-create"
          label={t('newPull.title')}
          disabled={busy}
          onClick={() =>
            attempt(async () => {
              const ready = await call('github.prepare', { path });
              const { repo, open } = ready;
              if (open) openPull({ repo, ...open, folder: path, projectId });
              else setPull(ready);
            })
          }
        />
        <IconButton icon="archive" label={t('git.stashes')} disabled={busy} onClick={kept} />
        {apart && (
          <IconButton icon="trash" label={t('apart.drop')} disabled={busy} onClick={() => void dropApart()} />
        )}
        <IconButton icon="sync" label={t('git.fetch')} disabled={busy} onClick={() => sync('fetch')} />
        <IconButton
          icon="arrow-down"
          className="wide"
          label={t('git.pull')}
          disabled={busy}
          onClick={() => sync('pull')}
        >
          {data.behind || ''}
        </IconButton>
        <IconButton
          icon="arrow-up"
          className="wide"
          label={t('git.push')}
          disabled={busy}
          onClick={() => sync('push')}
        >
          {data.ahead || ''}
        </IconButton>
      </div>
      {!data.changes.length ? (
        <p className="hint">
          <Icon n="check" /> {t('git.clean')}
        </p>
      ) : (
        <>
          <div className="msgbox">
            <TextArea
              minRows={2}
              maxRows={8}
              aria-label={t('git.message', { branch })}
              placeholder={t('git.message', { branch })}
              value={message}
              disabled={writing}
              onChange={(e) => setMessage(e.target.value)}
              onKeyDown={(e) =>
                e.key === 'Enter' && (e.ctrlKey || e.metaKey) && message.trim() && !busy && void commit()
              }
            />
            <IconButton
              icon="sparkle"
              className="write"
              label={ai ? t('git.write', { ai: aiName(ai) }) : t('session.noAi')}
              busy={writing}
              disabled={busy || writing}
              onClick={() => write()}
            />
          </div>
          <Button
            primary
            icon="check"
            className="full"
            busy={committing}
            disabled={busy || !message.trim()}
            onClick={() => commit()}
          >
            {staged.length ? `${t('git.commit')} (${staged.length})` : t('git.commitAll')}
          </Button>
          {staged.length > 0 && (
            <>
              <div className="grp">
                <Icon n="pass" c="ok" /> {t('git.staged')} <span className="sp" />
                <IconButton
                  icon="remove"
                  label={t('git.unstageAll')}
                  onClick={() => all('unstage', staged)}
                />
                <span className="mut num">{staged.length}</span>
              </div>
              {staged.slice(0, MANY).map((c) => (
                <ChangeRow key={c.file} c={c} repo={path} act={(w, x) => void act(w, x)} />
              ))}
              {staged.length > MANY && (
                <p className="hint">{t('common.more', { count: staged.length - MANY })}</p>
              )}
            </>
          )}
          {rest.length > 0 && (
            <>
              <div className="grp">
                <Icon n="git-branch-changes" c="mut" /> {t('git.pending')} <span className="sp" />
                <IconButton icon="add" label={t('git.stageAll')} onClick={() => all('stage', rest)} />
                <span className="mut num">{rest.length}</span>
              </div>
              {rest.slice(0, MANY).map((c) => (
                <ChangeRow key={c.file} c={c} repo={path} act={(w, x) => void act(w, x)} />
              ))}
              {rest.length > MANY && (
                <p className="hint">{t('common.more', { count: rest.length - MANY })}</p>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}

/* ---------- history ---------- */
interface Node {
  c: Commit;
  lane: number;
  /** Lines from the top of the row to its bottom: [from, to]. */
  lines: [number, number][];
  into: number[];
}
export function layout(commits: Commit[]): Node[] {
  let lanes: (string | null)[] = [];
  return commits.map((c) => {
    let lane = lanes.indexOf(c.sha);
    if (lane < 0) {
      lane = lanes.indexOf(null);
      if (lane < 0) lane = lanes.length;
    }
    const into = lanes.flatMap((s, i) => (s === c.sha ? [i] : []));
    const next = lanes.map((s) => (s === c.sha ? null : s));
    while (next.length <= lane) next.push(null);
    const lines: [number, number][] = lanes.flatMap((s, i) =>
      s && s !== c.sha ? [[i, i] as [number, number]] : [],
    );
    c.parents.forEach((p, i) => {
      let to = next.indexOf(p);
      if (to < 0) {
        to = i === 0 ? lane : next.indexOf(null);
        if (to < 0) to = next.length;
        next[to] = p;
      }
      lines.push([-1 - lane, to]);
    });
    while (next.length && next.at(-1) === null) next.pop();
    lanes = next;
    return { c, lane, lines, into };
  });
}
const X = (i: number) => 8 + Math.min(i, 7) * 11;
const LANE = ['accent', 'cyan', 'warn', 'ok', 'magenta', 'blue'].map((c) => `var(--${c})`);
const H = 44;
export function History({ path }: { path: string }) {
  const { t } = useTranslation();
  const [all, setAll] = useState(false);
  const [limit, setLimit] = useState(100);
  const touched = useApp((s) => s.touched[path]);
  const { data, error, reload } = useLoad(
    () => call('git.log', { path, limit, all }),
    [path, limit, all, touched],
  );
  const nodes = useMemo(() => layout(data ?? []), [data]);
  if (error && !data) return <Failed error={error} retry={reload} />;
  const width =
    X(Math.min(7, Math.max(0, ...nodes.map((n) => Math.max(n.lane, ...n.lines.map((l) => l[1])))))) + 8;
  return (
    <>
      <Checkbox
        className="pad"
        label={t('git.allBranches')}
        checked={all}
        onChange={(e) => setAll(e.target.checked)}
      />
      {!data && <Skeleton n={10} />}
      {data?.length === 0 && <p className="hint">{t('git.noCommits')}</p>}
      {nodes.map(({ c, lane, lines, into }) => (
        <button
          type="button"
          key={c.sha}
          className="row commit"
          style={{ height: H }}
          title={`${c.subject}\n${c.sha.slice(0, 10)}`}
          onClick={() => openTab({ kind: 'commit', repo: path, sha: c.sha, subject: c.subject })}
        >
          <svg width={width} height={H} aria-hidden="true">
            {into.map((i) => (
              <path
                key={`i${i}`}
                d={`M${X(i)} 0C${X(i)} ${H / 4} ${X(lane)} ${H / 4} ${X(lane)} ${H / 2}`}
                stroke={LANE[i % 6]}
              />
            ))}
            {lines.map(([a, b], i) =>
              a < 0 ? (
                <path
                  key={i}
                  d={`M${X(-1 - a)} ${H / 2}C${X(-1 - a)} ${H * 0.8} ${X(b)} ${H * 0.7} ${X(b)} ${H}`}
                  stroke={LANE[b % 6]}
                />
              ) : (
                <path key={i} d={`M${X(a)} 0V${H}`} stroke={LANE[a % 6]} />
              ),
            )}
            <circle
              cx={X(lane)}
              cy={H / 2}
              r="3.5"
              fill={LANE[lane % 6]}
              stroke="var(--sf)"
              strokeWidth="2"
            />
          </svg>
          <span className="grow">
            <span className="ell">
              {c.refs.slice(0, 2).map((r) => (
                <Badge key={r} icon={<Icon n={r.startsWith('tag: ') ? 'tag' : refIcon(r.includes('/'))} />}>
                  {r.replace(/^tag: /, '')}
                </Badge>
              ))}
              {c.subject}
            </span>
            <small className="mut ell">
              {c.author} · {ago(c.at)}
            </small>
          </span>
        </button>
      ))}
      {data && data.length >= limit && limit < 1000 && (
        <button type="button" className="link pad" onClick={() => setLimit(Math.min(1000, limit + 200))}>
          {t('common.more', { count: 200 })}
        </button>
      )}
    </>
  );
}

/** `alone` leaves the history out, for a page that shows it next to the changes. */
export function Changes({ project, alone = false }: { project: Project; alone?: boolean }) {
  const { t } = useTranslation();
  const [tab, setTab] = useState<'changes' | 'history'>('changes');
  const repos = useRepos(project);
  const [pick, setPick] = useState<string | null>(null);
  const ais = useApp((s) => s.ais);
  const repo = repos?.find((r) => r === pick) ?? repos?.[0];
  const main = preferredAi(project);
  // A second opinion is worth more from a different AI, when there is one.
  const other = ais.find((a) => a.installed && a.id !== main)?.id ?? main;
  const second = () => {
    if (!other) return notify(t('session.noAi'), true);
    void startSession({ projectId: project.id, ai: other, prompt: t('session.secondPrompt') });
  };
  return (
    <>
      <div className="head">
        {alone ? (
          <h2 className="ell">
            <Icon n="source-control" /> {t('git.changes')}
          </h2>
        ) : (
          <Segmented
            label={t('nav.changes')}
            value={tab}
            onChange={setTab}
            options={[
              ['changes', t('git.changes'), 'source-control'],
              ['history', t('git.history'), 'history'],
            ]}
          />
        )}
      </div>
      <div className="scr">
        {!repos && <Skeleton n={6} />}
        {repos?.length === 0 && <p className="hint">{t('git.none')}</p>}
        {tab === 'changes' && (
          <div className="repos">
            {repos?.map((r) => (
              <Repo key={r} path={r} projectId={project.id} alone={repos.length === 1} />
            ))}
          </div>
        )}
        {tab === 'history' && repo && (
          <>
            {(repos?.length ?? 0) > 1 && (
              <Select
                className="pad"
                aria-label={t('project.folders')}
                value={repo}
                onChange={setPick}
                options={(repos ?? []).map((r) => ({
                  value: r,
                  label: baseName(r),
                  icon: <Icon n="repo" />,
                }))}
              />
            )}
            <History key={repo} path={repo} />
          </>
        )}
      </div>
      {tab === 'changes' && other && (repos?.length ?? 0) > 0 && (
        <div className="foot">
          <Button icon="eye" className="full" onClick={second}>
            {t('session.second')} · {aiName(other)}
          </Button>
        </div>
      )}
    </>
  );
}
