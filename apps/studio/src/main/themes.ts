/** Color themes of the VS Code that the person already has. They are only read, never copied into the app. */
import { existsSync } from 'node:fs';
import { readdir, readFile, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, extname, join, resolve } from 'node:path';
import { z } from 'zod';
import type { ThemeInfo, VsTheme } from '../shared/contract';
import { StudioError } from './errors';
import { parseJsonc } from './jsonc';
import { assertInside } from './paths';
import { pool } from './pool';

const MAX_SIZE = 3_000_000;
const PackageSchema = z.object({
  name: z.string(),
  publisher: z.string().catch(''),
  displayName: z.string().optional().catch(undefined),
  contributes: z.object({
    themes: z.array(
      z.object({
        id: z.string().optional(),
        label: z.string().optional(),
        uiTheme: z.string().catch('vs-dark'),
        path: z.string(),
      }),
    ),
  }),
});
const FileSchema = z.object({
  include: z.string().optional(),
  colors: z.record(z.string(), z.unknown()).catch({}),
  tokenColors: z.array(z.unknown()).catch([]),
});
const RuleSchema = z.object({
  scope: z.union([z.string(), z.array(z.string())]),
  settings: z.object({ foreground: z.string() }),
});

/** Where VS Code keeps the themes that come with it and the ones that the person installed. */
export async function themeRoots(home = homedir()): Promise<string[]> {
  const own = ['.vscode', '.vscode-insiders', '.cursor'].map((d) => join(home, d, 'extensions'));
  const apps = [
    process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'Programs'),
    process.env.ProgramFiles,
  ]
    .filter((d): d is string => Boolean(d))
    .map((d) => join(d, 'Microsoft VS Code'));
  // New versions of VS Code for Windows live in a folder with the name of their commit.
  const versions = await Promise.all(
    apps.map(async (d) => [d, ...(await readdir(d).catch(() => [])).map((n) => join(d, n))]),
  );
  return [
    ...versions.flat().map((d) => join(d, 'resources', 'app', 'extensions')),
    '/Applications/Visual Studio Code.app/Contents/Resources/app/extensions',
    '/usr/share/code/resources/app/extensions',
    '/snap/code/current/usr/share/code/resources/app/extensions',
    ...own,
  ].filter((d) => existsSync(d));
}

interface Found extends ThemeInfo {
  folder: string;
  file: string;
}
async function readJson(file: string): Promise<unknown> {
  if ((await stat(file)).size > MAX_SIZE) throw new StudioError('failed', file);
  return parseJsonc(await readFile(file, 'utf8'));
}
/** Extensions translate their names in another file: `%name%`. */
async function translate(folder: string, texts: string[]): Promise<(text: string) => string> {
  if (!texts.some((t) => t.startsWith('%'))) return (t) => t;
  const words = (await readJson(join(folder, 'package.nls.json')).catch(() => ({}))) as Record<
    string,
    unknown
  >;
  return (t) => {
    const word = t.startsWith('%') ? words[t.slice(1, -1)] : t;
    return typeof word === 'string' ? word : t.replace(/%/g, '');
  };
}
async function scan(folder: string): Promise<Found[]> {
  const parsed = PackageSchema.safeParse(await readJson(join(folder, 'package.json')).catch(() => null));
  if (!parsed.success) return [];
  const { name, publisher, displayName, contributes } = parsed.data;
  const themes = contributes.themes.filter((t) => ['.json', '.jsonc'].includes(extname(t.path)));
  const say = await translate(folder, [displayName ?? '', ...themes.map((t) => t.label ?? '')]);
  return themes.map((t) => ({
    id: `vscode:${publisher}.${name}/${t.id ?? t.label ?? t.path}`,
    name: say(t.label ?? t.id ?? name),
    from: say(displayName ?? name),
    dark: !['vs', 'hc-light'].includes(t.uiTheme),
    folder,
    file: resolve(folder, t.path),
  }));
}
async function all(roots?: string[]): Promise<Map<string, Found>> {
  const lists = await Promise.all(
    (roots ?? (await themeRoots())).map(async (root) =>
      (await readdir(root).catch(() => [])).map((name) => join(root, name)),
    ),
  );
  const found = (await pool(lists.flat(), scan)).flat();
  // The same extension can be there in several versions: the last one wins.
  return new Map(found.map((t) => [t.id, t]));
}

export async function listThemes(roots?: string[]): Promise<ThemeInfo[]> {
  return [...(await all(roots)).values()]
    .map(({ id, name, from, dark }) => ({ id, name, from, dark }))
    .sort((a, b) => a.name.localeCompare(b.name));
}
export async function readTheme(id: string, roots?: string[]): Promise<VsTheme> {
  const theme = (await all(roots)).get(id);
  if (!theme) throw new StudioError('notFound', id);
  const colors: Record<string, string> = {};
  const rules: VsTheme['rules'] = [];
  const add = async (file: string, deep: number): Promise<void> => {
    // An extension only reads its own files.
    assertInside([theme.folder], file);
    const data = FileSchema.parse(await readJson(file));
    if (data.include && deep < 5) await add(resolve(dirname(file), data.include), deep + 1);
    for (const [key, value] of Object.entries(data.colors))
      if (typeof value === 'string') colors[key] = value;
    for (const raw of data.tokenColors) {
      const rule = RuleSchema.safeParse(raw);
      if (!rule.success) continue;
      const scopes = [rule.data.scope].flat().flatMap((s) => s.split(','));
      rules.push({ scopes: scopes.map((s) => s.trim()), color: rule.data.settings.foreground });
    }
  };
  await add(theme.file, 0);
  return { name: theme.name, dark: theme.dark, colors, rules };
}
