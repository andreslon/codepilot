/** What the index keeps per session file: numbers, times and short prompt excerpts. It never leaves this computer. */
import type { AiId } from '../../shared/contract';

/** output, input, cache read, cache write, replies */
export type Tokens = [number, number, number, number, number];
export interface FileRecord {
  file: string;
  ai: AiId;
  id: string;
  /** Set for subagent files: the session that started them. */
  parent: string | null;
  cwd: string | null;
  title: string | null;
  branch: string | null;
  model: string | null;
  start: number;
  end: number;
  context: number;
  cost: number | null;
  pulls: string[];
  /** Local day -> model -> tokens. */
  days: Record<string, Record<string, Tokens>>;
  tools: Record<string, Record<string, number>>;
  /** When each prompt was sent, and the start of its text. */
  prompts: [number, string][];
  /** Tool calls without a result yet. */
  open: Record<string, string>;
  /** Parser position. */
  offset: number;
  mtime: number;
  lastMessage: [string, Tokens] | null;
  total: [number, number, number] | null;
}

export const emptyRecord = (file: string, ai: AiId, id: string, parent: string | null): FileRecord => ({
  file,
  ai,
  id,
  parent,
  cwd: null,
  title: null,
  branch: null,
  model: null,
  start: 0,
  end: 0,
  context: 0,
  cost: null,
  pulls: [],
  days: {},
  tools: {},
  prompts: [],
  open: {},
  offset: 0,
  mtime: 0,
  lastMessage: null,
  total: null,
});

export function dayOf(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
