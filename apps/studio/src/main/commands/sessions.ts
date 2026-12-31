/** Terminals, AI tools and their sessions. */
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { basename, join, relative } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { detect, launch, TOOLS } from '../ai';
import { pasted } from '../../shared/paste';
import { StudioError } from '../errors';
import * as git from '../git';
import { isInside } from '../paths';
import { readTranscript } from '../sessions';
import { defaultShell } from '../terminals';

import { sessionsNow, type Context, type Group } from './context';
import type { Guard } from './guard';

/** Milliseconds: the least wait, the quiet that means the paste was taken, and the most wait. */
const SEND = { min: 120, quiet: 250, max: 3000 };

export function sessionCommands(c: Context, g: Guard): Group<'term'> & Group<'ai'> & Group<'sessions'> {
  const { store, terms, usage } = c;
  const record = (id: string) => usage.all().find((r) => r.id === id && !r.parent);

  /** Pastes a message and presses Enter once the tool has drawn the paste: an earlier Enter is lost. */
  async function send(term: string, text: string): Promise<void> {
    terms.write(term, pasted(text));
    const start = Date.now();
    await sleep(SEND.min);
    while (terms.quietFor(term) < SEND.quiet && Date.now() - start < SEND.max) await sleep(40);
    terms.write(term, '\r');
  }

  /**
   * A message that cannot go in the arguments, as when resuming, is pasted once the screen of the tool is quiet.
   * A resumed session sends it: its folder was trusted before. A new one leaves it to the person, because the
   * screen may be a question, such as whether to trust the folder, and Enter would answer it.
   */
  async function pasteLater(term: string, text: string, enter: boolean): Promise<void> {
    for (let i = 0; i < 120; i++) {
      await sleep(500);
      if (terms.quietFor(term) > 1500 && terms.replay(term).length > 200) break;
    }
    if (enter) await send(term, text);
    else terms.write(term, pasted(text));
  }

  return {
    'term.create': ({ cwd, projectId, cols, rows }) => {
      const dir = g.inside(cwd);
      return terms.start({
        ...defaultShell(),
        cwd: dir,
        title: basename(dir),
        projectId: projectId ?? null,
        cols: Math.max(cols, 20),
        rows: Math.max(rows, 5),
      });
    },
    'term.write': ({ id, data }) => terms.write(id, data),
    'term.send': ({ id, text }) => send(id, text),
    'term.resize': ({ id, cols, rows }) => terms.resize(id, cols, rows),
    'term.kill': ({ id }) => terms.kill(id),
    'term.list': () => terms.list(),
    'term.replay': ({ id }) => terms.replay(id),

    'ai.detect': async () => {
      const counts = new Map<string, number>();
      for (const r of usage.all())
        if (!r.parent && r.prompts.length) counts.set(r.ai, (counts.get(r.ai) ?? 0) + 1);
      return (await detect()).map((a) => ({ ...a, sessions: counts.get(a.id) ?? 0 }));
    },
    'sessions.list': () => sessionsNow(c),
    'sessions.start': async ({ projectId, ai, folder, resume, prompt, branch }) => {
      const p = g.project(projectId);
      const before = resume ? terms.list().filter((t) => t.sessionId === resume) : [];
      const open = before.find((t) => t.alive);
      if (open) return open;
      for (const t of before) terms.kill(t.id);
      const old = resume ? record(resume) : undefined;
      // A session continues in the folder where it started, if that folder still belongs to the project.
      const wanted =
        old?.cwd && g.work().some((r) => isInside(r, old.cwd as string)) && existsSync(old.cwd)
          ? old.cwd
          : (folder ?? p.folders[0]);
      let cwd = g.inside(wanted ?? '');
      if (branch && !resume) {
        const repo = (await git.status(cwd)).root;
        if (!repo) throw new StudioError('failed', 'This folder has no git repository.');
        const target = join(c.branches, p.id, `${basename(repo)}-${branch.replace(/[^\w.-]+/g, '-')}`);
        if (existsSync(target)) throw new StudioError('failed', `${target} already exists.`);
        await mkdir(join(c.branches, p.id), { recursive: true });
        await git.branchCopy(repo, target, branch);
        cwd = join(target, relative(repo, cwd));
      }
      const extra = p.folders.filter((f) => !isInside(f, cwd) && existsSync(f));
      const id = resume ?? randomUUID();
      const l = launch(ai, {
        id,
        resume,
        extra,
        prompt: prompt?.trim() || null,
        unsigned: store.settings.sign ? null : c.unsigned,
      });
      const info = terms.start({
        file: l.file,
        args: l.args,
        cwd,
        title: old?.title ?? (prompt?.trim().slice(0, 60) || TOOLS[ai].name),
        projectId,
        ai,
        sessionId: resume || ai === 'claude' ? id : null,
        // Without this Claude ignores the CLAUDE.md of the other folders of the project.
        ...(ai === 'claude' && extra.length
          ? { env: { CLAUDE_CODE_ADDITIONAL_DIRECTORIES_CLAUDE_MD: '1' } }
          : {}),
      });
      if (l.typed) void pasteLater(info.id, l.typed, Boolean(resume));
      return info;
    },
    'sessions.read': ({ id, limit }) => {
      const r = record(id);
      return r ? readTranscript(r, limit) : [];
    },
  };
}
