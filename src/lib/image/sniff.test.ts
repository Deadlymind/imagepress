import { describe, expect, it } from "vitest";
import { segment } from "../../../scripts/exif.mjs";
import { writeGif, writePng } from "../../../scripts/pictures.mjs";
import { avif, avifOfSize, bytesOf, exif, gif, jpeg, png, webp, XMP } from "./fixtures";
import { sizeInside } from "./size";
import { sniff, whyNot } from "./sniff";

const latin = (text: string) => bytesOf(Buffer.from(text, "latin1"));
/** The first box of a file from the family of AVIF and HEIC, with these brands. */
const brands = (...names: string[]) => bytesOf(Buffer.concat([Buffer.from([0, 0, 0, 12 + names.length * 4]), Buffer.from("ftyp"), Buffer.from(names[0]), Buffer.alloc(4), Buffer.from(names.slice(1).join("")), Buffer.alloc(20)]));
const bmp = (width: number, height: number) => {
  const file = Buffer.alloc(60);
  file.write("BM");
  file.writeInt32LE(width, 18);
  file.writeInt32LE(height, 22);
  return bytesOf(file);
};

describe("what a file really is", () => {
  it("is read from its first bytes", () => {
    const files: [Uint8Array, ReturnType<typeof sniff>][] = [
      [jpeg(), "jpeg"],
      [png(), "png"],
      [webp(["VP8 ", new Uint8Array(8)]), "webp"],
      [gif(1), "gif"],
      [avif(exif(), XMP), "avif"],
      [bmp(3, 2), "bmp"],
      [brands("mif1", "miaf", "avif"), "avif"],
      [brands("heic", "mif1", "heic"), "heic"],
      [brands("mif1", "heic"), "heic"],
      [brands("isom", "mp42"), null],
      [latin("II*\0rest of it"), "tiff"],
      [latin("MM\0*rest of it"), "tiff"],
      [latin("8BPS\0\u0001"), "psd"],
      [new Uint8Array(0), "empty"],
      [latin("%PDF-1.7"), null],
    ];
    for (const [bytes, kind] of files) expect(sniff(bytes), String(kind)).toBe(kind);
  });

  it("knows an SVG with something in front of it, and does not take a web page for one", () => {
    for (const front of ["", "\ufeff ", '<?xml version="1.0"?>\n', "<!-- made by hand, with <svg> in it -->", '<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd">\n', '<?xml version="1.0"?><!DOCTYPE svg [<!ENTITY a "b">]><!-- x -->']) {
      expect(sniff(new TextEncoder().encode(`${front}<svg xmlns="http://www.w3.org/2000/svg"/>`)), front).toBe("svg");
    }
    expect(sniff(latin('<svg:svg xmlns:svg="http://www.w3.org/2000/svg"/>'))).toBe("svg");
    for (const page of ["<!DOCTYPE html><html><svg/></html>", "<html><svg/></html>", "<svgx/>", "an <svg> in a text"]) expect(sniff(latin(page)), page).toBeNull();
  });

  it("says in plain words why a file does not open", async () => {
    const why = (bytes: Uint8Array) => whyNot(new Blob([Uint8Array.from(bytes)]));
    expect(await why(new Uint8Array(0))).toBe("This file is empty.");
    expect(await why(brands("heic", "mif1"))).toContain("HEIC");
    expect(await why(latin("II*\0"))).toContain("TIFF");
    expect(await why(latin("hello there"))).toBe("This file is not an image the browser can open.");
    expect(await why(bmp(400, 300))).toContain("damaged");
    expect(await why(bmp(12_000, 9000))).toBe("12000 × 9000 px is more than this browser can open.");
    expect(await why(bmp(17_000, 10))).toBe("17000 × 10 px is more than this browser can open.");
  });
});

describe("how large a picture is", () => {
  /** The frame header of a JPEG: eight bits, height, width, three colours. */
  const frame = (marker: number, width: number, height: number) => segment(marker, Buffer.from([8, height >> 8, height & 255, width >> 8, width & 255, 3]));
  const extended = Uint8Array.of(0, 0, 0, 0, 0x5f, 0x09, 0, 0x3f, 0x06, 0);

  it("is found in the head of every format", () => {
    const files: [string, Uint8Array, number, number][] = [
      ["png", bytesOf(writePng({ width: 301, height: 7, paint: () => [0, 0, 0, 0] })), 301, 7],
      ["gif", bytesOf(writeGif({ width: 260, height: 3, frames: 1, colours: [], paint: () => 0 })), 260, 3],
      ["jpeg", jpeg(frame(0xffc0, 4032, 3024)), 4032, 3024],
      // The table of a progressive one lies between the headers, and has a marker of the same family.
      ["progressive jpeg", jpeg(segment(0xffc4, Buffer.alloc(20)), frame(0xffc2, 640, 480)), 640, 480],
      // 0x95f and 0x63f, each one less than the size.
      ["webp with a header", webp(["VP8X", extended]), 2400, 1600],
      ["webp", webp(["VP8 ", Uint8Array.of(0, 0, 0, 0x9d, 1, 0x2a, 0x40, 0x46, 0x10, 0x40)]), 1600, 16],
      // 14 bits each: 499 and 299 as 0x01f3 and 0x012b.
      ["lossless webp", webp(["VP8L", Uint8Array.of(0x2f, 0xf3, 0xc1, 0x4a, 0, 0)]), 500, 300],
      ["avif", avifOfSize([160, 120], [4000, 3000], [512, 512]), 4000, 3000],
      ["bmp", bmp(90, -40), 90, 40],
    ];
    for (const [name, bytes, width, height] of files) expect(sizeInside(bytes), name).toEqual({ width, height });
  });

  it("is not made up", () => {
    for (const bytes of [new Uint8Array(0), latin("GIF8"), latin("BM"), jpeg(), webp(["VP8X", new Uint8Array(0)]), avif(exif(), XMP), latin("<svg width='9' height='9'/>")]) expect(sizeInside(bytes)).toBeNull();
  });
});
