/** Versions and installers of the releases, apart from Electron so tests can reach them. */

/** Whether a is newer than b. Versions are x.y.z, and one with a suffix comes before the same without it. */
export function newer(a: string, b: string): boolean {
  const parse = (v: string) => {
    const [core = '', pre] = v.replace(/^v/, '').split('-', 2);
    return { parts: core.split('.').map((n) => Number(n) || 0), pre: pre !== undefined };
  };
  const x = parse(a);
  const y = parse(b);
  for (let i = 0; i < 3; i++) {
    const d = (x.parts[i] ?? 0) - (y.parts[i] ?? 0);
    if (d) return d > 0;
  }
  return y.pre && !x.pre;
}

/** The installer of this computer among the files of a release, or null. */
export function installerFor(names: string[], platform: string, arch: string): string | null {
  const ends: Record<string, string[]> = {
    darwin: [`-${arch}.dmg`],
    win32: ['.exe'],
    linux: [arch === 'x64' ? '-amd64.deb' : `-${arch}.deb`, '.AppImage'],
  };
  for (const end of ends[platform] ?? []) {
    const name = names.find((n) => n.endsWith(end));
    if (name) return name;
  }
  return null;
}
