/** GitHub: pull requests, reviews and the copies to review them. */
import { existsSync } from 'node:fs';
import { mkdir, readdir } from 'node:fs/promises';
import { basename, join } from 'node:path';
import type { PullRow } from '../../shared/contract';
import { unsigned } from '../../shared/signature';
import { copyName, copyPrefix } from '../../shared/reviews';
import { StudioError } from '../errors';
import * as git from '../git';
import { isInside } from '../paths';
import { pool } from '../pool';
import { reposIn } from '../projects';
import { projectOf } from '../usage/summary';

import type { Context, Group } from './context';
import type { Guard } from './guard';

export function githubCommands(c: Context, g: Guard): Group<'github'> {
  const { store, terms, system } = c;
  const github = () => {
    const client = system.github.client();
    if (!client) throw new StudioError('notConnected');
    return client;
  };
  /** What goes to GitHub, without the signature of an AI when the person does not want it. */
  const signed = (text: string) => (store.settings.sign ? text : unsigned(text));
  /** Copies of the same pull request that nobody uses. The ones with changes stay. */
  async function dropCopies(home: string, folder: string, prefix: string): Promise<void> {
    for (const name of await readdir(home).catch(() => [])) {
      const old = join(home, name);
      const used = terms.list().some((t) => t.alive && isInside(old, t.cwd));
      if (name.startsWith(prefix) && !used) await git.removeWorktree(folder, old);
    }
  }

  return {
    'github.status': () => {
      const client = system.github.client();
      return client ? { login: client.login, tokens: client.tokens.length } : null;
    },
    'github.connect': async ({ token }) => ({ login: await system.github.connect(token) }),
    'github.disconnect': () => system.github.disconnect(),
    'github.pulls': async ({ projectId }) => {
      const client = github();
      const repos = new Map<string, { projectId: string; folder: string }>();
      await pool(
        store.projects
          .filter((p) => !projectId || p.id === projectId)
          .flatMap((p) => p.folders.map((folder) => ({ p, folder }))),
        async ({ p, folder }) => {
          for (const repo of await reposIn(folder)) {
            const name = await git.githubName(repo);
            // Of several copies, the one that has the name of the repository is the main one.
            const main = name && basename(repo).toLowerCase() === name.split('/')[1]?.toLowerCase();
            if (name && (main || !repos.has(name))) repos.set(name, { projectId: p.id, folder: repo });
          }
        },
      );
      const waiting = client.waiting();
      const failed: string[] = [];
      const pulls: PullRow[] = [];
      await pool([...repos], async ([repo, at]) => {
        try {
          pulls.push(...(await client.pulls(repo)).map((p) => ({ ...p, ...at })));
        } catch (e) {
          if (e instanceof StudioError && (e.code === 'badToken' || e.code === 'offline')) throw e;
          failed.push(repo);
        }
      });
      const at = new Map(pulls.map((p, i) => [`${p.repo}#${p.number}`.toLowerCase(), i]));
      const mine = projectId ? [] : await waiting;
      for (const p of mine) {
        const i = at.get(`${p.repo}#${p.number}`.toLowerCase());
        const row = i === undefined ? undefined : pulls[i];
        // GitHub also counts what is asked to a team of the person.
        if (row) Object.assign(row, { requested: p.requested, assigned: p.assigned });
        else pulls.push({ ...p, ...(repos.get(p.repo) ?? { projectId: null, folder: '' }) });
      }
      return { pulls: pulls.sort((a, b) => b.updatedAt - a.updatedAt), failed };
    },
    'github.checks': async () => {
      const client = system.github.client();
      const out: Record<string, 'ok' | 'failed' | 'running'> = {};
      if (!client) return out;
      const rank = { none: 0, unknown: 0, ok: 1, running: 2, failed: 3 } as const;
      await pool(
        store.projects.flatMap((p) => p.folders.map((folder) => ({ p, folder }))),
        async ({ p, folder }) => {
          for (const repo of await reposIn(folder)) {
            const [name, s] = await Promise.all([git.githubName(repo), git.status(repo)]);
            if (!name || !s.branch) continue;
            const checks = await client.branchChecks(name, s.branch).catch(() => 'none' as const);
            const had = out[p.id];
            if (checks !== 'none' && checks !== 'unknown' && (!had || rank[checks] > rank[had]))
              out[p.id] = checks;
          }
        },
      );
      return out;
    },
    'github.pull': ({ repo, number }) => github().pull(repo, number),
    'github.prepare': async ({ path }) => {
      const folder = g.inside(path);
      const client = github();
      const [repo, status] = await Promise.all([git.githubName(folder), git.status(folder)]);
      if (!repo || !status.branch) throw new StudioError('notGithub');
      const head = status.branch;
      const [base, open, commits] = await Promise.all([
        client.defaultBranch(repo),
        client.openFor(repo, head),
        git.log(folder, 1),
      ]);
      if (head === base) throw new StudioError('sameBranch', base);
      const push = !status.upstream || status.ahead > 0;
      return { repo, head, base, title: commits[0]?.subject ?? head, push, open };
    },
    'github.create': async ({ path, ...o }) => {
      const repo = await git.githubName(g.inside(path));
      if (!repo) throw new StudioError('notGithub');
      return github().create(repo, o);
    },
    'github.comment': (i) => github().comment({ ...i, body: signed(i.body) }),
    'github.review': (i) =>
      github().review({
        ...i,
        body: signed(i.body),
        comments: i.comments.map((x) => ({ ...x, body: signed(x.body) })),
      }),
    'github.reply': (i) => github().reply({ ...i, body: signed(i.body) }),
    'github.merge': (i) => github().merge(i),
    'github.worktree': async ({ repo, number, path, sha }) => {
      const folder = g.inside(path);
      const owner = projectOf(folder, store.projects);
      if (!owner) throw new StudioError('outside', path);
      const home = join(c.worktrees, owner.id);
      const target = join(home, copyName(repo, number, sha));
      if (existsSync(target)) return target;
      await mkdir(home, { recursive: true });
      await dropCopies(home, folder, copyPrefix(repo, number));
      await git.worktree(folder, target, number, sha);
      return target;
    },
  };
}
