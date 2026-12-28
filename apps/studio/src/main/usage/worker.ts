/** Worker thread that keeps the usage index, so large histories never block the window. */
import { readFile, rename, writeFile } from 'node:fs/promises';
import { parentPort, workerData } from 'node:worker_threads';
import type { FileRecord } from './record';
import { findSessions, update, type Sources } from './scan';

const VERSION = 1;
const { cache, sources } = workerData as { cache: string; sources: Sources };
const records = new Map<string, FileRecord>();
let ready: Promise<void> | null = null;

async function load(): Promise<void> {
  try {
    const d = JSON.parse(await readFile(cache, 'utf8')) as { version: number; records: FileRecord[] };
    if (d.version === VERSION) for (const r of d.records) records.set(r.file, r);
  } catch {
    /* first run, or a damaged cache: it is rebuilt */
  }
  parentPort?.postMessage({ type: 'records', records: [...records.values()], gone: [] });
}
let savedAt = 0;
async function save(force: boolean): Promise<void> {
  if (!force && Date.now() - savedAt < 30_000) return;
  savedAt = Date.now();
  await writeFile(`${cache}.tmp`, JSON.stringify({ version: VERSION, records: [...records.values()] }), {
    mode: 0o600,
  });
  await rename(`${cache}.tmp`, cache);
}

async function scan(): Promise<void> {
  await (ready ??= load());
  const found = await findSessions(sources);
  const names = new Set(found.map((f) => f.file));
  const gone = [...records.keys()].filter((k) => !names.has(k));
  for (const g of gone) records.delete(g);
  const todo = found.filter((f) => {
    const r = records.get(f.file);
    return !r || r.mtime !== f.mtime;
  });
  let batch: FileRecord[] = [];
  let sentAt = Date.now();
  for (const [i, f] of todo.entries()) {
    try {
      const r = await update(records.get(f.file), f);
      records.set(f.file, r);
      batch.push(r);
    } catch {
      /* removed or locked while reading: the next scan retries */
    }
    if (Date.now() - sentAt > 400) {
      parentPort?.postMessage({ type: 'records', records: batch, gone: [] });
      parentPort?.postMessage({ type: 'progress', done: i + 1, total: todo.length });
      batch = [];
      sentAt = Date.now();
    }
  }
  parentPort?.postMessage({ type: 'records', records: batch, gone });
  if (todo.length || gone.length) await save(todo.length > 20);
}

let busy = false;
let again = false;
async function rescan(): Promise<void> {
  if (busy) {
    again = true;
    return;
  }
  busy = true;
  do {
    again = false;
    await scan().catch((e: unknown) => console.error('usage scan failed', e));
  } while (again);
  busy = false;
  parentPort?.postMessage({ type: 'idle' });
}
parentPort?.on('message', () => void rescan());
