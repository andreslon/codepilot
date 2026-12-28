/** Record of what the app did, to find problems. It stays on this computer. */
import { appendFileSync, existsSync, mkdirSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

const MAX = 1_000_000;
/** Error texts of git and other tools can carry credentials. */
export const redact = (text: string): string =>
  text
    .replace(/\b(gh[a-z]_|github_pat_|sk-)[\w-]{6,}/g, '$1***')
    .replace(/(\/\/)[^/\s@]+@/g, '$1***@')
    .replace(/\b(bearer|basic)\s+[\w+/=.-]{8,}/gi, '$1 ***');

export class Log {
  constructor(readonly path: string) {
    mkdirSync(dirname(path), { recursive: true });
    if (!existsSync(path)) writeFileSync(path, '');
  }
  write(level: 'info' | 'warn' | 'error', text: string): void {
    try {
      if (existsSync(this.path) && statSync(this.path).size > MAX) renameSync(this.path, `${this.path}.old`);
      const line = redact(text).replace(/\s*\n\s*/g, ' | ');
      appendFileSync(this.path, `${new Date().toISOString()} ${level.padEnd(5)} ${line}\n`);
    } catch {
      /* a full disk must not stop the app */
    }
  }
}
