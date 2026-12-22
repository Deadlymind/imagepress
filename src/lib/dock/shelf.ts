/**
 * Keeps the files of the batch on this device. Each file is written once, however often the batch
 * changes. The list of written files always goes first, so a tab that is closed halfway leaves
 * nothing behind that the next visit does not know about.
 *
 * All tabs share this shelf, and two of them may work on different batches. So the list is read again
 * each time, only one tab works on it at once, and what a stored batch speaks of stays.
 */
import { readKey, removeKey, writeKey } from "@/kit";

const INDEX = "batch-files";
const keyOf = (id: string) => `batch-file-${id}`;

/** More than this is not kept: writing it would take long, and browsers clear big stores first. */
export const MOST_KEPT = 250_000_000;

let queue: Promise<unknown> = Promise.resolve();
/** Browsers without locks are old ones; there each tab only waits for itself. */
async function alone(work: () => Promise<void>): Promise<void> {
  if ("locks" in navigator) await navigator.locks.request("imagepress-batch", work);
  else await work();
}

const none = async (): Promise<ReadonlySet<string>> => new Set();

/** Makes the shelf hold these files and those that are `needed` elsewhere, and no others. Calls wait for each other. */
export function keepFiles(files: ReadonlyMap<string, File>, needed = none): Promise<void> {
  const work = async () => {
    const have = new Set(await readKey<string[]>(INDEX));
    const others = await needed();
    const gone = [...have].filter((id) => !files.has(id) && !others.has(id));
    const fresh = [...files.keys()].filter((id) => !have.has(id));
    if (!gone.length && !fresh.length) return;
    for (const id of gone) await removeKey(keyOf(id));
    for (const id of gone) have.delete(id);
    for (const id of fresh) have.add(id);
    await writeKey(INDEX, [...have]);
    const missing = new Set(fresh);
    try {
      for (const id of fresh) {
        await writeKey(keyOf(id), files.get(id));
        missing.delete(id);
      }
    } catch (error) {
      // What found no room must not count as written.
      await writeKey(INDEX, [...have].filter((id) => !missing.has(id)));
      throw error;
    }
  };
  const next = queue.then(() => alone(work));
  queue = next.catch(() => undefined);
  return next;
}

export async function readFile(id: string): Promise<File | undefined> {
  const file = await readKey<unknown>(keyOf(id));
  return file instanceof File ? file : undefined;
}
