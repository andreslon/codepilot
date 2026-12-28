/** Records errors and clicks, and points out the clicks that did nothing. */
import { calls } from './api';

export function log(level: 'info' | 'warn' | 'error', text: string): void {
  void window.studio.invoke('app.log', { level, text: text.slice(0, 2000) }).catch(() => {});
}
const CONTROL = 'button, a, summary, select, input, textarea, label, [role="treeitem"], [role="option"]';
/** Editors and terminals handle their own clicks. */
const OWN = '.monaco-editor, .xterm';
const WAIT = 700;

function describe(el: Element): string {
  // Never the text on the screen: it can be a line of a file, and people send this log to others.
  const name = el.getAttribute('aria-label') ?? '';
  const place = el.closest('nav, aside, dialog, form, section, header, footer, .page');
  const at = place ? `${place.tagName.toLowerCase()}.${place.className}` : '';
  return `${el.tagName.toLowerCase()}.${el.className} "${name.trim().replace(/\s+/g, ' ').slice(0, 60)}" in ${at}`;
}
export function watchProblems(): void {
  // The dialogs of the system stop the app and do not look like it. No part of a library may open one.
  const never = (text?: unknown) => {
    log('error', `a dialog of the system was stopped: ${String(text)}`);
    return null;
  };
  Object.assign(window, { alert: never, prompt: never, confirm: (text: unknown) => Boolean(never(text)) });
  window.addEventListener('error', (e) =>
    log('error', `page: ${e.message} ${(e.error as Error)?.stack ?? ''}`),
  );
  window.addEventListener('unhandledrejection', (e) => {
    // The editor cancels its pending work this way when a file closes. Nothing failed.
    if ((e.reason as Error)?.name === 'Canceled') return e.preventDefault();
    log('error', `promise: ${(e.reason as Error)?.stack ?? String(e.reason)}`);
  });
  window.addEventListener(
    'click',
    (e) => {
      const target = e.target as Element;
      if (target.closest(OWN)) return;
      const control = target.closest(CONTROL);
      const what = describe(control ?? target);
      const before = calls.count;
      let changed = false;
      const seen = new MutationObserver(() => (changed = true));
      seen.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
      setTimeout(() => {
        seen.disconnect();
        const selected = control?.matches(
          '[aria-current="true"], [aria-pressed="true"], input, select, textarea',
        );
        if (changed || calls.count > before) return log('info', `click ${what}`);
        if (!selected && !getSelection()?.toString())
          log('warn', `click without effect${control ? '' : ' (not a control)'} ${what}`);
      }, WAIT);
    },
    true,
  );
}
