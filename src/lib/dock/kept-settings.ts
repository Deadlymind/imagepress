/** Where the settings are kept between two visits. */
import { fromClassic } from "../../kit/classic";
import { DEFAULT_SETTINGS, sanitizeSettings } from "../image/settings";
import type { Settings } from "../image/types";

const STORAGE_KEY = "imagepress:dock-settings:v1";
/**
 * The settings of the classic design, which this one reads and leaves alone. Until 23 December 2026 this design kept its
 * own there as well, so everything it knows may stand in them.
 */
export const CLASSIC_KEY = "imagepress:settings:v1";

const read = (key: string): Record<string, unknown> | null => {
  try {
    const found: unknown = JSON.parse(window.localStorage.getItem(key) ?? "null");
    return found && typeof found === "object" ? (found as Record<string, unknown>) : null;
  } catch {
    return null;
  }
};

/** Settings that the classic design calls by another name. */
const CLASSIC_NAMES: Readonly<Record<string, string>> = { pattern: "naming", recipe: "preset" };

/** The settings that really stand in this record. What it does not know must not come over as a default. */
function entriesOf(raw: Record<string, unknown>): [string, unknown][] {
  return Object.entries(sanitizeSettings(raw)).filter(([name]) => name in raw || (CLASSIC_NAMES[name] ?? name) in raw);
}

/**
 * What the classic design makes of settings that this one left there. It writes that back as soon as anything is
 * changed over there, and then it is no choice of anybody.
 */
const asClassicReads = (raw: Record<string, unknown>) => ({
  ...raw,
  format: raw.format === "best" ? "original" : raw.format,
  mode: raw.mode === "look" ? "quality" : raw.mode,
  pattern: undefined,
  naming: raw.naming ?? { mode: "suffix", text: "-min" },
  recipe: null,
  preset: raw.preset ?? "custom",
});

/** Settings that only mean something together: a new quality is there to be used, and a recipe is the sum of its settings. */
const TOGETHER: Readonly<Record<string, readonly string[]>> = {
  quality: ["mode"],
  targetKB: ["mode"],
  recipe: ["format", "mode", "quality", "targetKB", "targetAllowResize", "pngReduceColors", "resize"],
};

/**
 * The settings of this design. Whatever was changed in the classic one since the last look comes along, setting by
 * setting: the last change wins, and everything else that was chosen here stays.
 */
export function loadSettings(): Settings {
  const own = read(STORAGE_KEY);
  const classic = read(CLASSIC_KEY);
  if (!classic) return own ? sanitizeSettings(own) : DEFAULT_SETTINGS;
  const there = entriesOf(classic);
  const { news, taken } = fromClassic("settings", [...there, ...entriesOf(asClassicReads(classic))]);
  const fresh = there.filter((entry) => news.includes(entry));
  if (own && !fresh.length) return sanitizeSettings(own);
  const wanted = new Set(fresh.flatMap(([name, value]) => (value === null ? [name] : [name, ...(TOGETHER[name] ?? [])])));
  // As with a change made here, the recipe is left behind when one of its settings is another one now.
  const settings = sanitizeSettings({ ...own, recipe: null, ...Object.fromEntries(there.filter(([name]) => !own || wanted.has(name))) });
  saveSettings(settings);
  taken();
  return settings;
}

/** Forgets the settings, also those of the classic design: whoever wants them gone means all. What it gives back puts them there again. */
export function forgetSettings(): () => void {
  const kept = [STORAGE_KEY, CLASSIC_KEY].map((key) => {
    try {
      const text = window.localStorage.getItem(key);
      window.localStorage.removeItem(key);
      return [key, text] as const;
    } catch {
      // A blocked storage holds nothing.
      return [key, null] as const;
    }
  });
  return () => {
    for (const [key, text] of kept) {
      try {
        if (text !== null) window.localStorage.setItem(key, text);
      } catch {
        // There was room for it a moment ago. If not, it stays forgotten.
      }
    }
  };
}

export function saveSettings(settings: Settings): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Storage can be full or blocked (private mode); settings then last for this visit only.
  }
}
