import { canvasToBlob, createCanvas } from "./pipeline";
import type { EncoderSupport } from "./types";

async function canEncode(mime: string): Promise<boolean> {
  try {
    const canvas = createCanvas(4, 4);
    const ctx = canvas.getContext("2d") as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
    if (!ctx) return false;
    ctx.fillStyle = "#e11d48";
    ctx.fillRect(0, 0, 4, 4);
    // Browsers silently fall back to PNG for formats they cannot write.
    const blob = await canvasToBlob(canvas, mime, 0.8);
    return blob.type === mime;
  } catch {
    return false;
  }
}

let cached: Promise<EncoderSupport> | null = null;

/** Detects which optional formats this browser can encode. JPEG and PNG are always available. */
export function detectEncoderSupport(): Promise<EncoderSupport> {
  cached ??= Promise.all([canEncode("image/webp"), canEncode("image/avif")]).then(([webp, avif]) => ({ webp, avif }));
  return cached;
}

/** Workers are used only when they can decode and draw images themselves. */
export function canUseWorkers(): boolean {
  try {
    if (typeof Worker === "undefined" || typeof OffscreenCanvas === "undefined" || typeof createImageBitmap !== "function") return false;
    return new OffscreenCanvas(1, 1).getContext("2d") !== null;
  } catch {
    return false;
  }
}
