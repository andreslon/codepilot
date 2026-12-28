/** What an AI said about a pull request, to publish it after reading it. */
import { useMemo } from 'react';
import { Badge } from '../../affect/badge';
import { useTranslation } from 'react-i18next';
import { reviewOf } from '../../../shared/reviews';
import { unsigned } from '../../../shared/signature';
import type { PullFile } from '../../../shared/contract';
import { call, useLoad } from '../../api';
import { useApp, openSession, type PullRef } from '../../state';
import { notesFrom } from '../../patch';
import { Markdown } from '../../parts/Markdown';
import { Button, H2, Skeleton, StateIcon } from '../../parts/ui';

/** The last session where an AI reviewed this pull request. */
export function useReview(pull: PullRef) {
  const sessions = useApp((s) => s.sessions);
  return useMemo(
    () =>
      sessions
        .map((s) => ({ s, of: reviewOf(s.cwd) }))
        .filter(({ of }) => of?.repo === pull.repo && of.number === pull.number)
        .sort((a, b) => b.s.updatedAt - a.s.updatedAt)[0],
    [sessions, pull.repo, pull.number],
  );
}
export function AiReview({
  pull,
  sha,
  files,
  onUse,
  onPlace,
}: {
  pull: PullRef;
  sha: string;
  files: PullFile[];
  onUse: (text: string) => void;
  onPlace: (found: ReturnType<typeof notesFrom>) => void;
}) {
  const { t } = useTranslation();
  const found = useReview(pull);
  const s = found?.s;
  const busy = s?.state === 'working' || s?.state === 'waiting';
  const { data } = useLoad(
    async () => (s && !busy ? call('sessions.read', { id: s.id, limit: 400 }) : null),
    [s?.id, s?.updatedAt, busy],
  );
  const sign = useApp((x) => x.settings.sign);
  const last = data?.flatMap((m) => (m.kind === 'user' || m.kind === 'tool' ? [] : [m.text.trim()])).at(-1);
  const said = last && (sign ? last : unsigned(last));
  const onLines = useMemo(() => notesFrom(said ?? '', files), [said, files]);
  if (!s) return null;
  if (!busy && data && !said) return null;
  return (
    <section className="aireview">
      <div className="h2row">
        <H2 icon="eye">{t('pulls.aiReview')}</H2>
        {busy && (
          <span className={s.state === 'waiting' ? 'warn' : 'mut'}>
            <StateIcon state={s.state} /> {t(`state.${s.state}`)}
          </span>
        )}
        {!busy && !sha.startsWith(found.of?.sha ?? '') && <Badge tone="warning">{t('pulls.aiOld')}</Badge>}
        <span className="sp" />
        <Button icon="comment-discussion" onClick={() => openSession(s)}>
          {t('pulls.aiSession')}
        </Button>
        {!busy && said && (
          <Button primary={!onLines.count} icon="arrow-down" onClick={() => onUse(said)}>
            {t('pulls.aiUse')}
          </Button>
        )}
        {!busy && onLines.count > 0 && (
          <Button primary icon="comment-draft" onClick={() => onPlace(onLines)}>
            {t('pulls.aiPlace', { count: onLines.count })}
          </Button>
        )}
      </div>
      {!busy && !data && <Skeleton shape="lines" n={2} />}
      {!busy && said && (
        <div className="prose">
          <Markdown text={said} />
        </div>
      )}
    </section>
  );
}
