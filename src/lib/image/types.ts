import type { Contents } from "./contents";

/** Formats ImagePress can read. */
export type SourceFormat = "jpeg" | "png" | "webp" | "avif" | "gif" | "bmp" | "svg";

/** Formats ImagePress can write (AVIF and WebP only where the browser can encode them). */
export type OutputFormat = "jpeg" | "png" | "webp" | "avif";

/** What a finished file can be. No browser writes a GIF, but one that moves may stay as it is. */
export type FileFormat = OutputFormat | "gif";

/** A format for all, the one each image came in, or the one that turns out best for each image. */
export type FormatChoice = OutputFormat | "original" | "best";
/**
 * How the weight of an image is decided: by a fixed encoder quality, by the lowest quality that still
 * looks the same, or by a size the file has to fit in.
 */
export type CompressionMode = "quality" | "look" | "target";
/** How close to the original "looks the same" has to be. */
export type LookLevel = "strict" | "normal" | "loose";
export type ResizeMode = "none" | "max" | "percent" | "exact";
export type FitMode = "contain" | "cover" | "stretch";

export interface ResizeSettings {
  mode: ResizeMode;
  /** Longest allowed width in "max" mode. `null` means no limit. */
  maxWidth: number | null;
  /** Longest allowed height in "max" mode. `null` means no limit. */
  maxHeight: number | null;
  /** Scale in "percent" mode, 1–400. */
  percent: number;
  /** Box width in "exact" mode. */
  width: number;
  /** Box height in "exact" mode. */
  height: number;
  fit: FitMode;
  /** Allow enlarging images beyond their original pixels. */
  upscale: boolean;
}

/** Several widths of every image, for pages that adapt to the screen. */
export interface WidthSettings {
  on: boolean;
  /** Wanted widths in pixels. Images are never enlarged to reach one. */
  list: number[];
  /** The widest the image is ever shown on the page, in CSS pixels. */
  shown: number;
  /** Add a JPEG or PNG for browsers that do not know the chosen format. */
  fallback: boolean;
}

/** Everything that changes the encoded bytes. Changing any of these re-runs the batch. */
export interface EncodeSettings {
  format: FormatChoice;
  mode: CompressionMode;
  /** 1–100. Used in "quality" mode. */
  quality: number;
  /** Used in "look" mode. */
  look: LookLevel;
  /** Target size in kilobytes of 1000 bytes. Used in "target" mode. */
  targetKB: number;
  /** In "target" mode, shrink dimensions when quality alone cannot reach the target. */
  targetAllowResize: boolean;
  /** Reduce PNG output to a palette (lossy, much smaller) instead of lossless. */
  pngReduceColors: boolean;
  resize: ResizeSettings;
  /** Hex colour used behind transparent pixels when the output has no alpha channel. */
  background: string;
  widths: WidthSettings;
}

export interface Settings extends EncodeSettings {
  /** File name with tokens, such as "{name}-{width}". */
  pattern: string;
  /** The recipe that was applied last, or null once a setting was changed by hand. */
  recipe: string | null;
  /** Press again by itself when a setting changes. */
  live: boolean;
  /** Keep the batch on this device for the next visit. */
  keep: boolean;
}

/** A setting that holds for one image only. */
export interface OwnSettings {
  quality: number;
}

export interface EncoderSupport {
  webp: boolean;
  avif: boolean;
}

/** Where a source image lands on the output canvas. All values are in pixels. */
export interface RenderPlan {
  outWidth: number;
  outHeight: number;
  /** Source crop. */
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  /** Destination rectangle on the output canvas. */
  dx: number;
  dy: number;
  dw: number;
  dh: number;
}

/** One more file made from the same image. */
export interface Variant {
  blob: Blob;
  width: number;
  height: number;
  format: OutputFormat;
}

/** What the image weighed in one format, while the best one was looked for. */
export interface Trial {
  format: OutputFormat;
  bytes: number;
  /** How alike it looked, 0 to 100. Only measured when a size was asked for, since then the looks decide. */
  score: number | null;
}

export interface ProcessOutput {
  blob: Blob;
  width: number;
  height: number;
  format: FileFormat;
  /** Encoder quality 1–100 that was used, or `null` for lossless output. */
  quality: number | null;
  /** Palette size for reduced-colour PNG, otherwise `null`. */
  colors: number | null;
  /** What was asked for and could not be reached. */
  missed: "size" | "look" | null;
  /** How alike the result looks, 0 to 100. `null` when this browser could not measure it. */
  score: number | null;
  /**
   * Why the picture was handed back untouched, if it was: it is small enough as it is, pressing did not make it
   * lighter, or it moves and has to stay whole.
   */
  kept: "fits" | "lightest" | "moves" | null;
  /** Every pixel has the very colour it had in the original. */
  exact: boolean;
  /** Whether a moving picture still moves, or is down to its first frame. */
  animation: "moves" | "lost" | null;
  /** The exact size that was asked for, when the picture has too few pixels for it and must not be enlarged. */
  wanted: { width: number; height: number } | null;
  /** Every format that was tried, when the best one was looked for. */
  tried: Trial[];
  /** The responsive set, narrowest first. Empty unless it was asked for. */
  widths: Variant[];
  fallback: Variant | null;
  /** What the file said besides the picture, and what the pressed file still says. */
  before: Contents | null;
  after: Contents | null;
  /** Small preview for the result list. */
  thumb: Blob | null;
  /** Dimensions of the decoded source image. */
  srcWidth: number;
  srcHeight: number;
}

export interface JobRequest {
  id: string;
  file: Blob;
  sourceFormat: SourceFormat;
  settings: EncodeSettings;
  support: EncoderSupport;
  /** Pre-decoded pixels, sent when the worker cannot decode the file itself (SVG, exotic files). */
  bitmap?: ImageBitmap;
  /** Size the image reports for itself when `bitmap` was rasterised at a different scale. */
  logicalWidth?: number;
  logicalHeight?: number;
}

export type WorkerResponse =
  | { type: "progress"; id: string; progress: number }
  | { type: "thumb"; id: string; thumb: Blob }
  | { type: "need-decode"; id: string }
  | { type: "done"; id: string; output: ProcessOutput }
  | { type: "error"; id: string; message: string };
