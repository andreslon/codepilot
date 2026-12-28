/** Typed calls to the main process. */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Bridge, Command, ErrorCode, Input, Outputs } from '../shared/contract';

declare global {
  interface Window {
    studio: Bridge;
  }
}
export class ApiError extends Error {
  constructor(
    readonly code: ErrorCode,
    detail: string,
  ) {
    super(detail);
  }
}
/** Lets the log tell a click that asked for something from one that did nothing. */
export const calls = { count: 0 };
/** Several views ask the same about a repository at once; one answer serves all of them. */
const SHARED = new Set<Command>(['git.status', 'git.log']);
const READS =
  /^(git\.(status|log|diff|ignored|branches|commitFiles)|fs\.(list|read|files|search)|app\.|term\.|usage\.|ai\.|sessions\.(list|read)|github\.(status|pulls?)$)/;
const asked = new Map<string, Promise<unknown>>();
type Args<C extends Command> = undefined extends Input<C> ? [] : [input: Input<C>];
export async function call<C extends Command>(command: C, ...args: Args<C>): Promise<Outputs[C]> {
  calls.count++;
  if (SHARED.has(command)) {
    const key = `${command}${JSON.stringify(args[0])}`;
    const had = asked.get(key) as Promise<Outputs[C]> | undefined;
    if (had) return had;
    const mine = ask(command, args[0] as Input<C>).finally(
      () => asked.get(key) === mine && asked.delete(key),
    );
    asked.set(key, mine);
    return mine;
  }
  // After a change, an answer that was on its way is already old.
  const reads = READS.test(command);
  try {
    return await ask(command, args[0] as Input<C>);
  } finally {
    if (!reads) asked.clear();
  }
}
/** Files changed: answers on their way were read before it. */
export const forget = (): void => asked.clear();
async function ask<C extends Command>(command: C, input: Input<C>): Promise<Outputs[C]> {
  const r = await window.studio.invoke(command, input);
  if (!r.ok) throw new ApiError(r.code, r.detail);
  return r.value;
}

interface Loaded<T> {
  data: T | null;
  error: ApiError | null;
  loading: boolean;
  reload: () => void;
}
/** Loads when `deps` change. The previous data stays visible while the new one arrives. */
export function useLoad<T>(load: () => Promise<T>, deps: unknown[]): Loaded<T> {
  const [state, set] = useState<Omit<Loaded<T>, 'reload'>>({ data: null, error: null, loading: true });
  const turn = useRef(0);
  const fn = useRef(load);
  fn.current = load;
  const reload = useCallback(() => {
    const mine = ++turn.current;
    set((s) => ({ ...s, loading: true }));
    fn.current().then(
      (data) => mine === turn.current && set({ data, error: null, loading: false }),
      (error: ApiError) => mine === turn.current && set((s) => ({ ...s, error, loading: false })),
    );
  }, []);
  // The caller says what makes it load again, as in `useEffect`.

  useEffect(reload, [reload, ...deps]);
  return { ...state, reload };
}
