/** Bundles main, preload and the index worker with esbuild, and the interface with Vite. */
import { build as bundle } from 'esbuild';
import { chmodSync, existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build as buildRenderer } from 'vite';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(root);
rmSync(join(root, 'dist'), { recursive: true, force: true });

const node = (entry, out) =>
  bundle({
    entryPoints: [join(root, entry)],
    outfile: join(root, 'dist', out),
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node22',
    // node-pty ships native binaries, so it stays a real dependency.
    external: ['electron', 'node-pty'],
    sourcemap: 'linked',
    logLevel: 'warning',
    legalComments: 'none',
  });

await Promise.all([
  node('src/main/main.ts', 'main.cjs'),
  node('src/preload/preload.ts', 'preload.cjs'),
  node('src/main/usage/worker.ts', 'usage-worker.cjs'),
  node('src/main/search-worker.ts', 'search-worker.cjs'),
  buildRenderer({ configFile: join(root, 'vite.config.ts'), logLevel: 'warn' }),
]);

// node-pty publishes this program without permission to run, and then no terminal opens on macOS.
for (const arch of ['arm64', 'x64']) {
  const helper = join(root, '..', '..', 'node_modules/node-pty/prebuilds', `darwin-${arch}`, 'spawn-helper');
  if (process.platform === 'darwin' && existsSync(helper)) chmodSync(helper, 0o755);
}

/** The licenses of what the app includes must travel with it. */
function licenses() {
  const dirs = new Set();
  /** Looks for a package as Node does: next to the one that asks for it, and then above. */
  const find = (name, from) => {
    for (let at = from; ; at = dirname(at)) {
      const dir = join(at, 'node_modules', name);
      if (existsSync(join(dir, 'package.json'))) return dir;
      if (dirname(at) === at) return null;
    }
  };
  const visit = (from) => {
    const p = JSON.parse(readFileSync(join(from, 'package.json'), 'utf8'));
    const needed = Object.keys(p.dependencies ?? {});
    for (const name of [...needed, ...Object.keys({ ...p.optionalDependencies, ...p.peerDependencies })]) {
      const dir = find(name, from);
      if (!dir && needed.includes(name)) throw new Error(`${name} is not installed`);
      if (!dir || dirs.has(dir)) continue;
      dirs.add(dir);
      visit(dir);
    }
  };
  visit(root);
  const parts = [...dirs].sort().map((dir) => {
    const { name, version, license } = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
    const texts = readdirSync(dir)
      .filter((f) => /^(licen[cs]e|notice|copying)/i.test(f))
      .map((f) => readFileSync(join(dir, f), 'utf8').trim());
    return [`${name} ${version} (${license})`, ...texts].join('\n\n');
  });
  // Copied into the source, so it is not in the list of packages.
  const affect = readFileSync(join(root, 'src/renderer/affect/LICENSE'), 'utf8').trim();
  parts.push(`affectUI (MIT)\n\n${affect}`);
  // The package of the icons does not bring its license.
  parts.push(readFileSync(join(root, 'build', 'NOTICE.txt'), 'utf8').trim());
  writeFileSync(join(root, 'dist', 'licenses.txt'), `${parts.join(`\n\n${'='.repeat(80)}\n\n`)}\n`);
}
licenses();
