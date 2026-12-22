/**
 * Drawing surfaces. Only canvas functions that exist both in a Web Worker (OffscreenCanvas) and on
 * the page (HTMLCanvasElement) are used, so the same code runs in either.
 */
import type { RenderPlan } from "./types";

export type AnyCanvas = OffscreenCanvas | HTMLCanvasElement;
type Context = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;

/** Largest side most browsers accept for a canvas. */
const MAX_SIDE = 16384;
const MAX_AREA = 16384 * 16384;

export function createCanvas(width: number, height: number): AnyCanvas {
  if (typeof OffscreenCanvas !== "undefined") return new OffscreenCanvas(width, height);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

export function contextOf(canvas: AnyCanvas, reading = false): Context {
  const context = canvas.getContext("2d", reading ? { willReadFrequently: true } : undefined) as Context | null;
  if (!context) throw new Error("The browser could not create a drawing surface for this image.");
  return context;
}

export async function canvasToBlob(canvas: AnyCanvas, type: string, quality?: number): Promise<Blob> {
  const blob =
    "convertToBlob" in canvas
      ? await canvas.convertToBlob({ type, quality }).catch(() => null)
      : await new Promise<Blob | null>((resolve) => {
          canvas.toBlob(resolve, type, quality);
        });
  if (!blob) throw new Error("The browser could not encode this image.");
  return blob;
}

/** Gives the memory of a canvas back at once instead of some time later. */
export function releaseCanvas(canvas: AnyCanvas): void {
  canvas.width = 0;
  canvas.height = 0;
}

const smooth = (context: Context) => {
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
};

/**
 * Draws the source onto a new canvas according to the plan, halving in steps for clean downscaling.
 * `rx` and `ry` say how many pixels of the source stand for one pixel of the plan.
 */
export function render(source: CanvasImageSource, plan: RenderPlan, rx: number, ry: number, background: string | null): AnyCanvas {
  if (plan.outWidth > MAX_SIDE || plan.outHeight > MAX_SIDE || plan.outWidth * plan.outHeight > MAX_AREA) {
    throw new Error(`Output of ${plan.outWidth} × ${plan.outHeight} px is larger than the browser can draw.`);
  }
  const canvas = createCanvas(plan.outWidth, plan.outHeight);
  const context = contextOf(canvas);
  if (background) {
    context.fillStyle = background;
    context.fillRect(0, 0, plan.outWidth, plan.outHeight);
  }
  smooth(context);

  let current: CanvasImageSource = source;
  let step: AnyCanvas | null = null;
  let x = plan.sx * rx;
  let y = plan.sy * ry;
  let width = plan.sw * rx;
  let height = plan.sh * ry;
  while (width / 2 >= plan.dw && height / 2 >= plan.dh) {
    const w = Math.max(1, Math.round(width / 2));
    const h = Math.max(1, Math.round(height / 2));
    const next = createCanvas(w, h);
    const half = contextOf(next);
    smooth(half);
    half.drawImage(current, x, y, width, height, 0, 0, w, h);
    if (step) releaseCanvas(step);
    step = next;
    current = next;
    x = 0;
    y = 0;
    width = w;
    height = h;
  }
  context.drawImage(current, x, y, width, height, plan.dx, plan.dy, plan.dw, plan.dh);
  if (step) releaseCanvas(step);
  return canvas;
}
