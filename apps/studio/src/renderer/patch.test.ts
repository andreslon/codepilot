import { expect, it } from 'bun:test';
import type { PullFile } from '../shared/contract';
import { lost, notesFrom, parsePatch, placesOf, spot, written } from './patch';

const file = (name: string, patch: string | null): PullFile => ({
  file: name,
  status: 'modified',
  additions: 0,
  deletions: 0,
  patch,
});
const patch = '@@ -10,3 +10,3 @@ run()\n same\n-old\n+new\n end\n\\ No newline at end of file';

it('gives each line of a diff its place on GitHub', () => {
  const lines = parsePatch(patch);
  expect(lines.map((l) => l.kind)).toEqual(['hunk', '', 'd', 'a', '', 'mark']);
  expect(lines[0]?.text).toBe('run()');
  expect(lines.map(spot)).toEqual([
    null,
    { side: 'RIGHT', line: 10 },
    { side: 'LEFT', line: 11 },
    { side: 'RIGHT', line: 11 },
    { side: 'RIGHT', line: 12 },
    null,
  ]);
  expect(lines.map(placesOf)[1]).toEqual(['RIGHT:10', 'LEFT:10']);
});
it('finds the comments whose code changed, and sends only the ones with text', () => {
  const note = { side: 'RIGHT' as const, line: 11, code: '+new', body: ' why? ' };
  const notes = { 'a.ts': { 'RIGHT:11': note, 'RIGHT:12': { ...note, line: 12, code: ' end', body: ' ' } } };
  expect(lost(notes, [file('a.ts', patch)])).toEqual([]);
  expect(lost(notes, [file('a.ts', patch.replace('+new', '+newer'))]).map((x) => x.key)).toEqual([
    'RIGHT:11',
  ]);
  expect(lost(notes, [])).toHaveLength(2);
  expect(written(notes)).toEqual([{ path: 'a.ts', side: 'RIGHT', line: 11, body: 'why?' }]);
});
it('puts the review of an AI on the lines it names', () => {
  const files = [file('src/a.ts', patch), file('src/b/a.ts', patch), file('src/c.ts', patch)];
  const review = [
    '## Review',
    '',
    '**High** `src/a.ts:11`: it runs twice.',
    '',
    '- `c.ts:10-12` - no test.',
    '  Add one.',
    '- `src/c.ts:99`: outside.',
    '',
    'The error in `src/b/a.ts:12` is lost.',
    '',
    'At 10:30 all good, see x.ts:11.',
  ].join('\n');
  const { notes, count, out } = notesFrom(review, files);
  expect([count, out]).toEqual([3, 1]);
  expect(notes['src/a.ts']?.['RIGHT:11']).toEqual({
    side: 'RIGHT',
    line: 11,
    code: '+new',
    body: '**High** it runs twice.',
  });
  expect(notes['src/c.ts']?.['RIGHT:10']?.body).toBe('no test.\n  Add one.');
  expect(notes['src/b/a.ts']?.['RIGHT:12']?.body).toBe('The error in `src/b/a.ts:12` is lost.');
});
it('keeps what goes below a title that names a line', () => {
  const review = '### `src/a.ts:11`\n\nIt fails.\n\n```ts\n# no title\n\nx();\n```\n\n## End\n\nBye';
  const { notes } = notesFrom(review, [file('src/a.ts', patch)]);
  expect(notes['src/a.ts']?.['RIGHT:11']?.body).toBe('It fails.\n\n```ts\n# no title\n\nx();\n```');
});
