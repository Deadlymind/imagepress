/** Writes the HTML for a responsive set. */
import { OUTPUT_MIME } from "./formats";
import type { OutputFormat } from "./types";

export interface PictureSet {
  format: OutputFormat;
  /** The files, narrowest first. */
  files: readonly { name: string; width: number }[];
  /** For browsers that do not know the format. */
  fallback?: { name: string };
  /** Size of the picture itself, so the page can keep its place free. */
  width: number;
  height: number;
  /** The widest it is ever shown, in CSS pixels. */
  shown: number;
}

/** In srcset a space or a comma would end the address. */
const address = (name: string) => encodeURIComponent(name).replace(/%2F/g, "/");

export function pictureMarkup({ format, files, fallback, width, height, shown }: PictureSet): string {
  const srcset = (indent: string) => files.map((file) => `${address(file.name)} ${file.width}w`).join(`,\n${indent}`);
  const sizes = `(min-width: ${shown}px) ${shown}px, 100vw`;
  // The file to use without srcset: the narrowest one that still fills its place.
  const plain = files.find((file) => file.width >= shown) ?? files[files.length - 1];
  const rest = `width="${width}" height="${height}" alt="" loading="lazy" decoding="async"`;
  if (!fallback) {
    return `<img
  src="${address(plain.name)}"
  srcset="${srcset("          ")}"
  sizes="${sizes}"
  ${rest}>`;
  }
  return `<picture>
  <source
    type="${OUTPUT_MIME[format]}"
    srcset="${srcset("            ")}"
    sizes="${sizes}">
  <img src="${address(fallback.name)}" ${rest}>
</picture>`;
}
