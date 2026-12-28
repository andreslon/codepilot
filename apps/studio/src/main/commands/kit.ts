/** Agents, skills, rules and instructions. */
import { homedir } from 'node:os';
import { join } from 'node:path';
import { StudioError } from '../errors';
import * as kit from '../kit';

import type { Context, Group } from './context';
import type { Guard } from './guard';

export function kitCommands(c: Context, g: Guard): Group<'kit'> {
  const { system } = c;
  return {
    'kit.list': ({ projectId, fresh }) => {
      const p = g.project(projectId);
      return kit.listKit(
        p.folders,
        g.folders().filter((f) => !p.folders.includes(f)),
        homedir(),
        fresh,
      );
    },
    'kit.create': (i) => {
      g.ofProject(i.projectId, i.folder);
      for (const f of kit.plan(i)) g.editable(f.path);
      return kit.createKit(i);
    },
    'kit.remove': async ({ path }) => {
      const parts = await kit.partsOf(g.editable(path));
      return kit.removeKit(parts.map(g.editable), system.trash);
    },
    'kit.add': async ({ projectId, folder, ai, from }) => {
      g.ofProject(projectId, folder);
      const to = g.editable(kit.skillHome(folder, ai));
      const found = await kit.findSkills(from);
      if (!found.length) throw new StudioError('noSkills', from);
      return kit.addSkills(found, to);
    },
    'kit.share': ({ path }) => kit.shareKit(g.inside(path)),
    'kit.importAgents': ({ folder }) => kit.importAgents(g.inside(join(folder, 'CLAUDE.md'))),
  };
}
