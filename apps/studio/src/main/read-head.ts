/** Reads the start of a file that others wrote. */
import { constants } from 'node:fs';
import { open } from 'node:fs/promises';

/** Null when it is not a normal file: a device never ends, and a pipe waits forever. */
export async function readHead(path: string, max: number): Promise<{ text: string; cut: boolean } | null> {
  // Opening a pipe also waits, unless it is asked not to. Windows does not have the flag.
  const file = await open(path, constants.O_RDONLY | (constants.O_NONBLOCK ?? 0)).catch(() => null);
  if (!file) return null;
  try {
    const st = await file.stat();
    if (!st.isFile()) return null;
    const buf = Buffer.alloc(Math.min(st.size, max));
    const { bytesRead } = await file.read(buf, 0, buf.length, 0);
    return { text: buf.toString('utf8', 0, bytesRead), cut: st.size > max };
  } catch {
    return null;
  } finally {
    await file.close();
  }
}
