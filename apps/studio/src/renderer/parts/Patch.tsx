/** One file of a pull request: its diff, the threads on its lines and the comments being prepared. */
import { Fragment, memo, useMemo, useState, type KeyboardEvent, type ReactNode } from 'react';
import { TextArea } from '../affect/text-area';
import { useTranslation } from 'react-i18next';
import type { PullFile, PullThread } from '../../shared/contract';
import { noText, useDraft } from '../drafts';
import { parsePatch, place, placesOf, spot, type Note } from '../patch';
import { baseName } from '../paths';
import { Markdown } from './Markdown';
import { ago, Button, cx, FileIcon, Icon, IconButton } from './ui';

/** Empty when the pull request is closed: there is nothing to write. */
export interface Actions {
  /** Without a note, it removes the one in that place. */
  change: (file: string, key: string, note: Note | null) => void;
  publish: (file: string, key: string, note: Note) => Promise<void>;
  reply: (thread: number, body: string) => Promise<boolean>;
}

export function Said({
  author,
  at,
  body,
  file,
}: {
  author: string;
  at: number;
  body: string;
  file?: string;
}) {
  return (
    <div className="note">
      <header>
        <b>{author}</b> <span className="mut">{ago(at)}</span>
        {file && <span className="mut mono ell">{file}</span>}
      </header>
      <Markdown text={body} />
    </div>
  );
}
export function Thread({
  thread,
  reply,
  named,
}: {
  thread: PullThread;
  reply?: Actions['reply'];
  named?: boolean;
}) {
  const { t } = useTranslation();
  const [text, setText, clear] = useDraft<string>(`reply.${thread.id}`, '', noText);
  const [open, setOpen] = useState(Boolean(text));
  const [busy, setBusy] = useState(false);
  const send = async () => {
    setBusy(true);
    const ok = await reply?.(thread.id, text);
    setBusy(false);
    if (!ok) return;
    clear();
    setOpen(false);
  };
  return (
    <div className="thread">
      {thread.comments.map((c, i) => (
        <Said key={i} {...c} file={named && !i ? thread.file : undefined} />
      ))}
      {reply && !open && (
        <Button icon="reply" onClick={() => setOpen(true)}>
          {t('pulls.reply')}
        </Button>
      )}
      {reply && open && (
        <>
          <TextArea
            autoFocus
            readOnly={busy}
            minRows={2}
            aria-label={t('pulls.reply')}
            placeholder={t('pulls.reply')}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <div className="btns">
            <Button primary icon="reply" disabled={!text.trim()} onClick={send}>
              {t('pulls.reply')}
            </Button>
            <Button
              onClick={() => {
                clear();
                setOpen(false);
              }}
            >
              {t('common.cancel')}
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
/** A comment that only this computer has. */
export function Pending({
  file,
  id,
  note,
  actions,
  isLost,
}: {
  file: string;
  id: string;
  note: Note;
  actions: Actions;
  isLost?: boolean;
}) {
  const { t } = useTranslation();
  const label = t('pulls.lineComment', { line: note.line });
  return (
    <div className="thread pending">
      <header>
        <Icon n={isLost ? 'warning' : 'comment-draft'} c={isLost ? 'warn' : 'acc'} />
        {isLost ? <span className="mono ell">{`${file}:${note.line}`}</span> : <b>{t('pulls.pending')}</b>}
        <span className="sp" />
        <IconButton icon="trash" label={t('pulls.discard')} onClick={() => actions.change(file, id, null)} />
      </header>
      {isLost && <pre>{note.code}</pre>}
      <TextArea
        // One without text was just created with a click.
        autoFocus={!note.body}
        minRows={2}
        aria-label={label}
        placeholder={label}
        value={note.body}
        onChange={(e) => actions.change(file, id, { ...note, body: e.target.value })}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && !note.body) actions.change(file, id, null);
        }}
      />
      {!isLost && (
        <div className="btns">
          <Button icon="comment" disabled={!note.body.trim()} onClick={() => actions.publish(file, id, note)}>
            {t('pulls.publishNow')}
          </Button>
          <small className="mut">{t('pulls.pendingHint')}</small>
        </div>
      )}
    </div>
  );
}

/** The arrows go through the lines, so Tab does not stop in each one. */
function move(e: KeyboardEvent<HTMLElement>) {
  const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
  if (!step || !(e.target instanceof HTMLElement) || !e.target.matches('button.num')) return;
  const all = [...e.currentTarget.querySelectorAll<HTMLElement>('button.num')];
  const next = all[all.indexOf(e.target) + step];
  if (!next) return;
  e.preventDefault();
  next.focus();
}
function Patch({
  file,
  patch,
  threads,
  notes,
  actions,
}: {
  file: string;
  patch: string;
  threads: PullThread[];
  notes: Record<string, Note>;
  actions?: Actions;
}) {
  const { t } = useTranslation();
  const lines = useMemo(() => parsePatch(patch), [patch]);
  const first = lines.findIndex((l) => spot(l));
  return (
    <div className="patch" onKeyDown={move}>
      {lines.map((l, i) => {
        const at = spot(l);
        if (!at)
          return (
            <div key={i} className={l.kind}>
              <Shown text={l.text || ' '} />
            </div>
          );
        const places = placesOf(l);
        const under: ReactNode[] = threads
          .filter((x) => x.line !== null && places.includes(place(x.side, x.line)))
          .map((x) => <Thread key={x.id} thread={x} reply={actions?.reply} />);
        const key = place(at.side, at.line);
        const note = notes[key];
        // Its text changed after writing it: the page shows it above the files.
        if (note && actions && note.code === l.text)
          under.push(<Pending key="new" file={file} id={key} note={note} actions={actions} />);
        return (
          <Fragment key={i}>
            <div className={cx('ln', l.kind)}>
              {actions ? (
                <button
                  type="button"
                  className="num"
                  tabIndex={i === first ? 0 : -1}
                  aria-label={t('pulls.lineComment', { line: at.line })}
                  title={t('pulls.lineComment', { line: at.line })}
                  onClick={(e) => {
                    if (!note) actions.change(file, key, { ...at, code: l.text, body: '' });
                    else
                      e.currentTarget.parentElement?.nextElementSibling
                        ?.querySelector<HTMLElement>('.pending textarea')
                        ?.focus();
                  }}
                >
                  <Icon n="add" />
                  {at.line}
                </button>
              ) : (
                <span className="num">{at.line}</span>
              )}
              <Shown text={l.text || ' '} />
            </div>
            {under.length > 0 && <div className="under">{under}</div>}
          </Fragment>
        );
      })}
    </div>
  );
}
/** Characters that nobody sees, or that change the order of the ones around them. */
const HIDDEN = /([\u00ad\u061c\u200b\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff])/;
function Shown({ text }: { text: string }) {
  if (!HIDDEN.test(text)) return text;
  return text.split(HIDDEN).map((part, i) =>
    HIDDEN.test(part) ? (
      <mark key={i} className="hiddenchar">
        U+{part.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}
      </mark>
    ) : (
      part
    ),
  );
}
const NO_NOTES = {};
const NO_THREADS: PullThread[] = [];
/** It keeps still while the person writes in another file: a pull request can have hundreds. */
export const PatchFile = memo(function PatchFile({
  f,
  open,
  threads = NO_THREADS,
  notes = NO_NOTES,
  actions,
}: {
  f: PullFile;
  open: boolean;
  threads?: PullThread[];
  notes?: Record<string, Note>;
  actions?: Actions;
}) {
  const { t } = useTranslation();
  const count = threads.length + Object.keys(notes).length;
  const [opened, setOpened] = useState(open);
  const [drawn, setDrawn] = useState(open);
  // It stays open when its last comment goes away.
  if (count > 0 && !opened) setOpened(true);
  return (
    <details
      className="pfile"
      open={opened}
      // Hundreds of files draw their lines only when someone looks.
      onToggle={(e) => e.currentTarget.open && setDrawn(true)}
    >
      <summary>
        <FileIcon name={baseName(f.file)} />
        <span className="mono ell grow">
          <Shown text={f.file} />
        </span>
        {HIDDEN.test(f.patch ?? '') && (
          <span className="warn">
            <Icon n="warning" /> {t('pulls.hiddenChars')}
          </span>
        )}
        {count > 0 && (
          <span className="mut num" title={t('pulls.onLines', { count })}>
            <Icon n="comment" /> {count}
          </span>
        )}
        <span className="ok num">+{f.additions}</span>
        <span className="bad num">-{f.deletions}</span>
      </summary>
      {!f.patch && <p className="hint">{t('pulls.noPatch')}</p>}
      {f.patch && (drawn || opened) && (
        <Patch file={f.file} patch={f.patch} threads={threads} notes={notes} actions={actions} />
      )}
    </details>
  );
});
