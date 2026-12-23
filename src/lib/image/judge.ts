/** Looks at finished files and says how alike they are to the picture they were made from. */
import { type AnyCanvas, contextOf, createCanvas, releaseCanvas } from "./canvas";
import { type Ground, groundLikeness, toGround } from "./ground";
import { closeUps, comparisonSize, crispest, type Pieces, samplesOf } from "./pieces";
import { colourLikeness, countEdges, edgeLikeness, type Edges, similarity, toColours, toEdges, toLuma } from "./similarity";

/** The most a file gets that lost something, even where no measure notices it. */
const NEARLY = 0.9999;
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

/** What is compared at half size. */
interface Half {
  luma: Float32Array;
  ground: Ground;
}

interface Look {
  /** All of the picture. */
  whole: Half;
  colours: Float32Array;
  /** Pieces of a large picture. */
  close: Half | null;
  /** Pieces with words and hard edges, pixel by pixel. */
  edges: Edges | null;
}

const halfOf = (data: Uint8ClampedArray, { width, height }: AnyCanvas): Half => ({ luma: toLuma(data), ground: toGround(data, width, height) });

const compareHalves = (before: Half, after: Half, { width, height }: AnyCanvas, palette: boolean) =>
  Math.min(similarity(before.luma, after.luma, width, height), groundLikeness(before.ground, after.ground, palette));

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
      whole: halfOf(data, whole),
      colours: toColours(data, whole.width, whole.height),
      close: close && halfOf(close.read(picture), close.surface),
      edges: crisp && toEdges(crisp.read(picture), crisp.surface.width, crisp.surface.height),
    };
  }

  /** Below 1, or null when this browser cannot open its own file again. The worst of all looks counts. `palette` says that the file has only a few colours. */
  async compare(file: Blob | ImageBitmap, palette = false): Promise<number | null> {
    let picture: ImageBitmap;
    try {
      picture = file instanceof Blob ? await createImageBitmap(file) : file;
    } catch {
      return null;
    }
    try {
      const { reference, whole, close } = this;
      const look = this.look(picture);
      const found = [compareHalves(reference.whole, look.whole, whole, palette), colourLikeness(reference.colours, look.colours)];
      if (close && reference.close && look.close) found.push(compareHalves(reference.close, look.close, close.surface, palette));
      if (reference.edges && look.edges) found.push(edgeLikeness(reference.edges, look.edges));
      return Math.min(NEARLY, ...found);
    } finally {
      if (file instanceof Blob) picture.close();
    }
  }

  release(): void {
    for (const surface of [this.whole, this.close?.surface, this.crisp?.surface]) if (surface) releaseCanvas(surface);
  }
}
