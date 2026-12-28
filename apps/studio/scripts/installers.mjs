/**
 * Leaves the finished installers in `installers/`, at the root of the repository, with the blockmaps that
 * let the updater download only what changed. The workflow adds the latest*.yml files, written later.
 * macOS gets none of them: an app without a Developer ID cannot replace itself, so it only offers the DMG.
 */
import { copyFileSync, mkdirSync } from 'node:fs';
import { basename, join } from 'node:path';

export default function installers({ artifactPaths }) {
  const to = join(import.meta.dirname, '..', '..', '..', 'installers');
  mkdirSync(to, { recursive: true });
  for (const file of artifactPaths.filter(
    (f) => /\.(exe|dmg|AppImage|deb|blockmap)$/.test(f) && !f.endsWith('.dmg.blockmap'),
  ))
    copyFileSync(file, join(to, basename(file)));
  return [];
}
