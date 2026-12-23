import { describe, expect, it } from "vitest";
import { readPng, writePng } from "../../../scripts/pictures.mjs";
import { bytesOf, jpeg } from "./fixtures";
import { repackPng } from "./repack";

type Kind = Omit<Parameters<typeof writePng>[0], "width" | "height">;
const GREY = 0;
const COLOUR = 2;
const PALETTE = 3;
const GREY_ALPHA = 4;
const COLOUR_ALPHA = 6;
const make = (kind: Kind, width = 200, height = 100) => bytesOf(writePng({ width, height, ...kind }));
const pack = (file: Uint8Array) => {
  const made = repackPng(file);
  if (!made) throw new Error("It was not unpacked.");
  return made;
};

const four = [217, 48, 31, 20, 50, 74, 255, 255, 255, 0, 0, 0];
/** Pictures that a canvas would change, or hand back heavier than they were. */
const awkward: Record<string, Kind> = {
  "half see-through": { type: COLOUR_ALPHA, paint: (x: number, y: number) => [x, 255 - x, (x * 3) % 256, y * 2] },
  "sixteen bits": { type: COLOUR, depth: 16, paint: (x: number, y: number) => [x * 327 + y, y * 655 + x, (x * y) % 65536] },
  "sixteen bits that say what eight do": { type: COLOUR_ALPHA, depth: 16, paint: (x: number, y: number) => [x * 257, y * 514, 90 * 257, 65535] },
  "grey and half see-through": { type: GREY_ALPHA, paint: (x: number, y: number) => [x, y * 2] },
  "grey, but written as colours": { type: COLOUR, paint: (x: number, y: number) => [x ^ y, x ^ y, x ^ y] },
  "a palette, see-through in parts": { type: PALETTE, chunks: [["PLTE", four], ["tRNS", [255, 128, 255, 0]]], paint: (x: number, y: number) => [((x >> 4) + (y >> 4)) % 4] },
  "one colour that means see-through": { type: COLOUR, chunks: [["tRNS", [0, 255, 0, 0, 0, 255]]], paint: (x: number, y: number) => (x < 50 ? [255, 0, 255] : [x, y, 99]) },
  "black and white": { type: GREY, depth: 1, paint: (x: number, y: number) => [(x >> 3) & (y >> 2) & 1] },
  "two bits, interlaced": { type: PALETTE, depth: 2, laced: true, chunks: [["PLTE", four]], paint: (x: number, y: number) => [(x + (y >> 3)) % 4] },
  "colours, interlaced": { type: COLOUR_ALPHA, laced: true, paint: (x: number, y: number) => [x, y * 2, (x * y) & 255, 255] },
};

describe("packing a PNG anew", () => {
  for (const [name, kind] of Object.entries(awkward)) {
    it(`changes no pixel: ${name}`, () => {
      // An odd size, so that the last pixels of a row share a byte with nothing.
      const file = make(kind, 197, 99);
      const made = pack(file);
      const [before, after] = [readPng(file), readPng(made)];
      expect([after.width, after.height]).toEqual([197, 99]);
      expect(Buffer.from(after.pixels.buffer).equals(Buffer.from(before.pixels.buffer))).toBe(true);
      expect(made.length).toBeLessThanOrEqual(file.length);
    });
  }

  it("takes the shortest form that holds every sample", () => {
    const formOf = (kind: Kind) => {
      const { type, depth } = readPng(pack(make(kind)));
      return [type, depth];
    };
    expect(formOf(awkward["sixteen bits"])).toEqual([COLOUR, 16]);
    expect(formOf(awkward["sixteen bits that say what eight do"])).toEqual([COLOUR, 8]);
    expect(formOf(awkward["grey, but written as colours"])).toEqual([GREY, 8]);
    // Four colours in two bits each, where the file took eight.
    expect(formOf({ type: COLOUR, paint: (x: number, y: number) => four.slice((((x >> 2) + y) % 4) * 3).slice(0, 3) })).toEqual([PALETTE, 2]);
  });

  it("keeps what the colours mean, and the order in which a PNG says it", () => {
    const chunks: Kind["chunks"] = [["gAMA", [0, 0, 177, 143]], ["pHYs", [0, 0, 11, 19, 0, 0, 11, 19, 1]]];
    const few = make({ type: COLOUR_ALPHA, chunks, paint: (x: number) => [255, x < 100 ? 0 : 255, 0, x < 100 ? 90 : 255] });
    expect(readPng(pack(few)).names).toEqual(["IHDR", "gAMA", "pHYs", "PLTE", "tRNS", "IDAT", "IEND"]);
    // A profile for colours does not go with grey numbers.
    const profiled = make({ type: COLOUR, chunks: [["iCCP", [...Buffer.from("Display\0\0"), 1, 2, 3]]], paint: (x: number, y: number) => [x ^ y, x ^ y, x ^ y] });
    expect(readPng(pack(profiled)).type).not.toBe(GREY);
  });

  it("leaves alone what it cannot unpack", () => {
    const file = make(awkward["half see-through"]);
    expect(repackPng(jpeg())).toBeNull();
    expect(repackPng(new Uint8Array(0))).toBeNull();
    expect(repackPng(make({ ...awkward["black and white"], chunks: [["acTL", [0, 0, 0, 2, 0, 0, 0, 0]]] }))).toBeNull();
    for (const length of [20, 40, file.length >> 1, file.length - 13]) expect(repackPng(file.subarray(0, length))).toBeNull();
    const torn = Uint8Array.from(file);
    torn.fill(7, 60, 90);
    expect(repackPng(torn)).toBeNull();
  });
});
