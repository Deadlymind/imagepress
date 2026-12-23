import { computePlan } from "./plan";
import { whyNot } from "./sniff";
import type { ResizeSettings, SourceFormat } from "./types";

/** Main-thread decoding, for SVG (which workers cannot decode) and as a fallback for everything else. */

export interface Decoded {
  source: ImageBitmap | HTMLCanvasElement;
  pixelWidth: number;
  pixelHeight: number;
  logicalWidth: number;
  logicalHeight: number;
  close: () => void;
}

const MAX_SVG_SIDE = 8192;

const UNIT_TO_PX: Record<string, number> = {
  "": 1,
  px: 1,
  pt: 4 / 3,
  pc: 16,
  in: 96,
  cm: 96 / 2.54,
  mm: 96 / 25.4,
  em: 16,
  rem: 16,
};

function loadImage(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.decoding = "async";
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      void whyNot(blob).then((message) => reject(new Error(message)));
    };
    img.src = url;
  });
}

function drawToCanvas(img: HTMLImageElement, width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("The browser could not create a drawing surface for this image.");
  ctx.drawImage(img, 0, 0, width, height);
  return canvas;
}

function fromCanvas(canvas: HTMLCanvasElement, logicalWidth: number, logicalHeight: number): Decoded {
  return {
    source: canvas,
    pixelWidth: canvas.width,
    pixelHeight: canvas.height,
    logicalWidth,
    logicalHeight,
    close: () => {
      canvas.width = 0;
      canvas.height = 0;
    },
  };
}

function svgLength(value: string | null): number {
  if (!value) return NaN;
  const match = /^\s*([0-9]*\.?[0-9]+(?:e[-+]?[0-9]+)?)\s*([a-z]*)\s*$/i.exec(value);
  if (!match) return NaN;
  const factor = UNIT_TO_PX[match[2].toLowerCase()];
  return factor ? parseFloat(match[1]) * factor : NaN;
}

/**
 * Rasterises an SVG. The drawing is rendered directly at the size the output needs, so
 * enlarging a vector image stays sharp.
 */
async function decodeSvg(file: Blob, resize: ResizeSettings): Promise<Decoded> {
  const doc = new DOMParser().parseFromString(await file.text(), "image/svg+xml");
  const root = doc.documentElement;
  // The local name, because some programs write <svg:svg>.
  if (root.localName !== "svg" || doc.querySelector("parsererror")) {
    throw new Error("This SVG file could not be read.");
  }
  const viewBox = (root.getAttribute("viewBox") ?? "")
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  const hasViewBox = viewBox.length === 4 && viewBox.every(Number.isFinite) && viewBox[2] > 0 && viewBox[3] > 0;
  let width = svgLength(root.getAttribute("width"));
  let height = svgLength(root.getAttribute("height"));
  if (!(width > 0) && !(height > 0)) {
    width = hasViewBox ? viewBox[2] : 300;
    height = hasViewBox ? viewBox[3] : 150;
  } else if (!(width > 0)) {
    width = hasViewBox ? (height * viewBox[2]) / viewBox[3] : height;
  } else if (!(height > 0)) {
    height = hasViewBox ? (width * viewBox[3]) / viewBox[2] : width;
  }
  if (!hasViewBox) root.setAttribute("viewBox", `0 0 ${width} ${height}`);

  const logicalWidth = Math.max(1, Math.round(width));
  const logicalHeight = Math.max(1, Math.round(height));
  const plan = computePlan(logicalWidth, logicalHeight, resize);
  let scale = Math.max(1, plan.dw / plan.sw, plan.dh / plan.sh);
  scale = Math.min(scale, MAX_SVG_SIDE / Math.max(logicalWidth, logicalHeight));
  const pixelWidth = Math.max(1, Math.round(logicalWidth * scale));
  const pixelHeight = Math.max(1, Math.round(logicalHeight * scale));
  root.setAttribute("width", String(pixelWidth));
  root.setAttribute("height", String(pixelHeight));

  const sized = new Blob([new XMLSerializer().serializeToString(doc)], { type: "image/svg+xml" });
  const img = await loadImage(sized);
  return fromCanvas(drawToCanvas(img, pixelWidth, pixelHeight), logicalWidth, logicalHeight);
}

export async function decodeOnMain(file: Blob, sourceFormat: SourceFormat, resize: ResizeSettings): Promise<Decoded> {
  if (sourceFormat === "svg") return decodeSvg(file, resize);
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        source: bitmap,
        pixelWidth: bitmap.width,
        pixelHeight: bitmap.height,
        logicalWidth: bitmap.width,
        logicalHeight: bitmap.height,
        close: () => bitmap.close(),
      };
    } catch {
      // Fall through to <img> decoding.
    }
  }
  const img = await loadImage(file);
  const width = img.naturalWidth || 300;
  const height = img.naturalHeight || 150;
  return fromCanvas(drawToCanvas(img, width, height), width, height);
}

/** Turns decoded pixels into a transferable bitmap for a worker. */
export async function toTransferableBitmap(decoded: Decoded): Promise<ImageBitmap> {
  if (decoded.source instanceof HTMLCanvasElement) {
    const bitmap = await createImageBitmap(decoded.source);
    decoded.close();
    return bitmap;
  }
  return decoded.source;
}
