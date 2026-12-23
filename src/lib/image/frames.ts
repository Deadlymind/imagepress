/** Puts still WebP pictures together into a moving one. */
import { join, webpChunks, webpFile } from "./containers";

export interface Area {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Frame extends Area {
  /** How long it stays, in milliseconds. */
  time: number;
  /** A still WebP of this part of the picture. */
  file: Uint8Array;
}

/**
 * The part of the picture that is different from the frame before, or null when nothing is. A frame can only begin at
 * even places, so there may be one row and one column more than needed.
 */
export function changedArea(before: Uint8ClampedArray, after: Uint8ClampedArray, width: number, height: number): Area | null {
  const a = new Uint32Array(before.buffer, before.byteOffset, width * height);
  const b = new Uint32Array(after.buffer, after.byteOffset, width * height);
  let [left, top, right, bottom] = [width, height, -1, -1];
  for (let y = 0; y < height; y += 1) {
    const row = y * width;
    let from = 0;
    while (from < width && a[row + from] === b[row + from]) from += 1;
    if (from === width) continue;
    let to = width - 1;
    while (a[row + to] === b[row + to]) to -= 1;
    left = Math.min(left, from);
    right = Math.max(right, to);
    if (top === height) top = y;
    bottom = y;
  }
  if (right < 0) return null;
  const [x, y] = [left & ~1, top & ~1];
  return { x, y, width: right + 1 - x, height: bottom + 1 - y };
}

const PICTURE = new Set(["ALPH", "VP8 ", "VP8L"]);
/** Whether a chunk brings transparency along. The lossless form says so in one bit behind its size. */
const isClear = (type: string, data: Uint8Array) => type === "ALPH" || (type === "VP8L" && (data[4] & 0x10) !== 0);

const u24 = (value: number) => [value & 255, (value >> 8) & 255, (value >> 16) & 255];

/** `loops` says how often it runs; 0 stands for ever. */
export function movingWebp(frames: readonly Frame[], width: number, height: number, loops: number): Uint8Array<ArrayBuffer> {
  let clear = false;
  const parts = frames.map(({ x, y, width: w, height: h, time, file }) => {
    const chunks = webpChunks(file).filter(({ type }) => PICTURE.has(type));
    clear ||= chunks.some(({ type, data }) => isClear(type, data));
    // The last number says that a frame takes the place of what was there, see-through parts included, and stays.
    const head = Uint8Array.from([...u24(x / 2), ...u24(y / 2), ...u24(w - 1), ...u24(h - 1), ...u24(Math.round(time)), 2]);
    // As it would stand in a file of its own, without the twelve bytes in front.
    return { type: "ANMF", data: join([head, webpFile(chunks).subarray(12)]) };
  });
  const about = Uint8Array.from([clear ? 0x12 : 0x02, 0, 0, 0, ...u24(width - 1), ...u24(height - 1)]);
  return webpFile([{ type: "VP8X", data: about }, { type: "ANIM", data: Uint8Array.of(0, 0, 0, 0, loops & 255, loops >> 8) }, ...parts]);
}
