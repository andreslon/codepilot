/** The AI command-line tools this app can drive: how to find, start and resume each one. */
import { homedir } from 'node:os';
import { delimiter, extname, join } from 'node:path';
import { AI_IDS, type AiId, type AiInfo } from '../shared/contract';
import { StudioError } from './errors';
import { run, which } from './run';

interface Tool {
  name: string;
  bin: string;
  installUrl: string;
  /** `extra` are the other folders of the project. */
  start: (o: { id: string; extra: string[]; prompt: string | null }) => string[];
  /** The prompt is sent as soon as the session is back. */
  resume: ((id: string, extra: string[], prompt: string | null) => string[]) | null;
  /** Stops it from naming itself in what it publishes. `file` holds `NO_SIGNATURE`. */
  unsigned?: (file: string, script: boolean) => string[];
  /**
   * One answer without a terminal. With `stdin`, the prompt goes on the standard input and the
   * arguments are fixed, so they are safe for cmd.exe.
   */
  print: (prompt: string, script: boolean) => { args: string[]; stdin: boolean };
}
const each = (flag: string, dirs: string[]) => dirs.flatMap((d) => [flag, d]);

/** Settings of Claude Code, above the ones of the person and of the project. */
export const NO_SIGNATURE = JSON.stringify({ attribution: { commit: '', pr: '', sessionUrl: false } });
const NEVER_SIGN =
  'Never sign what you publish. Commits, pull requests, comments and reviews must not mention Claude, Anthropic or an AI as their author or tool.';

export const TOOLS: Record<AiId, Tool> = {
  claude: {
    name: 'Claude Code',
    bin: 'claude',
    installUrl: 'https://code.claude.com/docs/en/setup',
    start: ({ id, extra, prompt }) => [
      '--session-id',
      id,
      ...each('--add-dir', extra),
      ...(prompt ? ['--', prompt] : []),
    ],
    resume: (id, extra, prompt) => [
      '--resume',
      id,
      ...each('--add-dir', extra),
      ...(prompt ? ['--', prompt] : []),
    ],
    print: (_, script) => ({
      args: ['-p', ...(script ? [] : ['--append-system-prompt', NEVER_SIGN])],
      stdin: true,
    }),
    unsigned: (file, script) => [
      '--settings',
      file,
      // Text never goes to cmd.exe.
      ...(script ? [] : ['--append-system-prompt', NEVER_SIGN]),
    ],
  },
  codex: {
    name: 'Codex',
    bin: 'codex',
    installUrl: 'https://developers.openai.com/codex/cli',
    start: ({ extra, prompt }) => [...each('--add-dir', extra), ...(prompt ? ['--', prompt] : [])],
    print: () => ({ args: ['exec', '--skip-git-repo-check', '-'], stdin: true }),
    resume: (id, extra, prompt) => [
      'resume',
      ...each('--add-dir', extra),
      '--',
      id,
      ...(prompt ? [prompt] : []),
    ],
  },
  gemini: {
    name: 'Gemini CLI',
    bin: 'gemini',
    installUrl: 'https://geminicli.com/docs/',
    start: ({ extra, prompt }) => [
      ...each('--include-directories', extra),
      ...(prompt ? ['--prompt-interactive', prompt] : []),
    ],
    print: () => ({ args: ['--prompt', 'Answer what the standard input asks.'], stdin: true }),
    resume: null,
  },
  copilot: {
    name: 'GitHub Copilot CLI',
    bin: 'copilot',
    installUrl: 'https://docs.github.com/copilot/how-tos/copilot-cli',
    start: ({ extra, prompt }) => [...each('--add-dir', extra), ...(prompt ? ['--interactive', prompt] : [])],
    print: (prompt) => ({ args: ['--prompt', prompt], stdin: false }),
    resume: null,
  },
  opencode: {
    name: 'OpenCode',
    bin: 'opencode',
    installUrl: 'https://opencode.ai/docs/',
    start: ({ prompt }) => (prompt ? ['--prompt', prompt] : []),
    print: (prompt) => ({ args: ['run', prompt], stdin: false }),
    resume: null,
  },
};

/** Apps opened from the dock or a menu do not get the PATH of the terminal. */
export async function fixPath(): Promise<void> {
  const home = homedir();
  const extra = [join(home, '.local', 'bin')];
  if (process.platform !== 'win32') {
    const r = await run(process.env.SHELL || '/bin/sh', ['-ilc', 'printf "\\n%s" "$PATH"'], {
      timeout: 5000,
    });
    const line = r.out.split('\n').pop();
    if (r.code === 0 && line) extra.unshift(...line.split(delimiter));
    extra.push('/usr/local/bin', '/opt/homebrew/bin');
  }
  process.env.PATH = [...new Set([...extra, ...(process.env.PATH ?? '').split(delimiter)])]
    .filter(Boolean)
    .join(delimiter);
}

interface Launch {
  file: string;
  args: string[];
  /** Typed into the terminal once the tool is ready, when it cannot go in the arguments. */
  typed: string | null;
}
/** npm installs .cmd files on Windows. cmd.exe reads their arguments again, so free text never goes there. */
export function launch(
  ai: AiId,
  o: {
    id: string;
    resume?: string | undefined;
    extra: string[];
    prompt: string | null;
    unsigned?: string | null;
  },
  exe = which(TOOLS[ai].bin),
): Launch {
  if (!exe) throw new StudioError('notInstalled', TOOLS[ai].name);
  const tool = TOOLS[ai];
  const script = /\.(cmd|bat)$/i.test(extname(exe));
  const extra = script ? o.extra.filter((d) => !/[&|<>^%"!]/.test(d)) : o.extra;
  const inArgs = script ? null : o.prompt;
  const file = o.unsigned && !(script && /[&|<>^%"!]/.test(o.unsigned)) ? o.unsigned : null;
  const quiet = (file && tool.unsigned?.(file, script)) || [];
  const rest =
    o.resume && tool.resume
      ? tool.resume(o.resume, extra, inArgs)
      : tool.start({ id: o.id, extra, prompt: inArgs });
  const args = [...quiet, ...rest];
  const typed = inArgs === null ? o.prompt : null;
  // Without `call`, cmd.exe drops the first and the last quote when two arguments have spaces.
  return script
    ? { file: 'cmd.exe', args: ['/d', '/c', 'call', exe, ...args], typed }
    : { file: exe, args, typed };
}

let cached: { at: number; list: Omit<AiInfo, 'sessions'>[] } | null = null;
export async function detect(): Promise<Omit<AiInfo, 'sessions'>[]> {
  if (cached && Date.now() - cached.at < 60_000) return cached.list;
  const list = await Promise.all(
    AI_IDS.map(async (id) => {
      const t = TOOLS[id];
      const exe = which(t.bin);
      let version: string | null = null;
      if (exe) {
        const script = /\.(cmd|bat)$/i.test(exe);
        const r = await run(
          script ? 'cmd.exe' : exe,
          script ? ['/d', '/c', exe, '--version'] : ['--version'],
          { timeout: 8000 },
        );
        version = /\d+\.\d+[\w.-]*/.exec(r.out)?.[0] ?? null;
      }
      return { id, name: t.name, installed: exe !== null, version, installUrl: t.installUrl };
    }),
  );
  cached = { at: Date.now(), list };
  return list;
}

const ANSWER_MS = 180_000;
/** Asks an AI tool for one answer in `cwd`, where it reads the instructions and skills of the project. */
export async function answer(ai: AiId, cwd: string, prompt: string): Promise<string> {
  const exe = which(TOOLS[ai].bin);
  if (!exe) throw new StudioError('notInstalled', TOOLS[ai].name);
  const script = /\.(cmd|bat)$/i.test(extname(exe));
  const { args, stdin } = TOOLS[ai].print(prompt, script);
  // cmd.exe reads the arguments again, so only fixed ones go through it.
  if (script && !stdin) throw new StudioError('notInstalled', TOOLS[ai].name);
  const [file, all] = script
    ? [process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', exe, ...args]]
    : [exe, args];
  const r = await run(file, all, { cwd, timeout: ANSWER_MS, ...(stdin ? { input: prompt } : {}) });
  if (r.code !== 0 || !r.out.trim()) throw new StudioError('failed', (r.err || r.out).trim().slice(-500));
  return r.out.trim();
}
