import type { EncodeSettings, FitMode, FormatChoice, NamingMode, PresetId, ResizeMode, Settings } from "./types";

export const STORAGE_KEY = "imagepress:settings:v1";

export const DEFAULT_SETTINGS: Settings = {
  format: "original",
  mode: "quality",
  quality: 80,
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
  naming: { mode: "suffix", text: "-min" },
  preset: "custom",
  live: true,
};

export interface Preset {
  id: PresetId;
  label: string;
  summary: string;
  /** Applied on top of the current settings. Naming and live update are left alone. */
  apply: Partial<EncodeSettings>;
}

const resizeBase = DEFAULT_SETTINGS.resize;

/**
 * Presets ask for WebP where that is the best choice. Browsers that cannot write WebP
 * fall back to JPEG automatically (see `supportedFormat`).
 */
export const PRESETS: Preset[] = [
  {
    id: "web",
    label: "Web",
    summary: "WebP · quality 80 · max 1920 px wide",
    apply: {
      format: "webp",
      mode: "quality",
      quality: 80,
      pngReduceColors: true,
      resize: { ...resizeBase, mode: "max", maxWidth: 1920, maxHeight: null },
    },
  },
  {
    id: "email",
    label: "Email",
    summary: "JPEG · under 250 KB · max 1280 px",
    apply: {
      format: "jpeg",
      mode: "target",
      targetKB: 250,
      targetAllowResize: true,
      resize: { ...resizeBase, mode: "max", maxWidth: 1280, maxHeight: 1280 },
    },
  },
  {
    id: "social",
    label: "Social",
    summary: "JPEG · quality 85 · 1080 × 1080 crop",
    apply: {
      format: "jpeg",
      mode: "quality",
      quality: 85,
      resize: { ...resizeBase, mode: "exact", width: 1080, height: 1080, fit: "cover" },
    },
  },
  {
    id: "thumbnail",
    label: "Thumbnail",
    summary: "WebP · quality 70 · 320 × 320 crop",
    apply: {
      format: "webp",
      mode: "quality",
      quality: 70,
      resize: { ...resizeBase, mode: "exact", width: 320, height: 320, fit: "cover" },
    },
  },
];

export function applyPreset(settings: Settings, id: PresetId): Settings {
  const preset = PRESETS.find((p) => p.id === id);
  if (!preset) return settings;
  return { ...settings, ...preset.apply, preset: id };
}

/** The part of the settings that affects the encoded bytes. */
export function encodeSettingsOf(settings: Settings): EncodeSettings {
  return {
    format: settings.format,
    mode: settings.mode,
    quality: settings.quality,
    targetKB: settings.targetKB,
    targetAllowResize: settings.targetAllowResize,
    pngReduceColors: settings.pngReduceColors,
    resize: settings.resize,
    background: settings.background,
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
  const compression = settings.mode === "quality" ? ["q", settings.quality] : ["t", settings.targetKB, settings.targetAllowResize];
  return JSON.stringify([settings.format, compression, settings.pngReduceColors, resize, settings.background.toLowerCase()]);
}

const FORMATS: FormatChoice[] = ["original", "jpeg", "png", "webp", "avif"];
const RESIZE_MODES: ResizeMode[] = ["none", "max", "percent", "exact"];
const FITS: FitMode[] = ["contain", "cover", "stretch"];
const NAMING_MODES: NamingMode[] = ["suffix", "prefix", "none"];
const PRESET_IDS = ["web", "email", "social", "thumbnail", "custom"];

const oneOf = <T,>(value: unknown, allowed: readonly T[], fallback: T): T => (allowed.includes(value as T) ? (value as T) : fallback);
const bool = (value: unknown, fallback: boolean) => (typeof value === "boolean" ? value : fallback);
const num = (value: unknown, min: number, max: number, fallback: number) =>
  typeof value === "number" && Number.isFinite(value) ? Math.min(max, Math.max(min, Math.round(value))) : fallback;
const optionalNum = (value: unknown, min: number, max: number, fallback: number | null) =>
  value === null ? null : typeof value === "number" && Number.isFinite(value) ? Math.min(max, Math.max(min, Math.round(value))) : fallback;

export const LIMITS = {
  quality: { min: 1, max: 100 },
  targetKB: { min: 5, max: 50_000 },
  dimension: { min: 1, max: 16_384 },
  percent: { min: 1, max: 400 },
  namingText: 40,
};

/** Rebuilds a valid settings object from anything read out of storage. */
export function sanitizeSettings(raw: unknown): Settings {
  const d = DEFAULT_SETTINGS;
  if (!raw || typeof raw !== "object") return d;
  const s = raw as Record<string, unknown>;
  const r = (s.resize && typeof s.resize === "object" ? s.resize : {}) as Record<string, unknown>;
  const n = (s.naming && typeof s.naming === "object" ? s.naming : {}) as Record<string, unknown>;
  const dim = LIMITS.dimension;
  return {
    format: oneOf(s.format, FORMATS, d.format),
    mode: oneOf(s.mode, ["quality", "target"] as const, d.mode),
    quality: num(s.quality, LIMITS.quality.min, LIMITS.quality.max, d.quality),
    targetKB: num(s.targetKB, LIMITS.targetKB.min, LIMITS.targetKB.max, d.targetKB),
    targetAllowResize: bool(s.targetAllowResize, d.targetAllowResize),
    pngReduceColors: bool(s.pngReduceColors, d.pngReduceColors),
    resize: {
      mode: oneOf(r.mode, RESIZE_MODES, d.resize.mode),
      maxWidth: optionalNum(r.maxWidth, dim.min, dim.max, d.resize.maxWidth),
      maxHeight: optionalNum(r.maxHeight, dim.min, dim.max, d.resize.maxHeight),
      percent: num(r.percent, LIMITS.percent.min, LIMITS.percent.max, d.resize.percent),
      width: num(r.width, dim.min, dim.max, d.resize.width),
      height: num(r.height, dim.min, dim.max, d.resize.height),
      fit: oneOf(r.fit, FITS, d.resize.fit),
      upscale: bool(r.upscale, d.resize.upscale),
    },
    background: typeof s.background === "string" && /^#[0-9a-f]{6}$/i.test(s.background) ? s.background : d.background,
    naming: {
      mode: oneOf(n.mode, NAMING_MODES, d.naming.mode),
      text: typeof n.text === "string" ? n.text.slice(0, LIMITS.namingText) : d.naming.text,
    },
    preset: oneOf(s.preset, PRESET_IDS, d.preset) as Settings["preset"],
    live: bool(s.live, d.live),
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

export function saveSettings(settings: Settings) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Storage can be full or blocked (private mode); settings then last for this visit only.
  }
}
