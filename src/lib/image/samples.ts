import { t } from "@/i18n";

export interface SampleImage {
  /** Short name for addresses: /compress/?sample=photo */
  id: "photo" | "table" | "poster";
  file: string;
  type: string;
}

/** Images bundled in `public/samples/`, so the tool can be tried without picking a file. */
export const SAMPLES: readonly SampleImage[] = [
  { id: "photo", file: "fjord-cabins.jpg", type: "image/jpeg" },
  { id: "table", file: "tide-table.png", type: "image/png" },
  { id: "poster", file: "shoal-poster.svg", type: "image/svg+xml" },
];
export const PHOTO_SMALL = "/samples/fjord-cabins-small.webp";
/**
 * Where the press on the home page stops by itself with this photo, in Chrome. The sections below it press the
 * photo once at this quality instead of searching for it again, so their figures match and are there at once.
 */
export const PHOTO_QUALITY = 87;

// The file object, not its name or type, tells a bundled sample from a user's file.
const sampleFiles = new WeakMap<File, SampleImage>();
const pastedFiles = new WeakMap<File, { count: number; ext: string }>();
let pastedCount = 0;

/** Pasted pictures are all called "image.png" by the browser, so they get names of their own. */
export function namePasted(file: File): File {
  if (!/^image\.\w+$/i.test(file.name) && file.name) return file;
  const ext = file.type === "image/jpeg" ? "jpg" : file.type === "image/svg+xml" ? "svg" : file.type.split("/")[1] || "png";
  pastedCount += 1;
  const named = new File([file], `pasted-${pastedCount}.${ext}`, { type: file.type, lastModified: file.lastModified });
  pastedFiles.set(named, { count: pastedCount, ext });
  return named;
}

export const sampleOf = (file: File): SampleImage | undefined => sampleFiles.get(file);

/** The name to show and to build file names from, in the language of the page for names the app made up. */
export function displayName(file: File): string {
  const sample = sampleFiles.get(file);
  if (sample) return t(sample.file);
  const pasted = pastedFiles.get(file);
  return pasted ? t("pasted-{count}.{ext}", pasted) : file.name;
}

const loading = new Map<string, Promise<File>>();

/** Fetches a sample once; asking again gives the same file object. */
export function loadSample(sample: SampleImage): Promise<File> {
  const known = loading.get(sample.id);
  if (known) return known;
  const file = (async () => {
    const response = await fetch(`/samples/${sample.file}`);
    if (!response.ok) throw new Error("The sample images could not be loaded.");
    const made = new File([await response.blob()], sample.file, { type: sample.type, lastModified: 0 });
    sampleFiles.set(made, sample);
    return made;
  })();
  loading.set(sample.id, file);
  // A failed download may be tried again.
  file.catch(() => loading.delete(sample.id));
  return file;
}

