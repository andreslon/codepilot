/** Remembers where the window was and how big. */
import { readFileSync, writeFileSync } from 'node:fs';
import { z } from 'zod';

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}
const Saved = z.object({
  x: z.number(),
  y: z.number(),
  width: z.number(),
  height: z.number(),
  maximized: z.boolean(),
});
export type SavedWindow = z.infer<typeof Saved>;
export const MIN = { width: 760, height: 520 };

/** Uses the saved place only when a screen still shows enough of it to grab the window. */
export function placeWindow(saved: SavedWindow | null, screens: Box[], main: Box): Partial<Box> {
  const seen = (b: Box) =>
    screens.some(
      (s) =>
        Math.min(b.x + b.width, s.x + s.width) - Math.max(b.x, s.x) > 200 &&
        b.y >= s.y - 10 &&
        b.y < s.y + s.height - 60,
    );
  if (saved && seen(saved))
    return {
      x: saved.x,
      y: saved.y,
      width: Math.max(MIN.width, saved.width),
      height: Math.max(MIN.height, saved.height),
    };
  return {
    width: Math.max(MIN.width, Math.min(1600, Math.round(main.width * 0.9))),
    height: Math.max(MIN.height, Math.min(1000, Math.round(main.height * 0.92))),
  };
}
export function readWindow(file: string): SavedWindow | null {
  try {
    return Saved.parse(JSON.parse(readFileSync(file, 'utf8')));
  } catch {
    return null;
  }
}
export function saveWindow(file: string, w: SavedWindow): void {
  try {
    writeFileSync(file, JSON.stringify(w));
  } catch {
    /* it opens with the default size next time */
  }
}
