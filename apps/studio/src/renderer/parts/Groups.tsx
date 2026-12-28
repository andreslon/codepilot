/** The center of a project: groups of tabs that the person arranges by dragging. */
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { AiId } from '../../shared/contract';
import { call } from '../api';
import { CommitTab, PullTab } from '../pages/pulls';
import {
  attempt,
  closeTab,
  closeTabs,
  dropTab,
  focusGroup,
  resizeSplit,
  set,
  splitTab,
  tabKey,
  useApp,
  type Tab,
} from '../state';
import { DiffTab, FileTab } from './Editor';
import { isSplit, zoneAt, type Area, type Group, type Zone } from './grid';
import { Sash } from './Sash';
import { SessionView } from './Session';
import { takesFiles } from './drop';
import { DRAG, TAB } from './tree';
import { baseName } from '../paths';
import { AiMark, cx, FileIcon, Guard, Icon, IconButton, onWheelClick, openMenu, type MenuItem } from './ui';

function tabTitle(tab: Tab): string {
  if (tab.kind === 'file') return baseName(tab.path);
  if (tab.kind === 'diff') return baseName(tab.file);
  if (tab.kind === 'pull') return `#${tab.number} ${tab.title}`;
  if (tab.kind === 'commit') return tab.subject;
  return '';
}
const ICONS = { pull: 'git-pull-request', commit: 'git-commit', session: 'comment-discussion' };
function TabIcon({ tab, title, ai }: { tab: Tab; title: string; ai: AiId | undefined }) {
  if (ai) return <AiMark id={ai} />;
  if (tab.kind === 'file' || tab.kind === 'diff') return <FileIcon name={title} />;
  return <Icon n={ICONS[tab.kind]} c="mut" />;
}
function TabHead({ tab, group }: { tab: Tab; group: Group }) {
  const { t } = useTranslation();
  const key = tabKey(tab);
  const on = group.on === key;
  const dirty = useApp((s) => Boolean(s.dirty[key]));
  const session = useApp((s) =>
    tab.kind === 'session'
      ? s.sessions.find((x) => x.id === tab.id || x.termId === tab.id.replace('term:', ''))
      : undefined,
  );
  const title = session?.title ?? (tabTitle(tab) || t('side.newSession'));
  const menu = (): MenuItem[] => [
    ...(group.tabs.length > 1
      ? [
          { label: t('tabs.right'), icon: 'split-horizontal', run: () => splitTab(key, 'right') },
          { label: t('tabs.down'), icon: 'split-vertical', run: () => splitTab(key, 'bottom') },
        ]
      : []),
    { label: t('common.close'), icon: 'close', run: () => void closeTab(key) },
    {
      label: t('tabs.others'),
      icon: 'close-all',
      run: () => void closeTabs(group.tabs.filter((k) => k !== key)),
    },
    { label: t('tabs.all'), icon: 'clear-all', run: () => void closeTabs(group.tabs) },
    ...(tab.kind === 'file'
      ? [
          {
            label: t('side.copyPath'),
            icon: 'copy',
            run: () => void navigator.clipboard.writeText(tab.path),
          },
          {
            label: t('side.reveal'),
            icon: 'folder-opened',
            run: () => void attempt(() => call('app.reveal', { path: tab.path })),
          },
        ]
      : []),
  ];
  return (
    <div
      className={cx('tab', on && 'on')}
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData(TAB, JSON.stringify(tab));
        e.dataTransfer.effectAllowed = 'move';
      }}
      {...onWheelClick(() => void closeTab(key))}
      onContextMenu={(e) => openMenu(e, menu())}
    >
      <button
        type="button"
        title={tab.kind === 'file' ? tab.path : title}
        aria-current={on}
        onClick={() => set((s) => ({ active: { ...s.active, [s.projectId ?? '']: key } }))}
      >
        <TabIcon tab={tab} title={title} ai={session?.ai} />
        <span className="ell">{title}</span>
        {tab.kind === 'diff' && <Icon n="diff" c="mut" />}
        {dirty && <span className="dot" role="img" aria-label={t('editor.unsaved')} />}
      </button>
      <IconButton
        icon="close"
        className="x"
        label={`${t('common.close')} ${title}`}
        onClick={() => closeTab(key)}
      />
    </div>
  );
}

const ours = (e: React.DragEvent) => e.dataTransfer.types.some((x) => x === TAB || x === DRAG);
function dragged(e: React.DragEvent): Tab | null {
  const tab = e.dataTransfer.getData(TAB);
  if (tab) return JSON.parse(tab) as Tab;
  const path = e.dataTransfer.getData(DRAG);
  return path ? { kind: 'file', path } : null;
}
const zoneOf = (e: React.DragEvent): Zone => {
  const r = e.currentTarget.getBoundingClientRect();
  return zoneAt(e.clientX - r.left, e.clientY - r.top, r.width, r.height);
};
/** A file dropped on a session is for its message. Only the edges divide the center. */
const isMention = (e: React.DragEvent) =>
  e.dataTransfer.types.includes(DRAG) &&
  takesFiles(e) &&
  (zoneOf(e) === 'center' || Boolean((e.target as Element).closest('.composer')));

function GroupView({ group, tabs, focused }: { group: Group; tabs: Tab[]; focused: boolean }) {
  const { t } = useTranslation();
  const [zone, setZone] = useState<Zone | null>(null);
  /** Position in the tabs where the drop goes. */
  const [slot, setSlot] = useState<number | null>(null);
  const strip = useRef<HTMLDivElement>(null);
  const clear = () => {
    setZone(null);
    setSlot(null);
  };
  // Escape, or a drop somewhere else, also ends the drag.
  useEffect(() => {
    window.addEventListener('dragend', clear);
    return () => window.removeEventListener('dragend', clear);
  }, []);
  useEffect(() => {
    strip.current?.querySelector('.tab.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [group.on]);
  const mine = group.tabs.flatMap((k) => tabs.find((x) => tabKey(x) === k) ?? []);
  const tab = mine.find((x) => tabKey(x) === group.on);
  const over = (e: React.DragEvent) => {
    if (!ours(e)) return;
    if (isMention(e)) return clear();
    // Taken before the editor sees it: it would paste the path as text.
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = 'move';
    if (strip.current?.contains(e.target as Node)) {
      const heads = [...strip.current.querySelectorAll('.tab')];
      setZone(null);
      return setSlot(
        heads.filter((h) => {
          const r = h.getBoundingClientRect();
          return r.left + r.width / 2 < e.clientX;
        }).length,
      );
    }
    setSlot(null);
    setZone(zoneOf(e));
  };
  const drop = (e: React.DragEvent) => {
    if (!ours(e) || isMention(e)) return clear();
    e.preventDefault();
    e.stopPropagation();
    const what = dragged(e);
    if (what) dropTab(what, group.id, slot === null ? (zone ?? 'center') : 'center', slot ?? undefined);
    clear();
  };
  return (
    <section
      className={cx('card group', focused && 'focused')}
      aria-label={t('tabs.group')}
      onPointerDownCapture={() => focusGroup(group.id)}
      onFocusCapture={() => focusGroup(group.id)}
      onDragOverCapture={over}
      onDropCapture={drop}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && clear()}
    >
      <div className="tabbar">
        <div className="tabs" ref={strip}>
          {mine.map((x, i) => (
            <div
              key={tabKey(x)}
              className={cx(
                'tabslot',
                slot === i && 'before',
                slot === mine.length && i === mine.length - 1 && 'after',
              )}
            >
              <TabHead tab={x} group={group} />
            </div>
          ))}
        </div>
        {mine.length > 1 && group.on && (
          <IconButton
            icon="split-horizontal"
            label={t('tabs.right')}
            onClick={() => splitTab(group.on as string, 'right')}
          />
        )}
      </div>
      <Guard id={group.on ?? ''}>
        {tab?.kind === 'file' && <FileTab key={tab.path} path={tab.path} focus={focused} />}
        {tab?.kind === 'diff' && <DiffTab key={group.on} tab={tab} />}
        {tab?.kind === 'session' && <SessionView key={tab.id} id={tab.id} focus={focused} />}
        {tab?.kind === 'pull' && <PullTab key={group.on} tab={tab} />}
        {tab?.kind === 'commit' && <CommitTab key={tab.sha} tab={tab} />}
      </Guard>
      {zone && <div className={cx('dropzone', zone)} />}
    </section>
  );
}

export function AreaView({ area, tabs, focus }: { area: Area; tabs: Tab[]; focus: string }) {
  const { t } = useTranslation();
  if (!isSplit(area)) return <GroupView group={area} tabs={tabs} focused={area.id === focus} />;
  return (
    <div className={cx('split', area.dir)}>
      {area.parts.flatMap((p, i) => [
        ...(i > 0
          ? [
              <Sash
                key={`${p.id}-line`}
                id={`${area.id}-${i}`}
                label={t('nav.resize')}
                axis={area.dir}
                target="before"
                min={area.dir === 'x' ? 160 : 100}
                max={10_000}
                leave={area.dir === 'x' ? 160 : 100}
                onSize={(n, both) => resizeSplit(area.id, i - 1, n === undefined ? 0.5 : n / both)}
              />,
            ]
          : []),
        <div key={p.id} className="part" style={{ flexGrow: area.sizes[i] ?? 1 }}>
          <AreaView area={p} tabs={tabs} focus={focus} />
        </div>,
      ])}
    </div>
  );
}
