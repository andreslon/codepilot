/** Budgets of the spaces: what each one spent, and a warning at 80% and at 100%. */
import type { Project } from '../../shared/contract';
import { call } from '../api';
import i18n from '../i18n';
import { notify } from './messages';
import { get, set } from './store';

/** Usage is read again this often, and when the window comes back. */
const EVERY = 5 * 60_000;
const STEPS = [1, 0.8];

/** One warning per step, space and day, also after the app opens again. */
function warnOnce(p: Project, step: number): void {
  const key = `budget:${p.id}:${step}:${new Date().toDateString()}`;
  if (localStorage.getItem(key)) return;
  localStorage.setItem(key, '1');
  const text = i18n.t(step >= 1 ? 'budget.over' : 'budget.near', {
    name: p.name,
    percent: Math.round(step * 100),
    period: i18n.t(`budget.${p.budget?.per ?? 'day'}In`),
  });
  notify(text, step >= 1);
  if (!document.hasFocus()) new Notification('CodePilot', { body: text });
}

async function check(): Promise<void> {
  const watched = get().projects.filter((p) => p.budget);
  const spent: Record<string, number> = {};
  for (const p of watched) {
    const budget = p.budget;
    if (!budget) continue;
    const u = await call('usage.get', { days: budget.per === 'day' ? 1 : 7, projectId: p.id }).catch(
      () => null,
    );
    if (!u) continue;
    spent[p.id] = u.totals.output;
    const step = STEPS.find((s) => u.totals.output >= budget.tokens * s);
    if (step) warnOnce(p, step);
  }
  set({ spent });
}

let last = 0;
/** At most twice a minute: sessions change often while an AI works. */
function soon(): void {
  if (Date.now() - last < 30_000) return;
  last = Date.now();
  void check();
}
export function watchBudgets(): void {
  soon();
  setInterval(() => void check(), EVERY);
  window.addEventListener('focus', soon);
  // The first reading of the history ends after the app opens.
  window.studio.on('usage.progress', ({ done, total }) => {
    if (done === total) void check();
  });
  window.studio.on('sessions.changed', soon);
}
