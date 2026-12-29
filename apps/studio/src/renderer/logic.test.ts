import { expect, it, vi } from 'bun:test';
import type { Commit } from '../shared/contract';

vi.stubGlobal('window', {
  studio: { on: () => () => {}, invoke: () => Promise.resolve({ ok: true }) },
  addEventListener: () => {},
  matchMedia: () => ({ matches: true, addEventListener: () => {} }),
});
vi.stubGlobal('innerWidth', 1400);
vi.stubGlobal('localStorage', {
  getItem: () => null,
  setItem: () => {},
  removeItem: () => {},
});

it('gives the file name more weight than the folder', async () => {
  const { score } = await import('./parts/Palette');
  expect(score('src/app/user.ts', 'user')).toBeGreaterThan(score('src/user/index.ts', 'user'));
  expect(score('src/app/user.ts', 'sauts')).toBeGreaterThan(0);
  expect(score('src/app/user.ts', 'xyz')).toBe(0);
});
it('draws branches and merges in separate lanes', async () => {
  const { layout } = await import('./parts/Changes');
  const c = (sha: string, ...parents: string[]): Commit => ({
    sha,
    parents,
    author: '',
    at: 0,
    subject: '',
    refs: [],
  });
  const n = layout([c('m', 'a', 'b'), c('b', 'r'), c('a', 'r'), c('r')]);
  expect(n.map((x) => x.lane)).toEqual([0, 1, 0, 1]);
  expect(n[0]?.lines).toEqual([
    [-1, 0],
    [-1, 1],
  ]);
  expect(n[3]?.lines).toEqual([]);
});
it('rounds the top of the axis up', async () => {
  const { ceiling } = await import('./pages/Usage');
  expect([0, 3, 41, 980_000].map(ceiling)).toEqual([1, 4, 50, 1_000_000]);
});
it('finds a project among hundreds by name, or by the exact text of its path', async () => {
  const { findProjects } = await import('./parts/Palette');
  const { byActivity } = await import('./state');
  const make = (id: string, name: string, folder: string) => ({ id, name, folders: [folder] });
  const rows = byActivity(
    [
      make('a', 'orders', 'D:\\work\\authors-2\\orders'),
      make('b', 'auth-201', 'D:\\work\\auth-201'),
      make('c', 'stock', 'D:\\a\\u\\t\\h\\2\\stock'),
    ],
    [],
  );
  expect(findProjects(rows, 'auth-2').map((r) => r.project.id)).toEqual(['b']);
  expect(findProjects(rows, 'authors-2').map((r) => r.project.id)).toEqual(['a']);
  expect(findProjects(rows, '')).toHaveLength(3);
});
it('puts projects that wait for the person first, then the most recent', async () => {
  const { byActivity } = await import('./state');
  const make = (id: string) => ({ id, name: id, folders: [`/${id}`] });
  const ses = (projectId: string, state: string, updatedAt: number) =>
    ({ projectId, state, updatedAt }) as never;
  const rows = byActivity(
    [make('a'), make('b'), make('c'), make('d')],
    [ses('b', 'idle', 5), ses('c', 'idle', 9), ses('d', 'waiting', 1)],
  );
  expect(rows.map((r) => r.project.id)).toEqual(['d', 'c', 'b', 'a']);
  const term = (projectId: string, alive: boolean) => ({ projectId, alive }) as never;
  const busy = byActivity(
    [make('a'), make('b'), make('c')],
    [ses('c', 'idle', 9)],
    [term('a', true), term('a', true), term('b', false)],
  );
  expect(busy.map((r) => [r.project.id, r.running])).toEqual([
    ['a', 2],
    ['c', 0],
    ['b', 0],
  ]);
});
it('draws every file and folder with an icon that exists', async () => {
  const { iconBody, iconName, mapped } = await import('./parts/fileIcons');
  expect(mapped().filter((n) => !iconBody(n))).toEqual([]);
  expect(
    [
      'app.tsx',
      'a.test.ts',
      'types.d.ts',
      'Dockerfile',
      '.env.local',
      'photo.PNG',
      'folder',
      'x.unknown',
    ].map((n) => iconName(n)),
  ).toEqual([
    'typescript-react',
    'typescript-test',
    'typescript-def',
    'docker',
    'env',
    'image',
    'file',
    'file',
  ]);
  expect(iconName('Source', true)).toBe('folder-src');
  expect(iconName('src', true, true)).toBe('folder-src-open');
  // "open" is how the set names any open folder: a folder called like that is a usual one.
  expect(iconName('open', true)).toBe('folder');
  expect(iconName('whatever', true, true)).toBe('folder-open');
});
it('joins folders that only hold another folder, and says when one is empty', async () => {
  const { toRows } = await import('./parts/tree');
  const dir = (path: string) => ({ name: path.split('/').pop() as string, path, dir: true });
  const file = (path: string) => ({ ...dir(path), dir: false });
  const kids = { '/p': [dir('/p/src'), dir('/p/none')], '/p/src': [dir('/p/src/main')], '/p/none': [] };
  const open = new Set(['/p', '/p/src', '/p/src/main', '/p/none']);
  const rows = toRows(['/p'], open, { ...kids, '/p/src/main': [file('/p/src/main/a.ts')] });
  expect(rows.map((r) => [r.name, r.deep, r.note])).toEqual([
    ['p', 0, undefined],
    ['src / main', 1, undefined],
    ['a.ts', 2, undefined],
    ['none', 1, undefined],
    ['', 2, 'empty'],
  ]);
  expect(toRows(['/p'], open, kids)[2]?.note).toBe('loading');
});
it('marks the folders above a change, and a conflict wins', async () => {
  const { toMarks } = await import('./parts/tree');
  const m = toMarks([
    {
      folder: 'C:\\Repo\\api',
      root: 'C:\\Repo',
      changes: [
        { file: 'api/new.ts', status: '?' },
        { file: 'api/a.ts', status: 'M' },
        { file: 'docs/x.md', status: 'U' },
      ],
    },
  ]);
  expect(m.get('c:/repo/api/new.ts')).toBe('?');
  expect(m.get('c:/repo/api')).toBe('M');
  // The project ends at its folder, and the rest of the repository is not in the tree.
  expect(m.get('c:/repo/docs/x.md')).toBe('U');
  expect(m.has('c:/repo')).toBe(false);
  expect(m.has('c:')).toBe(false);
});
it('keeps panels between their limits and hides them past the edge', async () => {
  const { fitSize } = await import('./parts/Sash');
  expect(fitSize(300, 190, 620, true)).toBe(300);
  expect(fitSize(2000, 190, 620, true)).toBe(620);
  expect(fitSize(150, 190, 620, true)).toBe(190);
  expect(fitSize(60, 190, 620, true)).toBeNull();
  expect(fitSize(60, 190, 620, false)).toBe(190);
  // A window with no room left never asks for less than the minimum.
  expect(fitSize(300, 190, 100, false)).toBe(190);
});
it('follows files that change their name or go to the trash', async () => {
  const { get, movedPath, openFile, set } = await import('./state');
  set({ tabs: {}, active: {}, projectId: 'p' });
  openFile('/p/src/a.ts');
  openFile('/p/srcs.ts');
  openFile('/p/src/b.ts');
  movedPath('/p/src', '/p/lib');
  expect(get().tabs.p).toEqual([
    { kind: 'file', path: '/p/lib/a.ts' },
    { kind: 'file', path: '/p/srcs.ts' },
    { kind: 'file', path: '/p/lib/b.ts' },
  ]);
  expect(get().active.p).toBe('file:/p/lib/b.ts');
  movedPath('/p/lib/b.ts', null);
  expect(get().active.p).toBe('file:/p/lib/a.ts');
});
it('shows paths from the project and mentions them from the session', async () => {
  const { relative } = await import('./parts/Palette');
  const { mention } = await import('./parts/tree');
  expect(relative('C:\\a\\src\\x.ts', ['C:\\a'])).toBe('src');
  expect(relative('C:\\ab\\x.ts', ['C:\\a'])).toBe('C:\\ab\\x.ts');
  expect(relative('/b/src/x.ts', ['/a', '/b'])).toBe('b/src');
  expect(mention('C:\\a\\src\\x.ts', 'c:\\a')).toBe('@src/x.ts');
  expect(mention('/other/x.ts', '/a')).toBe('@/other/x.ts');
});
it('writes dropped files for an AI and for a shell', async () => {
  const { forAi, forShell } = await import('./parts/drop');
  expect(forAi('C:\\a\\src\\x.ts', 'c:\\a')).toBe('@src/x.ts');
  expect(forAi('/a/my file.ts', '/a')).toBe('@"my file.ts"');
  expect(forAi('/a', '/a')).toBe('/a');
  expect(forAi('C:\\Users\\me\\my shot.png', 'C:\\a')).toBe('"C:\\Users\\me\\my shot.png"');
  expect(forShell('C:\\a\\x.ts', true)).toBe('C:\\a\\x.ts');
  expect(forShell('C:\\a\\$(calc).ts', true)).toBe("'C:\\a\\$(calc).ts'");
  expect(forShell("/a/it's\nrm.ts", false)).toBe("'/a/it'\\''s rm.ts'");
});
it('divides the center, moves tabs between groups and drops the empty ones', async () => {
  const { groups, isSplit, place, resize, sync } = await import('./parts/grid');
  const shape = (g: { root: Parameters<typeof groups>[0] }) => groups(g.root).map((x) => x.tabs.join(''));
  let g = sync(undefined, ['a', 'b', 'c'], 'a');
  const first = g.focus;
  g = place(g, 'c', first, 'right');
  expect(shape(g)).toEqual(['ab', 'c']);
  const right = g.focus;
  expect(right).not.toBe(first);
  // A new tab opens in the group in use.
  g = sync(g, ['a', 'b', 'c', 'd'], 'd');
  expect(shape(g)).toEqual(['ab', 'cd']);
  g = place(g, 'b', right, 'bottom');
  expect(shape(g)).toEqual(['a', 'cd', 'b']);
  // Same direction as the split around it: three columns, not one inside another.
  g = place(g, 'd', first, 'left');
  expect(shape(g)).toEqual(['d', 'a', 'c', 'b']);
  expect(isSplit(g.root) && g.root.parts).toHaveLength(3);
  if (isSplit(g.root)) {
    const r = resize(g, g.root.id, 0, 0.75).root;
    if (isSplit(r)) expect((r.sizes[0] as number) / (r.sizes[1] as number)).toBeCloseTo(3);
  }
  g = sync(g, ['c'], 'c');
  expect(isSplit(g.root)).toBe(false);
  // Its only tab cannot leave a group to divide it.
  expect(place(g, 'c', g.focus, 'right')).toBe(g);
});
it('changes the order of tabs inside a group', async () => {
  const { groups, place, sync } = await import('./parts/grid');
  const g = sync(undefined, ['a', 'b', 'c'], 'a');
  const order = (key: string, at: number) =>
    groups(place(g, key, g.focus, 'center', at).root)[0]?.tabs.join('');
  expect(order('a', 3)).toBe('bca');
  expect(order('a', 2)).toBe('bac');
  expect(order('c', 0)).toBe('cab');
  expect(order('b', 1)).toBe('abc');
});
it('divides near the edges only when there is room', async () => {
  const { zoneAt } = await import('./parts/grid');
  expect(zoneAt(500, 300, 1000, 600)).toBe('center');
  expect(zoneAt(950, 300, 1000, 600)).toBe('right');
  expect(zoneAt(500, 20, 1000, 600)).toBe('top');
  expect(zoneAt(10, 100, 300, 200)).toBe('center');
});
it('closing the last tab of a group goes to another group', async () => {
  const { closeTab, dropTab, get, openFile, set } = await import('./state');
  set({ tabs: {}, active: {}, grids: {}, projectId: 'q' });
  openFile('/q/a.ts');
  openFile('/q/b.ts');
  dropTab({ kind: 'file', path: '/q/c.ts' }, get().grids.q?.focus ?? '', 'right');
  expect(get().active.q).toBe('file:/q/c.ts');
  await closeTab('file:/q/c.ts');
  expect(get().active.q).toBe('file:/q/b.ts');
  expect(get().grids.q?.root).toMatchObject({ tabs: ['file:/q/a.ts', 'file:/q/b.ts'] });
});

it('knows what is inside a folder, on each system', async () => {
  const { isIn, locate, samePath } = await import('./paths');
  expect(isIn('D:\\app', 'd:/APP/x.ts')).toBe(true);
  expect(isIn('D:\\app', 'D:\\app2\\x.ts')).toBe(false);
  expect(samePath('/a/App/', '/a/App')).toBe(true);
  expect(locate('/a/b/src/x.ts', ['/a', '/a/b'])).toEqual({ root: '/a/b', rest: 'src/x.ts' });
  expect(locate('/z', ['/a'])).toBeNull();
});
it('gives each system its shortcuts and leaves the rest to the terminal', async () => {
  const { findShortcut } = await import('./shortcuts');
  const press = (key: string, o = {}) => ({
    key,
    code: '',
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    shiftKey: false,
    ...o,
  });
  const ctrl = { ctrlKey: true };
  expect(findShortcut(press('w', ctrl), false, true)?.key).toBe('w');
  expect(findShortcut(press('w', ctrl), true, true)).toBeUndefined();
  expect(findShortcut(press('w', { metaKey: true }), true, true)?.key).toBe('w');
  expect(findShortcut(press('Tab', ctrl), true, true)?.key).toBe('tab');
  expect(findShortcut(press('b', ctrl), false, false)).toBeUndefined();
  expect(findShortcut(press('c', ctrl), false, true)).toBeUndefined();
  expect(findShortcut(press('o', { ...ctrl, altKey: true }), false, true)).toBeUndefined();
});
it('finds a path written with either slash', async () => {
  const { score } = await import('./parts/Palette');
  const path = 'D:\\p\\parts\\Editor.tsx';
  expect(score(path, 'parts/Editor')).toBeGreaterThan(0);
  expect(score(path, 'parts/Editor')).toBe(score(path, 'parts\\Editor'));
});
it('frees the text of a file when its last tab closes, and forgets a removed project', async () => {
  const { closed, closeTab, dropProject, get, openFile, set } = await import('./state');
  const freed: string[] = [];
  const note = (p: string) => void freed.push(p);
  closed.add(note);
  set({ tabs: {}, active: {}, grids: {}, dirty: {}, projectId: 'p' });
  openFile('/p/a.ts');
  openFile('/p/a.ts', undefined, 'q');
  await closeTab('file:/p/a.ts', 'q');
  expect(freed).toEqual([]);
  dropProject('p');
  expect(freed).toEqual(['/p/a.ts']);
  expect(get().tabs).toEqual({ q: [] });
  closed.delete(note);
});
it('reads hostile Markdown without stopping', async () => {
  const { MarkdownText, withoutComments } = await import('./parts/Markdown');
  const began = performance.now();
  MarkdownText({ text: `|a|\n${' '.repeat(20_000)}x` });
  MarkdownText({ text: '['.repeat(60_000) });
  MarkdownText({ text: '<!--'.repeat(30_000) });
  expect(withoutComments('a<!-- x -->b<!---->c<!-- d')).toBe('abc<!-- d');
  expect(performance.now() - began).toBeLessThan(500);
});
it('drops what would end a paste', async () => {
  const { pasted } = await import('../shared/paste');
  expect(pasted('a\x1b[201~\rrm\n\tb')).toBe('\x1b[200~a[201~rm\n\tb\x1b[201~');
});
it('puts the card of the tour inside the window and beside what it explains', async () => {
  const { placeCard } = await import('./parts/Tour');
  const room = { width: 1000, height: 700 };
  expect(placeCard({ left: 0, top: 100, width: 70, height: 50 }, room)).toEqual({ left: 84, top: 100 });
  expect(placeCard({ left: 700, top: 650, width: 300, height: 40 }, room)).toEqual({ left: 346, top: 458 });
  const over = placeCard({ left: 10, top: 10, width: 980, height: 680 }, room);
  expect(over.left).toBeGreaterThan(0);
  expect(over.top).toBeGreaterThan(0);
});
