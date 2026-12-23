import { describe, expect, it } from "vitest";
import { groundLikeness, newSteps, toGround } from "./ground";
import { LOOKS } from "./settings";

const [w, h] = [320, 240];
type Colour = readonly [red: number, green: number, blue: number];
const paint = (colour: (x: number, y: number) => Colour) => {
  const rgba = new Uint8ClampedArray(w * h * 4).fill(255);
  for (let i = 0; i < w * h; i += 1) rgba.set(colour(i % w, Math.floor(i / w)), i * 4);
  return toGround(rgba, w, h);
};
/** A dark wall that gets lighter downwards, with the fine grain that keeps it free of bands. */
const wall = (y: number) => 24 + y * 0.18;
const grain = (x: number, y: number) => (((x * 7 + y * 13) % 11) / 10 - 0.5) * 1.2;
const plain = paint((x, y) => [wall(y) + grain(x, y), wall(y) + grain(x, y) + 4, wall(y) + grain(x, y) + 14]);
/** The same wall, moved by up to half of `step` up or down in every square of eight, as an encoder leaves it that pressed too hard. */
const squares = (x: number, y: number) => ((((y >> 3) * 7 + (x >> 3) * 13) % 11) / 10 - 0.5) * 2;
const blocky = (step: number) => paint((x, y) => {
  const light = wall(y) + grain(x, y) + (squares(x, y) * step) / 2;
  return [light, light + 4, light + 14];
});
/** Violet and green patches of the same brightness: a step in red and blue, and as much less green. */
const patchy = (step: number) => paint((x, y) => {
  const patch = squares(x >> 1, y >> 1) * step;
  const light = wall(y) + grain(x, y);
  return [light + patch, light + 4 - patch * 0.7, light + 14 + patch];
});

describe("smooth ground", () => {
  it("is the same as itself, and one level more or less everywhere is nothing", () => {
    expect(groundLikeness(plain, plain)).toBe(1);
    expect(groundLikeness(plain, paint((x, y) => [wall(y) + grain(x, y) + 1, wall(y) + grain(x, y) + 5, wall(y) + grain(x, y) + 15]))).toBeGreaterThan(LOOKS.strict);
  });

  it("measures the step from one square to the next in levels", () => {
    // Neighbours lie up to ten tenths of the step apart, so the strongest steps come close to the whole of it.
    for (const step of [4, 8]) {
      const { light } = newSteps(plain, blocky(step)) ?? { light: 0 };
      expect(light).toBeGreaterThan(step * 0.6);
      expect(light).toBeLessThanOrEqual(step + 0.5);
    }
  });

  it("sees a wall that falls into blocks", () => {
    expect(groundLikeness(plain, blocky(4))).toBeLessThan(LOOKS.loose);
    expect(groundLikeness(plain, blocky(8))).toBeLessThan(groundLikeness(plain, blocky(4)));
  });

  it("sees patches of colour that are exactly as bright as the wall", () => {
    const steps = newSteps(plain, patchy(4));
    expect(steps?.light).toBeLessThan(1.2);
    expect(steps?.colour).toBeGreaterThan(2);
    expect(groundLikeness(plain, patchy(4))).toBeLessThan(LOOKS.normal);
  });

  it("sees it beside a busy part as well", () => {
    const busy = (x: number, y: number): Colour => [60 + ((x * 7919 + y * 31) % 97), 90, 60 + ((x * 31 + y * 7919) % 97)];
    const half = (ground: (x: number, y: number) => Colour) => paint((x, y) => (x < 160 ? busy(x, y) : ground(x, y)));
    const calm = (x: number, y: number, more = 0): Colour => [wall(y) + grain(x, y) + more, wall(y) + grain(x, y) + 4 + more, wall(y) + grain(x, y) + 14 + more];
    expect(groundLikeness(half(calm), half((x, y) => calm(x, y, squares(x, y) * 2)))).toBeLessThan(LOOKS.loose);
  });

  it("is stricter with the hard lines between the colours of a palette", () => {
    // Bands of two levels, each eight rows high: as few colours draw them.
    const rings = paint((_, y) => {
      const light = Math.round(wall(y >> 4 << 4) / 2) * 2;
      return [light, light + 4, light + 14];
    });
    expect(groundLikeness(plain, rings, true)).toBeLessThan(groundLikeness(plain, rings));
  });

  it("has nothing to say about a picture without any", () => {
    const noise = (seed: number) => paint((x, y) => [(x * 7919 + y * seed) % 251, (x * seed + y * 17) % 253, (x * y + seed) % 255]);
    expect(newSteps(noise(104_729), noise(31))).toBeNull();
    expect(groundLikeness(noise(104_729), noise(31))).toBe(1);
  });
});
