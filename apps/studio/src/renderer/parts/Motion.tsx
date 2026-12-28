/** Plays one of the animations of the app. It rests after a while, and plays again under the pointer. */
import { useEffect, useRef } from 'react';
import type { AnimationItem } from 'lottie-web';
import { MOTION, type MotionName } from '../motion';
import { log } from '../log';

const TIMES = 2;
export function Motion({ name, size = 96 }: { name: MotionName; size?: number }) {
  const box = useRef<HTMLSpanElement>(null);
  const film = useRef<AnimationItem>(null);
  useEffect(() => {
    let gone = false;
    // The light player has no expressions: they need `eval`, which the security policy forbids.
    void import('lottie-web/build/player/lottie_light').then(
      ({ default: lottie }) => {
        if (gone || !box.current) return;
        const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        const item = lottie.loadAnimation({
          container: box.current,
          renderer: 'svg',
          loop: TIMES - 1,
          autoplay: !still,
          animationData: MOTION[name](),
        });
        if (still) item.goToAndStop(item.totalFrames - 1, true);
        else film.current = item;
      },
      (e: unknown) => log('error', `motion ${name}: ${String(e)}`),
    );
    return () => {
      gone = true;
      film.current?.destroy();
      film.current = null;
    };
  }, [name]);
  return (
    <span
      ref={box}
      className="motion"
      style={{ width: size, height: size }}
      aria-hidden="true"
      onPointerEnter={() => film.current?.isPaused && film.current.goToAndPlay(0, true)}
    />
  );
}
