/**
 * Takes everything out of a picture file that is not the picture, without touching a single pixel.
 *
 * It is needed for images that are handed back as they were because pressing would not make them
 * smaller. The colour profile stays, since the picture would look different without it, and so does
 * the note that says which way is up.
 */
import { ascii, gifBlocks, isGif, isHeif, isJpeg, isPng, isWebp, jpegEnd, jpegSegments, join, pngChunk, pngChunks, startsWith, webpChunks, webpFile } from "./containers";
import { orientationExif } from "./exif";
import { heifItems } from "./heif";
import { readBytes } from "./contents";

const PNG_KEEP = new Set(["IHDR", "PLTE", "IDAT", "IEND", "tRNS", "cHRM", "gAMA", "iCCP", "sBIT", "sRGB", "cICP", "mDCV", "cLLI", "bKGD", "hIST", "pHYs", "sPLT", "acTL", "fcTL", "fdAT"]);
const WEBP_KEEP = new Set(["VP8X", "VP8 ", "VP8L", "ALPH", "ANIM", "ANMF", "ICCP"]);
const latin = (text: string) => Uint8Array.from(text, (letter) => letter.charCodeAt(0));

function stripJpeg(bytes: Uint8Array, orientation: number): Uint8Array<ArrayBuffer> {
  const { segments, picture } = jpegSegments(bytes);
  const keep = segments.filter(({ marker, data }) => {
    // APP0 is the JPEG's own header, but a second one may hold a small copy of the picture.
    if (marker === 0xe0) return startsWith(data, "JFIF");
    if (marker === 0xe2) return startsWith(data, "ICC_PROFILE");
    if (marker === 0xee) return startsWith(data, "Adobe");
    return !((marker >= 0xe1 && marker <= 0xef) || marker === 0xfe);
  });
  const upright: Uint8Array[] = [];
  if (orientation > 1) {
    const body = join([latin("Exif\0\0"), orientationExif(orientation)]);
    upright.push(Uint8Array.of(0xff, 0xe1, (body.length + 2) >> 8, (body.length + 2) & 255), body);
  }
  const slice = ({ start, end }: { start: number; end: number }) => bytes.subarray(start, end);
  const header = keep.filter(({ marker }) => marker === 0xe0);
  const rest = keep.filter(({ marker }) => marker !== 0xe0);
  return join([bytes.subarray(0, 2), ...header.map(slice), ...upright, ...rest.map(slice), bytes.subarray(picture, jpegEnd(bytes, picture))]);
}

function stripPng(bytes: Uint8Array, orientation: number): Uint8Array<ArrayBuffer> {
  const parts: Uint8Array[] = [bytes.subarray(0, 8)];
  for (const { type, start, end } of pngChunks(bytes)) {
    if (!PNG_KEEP.has(type)) continue;
    parts.push(bytes.subarray(start, end));
    if (type === "IHDR" && orientation > 1) parts.push(pngChunk("eXIf", orientationExif(orientation)));
  }
  return join(parts);
}

function stripWebp(bytes: Uint8Array, orientation: number): Uint8Array<ArrayBuffer> {
  const chunks = webpChunks(bytes);
  const parts: Uint8Array[] = [bytes.subarray(0, 12), ...chunks.filter(({ type }) => WEBP_KEEP.has(type)).map(({ start, end }) => bytes.subarray(start, end))];
  const extended = chunks.some(({ type }) => type === "VP8X");
  if (orientation > 1 && extended) {
    const exif = orientationExif(orientation);
    const head = new Uint8Array(8);
    head.set(latin("EXIF"));
    new DataView(head.buffer).setUint32(4, exif.length, true);
    parts.push(head, exif);
  }
  const whole = join(parts);
  const view = new DataView(whole.buffer);
  view.setUint32(4, whole.length - 8, true);
  // The extended header has a flag for each kind of block: 0x08 EXIF, 0x04 XMP.
  if (ascii(whole, 12, 4) === "VP8X") whole[20] = (whole[20] & ~0x0c) | (orientation > 1 ? 0x08 : 0);
  return whole;
}

/** How often an animation runs, and what its colours mean. All other programs only leave notes. */
const GIF_PROGRAMS = new Set(["NETSCAPE2.0", "ANIMEXTS1.0", "ICCRGBG1012"]);

function stripGif(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  const { head, blocks, end } = gifBlocks(bytes);
  const keep = blocks.filter(({ kind, name }) => (kind === "application" ? GIF_PROGRAMS.has(name) : kind !== "comment"));
  // A file that was cut off ends in the middle of a frame. Browsers show the part that is there.
  const rest = bytes[end] === 0x2c ? bytes.subarray(end) : Uint8Array.of(0x3b);
  return join([bytes.subarray(0, head), ...keep.map(({ start, end: to }) => bytes.subarray(start, to)), rest]);
}

/** AVIF points at its parts by position, so the blocks are blanked where they are. */
function stripHeif(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  const whole = join([bytes]);
  for (const { ranges } of heifItems(bytes)) for (const { start, end } of ranges) whole.fill(0, start, end);
  return whole;
}

const same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((byte, index) => byte === b[index]);

/**
 * The same picture without the baggage, or null when there is nothing to take out. It does not ask
 * the reader what is there: a block that is too damaged to be read still goes.
 */
export function withoutContents(bytes: Uint8Array): Uint8Array<ArrayBuffer> | null {
  const orientation = readBytes(bytes)?.orientation ?? 1;
  const strip = isJpeg(bytes) ? stripJpeg : isPng(bytes) ? stripPng : isWebp(bytes) ? stripWebp : isGif(bytes) ? stripGif : isHeif(bytes) ? stripHeif : null;
  const clean = strip?.(bytes, orientation);
  return !clean || same(clean, bytes) ? null : clean;
}

/**
 * A JPEG or WebP without the profile that Chrome puts into every one. It names the usual colours, which is what
 * everybody assumes without it, and in a small picture its 500 bytes are half of the file.
 */
export function withoutProfile(bytes: Uint8Array): Uint8Array<ArrayBuffer> | null {
  if (isJpeg(bytes)) {
    const { segments } = jpegSegments(bytes);
    const profiles = segments.filter(({ marker, data }) => marker === 0xe2 && startsWith(data, "ICC_PROFILE"));
    if (!profiles.length) return null;
    const parts: Uint8Array[] = [];
    let from = 0;
    for (const { start, end } of profiles) {
      parts.push(bytes.subarray(from, start));
      from = end;
    }
    return join([...parts, bytes.subarray(from)]);
  }
  if (!isWebp(bytes)) return null;
  const chunks = webpChunks(bytes);
  if (!chunks.some(({ type }) => type === "ICCP")) return null;
  const rest = chunks.filter(({ type }) => type !== "ICCP");
  // With nothing left but the picture itself, the short form of the file will do.
  const [picture, ...more] = rest.filter(({ type }) => type !== "VP8X");
  if (picture && !more.length) return webpFile([picture]);
  return webpFile(rest.map(({ type, data }) => (type === "VP8X" ? { type, data: Uint8Array.from(data, (byte, i) => (i ? byte : byte & ~0x20)) } : { type, data })));
}
