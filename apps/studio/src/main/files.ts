/** Files of the open projects: tree, reading, writing, quick open and search. */
import { mkdir, open, readdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { dirname, extname, join } from 'node:path';
import type { DirEntry, FileContent } from '../shared/contract';
import { StudioError } from './errors';
import { listFiles } from './git';
import { linksToNetwork, same } from './paths';

const HIDDEN = new Set(['.git', '.DS_Store', 'Thumbs.db']);
export const HEAVY = new Set([
  'node_modules',
  '.git',
  'bin',
  'obj',
  'dist',
  'build',
  'out',
  '.next',
  '.venv',
  'venv',
  '__pycache__',
  'target',
  'vendor',
  '.gradle',
  '.idea',
  '.vs',
]);
const IMAGES: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.svg': 'image/svg+xml',
};
const MAX_OPEN = 10 * 1024 * 1024;
const MAX_FILES = 60_000;

export async function list(path: string): Promise<DirEntry[]> {
  const items = await readdir(path, { withFileTypes: true });
  const out = await Promise.all(
    items
      .filter((d) => !HIDDEN.has(d.name))
      .map(async (d) => {
        const full = join(path, d.name);
        const dir = d.isSymbolicLink()
          ? !linksToNetwork(full) &&
            (await stat(full).then(
              (s) => s.isDirectory(),
              () => false,
            ))
          : d.isDirectory();
        return { name: d.name, path: full, dir };
      }),
  );
  return out.sort(
    (a, b) => Number(b.dir) - Number(a.dir) || a.name.localeCompare(b.name, undefined, { numeric: true }),
  );
}

export async function read(path: string): Promise<FileContent> {
  const st = await stat(path);
  const mime = IMAGES[extname(path).toLowerCase()];
  if (st.size > MAX_OPEN) return { kind: 'large', size: st.size };
  const buf = await readFile(path);
  if (mime && mime !== 'image/svg+xml')
    return { kind: 'image', url: `data:${mime};base64,${buf.toString('base64')}` };
  if (buf.subarray(0, 8000).includes(0)) return { kind: 'binary', size: st.size };
  return { kind: 'text', ...decode(buf), mtime: st.mtimeMs };
}
/** Saving always writes UTF-8, so a file in an older encoding is only shown: a save would damage it. */
function decode(buf: Buffer): { text: string; readOnly: boolean } {
  try {
    // The mark at the start stays in the text, so a save keeps it.
    return { text: new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(buf), readOnly: false };
  } catch {
    return { text: new TextDecoder('windows-1252').decode(buf), readOnly: true };
  }
}

/** `mtime` is the version the person was editing; a newer file on disk is never overwritten silently. */
export async function write(path: string, text: string, mtime?: number | null): Promise<{ mtime: number }> {
  if (typeof mtime === 'number') {
    const now = await stat(path).then(
      (s) => s.mtimeMs,
      () => null,
    );
    if (now !== null && now !== mtime) throw new StudioError('changedOnDisk', path);
  }
  await writeFile(path, text, 'utf8');
  return { mtime: (await stat(path)).mtimeMs };
}

export async function create(path: string, kind: 'file' | 'dir'): Promise<void> {
  if (kind === 'dir') return void (await mkdir(path, { recursive: true }));
  await mkdir(dirname(path), { recursive: true });
  try {
    await (await open(path, 'wx')).close();
  } catch (e) {
    throw (e as NodeJS.ErrnoException).code === 'EEXIST' ? new StudioError('exists', path) : e;
  }
}
export async function move(from: string, to: string): Promise<void> {
  const taken = await stat(to).then(
    () => true,
    () => false,
  );
  if (taken && !same(from, to)) throw new StudioError('exists', to);
  await rename(from, to);
}

/** Walks folders without git, skipping dependencies and build output. */
async function walk(root: string, limit = MAX_FILES): Promise<string[]> {
  const out: string[] = [];
  const queue = [root];
  for (let dir = queue.shift(); dir !== undefined && out.length < limit; dir = queue.shift()) {
    const items = await readdir(dir, { withFileTypes: true }).catch(() => []);
    for (const d of items) {
      if (d.isDirectory()) {
        if (!HEAVY.has(d.name)) queue.push(join(dir, d.name));
      } else if (d.isFile() && !HIDDEN.has(d.name)) out.push(join(dir, d.name));
    }
  }
  return out.slice(0, limit);
}
export async function allFiles(roots: string[]): Promise<string[]> {
  const per = await Promise.all(
    roots.map(async (r) => {
      const git = await listFiles(r);
      return git ? git.map((f) => join(r, f)) : walk(r);
    }),
  );
  return [...new Set(per.flat())].slice(0, MAX_FILES);
}
