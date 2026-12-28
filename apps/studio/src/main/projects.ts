/** Folder inspection: git, GitHub name, stack and the AI files each folder already has. */
import { existsSync } from 'node:fs';
import { readdir } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import type { FolderInfo } from '../shared/contract';
import { HEAVY } from './files';
import { parseJsonc } from './jsonc';
import { isNetwork } from './paths';
import { readHead } from './read-head';
import { githubName, status } from './git';
import { scanFolder } from './kit';

const STACK: [RegExp, string][] = [
  [/^package\.json$/, 'Node'],
  [/\.(csproj|sln|slnx)$/, '.NET'],
  [/^(pyproject\.toml|requirements\.txt)$/, 'Python'],
  [/^go\.mod$/, 'Go'],
  [/^Cargo\.toml$/, 'Rust'],
  [/^(pom\.xml|build\.gradle(\.kts)?)$/, 'Java'],
  [/^pubspec\.yaml$/, 'Flutter'],
  [/^composer\.json$/, 'PHP'],
  [/^Gemfile$/, 'Ruby'],
  [/^(docker-)?compose\.ya?ml$|^Dockerfile$/, 'Docker'],
  [/\.tf$/, 'Terraform'],
];
const LIBS: [string, string][] = [
  ['next', 'Next.js'],
  ['react-native', 'React Native'],
  ['react', 'React'],
  ['vue', 'Vue'],
  ['@angular/core', 'Angular'],
  ['svelte', 'Svelte'],
  ['electron', 'Electron'],
];

const MAX_PACKAGE = 1024 * 1024;
async function stackOf(dir: string): Promise<string[]> {
  const names = await readdir(dir).catch(() => [] as string[]);
  const found = STACK.filter(([re]) => names.some((n) => re.test(n))).map(([, s]) => s);
  if (!names.includes('package.json')) return found;
  // A repository can hold a package.json of any size.
  const pkg = await readHead(join(dir, 'package.json'), MAX_PACKAGE)
    .then((t) => (t && !t.cut ? (JSON.parse(t.text) as Record<string, Record<string, string>>) : null))
    .catch(() => null);
  const deps = { ...pkg?.dependencies, ...pkg?.devDependencies };
  const lib = LIBS.find(([d]) => d in deps);
  return lib ? [...found, lib[1]] : found;
}

export async function inspect(path: string): Promise<FolderInfo> {
  const names = await readdir(path).catch(() => null);
  const info: FolderInfo = {
    path,
    name: basename(path) || path,
    exists: names !== null,
    isGit: false,
    repos: 0,
    github: null,
    branch: null,
    stack: [],
    ai: { instructions: 0, rules: 0, agents: 0, skills: 0, commands: 0 },
  };
  if (!names) return info;
  const [git, github, kit] = await Promise.all([status(path), githubName(path), scanFolder(path)]);
  Object.assign(info, { isGit: git.isGit, branch: git.branch, github });
  if (!git.isGit) info.repos = (await reposIn(path)).length;
  // Many repositories keep their code one level down: api/, web/, apps/...
  const inner = (await readdir(path, { withFileTypes: true }).catch(() => []))
    .filter((d) => d.isDirectory() && !HEAVY.has(d.name) && !d.name.startsWith('.'))
    .slice(0, 20)
    .map((d) => join(path, d.name));
  const stack = new Set<string>();
  for (const found of await Promise.all([path, ...inner].map(stackOf))) for (const s of found) stack.add(s);
  info.stack = [...stack].slice(0, 4);
  for (const k of kit) {
    if (k.type === 'instructions') info.ai.instructions++;
    else if (k.type === 'rule') info.ai.rules++;
    else if (k.type === 'agent') info.ai.agents++;
    else if (k.type === 'skill') info.ai.skills++;
    else if (k.type === 'command') info.ai.commands++;
  }
  return info;
}

/** Repositories under a folder, without entering them. */
export async function findRepos(root: string, depth = 3): Promise<string[]> {
  if (existsSync(join(root, '.git'))) return [root];
  if (depth === 0) return [];
  const items = await readdir(root, { withFileTypes: true }).catch(() => []);
  const per = await Promise.all(
    items
      .filter((d) => d.isDirectory() && !HEAVY.has(d.name) && !d.name.startsWith('.'))
      .map((d) => findRepos(join(root, d.name), depth - 1)),
  );
  return per.flat();
}

/** Repositories shown for one folder. */
const MANY = 60;
/** Where git works for a folder of a project: the folder, or the repositories it holds when it is not one. */
export async function reposIn(folder: string): Promise<string[]> {
  let at = resolve(folder);
  while (!existsSync(join(at, '.git'))) {
    if (dirname(at) === at) return (await findRepos(folder)).slice(0, MANY);
    at = dirname(at);
  }
  return [folder];
}

/** Reads a .code-workspace file. */
export function parseWorkspace(text: string, file: string): { name: string; folders: string[] } {
  const data = parseJsonc(text) as { folders?: { path?: unknown }[] };
  // Windows signs in to the server of a network path just by looking at it, so a file cannot choose one.
  const allowed = (p: string) => !isNetwork(p) || isNetwork(file);
  const folders = (data.folders ?? [])
    // Before and after: outside Windows, `resolve` turns a network path into a local one.
    .flatMap((f) => (typeof f.path === 'string' && allowed(f.path) ? [resolve(dirname(file), f.path)] : []))
    .filter(allowed);
  return { name: basename(file).replace(/\.code-workspace$/i, ''), folders };
}

/** System and personal folders where someone may have opened a terminal, but that are not projects. */
export function isProjectLike(path: string): boolean {
  const p = path.replace(/\\/g, '/').replace(/\/$/, '');
  if (/^([a-z]:)?$/i.test(p)) return false;
  if (
    /^([a-z]:\/(windows|program files( \(x86\))?|programdata)|\/(usr|etc|bin|sbin|var|tmp|system|library))(\/|$)/i.test(
      p,
    )
  )
    return false;
  return !/\/(downloads|desktop|documents|appdata|temp|tmp)$/i.test(p) && !/\/appdata\//i.test(p);
}
