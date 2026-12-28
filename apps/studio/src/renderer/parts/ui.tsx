/** Small shared pieces. */
import {
  Component,
  memo,
  useEffect,
  useReducer,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { useTranslation } from 'react-i18next';
import type { AiId, SessionState } from '../../shared/contract';
import i18n from '../i18n';
import { log } from '../log';
import { call, type ApiError } from '../api';
import { attempt, errorText, set, useApp } from '../state';
import { Button as BaseButton } from '../affect/button';
import { EmptyState, type EmptyStateProps } from '../affect/empty-state';
import { IconButton as BaseIconButton } from '../affect/icon-button';
import { Kbd } from '../affect/kbd';
import { SegmentedControl } from '../affect/segmented-control';
import { TextField, type TextFieldProps } from '../affect/text-field';
import type { MotionName } from '../motion';
import { iconBody, iconName } from './fileIcons';
import { Motion } from './Motion';

export const cx = (...c: (string | false | null | undefined)[]): string => c.filter(Boolean).join(' ');
export const Icon = ({ n, c }: { n: string; c?: string }) => (
  <span className={cx('codicon', `codicon-${n}`, c)} aria-hidden="true" />
);

/** Drawing of a file or a folder, by its name. */
export const FileIcon = memo(({ name, dir, open }: { name: string; dir?: boolean; open?: boolean }) => (
  <svg
    className="fi"
    viewBox="0 0 16 16"
    width="16"
    height="16"
    aria-hidden="true"
    dangerouslySetInnerHTML={{ __html: iconBody(iconName(name, dir, open)) }}
  />
));
export const H2 = ({ icon, children }: { icon: string; children: ReactNode }) => (
  <h2 className="h2i">
    <Icon n={icon} c="mut" />
    <span>{children}</span>
  </h2>
);

type Press = (e: MouseEvent<HTMLButtonElement>) => unknown;
/** Shows that a button is working while the promise of its click is open, and ignores more clicks. */
function usePress(
  onClick: Press | undefined,
): [busy: boolean, press: (e: MouseEvent<HTMLButtonElement>) => void] {
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const press = (e: MouseEvent<HTMLButtonElement>) => {
    if (running.current) return;
    const work = onClick?.(e);
    if (!(work instanceof Promise)) return;
    running.current = true;
    // Most work ends at once: a spinner there would only blink.
    const wait = setTimeout(() => setBusy(true), 150);
    const end = () => {
      clearTimeout(wait);
      running.current = false;
      setBusy(false);
    };
    work.then(end, end);
  };
  return [busy, press];
}
type ButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onClick'> & {
  onClick?: Press;
  /** Work that did not start with a click on this button. */
  busy?: boolean;
};
export function IconButton({
  icon,
  label,
  on,
  className,
  children,
  onClick,
  busy,
  ...rest
}: { icon: string; label: string; on?: boolean } & ButtonProps) {
  const [working, press] = usePress(onClick);
  const wait = busy || working;
  return (
    <BaseIconButton
      icon={
        <>
          <Icon n={wait ? 'loading' : icon} c={cx(wait && 'spin')} />
          {children}
        </>
      }
      className={className}
      label={label}
      pressed={on}
      aria-busy={wait}
      {...rest}
      onClick={press}
    />
  );
}
export function Button({
  icon,
  primary,
  danger,
  className,
  children,
  onClick,
  busy,
  ...rest
}: { icon?: string; primary?: boolean; danger?: boolean } & ButtonProps) {
  const [working, press] = usePress(onClick);
  const wait = busy || working;
  const plain = primary ? 'primary' : 'secondary';
  const variant = danger ? 'destructive' : plain;
  return (
    <BaseButton
      variant={variant}
      loading={wait}
      icon={icon && <Icon n={icon} />}
      className={className}
      {...rest}
      onClick={press}
    >
      {children}
    </BaseButton>
  );
}
export function Segmented<T extends string | number>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  /** Value, text and icon. */
  options: [T, ReactNode, string?][];
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <SegmentedControl
      variant="tray"
      size="sm"
      aria-label={label}
      value={String(value)}
      options={options.map(([v, text, icon]) => ({
        value: String(v),
        label: text,
        icon: icon && <Icon n={icon} />,
      }))}
      onChange={(chosen) => {
        const found = options.find(([v]) => String(v) === chosen);
        if (found) onChange(found[0]);
      }}
    />
  );
}

const MARK: Record<AiId, [string, string]> = {
  claude: ['claude', 'Claude Code'],
  codex: ['openai', 'Codex'],
  gemini: ['google-gemini', 'Gemini CLI'],
  copilot: ['copilot', 'GitHub Copilot CLI'],
  opencode: ['terminal-bash', 'OpenCode'],
};
export const aiName = (id: AiId): string => MARK[id][1];
/** Icon of each AI, from the same set as the rest of the interface. */
export const AiMark = ({ id, big }: { id: AiId; big?: boolean }) => (
  <span className={cx('ai', id, big && 'big')} role="img" title={MARK[id][1]} aria-label={MARK[id][1]}>
    <Icon n={MARK[id][0]} />
  </span>
);
const STATE: Record<SessionState, [string, string]> = {
  working: ['loading', 'acc spin'],
  waiting: ['bell-dot', 'warn'],
  ready: ['pass', 'ok'],
  elsewhere: ['window', 'mut'],
  paused: ['circle-outline', 'mut'],
};
export const StateIcon = ({ state }: { state: SessionState }) => (
  <Icon n={STATE[state][0]} c={STATE[state][1]} />
);

/** A combination such as `Ctrl+P`, one key at a time. */
export const Keys = ({ of }: { of: string }) => <Kbd keys={of.split('+')} />;
/** A field to filter a list. */
export const SearchField = (props: Omit<TextFieldProps, 'prefix' | 'type'>) => (
  <TextField type="search" prefix={<Icon n="search" c="mut" />} {...props} />
);
/** A view without content: what it is, and what to do next. */
export const Empty = ({
  motion,
  icon,
  ...rest
}: Pick<EmptyStateProps, 'title' | 'text' | 'action' | 'role'> & { motion?: MotionName; icon?: string }) => (
  <EmptyState
    bare
    className={cx('empty', motion && 'moves')}
    icon={motion ? <Motion name={motion} /> : icon && <Icon n={icon} />}
    {...rest}
  />
);

export const compact = (n: number): string =>
  new Intl.NumberFormat(i18n.language, { notation: 'compact', maximumFractionDigits: 1 }).format(n);
export const whole = (n: number): string => new Intl.NumberFormat(i18n.language).format(n);
export const bytes = (n: number): string =>
  new Intl.NumberFormat(i18n.language, {
    style: 'unit',
    unit: n > 1e6 ? 'megabyte' : 'kilobyte',
    maximumFractionDigits: 1,
  }).format(n / (n > 1e6 ? 1e6 : 1e3));
export function ago(ms: number): string {
  const f = new Intl.RelativeTimeFormat(i18n.language, { numeric: 'auto', style: 'narrow' });
  const s = (ms - Date.now()) / 1000;
  const a = Math.abs(s);
  if (a < 60) return f.format(0, 'second');
  if (a < 3600) return f.format(Math.round(s / 60), 'minute');
  if (a < 86400) return f.format(Math.round(s / 3600), 'hour');
  if (a < 86400 * 30) return f.format(Math.round(s / 86400), 'day');
  return new Intl.DateTimeFormat(i18n.language, { day: 'numeric', month: 'short', year: 'numeric' }).format(
    ms,
  );
}

/** The browser gives the focus to the first control. The one with `autoFocus` is the right one. */
export function showModal(dialog: HTMLDialogElement | null): void {
  const wanted = document.activeElement;
  dialog?.showModal();
  if (wanted instanceof HTMLElement && dialog?.contains(wanted)) wanted.focus();
}
export function Dialog({
  label,
  onClose,
  className,
  children,
}: {
  label: string;
  onClose: () => void;
  className?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => void showModal(ref.current), []);
  return (
    <dialog
      ref={ref}
      className={cx('dlg', className)}
      aria-label={label}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onMouseDown={(e) => e.target === ref.current && onClose()}
    >
      <div>{children}</div>
    </dialog>
  );
}
export function QuestionDialog() {
  const { t } = useTranslation();
  const q = useApp((s) => s.question);
  if (!q) return null;
  const icon = q.value === undefined ? 'question' : 'edit';
  return (
    <Dialog key={q.title} label={q.title} onClose={() => q.answer(null)}>
      <form
        className="ask-form"
        onSubmit={(e) => {
          e.preventDefault();
          q.answer(field(e.currentTarget, 'v'));
        }}
      >
        <H2 icon={q.danger ? 'warning' : icon}>{q.title}</H2>
        {q.text && <p className="mut wrap">{q.text}</p>}
        {q.value !== undefined && (
          <TextField
            name="v"
            label={q.label}
            aria-label={q.label ? undefined : q.title}
            defaultValue={q.value}
            autoFocus
            required
            onFocus={(e) => e.target.select()}
          />
        )}
        <div className="btns end">
          <Button onClick={() => q.answer(null)}>{t('common.cancel')}</Button>
          <Button
            type="submit"
            primary={!q.danger}
            danger={q.danger ?? false}
            autoFocus={q.value === undefined}
          >
            {q.yes}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

export interface MenuItem {
  label: string;
  icon?: string;
  run: () => void;
}
/** Text of a field of a form. */
export function field(form: HTMLFormElement, name: string): string {
  const value = new FormData(form).get(name);
  return typeof value === 'string' ? value : '';
}

/** Opens in the browser of the person. */
export function Link({ url, children }: { url: string; children: ReactNode }) {
  return (
    <button
      type="button"
      className="link"
      onClick={() => void attempt(() => call('app.openExternal', { url }))}
    >
      {children}
      <Icon n="link-external" />
    </button>
  );
}

/** Closes with the wheel. Without stopping the press, Windows starts to scroll and the click never comes. */
export const onWheelClick = (run: () => void) => ({
  onMouseDown: (e: React.MouseEvent) => {
    if (e.button === 1) e.preventDefault();
  },
  onAuxClick: (e: React.MouseEvent) => {
    if (e.button === 1) run();
  },
});

/** What each arrow moves in a list. */
export const STEPS: Record<string, number> = { ArrowDown: 1, ArrowUp: -1 };
let place: { x: number; y: number; items: MenuItem[]; from: Element | null } | null = null;
const menuSubs = new Set<() => void>();
export function openMenu(
  e: { clientX: number; clientY: number; preventDefault: () => void },
  items: MenuItem[],
): void {
  e.preventDefault();
  place = { x: e.clientX, y: e.clientY, items, from: document.activeElement };
  menuSubs.forEach((f) => f());
}
export function ContextMenu() {
  const ref = useRef<HTMLDivElement>(null);
  useApp((s) => s.page);
  const [, force] = useForce();
  useEffect(() => {
    menuSubs.add(force);
    return () => void menuSubs.delete(force);
  }, [force]);
  const open = place;
  useEffect(() => {
    const el = ref.current;
    if (!open || !el) return;
    el.showPopover();
    const r = el.getBoundingClientRect();
    el.style.left = `${Math.max(4, Math.min(open.x, innerWidth - r.width - 8))}px`;
    el.style.top = `${Math.max(4, Math.min(open.y, innerHeight - r.height - 8))}px`;
    el.querySelector('button')?.focus();
    // React 18 does not listen to this event outside <details>.
    const closed = (e: Event) => {
      if ((e as ToggleEvent).newState !== 'closed' || place !== open) return;
      place = null;
      force();
    };
    el.addEventListener('toggle', closed);
    return () => el.removeEventListener('toggle', closed);
  }, [open, force]);
  if (!open) return null;
  const close = () => {
    place = null;
    force();
  };
  return (
    <div
      ref={ref}
      {...{ popover: 'auto' }}
      role="menu"
      className="menu"
      onKeyDown={(e) => {
        const step = STEPS[e.key] ?? 0;
        if (!step) return;
        e.preventDefault();
        const all = [...e.currentTarget.querySelectorAll('button')];
        all[
          (all.indexOf(document.activeElement as HTMLButtonElement) + step + all.length) % all.length
        ]?.focus();
      }}
    >
      {open.items.map((i) => (
        <button
          type="button"
          role="menuitem"
          key={i.label}
          onClick={() => {
            close();
            // Its button is about to go: the keyboard returns to where it was.
            if (open.from instanceof HTMLElement) open.from.focus();
            i.run();
          }}
        >
          <Icon n={i.icon ?? 'blank'} />
          {i.label}
        </button>
      ))}
    </div>
  );
}
function useForce(): [number, () => void] {
  const [n, f] = useReducer((x: number) => x + 1, 0);
  return [n, f];
}

/** What a view shows when it could not load. */
/** The shape of what is on its way. It waits a moment before showing, so quick answers do not blink. */
export function Skeleton({
  shape = 'rows',
  n = 5,
}: {
  shape?: 'rows' | 'lines' | 'line' | 'tiles' | 'cards';
  n?: number;
}) {
  const { t } = useTranslation();
  return (
    <div className={`sk sk-${shape}`} role="status" aria-label={t('common.loading')}>
      {Array.from({ length: shape === 'line' ? 1 : n }, (_, i) => (
        <span key={i} aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
      ))}
    </div>
  );
}
export function Failed({ error, retry }: { error: ApiError; retry: () => void }) {
  const { t } = useTranslation();
  return (
    <Empty
      role="alert"
      icon="warning"
      title={errorText(error)}
      action={
        <Button icon="refresh" onClick={retry}>
          {t('common.retry')}
        </Button>
      }
    />
  );
}

/** Keeps a broken view from taking the whole window down. */
export class Guard extends Component<{ children: ReactNode; id: string }, { broken: boolean }> {
  override state = { broken: false };
  static getDerivedStateFromError() {
    return { broken: true };
  }
  override componentDidCatch(e: Error) {
    log('error', `view ${this.props.id}: ${e.stack ?? e.message}`);
  }
  override componentDidUpdate(prev: { id: string }) {
    if (prev.id !== this.props.id && this.state.broken) this.setState({ broken: false });
  }
  override render() {
    if (!this.state.broken) return this.props.children;
    return (
      <Empty
        icon="bug"
        title={i18n.t('error.crash')}
        action={<Button onClick={() => this.setState({ broken: false })}>{i18n.t('common.retry')}</Button>}
      />
    );
  }
}
export function Notice() {
  const n = useApp((s) => s.notice);
  const { t } = useTranslation();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!n || !el) return;
    // The last one to enter the top layer is above the dialogs.
    el.showPopover();
    return () => el.hidePopover();
  }, [n]);
  return (
    <div ref={ref} {...{ popover: 'manual' }} className="notice-area">
      {n && (
        <div role={n.error ? 'alert' : 'status'} className={cx('notice', n.error && 'err')}>
          {n.error && <Icon n="error" c="bad" />}
          <span>{n.text}</span>
          <IconButton icon="close" label={t('common.close')} onClick={() => set({ notice: null })} />
        </div>
      )}
    </div>
  );
}

/** Covers what takes files while one is over it. */
export function DropHint({ text }: { text: string }) {
  return (
    <div className="drophint">
      <span>
        <Icon n="attach" /> {text}
      </span>
    </div>
  );
}
