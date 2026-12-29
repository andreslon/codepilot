/** The menu bar of macOS: the actions of the window, with their shortcuts, as other Mac apps have them. */
import { Menu, shell, type MenuItemConstructorOptions } from 'electron';
import type { MenuAction } from '../shared/contract';
import type en from '../renderer/i18n/en.json';

type Text = (typeof en)['system']['menu'];

/**
 * The window already handles every shortcut, so the menu only shows them: registering them here too
 * would run each action twice, or take keys that the terminal needs.
 */
export function setMenu(text: Text, run: (action: MenuAction) => void): void {
  if (process.platform !== 'darwin') return Menu.setApplicationMenu(null);
  const item = (action: MenuAction, label: string, accelerator?: string): MenuItemConstructorOptions => ({
    label,
    click: () => run(action),
    ...(accelerator ? { accelerator, registerAccelerator: false } : {}),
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
      { role: 'editMenu' },
      {
        label: text.view,
        submenu: [
          item('commands', text.commands, 'Shift+Cmd+P'),
          item('files', text.files, 'Cmd+P'),
          item('search', text.search, 'Shift+Cmd+F'),
          item('spaces', text.spaces, 'Cmd+O'),
          sep,
          item('side', text.side, 'Cmd+B'),
          item('panel', text.panel, 'Cmd+J'),
          item('changes', text.changes, 'Shift+Cmd+G'),
          sep,
          item('right', text.right, 'Cmd+\\'),
          item('down', text.down, 'Shift+Cmd+\\'),
          sep,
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
          item('settings', text.settings, 'Cmd+,'),
          sep,
          item('next', text.next, 'Ctrl+Tab'),
          item('previous', text.previous, 'Shift+Ctrl+Tab'),
        ],
      },
      { role: 'windowMenu' },
      {
        role: 'help',
        label: text.help,
        submenu: [
          item('tour', text.tour),
          item('keys', text.keys, 'F1'),
          item('log', text.log),
          sep,
          {
            label: text.site,
            click: () => void shell.openExternal('https://github.com/andreslon/codepilot'),
          },
        ],
      },
    ]),
  );
}
