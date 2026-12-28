/** The rows of the file tree and their git marks, without anything to draw. */
import type { DirEntry } from '../../shared/contract';
import { baseName, isIn, joinPath, norm, parent } from '../paths';

/** What a dragged row carries, so other parts of the window know it comes from the tree. */
export const DRAG = 'application/x-studio-path';
/** A tab, or something that opens as one. */
export const TAB = 'application/x-studio-tab';

export interface Row extends DirEntry {
  deep: number;
  root: boolean;
  open: boolean;
  /** loading, empty or broken: a line that says it inside an open folder. */
  note?: 'loading' | 'empty' | 'broken';
}
export type Kids = Record<string, DirEntry[] | null | undefined>;

/** Folders that only hold another folder share one line: `src / main / java`. */
export function toRows(folders: string[], open: ReadonlySet<string>, kids: Kids): Row[] {
  const out: Row[] = [];
  const add = (e: DirEntry, deep: number) => {
    let last = e;
    let name = e.name;
    if (deep > 0)
      for (;;) {
        const inside: DirEntry[] | null | undefined =
          last.dir && open.has(last.path) ? kids[last.path] : null;
        const only = inside?.length === 1 ? inside[0] : undefined;
        if (!only?.dir) break;
        last = only;
        name += ` / ${only.name}`;
      }
    const isOpen = last.dir && open.has(last.path);
    out.push({ name, path: last.path, dir: last.dir, deep, root: deep === 0, open: isOpen });
    if (!isOpen) return;
    const list = kids[last.path];
    const failed = list === null ? 'broken' : 'empty';
    if (list?.length) for (const k of list) add(k, deep + 1);
    else
      out.push({
        name: '',
        path: `${last.path}|`,
        dir: false,
        deep: deep + 1,
        root: false,
        open: false,
        note: list === undefined ? 'loading' : failed,
      });
  };
  for (const f of folders) add({ name: baseName(f), path: f, dir: true }, 0);
  return out;
}

/** Letter of each changed file, and a mark for every folder above it. */
export function toMarks(
  list: { folder: string; root: string; changes: { file: string; status: string }[] }[],
) {
  const marks = new Map<string, string>();
  for (const { folder, root, changes } of list) {
    const top = norm(folder);
    for (const c of changes) {
      const status = c.status === '?' ? 'A' : c.status;
      const path = norm(joinPath(root, c.file));
      marks.set(path, c.status);
      for (let d = parent(path); d.length >= top.length && d !== parent(d); d = parent(d)) {
        const had = marks.get(d);
        // A conflict wins over a change, and a change over something new.
        if (had !== 'U' && (had === undefined || status === 'U' || (had === 'A' && status !== 'A')))
          marks.set(d, status);
      }
    }
  }
  return marks;
}

/** How a session names a file: from the folder where it works. */
export function mention(path: string, cwd: string): string {
  const inside = isIn(cwd, path);
  return `@${(inside ? path.slice(cwd.length + 1) : path).replace(/\\/g, '/')}`;
}

/** Letter of a change, as VS Code shows it. Git writes `?` for a new file and `U` for a conflict. */
const LETTERS: Record<string, string> = { '?': 'U', U: '!' };
export const gitLetter = (status: string): string => LETTERS[status] ?? status;
