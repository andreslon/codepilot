/** Reports changes in the folders in use, in batches. */
import { watch, type FSWatcher } from 'node:fs';
import { join, sep } from 'node:path';

/** Only folders in use are watched, so hundreds of projects cost nothing. A project holds up to 30. */
const MAX = 30;
const PAUSE_MS = 500;
/** Enough to know which repository of a folder changed. */
const DEEP = 4;
const MAX_PATHS = 200;
const NOISY =
  /(^|\/)(node_modules|dist|bin|obj|\.next|\.venv|__pycache__|\.git\/(objects|logs|lfs))(\/|$)|\.lock$/;

export class Watchers {
  private readonly open = new Map<string, FSWatcher>();
  private changed = new Set<string>();
  private paths = new Set<string>();
  private timer: NodeJS.Timeout | null = null;
  constructor(private readonly report: (folders: string[], paths: string[]) => void) {}

  add(folder: string): void {
    const had = this.open.get(folder);
    if (had) {
      // Moves it to the end: the first one is the least recent.
      this.open.delete(folder);
      this.open.set(folder, had);
      return;
    }
    try {
      const w = watch(folder, { recursive: true }, (_, name) => {
        const parts = name?.split(sep) ?? [];
        if (!NOISY.test(parts.join('/'))) this.mark(folder, join(folder, ...parts.slice(0, DEEP)));
      });
      w.on('error', () => this.drop(folder));
      this.open.set(folder, w);
      const [oldest] = this.open.keys();
      if (this.open.size > MAX && oldest) this.drop(oldest);
    } catch {
      /* missing folder: the interface shows it as missing */
    }
  }
  /** Stops watching the folders that are not in the list. */
  keep(folders: string[]): void {
    const kept = new Set(folders);
    for (const f of [...this.open.keys()]) if (!kept.has(f)) this.drop(f);
  }
  private drop(folder: string): void {
    this.open.get(folder)?.close();
    this.open.delete(folder);
  }
  private mark(folder: string, path: string): void {
    this.changed.add(folder);
    this.paths.add(this.paths.size < MAX_PATHS ? path : folder);
    this.timer ??= setTimeout(() => {
      this.timer = null;
      this.report([...this.changed], [...this.paths]);
      this.changed = new Set();
      this.paths = new Set();
    }, PAUSE_MS);
  }
}
