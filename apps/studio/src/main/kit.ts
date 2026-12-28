/** Agents, skills, rules and instruction files: finds the ones each folder has and creates new ones in place. */
import { cp, lstat, mkdir, readdir, readFile, realpath, stat, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, join, relative, sep } from 'node:path';
import type { AiId, Input, KitItem, KitType } from '../shared/contract';
import { StudioError } from './errors';
import { HEAVY } from './files';
import { isInside, linksToNetwork } from './paths';
import { readHead } from './read-head';
import { pool } from './pool';

/** The folder where a search starts. The shared one belongs to the person, who may link it to any place. */
interface Root {
  path: string;
  own: boolean;
}
type Found = Omit<KitItem, 'folder' | 'shared'>;
const MAX_DIRS = 6000;
const MAX_DEPTH = 7;
/** Instructions are written for people. A larger file is read only up to here. */
const MAX_TEXT = 512 * 1024;

/** Reads the few front matter keys we show. Not a YAML parser. */
export function frontMatter(text: string): Record<string, string> {
  const block = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)?.[1];
  const found = new Map<string, string[]>();
  let lines: string[] | null = null;
  for (const line of block?.split(/\r?\n/) ?? []) {
    const m = /^([\w-]+):\s*(.*)$/.exec(line);
    if (m) {
      lines = [/^[>|][+-]?$/.test(m[2] ?? '') ? '' : (m[2] ?? '').replace(/^(["'])(.*)\1$/, '$2')];
      found.set(m[1] as string, lines);
    } else if (/^\s+\S/.test(line)) lines?.push(line.trim());
  }
  return Object.fromEntries([...found].map(([key, all]) => [key, all.join(' ').trim()]));
}

/** Where a path really is, or null when a link takes it out of the project and of the shared folders. */
async function within(root: Root, path: string): Promise<string | null> {
  if (linksToNetwork(path)) return null;
  const real = await realpath(path).catch(() => null);
  if (!real) return null;
  if (root.own) return real;
  for (const r of [root.path, ...sharedRoots()]) {
    const home = await realpath(r).catch(() => null);
    if (home && isInside(home, real)) return real;
  }
  return null;
}
async function textOf(root: Root, path: string): Promise<string | null> {
  return (await within(root, path)) ? ((await readHead(path, MAX_TEXT))?.text ?? null) : null;
}

async function item(
  root: Root,
  path: string,
  type: KitType,
  readBy: AiId[],
  name?: string,
): Promise<Found | null> {
  const text = await textOf(root, path);
  if (text === null) return null;
  const fm = frontMatter(text);
  const toml = path.endsWith('.toml') ? /^description\s*=\s*"(.*)"/m.exec(text)?.[1] : undefined;
  return {
    path,
    type,
    name: name ?? fm.name ?? basename(path).replace(/\.(md|toml)$/, ''),
    description: fm.description ?? toml ?? '',
    relative: relative(root.path, path).split(sep).join('/'),
    readBy,
    lines: text.split('\n').length,
    issue: null,
  };
}
/** Follows links, but enters each folder once: a link to its own folder never ends. */
async function under(root: Root, top: string, ext: string): Promise<string[]> {
  const out: string[] = [];
  const seen = new Set<string>();
  const queue: [string, number][] = [[top, 0]];
  for (let n = 0; n < queue.length && n < MAX_DIRS; n++) {
    const [dir, depth] = queue[n] as [string, number];
    const real = await within(root, dir);
    if (!real || seen.has(real)) continue;
    seen.add(real);
    for (const d of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
      const full = join(dir, d.name);
      if (d.name.endsWith(ext)) out.push(full);
      else if (depth < MAX_DEPTH && (d.isDirectory() || d.isSymbolicLink())) queue.push([full, depth + 1]);
    }
  }
  return out;
}
async function skills(root: Root, dir: string, ai: AiId): Promise<(Found | null)[]> {
  const names = (await within(root, dir)) ? await readdir(dir).catch(() => [] as string[]) : [];
  return Promise.all(names.map((n) => item(root, join(dir, n, 'SKILL.md'), 'skill', [ai], n)));
}
async function claudeDir(root: Root, dir: string): Promise<(Found | null)[]> {
  const [rules, agents, commands, sk] = await Promise.all([
    under(root, join(dir, 'rules'), '.md'),
    under(root, join(dir, 'agents'), '.md'),
    under(root, join(dir, 'commands'), '.md'),
    skills(root, join(dir, 'skills'), 'claude'),
  ]);
  const rest = await Promise.all([
    ...rules.map((f) => item(root, f, 'rule', ['claude'])),
    ...agents.map((f) => item(root, f, 'agent', ['claude'])),
    ...commands.map((f) =>
      item(
        root,
        f,
        'command',
        ['claude'],
        `/${relative(join(dir, 'commands'), f).replace(/\.md$/, '').split(sep).join(':')}`,
      ),
    ),
    item(root, join(dir, 'CLAUDE.md'), 'instructions', ['claude'], 'CLAUDE.md'),
  ]);
  return [...rest, ...sk];
}

/** Claude reads AGENTS.md only when no CLAUDE.md sits next to it or above, unless that file imports it. */
function markSkipped(items: Found[], read: (path: string) => string | undefined): void {
  const claude = items.filter((i) => /(^|\/)CLAUDE(\.local)?\.md$/.test(i.relative));
  for (const a of items) {
    if (basename(a.path) !== 'AGENTS.md') continue;
    const dir = dirname(a.relative);
    const above = claude.filter((c) => {
      const d = dirname(c.relative).replace(/(^|\/)\.claude$/, '') || '.';
      return d === '.' || dir === d || dir.startsWith(`${d}/`);
    });
    if (!above.length) a.readBy = ['claude', ...a.readBy];
    else if (above.some((c) => /(^|\s)@(\.\/)?AGENTS\.md\b/.test(read(c.path) ?? '')))
      a.readBy = ['claude', ...a.readBy];
    else a.issue = 'skipped';
  }
}

const cache = new Map<string, { at: number; items: Promise<Found[]> }>();
export function scanFolder(root: string, fresh = false): Promise<Found[]> {
  const hit = cache.get(root);
  if (hit && !fresh && Date.now() - hit.at < 30_000) return hit.items;
  const items = scan(root);
  cache.set(root, { at: Date.now(), items });
  return items;
}
const forget = (): void => cache.clear();

async function scan(folder: string): Promise<Found[]> {
  const root: Root = { path: folder, own: false };
  const jobs: Promise<(Found | null) | (Found | null)[]>[] = [];
  const queue: [string, number][] = [[folder, 0]];
  for (let n = 0; queue.length && n < MAX_DIRS; n++) {
    const [dir, depth] = queue.shift() as [string, number];
    for (const d of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
      const full = join(dir, d.name);
      if (d.isDirectory()) {
        if (d.name === '.claude') jobs.push(claudeDir(root, full));
        else if (d.name === '.agents') jobs.push(skills(root, join(full, 'skills'), 'codex'));
        else if (d.name === '.codex')
          jobs.push(
            under(root, join(full, 'agents'), '.toml').then((f) =>
              Promise.all(f.map((x) => item(root, x, 'agent', ['codex']))),
            ),
          );
        else if (d.name === '.github')
          jobs.push(
            item(
              root,
              join(full, 'copilot-instructions.md'),
              'instructions',
              ['copilot'],
              'copilot-instructions.md',
            ),
          );
        else if (depth < MAX_DEPTH && !HEAVY.has(d.name) && !d.name.startsWith('.'))
          queue.push([full, depth + 1]);
      } else if (/^CLAUDE(\.local)?\.md$/.test(d.name))
        jobs.push(item(root, full, 'instructions', ['claude'], d.name));
      else if (d.name === 'AGENTS.md')
        jobs.push(item(root, full, 'instructions', ['codex', 'copilot', 'opencode'], d.name));
      else if (d.name === 'GEMINI.md') jobs.push(item(root, full, 'instructions', ['gemini'], d.name));
      else if (d.name === '.mcp.json') jobs.push(mcp(root, full));
    }
  }
  const items = (await Promise.all(jobs)).flat().filter((x): x is Found => x !== null);
  const texts = new Map(
    await Promise.all(
      items
        .filter((i) => /CLAUDE(\.local)?\.md$/.test(i.path))
        .map(async (i) => [i.path, (await textOf(root, i.path)) ?? ''] as const),
    ),
  );
  markSkipped(items, (p) => texts.get(p));
  // The Claude copy of an item goes first, so it is the one shown when several AIs share it.
  const other = (i: Found) => Number(/(^|\/)\.(agents|codex)\//.test(i.relative));
  return items.sort((a, b) => other(a) - other(b));
}
async function mcp(root: Root, path: string): Promise<Found[]> {
  try {
    const d = JSON.parse((await textOf(root, path)) ?? '') as { mcpServers?: Record<string, unknown> };
    // Only names: server definitions can hold secrets.
    return Object.keys(d.mcpServers ?? {}).map((name) => ({
      path,
      type: 'mcp',
      name,
      description: '',
      relative: relative(root.path, path).split(sep).join('/'),
      readBy: ['claude'],
      lines: 0,
      issue: null,
    }));
  } catch {
    return [];
  }
}

export const sharedRoots = (home = homedir()): string[] => [
  ...['CLAUDE.md', 'rules', 'agents', 'skills', 'commands'].map((n) => join(home, '.claude', n)),
  join(home, '.codex', 'AGENTS.md'),
  join(home, '.codex', 'agents'),
  join(home, '.agents', 'skills'),
];
export async function scanShared(home = homedir()): Promise<Found[]> {
  const root: Root = { path: home, own: true };
  const parts = await Promise.all([
    claudeDir(root, join(home, '.claude')),
    skills(root, join(home, '.agents', 'skills'), 'codex'),
    item(root, join(home, '.codex', 'AGENTS.md'), 'instructions', ['codex'], 'AGENTS.md'),
    under(root, join(home, '.codex', 'agents'), '.toml').then((f) =>
      Promise.all(f.map((x) => item(root, x, 'agent', ['codex']))),
    ),
  ]);
  return parts.flat().filter((x): x is Found => x !== null);
}

/** Items of a project plus the shared ones. The same skill for two AIs in one folder is shown once. */
export async function listKit(
  folders: string[],
  others: string[],
  home = homedir(),
  fresh = false,
): Promise<KitItem[]> {
  const [shared, own, rest] = await Promise.all([
    scanShared(home),
    Promise.all(folders.map(async (f) => ({ f, items: await scanFolder(f, fresh) }))),
    // Only the skills at the root: reading hundreds of projects whole takes too long.
    pool(others, (f) =>
      Promise.all(
        (['claude', 'codex'] as const).map((ai) => skills({ path: f, own: false }, skillHome(f, ai), ai)),
      ),
    ),
  ]);
  const out = new Map<string, KitItem>();
  const add = (i: Found, folder: string | null) => {
    const key = i.type === 'skill' || i.type === 'agent' ? `${folder}|${i.type}|${i.name}` : i.path + i.name;
    const had = out.get(key);
    if (had) had.readBy = [...new Set([...had.readBy, ...i.readBy])];
    else out.set(key, { ...i, readBy: [...i.readBy], folder, shared: folder === null });
  };
  for (const i of shared) add(i, null);
  for (const { f, items } of own) for (const i of items) add(i, f);
  const sharedNames = new Set(shared.filter((i) => i.type === 'skill').map((i) => i.name));
  const elsewhere = new Set(
    rest
      .flat(2)
      .filter((i) => i !== null)
      .map((i) => i.name),
  );
  const list = [...out.values()];
  for (const i of list)
    if (
      i.type === 'skill' &&
      !i.shared &&
      !sharedNames.has(i.name) &&
      (elsewhere.has(i.name) || list.some((x) => x !== i && x.type === 'skill' && x.name === i.name))
    )
      i.issue ??= 'duplicate';
  return list;
}

const yaml = (s: string) => JSON.stringify(s.replace(/\s+/g, ' ').trim());
/** The files a new item needs, one per AI format. */
export function plan(
  o: Pick<Input<'kit.create'>, 'type' | 'folder' | 'name' | 'description' | 'body' | 'ais'>,
  home = homedir(),
): { path: string; text: string }[] {
  const base = o.folder ?? home;
  const body = `${o.body.trim()}\n`;
  const claude = o.ais.includes('claude');
  const codex = o.ais.includes('codex');
  const out: { path: string; text: string }[] = [];
  if (o.type === 'instructions') {
    const agents = o.folder ? join(base, 'AGENTS.md') : join(home, '.codex', 'AGENTS.md');
    const own = o.folder ? join(base, 'CLAUDE.md') : join(home, '.claude', 'CLAUDE.md');
    if (codex) out.push({ path: agents, text: body });
    // In a project both files share one text, so they never drift apart.
    if (claude) out.push({ path: own, text: codex && o.folder ? '@AGENTS.md\n' : body });
    return out;
  }
  if (o.type === 'rule') return [{ path: join(base, '.claude', 'rules', `${o.name}.md`), text: body }];
  const head = `---\nname: ${o.name}\ndescription: ${yaml(o.description)}\n---\n\n`;
  if (o.type === 'skill') {
    if (claude) out.push({ path: join(base, '.claude', 'skills', o.name, 'SKILL.md'), text: head + body });
    if (codex) out.push({ path: join(base, '.agents', 'skills', o.name, 'SKILL.md'), text: head + body });
    return out;
  }
  if (claude) out.push({ path: join(base, '.claude', 'agents', `${o.name}.md`), text: head + body });
  if (codex)
    out.push({
      path: join(base, '.codex', 'agents', `${o.name}.toml`),
      text: `name = ${JSON.stringify(o.name)}\ndescription = ${yaml(o.description)}\ndeveloper_instructions = ${JSON.stringify(body)}\n`,
    });
  return out;
}
export async function createKit(o: Input<'kit.create'>, home = homedir()): Promise<string[]> {
  const files = plan(o, home);
  for (const f of files) if (await exists(f.path)) throw new StudioError('exists', f.path);
  for (const f of files) {
    await mkdir(dirname(f.path), { recursive: true });
    await writeFile(f.path, f.text, { flag: 'wx' });
  }
  forget();
  return files.map((f) => f.path);
}

/** A link could bring files from outside into what is copied. */
const notLink = async (path: string) => !(await lstat(path)).isSymbolicLink();
/** Copies an item to the shared folder. The project keeps its own file: removing it is the person's call. */
export async function shareKit(path: string, home = homedir()): Promise<string> {
  const m = /[\\/](\.claude|\.agents|\.codex)[\\/](skills|agents|rules|commands)[\\/](.+)$/.exec(path);
  if (!m) throw new StudioError('failed', path);
  const [, tool = '', kind = '', rest = ''] = m;
  const target = join(home, tool, kind, rest);
  const [from, to] = kind === 'skills' ? [dirname(path), dirname(target)] : [path, target];
  if (await exists(to)) throw new StudioError('exists', to);
  await cp(from, to, { recursive: true, errorOnExist: true, force: false, filter: notLink });
  forget();
  return target;
}
/** Makes Claude read AGENTS.md too, by importing it from the CLAUDE.md of the same folder. */
export async function importAgents(path: string): Promise<string> {
  const text = await readFile(path, 'utf8').catch(() => '');
  if (!/(^|\s)@(\.\/)?AGENTS\.md\b/.test(text))
    await writeFile(path, `@AGENTS.md\n${text ? `\n${text}` : ''}`);
  forget();
  return path;
}

const exists = (path: string): Promise<boolean> =>
  stat(path).then(
    () => true,
    () => false,
  );
/** What to delete for an item: a skill is a folder, and the copies for other AIs go with it. */
export async function partsOf(path: string): Promise<string[]> {
  const m = /^(.+)[\\/]\.(?:claude|agents|codex)[\\/](skills|agents|rules|commands)[\\/](.+)$/.exec(path);
  if (!m) {
    // Any other file, such as the one with the MCP servers, holds more than the item.
    if (!/^(CLAUDE(\.local)?|AGENTS|GEMINI|copilot-instructions)\.md$/.test(basename(path)))
      throw new StudioError('failed', path);
    return [path];
  }
  const [, base = '', kind = '', rest = ''] = m;
  let all = [path];
  if (kind === 'skills') {
    const name = rest.split(/[\\/]/)[0] ?? '';
    all = ['.claude', '.agents'].map((tool) => join(base, tool, 'skills', name));
  } else if (kind === 'agents') {
    const name = rest.replace(/\.(md|toml)$/, '');
    all = [join(base, '.claude', 'agents', `${name}.md`), join(base, '.codex', 'agents', `${name}.toml`)];
  }
  const there = await Promise.all(all.map(exists));
  return all.filter((_, i) => there[i]);
}
export async function removeKit(parts: string[], trash: (path: string) => Promise<void>): Promise<void> {
  for (const p of parts) await trash(p);
  forget();
}

/** Skills in a folder: the folder itself, or the ones inside. */
export async function findSkills(root: string, depth = 4): Promise<string[]> {
  if (await exists(join(root, 'SKILL.md'))) return [root];
  if (depth === 0) return [];
  const items = await readdir(root, { withFileTypes: true }).catch(() => []);
  const dirs = items.filter((d) => d.isDirectory() && !HEAVY.has(d.name) && d.name !== '.git');
  return (await pool(dirs, (d) => findSkills(join(root, d.name), depth - 1))).flat();
}
export const skillHome = (folder: string | null, ai: 'claude' | 'codex', home = homedir()): string =>
  join(folder ?? home, ai === 'codex' ? '.agents' : '.claude', 'skills');
/** Copies skills into a project, or into the shared folder. It never writes over one that is there. */
export async function addSkills(from: string[], to: string): Promise<string[]> {
  const targets = from.map((f) => join(to, basename(f)));
  for (const t of targets) if (await exists(t)) throw new StudioError('exists', t);
  await mkdir(to, { recursive: true });
  for (const [i, f] of from.entries())
    await cp(f, targets[i] as string, {
      recursive: true,
      errorOnExist: true,
      force: false,
      filter: notLink,
    });
  forget();
  return targets.map((t) => join(t, 'SKILL.md'));
}
