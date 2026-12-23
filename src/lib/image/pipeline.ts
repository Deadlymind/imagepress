import { isAnimated } from "./animation";
import { candidates, pressBest } from "./best";
import { type AnyCanvas, canvasToBlob, contextOf, releaseCanvas, render } from "./canvas";
import { isUsual, isWide, profileOf } from "./colours";
import { readBytes, readContents } from "./contents";
import { encode, isLossless } from "./encode";
import { flawlessPng, flawlessWebp } from "./flawless";
import { isOpaqueFormat, OUTPUT_MIME, resolveOutputFormat } from "./formats";
import { Judge } from "./judge";
import { openFilm, pressFilm } from "./moving";
import { computePlan, isIdentityPlan, scalePlan } from "./plan";
import { scoreOf } from "./similarity";
import { sniff } from "./sniff";
import { pressByLook, pressByQuality, pressBySize, type Pressed, type Work } from "./squeeze";
import { withoutContents } from "./strip";
import type { EncodeSettings, EncoderSupport, FileFormat, OutputFormat, ProcessOutput, RenderPlan, SourceFormat, Trial, Variant } from "./types";
import { chooseWidths } from "./widths";

/** Decodes nothing and shows nothing: takes pixels, answers with finished files. Runs in a worker or on the page. */

const THUMB_SIZE = 240;

const whole = (width: number, height: number): RenderPlan => ({ outWidth: width, outHeight: height, sx: 0, sy: 0, sw: width, sh: height, dx: 0, dy: 0, dw: width, dh: height });

async function makeThumb(source: CanvasImageSource, width: number, height: number): Promise<Blob | null> {
  try {
    const small = render(source, scalePlan(whole(width, height), THUMB_SIZE / Math.max(width, height)), 1, 1, null);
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

/** Whether some pixel lets the ground through, as `test` sees it. Every pixel counts: rounded corners are only a few. */
function someAlpha(canvas: AnyCanvas, test: (alpha: number) => boolean): boolean {
  const context = contextOf(canvas);
  for (let y = 0; y < canvas.height; y += STRIP) {
    const { data } = context.getImageData(0, y, canvas.width, Math.min(STRIP, canvas.height - y));
    for (let i = 3; i < data.length; i += 4) if (test(data[i])) return true;
  }
  return false;
}
const isTransparent = (canvas: AnyCanvas) => someAlpha(canvas, (alpha) => alpha < 250);
/** A canvas multiplies colours with their transparency, so where a pixel is half see-through its colour comes back rounded. */
const isVeiled = (canvas: AnyCanvas) => someAlpha(canvas, (alpha) => alpha > 0 && alpha < 255);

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
  /** Gets a small copy of the original, long before the result. */
  onThumb?: (thumb: Blob) => void;
  /** Should throw `CancelledError` when the job was cancelled. */
  checkCancelled?: () => void;
  /** Awaited between steps so the main thread can paint when no worker is used. */
  breathe?: () => Promise<void>;
}

/** What came off the press, or the original that stays. */
interface Outcome extends Pressed {
  format: FileFormat;
  kept: ProcessOutput["kept"];
  animation: ProcessOutput["animation"];
  tried: Trial[];
}

/** What has to come off at least when a picture loses something for it. */
const LEAST_GAIN = 0.98;

/** Formats that can be handed back as they came in. A BMP is never the lightest, and an SVG is no picture of pixels. */
const canStay = (format: SourceFormat): format is FileFormat => format in OUTPUT_MIME;

export async function processImage(input: ProcessInput, hooks: ProcessHooks = {}): Promise<ProcessOutput> {
  const { settings, support, source, sourceFormat: src } = input;
  let reached = 0;
  const step = async (progress: number) => {
    hooks.checkCancelled?.();
    reached = Math.max(reached, progress);
    hooks.onProgress?.(reached);
    if (hooks.breathe) await hooks.breathe();
  };

  const srcWidth = Math.max(1, Math.round(input.logicalWidth ?? input.pixelWidth));
  const srcHeight = Math.max(1, Math.round(input.logicalHeight ?? input.pixelHeight));
  const rx = input.pixelWidth / srcWidth;
  const ry = input.pixelHeight / srcHeight;

  const early = hooks.onThumb && (await makeThumb(source, input.pixelWidth, input.pixelHeight));
  if (early) hooks.onThumb?.(early);

  const basePlan = computePlan(srcWidth, srcHeight, settings.resize);
  const same = isIdentityPlan(basePlan, srcWidth, srcHeight);
  const { resize } = settings;
  const tooSmall = resize.mode === "exact" && !resize.upscale && (basePlan.outWidth < resize.width || basePlan.outHeight < resize.height);
  const bytes = new Uint8Array(await input.original.arrayBuffer());
  const before = readBytes(bytes);
  const moves = isAnimated(bytes);
  const wide = isWide(bytes);
  const wish = { tagged: profileOf(bytes) !== null };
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

  const only = resolveOutputFormat(settings.format, src, support);
  /** The picture stays as it is; camera, place and notes do not. */
  const clean = canStay(src) && sniff(bytes.subarray(0, 64)) === src ? new Blob([withoutContents(bytes) ?? bytes], { type: OUTPUT_MIME[src] }) : null;
  const ownPng = same && src === "png" && !moves ? clean : null;
  /** Files made from the original itself and not from what a canvas made of it. */
  const faithful = new WeakSet<Blob>();
  // Whoever asked for another format gets it. With "Original", a format this browser cannot write is converted,
  // but only if that makes the file lighter.
  const mayStay = clean !== null && same && (settings.format === "original" || settings.format === "best" || settings.format === src || only === src);
  const target = Math.max(1, settings.targetKB) * 1000;
  const fits = settings.mode !== "target" || (clean !== null && clean.size <= target);

  const keep = (kept: NonNullable<ProcessOutput["kept"]>, canvas: AnyCanvas, tried: Trial[] = []): Outcome => ({
    blob: clean as Blob, canvas, plan: basePlan, quality: null, colors: null, goalMet: fits, format: src as FileFormat, kept, animation: moves ? "moves" : null, tried,
  });

  /** Every time a picture is pressed it loses a little, so a hair of weight is no reason to do it. */
  const isWorth = (blob: Blob) => clean === null || blob.size < clean.size * (isLossless(blob) ? 1 : LEAST_GAIN);

  /** How far the progress is once the image itself is pressed. A set of widths takes about as long again. */
  const halfway = settings.widths.on ? 0.5 : 0.85;
  /** What pressing in one format takes. `from` and `to` are the part of the progress it has. */
  const workFor = (format: OutputFormat, from: number, to: number, plan = basePlan): Work => {
    const ground = isOpaqueFormat(format) ? settings.background : null;
    let encodes = 0;
    return {
      format,
      settings,
      plan,
      before: input.original.size,
      draw: (at) => draw(at, ground),
      encode: (canvas, _, quality, colors) => encode(canvas, format, quality, { ...wish, colors }),
      lossless: async (canvas, at, than) => {
        if (format === "webp") return flawlessWebp(canvas, than, wish);
        if (format !== "png") return null;
        const own = at === basePlan ? ownPng : null;
        const blob = await flawlessPng(canvas, than, own);
        if (own) faithful.add(blob);
        return blob;
      },
      tick: async () => {
        encodes += 1;
        await step(from + (to - from) * Math.min(1, encodes * (settings.mode === "look" ? 0.17 : 0.09)));
      },
    };
  };
  const press = (work: Work): Promise<Pressed> => (settings.mode === "quality" ? pressByQuality(work) : settings.mode === "look" ? pressByLook(work, judgeOf) : pressBySize(work));
  const alike = async ({ canvas, blob, colors }: Pressed) => (isLossless(blob) ? 1 : judgeOf(canvas).compare(blob, colors !== null));

  const pressAll = () => {
    const plain = draw(basePlan, null);
    const formats = candidates(support, isTransparent(plain));
    releaseCanvas(plain);
    const part = (halfway - 0.2) / formats.length;
    return pressBest({
      formats,
      mode: settings.mode,
      plan: basePlan,
      press: (format, index, mayShrink) => press({ ...workFor(format, 0.2 + index * part, 0.2 + (index + 1) * part), settings: { ...settings, targetAllowResize: settings.targetAllowResize && mayShrink } }),
      lossless: async (best) => {
        // What the other formats were made from is this very picture, unless it had to shrink.
        const canvas = best.plan === basePlan ? best.canvas : draw(basePlan, null);
        const { size } = ownPng ?? (await encode(canvas, "png", 100));
        if (canvas !== best.canvas) releaseCanvas(canvas);
        return size;
      },
      similarity: alike,
      drop: ({ canvas }) => releaseCanvas(canvas),
    });
  };

  const pressStill = async (): Promise<Outcome> => {
    // Under the wanted size already: nothing is gained by pressing, and something would be lost.
    if (mayStay && settings.mode === "target" && fits) return keep("fits", draw(basePlan, null));
    const pressed = settings.format === "best" ? await pressAll() : { ...(await press(workFor(only, 0.2, halfway))), format: only, tried: [] };
    // Never hand back a heavier file when nothing about the picture was meant to change.
    if (mayStay && fits && !isWorth(pressed.blob)) return keep("lightest", pressed.canvas, pressed.tried);
    return { ...pressed, kept: null, animation: moves ? "lost" : null };
  };

  /** Null when the picture can only stand still: that was asked for, or this browser cannot press it as a moving one. */
  const pressMoving = async (): Promise<Outcome | null> => {
    const still = () => draw(basePlan, null);
    if (mayStay && settings.mode === "target" && fits) return keep("fits", still());
    // Of the formats that move only WebP can be written. Whoever asks for the one it has gets it as it came, over the wanted size too.
    if (mayStay && src !== "webp" && (settings.format === src || (settings.format === "original" && fits))) return keep("moves", still());
    if (!mayStay && (settings.format === "jpeg" || settings.format === "png")) return null;
    const film = support.webp && canStay(src) ? await openFilm(bytes, OUTPUT_MIME[src]) : null;
    // Rather a file that was not pressed than one that stands still.
    if (!film) return same && clean ? keep("moves", still()) : null;
    // The first frames are often empty, so the one in the middle speaks for the others.
    const { picture } = await film.show(film.frames >> 1);
    const frame = render(picture, whole(picture.displayWidth, picture.displayHeight), 1, 1, null);
    picture.close();
    try {
      let encodes = 0;
      const usual = workFor("webp", 0.2, 0.2);
      const show = (at: RenderPlan) => render(frame, at, 1, 1, null);
      const work: Work = {
        ...usual,
        draw: show,
        encode: (_, at, quality) => {
          const from = Math.min(0.7, 0.2 + encodes * 0.12);
          encodes += 1;
          return pressFilm(film, (one) => render(one, at, 1, 1, null), quality, (canvas, strength) => encode(canvas, "webp", strength, wish), (done) => step(from + done * 0.12));
        },
        lossless: async () => null,
        tick: async () => undefined,
      };
      let pressed: Pressed;
      if (settings.mode === "look") {
        const { quality, canvas, goalMet } = await pressByLook({ ...usual, draw: show }, judgeOf);
        pressed = { blob: await work.encode(canvas, basePlan, quality ?? 100, null), canvas, plan: basePlan, quality, colors: null, goalMet };
      } else pressed = await press(work);
      if (isLossless(pressed.blob)) pressed = { ...pressed, quality: null };
      if (mayStay && fits && !isWorth(pressed.blob)) return keep("lightest", pressed.canvas);
      return { ...pressed, format: "webp", kept: null, animation: "moves", tried: [] };
    } finally {
      releaseCanvas(frame);
      film.close();
    }
  };

  await step(0.12);
  const outcome = (moves ? await pressMoving() : null) ?? (await pressStill());
  await step(halfway + 0.03);
  const { blob, plan, canvas, format, quality, colors, kept, animation, tried, goalMet } = outcome;
  const lossless = kept !== null || isLossless(blob);
  // Of an animation, the frame in the middle is looked at.
  const seen = animation === "moves" && !lossless ? await encode(canvas, "webp", quality ?? 100, wish) : blob;
  const similarity = lossless ? 1 : await alike({ ...outcome, blob: seen });
  const exact = kept !== null || (lossless && same && plan === basePlan && (faithful.has(blob) || (src !== "svg" && isUsual(bytes) && !isVeiled(canvas))));
  const thumb = await makeThumb(canvas, canvas.width, canvas.height);

  const widths: Variant[] = [];
  let fallback: Variant | null = null;
  // Of an animation, still pictures in other widths would be something else.
  if (settings.widths.on && animation !== "moves") {
    // A picture that stays as it is may have a format that cannot be written.
    const as: OutputFormat = format === src && kept !== null ? only : (format as OutputFormat);
    const list = chooseWidths(settings.widths.list, plan.outWidth);
    const part = (0.98 - halfway - 0.05) / (list.length + 1);
    let made = 0;
    // Each one is pressed in the same way as the image itself: damage shows sooner in a small picture, and every file has to fit.
    const make = async (width: number, format: OutputFormat, change: Partial<Work["settings"]> = {}): Promise<Variant> => {
      const from = halfway + 0.05 + part * made;
      made += 1;
      await step(from);
      const small = scalePlan(plan, width / plan.outWidth);
      const one = await press({ ...workFor(format, from, from + part, small), first: quality ?? undefined, settings: { ...settings, targetAllowResize: false, ...change } });
      releaseCanvas(one.canvas);
      return { blob: one.blob, width: small.outWidth, height: small.outHeight, format };
    };
    for (const width of list) {
      // The full width is the image itself, pressed above.
      widths.push(width === plan.outWidth && format === as ? { blob, width, height: plan.outHeight, format: as } : await make(width, as));
    }
    if (settings.widths.fallback && (as === "webp" || as === "avif")) {
      const transparent = isTransparent(canvas);
      const width = Math.min(plan.outWidth, settings.widths.shown);
      fallback = await make(width, transparent ? "png" : "jpeg", { quality: 80, pngReduceColors: true });
    }
  }

  const { outWidth: width, outHeight: height } = plan;
  // Typed by hand, because the assignment happens inside a function.
  (judge as Judge | null)?.release();
  releaseCanvas(canvas);
  await step(0.99);

  // Read again from the finished file: "removed" is only said about what is really gone.
  const after = await readContents(blob);
  return {
    blob,
    width,
    height,
    format,
    quality,
    colors,
    missed: goalMet === false ? (settings.mode === "target" ? "size" : "look") : null,
    score: similarity === null ? null : scoreOf(similarity),
    kept,
    exact,
    animation,
    wanted: tooSmall ? { width: resize.width, height: resize.height } : null,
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
