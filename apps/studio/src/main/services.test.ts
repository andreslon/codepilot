import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { INPUTS, type GitStatus, type Project, type Session, type TermInfo } from '../shared/contract';
import { buildAdvice, repeatedPrompts } from './advice';
import { run } from './run';
import { launch } from './ai';
import { createCommands, type Context } from './commands';
import * as files from './files';
import { Log } from './log';
import { pool } from './pool';
import { replaced, search, Searcher } from './search';
import { listThemes, readTheme } from './themes';
import {
  addSkills,
  createKit,
  findSkills,
  frontMatter,
  importAgents,
  listKit,
  partsOf,
  plan,
  removeKit,
  shareKit,
} from './kit';
import { assertInside, isInside } from './paths';
import { findRepos, inspect, isProjectLike, parseWorkspace, reposIn } from './projects';
import { buildSessions, findLinks, stateOf, toMessages } from './sessions';
import { Store } from './store';
import { emptyRecord, type FileRecord } from './usage/record';
import { copyName, reviewOf } from '../shared/reviews';
import { placeWindow, readWindow, saveWindow } from './window';

let dir = '';
beforeEach(() => (dir = mkdtempSync(join(tmpdir(), 'studio-'))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));
const put = (path: string, text: string | Buffer = '') => {
  const full = join(dir, path);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, text);
  return full;
};

describe('paths', () => {
  it('stays inside the project', () => {
    mkdirSync(join(dir, 'a'));
    expect(isInside(join(dir, 'a'), join(dir, 'ab'))).toBe(false);
    expect(isInside(join(dir, 'a'), join(dir, 'a', '..b'))).toBe(true);
    expect(() => assertInside([join(dir, 'a')], join(dir, 'a', '..', 'x'))).toThrow();
    expect(() => assertInside([dir], 'relative.txt')).toThrow();
    expect(assertInside([dir], join(dir, 'new', 'file.txt'))).toBe(join(dir, 'new', 'file.txt'));
  });
  it('does not follow links to the outside', () => {
    mkdirSync(join(dir, 'project'));
    mkdirSync(join(dir, 'secret'));
    symlinkSync(join(dir, 'secret'), join(dir, 'project', 'link'), 'junction');
    expect(() => assertInside([join(dir, 'project')], join(dir, 'project', 'link', 'key.txt'))).toThrow();
  });
});

describe('store', () => {
  it('keeps projects and survives a damaged file', () => {
    const file = join(dir, 'studio.json');
    const s = new Store(file);
    const p = s.saveProject({ name: 'Shop', folders: [dir] });
    s.setSettings({ language: 'es' });
    const again = new Store(file);
    expect(again.projects).toEqual([p]);
    expect(again.settings.language).toBe('es');
    writeFileSync(file, '{broken');
    expect(new Store(file).projects).toEqual([]);
    expect(existsSync(`${file}.damaged`)).toBe(true);
  });
  it('orders the spaces as dragged, and hides one without losing it', () => {
    const s = new Store(join(dir, 'order.json'));
    const [a, b, c] = ['a', 'b', 'c'].map((name) => s.saveProject({ name, folders: [dir] }));
    s.orderProjects([c?.id ?? '', a?.id ?? '']);
    expect(s.projects.map((p) => p.name)).toEqual(['c', 'a', 'b']);
    s.hideProject(b?.id ?? '', true);
    expect(s.projects.find((p) => p.name === 'b')?.hidden).toBe(true);
    expect(s.saveProject({ id: b?.id, name: 'b2', folders: [dir] }).hidden).toBe(true);
    s.hideProject(b?.id ?? '', false);
    expect('hidden' in (s.projects.find((p) => p.name === 'b2') ?? {})).toBe(false);
  });
  it('keeps the tasks of a space when a change does not send them', () => {
    const s = new Store(join(dir, 'tasks.json'));
    const task = { name: 'Lint', prompt: 'Fix the lint.' };
    const p = s.saveProject({ name: 'Shop', folders: [dir], tasks: [task] });
    expect(s.saveProject({ id: p.id, name: 'Shop 2', folders: [dir] }).tasks).toEqual([task]);
    expect(s.saveProject({ id: p.id, name: 'Shop 2', folders: [dir], tasks: [] }).tasks).toBeUndefined();
  });
});

describe('window', () => {
  const screen = { x: 0, y: 0, width: 1920, height: 1040 };
  it('opens where it was, unless that screen is gone', () => {
    const file = join(dir, 'window.json');
    expect(readWindow(file)).toBeNull();
    const saved = { x: 2000, y: 40, width: 1200, height: 800, maximized: false };
    saveWindow(file, saved);
    expect(readWindow(file)).toEqual(saved);
    const second = { ...screen, x: 1920 };
    expect(placeWindow(saved, [screen, second], screen)).toMatchObject({ x: 2000, width: 1200 });
    expect(placeWindow(saved, [screen], screen)).toEqual({ width: 1600, height: 957 });
  });
  it('fits a small screen', () => {
    const small = { x: 0, y: 0, width: 1280, height: 680 };
    expect(placeWindow(null, [small], small)).toEqual({ width: 1152, height: 626 });
  });
});
describe('files', () => {
  it('does not overwrite a file that changed on disk', async () => {
    const f = put('a.txt', 'one');
    const r = await files.read(f);
    if (r.kind !== 'text') throw new Error('expected text');
    const saved = await files.write(f, 'two', r.mtime);
    writeFileSync(f, 'someone else');
    await expect(files.write(f, 'three', saved.mtime - 1)).rejects.toMatchObject({ code: 'changedOnDisk' });
    expect(readFileSync(f, 'utf8')).toBe('someone else');
  });
  it('searches text and skips dependencies', async () => {
    put('src/a.ts', 'const Total = 1;\nnothing');
    put('node_modules/x/index.js', 'total');
    const r = await search({ roots: [dir], query: 'total', regex: false, matchCase: false });
    expect(r.hits).toEqual([{ path: join(dir, 'src', 'a.ts'), line: 1, text: 'const Total = 1;' }]);
    await expect(search({ roots: [dir], query: '(', regex: true, matchCase: false })).rejects.toThrow(
      'Invalid regular expression',
    );
  });
  it('never replaces when it renames or creates', async () => {
    const a = put('a.txt', 'a');
    const b = put('b.txt', 'b');
    await expect(files.move(a, b)).rejects.toMatchObject({ code: 'exists' });
    await expect(files.create(a, 'file')).rejects.toMatchObject({ code: 'exists' });
  });
});

describe('log', () => {
  it('never writes credentials and keeps one line per entry', () => {
    const log = new Log(join(dir, 'logs', 'studio.log'));
    log.write('error', 'fatal: https://me:secret1@github.com/a/b\nghp_test_000000 Bearer abcdefghijk');
    const text = readFileSync(log.path, 'utf8');
    expect(text).not.toMatch(/secret1|test_000000|abcdefghijk/);
    expect(text.trim().split('\n')).toHaveLength(1);
  });
});
describe('projects', () => {
  it('works a few at a time and keeps the order', async () => {
    let now = 0;
    let most = 0;
    const out = await pool([...Array(40).keys()], async (n) => {
      most = Math.max(most, ++now);
      await new Promise((r) => setImmediate(r));
      now--;
      return n * 2;
    });
    expect(out).toEqual([...Array(40).keys()].map((n) => n * 2));
    expect(most).toBe(8);
  });
  it('does not suggest system or personal folders', () => {
    const paths = [
      'C:\\Windows\\system32',
      'C:\\Users\\a\\Downloads',
      'D:\\',
      '/usr/lib',
      'D:\\work\\api',
      '/home/a/api',
    ];
    expect(paths.filter(isProjectLike)).toEqual(['D:\\work\\api', '/home/a/api']);
  });
  it('finds the technology one level down', async () => {
    put('api/Api.csproj');
    put('web/package.json', '{"dependencies":{"react":"18"}}');
    expect((await inspect(dir)).stack.sort()).toEqual(['.NET', 'Node', 'React']);
  });
  it('reads workspace files with comments and trailing commas', () => {
    const w = parseWorkspace(
      '{ // my folders\n "folders": [{ "path": "api" }, { "path": "../web//x", }, ], /* end */ }',
      join(dir, 'Shop.code-workspace'),
    );
    expect(w).toEqual({ name: 'Shop', folders: [join(dir, 'api'), join(dir, '..', 'web', 'x')] });
  });
  it('lists repositories without entering them', async () => {
    put('one/.git/HEAD');
    put('one/nested/.git/HEAD');
    put('group/two/.git/HEAD');
    put('plain/readme.md');
    expect((await findRepos(dir)).sort()).toEqual([join(dir, 'group', 'two'), join(dir, 'one')]);
    // A project can be a folder that only holds repositories.
    expect(await reposIn(join(dir, 'group'))).toEqual([join(dir, 'group', 'two')]);
    expect(await reposIn(join(dir, 'one', 'nested'))).toEqual([join(dir, 'one', 'nested')]);
    expect((await inspect(join(dir, 'group'))).repos).toBe(1);
  });
});

describe('kit', () => {
  it('finds nested files and says who reads them', async () => {
    const repo = join(dir, 'repo');
    const home = join(dir, 'home');
    put('repo/CLAUDE.md', '# Guide');
    put('repo/AGENTS.md', '# Agents');
    put('repo/apps/api/CLAUDE.md', '# Api');
    put('repo/.claude/rules/pay.md', 'x');
    put('repo/.claude/commands/db/seed.md', 'x');
    put(
      'repo/.claude/skills/test-pay/SKILL.md',
      '---\nname: test-pay\ndescription: >\n  Runs a\n  payment\n---\nbody',
    );
    put('repo/.agents/skills/test-pay/SKILL.md', '---\nname: test-pay\n---\nbody');
    put('repo/node_modules/x/CLAUDE.md', 'no');
    put('repo/.mcp.json', '{"mcpServers":{"pg":{"env":{"TOKEN":"ghp_test_000"}}}}');
    put('other/.claude/skills/test-pay/SKILL.md', 'x');
    const list = await listKit([repo], [join(dir, 'other')], home);
    expect(list.map((i) => `${i.type} ${i.name} ${i.relative}`).sort()).toEqual([
      'command /db:seed .claude/commands/db/seed.md',
      'instructions AGENTS.md AGENTS.md',
      'instructions CLAUDE.md CLAUDE.md',
      'instructions CLAUDE.md apps/api/CLAUDE.md',
      'mcp pg .mcp.json',
      'rule pay .claude/rules/pay.md',
      'skill test-pay .claude/skills/test-pay/SKILL.md',
    ]);
    expect(list.find((i) => i.type === 'skill')).toMatchObject({
      description: 'Runs a payment',
      readBy: ['claude', 'codex'],
      issue: 'duplicate',
    });
    expect(list.find((i) => i.name === 'AGENTS.md')?.issue).toBe('skipped');
    expect(JSON.stringify(list)).not.toContain('ghp_test_000');

    await importAgents(join(repo, 'CLAUDE.md'));
    expect(readFileSync(join(repo, 'CLAUDE.md'), 'utf8')).toBe('@AGENTS.md\n\n# Guide');
    expect((await listKit([repo], [], home)).find((i) => i.name === 'AGENTS.md')).toMatchObject({
      issue: null,
    });
  });
  it('writes each format and never overwrites', async () => {
    const base = {
      folder: dir,
      name: 'pay',
      description: 'Pays: "now"',
      body: 'Do it',
      ais: ['claude', 'codex'] as ('claude' | 'codex')[],
    };
    const agent = plan({ ...base, type: 'agent' });
    expect(agent[1]?.path).toBe(join(dir, '.codex', 'agents', 'pay.toml'));
    expect(agent[1]?.text).toContain('developer_instructions = "Do it\\n"');
    expect(frontMatter(agent[0]?.text ?? '').name).toBe('pay');
    expect(plan({ ...base, type: 'instructions' }).map((f) => f.text)).toEqual(['Do it\n', '@AGENTS.md\n']);
    await createKit({ ...base, type: 'skill', projectId: 'p' });
    await expect(createKit({ ...base, type: 'skill', projectId: 'p' })).rejects.toMatchObject({
      code: 'exists',
    });
  });
  it('shares a skill with its extra files and keeps the original', async () => {
    const f = put('repo/.claude/skills/pay/SKILL.md', 'x');
    put('repo/.claude/skills/pay/scripts/run.sh', 'y');
    await shareKit(f, join(dir, 'home'));
    expect(readFileSync(join(dir, 'home', '.claude', 'skills', 'pay', 'scripts', 'run.sh'), 'utf8')).toBe(
      'y',
    );
    expect(existsSync(f)).toBe(true);
  });
});

describe('launch', () => {
  const o = { id: 'id-1', extra: ['D:\\b & c', 'D:\\d'], prompt: 'fix "this" & exit' };
  it('passes the prompt as one argument to a real program', () => {
    expect(launch('claude', o, '/bin/claude')).toEqual({
      file: '/bin/claude',
      args: ['--session-id', 'id-1', '--add-dir', 'D:\\b & c', '--add-dir', 'D:\\d', '--', o.prompt],
      typed: null,
    });
  });
  it('never puts free text in the arguments of a .cmd', () => {
    const l = launch('codex', o, 'C:\\npm\\codex.cmd');
    expect(l).toEqual({
      file: 'cmd.exe',
      args: ['/d', '/c', 'call', 'C:\\npm\\codex.cmd', '--add-dir', 'D:\\d'],
      typed: o.prompt,
    });
  });
  it('keeps Claude from signing, also when it continues', () => {
    const quiet = { ...o, extra: [], prompt: null, resume: 'abc123', unsigned: 'D:\\u.json' };
    expect(launch('claude', quiet, '/bin/claude').args).toEqual([
      '--settings',
      'D:\\u.json',
      '--append-system-prompt',
      expect.stringContaining('Never sign') as string,
      '--resume',
      'abc123',
    ]);
    expect(launch('claude', quiet, 'C:\\claude.cmd').args.slice(4)).toEqual([
      '--settings',
      'D:\\u.json',
      '--resume',
      'abc123',
    ]);
    expect(launch('claude', { ...quiet, unsigned: 'D:\\a & b.json' }, 'C:\\claude.cmd').args[4]).toBe(
      '--resume',
    );
    expect(launch('gemini', { ...quiet, resume: undefined }, '/bin/gemini').args).toEqual([]);
  });
  it.runIf(process.platform === 'win32')(
    'gives paths with spaces to a .cmd in a folder with spaces',
    async () => {
      const home = mkdtempSync(join(tmpdir(), 'studio cmd '));
      const exe = join(home, 'claude.cmd');
      writeFileSync(exe, '@echo [%~2] [%~4]\r\n');
      const file = join(home, 'CodePilot Studio', 'u.json');
      const l = launch('claude', { id: 'x', resume: 'abc123', extra: [], prompt: null, unsigned: file }, exe);
      expect((await run(l.file, l.args)).out.trim()).toBe(`[${file}] [abc123]`);
      rmSync(home, { recursive: true, force: true });
    },
  );
  it('resumes and says when a tool is missing', () => {
    // The message goes with the resume, so it is sent at once: pasted later, it waited for a second Enter.
    expect(launch('codex', { ...o, extra: [], resume: 'abc123' }, '/bin/codex')).toEqual({
      file: '/bin/codex',
      args: ['resume', '--', 'abc123', o.prompt],
      typed: null,
    });
    expect(launch('claude', { ...o, extra: [], resume: 'abc123' }, '/bin/claude').args).toEqual([
      '--resume',
      'abc123',
      '--',
      o.prompt,
    ]);
    expect(launch('codex', { ...o, extra: [], resume: 'abc123' }, 'C:\\codex.cmd').typed).toBe(o.prompt);
    expect(() => launch('codex', o, null)).toThrow();
  });
});

describe('sessions', () => {
  const term = {
    id: 't',
    title: '',
    cwd: '',
    projectId: null,
    sessionId: 's',
    ai: 'claude' as const,
    startedAt: 0,
    alive: true,
    failed: false,
  };
  it('tells work, permission and rest apart', () => {
    const r = { open: { a: 'Bash: ls' }, end: 0, mtime: 0 };
    expect(stateOf(r, term, 100, 1e6)).toBe('working');
    expect(stateOf(r, term, 5000, 1e6)).toBe('waiting');
    expect(stateOf({ ...r, open: {} }, term, 5000, 1e6)).toBe('ready');
    expect(stateOf({ ...r, mtime: 1e6 - 1000 }, null, 0, 1e6)).toBe('elsewhere');
    expect(stateOf(r, null, 0, 1e6)).toBe('paused');
  });
  it('joins tool calls with their results', () => {
    const l = (o: object) => JSON.stringify(o);
    const m = toMessages('claude', [
      l({ type: 'user', message: { content: 'hi there' }, timestamp: '2026-01-01T00:00:00Z' }),
      l({
        type: 'assistant',
        message: {
          content: [
            { type: 'text', text: 'ok' },
            {
              type: 'tool_use',
              id: '1',
              name: 'Edit',
              input: { file_path: 'a.ts', old_string: 'a', new_string: 'b' },
            },
          ],
        },
      }),
      l({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: '1', content: 'done' }] } }),
      'broken',
    ]);
    expect(m.map((x) => x.kind)).toEqual(['user', 'ai', 'tool']);
    expect(m[2]).toMatchObject({ detail: 'a.ts', diff: ['-a', '+b'], output: 'done' });
  });
});

describe('advice', () => {
  const now = Date.UTC(2026, 11, 20);
  const rec = (id: string, prompts: [number, string][]): FileRecord => ({
    ...emptyRecord(id, 'claude', id, null),
    prompts,
  });
  const clean: GitStatus = {
    isGit: true,
    root: '',
    branch: 'main',
    upstream: null,
    ahead: 0,
    behind: 0,
    changes: [],
  };
  it('finds procedures repeated across sessions, not short replies', () => {
    const text = 'Levanta docker, corre las pruebas y revisa el log';
    const rs = ['a', 'b', 'c'].map((id) =>
      rec(id, [
        [now, id === 'b' ? `${text.toUpperCase()}!` : text],
        [now, 'si dale'],
      ]),
    );
    expect(repeatedPrompts(rs, now - 1000)).toEqual([{ text, times: 3, sessions: 3 }]);
    expect(repeatedPrompts(rs.slice(0, 2), now - 1000)).toEqual([]);
  });
  it('explains what to fix and respects dismissals', () => {
    const project: Project = { id: 'p', name: 'Shop', folders: ['/r'] };
    const s = (id: string): Session => ({
      id,
      ai: 'claude',
      title: id,
      cwd: '/r',
      projectId: 'p',
      branch: null,
      model: null,
      startedAt: now,
      updatedAt: now,
      prompts: 1,
      outputTokens: 0,
      contextTokens: 0,
      cost: null,
      pulls: [],
      state: 'paused',
      termId: null,
      pending: null,
    });
    const input = {
      projects: [project],
      sessions: [s('1'), { ...s('2'), contextTokens: 200_000 }],
      records: [],
      folders: [
        { projectId: 'p', path: '/r', name: 'r', exists: true, git: { ...clean, ahead: 2 }, kit: [] },
      ],
      sharedSkills: [],
      dismissed: [] as string[],
      now,
    };
    expect(buildAdvice(input).map((a) => a.kind)).toEqual(['noInstructions', 'unpushed', 'heavySession']);
    expect(buildAdvice({ ...input, dismissed: ['unpushed:/r'] }).map((a) => a.kind)).toEqual([
      'noInstructions',
      'heavySession',
    ]);
  });
});

describe('paths of others', () => {
  it('refuses a link to something that does not exist yet', () => {
    mkdirSync(join(dir, 'p'));
    symlinkSync(join(dir, 'missing'), join(dir, 'p', 'link'), 'junction');
    expect(() => assertInside([join(dir, 'p')], join(dir, 'p', 'link', 'new.txt'))).toThrow();
  });
  it('does not open network folders named by a workspace file', () => {
    const text = JSON.stringify({ folders: [{ path: '//203.0.113.5/share' }, { path: 'api' }] });
    expect(parseWorkspace(text, join(dir, 'x.code-workspace')).folders).toEqual([join(dir, 'api')]);
  });
  it('does not take an option as the id of a session', () => {
    const start = (resume: string) =>
      INPUTS['sessions.start'].safeParse({ projectId: 'p', ai: 'claude', resume }).success;
    expect(start('--dangerously-skip')).toBe(false);
    expect(start('0b0e7c1e-1111-4222-8333-444455556666')).toBe(true);
  });
});

describe('text of files', () => {
  it('keeps the mark at the start and only shows other encodings', async () => {
    const bom = put('bom.cs', '\ufeffclass A {}');
    const f = await files.read(bom);
    if (f.kind !== 'text') throw new Error('not text');
    expect(f.readOnly).toBe(false);
    await files.write(bom, f.text, f.mtime);
    expect([...readFileSync(bom).subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const old = join(dir, 'old.txt');
    writeFileSync(old, Buffer.from([0x61, 0xf1, 0x6f]));
    expect(await files.read(old)).toMatchObject({ text: 'año', readOnly: true });
  });
});

describe('sessions and terminals', () => {
  const codex: TermInfo = {
    id: 't1',
    title: 'Codex',
    cwd: '/w/api',
    projectId: 'p',
    sessionId: null,
    ai: 'codex',
    startedAt: 10_000,
    alive: true,
    failed: false,
  };
  const record = (id: string, start: number, cwd: string): FileRecord => ({
    ...emptyRecord(`/s/${id}`, 'codex', id, null),
    start,
    cwd,
    prompts: [[start, 'hi']],
  });
  it('joins a Codex terminal with the file it writes, once', () => {
    const records = [
      record('old', 1000, '/w/api'),
      record('other', 11_000, '/w/web'),
      record('mine', 12_000, '/w/api'),
    ];
    expect(findLinks(records, [codex])).toEqual([{ term: 't1', session: 'mine' }]);
    const linked = { ...codex, sessionId: 'mine' };
    expect(findLinks(records, [linked])).toEqual([]);
    expect(findLinks(records, [linked, { ...codex, id: 't2' }])).toEqual([]);
  });
  it('gives the same list while nothing changes', () => {
    const at = (now: number) => buildSessions([], [codex], [], () => 5000, now);
    expect(at(20_000)).toEqual(at(90_000));
  });
  it('is fast with hundreds of projects and thousands of sessions', () => {
    const projects = Array.from({ length: 300 }, (_, i) => ({
      id: `p${i}`,
      name: `p${i}`,
      folders: [`/w/p${i}`],
    }));
    const records = Array.from({ length: 3000 }, (_, i) => record(`s${i}`, i + 1, `/w/p${i % 300}`));
    buildSessions(records, [], projects, () => 0);
    const began = performance.now();
    const list = buildSessions(records, [], projects, () => 0);
    expect(performance.now() - began).toBeLessThan(200);
    expect(list).toHaveLength(3000);
    expect(list[0]?.projectId).toBe('p299');
  });
});

describe('replace', () => {
  const o = { regex: false, matchCase: true };
  it('changes only what the search finds, and keeps the ends of the lines', async () => {
    const a = put('a.txt', 'one $x\r\nOne\r\n');
    const old = put('old.txt', Buffer.from([0x6f, 0x6e, 0x65, 0xe9]));
    const [done, ...rest] = await replaced({ ...o, files: [a, old], query: 'one', replacement: '$&2' });
    expect(done).toMatchObject({ path: a, text: '$&2 $x\r\nOne\r\n', count: 1 });
    expect(rest).toEqual([]);
    const re = { regex: true, matchCase: false, files: [a], query: '^(o)ne$', replacement: '$1!' };
    expect((await replaced(re))[0]?.text).toBe('one $x\r\nO!\r\n');
  });
});

describe('commands', () => {
  const make = (system: object = {}) => {
    const store = new Store(join(dir, 'studio.json'));
    const project = store.saveProject({ name: 'p', folders: [join(dir, 'p')] });
    const c = {
      store,
      terms: { list: () => [] },
      usage: { all: () => [] },
      worktrees: join(dir, 'worktrees'),
      branches: join(dir, 'branches'),
      system,
    } as unknown as Context;
    return { project, run: createCommands(c) };
  };
  it('never touches files outside the projects, nor their root', async () => {
    const root = join(dir, 'p');
    mkdirSync(root);
    const { run } = make();
    const out = put('secret.txt', 'x');
    const refused = (act: () => unknown) =>
      expect(new Promise((done) => done(act()))).rejects.toMatchObject({ code: 'outside' });
    await refused(() => run['fs.read']({ path: out }));
    await refused(() => run['fs.write']({ path: out, text: '' }));
    await refused(() => run['fs.create']({ path: join(root, '..', 'new.txt'), kind: 'file' }));
    await refused(() => run['fs.rename']({ from: root, to: join(root, 'x') }));
    await refused(() => run['fs.trash']({ path: root }));
    await refused(() => run['git.status']({ path: dir }));
    // Only the folder of a branch made here goes: not a project, nor the folder of every branch.
    await refused(() => run['git.dropBranch']({ path: root, force: true }));
    await refused(() => run['git.dropBranch']({ path: join(dir, 'branches'), force: true }));
    await refused(() => run['git.dropBranch']({ path: join(dir, 'branches', 'id'), force: true }));
    expect(readFileSync(out, 'utf8')).toBe('x');
  });
  it('finds the pull requests of the repositories inside a folder, by their main copy', async () => {
    const repo = (name: string) =>
      put(`p/${name}/.git/config`, '[remote "origin"]\nurl = git@github.com:acme/web.git\n');
    for (const n of ['a-copy', 'web', 'z-copy']) {
      repo(n);
      put(`p/${n}/.git/HEAD`, 'ref: refs/heads/main\n');
      for (const d of ['objects', 'refs']) mkdirSync(join(dir, 'p', n, '.git', d));
    }
    const { project, run } = make({
      github: {
        client: () => ({
          waiting: () => Promise.resolve([]),
          pulls: () => Promise.resolve([{ repo: 'acme/web', number: 1, updatedAt: 1 }]),
        }),
      },
    });
    expect(await run['projects.repos']({ id: project.id })).toHaveLength(3);
    expect(await run['github.pulls']({})).toMatchObject({
      pulls: [{ number: 1, projectId: project.id, folder: join(dir, 'p', 'web') }],
      failed: [],
    });
  });
  it('does not follow a CLAUDE.md that leads outside', async () => {
    mkdirSync(join(dir, 'p'));
    mkdirSync(join(dir, 'home'));
    // A folder link works without permissions on Windows, and proves the same check.
    symlinkSync(join(dir, 'home'), join(dir, 'p', 'CLAUDE.md'), 'junction');
    const { run } = make();
    await expect((async () => run['kit.importAgents']({ folder: join(dir, 'p') }))()).rejects.toMatchObject({
      code: 'outside',
    });
  });
});

describe('slow searches', () => {
  const o = { roots: [], query: 'x', regex: false, matchCase: false };
  it('stops the one that takes too long, and the one nobody waits for', async () => {
    const script = join(dir, 'forever.cjs');
    writeFileSync(script, 'for (;;);');
    await expect(new Searcher(script, 300).run(o)).rejects.toMatchObject({ code: 'slowSearch' });
    const searcher = new Searcher(script, 300);
    const first = searcher.run(o);
    const second = searcher.run(o);
    expect(await first).toEqual({ hits: [], more: false });
    await expect(second).rejects.toMatchObject({ code: 'slowSearch' });
  });
});

describe('themes of VS Code', () => {
  it('reads names, comments and included files, and never leaves the extension', async () => {
    const at = (f: string) => join('ext', 'me.sea-1.0.0', f);
    put(
      at('package.json'),
      JSON.stringify({
        name: 'sea',
        publisher: 'me',
        contributes: {
          themes: [
            { label: '%dark%', uiTheme: 'vs-dark', path: './dark.json' },
            { label: 'Out', uiTheme: 'vs', path: '../../secret.json' },
          ],
        },
      }),
    );
    put(at('package.nls.json'), JSON.stringify({ dark: 'Deep sea' }));
    put(at('base.json'), '{ "colors": { "editor.background": "#001122", "foreground": "#ffffff" } }');
    put(
      at('dark.json'),
      `{ // the dark one
        "include": "./base.json", "colors": { "foreground": "#eeeeee", },
        "tokenColors": [{ "scope": "comment, string", "settings": { "foreground": "#aabbcc" } }, { "settings": {} }] }`,
    );
    put('secret.json', '{ "colors": { "foreground": "#123456" } }');
    const roots = [join(dir, 'ext')];
    expect(await listThemes(roots)).toEqual([
      { id: 'vscode:me.sea/%dark%', name: 'Deep sea', from: 'sea', dark: true },
      { id: 'vscode:me.sea/Out', name: 'Out', from: 'sea', dark: false },
    ]);
    expect(await readTheme('vscode:me.sea/%dark%', roots)).toEqual({
      name: 'Deep sea',
      dark: true,
      colors: { 'editor.background': '#001122', foreground: '#eeeeee' },
      rules: [{ scopes: ['comment', 'string'], color: '#aabbcc' }],
    });
    await expect(readTheme('vscode:me.sea/Out', roots)).rejects.toMatchObject({ code: 'outside' });
  });
  it('keeps the token of a version that had only one', () => {
    const file = put('studio.json', JSON.stringify({ github: { login: 'ana', secret: 'x' } }));
    expect(new Store(file).github).toEqual({ login: 'ana', secrets: ['x'] });
  });
});

describe('adding and removing skills', () => {
  const skill = (at: string) => put(join(at, 'SKILL.md'), '---\nname: x\n---\n');
  it('copies the skills of a folder, without links, and never over another', async () => {
    skill(join('pack', 'skills', 'review'));
    put(join('pack', 'skills', 'review', 'help', 'a.md'), 'a');
    skill(join('pack', 'skills', 'tests'));
    mkdirSync(join(dir, 'private'));
    symlinkSync(join(dir, 'private'), join(dir, 'pack', 'skills', 'review', 'link'), 'junction');
    const found = await findSkills(join(dir, 'pack'));
    expect(found.map((f) => basename(f)).sort()).toEqual(['review', 'tests']);
    const to = join(dir, 'p', '.claude', 'skills');
    await addSkills(found, to);
    expect(readFileSync(join(to, 'review', 'help', 'a.md'), 'utf8')).toBe('a');
    expect(existsSync(join(to, 'review', 'link'))).toBe(false);
    await expect(addSkills(found, to)).rejects.toMatchObject({ code: 'exists' });
  });
  it('removes the folder of a skill with its copy for another AI, and nothing else', async () => {
    const a = skill(join('p', '.claude', 'skills', 'review'));
    skill(join('p', '.agents', 'skills', 'review'));
    skill(join('p', '.claude', 'skills', 'other'));
    const gone: string[] = [];
    await removeKit(await partsOf(a), (p) => Promise.resolve(void gone.push(p)));
    expect(gone).toEqual([
      join(dir, 'p', '.claude', 'skills', 'review'),
      join(dir, 'p', '.agents', 'skills', 'review'),
    ]);
    const rule = put(join('p', '.claude', 'rules', 'git.md'), 'x');
    expect(await partsOf(rule)).toEqual([rule]);
    await expect(partsOf(put(join('p', '.mcp.json'), '{}'))).rejects.toMatchObject({ code: 'failed' });
  });
});

describe('folders of reviews', () => {
  it('say which pull request they are for', () => {
    const sha = 'abcdef0123456789';
    for (const [repo, number] of [
      ['acme/shop', 42],
      ['Earth-Tab/earthtab_pos-2', 7],
      ['a/b.c', 1],
    ] as const)
      expect(reviewOf(join('x', copyName(repo, number, sha)))).toEqual({
        repo,
        number,
        sha: sha.slice(0, 12),
      });
    expect(reviewOf(join('work', 'shop'))).toBeNull();
  });
});
