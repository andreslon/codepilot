/** Puts a theme on: variables, icons, and the editor and terminals that register here. */
import { call } from './api';
import { attempt, get, saveSettings } from './state';
import { fromVsCode, isOwn, ownTheme, type Theme } from './themes';

/** Kept here too, so the first picture of the window already has its colors. */
const SAVED = 'studio.theme';
/** The file icons are drawn for dark. These are the same colors in the light set of Catppuccin. */
const LIGHT_ICONS: Record<string, string> = {
  cad3f5: '#4c4f69',
  c6a0f6: '#8839ef',
  f5a97f: '#fe640b',
  ed8796: '#d20f39',
  '8aadf4': '#1e66f5',
  f5bde6: '#ea76cb',
  b7bdf8: '#7287fd',
  a6da95: '#40a02b',
  '8bd5ca': '#179299',
  eed49f: '#df8e1d',
  '7dc4e4': '#209fb5',
  '8087a2': '#8c8fa1',
  ee99a0: '#e64553',
  '91d7e3': '#04a5e5',
  f4dbd6: '#dc8a78',
  f0c6c6: '#dd7878',
};
const system = window.matchMedia('(prefers-color-scheme: dark)');
let now = ownTheme('midnight');
const users = new Set<(theme: Theme) => void>();
export const theme = (): Theme => now;
/** Runs now and each time the theme changes. */
export function onTheme(run: (theme: Theme) => void): void {
  users.add(run);
  run(now);
}

function show(next: Theme): void {
  now = next;
  const { style } = document.documentElement;
  style.colorScheme = next.dark ? 'dark' : 'light';
  document.documentElement.dataset.theme = style.colorScheme;
  for (const [name, value] of Object.entries(next.css)) style.setProperty(`--${name}`, value);
  for (const [from, to] of Object.entries(LIGHT_ICONS))
    if (next.dark) style.removeProperty(`--fi-${from}`);
    else style.setProperty(`--fi-${from}`, to);
  users.forEach((run) => run(next));
}
async function load(id: string): Promise<Theme> {
  if (id === 'auto') return ownTheme(system.matches ? 'midnight' : 'daylight');
  return isOwn(id) ? ownTheme(id) : fromVsCode(await call('themes.read', { id }));
}
let turn = 0;
/** Shows a theme without keeping it, while the person looks at the list. */
export async function previewTheme(id: string): Promise<void> {
  const mine = ++turn;
  const next = await load(id).catch(() => null);
  if (next && mine === turn) show(next);
}
export async function chooseTheme(id: string): Promise<void> {
  await attempt(async () => {
    const mine = ++turn;
    const next = await load(id);
    // Another theme was chosen while this one was read.
    if (mine !== turn) return;
    show(next);
    localStorage.setItem(SAVED, JSON.stringify(next));
    const { bg = '#08090a', mut = '#8a8f98' } = next.css;
    await saveSettings({ theme: id, look: { background: bg, symbol: mut } });
  });
}
/** Before the first picture. */
export function startTheme(): void {
  try {
    const saved = JSON.parse(localStorage.getItem(SAVED) ?? 'null') as Theme | null;
    show(saved ?? now);
  } catch {
    show(ownTheme('midnight'));
  }
  system.addEventListener('change', () => {
    if (get().settings.theme === 'auto') void chooseTheme('auto');
  });
}
/** The system can change while the app is closed. */
export function checkTheme(): void {
  if (get().settings.theme === 'auto' && now.dark !== system.matches) void chooseTheme('auto');
}
