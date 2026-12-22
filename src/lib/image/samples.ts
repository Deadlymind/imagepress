import { t } from "@/i18n";

export interface SampleImage {
  file: string;
  label: string;
  type: string;
}

/** Images bundled in `public/samples/` so the tool can be tried without picking a file. */
export const SAMPLES: SampleImage[] = [
  { file: "harbour-dusk.jpg", label: "Photo (JPEG)", type: "image/jpeg" },
  { file: "app-window.png", label: "Screenshot with transparency (PNG)", type: "image/png" },
  { file: "halftone-poster.svg", label: "Vector poster (SVG)", type: "image/svg+xml" },
];

// File identity, not the name or MIME type, distinguishes a bundled sample
// from a user's file. Keep the original File stable for deduplication.
const sampleFiles = new WeakMap<File, SampleImage>();
const pastedFiles = new WeakMap<File, { count: number; ext: string }>();
let pastedCount = 0;

export function pastedImage(blob: Blob): File {
  const ext = blob.type === "image/jpeg" ? "jpg" : blob.type === "image/svg+xml" ? "svg" : blob.type.split("/")[1] || "png";
  const count = ++pastedCount;
  const file = new File([blob], `pasted-${count}.${ext}`, { type: blob.type });
  pastedFiles.set(file, { count, ext });
  return file;
}

export function displayName(file: File): string {
  const sample = sampleFiles.get(file);
  if (sample) return t(sample.file);
  const pasted = pastedFiles.get(file);
  return pasted ? t("pasted-{count}.{ext}", pasted) : file.name;
}

export function sampleDescription(file: File): string {
  const sample = sampleFiles.get(file);
  return sample ? t(sample.label) : "";
}

export async function loadSamples(): Promise<File[]> {
  return Promise.all(
    SAMPLES.map(async (sample) => {
      const response = await fetch(`/samples/${sample.file}`);
      if (!response.ok) throw new Error("The sample images could not be loaded.");
      const blob = await response.blob();
      const file = new File([blob], sample.file, { type: sample.type, lastModified: 0 });
      sampleFiles.set(file, sample);
      return file;
    }),
  );
}
