import { describe, expect, it } from "vitest";
import { exifSegment, makeExif } from "../../../scripts/exif.mjs";
import { writeApng, writePng } from "../../../scripts/pictures.mjs";
import { isAnimated } from "./animation";
import { readBytes } from "./contents";
import { ascii, crc32 } from "./containers";
import { readExif } from "./exif";
import * as make from "./fixtures";
import { withoutContents, withoutProfile } from "./strip";

const FACTS = {
  camera: "Pinhole & Sons Model Nine",
  lens: "35 mm f/2",
  serial: "PS9-004417",
  taken: "2026-03-07T17:42:10",
  exposure: "1/60 s, f/2.8, ISO 800, 35 mm",
  author: "Olive Aperture",
  software: "Darkroom 4.2",
  caption: "Ours is the yellow one",
};
const contains = (bytes: Uint8Array, text: string) => ascii(bytes, 0, bytes.length).includes(text);
const clean = (bytes: Uint8Array) => {
  const result = withoutContents(bytes);
  if (!result) throw new Error("There was nothing to take out.");
  return result;
};

describe("reading what a photo says", () => {
  it("finds camera, date, exposure, owner and place in EXIF", () => {
    const contents = readBytes(make.jpegWithExif());
    expect(contents).toMatchObject({ ...FACTS, orientation: 1, blocks: ["exif"] });
    expect(contents?.place?.latitude).toBeCloseTo(67.90214, 4);
    expect(contents?.place?.longitude).toBeCloseTo(14.00387, 4);
    expect(contents?.place?.altitude).toBeCloseTo(3, 1);
  });

  it("knows south from north and west from east", () => {
    const place = readBytes(make.jpegWithExif({ place: { latitude: -33.45, longitude: -70.66 } }))?.place;
    expect(place?.latitude).toBeCloseTo(-33.45, 4);
    expect(place?.longitude).toBeCloseTo(-70.66, 4);
  });

  it("reads both byte orders", () => {
    // Little endian: "II", 42, the directory at 8, one field: orientation 6.
    expect(readExif(Uint8Array.of(0x49, 0x49, 42, 0, 8, 0, 0, 0, 1, 0, 0x12, 0x01, 3, 0, 1, 0, 0, 0, 6, 0, 0, 0, 0, 0, 0, 0))?.orientation).toBe(6);
  });

  it("does not take zeros for a place or a date", () => {
    expect(readBytes(make.jpegWithExif({ make: "X", place: { latitude: 0, longitude: 0 } }))?.place).toBeUndefined();
    expect(readBytes(make.jpegWithExif({ make: "X", taken: "0000:00:00 00:00:00" }))?.taken).toBeUndefined();
  });

  it("says a maker only once", () => {
    expect(readBytes(make.jpegWithExif({ make: "Canon", model: "Canon R0" }))?.camera).toBe("Canon R0");
  });

  it("finds nothing in a plain file, and only says the turn of a turned one", () => {
    expect(readBytes(make.jpeg())?.blocks).toEqual([]);
    const turned = readBytes(make.jpegWithExif({ orientation: 6 }));
    expect(turned?.blocks).toEqual([]);
    expect(turned?.orientation).toBe(6);
  });

  it("reads XMP, IPTC, comments and content credentials", () => {
    expect(readBytes(make.jpeg(make.xmpSegment(make.XMP)))).toMatchObject({ camera: FACTS.camera, taken: FACTS.taken, author: FACTS.author, caption: FACTS.caption, software: FACTS.software, placeName: "Kabelsund", blocks: ["xmp"] });
    expect(readBytes(make.jpeg(make.xmpSegment(make.XMP)))?.place?.latitude).toBeCloseTo(67.90214, 4);
    expect(readBytes(make.jpeg(make.iptcSegment([[80, "Olive Aperture"], [90, "Kabelsund"], [101, "Fjordland"], [120, "Low tide"]])))).toMatchObject({ author: "Olive Aperture", placeName: "Kabelsund, Fjordland", caption: "Low tide", blocks: ["iptc"] });
    expect(readBytes(make.jpeg(make.comment("made in a hurry")))).toMatchObject({ caption: "made in a hurry", blocks: ["comment"] });
    expect(readBytes(make.jpeg(make.credentials))?.blocks).toEqual(["credentials"]);
  });

  it("notices what hangs behind the picture", () => {
    const film = new Uint8Array(5000).fill(7);
    const photo = make.jpeg();
    const motion = new Uint8Array(photo.length + film.length);
    motion.set(photo);
    motion.set(film, photo.length);
    expect(readBytes(motion)).toMatchObject({ attachedBytes: 5000, blocks: ["attached"] });
    expect(clean(motion)).toEqual(photo);
  });

  it("reads PNG texts, among them the prompt of a picture generator", () => {
    const file = make.png(make.pngText("Software", "Darkroom 4.2"), make.pngLongText("parameters", "a fjord, blue hour, steps: 30"), ["eXIf", make.exif({ author: "Olive Aperture" })]);
    expect(readBytes(file)).toMatchObject({ software: "Darkroom 4.2", notes: "parameters: a fjord, blue hour, steps: 30", author: "Olive Aperture", blocks: ["text", "exif"] });
  });

  it("reads WebP and AVIF", () => {
    expect(readBytes(make.webp(["VP8X", new Uint8Array(10)], ["VP8 ", Uint8Array.of(1, 2, 3)], ["EXIF", make.exif()], ["XMP ", new TextEncoder().encode(make.XMP)]))).toMatchObject({ ...FACTS, blocks: ["exif", "xmp"] });
    expect(readBytes(make.avif(make.exif(), make.XMP))).toMatchObject({ ...FACTS, blocks: ["exif", "xmp"] });
  });

  it("survives damaged and foreign files", () => {
    expect(readBytes(new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'/>"))).toBeNull();
    const photo = make.jpegWithExif();
    for (let length = 0; length < photo.length; length += 7) expect(() => readBytes(photo.subarray(0, length))).not.toThrow();
    for (let at = 20; at < photo.length; at += 11) {
      const broken = Uint8Array.from(photo);
      broken[at] = 0xff;
      expect(() => readBytes(broken)).not.toThrow();
    }
  });
});

describe("taking it out", () => {
  it("empties a JPEG but keeps its colours and its tables", () => {
    const file = make.jpeg(exifSegment(makeExif(make.FACTS)), make.xmpSegment(make.XMP), make.iptcSegment([[80, "Olive Aperture"]]), make.credentials, make.comment("hi"), make.icc, make.adobe);
    const result = clean(file);
    expect(readBytes(result)?.blocks).toEqual([]);
    expect(contains(result, "Olive")).toBe(false);
    expect(contains(result, "ICC_PROFILE")).toBe(true);
    expect(contains(result, "Adobe")).toBe(true);
    // What is left is the plain picture with the two blocks that decide its colours.
    expect(result.length).toBe(make.jpeg(make.icc, make.adobe).length);
  });

  it("keeps the note that says which way is up", () => {
    const result = clean(make.jpegWithExif({ ...make.FACTS, orientation: 6 }));
    expect(readBytes(result)).toMatchObject({ orientation: 6, blocks: [] });
    expect(contains(result, "Olive")).toBe(false);
  });

  it("takes out blocks that are too damaged to be read", () => {
    const broken = make.jpeg(exifSegment(Buffer.from("MM\0\x2aOlive Aperture was here, and the rest is lost")));
    expect(contains(clean(broken), "Olive")).toBe(false);
  });

  it("has nothing to do for a clean file", () => {
    expect(withoutContents(make.jpeg())).toBeNull();
    expect(withoutContents(make.png())).toBeNull();
  });

  it("empties a PNG and leaves a valid file", () => {
    const result = clean(make.png(make.pngText("Author", "Olive Aperture"), ["gAMA", Uint8Array.of(0, 0, 177, 143)], ["eXIf", make.exif({ ...make.FACTS, orientation: 3 })]));
    expect(readBytes(result)).toMatchObject({ orientation: 3, blocks: [] });
    expect(contains(result, "gAMA")).toBe(true);
    expect(contains(result, "Olive")).toBe(false);
  });

  it("empties a WebP and corrects its header", () => {
    const flags = new Uint8Array(10);
    flags[0] = 0x2c; // colour profile, EXIF and XMP
    const result = clean(make.webp(["VP8X", flags], ["ICCP", Uint8Array.of(1, 2)], ["VP8 ", Uint8Array.of(1, 2, 3)], ["EXIF", make.exif()], ["XMP ", new TextEncoder().encode(make.XMP)]));
    expect(readBytes(result)?.blocks).toEqual([]);
    expect(result[20]).toBe(0x20);
    expect(new DataView(result.buffer).getUint32(4, true)).toBe(result.length - 8);
  });

  it("blanks the blocks of an AVIF without moving the picture", () => {
    const file = make.avif(make.exif(), make.XMP);
    const result = clean(file);
    expect(result.length).toBe(file.length);
    expect(readBytes(result)?.blocks).toEqual([]);
    expect(contains(result, "Olive")).toBe(false);
  });

  it("empties a GIF of its notes, and lets it run as before", () => {
    const film = make.gif(3);
    expect(readBytes(film)).toMatchObject({ caption: "hello", blocks: ["comment"] });
    const result = clean(film);
    expect(contains(result, "hello")).toBe(false);
    expect(contains(result, "NETSCAPE2.0")).toBe(true);
    // The note takes two bytes of mark, one of length, five letters and an end.
    expect(result.length).toBe(film.length - 9);
    expect(isAnimated(result)).toBe(true);
    expect(withoutContents(result)).toBeNull();
  });

  it("keeps the frames that are there in a GIF that was cut off", () => {
    const film = make.gif(4);
    const result = clean(film.subarray(0, film.length - 8));
    expect(contains(result, "hello")).toBe(false);
    expect(isAnimated(result)).toBe(true);
    expect(result.length).toBe(film.length - 8 - 9);
  });

  it("takes the usual colour profile out of what a browser wrote, and nothing else", () => {
    expect(withoutProfile(make.jpeg(make.icc, make.adobe))).toEqual(make.jpeg(make.adobe));
    expect(withoutProfile(make.jpeg())).toBeNull();
    const picture: [string, Uint8Array] = ["VP8 ", Uint8Array.of(1, 2, 3)];
    const flags = (first: number) => Uint8Array.from({ length: 10 }, (_, at) => (at ? at : first));
    // With only the picture left, the long header has nothing to say any more.
    expect(withoutProfile(make.webp(["VP8X", flags(0x20)], ["ICCP", Uint8Array.of(9, 9)], picture))).toEqual(make.webp(picture));
    expect(withoutProfile(make.webp(["VP8X", flags(0x30)], ["ICCP", Uint8Array.of(9, 9)], ["ALPH", Uint8Array.of(5)], picture))).toEqual(make.webp(["VP8X", flags(0x10)], ["ALPH", Uint8Array.of(5)], picture));
    expect(withoutProfile(make.webp(picture))).toBeNull();
    expect(withoutProfile(make.png())).toBeNull();
  });

  it("writes PNG checksums that are right", () => {
    expect(crc32(new TextEncoder().encode("IEND"))).toBe(0xae426082);
  });
});

describe("noticing that a picture moves", () => {
  it("counts the frames of a GIF", () => {
    expect(isAnimated(make.gif(1))).toBe(false);
    expect(isAnimated(make.gif(2))).toBe(true);
    const still = { width: 9, height: 7, paint: (x: number, y: number) => [x * 20, y * 20, 90, 255] };
    expect(isAnimated(writePng(still))).toBe(false);
    expect(isAnimated(writeApng({ ...still, frames: 2 }))).toBe(true);
    expect(isAnimated(make.gif(12))).toBe(true);
  });

  it("sees the marks of an animated PNG, WebP and AVIF", () => {
    expect(isAnimated(make.png())).toBe(false);
    expect(isAnimated(make.png(["acTL", new Uint8Array(8)]))).toBe(true);
    const flags = (first: number) => Uint8Array.from({ length: 10 }, (_, at) => (at ? 0 : first));
    expect(isAnimated(make.webp(["VP8X", flags(0x2c)], ["VP8 ", Uint8Array.of(1, 2)]))).toBe(false);
    expect(isAnimated(make.webp(["VP8X", flags(0x02)], ["ANIM", new Uint8Array(6)]))).toBe(true);
    expect(isAnimated(make.avif(make.exif(), make.XMP))).toBe(false);
    expect(isAnimated(Uint8Array.from(make.avif(make.exif(), make.XMP), (byte, at) => (at === 11 ? 0x73 : byte)))).toBe(true);
    expect(isAnimated(make.jpeg())).toBe(false);
  });

  it("does not run away with a damaged GIF", () => {
    const film = make.gif(3);
    for (let length = 0; length < film.length; length += 1) expect(() => isAnimated(film.subarray(0, length))).not.toThrow();
    for (let at = 6; at < film.length; at += 1) {
      const broken = Uint8Array.from(film);
      broken[at] = 0xff;
      expect(() => isAnimated(broken)).not.toThrow();
    }
  });
});
