/** How the center is divided: groups of tabs side by side or one above the other. Each tab lives in one group. */
export interface Group {
  id: string;
  tabs: string[];
  /** The tab on screen. */
  on: string | null;
}
export interface Split {
  id: string;
  /** x puts the parts side by side; y, one above the other. */
  dir: 'x' | 'y';
  parts: Area[];
  /** Share of each part. Only the proportion matters. */
  sizes: number[];
}
export type Area = Group | Split;
export interface Grid {
  root: Area;
  /** The group the person is using: new tabs open there. */
  focus: string;
}
export type Zone = 'center' | 'left' | 'right' | 'top' | 'bottom';

export const isSplit = (a: Area): a is Split => 'parts' in a;
export const groups = (a: Area): Group[] => (isSplit(a) ? a.parts.flatMap(groups) : [a]);
export const groupOf = (g: Grid | undefined, key: string | null): Group | undefined =>
  g && groups(g.root).find((x) => key !== null && x.tabs.includes(key));

const newId = (): string => Math.random().toString(36).slice(2, 10);
const each = (a: Area, change: (g: Group) => Area): Area =>
  isSplit(a) ? { ...a, parts: a.parts.map((p) => each(p, change)) } : change(a);

/** Drops empty groups, and the splits that end up with a single part or inside another of the same direction. */
function tidy(a: Area): Area | null {
  if (!isSplit(a)) return a.tabs.length ? a : null;
  const parts: Area[] = [];
  const sizes: number[] = [];
  a.parts.forEach((p, i) => {
    const t = tidy(p);
    if (!t) return;
    const size = a.sizes[i] ?? 1;
    if (isSplit(t) && t.dir === a.dir) {
      const all = t.sizes.reduce((x, y) => x + y, 0);
      parts.push(...t.parts);
      sizes.push(...t.sizes.map((s) => (s / all) * size));
    } else {
      parts.push(t);
      sizes.push(size);
    }
  });
  return parts.length > 1 ? { ...a, parts, sizes } : (parts[0] ?? null);
}

/** Makes the groups match the open tabs: closed ones leave, new ones go to the group in use. */
export function sync(grid: Grid | undefined, keys: string[], active: string | null): Grid {
  const start: Grid = grid ?? { root: { id: newId(), tabs: [], on: null }, focus: '' };
  const seen = new Set<string>();
  let root = each(start.root, (g) => {
    const tabs = g.tabs.filter((k) => keys.includes(k) && !seen.has(k) && seen.add(k));
    return { ...g, tabs };
  });
  const fresh = keys.filter((k) => !seen.has(k));
  const all = groups(root);
  const home = all.find((g) => g.id === start.focus) ?? all[0];
  if (fresh.length)
    root = each(root, (g) => {
      if (g.id !== home?.id) return g;
      const at = g.on && g.tabs.includes(g.on) ? g.tabs.indexOf(g.on) + 1 : g.tabs.length;
      return { ...g, tabs: [...g.tabs.slice(0, at), ...fresh, ...g.tabs.slice(at)] };
    });
  root = tidy(root) ?? { id: home?.id ?? newId(), tabs: [], on: null };
  root = each(root, (g) => ({
    ...g,
    on: [active, g.on].find((k) => k && g.tabs.includes(k)) ?? g.tabs[0] ?? null,
  }));
  const now = groups(root);
  const focus = (now.find((g) => active !== null && g.tabs.includes(active)) ??
    now.find((g) => g.id === start.focus) ??
    now[0]) as Group;
  return { root, focus: focus.id };
}

/** Puts a tab in a group, at a position, or on one side of it as a new group. */
export function place(grid: Grid, key: string, target: string, zone: Zone, index?: number): Grid {
  const to = groups(grid.root).find((g) => g.id === target);
  if (!to) return grid;
  // Dividing a group that only has this tab would leave it as it was.
  if (zone !== 'center' && to.tabs.length === 1 && to.tabs[0] === key) return grid;
  const old = to.tabs.indexOf(key);
  const place = index ?? to.tabs.length;
  // Taking it out first moves the ones after it.
  const at = old >= 0 && old < place ? place - 1 : place;
  const made: Group = { id: newId(), tabs: [key], on: key };
  const without = each(grid.root, (g) => {
    const i = g.tabs.indexOf(key);
    if (i < 0) return g;
    const tabs = g.tabs.filter((k) => k !== key);
    return { ...g, tabs, on: g.on === key ? (tabs[Math.min(i, tabs.length - 1)] ?? null) : g.on };
  });
  const placed = each(without, (g) => {
    if (g.id !== target) return g;
    if (zone === 'center') return { ...g, tabs: [...g.tabs.slice(0, at), key, ...g.tabs.slice(at)], on: key };
    const first = zone === 'left' || zone === 'top';
    return {
      id: newId(),
      dir: zone === 'left' || zone === 'right' ? 'x' : 'y',
      parts: first ? [made, g] : [g, made],
      sizes: [1, 1],
    };
  });
  return { root: tidy(placed) ?? placed, focus: zone === 'center' ? target : made.id };
}

/** Changes the line after part `index`. `share` is what the first of the two keeps, from 0 to 1. */
export function resize(grid: Grid, split: string, index: number, share: number): Grid {
  const walk = (a: Area): Area => {
    if (!isSplit(a)) return a;
    if (a.id !== split) return { ...a, parts: a.parts.map(walk) };
    const both = (a.sizes[index] ?? 1) + (a.sizes[index + 1] ?? 1);
    return {
      ...a,
      sizes: a.sizes.with(index, both * share).with(index + 1, both * (1 - share)),
    };
  };
  return { ...grid, root: walk(grid.root) };
}
export const renamed = (grid: Grid, names: ReadonlyMap<string, string>): Grid => {
  const of = (k: string) => names.get(k) ?? k;
  return { ...grid, root: each(grid.root, (g) => ({ ...g, tabs: g.tabs.map(of), on: g.on && of(g.on) })) };
};

/** Smallest group that still can be divided, in pixels. */
const ROOM = { x: 340, y: 240 };
/** Where a drop lands: near an edge divides, and the rest joins the group. */
export function zoneAt(x: number, y: number, width: number, height: number): Zone {
  const sides: [Zone, number][] = [];
  if (width >= ROOM.x) sides.push(['left', x / width], ['right', 1 - x / width]);
  if (height >= ROOM.y) sides.push(['top', y / height], ['bottom', 1 - y / height]);
  const near = sides.sort((a, b) => a[1] - b[1])[0];
  return near && near[1] < 0.28 ? near[0] : 'center';
}
