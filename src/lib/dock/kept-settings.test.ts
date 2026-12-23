import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS } from "../image/settings";
import { CLASSIC_KEY, forgetSettings, loadSettings, saveSettings } from "./kept-settings";

const stored = new Map<string, string>();
const place = {
  getItem: (key: string) => stored.get(key) ?? null,
  setItem: (key: string, text: string) => void stored.set(key, text),
  removeItem: (key: string) => void stored.delete(key),
};
beforeEach(() => {
  stored.clear();
  vi.stubGlobal("localStorage", place);
  vi.stubGlobal("window", { localStorage: place });
});
afterEach(() => vi.unstubAllGlobals());

/** What the classic design writes: always all of its settings, whichever of them was changed. */
const RESIZE = { mode: "none", maxWidth: 1920, maxHeight: null, percent: 50, width: 1080, height: 1080, fit: "cover", upscale: false };
const CLASSIC = { format: "original", mode: "quality", quality: 80, targetKB: 200, targetAllowResize: true, pngReduceColors: true, resize: RESIZE, background: "#ffffff", naming: { mode: "suffix", text: "-min" }, preset: "custom", live: true };
const classic = (change: object = {}) => {
  const text = JSON.stringify({ ...CLASSIC, ...change });
  stored.set(CLASSIC_KEY, text);
  return text;
};

describe("the settings of both designs", () => {
  it("begins with its own when there is nothing", () => {
    expect(loadSettings()).toEqual(DEFAULT_SETTINGS);
    expect(stored.size).toBe(0);
  });

  it("takes over what was set in the classic design, and leaves that as it is", () => {
    const text = classic({ format: "webp", quality: 63, naming: { mode: "prefix", text: "small-" } });
    expect(loadSettings()).toMatchObject({ format: "webp", mode: "quality", quality: 63, pattern: "small-{name}", recipe: null, look: "normal" });
    saveSettings({ ...loadSettings(), mode: "look", format: "avif" });
    expect(stored.get(CLASSIC_KEY)).toBe(text);
    // Nothing is new there, so what was chosen here holds.
    expect(loadSettings()).toMatchObject({ format: "avif", mode: "look", quality: 63 });
  });

  it("takes over a later change alone, and what was chosen here stays", () => {
    classic();
    saveSettings({ ...loadSettings(), format: "avif", mode: "look", look: "strict", pattern: "{number}", widths: { ...DEFAULT_SETTINGS.widths, on: true } });
    classic({ background: "#336699" });
    expect(loadSettings()).toMatchObject({ background: "#336699", format: "avif", mode: "look", look: "strict", pattern: "{number}", widths: { on: true } });
    // A quality that was set there is there to be used.
    classic({ background: "#336699", quality: 41 });
    expect(loadSettings()).toMatchObject({ quality: 41, mode: "quality", format: "avif", pattern: "{number}" });
  });

  it("takes over a recipe with all of its settings, but not the file names", () => {
    classic();
    saveSettings({ ...loadSettings(), format: "png", pattern: "{number}", live: false });
    classic({ format: "jpeg", mode: "target", targetKB: 250, resize: { ...RESIZE, mode: "max", maxWidth: 1280, maxHeight: 1280 }, preset: "email" });
    expect(loadSettings()).toMatchObject({ format: "jpeg", mode: "target", targetKB: 250, resize: { mode: "max", maxWidth: 1280 }, recipe: "email", pattern: "{number}", live: false });
    // The same recipe again, after something else was tried in between.
    saveSettings({ ...loadSettings(), format: "webp", recipe: null });
    classic({ preset: "custom" });
    loadSettings();
    classic({ format: "jpeg", mode: "target", targetKB: 250, resize: { ...RESIZE, mode: "max", maxWidth: 1280, maxHeight: 1280 }, preset: "email" });
    expect(loadSettings()).toMatchObject({ format: "jpeg", recipe: "email" });
  });

  it("still opens what this design kept there while it was online alone", () => {
    const old = { ...DEFAULT_SETTINGS, format: "best", look: "loose", pattern: "{name}-{width}", recipe: "recipe-7", keep: false, widths: { ...DEFAULT_SETTINGS.widths, on: true, list: [320, 640] } };
    stored.set(CLASSIC_KEY, JSON.stringify(old));
    expect(loadSettings()).toEqual(old);
    // The classic design knows neither the best format nor the look nor patterns, and writes its own instead. Only the quality was changed there.
    classic({ quality: 55 });
    expect(loadSettings()).toMatchObject({ format: "best", quality: 55, mode: "quality", pattern: "{name}-{width}", keep: false, widths: { on: true, list: [320, 640] } });
  });

  it("forgets both, and puts both back letter by letter", () => {
    const text = classic({ quality: 63 });
    const mine = { ...loadSettings(), format: "webp" as const };
    saveSettings(mine);
    const putBack = forgetSettings();
    expect(loadSettings()).toEqual(DEFAULT_SETTINGS);
    putBack();
    expect(stored.get(CLASSIC_KEY)).toBe(text);
    expect(loadSettings()).toEqual(mine);
  });

  it("lives with a blocked or damaged storage", () => {
    stored.set(CLASSIC_KEY, "{broken");
    expect(loadSettings()).toEqual(DEFAULT_SETTINGS);
    const blocked = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); }, removeItem: () => { throw new Error("blocked"); } };
    vi.stubGlobal("localStorage", blocked);
    vi.stubGlobal("window", { localStorage: blocked });
    expect(loadSettings()).toEqual(DEFAULT_SETTINGS);
    expect(() => forgetSettings()()).not.toThrow();
  });
});
