/** Sentences about results and settings, in the language of the page. */
import { locale, plural, t } from "@/i18n";
import { colourCount, formatBytes, formatPercent, formatScore } from "../format";
import { FORMAT_LABEL } from "../image/formats";
import type { EncodeSettings, ProcessOutput } from "../image/types";

/** "JPEG, 2400 × 1600, 2.08 MB" with the separators of the language. */
export const listOf = (parts: readonly string[], lang = locale()): string => new Intl.ListFormat(lang, { type: "unit", style: "long" }).format(parts);

/** "2400 × 1600", which never breaks across two lines. */
export const pixels = (width: number, height: number): string => `${width}\u00a0×\u00a0${height}`;

/** How hard an image was pressed: "Quality 71, similarity 98.8". */
export function strengthOf(output: ProcessOutput, own: boolean, lang = locale()): string {
  if (output.keptOriginal) return t("Already optimised");
  const { quality, colors, score } = output;
  const how = quality === null ? (colors === null ? t("Every pixel kept") : colourCount(colors)) : own ? t("Quality {quality}, for this image alone", { quality }) : t("Quality {quality}", { quality });
  return score === null || score >= 100 ? how : t("{how}, similarity {score}", { how, score: formatScore(score, lang) });
}

/** What a recipe does, in one line. */
export function recipeText({ format, mode, quality, targetKB, resize, widths }: EncodeSettings, lang = locale()): string {
  const parts = [format === "original" ? t("Original format") : FORMAT_LABEL[format]];
  parts.push(mode === "quality" ? t("Quality {quality}", { quality }) : mode === "look" ? t("Keep the look") : t("under {size}", { size: formatBytes(targetKB * 1000, lang) }));
  const { mode: way, maxWidth, maxHeight, percent, width, height } = resize;
  if (way === "max" && maxWidth && maxHeight) parts.push(t("up to {width} × {height} px", { width: maxWidth, height: maxHeight }));
  else if (way === "max" && maxWidth) parts.push(t("up to {width} px wide", { width: maxWidth }));
  else if (way === "max" && maxHeight) parts.push(t("up to {height} px high", { height: maxHeight }));
  else if (way === "percent") parts.push(t("scaled to {percent}", { percent: formatPercent(percent, lang) }));
  else if (way === "exact") parts.push(t("{width} × {height} px", { width, height }));
  if (widths.on) parts.push(plural(widths.list.length, "{count} width", "{count} widths"));
  return listOf(parts, lang);
}
