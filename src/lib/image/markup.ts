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
  const sources = (indent: string) => `srcset="\n${files.map((file) => `${indent}  ${address(file.name)} ${file.width}w`).join(",\n")}"`;
  const sizes = `sizes="(min-width: ${shown}px) ${shown}px, 100vw"`;
  // The file to use without srcset: the narrowest one that still fills its place.
  const plain = files.find((file) => file.width >= shown) ?? files[files.length - 1];
  const rest = [`width="${width}"`, `height="${height}"`, 'alt=""', 'loading="lazy"', 'decoding="async"'];
  const tag = (name: string, attributes: string[], indent: string) => `${indent}<${name}\n${attributes.map((one) => `${indent}  ${one}`).join("\n")}>`;
  if (!fallback) return tag("img", [`src="${address(plain.name)}"`, sources("  "), sizes, ...rest], "");
  return `<picture>
${tag("source", [`type="${OUTPUT_MIME[format]}"`, sources("    "), sizes], "  ")}
${tag("img", [`src="${address(fallback.name)}"`, ...rest], "  ")}
</picture>`;
}

const text = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;");

/** A page with every set in it. It works as it is when it is opened next to the files. */
export function markupPage(sets: readonly { name: string; markup: string }[]): string {
  const parts = sets.map(({ name, markup }) => `<h2>${text(name)}</h2>\n${markup}`);
  return `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Pictures</title>
<style>img { max-width: 100%; height: auto }</style>

${parts.join("\n\n")}
</html>
`;
}
