/** Text search. It runs in its own thread: a slow expression must not stop the terminals. */
import { lstat, readFile } from 'node:fs/promises';
import { Worker } from 'node:worker_threads';
import type { SearchHit } from '../shared/contract';
import { StudioError } from './errors';
import { allFiles, read } from './files';

const MAX_HITS = 1000;
const MAX_SIZE = 1_500_000;
const MAX_LINE = 5000;
const LIMIT_MS = 15_000;
export interface Query {
  roots: string[];
  query: string;
  regex: boolean;
  matchCase: boolean;
}
export interface Found {
  hits: SearchHit[];
  more: boolean;
}

/** Change the text of some files. */
export interface Order extends Omit<Query, 'roots'> {
  files: string[];
  replacement: string;
}
export interface Changed {
  path: string;
  text: string;
  mtime: number;
  count: number;
}

const expression = (o: Pick<Query, 'query' | 'regex' | 'matchCase'>, flags = '') =>
  new RegExp(
    o.regex ? o.query : o.query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
    flags + (o.matchCase ? '' : 'i'),
  );
/** The text of each file after the change. It writes nothing. */
export async function replaced(o: Order): Promise<Changed[]> {
  const re = expression(o, 'g');
  const out: Changed[] = [];
  for (const path of o.files) {
    const st = await lstat(path);
    if (st.size >= MAX_SIZE) continue;
    const file = await read(path);
    // Saving another encoding as UTF-8 would damage it.
    if (file.kind !== 'text' || file.readOnly) continue;
    let count = 0;
    const lines = file.text.split('\n').map((full) => {
      const end = full.endsWith('\r') ? '\r' : '';
      const l = end ? full.slice(0, -1) : full;
      if (l.length >= MAX_LINE) return full;
      const n = [...l.matchAll(re)].length;
      if (!n) return full;
      count += n;
      // Only an expression gives a meaning to `$1`.
      return (o.regex ? l.replace(re, o.replacement) : l.replace(re, () => o.replacement)) + end;
    });
    if (count) out.push({ path, text: lines.join('\n'), mtime: file.mtime, count });
  }
  return out;
}

export async function search(o: Query): Promise<Found> {
  const re = expression(o);
  const hits: SearchHit[] = [];
  const files = await allFiles(o.roots);
  let next = 0;
  const worker = async () => {
    while (next < files.length && hits.length < MAX_HITS) {
      const file = files[next++] as string;
      // Not through links: they can lead outside the project.
      const buf = await lstat(file).then(
        (s) => (s.isFile() && s.size < MAX_SIZE ? readFile(file) : null),
        () => null,
      );
      if (!buf || buf.subarray(0, 4000).includes(0)) continue;
      const lines = buf.toString('utf8').split('\n');
      for (let i = 0; i < lines.length && hits.length < MAX_HITS; i++) {
        const l = (lines[i] as string).replace(/\r$/, '');
        if (l.length < MAX_LINE && re.test(l))
          hits.push({ path: file, line: i + 1, text: l.trim().slice(0, 300) });
      }
    }
  };
  await Promise.all(Array.from({ length: 16 }, worker));
  hits.sort((a, b) => a.path.localeCompare(b.path) || a.line - b.line);
  return { hits, more: hits.length >= MAX_HITS };
}

/** Runs in a thread that ends with its answer, or when it takes too long. */
function inThread<T>(script: string, data: object, limit: number) {
  const worker = new Worker(script, { workerData: data });
  let end = () => {};
  const done = new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => (end(), reject(new StudioError('slowSearch'))), limit);
    end = () => {
      clearTimeout(timer);
      void worker.terminate();
    };
    worker.once('message', (found: T) => (end(), resolve(found)));
    worker.once('error', (e: Error) => (end(), reject(new StudioError('failed', e.message))));
  });
  return { done, end: () => end() };
}
export const replaceInThread = (script: string, order: Order, limit = LIMIT_MS) =>
  inThread<Changed[]>(script, order, limit).done;

/** A new search ends the one before: its answer is no longer wanted. */
export class Searcher {
  private stop: (() => void) | null = null;
  constructor(
    private readonly script: string,
    private readonly limit = LIMIT_MS,
  ) {}

  run(query: Query): Promise<Found> {
    this.stop?.();
    return new Promise((resolve, reject) => {
      const { done, end } = inThread<Found>(this.script, query, this.limit);
      const stop = () => (end(), resolve({ hits: [], more: false }));
      this.stop = stop;
      done.then(resolve, reject).finally(() => {
        if (this.stop === stop) this.stop = null;
      });
    });
  }
}
