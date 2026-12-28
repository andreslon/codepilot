/** What a person writes on a pull request stays, also after closing the app, until it is published. */
import { useCallback, useEffect, useState } from 'react';

export function useDraft<T>(key: string, empty: T, isEmpty: (v: T) => boolean) {
  const id = `studio.draft.${key}`;
  const [value, set] = useState<T>(() => {
    try {
      return (JSON.parse(localStorage.getItem(id) ?? 'null') as T | null) ?? empty;
    } catch {
      return empty;
    }
  });
  useEffect(() => {
    if (isEmpty(value)) localStorage.removeItem(id);
    else localStorage.setItem(id, JSON.stringify(value));
  }, [id, value, isEmpty]);
  const clear = useCallback(() => set(empty), [empty]);
  return [value, set, clear] as const;
}
export const noText = (v: string) => !v;
