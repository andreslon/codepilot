/** Files dropped on a session or a terminal become text, whether they come from the tree or from the system. */
import { useEffect, useState, type DragEvent } from 'react';
import { isIn, samePath } from '../paths';
import { DRAG, mention } from './tree';

/** Marks what takes files, so the window does not offer to add them as projects. */
export const TAKES = 'takes';
export const takesFiles = (e: DragEvent): boolean => Boolean((e.target as Element).closest(`.${TAKES}`));

/** A name can hold anything on macOS and Linux, and a new line would send what is before it. */
const oneLine = (path: string) => path.replace(/[\r\n]+/g, ' ');
/** What an AI understands: a mention inside its folder, and the whole path outside. */
export function forAi(path: string, cwd: string): string {
  const text = isIn(cwd, path) && !samePath(cwd, path) ? mention(path, cwd) : path;
  if (!/\s/.test(text)) return text;
  return text.startsWith('@') ? `@"${oneLine(text.slice(1))}"` : `"${oneLine(text)}"`;
}
/** What a shell reads as one word. Single quotes, because in double ones a name could run a command. */
export function forShell(path: string, windows: boolean): string {
  if (/^[\w./\\:~+,-]+$/.test(path) && (windows || !path.includes('\\'))) return path;
  return `'${oneLine(path).replaceAll("'", windows ? "''" : "'\\''")}'`;
}

/** Handlers for the element that takes files. `aim` is true while one is over it. */
export function useDrop(take: ((paths: string[]) => void) | null) {
  const [aim, setAim] = useState(false);
  useEffect(() => {
    const clear = () => setAim(false);
    window.addEventListener('dragend', clear);
    return () => window.removeEventListener('dragend', clear);
  }, []);
  if (!take) return { aim: false, on: {} };
  const fits = (e: DragEvent) => e.dataTransfer.types.some((x) => x === DRAG || x === 'Files');
  return {
    aim,
    on: {
      onDragOver: (e: DragEvent) => {
        if (!fits(e)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
        setAim(true);
      },
      onDragLeave: (e: DragEvent) =>
        !e.currentTarget.contains(e.relatedTarget as Node | null) && setAim(false),
      onDrop: (e: DragEvent) => {
        if (!fits(e)) return;
        e.preventDefault();
        e.stopPropagation();
        setAim(false);
        const own = e.dataTransfer.getData(DRAG);
        take(own ? [own] : [...e.dataTransfer.files].map((f) => window.studio.pathOf(f)).filter(Boolean));
      },
    },
  };
}
