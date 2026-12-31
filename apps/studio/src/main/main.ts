/** Entry point: one window, its services and the bridge between them. */
import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  net,
  powerSaveBlocker,
  clipboard,
  protocol,
  screen,
  session,
  shell,
} from 'electron';
import { mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { INPUTS, type Command, type Events, type Input, type Result } from '../shared/contract';
import en from '../renderer/i18n/en.json';
import es from '../renderer/i18n/es.json';
import { Account } from './account';
import { fixPath, NO_SIGNATURE } from './ai';
import { Attention } from './attention';
import { createCommands, sessionsNow, type Look } from './commands';
import { StudioError } from './errors';
import { setCopies } from './git';
import { Log } from './log';
import { isInside } from './paths';
import { replaceInThread, Searcher } from './search';
import { Store } from './store';
import { Terminals } from './terminals';
import { setMenu } from './menu';
import { Updater } from './updater';
import { UsageIndex } from './usage/usage';
import { Watchers } from './watchers';
import { MIN, placeWindow, readWindow, saveWindow } from './window';

const ORIGIN = 'app://studio';
/** Too frequent to record, or as slow as the person who chooses. */
const QUIET = new Set<Command>(['app.log', 'term.write', 'term.resize', 'fs.pick']);
const TEXT = { en: en.system, es: es.system };

// Windows looks for programs in the current folder first, which here is a repository of anyone.
process.env.NoDefaultCurrentDirectoryInExePath = '1';
// Tests use their own profile so they never touch the real one.
if (process.env.CODEPILOT_PROFILE && !app.isPackaged) app.setPath('userData', process.env.CODEPILOT_PROFILE);
protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

let win: BrowserWindow | null = null;
const send = <E extends keyof Events>(event: E, payload: Events[E]) => {
  if (win && !win.isDestroyed()) win.webContents.send(event, payload);
};

const DARK: Look = { background: '#08090a', symbol: '#8a8f98' };
const overlay = (look: Look) => ({ color: '#00000000', symbolColor: look.symbol, height: 45 });
function openWindow(log: Log, look: Look): BrowserWindow {
  const file = join(app.getPath('userData'), 'window.json');
  const saved = readWindow(file);
  const w = new BrowserWindow({
    ...placeWindow(
      saved,
      screen.getAllDisplays().map((d) => d.workArea),
      screen.getPrimaryDisplay().workArea,
    ),
    minWidth: MIN.width,
    minHeight: MIN.height,
    backgroundColor: look.background,
    titleBarStyle: 'hidden',
    ...(process.platform === 'darwin'
      ? { trafficLightPosition: { x: 14, y: 16 } }
      : { titleBarOverlay: overlay(look) }),
    icon: join(__dirname, '..', 'build', 'icon.png'),
    webPreferences: {
      preload: join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: false,
    },
  });
  if (saved?.maximized) w.maximize();
  w.on('close', () => saveWindow(file, { ...w.getNormalBounds(), maximized: w.isMaximized() }));
  w.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  w.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith(`${ORIGIN}/`)) e.preventDefault();
  });
  // Sessions and terminals live in this process, so the interface can come back without losing them.
  let fell = 0;
  w.webContents.on('render-process-gone', (_, { reason }) => {
    log.write('error', `page process gone: ${reason}`);
    if (reason === 'clean-exit' || Date.now() - fell < 10_000) return;
    fell = Date.now();
    w.webContents.reload();
  });
  w.on('unresponsive', () => log.write('error', 'window not responding'));
  void w.loadURL(`${ORIGIN}/index.html`);
  return w;
}

/**
 * The system itself keeps the screen on, without moving the mouse: no permission is needed, and the
 * computer can still sleep when the app closes.
 */
let blocker: number | null = null;
function awake(on: boolean): boolean {
  if (on && blocker === null) blocker = powerSaveBlocker.start('prevent-display-sleep');
  if (!on && blocker !== null) {
    powerSaveBlocker.stop(blocker);
    blocker = null;
  }
  return blocker !== null;
}

/** Without a starting folder, the system opens the one of the last time. */
async function pick({ title, yes, many, extension }: Input<'fs.pick'>): Promise<string[]> {
  if (!win) return [];
  const { filePaths } = await dialog.showOpenDialog(win, {
    title,
    // macOS does not show the title.
    message: title,
    ...(yes ? { buttonLabel: yes } : {}),
    ...(extension ? { filters: [{ name: `*.${extension}`, extensions: [extension] }] } : {}),
    properties: [
      extension ? 'openFile' : 'openDirectory',
      ...(many ? (['multiSelections'] as const) : []),
      ...(extension ? [] : (['createDirectory'] as const)),
    ],
  });
  return filePaths;
}

async function start(): Promise<void> {
  await fixPath();
  const data = app.getPath('userData');
  mkdirSync(data, { recursive: true });
  const log = new Log(join(data, 'logs', 'studio.log'));
  log.write('info', `start ${app.getVersion()} ${process.platform} electron ${process.versions.electron}`);
  // Without this, Electron opens a window of the system with the error.
  process.on('uncaughtException', (e) => {
    log.write('error', `main: ${e.stack ?? e.message}`);
    send('app.problem', null);
  });
  process.on('unhandledRejection', (e) =>
    log.write('error', `main promise: ${(e as Error)?.stack ?? String(e)}`),
  );
  const store = new Store(join(data, 'studio.json'));
  const worktrees = join(data, 'worktrees');
  mkdirSync(worktrees, { recursive: true });
  setCopies(worktrees);
  const branches = join(data, 'branches');
  mkdirSync(branches, { recursive: true });
  const noSignature = join(data, 'claude-unsigned.json');
  writeFileSync(noSignature, NO_SIGNATURE);
  const language = () => {
    const l = store.settings.language;
    if (l !== 'auto') return l;
    const system = app.getPreferredSystemLanguages()[0] ?? app.getLocale();
    return system.toLowerCase().startsWith('es') ? 'es' : 'en';
  };
  const text = () => TEXT[language()];

  const root = join(__dirname, 'renderer');
  protocol.handle('app', (req) => {
    const url = new URL(req.url);
    const file = join(root, decodeURIComponent(url.pathname));
    if (url.host !== 'studio' || !isInside(root, file)) return new Response('', { status: 404 });
    return net.fetch(pathToFileURL(file).toString());
  });
  session.defaultSession.setPermissionRequestHandler((_, permission, done) =>
    done(permission === 'clipboard-sanitized-write'),
  );

  const account = new Account(store, (!app.isPackaged && process.env.CODEPILOT_GITHUB_API) || undefined);
  const attention = new Attention({
    wanted: () => store.settings.notify && !win?.isFocused(),
    text: (state) => text()[state],
    open: (id) => {
      win?.show();
      send('open.session', { id });
    },
  });

  let last = '';
  /** A session open in another program stops being so with time, without any event. */
  let elsewhere = false;
  const pushSessions = () => {
    const list = sessionsNow({ store, terms, usage, worktrees, branches });
    elsewhere = list.some((s) => s.state === 'elsewhere');
    const key = JSON.stringify(list);
    if (key === last) return;
    last = key;
    send('sessions.changed', list);
    attention.check(list);
    // The Dock, and the launcher on Linux, count the sessions that wait for the person.
    app.setBadgeCount(list.filter((s) => s.state === 'waiting').length);
  };
  const terms = new Terminals(
    (id, chunk) => send('term.data', { id, data: chunk }),
    () => {
      send('term.changed', terms.list());
      pushSessions();
    },
  );
  const home = homedir();
  const usage = new UsageIndex({
    script: join(__dirname, 'usage-worker.cjs'),
    cache: join(data, 'usage-index.json'),
    sources: {
      claude: join(process.env.CLAUDE_CONFIG_DIR ?? join(home, '.claude'), 'projects'),
      codex: join(process.env.CODEX_HOME ?? join(home, '.codex'), 'sessions'),
    },
    onChange: pushSessions,
    onStop: (e) => {
      log.write('error', `usage: ${e.stack ?? e.message}`);
      send('app.problem', null);
    },
    onProgress: (done, total) => send('usage.progress', { done, total }),
  });
  const tick = setInterval(() => {
    if (elsewhere || terms.list().some((t) => t.ai && t.alive)) pushSessions();
  }, 1000);

  const watchers = new Watchers((roots, paths) => send('files.changed', { roots, paths }));
  const searcher = new Searcher(join(__dirname, 'search-worker.cjs'));
  const updater = new Updater({
    mode: () => store.settings.updates,
    send: (s) => send('update.state', s),
    log,
  });

  const commands = createCommands({
    store,
    terms,
    usage,
    worktrees,
    branches,
    unsigned: noSignature,
    search: (query) => searcher.run(query),
    replace: (order) => replaceInThread(join(__dirname, 'search-worker.cjs'), order),
    watch: (folder) => watchers.add(folder),
    cloneProgress: (p) => send('clone.progress', p),
    menu: () => setMenu(text().menu, (action) => send('menu.run', { action }), store.settings.language),
    changed: () => {
      watchers.keep(store.projects.flatMap((p) => p.folders));
      pushSessions();
    },
    system: {
      language,
      version: app.getVersion(),
      openExternal: (url) => shell.openExternal(url),
      look: (look) => {
        win?.setBackgroundColor(look.background);
        if (process.platform !== 'darwin') win?.setTitleBarOverlay(overlay(look));
      },
      log,
      reveal: (path) => shell.showItemInFolder(path),
      trash: (path) => shell.trashItem(path),
      pick,
      copy: (text) => {
        void clipboard.writeText(text);
      },
      pasted: async () => {
        const text = await clipboard.readText();
        if (text) return text;
        const items = await clipboard.read();
        return items.some((i) => i.types.some((t) => t.startsWith('image/'))) ? null : '';
      },
      awake,
      updates: updater,
      github: {
        client: () => account.client,
        connect: (token) => account.connect(token),
        disconnect: () => account.disconnect(),
      },
    },
  });

  ipcMain.handle('studio', async (event, name: unknown, input: unknown): Promise<Result<unknown>> => {
    if (
      !event.senderFrame?.url.startsWith(`${ORIGIN}/`) ||
      typeof name !== 'string' ||
      !Object.hasOwn(INPUTS, name)
    )
      return { ok: false, code: 'failed', detail: 'rejected' };
    const command = name as Command;
    const parsed = INPUTS[command].safeParse(input);
    if (!parsed.success) {
      const detail = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join(', ');
      log.write('error', `${command} rejected: ${detail}`);
      return { ok: false, code: 'failed', detail };
    }
    const began = Date.now();
    try {
      const value = await (commands[command] as (i: unknown) => unknown)(parsed.data);
      const took = Date.now() - began;
      // The input is never recorded: it can hold tokens, messages or file contents.
      if (!QUIET.has(command)) log.write(took > 1000 ? 'warn' : 'info', `${command} ${took} ms`);
      return { ok: true, value };
    } catch (e) {
      const code = e instanceof StudioError ? e.code : 'failed';
      log.write('error', `${command} ${code}: ${(e as Error).message}`);
      return { ok: false, code, detail: (e as Error).message };
    }
  });

  // macOS needs a menu for copy, paste and quit. Elsewhere the interface has its own.
  setMenu(text().menu, (action) => send('menu.run', { action }), store.settings.language);
  win = openWindow(log, store.settings.look ?? DARK);
  updater.start();
  app.on('second-instance', () => {
    if (win?.isMinimized()) win.restore();
    win?.focus();
  });
  app.on('will-quit', () => {
    clearInterval(tick);
    updater.stop();
    watchers.keep([]);
    usage.close();
    terms.killAll();
  });
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.setAppUserModelId('io.github.andreslon.codepilot');
  app.on('window-all-closed', () => app.quit());
  void app
    .whenReady()
    .then(start)
    .catch((e: unknown) => {
      // Without a window, it would stay hidden and stop the next start.
      console.error(e);
      app.exit(1);
    });
}
