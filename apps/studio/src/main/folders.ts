/** Looks around the disk for the picker of the app. It gives names only, never what is inside a file. */
import { constants } from 'node:fs';
import { access, lstat, mkdir, readdir, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, isAbsolute, join, resolve } from 'node:path';
import type { FolderView, Place } from '../shared/contract';
import { StudioError } from './errors';
import { same } from './paths';
import { pool } from './pool';

/** A drive of the network that does not answer would stop the picker for a minute. */
const PATIENCE = 700;
const SYSTEM = new Set(['$recycle.bin', 'system volume information', '$winreagent', 'recovery']);

const there = (p: string): Promise<boolean> =>
  Promise.race([
    access(p, constants.R_OK).then(
      () => true,
      () => false,
    ),
    new Promise<boolean>((done) => setTimeout(() => done(false), PATIENCE).unref()),
  ]);

/** Where the person keeps most of their projects comes first. */
export function parentsOf(folders: string[], max = 4): string[] {
  const count = new Map<string, { path: string; n: number }>();
  for (const f of folders) {
    const path = dirname(resolve(f));
    const key = process.platform === 'linux' ? path : path.toLowerCase();
    const had = count.get(key);
    count.set(key, { path: had?.path ?? path, n: (had?.n ?? 0) + 1 });
  }
  return [...count.values()]
    .sort((a, b) => b.n - a.n)
    .slice(0, max)
    .map((x) => x.path);
}
async function disks(): Promise<string[]> {
  if (process.platform === 'win32') return [...'CDEFGHIJKLMNOPQRSTUVWXYZAB'].map((l) => `${l}:\\`);
  const mounts = process.platform === 'darwin' ? '/Volumes' : join('/media', basename(homedir()));
  return ['/', ...(await readdir(mounts).catch(() => [])).map((n) => join(mounts, n))];
}
export async function places(projects: string[]): Promise<Place[]> {
  const home = homedir();
  const all: Place[] = [
    ...parentsOf(projects).map((path) => ({ kind: 'work' as const, path })),
    { kind: 'home', path: home },
    ...['Desktop', 'Documents'].map((n) => ({ kind: 'folder' as const, path: join(home, n) })),
    ...(await disks()).map((path) => ({ kind: 'disk' as const, path })),
  ];
  const unique = all.filter((p, i) => all.findIndex((x) => same(x.path, p.path)) === i);
  const found = await Promise.all(unique.map((p) => there(p.path)));
  return unique.filter((_, i) => found[i]);
}

/** The folders of a folder, and its files with an extension when someone asks for one. */
export async function browse(path: string, extension: string | null): Promise<Omit<FolderView, 'places'>> {
  if (!isAbsolute(path)) throw new StudioError('notFound', path);
  const dir = resolve(path);
  const items = await readdir(dir, { withFileTypes: true }).catch((e: NodeJS.ErrnoException) => {
    throw e.code === 'ENOENT' || e.code === 'ENOTDIR' ? new StudioError('notFound', dir) : e;
  });
  const folders = await pool(
    items.filter((d) => (d.isDirectory() || d.isSymbolicLink()) && !SYSTEM.has(d.name.toLowerCase())),
    async (d) => {
      const at = join(dir, d.name);
      if (d.isSymbolicLink() && !(await stat(at).catch(() => null))?.isDirectory()) return [];
      const isRepo = Boolean(await lstat(join(at, '.git')).catch(() => null));
      return [{ name: d.name, path: at, isRepo }];
    },
    32,
  );
  const hidden = (n: string) => Number(n.startsWith('.'));
  const byName = (a: { name: string }, b: { name: string }) =>
    hidden(a.name) - hidden(b.name) || a.name.localeCompare(b.name, undefined, { numeric: true });
  const files = extension
    ? items.filter((d) => d.isFile() && d.name.toLowerCase().endsWith(`.${extension}`))
    : [];
  const up = dirname(dir);
  return {
    path: dir,
    parent: up === dir ? null : up,
    folders: folders.flat().sort(byName),
    files: files.map((d) => ({ name: d.name, path: join(dir, d.name) })).sort(byName),
  };
}
export async function makeFolder(parent: string, name: string): Promise<string> {
  const path = join(parent, name);
  if (!isAbsolute(parent) || !same(dirname(path), parent)) throw new StudioError('failed', name);
  await mkdir(path).catch((e: NodeJS.ErrnoException) => {
    throw e.code === 'EEXIST' ? new StudioError('exists', name) : e;
  });
  return path;
}
