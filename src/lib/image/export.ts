/** Turns finished images into the files that are saved. */
import { type AsyncZippable, zip } from "fflate";
import { OUTPUT_EXT } from "./formats";
import { pictureMarkup } from "./markup";
import { type NameFacts, fillPattern, uniqueNames } from "./naming";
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

export interface ExportList {
  files: ExportFile[];
  /** The name of the pressed image itself, one per image. */
  names: string[];
  /** The HTML of the responsive sets, one per image, or an empty list. */
  markup: string[];
}

/** Everything that will be saved, with final names. */
export function exportList(finished: readonly Finished[], pattern: string, widths: WidthSettings, date: string): ExportList {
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
  const files: ExportFile[] = [];
  const markup: string[] = [];
  finished.forEach(({ output }, index) => {
    const name = names[index];
    const stem = name.slice(0, name.lastIndexOf("."));
    if (!output.widths.length) {
      files.push({ name, blob: output.blob });
      return;
    }
    const set = output.widths.map((one) => ({ name: `${stem}-${one.width}w.${OUTPUT_EXT[one.format]}`, width: one.width, blob: one.blob }));
    files.push(...set.map((one) => ({ name: one.name, blob: one.blob })));
    const fallback = output.fallback ? { name: `${stem}-${output.fallback.width}w.${OUTPUT_EXT[output.fallback.format]}`, blob: output.fallback.blob } : undefined;
    if (fallback) files.push(fallback);
    markup.push(pictureMarkup({ format: output.widths[0].format, files: set, fallback, width: output.width, height: output.height, shown: widths.shown }));
  });
  return { files, names, markup };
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
