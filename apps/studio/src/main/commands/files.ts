/** Files of the projects, and the dialog to choose folders. */
import * as files from '../files';

import type { Context, Group } from './context';
import type { Guard } from './guard';

export function fileCommands(c: Context, g: Guard): Group<'fs'> {
  const { system } = c;
  return {
    'fs.pick': (o) => system.pick(o),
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
