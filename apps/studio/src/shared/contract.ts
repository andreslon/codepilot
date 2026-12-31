/** The contract between the interface and the main process. Every input is validated here before it runs. */
import { z } from 'zod';

const path = z.string().min(1).max(4096);
const id = z.string().min(1).max(200);
const ref = z
  .string()
  .min(1)
  .max(250)
  .regex(/^[^\s-][^\s]*$/, 'invalid ref');

export const AI_IDS = ['claude', 'codex', 'gemini', 'copilot', 'opencode'] as const;
export const AiIdSchema = z.enum(AI_IDS);
export type AiId = z.infer<typeof AiIdSchema>;

export const ProjectSchema = z.object({
  id,
  name: z.string().trim().min(1).max(80),
  /** The first folder is the main one: sessions start there. */
  folders: z.array(path).min(1).max(30),
  ai: AiIdSchema.nullish(),
  /** Prompts the person starts often in this space, such as "fix the lint". */
  tasks: z
    .array(z.object({ name: z.string().trim().min(1).max(60), prompt: z.string().trim().min(1).max(10_000) }))
    .max(30)
    .optional(),
  /** The most output tokens the person wants to spend here in a day or in the last 7 days. */
  budget: z
    .object({ tokens: z.number().int().min(1000).max(10_000_000_000), per: z.enum(['day', 'week']) })
    .nullish(),
  /** Out of the bar on the left, still in the lists. */
  hidden: z.boolean().optional(),
});
export type Project = z.infer<typeof ProjectSchema>;
export type Task = NonNullable<Project['tasks']>[number];
export type Budget = NonNullable<Project['budget']>;

const hex = z.string().regex(/^#[0-9a-f]{6}$/);
export const SettingsSchema = z.object({
  language: z.enum(['auto', 'en', 'es']),
  ai: AiIdSchema.nullable(),
  fontSize: z.number().int().min(10).max(24),
  notify: z.boolean(),
  welcomed: z.boolean(),
  /** Took the tour, or said no to it. */
  toured: z.boolean(),
  /** Long lines continue below instead of going out of sight. */
  wrap: z.boolean(),
  /** Lets an AI name itself in commits, pull requests and comments. */
  sign: z.boolean(),
  /** Id of a theme, or `auto` to follow the system. */
  theme: z.string().min(1).max(300),
  /** Colors of the window before the interface is ready, and of its buttons. */
  look: z.object({ background: hex, symbol: hex }).nullable(),
  /** auto installs when the app closes, ask lets the person choose, off never looks. */
  updates: z.enum(['auto', 'ask', 'off']),
});
export type Settings = z.infer<typeof SettingsSchema>;

/** Where the next version is. */
export interface UpdateState {
  phase: 'idle' | 'checking' | 'latest' | 'downloading' | 'ready' | 'available' | 'error';
  /** The new version, when there is one. */
  version: string | null;
  /** Of the download, from 0 to 100. */
  percent: number;
  /** The app cannot replace itself here, so the person downloads the installer. */
  manual: boolean;
  /** What the person downloads, or the page of the release. */
  url: string | null;
  /** It installs when the app closes. */
  onQuit: boolean;
  /** The person said later: nothing is shown until the next check. */
  later: boolean;
}

/** A theme of VS Code found in this computer. */
export interface ThemeInfo {
  id: string;
  name: string;
  /** The extension it comes from. */
  from: string;
  dark: boolean;
}
export interface VsTheme {
  name: string;
  dark: boolean;
  colors: Record<string, string>;
  rules: { scopes: string[]; color: string }[];
}

export const KIT_TYPES = ['instructions', 'rule', 'agent', 'skill', 'command', 'mcp'] as const;
export type KitType = (typeof KIT_TYPES)[number];

const none = z.undefined();
const repo = z.object({ path });
const files = z.object({ path, files: z.array(path).min(1).max(5000) });
const sha = z.string().regex(/^[0-9a-f]{40,64}$/);
/** owner/name. A name of only dots would lead the token to another address of the API. */
const pr = z.object({
  repo: z.string().regex(/^(?!\.+\/)[\w.-]+\/(?!\.+$)[\w.-]+$/),
  number: z.number().int().positive(),
});

export const INPUTS = {
  'app.info': none,
  'app.openExternal': z.object({
    url: z
      .string()
      .url()
      .regex(/^https?:/),
  }),
  'app.reveal': z.object({ path }),
  'app.log': z.object({ level: z.enum(['info', 'warn', 'error']), text: z.string().max(2000) }),
  'app.showLog': none,
  /** Keeps the screen on, so the computer does not lock while the AI works. */
  'app.awake': z.object({ on: z.boolean() }),
  'app.copy': z.object({ text: z.string().max(1_000_000) }),
  'app.paste': none,
  'update.state': none,
  /** Looks now, also when updates are off. */
  'update.check': none,
  'update.install': z.object({ when: z.enum(['now', 'quit', 'later']) }),
  'settings.get': none,
  'settings.set': SettingsSchema.partial(),
  'themes.list': none,
  'themes.read': z.object({ id: z.string().min(1).max(300) }),
  'projects.list': none,
  'projects.save': ProjectSchema.partial({ id: true }),
  'projects.remove': z.object({ id }),
  /** The order of the spaces in the bar, as the person drags them. */
  'projects.order': z.object({ ids: z.array(id).max(1000) }),
  'projects.hide': z.object({ id, hidden: z.boolean() }),
  'projects.importWorkspace': z.object({ file: path.regex(/\.code-workspace$/i) }),
  /** Only addresses that git reaches by https or ssh: others can run programs. */
  'projects.clone': z.object({
    url: z
      .string()
      .trim()
      .max(500)
      .regex(/^(https:\/\/|ssh:\/\/|git@)[^\s-][^\s]*$/),
    parent: path,
  }),
  /** Stops the clone that runs, and removes what it had written. */
  'projects.cloneCancel': none,
  /** The repositories of a project, also the ones inside its folders. */
  'projects.repos': z.object({ id }),
  'projects.inspect': z.object({ paths: z.array(path).max(100) }),
  'projects.suggest': none,
  /** Reports changes in the folders of a project from now on. */
  'projects.watch': z.object({ id }),
  /** Opens the dialog of the system to choose folders, or a file with this extension. */
  'fs.pick': z.object({
    title: z.string().max(200),
    /** Text of the button, when it does more than choosing. */
    yes: z.string().max(80).optional(),
    many: z.boolean().optional(),
    extension: z.enum(['code-workspace']).optional(),
  }),
  'fs.list': z.object({ path }),
  'fs.read': z.object({ path }),
  'fs.write': z.object({ path, text: z.string().max(20_000_000), mtime: z.number().nullish() }),
  'fs.create': z.object({ path, kind: z.enum(['file', 'dir']) }),
  'fs.rename': z.object({ from: path, to: path }),
  'fs.trash': z.object({ path }),
  /** A pasted image becomes a file, so an AI can read it. Base64, up to 10 MB. */
  'fs.paste': z.object({
    type: z.enum(['image/png', 'image/jpeg', 'image/gif', 'image/webp']),
    data: z
      .string()
      .max(14_000_000)
      .regex(/^[A-Za-z0-9+/]*={0,2}$/),
  }),
  'fs.files': z.object({ roots: z.array(path).max(30) }),
  'fs.search': z.object({
    roots: z.array(path).max(30),
    query: z.string().min(1).max(500),
    regex: z.boolean(),
    matchCase: z.boolean(),
  }),
  /** Only in these files, line by line, the same way `fs.search` finds. */
  'fs.replace': z.object({
    files: z.array(path).min(1).max(1000),
    query: z.string().min(1).max(500),
    regex: z.boolean(),
    matchCase: z.boolean(),
    replacement: z.string().max(5000),
  }),
  'git.status': repo,
  'git.stashes': repo,
  'git.stash': z.object({ path, message: z.string().trim().max(500) }),
  'git.unstash': z.object({ path, sha }),
  'git.ignored': z.object({ path, files: z.array(path).min(1).max(5000) }),
  'git.diff': z.object({ path, file: path, staged: z.boolean().optional(), sha: ref.optional() }),
  'git.stage': files,
  'git.unstage': files,
  'git.discard': files,
  'git.commit': z.object({ path, message: z.string().trim().min(1).max(10_000) }),
  'git.message': z.object({ path, ai: AiIdSchema }),
  'git.pullText': z.object({ path, base: ref, ai: AiIdSchema }),
  'git.log': z.object({ path, limit: z.number().int().min(1).max(1000), all: z.boolean().optional() }),
  'git.commitFiles': z.object({ path, sha: ref }),
  'git.branches': repo,
  'git.switch': z.object({ path, branch: ref, create: z.boolean().optional() }),
  'git.sync': z.object({ path, action: z.enum(['fetch', 'pull', 'push']) }),
  /** Takes away the folder of a branch where an AI worked. The branch stays. */
  'git.dropBranch': z.object({ path, force: z.boolean() }),
  'term.create': z.object({
    cwd: path,
    projectId: id.nullish(),
    // Only an upper limit: a terminal that is still hidden measures 0.
    cols: z.number().int().max(1000),
    rows: z.number().int().max(1000),
  }),
  'term.write': z.object({ id, data: z.string().max(1_000_000) }),
  /** Pastes a message into an AI tool and presses Enter once the tool has taken the paste. */
  'term.send': z.object({ id, text: z.string().min(1).max(1_000_000) }),
  'term.resize': z.object({
    id,
    cols: z.number().int().min(2).max(1000),
    rows: z.number().int().min(1).max(1000),
  }),
  'term.kill': z.object({ id }),
  'term.list': none,
  'term.replay': z.object({ id }),
  'ai.detect': none,
  'sessions.list': none,
  'sessions.start': z.object({
    projectId: id,
    ai: AiIdSchema,
    folder: path.optional(),
    resume: z
      .string()
      .regex(/^\w[\w-]{5,99}$/)
      .optional(),
    prompt: z.string().max(20_000).optional(),
    /** A new branch, in its own folder, so the AI does not touch the files of the person. */
    branch: ref.optional(),
  }),
  'sessions.read': z.object({ id, limit: z.number().int().min(1).max(2000) }),
  'kit.list': z.object({ projectId: id, fresh: z.boolean().optional() }),
  'kit.create': z.object({
    projectId: id,
    type: z.enum(['instructions', 'rule', 'agent', 'skill']),
    /** null = shared by every project */
    folder: path.nullable(),
    name: z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/),
    description: z.string().max(1024),
    body: z.string().max(200_000),
    ais: z.array(z.enum(['claude', 'codex'])).min(1),
  }),
  'kit.share': z.object({ path }),
  'kit.remove': z.object({ path }),
  /** Copies the skills that are in the folder `from`. */
  'kit.add': z.object({
    projectId: id,
    folder: path.nullable(),
    ai: z.enum(['claude', 'codex']),
    from: path,
  }),
  'kit.importAgents': z.object({ folder: path }),
  'usage.get': z.object({ days: z.number().int().min(1).max(3650), projectId: id.nullish() }),
  'advice.list': none,
  'advice.dismiss': z.object({ id: z.string().max(500) }),
  'github.status': none,
  'github.connect': z.object({ token: z.string().trim().min(10).max(500) }),
  'github.disconnect': none,
  'github.pulls': z.object({ projectId: id.nullish() }),
  /** The checks of the branch in use, for each space. */
  'github.checks': none,
  'github.pull': pr,
  /** What a new pull request of the branch in use would have. */
  'github.prepare': repo,
  'github.create': z.object({
    path,
    head: ref,
    base: ref,
    title: z.string().trim().min(1).max(250),
    body: z.string().max(60_000),
    draft: z.boolean(),
  }),
  'github.comment': pr.extend({ body: z.string().trim().min(1).max(60_000) }),
  'github.review': pr.extend({
    sha,
    event: z.enum(['APPROVE', 'REQUEST_CHANGES', 'COMMENT']),
    body: z.string().max(60_000),
    /** Comments on lines of the diff. `LEFT` is the code before the change. */
    comments: z
      .array(
        z.object({
          path: z.string().min(1).max(4096),
          side: z.enum(['LEFT', 'RIGHT']),
          line: z.number().int().positive(),
          body: z.string().trim().min(1).max(60_000),
        }),
      )
      .max(300)
      .default([]),
  }),
  'github.reply': pr.extend({
    thread: z.number().int().positive(),
    body: z.string().trim().min(1).max(60_000),
  }),
  'github.merge': pr.extend({ sha, method: z.enum(['merge', 'squash', 'rebase']) }),
  'github.worktree': pr.extend({ path, sha }),
} as const satisfies Record<string, z.ZodTypeAny>;

export interface FolderInfo {
  path: string;
  name: string;
  exists: boolean;
  isGit: boolean;
  /** Repositories inside, when the folder is not one. */
  repos: number;
  github: string | null;
  branch: string | null;
  stack: string[];
  ai: { instructions: number; rules: number; agents: number; skills: number; commands: number };
}
export interface Suggestion {
  path: string;
  name: string;
  sessions: number;
  lastAt: number;
}
export interface DirEntry {
  name: string;
  path: string;
  dir: boolean;
}
export type FileContent =
  /** `readOnly`: its encoding is not UTF-8. */
  | { kind: 'text'; text: string; mtime: number; readOnly: boolean }
  | { kind: 'binary'; size: number }
  | { kind: 'image'; url: string }
  | { kind: 'large'; size: number };
export interface SearchHit {
  path: string;
  line: number;
  text: string;
}
export interface GitChange {
  file: string;
  from: string | null;
  /** Letter shown to the person: M, A, D, R, U (conflict) or ? (untracked). */
  status: string;
  staged: boolean;
}
export interface GitStatus {
  isGit: boolean;
  /** Top of the repository, which can be above the folder. The files of `changes` start there. */
  root: string;
  branch: string | null;
  upstream: string | null;
  ahead: number;
  behind: number;
  changes: GitChange[];
}
export interface Commit {
  sha: string;
  parents: string[];
  author: string;
  at: number;
  subject: string;
  refs: string[];
}
export interface Branch {
  name: string;
  current: boolean;
  remote: boolean;
  at: number;
}
export interface TermInfo {
  id: string;
  title: string;
  cwd: string;
  projectId: string | null;
  /** Set when the terminal runs an AI session. */
  sessionId: string | null;
  ai: AiId | null;
  startedAt: number;
  alive: boolean;
  /** It ended with an error. */
  failed: boolean;
}
export interface AiInfo {
  id: AiId;
  name: string;
  installed: boolean;
  version: string | null;
  sessions: number;
  installUrl: string;
}
/** working: producing output. waiting: asked for permission. ready: finished its turn. paused: not open here. */
export type SessionState = 'working' | 'waiting' | 'ready' | 'elsewhere' | 'paused';
export interface Session {
  id: string;
  ai: AiId;
  title: string;
  cwd: string;
  projectId: string | null;
  branch: string | null;
  model: string | null;
  startedAt: number;
  updatedAt: number;
  prompts: number;
  outputTokens: number;
  contextTokens: number;
  cost: number | null;
  pulls: string[];
  state: SessionState;
  termId: string | null;
  /** What the AI wants to run while it waits for permission. */
  pending: string | null;
}
export type Message =
  | { kind: 'user' | 'ai'; text: string; at: number }
  | {
      kind: 'tool';
      name: string;
      detail: string;
      diff: string[];
      output: string;
      error: boolean;
      at: number;
    };
export interface KitItem {
  path: string;
  type: KitType;
  name: string;
  description: string;
  shared: boolean;
  /** Folder of the project that holds it, null when shared. */
  folder: string | null;
  /** Location inside the folder, to tell nested files apart. */
  relative: string;
  readBy: AiId[];
  lines: number;
  issue: 'skipped' | 'duplicate' | null;
}
export interface Usage {
  from: string;
  totals: {
    sessions: number;
    prompts: number;
    output: number;
    input: number;
    cacheRead: number;
    cacheWrite: number;
    cost: number | null;
    /** Sessions that recorded a cost, out of totals.sessions. */
    costSessions: number;
    pulls: number;
  };
  previous: { sessions: number; prompts: number; output: number };
  days: { day: string; byModel: Record<string, number>; prompts: number }[];
  models: { name: string; output: number; replies: number }[];
  projects: {
    id: string | null;
    name: string;
    sessions: number;
    prompts: number;
    output: number;
    /** Output per day, aligned with `days`. */
    byDay: number[];
  }[];
  ais: { id: AiId; sessions: number }[];
  tools: { name: string; count: number }[];
  /** Prompts per [weekday 0=Monday][hour]. */
  hours: number[][];
}
export type AdviceKind =
  | 'waiting'
  | 'repeatedPrompt'
  | 'duplicateSkill'
  | 'noInstructions'
  | 'agentsSkipped'
  | 'longInstructions'
  | 'uncommitted'
  | 'unpushed'
  | 'heavySession'
  | 'missingFolder';
export interface Advice {
  id: string;
  kind: AdviceKind;
  projectId: string | null;
  values: Record<string, string | number>;
  /** What the action button needs: a path, a session id or a prompt. */
  target: string | null;
}
/** Changes put away with `git stash`. */
export interface Stash {
  sha: string;
  subject: string;
  at: number;
}
export interface PullRow {
  repo: string;
  number: number;
  title: string;
  author: string;
  draft: boolean;
  updatedAt: number;
  requested: boolean;
  assigned: boolean;
  mine: boolean;
  /** Empty when the repository is not in a project. */
  projectId: string | null;
  folder: string;
}
export interface PullFile {
  file: string;
  status: string;
  additions: number;
  deletions: number;
  patch: string | null;
}
export interface PullComment {
  author: string;
  body: string;
  at: number;
}
/** A conversation about a line of the diff. */
export interface PullThread {
  id: number;
  file: string;
  side: 'LEFT' | 'RIGHT';
  /** Empty when the line is not in the diff any more, or when it is about the whole file. */
  line: number | null;
  comments: PullComment[];
}
export interface PullDetail extends Omit<PullRow, 'projectId' | 'folder' | 'requested' | 'assigned'> {
  body: string;
  head: string;
  headSha: string;
  base: string;
  url: string;
  state: 'open' | 'closed' | 'merged';
  mergeable: boolean | null;
  /** `unknown`: the token cannot read them. */
  checks: 'ok' | 'failed' | 'running' | 'none' | 'unknown';
  files: PullFile[];
  /** Files that GitHub did not send. */
  moreFiles: number;
  comments: PullComment[];
  threads: PullThread[];
}

export interface Outputs {
  'app.info': { language: 'en' | 'es'; platform: string; version: string; home: string; branches: string };
  'app.openExternal': void;
  'app.reveal': void;
  'app.log': void;
  'app.showLog': void;
  'app.awake': boolean;
  'app.copy': void;
  'app.paste': string | null;
  'update.state': UpdateState;
  'update.check': UpdateState;
  'update.install': void;
  'settings.get': Settings;
  'settings.set': Settings;
  'themes.list': ThemeInfo[];
  'themes.read': VsTheme;
  'projects.list': Project[];
  'projects.save': Project;
  'projects.remove': void;
  'projects.order': void;
  'projects.hide': void;
  'projects.importWorkspace': { name: string; folders: string[] };
  'projects.clone': string;
  'projects.cloneCancel': void;
  'projects.repos': string[];
  'projects.inspect': FolderInfo[];
  'projects.suggest': Suggestion[];
  'projects.watch': void;
  /** Empty when the person cancels. */
  'fs.pick': string[];
  'fs.list': DirEntry[];
  'fs.read': FileContent;
  'fs.write': { mtime: number };
  'fs.create': void;
  'fs.rename': void;
  'fs.trash': void;
  'fs.paste': string;
  'fs.files': string[];
  'fs.search': { hits: SearchHit[]; more: boolean };
  'fs.replace': { files: number; count: number };
  'git.status': GitStatus;
  'git.stashes': Stash[];
  'git.stash': void;
  'git.unstash': void;
  /** The ones of the list that git ignores. */
  'git.ignored': string[];
  'git.diff': { path: string; before: string; after: string; binary: boolean };
  'git.stage': void;
  'git.unstage': void;
  'git.discard': void;
  'git.commit': void;
  'git.message': string;
  'git.pullText': { title: string; body: string };
  'git.log': Commit[];
  'git.commitFiles': GitChange[];
  'git.branches': Branch[];
  'git.switch': void;
  'git.sync': string;
  'git.dropBranch': void;
  'term.create': TermInfo;
  'term.write': void;
  'term.send': void;
  'term.resize': void;
  'term.kill': void;
  'term.list': TermInfo[];
  'term.replay': string;
  'ai.detect': AiInfo[];
  'sessions.list': Session[];
  'sessions.start': TermInfo;
  'sessions.read': Message[];
  'kit.list': KitItem[];
  'kit.create': string[];
  'kit.share': string;
  'kit.remove': void;
  'kit.add': string[];
  'kit.importAgents': string;
  'usage.get': Usage;
  'advice.list': Advice[];
  'advice.dismiss': void;
  'github.status': { login: string; tokens: number } | null;
  'github.connect': { login: string };
  'github.disconnect': void;
  'github.pulls': { pulls: PullRow[]; failed: string[] };
  /** Only the spaces with checks; none without GitHub. */
  'github.checks': Record<string, 'ok' | 'failed' | 'running'>;
  'github.pull': PullDetail;
  'github.prepare': {
    repo: string;
    head: string;
    base: string;
    title: string;
    /** The branch has commits that GitHub does not. */
    push: boolean;
    /** The pull request that the branch already has. */
    open: { number: number; title: string } | null;
  };
  'github.create': number;
  'github.comment': void;
  'github.review': void;
  'github.reply': void;
  'github.merge': void;
  'github.worktree': string;
}
export type Command = keyof typeof INPUTS;
export type Input<C extends Command> = z.infer<(typeof INPUTS)[C]>;

/** What the menu bar of macOS asks the window to do. */
export type MenuAction =
  | 'newSpace'
  | 'newSession'
  | 'newTerminal'
  | 'closeTab'
  | 'commands'
  | 'files'
  | 'search'
  | 'spaces'
  | 'side'
  | 'panel'
  | 'changes'
  | 'right'
  | 'down'
  | 'theme'
  | 'langAuto'
  | 'langEn'
  | 'langEs'
  | 'home'
  | 'code'
  | 'sessions'
  | 'git'
  | 'terms'
  | 'pulls'
  | 'skills'
  | 'spaceUsage'
  | 'agents'
  | 'usage'
  | 'settings'
  | 'next'
  | 'previous'
  | 'tour'
  | 'setup'
  | 'keys'
  | 'log';
export type ClonePhase = 'connect' | 'count' | 'compress' | 'receive' | 'resolve' | 'checkout';
export interface Events {
  'term.data': { id: string; data: string };
  'term.changed': TermInfo[];
  'update.state': UpdateState;
  'sessions.changed': Session[];
  /** `roots` are folders of a project; `paths` say more or less where in them. */
  'files.changed': { roots: string[]; paths: string[] };
  'usage.progress': { done: number; total: number };
  /** What the clone does now, and how far it is, from 0 to 100. */
  'clone.progress': { phase: ClonePhase; percent: number };
  'menu.run': { action: MenuAction };
  'open.session': { id: string };
  /** Something failed in the main process. The details are in the log. */
  'app.problem': null;
}
/** Codes the interface translates. Anything else is shown as it came from the tool. */
export type ErrorCode =
  | 'outside'
  | 'exists'
  | 'changedOnDisk'
  | 'notInstalled'
  | 'badToken'
  | 'offline'
  | 'notConnected'
  | 'noAccess'
  | 'notFound'
  | 'pullMoved'
  | 'noSkills'
  | 'notGithub'
  | 'sameBranch'
  | 'slowSearch'
  | 'cancelled'
  | 'failed';
export type Result<T> = { ok: true; value: T } | { ok: false; code: ErrorCode; detail: string };
export interface Bridge {
  invoke<C extends Command>(command: C, input: Input<C>): Promise<Result<Outputs[C]>>;
  on<E extends keyof Events>(event: E, listener: (payload: Events[E]) => void): () => void;
  pathOf(file: File): string;
}
