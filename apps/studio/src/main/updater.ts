/**
 * New versions come from the releases of the repository on GitHub. On Windows (the installer) and on
 * Linux (the AppImage) the app downloads them and replaces itself. macOS only lets an app replace
 * itself when Apple signed it, and a .deb belongs to the package manager: there the person downloads it.
 */
import { app, net } from 'electron';
import { autoUpdater, type UpdateInfo } from 'electron-updater';
import type { Settings, UpdateState } from '../shared/contract';
import type { Log } from './log';
import { installerFor, newer } from './versions';

const REPO = 'andreslon/codepilot';
const FIRST = 15_000;
const EVERY = 4 * 3600_000;

export class Updater {
  state: UpdateState = {
    phase: 'idle',
    version: null,
    percent: 0,
    manual: !Updater.replaces(),
    url: null,
    onQuit: false,
    later: false,
  };
  private timers: ReturnType<typeof setTimeout>[] = [];

  constructor(private o: { mode: () => Settings['updates']; send: (s: UpdateState) => void; log: Log }) {}

  /** Whether this copy of the app can replace itself. */
  static replaces(): boolean {
    return process.platform === 'win32' || (process.platform === 'linux' && !!process.env.APPIMAGE);
  }

  start(): void {
    // A copy built from the source has no release to follow.
    if (!app.isPackaged) return;
    if (!this.state.manual) this.listen();
    this.timers.push(setTimeout(() => void this.check(false), FIRST));
    this.timers.push(setInterval(() => void this.check(false), EVERY));
  }
  stop(): void {
    for (const t of this.timers) clearTimeout(t);
  }

  async check(asked: boolean): Promise<UpdateState> {
    if (!asked && this.o.mode() === 'off') return this.state;
    // Said later: the next check shows it again, without downloading it twice.
    if (this.state.phase === 'ready' || this.state.phase === 'available') {
      if (!asked) this.set({ later: false });
      if (this.state.phase === 'ready') return this.state;
    }
    if (this.state.phase === 'checking' || this.state.phase === 'downloading') return this.state;
    try {
      if (this.state.manual) await this.checkRelease();
      else {
        autoUpdater.autoDownload = true;
        autoUpdater.autoInstallOnAppQuit = this.o.mode() === 'auto';
        await autoUpdater.checkForUpdates();
      }
    } catch (e) {
      this.o.log.write('warn', `update: ${(e as Error).message}`);
      this.set({ phase: 'error' });
    }
    return this.state;
  }

  install(when: 'now' | 'quit' | 'later'): void {
    if (when === 'later') return this.set({ later: true });
    if (this.state.manual) return;
    if (this.state.phase !== 'ready') return;
    if (when === 'quit') {
      autoUpdater.autoInstallOnAppQuit = true;
      return this.set({ onQuit: true, later: true });
    }
    // Closes the windows first, so every part of the app ends as when the person closes it.
    setImmediate(() => autoUpdater.quitAndInstall(false, true));
  }

  private set(patch: Partial<UpdateState>): void {
    this.state = { ...this.state, ...patch };
    this.o.send(this.state);
  }

  private listen(): void {
    autoUpdater.logger = null;
    autoUpdater.on('checking-for-update', () => this.set({ phase: 'checking' }));
    autoUpdater.on('update-not-available', () => this.set({ phase: 'latest' }));
    autoUpdater.on('update-available', (info: UpdateInfo) =>
      this.set({ phase: 'downloading', version: info.version, percent: 0, url: this.page(info.version) }),
    );
    autoUpdater.on('download-progress', (p) => this.set({ percent: Math.round(p.percent) }));
    autoUpdater.on('update-downloaded', (info: UpdateInfo) => {
      const auto = this.o.mode() === 'auto';
      this.set({ phase: 'ready', version: info.version, percent: 100, onQuit: auto, later: false });
    });
    autoUpdater.on('error', (e: Error) => {
      this.o.log.write('warn', `update: ${e.message}`);
      this.set({ phase: 'error' });
    });
  }

  /** Only reads the public list of releases: no token goes with it. */
  private async checkRelease(): Promise<void> {
    this.set({ phase: 'checking' });
    const r = await net.fetch(`https://api.github.com/repos/${REPO}/releases/latest`, {
      headers: { Accept: 'application/vnd.github+json' },
      signal: AbortSignal.timeout(20_000),
    });
    if (!r.ok) throw new Error(`releases ${r.status}`);
    const release = (await r.json()) as { tag_name?: string; assets?: { name: string }[] };
    const version = String(release.tag_name ?? '').replace(/^v/, '');
    if (!/^\d+\.\d+\.\d+/.test(version) || !newer(version, app.getVersion()))
      return this.set({ phase: 'latest' });
    const file = installerFor(
      (release.assets ?? []).map((a) => a.name),
      process.platform,
      process.arch,
    );
    const url = file
      ? `https://github.com/${REPO}/releases/download/v${version}/${encodeURIComponent(file)}`
      : this.page(version);
    this.set({ phase: 'available', version, url, later: false });
  }

  private page(version: string): string {
    return `https://github.com/${REPO}/releases/tag/v${version}`;
  }
}
