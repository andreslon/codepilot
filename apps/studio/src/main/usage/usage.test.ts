import { appendFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'bun:test';
import type { FileRecord } from './record';
import { findSessions, update } from './scan';
import { summarize } from './summary';

let dir = '';
beforeEach(() => (dir = mkdtempSync(join(tmpdir(), 'studio-usage-'))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));
const line = (o: object) => `${JSON.stringify(o)}\n`;
const at = '2026-12-10T15:00:00Z';
const reply = (id: string, out: number, extra: object = {}) =>
  line({
    type: 'assistant',
    timestamp: at,
    cwd: dir,
    message: {
      id,
      model: 'opus',
      usage: {
        output_tokens: out,
        input_tokens: 1,
        cache_read_input_tokens: 90,
        cache_creation_input_tokens: 9,
      },
      content: [],
    },
    ...extra,
  });
const sources = () => ({ claude: join(dir, 'claude'), codex: join(dir, 'codex') });

async function index(old: Map<string, FileRecord> = new Map()) {
  const out = new Map<string, FileRecord>();
  for (const f of await findSessions(sources())) out.set(f.file, await update(old.get(f.file), f));
  return out;
}

it('counts each reply once, reads only what was added and joins subagents', async () => {
  const folder = join(dir, 'claude', 'x');
  mkdirSync(join(folder, 's1', 'subagents'), { recursive: true });
  const file = join(folder, 's1.jsonl');
  const half = reply('m2', 50);
  writeFileSync(
    file,
    line({ type: 'user', timestamp: at, cwd: dir, message: { content: 'please add payments' } }) +
      line({ type: 'user', timestamp: at, isMeta: true, message: { content: 'hidden' } }) +
      line({ type: 'api-request-blob', message: { type: 'user' } }) +
      reply('m1', 10) +
      reply('m1', 30) +
      half.slice(0, 20),
  );
  writeFileSync(join(folder, 's1', 'subagents', 'agent-1.jsonl'), reply('z', 7, { isSidechain: true }));
  const first = await index();
  expect(Object.values(first.get(file)?.days ?? {})[0]?.opus).toEqual([30, 1, 90, 9, 1]);
  expect(first.get(file)?.context).toBe(100);

  appendFileSync(
    file,
    half.slice(20) +
      line({ type: 'ai-title', aiTitle: 'Payments' }) +
      line({ type: 'cost-state', totalCostUSD: 1.5 }),
  );
  const second = await index(first);
  expect(second.get(file)).toMatchObject({ title: 'Payments', cost: 1.5 });

  const u = summarize([...second.values()], [{ id: 'p', name: 'Shop', folders: [dir] }], {
    days: 7,
    now: Date.parse('2026-12-12T12:00:00Z'),
  });
  expect(u.totals).toMatchObject({ sessions: 1, prompts: 1, output: 87, cost: 1.5, costSessions: 1 });
  expect(u.projects).toEqual([
    { id: 'p', name: 'Shop', sessions: 1, prompts: 1, output: 87, byDay: [0, 0, 0, 0, 87, 0, 0] },
  ]);
  expect(u.days).toHaveLength(7);
  expect(u.hours.flat().reduce((a, b) => a + b)).toBe(1);
  expect(summarize([...second.values()], [], { days: 7, projectId: 'p' }).totals.sessions).toBe(0);
});

it('reads Codex sessions from running totals', async () => {
  const id = '0199a213-81c0-7800-8aa1-bbab2a035a53';
  mkdirSync(join(dir, 'codex', '2026', '12', '10'), { recursive: true });
  const total = (out: number, input: number, cached: number) =>
    line({
      timestamp: at,
      type: 'event_msg',
      payload: {
        type: 'token_count',
        info: {
          total_token_usage: { output_tokens: out, input_tokens: input, cached_input_tokens: cached },
          last_token_usage: { input_tokens: 500 },
        },
      },
    });
  writeFileSync(
    join(dir, 'codex', '2026', '12', '10', `rollout-2026-12-10T15-00-00-${id}.jsonl`),
    line({ timestamp: at, type: 'session_meta', payload: { id, cwd: dir, git: { branch: 'dev' } } }) +
      line({ timestamp: at, type: 'turn_context', payload: { model: 'gpt-x' } }) +
      line({ timestamp: at, type: 'event_msg', payload: { type: 'user_message', message: 'review it' } }) +
      line({
        timestamp: at,
        type: 'response_item',
        payload: {
          type: 'function_call',
          name: 'shell',
          call_id: 'c',
          arguments: '{"command":["ls","-la"]}',
        },
      }) +
      total(10, 100, 40) +
      total(10, 100, 40) +
      total(25, 300, 200),
  );
  const [r] = [...(await index()).values()];
  expect(r).toMatchObject({
    ai: 'codex',
    id,
    branch: 'dev',
    model: 'gpt-x',
    context: 500,
    open: { c: 'shell: ls -la' },
  });
  expect(Object.values(r?.days ?? {})[0]?.['gpt-x']).toEqual([25, 100, 200, 0, 2]);
});
