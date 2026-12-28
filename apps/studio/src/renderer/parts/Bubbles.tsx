/** The tips and the errors of the forms, in place of the ones of the system. */
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import i18n from '../i18n';

type Field = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
interface Bubble {
  text: string;
  x: number;
  y: number;
  /** Top of what it talks about, to go above it when there is no room below. */
  top: number;
}
const WAIT = 500;

function Float({ b, error }: { b: Bubble; error?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    // On the top layer, or a dialog would cover it.
    el.showPopover();
    const r = el.getBoundingClientRect();
    el.style.left = `${Math.max(6, Math.min(b.x, innerWidth - r.width - 6))}px`;
    el.style.top = `${b.y + r.height + 6 > innerHeight ? b.top - r.height - 6 : b.y + 6}px`;
  }, [b]);
  return (
    <div
      ref={ref}
      {...{ popover: 'manual' }}
      className={error ? 'bubble err' : 'bubble'}
      role={error ? 'alert' : 'tooltip'}
    >
      {b.text}
    </div>
  );
}
/** Shows every `title` with the look of the app. */
function Tip() {
  const [tip, setTip] = useState<Bubble | null>(null);
  useEffect(() => {
    let on: { el: HTMLElement; text: string } | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const leave = () => {
      clearTimeout(timer);
      // It comes back, unless the view already gave it another one.
      if (on && !on.el.hasAttribute('title')) on.el.title = on.text;
      on = null;
      setTip(null);
    };
    const over = (e: PointerEvent) => {
      const from = e.target instanceof Element ? e.target : null;
      if (on?.el.contains(from) && !from?.closest('[title]')) return;
      const el = from?.closest<HTMLElement>('[title]');
      leave();
      if (!el?.title) return;
      const text = el.title;
      on = { el, text };
      // While it is there, the system shows its own.
      el.removeAttribute('title');
      timer = setTimeout(() => {
        if (!el.isConnected) return leave();
        const r = el.getBoundingClientRect();
        setTip({ text, x: r.width > 200 ? e.clientX : r.left, y: r.bottom, top: r.top });
      }, WAIT);
    };
    const events = ['pointerdown', 'keydown', 'wheel', 'blur'] as const;
    window.addEventListener('pointerover', over);
    document.documentElement.addEventListener('pointerleave', leave);
    for (const n of events) window.addEventListener(n, leave, { capture: true, passive: true });
    return () => {
      leave();
      window.removeEventListener('pointerover', over);
      document.documentElement.removeEventListener('pointerleave', leave);
      for (const n of events) window.removeEventListener(n, leave, { capture: true });
    };
  }, []);
  return tip && <Float b={tip} />;
}
function why(f: Field): string {
  const v = f.validity;
  if (v.valueMissing) return i18n.t('form.missing');
  if (v.tooShort) return i18n.t('form.short', { count: (f as HTMLInputElement).minLength });
  return (v.patternMismatch && f.dataset.hint) || i18n.t('form.bad');
}
/** Says what is wrong with the first field of a form that cannot be sent. */
function Invalid() {
  useTranslation();
  const [bad, setBad] = useState<Bubble | null>(null);
  useEffect(() => {
    let field: Field | null = null;
    const clear = () => {
      field?.removeAttribute('aria-invalid');
      field = null;
      setBad(null);
    };
    const invalid = (e: Event) => {
      e.preventDefault();
      const f = e.target as Field;
      // The browser reports every field, from first to last.
      if (field && field !== f && !field.validity.valid && field.form === f.form) return;
      clear();
      f.focus();
      f.scrollIntoView({ block: 'nearest' });
      const r = f.getBoundingClientRect();
      field = f;
      f.setAttribute('aria-invalid', 'true');
      setBad({ text: why(f), x: r.left, y: r.bottom, top: r.top });
    };
    const events = ['input', 'focusout', 'wheel', 'resize'] as const;
    const key = (e: KeyboardEvent) => e.key === 'Escape' && clear();
    document.addEventListener('invalid', invalid, true);
    window.addEventListener('keydown', key, true);
    for (const n of events) window.addEventListener(n, clear, { capture: true, passive: true });
    return () => {
      document.removeEventListener('invalid', invalid, true);
      window.removeEventListener('keydown', key, true);
      for (const n of events) window.removeEventListener(n, clear, { capture: true });
    };
  }, []);
  return bad && <Float b={bad} error />;
}
export function Bubbles() {
  return (
    <>
      <Tip />
      <Invalid />
    </>
  );
}
