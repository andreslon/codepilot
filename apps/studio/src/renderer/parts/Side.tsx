/** Side bar of a project: sessions and pull requests on top, files below, and search. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { TextField } from '../affect/text-field';
import { useTranslation } from 'react-i18next';
import type { Project, SearchHit, Session } from '../../shared/contract';
import { call, useLoad } from '../api';
import i18n from '../i18n';
import {
  ask,
  attempt,
  errorText,
  get,
  notify,
  openFile,
  openSession,
  openTab,
  preferredAi,
  set,
  startSession,
  unsavedIn,
  useApp,
  useIndexing,
} from '../state';
import { Files } from './Files';
import { Sash } from './Sash';
import { TAB } from './tree';
import { baseName, locate, parent } from '../paths';
import {
  ago,
  AiMark,
  aiName,
  cx,
  FileIcon,
  Icon,
  IconButton,
  openMenu,
  StateIcon,
  Skeleton,
  SearchField,
} from './ui';

function Section({
  id,
  icon,
  title,
  count,
  children,
  actions,
}: {
  id: string;
  icon: string;
  title: string;
  count?: number;
  children: React.ReactNode;
  actions?: React.ReactNode;
}) {
  const [open, setOpen] = useState(localStorage.getItem(`studio.sec.${id}`) !== '0');
  return (
    <section className="sec">
      <div className="sech">
        <button
          type="button"
          aria-expanded={open}
          onClick={() => {
            localStorage.setItem(`studio.sec.${id}`, open ? '0' : '1');
            setOpen(!open);
          }}
        >
          <Icon n={open ? 'chevron-down' : 'chevron-right'} />
          <Icon n={icon} c="mut" />
          <span className="ell">{title}</span>
          {count !== undefined && <span className="mut num">{count}</span>}
        </button>
        {actions}
      </div>
      {open && children}
    </section>
  );
}

function newSessionMenu(e: React.MouseEvent, project: Project): void {
  const { t } = i18n;
  const first = preferredAi(project);
  const list = get()
    .ais.filter((a) => a.installed)
    .sort((a, b) => Number(b.id === first) - Number(a.id === first));
  if (list.length === 1 && project.folders.length === 1) return void startSession({ projectId: project.id });
  openMenu(
    e,
    list.flatMap((a) =>
      project.folders.map((f) => ({
        label: `${t('side.newSessionWith', { name: a.name })}${project.folders.length > 1 ? ` · ${baseName(f)}` : ''}`,
        icon: 'add',
        run: () => void startSession({ projectId: project.id, ai: a.id, folder: f }),
      })),
    ),
  );
}

export function SessionRow({ s, on, where }: { s: Session; on?: boolean; where?: string | undefined }) {
  const { t } = useTranslation();
  return (
    <button
      type="button"
      className={cx('row two', on && 'on')}
      aria-current={on}
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData(TAB, JSON.stringify({ kind: 'session', id: s.id }));
        e.dataTransfer.effectAllowed = 'move';
      }}
      onClick={() => void openSession(s)}
    >
      <StateIcon state={s.state} />
      <span className="grow">
        <span className="ell">{s.title}</span>
        <small className="mut ell">
          {[where, s.state === 'paused' ? ago(s.updatedAt) : t(`state.${s.state}`), s.branch]
            .filter(Boolean)
            .join(' · ')}
        </small>
      </span>
      <AiMark id={s.ai} />
    </button>
  );
}
const ORDER: Record<Session['state'], number> = { waiting: 0, working: 1, ready: 2, elsewhere: 3, paused: 4 };
const FEW = 6;
function Sessions({ project }: { project: Project }) {
  const { t } = useTranslation();
  const all = useApp((s) => s.sessions);
  const active = useApp((s) => s.active[project.id]);
  const indexing = useIndexing();
  const [more, setMore] = useState(0);
  const list = useMemo(
    () =>
      all
        .filter((s) => s.projectId === project.id)
        .sort((a, b) => ORDER[a.state] - ORDER[b.state] || b.updatedAt - a.updatedAt),
    [all, project.id],
  );
  const shown = list.slice(0, Math.max(FEW, list.filter((s) => s.termId).length) + more);
  return (
    <Section
      id="sessions"
      icon="comment-discussion"
      title={t('side.sessions')}
      count={list.length}
      actions={
        <IconButton icon="add" label={t('side.newSession')} onClick={(e) => newSessionMenu(e, project)} />
      }
    >
      {!list.length && (indexing ? <Skeleton n={3} /> : <p className="hint">{t('side.noSessions')}</p>)}
      {shown.map((s) => (
        <SessionRow key={s.id} s={s} on={active === `session:${s.id}`} />
      ))}
      {list.length > shown.length && (
        <button type="button" className="link pad" onClick={() => setMore(more + 50)}>
          {t('common.more', { count: list.length - shown.length })}
        </button>
      )}
    </Section>
  );
}
function ProjectPulls({ project }: { project: Project }) {
  const { t } = useTranslation();
  const { data } = useLoad(
    async () => ((await call('github.status')) ? call('github.pulls', { projectId: project.id }) : null),
    [project.id],
  );
  if (!data?.pulls.length) return null;
  return (
    <Section id="pulls" icon="git-pull-request" title={t('nav.pulls')} count={data.pulls.length}>
      {data.pulls.slice(0, 8).map((p) => (
        <button
          type="button"
          key={`${p.repo}${p.number}`}
          className="row two"
          onClick={() =>
            openTab({ kind: 'pull', repo: p.repo, number: p.number, title: p.title, folder: p.folder })
          }
        >
          <Icon n="git-pull-request" c="mut" />
          <span className="grow">
            <span className="ell">{p.title}</span>
            <small className="mut ell">
              #{p.number} · {p.author}
              {p.requested ? ` · ${t('pulls.asked')}` : ''}
            </small>
          </span>
        </button>
      ))}
    </Section>
  );
}

/* ---------- search ---------- */
function Search({ project }: { project: Project }) {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const [regex, setRegex] = useState(false);
  const [matchCase, setCase] = useState(false);
  const [replacing, setReplacing] = useState(false);
  const [replacement, setReplacement] = useState('');
  const [round, again] = useState(0);
  const [result, setResult] = useState<{ hits: SearchHit[]; more: boolean } | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const turn = useRef(0);
  useEffect(() => {
    const mine = ++turn.current;
    setError('');
    setBusy(false);
    if (query.trim().length < 2) return setResult(null);
    setBusy(true);
    const wait = setTimeout(() => {
      call('fs.search', { roots: project.folders, query, regex, matchCase }).then(
        (r) => mine === turn.current && (setBusy(false), setResult(r)),
        (e) => mine === turn.current && (setBusy(false), setResult(null), setError(errorText(e))),
      );
    }, 250);
    return () => clearTimeout(wait);
  }, [query, regex, matchCase, project.folders, round]);
  const groups = useMemo(() => {
    const m = new Map<string, SearchHit[]>();
    for (const h of result?.hits ?? []) m.set(h.path, [...(m.get(h.path) ?? []), h]);
    return [...m];
  }, [result]);
  const replace = async (list: typeof groups) => {
    const files = list.map(([path]) => path);
    if (files.some(unsavedIn)) return notify(t('side.saveFirst'), true);
    const what = { count: list.reduce((n, [, h]) => n + h.length, 0) };
    if (
      (await ask({
        title: t('search.replaceTitle', { text: query }),
        text: [
          replacement ? t('search.replaceWith', { text: replacement }) : t('search.replaceEmpty'),
          `${t('search.lines', what)} · ${t('pulls.files', { count: files.length })}`,
          t('search.replaceText'),
        ].join('\n'),
        yes: t('search.replace'),
        danger: true,
      })) === null
    )
      return;
    await attempt(async () => {
      const done = await call('fs.replace', { files, query, regex, matchCase, replacement });
      notify(t('search.replaced', { count: done.count, files: t('pulls.files', { count: done.files }) }));
    });
    again((n) => n + 1);
  };
  return (
    <>
      <div className="head">
        <IconButton icon="arrow-left" label={t('search.back')} onClick={() => set({ sideView: 'project' })} />
        <b>{t('nav.search')}</b>
      </div>
      <div className="searchbox">
        <SearchField
          autoFocus
          aria-label={t('search.placeholder')}
          placeholder={t('search.placeholder')}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.key === 'Escape' && set({ sideView: 'project' })}
        />
        <IconButton
          icon="case-sensitive"
          label={t('search.case')}
          on={matchCase}
          onClick={() => setCase(!matchCase)}
        />
        <IconButton icon="regex" label={t('search.regex')} on={regex} onClick={() => setRegex(!regex)} />
        <IconButton
          icon="replace"
          label={t('search.replace')}
          on={replacing}
          onClick={() => setReplacing(!replacing)}
        />
      </div>
      {replacing && (
        <div className="searchbox">
          <TextField
            autoFocus
            aria-label={t('search.replaceBy')}
            placeholder={t('search.replaceBy')}
            value={replacement}
            onChange={(e) => setReplacement(e.target.value)}
          />
          <IconButton
            icon="replace-all"
            label={t('search.replaceAll')}
            disabled={busy || !groups.length}
            onClick={() => replace(groups)}
          />
        </div>
      )}
      <div className={cx('scr', busy && result && 'stale')} aria-busy={busy}>
        {busy && !result && <Skeleton shape="lines" n={4} />}
        {error && <p className="hint bad">{error}</p>}
        {result && !result.hits.length && <p className="hint">{t('search.none')}</p>}
        {result?.more && <p className="hint">{t('search.more', { count: result.hits.length })}</p>}
        {groups.map(([path, hits]) => (
          <div key={path}>
            <div className="fileh ell" title={path}>
              <FileIcon name={baseName(path)} /> {baseName(path)}
              <small className="mut ell">{locate(parent(path), project.folders)?.rest}</small>
              <span className="sp" />
              <span className="mut num">{hits.length}</span>
              {replacing && (
                <IconButton
                  icon="replace"
                  label={t('search.replaceIn', { name: baseName(path) })}
                  disabled={busy}
                  onClick={() => replace([[path, hits]])}
                />
              )}
            </div>
            {hits.map((h, i) => (
              <button type="button" key={i} className="row hit" onClick={() => openFile(h.path, h.line)}>
                <span className="mut num">{h.line}</span>
                <span className="mono ell">{h.text}</span>
              </button>
            ))}
          </div>
        ))}
      </div>
    </>
  );
}

export function Side({ project }: { project: Project }) {
  const { t } = useTranslation();
  const view = useApp((s) => s.sideView);
  const ai = useApp(() => preferredAi(project));
  const top = useApp((s) => s.sizes.sessions);
  if (view === 'search') return <Search project={project} />;
  return (
    <>
      <div className="head">
        <span className="ainame grow">
          {ai && (
            <>
              <AiMark id={ai} /> <span className="ell">{aiName(ai)}</span>
            </>
          )}
        </span>
        <IconButton
          icon="search"
          label={t('search.placeholder')}
          onClick={() => set({ sideView: 'search' })}
        />
        <IconButton icon="edit" label={t('project.edit')} onClick={() => set({ editing: project.id })} />
      </div>
      <div className={cx('sidetop', top !== undefined && 'set')} style={top ? { height: top } : undefined}>
        <Sessions project={project} />
        <ProjectPulls project={project} />
      </div>
      <Sash id="sessions" label={t('nav.resize')} axis="y" target="before" min={34} max={900} leave={120} />
      <Files project={project} />
    </>
  );
}
