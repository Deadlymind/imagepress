/** How many pixels a picture has, read from the first bytes of its file: enough to foresee how much memory it takes. */
import { ascii, isGif, isHeif, isJpeg, isPng, isWebp, jpegSegments } from "./containers";
import { heifSize } from "./heif";

/** Cameras put a small copy, a profile and pages of notes in front of the picture. */
const HEAD = 1_000_000;

interface Size {
  width: number;
  height: number;
}

export function sizeInside(bytes: Uint8Array): Size | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  try {
    if (isPng(bytes)) return { width: view.getUint32(16), height: view.getUint32(20) };
    if (isGif(bytes)) return { width: view.getUint16(6, true), height: view.getUint16(8, true) };
    if (isJpeg(bytes)) {
      // The frame header has a marker from 0xc0 to 0xcf. Three of those mean something else.
      const frame = jpegSegments(bytes).segments.find(({ marker }) => marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker));
      return frame ? { width: (frame.data[3] << 8) | frame.data[4], height: (frame.data[1] << 8) | frame.data[2] } : null;
    }
    if (isWebp(bytes)) {
      // The picture may go on behind the part that was read, so the chunk is not asked for as a whole.
      const type = ascii(bytes, 12, 4);
      const at = 20;
      if (type === "VP8X") return { width: 1 + (view.getUint32(at + 4, true) & 0xffffff), height: 1 + (view.getUint32(at + 6, true) >>> 8) };
      if (type === "VP8 ") return { width: view.getUint16(at + 6, true) & 0x3fff, height: view.getUint16(at + 8, true) & 0x3fff };
      if (type !== "VP8L") return null;
      const bits = view.getUint32(at + 1, true);
      return { width: 1 + (bits & 0x3fff), height: 1 + ((bits >>> 14) & 0x3fff) };
    }
    if (isHeif(bytes)) return heifSize(bytes);
    // The height of a BMP is negative when its rows start at the top.
    if (ascii(bytes, 0, 2) === "BM") return { width: view.getInt32(18, true), height: Math.abs(view.getInt32(22, true)) };
  } catch {
    // Too short to say.
  }
  return null;
}

export const sizeOf = async (file: Blob): Promise<Size | null> => sizeInside(new Uint8Array(await file.slice(0, HEAD).arrayBuffer()));
