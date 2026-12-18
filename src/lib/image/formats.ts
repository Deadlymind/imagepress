import type { EncoderSupport, FormatChoice, OutputFormat, SourceFormat } from "./types";

export const SOURCE_MIME: Record<SourceFormat, string> = {
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  avif: "image/avif",
  gif: "image/gif",
  bmp: "image/bmp",
  svg: "image/svg+xml",
};

export const OUTPUT_MIME: Record<OutputFormat, string> = {
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  avif: "image/avif",
};

export const OUTPUT_EXT: Record<OutputFormat, string> = {
  jpeg: "jpg",
  png: "png",
  webp: "webp",
  avif: "avif",
};

export const FORMAT_LABEL: Record<SourceFormat, string> = {
  jpeg: "JPEG",
  png: "PNG",
  webp: "WebP",
  avif: "AVIF",
  gif: "GIF",
  bmp: "BMP",
  svg: "SVG",
};

const MIME_TO_FORMAT: Record<string, SourceFormat> = {
  "image/jpeg": "jpeg",
  "image/jpg": "jpeg",
  "image/pjpeg": "jpeg",
  "image/png": "png",
  "image/webp": "webp",
  "image/avif": "avif",
  "image/gif": "gif",
  "image/bmp": "bmp",
  "image/x-ms-bmp": "bmp",
  "image/svg+xml": "svg",
};

const EXT_TO_FORMAT: Record<string, SourceFormat> = {
  jpg: "jpeg",
  jpeg: "jpeg",
  jfif: "jpeg",
  png: "png",
  webp: "webp",
  avif: "avif",
  gif: "gif",
  bmp: "bmp",
  svg: "svg",
};

/** `accept` attribute for the file picker. */
export const ACCEPT_ATTR = "image/jpeg,image/png,image/webp,image/avif,image/gif,image/bmp,image/svg+xml,.jpg,.jpeg,.jfif,.png,.webp,.avif,.gif,.bmp,.svg";

/** Works out the image format from the MIME type, falling back to the file extension. */
export function detectSourceFormat(file: { type: string; name?: string }): SourceFormat | null {
  const byMime = MIME_TO_FORMAT[file.type.toLowerCase()];
  if (byMime) return byMime;
  const ext = file.name?.split(".").pop()?.toLowerCase();
  return (ext && EXT_TO_FORMAT[ext]) || null;
}

/** Formats that have no alpha channel, so transparent pixels need a background colour. */
export function isOpaqueFormat(format: OutputFormat): boolean {
  return format === "jpeg";
}

export function isLossyFormat(format: OutputFormat): boolean {
  return format !== "png";
}

/** Replaces a format the browser cannot encode with the closest one it can. */
export function supportedFormat(format: OutputFormat, support: EncoderSupport, fallback: OutputFormat = "jpeg"): OutputFormat {
  if (format === "avif" && !support.avif) return support.webp ? "webp" : fallback;
  if (format === "webp" && !support.webp) return fallback;
  return format;
}

/**
 * Picks the output format for one image.
 * "Keep original" maps formats that cannot be written (GIF, BMP, SVG) to PNG, which keeps
 * transparency and sharp edges.
 */
export function resolveOutputFormat(choice: FormatChoice, source: SourceFormat, support: EncoderSupport): OutputFormat {
  if (choice !== "original") return supportedFormat(choice, support);
  switch (source) {
    case "jpeg":
      return "jpeg";
    case "webp":
      return supportedFormat("webp", support, "png");
    case "avif":
      return supportedFormat("avif", support, "png");
    default:
      return "png";
  }
}
