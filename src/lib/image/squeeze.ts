/** The three ways to decide how hard to press: by quality, by look, and by size. */
import { type AnyCanvas, releaseCanvas } from "./canvas";
import { canReduceColours, colorsForQuality, encode } from "./encode";
import { isLossyFormat } from "./formats";
import type { Judge } from "./judge";
import { scalePlan } from "./plan";
import { seekQuality } from "./seek";
import { LOOKS } from "./settings";
import type { EncodeSettings, LookLevel, OutputFormat, RenderPlan } from "./types";

export interface Pressed {
  blob: Blob;
  canvas: AnyCanvas;
  plan: RenderPlan;
  /** `null` for PNG. */
  quality: number | null;
  /** Palette size of a PNG with fewer colours. */
  colors: number | null;
  goalMet: boolean | null;
}

export interface Work {
  format: OutputFormat;
  settings: EncodeSettings;
  plan: RenderPlan;
  draw: (plan: RenderPlan) => AnyCanvas;
  /** Called after every encode. */
  tick: () => Promise<void>;
  /** The quality to begin a search with, when something is known already. */
  first?: number;
}

export const clampQuality = (quality: number) => Math.min(100, Math.max(1, Math.round(quality)));

export async function pressByQuality({ format, settings, plan, draw }: Work): Promise<Pressed> {
  const canvas = draw(plan);
  const quality = clampQuality(settings.quality);
  if (format !== "png") return { blob: await encode(canvas, format, quality), canvas, plan, quality, colors: null, goalMet: null };
  const colors = settings.pngReduceColors && quality < 100 && canReduceColours(plan.outWidth, plan.outHeight) ? colorsForQuality(quality) : null;
  return { blob: await encode(canvas, format, quality, colors), canvas, plan, quality: null, colors, goalMet: null };
}

/** Where the search starts. Typical results, so that most images need three or four encodes. */
const FIRST: Record<Exclude<OutputFormat, "png">, Record<LookLevel, number>> = {
  jpeg: { strict: 81, normal: 72, loose: 52 },
  webp: { strict: 90, normal: 86, loose: 78 },
  avif: { strict: 77, normal: 67, loose: 52 },
};
/** Below 20 every encoder shows; above 96 files grow fast for nothing. */
export const LOOK_RANGE = { min: 20, max: 96 };

/** Encodes until the lowest quality that still looks the same is found. */
export async function pressByLook({ format, settings, plan, draw, tick, first }: Work, judgeOf: (canvas: AnyCanvas) => Judge): Promise<Pressed> {
  const canvas = draw(plan);
  const wanted = LOOKS[settings.look];
  const judge = judgeOf(canvas);
  if (format !== "png") {
    const { best, reached } = await seekQuality(wanted, LOOK_RANGE, first ?? FIRST[format][settings.look], async (quality) => {
      const blob = await encode(canvas, format, quality);
      // Without a way to measure, the first guess has to do.
      const similarity = (await judge.compare(blob)) ?? wanted;
      await tick();
      return { quality, similarity, blob };
    });
    return { blob: best.blob, canvas, plan, quality: best.quality, colors: null, goalMet: reached };
  }

  let best: { blob: Blob; colors: number | null } = { blob: await encode(canvas, format, 100), colors: null };
  await tick();
  if (settings.pngReduceColors && canReduceColours(plan.outWidth, plan.outHeight)) {
    // Start in the middle: when 64 colours are enough, try fewer; when not, try more.
    const attempt = async (colors: number) => {
      const blob = await encode(canvas, format, 100, colors);
      const good = ((await judge.compare(blob)) ?? 0) >= wanted;
      await tick();
      if (good && blob.size < best.blob.size) best = { blob, colors };
      return good;
    };
    if (await attempt(64)) {
      if (await attempt(32)) await attempt(16);
    } else if (!(await attempt(128))) await attempt(256);
  }
  return { ...best, canvas, plan, quality: null, goalMet: true };
}

/** Highest quality tried for a size. Above this, files grow fast for no visible gain. */
const TARGET_MAX_QUALITY = 90;
const PALETTES = [256, 128, 64, 32];

/** Finds the best quality that fits the wanted size, and makes the picture smaller when quality alone cannot. */
export async function pressBySize({ format, settings, plan: basePlan, draw, tick }: Work, originalFits: boolean): Promise<Pressed> {
  const target = Math.max(1, settings.targetKB) * 1000;
  const minQuality = settings.targetAllowResize ? 35 : 5;
  const rounds = settings.targetAllowResize && !originalFits ? 6 : 1;
  let plan = basePlan;
  let canvas = draw(plan);
  let factor = 1;
  const shrink = (size: number) => {
    factor *= Math.min(0.9, Math.max(0.25, Math.sqrt(target / size) * 0.95));
    plan = scalePlan(basePlan, factor);
    releaseCanvas(canvas);
    canvas = draw(plan);
  };

  for (let round = 1; ; round += 1) {
    const last = round >= rounds || (plan.outWidth <= 16 && plan.outHeight <= 16);
    if (isLossyFormat(format)) {
      const high = await encode(canvas, format, TARGET_MAX_QUALITY);
      await tick();
      if (high.size <= target) return { blob: high, canvas, plan, quality: TARGET_MAX_QUALITY, colors: null, goalMet: true };
      const low = await encode(canvas, format, minQuality);
      await tick();
      if (low.size > target) {
        if (last) return { blob: low, canvas, plan, quality: minQuality, colors: null, goalMet: false };
        shrink(low.size);
        continue;
      }
      let best: { blob: Blob; quality: number } = { blob: low, quality: minQuality };
      let above = TARGET_MAX_QUALITY;
      while (above - best.quality > 1) {
        const quality = Math.round((best.quality + above) / 2);
        const blob = await encode(canvas, format, quality);
        await tick();
        if (blob.size <= target) best = { blob, quality };
        else above = quality;
      }
      return { ...best, canvas, plan, colors: null, goalMet: true };
    }

    const lossless = await encode(canvas, format, 100);
    await tick();
    if (lossless.size <= target) return { blob: lossless, canvas, plan, quality: null, colors: null, goalMet: true };
    let smallest: { blob: Blob; colors: number | null } = { blob: lossless, colors: null };
    if (settings.pngReduceColors && canReduceColours(plan.outWidth, plan.outHeight)) {
      // From most to fewest colours: the first that fits is the best that fits.
      for (const colors of PALETTES) {
        const blob = await encode(canvas, format, 100, colors);
        await tick();
        if (blob.size <= target) return { blob, canvas, plan, quality: null, colors, goalMet: true };
        if (blob.size < smallest.blob.size) smallest = { blob, colors };
      }
    }
    if (last) return { ...smallest, canvas, plan, quality: null, goalMet: false };
    shrink(smallest.blob.size);
  }
}
