/** Terminals, AI tools and their sessions. */
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { basename } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { detect, launch, TOOLS } from '../ai';
import { pasted } from '../../shared/paste';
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

  /**
   * Tools installed as .cmd get their first message pasted once their screen is quiet. The person sends it:
   * the screen may be a question, such as whether to trust the folder, and Enter would answer it.
   */
  async function pasteLater(term: string, text: string): Promise<void> {
    for (let i = 0; i < 120; i++) {
      await sleep(500);
      if (terms.quietFor(term) > 1500 && terms.replay(term).length > 200) break;
    }
    terms.write(term, pasted(text));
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
    'term.send': async ({ id, text }) => {
      terms.write(id, pasted(text));
      // An Enter that arrives while the tool still draws the paste is lost, so wait for its screen to be quiet.
      const start = Date.now();
      await sleep(SEND.min);
      while (terms.quietFor(id) < SEND.quiet && Date.now() - start < SEND.max) await sleep(40);
      terms.write(id, '\r');
    },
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
    'sessions.start': ({ projectId, ai, folder, resume, prompt }) => {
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
      const cwd = g.inside(wanted ?? '');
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
      if (l.typed) void pasteLater(info.id, l.typed);
      return info;
    },
    'sessions.read': ({ id, limit }) => {
      const r = record(id);
      return r ? readTranscript(r, limit) : [];
    },
  };
}
