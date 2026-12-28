import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'bun:test';
import { browse, makeFolder, parentsOf, places } from './folders';

let dir = '';
beforeEach(() => (dir = mkdtempSync(join(tmpdir(), 'folders-'))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

it('shows the folders, says which are repositories, and only the files asked for', async () => {
  for (const f of ['b10/.git', 'b9', '.hidden', 'System Volume Information'])
    mkdirSync(join(dir, f), { recursive: true });
  writeFileSync(join(dir, 'secret.txt'), 'x');
  writeFileSync(join(dir, 'all.code-workspace'), '{}');
  const seen = await browse(dir, null);
  expect(seen.folders.map((f) => [f.name, f.isRepo])).toEqual([
    ['b9', false],
    ['b10', true],
    ['.hidden', false],
  ]);
  expect(seen.files).toEqual([]);
  expect((await browse(dir, 'code-workspace')).files.map((f) => f.name)).toEqual(['all.code-workspace']);
  expect((await browse(join(dir, 'b9'), null)).parent).toBe(dir);
  await expect(browse(join(dir, 'gone'), null)).rejects.toMatchObject({ code: 'notFound' });
  await expect(browse('relative', null)).rejects.toMatchObject({ code: 'notFound' });
});
it('creates a folder only inside the one on the screen', async () => {
  expect(await makeFolder(dir, 'new')).toBe(join(dir, 'new'));
  await expect(makeFolder(dir, 'new')).rejects.toMatchObject({ code: 'exists' });
  await expect(makeFolder(dir, join('..', 'out'))).rejects.toMatchObject({ code: 'failed' });
  await expect(makeFolder(dir, '..')).rejects.toMatchObject({ code: 'failed' });
});
it('starts where the person keeps most of the projects', async () => {
  const at = (...p: string[]) => join(dir, ...p);
  expect(parentsOf([at('x', '1'), at('work', '1'), at('work', '2')])).toEqual([at('work'), at('x')]);
  mkdirSync(at('work'));
  const found = await places([at('x', '1'), at('work', '1')]);
  expect(found[0]).toEqual({ kind: 'work', path: at('work') });
  expect(found.some((p) => p.kind === 'home')).toBe(true);
});
