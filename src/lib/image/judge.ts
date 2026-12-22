/** Looks at finished files and says how alike they are to the picture they were made from. */
import { type AnyCanvas, contextOf, createCanvas, releaseCanvas } from "./canvas";
import { closeUps, comparisonSize, crispest, type Pieces, samplesOf } from "./pieces";
import { colourLikeness, countEdges, edgeLikeness, type Edges, similarity, toColours, toEdges, toLuma } from "./similarity";

/** Transparent places are compared on a middle grey, where light and dark edges both show. */
const GROUND = "#808080";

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

/** Pieces of a picture beside each other on one surface, in full or at half size. */
class Sheet {
  readonly surface: AnyCanvas;
  /** Size of a piece on the sheet. */
  readonly cell: { width: number; height: number };
  private readonly cols: number;

  constructor(
    private readonly pieces: Pieces,
    scale: 1 | 0.5,
  ) {
    const { length } = pieces.places;
    this.cols = Math.ceil(Math.sqrt(length));
    this.cell = { width: pieces.width * scale, height: pieces.height * scale };
    this.surface = createCanvas(this.cols * this.cell.width, Math.ceil(length / this.cols) * this.cell.height);
  }

  read(picture: CanvasImageSource): Uint8ClampedArray {
    const { pieces, cell, cols } = this;
    return pixels(this.surface, (context) =>
      pieces.places.forEach(({ x, y }, i) => context.drawImage(picture, x, y, pieces.width, pieces.height, (i % cols) * cell.width, Math.floor(i / cols) * cell.height, cell.width, cell.height)),
    );
  }
}

/** The pieces of a picture in which words and hard edges stand, if it has any. */
function crispSheet(picture: AnyCanvas): Sheet | null {
  const samples = samplesOf(picture.width, picture.height);
  if (!samples) return null;
  const all = new Sheet(samples, 1);
  const { width, height } = all.surface;
  const found = crispest(samples, countEdges(toLuma(all.read(picture)), width, height, all.cell));
  releaseCanvas(all.surface);
  return found && new Sheet(found, 1);
}

interface Look {
  luma: Float32Array;
  colours: Float32Array;
  /** Pieces of a large picture, at half size. */
  close: Float32Array | null;
  /** Pieces with words and hard edges, pixel by pixel. */
  edges: Edges | null;
}

export class Judge {
  /** The whole picture, small. */
  private readonly whole: AnyCanvas;
  private readonly close: Sheet | null;
  private readonly crisp: Sheet | null;
  private readonly reference: Look;

  constructor(picture: AnyCanvas) {
    const size = comparisonSize(picture.width, picture.height);
    this.whole = createCanvas(size.width, size.height);
    const pieces = closeUps(picture.width, picture.height);
    this.close = pieces && new Sheet(pieces, 0.5);
    this.crisp = crispSheet(picture);
    this.reference = this.look(picture);
  }

  private look(picture: CanvasImageSource): Look {
    const { whole, close, crisp } = this;
    const data = pixels(whole, (context) => context.drawImage(picture, 0, 0, whole.width, whole.height));
    return {
      luma: toLuma(data),
      colours: toColours(data, whole.width, whole.height),
      close: close && toLuma(close.read(picture)),
      edges: crisp && toEdges(crisp.read(picture), crisp.surface.width, crisp.surface.height),
    };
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
      const { reference, whole, close } = this;
      const look = this.look(picture);
      const found = [similarity(reference.luma, look.luma, whole.width, whole.height), colourLikeness(reference.colours, look.colours)];
      if (close && reference.close && look.close) found.push(similarity(reference.close, look.close, close.surface.width, close.surface.height));
      if (reference.edges && look.edges) found.push(edgeLikeness(reference.edges, look.edges));
      return Math.min(...found);
    } finally {
      if (file instanceof Blob) picture.close();
    }
  }

  release(): void {
    for (const surface of [this.whole, this.close?.surface, this.crisp?.surface]) if (surface) releaseCanvas(surface);
  }
}
