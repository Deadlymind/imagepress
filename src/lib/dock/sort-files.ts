/** Decides what happens to files that arrive: taken, known already, too heavy, or no image. */
import { detectSourceFormat } from "../image/formats";
import type { Source } from "./store";

/** Largest file accepted. Bigger images tend to use up the memory of the browser once they are decoded. */
export const MAX_FILE_BYTES = 100 * 1024 * 1024;

export interface Sorted {
  good: Source[];
  unsupported: File[];
  tooLarge: File[];
  /** How many are on the dock already. */
  twins: number;
}

const fingerprint = (file: File) => `${file.name}\u0000${file.size}\u0000${file.lastModified}`;

export function sortFiles(files: readonly File[], present: readonly File[]): Sorted {
  const seen = new Set(present.map(fingerprint));
  const sorted: Sorted = { good: [], unsupported: [], tooLarge: [], twins: 0 };
  for (const file of files) {
    const format = detectSourceFormat(file);
    if (!format) sorted.unsupported.push(file);
    else if (file.size > MAX_FILE_BYTES) sorted.tooLarge.push(file);
    else if (seen.has(fingerprint(file))) sorted.twins += 1;
    else {
      seen.add(fingerprint(file));
      sorted.good.push({ file, format });
    }
  }
  return sorted;
}
