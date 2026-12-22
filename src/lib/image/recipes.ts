/** Settings under a name: four that come with the app, and as many of your own as you like. */
import { DEFAULT_SETTINGS, encodeKey, encodeSettingsOf, sanitizeSettings } from "./settings";
import type { EncodeSettings, Settings } from "./types";

export interface Recipe {
  id: string;
  name: string;
  settings: EncodeSettings & { pattern: string };
}

export interface BuiltIn {
  id: string;
  name: string;
  /** Applied on top of the current settings. The file names are left alone. */
  apply: Partial<EncodeSettings>;
}

const resize = DEFAULT_SETTINGS.resize;

/**
 * WebP is asked for where it is the best choice. Browsers that cannot write it fall back to JPEG
 * by themselves (see `supportedFormat`).
 */
export const BUILT_IN: readonly BuiltIn[] = [
  { id: "web", name: "Web", apply: { format: "webp", mode: "quality", quality: 80, pngReduceColors: true, resize: { ...resize, mode: "max", maxWidth: 1920, maxHeight: null } } },
  { id: "email", name: "Email", apply: { format: "jpeg", mode: "target", targetKB: 250, targetAllowResize: true, resize: { ...resize, mode: "max", maxWidth: 1280, maxHeight: 1280 } } },
  { id: "social", name: "Social", apply: { format: "jpeg", mode: "quality", quality: 85, resize: { ...resize, mode: "exact", width: 1080, height: 1080, fit: "cover" } } },
  { id: "thumbnail", name: "Thumbnail", apply: { format: "webp", mode: "quality", quality: 70, resize: { ...resize, mode: "exact", width: 320, height: 320, fit: "cover" } } },
];

export const RECIPES_KEY = "imagepress:recipes:v1";
export const MOST_RECIPES = 40;
const NAME_LENGTH = 40;

export const cleanRecipeName = (name: string) => name.replace(/\s+/g, " ").trim().slice(0, NAME_LENGTH);

export function recipeOf(id: string, name: string, settings: Settings): Recipe {
  return { id, name: cleanRecipeName(name), settings: { ...encodeSettingsOf(settings), pattern: settings.pattern } };
}

export function applyRecipe(settings: Settings, id: string, own: readonly Recipe[]): Settings {
  const mine = own.find((recipe) => recipe.id === id);
  if (mine) return { ...settings, ...mine.settings, recipe: id };
  const given = BUILT_IN.find((recipe) => recipe.id === id);
  return given ? { ...settings, ...given.apply, recipe: id } : settings;
}

/** Reads a list of recipes out of storage or a file and drops whatever is not one. */
export function readRecipes(raw: unknown): Recipe[] {
  const list = Array.isArray(raw) ? raw : raw && typeof raw === "object" && Array.isArray((raw as { recipes?: unknown }).recipes) ? (raw as { recipes: unknown[] }).recipes : [];
  const ids = new Set<string>(BUILT_IN.map((recipe) => recipe.id));
  const recipes: Recipe[] = [];
  for (const entry of list) {
    if (!entry || typeof entry !== "object" || recipes.length >= MOST_RECIPES) continue;
    const { id, name, settings } = entry as { id?: unknown; name?: unknown; settings?: unknown };
    const label = typeof name === "string" ? cleanRecipeName(name) : "";
    if (!label || !settings || typeof settings !== "object") continue;
    let key = typeof id === "string" && /^[\w-]{1,60}$/.test(id) ? id : `recipe-${recipes.length + 1}`;
    while (ids.has(key)) key = `${key}-2`.slice(-60);
    ids.add(key);
    recipes.push(recipeOf(key, label, sanitizeSettings(settings)));
  }
  return recipes;
}

export function writeRecipes(recipes: readonly Recipe[]): string {
  return `${JSON.stringify({ app: "imagepress", version: 1, recipes: recipes.map(({ name, settings }) => ({ name, settings })) }, null, 2)}\n`;
}

type Given = Recipe["settings"];
/** Whether two sets of settings make the same files under the same names. */
export const sameSettings = (a: Given, b: Given) => encodeKey(a) === encodeKey(b) && a.pattern === b.pattern;
const same = (a: Recipe, b: Recipe) => a.name === b.name && sameSettings(a.settings, b.settings);

/** Puts a deleted recipe back in its place among those of now. Without room, or when it is there, nothing changes. */
export function restoreRecipe(own: readonly Recipe[], recipe: Recipe, at: number): readonly Recipe[] {
  if (own.length >= MOST_RECIPES || own.some(({ id }) => id === recipe.id)) return own;
  return [...own.slice(0, at), recipe, ...own.slice(at)];
}

/** Adds imported recipes to the own ones. Twins are left out; a taken name gets a number. `left` counts those without room. */
export function mergeRecipes(own: readonly Recipe[], more: readonly Recipe[], makeId: () => string): { recipes: Recipe[]; added: number; left: number } {
  const recipes = [...own];
  let left = 0;
  for (const recipe of more) {
    if (recipes.some((one) => same(one, recipe))) continue;
    if (recipes.length >= MOST_RECIPES) {
      left += 1;
      continue;
    }
    let { name } = recipe;
    for (let n = 2; recipes.some((one) => one.name === name); n += 1) name = `${recipe.name.slice(0, NAME_LENGTH - 4)} ${n}`;
    recipes.push({ ...recipe, id: makeId(), name });
  }
  return { recipes, added: recipes.length - own.length, left };
}

