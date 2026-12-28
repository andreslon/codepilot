/** Usage of the AI tools, and advice about it. */
import { existsSync } from 'node:fs';
import { basename } from 'node:path';
import type { Advice } from '../../shared/contract';
import { buildAdvice } from '../advice';
import * as git from '../git';
import * as kit from '../kit';
import { pool } from '../pool';
import { summarize } from '../usage/summary';

import { sessionsNow, owners, type Context, type Group } from './context';

export function usageCommands(c: Context): Group<'usage'> & Group<'advice'> {
  const { store, usage } = c;
  async function advice(): Promise<Advice[]> {
    // With hundreds of projects, only the ones in use are worth a look.
    const last = new Map<string, number>();
    for (const s of sessionsNow(c))
      if (s.projectId) last.set(s.projectId, Math.max(last.get(s.projectId) ?? 0, s.updatedAt));
    const active = [...store.projects]
      .sort((a, b) => (last.get(b.id) ?? 0) - (last.get(a.id) ?? 0))
      .slice(0, 25);
    const all = await pool(
      active.flatMap((p) => p.folders.map((path) => ({ p, path }))),
      async ({ p, path }) => {
        const exists = existsSync(path);
        const [state, items] = exists
          ? await Promise.all([git.status(path), kit.scanFolder(path)])
          : [git.NO_GIT, []];
        return { projectId: p.id, path, name: basename(path), exists, git: state, kit: items };
      },
    );
    const shared = (await kit.scanShared()).filter((k) => k.type === 'skill').map((k) => k.name);
    return buildAdvice({
      projects: store.projects,
      sessions: sessionsNow(c),
      records: usage.all().filter((r) => !r.parent),
      folders: all,
      sharedSkills: shared,
      dismissed: store.dismissed,
    });
  }

  return {
    'usage.get': ({ days, projectId }) => summarize(usage.all(), owners(c), { days, projectId }),
    'advice.list': advice,
    'advice.dismiss': ({ id }) => store.dismiss(id),
  };
}
