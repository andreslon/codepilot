import { describe, expect, it, test } from 'bun:test';
import { cleanMessage, messagePrompt, pullPrompt, pullText } from './git';

test('the message loses its fence, its quotes and the lines where the AI signs', () => {
  expect(cleanMessage('```\nfix: keep the order\n```')).toBe('fix: keep the order');
  expect(cleanMessage('"feat: add a button"')).toBe('feat: add a button');
  expect(cleanMessage('feat: add a button\n\nCo-Authored-By: Claude <noreply@anthropic.com>')).toBe(
    'feat: add a button',
  );
});

test('the prompt carries the recent commits only when there are some', () => {
  expect(messagePrompt('diff', 'fix: one')).toContain('Recent commits:\nfix: one');
  expect(messagePrompt('diff', '')).not.toContain('Recent commits');
});

describe('pull request text', () => {
  it('asks to fill the template of the repository', () => {
    const p = pullPrompt({ commits: 'feat: x', diff: '+a', template: '## Why' });
    expect(p).toContain('## Why');
    expect(p).toContain('Commits:\nfeat: x');
  });
  it('splits the title from the description, and takes away a signature', () => {
    expect(pullText('# feat: add x\n\n## Why\nBecause.\n\nGenerated with Claude Code')).toEqual({
      title: 'feat: add x',
      body: '## Why\nBecause.',
    });
  });
});
