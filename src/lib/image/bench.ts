/**
 * One picture on the bench: decoded once and pressed as often as wanted. The press on the home page
 * and the charts below it work with this. The dock presses whole files instead (see pool.ts).
 */
import { type AnyCanvas, releaseCanvas, render } from "./canvas";
import { profileOf } from "./colours";
import { colorsForQuality, encode } from "./encode";
import { Judge } from "./judge";
import { scalePlan } from "./plan";
import { scoreOf } from "./similarity";
import type { OutputFormat, RenderPlan } from "./types";

export interface PressOptions {
  format: OutputFormat;
  /** 1–100. A PNG is lossless at 100 and gets a palette below. */
  quality: number;
  /** Width of the result. The whole picture when left out. */
  width?: number;
  /** Also say how alike the result is. */
  score?: boolean;
  /** Also hand back the pixels of the finished file, ready to be shown. */
  picture?: boolean;
}

export interface PressResult {
  blob: Blob;
  width: number;
  height: number;
  /** 0 to 1, or null when it was not asked for or could not be measured. */
  similarity: number | null;
  /** The same as a score out of 100. */
  score: number | null;
  picture: ImageBitmap | null;
  /** Milliseconds the encoder needed. */
  time: number;
}

export interface Bench {
  readonly width: number;
  readonly height: number;
  press: (options: PressOptions) => Promise<PressResult>;
  close: () => void;
}

interface Plate {
  canvas: AnyCanvas;
  judge: Judge | null;
}

/** Small copies are kept, since the same few sizes are asked for again and again. */
const MOST_PLATES = 4;

export async function openLocalBench(file: Blob): Promise<Bench> {
  const source = await createImageBitmap(file);
  const tagged = profileOf(new Uint8Array(await file.arrayBuffer())) !== null;
  const { width, height } = source;
  const all: RenderPlan = { outWidth: width, outHeight: height, sx: 0, sy: 0, sw: width, sh: height, dx: 0, dy: 0, dw: width, dh: height };
  const plates = new Map<number, Plate>();

  const release = (plate: Plate) => {
    plate.judge?.release();
    releaseCanvas(plate.canvas);
  };
  const plateOf = (wanted: number): Plate => {
    const known = plates.get(wanted);
    if (known) return known;
    if (plates.size >= MOST_PLATES) {
      const [oldest] = plates.keys();
      release(plates.get(oldest) as Plate);
      plates.delete(oldest);
    }
    const plate: Plate = { canvas: render(source, scalePlan(all, wanted / width), 1, 1, null), judge: null };
    plates.set(wanted, plate);
    return plate;
  };

  return {
    width,
    height,
    async press({ format, quality, width: wanted = width, score = false, picture = false }) {
      const plate = plateOf(Math.min(width, wanted));
      const start = performance.now();
      const blob = await encode(plate.canvas, format, quality, { colors: format === "png" && quality < 100 ? colorsForQuality(quality) : null, tagged });
      const time = performance.now() - start;
      const bitmap = score || picture ? await createImageBitmap(blob) : null;
      let similarity: number | null = null;
      if (score && bitmap) {
        plate.judge ??= new Judge(plate.canvas);
        similarity = format === "png" && quality >= 100 ? 1 : await plate.judge.compare(bitmap, format === "png");
      }
      if (!picture) bitmap?.close();
      return { blob, width: plate.canvas.width, height: plate.canvas.height, similarity, score: similarity === null ? null : scoreOf(similarity), picture: picture ? bitmap : null, time };
    },
    close() {
      for (const plate of plates.values()) release(plate);
      plates.clear();
      source.close();
    },
  };
}
