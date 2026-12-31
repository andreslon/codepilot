/** Git in the folders of the projects. */
import { unsigned } from '../../shared/signature';
import { answer } from '../ai';
import * as git from '../git';

import { StudioError } from '../errors';
import { relative } from 'node:path';
import { assertInside, isInside } from '../paths';
import type { Context, Group } from './context';
import type { Guard } from './guard';

export function gitCommands(g: Guard, c: Pick<Context, 'branches' | 'terms' | 'changed'>): Group<'git'> {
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
    'git.message': async (i) => {
      const path = g.inside(i.path);
      const { diff, recent } = await git.pending(path);
      if (!diff.trim()) throw new StudioError('failed', 'Nothing to commit.');
      return cleanMessage(await answer(i.ai, path, messagePrompt(diff, recent)));
    },
    'git.pullText': async (i) => {
      const path = g.inside(i.path);
      const work = await git.branchWork(path, i.base);
      if (!work.commits && !work.diff.trim()) throw new StudioError('failed', 'This branch has no changes.');
      return pullText(await answer(i.ai, path, pullPrompt(work)));
    },
    'git.log': (i) => git.log(g.inside(i.path), i.limit, i.all),
    'git.commitFiles': (i) => git.commitFiles(g.inside(i.path), i.sha),
    'git.branches': (i) => git.branches(g.inside(i.path)),
    'git.switch': (i) => git.switchTo(g.inside(i.path), i.branch, i.create),
    'git.sync': (i) => git.sync(g.inside(i.path), i.action),
    'git.dropBranch': async ({ path, force }) => {
      // Only the folders of branches made here: never a folder of the person.
      const target = assertInside([c.branches], path);
      // A branch lives at <branches>/<space>/<name>, nothing above.
      if (relative(c.branches, target).split(/[\\/]/).length !== 2) throw new StudioError('outside', path);
      // What still runs there, such as the AI, would hold the folder.
      for (const t of c.terms.list()) if (t.alive && isInside(target, t.cwd)) c.terms.kill(t.id);
      await git.dropBranchCopy(target, force);
      c.changed();
    },
  };
}

/** The repository decides the style: its instructions, a skill for commits, and its last commits. */
export function messagePrompt(diff: string, recent: string): string {
  return [
    'Write the git commit message for the changes below.',
    'Follow the commit conventions of this repository: its instructions, a skill or command for commit messages if there is one, and the style of its recent commits.',
    'Answer with the message only: no quotes, no code fence, no explanation.',
    'Never mention an AI, and add no Co-Authored-By line.',
    recent && `Recent commits:\n${recent}`,
    `Changes:\n${diff}`,
  ]
    .filter(Boolean)
    .join('\n\n');
}
export function pullPrompt(w: { commits: string; diff: string; template: string }): string {
  return [
    'Write the title and the description of a pull request for the branch below.',
    'Follow the conventions of this repository: its instructions, a skill or command for pull requests if there is one, and the style of its commits.',
    w.template
      ? `Fill this template of the repository for the description, keeping its headings:\n${w.template}`
      : 'Describe what changes and why, in short Markdown, with a list of the main changes.',
    'Answer with the title on the first line, an empty line, then the description. No quotes, no code fence around the whole answer, no explanation.',
    'Never mention an AI, and add no Co-Authored-By or "Generated with" line.',
    w.commits && `Commits:\n${w.commits}`,
    `Changes:\n${w.diff}`,
  ]
    .filter(Boolean)
    .join('\n\n');
}
/** The first line is the title, the rest the description. */
export function pullText(text: string): { title: string; body: string } {
  const [first = '', ...rest] = cleanMessage(text).split('\n');
  const title = first
    .replace(/^#+\s*/, '')
    .replace(/^title:\s*/i, '')
    .trim()
    .slice(0, 250);
  return { title, body: rest.join('\n').trim() };
}
/** Takes away a fence or quotes around the message, and any line where the AI names itself. */
export function cleanMessage(text: string): string {
  const bare = text
    .trim()
    .replace(/^```[\w-]*\n([\s\S]*?)\n```$/, '$1')
    .replace(/^(["'`])([\s\S]*)\1$/, '$2');
  return unsigned(bare).trim();
}
