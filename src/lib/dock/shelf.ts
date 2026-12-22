/**
 * Keeps the files of the batch on this device. Each file is written once, however often the batch
 * changes. The list of written files always goes first, so a tab that is closed halfway leaves
 * nothing behind that the next visit does not know about.
 */
import { readKey, removeKey, writeKey } from "@/kit";

const INDEX = "batch-files";
const keyOf = (id: string) => `batch-file-${id}`;

/** More than this is not kept: writing it would take long, and browsers clear big stores first. */
export const MOST_KEPT = 250_000_000;

let known: Set<string> | null = null;
let queue: Promise<unknown> = Promise.resolve();

async function index(): Promise<Set<string>> {
  known ??= new Set((await readKey<string[]>(INDEX)) ?? []);
  return known;
}

/** Makes the shelf hold exactly these files. Calls wait for each other. */
export function keepFiles(files: ReadonlyMap<string, File>): Promise<void> {
  const work = async () => {
    const have = await index();
    const gone = [...have].filter((id) => !files.has(id));
    const fresh = [...files.keys()].filter((id) => !have.has(id));
    if (!gone.length && !fresh.length) return;
    for (const id of gone) await removeKey(keyOf(id));
    for (const id of gone) have.delete(id);
    for (const id of fresh) have.add(id);
    await writeKey(INDEX, [...have]);
    for (const id of fresh) {
      try {
        await writeKey(keyOf(id), files.get(id));
      } catch (error) {
        have.delete(id);
        throw error;
      }
    }
  };
  const next = queue.then(work, work);
  queue = next.catch(() => undefined);
  return next;
}

export async function readFile(id: string): Promise<File | undefined> {
  const file = await readKey<unknown>(keyOf(id));
  return file instanceof File ? file : undefined;
}
