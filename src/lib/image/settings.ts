import type { EncodeSettings, FitMode, FormatChoice, LookLevel, OwnSettings, ResizeMode, Settings, WidthSettings } from "./types";

const STORAGE_KEY = "imagepress:settings:v1";

/** The similarity an image has to reach at each level. Chosen by comparing real encodes: see similarity.ts. */
export const LOOKS: Record<LookLevel, number> = { strict: 0.993, normal: 0.988, loose: 0.975 };

export const DEFAULT_SETTINGS: Settings = {
  format: "original",
  mode: "look",
  quality: 80,
  look: "normal",
  targetKB: 200,
  targetAllowResize: true,
  pngReduceColors: true,
  resize: {
    mode: "none",
    maxWidth: 1920,
    maxHeight: null,
    percent: 50,
    width: 1080,
    height: 1080,
    fit: "cover",
    upscale: false,
  },
  background: "#ffffff",
  widths: { on: false, list: [480, 800, 1200, 1600], shown: 800, fallback: true },
  pattern: "{name}-min",
  recipe: null,
  live: true,
  keep: true,
};

export const LIMITS = {
  quality: { min: 1, max: 100 },
  targetKB: { min: 5, max: 50_000 },
  dimension: { min: 1, max: 16_384 },
  percent: { min: 1, max: 400 },
  /** Of a responsive set. */
  width: { min: 16, max: 8000 },
  shown: { min: 16, max: 8000 },
  widthCount: 8,
  pattern: 80,
} as const;

/** The part of the settings that affects the encoded bytes. */
export function encodeSettingsOf(settings: EncodeSettings, own?: OwnSettings): EncodeSettings {
  return {
    format: settings.format,
    mode: own ? "quality" : settings.mode,
    quality: own ? own.quality : settings.quality,
    look: settings.look,
    targetKB: settings.targetKB,
    targetAllowResize: settings.targetAllowResize,
    pngReduceColors: settings.pngReduceColors,
    resize: settings.resize,
    background: settings.background,
    widths: settings.widths,
  };
}

/** Stable key: two settings objects with the same key produce the same files. */
export function encodeKey(settings: EncodeSettings): string {
  const r = settings.resize;
  // Only the fields the active mode reads take part, so unrelated edits do not re-run the batch.
  const resize =
    r.mode === "none"
      ? ["none"]
      : r.mode === "max"
        ? ["max", r.maxWidth, r.maxHeight, r.upscale]
        : r.mode === "percent"
          ? ["percent", r.percent, r.upscale]
          : ["exact", r.width, r.height, r.fit, r.upscale];
  const weight =
    settings.mode === "quality" ? ["q", settings.quality] : settings.mode === "look" ? ["l", settings.look] : ["t", settings.targetKB, settings.targetAllowResize];
  // The width on the page only matters to the fallback picture; the snippet is written at export.
  const widths = settings.widths.on ? [settings.widths.list, settings.widths.fallback && settings.widths.shown] : 0;
  return JSON.stringify([settings.format, weight, settings.pngReduceColors, resize, settings.background.toLowerCase(), widths]);
}

const FORMATS: FormatChoice[] = ["original", "best", "jpeg", "png", "webp", "avif"];
const RESIZE_MODES: ResizeMode[] = ["none", "max", "percent", "exact"];
const FITS: FitMode[] = ["contain", "cover", "stretch"];

const record = (value: unknown): Record<string, unknown> => (value && typeof value === "object" ? (value as Record<string, unknown>) : {});
const oneOf = <T,>(value: unknown, allowed: readonly T[], fallback: T): T => (allowed.includes(value as T) ? (value as T) : fallback);
const bool = (value: unknown, fallback: boolean) => (typeof value === "boolean" ? value : fallback);
const num = (value: unknown, { min, max }: { min: number; max: number }, fallback: number) =>
  typeof value === "number" && Number.isFinite(value) ? Math.min(max, Math.max(min, Math.round(value))) : fallback;
const optionalNum = (value: unknown, range: { min: number; max: number }, fallback: number | null) => (value === null ? null : num(value, range, fallback ?? range.min));

/** Sorts a list of widths, drops doubles and everything out of range. */
export function cleanWidths(list: readonly unknown[]): number[] {
  const { min, max } = LIMITS.width;
  const good = list.map((value) => Math.round(Number(value))).filter((value) => Number.isFinite(value) && value >= min && value <= max);
  return [...new Set(good)].sort((a, b) => a - b).slice(0, LIMITS.widthCount);
}

function readWidths(value: unknown): WidthSettings {
  const d = DEFAULT_SETTINGS.widths;
  const w = record(value);
  const list = Array.isArray(w.list) ? cleanWidths(w.list) : [];
  return { on: bool(w.on, d.on), list: list.length ? list : d.list, shown: num(w.shown, LIMITS.shown, d.shown), fallback: bool(w.fallback, d.fallback) };
}

/** Until December 2026 names were made of a suffix or a prefix. Both are patterns now. */
function readPattern(s: Record<string, unknown>): string {
  // An empty one is a choice too: the file keeps the name it came with.
  if (typeof s.pattern === "string") return s.pattern.slice(0, LIMITS.pattern);
  const naming = record(s.naming);
  if (typeof naming.mode !== "string") return DEFAULT_SETTINGS.pattern;
  const text = typeof naming.text === "string" ? naming.text.slice(0, 40) : "";
  return naming.mode === "suffix" ? `{name}${text}` : naming.mode === "prefix" ? `${text}{name}` : "{name}";
}

/** Rebuilds a valid settings object from anything read out of storage or a file. */
export function sanitizeSettings(raw: unknown): Settings {
  const d = DEFAULT_SETTINGS;
  if (!raw || typeof raw !== "object") return d;
  const s = record(raw);
  const r = record(s.resize);
  return {
    format: oneOf(s.format, FORMATS, d.format),
    mode: oneOf(s.mode, ["quality", "look", "target"] as const, d.mode),
    quality: num(s.quality, LIMITS.quality, d.quality),
    look: oneOf(s.look, ["strict", "normal", "loose"] as const, d.look),
    targetKB: num(s.targetKB, LIMITS.targetKB, d.targetKB),
    targetAllowResize: bool(s.targetAllowResize, d.targetAllowResize),
    pngReduceColors: bool(s.pngReduceColors, d.pngReduceColors),
    resize: {
      mode: oneOf(r.mode, RESIZE_MODES, d.resize.mode),
      maxWidth: optionalNum(r.maxWidth, LIMITS.dimension, d.resize.maxWidth),
      maxHeight: r.maxHeight === undefined ? d.resize.maxHeight : optionalNum(r.maxHeight, LIMITS.dimension, d.resize.maxHeight),
      percent: num(r.percent, LIMITS.percent, d.resize.percent),
      width: num(r.width, LIMITS.dimension, d.resize.width),
      height: num(r.height, LIMITS.dimension, d.resize.height),
      fit: oneOf(r.fit, FITS, d.resize.fit),
      upscale: bool(r.upscale, d.resize.upscale),
    },
    background: typeof s.background === "string" && /^#[0-9a-f]{6}$/i.test(s.background) ? s.background.toLowerCase() : d.background,
    widths: readWidths(s.widths),
    pattern: readPattern(s),
    recipe: typeof s.recipe === "string" ? s.recipe.slice(0, 60) : typeof s.preset === "string" && s.preset !== "custom" ? s.preset.slice(0, 60) : null,
    live: bool(s.live, d.live),
    keep: bool(s.keep, d.keep),
  };
}

export function loadSettings(): Settings {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? sanitizeSettings(JSON.parse(raw)) : DEFAULT_SETTINGS;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function forgetSettings(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // A blocked storage holds nothing.
  }
}

export function saveSettings(settings: Settings): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Storage can be full or blocked (private mode); settings then last for this visit only.
  }
}
