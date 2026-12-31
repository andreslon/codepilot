/** Terminals live outside React, so changing tabs never loses their screen. */
import { FitAddon } from '@xterm/addon-fit';
import { SearchAddon } from '@xterm/addon-search';
import { Unicode11Addon } from '@xterm/addon-unicode11';
import { WebLinksAddon } from '@xterm/addon-web-links';
import { WebglAddon } from '@xterm/addon-webgl';
import { Terminal as XTerm, type ITheme } from '@xterm/xterm';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { printable } from '../../shared/paste';
import { call } from '../api';
import i18n from '../i18n';
import { attempt, get, newTerminal, notify, set, useApp, useProject } from '../state';
import { mix } from '../colors';
import { onTheme, theme } from '../look';
import { baseName } from '../paths';
import type { Theme } from '../themes';
import { forShell, TAKES, useDrop } from './drop';
import { macKey } from './termKeys';

import { cx, DropHint, Icon, IconButton, openMenu, onWheelClick, Skeleton, Empty } from './ui';

const MAC = /^mac/i.test(navigator.platform);
/** The most a program may put in the clipboard at once, through OSC 52. */
const CLIP = 1_000_000;

interface View {
  term: XTerm;
  fit: FitAddon;
  search: SearchAddon;
  /** Opens the search of this terminal. */
  find?: () => void;
  el: HTMLDivElement;
  ready: boolean;
  /** Nothing on screen yet: programs such as an AI take seconds to draw. */
  blank: boolean;
  drawn?: () => void;
}
const views = new Map<string, View>();
function write(v: View, text: string): void {
  if (!text) return;
  v.term.write(text);
  v.blank = false;
  v.drawn?.();
}
const quiet = (p: Promise<unknown>) => void p.catch(() => {});

window.studio.on('term.data', ({ id, data }) => {
  const v = views.get(id);
  // Until the history arrives, new output is already part of it.
  if (v?.ready) write(v, data);
});
window.studio.on('term.changed', (list) => {
  for (const [id, v] of views)
    if (!list.some((t) => t.id === id)) {
      v.term.dispose();
      v.el.remove();
      views.delete(id);
    }
});

/** The light half of each color goes toward the text, on dark and on light. */
function colorsOf({ css, terminal: t }: Theme): ITheme {
  const { sf = '#000000', ink = '#ffffff', sf3, mut, accent, brand } = css;
  const bright = (c: string) => mix(c, ink, 0.3);
  return {
    background: sf,
    foreground: ink,
    cursor: accent,
    selectionBackground: `${brand}55`,
    black: sf3,
    red: t.red,
    green: t.green,
    yellow: t.yellow,
    blue: t.blue,
    magenta: t.magenta,
    cyan: t.cyan,
    white: mix(ink, sf, 0.12),
    brightBlack: mut,
    brightRed: bright(t.red),
    brightGreen: bright(t.green),
    brightYellow: bright(t.yellow),
    brightBlue: bright(t.blue),
    brightMagenta: bright(t.magenta),
    brightCyan: bright(t.cyan),
    brightWhite: ink,
  };
}
onTheme((next) => views.forEach((v) => (v.term.options.theme = colorsOf(next))));

function view(id: string): View {
  const had = views.get(id);
  if (had) return had;
  const term = new XTerm({
    fontFamily: '"Geist Mono", Consolas, Menlo, monospace',
    fontSize: get().settings.fontSize,
    lineHeight: 1.25,
    cursorBlink: true,
    scrollback: 8000,
    minimumContrastRatio: 3,
    theme: colorsOf(theme()),
    allowProposedApi: true,
    // Option types characters such as @ on many keyboards. Option+click still selects inside AI tools.
    macOptionClickForcesSelection: true,
    linkHandler: { activate: (_, url) => openLink(url) },
  });
  const fit = new FitAddon();
  const search = new SearchAddon();
  term.loadAddon(fit);
  term.loadAddon(search);
  term.loadAddon(new WebLinksAddon((_, url) => openLink(url)));
  // Emoji and symbols take two columns, as AI tools count them.
  term.loadAddon(new Unicode11Addon());
  term.unicode.activeVersion = '11';
  const el = document.createElement('div');
  el.className = 'xhost';
  const v: View = { term, fit, search, el, ready: false, blank: true };
  views.set(id, v);
  term.open(el);
  gpu(term);
  // Programs copy with OSC 52, also over SSH. They may write the clipboard, never read it.
  term.parser.registerOscHandler(52, (data) => {
    const b64 = data.slice(data.indexOf(';') + 1);
    if (b64 === '?' || b64.length > CLIP) return true;
    try {
      const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      quiet(call('app.copy', { text: new TextDecoder().decode(bytes) }));
    } catch {
      // Not base64: nothing to copy.
    }
    return true;
  });
  const send = (data: string) => quiet(call('term.write', { id, data }));
  el.addEventListener('contextmenu', (e) =>
    openMenu(e, [
      ...(term.hasSelection() ? [{ label: i18n.t('term.copy'), icon: 'copy', run: () => copy(term) }] : []),
      { label: i18n.t('term.paste'), icon: 'clippy', run: () => paste(term, send) },
      { label: i18n.t('term.selectAll'), icon: 'list-selection', run: () => term.selectAll() },
      { label: i18n.t('term.find'), icon: 'search', run: () => v.find?.() },
      { label: i18n.t('term.clear'), icon: 'clear-all', run: () => term.clear() },
    ]),
  );
  // Copied text can hold the mark that ends a paste. What follows it would run as if the person typed it.
  el.addEventListener(
    'paste',
    (e) => {
      const text = e.clipboardData?.getData('text/plain');
      if (!text) {
        // A picture has no text: AI tools read it from the clipboard themselves when they get their key,
        // Ctrl+V on macOS and Alt+V elsewhere, and show it as [Image #1].
        if (e.clipboardData?.types.includes('Files')) {
          e.preventDefault();
          e.stopPropagation();
          send(MAC ? '\x16' : '\x1bv');
        }
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      term.paste(printable(text));
    },
    true,
  );
  term.onData(send);
  term.onResize(({ cols, rows }) => quiet(call('term.resize', { id, cols, rows })));
  term.attachCustomKeyEventHandler((e) => {
    if (e.type !== 'keydown') return true;
    const k = e.key.toLowerCase();
    const mod = e.ctrlKey || e.metaKey;
    // Copy only with a selection, so Ctrl+C still stops programs. Paste goes through the browser.
    if (mod && k === 'c' && term.hasSelection()) {
      copy(term);
      e.preventDefault();
      return false;
    }
    // Cmd+F finds, Cmd+K clears and Cmd+A selects all, as in Terminal and iTerm.
    const own = MAC && e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey ? MAC_KEYS[k] : undefined;
    if (own) {
      own(v);
      e.preventDefault();
      return false;
    }
    // Paste goes through the browser. On macOS Ctrl+V stays a key: AI tools paste pictures with it.
    if (!e.altKey && k === 'v' && (MAC ? e.metaKey : mod)) return false;
    const edit = MAC ? macKey(e) : null;
    if (edit) {
      send(edit);
      e.preventDefault();
      return false;
    }
    if (e.shiftKey && k === 'enter') {
      send('\x1b\r');
      e.preventDefault();
      return false;
    }
    return true;
  });
  quiet(
    call('term.replay', { id }).then((history) => {
      write(v, history);
      v.ready = true;
    }),
  );
  return v;
}

function openLink(url: string): void {
  if (/^https?:\/\//.test(url)) void attempt(() => call('app.openExternal', { url }));
}
/** Draws on the GPU: faster, and lines of tables join with no gap. The page draws again if the GPU is lost. */
function gpu(term: XTerm): void {
  try {
    const webgl = new WebglAddon();
    webgl.onContextLoss(() => webgl.dispose());
    term.loadAddon(webgl);
  } catch {
    // No WebGL here: the page draws it.
  }
}
function copy(term: XTerm): void {
  quiet(navigator.clipboard.writeText(term.getSelection()));
  term.clearSelection();
}
/** Pastes as Cmd+V does: a picture goes as the key AI tools read it with. */
function paste(term: XTerm, send: (data: string) => void): void {
  term.focus();
  quiet(
    call('app.paste').then((text) => {
      if (text === null) send(MAC ? '\x16' : '\x1bv');
      else if (text) term.paste(printable(text));
    }),
  );
}
const MAC_KEYS: Partial<Record<string, (v: View) => void>> = {
  f: (v) => v.find?.(),
  k: (v) => v.term.clear(),
  a: (v) => v.term.selectAll(),
};

/** Types a text in a terminal, as a paste. */
export function pasteInto(id: string, text: string): void {
  const v = views.get(id);
  v?.term.paste(printable(text));
  v?.term.focus();
}

export function TerminalView({ id, focus = true }: { id: string; focus?: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  const fontSize = useApp((s) => s.settings.fontSize);
  const alive = useApp((s) => s.terms.some((x) => x.id === id && x.alive));
  const [blank, setBlank] = useState(false);
  const [finding, setFinding] = useState(false);
  useEffect(() => {
    const box = host.current;
    if (!box) return;
    const v = view(id);
    box.append(v.el);
    setBlank(v.blank);
    v.drawn = () => setBlank(false);
    v.find = () => setFinding(true);
    const fit = () => {
      if (box.clientWidth > 60 && box.clientHeight > 30) v.fit.fit();
    };
    const watch = new ResizeObserver(fit);
    watch.observe(box);
    fit();
    return () => {
      watch.disconnect();
      delete v.drawn;
      delete v.find;
      v.el.remove();
    };
  }, [id]);
  useEffect(() => {
    if (focus) views.get(id)?.term.focus();
  }, [id, focus]);
  useEffect(() => {
    const v = views.get(id);
    if (!v || v.term.options.fontSize === fontSize) return;
    v.term.options.fontSize = fontSize;
    v.fit.fit();
  }, [id, fontSize]);
  return (
    <div className="term" ref={host}>
      {blank && alive && <Skeleton shape="lines" n={3} />}
      {finding && <Find id={id} close={() => setFinding(false)} />}
    </div>
  );
}

/** Finds text in what the terminal shows and in its history. */
function Find({ id, close }: { id: string; close: () => void }) {
  const { t } = useTranslation();
  const [text, setText] = useState('');
  const [found, setFound] = useState({ index: -1, count: 0 });
  const input = useRef<HTMLInputElement>(null);
  const v = views.get(id);
  useEffect(() => {
    input.current?.select();
    const sub = v?.search.onDidChangeResults(({ resultIndex, resultCount }) =>
      setFound({ index: resultIndex, count: resultCount }),
    );
    return () => sub?.dispose();
  }, [v]);
  if (!v) return null;
  const { sf2 = '#333333', accent = '#ffcc00', brand = '#ffaa00' } = theme().css;
  const options = {
    decorations: {
      matchBackground: `${brand}55`,
      matchOverviewRuler: brand,
      activeMatchBackground: accent,
      activeMatchColorOverviewRuler: accent,
      matchBorder: sf2,
    },
  };
  const go = (back: boolean, from = text) =>
    from && (back ? v.search.findPrevious(from, options) : v.search.findNext(from, options));
  const done = () => {
    v.search.clearDecorations();
    close();
    v.term.focus();
  };
  return (
    <div className="tfind" role="search">
      <input
        ref={input}
        value={text}
        placeholder={t('term.find')}
        aria-label={t('term.find')}
        spellCheck={false}
        onChange={(e) => {
          setText(e.target.value);
          if (e.target.value) go(false, e.target.value);
          else {
            v.search.clearDecorations();
            setFound({ index: -1, count: 0 });
          }
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') go(e.shiftKey);
          if (e.key === 'Escape') done();
          e.stopPropagation();
        }}
      />
      <span className="mut">
        {text && (found.count ? `${found.index + 1}/${found.count}` : t('term.notFound'))}
      </span>
      <IconButton icon="arrow-up" label={t('term.previous')} onClick={() => go(true)} />
      <IconButton icon="arrow-down" label={t('term.next')} onClick={() => go(false)} />
      <IconButton icon="close" label={t('common.close')} onClick={done} />
    </div>
  );
}

export function Panel() {
  const { t } = useTranslation();
  const project = useProject();
  const all = useApp((s) => s.terms);
  const active = useApp((s) => s.term);
  const list = all.filter((x) => !x.ai && x.projectId === project?.id);
  const cur = list.find((x) => x.id === active) ?? list[0];
  const windows = useApp((s) => s.info.platform === 'win32');
  const { aim, on } = useDrop(
    cur?.alive
      ? (paths) =>
          paths.length
            ? pasteInto(cur.id, `${paths.map((p) => forShell(p, windows)).join(' ')} `)
            : notify(t('session.noPath'), true)
      : null,
  );
  const add = (e: React.MouseEvent) =>
    project && project.folders.length > 1
      ? openMenu(
          e,
          project.folders.map((f) => ({
            label: baseName(f),
            icon: 'folder',
            run: () => void newTerminal(f),
          })),
        )
      : void newTerminal();
  return (
    <section className={cx('panel', cur?.alive && TAKES)} aria-label={t('nav.terminal')} {...on}>
      {aim && <DropHint text={t('term.dropHere')} />}
      <div className="tabs">
        {list.map((x) => (
          <div
            key={x.id}
            className={cx('tab', x.id === cur?.id && 'on')}
            {...onWheelClick(() => void attempt(() => call('term.kill', { id: x.id })))}
          >
            <button type="button" onClick={() => set({ term: x.id })} aria-current={x.id === cur?.id}>
              <Icon n="terminal" c="mut" />
              <span className="ell">{x.title}</span>
              {!x.alive && <span className="mut">{t('term.ended')}</span>}
            </button>
            <IconButton
              icon="close"
              className="x"
              label={t('term.kill', { name: x.title })}
              onClick={() => attempt(() => call('term.kill', { id: x.id }))}
            />
          </div>
        ))}
        <IconButton icon="add" label={t('term.new')} onClick={add} disabled={!project} />
        <span className="sp" />
        <IconButton icon="close" label={t('common.close')} onClick={() => set({ panel: false })} />
      </div>
      {cur ? <TerminalView key={cur.id} id={cur.id} /> : <Empty icon="terminal" title={t('term.empty')} />}
    </section>
  );
}
