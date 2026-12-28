/** Tells the person that a session stopped, when the window is behind others. */
import { Notification } from 'electron';
import type { Session } from '../shared/contract';

export class Attention {
  private before = new Map<string, Session['state']>();
  constructor(
    private readonly o: {
      wanted: () => boolean;
      text: (state: 'waiting' | 'ready') => string;
      open: (id: string) => void;
    },
  ) {}

  check(sessions: Session[]): void {
    for (const s of sessions) {
      if (this.before.get(s.id) !== 'working') continue;
      if (s.state === 'waiting' || (s.state === 'ready' && s.prompts > 0)) this.tell(s, s.state);
    }
    this.before = new Map(sessions.map((s) => [s.id, s.state]));
  }
  private tell(s: Session, state: 'waiting' | 'ready'): void {
    if (!this.o.wanted() || !Notification.isSupported()) return;
    const n = new Notification({ title: s.title, body: this.o.text(state) });
    n.on('click', () => this.o.open(s.id));
    n.show();
  }
}
