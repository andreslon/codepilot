import { expect, test } from 'bun:test';
import { cleanMessage, messagePrompt } from './git';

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
