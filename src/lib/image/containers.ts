/** Walks through the parts a JPEG, PNG or WebP file is made of. */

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
