/** Loads the state, keeps it up to date with the main process, and saves the layout. */
import type { Settings } from '../../shared/contract';
import { call, forget } from '../api';
import i18n from '../i18n';
import { isIn } from '../paths';
import { attempt, notify } from './messages';
import { openSession } from './sessions';
import { get, set, subscribe, type State } from './store';
import { watchBudgets } from './budget';
import { linkTabs } from './tabs';

const SAVED = 'studio.layout';
export async function boot(): Promise<void> {
  const [info, settings, projects, sessions, terms] = await Promise.all([
    call('app.info'),
    call('settings.get'),
    call('projects.list'),
    call('sessions.list'),
    call('term.list'),
  ]);
  await i18n.changeLanguage(info.language);
  document.documentElement.lang = info.language;
  let saved: Partial<
    Pick<State, 'tabs' | 'active' | 'grids' | 'projectId' | 'seen' | 'sizes' | 'side' | 'aux'>
  > = {};
  try {
    saved = JSON.parse(localStorage.getItem(SAVED) ?? '{}') as typeof saved;
  } catch {
    /* first run */
  }
  const known = (id: string | null | undefined) => projects.some((p) => p.id === id);
  set({
    info,
    settings,
    projects,
    sessions,
    terms,
    tabs: saved.tabs ?? {},
    active: saved.active ?? {},
    grids: saved.grids ?? {},
    seen: saved.seen ?? {},
    sizes: saved.sizes ?? {},
    side: saved.side ?? true,
    aux: saved.aux ?? innerWidth > 1000,
    projectId: known(saved.projectId) ? (saved.projectId ?? null) : (projects[0]?.id ?? null),
    // It opens at home, about every space. The last space stays chosen for its own pages.
    everything: true,
    ready: true,
  });
  void call('ai.detect').then((ais) => set({ ais }));
  watchBudgets();
  window.studio.on('sessions.changed', (list) => {
    set({ sessions: list });
    linkTabs(list);
  });
  window.studio.on('term.changed', (list) =>
    set((s) => ({
      terms: list,
      term: list.some((t) => t.id === s.term) ? s.term : (list.find((t) => !t.ai)?.id ?? null),
    })),
  );
  window.studio.on('files.changed', ({ roots, paths }) => {
    forget();
    set((s) => ({
      touched: {
        ...s.touched,
        ...Object.fromEntries(
          [
            ...new Set([
              ...roots,
              ...Object.values(s.repos)
                .flat()
                .filter((r) => paths.some((p) => isIn(r, p) || isIn(p, r))),
            ]),
          ].map((r) => [r, (s.touched[r] ?? 0) + 1]),
        ),
      },
    }));
  });
  // The next click means the message was read. Errors stay until their time ends.
  window.addEventListener('pointerdown', () => {
    if (get().notice?.error === false) set({ notice: null });
  });
  window.studio.on('app.problem', () => notify(i18n.t('error.problem'), true));
  window.studio.on('usage.progress', (progress) => set({ progress }));
  window.studio.on('update.state', (update) => set({ update }));
  void call('update.state').then((update) => set({ update }));
  window.studio.on('open.session', ({ id }) => {
    const s = get().sessions.find((x) => x.id === id);
    if (s) void openSession(s);
  });
  // Changes can arrive without a pause, so the wait never starts again: it would never save.
  let wait: ReturnType<typeof setTimeout> | undefined;
  const save = () => {
    clearTimeout(wait);
    wait = undefined;
    const { tabs, active, grids, projectId, seen, sizes, side, aux } = get();
    localStorage.setItem(SAVED, JSON.stringify({ tabs, active, grids, projectId, seen, sizes, side, aux }));
  };
  subscribe(() => (wait ??= setTimeout(save, 400)));
  window.addEventListener('pagehide', save);
}
export async function saveSettings(patch: Partial<Settings>): Promise<void> {
  await attempt(async () => {
    const settings = await call('settings.set', patch);
    const info = await call('app.info');
    await i18n.changeLanguage(info.language);
    document.documentElement.lang = info.language;
    set({ settings, info });
  });
}
