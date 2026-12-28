/** Main-process side of the usage index. */
import { watch, type FSWatcher } from 'node:fs';
import { Worker } from 'node:worker_threads';
import type { FileRecord } from './record';
import type { Sources } from './scan';

type FromWorker =
  | { type: 'records'; records: FileRecord[]; gone: string[] }
  | { type: 'progress'; done: number; total: number }
  | { type: 'idle' };

export class UsageIndex {
  readonly records = new Map<string, FileRecord>();
  private readonly worker: Worker;
  private readonly watchers: FSWatcher[] = [];
  private readonly timer: NodeJS.Timeout;
  private soon: NodeJS.Timeout | null = null;

  constructor(o: {
    script: string;
    cache: string;
    sources: Sources;
    onChange: () => void;
    onProgress: (done: number, total: number) => void;
    onStop: (e: Error) => void;
  }) {
    this.worker = new Worker(o.script, { workerData: { cache: o.cache, sources: o.sources } });
    this.worker.on('error', o.onStop);
    this.worker.on('message', (m: FromWorker) => {
      if (m.type === 'progress') o.onProgress(m.done, m.total);
      else if (m.type === 'idle') o.onProgress(0, 0);
      else if (m.records.length || m.gone.length) {
        for (const g of m.gone) this.records.delete(g);
        for (const r of m.records) this.records.set(r.file, r);
        o.onChange();
      }
    });
    for (const dir of [o.sources.claude, o.sources.codex]) {
      try {
        const w = watch(dir, { recursive: true }, () => this.refreshSoon());
        w.on('error', () => w.close());
        this.watchers.push(w);
      } catch {
        /* that AI has no sessions yet: the timer finds them later */
      }
    }
    this.timer = setInterval(() => this.refresh(), 20_000);
    this.refresh();
  }
  all(): FileRecord[] {
    return [...this.records.values()];
  }
  refresh(): void {
    this.worker.postMessage('scan');
  }
  private refreshSoon(): void {
    this.soon ??= setTimeout(() => {
      this.soon = null;
      this.refresh();
    }, 700);
  }
  close(): void {
    clearInterval(this.timer);
    if (this.soon) clearTimeout(this.soon);
    for (const w of this.watchers) w.close();
    void this.worker.terminate();
  }
}
