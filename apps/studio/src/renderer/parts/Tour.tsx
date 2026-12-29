/** A short walk through the app: each step opens the real page and lights the part it talks about. */
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { byActivity, get, openProject, saveSettings, set, type State, goEverywhere } from '../state';
import { Button, Icon, showModal } from './ui';

interface Step {
  /** Also the name of its texts. */
  id: string;
  icon: string;
  target: string;
  /** Only when there is a project to show. */
  inProject?: boolean;
  go: () => void;
}
const work = () => {
  const { projects, sessions } = get();
  const first = byActivity(projects, sessions)[0];
  if (first && get().page !== 'project') openProject(first.project.id);
  set({ side: true, aux: true, sideView: 'project' });
};
const STEPS: Step[] = [
  { id: 'home', icon: 'home', target: '[data-tour=home]', go: () => goEverywhere('home') },
  { id: 'find', icon: 'search', target: '.title .find, .title .att', go: () => goEverywhere('home') },
  {
    id: 'projects',
    icon: 'folder-library',
    target: '.spacebar .spaces',
    go: () => goEverywhere('home'),
  },
  { id: 'sessions', icon: 'comment-discussion', target: '.sidetop', inProject: true, go: work },
  { id: 'center', icon: 'split-horizontal', target: '.groups', inProject: true, go: work },
  { id: 'changes', icon: 'source-control', target: '.aux', inProject: true, go: work },
  { id: 'pulls', icon: 'git-pull-request', target: '[data-tour=pulls]', inProject: true, go: work },
  { id: 'kit', icon: 'book', target: '[data-tour=kit]', inProject: true, go: work },
  { id: 'parallel', icon: 'robot', target: '[data-tour=parallel]', go: () => goEverywhere('parallel') },
  { id: 'usage', icon: 'graph', target: '[data-tour=usage]', go: () => goEverywhere('usage') },
  {
    id: 'settings',
    icon: 'settings-gear',
    target: '[data-tour=settings]',
    go: () => goEverywhere('settings'),
  },
];

const CARD = { width: 340, height: 230, gap: 14 };
interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}
/** Beside the lit part, on the side with room. Over it when it fills the window. */
export function placeCard(b: Box, room: { width: number; height: number }): { left: number; top: number } {
  const keep = (n: number, max: number) => Math.max(12, Math.min(n, max - 12));
  const top = keep(b.top, room.height - CARD.height);
  const right = b.left + b.width + CARD.gap;
  if (right + CARD.width < room.width) return { left: right, top };
  const left = b.left - CARD.gap - CARD.width;
  if (left > 0) return { left, top };
  const below = b.top + b.height + CARD.gap;
  return {
    left: keep(b.left + b.width / 2 - CARD.width / 2, room.width - CARD.width),
    top: keep(
      below + CARD.height < room.height ? below : b.top + b.height / 2 - CARD.height / 2,
      room.height - CARD.height,
    ),
  };
}

export function Tour() {
  const { t } = useTranslation();
  const dialog = useRef<HTMLDialogElement>(null);
  const [steps] = useState(() => STEPS.filter((s) => !s.inProject || get().projects.length > 0));
  const [before] = useState((): Partial<State> => {
    const { page, projectId, everything, side, aux, sideView } = get();
    return { page, projectId, everything, side, aux, sideView };
  });
  const [at, setAt] = useState(0);
  const [box, setBox] = useState<Box | null>(null);
  const step = steps[at] as Step;
  const last = at === steps.length - 1;
  const end = () => {
    set({ ...before, editing: null, help: null });
    void saveSettings({ toured: true });
  };
  const move = (by: 1 | -1) => {
    if (by === 1 && last) return end();
    setAt(Math.max(0, at + by));
  };
  useEffect(() => void showModal(dialog.current), []);
  useEffect(() => {
    step.go();
    dialog.current?.querySelector<HTMLElement>('[data-variant="primary"]')?.focus();
    const look = () => {
      const r = document.querySelector(step.target)?.getBoundingClientRect();
      setBox(r ? { left: r.left, top: r.top, width: r.width, height: r.height } : null);
    };
    // The page of the step is drawn first.
    const wait = requestAnimationFrame(() => requestAnimationFrame(look));
    window.addEventListener('resize', look);
    return () => {
      cancelAnimationFrame(wait);
      window.removeEventListener('resize', look);
    };
  }, [step]);
  const room = { width: innerWidth, height: innerHeight };
  const middle = { left: room.width / 2, top: room.height / 2, width: 0, height: 0 };
  return (
    <dialog
      ref={dialog}
      className="tour"
      aria-label={t('tour.title')}
      onCancel={(e) => {
        e.preventDefault();
        end();
      }}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight') move(1);
        if (e.key === 'ArrowLeft') move(-1);
      }}
    >
      <div
        className="lit"
        style={
          box
            ? { left: box.left - 4, top: box.top - 4, width: box.width + 8, height: box.height + 8 }
            : middle
        }
      />
      <section className="tourcard" style={{ ...placeCard(box ?? middle, room), width: CARD.width }}>
        <h2>
          <Icon n={step.icon} c="acc" /> {t(`tour.${step.id}`)}
        </h2>
        <p aria-live="polite">{t(`tour.${step.id}Text`)}</p>
        <div className="btns">
          <span className="mut num">{t('tour.step', { now: at + 1, all: steps.length })}</span>
          <span className="sp" />
          {at > 0 ? (
            <Button icon="arrow-left" onClick={() => move(-1)}>
              {t('tour.back')}
            </Button>
          ) : (
            <Button onClick={end}>{t('tour.skip')}</Button>
          )}
          <Button primary autoFocus icon={last ? 'check' : 'arrow-right'} onClick={() => move(1)}>
            {t(last ? 'tour.done' : 'tour.next')}
          </Button>
        </div>
      </section>
    </dialog>
  );
}
