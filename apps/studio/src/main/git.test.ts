import { INPUTS } from '../shared/contract';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'bun:test';
import * as git from './git';
import { run, which } from './run';

let dir = '';
const g = (...args: string[]) => run('git', args, { cwd: dir });
beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'studio-git-'));
  await g('init', '-b', 'main');
  await g('config', 'user.email', 'test@example.com');
  await g('config', 'user.name', 'Test');
  await g('config', 'core.autocrlf', 'false');
  writeFileSync(join(dir, 'a.txt'), 'one\n');
  await g('add', '.');
  await g('commit', '-m', 'first');
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('git', () => {
  it('gives an AI the staged changes, or all of them with the new files, and the last commits', async () => {
    writeFileSync(join(dir, 'a.txt'), 'changed\n');
    writeFileSync(join(dir, 'fresh.txt'), 'new\n');
    const all = await git.pending(dir);
    expect(all.diff).toContain('+changed');
    expect(all.diff).toContain('New files:\nfresh.txt');
    expect(all.recent).toBe('first');
    await g('add', 'fresh.txt');
    const staged = await git.pending(dir);
    expect(staged.diff).toContain('fresh.txt');
    expect(staged.diff).not.toContain('+changed');
    await g('reset', '-q', 'fresh.txt');
    rmSync(join(dir, 'fresh.txt'));
    await g('checkout', '--', 'a.txt');
  });
  it('tells what it ignores and never fails without git', async () => {
    writeFileSync(join(dir, '.git', 'info', 'exclude'), 'out/\n*.log\n');
    const all = ['a.txt', 'b.log', 'out/x.js'].map((f) => join(dir, f));
    expect(await git.ignored(dir, all)).toEqual(all.slice(1));
    expect(await git.ignored(dir, [join(dir, 'a.txt')])).toEqual([]);
    expect(await git.ignored(tmpdir(), [join(tmpdir(), 'x')])).toEqual([]);
  });
  it('reads, stages, commits and discards', async () => {
    writeFileSync(join(dir, 'a.txt'), 'two\n');
    writeFileSync(join(dir, 'año nuevo.txt'), 'x\n');
    let s = await git.status(dir);
    expect(s.branch).toBe('main');
    expect(s.changes.map((c) => [c.file, c.status, c.staged])).toEqual([
      ['a.txt', 'M', false],
      ['año nuevo.txt', '?', false],
    ]);
    expect(await git.diff(dir, 'a.txt', {})).toMatchObject({ before: 'one\n', after: 'two\n' });

    await git.stage(dir, ['año nuevo.txt']);
    s = await git.status(dir);
    expect(s.changes.find((c) => c.staged)?.status).toBe('A');
    await git.unstage(dir, ['año nuevo.txt']);
    expect((await git.status(dir)).changes.some((c) => c.staged)).toBe(false);

    await git.stage(dir, ['a.txt']);
    await git.commit(dir, 'second\n\nbody');
    await git.discard(dir, ['año nuevo.txt']);
    expect((await git.status(dir)).changes).toEqual([]);

    const log = await git.log(dir, 10);
    expect(log.map((c) => c.subject)).toEqual(['second', 'first']);
    expect(log[0]?.refs).toEqual(['main']);
    expect(log[0]?.parents).toEqual([log[1]?.sha ?? '']);
    expect((await git.commitFiles(dir, log[0]?.sha ?? '')).map((c) => c.file)).toEqual(['a.txt']);
    expect(await git.diff(dir, 'a.txt', { sha: log[0]?.sha })).toMatchObject({
      before: 'one\n',
      after: 'two\n',
    });
  });

  it('does not write the index when it reads', async () => {
    const before = readFileSync(join(dir, '.git', 'index'));
    writeFileSync(join(dir, 'a.txt'), 'two\n');
    await git.status(dir);
    await git.log(dir, 5);
    expect(readFileSync(join(dir, '.git', 'index')).equals(before)).toBe(true);
  });

  it('never runs a program named by the repository config', async () => {
    const mark = join(dir, 'ran');
    await g('config', 'core.fsmonitor', `touch "${mark.replace(/\\/g, '/')}"`);
    await git.status(dir);
    expect((await git.status(dir)).changes.map((c) => c.file)).not.toContain('ran');
    await g('config', '--unset', 'core.fsmonitor');
  });

  it('refuses to discard outside the repository', async () => {
    await expect(git.diff(dir, '../secret', {})).rejects.toThrow();
  });
});

describe('repositories of others', () => {
  // A program that leaves a file behind, with paths that a shell of any system reads.
  const mark = () => join(dir, '..', `${dir.split(/[\\/]/).pop()}-ran`);
  const command = () => `node -e "require('fs').writeFileSync('${mark().replace(/\\/g, '/')}','x')"`;
  afterEach(() => rmSync(mark(), { force: true }));
  it('does not run the filters of the repository, also from an included file', async () => {
    const extra = join(dir, '.git', 'extra');
    writeFileSync(extra, `[filter "a=b.c"]\n\tclean = ${JSON.stringify(command())}\n\trequired = true\n`);
    await g('config', 'include.path', 'extra');
    writeFileSync(join(dir, '.git', 'info', 'attributes'), '*.txt filter=a=b.c\n');
    writeFileSync(join(dir, 'a.txt'), 'changed\n');
    // Without the protection it runs: the test would prove nothing otherwise.
    await g('status');
    await g('diff', '--stat');
    const works = existsSync(mark());
    rmSync(mark(), { force: true });
    await git.status(dir);
    await git.diff(dir, 'a.txt', {});
    expect({ works, ran: existsSync(mark()) }).toEqual({ works: true, ran: false });
    await g('config', '--unset', 'include.path');
    rmSync(join(dir, '.git', 'info', 'attributes'));
  });
  it('does not enter a repository hidden in a normal folder', async () => {
    const bare = join(dir, 'tools');
    await run('git', ['init', '--bare', bare], { cwd: dir });
    expect((await git.status(bare)).isGit).toBe(false);
    rmSync(bare, { recursive: true, force: true });
  });
  it('gives the top of the repository to a project in one of its folders', async () => {
    mkdirSync(join(dir, 'api'));
    writeFileSync(join(dir, 'api', 'x.ts'), '1');
    const s = await git.status(join(dir, 'api'));
    expect(s.root).toBe(dir);
    expect(s.changes.map((c) => c.file)).toContain('api/x.ts');
    expect((await git.diff(join(dir, 'api'), 'api/x.ts', {})).path).toBe(join(dir, 'api', 'x.ts'));
    rmSync(join(dir, 'api'), { recursive: true });
  });
  it('does not touch files outside when the config names another top', async () => {
    const outer = `${dir}-outer`;
    const inner = join(outer, 'inner');
    mkdirSync(inner, { recursive: true });
    await run('git', ['init', inner], { cwd: outer });
    await run('git', ['config', 'core.worktree', outer.replace(/\\/g, '/')], { cwd: inner });
    writeFileSync(join(outer, 'mine.txt'), 'mine');
    await expect(git.discard(inner, ['mine.txt'])).rejects.toMatchObject({ code: 'outside' });
    expect(existsSync(join(outer, 'mine.txt'))).toBe(true);
    rmSync(outer, { recursive: true, force: true });
  });
  it('copies only the commit that the person saw, and runs no hook', async () => {
    const origin = `${dir}-origin`;
    const copy = `${dir}-copy`;
    await run('git', ['clone', '--bare', dir, origin], { cwd: dir });
    const sha = (await g('rev-parse', 'HEAD')).out.trim();
    await run('git', ['update-ref', 'refs/pull/7/head', sha], { cwd: origin });
    await g('remote', 'add', 'origin', origin);
    writeFileSync(join(dir, '.git', 'hooks', 'post-checkout'), `#!/bin/sh\n${command()}\n`, { mode: 0o755 });
    await expect(git.worktree(dir, copy, 7, 'a'.repeat(40))).rejects.toMatchObject({ code: 'pullMoved' });
    expect(existsSync(copy)).toBe(false);
    await git.worktree(dir, copy, 7, sha);
    expect(existsSync(join(copy, 'a.txt'))).toBe(true);
    expect(existsSync(mark())).toBe(false);
    writeFileSync(join(copy, 'note.txt'), 'mine');
    await git.removeWorktree(dir, copy);
    expect(existsSync(join(copy, 'note.txt'))).toBe(true);
    rmSync(join(copy, 'note.txt'));
    await git.removeWorktree(dir, copy);
    expect(existsSync(copy)).toBe(false);
    rmSync(origin, { recursive: true, force: true });
  });
  it('survives a program that ends before it reads everything', async () => {
    const r = await run(process.execPath, ['-e', 'process.exit(3)'], { input: 'x'.repeat(5_000_000) });
    expect(r.code).toBe(3);
  });
  it('never takes a program from the current folder', () => {
    expect(which('git', ['', '.', 'bin'].join(delimiter))).toBeNull();
  });
});

describe('parsers', () => {
  it('reads renames and conflicts', () => {
    const s = git.parseStatus(
      [
        '# branch.head dev',
        '# branch.upstream origin/dev',
        '# branch.ab +2 -1',
        '2 R. N... 1 1 1 a b R100 new name.txt',
        'old.txt',
        'u UU N... 1 1 1 1 a b c both.txt',
        '',
      ].join('\0'),
    );
    expect(s).toMatchObject({ branch: 'dev', upstream: 'origin/dev', ahead: 2, behind: 1 });
    expect(s.changes).toEqual([
      { file: 'new name.txt', from: 'old.txt', status: 'R', staged: true },
      { file: 'both.txt', from: null, status: 'U', staged: false },
    ]);
  });
  it('finds GitHub names and drops credentials', () => {
    expect(git.parseGithub('https://user:secret@github.com/acme/api.git')).toBe('acme/api');
    expect(git.parseGithub('git@github.com:acme/api.js.git\n')).toBe('acme/api.js');
    expect(git.parseGithub('https://gitlab.com/acme/api.git')).toBeNull();
    expect(git.parseGithub('https://github.com/../x')).toBeNull();
    expect(git.parseGithub('git@github.com:acme/..')).toBeNull();
    expect(git.parseGithub('https://evil.com/github.com/acme/api')).toBeNull();
  });
});
describe('clone', () => {
  it('names the folder as git does', () => {
    expect(git.cloneName('https://github.com/acme/shop.git')).toBe('shop');
    expect(git.cloneName('git@github.com:acme/my.site/')).toBe('my.site');
    expect(() => git.cloneName('https://x/..')).toThrow();
  });
  it('copies a repository and never writes over a folder', async () => {
    const to = mkdtempSync(join(tmpdir(), 'studio-clone-'));
    const made = await git.clone(dir, to);
    expect(existsSync(join(made, '.git'))).toBe(true);
    await expect(git.clone(dir, to)).rejects.toMatchObject({ code: 'exists' });
    rmSync(to, { recursive: true, force: true });
  });
  it('reads the progress of git', () => {
    expect(
      git.cloneStep('Cloning into x...\nReceiving objects:  12% (1/8)\rReceiving objects:  45% (4/8)'),
    ).toEqual({
      phase: 'receive',
      percent: 45,
    });
    expect(git.cloneStep('remote: Compressing objects: 100% (3/3), done.\n')).toEqual({
      phase: 'compress',
      percent: 100,
    });
    expect(git.cloneStep('Cloning into x...')).toBeNull();
  });
  it('removes what a stopped clone had written', async () => {
    const to = mkdtempSync(join(tmpdir(), 'studio-clone-'));
    const stop = new AbortController();
    const running = git.clone(dir, to, { signal: stop.signal });
    stop.abort();
    await expect(running).rejects.toMatchObject({ code: 'cancelled' });
    expect(existsSync(join(to, git.cloneName(dir)))).toBe(false);
    rmSync(to, { recursive: true, force: true });
  });
  it('puts changes away and brings them back', async () => {
    writeFileSync(join(dir, 'a.txt'), 'changed');
    writeFileSync(join(dir, 'new.txt'), 'x');
    await git.stash(dir, 'half done');
    expect((await git.status(dir)).changes).toEqual([]);
    const [saved] = await git.stashes(dir);
    expect(saved?.subject).toContain('half done');
    await expect(git.unstash(dir, 'f'.repeat(40))).rejects.toMatchObject({ code: 'notFound' });
    await git.unstash(dir, saved?.sha ?? '');
    expect((await git.status(dir)).changes.map((c) => c.file).sort()).toEqual(['a.txt', 'new.txt']);
    expect(await git.stashes(dir)).toEqual([]);
  });
  it('only takes addresses that cannot run programs', () => {
    const ok = (url: string) => INPUTS['projects.clone'].safeParse({ url, parent: '/x' }).success;
    expect(['https://github.com/a/b', 'git@github.com:a/b.git', 'ssh://git@x/a'].every(ok)).toBe(true);
    expect(['ext::sh -c x', '--upload-pack=x', 'file:///c', 'ssh://-oProxyCommand=x/a'].some(ok)).toBe(false);
  });
});

describe('work of a branch', () => {
  it('gives the commits and the changes since the base', async () => {
    await g('stash', '-u');
    await g('switch', '-c', 'feature');
    writeFileSync(join(dir, 'b.txt'), 'b\n');
    await g('add', 'b.txt');
    await g('commit', '-m', 'feat: add b');
    const w = await git.branchWork(dir, 'main');
    expect(w.commits).toContain('feat: add b');
    expect(w.diff).toContain('+b');
    await g('switch', 'main');
    await g('branch', '-D', 'feature');
    await g('stash', 'pop');
  });
});

describe('branch apart', () => {
  it('makes a branch in its own folder, and takes the folder away while the branch stays', async () => {
    await g('stash', '-u');
    const target = `${dir}-apart`;
    await git.branchCopy(dir, target, 'ai/test');
    expect(existsSync(join(target, 'a.txt'))).toBe(true);
    writeFileSync(join(target, 'x.txt'), 'x');
    await expect(git.dropBranchCopy(target, false)).rejects.toMatchObject({ code: 'failed' });
    await git.dropBranchCopy(target, true);
    expect(existsSync(target)).toBe(false);
    expect((await g('branch', '--list', 'ai/test')).out).toContain('ai/test');
    await g('branch', '-D', 'ai/test');
    await g('stash', 'pop');
  });
});
