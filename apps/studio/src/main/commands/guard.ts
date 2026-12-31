/** Decides what a command may touch. Every path of a command goes through here before the disk. */
import { StudioError } from '../errors';
import * as kit from '../kit';
import { assertInside, isInside, same } from '../paths';

import type { Context } from './context';

export function createGuard(c: Context) {
  const { store } = c;
  const folders = () => store.projects.flatMap((p) => p.folders);
  const work = () => [...folders(), c.worktrees, c.branches];
  /** A folder or file inside an open project. */
  const inside = (p: string) => assertInside(work(), p);
  /** Also allows the shared agents, skills and rules. */
  const editable = (p: string) => assertInside([...work(), ...kit.sharedRoots()], p);
  const project = (id: string) => {
    const p = store.projects.find((x) => x.id === id);
    if (!p) throw new StudioError('failed', 'unknown project');
    return p;
  };
  /** Null is the shared folder. */
  const ofProject = (id: string, folder: string | null) => {
    if (folder && !project(id).folders.some((f) => same(f, folder))) throw new StudioError('outside', folder);
  };
  /** Nobody deletes or renames the root of a project from here. */
  const notRoot = (p: string) => {
    if (work().some((r) => isInside(p, r))) throw new StudioError('outside', p);
    return p;
  };
  return { folders, work, inside, editable, project, ofProject, notRoot };
}
export type Guard = ReturnType<typeof createGuard>;
