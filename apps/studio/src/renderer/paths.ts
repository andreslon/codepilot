/** Paths as text. The main process decides what may be touched; here they are only compared and shown. */
const MAC = /^mac/i.test(navigator.platform);

export const baseName = (p: string): string => p.split(/[\\/]/).filter(Boolean).pop() ?? p;
export const parent = (p: string): string => p.replace(/[\\/][^\\/]+$/, '');
export const joinPath = (dir: string, name: string): string =>
  `${dir.replace(/[\\/]$/, '')}${dir.includes('\\') ? '\\' : '/'}${name}`;

/** The same text for the same place. Windows and macOS ignore the case of names; Linux does not. */
export function norm(p: string): string {
  const path = p.replace(/\\/g, '/').replace(/(.)\/$/, '$1');
  return MAC || /^([a-z]:|\/\/)/i.test(path) ? path.toLowerCase() : path;
}
export const samePath = (a: string, b: string): boolean => norm(a) === norm(b);
/** At or below a folder. */
export const isIn = (dir: string, path: string): boolean =>
  samePath(dir, path) || norm(path).startsWith(`${norm(dir)}/`);
/** The closest of these folders that holds the path, and the rest of the path with `/`. */
export function locate(path: string, folders: string[]): { root: string; rest: string } | null {
  const root = folders.filter((f) => isIn(f, path)).sort((a, b) => b.length - a.length)[0];
  if (!root) return null;
  return { root, rest: path.slice(root.length).replace(/\\/g, '/').replace(/^\//, '') };
}
