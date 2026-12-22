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
 * One thing can still go wrong where nothing happens: a smooth sky falls into blocks or bands. So the
 * steps between neighbours are measured there: see `groundKept`.
 *
 * Brightness alone does not notice when a red turns brown at the same brightness, which is what happens
 * to a colourful picture with too few colours in its palette. So colours are watched as well: see
 * `colourLikeness`. And words are read from close by: see `edgeLikeness`. The lowest value counts, and
 * judge.ts decides at which size each of them looks.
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

/** Averages values up to 1, with the worst tenth of them counting as much as all together. */
class Pool {
  count = 0;
  private sum = 0;
  private readonly histogram = new Uint32Array(STEPS + 1);

  add(value: number): void {
    this.sum += value;
    this.count += 1;
    this.histogram[Math.min(STEPS, Math.max(0, Math.round(value * STEPS)))] += 1;
  }

  get worst(): number {
    const wanted = Math.max(1, Math.round(this.count * WORST_SHARE));
    let left = wanted;
    let sum = 0;
    for (let step = 0; step <= STEPS && left > 0; step += 1) {
      const taken = Math.min(left, this.histogram[step]);
      sum += (taken * step) / STEPS;
      left -= taken;
    }
    return sum / wanted;
  }

  get value(): number {
    return Math.min(1, Math.max(0, (this.sum / this.count + this.worst) / 2));
  }
}

/** Numbers kept for each block of 4 × 4 pixels: sums of both pictures, of their squares, and of their product. */
const SUMS = 5;

interface Blocks {
  sums: Float64Array;
  cols: number;
  rows: number;
}

function blocksOf(a: Float32Array, b: Float32Array, width: number, height: number): Blocks {
  const cols = width >> 2;
  const rows = height >> 2;
  const sums = new Float64Array(Math.max(1, cols * rows * SUMS));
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
      const k = (row * cols + col) * SUMS;
      sums[k] = sa;
      sums[k + 1] = sb;
      sums[k + 2] = saa;
      sums[k + 3] = sbb;
      sums[k + 4] = sab;
    }
  }
  return { sums, cols, rows };
}

/** Means, variances and covariance of the window made of block number `at` and its neighbours to the right and below. */
function windowAt({ sums, cols }: Blocks, at: number) {
  const k = at * SUMS;
  const l = k + SUMS;
  const m = k + cols * SUMS;
  const n = m + SUMS;
  const ma = (sums[k] + sums[l] + sums[m] + sums[n]) / 64;
  const mb = (sums[k + 1] + sums[l + 1] + sums[m + 1] + sums[n + 1]) / 64;
  return {
    ma,
    mb,
    va: (sums[k + 2] + sums[l + 2] + sums[m + 2] + sums[n + 2]) / 64 - ma * ma,
    vb: (sums[k + 3] + sums[l + 3] + sums[m + 3] + sums[n + 3]) / 64 - mb * mb,
    covariance: (sums[k + 4] + sums[l + 4] + sums[m + 4] + sums[n + 4]) / 64 - ma * mb,
  };
}

/** Variance of the first picture in block number `at`. */
const varianceIn = (sums: Float64Array, at: number) => sums[at * SUMS + 2] / 16 - (sums[at * SUMS] / 16) ** 2;

/** Variance below which a block of 4 × 4 pixels counts as calm. Grain is above it. */
const CALM = 4;
/** With a smaller share of calm neighbours than this there is no ground to speak of. */
const LITTLE_GROUND = 0.02;
/** The largest step that is told apart, in levels of 255. */
const FAR_APART = 16;
/** Rounding alone moves neighbours apart by up to this much. */
const STEP_SLACK = 1;
/** What each level beyond that costs. The normal look then allows steps of 1.3 levels. */
const STEP_WEIGHT = 0.04;

/** How smooth calm ground stayed: by how much blocks that lay side by side there were moved apart. The worst tenth decides. */
function groundKept({ sums, cols, rows }: Blocks): number {
  const moved = (at: number) => (sums[at * SUMS + 1] - sums[at * SUMS]) / 16;
  const pool = new Pool();
  for (let row = 0, at = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1, at += 1) {
      if (varianceIn(sums, at) >= CALM) continue;
      if (col + 1 < cols && varianceIn(sums, at + 1) < CALM) pool.add(1 - Math.abs(moved(at + 1) - moved(at)) / FAR_APART);
      if (row + 1 < rows && varianceIn(sums, at + cols) < CALM) pool.add(1 - Math.abs(moved(at + cols) - moved(at)) / FAR_APART);
    }
  }
  if (pool.count <= cols * rows * 2 * LITTLE_GROUND) return 1;
  return 1 - Math.min(1, Math.max(0, (1 - pool.worst) * FAR_APART - STEP_SLACK) * STEP_WEIGHT);
}

function meanDifference(a: Float32Array, b: Float32Array): number {
  let sum = 0;
  for (let i = 0; i < a.length; i += 1) sum += Math.abs(a[i] - b[i]);
  return a.length ? sum / a.length : 0;
}

export function similarity(a: Float32Array, b: Float32Array, width: number, height: number): number {
  if (a.length !== b.length || a.length !== width * height) throw new Error("The two pictures have different sizes.");
  const blocks = blocksOf(a, b, width, height);
  const pool = new Pool();
  for (let row = 0; row + 1 < blocks.rows; row += 1) {
    for (let col = 0; col + 1 < blocks.cols; col += 1) {
      const { ma, mb, va, vb, covariance } = windowAt(blocks, row * blocks.cols + col);
      if (va < FLAT && vb < FLAT) continue;
      pool.add(((2 * ma * mb + LUMINANCE) * (2 * covariance + CONTRAST)) / ((ma * ma + mb * mb + LUMINANCE) * (va + vb + CONTRAST)));
    }
  }
  // A picture without any structure, or a tiny one: judge the brightness alone. Nobody sees a shift by one level.
  const structure = pool.count ? pool.value : 1 - Math.min(1, Math.max(0, meanDifference(a, b) - 1) / 32);
  return Math.min(structure, groundKept(blocks));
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

/** What is compared from close by: brightness for every pixel, colours for every square of 2 × 2, as JPEG and WebP keep them. */
export interface Edges {
  width: number;
  height: number;
  luma: Float32Array;
  colours: readonly [Float32Array, Float32Array];
}

/** Width and height have to be even. */
export function toEdges(rgba: Uint8ClampedArray, width: number, height: number): Edges {
  const blue = new Float32Array((width >> 1) * (height >> 1));
  const red = new Float32Array(blue.length);
  const line = width * 4;
  for (let y = 0, k = 0; y < height; y += 2) {
    for (let p = y * line, end = p + line; p < end; p += 8, k += 1) {
      const r = (rgba[p] + rgba[p + 4] + rgba[p + line] + rgba[p + line + 4]) / 4;
      const g = (rgba[p + 1] + rgba[p + 5] + rgba[p + line + 1] + rgba[p + line + 5]) / 4;
      const b = (rgba[p + 2] + rgba[p + 6] + rgba[p + line + 2] + rgba[p + line + 6]) / 4;
      blue[k] = 0.5 * b - 0.1687 * r - 0.3313 * g;
      red[k] = 0.5 * r - 0.4187 * g - 0.0813 * b;
    }
  }
  return { width, height, luma: toLuma(rgba), colours: [blue, red] };
}

/** Variance above which a block holds a hard edge. */
const HARD = 200;
/** With a smaller share of windows than this there is nothing to say about edges. */
const FEW_EDGES = 0.005;
/** What every encoder does to edges, and nobody sees. */
const EDGE_SLACK = 0.06;
/** What each step beyond that costs. The normal look then asks for 0.88. */
const EDGE_WEIGHT = 0.2;

/** Only windows with an edge right beside a calm spot of the first picture count. */
function edgesKept(a: readonly Float32Array[], b: readonly Float32Array[], width: number, height: number): number {
  const channels = a.map((one, i) => blocksOf(one, b[i], width, height));
  const [{ cols, rows }] = channels;
  const calm = new Uint8Array(cols * rows);
  for (let at = 0; at < calm.length; at += 1) {
    let variance = 0;
    for (const { sums } of channels) variance += varianceIn(sums, at);
    if (variance < CALM) calm[at] = 1;
  }
  const pool = new Pool();
  for (let row = 0; row + 1 < rows; row += 1) {
    for (let col = 0; col + 1 < cols; col += 1) {
      const at = row * cols + col;
      if (!(calm[at] || calm[at + 1] || calm[at + cols] || calm[at + cols + 1])) continue;
      let before = 0;
      let after = 0;
      let shared = 0;
      for (const blocks of channels) {
        const { va, vb, covariance } = windowAt(blocks, at);
        before += va;
        after += vb;
        shared += covariance;
      }
      if (before < FLAT && after < FLAT) continue;
      pool.add((2 * shared + CONTRAST) / (before + after + CONTRAST));
    }
  }
  return pool.count > cols * rows * FEW_EDGES ? pool.value : 1;
}

/**
 * How well edges on calm ground came through: letters, lines, a roof against the sky. There the eye finds
 * every speck and every word that lost its colour, and at half size both are gone: a screenshot passed as
 * a JPEG of quality 30, with dirt around each letter. In grain and texture nobody can tell, so windows
 * without a calm spot do not count.
 */
export function edgeLikeness(a: Edges, b: Edges): number {
  const { width, height } = a;
  const kept = Math.min(edgesKept([a.luma], [b.luma], width, height), edgesKept(a.colours, b.colours, width >> 1, height >> 1));
  return 1 - Math.max(0, 1 - kept - EDGE_SLACK) * EDGE_WEIGHT;
}

/** How many hard edges beside calm ground each cell of a sheet holds, cell by cell. */
export function countEdges(luma: Float32Array, width: number, height: number, cell: { width: number; height: number }): number[] {
  const { sums, cols, rows } = blocksOf(luma, luma, width, height);
  const variance = Float64Array.from({ length: cols * rows }, (_, at) => varianceIn(sums, at));
  const across = Math.floor(width / cell.width);
  const counts = new Array<number>(across * Math.floor(height / cell.height)).fill(0);
  for (let row = 0; row + 1 < rows; row += 1) {
    for (let col = 0; col + 1 < cols; col += 1) {
      const at = row * cols + col;
      const [one, right, below, beyond] = [variance[at], variance[at + 1], variance[at + cols], variance[at + cols + 1]];
      if (Math.min(one, right, below, beyond) < CALM && Math.max(one, right, below, beyond) > HARD) counts[Math.floor((row * 4) / cell.height) * across + Math.floor((col * 4) / cell.width)] += 1;
    }
  }
  return counts;
}

/** A score for people: 98.8 of 100. Never says 100 unless nothing changed. */
export function scoreOf(value: number): number {
  return value >= 1 ? 100 : Math.min(99.9, Math.floor(value * 1000) / 10);
}
