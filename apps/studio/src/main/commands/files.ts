/** Files of the projects, and the dialog to choose folders. */
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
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
    // Outside the projects, so it never ends up in a commit. Only this user can read the folder.
    'fs.paste': async ({ type, data }) => {
      const dir = join(tmpdir(), 'codepilot-pasted');
      await mkdir(dir, { recursive: true, mode: 0o700 });
      const file = join(dir, `${randomUUID()}.${type.slice('image/'.length).replace('jpeg', 'jpg')}`);
      await writeFile(file, Buffer.from(data, 'base64'), { mode: 0o600 });
      return file;
    },
    'fs.files': ({ roots }) => files.allFiles(roots.map(g.inside)),
    'fs.search': (i) => c.search({ ...i, roots: i.roots.map(g.inside) }),

    'fs.replace': async ({ files: list, ...o }) => {
      const changed = await c.replace({ ...o, files: list.map(g.editable) });
      for (const f of changed) await files.write(f.path, f.text, f.mtime);
      return { files: changed.length, count: changed.reduce((n, f) => n + f.count, 0) };
    },
  };
}
