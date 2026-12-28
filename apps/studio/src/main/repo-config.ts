/** Reads what a repository names in its own files, before git does: git would already follow it. */
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { isNetwork, linksToNetwork } from './paths';
import { readHead } from './read-head';

/** Real configs have a few kilobytes. A larger one is made to hide something. */
const MAX_CONFIG = 1024 * 1024;
const MAX_INCLUDES = 20;
const PATHS = /\b(?:worktree|path|excludesfile|attributesfile|hookspath)\s*=[ \t]*([^\r\n]*)/gi;

/**
 * Whether git would open a folder of another computer here. On Windows, that sends it the credentials of
 * the person. A project that already is in the network is the choice of the person.
 */
export async function namesNetwork(path: string): Promise<boolean> {
  if (isNetwork(path)) return false;
  let holder = resolve(path);
  while (!existsLocal(join(holder, '.git'))) {
    if (linksToNetwork(join(holder, '.git'))) return true;
    if (dirname(holder) === holder) return false;
    holder = dirname(holder);
  }
  const dirs = [join(holder, '.git')];
  // In a worktree or a submodule it is a file that says where the folder is.
  const file = await readHead(dirs[0] as string, MAX_CONFIG);
  const real = /^gitdir:\s*(.+?)\s*$/m.exec(file?.text ?? '')?.[1];
  if (real) {
    if (isNetwork(real)) return true;
    dirs[0] = resolve(holder, real);
  }
  const common = (await small(join(dirs[0] as string, 'commondir')))?.trim();
  if (common) {
    if (isNetwork(common)) return true;
    dirs.push(resolve(dirs[0] as string, common));
  }
  for (const dir of dirs) {
    for (const name of ['config', 'config.worktree']) if (await configNames(join(dir, name))) return true;
    const others = await small(join(dir, 'objects', 'info', 'alternates'));
    if (others === null || others.split(/\r?\n/).some((l) => isNetwork(l.trim().replace(/^"/, ''))))
      return true;
  }
  return false;
}

const existsLocal = (p: string) => !linksToNetwork(p) && existsSync(p);
/** The text of a file, empty when it is not there, and null when nobody should trust it. */
async function small(file: string): Promise<string | null> {
  if (linksToNetwork(file)) return null;
  const r = await readHead(file, MAX_CONFIG);
  if (!r) return '';
  return r.cut ? null : r.text;
}
async function configNames(first: string): Promise<boolean> {
  const queue = [first];
  for (let n = 0; n < queue.length; n++) {
    if (n > MAX_INCLUDES) return true;
    const file = queue[n] as string;
    const text = await small(file);
    if (text === null) return true;
    // Git joins lines that end in a backslash, and quotes can be anywhere in a value.
    const plain = text.replace(/\\\r?\n/g, '').replace(/"/g, '');
    for (const [all, raw = ''] of plain.matchAll(PATHS)) {
      const value = raw.trim();
      if (isNetwork(value)) return true;
      if (/^path/i.test(all) && value)
        queue.push(value.startsWith('~/') ? join(homedir(), value.slice(2)) : resolve(dirname(file), value));
    }
  }
  return false;
}
