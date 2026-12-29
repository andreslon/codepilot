/** Start: what waits for the person, what to improve and the pulse of every project. */
import { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Advice, Project, Session, Suggestion } from '../../shared/contract';
import { call, useLoad } from '../api';
import i18n from '../i18n';
import {
  byActivity,
  attempt,
  get,
  goto,
  needsYou,
  openFile,
  openProject,
  openSession,
  set,
  useApp,
  useIndexing,
  saveSettings,
  choose,
  useScope,
  goEverywhere,
} from '../state';
import { SessionRow } from '../parts/Side';
import { baseName, isIn } from '../paths';
import { ago, Button, compact, Failed, H2, Icon, IconButton, Skeleton } from '../parts/ui';

const ADVICE_ICON: Record<Advice['kind'], string> = {
  waiting: 'bell-dot',
  repeatedPrompt: 'history',
  duplicateSkill: 'files',
  noInstructions: 'book',
  agentsSkipped: 'warning',
  longInstructions: 'list-flat',
  uncommitted: 'git-commit',
  unpushed: 'cloud-upload',
  heavySession: 'dashboard',
  missingFolder: 'folder',
};
const DO_ICON: Partial<Record<Advice['kind'], string>> = {
  waiting: 'comment-discussion',
  heavySession: 'comment-discussion',
  repeatedPrompt: 'mortar-board',
  noInstructions: 'add',
  duplicateSkill: 'share',
  longInstructions: 'go-to-file',
  uncommitted: 'source-control',
  unpushed: 'source-control',
  missingFolder: 'edit',
};
function useAct(reload: () => void) {
  const { t } = useTranslation();
  return (a: Advice) => {
    const target = a.target ?? '';
    const draft = (type: 'skill' | 'instructions', body: string, folder: string | null) => {
      set({
        kitDraft: { type, body, folder },
        ...(a.projectId ? { projectId: a.projectId, everything: false } : {}),
      });
      goto('kit');
    };
    switch (a.kind) {
      case 'waiting':
      case 'heavySession': {
        const s = sessionsById(target);
        if (s) void openSession(s);
        return;
      }
      case 'repeatedPrompt':
        return draft('skill', target, null);
      case 'noInstructions':
        return draft('instructions', '', target);
      case 'agentsSkipped':
        return void attempt(() => call('kit.importAgents', { folder: target }), t('kit.imported')).then(
          reload,
        );
      case 'duplicateSkill':
        return void attempt(() => call('kit.share', { path: target }), t('kit.sharedDone')).then(reload);
      case 'longInstructions':
        return openFile(target, undefined, a.projectId ?? undefined);
      case 'missingFolder':
        return set({ editing: a.projectId });
      default:
        if (a.projectId) openProject(a.projectId);
        set({ aux: true });
    }
  };
}
const sessionsById = (id: string) => get().sessions.find((s) => s.id === id);

export function AdviceList({ skip }: { skip?: Advice['kind'] }) {
  const { t } = useTranslation();
  const sessions = useApp((s) => s.sessions.length);
  const { data, error, reload } = useLoad(() => call('advice.list'), [sessions]);
  const act = useAct(reload);
  const [all, setAll] = useState(false);
  const scope = useScope();
  const list = data?.filter((a) => a.kind !== skip && (!scope || a.projectId === scope.id)) ?? [];
  if (error && !data) return <Failed error={error} retry={reload} />;
  if (!data) return <Skeleton n={3} />;
  if (!list.length) return <p className="mut">{t('home.noAdvice')}</p>;
  return (
    <>
      {(all ? list : list.slice(0, 5)).map((a) => (
        <div key={a.id} className="advice">
          <Icon n={ADVICE_ICON[a.kind]} c="mut" />
          <span className="grow">{t(`advice.${a.kind}`, a.values)}</span>
          <Button icon={DO_ICON[a.kind] ?? 'arrow-right'} onClick={() => act(a)}>
            {t(`advice.${a.kind}_do`)}
          </Button>
          <IconButton
            icon="close"
            label={t('common.dismiss')}
            onClick={() => attempt(() => call('advice.dismiss', { id: a.id })).then(reload)}
          />
        </div>
      ))}
      {!all && list.length > 5 && (
        <button type="button" className="link" onClick={() => setAll(true)}>
          {t('common.more', { count: list.length - 5 })}
        </button>
      )}
    </>
  );
}

const FEW = 6;
/** The projects in use. The rest are one click away. */
/** What the row of a project says about git. */
const factsOf = async (p: Project) => ({
  id: p.id,
  ...(await call('projects.repos', { id: p.id }).then(
    async ([repo, ...more]) => ({
      repos: more.length + 1,
      git: repo && !more.length ? await call('git.status', { path: repo }) : null,
    }),
    () => null,
  )),
});
type Facts = Awaited<ReturnType<typeof factsOf>>;
function Lanes() {
  const { t } = useTranslation();
  const every = useApp((s) => s.projects);
  const sessions = useApp((s) => s.sessions);
  const ids = byActivity(every, sessions)
    .slice(0, FEW)
    .map((r) => r.project.id)
    .join('|');
  const projects = useMemo(
    () => ids.split('|').flatMap((id) => every.find((p) => p.id === id) ?? []),
    [ids, every],
  );
  const updated = useApp((s) => s.sessions.length);
  const { data } = useLoad(() => call('usage.get', { days: 14 }), [projects, updated]);
  const touched = useApp((s) => s.touched);
  const facts = useRef(new Map<string, { at: string; read: Promise<Facts> }>());
  const { data: git } = useLoad(
    () =>
      Promise.all(
        projects.map((p) => {
          // An AI can write all the time: only the projects that changed are read again.
          const at = Object.entries(touched)
            .filter(([root]) => p.folders.some((f) => isIn(f, root)))
            .join('|');
          const had = facts.current.get(p.id);
          if (had?.at === `${p.folders.join('|')} ${at}`) return had.read;
          const read = factsOf(p);
          facts.current.set(p.id, { at: `${p.folders.join('|')} ${at}`, read });
          return read;
        }),
      ),
    [projects, touched],
  );
  const max = Math.max(1, ...(data?.projects.filter((p) => p.id).flatMap((p) => p.byDay) ?? []));
  const day = new Intl.DateTimeFormat(i18n.language, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
  return (
    <div className="lanes">
      {projects.map((p) => {
        const row = data?.projects.find((x) => x.id === p.id);
        const found = git?.find((x) => x.id === p.id);
        const s = found?.git;
        const where =
          (found?.repos ?? 0) > 1 ? t('project.repos', { count: found?.repos }) : t('project.noGit');
        const count = new Set(s?.changes.map((c) => c.file)).size;
        return (
          <button type="button" key={p.id} className="lane" onClick={() => openProject(p.id)}>
            <span className="name">
              <b className="ell named">
                <Icon n="folder" c="mut" /> {p.name}
              </b>
              {git ? (
                <small className="mut ell">
                  {[
                    s?.isGit ? (s.branch ?? t('git.detached')) : where,
                    count > 0 && t('home.changes', { count }),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </small>
              ) : (
                <Skeleton shape="line" />
              )}
            </span>
            <span
              className="cells"
              role="img"
              aria-label={`${t('home.sessions', { count: row?.sessions ?? 0 })}, ${compact(row?.output ?? 0)} ${t('usage.output')}`}
            >
              {!data && Array.from({ length: 14 }, (_, i) => <i key={i} />)}
              {data?.days.map((d, i) => {
                const n = row?.byDay[i] ?? 0;
                return (
                  <i
                    key={d.day}
                    title={`${day.format(new Date(d.day))}: ${compact(n)}`}
                    style={
                      n
                        ? {
                            background: `color-mix(in srgb, var(--c1) ${Math.round(25 + 75 * Math.sqrt(n / max))}%, var(--sf2))`,
                          }
                        : undefined
                    }
                  />
                );
              })}
            </span>
            <span className="mut num">{data && t('home.sessions', { count: row?.sessions ?? 0 })}</span>
          </button>
        );
      })}
    </div>
  );
}

/** Folders where the person already works with AI. Nothing is added without their click. */
export function Suggest() {
  const { t } = useTranslation();
  const sessions = useApp((s) => s.sessions.length);
  const projects = useApp((s) => s.projects);
  const count = projects.length;
  const { data } = useLoad(() => call('projects.suggest'), [sessions, count]);
  const [busy, setBusy] = useState(false);
  if (!data && !count) return <Skeleton shape="cards" n={3} />;
  if (!data?.length) return null;
  const add = async (list: Suggestion[], open: boolean) => {
    setBusy(true);
    await attempt(async () => {
      let last = '';
      for (const s of list)
        last = (
          await call('projects.save', {
            name: s.name.slice(0, 80),
            folders: [s.path],
          })
        ).id;
      set({ projects: await call('projects.list'), sessions: await call('sessions.list') });
      if (open && last) openProject(last);
    });
    setBusy(false);
  };
  return (
    <section>
      <div className="h2row">
        <H2 icon="folder-library">{t('home.suggested')}</H2>
        <span className="sp" />
        <Button primary={!count} icon="add" disabled={busy} onClick={() => add(data, false)}>
          {t('home.addSelected', { count: data.length })}
        </Button>
      </div>
      <div className="folders">
        {data.map((s) => (
          <button
            type="button"
            key={s.path}
            className="row two"
            disabled={busy}
            title={s.path}
            onClick={() => void add([s], true)}
          >
            <Icon n="folder" c="mut" />
            <span className="grow">
              <span className="ell">{s.name}</span>
              <small className="mut ell">
                {t('home.sessions', { count: s.sessions })} · {ago(s.lastAt)}
              </small>
            </span>
            <Icon n="add" c="mut" />
          </button>
        ))}
      </div>
    </section>
  );
}

function Pulse() {
  const { t } = useTranslation();
  const scope = useScope();
  const updated = useApp((s) => s.sessions.reduce((n, x) => Math.max(n, x.updatedAt), 0));
  const { data: u } = useLoad(
    () => call('usage.get', { days: 14, projectId: scope?.id ?? null }),
    [updated, scope?.id],
  );
  if (!u)
    return (
      <section>
        <H2 icon="pulse">{t('home.lanes')}</H2>
        <Skeleton shape="tiles" n={4} />
      </section>
    );
  if (!u.totals.sessions) return null;
  const day = new Intl.DateTimeFormat(i18n.language, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
  const totals = u.days.map((d) => Object.values(d.byModel).reduce((a, b) => a + b, 0));
  const max = Math.max(1, ...totals);
  const facts: [string, string, string][] = [
    ['edit', compact(u.totals.output), t('usage.output')],
    ['comment-discussion', compact(u.totals.sessions), t('usage.sessions')],
    ['send', compact(u.totals.prompts), t('usage.prompts')],
    ['git-pull-request', compact(u.totals.pulls), t('usage.pulls')],
  ];
  return (
    <section>
      <div className="h2row">
        <H2 icon="pulse">{t('home.lanes')}</H2>
        <button type="button" className="link" onClick={() => goEverywhere('usage')}>
          {t('nav.usage')}
        </button>
      </div>
      <div className="pulse" onClick={() => goEverywhere('usage')}>
        <dl>
          {facts.map(([icon, value, label]) => (
            <div key={label}>
              <dt>
                <Icon n={icon} c="mut" /> {label}
              </dt>
              <dd className="num">{value}</dd>
            </div>
          ))}
        </dl>
        <div className="mini" role="img" aria-label={`${compact(u.totals.output)} ${t('usage.output')}`}>
          {totals.map((n, i) => (
            <span key={u.days[i]?.day} title={`${day.format(new Date(u.days[i]?.day ?? 0))}: ${compact(n)}`}>
              <i style={{ height: `${(n / max) * 100}%` }} />
            </span>
          ))}
        </div>
      </div>
    </section>
  );
}

/** Says under the title of a page which project it is about. */
export function About({ all = false }: { all?: boolean }) {
  const { t } = useTranslation();
  const scope = useScope();
  const name = all ? undefined : scope?.name;
  return (
    <p className="about">
      <Icon n={name ? 'folder-opened' : 'globe'} />
      <span className="ell">{name ?? t('scope.all')}</span>
    </p>
  );
}
/** The way out when the chosen project has nothing to show and others may. */
export function SeeAll() {
  const { t } = useTranslation();
  if (!useScope()) return null;
  return (
    <Button icon="globe" onClick={() => choose(null)}>
      {t('scope.see')}
    </Button>
  );
}

const where = (s: Session) => get().projects.find((p) => p.id === s.projectId)?.name ?? baseName(s.cwd);
const NONE: Session[] = [];
/** Latest sessions of the computer, also from folders that are not a project yet. */
export function Recent({ limit, skip = NONE }: { limit: number; skip?: Session[] }) {
  const { t } = useTranslation();
  const sessions = useApp((s) => s.sessions);
  const scope = useScope();
  const recent = sessions
    .filter((s) => (!scope || s.projectId === scope.id) && s.prompts > 0 && !skip.includes(s))
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, limit);
  const indexing = useIndexing();
  if (!recent.length) return indexing ? <Skeleton /> : null;
  return (
    <>
      <H2 icon="history">{t('home.recent')}</H2>
      {recent.map((s) => (
        <SessionRow key={s.id} s={s} where={scope ? undefined : where(s)} />
      ))}
    </>
  );
}

export function Home() {
  const { t } = useTranslation();
  const projects = useApp((s) => s.projects);
  const sessions = useApp((s) => s.sessions);
  const seen = useApp((s) => s.seen);
  const progress = useApp((s) => s.progress);
  const toured = useApp((s) => s.settings.toured);
  const indexing = useIndexing();
  const scope = useScope();
  const waiting = useMemo(
    () => needsYou({ sessions, seen }).filter((s) => !scope || s.projectId === scope.id),
    [sessions, seen, scope],
  );
  const hour = new Date().getHours();
  const afternoon = hour < 19 ? 'home.afternoon' : 'home.evening';
  return (
    <div className="card scr page home">
      <h1>{t(hour < 12 ? 'home.morning' : afternoon)}</h1>
      <About />
      {!toured && (
        <div className="advice offer">
          <Icon n="compass" c="acc" />
          <span className="grow">{t('tour.offer')}</span>
          <Button primary icon="play" onClick={() => set({ help: 'tour' })}>
            {t('tour.start')}
          </Button>
          <IconButton
            icon="close"
            label={t('common.dismiss')}
            onClick={() => saveSettings({ toured: true })}
          />
        </div>
      )}
      {!projects.length && <p className="mut">{t('home.emptyText')}</p>}
      {!sessions.length && indexing && <p className="mut">{t('home.indexing', progress)}</p>}
      {!projects.length && <Suggest />}
      <Pulse />
      {projects.length > 0 && !scope && (
        <section>
          <div className="h2row">
            <H2 icon="folder-library">{t('nav.projects')}</H2>
            <button type="button" className="link" onClick={() => goto('projects')}>
              {t('projects.all', { count: projects.length })}
            </button>
          </div>
          <Lanes />
        </section>
      )}
      <div className="cols">
        <section>
          <H2 icon="bell">{t('home.waiting')}</H2>
          {waiting.map((s) => (
            <SessionRow key={s.id} s={s} where={scope ? undefined : where(s)} />
          ))}
          {!waiting.length && !(indexing && !sessions.length) && (
            <p className="mut">{t('home.nothingWaiting')}</p>
          )}
          <Recent limit={7} skip={waiting} />
        </section>
        <section>
          <H2 icon="lightbulb">{t('home.advice')}</H2>
          <AdviceList skip="waiting" />
        </section>
      </div>
    </div>
  );
}
