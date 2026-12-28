/** Notices, questions and the picker: the only dialogs of the app. */
import { ApiError } from '../api';
import i18n from '../i18n';
import { get, set, type Picking, type Question } from './store';

let timer: ReturnType<typeof setTimeout> | undefined;
export function notify(text: string, error = false): void {
  clearTimeout(timer);
  set({ notice: { text, error } });
  timer = setTimeout(() => set({ notice: null }), error ? 9000 : 3500);
}
export function errorText(e: unknown): string {
  if (!(e instanceof ApiError)) return String((e as Error)?.message ?? e);
  return e.code === 'failed'
    ? e.message || i18n.t('error.failed')
    : i18n.t(`error.${e.code}`, { detail: e.message });
}
/** Runs an action and shows its error. Returns whether it worked. */
export async function attempt(run: () => Promise<unknown>, done?: string): Promise<boolean> {
  try {
    await run();
    if (done) notify(done);
    return true;
  } catch (e) {
    notify(errorText(e), true);
    return false;
  }
}
export function ask(q: Question): Promise<string | null> {
  // A new one takes its place, and the one that waited must not wait forever.
  get().question?.answer(null);
  return new Promise((resolve) =>
    set({
      question: {
        ...q,
        answer: (v) => {
          set({ question: null });
          resolve(v);
        },
      },
    }),
  );
}

export function pick(o: Omit<Picking, 'answer'>): Promise<string[]> {
  get().picking?.answer([]);
  return new Promise((resolve) =>
    set({
      picking: {
        ...o,
        answer: (paths) => {
          set({ picking: null });
          resolve(paths);
        },
      },
    }),
  );
}
