/** Why the dock was opened: with a sample from an address, or because another app has something for it. */
import { SAMPLES, type SampleImage } from "../image/samples";

export interface Arrival {
  /** Samples asked for by the address, such as /compress/?sample=photo&quality=64 */
  samples: readonly SampleImage[] | null;
  /** The quality the plate stood at on the home page. */
  quality: number | null;
  /** The home page says that the best format depends on the picture; its link asks for just that. */
  best: boolean;
  /** Files are on their way from another Loadout app or from the share menu. */
  expecting: boolean;
}

export function readArrival(search: string): Arrival {
  const query = new URLSearchParams(search);
  const asked = query.get("sample");
  const one = SAMPLES.filter(({ id }) => id === asked);
  const quality = Math.round(Number(query.get("quality")));
  return {
    samples: asked === null ? null : one.length ? one : SAMPLES,
    quality: one.length && quality >= 1 && quality <= 100 ? quality : null,
    best: query.get("format") === "best",
    expecting: query.has("receive") || query.has("shared"),
  };
}

/** The address without the wish, so that loading the page again brings back the work instead of the sample. */
export function withoutWish(address: string): string {
  const url = new URL(address);
  url.searchParams.delete("sample");
  url.searchParams.delete("quality");
  url.searchParams.delete("format");
  return url.href;
}
