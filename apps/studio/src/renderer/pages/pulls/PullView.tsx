/** One pull request. People decide: the AI never approves or merges. */
import { useCallback, useMemo, useRef, useState } from 'react';
import { TextArea } from '../../affect/text-area';
import { useTranslation } from 'react-i18next';
import type { PullDetail } from '../../../shared/contract';
import { call, useLoad } from '../../api';
import { ask, attempt, goto, notify, startSession, type PullRef } from '../../state';
import { noText, useDraft } from '../../drafts';
import { lost, notesFrom, placesOf, parsePatch, place, written, type Note, type Notes } from '../../patch';
import { Markdown } from '../../parts/Markdown';
import { PatchFile, Pending, Said, Thread, type Actions } from '../../parts/Patch';
import { ago, Button, cx, Failed, H2, Icon, Skeleton, openMenu } from '../../parts/ui';

import { AiReview, useReview } from './AiReview';

const CHECK: Record<PullDetail['checks'], [string, string]> = {
  ok: ['pass', 'ok'],
  failed: ['error', 'bad'],
  running: ['loading', 'acc spin'],
  none: ['circle-outline', 'mut'],
  unknown: ['question', 'mut'],
};
const noNotes: Notes = {};
const isEmptyNotes = (n: Notes) => !Object.keys(n).length;
const METHODS = { squash: 'fold', merge: 'git-merge', rebase: 'git-commit' } as const;
export function PullView({ pull, back }: { pull: PullRef; back?: boolean }) {
  const { t } = useTranslation();
  const { repo, number, folder, projectId } = pull;
  const box = useRef<HTMLTextAreaElement>(null);
  const {
    data: p,
    error,
    loading,
    reload,
  } = useLoad(() => call('github.pull', { repo, number }), [repo, number]);
  const draft = `${repo}#${number}`;
  const [text, setText, clearText] = useDraft<string>(draft, '', noText);
  const [notes, setNotes, clearNotes] = useDraft(`${draft}.lines`, noNotes, isEmptyNotes);
  const [busy, setBusy] = useState(false);
  const reviewed = Boolean(useReview(pull));
  const change = useCallback(
    (file: string, key: string, note: Note | null) =>
      setNotes((all) => {
        const { [key]: _, ...others } = all[file] ?? {};
        const of = note ? { ...others, [key]: note } : others;
        const { [file]: __, ...rest } = all;
        return Object.keys(of).length ? { ...rest, [file]: of } : rest;
      }),
    [setNotes],
  );
  const sha = p?.headSha;
  const actions = useMemo<Actions>(
    () => ({
      change,
      publish: async (file, key, note) => {
        const comments = written({ [file]: { [key]: note } });
        if (!sha || !comments.length) return;
        const o = { repo, number, sha, event: 'COMMENT', body: '', comments } as const;
        if (await attempt(() => call('github.review', o), t('pulls.sent'))) change(file, key, null);
        reload();
      },
      reply: async (thread, body) => {
        const ok = await attempt(() => call('github.reply', { repo, number, thread, body }), t('pulls.sent'));
        reload();
        return ok;
      },
    }),
    [change, sha, repo, number, reload, t],
  );
  const byFile = useMemo(() => Map.groupBy(p?.threads ?? [], (x) => x.file), [p?.threads]);
  /** Threads that no line on the screen can hold. */
  const loose = useMemo(() => {
    const shown = new Set(
      p?.files.flatMap((f) =>
        parsePatch(f.patch ?? '').flatMap((l) => placesOf(l).map((x) => `${f.file} ${x}`)),
      ),
    );
    return (p?.threads ?? []).filter((x) => !x.line || !shown.has(`${x.file} ${place(x.side, x.line)}`));
  }, [p?.files, p?.threads]);
  const gone = useMemo(() => (p ? lost(notes, p.files) : []), [notes, p]);
  const top = back && (
    <button type="button" className="link back" onClick={() => goto('pulls')}>
      <Icon n="arrow-left" /> {t('pulls.title')}
    </button>
  );
  if (error && !p)
    return (
      <div className="scr page">
        {top}
        <Failed error={error} retry={reload} />
      </div>
    );
  if (!p)
    return (
      <div className="scr page">
        {top}
        <h1>{pull.title}</h1>
        <Skeleton shape="lines" n={2} />
        <Skeleton shape="cards" n={3} />
      </div>
    );
  const ready = written(notes);
  const doing = async (run: () => Promise<unknown>, published?: () => void) => {
    setBusy(true);
    if (await attempt(run, t('pulls.sent'))) published?.();
    // Also when it failed: the pull request may have changed.
    reload();
    setBusy(false);
  };
  const review = async (event: 'APPROVE' | 'REQUEST_CHANGES' | 'COMMENT') => {
    if (gone.length) return notify(t('pulls.lost', { count: gone.length }), true);
    if (event === 'REQUEST_CHANGES' && !text.trim()) return notify(t('pulls.needBody'), true);
    if (
      event === 'APPROVE' &&
      (await ask({
        title: t('pulls.approveTitle', { number }),
        text: [
          p.title,
          text.trim() && t('pulls.withComment'),
          ready.length > 0 && t('pulls.withLines', { count: ready.length }),
        ]
          .filter(Boolean)
          .join('\n'),
        yes: t('pulls.approve'),
      })) === null
    )
      return;
    const o = { repo, number, sha: p.headSha, event, body: text, comments: ready };
    await doing(
      () => call('github.review', o),
      () => {
        clearText();
        clearNotes();
      },
    );
  };
  const comment = () => {
    if (ready.length || gone.length) return review('COMMENT');
    return doing(() => call('github.comment', { repo, number, body: text }), clearText);
  };
  const merge = async (method: keyof typeof METHODS) => {
    if (
      (await ask({
        title: t('pulls.mergeTitle', { number, base: p.base }),
        text: [t(`pulls.method.${method}`), (text.trim() || ready.length > 0) && t('pulls.unpublished')]
          .filter(Boolean)
          .join('\n'),
        yes: t('pulls.merge'),
      })) === null
    )
      return;
    await doing(() => call('github.merge', { repo, number, sha: p.headSha, method }));
  };
  const withAi = async () => {
    if (
      (await ask({ title: t('pulls.review'), text: t('pulls.reviewText'), yes: t('pulls.review') })) === null
    )
      return;
    setBusy(true);
    await attempt(async () => {
      const copy = await call('github.worktree', { repo, number, sha: p.headSha, path: folder });
      await startSession({
        projectId: projectId ?? undefined,
        folder: copy,
        prompt: t('pulls.reviewPrompt', { repo, number, title: p.title, base: `origin/${p.base}` }),
      });
    });
    setBusy(false);
  };
  const use = (said: string) => {
    setText(text.trim() ? `${text.trim()}\n\n${said}` : said);
    box.current?.focus();
  };
  const putOnLines = (found: ReturnType<typeof notesFrom>) => {
    for (const [file, of] of Object.entries(found.notes))
      for (const [key, note] of Object.entries(of)) {
        const had = notes[file]?.[key]?.body.trim();
        if (!had) change(file, key, note);
        else if (!had.includes(note.body)) change(file, key, { ...note, body: `${had}\n\n${note.body}` });
      }
    const { count, out } = found;
    notify(
      [t('pulls.placed', { count }), out > 0 && t('pulls.notPlaced', { count: out })]
        .filter(Boolean)
        .join(' '),
    );
  };
  const conflicts = p.mergeable === false;
  const isOpen = p.state === 'open';
  const sum = (k: 'additions' | 'deletions') => p.files.reduce((n, f) => n + f[k], 0);
  return (
    <div className="scr page">
      {top}
      <h1>
        {p.title} <span className="mut">#{number}</span>
      </h1>
      <div className="facts">
        <span className={cx('pill', p.draft ? 'draft' : p.state)}>
          <Icon n={p.state === 'merged' ? 'git-merge' : 'git-pull-request'} />
          {t(p.draft ? 'pulls.draft' : `pulls.state.${p.state}`)}
        </span>
        <span className="branch mono ell">{p.head}</span>
        <Icon n="arrow-right" c="mut" />
        <span className="branch mono ell">{p.base}</span>
        <span className="mut">
          {p.author} · {ago(p.updatedAt)}
        </span>
        <span className="mut">
          <Icon n={CHECK[p.checks][0]} c={CHECK[p.checks][1]} /> {t(`checks.${p.checks}`)}
        </span>
      </div>
      <div className="btns">
        {isOpen && folder && (
          <Button primary={!reviewed} icon="eye" disabled={busy} onClick={() => withAi()}>
            {t(reviewed ? 'pulls.reviewAgain' : 'pulls.review')}
          </Button>
        )}
        <Button icon="link-external" onClick={() => attempt(() => call('app.openExternal', { url: p.url }))}>
          {t('pulls.openGithub')}
        </Button>
        <Button icon="refresh" busy={loading} onClick={reload}>
          {t('common.refresh')}
        </Button>
        {isOpen && !projectId && <span className="mut">{t('pulls.needsProject')}</span>}
      </div>
      {isOpen && <AiReview pull={pull} sha={p.headSha} files={p.files} onUse={use} onPlace={putOnLines} />}
      {p.body && (
        <section>
          <Markdown text={p.body} />
        </section>
      )}
      <section>
        <H2 icon="files">
          {t('pulls.files', { count: p.files.length + p.moreFiles })}{' '}
          <span className="ok num">+{sum('additions')}</span>{' '}
          <span className="bad num">-{sum('deletions')}</span>
        </H2>
        {p.moreFiles > 0 && <p className="warn">{t('pulls.moreFiles', { count: p.moreFiles })}</p>}
        {gone.length > 0 && (
          <div className="lost">
            <p className="warn">
              <Icon n="warning" /> {t('pulls.lost', { count: gone.length })}
            </p>
            {gone.map((x) => (
              <Pending key={x.file + x.key} file={x.file} id={x.key} note={x.note} actions={actions} isLost />
            ))}
          </div>
        )}
        {p.files.map((f, i) => (
          <PatchFile
            key={f.file}
            f={f}
            open={i < 3}
            threads={byFile.get(f.file)}
            notes={notes[f.file]}
            actions={isOpen ? actions : undefined}
          />
        ))}
      </section>
      <section>
        <H2 icon="comment-discussion">{t('pulls.conversation')}</H2>
        {p.comments.map((c, i) => (
          <Said key={i} {...c} />
        ))}
        {loose.map((x) => (
          <Thread key={x.id} thread={x} reply={isOpen ? actions.reply : undefined} named />
        ))}
        {!p.comments.length && !loose.length && <p className="mut">{t('pulls.noComments')}</p>}
      </section>
      {isOpen && (
        <div className="decide">
          <TextArea
            ref={box}
            readOnly={busy}
            minRows={1}
            maxRows={14}
            aria-label={t('pulls.write')}
            placeholder={t('pulls.write')}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <div className="btns">
            <Button icon="comment" disabled={busy || (!text.trim() && !ready.length)} onClick={comment}>
              {t('pulls.comment')}
              {ready.length > 0 && <span className="num">{ready.length}</span>}
            </Button>
            {!p.mine && (
              <Button icon="check" disabled={busy} onClick={() => review('APPROVE')}>
                {t('pulls.approve')}
              </Button>
            )}
            {!p.mine && (
              <Button icon="request-changes" disabled={busy} onClick={() => review('REQUEST_CHANGES')}>
                {t('pulls.requestChanges')}
              </Button>
            )}
            <span className="sp" />
            {(conflicts || p.draft) && (
              <span className="mut">
                {t(conflicts ? 'pulls.conflicts' : 'pulls.isDraft', { base: p.base })}
              </span>
            )}
            <Button
              icon="git-merge"
              disabled={busy || p.draft || conflicts}
              onClick={(e) =>
                openMenu(
                  e,
                  (['squash', 'merge', 'rebase'] as const).map((m) => ({
                    label: t(`pulls.method.${m}`),
                    icon: METHODS[m],
                    run: () => void merge(m),
                  })),
                )
              }
            >
              {t('pulls.merge')}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
