/** Files of the projects, and the folders for the picker. */
import { homedir } from 'node:os';
import * as files from '../files';
import * as disk from '../folders';

import type { Context, Group } from './context';
import type { Guard } from './guard';

export function fileCommands(c: Context, g: Guard): Group<'fs'> {
  const { store, system } = c;
  return {
    // The person can choose any folder, so these two look outside the projects. They only give names.
    'fs.browse': async ({ path, extension }) => {
      const jump = await disk.places(store.projects.flatMap((p) => p.folders));
      return { ...(await disk.browse(path ?? jump[0]?.path ?? homedir(), extension)), places: jump };
    },
    'fs.makeFolder': ({ parent, name }) => disk.makeFolder(parent, name),
    'fs.list': ({ path }) => files.list(g.inside(path)),
    'fs.read': ({ path }) => files.read(g.editable(path)),
    'fs.write': ({ path, text, mtime }) => files.write(g.editable(path), text, mtime),
    'fs.create': ({ path, kind }) => files.create(g.inside(path), kind),
    'fs.rename': ({ from, to }) => files.move(g.notRoot(g.inside(from)), g.inside(to)),
    'fs.trash': ({ path }) => system.trash(g.notRoot(g.inside(path))),
    'fs.files': ({ roots }) => files.allFiles(roots.map(g.inside)),
    'fs.search': (i) => c.search({ ...i, roots: i.roots.map(g.inside) }),

    'fs.replace': async ({ files: list, ...o }) => {
      const changed = await c.replace({ ...o, files: list.map(g.editable) });
      for (const f of changed) await files.write(f.path, f.text, f.mtime);
      return { files: changed.length, count: changed.reduce((n, f) => n + f.count, 0) };
    },
  };
}
