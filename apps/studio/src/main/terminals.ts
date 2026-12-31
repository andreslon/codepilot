/** Terminals: a real pseudo terminal per tab, with enough history to redraw after a reload. */
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { spawn, type IPty } from 'node-pty';
import type { AiId, TermInfo } from '../shared/contract';

const HISTORY = 400_000;
interface Term {
  info: TermInfo;
  pty: IPty;
  history: string;
  lastOutput: number;
}
interface StartOptions {
  cwd: string;
  title: string;
  file: string;
  args: string[];
  env?: Record<string, string>;
  cols?: number;
  rows?: number;
  projectId?: string | null;
  sessionId?: string | null;
  ai?: AiId | null;
}

export function defaultShell(): { file: string; args: string[] } {
  if (process.platform === 'win32') return { file: 'powershell.exe', args: ['-NoLogo'] };
  return { file: process.env.SHELL || '/bin/bash', args: ['-l'] };
}

/**
 * An app opened from the Finder or the Dock gets no locale. Programs in its terminals then read
 * text as Mac Roman: `pbcopy` turns `┌` into `‚îå`. Give them UTF-8, in the language of the system.
 */
export function utf8Locale(env: Record<string, string>): Record<string, string> {
  if (process.platform === 'win32') return {};
  if (/utf-?8/i.test(env.LC_ALL || env.LC_CTYPE || env.LANG || '')) return {};
  const name = `${Intl.DateTimeFormat().resolvedOptions().locale.replace('-', '_')}.UTF-8`;
  if (process.platform === 'darwin')
    return { LANG: existsSync(`/usr/share/locale/${name}`) ? name : 'en_US.UTF-8' };
  return { LANG: 'C.UTF-8' };
}

export class Terminals {
  private readonly terms = new Map<string, Term>();
  constructor(
    private readonly onData: (id: string, data: string) => void,
    private readonly onChange: () => void,
  ) {}

  start(o: StartOptions): TermInfo {
    const env: Record<string, string> = {};
    // An AI started from this app must not believe it runs inside another session.
    for (const [k, v] of Object.entries(process.env))
      if (v !== undefined && !/^(CLAUDECODE|CLAUDE_CODE_(ENTRYPOINT|SESSION_ID|SSE_PORT)|ELECTRON_)/.test(k))
        env[k] = v;
    const pty = spawn(o.file, o.args, {
      name: 'xterm-256color',
      cwd: o.cwd,
      cols: o.cols ?? 100,
      rows: o.rows ?? 30,
      env: { ...env, ...utf8Locale(env), COLORTERM: 'truecolor', TERM_PROGRAM: 'CodePilot', ...o.env },
    });
    const info: TermInfo = {
      id: randomUUID(),
      title: o.title,
      cwd: o.cwd,
      projectId: o.projectId ?? null,
      sessionId: o.sessionId ?? null,
      ai: o.ai ?? null,
      startedAt: Date.now(),
      alive: true,
      failed: false,
    };
    const term: Term = { info, pty, history: '', lastOutput: Date.now() };
    this.terms.set(info.id, term);
    pty.onData((data) => {
      term.lastOutput = Date.now();
      term.history = (term.history + data).slice(-HISTORY);
      this.onData(info.id, data);
    });
    pty.onExit(({ exitCode }) => {
      info.alive = false;
      info.failed = exitCode !== 0;
      this.onChange();
    });
    this.onChange();
    return info;
  }
  list(): TermInfo[] {
    return [...this.terms.values()].map((t) => ({ ...t.info }));
  }
  /** Milliseconds since the terminal last printed something. */
  quietFor(id: string): number {
    const t = this.terms.get(id);
    return t ? Date.now() - t.lastOutput : Infinity;
  }
  link(id: string, sessionId: string): void {
    const t = this.terms.get(id);
    if (t) t.info.sessionId = sessionId;
  }
  write(id: string, data: string): void {
    const t = this.terms.get(id);
    if (t?.info.alive) t.pty.write(data);
  }
  resize(id: string, cols: number, rows: number): void {
    const t = this.terms.get(id);
    if (t?.info.alive) t.pty.resize(cols, rows);
  }
  replay(id: string): string {
    return this.terms.get(id)?.history ?? '';
  }
  kill(id: string): void {
    const t = this.terms.get(id);
    if (!t) return;
    this.terms.delete(id);
    if (t.info.alive) t.pty.kill();
    this.onChange();
  }
  killAll(): void {
    for (const id of [...this.terms.keys()]) this.kill(id);
  }
}
