import { locale, plural, t } from "@/i18n";

const units = { B: "byte", KB: "kilobyte", MB: "megabyte", GB: "gigabyte" };
const sizeFormats = new Map<string, Intl.NumberFormat>();
const percentFormats = new Map<string, Intl.NumberFormat>();

/** Localized readout of an already rounded percentage, without changing CSS or slider values. */
export function formatPercent(percent: number, lang = locale()): string {
  if (lang === "en") return `${percent}%`;
  let format = percentFormats.get(lang);
  if (!format) {
    format = new Intl.NumberFormat(lang, { style: "percent", useGrouping: false });
    percentFormats.set(lang, format);
  }
  return format.format(percent / 100);
}

/** Format an already scaled size without changing the measurement or precision. The number and its unit stay on one line. */
export function formatSize(value: number, unit: keyof typeof units, digits = 0, lang = locale()): string {
  if (lang === "en") return `${value.toFixed(digits)}\u00a0${unit}`;
  const key = `${lang}-${unit}-${digits}`;
  let format = sizeFormats.get(key);
  if (!format) {
    format = new Intl.NumberFormat(lang, {
      style: "unit",
      unit: units[unit],
      // In Arabic the short megabyte has two letters, but the short kilobyte is a whole word. The narrow forms are alike.
      unitDisplay: lang === "ar" ? "narrow" : "short",
      useGrouping: false,
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    });
    sizeFormats.set(key, format);
  }
  return format.format(value).replaceAll(" ", "\u00a0");
}

/** Formats a byte count. 1 KB is 1000 bytes, as on the packaging of every disk and in the size limits of most websites. */
export function formatBytes(bytes: number, lang = locale()): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "—";
  if (bytes < 1000) return formatSize(bytes, "B", 0, lang);
  const kb = bytes / 1000;
  // 999.6 KB would be printed as "1000 KB".
  if (kb < 999.5) return formatSize(kb, "KB", kb < 9.95 ? 1 : 0, lang);
  const mb = kb / 1000;
  if (mb < 999.5) return formatSize(mb, "MB", mb < 9.995 ? 2 : 1, lang);
  return formatSize(mb / 1000, "GB", 2, lang);
}

/** A round weight, as on the marks of a scale: "2 MB", "1.5 MB", "250 KB". */
export function formatMark(bytes: number, lang = locale()): string {
  const [value, unit] = bytes < 1000 ? [bytes, "B" as const] : bytes < 1_000_000 ? [bytes / 1000, "KB" as const] : bytes < 1e9 ? [bytes / 1_000_000, "MB" as const] : [bytes / 1e9, "GB" as const];
  return formatSize(value, unit, Number.isInteger(Math.round(value * 1000) / 1000) ? 0 : 1, lang);
}

/** A similarity score with one decimal, "98.8". Only a perfect copy gets a plain "100". */
export function formatScore(score: number, lang = locale()): string {
  return score >= 100 ? "100" : score.toLocaleString(lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

/** Share of the original size that was removed, as a whole percentage. Negative when the file grew. */
export function percentSaved(before: number, after: number): number {
  if (before <= 0) return 0;
  const percent = Math.round((1 - after / before) * 100);
  // Rounding must not claim that a file vanished when it did not.
  if (percent >= 100 && after > 0) return 99;
  // Never the zero with a minus sign.
  return percent || 0;
}

/** "−63%", "+391%", and a plain "0%" only when not one byte was gained or lost. Half a percent either way reads "≈0%". */
export function formatChange(before: number, after: number, lang = locale()): string {
  const percent = percentSaved(before, after);
  const sign = percent > 0 ? "−" : percent < 0 ? "+" : before === after ? "" : "≈";
  return `${sign}${formatPercent(Math.abs(percent), lang)}`;
}

export function colourCount(count: number): string {
  return plural(count, "{count} colour", "{count} colours");
}

const SIZE = /^(\d+) × (\d+) px (.*)$/;
/** Messages that begin with a size, by what follows it. */
const ABOUT_SIZE: Record<string, string> = {
  "is more than this browser can draw. Set a smaller size under “Resize”.": "{width} × {height} px is more than this browser can draw. Set a smaller size under “Resize”.",
  "is more than this browser can open.": "{width} × {height} px is more than this browser can open.",
};

/** Worker messages stay in their source language until rendered, even across a language switch. */
export function imageError(message?: string): string {
  const fallback = "This image could not be processed.";
  if (!message) return t(fallback);
  const [, width, height, rest] = SIZE.exec(message) ?? [];
  if (rest && ABOUT_SIZE[rest]) return t(ABOUT_SIZE[rest], { width, height });
  const translated = t(message);
  // Browsers may supply implementation-specific DOMException messages.
  return translated !== message || locale() === "en" ? translated : t(fallback);
}
