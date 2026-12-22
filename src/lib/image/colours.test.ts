import { zlibSync } from "fflate";
import { describe, expect, it } from "vitest";
import { segment } from "../../../scripts/exif.mjs";
import { isWide } from "./colours";
import { avifWithColours, bytesOf, gif, jpeg, nclx, png, profile, webp } from "./fixtures";

const USUAL = profile(0.436);
const WIDE = profile(0.515);
/** A profile, spread over so many segments of a JPEG. */
const inJpeg = (icc: Uint8Array, count = 1) => {
  const size = Math.ceil(icc.length / count);
  return jpeg(...Array.from({ length: count }, (_, i) => segment(0xffe2, Buffer.concat([Buffer.from("ICC_PROFILE\0"), Buffer.from([i + 1, count]), icc.subarray(i * size, (i + 1) * size)]))));
};
const inPng = (icc: Uint8Array) => png(["iCCP", bytesOf([...Buffer.from("Display\0\0"), ...zlibSync(icc)])]);
const inAvif = (icc: Uint8Array) => avifWithColours(bytesOf(Buffer.from("prof")), icc);

describe("wide colours", () => {
  it("are found by the red of the profile, in every format", () => {
    for (const [name, put] of Object.entries({ jpeg: (icc: Uint8Array) => inJpeg(icc), "jpeg in two parts": (icc: Uint8Array) => inJpeg(icc, 2), png: inPng, webp: (icc: Uint8Array) => webp(["ICCP", icc]), avif: inAvif })) {
      expect(isWide(put(WIDE)), name).toBe(true);
      expect(isWide(put(USUAL)), name).toBe(false);
    }
  });

  it("are found by their number where a file has no profile", () => {
    expect(isWide(png(["cICP", Uint8Array.of(12, 13, 0, 1)]))).toBe(true);
    expect(isWide(png(["cICP", Uint8Array.of(1, 13, 0, 1)]))).toBe(false);
    expect(isWide(avifWithColours(nclx(9)))).toBe(true);
    expect(isWide(avifWithColours(nclx(1)))).toBe(false);
  });

  it("are not made up", () => {
    for (const file of [jpeg(), png(), webp(["VP8 ", new Uint8Array(4)]), gif(1), new Uint8Array(0), inJpeg(WIDE.subarray(0, 150)), png(["iCCP", bytesOf(Buffer.from("Display\0\0torn"))])]) expect(isWide(file)).toBe(false);
  });
});
