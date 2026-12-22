import { describe, expect, it } from "vitest";
import { candidates, isBetter, pressBest, type Trials } from "./best";
import { CancelledError } from "./cancelled";
import type { AnyCanvas } from "./canvas";
import type { Pressed } from "./squeeze";
import type { CompressionMode, OutputFormat, RenderPlan } from "./types";

type Facts = Parameters<typeof isBetter>[0];
const plan = (width: number): RenderPlan => ({ outWidth: width, outHeight: 10, sx: 0, sy: 0, sw: width, sh: 10, dx: 0, dy: 0, dw: width, dh: 10 });
const FULL = plan(1000);

interface Made {
  bytes: number;
  goalMet?: boolean;
  /** Smaller than it should be. */
  shrunk?: boolean;
  similarity?: number;
}
/** Runs the search with made-up results, and notes what was asked for. */
async function run(mode: CompressionMode, made: Partial<Record<OutputFormat, Made | Error>>, lossless = 0) {
  const dropped: string[] = [];
  const shrinking: Partial<Record<OutputFormat, boolean>> = {};
  const alike = new Map<Pressed, number>();
  const trials: Trials = {
    formats: Object.keys(made) as OutputFormat[],
    mode,
    plan: FULL,
    press: async (format, _, mayShrink) => {
      const one = made[format];
      if (!one || one instanceof Error) throw one ?? new Error("Not made");
      shrinking[format] = mayShrink;
      const result: Pressed = { blob: new Blob([new Uint8Array(one.bytes)]), canvas: { name: format } as unknown as AnyCanvas, plan: one.shrunk ? plan(500) : FULL, quality: 70, colors: null, goalMet: mode === "quality" ? null : (one.goalMet ?? true) };
      alike.set(result, one.similarity ?? 0.9);
      return result;
    },
    lossless: async () => lossless,
    similarity: async (one) => alike.get(one) ?? null,
    drop: ({ canvas }) => dropped.push((canvas as unknown as { name: string }).name),
  };
  return { result: await pressBest(trials), dropped, shrinking };
}

describe("the best format for each image", () => {
  it("tries what the browser can write, and no JPEG for see-through pictures", () => {
    const all = { webp: true, avif: true };
    expect(candidates(all, false)).toEqual(["jpeg", "webp", "avif", "png"]);
    expect(candidates(all, true)).toEqual(["webp", "avif", "png"]);
    expect(candidates({ webp: false, avif: false }, true)).toEqual(["png"]);
  });

  it("weighs two results against each other", () => {
    const file = (change: Partial<Facts>): Facts => ({ bytes: 100, goalMet: true, pixels: 1000, similarity: 0.98, ...change });
    expect(isBetter(file({ bytes: 90 }), file({}), "look")).toBe(true);
    expect(isBetter(file({}), file({}), "look")).toBe(false);
    // A light file that misses the look is no use.
    expect(isBetter(file({ bytes: 10, goalMet: false }), file({}), "look")).toBe(false);
    // Under a limit the looks decide: first the size of the picture, then how alike it is.
    expect(isBetter(file({ similarity: 0.99, bytes: 140 }), file({}), "target")).toBe(true);
    expect(isBetter(file({ pixels: 500, similarity: 1, bytes: 10 }), file({}), "target")).toBe(false);
    expect(isBetter(file({ bytes: 80 }), file({}), "target")).toBe(true);
    // Nothing fits: the one that comes closest.
    expect(isBetter(file({ goalMet: false, bytes: 80, similarity: 0.5 }), file({ goalMet: false }), "target")).toBe(true);
  });

  it("keeps the lightest, says what each one weighed and gives the others back", async () => {
    const { result, dropped } = await run("look", { jpeg: { bytes: 300 }, webp: { bytes: 220 }, png: { bytes: 260 } }, 900);
    expect(result.format).toBe("webp");
    expect(result.tried).toEqual([
      { format: "jpeg", bytes: 300, score: null },
      { format: "webp", bytes: 220, score: null },
      { format: "png", bytes: 260, score: null },
    ]);
    expect(dropped).toEqual(["jpeg", "png"]);
  });

  it("does not look for the colours of a hopeless PNG, unless nothing else keeps the look", async () => {
    const hopeless = await run("look", { jpeg: { bytes: 100 }, png: { bytes: 90 } }, 900);
    expect(hopeless.result.format).toBe("jpeg");
    // Only a wanted size makes the looks a question; there it is said that a PNG loses nothing.
    expect(hopeless.result.tried.at(-1)).toEqual({ format: "png", bytes: 900, score: null });
    const heavy = await run("target", { jpeg: { bytes: 100 }, png: { bytes: 90 } }, 900);
    expect(heavy.result.tried.at(-1)).toEqual({ format: "png", bytes: 900, score: 100 });
    const needed = await run("look", { jpeg: { bytes: 100, goalMet: false }, png: { bytes: 900 } }, 900);
    expect(needed.result.format).toBe("png");
  });

  it("goes for the looks when a size was asked for", async () => {
    const { result, shrinking } = await run("target", { jpeg: { bytes: 99, shrunk: true, similarity: 0.99 }, webp: { bytes: 98, similarity: 0.95 }, avif: { bytes: 97, similarity: 0.97 }, png: { bytes: 96, similarity: 0.6 } }, 300);
    expect(result.format).toBe("avif");
    expect(result.tried.map(({ score }) => score)).toEqual([99, 95, 97, 60]);
    // Only until one fits at full size may the others become smaller.
    expect(shrinking).toEqual({ jpeg: true, webp: true, avif: false, png: false });
  });

  it("goes on when a format cannot hold the picture", async () => {
    const { result } = await run("quality", { jpeg: new Error("Too wide"), webp: { bytes: 50 } });
    expect(result.format).toBe("webp");
    expect(result.tried).toHaveLength(1);
    await expect(run("quality", { jpeg: new Error("Too wide") })).rejects.toThrow("Too wide");
    await expect(run("quality", { jpeg: { bytes: 10 }, webp: new CancelledError() })).rejects.toThrow("Cancelled");
  });
});
