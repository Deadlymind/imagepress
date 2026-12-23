/** Sentences about results and settings, in the language of the page. */
import { locale, plural, t } from "@/i18n";
import { colourCount, formatBytes, formatPercent, formatScore, formatSize, percentSaved } from "../format";
import { FORMAT_LABEL } from "../image/formats";
import type { Tally } from "../image/tally";
import type { EncodeSettings, FormatChoice, ProcessOutput, SourceFormat } from "../image/types";
import type { Totals, Trouble } from "./totals";

const COMMAS: Record<string, string> = { ar: "، ", ur: "، ", ja: "、", zh: "、" };
/** "JPEG, 2400 × 1600, 2.08 MB" with the comma of the language. The browser's own lists would say "and" before the last one. */
export const listOf = (parts: readonly string[], lang = locale()): string => parts.join(COMMAS[lang] ?? ", ");

/** "2400 × 1600", which never breaks across two lines. */
export const pixels = (width: number, height: number): string => `${width}\u00a0×\u00a0${height}`;

/** How hard an image was pressed: "Quality 71, similarity 98.8". Or why it was not. */
export function strengthOf({ kept, animation, exact, quality, colors, score }: ProcessOutput, own: boolean, lang = locale()): string {
  if (kept === "fits") return t("Already small enough");
  if (kept) return animation ? t("Animation, left as it was") : t("Already optimised");
  if (exact) return t("Every pixel kept");
  // Without loss, but not every pixel: it was made smaller first, or it came with finer colours.
  const plain = colors === null ? t("Lossless") : colourCount(colors);
  const how = quality === null ? plain : own ? t("Quality {quality}, for this image alone", { quality }) : t("Quality {quality}", { quality });
  return score === null || score >= 100 ? how : t("{how}, similarity {score}", { how, score: formatScore(score, lang) });
}

/** Why a file weighs more than the one it was made from. */
export function heavierBecause({ format, widths }: Pick<ProcessOutput, "format" | "widths">, source: SourceFormat): string {
  if (widths.length) return t("The files of the set weigh more together than the one original.");
  if (format === "png" && source !== "png" && source !== "svg") return t("PNG stores a photo pixel by pixel, which makes it heavy. JPEG or WebP will be lighter.");
  if (source === "svg") return t("The original is a drawing made of shapes, and the pressed file has to hold every pixel.");
  return t("The original was pressed hard before. A new size or format means pressing it again, and that can take more room.");
}

/** What became of a moving picture, and what else could be done with it. `canMove` says whether this browser can press one. */
export function animationText({ animation, kept }: Pick<ProcessOutput, "animation" | "kept">, asked: FormatChoice, canMove: boolean): string {
  if (animation === "moves") {
    if (!kept) return t("It goes on moving. Every frame was pressed on its own.");
    if (kept !== "moves") return "";
    if (!canMove) return t("This browser can only write still pictures, so the animation stays as it came.");
    if (asked === "webp" || asked === "best") return t("This animation is too long to be pressed here, so it stays as it came.");
    return t("This animation stays as it came. With WebP as the format it goes on moving, and it usually gets much lighter.");
  }
  if (animation !== "lost") return "";
  if (!canMove) return t("This browser can only write still pictures, so only the first frame was kept.");
  if (asked === "jpeg" || asked === "png") return t("JPEG and PNG hold a single picture, so only the first frame was kept. WebP goes on moving.");
  return t("This animation is too long to be pressed here, so only the first frame was kept.");
}

export function troubleText(kind: Trouble, count: number): string {
  switch (kind) {
    case "failed":
      return plural(count, "{count} image could not be pressed", "{count} images could not be pressed");
    case "still":
      return plural(count, "{count} animation is a still picture now", "{count} animations are still pictures now");
    case "over":
      return plural(count, "{count} image is over the target size", "{count} images are over the target size");
    case "below":
      return plural(count, "{count} image looks worse than you asked for", "{count} images look worse than you asked for");
    case "heavier":
      return plural(count, "{count} image got heavier", "{count} images got heavier");
  }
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
  if (!images) {
    const off = Math.max(0, saved.before - saved.after);
    // In letters as wide as these, "0 B" reads like a word.
    return { figure: off ? formatBytes(off, lang) : formatSize(0, "KB", 0, lang), headline: saved.images ? tallyText(saved, lang) : t("Nothing on the scale yet"), detail: "" };
  }
  const figure = formatBytes(after, lang);
  const was = formatBytes(before, lang);
  if (working) return { figure, headline: plural(images, "{done} of {count} complete", "{done} of {count} images complete", { done }), detail: t("{size} before", { size: was }) };
  if (!before) return { figure, headline: t("Nothing to save yet"), detail: "" };
  const percent = percentSaved(before, after);
  const alone = weighed === 1;
  const lighter = { percent: formatPercent(percent, lang) };
  const larger = { percent: -percent };
  return {
    figure,
    headline:
      percent > 0
        ? alone ? t("{percent} lighter than the original", lighter) : t("{percent} lighter than the originals", lighter)
        : percent < 0
          ? alone ? t("{percent}% larger than the original", larger) : t("{percent}% larger than the originals", larger)
          : after === before
            ? alone ? t("As heavy as the original") : t("As heavy as the originals")
            : alone ? t("About as heavy as the original") : t("About as heavy as the originals"),
    detail:
      after < before
        ? t("{size} before, {saved} taken off", { size: was, saved: formatBytes(before - after, lang) })
        : after > before
          ? t("{size} before, {added} more now", { size: was, added: formatBytes(after - before, lang) })
          : t("{size} before", { size: was }),
  };
}
