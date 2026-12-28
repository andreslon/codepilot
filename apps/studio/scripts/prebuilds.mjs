/**
 * Keeps only the node-pty binaries of the system and arch being packaged.
 * macOS warns that an app with Apple silicon is an Intel app when it carries an Intel binary.
 */
import { existsSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';

// The arch enum of electron-builder, by number.
const ARCHES = ['ia32', 'x64', 'armv7l', 'arm64', 'universal'];

export default function prebuilds({ appOutDir, electronPlatformName, arch, packager }) {
  const resources =
    electronPlatformName === 'darwin'
      ? join(appOutDir, `${packager.appInfo.productFilename}.app`, 'Contents', 'Resources')
      : join(appOutDir, 'resources');
  const dir = join(resources, 'app.asar.unpacked', 'node_modules', 'node-pty', 'prebuilds');
  if (!existsSync(dir)) return;
  const name = ARCHES[arch];
  // A universal app joins both macOS builds, so it keeps both.
  const keep = (d) =>
    name === 'universal' ? d.startsWith(`${electronPlatformName}-`) : d === `${electronPlatformName}-${name}`;
  for (const d of readdirSync(dir)) if (!keep(d)) rmSync(join(dir, d), { recursive: true, force: true });
  // Linux has no prebuilt binary: node-pty compiles its own in build/.
  if (electronPlatformName !== 'linux' && !readdirSync(dir).length)
    throw new Error(`node-pty has no binary for ${electronPlatformName}-${name}`);
}
