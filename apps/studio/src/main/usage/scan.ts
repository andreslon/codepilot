/** Finds session files and reads only what was added since the last time. */
import { open, readdir, stat } from 'node:fs/promises';
import { basename, join, sep } from 'node:path';
import type { AiId } from '../../shared/contract';
import { claudeLine, codexLine } from './parse';
import { emptyRecord, type FileRecord } from './record';

export interface Sources {
  claude: string;
  codex: string;
}
interface Found {
  file: string;
  ai: AiId;
  id: string;
  parent: string | null;
  size: number;
  mtime: number;
}
const CHUNK = 4 * 1024 * 1024;

export async function findSessions(src: Sources): Promise<Found[]> {
  const out: Found[] = [];
  for (const [ai, root] of [
    ['claude', src.claude],
    ['codex', src.codex],
  ] as const) {
    const names = await readdir(root, { recursive: true }).catch(() => [] as string[]);
    await Promise.all(
      names.map(async (n) => {
        if (!n.endsWith('.jsonl')) return;
        const parts = n.split(sep);
        // Claude: <folder>/<session>.jsonl, and <folder>/<session>/subagents/... for its subagents.
        const parent = ai === 'claude' && parts.length > 2 ? (parts[1] ?? null) : null;
        if (ai === 'claude' && parts.length > 2 && !n.includes(`${sep}subagents${sep}`)) return;
        if (ai === 'codex' && !basename(n).startsWith('rollout-')) return;
        const file = join(root, n);
        const st = await stat(file).catch(() => null);
        if (!st?.isFile()) return;
        const name = basename(n, '.jsonl');
        out.push({
          file,
          ai,
          parent,
          size: st.size,
          mtime: st.mtimeMs,
          id: ai === 'codex' ? (/[0-9a-f]{8}-[0-9a-f-]{27}$/.exec(name)?.[0] ?? name) : name,
        });
      }),
    );
  }
  return out.sort((a, b) => b.mtime - a.mtime);
}

/** Returns the updated record, or the same one when the file did not change. */
export async function update(old: FileRecord | undefined, f: Found): Promise<FileRecord> {
  if (old && old.offset === f.size && old.mtime === f.mtime) return old;
  // A shorter file was rewritten: start again.
  const r = old && f.size >= old.offset ? structuredClone(old) : emptyRecord(f.file, f.ai, f.id, f.parent);
  const parse = f.ai === 'claude' ? claudeLine : codexLine;
  const fh = await open(f.file, 'r');
  try {
    let pos = r.offset;
    let rest: Buffer[] = [];
    const buf = Buffer.allocUnsafe(CHUNK);
    for (;;) {
      const { bytesRead } = await fh.read(buf, 0, CHUNK, pos);
      if (!bytesRead) break;
      pos += bytesRead;
      let from = 0;
      for (let nl = buf.indexOf(10, from); nl !== -1 && nl < bytesRead; nl = buf.indexOf(10, from)) {
        const line = rest.length ? Buffer.concat([...rest, buf.subarray(from, nl)]) : buf.subarray(from, nl);
        r.offset += line.length + 1;
        rest = [];
        from = nl + 1;
        if (line.length > 2) parse(r, line.toString('utf8'));
      }
      if (from < bytesRead) rest.push(Buffer.from(buf.subarray(from, bytesRead)));
    }
  } finally {
    await fh.close();
  }
  r.mtime = f.mtime;
  return r;
}
