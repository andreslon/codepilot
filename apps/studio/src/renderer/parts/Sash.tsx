/** The line between two panels: drag it, use the arrows, or double click to go back to the usual size. */
import { useRef, useState } from 'react';
import { get, set, useApp } from '../state';
import { cx } from './ui';

const STEP = 24;
/** How far past the minimum the person has to go to hide the panel. */
const HIDE = 70;

/** The size a panel ends with, or null when it was pulled small enough to hide it. */
export function fitSize(want: number, min: number, max: number, canHide: boolean): number | null {
  if (canHide && want < min - HIDE) return null;
  return Math.round(Math.max(min, Math.min(Math.max(min, max), want)));
}

export function Sash({
  id,
  label,
  axis,
  target,
  min,
  max,
  leave,
  onHide,
  onSize,
}: {
  id: string;
  label: string;
  /** x moves left and right; y, up and down. */
  axis: 'x' | 'y';
  /** The panel that changes: the one before this line or the one after. */
  target: 'before' | 'after';
  min: number;
  max: number;
  /** What the panel on the other side always keeps. */
  leave: number;
  onHide?: () => void;
  /** Keeps the size somewhere else. Gets it with the size of both panels, or nothing to go back to the usual one. */
  onSize?: (size: number | undefined, both: number) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [on, setOn] = useState(false);
  const now = useApp((s) => s.sizes[id]);
  // The usual size is not saved, so it is measured when someone gets here with the keyboard.
  const [size, setSize] = useState<number>();
  const both = useRef(1);
  const save = (n: number | undefined) => {
    if (onSize) return onSize(n, both.current);
    set((s) => {
      const { [id]: _, ...rest } = s.sizes;
      return { sizes: n === undefined ? rest : { ...rest, [id]: n } };
    });
  };
  const measure = () => {
    const el = ref.current;
    const own = target === 'before' ? el?.previousElementSibling : el?.nextElementSibling;
    const other = target === 'before' ? el?.nextElementSibling : el?.previousElementSibling;
    const size = (e: Element | null | undefined) => {
      const r = e?.getBoundingClientRect();
      return (axis === 'x' ? r?.width : r?.height) ?? 0;
    };
    both.current = size(own) + size(other);
    return { start: size(own), limit: Math.min(max, size(own) + size(other) - leave) };
  };
  const sign = target === 'before' ? 1 : -1;
  const down = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const el = e.currentTarget;
    const from = axis === 'x' ? e.clientX : e.clientY;
    const { start, limit } = measure();
    const before = get().sizes[id];
    let want = start;
    let frame = 0;
    el.setPointerCapture(e.pointerId);
    setOn(true);
    // Only the pointer matters while it drags: no text selection, no hover on what is below.
    document.body.classList.add(`drag-${axis}`);
    const paint = () => {
      frame = 0;
      save(fitSize(want, min, limit, false) ?? min);
      el.classList.toggle('hide', Boolean(onHide) && want < min - HIDE);
    };
    const move = (m: PointerEvent) => {
      want = start + sign * ((axis === 'x' ? m.clientX : m.clientY) - from);
      frame ||= requestAnimationFrame(paint);
    };
    const end = () => {
      cancelAnimationFrame(frame);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('lostpointercapture', end);
      document.body.classList.remove(`drag-${axis}`);
      el.classList.remove('hide');
      setOn(false);
      const last = fitSize(want, min, limit, Boolean(onHide));
      if (last === null) {
        // It comes back with the size it had before.
        save(before);
        onHide?.();
      } else if (want !== start) save(last);
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('lostpointercapture', end);
  };
  const key = (e: React.KeyboardEvent) => {
    const steps: Record<string, number> =
      axis === 'x' ? { ArrowRight: STEP, ArrowLeft: -STEP } : { ArrowDown: STEP, ArrowUp: -STEP };
    const step = steps[e.key] ?? 0;
    if (e.key === 'Enter') return save(undefined);
    if (!step) return;
    e.preventDefault();
    const { start, limit } = measure();
    const next = fitSize(start + sign * step, min, limit, false) ?? min;
    setSize(next);
    save(next);
  };
  return (
    <div
      ref={ref}
      className={cx('sash', axis, on && 'on')}
      role="separator"
      tabIndex={0}
      aria-label={label}
      aria-orientation={axis === 'x' ? 'vertical' : 'horizontal'}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={now ?? size}
      onFocus={() => setSize(Math.round(measure().start))}
      title={label}
      onPointerDown={down}
      onDoubleClick={() => save(undefined)}
      onKeyDown={key}
    />
  );
}
