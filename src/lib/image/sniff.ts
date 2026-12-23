/**
 * What a file really is, read from its first bytes. The name and the type a browser derives from it are often wrong:
 * a WebP that was saved as .jpg, a PNG with a new ending, an iPhone photo that is called .jpg and is none.
 */
import { ascii, isJpeg, isPng, isWebp } from "./containers";
import { sizeOf } from "./size";
import type { SourceFormat } from "./types";

/** Files that people take for images and that browsers cannot open, or only Safari can. */
export type Stranger = "heic" | "tiff" | "psd" | "empty";

/** An SVG may begin with a long comment. */
const HEAD = 4096;

const AVIF = new Set(["avif", "avis"]);
const HEIC = new Set(["heic", "heix", "heim", "heis", "hevc", "hevx", "mif1", "msf1"]);

export function sniff(bytes: Uint8Array): SourceFormat | Stranger | null {
  if (!bytes.length) return "empty";
  if (isJpeg(bytes)) return "jpeg";
  if (isPng(bytes)) return "png";
  if (isWebp(bytes)) return "webp";
  if (ascii(bytes, 0, 4) === "GIF8") return "gif";
  if (ascii(bytes, 0, 2) === "BM" && bytes.length > 26) return "bmp";
  if (ascii(bytes, 0, 4) === "II*\0" || ascii(bytes, 0, 4) === "MM\0*") return "tiff";
  if (ascii(bytes, 0, 4) === "8BPS") return "psd";
  if (ascii(bytes, 4, 4) === "ftyp") {
    // The main brand can be a general one. Which picture it is stands among the others then.
    const size = Math.min(bytes.length, ((bytes[0] << 24) | (bytes[1] << 16) | (bytes[2] << 8) | bytes[3]) >>> 0);
    const brands = [ascii(bytes, 8, 4)];
    for (let p = 16; p + 4 <= size; p += 4) brands.push(ascii(bytes, p, 4));
    return brands.some((brand) => AVIF.has(brand)) ? "avif" : brands.some((brand) => HEIC.has(brand)) ? "heic" : null;
  }
  const text = new TextDecoder().decode(bytes);
  // A web page can hold an SVG too, but not as the first thing in it.
  return /^\s*(?:<\?xml[^>]*>\s*|<!--[\s\S]*?-->\s*|<!DOCTYPE\s+svg[^>[]*(?:\[[^\]]*\])?[^>]*>\s*)*<(?:\w+:)?svg[\s>]/i.test(text) ? "svg" : null;
}

export const formatInside = async (file: Blob): Promise<SourceFormat | Stranger | null> => sniff(new Uint8Array(await file.slice(0, HEAD).arrayBuffer()));

/** Pictures up to this size open everywhere, unless they are damaged. */
const MOST_OPENED = 100_000_000;
const MOST_ACROSS = 16_384;

/** Why a browser could not open a file, in words for whoever chose it. */
export async function whyNot(file: Blob): Promise<string> {
  const inside = await formatInside(file).catch(() => null);
  if (inside === "empty") return "This file is empty.";
  if (inside === "heic") return "This is a HEIC photo, which this browser cannot open. Save it as JPEG first.";
  if (inside === "tiff" || inside === "psd") return "This is a TIFF or Photoshop file, which browsers cannot open. Save it as PNG or JPEG first.";
  if (!inside) return "This file is not an image the browser can open.";
  // It is one, so either it is damaged or it is too much.
  const size = await sizeOf(file).catch(() => null);
  if (size && (size.width * size.height > MOST_OPENED || Math.max(size.width, size.height) > MOST_ACROSS)) return `${size.width} × ${size.height} px is more than this browser can open.`;
  return "This image is damaged, so the browser cannot open it.";
}
