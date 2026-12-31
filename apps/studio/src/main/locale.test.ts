import { describe, expect, test } from 'bun:test';
import { utf8Locale } from './terminals';

describe('locale of terminals', () => {
  test('keeps a locale that is already UTF-8', () => {
    expect(utf8Locale({ LANG: 'es_CO.UTF-8' })).toEqual({});
    expect(utf8Locale({ LC_CTYPE: 'UTF-8' })).toEqual({});
  });
  test('gives UTF-8 when there is no locale', () => {
    if (process.platform === 'win32') return;
    expect(utf8Locale({}).LANG).toMatch(/UTF-8$/);
  });
});
