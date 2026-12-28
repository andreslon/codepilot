/**
 * Leaves the finished installers in `installers/`, at the root of the repository, with the blockmaps that
 * let the updater download only what changed. The workflow adds the latest*.yml files, written later.
 */
import { copyFileSync, mkdirSync } from 'node:fs';
import { basename, join } from 'node:path';

export default function installers({ artifactPaths }) {
  const to = join(import.meta.dirname, '..', '..', '..', 'installers');
  mkdirSync(to, { recursive: true });
  for (const file of artifactPaths.filter((f) => /\.(exe|dmg|AppImage|deb|blockmap)$/.test(f)))
    copyFileSync(file, join(to, basename(file)));
  return [];
}
