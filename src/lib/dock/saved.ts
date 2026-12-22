/** What the app keeps on this device, and how to clear it. The privacy page shows and uses this. */
import { readKey, removeKey } from "@/kit";
import { forgetSettings } from "../image/settings";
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

export function clearChoices(): void {
  forgetSettings();
  recipes.clear();
  tally.clear();
}
