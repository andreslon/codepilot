/** The app itself, its settings and themes. */
import { homedir } from 'node:os';
import { listThemes, readTheme } from '../themes';

import type { Context, Group } from './context';
import type { Guard } from './guard';

export function appCommands(
  c: Context,
  g: Guard,
): Group<'app'> & Group<'settings'> & Group<'themes'> & Group<'update'> {
  const { store, system } = c;
  return {
    'app.info': () => ({
      language: system.language(),
      platform: process.platform,
      version: system.version,
      home: homedir(),
      branches: c.branches,
    }),
    'app.openExternal': ({ url }) => system.openExternal(url),
    'app.reveal': ({ path }) => system.reveal(g.editable(path)),
    'app.log': ({ level, text }) => system.log.write(level, text),
    'app.showLog': () => system.reveal(system.log.path),
    'app.awake': ({ on }) => system.awake(on),
    'app.copy': ({ text }) => system.copy(text),
    'app.paste': () => system.pasted(),
    'update.state': () => system.updates.state,
    'update.check': () => system.updates.check(true),
    'update.install': ({ when }) => system.updates.install(when),
    'settings.get': () => store.settings,
    'settings.set': (patch) => {
      const settings = store.setSettings(patch);
      if (patch.look) system.look(patch.look);
      if (patch.language) c.menu();
      return settings;
    },
    'themes.list': () => listThemes(),
    'themes.read': ({ id }) => readTheme(id),
  };
}
