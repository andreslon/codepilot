/** Terminals live outside React, so changing tabs never loses their screen. */
import { FitAddon } from '@xterm/addon-fit';
import { Terminal as XTerm, type ITheme } from '@xterm/xterm';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { printable } from '../../shared/paste';
import { call } from '../api';
import { ask, attempt, get, newTerminal, notify, set, useApp, useProject } from '../state';
import { mix } from '../colors';
import { onTheme, theme } from '../look';
import i18n from '../i18n';
import { baseName } from '../paths';
import type { Theme } from '../themes';
import { forShell, TAKES, useDrop } from './drop';
import { macKey } from './termKeys';

const MAC = /^mac/i.test(navigator.platform);
import { cx, DropHint, Icon, IconButton, openMenu, onWheelClick, Skeleton, Empty } from './ui';

interface View {
  term: XTerm;
  fit: FitAddon;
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
    // A program can put any address below a text, so the person sees it first.
    linkHandler: {
      activate: (_, url) =>
        void ask({ title: i18n.t('term.link'), text: url, yes: i18n.t('common.open') }).then((yes) => {
          term.focus();
          if (yes !== null) void attempt(() => call('app.openExternal', { url }));
        }),
    },
  });
  const fit = new FitAddon();
  term.loadAddon(fit);
  const el = document.createElement('div');
  el.className = 'xhost';
  const v: View = { term, fit, el, ready: false, blank: true };
  views.set(id, v);
  term.open(el);
  const send = (data: string) => quiet(call('term.write', { id, data }));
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
      quiet(navigator.clipboard.writeText(term.getSelection()));
      term.clearSelection();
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
  useEffect(() => {
    const box = host.current;
    if (!box) return;
    const v = view(id);
    box.append(v.el);
    setBlank(v.blank);
    v.drawn = () => setBlank(false);
    const fit = () => {
      if (box.clientWidth > 60 && box.clientHeight > 30) v.fit.fit();
    };
    const watch = new ResizeObserver(fit);
    watch.observe(box);
    fit();
    return () => {
      watch.disconnect();
      delete v.drawn;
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
