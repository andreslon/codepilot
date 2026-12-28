/** Color themes: the ones of the app, and how a theme of VS Code becomes one of them. */
import type { VsTheme } from '../shared/contract';
import { contrast, mix, parseColor, readable } from './colors';

const CODE = ['comment', 'keyword', 'string', 'number', 'type', 'tag', 'attribute'] as const;
const TERMINAL = ['red', 'green', 'yellow', 'blue', 'magenta', 'cyan'] as const;
type Code = Record<(typeof CODE)[number], string>;
type Terminal = Record<(typeof TERMINAL)[number], string>;
/** The few colors that say what a theme is. The rest comes from them. */
interface Seed {
  dark: boolean;
  /** Behind the panels. Without it, a little darker than the editor. */
  back?: string;
  editor: string;
  ink: string;
  accent: string;
  code: Code;
  terminal: Terminal;
  /** Strength of the lines between panels. */
  lines?: number;
}
export interface Theme {
  dark: boolean;
  /** Variables of `styles.css`, without the dashes. */
  css: Record<string, string>;
  code: Code;
  terminal: Terminal;
}

export function createTheme(s: Seed): Theme {
  const { dark, editor, ink } = s;
  const lines = s.lines ?? 0.08;
  const back = s.back ?? mix(editor, '#000000', dark ? 0.35 : 0.05);
  const raised = mix(editor, ink, 0.07);
  // Text goes over the panels and over the selected row: it must be read on both.
  const legible = (c: string) => readable(readable(readable(c, editor), raised), back);
  const fill = contrast(s.accent, '#ffffff') >= 3 ? readable(s.accent, '#ffffff') : s.accent;
  return {
    dark,
    css: {
      bg: back,
      side: mix(back, editor, 0.5),
      sf: editor,
      sf2: mix(editor, ink, 0.035),
      sf3: raised,
      ln: mix(editor, ink, lines),
      ln2: mix(editor, ink, lines * 1.8),
      ink: legible(ink),
      mut: legible(mix(ink, editor, 0.42)),
      brand: readable(s.accent, editor, 3),
      'brand-fill': fill,
      'on-fill': contrast(fill, '#ffffff') >= 4.5 ? '#ffffff' : '#000000',
      accent: legible(s.accent),
      ok: legible(s.terminal.green),
      bad: legible(s.terminal.red),
      warn: legible(s.terminal.yellow),
      c1: readable(s.accent, editor, 3),
      blue: legible(s.terminal.blue),
      magenta: legible(s.terminal.magenta),
      cyan: legible(s.terminal.cyan),
    },
    code: Object.fromEntries(
      // Comments are quiet on purpose, but never lost.
      CODE.map((k) => [k, readable(s.code[k], editor, k === 'comment' ? 3 : 4.5)]),
    ) as Code,
    terminal: s.terminal,
  };
}

const code = (...c: [string, string, string, string, string, string, string]): Code => ({
  comment: c[0],
  keyword: c[1],
  string: c[2],
  number: c[3],
  type: c[4],
  tag: c[5],
  attribute: c[6],
});
const terminal = (...c: [string, string, string, string, string, string]): Terminal => ({
  red: c[0],
  green: c[1],
  yellow: c[2],
  blue: c[3],
  magenta: c[4],
  cyan: c[5],
});

const SEEDS = {
  midnight: {
    dark: true,
    back: '#08090a',
    editor: '#0f1012',
    ink: '#edeef0',
    accent: '#7c7bff',
    code: code('#737986', '#a5a4ff', '#8fe0bb', '#f5c98f', '#8adbe2', '#a5a4ff', '#a6c8f7'),
    terminal: terminal('#f07272', '#5fc893', '#e2b340', '#8f8eff', '#d2b6f5', '#8adbe2'),
  },
  daylight: {
    dark: false,
    back: '#eeeff3',
    editor: '#ffffff',
    ink: '#1c1d22',
    accent: '#5e5ce6',
    code: code('#777c87', '#5a3fd6', '#0b7a4b', '#a35200', '#08717c', '#5a3fd6', '#1f5fae'),
    terminal: terminal('#c62f3d', '#12805c', '#8a6100', '#3f51d9', '#9333b8', '#0b7285'),
  },
  contrast: {
    dark: true,
    back: '#000000',
    editor: '#000000',
    ink: '#ffffff',
    accent: '#ffd24a',
    code: code('#b0b0b0', '#ffd24a', '#7dff9b', '#ffb37a', '#7deaff', '#ffd24a', '#a8c7ff'),
    terminal: terminal('#ff8080', '#7dff9b', '#ffd24a', '#a8c7ff', '#f0a8ff', '#7deaff'),
    lines: 0.4,
  },
  catppuccin: {
    dark: true,
    editor: '#1e1e2e',
    ink: '#cdd6f4',
    accent: '#cba6f7',
    code: code('#7f849c', '#cba6f7', '#a6e3a1', '#fab387', '#f9e2af', '#89b4fa', '#94e2d5'),
    terminal: terminal('#f38ba8', '#a6e3a1', '#f9e2af', '#89b4fa', '#f5c2e7', '#94e2d5'),
  },
  latte: {
    dark: false,
    editor: '#eff1f5',
    ink: '#4c4f69',
    accent: '#8839ef',
    code: code('#8c8fa1', '#8839ef', '#40a02b', '#fe640b', '#df8e1d', '#1e66f5', '#179299'),
    terminal: terminal('#d20f39', '#40a02b', '#df8e1d', '#1e66f5', '#ea76cb', '#179299'),
  },
  dracula: {
    dark: true,
    editor: '#282a36',
    ink: '#f8f8f2',
    accent: '#bd93f9',
    code: code('#6272a4', '#ff79c6', '#f1fa8c', '#bd93f9', '#8be9fd', '#ff79c6', '#50fa7b'),
    terminal: terminal('#ff5555', '#50fa7b', '#f1fa8c', '#bd93f9', '#ff79c6', '#8be9fd'),
  },
  nord: {
    dark: true,
    editor: '#2e3440',
    ink: '#d8dee9',
    accent: '#88c0d0',
    code: code('#7b88a1', '#81a1c1', '#a3be8c', '#b48ead', '#8fbcbb', '#81a1c1', '#8fbcbb'),
    terminal: terminal('#bf616a', '#a3be8c', '#ebcb8b', '#81a1c1', '#b48ead', '#88c0d0'),
  },
  one: {
    dark: true,
    editor: '#282c34',
    ink: '#abb2bf',
    accent: '#61afef',
    code: code('#7f848e', '#c678dd', '#98c379', '#d19a66', '#e5c07b', '#e06c75', '#d19a66'),
    terminal: terminal('#e06c75', '#98c379', '#e5c07b', '#61afef', '#c678dd', '#56b6c2'),
  },
  tokyo: {
    dark: true,
    editor: '#1a1b26',
    ink: '#c0caf5',
    accent: '#7aa2f7',
    code: code('#565f89', '#bb9af7', '#9ece6a', '#ff9e64', '#2ac3de', '#f7768e', '#bb9af7'),
    terminal: terminal('#f7768e', '#9ece6a', '#e0af68', '#7aa2f7', '#bb9af7', '#7dcfff'),
  },
} satisfies Record<string, Seed>;
export type OwnTheme = keyof typeof SEEDS;
export const OWN = Object.keys(SEEDS) as OwnTheme[];
export const isOwn = (id: string): id is OwnTheme => id in SEEDS;
export const ownTheme = (id: OwnTheme): Theme => createTheme(SEEDS[id]);

/** Where each color of the code is in the themes of VS Code, the best place first. */
const SCOPES: Record<keyof Code, string[]> = {
  comment: ['comment'],
  keyword: ['keyword.control', 'keyword', 'storage.type'],
  string: ['string.quoted.double', 'string'],
  number: ['constant.numeric', 'constant'],
  type: ['entity.name.type', 'support.type', 'support.class'],
  tag: ['entity.name.tag'],
  attribute: ['entity.other.attribute-name', 'variable'],
};
function colorOf(scope: string, rules: VsTheme['rules']): string | undefined {
  let best = { length: 0, color: undefined as string | undefined };
  for (const { scopes, color } of rules)
    for (const s of scopes)
      // The most precise rule wins, and between equals the last one.
      if ((scope === s || scope.startsWith(`${s}.`)) && s.length >= best.length)
        best = { length: s.length, color };
  return best.color;
}
export function fromVsCode({ dark, colors, rules }: VsTheme): Theme {
  const base = SEEDS[dark ? 'midnight' : 'daylight'];
  const editor = parseColor(colors['editor.background'], base.editor) ?? base.editor;
  const pick = (...keys: string[]) =>
    keys.map((k) => parseColor(colors[k], editor)).find((c) => c !== null) ?? undefined;
  const ink = pick('editor.foreground', 'foreground') ?? base.ink;
  const inCode = (k: keyof Code) =>
    SCOPES[k].map((s) => parseColor(colorOf(s, rules), editor)).find((c) => c !== null) ??
    (rules.length ? ink : base.code[k]);
  const inTerminal = (k: keyof Terminal) =>
    pick(`terminal.ansi${k[0]?.toUpperCase()}${k.slice(1)}`) ?? base.terminal[k];
  const back = pick('titleBar.activeBackground', 'activityBar.background', 'sideBar.background');
  return createTheme({
    dark,
    editor,
    ink,
    ...(back && back !== editor ? { back } : {}),
    accent: pick('button.background', 'textLink.foreground', 'focusBorder') ?? base.accent,
    code: Object.fromEntries(CODE.map((k) => [k, inCode(k)])) as Code,
    terminal: Object.fromEntries(TERMINAL.map((k) => [k, inTerminal(k)])) as Terminal,
  });
}
