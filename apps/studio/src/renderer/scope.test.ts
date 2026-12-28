import { beforeEach, expect, test, vi } from 'bun:test';

vi.stubGlobal('window', { studio: {}, addEventListener: () => {} });
vi.stubGlobal('innerWidth', 1440);
vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} });
const { choose, get, goto, linkTabs, openProject, openTab, set } = await import('./state');

beforeEach(() => set({ page: 'home', projectId: null, everything: true, editing: null, pull: null }));

test('the chosen project stays when the page changes', () => {
  openProject('a');
  for (const page of ['home', 'pulls', 'kit', 'usage', 'parallel', 'settings'] as const) {
    goto(page);
    expect(get()).toMatchObject({ page, projectId: 'a', everything: false });
  }
});

test('choosing another project keeps the page that shows the same for it', () => {
  openProject('a');
  goto('pulls');
  choose('b');
  expect(get()).toMatchObject({ page: 'pulls', projectId: 'b', everything: false });
});

test('choosing a project from another page opens it', () => {
  choose('b');
  expect(get()).toMatchObject({ page: 'project', projectId: 'b', everything: false });
});

test('all the projects leave the workbench and remember the open one', () => {
  openProject('a');
  choose(null);
  expect(get()).toMatchObject({ page: 'home', projectId: 'a', everything: true });
});

test('the tab of a terminal takes the name of its session, once', () => {
  openProject('a');
  openTab({ kind: 'session', id: 'term:9' }, 'a');
  const session = { id: 'real', termId: '9' } as Parameters<typeof linkTabs>[0][number];
  linkTabs([session]);
  openTab({ kind: 'session', id: 'real' }, 'a');
  expect(get().tabs.a).toEqual([{ kind: 'session', id: 'real' }]);
  expect(get().active.a).toBe('session:real');
});
