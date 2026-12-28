/** Runs a program without a shell and collects its output. */
import { execFile } from 'node:child_process';
import { accessSync, constants, statSync } from 'node:fs';
import { delimiter, isAbsolute, join } from 'node:path';

interface RunOptions {
  cwd?: string;
  env?: NodeJS.ProcessEnv;
  timeout?: number;
  max?: number;
  input?: string;
}
export interface RunResult {
  code: number;
  out: string;
  err: string;
  /** Output passed the limit and was cut. */
  cut: boolean;
}

/** Finds a program in PATH. Never in the current folder: a repository could hold its own `git.exe`. */
export function which(bin: string, path = process.env.PATH ?? ''): string | null {
  const exts = process.platform === 'win32' ? ['.exe', '.cmd', '.bat'] : [''];
  for (const dir of path.split(delimiter)) {
    // VS Code puts a stub there that only offers to install the real tool.
    if (!isAbsolute(dir) || dir.includes('copilot-shim')) continue;
    for (const ext of exts) {
      const full = join(dir, bin + ext);
      try {
        if (!statSync(full).isFile()) continue;
        accessSync(full, constants.X_OK);
        return full;
      } catch {
        /* not here */
      }
    }
  }
  return null;
}
const found = new Map<string, string>();
function locate(bin: string): string {
  if (isAbsolute(bin)) return bin;
  const full = found.get(bin) ?? which(bin);
  if (full) found.set(bin, full);
  return full ?? bin;
}

export function run(file: string, args: string[], o: RunOptions = {}): Promise<RunResult> {
  return new Promise((done) => {
    const child = execFile(
      locate(file),
      args,
      {
        cwd: o.cwd,
        env: o.env ?? process.env,
        timeout: o.timeout ?? 30_000,
        maxBuffer: o.max ?? 32 * 1024 * 1024,
        windowsHide: true,
        encoding: 'utf8',
      },
      (error, out, err) => {
        const e = error as (NodeJS.ErrnoException & { killed?: boolean }) | null;
        const cut = String(e?.code ?? '') === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER';
        const failed = typeof e?.code === 'number' ? e.code : -1;
        const code = e ? failed : 0;
        done({ code, out, err: err || (e && !cut ? e.message : ''), cut });
      },
    );
    // A program may end before it reads everything. Its exit code already tells what happened.
    child.stdin?.on('error', () => {});
    if (o.input !== undefined) child.stdin?.end(o.input);
  });
}
