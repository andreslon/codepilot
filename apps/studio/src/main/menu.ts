/** The menu bar of macOS: the actions of the window, with their shortcuts. */
import { Menu, shell, type MenuItemConstructorOptions } from 'electron';
import type { MenuAction } from '../shared/contract';
import type en from '../renderer/i18n/en.json';

type Text = (typeof en)['system']['menu'];
const SITE = 'https://github.com/andreslon/codepilot';

/**
 * The window already handles every shortcut, so the menu only shows them: registering them here too
 * would run each action twice, or take keys that the terminal needs.
 */
export function setMenu(text: Text, run: (action: MenuAction) => void, language: 'auto' | 'en' | 'es'): void {
  if (process.platform !== 'darwin') return Menu.setApplicationMenu(null);
  const item = (action: MenuAction, label: string, accelerator?: string): MenuItemConstructorOptions => ({
    label,
    click: () => run(action),
    ...(accelerator ? { accelerator, registerAccelerator: false } : {}),
  });
  const link = (label: string, url: string): MenuItemConstructorOptions => ({
    label,
    click: () => void shell.openExternal(url),
  });
  const sep: MenuItemConstructorOptions = { type: 'separator' };
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      { role: 'appMenu' },
      {
        label: text.file,
        submenu: [
          item('newSpace', text.newSpace),
          item('newSession', text.newSession, 'Shift+Cmd+N'),
          item('newTerminal', text.newTerminal, 'Cmd+J'),
          sep,
          item('closeTab', text.closeTab, 'Cmd+W'),
        ],
      },
      { role: 'editMenu', label: text.edit },
      {
        label: text.view,
        submenu: [
          item('commands', text.commands, 'Shift+Cmd+P'),
          item('files', text.files, 'Cmd+P'),
          item('search', text.search, 'Shift+Cmd+F'),
          item('spaces', text.spaces, 'Cmd+O'),
          sep,
          item('side', text.side, 'Cmd+B'),
          item('panel', text.panel, 'Ctrl+`'),
          item('changes', text.changes, 'Shift+Cmd+G'),
          sep,
          item('right', text.right, 'Cmd+\\'),
          item('down', text.down, 'Shift+Cmd+\\'),
          sep,
          item('theme', text.theme),
          {
            label: text.language,
            submenu: (
              [
                ['langAuto', 'auto', text.languageAuto],
                ['langEn', 'en', 'English'],
                ['langEs', 'es', 'Español'],
              ] as const
            ).map(([action, value, label]) => ({
              label,
              type: 'radio' as const,
              checked: language === value,
              click: () => run(action),
            })),
          },
          { role: 'resetZoom' },
          { role: 'zoomIn' },
          { role: 'zoomOut' },
          sep,
          { role: 'togglefullscreen' },
        ],
      },
      {
        label: text.go,
        submenu: [
          item('home', text.home),
          item('agents', text.agents),
          item('usage', text.usage),
          sep,
          { label: text.space, enabled: false },
          item('code', text.code),
          item('sessions', text.sessions),
          item('git', text.git),
          item('terms', text.terms),
          item('pulls', text.pulls),
          item('skills', text.skills),
          item('spaceUsage', text.spaceUsage),
          sep,
          item('next', text.next, 'Ctrl+Tab'),
          item('previous', text.previous, 'Shift+Ctrl+Tab'),
          sep,
          item('settings', text.settings, 'Cmd+,'),
        ],
      },
      { role: 'windowMenu', label: text.window },
      {
        role: 'help',
        label: text.help,
        submenu: [
          item('tour', text.tour),
          item('setup', text.setup),
          item('keys', text.keys, 'F1'),
          sep,
          item('log', text.log),
          link(text.issue, `${SITE}/issues/new/choose`),
          link(text.site, SITE),
        ],
      },
    ]),
  );
}
