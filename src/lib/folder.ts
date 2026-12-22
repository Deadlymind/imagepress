/** Reads folders that are dropped on the page or chosen in the file dialog. */
import { detectSourceFormat } from "./image/formats";

/** Names as people sort them: 9 comes before 10. */
export const byName = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" }).compare;
const pathOf = (file: File) => file.webkitRelativePath || file.name;

/** The pictures among the files of a folder. Whatever else lies in it is left alone without a word. */
export const picturesOf = (files: readonly File[]): File[] => files.filter((file) => !file.name.startsWith(".") && detectSourceFormat(file) !== null);

/** What the file dialog found in a folder, in the order of the names. */
export const picturesInOrder = (files: readonly File[]): File[] => picturesOf(files).sort((a, b) => byName(pathOf(a), pathOf(b)));

const fileOf = (entry: FileSystemFileEntry) => new Promise<File>((done, fail) => entry.file(done, fail));
const nextOf = (reader: FileSystemDirectoryReader) => new Promise<FileSystemEntry[]>((done, fail) => reader.readEntries(done, fail));

/** Every file in and below an entry, sorted by name in each folder. What cannot be read is skipped. */
export async function filesIn(entry: FileSystemEntry): Promise<File[]> {
  try {
    if (entry.isFile) return [await fileOf(entry as FileSystemFileEntry)];
    const reader = (entry as FileSystemDirectoryEntry).createReader();
    const entries: FileSystemEntry[] = [];
    // Browsers hand over a hundred at a time, and nothing once they are through.
    for (let some = await nextOf(reader); some.length; some = await nextOf(reader)) entries.push(...some);
    const files: File[] = [];
    for (const one of entries.sort((a, b) => byName(a.name, b.name))) files.push(...(await filesIn(one)));
    return files;
  } catch {
    return [];
  }
}
