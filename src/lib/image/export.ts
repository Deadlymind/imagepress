/** Turns finished images into the files that are saved. */
import { type AsyncZippable, zip } from "fflate";
import { OUTPUT_EXT } from "./formats";
import { markupPage, pictureMarkup } from "./markup";
import { fillPattern, type NameFacts, uniqueNames } from "./naming";
import type { ProcessOutput, WidthSettings } from "./types";

export interface Finished {
  output: ProcessOutput;
  /** The name it came with. */
  original: string;
}

export interface ExportFile {
  name: string;
  blob: Blob;
}

/** What is saved for one image. */
export interface Parcel {
  /** The name of the pressed image itself. */
  name: string;
  /** That image, or its responsive set. */
  files: ExportFile[];
  /** The HTML for the set. */
  markup: string | null;
}

/** Everything that will be saved, with final names. */
export function parcelsOf(finished: readonly Finished[], pattern: string, widths: WidthSettings, date: string): Parcel[] {
  const facts = ({ output, original }: Finished, index: number): NameFacts => ({
    original,
    number: index + 1,
    count: finished.length,
    width: output.width,
    height: output.height,
    quality: output.quality,
    format: output.format,
    date,
    taken: output.before?.taken?.slice(0, 10) ?? null,
  });
  const names = uniqueNames(finished.map((one, index) => `${fillPattern(pattern, facts(one, index))}.${OUTPUT_EXT[one.output.format]}`));
  return finished.map(({ output }, index) => {
    const name = names[index];
    const stem = name.slice(0, name.lastIndexOf("."));
    if (!output.widths.length) return { name, files: [{ name, blob: output.blob }], markup: null };
    const set = output.widths.map((one) => ({ name: `${stem}-${one.width}w.${OUTPUT_EXT[one.format]}`, width: one.width, blob: one.blob }));
    const fallback = output.fallback ? { name: `${stem}-${output.fallback.width}w.${OUTPUT_EXT[output.fallback.format]}`, blob: output.fallback.blob } : undefined;
    return {
      name,
      files: [...set.map((one) => ({ name: one.name, blob: one.blob })), ...(fallback ? [fallback] : [])],
      markup: pictureMarkup({ format: output.widths[0].format, files: set, fallback, width: output.width, height: output.height, shown: widths.shown }),
    };
  });
}

/** How many files go out for these images, with the page of markup. */
export const countFiles = (parcels: readonly Parcel[]): number => parcels.reduce((sum, { files }) => sum + files.length, 0) + Number(parcels.some(({ markup }) => markup !== null));

/** The files of several images, with a page of markup when there are responsive sets among them. */
export function filesOf(parcels: readonly Parcel[]): ExportFile[] {
  const sets = parcels.flatMap(({ name, markup }) => (markup ? [{ name, markup }] : []));
  const files = parcels.flatMap((parcel) => parcel.files);
  if (sets.length) files.push({ name: "pictures.html", blob: new Blob([markupPage(sets)], { type: "text/html" }) });
  // An image can be called what a width of another one is called. In a ZIP the second would take the place of the first.
  const names = uniqueNames(files.map(({ name }) => name));
  return files.map(({ blob }, index) => ({ name: names[index], blob }));
}

/** Packs files into a ZIP. Images are already compressed, so they are stored without deflating. */
export async function buildZip(files: readonly ExportFile[]): Promise<Blob> {
  const entries: AsyncZippable = {};
  for (const file of files) entries[file.name] = [new Uint8Array(await file.blob.arrayBuffer()), { level: 0 }];
  const data = await new Promise<Uint8Array>((resolve, reject) => {
    zip(entries, (error, result) => (error ? reject(error) : resolve(result)));
  });
  return new Blob([data as Uint8Array<ArrayBuffer>], { type: "application/zip" });
}
