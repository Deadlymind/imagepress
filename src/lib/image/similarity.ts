/**
 * How alike two pictures look, from 0 to 1.
 *
 * This is structural similarity (SSIM) on brightness, in windows of 8 × 8 pixels that overlap by half.
 * Two things differ from a plain average, both found by comparing real encodes of photos, grainy
 * photos and screenshots:
 * - Windows in which nothing happens are left out. A screenshot is mostly flat, and its text would
 *   otherwise vanish in the average.
 * - The worst tenth of the windows counts as much as all windows together, because the eye goes to
 *   the spot that is wrong.
 *
 * Brightness alone does not notice when a red turns brown at the same brightness, which is what happens
 * to a colourful picture with too few colours in its palette. So colours are watched as well: see
 * `colourLikeness`. The lower of the two values counts.
 */
const LUMINANCE = 6.5025; // (0.01 × 255)²
const CONTRAST = 58.5225; // (0.03 × 255)²
/** Variance below which a window counts as flat. */
const FLAT = 9;
const WORST_SHARE = 0.1;
const STEPS = 1000;

/** Weighted brightness of RGBA pixels. */
export function toLuma(rgba: Uint8ClampedArray): Float32Array {
  const luma = new Float32Array(rgba.length >> 2);
  for (let i = 0, p = 0; i < luma.length; i += 1, p += 4) luma[i] = 0.299 * rgba[p] + 0.587 * rgba[p + 1] + 0.114 * rgba[p + 2];
  return luma;
}

function meanDifference(a: Float32Array, b: Float32Array): number {
  let sum = 0;
  for (let i = 0; i < a.length; i += 1) sum += Math.abs(a[i] - b[i]);
  return a.length ? sum / a.length : 0;
}

export function similarity(a: Float32Array, b: Float32Array, width: number, height: number): number {
  if (a.length !== b.length || a.length !== width * height) throw new Error("The two pictures have different sizes.");
  const cols = width >> 2;
  const rows = height >> 2;
  // Sums over blocks of 4 × 4 pixels first: every window is made of four of them.
  const blocks = new Float64Array(Math.max(1, cols * rows * 5));
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      let sa = 0;
      let sb = 0;
      let saa = 0;
      let sbb = 0;
      let sab = 0;
      for (let y = 0; y < 4; y += 1) {
        let p = (row * 4 + y) * width + col * 4;
        for (let x = 0; x < 4; x += 1, p += 1) {
          const u = a[p];
          const v = b[p];
          sa += u;
          sb += v;
          saa += u * u;
          sbb += v * v;
          sab += u * v;
        }
      }
      const k = (row * cols + col) * 5;
      blocks[k] = sa;
      blocks[k + 1] = sb;
      blocks[k + 2] = saa;
      blocks[k + 3] = sbb;
      blocks[k + 4] = sab;
    }
  }

  const histogram = new Uint32Array(STEPS + 1);
  let sum = 0;
  let count = 0;
  for (let row = 0; row + 1 < rows; row += 1) {
    for (let col = 0; col + 1 < cols; col += 1) {
      const k = (row * cols + col) * 5;
      const right = k + 5;
      const below = k + cols * 5;
      const across = below + 5;
      const total = (c: number) => (blocks[k + c] + blocks[right + c] + blocks[below + c] + blocks[across + c]) / 64;
      const ma = total(0);
      const mb = total(1);
      const va = total(2) - ma * ma;
      const vb = total(3) - mb * mb;
      if (va < FLAT && vb < FLAT) continue;
      const covariance = total(4) - ma * mb;
      const value = ((2 * ma * mb + LUMINANCE) * (2 * covariance + CONTRAST)) / ((ma * ma + mb * mb + LUMINANCE) * (va + vb + CONTRAST));
      sum += value;
      count += 1;
      histogram[Math.min(STEPS, Math.max(0, Math.round(value * STEPS)))] += 1;
    }
  }
  // A picture without any structure, or a tiny one: judge the brightness alone.
  if (!count) return 1 - Math.min(1, meanDifference(a, b) / 32);

  const wanted = Math.max(1, Math.round(count * WORST_SHARE));
  let left = wanted;
  let worst = 0;
  for (let step = 0; step <= STEPS && left > 0; step += 1) {
    const taken = Math.min(left, histogram[step]);
    worst += (taken * step) / STEPS;
    left -= taken;
  }
  return Math.min(1, Math.max(0, (sum / count + worst / wanted) / 2));
}

/** The side of the squares in which colours are averaged. */
const SQUARE = 8;
/** Every JPEG and WebP moves the colours of small details by up to this much. Nobody sees it. */
const COLOUR_SLACK = 4;
/** What each step beyond that costs, so that the normal look allows a shift of 6 of 255. */
const COLOUR_WEIGHT = 0.006;

/** The average colour of every small square, without its brightness: two numbers for each. */
export function toColours(rgba: Uint8ClampedArray, width: number, height: number): Float32Array {
  const cols = Math.ceil(width / SQUARE);
  const rows = Math.ceil(height / SQUARE);
  const colours = new Float32Array(cols * rows * 2);
  for (let y = 0, p = 0; y < height; y += 1) {
    const row = Math.floor(y / SQUARE) * cols;
    for (let x = 0; x < width; x += 1, p += 4) {
      const k = (row + (x >> 3)) * 2;
      colours[k] += 0.5 * rgba[p + 2] - 0.1687 * rgba[p] - 0.3313 * rgba[p + 1];
      colours[k + 1] += 0.5 * rgba[p] - 0.4187 * rgba[p + 1] - 0.0813 * rgba[p + 2];
    }
  }
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const pixels = Math.min(SQUARE, width - col * SQUARE) * Math.min(SQUARE, height - row * SQUARE);
      const k = (row * cols + col) * 2;
      colours[k] /= pixels;
      colours[k + 1] /= pixels;
    }
  }
  return colours;
}

/** How well the colours stayed where they were, from 0 to 1. The worst tenth of the squares decides. */
export function colourLikeness(a: Float32Array, b: Float32Array): number {
  const shifts = Float32Array.from({ length: a.length / 2 }, (_, i) => Math.hypot(a[i * 2] - b[i * 2], a[i * 2 + 1] - b[i * 2 + 1])).sort();
  const worst = shifts.subarray(shifts.length - Math.max(1, Math.round(shifts.length * WORST_SHARE)));
  const shift = worst.reduce((sum, one) => sum + one, 0) / worst.length;
  return 1 - Math.min(1, Math.max(0, shift - COLOUR_SLACK) * COLOUR_WEIGHT);
}

/** Longest side of a picture that is compared as a whole. */
const MOST_COMPARED = 1200;

/** The size at which two pictures are compared: half size, as seen on a screen, within reason. */
export function comparisonSize(width: number, height: number): { width: number; height: number } {
  const longest = Math.max(width, height);
  const target = Math.min(longest, Math.min(MOST_COMPARED, Math.max(600, Math.round(longest / 2))));
  const scale = target / longest;
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** Side of the pieces that are looked at closely, in pixels of the picture, and about how many there are. */
const PIECE = 512;
const PIECES = 16;

export interface CloseUps {
  /** Size of each piece in pixels of the picture. Both are even numbers. */
  width: number;
  height: number;
  /** Pieces side by side, and one below the other. */
  cols: number;
  rows: number;
  /** Where each piece begins, row by row. */
  places: { x: number; y: number }[];
}

/**
 * Which pieces of a large picture to compare at half size as well. As a whole it is compared at a
 * quarter of its size or less, where coarse blocks melt into smooth areas: a photo of 24 megapixels
 * passed at quality 35, and looked it as soon as somebody zoomed in. Smaller pictures need none.
 */
export function closeUps(width: number, height: number): CloseUps | null {
  if (Math.max(width, height) <= 2 * MOST_COMPARED || Math.min(width, height) < 2 * SQUARE) return null;
  const even = (side: number) => 2 * Math.floor(Math.min(PIECE, side) / 2);
  const piece = { width: even(width), height: even(height) };
  const cols = Math.min(Math.floor(width / piece.width), Math.max(1, Math.round(Math.sqrt((PIECES * width) / height))));
  const rows = Math.min(Math.floor(height / piece.height), Math.max(1, Math.round(PIECES / cols)));
  const places = Array.from({ length: cols * rows }, (_, i) => ({
    x: Math.round((((i % cols) + 0.5) * width) / cols - piece.width / 2),
    y: Math.round(((Math.floor(i / cols) + 0.5) * height) / rows - piece.height / 2),
  }));
  return { ...piece, cols, rows, places };
}

/** A score for people: 98.8 of 100. Never says 100 unless nothing changed. */
export function scoreOf(value: number): number {
  return value >= 1 ? 100 : Math.min(99.9, Math.floor(value * 1000) / 10);
}
