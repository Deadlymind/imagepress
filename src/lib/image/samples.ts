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

export async function loadSamples(): Promise<File[]> {
  return Promise.all(
    SAMPLES.map(async (sample) => {
      const response = await fetch(`/samples/${sample.file}`);
      if (!response.ok) throw new Error(`Could not load ${sample.file}`);
      const blob = await response.blob();
      return new File([blob], sample.file, { type: sample.type, lastModified: 0 });
    }),
  );
}
