/** Finds out whether a file holds a moving picture. Browsers hand over only its first frame, so whoever presses one has to say so. */
import { ascii, isPng, isWebp, pngChunks, webpChunks } from "./containers";

/** A GIF with more than one frame. Its blocks are walked through; nothing is unpacked. */
function gifMoves(bytes: Uint8Array): boolean {
  const palette = (flags: number) => (flags & 0x80 ? 3 << ((flags & 7) + 1) : 0);
  let p = 13 + palette(bytes[10] ?? 0);
  let frames = 0;
  while (p < bytes.length) {
    const block = bytes[p];
    if (block === 0x21) p += 2;
    else if (block === 0x2c) {
      frames += 1;
      if (frames > 1) return true;
      p += 11 + palette(bytes[p + 9] ?? 0);
    } else return false;
    // The data comes in pieces of up to 255 bytes, each behind its length. An empty one ends it.
    while (bytes[p]) p += bytes[p] + 1;
    p += 1;
  }
  return false;
}

export function isAnimated(bytes: Uint8Array): boolean {
  if (ascii(bytes, 0, 4) === "GIF8") return gifMoves(bytes);
  if (isPng(bytes)) return pngChunks(bytes).some(({ type }) => type === "acTL");
  // An extended header with the mark for animations set.
  if (isWebp(bytes)) return webpChunks(bytes).some(({ type, data }) => type === "VP8X" && (data[0] & 2) !== 0);
  return ascii(bytes, 4, 8) === "ftypavis";
}
