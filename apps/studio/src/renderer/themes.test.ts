import { describe, expect, it } from 'bun:test';
import { contrast, parseColor } from './colors';
import { fromVsCode, OWN, ownTheme, type Theme } from './themes';

function legible({ css, code }: Theme): string[] {
  const c = (name: string) => css[name] ?? '';
  const bad: string[] = [];
  for (const text of ['ink', 'mut', 'accent', 'ok', 'bad', 'warn'])
    for (const on of ['bg', 'sf', 'sf2', 'sf3'])
      if (contrast(c(text), c(on)) < 4.5) bad.push(`${text} on ${on} ${contrast(c(text), c(on)).toFixed(2)}`);
  if (contrast(c('on-fill'), c('brand-fill')) < 4.5) bad.push('button');
  for (const [k, color] of Object.entries(code))
    if (contrast(color, c('sf')) < (k === 'comment' ? 3 : 4.5)) bad.push(k);
  return bad;
}

describe('themes', () => {
  it.each(OWN)('can be read: %s', (id) => {
    expect(legible(ownTheme(id))).toEqual([]);
  });
  it('makes a theme of VS Code one of ours, and keeps it readable', () => {
    const made = fromVsCode({
      name: 'x',
      dark: false,
      colors: { 'editor.background': '#FFF', 'editor.foreground': '#bbb', 'button.background': '#ff0' },
      rules: [
        { scopes: ['comment'], color: '#00800080' },
        { scopes: ['string', 'string.quoted'], color: '#a31515' },
        { scopes: ['entity.name.type.class'], color: 'url(x)' },
      ],
    });
    expect(made.css.sf).toBe('#ffffff');
    expect(made.code.string).toBe('#a31515');
    expect(legible(made)).toEqual([]);
    expect(Object.values({ ...made.css, ...made.code }).every((c) => /^#[0-9a-f]{6}$/.test(c))).toBe(true);
  });
  it('reads only colors', () => {
    expect(parseColor('#abc', '#000000')).toBe('#aabbcc');
    expect(parseColor('#ffffff80', '#000000')).toBe('#808080');
    expect(parseColor('red; x', '#000000')).toBeNull();
  });
});
