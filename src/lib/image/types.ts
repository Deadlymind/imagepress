/** Formats ImagePress can read. */
export type SourceFormat = "jpeg" | "png" | "webp" | "avif" | "gif" | "bmp" | "svg";

/** Formats ImagePress can write (AVIF and WebP only where the browser can encode them). */
export type OutputFormat = "jpeg" | "png" | "webp" | "avif";

export type FormatChoice = OutputFormat | "original";
export type CompressionMode = "quality" | "target";
export type ResizeMode = "none" | "max" | "percent" | "exact";
export type FitMode = "contain" | "cover" | "stretch";
export type NamingMode = "suffix" | "prefix" | "none";
export type PresetId = "web" | "email" | "social" | "thumbnail";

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

/** Everything that changes the encoded bytes. Changing any of these re-runs the batch. */
export interface EncodeSettings {
  format: FormatChoice;
  mode: CompressionMode;
  /** 1–100. Used in "quality" mode. */
  quality: number;
  /** Target size in kilobytes. Used in "target" mode. */
  targetKB: number;
  /** In "target" mode, shrink dimensions when quality alone cannot reach the target. */
  targetAllowResize: boolean;
  /** Reduce PNG output to a palette (lossy, much smaller) instead of lossless. */
  pngReduceColors: boolean;
  resize: ResizeSettings;
  /** Hex colour used behind transparent pixels when the output has no alpha channel. */
  background: string;
}

export interface NamingSettings {
  mode: NamingMode;
  text: string;
}

export interface Settings extends EncodeSettings {
  naming: NamingSettings;
  preset: PresetId | "custom";
  /** Re-run the batch automatically when a setting changes. */
  live: boolean;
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

export interface ProcessOutput {
  blob: Blob;
  width: number;
  height: number;
  format: OutputFormat;
  /** Encoder quality 1–100 that was used, or `null` for lossless output. */
  quality: number | null;
  /** Palette size for reduced-colour PNG, otherwise `null`. */
  colors: number | null;
  /** `true`/`false` in target-size mode, `null` otherwise. */
  targetMet: boolean | null;
  /** The source bytes were returned because re-encoding would not have made the file smaller. */
  keptOriginal: boolean;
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
  | { type: "need-decode"; id: string }
  | { type: "done"; id: string; output: ProcessOutput }
  | { type: "error"; id: string; message: string };

export type ItemStatus = "queued" | "processing" | "done" | "error" | "cancelled";

export interface BatchItem {
  id: string;
  file: File;
  name: string;
  sourceFormat: SourceFormat;
  status: ItemStatus;
  /** 0–1 while processing. */
  progress: number;
  error?: string;
  output?: ProcessOutput;
  /** Object URL of `output.blob`. */
  url?: string;
  /** Object URL of `output.thumb`. */
  thumbUrl?: string;
  /** Key of the encode settings that produced `output`. */
  settingsKey?: string;
}
