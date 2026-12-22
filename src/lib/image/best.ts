/** "Best for each image": presses one image in several formats and keeps the best result. */
import { CancelledError } from "./cancelled";
import { scoreOf } from "./similarity";
import type { Pressed } from "./squeeze";
import type { CompressionMode, EncoderSupport, OutputFormat, RenderPlan, Trial } from "./types";

/** The formats that can hold the image. PNG comes last: the others tell whether the slow search for its colours is worth it. */
export function candidates(support: EncoderSupport, transparent: boolean): OutputFormat[] {
  const list: OutputFormat[] = [];
  if (!transparent) list.push("jpeg");
  if (support.webp) list.push("webp");
  if (support.avif) list.push("avif");
  return [...list, "png"];
}

/** Fewer colours make a PNG a few times lighter, but never this many times. */
const MOST_FROM_COLOURS = 8;

interface Facts {
  bytes: number;
  /** Whether the wanted size or look was reached. `null` when none was wanted. */
  goalMet: boolean | null;
  pixels: number;
  similarity: number;
}

/**
 * The lightest file wins. When a size was asked for, everything that fits is light enough, so there
 * the larger picture wins, and between equals the one that looks more like the original.
 */
export function isBetter(a: Facts, b: Facts, mode: CompressionMode): boolean {
  if (a.goalMet !== b.goalMet) return a.goalMet === true;
  if (mode !== "target" || !a.goalMet) return a.bytes < b.bytes;
  if (a.pixels !== b.pixels) return a.pixels > b.pixels;
  return a.similarity !== b.similarity ? a.similarity > b.similarity : a.bytes < b.bytes;
}

/** What the search needs. It comes from outside, so that it can be tested without a browser. */
export interface Trials {
  formats: readonly OutputFormat[];
  mode: CompressionMode;
  /** The picture at the size it should have, unless a wanted weight forces it to be smaller. */
  plan: RenderPlan;
  /** Presses the image in one format. Without `mayShrink` it has to keep its size. */
  press: (format: OutputFormat, index: number, mayShrink: boolean) => Promise<Pressed>;
  /** The weight of a PNG that keeps every colour. */
  lossless: (best: Pressed) => Promise<number>;
  similarity: (one: Pressed) => Promise<number | null>;
  /** Gives back the memory of a result that lost. */
  drop: (one: Pressed) => void;
}

export async function pressBest({ formats, mode, plan, press, lossless, similarity, drop }: Trials): Promise<Pressed & { format: OutputFormat; tried: Trial[] }> {
  const tried: Trial[] = [];
  let best: { result: Pressed; format: OutputFormat; facts: Facts } | null = null;
  let problem: unknown = new Error("This image could not be processed.");
  for (const [index, format] of formats.entries()) {
    try {
      if (format === "png" && best) {
        const bytes = await lossless(best.result);
        // While no other format keeps the look, a PNG may weigh what it wants.
        const needed = mode === "look" && !best.facts.goalMet;
        if (!needed && bytes > best.facts.bytes * MOST_FROM_COLOURS) {
          tried.push({ format, bytes, score: mode === "target" ? 100 : null });
          continue;
        }
      }
      // Once a format fits at full size, a smaller picture could not win any more.
      const mayShrink: boolean = !best || !best.facts.goalMet || best.result.plan !== plan;
      const result = await press(format, index, mayShrink);
      const alike = mode === "target" ? await similarity(result) : null;
      tried.push({ format, bytes: result.blob.size, score: alike === null ? null : scoreOf(alike) });
      const facts: Facts = { bytes: result.blob.size, goalMet: result.goalMet, pixels: result.plan.outWidth * result.plan.outHeight, similarity: alike ?? 0 };
      if (best && !isBetter(facts, best.facts, mode)) {
        drop(result);
        continue;
      }
      if (best) drop(best.result);
      best = { result, format, facts };
    } catch (error) {
      if (error instanceof CancelledError) throw error;
      // WebP, for example, ends at 16383 pixels, where the other formats go on.
      problem = error;
    }
  }
  if (!best) throw problem;
  return { ...best.result, format: best.format, tried };
}
