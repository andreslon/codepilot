/** One AI session: its conversation, its terminal and what it needs from the person. */
import { memo, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ThinkingLoader } from '../affect/thinking-loader';
import { ToolCallCard, ToolCallGroup } from '../affect/tool-call-card';
import { useTranslation } from 'react-i18next';
import { reviewOf } from '../../shared/reviews';
import type { Message, Session } from '../../shared/contract';
import { pasted } from '../../shared/paste';
import { call, useLoad } from '../api';
import i18n from '../i18n';
import {
  ask,
  attempt,
  closeTab,
  endedTerm,
  notify,
  openSession,
  set,
  startSession,
  useApp,
  openPull,
} from '../state';
import { Markdown } from './Markdown';
import { forAi, TAKES, useDrop } from './drop';
import { pasteInto, TerminalView } from './Terminal';
import {
  AiMark,
  aiName,
  Button,
  compact,
  cx,
  DropHint,
  Failed,
  Icon,
  IconButton,
  Segmented,
  StateIcon,
  Skeleton,
  Empty,
} from './ui';

type ToolMessage = Extract<Message, { kind: 'tool' }>;
const TOOL: [RegExp, string][] = [
  [/^(bash|shell|powershell|exec)/i, 'terminal'],
  [/edit|write|patch/i, 'edit'],
  [/read|notebook/i, 'file'],
  [/grep|glob|search/i, 'search'],
  [/fetch|web/i, 'globe'],
  [/agent|task/i, 'account'],
  [/skill/i, 'book'],
];
/** The card of a call. It is a function and not a component: the group reads the properties of the card. */
function tool(m: ToolMessage, key: string) {
  const [first = '', ...rest] = m.detail.split('\n');
  return (
    <ToolCallCard
      key={key}
      name={m.name}
      summary={first}
      icon={<Icon n={TOOL.find(([re]) => re.test(m.name))?.[1] ?? 'tools'} />}
      status={m.error ? 'error' : 'success'}
      args={rest.length ? m.detail : undefined}
      result={(!m.diff.length && m.output) || undefined}
      defaultOpen={m.diff.length > 0}
    >
      {m.diff.length > 0 && (
        <div className="code">
          {m.diff.map((l, i) => (
            <div key={i} className={l[0] === '+' ? 'a' : 'd'}>
              {l}
            </div>
          ))}
        </div>
      )}
    </ToolCallCard>
  );
}
/** From here, calls in a row that only looked become one line. Edits always stay in sight. */
const GROUP = 3;
function said(messages: Message[]): ReactNode[] {
  const out: ReactNode[] = [];
  let row: ReactNode[] = [];
  let first = '';
  const flush = () => {
    if (row.length < GROUP) out.push(...row);
    else out.push(<ToolCallGroup key={`group ${first}`}>{row}</ToolCallGroup>);
    row = [];
  };
  // Only the last messages come, so a position would move to another message with each new one.
  const times = new Map<string, number>();
  messages.forEach((m) => {
    const base = `${m.kind} ${m.at}`;
    const n = times.get(base) ?? 0;
    times.set(base, n + 1);
    const i = `${base} ${n}`;
    if (m.kind === 'tool' && !m.diff.length) {
      if (!row.length) first = i;
      return row.push(tool(m, i));
    }
    flush();
    if (m.kind === 'tool') out.push(tool(m, i));
    else if (m.kind === 'user')
      out.push(
        <div key={i} className="said">
          {m.text}
        </div>,
      );
    else out.push(<Markdown key={i} text={m.text} />);
  });
  flush();
  return out;
}
const Conversation = memo(function Conversation({ s }: { s: Session }) {
  const { t } = useTranslation();
  const [limit, setLimit] = useState(120);
  const { data, error, reload } = useLoad(
    () => call('sessions.read', { id: s.id, limit }),
    [s.id, s.updatedAt, s.state, limit],
  );
  const shown = useMemo(() => data && said(data), [data]);
  const box = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  useEffect(() => {
    if (stick.current && box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [data]);
  if (error && !data) return <Failed error={error} retry={reload} />;
  return (
    <div
      className="scr"
      ref={box}
      onScroll={(e) =>
        (stick.current =
          e.currentTarget.scrollHeight - e.currentTarget.scrollTop - e.currentTarget.clientHeight < 60)
      }
    >
      <div className="msgs">
        {data && data.length >= limit && (
          <button
            type="button"
            className="link"
            onClick={() => ((stick.current = false), setLimit(Math.min(2000, limit * 3)))}
          >
            {t('common.more', { count: limit })}
          </button>
        )}
        {!data && <Skeleton shape="lines" n={5} />}
        {data?.length === 0 && (
          <div className="mut">
            {s.ai === 'claude' || s.ai === 'codex'
              ? t('session.empty')
              : t('session.onlyTerminal', { name: aiName(s.ai) })}
          </div>
        )}
        {shown}
        {s.state === 'working' && <ThinkingLoader phases={[t('state.working')]} />}
      </div>
    </div>
  );
});

const views = new Map<string, 'chat' | 'term'>();
const drafts = new Map<string, string>();
/** A copied file keeps its path. A copied picture has none, so it is saved first. */
async function pastedPath(file: File): Promise<string | null> {
  const path = window.studio.pathOf(file);
  if (path) return path;
  const type = file.type as 'image/png' | 'image/jpeg' | 'image/gif' | 'image/webp';
  if (!['image/png', 'image/jpeg', 'image/gif', 'image/webp'].includes(type) || file.size > MAX_PASTE)
    return null;
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000)
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return call('fs.paste', { type, data: btoa(binary) });
}
const MAX_PASTE = 10 * 1024 * 1024;
/** Adds text to the message box of a session, also when it is not on screen. */
export function addToDraft(id: string, text: string): void {
  const had = drafts.get(id) ?? '';
  drafts.set(id, `${had}${/\S$/.test(had) ? ' ' : ''}${text} `);
  window.dispatchEvent(new CustomEvent('studio:draft', { detail: id }));
}

export function SessionView({
  id,
  compactHead,
  focus = true,
}: {
  id: string;
  compactHead?: boolean;
  focus?: boolean;
}) {
  const { t } = useTranslation();
  const s = useApp((x) =>
    x.sessions.find((y) => y.id === id || (id.startsWith('term:') && y.termId === id.slice(5))),
  );
  const project = useApp((x) => x.projects.find((p) => p.id === s?.projectId));
  const ready = useApp((x) => x.progress.total === 0);
  // What was typed before the session had its name.
  const before = `term:${s?.termId}`;
  const [mode, setMode] = useState(views.get(id) ?? views.get(before) ?? (s?.termId ? 'term' : 'chat'));
  const [draft, setDraft] = useState(drafts.get(id) ?? drafts.get(before) ?? '');
  const sending = useRef(false);
  const [starting, setStarting] = useState(false);
  const ended = useApp((x) => (s?.termId ? undefined : endedTerm(x, id)));
  const live = Boolean(s?.termId);
  const had = useRef(live);
  useEffect(() => {
    // Starting it shows the terminal; ending it shows the conversation, unless the last screen has an error.
    if (had.current !== live) setMode(live || ended?.failed ? 'term' : 'chat');
    had.current = live;
  }, [live, ended]);
  useEffect(() => void views.set(id, mode), [id, mode]);
  useEffect(() => void drafts.set(id, draft), [id, draft]);
  useEffect(() => {
    const on = (e: Event) => (e as CustomEvent).detail === id && setDraft(drafts.get(id) ?? '');
    window.addEventListener('studio:draft', on);
    return () => window.removeEventListener('studio:draft', on);
  }, [id]);
  const box = useRef<HTMLTextAreaElement>(null);
  const { aim, on } = useDrop(
    s
      ? (paths) => {
          if (!paths.length) return notify(t('session.noPath'), true);
          const text = paths.map((p) => forAi(p, s.cwd)).join(' ');
          if (s.termId && mode === 'term') return pasteInto(s.termId, `${text} `);
          setMode('chat');
          addToDraft(id, text);
          box.current?.focus();
        }
      : null,
  );
  const updated = s?.updatedAt ?? 0;
  useEffect(() => {
    if (updated) set((x) => ({ seen: { ...x.seen, [id]: updated } }));
  }, [id, updated]);

  if (!s && ended)
    return (
      <div className="ses">
        <div className="bar">
          <span className="mut">{t('session.ended')}</span>
        </div>
        <TerminalView key={ended.id} id={ended.id} focus={focus} />
      </div>
    );
  if (!s)
    return ready ? <Empty icon="comment-discussion" title={t('session.gone')} /> : <Skeleton shape="lines" />;
  const resume = async (prompt?: string) => {
    setStarting(true);
    const ok = await startSession({
      projectId: s.projectId ?? undefined,
      ai: s.ai,
      resume: s.id,
      prompt,
    });
    setStarting(false);
    return ok;
  };
  const send = async () => {
    // A second Enter would send the same text again.
    if (sending.current) return;
    sending.current = true;
    await deliver().finally(() => (sending.current = false));
  };
  const deliver = async () => {
    const text = draft.trim();
    if (!text) return;
    // What the person writes meanwhile stays.
    const sent = () => setDraft((now) => (now.trim() === text ? '' : now));
    if (!s.termId) {
      if (
        s.state === 'elsewhere' &&
        (await ask({
          title: t('session.continue'),
          text: t('session.continueElsewhere'),
          yes: t('session.continue'),
        })) === null
      )
        return;
      if (await resume(text)) sent();
      return;
    }
    // Typing into a permission question could answer it by accident.
    if (s.state === 'waiting') return notify(t('session.permission', { name: aiName(s.ai) }), true);
    const term = s.termId;
    await attempt(async () => {
      await call('term.write', { id: term, data: pasted(text) });
      await new Promise((r) => setTimeout(r, 120));
      await call('term.write', { id: term, data: '\r' });
      sent();
    });
  };
  const stop = async () => {
    if (!s.termId) return;
    const busy = s.state === 'working' || s.state === 'waiting';
    if (
      busy &&
      (await ask({
        title: t('session.stop'),
        text: t('session.stopText'),
        yes: t('session.stop'),
        danger: true,
      })) === null
    )
      return;
    const gone = !s.prompts;
    await attempt(() => call('term.kill', { id: s.termId as string }));
    if (gone) void closeTab(`session:${id}`);
  };
  const review = reviewOf(s.cwd);
  const termId = s.termId ?? ended?.id;
  const shown = termId && mode === 'term' ? 'term' : 'chat';
  return (
    <div className={cx('ses', TAKES)} {...on}>
      {aim && <DropHint text={t('session.dropHere')} />}
      <div className="bar">
        <AiMark id={s.ai} />
        {compactHead ? (
          <b className="ell">
            {s.title} <span className="mut">{project?.name}</span>
          </b>
        ) : (
          <span className="mut ell">
            <StateIcon state={s.state} /> {t(`state.${s.state}`)}
            {s.contextTokens > 0 && ` · ${t('session.context', { value: compact(s.contextTokens) })}`}
          </span>
        )}
        <span className="sp" />
        {termId && (
          <Segmented
            label={t('session.chat')}
            value={shown}
            onChange={setMode}
            options={[
              ['term', t('session.terminal'), 'terminal'],
              ['chat', t('session.chat'), 'comment-discussion'],
            ]}
          />
        )}
        {review && (
          <Button
            icon="git-pull-request"
            onClick={() =>
              openPull({
                repo: review.repo,
                number: review.number,
                title: `${review.repo} #${review.number}`,
                folder: project?.folders[0] ?? '',
                projectId: s.projectId,
              })
            }
          >
            {t('session.toPull', { number: review.number })}
          </Button>
        )}
        {compactHead && (
          <IconButton icon="go-to-file" label={t('parallel.open')} onClick={() => openSession(s)} />
        )}
        {live && <IconButton icon="debug-stop" label={t('session.stop')} onClick={() => stop()} />}
      </div>
      {shown === 'term' && termId ? (
        <TerminalView key={termId} id={termId} focus={focus} />
      ) : (
        <Conversation s={s} />
      )}
      {shown === 'chat' && s.state === 'waiting' && (
        <div className="permit">
          <b>
            <Icon n="bell-dot" c="warn" /> {t('session.permission', { name: aiName(s.ai) })}
          </b>
          <pre>{s.pending}</pre>
          <Button primary icon="terminal" onClick={() => setMode('term')}>
            {t('session.answer')}
          </Button>
        </div>
      )}
      {shown === 'chat' && s.state !== 'waiting' && (
        <form
          className="composer"
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
        >
          <textarea
            ref={box}
            aria-label={t('session.placeholder')}
            placeholder={t('session.placeholder')}
            value={draft}
            rows={compactHead ? 1 : 3}
            onChange={(e) => setDraft(e.target.value)}
            onPaste={(e) => {
              const list = [...e.clipboardData.files];
              if (!list.length) return;
              e.preventDefault();
              void attempt(async () => {
                const paths = await Promise.all(list.map(pastedPath));
                const text = paths.filter((p): p is string => p !== null).map((p) => forAi(p, s.cwd));
                if (text.length) addToDraft(id, text.join(' '));
                if (text.length < list.length) notify(t('session.pasteBad'), true);
              });
            }}
            onKeyDown={(e) => {
              if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return;
              e.preventDefault();
              void send();
            }}
          />
          <div>
            <span className="mut ell">{s.model?.replace(/^claude-/, '')}</span>
            <span className="sp" />
            {!live && !draft.trim() && (
              <Button icon="play" disabled={starting} onClick={() => resume()}>
                {t('session.continue')}
              </Button>
            )}
            <button
              type="submit"
              className={cx('send', !draft.trim() && 'off')}
              disabled={starting || !draft.trim()}
              aria-label={i18n.t('session.send')}
              title={i18n.t('session.send')}
            >
              <Icon n={starting ? 'loading' : 'arrow-up'} c={cx(starting && 'spin')} />
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
