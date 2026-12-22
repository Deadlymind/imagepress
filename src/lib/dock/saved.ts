/** What the app keeps on this device, and how to clear it. The privacy page shows and uses this. */
import { readKey, removeKey } from "@/kit";
import { forgetSettings, loadSettings, saveSettings } from "../image/settings";
import { joinTallies } from "../image/tally";
import type { OwnSettings } from "../image/types";
import { leaveDock } from "./memory";
import { keepFiles } from "./shelf";
import { recipes, tally } from "./stores";

/** The draft of the dock: the files themselves are kept beside it (see shelf.ts). */
export const BATCH = "batch";
export const BATCH_VERSION = 1;

export interface KeptItem {
  id: string;
  /** A bundled sample is fetched again instead of being kept. */
  sample?: string;
  own?: OwnSettings;
  /** Already counted in the tally. */
  counted?: boolean;
}
export interface KeptBatch {
  items: KeptItem[];
}

export async function keptImages(): Promise<number> {
  try {
    const draft = await readKey<{ value?: Partial<KeptBatch> }>(BATCH);
    return draft?.value?.items?.length ?? 0;
  } catch {
    return 0;
  }
}

export async function clearWork(): Promise<void> {
  leaveDock(null);
  await removeKey(BATCH);
  await keepFiles(new Map());
}

/** Forgets the settings, the recipes and the counter. What it gives back is the way to undo that. */
export function clearChoices(): () => void {
  const before = { settings: loadSettings(), recipes: recipes.get(), tally: tally.get() };
  forgetSettings();
  recipes.clear();
  tally.clear();
  return () => {
    saveSettings(before.settings);
    recipes.set(before.recipes);
    tally.set(joinTallies(before.tally, tally.get()));
  };
}
