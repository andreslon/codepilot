/** Projects: add, inspect, suggest and watch. */
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { readdir } from 'node:fs/promises';
import { basename, join } from 'node:path';
import type { Suggestion } from '../../shared/contract';
import { StudioError } from '../errors';
import * as git from '../git';
import { isInside, isNetwork, same } from '../paths';
import { pool } from '../pool';
import { readHead } from '../read-head';
import { inspect, isProjectLike, parseWorkspace, reposIn } from '../projects';
import { projectOf } from '../usage/summary';

import { owners, type Context, type Group } from './context';
import type { Guard } from './guard';

const MAX_WORKSPACE = 1024 * 1024;

export function projectCommands(c: Context, g: Guard): Group<'projects'> {
  const { store, usage } = c;
  let cloning: AbortController | null = null;
  return {
    'projects.list': () => store.projects,
    'projects.save': (p) => {
      const before = store.projects.find((x) => x.id === p.id)?.folders ?? [];
      const unique = p.folders.filter((f, i) => p.folders.findIndex((x) => same(x, f)) === i);
      for (const f of unique) if (!before.includes(f) && !existsSync(f)) throw new StudioError('failed', f);
      const saved = store.saveProject({ ...p, folders: unique });
      c.changed();
      return saved;
    },
    'projects.order': ({ ids }) => {
      store.orderProjects(ids);
      c.changed();
    },
    'projects.hide': ({ id, hidden }) => {
      store.hideProject(id, hidden);
      c.changed();
    },
    'projects.remove': ({ id }) => {
      store.removeProject(id);
      c.changed();
    },
    'projects.importWorkspace': async ({ file }) => {
      try {
        const text = await readHead(file, MAX_WORKSPACE);
        if (!text || text.cut) throw new Error(file);
        return parseWorkspace(text.text, file);
      } catch (e) {
        throw new StudioError('failed', (e as Error).message);
      }
    },
    'projects.clone': async ({ url, parent }) => {
      cloning?.abort();
      const stop = new AbortController();
      cloning = stop;
      try {
        return await git.clone(url, parent, { onProgress: c.cloneProgress, signal: stop.signal });
      } finally {
        if (cloning === stop) cloning = null;
      }
    },
    'projects.cloneCancel': () => {
      cloning?.abort();
    },
    'projects.repos': async ({ id }) => {
      const own = (await Promise.all(g.project(id).folders.map(reposIn))).flat();
      // The branches where an AI works apart come after, to review and take away.
      const home = join(c.branches, id);
      const apart = (await readdir(home).catch(() => []))
        .map((name) => join(home, name))
        .filter((f) => existsSync(join(f, '.git')));
      return [...own, ...apart];
    },
    'projects.inspect': ({ paths }) => pool(paths, inspect),
    'projects.suggest': () => {
      const seen = new Map<string, Suggestion>();
      for (const r of usage.all()) {
        if (
          r.parent ||
          !r.cwd ||
          !isProjectLike(r.cwd) ||
          !r.prompts.length ||
          r.end < Date.now() - 120 * 86_400_000
        )
          continue;
        if (projectOf(r.cwd, owners(c)) || isInside(r.cwd, homedir())) continue;
        const key = r.cwd.toLowerCase();
        const s = seen.get(key) ?? { path: r.cwd, name: basename(r.cwd), sessions: 0, lastAt: 0 };
        s.sessions++;
        s.lastAt = Math.max(s.lastAt, r.end);
        seen.set(key, s);
      }
      return (
        [...seen.values()]
          // Looking at a network folder would contact the computer that it names.
          .filter((s) => s.name && !isNetwork(s.path) && existsSync(s.path))
          .sort((a, b) => b.lastAt - a.lastAt)
          .slice(0, 12)
      );
    },

    'projects.watch': ({ id }) => g.project(id).folders.forEach(c.watch),
  };
}
