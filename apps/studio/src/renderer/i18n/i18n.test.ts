import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'bun:test';
import en from './en.json';
import es from './es.json';

const flat = (o: object, at = ''): [string, string][] =>
  Object.entries(o).flatMap(([k, v]) =>
    typeof v === 'string' ? [[at + k, v] as [string, string]] : flat(v as object, `${at}${k}.`),
  );
const E = new Map(flat(en));
const S = new Map(flat(es));

describe('translations', () => {
  it('has the same keys and variables in both languages', () => {
    expect([...S.keys()].sort()).toEqual([...E.keys()].sort());
    const vars = (s = '') => (s.match(/{{\w+}}/g) ?? []).sort();
    for (const [k, v] of E) expect(vars(S.get(k)), k).toEqual(vars(v));
  });
  it('defines every key the interface uses, and uses no emoji', () => {
    const root = join(__dirname, '..');
    const code = readdirSync(root, { recursive: true, encoding: 'utf8' })
      .filter((f) => /\.tsx?$/.test(f) && !f.includes('.test.'))
      .map((f) => readFileSync(join(root, f), 'utf8'));
    const used = new Set(
      code.flatMap((c) => [...c.matchAll(/\bt\(\s*'([\w.]+)'/g)].map((m) => m[1] as string)),
    );
    const missing = [...used].filter((k) => !E.has(k) && !E.has(`${k}_other`));
    expect(missing).toEqual([]);
    expect(
      [...E.values(), ...S.values(), ...code].filter((v) => /\p{Extended_Pictographic}/u.test(v)),
    ).toEqual([]);
  });
});
