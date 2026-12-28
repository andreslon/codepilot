/** Git in the folders of the projects. */
import * as git from '../git';

import type { Group } from './context';
import type { Guard } from './guard';

export function gitCommands(g: Guard): Group<'git'> {
  return {
    'git.stashes': ({ path }) => git.stashes(g.inside(path)),
    'git.stash': ({ path, message }) => git.stash(g.inside(path), message),
    'git.unstash': ({ path, sha }) => git.unstash(g.inside(path), sha),
    'git.status': ({ path }) => git.status(g.inside(path)),
    'git.ignored': ({ path, files }) => git.ignored(g.inside(path), files),
    'git.diff': ({ path, file, staged, sha }) => git.diff(g.inside(path), file, { staged, sha }),
    'git.stage': (i) => git.stage(g.inside(i.path), i.files),
    'git.unstage': (i) => git.unstage(g.inside(i.path), i.files),
    'git.discard': (i) => git.discard(g.inside(i.path), i.files),
    'git.commit': (i) => git.commit(g.inside(i.path), i.message),
    'git.log': (i) => git.log(g.inside(i.path), i.limit, i.all),
    'git.commitFiles': (i) => git.commitFiles(g.inside(i.path), i.sha),
    'git.branches': (i) => git.branches(g.inside(i.path)),
    'git.switch': (i) => git.switchTo(g.inside(i.path), i.branch, i.create),
    'git.sync': (i) => git.sync(g.inside(i.path), i.action),
  };
}
