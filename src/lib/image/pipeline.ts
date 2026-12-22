import { type AnyCanvas, canvasToBlob, contextOf, createCanvas, releaseCanvas, render } from "./canvas";
import { readBytes, readContents } from "./contents";
import { canReduceColours, encode, keptEveryColour } from "./encode";
import { isOpaqueFormat, OUTPUT_MIME, resolveOutputFormat } from "./formats";
import { Judge } from "./judge";
import { computePlan, isIdentityPlan, scalePlan } from "./plan";
import { scoreOf } from "./similarity";
import { pressByLook, pressByQuality, pressBySize, type Work } from "./squeeze";
import { withoutContents } from "./strip";
import type { EncodeSettings, EncoderSupport, OutputFormat, ProcessOutput, RenderPlan, SourceFormat, Variant } from "./types";
import { chooseWidths } from "./widths";

/** Decodes nothing and shows nothing: takes pixels, answers with finished files. Runs in a worker or on the page. */

export class CancelledError extends Error {
  constructor() {
    super("Cancelled");
    this.name = "CancelledError";
  }
}

const THUMB_SIZE = 240;

const whole = (width: number, height: number): RenderPlan => ({ outWidth: width, outHeight: height, sx: 0, sy: 0, sw: width, sh: height, dx: 0, dy: 0, dw: width, dh: height });

async function makeThumb(canvas: AnyCanvas): Promise<Blob | null> {
  try {
    const plan = whole(canvas.width, canvas.height);
    const small = render(canvas, scalePlan(plan, THUMB_SIZE / Math.max(canvas.width, canvas.height)), 1, 1, null);
    // Falls back to PNG by itself where WebP encoding is unavailable.
    const blob = await canvasToBlob(small, "image/webp", 0.8);
    releaseCanvas(small);
    return blob;
  } catch {
    return null;
  }
}

/** Whether a picture has see-through places, judged at a small size. */
function isTransparent(canvas: AnyCanvas): boolean {
  const scale = Math.min(1, 200 / Math.max(canvas.width, canvas.height));
  const width = Math.max(1, Math.round(canvas.width * scale));
  const height = Math.max(1, Math.round(canvas.height * scale));
  const small = createCanvas(width, height);
  const context = contextOf(small, true);
  context.drawImage(canvas, 0, 0, width, height);
  const { data } = context.getImageData(0, 0, width, height);
  releaseCanvas(small);
  for (let i = 3; i < data.length; i += 4) if (data[i] < 250) return true;
  return false;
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

/** True for an animated WebP or an animated PNG. The browser decodes only their first frame, so re-encoding one loses the animation. */
async function isAnimated(file: Blob, format: SourceFormat): Promise<boolean> {
  if (format !== "webp" && format !== "png") return false;
  try {
    const b = new Uint8Array(await file.slice(0, 64).arrayBuffer());
    if (format === "webp") {
      // An extended header (VP8X) with the animation flag set.
      return b.length > 20 && b[12] === 0x56 && b[13] === 0x50 && b[14] === 0x38 && b[15] === 0x58 && (b[20] & 0x02) !== 0;
    }
    // PNG: an acTL chunk before the first IDAT.
    // Read chunk by chunk: a large colour profile or text chunk can push acTL far back.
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

  const srcWidth = Math.max(1, Math.round(input.logicalWidth ?? input.pixelWidth));
  const srcHeight = Math.max(1, Math.round(input.logicalHeight ?? input.pixelHeight));
  const rx = input.pixelWidth / srcWidth;
  const ry = input.pixelHeight / srcHeight;

  const format = resolveOutputFormat(settings.format, input.sourceFormat, support);
  const background = isOpaqueFormat(format) ? settings.background : null;
  const basePlan = computePlan(srcWidth, srcHeight, settings.resize);
  const draw = (plan: RenderPlan, ground = background) => render(source, plan, rx, ry, ground);

  // The reference picture is measured once and used for every attempt.
  let judge: Judge | null = null;
  let judged: AnyCanvas | null = null;
  const judgeOf = (canvas: AnyCanvas): Judge => {
    if (!judge || judged !== canvas) {
      judge?.release();
      judge = new Judge(canvas);
      judged = canvas;
    }
    return judge;
  };

  await step(0.12);
  let encodes = 0;
  const work: Work = {
    format,
    settings,
    plan: basePlan,
    draw: (plan) => draw(plan),
    tick: async () => {
      encodes += 1;
      await step(Math.min(0.85, 0.2 + encodes * (settings.mode === "look" ? 0.11 : 0.06)));
    },
  };

  const target = Math.max(1, settings.targetKB) * 1000;
  // An untouched image that is already below the wanted size in its own format is never shrunk:
  // when no re-encode fits, the "keep the original" rule below hands back the source file.
  const originalFits = input.sourceFormat === format && isIdentityPlan(basePlan, srcWidth, srcHeight) && input.original.size <= target;
  const pressed = settings.mode === "quality" ? await pressByQuality(work) : settings.mode === "look" ? await pressByLook(work, judgeOf) : await pressBySize(work, originalFits);

  await step(0.88);
  const { plan, canvas } = pressed;
  let { blob, quality, colors } = pressed;
  // "188 colours" on a picture that had 3 and kept them all said something that did not happen.
  if (colors !== null && keptEveryColour(blob)) colors = null;
  const lossless = format === "png" && colors === null;
  const similarity = lossless ? 1 : await judgeOf(canvas).compare(blob);
  let score = similarity === null ? null : scoreOf(similarity);
  let keptOriginal = false;
  let outFormat: OutputFormat = format;
  const thumb = await makeThumb(canvas);

  // Never hand back a bigger file when nothing about the image was meant to change.
  // With "Original", a WebP or AVIF this browser cannot write is converted; if that does not make it smaller,
  // the original file is the better answer. An animation is kept as it is, since re-encoding leaves one still frame.
  const src = input.sourceFormat;
  const keepable: OutputFormat | null = src === format ? format : settings.format === "original" && (src === "webp" || src === "avif") ? src : null;
  const originalOk = settings.mode !== "target" || input.original.size <= target;
  const bytes = new Uint8Array(await input.original.arrayBuffer());
  const before = readBytes(bytes);
  if (keepable && isIdentityPlan(plan, srcWidth, srcHeight) && originalOk) {
    // The picture stays as it is; camera, place and notes do not.
    const clean = new Blob([withoutContents(bytes) ?? bytes], { type: OUTPUT_MIME[keepable] });
    if (blob.size >= clean.size || (src === format && (await isAnimated(input.original, src)))) {
      outFormat = keepable;
      blob = clean;
      keptOriginal = true;
      quality = null;
      colors = null;
      score = 100;
    }
  }

  const widths: Variant[] = [];
  let fallback: Variant | null = null;
  if (settings.widths.on) {
    const list = chooseWidths(settings.widths.list, plan.outWidth);
    const make = async (width: number, as: OutputFormat, ground: string | null, strength: number, palette: number | null): Promise<Variant> => {
      const small = scalePlan(plan, width / plan.outWidth);
      const surface = draw(small, ground);
      const file = await encode(surface, as, strength, palette && canReduceColours(small.outWidth, small.outHeight) ? palette : null);
      releaseCanvas(surface);
      return { blob: file, width: small.outWidth, height: small.outHeight, format: as };
    };
    for (const [index, width] of list.entries()) {
      await step(0.9 + (0.08 * index) / list.length);
      // The full width is the image itself, pressed above.
      widths.push(width === plan.outWidth && outFormat === format ? { blob, width, height: plan.outHeight, format } : await make(width, format, background, pressed.quality ?? 100, pressed.colors));
    }
    if (settings.widths.fallback && (format === "webp" || format === "avif")) {
      const transparent = isTransparent(canvas);
      const width = Math.min(plan.outWidth, settings.widths.shown);
      fallback = await make(width, transparent ? "png" : "jpeg", transparent ? null : settings.background, 80, transparent ? 256 : null);
    }
  }

  const { outWidth: width, outHeight: height } = plan;
  // Typed by hand, because the assignment happens inside a function.
  (judge as Judge | null)?.release();
  releaseCanvas(canvas);
  await step(0.99);

  const goalMet = pressed.goalMet === null ? null : pressed.goalMet || (keptOriginal && originalOk);
  // Read again from the finished file: "removed" is only said about what is really gone.
  const after = await readContents(blob);
  return { blob, width, height, format: outFormat, quality, colors, goalMet, score, keptOriginal, widths, fallback, before, after, thumb, srcWidth, srcHeight };
}
