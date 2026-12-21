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

/** Format an already scaled size without changing the measurement or precision. */
export function formatSize(value: number, unit: keyof typeof units, digits = 0, lang = locale()): string {
  if (lang === "en") return `${value.toFixed(digits)} ${unit}`;
  const key = `${lang}-${unit}-${digits}`;
  let format = sizeFormats.get(key);
  if (!format) {
    format = new Intl.NumberFormat(lang, {
      style: "unit", unit: units[unit], useGrouping: false, minimumFractionDigits: digits, maximumFractionDigits: digits,
    });
    sizeFormats.set(key, format);
  }
  return format.format(value);
}

/** Formats a byte count the way file managers do: 1 KB = 1024 bytes. */
export function formatBytes(bytes: number, lang = locale()): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "—";
  if (bytes < 1024) return formatSize(bytes, "B", 0, lang);
  const kb = bytes / 1024;
  if (kb < 1024) return formatSize(kb, "KB", kb < 10 ? 1 : 0, lang);
  const mb = kb / 1024;
  if (mb < 1024) return formatSize(mb, "MB", mb < 10 ? 2 : 1, lang);
  return formatSize(mb / 1024, "GB", 2, lang);
}

/** Share of the original size that was removed, as a whole percentage. Negative when the file grew. */
export function percentSaved(before: number, after: number): number {
  if (before <= 0) return 0;
  const percent = Math.round((1 - after / before) * 100);
  // Rounding must not claim that a file vanished or stayed identical when it did not.
  if (percent >= 100 && after > 0) return 99;
  return percent;
}

export function colourCount(count: number): string {
  return plural(count, "{count} colour", "{count} colours");
}

/** Worker messages stay in their source language until rendered, even across a language switch. */
export function imageError(message?: string): string {
  const fallback = "This image could not be processed.";
  if (!message) return t(fallback);
  const dimensions = /^Output of (\d+) × (\d+) px is larger than the browser can draw\.$/.exec(message);
  if (dimensions) {
    return t("Output of {width} × {height} px is larger than the browser can draw.", {
      width: dimensions[1], height: dimensions[2],
    });
  }
  const translated = t(message);
  // Browsers may supply implementation-specific DOMException messages.
  return translated !== message || locale() === "en" ? translated : t(fallback);
}
