/** Counts the weight taken off images that were actually saved on this device. */
export const TALLY_KEY = "imagepress:tally:v1";

export interface Tally {
  images: number;
  before: number;
  after: number;
  /** First day it counted, as "2026-03-07". */
  since: string | null;
}

export const EMPTY_TALLY: Tally = { images: 0, before: 0, after: 0, since: null };

const count = (value: unknown) => (typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.round(value) : 0);

export function readTally(raw: unknown): Tally {
  if (!raw || typeof raw !== "object") return EMPTY_TALLY;
  const t = raw as Record<string, unknown>;
  const images = count(t.images);
  return images ? { images, before: count(t.before), after: count(t.after), since: typeof t.since === "string" && /^\d{4}-\d{2}-\d{2}$/.test(t.since) ? t.since : null } : EMPTY_TALLY;
}

/** Two counts as one, the older first: for whoever wants the counter back after setting it to zero. */
export function joinTallies(older: Tally, newer: Tally): Tally {
  if (!older.images) return newer;
  return { images: older.images + newer.images, before: older.before + newer.before, after: older.after + newer.after, since: older.since };
}

export function addToTally(tally: Tally, saved: readonly { before: number; after: number }[], day: string): Tally {
  if (!saved.length) return tally;
  let { before, after } = tally;
  for (const one of saved) {
    before += one.before;
    after += one.after;
  }
  return { images: tally.images + saved.length, before, after, since: tally.since ?? day };
}
