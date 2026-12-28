/** The GitHub account. The system encrypts the tokens. Without a real keychain it stays in memory only. */
import { safeStorage } from 'electron';
import { StudioError } from './errors';
import { GitHub } from './github';
import type { Store } from './store';

const canStore = (): boolean =>
  safeStorage.isEncryptionAvailable() &&
  (process.platform !== 'linux' || safeStorage.getSelectedStorageBackend() !== 'basic_text');

export class Account {
  client: GitHub | null = null;
  constructor(
    private readonly store: Store,
    /** Another address of the API, for tests. */
    private readonly base?: string,
  ) {
    if (!store.github || !canStore()) return;
    try {
      const tokens = store.github.secrets.map((s) => safeStorage.decryptString(Buffer.from(s, 'base64')));
      this.client = new GitHub(tokens, store.github.login, base);
    } catch {
      // The keychain can be locked today and open tomorrow, so the saved tokens stay.
    }
  }
  /** Adds a token of the same account. One of another account replaces them. */
  async connect(token: string): Promise<string> {
    const login = await new GitHub([token], '', this.base).whoami();
    const had = this.client?.login === login ? this.client.tokens : [];
    const good = await Promise.all(had.map((t) => this.works(t)));
    const tokens = [...new Set([token, ...had.filter((_, i) => good[i])])];
    this.client = new GitHub(tokens, login, this.base);
    this.store.setGithub(
      canStore()
        ? { login, secrets: tokens.map((t) => safeStorage.encryptString(t).toString('base64')) }
        : null,
    );
    return login;
  }
  /** Only a rejected token is bad: without a connection nobody knows. */
  private works(token: string): Promise<boolean> {
    return new GitHub([token], '', this.base).whoami().then(
      () => true,
      (e: unknown) => !(e instanceof StudioError && e.code === 'badToken'),
    );
  }
  disconnect(): void {
    this.client = null;
    this.store.setGithub(null);
  }
}
