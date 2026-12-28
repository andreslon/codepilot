/** The files of a project: a tree that draws only what is on screen, so its size does not matter. */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { DirEntry, GitStatus, Project } from '../../shared/contract';
import { call } from '../api';
import {
  ask,
  attempt,
  get,
  movedPath,
  newTerminal,
  notify,
  openFile,
  openSession,
  unsavedIn,
  useApp,
  useRepos,
} from '../state';
import { addToDraft } from './Session';
import { DRAG, gitLetter, mention, toMarks, toRows, type Kids, type Row } from './tree';
import { baseName, isIn, joinPath, norm, parent, samePath } from '../paths';
import { cx, FileIcon, Icon, IconButton, openMenu, type MenuItem, Skeleton } from './ui';

const ROW = 24;
const INDENT = 14;
const EXTRA = 12;
interface Edit {
  /** The folder where something new goes, or the path that changes its name. */
  path: string;
  kind: 'file' | 'dir' | 'rename';
}

export function Files({ project }: { project: Project }) {
  const { t } = useTranslation();
  const key = `studio.open.${project.id}`;
  const [open, setOpen] = useState<Set<string>>(
    () =>
      new Set(
        (JSON.parse(localStorage.getItem(key) ?? 'null') as string[] | null) ?? project.folders.slice(0, 1),
      ),
  );
  const [kids, setKids] = useState<Kids>({});
  const repos = useRepos(project);
  const states = useRef(new Map<string, { n: number; git: Promise<GitStatus | null> }>());
  const touched = useApp((s) => project.folders.reduce((n, f) => n + (s.touched[f] ?? 0), 0));
  const active = useApp((s) => s.active[project.id]);
  const file = active?.startsWith('file:') ? active.slice(5) : null;
  const [marks, setMarks] = useState<Map<string, string>>(new Map());
  const [ignored, setIgnored] = useState<Set<string>>(new Set());
  const [cursor, setCursor] = useState<string | null>(null);
  const [edit, setEdit] = useState<Edit | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ top: 0, height: 600 });
  const typed = useRef({ text: '', at: 0 });

  useEffect(() => void localStorage.setItem(key, JSON.stringify([...open])), [key, open]);
  useEffect(() => {
    let live = true;
    void Promise.all(
      [...open].map(async (d) => [d, await call('fs.list', { path: d }).catch(() => null)] as const),
    ).then((l) => live && setKids(Object.fromEntries(l)));
    return () => {
      live = false;
    };
  }, [open, touched]);
  useEffect(() => {
    let live = true;
    void Promise.all(
      (repos ?? []).map(async (repo) => {
        const n = get().touched[repo] ?? 0;
        const had = states.current.get(repo);
        // Only the repositories that changed are read again.
        const git = had?.n === n ? had.git : call('git.status', { path: repo }).catch(() => null);
        states.current.set(repo, { n, git });
        return { folder: project.folders.find((f) => isIn(f, repo)) ?? repo, git: await git };
      }),
    ).then(
      (l) =>
        live && setMarks(toMarks(l.flatMap(({ folder, git }) => (git?.isGit ? { folder, ...git } : [])))),
    );
    return () => {
      live = false;
    };
  }, [repos, project.folders, touched]);
  useEffect(() => {
    let live = true;
    void Promise.all(
      (repos ?? []).map(async (f) => {
        const files = Object.entries(kids)
          .filter(([d]) => isIn(f, d))
          .flatMap(([, l]) => l?.map((e) => e.path) ?? [])
          .slice(0, 5000);
        return files.length ? call('git.ignored', { path: f, files }).catch(() => []) : [];
      }),
    ).then((l) => live && setIgnored(new Set(l.flat().map(norm))));
    return () => {
      live = false;
    };
  }, [kids, repos]);

  const rows = useMemo(() => toRows(project.folders, open, kids), [open, kids, project.folders]);

  /** Opens a folder, and the ones inside while there is only one. */
  const expand = useCallback(async (path: string) => {
    const add = [path];
    for (let d = path; add.length < 12;) {
      const list: DirEntry[] = await call('fs.list', { path: d }).catch(() => []);
      const only = list.length === 1 ? list[0] : undefined;
      if (!only?.dir) break;
      add.push((d = only.path));
    }
    setOpen((o) => new Set([...o, ...add]));
  }, []);
  const shut = (path: string) =>
    setOpen((o) => {
      const n = new Set(o);
      n.delete(path);
      return n;
    });
  const toggle = (r: Row) => (r.open ? shut(r.path) : void expand(r.path));

  // The tree follows the file on screen, as long as it belongs to the project.
  useEffect(() => {
    const root = file && project.folders.find((f) => isIn(f, file));
    if (!file || !root) return;
    const need: string[] = [];
    for (let d = parent(file); d.length >= root.length; d = parent(d)) need.push(d);
    setCursor(file);
    setOpen((o) => (need.every((d) => o.has(d)) ? o : new Set([...o, ...need])));
  }, [file, project.folders]);
  const at = rows.findIndex((r) => r.path === cursor);
  const follow = useRef<string | null>(null);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || at < 0 || follow.current === cursor) return;
    follow.current = cursor;
    const y = at * ROW;
    if (y < el.scrollTop) el.scrollTop = y;
    else if (y + ROW > el.scrollTop + el.clientHeight) el.scrollTop = y - el.clientHeight + ROW * 3;
  }, [at, cursor]);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const read = () => setView({ top: el.scrollTop, height: el.clientHeight });
    const watch = new ResizeObserver(read);
    watch.observe(el);
    read();
    return () => watch.disconnect();
  }, []);

  const dirOf = (r: Row | undefined): string => {
    if (!r) return project.folders[0] as string;
    return r.dir ? r.path : parent(r.path);
  };
  const create = (dir: string, kind: 'file' | 'dir') => {
    setOpen((o) => new Set(o).add(dir));
    setEdit({ path: dir, kind });
  };
  const rename = async (from: string, to: string) => {
    if (unsavedIn(from)) return notify(t('side.saveFirst'), true);
    if (await attempt(() => call('fs.rename', { from, to }))) {
      movedPath(from, to);
      setCursor(to);
    }
  };
  const finish = async (value: string) => {
    const e = edit;
    setEdit(null);
    box.current?.focus();
    const name = value.trim();
    if (!e || !name) return;
    if (e.kind === 'rename') {
      if (name !== baseName(e.path)) await rename(e.path, joinPath(parent(e.path), name));
      return;
    }
    const { path: dir, kind } = e;
    const path = joinPath(dir, name);
    if (!(await attempt(() => call('fs.create', { path, kind })))) return;
    setCursor(path);
    if (kind === 'file') openFile(path);
  };
  const trash = async (r: Row) => {
    if (unsavedIn(r.path)) return notify(t('side.saveFirst'), true);
    const yes = await ask({
      title: `${t('side.trash')}: ${baseName(r.path)}`,
      text: t('side.trashText'),
      yes: t('side.trash'),
      danger: true,
    });
    if (yes !== null && (await attempt(() => call('fs.trash', { path: r.path })))) movedPath(r.path, null);
  };
  const drop = async (from: string, dir: string) => {
    const name = baseName(from);
    if (samePath(parent(from), dir) || isIn(from, dir)) return;
    const yes = await ask({
      title: t('side.moveTitle', { name, folder: baseName(dir) }),
      yes: t('side.move'),
    });
    if (yes !== null) await rename(from, joinPath(dir, name));
  };
  const menu = (e: { clientX: number; clientY: number; preventDefault: () => void }, r: Row) => {
    setCursor(r.path);
    const dir = dirOf(r);
    const session = get().sessions.find(
      (s) => s.termId && s.projectId === project.id && s.state !== 'waiting',
    );
    const items: MenuItem[] = [
      { label: t('side.newFile'), icon: 'new-file', run: () => create(dir, 'file') },
      { label: t('side.newFolder'), icon: 'new-folder', run: () => create(dir, 'dir') },
      { label: t('side.terminalHere'), icon: 'terminal', run: () => void newTerminal(dir) },
    ];
    if (session)
      items.push({
        label: t('side.askAi'),
        icon: 'mention',
        run: () => {
          addToDraft(session.id, mention(r.path, session.cwd));
          void openSession(session);
        },
      });
    items.push(
      { label: t('side.copyPath'), icon: 'copy', run: () => void navigator.clipboard.writeText(r.path) },
      {
        label: t('side.reveal'),
        icon: 'folder-opened',
        run: () => void attempt(() => call('app.reveal', { path: r.path })),
      },
    );
    if (!r.root)
      items.push(
        { label: t('side.rename'), icon: 'rename', run: () => setEdit({ path: r.path, kind: 'rename' }) },
        { label: t('side.trash'), icon: 'trash', run: () => void trash(r) },
      );
    openMenu(e, items);
  };
  const go = (i: number) => {
    const step = i < at ? -1 : 1;
    let n = Math.max(0, Math.min(rows.length - 1, i));
    while (rows[n]?.note && rows[n + step]) n += step;
    const r = rows[n];
    if (r && !r.note) setCursor(r.path);
  };
  const press = (e: React.KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey || edit) return;
    const r = rows[at];
    const page = Math.max(1, Math.floor(view.height / ROW) - 1);
    const run: Record<string, () => void> = {
      ArrowDown: () => go(at + 1),
      ArrowUp: () => go(at - 1),
      PageDown: () => go(at + page),
      PageUp: () => go(at - page),
      Home: () => go(0),
      End: () => go(rows.length - 1),
      ArrowRight: () => r?.dir && (r.open ? go(at + 1) : void expand(r.path)),
      ArrowLeft: () => {
        if (!r) return;
        if (r.open) return shut(r.path);
        for (let i = at - 1; i >= 0; i--) if ((rows[i]?.deep ?? 0) < r.deep) return go(i);
      },
      Enter: () => r && (r.dir ? toggle(r) : openFile(r.path)),
      ' ': () => r && (r.dir ? toggle(r) : openFile(r.path)),
      F2: () => r && !r.root && setEdit({ path: r.path, kind: 'rename' }),
      Delete: () => r && !r.root && void trash(r),
    };
    const known = run[e.key];
    if (known) {
      e.preventDefault();
      return known();
    }
    if (e.key.length !== 1) return;
    // Letters jump to the next name that starts with them.
    const now = Date.now();
    const text = (now - typed.current.at < 700 ? typed.current.text : '') + e.key.toLowerCase();
    typed.current = { text, at: now };
    const from = Math.max(0, at) + (text.length === 1 ? 1 : 0);
    const hit = [...rows.slice(from), ...rows.slice(0, from)].find(
      (x) => !x.note && x.name.toLowerCase().startsWith(text),
    );
    if (hit) setCursor(hit.path);
  };

  // The line for a new name goes right below its folder.
  const slot = edit && edit.kind !== 'rename' ? rows.findIndex((r) => r.path === edit.path) + 1 : -1;
  const lines: (Row | 'new')[] = slot > 0 ? [...rows.slice(0, slot), 'new', ...rows.slice(slot)] : rows;
  const first = Math.max(0, Math.floor(view.top / ROW) - EXTRA);
  const last = Math.min(lines.length, Math.ceil((view.top + view.height) / ROW) + EXTRA);
  const pad = (deep: number) => 8 + deep * INDENT;
  const guides = (deep: number) => (
    <span className="guides" style={{ width: deep * INDENT }} aria-hidden="true" />
  );
  const nameBox = (deep: number, kind: 'file' | 'dir', value: string) => (
    <NameBox deep={pad(deep)} dir={kind === 'dir'} value={value} onDone={(v) => void finish(v)} />
  );
  return (
    <section className="files">
      <div className="sech">
        <span className="secname">
          <Icon n="files" c="mut" />
          {t('side.files')}
        </span>
        <IconButton
          icon="new-file"
          label={t('side.newFile')}
          onClick={() => create(dirOf(rows[at]), 'file')}
        />
        <IconButton
          icon="new-folder"
          label={t('side.newFolder')}
          onClick={() => create(dirOf(rows[at]), 'dir')}
        />
        <IconButton
          icon="collapse-all"
          label={t('side.collapse')}
          onClick={() => setOpen(new Set(project.folders.slice(0, 1)))}
        />
      </div>
      <div
        ref={box}
        className="tree"
        role="tree"
        tabIndex={0}
        aria-label={t('side.files')}
        aria-activedescendant={at >= 0 ? `tree-${at}` : undefined}
        onKeyDown={press}
        onScroll={(e) => setView({ top: e.currentTarget.scrollTop, height: e.currentTarget.clientHeight })}
        onContextMenu={(e) => {
          // The menu key of the keyboard has no row below it.
          const r = rows[at];
          if (e.target !== e.currentTarget || !r) return;
          const y = e.currentTarget.getBoundingClientRect();
          menu(
            {
              clientX: y.left + 40,
              clientY: y.top + at * ROW - view.top + ROW,
              preventDefault: () => e.preventDefault(),
            },
            r,
          );
        }}
      >
        <div style={{ height: lines.length * ROW }}>
          <div style={{ transform: `translateY(${first * ROW}px)` }}>
            {lines.slice(first, last).map((r, n) => {
              if (r === 'new')
                return (
                  <div key="new">
                    {nameBox((rows[slot - 1]?.deep ?? 0) + 1, edit?.kind === 'dir' ? 'dir' : 'file', '')}
                  </div>
                );
              const i = first + n;
              if (r.note)
                return (
                  <div key={r.path} className="node note" style={{ paddingLeft: pad(r.deep) + 20 }}>
                    {guides(r.deep)}
                    {r.note === 'loading' ? <Skeleton shape="line" /> : t(`side.${r.note}`)}
                  </div>
                );
              if (edit?.kind === 'rename' && edit.path === r.path)
                return <div key={r.path}>{nameBox(r.deep, r.dir ? 'dir' : 'file', baseName(r.path))}</div>;
              const mark = marks.get(norm(r.path));
              const target = dirOf(r);
              const chevron = r.open ? 'chevron-down' : 'chevron-right';
              return (
                <div
                  key={r.path}
                  id={`tree-${i - (slot > 0 && i >= slot ? 1 : 0)}`}
                  role="treeitem"
                  className={cx(
                    'node',
                    r.path === file && 'on',
                    r.path === cursor && 'cur',
                    r.root && 'root',
                    !mark && ignored.has(norm(r.path)) && 'dim',
                    mark && `m-${mark === '?' ? 'A' : mark}`,
                    over === target && 'drop',
                  )}
                  style={{ paddingLeft: pad(r.deep) }}
                  aria-expanded={r.dir ? r.open : undefined}
                  aria-level={r.deep + 1}
                  aria-selected={r.path === file}
                  aria-label={r.name}
                  title={r.path}
                  draggable={!r.root}
                  onClick={() => {
                    setCursor(r.path);
                    if (r.dir) toggle(r);
                    else openFile(r.path);
                  }}
                  onContextMenu={(e) => menu(e, r)}
                  onDragStart={(e) => {
                    e.dataTransfer.setData(DRAG, r.path);
                    e.dataTransfer.setData('text/plain', r.path);
                    e.dataTransfer.effectAllowed = 'copyMove';
                  }}
                  onDragOver={(e) => {
                    if (!e.dataTransfer.types.includes(DRAG)) return;
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                    setOver(target);
                  }}
                  onDragLeave={() => setOver(null)}
                  onDragEnd={() => setOver(null)}
                  onDrop={(e) => {
                    const from = e.dataTransfer.getData(DRAG);
                    setOver(null);
                    if (!from) return;
                    e.preventDefault();
                    e.stopPropagation();
                    void drop(from, target);
                  }}
                >
                  {guides(r.deep)}
                  <Icon n={r.dir ? chevron : 'blank'} c="chev" />
                  <FileIcon name={baseName(r.path)} dir={r.dir} open={r.open} />
                  <span className="ell grow">{r.name}</span>
                  {mark && (r.dir ? <span className="pt" /> : <span className="mk">{gitLetter(mark)}</span>)}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}

function NameBox({
  deep,
  dir,
  value,
  onDone,
}: {
  deep: number;
  dir: boolean;
  value: string;
  onDone: (v: string) => void;
}) {
  const { t } = useTranslation();
  const [text, setText] = useState(value);
  const over = useRef(false);
  const end = (v: string) => {
    if (over.current) return;
    over.current = true;
    onDone(v);
  };
  return (
    <div className="node" style={{ paddingLeft: deep }}>
      <Icon n="blank" c="chev" />
      <FileIcon name={text || 'file'} dir={dir} />
      <input
        className="namebox"
        autoFocus
        aria-label={t('common.name')}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onFocus={(e) => {
          const dot = value.lastIndexOf('.');
          e.target.setSelectionRange(0, !dir && dot > 0 ? dot : value.length);
        }}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Enter') end(text);
          if (e.key === 'Escape') end('');
        }}
        onBlur={() => end('')}
      />
    </div>
  );
}
