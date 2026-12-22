/** Sentences about results and settings, in the language of the page. */
import { locale, plural, t } from "@/i18n";
import { colourCount, formatBytes, formatPercent, formatScore, percentSaved } from "../format";
import { FORMAT_LABEL } from "../image/formats";
import type { Tally } from "../image/tally";
import type { EncodeSettings, ProcessOutput } from "../image/types";
import type { Totals } from "./totals";

const COMMAS: Record<string, string> = { ar: "، ", ur: "، ", ja: "、", zh: "、" };
/** "JPEG, 2400 × 1600, 2.08 MB" with the comma of the language. The browser's own lists would say "and" before the last one. */
export const listOf = (parts: readonly string[], lang = locale()): string => parts.join(COMMAS[lang] ?? ", ");

/** "2400 × 1600", which never breaks across two lines. */
export const pixels = (width: number, height: number): string => `${width}\u00a0×\u00a0${height}`;

/** How hard an image was pressed: "Quality 71, similarity 98.8". */
export function strengthOf(output: ProcessOutput, own: boolean, lang = locale()): string {
  if (output.animation === "kept") return t("Animation, left as it was");
  if (output.keptOriginal) return t("Already optimised");
  const { quality, colors, score } = output;
  const how = quality === null ? (colors === null ? t("Every pixel kept") : colourCount(colors)) : own ? t("Quality {quality}, for this image alone", { quality }) : t("Quality {quality}", { quality });
  return score === null || score >= 100 ? how : t("{how}, similarity {score}", { how, score: formatScore(score, lang) });
}

/** What a recipe does, in one line. */
export function recipeText({ format, mode, quality, targetKB, resize, widths }: EncodeSettings, lang = locale()): string {
  const parts = [format === "original" ? t("Original format") : format === "best" ? t("Best format for each image") : FORMAT_LABEL[format]];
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

const dayText = (day: string, lang: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString(lang === "en" ? "en-GB" : lang, { dateStyle: "long", timeZone: "UTC" });

/** "taken off 12 images on this device since 22 December 2026" */
export function tallyText({ images, since }: Tally, lang = locale()): string {
  if (!since) return plural(images, "taken off {count} image on this device", "taken off {count} images on this device");
  return plural(images, "taken off {count} image on this device since {day}", "taken off {count} images on this device since {day}", { day: dayText(since, lang) });
}

export interface Verdict {
  /** The weight in huge letters. */
  figure: string;
  headline: string;
  detail: string;
}

/** What the scale says about the batch. An empty scale tells what was taken off so far. */
export function verdictOf({ images, done, working, weighed, before, after }: Totals, saved: Tally, lang = locale()): Verdict {
  if (!images) return { figure: formatBytes(Math.max(0, saved.before - saved.after), lang), headline: saved.images ? tallyText(saved, lang) : t("Nothing on the scale yet"), detail: "" };
  const figure = formatBytes(after, lang);
  if (working) return { figure, headline: plural(images, "{done} of {count} complete", "{done} of {count} images complete", { done }), detail: t("{size} before", { size: formatBytes(before, lang) }) };
  if (!before) return { figure, headline: t("Nothing to save yet"), detail: "" };
  const percent = percentSaved(before, after);
  const alone = weighed === 1;
  const lighter = { percent: formatPercent(percent, lang) };
  const larger = { percent: Math.max(1, -percent) };
  return {
    figure,
    headline:
      percent > 0
        ? alone ? t("{percent} lighter than the original", lighter) : t("{percent} lighter than the originals", lighter)
        : after > before
          ? alone ? t("{percent}% larger than the original", larger) : t("{percent}% larger than the originals", larger)
          : alone ? t("As heavy as the original") : t("As heavy as the originals"),
    detail: after < before ? t("{size} before, {saved} taken off", { size: formatBytes(before, lang), saved: formatBytes(before - after, lang) }) : t("{size} before", { size: formatBytes(before, lang) }),
  };
}
