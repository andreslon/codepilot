/**
 * The animations of the app, written by hand in the format of Lottie.
 * Each layer has a class, so the colors come from the theme in `styles.css` and not from here.
 */
type Vec = number[];
type Key = [at: number, value: number | Vec];
const EASE = { i: { x: [0.3], y: [1] }, o: { x: [0.5], y: [0] } };
const still = (k: number | Vec) => ({ a: 0, k });
const move = (keys: Key[], ease = EASE) => ({
  a: 1,
  k: keys.map(([t, v]) => ({ t, s: Array.isArray(v) ? v : [v], ...ease })),
});

const COLOR = still([0.5, 0.5, 0.5, 1]);
const line = (width: number) => ({ ty: 'st', c: COLOR, o: still(100), w: still(width), lc: 2, lj: 2 });
const fill = { ty: 'fl', c: COLOR, o: still(100), r: 1 };
const dot = (size: number) => ({ ty: 'el', p: still([0, 0]), s: still([size, size]) });
const box = (w: number, h: number, r: number) => ({
  ty: 'rc',
  p: still([0, 0]),
  s: still([w, h]),
  r: still(r),
});
const path = (v: Vec[], i: Vec[], o: Vec[]) => ({ ty: 'sh', ks: still({ v, i, o, c: false } as never) });
const drawn = (from: number, to: number) => ({
  ty: 'tm',
  s: still(0),
  e: move([
    [from, 0],
    [to, 100],
  ]),
  o: still(0),
  m: 1,
});
const place = {
  ty: 'tr',
  p: still([0, 0]),
  a: still([0, 0]),
  s: still([100, 100]),
  r: still(0),
  o: still(100),
};

const END = 180;
function layer(
  color: string,
  shapes: object[],
  at: { p?: object; s?: object; r?: object; o?: object; a?: object } = {},
) {
  return {
    ty: 4,
    cl: color,
    ip: 0,
    op: END,
    st: 0,
    sr: 1,
    ks: {
      p: at.p ?? still([60, 60, 0]),
      a: at.a ?? still([0, 0, 0]),
      s: at.s ?? still([100, 100, 100]),
      r: at.r ?? still(0),
      o: at.o ?? still(100),
    },
    shapes: [{ ty: 'gr', it: [...shapes, place] }],
  };
}
const film = (layers: object[]) => ({
  v: '5.13.0',
  fr: 60,
  ip: 0,
  op: END,
  w: 120,
  h: 120,
  assets: [],
  layers: layers.map((l, i) => ({ ...l, ind: i + 1 })),
});
const grow = (from: number, size = 100) =>
  move([
    [from, [0, 0, 100]],
    [from + 28, [size * 1.12, size * 1.12, 100]],
    [from + 42, [size, size, 100]],
  ]);

/** The mark of the app: a core, and work that turns around it. */
const orbit = () => {
  const turn = (from: number, to: number) =>
    move(
      [
        [0, from],
        [END, to],
      ],
      { i: { x: [0.35], y: [1] }, o: { x: [0.6], y: [0] } },
    );
  return film([
    layer('m-accent', [dot(16), fill], {
      s: move([
        [0, [100, 100, 100]],
        [50, [124, 124, 100]],
        [110, [100, 100, 100]],
      ]),
    }),
    layer('m-brand', [dot(9), fill], { a: still([0, -34, 0]), r: turn(40, 400) }),
    layer('m-quiet', [dot(6), fill], { a: still([0, 50, 0]), r: turn(0, -360) }),
    layer('m-brand', [dot(68), { ty: 'tm', s: still(0), e: still(72), o: still(0), m: 1 }, line(5)], {
      r: turn(0, 360),
    }),
    layer('m-quiet', [dot(100), line(1.5)], { o: still(45) }),
  ]);
};
/** A branch that leaves and comes back. */
const branch = () =>
  film([
    layer('m-accent', [dot(16), fill], { p: still([38, 94, 0]), s: grow(100) }),
    layer('m-brand', [dot(14), fill], { p: still([84, 60, 0]), s: grow(52) }),
    layer('m-quiet', [dot(14), fill], { p: still([38, 26, 0]), s: grow(0) }),
    layer('m-brand', [
      path(
        [
          [-22, -34],
          [24, 0],
          [-22, 34],
        ],
        [
          [0, 0],
          [0, -20],
          [0, -20],
        ],
        [
          [0, 20],
          [0, 20],
          [0, 0],
        ],
      ),
      drawn(18, 112),
      line(4),
    ]),
    layer(
      'm-quiet',
      [
        path(
          [
            [-22, -34],
            [-22, 34],
          ],
          [
            [0, 0],
            [0, 0],
          ],
          [
            [0, 0],
            [0, 0],
          ],
        ),
        drawn(6, 90),
        line(4),
      ],
      { o: still(60) },
    ),
  ]);
/** Windows that work at the same time. */
const windows = () =>
  film(
    [0, 1, 2].flatMap((n) => {
      const x = 24 + n * 36;
      const bar = (y: number, w: number, from: number) =>
        layer(n === 1 ? 'm-accent' : 'm-brand', [box(w, 4, 2), fill], {
          p: still([x, y, 0]),
          s: move([
            [from, [0, 100, 100]],
            [from + 34, [100, 100, 100]],
          ]),
        });
      const late = n * 16;
      return [
        bar(48, 16, 30 + late),
        bar(60, 12, 54 + late),
        bar(72, 16, 78 + late),
        layer('m-quiet', [box(28, 60, 6), line(2.5)], { p: still([x, 60, 0]), s: grow(late) }),
      ];
    }),
  );

export const MOTION = { orbit, branch, windows };
export type MotionName = keyof typeof MOTION;
