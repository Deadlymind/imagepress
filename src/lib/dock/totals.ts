/** What the scale of the dock shows. */
import type { ProcessOutput } from "../image/types";
import { savedBytes } from "../image/weight";
import type { Row } from "./store";

/**
 * What somebody should know before the files go out: an image that failed, an animation that stands still now, a size
 * or a look that was asked for and missed, and a file that weighs more than it did.
 */
export type Trouble = "failed" | "still" | "over" | "below" | "heavier";
const TROUBLES: readonly Trouble[] = ["failed", "still", "over", "below", "heavier"];

/** What is wrong with a finished image. */
export function troublesOf(output: ProcessOutput, before: number): Trouble[] {
  const found: Trouble[] = [];
  if (output.animation === "lost") found.push("still");
  if (output.missed) found.push(output.missed === "size" ? "over" : "below");
  if (savedBytes(output) > before) found.push("heavier");
  return found;
}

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
  /** The images each trouble was found in, the worst trouble first. */
  troubles: { kind: Trouble; ids: string[] }[];
}

export function totalsOf(rows: readonly { id: string; row: Row; size: number }[]): Totals {
  const totals: Totals = { images: rows.length, done: 0, working: 0, failed: 0, stopped: 0, stale: 0, weighed: 0, before: 0, after: 0, troubles: [] };
  const wrong = new Map<Trouble, string[]>(TROUBLES.map((kind) => [kind, []]));
  for (const { id, row, size } of rows) {
    const working = row.status === "waiting" || row.status === "working";
    if (working) totals.working += 1;
    else if (row.status === "failed") totals.failed += 1;
    else if (row.status === "stopped") totals.stopped += 1;
    else totals.done += 1;
    // A failure stands in its row, with a button of its own to try again.
    if (row.stale && !working && row.status !== "failed") totals.stale += 1;
    if (row.status === "failed") wrong.get("failed")?.push(id);
    else if (row.result && !working) for (const kind of troublesOf(row.result.output, size)) wrong.get(kind)?.push(id);
    // What could not be pressed is not part of the sum, as it is not part of the download.
    if (!row.result && !working) continue;
    totals.weighed += 1;
    totals.before += size;
    totals.after += row.result ? savedBytes(row.result.output) : size;
  }
  totals.troubles = [...wrong].flatMap(([kind, ids]) => (ids.length ? [{ kind, ids }] : []));
  return totals;
}

/** Images that can be saved: finished, or stopped while they still have an earlier result. */
export const canSave = (row: Row): boolean => row.result !== null && row.status !== "waiting" && row.status !== "working";
