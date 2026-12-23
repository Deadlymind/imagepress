/** Files that lose nothing: a PNG that is packed as tightly as possible, and a WebP in its lossless form. */
import { type AnyCanvas, contextOf, createCanvas, releaseCanvas } from "./canvas";
import { encode, type EncodeWish, isLossless, markLossless } from "./encode";
import { spread } from "./pieces";
import { repackPng } from "./repack";

/** Packing anew takes a while, and it never makes a PNG this many times lighter. */
const MOST_FROM_PACKING = 2.5;

/** The picture as a PNG that loses nothing. `own` is the original, if it is a PNG of this very picture. */
export async function flawlessPng(canvas: AnyCanvas, than: number, own: Blob | null): Promise<Blob> {
  const loose = own ? markLossless(own) : await encode(canvas, "png", 100);
  if (loose.size > than * MOST_FROM_PACKING) return loose;
  const tight = repackPng(new Uint8Array(await loose.arrayBuffer()));
  return tight && tight.length < loose.size ? markLossless(new Blob([tight], { type: "image/png" })) : loose;
}

/** Up to this many pixels it takes no time to try. */
const SMALL = 600_000;
/** A few pieces only tell roughly how the whole picture will do. */
const DOUBT = 3;

/** The picture as a lossless WebP, or null when this browser cannot write one, or when it has no chance to be lighter `than` that. */
export async function flawlessWebp(canvas: AnyCanvas, than: number, wish: EncodeWish): Promise<Blob | null> {
  const pixels = canvas.width * canvas.height;
  const pieces = pixels > SMALL ? spread(canvas.width, canvas.height, 160, 16) : null;
  if (pieces) {
    const sheet = createCanvas(pieces.width, pieces.height * pieces.places.length);
    const context = contextOf(sheet);
    pieces.places.forEach(({ x, y }, i) => context.drawImage(canvas, x, y, pieces.width, pieces.height, 0, i * pieces.height, pieces.width, pieces.height));
    const sample = await encode(sheet, "webp", 100, wish);
    const share = (sheet.width * sheet.height) / pixels;
    releaseCanvas(sheet);
    if (!isLossless(sample) || sample.size / share > than * DOUBT) return null;
  }
  const blob = await encode(canvas, "webp", 100, wish);
  return isLossless(blob) ? blob : null;
}
