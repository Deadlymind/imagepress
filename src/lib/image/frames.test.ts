import { describe, expect, it } from "vitest";
import { ascii } from "./containers";
import { webp } from "./fixtures";
import { changedArea, movingWebp } from "./frames";

const W = 12;
const H = 9;
/** A picture of one colour, with other pixels in these places. */
const picture = (...spots: readonly (readonly [x: number, y: number])[]) => {
  const rgba = new Uint8ClampedArray(W * H * 4).fill(200);
  for (const [x, y] of spots) rgba[(y * W + x) * 4 + 1] = 7;
  return rgba;
};

describe("what changed since the frame before", () => {
  it("is a rectangle around every pixel that is another one", () => {
    expect(changedArea(picture(), picture(), W, H)).toBeNull();
    expect(changedArea(picture(), picture([4, 2]), W, H)).toEqual({ x: 4, y: 2, width: 1, height: 1 });
    // A frame begins at even places only, so there is one more column and one more row.
    expect(changedArea(picture(), picture([5, 3], [8, 7]), W, H)).toEqual({ x: 4, y: 2, width: 5, height: 6 });
    // What was there and is gone has changed too.
    expect(changedArea(picture([0, 0]), picture([11, 8]), W, H)).toEqual({ x: 0, y: 0, width: 12, height: 9 });
  });

  it("sees a change in the transparency alone", () => {
    const after = picture();
    after[(5 * W + 6) * 4 + 3] = 199;
    expect(changedArea(picture(), after, W, H)).toEqual({ x: 6, y: 4, width: 1, height: 2 });
  });
});

describe("a moving WebP", () => {
  const still = (...data: number[]) => webp(["VP8 ", Uint8Array.from(data)]);
  const u24 = (bytes: Uint8Array, at: number) => bytes[at] | (bytes[at + 1] << 8) | (bytes[at + 2] << 16);
  /** Its parts, read by the letter of the format: a name of four letters, a length, the data, and a byte to make it even. */
  const partsOf = (file: Uint8Array) => {
    const view = new DataView(file.buffer, file.byteOffset, file.length);
    expect([ascii(file, 0, 4), view.getUint32(4, true), ascii(file, 8, 4)]).toEqual(["RIFF", file.length - 8, "WEBP"]);
    const parts: { name: string; data: Uint8Array }[] = [];
    for (let at = 12; at < file.length; ) {
      const size = view.getUint32(at + 4, true);
      parts.push({ name: ascii(file, at, 4), data: file.subarray(at + 8, at + 8 + size) });
      at += 8 + size + (size % 2);
    }
    return parts;
  };

  it("says how large it is, how often it runs, and where and how long each frame stands", () => {
    const parts = partsOf(
      movingWebp(
        [
          { x: 0, y: 0, width: 300, height: 200, time: 80, file: still(1, 2, 3) },
          { x: 24, y: 60, width: 49, height: 50, time: 1500.4, file: still(4, 5) },
        ],
        300,
        200,
        3,
      ),
    );
    expect(parts.map(({ name }) => name)).toEqual(["VP8X", "ANIM", "ANMF", "ANMF"]);
    const [head, times, , second] = parts.map(({ data }) => data);
    // Moves, and has no transparency.
    expect(head[0]).toBe(0x02);
    expect([u24(head, 4) + 1, u24(head, 7) + 1]).toEqual([300, 200]);
    expect([...times]).toEqual([0, 0, 0, 0, 3, 0]);
    // Places are counted in steps of two.
    expect([u24(second, 0) * 2, u24(second, 3) * 2, u24(second, 6) + 1, u24(second, 9) + 1, u24(second, 12)]).toEqual([24, 60, 49, 50, 1500]);
    expect(ascii(second, 16, 4)).toBe("VP8 ");
    expect([...second.subarray(24)]).toEqual([4, 5]);
  });

  it("says so when a frame is see-through", () => {
    const clear = webp(["VP8X", new Uint8Array(10)], ["ALPH", Uint8Array.of(1)], ["VP8 ", Uint8Array.of(1, 2)]);
    const lossless = (alpha: number) => webp(["VP8L", Uint8Array.of(0x2f, 0, 0, 0, alpha, 0)]);
    const flagOf = (file: Uint8Array) => partsOf(movingWebp([{ x: 0, y: 0, width: 2, height: 2, time: 100, file }], 2, 2, 0))[0].data[0];
    expect([clear, lossless(0x10), lossless(0), still(1)].map(flagOf)).toEqual([0x12, 0x12, 0x02, 0x02]);
  });
});
