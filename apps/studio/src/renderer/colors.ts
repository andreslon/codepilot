/** Colors as text, `#rrggbb`. */
type Rgb = [number, number, number];
const rgb = (c: string): Rgb => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)) as Rgb;
const text = (c: number[]): string =>
  `#${c
    .map((v) =>
      Math.round(Math.min(255, Math.max(0, v)))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;

/** `part` of the second color over the first. */
export const mix = (a: string, b: string, part: number): string => {
  const to = rgb(b);
  return text(rgb(a).map((v, i) => v + ((to[i] ?? 0) - v) * part));
};
/** Reads `#rgb`, `#rgba`, `#rrggbb` and `#rrggbbaa`. What is transparent is painted over `under`. */
export function parseColor(value: string | undefined, under: string): string | null {
  if (!value || !/^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(value)) return null;
  const long = value.length < 6 ? `#${[...value.slice(1)].map((c) => c + c).join('')}` : value;
  const solid = long.slice(0, 7).toLowerCase();
  return long.length === 9 ? mix(under, solid, parseInt(long.slice(7), 16) / 255) : solid;
}
function light(c: string): number {
  const [r, g, b] = rgb(c).map((v) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  }) as Rgb;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrast(a: string, b: string): number {
  const [x, y] = [light(a), light(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
/** The same color, moved toward black or white only until it can be read. */
export function readable(color: string, on: string, least = 4.5): string {
  const end = light(on) > 0.18 ? '#000000' : '#ffffff';
  for (let part = 0; part < 1; part += 0.05) {
    const c = mix(color, end, part);
    if (contrast(c, on) >= least) return c;
  }
  return end;
}
