/** Which page is open, and which project it is about. */
import { get, set, type Page, type PullRef } from './store';

export function openProject(id: string): void {
  set({ projectId: id, everything: false, page: 'project', editing: null });
}
/** Opens a page about every space. */
export function goEverywhere(page: Page): void {
  set({ page, everything: true, editing: null, pull: null });
}
/** Pages that show the same for one project or for all, so choosing another does not leave them. */
const KEEP: Page[] = ['parallel', 'pulls', 'kit', 'usage', 'sessions', 'git', 'terms'];
/** Chooses what the pages are about: a project, or all of them. */
export function choose(id: string | null): void {
  const stay = !get().editing && KEEP.includes(get().page);
  if (id && !stay) return openProject(id);
  set({
    ...(id ? { projectId: id } : {}),
    everything: !id,
    editing: null,
    pull: null,
    page: stay ? get().page : 'home',
  });
}
export const goto = (page: Page): void => set({ page, editing: null, pull: null });
export const openPull = (pull: PullRef): void => set({ page: 'pulls', editing: null, pull });
