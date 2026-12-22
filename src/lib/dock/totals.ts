/** What the scale of the dock shows. */
import type { Row } from "./store";

export interface Totals {
  images: number;
  done: number;
  working: number;
  failed: number;
  stopped: number;
  /** Results made with earlier settings. */
  stale: number;
  /** Images that are part of the sum. */
  weighed: number;
  before: number;
  /** An image that is still on the press counts with its old weight, so the scale goes down as the work goes on. */
  after: number;
}

export function totalsOf(rows: readonly { row: Row; size: number }[]): Totals {
  const totals: Totals = { images: rows.length, done: 0, working: 0, failed: 0, stopped: 0, stale: 0, weighed: 0, before: 0, after: 0 };
  for (const { row, size } of rows) {
    const working = row.status === "waiting" || row.status === "working";
    if (working) totals.working += 1;
    else if (row.status === "failed") totals.failed += 1;
    else if (row.status === "stopped") totals.stopped += 1;
    else totals.done += 1;
    // A failure stands in its row, with a button of its own to try again.
    if (row.stale && !working && row.status !== "failed") totals.stale += 1;
    // What could not be pressed is not part of the sum, as it is not part of the download.
    if (!row.result && !working) continue;
    totals.weighed += 1;
    totals.before += size;
    totals.after += row.result ? row.result.output.blob.size : size;
  }
  return totals;
}

/** Images that can be saved: finished, or stopped while they still have an earlier result. */
export const canSave = (row: Row): boolean => row.result !== null && row.status !== "waiting" && row.status !== "working";
