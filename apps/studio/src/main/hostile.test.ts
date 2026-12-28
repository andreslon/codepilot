/** Files that someone wrote to harm the person who opens them. */
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { printable } from '../shared/paste';
import * as git from './git';
import { parseJsonc } from './jsonc';
import { frontMatter, scanFolder } from './kit';
import { isNetwork } from './paths';
import { namesNetwork } from './repo-config';
import { run } from './run';
import { promptText } from './usage/parse';

let dir = '';
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'studio-hostile-'));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));
const quick = (work: () => unknown) => {
  const start = performance.now();
  try {
    work();
  } catch {
    // Refusing it is fine. Taking long is not.
  }
  expect(performance.now() - start).toBeLessThan(1000);
};

describe('a repository', () => {
  beforeEach(async () => {
    await run('git', ['init', '-q', dir]);
    expect((await git.status(dir)).isGit).toBe(true);
  });
  const config = (more: string | Buffer) => writeFileSync(join(dir, '.git', 'config'), more);

  it('is not read when a filter has a name that cannot be turned off', async () => {
    config(
      Buffer.concat([
        Buffer.from('[core]\n\trepositoryformatversion = 0\n[filter "e'),
        Buffer.from([0xff]),
        Buffer.from('"]\n\tclean = echo\n'),
      ]),
    );
    expect(await git.status(dir)).toEqual(git.NO_GIT);
  });
  it('is not read when its config is too large to check', async () => {
    config(`[core]\n\trepositoryformatversion = 0\n[x]\n${'\ty = 1\n'.repeat(200_000)}`);
    expect(await git.status(dir)).toEqual(git.NO_GIT);
  });
  it('cannot name a folder of another computer', async () => {
    for (const value of [
      '[core]\n\tworktree = //203.0.113.5/x',
      '[core] worktree = "/"/203.0.113.5/x',
      '[core]\n\texcludesFile = \\\\\\\\203.0.113.5\\\\x',
      '[include]\n\tpath = //203.0.113.5/x',
      '[include]\n\tpath = ../more',
    ]) {
      writeFileSync(join(dir, 'more'), '[core]\n\tworktree = //203.0.113.5/x\n');
      config(`${value}\n`);
      expect([value, await namesNetwork(dir)]).toEqual([value, true]);
    }
    config('[core]\n\tbare = false\n[remote "origin"]\n\turl = https://github.com/a/b.git\n');
    expect(await namesNetwork(dir)).toBe(false);
  });
});

describe('links', () => {
  // On Windows, only these links need no special permission.
  const link = (to: string, at: string) => symlinkSync(to, at, 'junction');
  it('to their own folder end, and the ones that leave the project are not followed', async () => {
    const root = join(dir, 'project');
    const rules = join(root, '.claude', 'rules');
    mkdirSync(rules, { recursive: true });
    mkdirSync(join(root, 'shared'));
    mkdirSync(join(dir, 'secret'));
    writeFileSync(join(rules, 'own.md'), 'own');
    writeFileSync(join(root, 'shared', 'near.md'), 'near');
    writeFileSync(join(dir, 'secret', 'far.md'), 'far');
    for (const n of ['a', 'b', 'c']) link(rules, join(rules, n));
    link(join(root, 'shared'), join(rules, 'near'));
    link(join(dir, 'secret'), join(rules, 'far'));
    const names = (await scanFolder(root)).map((i) => i.name).sort();
    expect(names).toEqual(['near', 'own']);
  });
});

it('knows the paths of other computers', () => {
  for (const p of ['//host/x', '\\\\host\\x', '\\\\?\\UNC\\host\\x']) expect(isNetwork(p)).toBe(true);
  for (const p of ['C:\\x', '/x', '\\\\?\\C:\\x', '../x']) expect(isNetwork(p)).toBe(false);
});
it('takes the mark that ends a paste out of the text', () => {
  expect(printable('a\x1b[201~\r\nb\tc')).toBe('a[201~\nb\tc');
});
it('reads large files made to be slow in one pass', () => {
  quick(() => frontMatter(`---\na: >\n${'  x\n'.repeat(200_000)}---\n`));
  quick(() => parseJsonc(`"${'\\"'.repeat(200_000)}`));
  quick(() => parseJsonc('/*x'.repeat(100_000)));
  quick(() => promptText('<system-reminder>'.repeat(50_000)));
});
it('still reads comments, commas and blocks', () => {
  expect(parseJsonc('{ // a\n "u": "http://x/*", /* b */ "v": [1, 2,], }')).toEqual({
    u: 'http://x/*',
    v: [1, 2],
  });
  expect(promptText('<system-reminder>a</system-reminder>hi <ide_x>b</ide_x>there')).toBe('hi there');
  expect(frontMatter('---\nname: "a"\ndescription: >\n  one\n  two\n---\n')).toEqual({
    name: 'a',
    description: 'one two',
  });
});
