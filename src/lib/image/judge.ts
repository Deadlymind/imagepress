/** Looks at finished files and says how alike they are to the picture they were made from. */
import { type AnyCanvas, contextOf, createCanvas, releaseCanvas } from "./canvas";
import { closeUps, colourLikeness, comparisonSize, similarity, toColours, toLuma } from "./similarity";

/** Transparent places are compared on a middle grey, where light and dark edges both show. */
const GROUND = "#808080";

interface Look {
  luma: Float32Array;
  colours: Float32Array;
  /** Pieces of a large picture, seen closer. */
  close: Float32Array | null;
}

/** What lies on a surface after drawing on it. */
function pixels(surface: AnyCanvas, draw: (context: ReturnType<typeof contextOf>) => void): Uint8ClampedArray {
  const context = contextOf(surface, { reading: true });
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  context.fillStyle = GROUND;
  context.fillRect(0, 0, surface.width, surface.height);
  draw(context);
  return context.getImageData(0, 0, surface.width, surface.height).data;
}

export class Judge {
  /** The whole picture, small. */
  private readonly whole: AnyCanvas;
  /** Pieces of a large picture at half size, side by side. */
  private readonly sheet: AnyCanvas | null;
  private readonly pieces: ReturnType<typeof closeUps>;
  private readonly reference: Look;

  constructor(picture: AnyCanvas) {
    const size = comparisonSize(picture.width, picture.height);
    this.whole = createCanvas(size.width, size.height);
    this.pieces = closeUps(picture.width, picture.height);
    this.sheet = this.pieces && createCanvas((this.pieces.cols * this.pieces.width) / 2, (this.pieces.rows * this.pieces.height) / 2);
    this.reference = this.look(picture);
  }

  private look(picture: CanvasImageSource): Look {
    const { whole, sheet, pieces } = this;
    const data = pixels(whole, (context) => context.drawImage(picture, 0, 0, whole.width, whole.height));
    const look: Look = { luma: toLuma(data), colours: toColours(data, whole.width, whole.height), close: null };
    if (sheet && pieces) {
      const { width, height, cols, places } = pieces;
      const [w, h] = [width / 2, height / 2];
      const near = pixels(sheet, (context) => places.forEach(({ x, y }, i) => context.drawImage(picture, x, y, width, height, (i % cols) * w, Math.floor(i / cols) * h, w, h)));
      look.close = toLuma(near);
    }
    return look;
  }

  /** From 0 to 1, or null when this browser cannot open its own file again. The worst of all looks counts. */
  async compare(file: Blob | ImageBitmap): Promise<number | null> {
    let picture: ImageBitmap;
    try {
      picture = file instanceof Blob ? await createImageBitmap(file) : file;
    } catch {
      return null;
    }
    try {
      const { reference, whole, sheet } = this;
      const { luma, colours, close } = this.look(picture);
      const far = Math.min(similarity(reference.luma, luma, whole.width, whole.height), colourLikeness(reference.colours, colours));
      return close && reference.close && sheet ? Math.min(far, similarity(reference.close, close, sheet.width, sheet.height)) : far;
    } finally {
      if (file instanceof Blob) picture.close();
    }
  }

  release(): void {
    releaseCanvas(this.whole);
    if (this.sheet) releaseCanvas(this.sheet);
  }
}
