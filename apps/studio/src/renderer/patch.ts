/** Reading a diff of GitHub, and the comments that a person prepares on its lines. */
import type { PullFile } from '../shared/contract';

export type Side = 'LEFT' | 'RIGHT';
export interface PatchLine {
  /** Class of the line: added, deleted, the same, title of a part, or a remark of git. */
  kind: 'a' | 'd' | '' | 'hunk' | 'mark';
  text: string;
  /** Its number before and after the change. */
  old: number | null;
  now: number | null;
}
/** A comment that is not on GitHub yet. */
export interface Note {
  side: Side;
  line: number;
  /** The line as the person saw it. When it is not the same, the comment may be in the wrong place. */
  code: string;
  body: string;
}
/** By file, and in each file by `place`. */
export type Notes = Record<string, Record<string, Note>>;

export const place = (side: Side, line: number) => `${side}:${line}`;

export function parsePatch(patch: string): PatchLine[] {
  let old = 0;
  let now = 0;
  return patch.split('\n').map((l) => {
    const h = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@ ?(.*)/.exec(l);
    if (h) {
      old = Number(h[1]);
      now = Number(h[2]);
      return { kind: 'hunk', text: h[3] ?? '', old: null, now: null };
    }
    if (l.startsWith('\\')) return { kind: 'mark', text: l, old: null, now: null };
    if (l.startsWith('+')) return { kind: 'a', text: l, old: null, now: now++ };
    if (l.startsWith('-')) return { kind: 'd', text: l, old: old++, now: null };
    return { kind: '', text: l, old: old++, now: now++ };
  });
}
/** Where GitHub puts a comment about this line. */
export function spot(l: PatchLine): { side: Side; line: number } | null {
  if (l.now !== null) return { side: 'RIGHT', line: l.now };
  return l.old === null ? null : { side: 'LEFT', line: l.old };
}
/** A line that did not change has two places, and GitHub accepts both. */
export const placesOf = (l: PatchLine) => [
  ...(l.now === null ? [] : [place('RIGHT', l.now)]),
  ...(l.old === null ? [] : [place('LEFT', l.old)]),
];

/** Prepared comments whose line is not in the diff any more, or says something else. */
export function lost(notes: Notes, files: PullFile[]): { file: string; key: string; note: Note }[] {
  return Object.entries(notes).flatMap(([file, of]) => {
    const lines = new Map(
      parsePatch(files.find((f) => f.file === file)?.patch ?? '').flatMap((l) =>
        placesOf(l).map((p) => [p, l.text] as const),
      ),
    );
    return Object.entries(of)
      .filter(([key, note]) => lines.get(key) !== note.code)
      .map(([key, note]) => ({ file, key, note }));
  });
}
/** What goes to GitHub. The ones without text do not count. */
export const written = (notes: Notes) =>
  Object.entries(notes).flatMap(([path, of]) =>
    Object.values(of)
      .filter((n) => n.body.trim())
      .map(({ side, line, body }) => ({ path, side, line, body: body.trim() })),
  );

/** `src/a.ts:12`, `src/a.ts#L12`. */
const REF = /([\w@.()[\]\-/\\]*[\w)\]])(?::|#L)(\d+)(?:-L?\d+)?/g;
/** The problems of a review by an AI that name a line of the diff. `out` counts the ones on other lines. */
export function notesFrom(review: string, files: PullFile[]): { notes: Notes; count: number; out: number } {
  const lines = new Map(
    files.map((f) => [
      f.file,
      new Map(parsePatch(f.patch ?? '').flatMap((l) => (l.now === null ? [] : [[l.now, l.text] as const]))),
    ]),
  );
  const fileOf = (path: string) => {
    const p = path.replace(/\\/g, '/').replace(/^\.\//, '');
    const same = files.filter((f) => f.file === p || p.endsWith(`/${f.file}`) || f.file.endsWith(`/${p}`));
    return same.find((f) => f.file === p) ?? (same.length === 1 ? same[0] : undefined);
  };
  const notes: Notes = {};
  let count = 0;
  let out = 0;
  for (const block of blocks(review)) {
    const refs = [...block.matchAll(REF)].flatMap((m) => {
      const file = fileOf(m[1] ?? '')?.file;
      return file ? [{ file, line: Number(m[2]), at: m.index, end: m.index + m[0].length }] : [];
    });
    const ref = refs.find((r) => lines.get(r.file)?.has(r.line));
    if (!ref) {
      if (refs.length) out++;
      continue;
    }
    const code = lines.get(ref.file)?.get(ref.line) ?? '';
    const key = place('RIGHT', ref.line);
    const of = (notes[ref.file] ??= {});
    const body = clean(block, ref.at, ref.end);
    const had = of[key]?.body;
    of[key] = { side: 'RIGHT', line: ref.line, code, body: had ? `${had}\n\n${body}` : body };
    count++;
  }
  return { notes, count, out };
}
/** Each paragraph or item of a list. A title that names a line keeps everything below it. */
function blocks(text: string): string[] {
  const out: string[] = [];
  let now: string[] = [];
  let code = false;
  let titled = false;
  const end = () => {
    if (now.join('').trim()) out.push(now.join('\n').trim());
    now = [];
  };
  for (const l of text.split(/\r?\n/)) {
    const title = !code && /^#{1,6}\s/.test(l);
    const item = !code && /^(?:[-*+]|\d+[.)])\s/.test(l);
    const after = !code && now.at(-1)?.trim() === '' && /^\S/.test(l) && !l.startsWith('```');
    if (title || (!titled && (item || after))) end();
    if (title) titled = l.search(REF) >= 0;
    if (/^\s*```/.test(l)) code = !code;
    now.push(l);
  }
  end();
  return out;
}
/** On its line, a comment does not need to start with the name of the file. */
function clean(block: string, at: number, end: number): string {
  const before = block.slice(0, at);
  const after = block.slice(end);
  const label = /^(?:#{1,6}\s+|[-*+]\s+|\d+[.)]\s+)?(\*\*[^*]+\*\*)?[\s:·—–-]*`?$/.exec(before);
  if (!label || before.endsWith('`') !== after.startsWith('`'))
    return block.replace(/^(?:#{1,6}|[-*+]|\d+[.)])\s+/, '');
  const rest = after.replace(/^`?[\s:·—–-]*/, '');
  return [label[1], rest].filter(Boolean).join(' ') || block;
}
