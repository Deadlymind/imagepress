/** Looks at finished files and says how alike they are to the picture they were made from. */
import { type AnyCanvas, contextOf, createCanvas, releaseCanvas } from "./canvas";
import { colourLikeness, comparisonSize, similarity, toColours, toLuma } from "./similarity";

/** Transparent places are compared on a middle grey, where light and dark edges both show. */
const GROUND = "#808080";

interface Look {
  luma: Float32Array;
  colours: Float32Array;
}

export class Judge {
  private readonly width: number;
  private readonly height: number;
  private readonly surface: AnyCanvas;
  private readonly reference: Look;

  constructor(picture: AnyCanvas) {
    const { width, height } = comparisonSize(picture.width, picture.height);
    this.width = width;
    this.height = height;
    this.surface = createCanvas(width, height);
    this.reference = this.look(picture);
  }

  private look(picture: CanvasImageSource): Look {
    const context = contextOf(this.surface, { reading: true });
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";
    context.fillStyle = GROUND;
    context.fillRect(0, 0, this.width, this.height);
    context.drawImage(picture, 0, 0, this.width, this.height);
    const { data } = context.getImageData(0, 0, this.width, this.height);
    return { luma: toLuma(data), colours: toColours(data, this.width, this.height) };
  }

  /** From 0 to 1, or null when this browser cannot open its own file again. */
  async compare(file: Blob | ImageBitmap): Promise<number | null> {
    let picture: ImageBitmap;
    try {
      picture = file instanceof Blob ? await createImageBitmap(file) : file;
    } catch {
      return null;
    }
    try {
      const { luma, colours } = this.look(picture);
      return Math.min(similarity(this.reference.luma, luma, this.width, this.height), colourLikeness(this.reference.colours, colours));
    } finally {
      if (file instanceof Blob) picture.close();
    }
  }

  release(): void {
    releaseCanvas(this.surface);
  }
}
