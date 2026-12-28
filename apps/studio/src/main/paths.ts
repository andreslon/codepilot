/** Path checks: the interface can only touch folders the person added. */
import { lstatSync, readlinkSync, realpathSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, normalize, parse, relative, resolve, sep } from 'node:path';
import { StudioError } from './errors';

const fold = (p: string) => (process.platform === 'linux' ? p : p.toLowerCase());
export const same = (a: string, b: string): boolean => fold(resolve(a)) === fold(resolve(b));

export function isInside(root: string, target: string): boolean {
  const rel = relative(fold(resolve(root)), fold(resolve(target)));
  return rel === '' || (rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel));
}

/** A folder of another computer. Windows signs in to it just by looking. */
export const isNetwork = (p: string): boolean => /^[\\/]{2}(?![?.][\\/](?!UNC[\\/]))/i.test(p);
/** Whether a local path goes to another computer through a link. It reads the links without following them. */
export function linksToNetwork(path: string): boolean {
  if (isNetwork(path)) return false;
  let full = resolve(path);
  for (let jumps = 0; jumps < 40; jumps++) {
    const { root } = parse(full);
    const names = full.slice(root.length).split(sep).filter(Boolean);
    let at = root;
    let next: string | null = null;
    for (const [i, name] of names.entries()) {
      at = join(at, name);
      const target = linkOf(at);
      if (target === undefined) return false;
      if (target === null) continue;
      if (isNetwork(target)) return true;
      next = join(resolve(dirname(at), target), ...names.slice(i + 1));
      break;
    }
    if (next === null) return false;
    full = next;
  }
  // Links in a circle lead nowhere, and the system says so.
  return false;
}
/** Where a link points, null for anything else, and undefined when it is not there. */
function linkOf(p: string): string | null | undefined {
  try {
    return lstatSync(p).isSymbolicLink() ? readlinkSync(p) : null;
  } catch {
    return undefined;
  }
}

/** Resolves links, also for files that do not exist yet, so a symlink cannot lead outside. */
function real(p: string): string {
  if (linksToNetwork(p)) throw new StudioError('outside', p);
  try {
    return realpathSync.native(p);
  } catch {
    // A link to something that does not exist yet would create it outside.
    if (lstatSync(p, { throwIfNoEntry: false })?.isSymbolicLink()) throw new StudioError('outside', p);
    const parent = dirname(p);
    return parent === p ? p : join(real(parent), basename(p));
  }
}

export function assertInside(roots: string[], target: string): string {
  const full = normalize(resolve(target));
  // By name first: only looking at a network path already sends the credentials of the person.
  const near = isAbsolute(target) ? roots.filter((r) => isInside(r, full)) : [];
  const resolved = near.length ? real(full) : '';
  if (!near.some((r) => isInside(real(r), resolved))) throw new StudioError('outside', target);
  return full;
}
