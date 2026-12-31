/** Git through the installed binary. Reads never lock or refresh the index of the repository. */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readFile, realpath, rm, stat } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import type { Branch, ClonePhase, Commit, GitChange, GitStatus, Stash } from '../shared/contract';
import { StudioError } from './errors';
import { assertInside, isInside, same } from './paths';
import { namesNetwork } from './repo-config';
import { run, which, type RunResult } from './run';

/**
 * Looking at a repository must never run a program that it names. Its config can name one for fsmonitor,
 * signatures, filters and missing objects, and it can hide a second repository in a normal folder.
 */
const SAFE = [
  'core.fsmonitor=false',
  'core.quotepath=false',
  'log.showSignature=false',
  'safe.bareRepository=explicit',
  // Before git 2.45, looking at a missing object could fetch it, with the ssh program that the repository names.
  'protocol.allow=never',
].flatMap((c) => ['-c', c]);
const NO_HOOKS = ['-c', 'core.hooksPath=/dev/null'];
/** The copies of pull requests hold the code of strangers. */
let copies: string | null = null;
export function setCopies(folder: string): void {
  copies = folder;
}
const MAX_TEXT = 5 * 1024 * 1024;
/** Hooks can run the tests of a project, and stopping git halfway leaves its lock behind. */
const WRITE_MS = 30 * 60_000;

const readEnv = () => ({
  ...process.env,
  GIT_OPTIONAL_LOCKS: '0',
  GIT_TERMINAL_PROMPT: '0',
  GIT_NO_LAZY_FETCH: '1',
  LC_ALL: 'C',
});
const read = async (
  cwd: string,
  args: string[],
  o: { max?: number; input?: string; env?: Record<string, string> } = {},
): Promise<RunResult> =>
  (await namesNetwork(cwd))
    ? { code: -1, out: '', err: 'This repository uses a folder of another computer.', cut: false }
    : run('git', [...SAFE, ...args], { cwd, ...o, env: { ...readEnv(), ...o.env } });

/** Before 2.31, git ignores the settings that turn the filters off. */
let recent: Promise<boolean> | undefined;
const isRecent = () =>
  (recent ??= run('git', ['--version']).then((r) => {
    const [, major, minor] = /(\d+)\.(\d+)/.exec(r.out) ?? [];
    return Number(major) > 2 || (Number(major) === 2 && Number(minor) >= 31);
  }));

/**
 * Turns off the filters that the repository itself defines. The ones of the person, such as LFS, stay.
 * Null when it cannot be sure of having them all: then nobody should look at the repository.
 */
async function withoutFilters(cwd: string): Promise<Record<string, string> | null> {
  if (!(await isRecent())) return null;
  const r = await read(cwd, ['config', '--show-scope', '-z', '--name-only', '--get-regexp', '^filter\\.']);
  // 1 means that there are none. A name that is not UTF-8 would turn off another filter.
  if (r.cut || (r.code !== 0 && r.code !== 1) || r.out.includes('\uFFFD')) return null;
  const parts = r.out.split('\0');
  const names = new Set<string>();
  for (let i = 0; i + 1 < parts.length; i += 2)
    if (parts[i] === 'local' || parts[i] === 'worktree')
      names.add((parts[i + 1] as string).split('.').slice(0, -1).join('.'));
  const off = [...names].flatMap((n) => [
    [`${n}.clean`, ''],
    [`${n}.process`, ''],
    [`${n}.required`, 'false'],
  ]);
  // By environment: unlike `-c`, it takes any name.
  const env: Record<string, string> = { GIT_CONFIG_COUNT: String(off.length) };
  off.forEach(([key = '', value = ''], i) => {
    env[`GIT_CONFIG_KEY_${i}`] = key;
    env[`GIT_CONFIG_VALUE_${i}`] = value;
  });
  return env;
}

async function write(
  cwd: string,
  args: string[],
  o: { input?: string; timeout?: number } = {},
): Promise<string> {
  // A relative hooksPath, as husky sets, would take the hooks of the pull request in its copy.
  const stranger = copies !== null && isInside(copies, cwd);
  const r = await run('git', stranger ? [...NO_HOOKS, '-c', 'core.fsmonitor=false', ...args] : args, {
    cwd,
    timeout: WRITE_MS,
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
    ...o,
  });
  if (r.code !== 0) throw new StudioError('failed', (r.err || r.out).trim());
  return (r.out + r.err).trim();
}

export const NO_GIT: GitStatus = {
  isGit: false,
  root: '',
  branch: null,
  upstream: null,
  ahead: 0,
  behind: 0,
  changes: [],
};
/** Parses `git status --porcelain=v2 -z --branch`. */
export function parseStatus(out: string): GitStatus {
  const s: GitStatus = { ...NO_GIT, isGit: true, changes: [] };
  const parts = out.split('\0');
  const add = (xy: string, file: string, from: string | null) => {
    const [x = '.', y = '.'] = xy;
    if (x !== '.') s.changes.push({ file, from, status: x, staged: true });
    if (y !== '.') s.changes.push({ file, from: null, status: y, staged: false });
  };
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i] ?? '';
    if (p.startsWith('# branch.head ')) s.branch = p.slice(14) === '(detached)' ? null : p.slice(14);
    else if (p.startsWith('# branch.upstream ')) s.upstream = p.slice(18);
    else if (p.startsWith('# branch.ab ')) {
      const m = /\+(\d+) -(\d+)/.exec(p);
      s.ahead = Number(m?.[1] ?? 0);
      s.behind = Number(m?.[2] ?? 0);
    } else if (p.startsWith('1 ')) add(p.slice(2, 4), p.split(' ').slice(8).join(' '), null);
    else if (p.startsWith('2 ')) add(p.slice(2, 4), p.split(' ').slice(9).join(' '), parts[++i] ?? null);
    else if (p.startsWith('u '))
      s.changes.push({ file: p.split(' ').slice(10).join(' '), from: null, status: 'U', staged: false });
    else if (p.startsWith('? ')) s.changes.push({ file: p.slice(2), from: null, status: '?', staged: false });
  }
  return s;
}

export async function status(path: string): Promise<GitStatus> {
  const env = await withoutFilters(path);
  if (!env) return NO_GIT;
  const [r, up] = await Promise.all([
    read(
      path,
      [
        'status',
        '--porcelain=v2',
        '-z',
        '--branch',
        '--untracked-files=all',
        // Looking inside a submodule would use the config of the submodule.
        '--ignore-submodules=dirty',
      ],
      { env },
    ),
    read(path, ['rev-parse', '--show-cdup']),
  ]);
  if (r.code !== 0) return NO_GIT;
  return { ...parseStatus(r.out), root: resolve(path, up.out.trim()) };
}

/** Never fails: a folder without git ignores nothing. */
export async function ignored(path: string, files: string[]): Promise<string[]> {
  const r = await read(path, ['check-ignore', '-z', '--stdin'], { input: files.join('\0') });
  return r.code === 0 ? r.out.split('\0').filter(Boolean) : [];
}

const text = (s: string) => (s.includes('\0') ? null : s);

/** Paths from `git status` are relative to the top of the repository, which may be above the folder. */
async function top(path: string): Promise<string> {
  const r = await read(path, ['rev-parse', '--show-toplevel']);
  if (r.code !== 0) throw new StudioError('failed', r.err.trim());
  const root = r.out.trim();
  // The config of a repository can name any folder as its top (`core.worktree`), such as the home folder.
  let holder = path;
  while (!existsSync(join(holder, '.git')) && dirname(holder) !== holder) holder = dirname(holder);
  const [a, b] = await Promise.all([realpath(root), realpath(holder)]);
  if (!same(a, b)) throw new StudioError('outside', root);
  // Git resolves links (`/var` is `/private/var` on macOS): keep the path as the person gave it, like `status`.
  return holder;
}

export async function diff(
  path: string,
  file: string,
  o: { staged?: boolean | undefined; sha?: string | undefined },
) {
  const root = await top(path);
  const show = async (spec: string) => {
    const r = await read(root, ['show', '--no-textconv', `${spec}:${file}`], { max: MAX_TEXT });
    if (r.cut) return null;
    return r.code === 0 ? text(r.out) : '';
  };
  let before: string | null;
  let after: string | null;
  if (o.sha) [before, after] = await Promise.all([show(`${o.sha}^`), show(o.sha)]);
  else if (o.staged) [before, after] = await Promise.all([show('HEAD'), show('')]);
  else {
    const full = assertInside([root], join(root, file));
    [before, after] = await Promise.all([
      show('').then((v) => (v === '' ? show('HEAD') : v)),
      stat(full)
        .then((s) => (s.size > MAX_TEXT ? null : readFile(full, 'utf8').then(text)))
        // A deleted file has no text.
        .catch(() => ''),
    ]);
  }
  return {
    path: join(root, file),
    before: before ?? '',
    after: after ?? '',
    binary: before === null || after === null,
  };
}

const stdinPaths = ['--pathspec-from-file=-', '--pathspec-file-nul'];
const literal = (cwd: string, args: string[], files: string[]) =>
  write(cwd, ['--literal-pathspecs', ...args, ...stdinPaths], { input: files.join('\0') });

export async function stage(path: string, files: string[]): Promise<void> {
  await literal(await top(path), ['add', '-A'], files);
}
export async function unstage(path: string, files: string[]): Promise<void> {
  const root = await top(path);
  const born = (await read(root, ['rev-parse', '-q', '--verify', 'HEAD'])).code === 0;
  await literal(root, born ? ['reset', '-q', 'HEAD'] : ['rm', '-q', '--cached', '-r'], files);
}
export async function discard(path: string, files: string[]): Promise<void> {
  const root = await top(path);
  const untracked = new Set((await status(root)).changes.filter((c) => c.status === '?').map((c) => c.file));
  const tracked = files.filter((f) => !untracked.has(f));
  if (tracked.length) await literal(root, ['restore', '--worktree'], tracked);
  for (const f of files) if (untracked.has(f)) await rm(assertInside([root], join(root, f)), { force: true });
}
export async function commit(path: string, message: string): Promise<void> {
  await write(path, ['commit', '-F', '-'], { input: message });
}

const SEP = '\x1f';
/** Changes put away for later, the last one first. */
export async function stashes(path: string): Promise<Stash[]> {
  const r = await read(path, ['stash', 'list', '-z', `--format=%H${SEP}%gs${SEP}%ct`]);
  return r.out
    .split('\0')
    .filter(Boolean)
    .map((l) => l.split(SEP))
    .map(([sha = '', subject = '', at = '']) => ({ sha, subject, at: Number(at) * 1000 }));
}
export async function stash(path: string, message: string): Promise<void> {
  await write(await top(path), ['stash', 'push', '-u', ...(message ? ['-m', message] : [])]);
}
/** Git names them by position, and that changes. With conflicts, git keeps the copy. */
export async function unstash(path: string, sha: string): Promise<void> {
  const i = (await stashes(path)).findIndex((s) => s.sha === sha);
  if (i < 0) throw new StudioError('notFound', sha);
  await write(await top(path), ['stash', 'pop', `stash@{${i}}`]);
}

function parseLog(out: string): Commit[] {
  return out
    .split('\0')
    .map((l) => l.replace(/^\n/, '').split(SEP))
    .filter((f) => f.length >= 6)
    .map(([sha = '', parents = '', author = '', at = '', refs = '', subject = '']) => ({
      sha,
      parents: parents.split(' ').filter(Boolean),
      author,
      at: Number(at) * 1000,
      subject,
      refs: refs
        .split(', ')
        .map((r) => r.replace(/^HEAD -> /, ''))
        .filter((r) => r && r !== 'HEAD' && !r.endsWith('/HEAD')),
    }));
}
export async function log(path: string, limit: number, all = false): Promise<Commit[]> {
  const format = ['%H', '%P', '%an', '%ct', '%D', '%s'].join('%x1f');
  const r = await read(path, [
    'log',
    '-z',
    '--topo-order',
    `-n${limit}`,
    `--format=${format}`,
    ...(all ? ['--branches', '--remotes'] : []),
    '--',
  ]);
  return r.code === 0 ? parseLog(r.out) : [];
}
export async function commitFiles(path: string, sha: string): Promise<GitChange[]> {
  const r = await read(path, [
    'diff-tree',
    '-r',
    '-z',
    '-m',
    '--first-parent',
    '--root',
    '--no-commit-id',
    '--name-status',
    sha,
    '--',
  ]);
  const p = r.out.split('\0');
  const out: GitChange[] = [];
  for (let i = 0; i + 1 < p.length; i += 2)
    out.push({ status: p[i]?.[0] ?? 'M', file: p[i + 1] ?? '', from: null, staged: false });
  return out;
}
export async function branches(path: string): Promise<Branch[]> {
  const r = await read(path, [
    'for-each-ref',
    '--sort=-committerdate',
    `--format=%(refname)${SEP}%(HEAD)${SEP}%(committerdate:unix)`,
    'refs/heads',
    'refs/remotes',
  ]);
  return r.out
    .split('\n')
    .filter((l) => l && !l.includes(`/HEAD${SEP}`))
    .map((l) => {
      const [name = '', head = '', at = ''] = l.split(SEP);
      return {
        name: name.replace(/^refs\/(heads|remotes)\//, ''),
        remote: name.startsWith('refs/remotes/'),
        current: head === '*',
        at: Number(at) * 1000,
      };
    });
}
export async function switchTo(path: string, branch: string, create = false): Promise<void> {
  if (create) return void (await write(path, ['switch', '-c', branch]));
  const b = (await branches(path)).find((x) => x.name === branch);
  await write(path, b?.remote ? ['switch', '--track', branch] : ['switch', branch]);
}
export async function sync(path: string, action: 'fetch' | 'pull' | 'push'): Promise<string> {
  if (action === 'fetch') return write(path, ['fetch', '--prune']);
  if (action === 'pull') return write(path, ['pull', '--ff-only']);
  const s = await status(path);
  if (!s.branch) throw new StudioError('failed', 'detached HEAD');
  return write(path, s.upstream ? ['push'] : ['push', '-u', 'origin', s.branch]);
}

/** The name of the folder that git would choose. */
export function cloneName(url: string): string {
  const name = /([\w.-]+?)(?:\.git)?\/*$/.exec(url)?.[1] ?? '';
  if (!name || /^\.+$/.test(name) || name.startsWith('-')) throw new StudioError('failed', url);
  return name;
}
const PHASES: [RegExp, ClonePhase][] = [
  [/^Counting objects/, 'count'],
  [/^Compressing objects/, 'compress'],
  [/^Receiving objects/, 'receive'],
  [/^Resolving deltas/, 'resolve'],
  [/^Updating files/, 'checkout'],
];
/** The last step that `git clone --progress` names in its output, with its percent. */
export function cloneStep(text: string): { phase: ClonePhase; percent: number } | null {
  const lines = text.split(/[\r\n]+/).reverse();
  for (const l of lines) {
    const m = /^(?:remote: )?(.+?):\s+(\d+)%/.exec(l.trim());
    const phase = m && PHASES.find(([re]) => re.test(m[1] ?? ''))?.[1];
    if (m && phase) return { phase, percent: Number(m[2]) };
  }
  return null;
}

/**
 * Clones with its progress. Stopping it, or a failure, removes the folder it had started.
 * Without a terminal git cannot ask for a password: a repository that needs one fails instead of waiting.
 */
export async function clone(
  url: string,
  parent: string,
  o: { onProgress?: (p: { phase: ClonePhase; percent: number }) => void; signal?: AbortSignal } = {},
): Promise<string> {
  const target = join(parent, cloneName(url));
  if (existsSync(target)) throw new StudioError('exists', target);
  o.onProgress?.({ phase: 'connect', percent: 0 });
  return new Promise((done, fail) => {
    const child = spawn(which('git') ?? 'git', ['clone', '--progress', '--', url, target], {
      cwd: parent,
      env: {
        ...process.env,
        GIT_TERMINAL_PROMPT: '0',
        GIT_SSH_COMMAND: process.env.GIT_SSH_COMMAND ?? 'ssh -o BatchMode=yes',
      },
      windowsHide: true,
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    let err = '';
    let last = '';
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (chunk: string) => {
      err = (err + chunk).slice(-20_000);
      const step = cloneStep(chunk);
      const key = step && `${step.phase}${step.percent}`;
      if (step && key !== last) {
        last = key ?? '';
        o.onProgress?.(step);
      }
    });
    const timer = setTimeout(() => child.kill(), WRITE_MS);
    const stop = () => child.kill();
    o.signal?.addEventListener('abort', stop);
    const end = (e: StudioError | null) => {
      clearTimeout(timer);
      o.signal?.removeEventListener('abort', stop);
      if (!e) return done(target);
      void rm(target, { recursive: true, force: true }).finally(() => fail(e));
    };
    child.on('error', (e) => end(new StudioError('failed', e.message)));
    child.on('close', (code) => {
      if (o.signal?.aborted) return end(new StudioError('cancelled'));
      if (code !== 0) {
        const lines = err
          .split(/[\r\n]+/)
          .filter((l) => l.trim() && !cloneStep(l) && !l.startsWith('Cloning into'));
        return end(new StudioError('failed', lines.join('\n').trim() || `git clone ${code}`));
      }
      end(null);
    });
  });
}

/** owner/name when the origin is on github.com. Credentials inside the URL are never kept. */
export function parseGithub(url: string): string | null {
  const m =
    /^(?:https?:\/\/(?:[^@/]*@)?(?:www\.)?github\.com\/|(?:ssh:\/\/)?git@(?:ssh\.)?github\.com(?::443)?[:/])([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/i.exec(
      url.trim(),
    );
  // A name of only dots would lead the token to another address of the API.
  const name = m?.[1];
  return name && !name.split('/').some((x) => /^\.+$/.test(x)) ? name : null;
}
export async function githubName(path: string): Promise<string | null> {
  const r = await read(path, ['config', '--get', 'remote.origin.url']);
  return r.code === 0 ? parseGithub(r.out) : null;
}
/** Files git knows about plus new ones that are not ignored. */
export async function listFiles(path: string): Promise<string[] | null> {
  const r = await read(path, [
    'ls-files',
    '-z',
    '--cached',
    '--others',
    '--exclude-standard',
    '--deduplicate',
  ]);
  return r.code === 0 ? r.out.split('\0').filter(Boolean) : null;
}
/** A copy of the exact commit the person saw. No hook runs: it would run with the code of a stranger. */
export async function worktree(path: string, target: string, prNumber: number, sha: string): Promise<void> {
  const ref = `refs/codepilot/pr-${prNumber}`;
  await write(path, [...NO_HOOKS, 'fetch', 'origin', `+refs/pull/${prNumber}/head:${ref}`]);
  const now = (await read(path, ['rev-parse', ref])).out.trim();
  if (now !== sha) throw new StudioError('pullMoved');
  try {
    await write(path, [...NO_HOOKS, 'worktree', 'add', '--detach', target, sha]);
  } catch (e) {
    // Half a copy would look ready the next time.
    await write(path, ['worktree', 'remove', '--force', target]).catch(() => {});
    throw e;
  }
}
/** A new branch from the commit in use, in its own folder, where an AI works without touching the files of the person. */
export async function branchCopy(repo: string, target: string, branch: string): Promise<void> {
  try {
    await write(repo, ['worktree', 'add', '-b', branch, target, 'HEAD']);
  } catch (e) {
    await write(repo, ['worktree', 'remove', '--force', target]).catch(() => {});
    throw e;
  }
}
/** Takes away the folder of a branch; the branch and its commits stay. Git refuses when it has changes, unless forced. */
export async function dropBranchCopy(target: string, force: boolean): Promise<void> {
  const common = (await read(target, ['rev-parse', '--path-format=absolute', '--git-common-dir'])).out.trim();
  if (!common) throw new StudioError('failed', target);
  await write(dirname(common), ['worktree', 'remove', ...(force ? ['--force'] : []), target]);
}
/** Git refuses when the copy has changes, and then it stays. */
export async function removeWorktree(path: string, target: string): Promise<void> {
  await write(path, ['worktree', 'remove', target]).catch(() => {});
}

const LIMIT = 60_000;
/** What a commit would take, as text for an AI: the staged changes, or every change when none is. */
/** What a branch adds to its base, for an AI to describe: the commits, the diff, and the template of pull requests. */
export async function branchWork(
  path: string,
  base: string,
): Promise<{ commits: string; diff: string; template: string }> {
  // The base GitHub knows is the one to compare with; the local one can be old or missing.
  const remote = await read(path, ['rev-parse', '-q', '--verify', `refs/remotes/origin/${base}`]);
  const from = remote.code === 0 ? `origin/${base}` : base;
  const [log, diff, root] = await Promise.all([
    read(path, ['log', '--format=%s%n%b', `${from}..HEAD`, '--']),
    read(
      path,
      ['diff', '--no-color', '--no-ext-diff', '--no-textconv', '--stat', '--patch', `${from}...HEAD`, '--'],
      {
        max: LIMIT * 4,
      },
    ),
    top(path),
  ]);
  if (log.code !== 0) throw new StudioError('failed', log.err.trim());
  const names = [
    '.github/pull_request_template.md',
    '.github/PULL_REQUEST_TEMPLATE.md',
    'docs/pull_request_template.md',
    'pull_request_template.md',
  ];
  let template = '';
  for (const name of names) {
    const full = join(root, name);
    if (!existsSync(full)) continue;
    template = (await readFile(full, 'utf8')).slice(0, 8000);
    break;
  }
  return { commits: log.out.trim().slice(0, 20_000), diff: diff.out.slice(0, LIMIT), template };
}

export async function pending(path: string): Promise<{ diff: string; recent: string }> {
  const flags = ['diff', '--no-color', '--no-ext-diff', '--no-textconv', '--stat', '--patch'];
  const staged = await read(path, [...flags, '--cached'], { max: LIMIT * 4 });
  let diff = staged.out;
  if (!diff.trim()) {
    const all = await read(path, flags, { max: LIMIT * 4 });
    const fresh = await read(path, ['ls-files', '--others', '--exclude-standard']);
    const added = fresh.out.trim();
    diff = all.out + (added ? `\nNew files:\n${added}\n` : '');
  }
  const log = await read(path, ['log', '-15', '--format=%s']);
  return { diff: diff.slice(0, LIMIT), recent: log.code === 0 ? log.out.trim() : '' };
}
