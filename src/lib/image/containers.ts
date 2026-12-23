/** Walks through the parts a JPEG, PNG, WebP or GIF file is made of. */

export interface JpegSegment {
  /** Second byte of the marker: 0xe1 for APP1. */
  marker: number;
  /** Start and end of the whole segment, marker included. */
  start: number;
  end: number;
  data: Uint8Array;
}

export const isJpeg = (b: Uint8Array) => b.length > 4 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
export const isPng = (b: Uint8Array) => b.length > 20 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;
export const isWebp = (b: Uint8Array) => b.length > 20 && ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 4) === "WEBP";
export const isGif = (b: Uint8Array) => b.length > 13 && ascii(b, 0, 4) === "GIF8";
export const isHeif = (b: Uint8Array) => b.length > 20 && ascii(b, 4, 4) === "ftyp";

export function ascii(bytes: Uint8Array, at: number, length: number): string {
  let text = "";
  for (let i = at; i < at + length && i < bytes.length; i += 1) text += String.fromCharCode(bytes[i]);
  return text;
}

export const startsWith = (data: Uint8Array, text: string) => ascii(data, 0, text.length) === text;

/** The segments before the picture data, and where the picture data starts. */
export function jpegSegments(bytes: Uint8Array): { segments: JpegSegment[]; picture: number } {
  const segments: JpegSegment[] = [];
  let p = 2;
  while (p + 4 <= bytes.length) {
    if (bytes[p] !== 0xff) break;
    const marker = bytes[p + 1];
    // Fill bytes between segments are allowed.
    if (marker === 0xff) {
      p += 1;
      continue;
    }
    if (marker === 0xda) return { segments, picture: p };
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
      p += 2;
      continue;
    }
    const length = (bytes[p + 2] << 8) | bytes[p + 3];
    const end = p + 2 + length;
    if (length < 2 || end > bytes.length) break;
    segments.push({ marker, start: p, end, data: bytes.subarray(p + 4, end) });
    p = end;
  }
  return { segments, picture: p };
}

/** Where the picture itself ends. Phones hang more pictures and even short films behind it. */
export function jpegEnd(bytes: Uint8Array, picture: number): number {
  let p = picture;
  while (p + 1 < bytes.length) {
    if (bytes[p] !== 0xff) {
      p += 1;
      continue;
    }
    const marker = bytes[p + 1];
    if (marker === 0xd9) return p + 2;
    // 0xff00 is a plain byte of the picture, 0xffd0 to 0xffd7 are marks inside it.
    if (marker === 0 || marker === 0xff || (marker >= 0xd0 && marker <= 0xd7)) {
      p += marker === 0xff ? 1 : 2;
      continue;
    }
    const length = ((bytes[p + 2] ?? 0) << 8) | (bytes[p + 3] ?? 0);
    p += 2 + Math.max(2, length);
  }
  return bytes.length;
}

export interface Chunk {
  type: string;
  start: number;
  end: number;
  data: Uint8Array;
}

export function pngChunks(bytes: Uint8Array): Chunk[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const chunks: Chunk[] = [];
  let p = 8;
  while (p + 12 <= bytes.length) {
    const length = view.getUint32(p);
    const end = p + 12 + length;
    if (end > bytes.length) break;
    const type = ascii(bytes, p + 4, 4);
    chunks.push({ type, start: p, end, data: bytes.subarray(p + 8, p + 8 + length) });
    p = end;
    if (type === "IEND") break;
  }
  return chunks;
}

export function webpChunks(bytes: Uint8Array): Chunk[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const chunks: Chunk[] = [];
  let p = 12;
  while (p + 8 <= bytes.length) {
    const length = view.getUint32(p + 4, true);
    // Odd chunks are padded to an even length.
    const end = Math.min(bytes.length, p + 8 + length + (length % 2));
    if (p + 8 + length > bytes.length) break;
    chunks.push({ type: ascii(bytes, p, 4), start: p, end, data: bytes.subarray(p + 8, p + 8 + length) });
    p = end;
  }
  return chunks;
}

/** A WebP file made of these chunks. */
export function webpFile(chunks: readonly Pick<Chunk, "type" | "data">[]): Uint8Array<ArrayBuffer> {
  const whole = new Uint8Array(chunks.reduce((sum, { data }) => sum + 8 + data.length + (data.length % 2), 12));
  const view = new DataView(whole.buffer);
  const write = (text: string, at: number) => whole.set(Uint8Array.from(text, (letter) => letter.charCodeAt(0)), at);
  write("RIFF", 0);
  view.setUint32(4, whole.length - 8, true);
  write("WEBP", 8);
  let p = 12;
  for (const { type, data } of chunks) {
    write(type, p);
    view.setUint32(p + 4, data.length, true);
    whole.set(data, p + 8);
    p += 8 + data.length + (data.length % 2);
  }
  return whole;
}

export interface GifBlock {
  kind: "frame" | "control" | "comment" | "text" | "application";
  /** Eleven letters that name the program an application block is for. */
  name: string;
  start: number;
  end: number;
}
const GIF_KINDS: Readonly<Record<number, GifBlock["kind"]>> = { 0xf9: "control", 0xfe: "comment", 0x01: "text", 0xff: "application" };

/** The blocks of a GIF behind its head, and where the last whole one ends. Nothing is unpacked. */
export function gifBlocks(bytes: Uint8Array): { head: number; blocks: GifBlock[]; end: number } {
  const palette = (flags = 0) => (flags & 0x80 ? 3 << ((flags & 7) + 1) : 0);
  const head = 13 + palette(bytes[10]);
  const blocks: GifBlock[] = [];
  let end = head;
  while (end < bytes.length) {
    const kind = bytes[end] === 0x2c ? "frame" : bytes[end] === 0x21 ? GIF_KINDS[bytes[end + 1]] : undefined;
    if (!kind) break;
    let p = end + (kind === "frame" ? 11 + palette(bytes[end + 9]) : 2);
    // The data comes in pieces of up to 255 bytes, each behind its length. An empty one ends it.
    while (bytes[p]) p += bytes[p] + 1;
    p += 1;
    if (p > bytes.length) break;
    blocks.push({ kind, name: kind === "application" ? ascii(bytes, end + 3, 11) : "", start: end, end: p });
    end = p;
  }
  return { head, blocks, end };
}

let table: Uint32Array | undefined;
export function crc32(bytes: Uint8Array): number {
  if (!table) {
    table = new Uint32Array(256);
    for (let i = 0; i < 256; i += 1) {
      let c = i;
      for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      table[i] = c >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (const byte of bytes) crc = table[(crc ^ byte) & 255] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

export function pngChunk(type: string, data: Uint8Array): Uint8Array<ArrayBuffer> {
  const chunk = new Uint8Array(data.length + 12);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, data.length);
  for (let i = 0; i < 4; i += 1) chunk[4 + i] = type.charCodeAt(i);
  chunk.set(data, 8);
  view.setUint32(8 + data.length, crc32(chunk.subarray(4, 8 + data.length)));
  return chunk;
}

export function join(parts: readonly Uint8Array[]): Uint8Array<ArrayBuffer> {
  const whole = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    whole.set(part, at);
    at += part.length;
  }
  return whole;
}
