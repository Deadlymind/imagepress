/** The three ways to decide how hard to press: by quality, by look, and by size. */
import { type AnyCanvas, releaseCanvas } from "./canvas";
import { canReduceColours, colorsForQuality, isLossless } from "./encode";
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
  /** `null` for PNG, and for whatever lost nothing. */
  quality: number | null;
  /** Palette size of a PNG with fewer colours. */
  colors: number | null;
  goalMet: boolean | null;
}

export interface Work {
  format: OutputFormat;
  settings: EncodeSettings;
  plan: RenderPlan;
  /** Weight of the original. */
  before: number;
  draw: (plan: RenderPlan) => AnyCanvas;
  encode: (canvas: AnyCanvas, plan: RenderPlan, quality: number, colors: number | null) => Promise<Blob>;
  /** The picture without any loss. Always there for a PNG, and otherwise only if it may be lighter `than` this. */
  lossless: (canvas: AnyCanvas, plan: RenderPlan, than: number) => Promise<Blob | null>;
  /** Called after every encode. */
  tick: () => Promise<void>;
  /** The quality to begin a search with, when something is known already. */
  first?: number;
}

export const clampQuality = (quality: number) => Math.min(100, Math.max(1, Math.round(quality)));

/** Words, drawings and screenshots are often lighter when nothing is lost at all. Then there is no reason to lose anything. */
async function orLossless({ format, lossless }: Work, pressed: Pressed, most = pressed.blob.size): Promise<Pressed> {
  // A WebP of quality 100, or a PNG whose colours all found room in its palette.
  const plain = isLossless(pressed.blob) ? { ...pressed, quality: null, colors: null } : pressed;
  const whole = plain !== pressed && format !== "png" ? null : await lossless(pressed.canvas, pressed.plan, most);
  if (!whole || whole.size > most) return plain;
  return { ...pressed, blob: whole, quality: null, colors: null, goalMet: pressed.goalMet === null ? null : true };
}

const wholePng = async ({ lossless, plan }: Work, canvas: AnyCanvas, at = plan, than = Infinity) => (await lossless(canvas, at, than)) as Blob;

export async function pressByQuality(work: Work): Promise<Pressed> {
  const { format, settings, plan, draw, encode } = work;
  const canvas = draw(plan);
  const quality = clampQuality(settings.quality);
  if (format !== "png") return orLossless(work, { blob: await encode(canvas, plan, quality, null), canvas, plan, quality, colors: null, goalMet: null });
  if (!settings.pngReduceColors || quality >= 100 || !canReduceColours(plan.outWidth, plan.outHeight)) return { blob: await wholePng(work, canvas), canvas, plan, quality: null, colors: null, goalMet: null };
  const colors = colorsForQuality(quality);
  return orLossless(work, { blob: await encode(canvas, plan, quality, colors), canvas, plan, quality: null, colors, goalMet: null });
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
export async function pressByLook(work: Work, judgeOf: (canvas: AnyCanvas) => Judge): Promise<Pressed> {
  const { format, settings, plan, before, draw, encode, tick, first } = work;
  const canvas = draw(plan);
  const wanted = LOOKS[settings.look];
  const judge = judgeOf(canvas);
  if (format !== "png") {
    const { best, reached } = await seekQuality(wanted, LOOK_RANGE, first ?? FIRST[format][settings.look], async (quality) => {
      const blob = await encode(canvas, plan, quality, null);
      // Without a way to measure, the first guess has to do.
      const similarity = (await judge.compare(blob)) ?? wanted;
      await tick();
      return { quality, similarity, blob };
    });
    const pressed: Pressed = { blob: best.blob, canvas, plan, quality: best.quality, colors: null, goalMet: reached };
    // When no quality is good enough, losing nothing is, as long as the file does not get heavier than it was.
    return orLossless(work, pressed, reached ? undefined : Math.max(best.blob.size, before));
  }

  let best: { blob: Blob; colors: number } | null = null;
  if (settings.pngReduceColors && canReduceColours(plan.outWidth, plan.outHeight)) {
    // Start in the middle: when 64 colours are enough, try fewer; when not, try more.
    const attempt = async (colors: number) => {
      const blob = await encode(canvas, plan, 100, colors);
      const good = isLossless(blob) || ((await judge.compare(blob, true)) ?? 0) >= wanted;
      await tick();
      if (good && (!best || blob.size < best.blob.size)) best = { blob, colors };
      return good;
    };
    if (await attempt(64)) {
      if (await attempt(32)) await attempt(16);
    } else if (!(await attempt(128))) await attempt(256);
  }
  const found = best as { blob: Blob; colors: number } | null;
  const pressed = found ? await orLossless(work, { ...found, canvas, plan, quality: null, goalMet: true }) : { blob: await wholePng(work, canvas), canvas, plan, quality: null, colors: null, goalMet: true };
  await tick();
  return pressed;
}

/** Highest quality tried for a size. Above this, files grow fast for no visible gain. */
export const TARGET_MAX_QUALITY = 90;
const PALETTES = [256, 128, 64, 32];

/** The most colours that fit, or null together with the lightest file when not even the fewest do. */
async function paletteThatFits({ encode, tick }: Work, canvas: AnyCanvas, plan: RenderPlan, target: number): Promise<{ blob: Blob; colors: number; fits: boolean }> {
  let above: number | null = null;
  let last: { blob: Blob; colors: number } | null = null;
  const attempt = async (colors: number) => {
    last = { blob: await encode(canvas, plan, 100, colors), colors };
    await tick();
    return last.blob.size <= target ? last : null;
  };
  for (const colors of PALETTES) {
    let fit = await attempt(colors);
    if (!fit) {
      above = colors;
      continue;
    }
    // Between twice as many colours, which were too heavy, and these there is room.
    for (let round = 0; above !== null && round < 2; round += 1) {
      const between = Math.round(Math.sqrt(fit.colors * above));
      const closer = await attempt(between);
      if (closer) fit = closer;
      else above = between;
    }
    return { ...fit, fits: true };
  }
  return { ...(last as unknown as { blob: Blob; colors: number }), fits: false };
}

/** Finds the best quality that fits the wanted size, and makes the picture smaller when quality alone cannot. */
export async function pressBySize(work: Work): Promise<Pressed> {
  const { format, settings, plan: basePlan, draw, encode, lossless, tick } = work;
  const target = Math.max(1, settings.targetKB) * 1000;
  const minQuality = settings.targetAllowResize ? 35 : 5;
  const rounds = settings.targetAllowResize ? 6 : 1;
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
      const high = await encode(canvas, plan, TARGET_MAX_QUALITY, null);
      await tick();
      if (high.size <= target) return orLossless(work, { blob: high, canvas, plan, quality: TARGET_MAX_QUALITY, colors: null, goalMet: true });
      // Rather a file that loses nothing than one that is pressed until it fits. In a smaller picture edges are soft, and it has no chance.
      const whole = round === 1 ? await lossless(canvas, plan, target) : null;
      if (whole && whole.size <= target) return { blob: whole, canvas, plan, quality: null, colors: null, goalMet: true };
      const low = await encode(canvas, plan, minQuality, null);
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
        const blob = await encode(canvas, plan, quality, null);
        await tick();
        if (blob.size <= target) best = { blob, quality };
        else above = quality;
      }
      return { ...best, canvas, plan, colors: null, goalMet: true };
    }

    const whole = await wholePng(work, canvas, plan, target);
    await tick();
    if (whole.size <= target) return { blob: whole, canvas, plan, quality: null, colors: null, goalMet: true };
    let smallest: { blob: Blob; colors: number | null } = { blob: whole, colors: null };
    if (settings.pngReduceColors && canReduceColours(plan.outWidth, plan.outHeight)) {
      const { blob, colors, fits } = await paletteThatFits(work, canvas, plan, target);
      if (fits) return { blob, canvas, plan, quality: null, colors, goalMet: true };
      if (blob.size < smallest.blob.size) smallest = { blob, colors };
    }
    if (last) return { ...smallest, canvas, plan, quality: null, goalMet: false };
    shrink(smallest.blob.size);
  }
}
