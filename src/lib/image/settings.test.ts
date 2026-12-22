import { describe, expect, it } from "vitest";
import { chooseWidths } from "./widths";
import { pictureMarkup } from "./markup";
import { applyRecipe, BUILT_IN, mergeRecipes, MOST_RECIPES, readRecipes, recipeOf, restoreRecipe, sameSettings, writeRecipes } from "./recipes";
import { cleanWidths, DEFAULT_SETTINGS, encodeKey, encodeSettingsOf, sanitizeSettings } from "./settings";
import { addToTally, EMPTY_TALLY, joinTallies, readTally } from "./tally";
import type { Settings } from "./types";

describe("settings", () => {
  it("rebuilds valid settings from anything", () => {
    expect(sanitizeSettings(null)).toBe(DEFAULT_SETTINGS);
    expect(sanitizeSettings({ quality: 900, mode: "magic", background: "red", resize: { percent: -3 }, widths: { list: ["800", 3, "x", 800, 400] } })).toMatchObject({
      quality: 100,
      mode: DEFAULT_SETTINGS.mode,
      background: "#ffffff",
      resize: { percent: 1 },
      widths: { list: [400, 800] },
    });
  });

  it("takes over settings that were stored before the redesign", () => {
    const old = { format: "webp", mode: "quality", quality: 64, targetKB: 100, naming: { mode: "prefix", text: "small-" }, preset: "web", live: false };
    expect(sanitizeSettings(old)).toMatchObject({ format: "webp", mode: "quality", quality: 64, targetKB: 100, pattern: "small-{name}", recipe: "web", live: false });
    expect(sanitizeSettings({ naming: { mode: "suffix", text: "-min" } }).pattern).toBe("{name}-min");
    expect(sanitizeSettings({ naming: { mode: "none", text: "x" } }).pattern).toBe("{name}");
  });

  it("keeps an empty pattern empty", () => {
    expect(sanitizeSettings({ pattern: "" }).pattern).toBe("");
    expect(sanitizeSettings({}).pattern).toBe(DEFAULT_SETTINGS.pattern);
  });

  it("only counts what changes the file", () => {
    const base = DEFAULT_SETTINGS;
    expect(encodeKey({ ...base, quality: 12 })).toBe(encodeKey(base));
    expect(encodeKey({ ...base, look: "strict" })).not.toBe(encodeKey(base));
    expect(encodeKey({ ...base, resize: { ...base.resize, percent: 3 } })).toBe(encodeKey(base));
    expect(encodeKey({ ...base, widths: { ...base.widths, shown: 300 } })).toBe(encodeKey(base));
    expect(encodeKey({ ...base, widths: { ...base.widths, on: true } })).not.toBe(encodeKey(base));
  });

  it("lets one image have its own quality", () => {
    expect(encodeSettingsOf(DEFAULT_SETTINGS, { quality: 41 })).toMatchObject({ mode: "quality", quality: 41 });
  });

  it("cleans a list of widths", () => {
    expect(cleanWidths([1200, "480", 480, -5, "wide", 99_999])).toEqual([480, 1200]);
  });
});

describe("recipes", () => {
  const mine = recipeOf("a", "  Shop   photos ", { ...DEFAULT_SETTINGS, format: "webp", mode: "quality", quality: 71, pattern: "{name}-{width}" });

  it("applies the built-in ones without touching the file names", () => {
    const settings = applyRecipe({ ...DEFAULT_SETTINGS, pattern: "x-{name}" }, "email", []);
    expect(settings).toMatchObject({ format: "jpeg", mode: "target", targetKB: 250, pattern: "x-{name}", recipe: "email" });
  });

  it("applies own ones with their file names", () => {
    expect(mine.name).toBe("Shop photos");
    expect(applyRecipe(DEFAULT_SETTINGS, "a", [mine])).toMatchObject({ quality: 71, pattern: "{name}-{width}", recipe: "a" });
    expect(applyRecipe(DEFAULT_SETTINGS, "gone", [mine])).toBe(DEFAULT_SETTINGS);
  });

  it("survives a round trip through a file", () => {
    const [back] = readRecipes(JSON.parse(writeRecipes([mine])));
    expect(back.name).toBe("Shop photos");
    expect(back.settings).toEqual(mine.settings);
  });

  it("drops what is not a recipe and never takes a built-in id", () => {
    expect(readRecipes("x")).toEqual([]);
    expect(readRecipes([{ name: "" }, 4, { name: "No settings" }])).toEqual([]);
    const [recipe] = readRecipes([{ id: BUILT_IN[0].id, name: "Mine", settings: {} }]);
    expect(recipe.id).not.toBe(BUILT_IN[0].id);
  });

  it("merges imported recipes without doubles", () => {
    let n = 0;
    const id = () => `new-${++n}`;
    expect(mergeRecipes([mine], [{ ...mine, id: "z" }], id).added).toBe(0);
    const other = { ...mine, settings: { ...mine.settings, quality: 50 } };
    const { recipes, added } = mergeRecipes([mine], [other], id);
    expect(added).toBe(1);
    expect(recipes.map((recipe) => recipe.name)).toEqual(["Shop photos", "Shop photos 2"]);
  });

  it("says how many recipes found no room", () => {
    const some = (count: number, quality: number) => Array.from({ length: count }, (_, i) => recipeOf(`${quality}-${i}`, `${quality} ${i}`, { ...DEFAULT_SETTINGS, mode: "quality", quality }));
    const own = some(MOST_RECIPES - 1, 50);
    const { recipes, added, left } = mergeRecipes(own, [own[0], ...some(3, 60)], () => "new");
    expect(recipes).toHaveLength(MOST_RECIPES);
    expect({ added, left }).toEqual({ added: 1, left: 2 });
  });

  it("puts a deleted recipe back in its place, beside what was saved since", () => {
    const [a, b, c] = ["a", "b", "c"].map((id) => recipeOf(id, id, DEFAULT_SETTINGS));
    expect(restoreRecipe([b, c], a, 0)).toEqual([a, b, c]);
    expect(restoreRecipe([a], c, 2)).toEqual([a, c]);
    const there = [a, b];
    expect(restoreRecipe(there, b, 0)).toBe(there);
    const full = Array.from({ length: MOST_RECIPES }, (_, i) => recipeOf(`r${i}`, "Full", DEFAULT_SETTINGS));
    expect(restoreRecipe(full, a, 0)).toBe(full);
  });

  it("tells whether the settings are still those of a recipe", () => {
    const { settings } = recipeOf("a", "a", DEFAULT_SETTINGS);
    // How the app behaves is no part of a recipe.
    const behaving: Settings = { ...DEFAULT_SETTINGS, live: !DEFAULT_SETTINGS.live };
    expect(sameSettings(behaving, settings)).toBe(true);
    expect(sameSettings({ ...DEFAULT_SETTINGS, pattern: "{number}" }, settings)).toBe(false);
    expect(sameSettings({ ...DEFAULT_SETTINGS, format: "png" }, settings)).toBe(false);
  });
});

describe("responsive sets", () => {
  it("never makes a width wider than the image", () => {
    expect(chooseWidths([480, 800, 1200], 2400)).toEqual([480, 800, 1200]);
    expect(chooseWidths([480, 800, 1200], 1000)).toEqual([480, 800, 1000]);
    expect(chooseWidths([480, 800], 300)).toEqual([300]);
    expect(chooseWidths([480, 800], 800)).toEqual([480, 800]);
  });

  it("writes markup with a fallback, and escapes addresses", () => {
    const files = [{ name: "tide table-480w.webp", width: 480 }, { name: "tide table-960w.webp", width: 960 }];
    const html = pictureMarkup({ format: "webp", files, fallback: { name: "tide table-800w.jpg" }, width: 960, height: 640, shown: 800 });
    expect(html).toContain('type="image/webp"');
    expect(html).toContain("tide%20table-480w.webp 480w,");
    expect(html).toContain('sizes="(min-width: 800px) 800px, 100vw"');
    expect(html).toContain('  <img\n    src="tide%20table-800w.jpg"\n    width="960"\n    height="640"\n    alt=""');
  });

  it("writes a plain image without a fallback", () => {
    const html = pictureMarkup({ format: "jpeg", files: [{ name: "a-480w.jpg", width: 480 }, { name: "a-960w.jpg", width: 960 }], width: 960, height: 640, shown: 400 });
    expect(html.startsWith("<img")).toBe(true);
    expect(html).toContain('src="a-480w.jpg"');
    expect(html).not.toContain("<picture>");
  });
});

describe("the tally", () => {
  it("adds up and remembers its first day", () => {
    const one = addToTally(EMPTY_TALLY, [{ before: 1000, after: 300 }], "2026-03-07");
    const two = addToTally(one, [{ before: 500, after: 600 }], "2026-04-01");
    expect(two).toEqual({ images: 2, before: 1500, after: 900, since: "2026-03-07" });
    expect(addToTally(two, [], "2026-05-01")).toBe(two);
  });

  it("takes back a reset without losing what was counted since", () => {
    const old = { images: 4, before: 4000, after: 1000, since: "2026-03-07" };
    const since = { images: 1, before: 500, after: 400, since: "2026-05-01" };
    expect(joinTallies(old, since)).toEqual({ images: 5, before: 4500, after: 1400, since: "2026-03-07" });
    expect(joinTallies(old, EMPTY_TALLY)).toEqual(old);
    expect(joinTallies(EMPTY_TALLY, since)).toBe(since);
  });

  it("does not trust its storage", () => {
    expect(readTally({ images: "many" })).toBe(EMPTY_TALLY);
    expect(readTally({ images: 2, before: -4, after: 7, since: "yesterday" })).toEqual({ images: 2, before: 0, after: 7, since: null });
  });
});
