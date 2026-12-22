import { describe, expect, it } from "vitest";
import { closeUps, comparisonSize, crispest, type Pieces, samplesOf } from "./pieces";
import { nextQuality, seekQuality } from "./seek";
import { colourLikeness, countEdges, edgeLikeness, scoreOf, similarity, toColours, toEdges, toLuma } from "./similarity";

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
    expect(similarity(flat, new Float32Array(W * H).fill(117), W, H)).toBeCloseTo(0.5, 5);
    expect(similarity(flat, new Float32Array(W * H).fill(103), W, H)).toBeLessThan(0.975);
    // Rounding moves everything by one level now and then, and nobody sees it.
    expect(similarity(flat, new Float32Array(W * H).fill(101), W, H)).toBe(1);
    expect(similarity(Float32Array.of(1, 2, 3), Float32Array.of(1, 2, 3), 3, 1)).toBe(1);
  });

  it("refuses pictures of different sizes", () => {
    expect(() => similarity(new Float32Array(4), new Float32Array(6), 2, 2)).toThrow();
  });

  it("reads brightness from RGBA", () => {
    expect([...toLuma(Uint8ClampedArray.of(255, 255, 255, 255, 0, 0, 0, 0))].map(Math.round)).toEqual([255, 0]);
  });

  it("notices when colours change and brightness does not", () => {
    /** All hues at one brightness, in so many steps. */
    const hues = (steps: number, shift = 0) =>
      Uint8ClampedArray.from({ length: W * H * 4 }, (_, i) => {
        const angle = (Math.floor((((i >> 2) % W) / W) * steps) / steps) * Math.PI * 2;
        const [cb, cr] = [60 * Math.cos(angle) + shift, 60 * Math.sin(angle)];
        return [128 + 1.402 * cr, 128 - 0.344 * cb - 0.714 * cr, 128 + 1.772 * cb, 255][i % 4];
      });
    const colours = (rgba: Uint8ClampedArray) => toColours(rgba, W, H);
    const fine = hues(W);
    const coarse = hues(12);
    expect(similarity(toLuma(fine), toLuma(coarse), W, H)).toBeGreaterThan(0.98);
    expect(colourLikeness(colours(fine), colours(coarse))).toBeLessThan(0.95);
    expect(colourLikeness(colours(fine), colours(fine))).toBe(1);
    // As much as every encoder moves them.
    expect(colourLikeness(colours(fine), colours(hues(W, 3)))).toBe(1);
  });

  it("averages colours in squares, also in the narrow ones at the edge", () => {
    const red = Uint8ClampedArray.from({ length: 9 * 2 * 4 }, (_, i) => [255, 0, 0, 255][i % 4]);
    const [cb, cr, edgeCb, edgeCr] = toColours(red, 9, 2);
    expect(cr).toBeCloseTo(127.5, 1);
    expect(edgeCr).toBeCloseTo(cr, 3);
    expect(edgeCb).toBeCloseTo(cb, 3);
  });

  it("only gives 100 to a perfect copy", () => {
    expect(scoreOf(1)).toBe(100);
    expect(scoreOf(0.99999)).toBe(99.9);
    expect(scoreOf(0.98812)).toBe(98.8);
  });
});

describe("smooth ground", () => {
  const [w, h] = [160, 120];
  /** A sky that gets lighter downwards, as fine as numbers allow. */
  const sky = Float32Array.from({ length: w * h }, (_, i) => 60 + Math.floor(i / w) * 0.4);
  /** The same sky in blocks of 4 × 4, each one off by up to `step` / 2, as a hard pressed JPEG leaves it at half size. */
  const blocky = (step: number) => sky.map((value, i) => value + ((((Math.floor(i / w) >> 2) * 7 + ((i % w) >> 2) * 13) % 11) / 10 - 0.5) * step);

  it("sees a sky that falls into blocks", () => {
    expect(similarity(sky, sky, w, h)).toBe(1);
    // What rounding does is no harm.
    expect(similarity(sky, sky.map(Math.round), w, h)).toBeGreaterThan(0.993);
    expect(similarity(sky, blocky(1.2), w, h)).toBeGreaterThan(0.988);
    expect(similarity(sky, blocky(3), w, h)).toBeLessThan(0.975);
    expect(similarity(sky, blocky(6), w, h)).toBeLessThan(similarity(sky, blocky(3), w, h));
  });

  it("sees it beside a busy part as well, and does not mind when all of it gets a little lighter", () => {
    const busy = (value: number, i: number) => (i % w < 60 ? 90 + ((i * 7919) % 97) : value);
    expect(similarity(sky.map(busy), blocky(3).map(busy), w, h)).toBeLessThan(0.975);
    expect(similarity(sky, sky.map((value) => value + 1), w, h)).toBeGreaterThan(0.993);
  });
});

describe("which parts are compared", () => {
  it("compares at half size within reason", () => {
    expect(comparisonSize(4000, 3000)).toEqual({ width: 1200, height: 900 });
    expect(comparisonSize(1600, 800)).toEqual({ width: 800, height: 400 });
    expect(comparisonSize(500, 400)).toEqual({ width: 300, height: 240 });
    expect(comparisonSize(120, 40)).toEqual({ width: 120, height: 40 });
  });

  /** All pieces lie inside the picture, and none on another one. */
  function check({ width, height, places }: Pieces, [wide, high]: readonly [number, number]) {
    expect([width % 8, height % 8]).toEqual([0, 0]);
    for (const [i, { x, y }] of places.entries()) {
      expect(Math.min(x, y)).toBeGreaterThanOrEqual(0);
      expect(x + width).toBeLessThanOrEqual(wide);
      expect(y + height).toBeLessThanOrEqual(high);
      for (const other of places.slice(0, i)) expect(Math.abs(other.x - x) >= width || Math.abs(other.y - y) >= height).toBe(true);
    }
  }
  type Size = readonly [width: number, height: number];
  const sizes: readonly Size[] = [[4200, 2800], [8160, 6120], [2401, 2401], [1170, 12_001], [9000, 301], [3000, 640]];
  const more: readonly Size[] = [...sizes, [2400, 1600]];

  it("looks at pieces of large pictures only, spread evenly", () => {
    expect(closeUps(2400, 1600)).toBeNull();
    expect(closeUps(400, 300)).toBeNull();
    for (const size of sizes) {
      const pieces = closeUps(...size);
      if (!pieces) throw new Error("No pieces");
      check(pieces, size);
      expect(pieces.places.length).toBeLessThanOrEqual(20);
      expect(pieces.places.length).toBeGreaterThanOrEqual(Math.min(12, Math.floor(size[0] / 512) * Math.max(1, Math.floor(size[1] / 512))));
    }
    // A line has nothing to look at.
    expect(closeUps(6000, 9)).toBeNull();
  });

  it("looks for words nearly everywhere, and in a small picture everywhere", () => {
    expect(samplesOf(640, 443)).toEqual({ width: 640, height: 440, places: [{ x: 0, y: 2 }] });
    expect(samplesOf(12, 300)).toBeNull();
    for (const size of more) {
      const samples = samplesOf(...size);
      if (!samples) throw new Error("No samples");
      check(samples, size);
      expect(samples.places.length).toBeLessThanOrEqual(72);
      const seen = (samples.places.length * samples.width * samples.height) / (size[0] * size[1]);
      expect(seen).toBeGreaterThan(size[0] * size[1] < 4_000_000 ? 0.6 : 0.05);
    }
  });

  it("chooses the pieces with the most edges and leaves out the empty ones", () => {
    const samples: Pieces = { width: 256, height: 256, places: Array.from({ length: 20 }, (_, i) => ({ x: i * 256, y: 0 })) };
    const some = crispest(samples, samples.places.map((_, i) => (i % 2 ? i * 40 : 3)));
    expect(some?.places.map(({ x }) => x / 256)).toEqual([19, 17, 15, 13, 11, 9, 7, 5, 3, 1]);
    expect(crispest(samples, samples.places.map(() => 900))?.places).toHaveLength(12);
    expect(crispest(samples, samples.places.map(() => 3))).toBeNull();
  });
});

describe("words and edges from close by", () => {
  const [w, h] = [192, 128];
  type Colour = readonly [number, number, number];
  const paint = (colour: (x: number, y: number) => Colour) =>
    Uint8ClampedArray.from({ length: w * h * 4 }, (_, i) => (i % 4 === 3 ? 255 : colour((i >> 2) % w, Math.floor((i >> 2) / w))[i % 4]));
  /** Light, with room above it, so that dirt goes both ways. */
  const PAPER: Colour = [220, 221, 223];
  const NAVY: Colour = [20, 50, 74];
  /** The same brightness as navy. */
  const GREY: Colour = [44, 44, 44];
  /** Lines of strokes with room between them. */
  const isInk = (x: number, y: number) => y % 24 < 11 && x % 6 < 2 && x % 40 < 32;
  const words = (ink: Colour) => paint((x, y) => (isInk(x, y) ? ink : PAPER));
  const look = (rgba: Uint8ClampedArray) => toEdges(rgba, w, h);
  /** As a whole and at half size, which is how far away a picture is usually seen. */
  const half = (rgba: Uint8ClampedArray) => {
    const luma = toLuma(rgba);
    return Float32Array.from({ length: (w * h) / 4 }, (_, i) => {
      const at = Math.floor(i / (w / 2)) * 2 * w + (i % (w / 2)) * 2;
      return (luma[at] + luma[at + 1] + luma[at + w] + luma[at + w + 1]) / 4;
    });
  };
  /** Dirt around the letters, light and dark in turn, as a JPEG leaves it. */
  const dirty = (amount: number) =>
    paint((x, y) => {
      const [r, g, b] = isInk(x, y) ? NAVY : PAPER;
      const dirt = y % 24 < 14 && x % 40 < 36 ? ((x + y) % 2 ? amount : -amount) : 0;
      return [r + dirt, g + dirt, b + dirt];
    });

  it("sees the dirt around letters that is gone at half size", () => {
    const clean = words(NAVY);
    expect(edgeLikeness(look(clean), look(words(NAVY)))).toBe(1);
    expect(similarity(half(clean), half(dirty(28)), w / 2, h / 2)).toBeGreaterThan(0.988);
    const little = edgeLikeness(look(clean), look(dirty(12)));
    const much = edgeLikeness(look(clean), look(dirty(28)));
    expect(much).toBeLessThan(0.988);
    expect(little).toBeGreaterThan(much);
    // As little as every encoder leaves.
    expect(edgeLikeness(look(clean), look(dirty(4)))).toBe(1);
  });

  it("sees words that lose their colour and keep their brightness", () => {
    const [navy, grey] = [words(NAVY), words(GREY)];
    expect(similarity(toLuma(navy), toLuma(grey), w, h)).toBeGreaterThan(0.99);
    expect(edgeLikeness(look(navy), look(grey))).toBeLessThan(0.97);
  });

  it("does not mind what happens to grain", () => {
    const grain = (seed: number) =>
      paint((x, y) => {
        const value = 120 + ((((x * 7919 + y * 104_729 + seed) * 48_271) % 233) / 233 - 0.5) * 60;
        return [value, value, value];
      });
    expect(similarity(toLuma(grain(1)), toLuma(grain(90)), w, h)).toBeLessThan(0.8);
    expect(edgeLikeness(look(grain(1)), look(grain(90)))).toBe(1);
  });

  it("finds the part of a picture in which the words stand", () => {
    const right = paint((x, y) => (x >= 128 && isInk(x, y) ? NAVY : x < 64 ? [100 + ((x * 13 + y * 29) % 23), 120, 90] : PAPER));
    const [grainy, empty, written] = countEdges(toLuma(right), w, h, { width: 64, height: 128 });
    expect(empty).toBeLessThanOrEqual(32);
    expect(grainy).toBeLessThanOrEqual(32);
    expect(written).toBeGreaterThan(150);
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

  it("does not creep along where the curve is bent", async () => {
    // What a screenshot does as a WebP: from 53 on nothing is wrong any more, below that every step hurts.
    const bent = (quality: number) => (quality < 53 ? 0.9879 - (53 - quality) * 0.0002 : 0.9985);
    let encodes = 0;
    const { best } = await seekQuality(0.988, range, 86, async (quality) => {
      encodes += 1;
      return { quality, similarity: bent(quality) };
    });
    expect(best.quality).toBeLessThanOrEqual(58);
    expect(encodes).toBeLessThanOrEqual(7);
  });

  it("stops at the ends of the range", () => {
    expect(nextQuality([{ quality: 20, similarity: 0.999 }], 0.9, range, 70)).toBeNull();
    expect(nextQuality([{ quality: 96, similarity: 0.5 }], 0.9, range, 70)).toBeNull();
    expect(nextQuality([], 0.9, range, 140)).toBe(96);
  });
});
