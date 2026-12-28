import { expect, it } from 'bun:test';
import { unsigned } from './signature';

it('removes what an AI says about itself, and nothing else', () => {
  const said = 'Fix the loop.\n\n---\n\n🤖 Generated with [Claude Code](https://claude.com/claude-code)';
  expect(unsigned(said)).toBe('Fix the loop.');
  expect(unsigned('a\n\nCo-Authored-By: Claude Opus <noreply@anthropic.com>\nClaude-Session: x')).toBe('a');
  expect(unsigned('_Revisado por Claude_\n\nTodo bien.')).toBe('Todo bien.');
  const mine = [
    'The client of Claude is created twice.',
    'Co-Authored-By: Ana <ana@example.com>',
    'Generated with the script `build.mjs`.',
    '',
    '---',
  ].join('\n');
  expect(unsigned(mine)).toBe(mine);
});
it('takes one pass over text with many empty lines', () => {
  const start = performance.now();
  unsigned(`a\nGenerated with Claude Code${'\n'.repeat(5000)}b`);
  expect(performance.now() - start).toBeLessThan(500);
});
