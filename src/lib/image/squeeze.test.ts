import { describe, expect, it } from "vitest";
import type { AnyCanvas } from "./canvas";
import { markLossless } from "./encode";
import type { Judge } from "./judge";
import { computePlan } from "./plan";
import { DEFAULT_SETTINGS } from "./settings";
import { pressByLook, pressByQuality, pressBySize, type Work } from "./squeeze";
import type { EncodeSettings, OutputFormat } from "./types";

const blobOf = (size: number) => new Blob([new Uint8Array(Math.max(1, Math.round(size)))]);
const never = async () => null;

/**
 * A press without a browser: `weigh` says how heavy the picture gets, from the share of its pixels that is left, the
 * quality, and the number of colours.
 */
function press(format: OutputFormat, settings: Partial<EncodeSettings>, weigh: (share: number, quality: number, colors: number | null) => number, whole: ((share: number) => number) | null = null) {
  const plan = computePlan(2400, 1600, DEFAULT_SETTINGS.resize);
  const share = (canvas: AnyCanvas) => (canvas.width * canvas.height) / (2400 * 1600);
  const seen: string[] = [];
  const work: Work = {
    format,
    settings: { ...DEFAULT_SETTINGS, ...settings },
    plan,
    before: 1_000_000,
    draw: ({ outWidth, outHeight }) => ({ width: outWidth, height: outHeight }) as AnyCanvas,
    encode: async (canvas, _, quality, colors) => {
      seen.push(colors === null ? `q${quality}` : `c${colors}`);
      return blobOf(weigh(share(canvas), quality, colors));
    },
    lossless: whole ? async (canvas) => markLossless(blobOf(whole(share(canvas)))) : never,
    tick: async () => undefined,
  };
  return { work, seen };
}
/** Looks the more alike the higher the quality, or the more colours there are. */
const judge = (alike: (size: number) => number) => () => ({ compare: async (blob: Blob) => alike(blob.size) }) as unknown as Judge;

describe("pressing until it fits", () => {
  const photo = (share: number, quality: number) => 800_000 * share * (quality / 100) ** 2 + 2000;

  it("finds the highest quality that fits", async () => {
    for (const targetKB of [150, 300, 480]) {
      const { work, seen } = press("jpeg", { mode: "target", targetKB }, photo);
      const { quality, blob, goalMet } = await pressBySize(work);
      // Worked out by trying every quality there is.
      const best = Math.max(...Array.from({ length: 90 }, (_, i) => i + 1).filter((q) => Math.round(photo(1, q)) <= targetKB * 1000));
      expect([quality, goalMet]).toEqual([best, true]);
      expect(blob.size).toBeLessThanOrEqual(targetKB * 1000);
      expect(seen.length).toBeLessThan(10);
    }
  });

  it("makes the picture smaller when quality alone cannot, in its own shape", async () => {
    const { plan, blob, goalMet } = await pressBySize(press("jpeg", { mode: "target", targetKB: 30 }, photo).work);
    expect(goalMet).toBe(true);
    expect(blob.size).toBeLessThanOrEqual(30_000);
    expect(plan.outWidth).toBeLessThan(2400);
    expect(plan.outWidth / plan.outHeight).toBeCloseTo(1.5, 1);
  });

  it("says when it does not fit and must not get smaller", async () => {
    const { plan, quality, goalMet } = await pressBySize(press("jpeg", { mode: "target", targetKB: 3, targetAllowResize: false }, photo).work);
    expect([plan.outWidth, quality, goalMet]).toEqual([2400, 5, false]);
  });

  it("rather loses nothing than something, when both fit", async () => {
    const { quality, blob } = await pressBySize(press("webp", { mode: "target", targetKB: 100 }, photo, () => 90_000).work);
    expect([quality, blob.size]).toEqual([null, 90_000]);
    // Without room for it, quality has to do.
    expect((await pressBySize(press("webp", { mode: "target", targetKB: 100 }, photo, () => 120_000).work)).quality).not.toBeNull();
  });

  it("finds the most colours that fit in a PNG", async () => {
    const drawing = (share: number, _: number, colors: number | null) => 1000 * share * (colors ?? 256);
    const { colors, blob, goalMet } = await pressBySize(press("png", { mode: "target", targetKB: 90 }, drawing, (share) => 900_000 * share).work);
    expect(goalMet).toBe(true);
    expect(blob.size).toBe((colors ?? 0) * 1000);
    // 90 colours would weigh exactly as much as there is room for. Two tries between 64 and 128 come close to it.
    expect(colors).toBeGreaterThan(64);
    expect(colors).toBeLessThanOrEqual(90);
    expect((await pressBySize(press("png", { mode: "target", targetKB: 90 }, drawing, () => 80_000).work)).colors).toBeNull();
  });
});

describe("pressing by quality and by look", () => {
  it("loses nothing when that is no heavier", async () => {
    const lossy = await pressByQuality(press("webp", { mode: "quality", quality: 60 }, () => 50_000, () => 60_000).work);
    expect([lossy.quality, lossy.blob.size]).toEqual([60, 50_000]);
    const whole = await pressByQuality(press("webp", { mode: "quality", quality: 60 }, () => 50_000, () => 50_000).work);
    expect([whole.quality, whole.colors]).toEqual([null, null]);
  });

  it("stops at the lowest quality that still looks the same", async () => {
    const { work, seen } = press("jpeg", { mode: "look", look: "normal" }, (_, quality) => quality * 1000);
    // 0.988 is asked for, and quality 64 is the first that has it.
    const { quality, goalMet } = await pressByLook(work, judge((size) => 0.988 + (size / 1000 - 64) * 0.0005));
    expect(goalMet).toBe(true);
    expect(quality).toBeGreaterThanOrEqual(64);
    expect(quality).toBeLessThanOrEqual(66);
    expect(seen.length).toBeLessThan(8);
  });

  it("falls back on a file without loss where no quality looks the same, unless it is heavier than the original", async () => {
    const poor = judge(() => 0.9);
    const saved = await pressByLook(press("webp", { mode: "look" }, (_, quality) => quality * 1000, () => 700_000).work, poor);
    expect([saved.quality, saved.goalMet, saved.blob.size]).toEqual([null, true, 700_000]);
    const heavy = await pressByLook(press("webp", { mode: "look" }, (_, quality) => quality * 1000, () => 1_200_000).work, poor);
    expect(heavy.goalMet).toBe(false);
    expect(heavy.quality).not.toBeNull();
  });

  it("takes the fewest colours of a PNG that still look the same", async () => {
    const drawing = (_: number, __: number, colors: number | null) => (colors ?? 256) * 1000;
    const enough = (least: number) => judge((size) => (size / 1000 >= least ? 1 : 0.9));
    const colorsFor = async (least: number) => (await pressByLook(press("png", { mode: "look" }, drawing, () => 2_000_000).work, enough(least))).colors;
    expect(await Promise.all([10, 20, 33, 65, 200].map(colorsFor))).toEqual([16, 32, 64, 128, 256]);
    // Not even 256 are enough: every colour stays.
    expect(await colorsFor(300)).toBeNull();
  });
});
