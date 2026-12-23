/** Finds out whether a file holds a moving picture. Browsers hand over only its first frame, so whoever presses one has to say so. */
import { ascii, gifBlocks, isGif, isPng, isWebp, pngChunks, webpChunks } from "./containers";

export function isAnimated(bytes: Uint8Array): boolean {
  if (isGif(bytes)) return gifBlocks(bytes).blocks.filter(({ kind }) => kind === "frame").length > 1;
  if (isPng(bytes)) return pngChunks(bytes).some(({ type }) => type === "acTL");
  // An extended header with the mark for animations set.
  if (isWebp(bytes)) return webpChunks(bytes).some(({ type, data }) => type === "VP8X" && (data[0] & 2) !== 0);
  return ascii(bytes, 4, 8) === "ftypavis";
}
