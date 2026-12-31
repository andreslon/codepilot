/** What the commands need from the app, and the sessions as they are now. */
import { join } from 'node:path';
import type { Command, Events, Input, Outputs, Project, Session, Settings } from '../../shared/contract';
import type { GitHub } from '../github';
import type { Log } from '../log';
import type { Changed, Found, Order, Query } from '../search';
import { buildSessions, findLinks } from '../sessions';
import type { Store } from '../store';
import type { Terminals } from '../terminals';
import type { Updater } from '../updater';
import type { UsageIndex } from '../usage/usage';

export type Look = NonNullable<Settings['look']>;
export interface System {
  language: () => 'en' | 'es';
  version: string;
  openExternal: (url: string) => Promise<void>;
  reveal: (path: string) => void;
  log: Log;
  trash: (path: string) => Promise<void>;
  /** The dialog of the system to choose folders or a file. */
  pick: (o: Input<'fs.pick'>) => Promise<string[]>;
  /** New versions of the app. */
  updates: Pick<Updater, 'state' | 'check' | 'install'>;
  /** Writes a text in the clipboard of the system. */
  copy: (text: string) => void;
  /** The text of the clipboard, or null when it holds a picture. */
  pasted: () => Promise<string | null>;
  /** Keeps the screen on, and says whether it does. */
  awake: (on: boolean) => boolean;
  /** Colors of the window itself. */
  look: (colors: Look) => void;
  github: {
    client: () => GitHub | null;
    connect: (token: string) => Promise<string>;
    disconnect: () => void;
  };
}
export interface Context {
  /** File with the settings that keep Claude Code from signing. */
  unsigned: string;
  store: Store;
  terms: Terminals;
  usage: UsageIndex;
  system: System;
  /** Copies of pull requests, in a folder for each project. */
  worktrees: string;
  /** Branches where an AI works apart from the person, in a folder for each project. Hooks run there. */
  branches: string;
  replace: (order: Order) => Promise<Changed[]>;
  search: (query: Query) => Promise<Found>;
  changed: () => void;
  /** Tells the interface how far a clone is. */
  cloneProgress: (p: Events['clone.progress']) => void;
  /** Writes the menu bar again, in the language now chosen. */
  menu: () => void;
  /** Reports changes of this folder from now on. */
  watch: (folder: string) => void;
}
export type Handlers = { [C in Command]: (input: Input<C>) => Promise<Outputs[C]> | Outputs[C] };

/** The handlers whose name starts with `P.`. A missing one does not compile. */
export type Group<P extends string> = {
  [C in Command as C extends `${P}.${string}` ? C : never]: Handlers[C];
};

type Sources = Pick<Context, 'store' | 'terms' | 'usage' | 'worktrees' | 'branches'>;
/** Projects with the folder of their copies, so a review stays in the project where it started. */
const extended = new WeakMap<Project[], Project[]>();
export function owners(c: Sources): Project[] {
  const { projects } = c.store;
  const list =
    extended.get(projects) ??
    projects.map((p) => ({
      ...p,
      folders: [...p.folders, join(c.worktrees, p.id), join(c.branches, p.id)],
    }));
  extended.set(projects, list);
  return list;
}
export function sessionsNow(c: Sources): Session[] {
  const records = c.usage.all();
  for (const l of findLinks(records, c.terms.list())) c.terms.link(l.term, l.session);
  return buildSessions(records, c.terms.list(), owners(c), (id) => c.terms.quietFor(id));
}
