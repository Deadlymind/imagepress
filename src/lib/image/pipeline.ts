import { OUTPUT_MIME, isLossyFormat, isOpaqueFormat, resolveOutputFormat } from "./formats";
import { computePlan, isIdentityPlan, scalePlan } from "./plan";
import { splitStats } from "./quantize-fix";
import { withoutContents } from "./strip";
import type { EncodeSettings, EncoderSupport, OutputFormat, ProcessOutput, RenderPlan, SourceFormat } from "./types";

/**
 * The resize + encode pipeline. It only touches canvas APIs that exist both in a Web Worker
 * (OffscreenCanvas) and on the main thread (HTMLCanvasElement), so the same code runs in either.
 */

export type AnyCanvas = OffscreenCanvas | HTMLCanvasElement;
type Ctx2D = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;

export class CancelledError extends Error {
  constructor() {
    super("Cancelled");
    this.name = "CancelledError";
  }
}

/** Largest side most browsers accept for a canvas. */
const MAX_CANVAS_SIDE = 16384;
const MAX_CANVAS_AREA = 16384 * 16384;
/** Palette reduction is done in JavaScript and gets slow and memory hungry beyond this. */
const MAX_PALETTE_PIXELS = 16_000_000;
const THUMB_SIZE = 144;
/** Highest quality tried in target-size mode. Above this, files grow fast for no visible gain. */
const TARGET_MAX_QUALITY = 90;
const PALETTE_LEVELS = [256, 128, 64, 32];

export function createCanvas(width: number, height: number): AnyCanvas {
  if (typeof OffscreenCanvas !== "undefined") return new OffscreenCanvas(width, height);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function context(canvas: AnyCanvas): Ctx2D {
  const ctx = canvas.getContext("2d") as Ctx2D | null;
  if (!ctx) throw new Error("The browser could not create a drawing surface for this image.");
  return ctx;
}

export function canvasToBlob(canvas: AnyCanvas, type: string, quality?: number): Promise<Blob> {
  if ("convertToBlob" in canvas) return canvas.convertToBlob({ type, quality });
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("The browser could not encode this image."))), type, quality);
  });
}

function releaseCanvas(canvas: AnyCanvas) {
  canvas.width = 0;
  canvas.height = 0;
}

/** Maps the 1–100 quality slider to a PNG palette size. */
export function colorsForQuality(quality: number): number {
  const q = Math.min(100, Math.max(1, quality)) / 100;
  return Math.max(8, Math.min(256, Math.round(16 + Math.pow(q, 1.5) * 240)));
}

function normalizeHex(value: string): string {
  return /^#[0-9a-f]{6}$/i.test(value) ? value : "#ffffff";
}

/** Draws the source onto a new canvas according to the plan, halving in steps for clean downscaling. */
function render(source: CanvasImageSource, plan: RenderPlan, rx: number, ry: number, background: string | null): AnyCanvas {
  if (plan.outWidth > MAX_CANVAS_SIDE || plan.outHeight > MAX_CANVAS_SIDE || plan.outWidth * plan.outHeight > MAX_CANVAS_AREA) {
    throw new Error(`Output of ${plan.outWidth} × ${plan.outHeight} px is larger than the browser can draw.`);
  }
  const canvas = createCanvas(plan.outWidth, plan.outHeight);
  const ctx = context(canvas);
  if (background) {
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, plan.outWidth, plan.outHeight);
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";

  let current: CanvasImageSource = source;
  let temp: AnyCanvas | null = null;
  let cx = plan.sx * rx;
  let cy = plan.sy * ry;
  let cw = plan.sw * rx;
  let ch = plan.sh * ry;
  while (cw / 2 >= plan.dw && ch / 2 >= plan.dh) {
    const nw = Math.max(1, Math.round(cw / 2));
    const nh = Math.max(1, Math.round(ch / 2));
    const next = createCanvas(nw, nh);
    const nctx = context(next);
    nctx.imageSmoothingEnabled = true;
    nctx.imageSmoothingQuality = "high";
    nctx.drawImage(current, cx, cy, cw, ch, 0, 0, nw, nh);
    if (temp) releaseCanvas(temp);
    temp = next;
    current = next;
    cx = 0;
    cy = 0;
    cw = nw;
    ch = nh;
  }
  ctx.drawImage(current, cx, cy, cw, ch, plan.dx, plan.dy, plan.dw, plan.dh);
  if (temp) releaseCanvas(temp);
  return canvas;
}

/** Palette PNGs that kept every colour of the picture: nothing was reduced, so no colour count is shown for them. */
const keptEveryColour = new WeakSet<Blob>();

async function encodePalettePng(canvas: AnyCanvas, colors: number): Promise<Blob> {
  const pixels = context(canvas).getImageData(0, 0, canvas.width, canvas.height);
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
  for (let i = 0; i < rgba.length && seen.size < colors; i++) {
    if (rgba[i] !== last) seen.add((last = rgba[i]));
  }
  const exact = seen.size < colors;
  const encoded = UPNG.encode([pixels.data.buffer], canvas.width, canvas.height, exact ? 0 : colors);
  const blob = new Blob([encoded], { type: "image/png" });
  if (exact) keptEveryColour.add(blob);
  return blob;
}

async function encode(canvas: AnyCanvas, format: OutputFormat, quality: number, colors: number | null): Promise<Blob> {
  if (format === "png") {
    return colors ? encodePalettePng(canvas, colors) : canvasToBlob(canvas, "image/png");
  }
  const mime = OUTPUT_MIME[format];
  const blob = await canvasToBlob(canvas, mime, quality / 100);
  if (blob.type !== mime) throw new Error(`This browser cannot write ${format.toUpperCase()} files.`);
  return blob;
}

async function makeThumb(canvas: AnyCanvas): Promise<Blob | null> {
  try {
    const scale = Math.min(1, THUMB_SIZE / Math.max(canvas.width, canvas.height));
    const plan = computePlan(canvas.width, canvas.height, {
      mode: "percent",
      percent: scale * 100,
      maxWidth: null,
      maxHeight: null,
      width: 1,
      height: 1,
      fit: "contain",
      upscale: false,
    });
    const small = render(canvas, plan, 1, 1, null);
    // Falls back to PNG automatically where WebP encoding is unavailable.
    const blob = await canvasToBlob(small, "image/webp", 0.8);
    releaseCanvas(small);
    return blob;
  } catch {
    return null;
  }
}

export interface ProcessInput {
  /** Decoded pixels. */
  source: CanvasImageSource;
  /** Pixel size of `source`. */
  pixelWidth: number;
  pixelHeight: number;
  /** Size the image reports for itself, when `source` was rasterised at another scale (SVG). */
  logicalWidth?: number;
  logicalHeight?: number;
  sourceFormat: SourceFormat;
  /** The untouched input file. */
  original: Blob;
  settings: EncodeSettings;
  support: EncoderSupport;
}

export interface ProcessHooks {
  onProgress?: (progress: number) => void;
  /** Should throw `CancelledError` when the job was cancelled. */
  checkCancelled?: () => void;
  /** Awaited between steps so the main thread can paint when no worker is used. */
  breathe?: () => Promise<void>;
}

interface Encoded {
  blob: Blob;
  canvas: AnyCanvas;
  plan: RenderPlan;
  quality: number | null;
  colors: number | null;
  targetMet: boolean | null;
}

/** True for an animated WebP or an animated PNG. The browser decodes only their first frame, so re-encoding one loses the animation. */
async function isAnimated(file: Blob, format: SourceFormat): Promise<boolean> {
  if (format !== "webp" && format !== "png") return false;
  try {
    const b = new Uint8Array(await file.slice(0, 4096).arrayBuffer());
    if (format === "webp") {
      // An extended header (VP8X) with the animation flag set.
      return b.length > 20 && b[12] === 0x56 && b[13] === 0x50 && b[14] === 0x38 && b[15] === 0x58 && (b[20] & 0x02) !== 0;
    }
    // PNG: an acTL chunk before the first IDAT.
    // Read chunk by chunk: a large colour profile or text chunk can push acTL past the first 4 KB.
    let p = 8;
    while (p + 8 <= file.size) {
      const h = new Uint8Array(await file.slice(p, p + 8).arrayBuffer());
      const length = ((h[0] << 24) | (h[1] << 16) | (h[2] << 8) | h[3]) >>> 0;
      const type = String.fromCharCode(h[4], h[5], h[6], h[7]);
      if (type === "acTL") return true;
      if (type === "IDAT") return false;
      p += 12 + length;
    }
    return false;
  } catch {
    return false;
  }
}

export async function processImage(input: ProcessInput, hooks: ProcessHooks = {}): Promise<ProcessOutput> {
  const { settings, support, source } = input;
  const step = async (progress: number) => {
    hooks.checkCancelled?.();
    hooks.onProgress?.(progress);
    if (hooks.breathe) await hooks.breathe();
  };

  const srcW = Math.max(1, Math.round(input.logicalWidth ?? input.pixelWidth));
  const srcH = Math.max(1, Math.round(input.logicalHeight ?? input.pixelHeight));
  const rx = input.pixelWidth / srcW;
  const ry = input.pixelHeight / srcH;

  const format = resolveOutputFormat(settings.format, input.sourceFormat, support);
  const background = isOpaqueFormat(format) ? normalizeHex(settings.background) : null;
  const basePlan = computePlan(srcW, srcH, settings.resize);
  const draw = (plan: RenderPlan) => render(source, plan, rx, ry, background);
  // UPNG writes into a buffer of "raw size + 100 bytes" and silently cuts off the rest. A palette PNG of a
  // tiny image can be larger than that, so tiny images stay lossless (they are a few hundred bytes anyway).
  const canReduce = (plan: RenderPlan) => {
    const pixels = plan.outWidth * plan.outHeight;
    return pixels >= 1024 && pixels <= MAX_PALETTE_PIXELS;
  };

  await step(0.12);
  let canvas = draw(basePlan);
  await step(0.3);

  let result: Encoded;

  if (settings.mode === "quality") {
    const quality = Math.min(100, Math.max(1, Math.round(settings.quality)));
    if (format === "png") {
      const colors = settings.pngReduceColors && quality < 100 && canReduce(basePlan) ? colorsForQuality(quality) : null;
      const blob = await encode(canvas, format, quality, colors);
      result = { blob, canvas, plan: basePlan, quality: null, colors, targetMet: null };
    } else {
      const blob = await encode(canvas, format, quality, null);
      result = { blob, canvas, plan: basePlan, quality, colors: null, targetMet: null };
    }
  } else {
    const target = Math.max(1, settings.targetKB) * 1024;
    const allowResize = settings.targetAllowResize;
    const minQuality = allowResize ? 35 : 5;
    // An untouched image that is already under the target in its own format is never shrunk:
    // when no re-encode fits, the "keep original" rule below hands back the source file.
    const originalFits = input.sourceFormat === format && isIdentityPlan(basePlan, srcW, srcH) && input.original.size <= target;
    const maxRounds = allowResize && !originalFits ? 6 : 1;
    let plan = basePlan;
    let factor = 1;
    let encodes = 0;
    const tick = async () => {
      encodes += 1;
      await step(Math.min(0.92, 0.3 + encodes * 0.065));
    };
    const shrink = (size: number) => {
      factor *= Math.min(0.9, Math.max(0.25, Math.sqrt(target / size) * 0.95));
      plan = scalePlan(basePlan, factor);
      releaseCanvas(canvas);
      canvas = draw(plan);
    };

    let found: Encoded | null = null;
    for (let round = 0; round < maxRounds && !found; round++) {
      const lastRound = round === maxRounds - 1 || (plan.outWidth <= 16 && plan.outHeight <= 16);

      if (isLossyFormat(format)) {
        const high = await encode(canvas, format, TARGET_MAX_QUALITY, null);
        await tick();
        if (high.size <= target) {
          found = { blob: high, canvas, plan, quality: TARGET_MAX_QUALITY, colors: null, targetMet: true };
          break;
        }
        const low = await encode(canvas, format, minQuality, null);
        await tick();
        if (low.size > target) {
          if (lastRound) found = { blob: low, canvas, plan, quality: minQuality, colors: null, targetMet: false };
          else shrink(low.size);
          continue;
        }
        let best = low;
        let bestQuality = minQuality;
        let lo = minQuality;
        let hi = TARGET_MAX_QUALITY;
        while (hi - lo > 1) {
          const mid = Math.round((lo + hi) / 2);
          const blob = await encode(canvas, format, mid, null);
          await tick();
          if (blob.size <= target) {
            best = blob;
            bestQuality = mid;
            lo = mid;
          } else {
            hi = mid;
          }
        }
        found = { blob: best, canvas, plan, quality: bestQuality, colors: null, targetMet: true };
      } else {
        const lossless = await encode(canvas, format, 100, null);
        await tick();
        if (lossless.size <= target) {
          found = { blob: lossless, canvas, plan, quality: null, colors: null, targetMet: true };
          break;
        }
        let smallest: { blob: Blob; colors: number | null } = { blob: lossless, colors: null };
        let fit: { blob: Blob; colors: number } | null = null;
        if (settings.pngReduceColors && canReduce(plan)) {
          // Walk the palette sizes from most to fewest colours and stop at the first that fits.
          for (const colors of PALETTE_LEVELS) {
            const blob = await encode(canvas, format, 100, colors);
            await tick();
            if (blob.size < smallest.blob.size) smallest = { blob, colors };
            if (blob.size <= target) {
              fit = { blob, colors };
              break;
            }
          }
        }
        if (fit) {
          found = { blob: fit.blob, canvas, plan, quality: null, colors: fit.colors, targetMet: true };
        } else if (lastRound) {
          found = { blob: smallest.blob, canvas, plan, quality: null, colors: smallest.colors, targetMet: false };
        } else {
          shrink(smallest.blob.size);
        }
      }
    }
    // The loop always assigns on its last round; this keeps the type checker satisfied.
    result = found ?? { blob: await encode(canvas, format, minQuality, null), canvas, plan, quality: minQuality, colors: null, targetMet: false };
  }

  await step(0.94);
  const thumb = await makeThumb(result.canvas);
  const { plan } = result;
  let { blob } = result;
  let { quality, colors } = result;
  // "188 colours" on a picture that had 3 and kept them all said something that did not happen.
  if (colors !== null && keptEveryColour.has(blob)) colors = null;
  let keptOriginal = false;
  let outFormat: OutputFormat = format;

  // Never hand back a bigger file when nothing about the image was meant to change.
  // With "Original", a WebP or AVIF this browser cannot write is converted; if that does not make it smaller,
  // the original file is the better answer. An animation is kept as it is, since re-encoding leaves one still frame.
  const src = input.sourceFormat;
  const keepable: OutputFormat | null =
    src === format ? format : settings.format === "original" && (src === "webp" || src === "avif") ? src : null;
  const targetOk = settings.mode !== "target" || input.original.size <= Math.max(1, settings.targetKB) * 1024;
  if (
    keepable &&
    isIdentityPlan(plan, srcW, srcH) &&
    targetOk &&
    (blob.size >= input.original.size || (src === format && (await isAnimated(input.original, src))))
  ) {
    outFormat = keepable;
    // Not a pixel is touched. What a camera or a program wrote beside the picture, such as the place, goes all the same.
    const bytes = new Uint8Array(await input.original.arrayBuffer());
    blob = new Blob([withoutContents(bytes) ?? bytes], { type: OUTPUT_MIME[keepable] });
    keptOriginal = true;
    quality = null;
    colors = null;
  }

  const width = plan.outWidth;
  const height = plan.outHeight;
  releaseCanvas(result.canvas);
  hooks.checkCancelled?.();
  hooks.onProgress?.(1);

  return {
    blob,
    width,
    height,
    format: outFormat,
    quality,
    colors,
    targetMet: result.targetMet === null ? null : result.targetMet || (keptOriginal && targetOk),
    keptOriginal,
    thumb,
    srcWidth: srcW,
    srcHeight: srcH,
  };
}
