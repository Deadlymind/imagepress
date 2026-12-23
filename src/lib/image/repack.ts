/**
 * Packs a PNG anew without changing a single sample.
 *
 * A canvas cannot do that: it holds eight bits per channel and multiplies each colour with its transparency, so a PNG
 * that went through one is only almost the same picture. It also packs loosely. Here the samples are unpacked, written
 * in the shortest form that still holds every one of them, and packed again as tightly as possible.
 */
import { unzlibSync, zlibSync } from "fflate";
import { type Chunk, isPng, join, pngChunk, pngChunks } from "./containers";

/** Unpacked, a picture may take so many bytes. Beyond that the memory of a phone gets short, and it takes long. */
const MOST_UNPACKED = 50_000_000;
const SIGNATURE = Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);

const GREY = 0;
const COLOUR = 2;
const PALETTE = 3;
const GREY_ALPHA = 4;
const COLOUR_ALPHA = 6;
const CHANNELS: Readonly<Record<number, number>> = { [GREY]: 1, [COLOUR]: 3, [PALETTE]: 1, [GREY_ALPHA]: 2, [COLOUR_ALPHA]: 4 };

/** The samples of a picture, row by row and without filters. */
export interface Samples {
  width: number;
  height: number;
  /** Bits per sample. */
  depth: number;
  type: number;
  data: Uint8Array;
  palette?: Uint8Array;
  /** What the tRNS chunk says. */
  clear?: Uint8Array;
}

interface Kind {
  width: number;
  depth: number;
  type: number;
}
const bitsOf = ({ depth, type }: Kind) => depth * CHANNELS[type];
const lineOf = (kind: Kind) => Math.ceil((kind.width * bitsOf(kind)) / 8);
/** How far back the same sample of the pixel before lies, in bytes. */
const strideOf = (kind: Kind) => Math.max(1, bitsOf(kind) >> 3);

function paeth(left: number, up: number, corner: number): number {
  const guess = left + up - corner;
  const toLeft = Math.abs(guess - left);
  const toUp = Math.abs(guess - up);
  const toCorner = Math.abs(guess - corner);
  return toLeft <= toUp && toLeft <= toCorner ? left : toUp <= toCorner ? up : corner;
}

/** Takes the filters off the rows. */
function unfilter(packed: Uint8Array, line: number, height: number, stride: number): Uint8Array {
  const data = new Uint8Array(line * height);
  for (let y = 0; y < height; y += 1) {
    const from = y * (line + 1);
    const filter = packed[from];
    if (!(filter <= 4)) throw new Error("This PNG has a filter that does not exist.");
    const at = y * line;
    for (let x = 0; x < line; x += 1) {
      const left = x >= stride ? data[at + x - stride] : 0;
      const up = y ? data[at - line + x] : 0;
      const guess = filter === 0 ? 0 : filter === 1 ? left : filter === 2 ? up : filter === 3 ? (left + up) >> 1 : paeth(left, up, y && x >= stride ? data[at - line + x - stride] : 0);
      data[at + x] = packed[from + 1 + x] + guess;
    }
  }
  return data;
}

/** An interlaced PNG holds seven smaller pictures. Each takes the pixels from a first one, in steps, across and down. */
const PASSES = [
  [0, 0, 8, 8],
  [4, 0, 8, 8],
  [0, 4, 4, 8],
  [2, 0, 4, 4],
  [0, 2, 2, 4],
  [1, 0, 2, 2],
  [0, 1, 1, 2],
] as const;

function weave(packed: Uint8Array, kind: Kind, height: number): Uint8Array {
  const line = lineOf(kind);
  const bits = bitsOf(kind);
  const stride = strideOf(kind);
  const data = new Uint8Array(line * height);
  let at = 0;
  for (const [x0, y0, across, down] of PASSES) {
    const width = Math.ceil((kind.width - x0) / across);
    const rows = Math.ceil((height - y0) / down);
    if (width < 1 || rows < 1) continue;
    const short = lineOf({ ...kind, width });
    const part = unfilter(packed.subarray(at, at + (short + 1) * rows), short, rows, stride);
    at += (short + 1) * rows;
    for (let row = 0; row < rows; row += 1) {
      for (let col = 0; col < width; col += 1) {
        const from = row * short * 8 + col * bits;
        const to = (y0 + row * down) * line * 8 + (x0 + col * across) * bits;
        if (bits < 8) data[to >> 3] |= ((part[from >> 3] >> (8 - bits - (from & 7))) & ((1 << bits) - 1)) << (8 - bits - (to & 7));
        else for (let k = 0; k < stride; k += 1) data[(to >> 3) + k] = part[(from >> 3) + k];
      }
    }
  }
  return data;
}

/** Null for whatever cannot be unpacked here: another format, a moving picture, one that was cut off, or a huge one. */
export function readSamples(bytes: Uint8Array): Samples | null {
  if (!isPng(bytes)) return null;
  const chunks = pngChunks(bytes);
  const header = chunks[0];
  if (header?.type !== "IHDR" || chunks.at(-1)?.type !== "IEND" || chunks.some(({ type }) => type === "acTL")) return null;
  const view = new DataView(header.data.buffer, header.data.byteOffset, header.data.byteLength);
  const [width, height, depth, type] = [view.getUint32(0), view.getUint32(4), header.data[8], header.data[9]];
  const kind = { width, depth, type };
  if (!width || !height || !(type in CHANNELS) || (lineOf(kind) + 1) * height > MOST_UNPACKED) return null;
  const packed = unzlibSync(join(chunks.filter((chunk) => chunk.type === "IDAT").map(({ data }) => data)));
  if (packed.length < (lineOf(kind) + 1) * height) return null;
  const data = header.data[12] ? weave(packed, kind, height) : unfilter(packed, lineOf(kind), height, strideOf(kind));
  const find = (name: string) => chunks.find((chunk) => chunk.type === name)?.data;
  return { width, height, depth, type, data, palette: find("PLTE"), clear: find("tRNS") };
}

/** Sixteen bits of which the second eight only repeat the first ones say nothing that eight do not. */
function toEightBits(samples: Samples): Samples {
  const { depth, data } = samples;
  if (depth !== 16) return samples;
  for (let i = 0; i < data.length; i += 2) if (data[i] !== data[i + 1]) return samples;
  const half = new Uint8Array(data.length >> 1);
  for (let i = 0; i < half.length; i += 1) half[i] = data[i * 2];
  return { ...samples, depth: 8, data: half };
}

/** Leaves out the transparency when every pixel is opaque, and two of the colours when all pixels are grey. */
function withoutSpare(samples: Samples, mayGrey: boolean): Samples {
  const { type, depth, data } = samples;
  if (type === GREY || type === PALETTE) return samples;
  const wide = depth >> 3;
  const channels = CHANNELS[type];
  const step = channels * wide;
  const veiled = type === GREY_ALPHA || type === COLOUR_ALPHA;
  const alpha = (channels - 1) * wide;
  let opaque = veiled;
  let grey = mayGrey && channels > 2;
  for (let p = 0; p < data.length && (opaque || grey); p += step) {
    for (let k = 0; k < wide; k += 1) {
      if (opaque && data[p + alpha + k] !== 255) opaque = false;
      if (grey && (data[p + k] !== data[p + wide + k] || data[p + k] !== data[p + 2 * wide + k])) grey = false;
    }
  }
  if (!opaque && !grey) return samples;
  const colours = grey || channels < 3 ? 1 : 3;
  const keeps = veiled && !opaque;
  const size = (colours + (keeps ? 1 : 0)) * wide;
  const small = new Uint8Array((data.length / step) * size);
  for (let p = 0, q = 0; p < data.length; p += step, q += size) {
    for (let k = 0; k < colours * wide; k += 1) small[q + k] = data[p + k];
    if (keeps) for (let k = 0; k < wide; k += 1) small[q + colours * wide + k] = data[p + alpha + k];
  }
  return { ...samples, type: colours === 1 ? (keeps ? GREY_ALPHA : GREY) : keeps ? COLOUR_ALPHA : COLOUR, data: small };
}

/** The same picture with a list of its colours, or null when it has more than 256 of them. */
function withPalette(samples: Samples): Samples | null {
  const { width, height, depth, type, data } = samples;
  if (depth !== 8 || type === PALETTE) return null;
  const channels = CHANNELS[type];
  const coloured = channels > 2;
  const veiled = type === GREY_ALPHA || type === COLOUR_ALPHA;
  const uses = new Map<number, number>();
  const numbers = new Uint32Array(width * height);
  for (let i = 0, p = 0; i < numbers.length; i += 1, p += channels) {
    const [red, green, blue] = [data[p], data[coloured ? p + 1 : p], data[coloured ? p + 2 : p]];
    const colour = ((red << 24) | (green << 16) | (blue << 8) | (veiled ? data[p + channels - 1] : 255)) >>> 0;
    numbers[i] = colour;
    if (i && colour === numbers[i - 1]) continue;
    uses.set(colour, (uses.get(colour) ?? 0) + 1);
    if (uses.size > 256) return null;
  }
  // See-through colours come first, since the list of transparencies may end after the last of them.
  const order = [...uses.keys()].sort((a, b) => (a & 255) - (b & 255) || (uses.get(b) as number) - (uses.get(a) as number) || a - b);
  const place = new Map(order.map((colour, index) => [colour, index]));
  const bits = order.length <= 2 ? 1 : order.length <= 4 ? 2 : order.length <= 16 ? 4 : 8;
  const line = lineOf({ width, depth: bits, type: PALETTE });
  const listed = new Uint8Array(line * height);
  for (let y = 0, i = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1, i += 1) listed[y * line + ((x * bits) >> 3)] |= (place.get(numbers[i]) as number) << (8 - bits - ((x * bits) & 7));
  }
  const clear = order.filter((colour) => (colour & 255) < 255);
  return {
    width,
    height,
    depth: bits,
    type: PALETTE,
    data: listed,
    palette: Uint8Array.from(order.flatMap((colour) => [colour >>> 24, (colour >>> 16) & 255, (colour >>> 8) & 255])),
    clear: clear.length ? Uint8Array.from(clear, (colour) => colour & 255) : undefined,
  };
}

/** Puts a filter in front of every row: none at all, or the one that leaves the smallest numbers, which packs best most of the time. */
function filter(samples: Samples, plain: boolean): Uint8Array {
  const { height, data } = samples;
  const line = lineOf(samples);
  const stride = strideOf(samples);
  const rows = new Uint8Array((line + 1) * height);
  const tries = Array.from({ length: 5 }, () => new Uint8Array(line));
  for (let y = 0; y < height; y += 1) {
    const at = y * line;
    const to = y * (line + 1);
    if (plain) {
      rows.set(data.subarray(at, at + line), to + 1);
      continue;
    }
    const sums = [0, 0, 0, 0, 0];
    for (let x = 0; x < line; x += 1) {
      const value = data[at + x];
      const left = x >= stride ? data[at + x - stride] : 0;
      const up = y ? data[at - line + x] : 0;
      const corner = y && x >= stride ? data[at - line + x - stride] : 0;
      for (let kind = 0; kind < 5; kind += 1) {
        const rest = (value - (kind === 0 ? 0 : kind === 1 ? left : kind === 2 ? up : kind === 3 ? (left + up) >> 1 : paeth(left, up, corner))) & 255;
        tries[kind][x] = rest;
        sums[kind] += rest < 128 ? rest : 256 - rest;
      }
    }
    const best = sums.indexOf(Math.min(...sums));
    rows[to] = best;
    rows.set(tries[best], to + 1);
  }
  return rows;
}

/** Written from the samples, so the old ones do not fit any more. The last two only advise old programs, and have a place of their own. */
const REPLACED = new Set(["IHDR", "PLTE", "tRNS", "IDAT", "IEND", "bKGD", "hIST"]);

function write(samples: Samples, packed: Uint8Array, others: readonly Chunk[], changed: boolean): Uint8Array<ArrayBuffer> {
  const header = new Uint8Array(13);
  const view = new DataView(header.buffer);
  view.setUint32(0, samples.width);
  view.setUint32(4, samples.height);
  header[8] = samples.depth;
  header[9] = samples.type;
  return join([
    SIGNATURE,
    pngChunk("IHDR", header),
    // How many bits of each sample count depends on the kind of samples.
    ...others.filter(({ type }) => !REPLACED.has(type) && !(changed && type === "sBIT")).map(({ type, data }) => pngChunk(type, data)),
    ...(samples.palette ? [pngChunk("PLTE", samples.palette)] : []),
    ...(samples.clear ? [pngChunk("tRNS", samples.clear)] : []),
    pngChunk("IDAT", packed),
    pngChunk("IEND", new Uint8Array(0)),
  ]);
}

/**
 * The same samples in fewer bytes, or null when the file cannot be unpacked here. What comes back can be larger than
 * the file that went in: whoever asks keeps the lighter one.
 */
export function repackPng(bytes: Uint8Array): Uint8Array<ArrayBuffer> | null {
  let samples: Samples | null;
  try {
    samples = readSamples(bytes);
  } catch {
    // Not packed as it should be.
    return null;
  }
  if (!samples) return null;
  const chunks = pngChunks(bytes);
  // One colour is marked as see-through, by a number that only fits the samples as they are.
  const keyed = samples.type !== PALETTE && samples.clear !== undefined;
  // A profile for colours does not go with grey.
  const short = keyed ? samples : withoutSpare(toEightBits(samples), !chunks.some(({ type }) => type === "iCCP"));
  const listed = keyed ? null : withPalette(short);
  let best: { samples: Samples; rows: Uint8Array; size: number } | null = null;
  for (const form of listed ? [listed, short] : [short]) {
    // The numbers of a list say nothing about brightness, so there is nothing to foresee.
    for (const plain of form.type === PALETTE || form.depth < 8 ? [true] : [false, true]) {
      const rows = filter(form, plain);
      const size = zlibSync(rows, { level: 6 }).length + (form.palette ? form.palette.length + 12 : 0) + (form.clear ? form.clear.length + 12 : 0);
      if (!best || size < best.size) best = { samples: form, rows, size };
    }
  }
  if (!best) return null;
  return write(best.samples, zlibSync(best.rows, { level: 9 }), chunks, best.samples.type !== samples.type || best.samples.depth !== samples.depth);
}
