import { describe, expect, it } from "vitest";
import { nextQuality, seekQuality } from "./seek";
import { comparisonSize, scoreOf, similarity, toLuma } from "./similarity";

const W = 160;
const H = 120;
/** A picture with edges and texture. */
const picture = () => Float32Array.from({ length: W * H }, (_, i) => 128 + 60 * Math.sin((i % W) / 5) * Math.cos(Math.floor(i / W) / 7) + (i * 7919) % 23);
const noisy = (amount: number, from = 0, to = W * H) => picture().map((value, i) => (i >= from && i < to ? value + (((i * 104729) % 97) / 97 - 0.5) * amount : value));

describe("similarity", () => {
  it("is 1 for the same picture and falls with the damage", () => {
    const base = picture();
    expect(similarity(base, picture(), W, H)).toBe(1);
    const little = similarity(base, noisy(10), W, H);
    const more = similarity(base, noisy(40), W, H);
    expect(little).toBeLessThan(1);
    expect(more).toBeLessThan(little);
    expect(more).toBeGreaterThan(0);
  });

  it("weighs a damaged corner more than its share", () => {
    const base = picture();
    const corner = similarity(base, noisy(120, 0, (W * H) / 12), W, H);
    const all = similarity(base, noisy(120), W, H);
    // A twelfth of the picture is damaged, yet the score loses much more than a twelfth.
    expect(1 - corner).toBeGreaterThan((1 - all) / 4);
  });

  it("does not let flat areas hide damaged text", () => {
    const flat = new Float32Array(W * H).fill(250);
    const text = flat.map((value, i) => (Math.floor(i / W) < 12 && i % 6 < 2 ? 20 : value));
    const smudged = text.map((value, i) => (Math.floor(i / W) < 12 ? (value + text[Math.max(0, i - 1)]) / 2 : value));
    expect(similarity(text, smudged, W, H)).toBeLessThan(0.9);
  });

  it("compares flat and tiny pictures by brightness", () => {
    const flat = new Float32Array(W * H).fill(100);
    expect(similarity(flat, flat, W, H)).toBe(1);
    expect(similarity(flat, new Float32Array(W * H).fill(116), W, H)).toBeCloseTo(0.5, 5);
    expect(similarity(Float32Array.of(1, 2, 3), Float32Array.of(1, 2, 3), 3, 1)).toBe(1);
  });

  it("refuses pictures of different sizes", () => {
    expect(() => similarity(new Float32Array(4), new Float32Array(6), 2, 2)).toThrow();
  });

  it("reads brightness from RGBA", () => {
    expect([...toLuma(Uint8ClampedArray.of(255, 255, 255, 255, 0, 0, 0, 0))].map(Math.round)).toEqual([255, 0]);
  });

  it("compares at half size within reason", () => {
    expect(comparisonSize(4000, 3000)).toEqual({ width: 1200, height: 900 });
    expect(comparisonSize(1600, 800)).toEqual({ width: 800, height: 400 });
    expect(comparisonSize(500, 400)).toEqual({ width: 500, height: 400 });
  });

  it("only gives 100 to a perfect copy", () => {
    expect(scoreOf(1)).toBe(100);
    expect(scoreOf(0.99999)).toBe(99.9);
    expect(scoreOf(0.98812)).toBe(98.8);
  });
});

describe("the search for a quality", () => {
  const range = { min: 20, max: 96 };
  /** What encoders do: every step of quality takes the same share off the difference. */
  const curve = (at60: number, slope: number) => (quality: number) => 1 - at60 * Math.exp(slope * (quality - 60));

  it("lands on the lowest good quality within two steps, in a handful of encodes", async () => {
    for (const at60 of [0.004, 0.012, 0.03, 0.08]) {
      for (const slope of [-0.02, -0.045, -0.08]) {
        const measure = curve(at60, slope);
        let encodes = 0;
        const { best, reached } = await seekQuality(0.988, range, 72, async (quality) => {
          encodes += 1;
          return { quality, similarity: measure(quality) };
        });
        const ideal = Array.from({ length: 77 }, (_, i) => i + 20).find((quality) => measure(quality) >= 0.988);
        expect(encodes).toBeLessThanOrEqual(7);
        expect(reached).toBe(ideal !== undefined);
        if (ideal === undefined) expect(best.quality).toBeGreaterThan(90);
        else {
          expect(best.quality).toBeGreaterThanOrEqual(ideal);
          expect(best.quality - ideal).toBeLessThanOrEqual(3);
        }
      }
    }
  });

  it("stops at the ends of the range", () => {
    expect(nextQuality([{ quality: 20, similarity: 0.999 }], 0.9, range, 70)).toBeNull();
    expect(nextQuality([{ quality: 96, similarity: 0.5 }], 0.9, range, 70)).toBeNull();
    expect(nextQuality([], 0.9, range, 140)).toBe(96);
  });
});
