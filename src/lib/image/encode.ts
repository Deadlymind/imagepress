/** Turns a canvas into a file. */
import { type AnyCanvas, canvasToBlob, contextOf, createCanvas } from "./canvas";
import { isWide } from "./colours";
import { join, pngChunks, webpChunks } from "./containers";
import { OUTPUT_MIME } from "./formats";
import { splitStats } from "./quantize-fix";
import { withoutProfile } from "./strip";
import type { OutputFormat } from "./types";

/** Palette reduction is done in JavaScript and gets slow and memory hungry beyond this. */
const MAX_PALETTE_PIXELS = 16_000_000;

/** Maps the 1–100 quality slider to a PNG palette size. */
export function colorsForQuality(quality: number): number {
  const q = Math.min(100, Math.max(1, quality)) / 100;
  return Math.max(8, Math.min(256, Math.round(16 + q ** 1.5 * 240)));
}

/**
 * UPNG writes into a buffer of "raw size + 100 bytes" and silently cuts off the rest. A palette PNG of a
 * tiny image can be larger than that, so tiny images stay lossless (they are a few hundred bytes anyway).
 */
export function canReduceColours(width: number, height: number): boolean {
  const pixels = width * height;
  return pixels >= 1024 && pixels <= MAX_PALETTE_PIXELS;
}

/** Files that hold the pixels they were made from without any loss: neither a quality nor a number of colours says anything about them. */
const flawless = new WeakSet<Blob>();
export const isLossless = (blob: Blob) => flawless.has(blob);
export function markLossless(blob: Blob): Blob {
  flawless.add(blob);
  return blob;
}

/** The chunks of a PNG that say which colours its numbers stand for. */
const COLOUR_CHUNKS = new Set(["cICP", "iCCP", "cHRM", "gAMA", "sRGB"]);
let wideName: Promise<Uint8Array<ArrayBuffer>> | undefined;

/** How this browser names wide colours in a PNG, taken from one that it writes itself. */
async function readWideName(): Promise<Uint8Array<ArrayBuffer>> {
  const dot = createCanvas(1, 1);
  contextOf(dot, { wide: true });
  const bytes = new Uint8Array(await (await canvasToBlob(dot, "image/png")).arrayBuffer());
  return join(pngChunks(bytes).flatMap(({ type, start, end }) => (COLOUR_CHUNKS.has(type) ? [bytes.subarray(start, end)] : [])));
}

/** Where the header of a PNG ends: 8 bytes of signature and the IHDR chunk. */
const PNG_HEADER = 33;

async function encodePalette(canvas: AnyCanvas, colors: number): Promise<Blob> {
  const { width, height } = canvas;
  const context = contextOf(canvas);
  let pixels = context.getImageData(0, 0, width, height);
  let name: Uint8Array<ArrayBuffer> | null = null;
  if (pixels.colorSpace === "display-p3") {
    wideName ??= readWideName();
    name = await wideName;
    // Without their name, wide colours would be shown as paler ones.
    if (!name.length) pixels = context.getImageData(0, 0, width, height, { colorSpace: "srgb" });
  }
  const { default: UPNG } = await import("upng-js");
  // UPNG 2.1.0 blended colours whose channels add up to the same number (pure red and pure blue became
  // purple, shaded red/green/blue stripes grey). The step at fault is replaced by a corrected copy.
  if (UPNG.quantize && typeof UPNG.quantize.estats === "function" && UPNG.quantize.estats !== splitStats) {
    UPNG.quantize.estats = splitStats;
  }
  // An image that already has fewer colours than the palette needs no reduction: 0 keeps every colour,
  // and UPNG still writes a palette PNG.
  const rgba = new Uint32Array(pixels.data.buffer);
  const seen = new Set<number>();
  let last = -1;
  for (let i = 0; i < rgba.length && seen.size < colors; i += 1) {
    if (rgba[i] !== last) {
      last = rgba[i];
      seen.add(last);
    }
  }
  const exact = seen.size < colors;
  const encoded = new Uint8Array(UPNG.encode([pixels.data.buffer], width, height, exact ? 0 : colors));
  const blob = new Blob(name ? [encoded.subarray(0, PNG_HEADER), name, encoded.subarray(PNG_HEADER)] : [encoded], { type: "image/png" });
  return exact ? markLossless(blob) : blob;
}

/** Whether a WebP file holds its pictures in the lossless form. */
const isWhole = (bytes: Uint8Array) => webpChunks(bytes).some(({ type }) => type === "VP8L");

export interface EncodeWish {
  /** Asks for a PNG with a palette of that size; without it a PNG is lossless. */
  colors?: number | null;
  /** The original names its colours, so the new file does too, even if they are the usual ones. */
  tagged?: boolean;
}

/** Chrome writes a WebP of quality 100 without any loss. Other browsers do not, and `isLossless` tells. */
export async function encode(canvas: AnyCanvas, format: OutputFormat, quality: number, { colors = null, tagged = false }: EncodeWish = {}): Promise<Blob> {
  if (format === "png") return colors ? encodePalette(canvas, colors) : markLossless(await canvasToBlob(canvas, "image/png"));
  const mime = OUTPUT_MIME[format];
  const blob = await canvasToBlob(canvas, mime, quality / 100);
  // Browsers answer with a PNG when they cannot write a format.
  if (blob.type !== mime) throw new Error("The browser could not encode this image.");
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const short = tagged || isWide(bytes) ? null : withoutProfile(bytes);
  const file = short ? new Blob([short], { type: mime }) : blob;
  return format === "webp" && isWhole(bytes) ? markLossless(file) : file;
}
