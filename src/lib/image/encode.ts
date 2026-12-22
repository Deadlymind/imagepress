/** Turns a canvas into a file. */
import { type AnyCanvas, canvasToBlob, contextOf } from "./canvas";
import { OUTPUT_MIME } from "./formats";
import { splitStats } from "./quantize-fix";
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

/** Palette PNGs that kept every colour of the picture: nothing was reduced, so no colour count is shown for them. */
const complete = new WeakSet<Blob>();
export const keptEveryColour = (blob: Blob) => complete.has(blob);

async function encodePalette(canvas: AnyCanvas, colors: number): Promise<Blob> {
  const pixels = contextOf(canvas).getImageData(0, 0, canvas.width, canvas.height);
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
  const encoded = UPNG.encode([pixels.data.buffer], canvas.width, canvas.height, exact ? 0 : colors);
  const blob = new Blob([encoded], { type: "image/png" });
  if (exact) complete.add(blob);
  return blob;
}

/** `colors` asks for a PNG with a palette of that size; without it a PNG is lossless. */
export async function encode(canvas: AnyCanvas, format: OutputFormat, quality: number, colors: number | null = null): Promise<Blob> {
  if (format === "png") return colors ? encodePalette(canvas, colors) : canvasToBlob(canvas, "image/png");
  const mime = OUTPUT_MIME[format];
  const blob = await canvasToBlob(canvas, mime, quality / 100);
  if (blob.type !== mime) throw new Error(`This browser cannot write ${format.toUpperCase()} files.`);
  return blob;
}
