/**
 * How well smooth ground came through: a sky, a studio wall, the gradient behind a headline.
 *
 * Nothing happens there, so structural similarity has nothing to say about it, and yet a hard pressed
 * picture shows it there first: the sky falls into blocks, rings or patches of colour. The eye does not
 * mind when all of it gets a little lighter. It minds when a place no longer goes with the one beside it.
 *
 * So the picture is cut into squares. At half size they are as large as the pieces that JPEG and WebP
 * press as one. For every two calm neighbours it is measured how far they were moved apart, in
 * brightness and in colour. A ring or a patch fills little of a picture, which is why a region counts by
 * its strongest steps, and the picture by its worst regions.
 */
const SQUARE = 8;
/** Squares in a row, and rows of them, in one region. */
const REGION = 8;
/** Variance below which nothing happens inside a square. Grain is above it at full size and below it at half size. */
const CALM = 4;
/** Squares further apart than this in the original have an edge between them, and it hides a small step. */
const EDGE = 8;
/** With fewer calm neighbours than this, a quarter of all, a region has no ground to speak of. */
const LEAST_PAIRS = 28;
/** The share of the steps, and then of the regions, that decides. */
const STRONGEST = 1 / 16;
const WORST = 1 / 10;
/**
 * Steps that nobody sees, in levels of 255. Every encoder makes them, because it rounds: up to 1.4 in the
 * colours of a JPEG of any quality from 76 on. At 70 they reach 2, and so do the violet and green patches
 * that a WebP of quality 28 leaves on a dark wall.
 */
const SLACK = { light: 1, colour: 1.2 };
/** Between two colours of a palette there is a hard line, and the eye follows it: 16 of them drew rings with steps of 1.6. */
const HARD = 0.35;
/** What each level beyond that costs. The normal look then allows steps of 1.4 levels, and of 1.6 in colour. */
const WEIGHT = 0.03;

export interface Ground {
  cols: number;
  rows: number;
  /** Brightness, blue and red of every square, averaged. */
  means: Float32Array;
  /** 1 where nothing happens inside the square. */
  calm: Uint8Array;
}

/** Cuts RGBA pixels into squares. What is left over at the right and below is too narrow to tell. */
export function toGround(rgba: Uint8ClampedArray, width: number, height: number): Ground {
  const cols = Math.floor(width / SQUARE);
  const rows = Math.floor(height / SQUARE);
  const means = new Float32Array(cols * rows * 3);
  const calm = new Uint8Array(cols * rows);
  const pixels = SQUARE * SQUARE;
  for (let at = 0; at < calm.length; at += 1) {
    const begin = (Math.floor(at / cols) * width + (at % cols)) * SQUARE;
    let [light, blue, red] = [0, 0, 0];
    let [lights, blues, reds] = [0, 0, 0];
    for (let y = 0; y < SQUARE; y += 1) {
      for (let p = (begin + y * width) * 4, end = p + SQUARE * 4; p < end; p += 4) {
        const luma = 0.299 * rgba[p] + 0.587 * rgba[p + 1] + 0.114 * rgba[p + 2];
        const cb = (rgba[p + 2] - luma) * 0.564;
        const cr = (rgba[p] - luma) * 0.713;
        light += luma;
        blue += cb;
        red += cr;
        lights += luma * luma;
        blues += cb * cb;
        reds += cr * cr;
      }
    }
    means[at * 3] = light / pixels;
    means[at * 3 + 1] = blue / pixels;
    means[at * 3 + 2] = red / pixels;
    const most = Math.max(lights - (light * light) / pixels, blues - (blue * blue) / pixels, reds - (red * red) / pixels);
    if (most < CALM * pixels) calm[at] = 1;
  }
  return { cols, rows, means, calm };
}

/** Calm neighbours inside one region, as pairs of squares. */
function pairsIn({ cols, rows, means, calm }: Ground, left: number, top: number): [number, number][] {
  const pairs: [number, number][] = [];
  const right = Math.min(cols, left + REGION);
  const bottom = Math.min(rows, top + REGION);
  const add = (at: number, next: number) => {
    if (!calm[next]) return;
    for (let i = 0; i < 3; i += 1) if (Math.abs(means[at * 3 + i] - means[next * 3 + i]) > EDGE) return;
    pairs.push([at, next]);
  };
  for (let row = top; row < bottom; row += 1) {
    for (let col = left; col < right; col += 1) {
      const at = row * cols + col;
      if (!calm[at]) continue;
      if (col + 1 < right) add(at, at + 1);
      if (row + 1 < bottom) add(at, at + cols);
    }
  }
  return pairs;
}

/** The average of the highest values. */
function highest(values: number[], share: number): number {
  const count = Math.max(1, Math.round(values.length * share));
  return (
    values
      .sort((a, b) => b - a)
      .slice(0, count)
      .reduce((sum, one) => sum + one, 0) / count
  );
}

/** The steps that are new, in levels. Null when there is no smooth ground. */
export function newSteps(before: Ground, after: Ground): { light: number; colour: number } | null {
  const light: number[] = [];
  const colour: number[] = [];
  const moved = (at: number, i: number) => after.means[at * 3 + i] - before.means[at * 3 + i];
  for (let top = 0; top < before.rows; top += REGION) {
    for (let left = 0; left < before.cols; left += REGION) {
      const steps = pairsIn(before, left, top).map(([at, next]) => [0, 1, 2].map((i) => moved(next, i) - moved(at, i)));
      if (steps.length < LEAST_PAIRS) continue;
      light.push(highest(steps.map(([step]) => Math.abs(step)), STRONGEST));
      colour.push(highest(steps.map(([, blue, red]) => Math.hypot(blue, red)), STRONGEST));
    }
  }
  return light.length ? { light: highest(light, WORST), colour: highest(colour, WORST) } : null;
}

/** How smooth it stayed, from 0 to 1. `hard` says that the second one was drawn with a palette. */
export function groundLikeness(before: Ground, after: Ground, hard = false): number {
  const steps = newSteps(before, after);
  if (!steps) return 1;
  const over = Math.max(steps.light - SLACK.light, steps.colour - SLACK.colour) + (hard ? HARD : 0);
  return 1 - Math.min(1, Math.max(0, over) * WEIGHT);
}
