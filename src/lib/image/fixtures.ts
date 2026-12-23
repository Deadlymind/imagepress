/** Small made-up files for the unit tests: real containers around pictures nobody has to decode. */
import { join, pngChunk } from "./containers";
import { exifSegment, makeExif, segment, withSegments } from "../../../scripts/exif.mjs";

const latin = (text: string) => Uint8Array.from(text, (letter) => letter.charCodeAt(0));
export const bytesOf = (data: ArrayLike<number>) => Uint8Array.from(data);

export const FACTS = {
  make: "Pinhole & Sons",
  model: "Model Nine",
  serial: "PS9-004417",
  lens: "35 mm f/2",
  software: "Darkroom 4.2",
  author: "Olive Aperture",
  caption: "Ours is the yellow one",
  taken: "2026:03:07 17:42:10",
  exposure: [1, 60],
  aperture: 2.8,
  iso: 800,
  focalLength: 35,
  place: { latitude: 67.90214, longitude: 14.00387, altitude: 3 },
};
export const exif = (facts: object = FACTS) => bytesOf(makeExif(facts));

/** Start, JFIF header, tables, picture data with an escaped 0xff and a restart mark, end. */
const jfif = segment(0xffe0, Buffer.from("JFIF\0\x01\x01\0\0\x01\0\x01\0\0", "latin1"));
const table = segment(0xffdb, Buffer.alloc(65, 16));
const scan = Buffer.concat([segment(0xffda, Buffer.from([1, 1, 0, 0, 63, 0])), Buffer.from([1, 2, 0xff, 0, 3, 0xff, 0xd0, 4, 0xff, 0xd9])]);
const plainJpeg = Buffer.concat([Buffer.from([0xff, 0xd8]), jfif, table, scan]);

export const icc = segment(0xffe2, Buffer.from("ICC_PROFILE\0\x01\x01profile", "latin1"));
export const adobe = segment(0xffee, Buffer.from("Adobe\0d\0\0\0\0\x01", "latin1"));
export const comment = (text: string) => segment(0xfffe, Buffer.from(text));
export const xmpSegment = (xmp: string) => segment(0xffe1, Buffer.from(`http://ns.adobe.com/xap/1.0/\0${xmp}`));
export const iptcSegment = (fields: readonly [number, string][]) => {
  const records = Buffer.concat(fields.map(([id, text]) => Buffer.concat([Buffer.from([0x1c, 2, id, text.length >> 8, text.length & 255]), Buffer.from(text)])));
  const size = Buffer.alloc(4);
  size.writeUInt32BE(records.length);
  return segment(0xffed, Buffer.concat([Buffer.from("Photoshop 3.0\0" + "8BIM\x04\x04\0\0", "latin1"), size, records, Buffer.alloc(records.length % 2)]));
};
export const credentials = segment(0xffeb, Buffer.from("JP\0\x01\0\0\0\x01\0\0\0\x20jumbjumdc2pa", "latin1"));

export const jpeg = (...segments: Buffer[]) => bytesOf(withSegments(plainJpeg, ...segments));
export const jpegWithExif = (facts: object = FACTS) => jpeg(exifSegment(makeExif(facts)));

const signature = Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
export const png = (...chunks: [string, Uint8Array][]) =>
  join([signature, pngChunk("IHDR", new Uint8Array(13)), ...chunks.map(([type, data]) => pngChunk(type, data)), pngChunk("IDAT", Uint8Array.of(1, 2, 3)), pngChunk("IEND", new Uint8Array(0))]);
export const pngText = (keyword: string, text: string): [string, Uint8Array] => ["tEXt", latin(`${keyword}\0${text}`)];
export const pngLongText = (keyword: string, text: string): [string, Uint8Array] => ["iTXt", join([latin(`${keyword}\0\0\0\0\0`), new TextEncoder().encode(text)])];

export function webp(...chunks: [string, Uint8Array][]): Uint8Array {
  const parts = chunks.map(([type, data]) => {
    const part = new Uint8Array(8 + data.length + (data.length % 2));
    part.set(latin(type));
    new DataView(part.buffer).setUint32(4, data.length, true);
    part.set(data, 8);
    return part;
  });
  const whole = join([latin("RIFF"), new Uint8Array(4), latin("WEBP"), ...parts]);
  new DataView(whole.buffer).setUint32(4, whole.length - 8, true);
  return whole;
}

/** A GIF of two colours with so many frames, a note, a loop mark, and a palette of its own in every second frame. */
export function gif(frames: number): Uint8Array {
  const data = Uint8Array.of(2, 2, 0x4c, 0x01, 0);
  const frame = (index: number) => {
    const own = index % 2 === 1;
    return join([Uint8Array.of(0x21, 0xf9, 4, 0, 10, 0, 0, 0), Uint8Array.of(0x2c, 0, 0, 0, 0, 1, 0, 1, 0, own ? 0x80 : 0), new Uint8Array(own ? 6 : 0).fill(0x2c), data]);
  };
  return join([
    latin("GIF89a"),
    Uint8Array.of(1, 0, 1, 0, 0x81, 0, 0),
    new Uint8Array(12).fill(0x2c),
    Uint8Array.of(0x21, 0xff, 11),
    latin("NETSCAPE2.0"),
    Uint8Array.of(3, 1, 0, 0, 0),
    Uint8Array.of(0x21, 0xfe, 5),
    latin("hello"),
    Uint8Array.of(0),
    ...Array.from({ length: frames }, (_, index) => frame(index)),
    Uint8Array.of(0x3b),
  ]);
}

const box = (type: string, ...content: Uint8Array[]) => {
  const body = join(content);
  const head = new Uint8Array(8);
  new DataView(head.buffer).setUint32(0, body.length + 8);
  head.set(latin(type), 4);
  return join([head, body]);
};
const u16 = (n: number) => Uint8Array.of(n >> 8, n & 255);
const u32 = (n: number) => Uint8Array.of(n >>> 24, (n >> 16) & 255, (n >> 8) & 255, n & 255);

/** An AVIF with a picture item, an EXIF item and an XMP item, laid out as encoders do. */
export function avif(tiff: Uint8Array, xmp: string): Uint8Array {
  const picture = Uint8Array.of(9, 9, 9, 9);
  const exifItem = join([u32(0), tiff]);
  const xmpItem = new TextEncoder().encode(xmp);
  const entry = (id: number, type: string, rest = "") => box("infe", Uint8Array.of(2, 0, 0, 0), u16(id), u16(0), latin(`${type}\0${rest}`));
  const build = (at: number) => {
    const place = (id: number, start: number, length: number) => join([u16(id), u16(0), u16(1), u32(start), u32(length)]);
    const meta = box(
      "meta",
      u32(0),
      box("hdlr", new Uint8Array(24)),
      box("iinf", u32(0), u16(3), entry(1, "av01"), entry(2, "Exif"), entry(3, "mime", "application/rdf+xml\0")),
      box("iloc", u32(0), Uint8Array.of(0x44, 0), u16(3), place(1, at, picture.length), place(2, at + picture.length, exifItem.length), place(3, at + picture.length + exifItem.length, xmpItem.length)),
    );
    return join([box("ftyp", latin("avif"), u32(0), latin("avifmif1")), meta]);
  };
  // The places are known once the size of the boxes in front is.
  const front = build(0).length + 8;
  return join([build(front), box("mdat", picture, exifItem, xmpItem)]);
}

/** An AVIF that only says how large its pictures are: the picture itself, a small copy and so on. */
export const avifOfSize = (...sizes: readonly (readonly [width: number, height: number])[]) =>
  join([box("ftyp", latin("avif"), u32(0), latin("mif1avif")), box("meta", u32(0), box("hdlr", new Uint8Array(24)), box("iprp", box("ipco", ...sizes.map(([width, height]) => box("ispe", u32(0), u32(width), u32(height))))))]);

/** An AVIF in which nothing stands but what it says about its colours. */
export const avifWithColours = (...content: Uint8Array[]) =>
  join([box("ftyp", latin("avif"), u32(0), latin("avifmif1")), box("meta", u32(0), box("hdlr", new Uint8Array(24)), box("iprp", box("ipco", box("ispe", new Uint8Array(12)), box("colr", ...content))))]);
/** The short form: numbers for the set of colours, its curve and its matrix. */
export const nclx = (colours: number) => join([latin("nclx"), u16(colours), u16(13), u16(6), Uint8Array.of(0x80)]);

/** A colour profile that only knows where its red lies. */
export function profile(red: number): Uint8Array {
  const bytes = new Uint8Array(164);
  const view = new DataView(bytes.buffer);
  bytes.set(latin("RGB "), 16);
  view.setUint32(128, 1);
  bytes.set(latin("rXYZ"), 132);
  view.setUint32(136, 144);
  view.setUint32(140, 20);
  bytes.set(latin("XYZ "), 144);
  view.setInt32(152, Math.round(red * 65536));
  return bytes;
}

export const XMP = `<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF><rdf:Description tiff:Make="Pinhole &amp; Sons" tiff:Model="Model Nine"
 exif:GPSLatitude="67,54.1284N" exif:GPSLongitude="14,0.2322E" exif:DateTimeOriginal="2026-03-07T17:42:10" xmp:CreatorTool="Darkroom 4.2" photoshop:City="Kabelsund">
 <dc:creator><rdf:Seq><rdf:li>Olive Aperture</rdf:li></rdf:Seq></dc:creator>
 <dc:description><rdf:Alt><rdf:li xml:lang="x-default">Ours is the yellow one</rdf:li></rdf:Alt></dc:description>
</rdf:Description></rdf:RDF></x:xmpmeta>`;
