/**
 * Presses a moving picture into a moving WebP.
 *
 * A canvas only writes stills. But a moving WebP is a row of stills, each with a place and a time, and the browser can
 * take any animation apart into its frames. So every frame is pressed by itself, and of each only the part that changed.
 */
import { type AnyCanvas, contextOf, createCanvas, releaseCanvas } from "./canvas";
import { isLossless, markLossless } from "./encode";
import { type Area, changedArea, type Frame, movingWebp } from "./frames";

/** All frames together may have so many pixels. More would keep the press busy for minutes. */
const MOST_PIXELS = 250_000_000;
/** Browsers take a frame that is shown for no time at all as one of a tenth of a second. */
const NO_TIME = 10;
const USUAL_TIME = 100;

export interface Film {
  frames: number;
  /** How often it runs; 0 stands for ever. */
  loops: number;
  show: (index: number) => Promise<{ picture: VideoFrame; time: number }>;
  close: () => void;
}

/** Null when this browser cannot take the file apart, or when that would take too long. */
export async function openFilm(bytes: Uint8Array<ArrayBuffer>, type: string): Promise<Film | null> {
  if (typeof ImageDecoder === "undefined") return null;
  let decoder: ImageDecoder | null = null;
  try {
    if (!(await ImageDecoder.isTypeSupported(type))) return null;
    decoder = new ImageDecoder({ data: bytes, type, preferAnimation: true });
    await Promise.all([decoder.tracks.ready, decoder.completed]);
    const track = decoder.tracks.selectedTrack;
    const open = decoder;
    const show: Film["show"] = async (index) => {
      const { image } = await open.decode({ frameIndex: index });
      const time = (image.duration ?? 0) / 1000;
      return { picture: image, time: time <= NO_TIME ? USUAL_TIME : time };
    };
    if (!track || track.frameCount < 2) throw new Error("Not a moving picture.");
    const first = await show(0);
    const pixels = first.picture.displayWidth * first.picture.displayHeight * track.frameCount;
    first.picture.close();
    if (pixels > MOST_PIXELS) throw new Error("Too long.");
    return { frames: track.frameCount, loops: Number.isFinite(track.repetitionCount) ? Math.min(65_535, track.repetitionCount + 1) : 0, show, close: () => open.close() };
  } catch {
    decoder?.close();
    return null;
  }
}

function cut(canvas: AnyCanvas, { x, y, width, height }: Area): AnyCanvas {
  const piece = createCanvas(width, height);
  contextOf(piece).drawImage(canvas, x, y, width, height, 0, 0, width, height);
  return piece;
}

/** So many frames are pressed in both ways. Then it is known which way suits this animation. */
const TRIED = 8;

/** `quality` 100 loses nothing. Below that, drawings may still come out lossless, when that is lighter. */
export async function pressFilm(
  film: Film,
  draw: (picture: VideoFrame) => AnyCanvas,
  quality: number,
  encode: (canvas: AnyCanvas, quality: number) => Promise<Blob>,
  tick: (done: number) => Promise<void>,
): Promise<Blob> {
  const ways: { quality: number; frames: Frame[]; bytes: number; whole: boolean }[] = [...new Set([quality, 100])].map((one) => ({ quality: one, frames: [], bytes: 0, whole: true }));
  let before: Uint8ClampedArray | null = null;
  let size = { width: 0, height: 0 };
  const settle = () => {
    ways.sort((a, b) => a.bytes - b.bytes);
    ways.length = 1;
  };
  for (let index = 0; index < film.frames; index += 1) {
    const { picture, time } = await film.show(index);
    const canvas = draw(picture);
    picture.close();
    size = { width: canvas.width, height: canvas.height };
    const { data } = contextOf(canvas).getImageData(0, 0, size.width, size.height);
    const area: Area | null = before ? changedArea(before, data, size.width, size.height) : { x: 0, y: 0, ...size };
    before = data;
    if (area) {
      const piece = cut(canvas, area);
      for (const way of ways) {
        const blob = await encode(piece, way.quality);
        way.frames.push({ ...area, time, file: new Uint8Array(await blob.arrayBuffer()) });
        way.bytes += blob.size;
        way.whole &&= isLossless(blob);
      }
      releaseCanvas(piece);
    } else for (const { frames } of ways) (frames.at(-1) as Frame).time += time;
    releaseCanvas(canvas);
    if (index === TRIED - 1) settle();
    await tick((index + 1) / film.frames);
  }
  settle();
  const [{ frames, whole }] = ways;
  const blob = new Blob([movingWebp(frames, size.width, size.height, film.loops)], { type: "image/webp" });
  return whole ? markLossless(blob) : blob;
}
