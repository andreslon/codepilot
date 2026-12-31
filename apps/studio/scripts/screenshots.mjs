/**
 * Takes the screenshots of the documentation with made-up projects and sessions, never with yours.
 * It builds a demo home in a temporary folder, opens the built app there, and saves the pictures in docs/images.
 *
 *   bun run build && bun scripts/screenshots.mjs
 *
 * It also records docs/images/demo.gif, a short tour of the app. Joining the frames needs Python 3 with Pillow;
 * without it the pictures are still saved and the GIF is skipped.
 */
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, '..', '..', 'docs', 'images');
const demo = mkdtempSync(join(tmpdir(), 'codepilot-demo-'));
const home = join(demo, 'home');
const code = join(home, 'code');
const PORT = 9400 + Math.floor(Math.random() * 400);
const DAY = 86_400_000;
const now = Date.now();

const write = (path, text) => {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
};
const git = (cwd, ...args) =>
  execFileSync('git', args, {
    cwd,
    stdio: 'ignore',
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: 'Demo',
      GIT_AUTHOR_EMAIL: 'demo@example.com',
      GIT_COMMITTER_NAME: 'Demo',
      GIT_COMMITTER_EMAIL: 'demo@example.com',
    },
  });

// Spaces: one with real code and changes, the others to fill the lists.
const SPACES = [
  ['shop', 'Shop'],
  ['mobile-app', 'Mobile app'],
  ['search-api', 'Search api'],
  ['payments', 'Payments'],
  ['design-tokens', 'Design tokens'],
  ['billing-worker', 'Billing worker'],
];
const SKILL = `---\nname: run-tests\ndescription: Runs the tests of the project and reports what fails.\n---\n\nRun \`bun test\` and report each failure with its file and line.\n`;
for (const [dir, name] of SPACES) {
  const p = join(code, dir);
  write(join(p, 'README.md'), `# ${name}\n`);
  write(join(p, 'CLAUDE.md'), `# ${name}\n\nBuild with \`bun run build\`. Test with \`bun test\`.\n`);
  write(
    join(p, 'package.json'),
    `${JSON.stringify({ name: dir, private: true, scripts: { test: 'bun test' } }, null, 2)}\n`,
  );
  write(join(p, '.claude', 'skills', 'run-tests', 'SKILL.md'), SKILL);
  git(p, 'init', '-q', '-b', 'main');
}
const shop = join(code, 'shop');
write(
  join(shop, 'src', 'orders', 'cancel.ts'),
  `import { db } from '../db';\nimport type { Order } from './types';\n\n/** Cancels one order. An order that was already sent cannot be cancelled. */\nexport async function cancelOrder(id: string): Promise<Order> {\n  const order = await db.orders.get(id);\n  if (order.status === 'sent') throw new Error(\`Order \${id} was already sent\`);\n  return db.orders.update(id, { status: 'cancelled' });\n}\n`,
);
write(
  join(shop, 'src', 'orders', 'types.ts'),
  `export interface Order {\n  id: string;\n  status: 'open' | 'sent' | 'cancelled';\n}\n`,
);
write(join(shop, 'src', 'db.ts'), `export const db = globalThis.db;\n`);
write(
  join(shop, 'tests', 'cancel.test.ts'),
  `import { expect, test } from 'bun:test';\n\ntest('cancels an open order', () => expect(true).toBe(true));\n`,
);
for (const [dir] of SPACES) {
  git(join(code, dir), 'add', '-A');
  git(join(code, dir), 'commit', '-q', '-m', 'Start');
}
git(shop, 'switch', '-q', '-c', 'feat/cancel-batch');
// The changes of the branch: one new file and one changed.
write(
  join(shop, 'src', 'orders', 'cancelMany.ts'),
  `import { cancelOrder } from './cancel';\n\n/** Cancels several orders. One failure does not stop the others. */\nexport async function cancelMany(ids: string[]) {\n  const results = await Promise.allSettled(ids.map(cancelOrder));\n  return results.map((r, i) => ({ id: ids[i], ok: r.status === 'fulfilled' }));\n}\n`,
);
write(
  join(shop, 'src', 'orders', 'types.ts'),
  `export interface Order {\n  id: string;\n  status: 'open' | 'sent' | 'cancelled';\n}\n\nexport interface CancelResult {\n  id: string;\n  ok: boolean;\n}\n`,
);

// Sessions of Claude Code, spread over the last weeks.
const TITLES = {
  shop: [
    'Explain the checkout flow',
    'Add a coupon field',
    'Fix the cart total',
    'Cancel orders in batch',
    'Order history page',
    'Email receipts',
    'Stock alerts',
    'Gift cards',
    'Shipping rates',
  ],
  'mobile-app': ['Dark mode for settings', 'Offline cart'],
  'search-api': ['Speed up the index', 'Synonyms for search'],
  payments: ['Retry failed charges', 'Refunds by email'],
  'design-tokens': ['Spacing scale', 'Export to CSS variables'],
  'billing-worker': ['Invoices in PDF', 'Monthly report'],
};
const MODELS = ['claude-opus-5-6', 'claude-sonnet-5-6'];
let n = 0;
const line = (o) => `${JSON.stringify(o)}\n`;
function session(dir, title, at, { branch = 'main', model = MODELS[n % 2], answer } = {}) {
  const cwd = join(code, dir);
  const id = `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
  const ts = (ms) => new Date(at + ms).toISOString();
  const usage = (output) => ({
    output_tokens: output,
    input_tokens: 40,
    cache_read_input_tokens: 36_000,
    cache_creation_input_tokens: 1_700,
  });
  const reply = (ms, content, output) =>
    line({
      type: 'assistant',
      timestamp: ts(ms),
      cwd,
      gitBranch: branch,
      message: { id: `msg_${n}_${ms}`, model, usage: usage(output), content },
    });
  const file = (name) => join(cwd, 'src', 'orders', name);
  const tools = [
    { name: 'Read', input: { file_path: file('cancel.ts') } },
    { name: 'Write', input: { file_path: file('cancelMany.ts'), content: '' } },
    { name: 'Bash', input: { command: 'bun test' } },
  ].map((t, i) => ({ type: 'tool_use', id: `tool_${n}_${i}`, ...t }));
  const text =
    line({
      type: 'user',
      timestamp: ts(0),
      cwd,
      gitBranch: branch,
      message: { role: 'user', content: title },
    }) +
    line({ type: 'ai-title', aiTitle: title }) +
    reply(
      4_000,
      [{ type: 'text', text: 'I will read how one order is cancelled today and build on it.' }, ...tools],
      1_800 + (n % 5) * 900,
    ) +
    line({
      type: 'user',
      timestamp: ts(9_000),
      cwd,
      message: {
        role: 'user',
        content: tools.map((t) => ({ type: 'tool_result', tool_use_id: t.id, content: 'ok' })),
      },
    }) +
    reply(
      20_000,
      [{ type: 'text', text: answer ?? 'Done. The tests pass. Nothing was committed.' }],
      2_400 + (n % 3) * 1_100,
    );
  const path = join(home, '.claude', 'projects', cwd.replace(/[^a-zA-Z0-9]/g, '-'), `${id}.jsonl`);
  write(path, text);
  // A file that changed a moment ago looks like a session open in another window.
  const end = new Date(at + 20_000);
  utimesSync(path, end, end);
}
let day = 0;
for (const [dir, titles] of Object.entries(TITLES))
  for (const [i, title] of titles.entries()) {
    day = (day + 5) % 29;
    session(dir, title, now - (day + 1) * DAY - i * 3_600_000);
  }
// The ones on top: the most recent, and the one on screen.
session('search-api', 'Speed up the index', now - DAY + 3_600_000);
session('mobile-app', 'Dark mode for settings', now - DAY);
session('shop', 'Cancel orders in batch', now - 15 * 60_000, {
  branch: 'feat/cancel-batch',
  model: MODELS[0],
  answer: [
    'Done. `cancelMany` cancels each order on its own and returns what happened with each one:',
    '',
    '- An order that was **already sent** is reported and does not stop the others.',
    '- The rules stay in `cancelOrder`, so there is one place to change them.',
    '',
    'The 3 tests pass. Nothing was committed.',
  ].join('\n'),
});

// The app: the spaces, with the welcome and the tour already seen.
const data = join(demo, 'data');
write(
  join(data, 'studio.json'),
  JSON.stringify({
    settings: { welcomed: false, toured: true, ai: 'claude', language: 'en' },
    projects: SPACES.map(([dir, name]) => ({
      id: dir,
      name,
      folders: [join(code, dir)],
      ai: null,
      ...(dir === 'shop'
        ? {
            tasks: [
              { name: 'Fix the lint', prompt: 'Run the linter, fix every error, and run the tests.' },
              { name: 'Write tests', prompt: 'Add tests for the code changed in this branch.' },
              {
                name: 'Release notes',
                prompt: 'Write the release notes from the commits since the last tag.',
              },
            ],
            budget: { tokens: 60_000, per: 'week' },
          }
        : {}),
    })),
    dismissed: [],
    github: null,
  }),
);

// Opening a session continues it, so a quiet stand-in takes the place of the real Claude Code.
const fake = join(demo, 'bin');
mkdirSync(fake, { recursive: true });
writeFileSync(join(fake, 'claude'), '#!/bin/sh\nexec sleep 3600\n', { mode: 0o755 });
// A shell with a plain prompt: the profile of the system shows the name of the computer and of the person.
// The app also runs it with -c to read the PATH, so only a terminal gets the interactive shell.
writeFileSync(
  join(fake, 'shell'),
  '#!/bin/sh\nexport PS1="$ "\n[ "$*" = "-l" ] && exec /bin/sh --noprofile --norc -i\nexec /bin/sh "$@"\n',
  { mode: 0o755 },
);

// The binary itself: the launcher in node_modules/.bin needs node, which the short PATH leaves out.
const electron = createRequire(import.meta.url)('electron');
const app = spawn(electron, ['.', `--user-data-dir=${data}`, `--remote-debugging-port=${PORT}`], {
  cwd: root,
  env: {
    ...process.env,
    HOME: home,
    USERPROFILE: home,
    CLAUDE_CONFIG_DIR: join(home, '.claude'),
    SHELL: join(fake, 'shell'),
    PATH: [fake, '/usr/local/bin', '/usr/bin', '/bin', '/usr/sbin', '/sbin'].join(':'),
  },
  stdio: 'ignore',
});

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let page;
for (let i = 0; i < 60 && !page; i++) {
  await sleep(500);
  page = await fetch(`http://localhost:${PORT}/json/list`)
    .then((r) => r.json())
    .then((l) => l.find((p) => p.type === 'page'))
    .catch(() => undefined);
}
if (!page) throw new Error('The app did not open');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let seq = 0;
const waiting = new Map();
ws.onmessage = (m) => {
  const d = JSON.parse(m.data);
  waiting.get(d.id)?.(d);
  waiting.delete(d.id);
};
const send = (method, params = {}) =>
  new Promise((r) => {
    const id = ++seq;
    waiting.set(id, r);
    ws.send(JSON.stringify({ id, method, params }));
  });
const run = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.result?.exceptionDetails)
    throw new Error(r.result.exceptionDetails.exception?.description ?? expression);
  return r.result?.result?.value;
};
const click = (selector) => run(`document.querySelector(${JSON.stringify(selector)})?.click()`);
/** Clicks the first element of the kind whose text starts this way. */
const clickText = (text, kinds = 'button, [role=tab], [role=treeitem], a') =>
  run(
    `[...document.querySelectorAll(${JSON.stringify(kinds)})].find((b) => b.innerText.trim().startsWith(${JSON.stringify(text)}))?.click()`,
  );
/** The pictures are 1440 by 900 whatever the scale of the screen. */
let SHOT = { format: 'png' };
const frames = join(demo, 'frames');
mkdirSync(frames, { recursive: true });
let frameCount = 0;
/** One picture of the GIF. */
const frame = async () => {
  await sleep(1200);
  const { result } = await send('Page.captureScreenshot', SHOT);
  writeFileSync(
    join(frames, `${String(++frameCount).padStart(2, '0')}.png`),
    Buffer.from(result.data, 'base64'),
  );
};
const key = async (k, code = k, vk = 0) => {
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code, windowsVirtualKeyCode: vk });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk });
};
const shot = async (name) => {
  await sleep(1500);
  const { result } = await send('Page.captureScreenshot', SHOT);
  writeFileSync(join(out, `${name}.png`), Buffer.from(result.data, 'base64'));
  process.stdout.write(`docs/images/${name}.png\n`);
};

try {
  await send('Emulation.setDeviceMetricsOverride', {
    width: 1440,
    height: 900,
    // 0 keeps the scale of the screen. Forcing 1 on a Retina screen leaves the terminal drawn at half size.
    deviceScaleFactor: 0,
    mobile: false,
  });
  const ratio = await run('window.devicePixelRatio');
  SHOT = { format: 'png', clip: { x: 0, y: 0, width: 1440, height: 900, scale: 1 / ratio } };
  // The first run, from its first step to the tour, which Escape closes.
  for (let i = 0; i < 40 && !(await run(`Boolean(document.querySelector('.welcome .steps'))`)); i++)
    await sleep(500);
  await shot('welcome');
  for (const step of ['Continue', 'Continue', 'Continue', 'Start']) {
    await clickText(step);
    await sleep(700);
  }
  await run(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
  await clickText('Skip');
  // Sessions and usage are read in the background.
  for (let i = 0; i < 40; i++) {
    if (await run(`document.body.innerText.includes('Cancel orders in batch')`)) break;
    await sleep(500);
  }
  await sleep(2500);
  await click('[data-tour=home]');
  await shot('home');

  await click('.spacebar .space[title^="Shop"]');
  await sleep(1500);
  // From the tree, so it opens as a file and not as a difference.
  for (const name of ['src', 'orders', 'cancelMany.ts']) {
    await clickText(name, '[role=tree] [role=treeitem]');
    await sleep(500);
  }
  await sleep(800);
  await clickText('Cancel orders in batch');
  await sleep(800);
  // The file on the left and the session on the right, as people work.
  await run(`(() => {
    const tab = [...document.querySelectorAll('.tab')].find((t) => t.innerText.includes('Cancel orders in batch'));
    const r = tab.getBoundingClientRect();
    tab.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: r.x + 10, clientY: r.y + 10 }));
  })()`);
  await sleep(400);
  await clickText('Split to the right', 'button, [role=menuitem]');
  await sleep(600);
  await clickText('Conversation');
  await sleep(800);
  await shot('workbench');

  // A shell in a space lights its tile. The page below does not show the prompt.
  await clickText('Terminal', 'header button');
  await sleep(1500);
  await click('.rail [data-tour=sessions]');
  await sleep(1200);
  await shot('sessions');

  await click('.spacebar [data-tour=usage]');
  await sleep(800);
  await clickText('30 days');
  await shot('usage');

  // The GIF: a short walk through what a day with the app looks like.
  await click('[data-tour=home]');
  await frame();
  await click('.spacebar .space[title^="Shop"]');
  await sleep(800);
  await click('.rail [data-tour=projects]');
  await frame();
  await click('.rail [data-tour=sessions]');
  await frame();
  await clickText('In a new branch');
  await sleep(500);
  await frame();
  await key('Escape', 'Escape', 27);
  await click('.rail [data-tour=git]');
  await sleep(800);
  await frame();
  await clickText('types.ts', 'button');
  await sleep(800);
  await click('.rail [data-tour=projects]');
  await sleep(800);
  await clickText('Ask the AI');
  await sleep(400);
  await send('Input.insertText', { text: 'Also export a type for the list of results.' });
  await frame();
  await key('Escape', 'Escape', 27);
  await click('[data-tour=space-usage]');
  await frame();
  await run(`(() => {
    const t = document.querySelector('.spacebar .space[title^="Shop"]');
    const r = t.getBoundingClientRect();
    t.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: r.x + 30, clientY: r.y + 20 }));
  })()`);
  await frame();
  await key('Escape', 'Escape', 27);
  await click('[data-tour=home]');
  await frame();
  try {
    execFileSync('python3', [
      '-c',
      [
        'import sys, glob',
        'from PIL import Image',
        'files = sorted(glob.glob(sys.argv[1] + "/*.png"))',
        'pics = [Image.open(f).convert("RGB").resize((960, 600), Image.LANCZOS) for f in files]',
        'pics = [p.quantize(colors=128, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE) for p in pics]',
        'pics[0].save(sys.argv[2], save_all=True, append_images=pics[1:], duration=2200, loop=0, optimize=True)',
      ].join('\n'),
      frames,
      join(out, 'demo.gif'),
    ]);
    process.stdout.write('docs/images/demo.gif\n');
  } catch {
    process.stdout.write('Skipped docs/images/demo.gif: it needs Python 3 with Pillow.\n');
  }
} finally {
  ws.close();
  app.kill();
  await sleep(1000);
  rmSync(demo, { recursive: true, force: true });
}
