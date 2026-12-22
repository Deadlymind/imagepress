import { isAnimated } from "./animation";
import { candidates, pressBest } from "./best";
import { type AnyCanvas, canvasToBlob, contextOf, releaseCanvas, render } from "./canvas";
import { hasWideColours } from "./colours";
import { readBytes, readContents } from "./contents";
import { canReduceColours, encode, keptEveryColour } from "./encode";
import { isOpaqueFormat, OUTPUT_MIME, resolveOutputFormat } from "./formats";
import { Judge } from "./judge";
import { computePlan, isIdentityPlan, scalePlan } from "./plan";
import { scoreOf } from "./similarity";
import { pressByLook, pressByQuality, pressBySize, type Pressed, type Work } from "./squeeze";
import { withoutContents } from "./strip";
import type { EncodeSettings, EncoderSupport, OutputFormat, ProcessOutput, RenderPlan, SourceFormat, Trial, Variant } from "./types";
import { chooseWidths } from "./widths";

/** Decodes nothing and shows nothing: takes pixels, answers with finished files. Runs in a worker or on the page. */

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

/** Rows of pixels looked at in one go. A whole picture can take a hundred megabytes. */
const STRIP = 256;

/** Whether a picture has see-through places. Every pixel counts: rounded corners are only a few. */
function isTransparent(canvas: AnyCanvas): boolean {
  const context = contextOf(canvas);
  for (let y = 0; y < canvas.height; y += STRIP) {
    const { data } = context.getImageData(0, y, canvas.width, Math.min(STRIP, canvas.height - y));
    for (let i = 3; i < data.length; i += 4) if (data[i] < 250) return true;
  }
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

const isWritable = (format: SourceFormat): format is OutputFormat => format in OUTPUT_MIME;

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

  const basePlan = computePlan(srcWidth, srcHeight, settings.resize);
  const wide = await hasWideColours(input.original);
  const draw = (plan: RenderPlan, ground: string | null) => render(source, plan, rx, ry, ground, wide);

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

  const target = Math.max(1, settings.targetKB) * 1000;
  /** How far the progress is once the image itself is pressed. A set of widths takes about as long again. */
  const halfway = settings.widths.on ? 0.5 : 0.85;
  /** Presses the image in one format. `from` and `to` are the part of the progress this takes. */
  const pressAs = (format: OutputFormat, from: number, to: number, mayShrink = settings.targetAllowResize): Promise<Pressed> => {
    const ground = isOpaqueFormat(format) ? settings.background : null;
    let encodes = 0;
    const work: Work = {
      format,
      settings: { ...settings, targetAllowResize: mayShrink },
      plan: basePlan,
      draw: (plan) => draw(plan, ground),
      tick: async () => {
        encodes += 1;
        await step(from + (to - from) * Math.min(1, encodes * (settings.mode === "look" ? 0.17 : 0.09)));
      },
    };
    // An untouched image that is already below the wanted size in its own format is never shrunk:
    // when no re-encode fits, the "keep the original" rule below hands back the source file.
    const originalFits = input.sourceFormat === format && isIdentityPlan(basePlan, srcWidth, srcHeight) && input.original.size <= target;
    return settings.mode === "quality" ? pressByQuality(work) : settings.mode === "look" ? pressByLook(work, judgeOf) : pressBySize(work, originalFits);
  };
  const pressAll = () => {
    const plain = draw(basePlan, null);
    const formats = candidates(support, isTransparent(plain));
    releaseCanvas(plain);
    const part = (halfway - 0.2) / formats.length;
    return pressBest({
      formats,
      mode: settings.mode,
      plan: basePlan,
      press: (format, index, mayShrink) => pressAs(format, 0.2 + index * part, 0.2 + (index + 1) * part, settings.targetAllowResize && mayShrink),
      lossless: async (best) => {
        // What the other formats were made from is this very picture, unless it had to shrink.
        const canvas = best.plan === basePlan ? best.canvas : draw(basePlan, null);
        const { size } = await encode(canvas, "png", 100);
        if (canvas !== best.canvas) releaseCanvas(canvas);
        return size;
      },
      similarity: ({ canvas, blob }) => judgeOf(canvas).compare(blob),
      drop: ({ canvas }) => releaseCanvas(canvas),
    });
  };

  await step(0.12);
  const { sourceFormat: src } = input;
  const only = resolveOutputFormat(settings.format, src, support);
  const pressed: Pressed & { format: OutputFormat; tried: Trial[] } = settings.format === "best" ? await pressAll() : { ...(await pressAs(only, 0.2, halfway)), format: only, tried: [] };

  await step(halfway + 0.03);
  const { plan, canvas, format, tried } = pressed;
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
  const mayStay = src === format || settings.format === "best" || (settings.format === "original" && (src === "webp" || src === "avif"));
  const originalOk = settings.mode !== "target" || input.original.size <= target;
  const bytes = new Uint8Array(await input.original.arrayBuffer());
  const before = readBytes(bytes);
  const moves = isAnimated(bytes);
  if (mayStay && isWritable(src) && isIdentityPlan(plan, srcWidth, srcHeight) && originalOk) {
    // The picture stays as it is; camera, place and notes do not.
    const clean = new Blob([withoutContents(bytes) ?? bytes], { type: OUTPUT_MIME[src] });
    if (blob.size >= clean.size || moves) {
      outFormat = src;
      blob = clean;
      keptOriginal = true;
      quality = null;
      colors = null;
      score = 100;
    }
  }

  const widths: Variant[] = [];
  let fallback: Variant | null = null;
  // Of an animation that stays, still pictures in other widths would be something else.
  if (settings.widths.on && !(moves && keptOriginal)) {
    const list = chooseWidths(settings.widths.list, plan.outWidth);
    const part = (0.98 - halfway - 0.05) / (list.length + 1);
    let made = 0;
    const make = async (width: number, as: OutputFormat, strength: number, palette: number | null, first?: number): Promise<Variant> => {
      const from = halfway + 0.05 + part * made;
      made += 1;
      await step(from);
      const ground = isOpaqueFormat(as) ? settings.background : null;
      const small = scalePlan(plan, width / plan.outWidth);
      const size = { width: small.outWidth, height: small.outHeight, format: as };
      if (settings.mode === "look") {
        // Damage shows sooner in a small picture, so each one gets the quality that it needs.
        let encodes = 0;
        const tick = async () => {
          encodes += 1;
          await step(from + part * Math.min(0.9, encodes * 0.25));
        };
        const one = await pressByLook({ format: as, settings, plan: small, draw: (at) => draw(at, ground), tick, first }, judgeOf);
        releaseCanvas(one.canvas);
        return { ...size, blob: one.blob };
      }
      const surface = draw(small, ground);
      const file = await encode(surface, as, strength, palette && canReduceColours(small.outWidth, small.outHeight) ? palette : null);
      releaseCanvas(surface);
      return { ...size, blob: file };
    };
    for (const width of list) {
      // The full width is the image itself, pressed above.
      widths.push(width === plan.outWidth && outFormat === format ? { blob, width, height: plan.outHeight, format } : await make(width, format, pressed.quality ?? 100, pressed.colors, pressed.quality ?? undefined));
    }
    if (settings.widths.fallback && (format === "webp" || format === "avif")) {
      const transparent = isTransparent(canvas);
      const width = Math.min(plan.outWidth, settings.widths.shown);
      fallback = await make(width, transparent ? "png" : "jpeg", 80, transparent ? 256 : null);
    }
  }

  const { outWidth: width, outHeight: height } = plan;
  // Typed by hand, because the assignment happens inside a function.
  (judge as Judge | null)?.release();
  releaseCanvas(canvas);
  await step(0.99);

  const reached = pressed.goalMet !== false || keptOriginal;
  // Read again from the finished file: "removed" is only said about what is really gone.
  const after = await readContents(blob);
  return {
    blob,
    width,
    height,
    format: outFormat,
    quality,
    colors,
    missed: reached ? null : settings.mode === "target" ? "size" : "look",
    score,
    keptOriginal,
    animation: moves ? (keptOriginal ? "kept" : "lost") : null,
    tried,
    widths,
    fallback,
    before,
    after,
    thumb,
    srcWidth,
    srcHeight,
  };
}
