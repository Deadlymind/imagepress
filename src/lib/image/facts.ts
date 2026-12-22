/** The contents of a file as a list of facts for people. */
import { locale, t } from "@/i18n";
import { formatBytes } from "../format";
import type { Contents, Place } from "./contents";

export interface Fact {
  id: string;
  /** In English: the page looks the label up. */
  label: string;
  value: string;
}

/** "67.9021° N, 14.0039° E": precise to about ten metres, like the file. */
export function placeText({ latitude, longitude }: Place, lang = locale()): string {
  const part = (value: number, plus: string, minus: string) => `${Math.abs(value).toLocaleString(lang, { minimumFractionDigits: 4, maximumFractionDigits: 4 })}° ${value < 0 ? minus : plus}`;
  return `${part(latitude, "N", "S")}, ${part(longitude, "E", "W")}`;
}

/** The camera's clock has no time zone, so none is assumed. */
export function takenText(taken: string, lang = locale()): string {
  return new Date(`${taken}Z`).toLocaleString(lang === "en" ? "en-GB" : lang, { dateStyle: "long", timeStyle: "short", timeZone: "UTC" });
}

/** Everything worth knowing, the most personal first. */
export function factsOf(contents: Contents | null, lang = locale()): Fact[] {
  if (!contents) return [];
  const { place, placeName, taken, author, camera, serial, lens, exposure, caption, notes, software, previewBytes, attachedBytes, blocks } = contents;
  const facts: [id: string, label: string, value: string | undefined][] = [
    ["place", "Place", place && placeText(place, lang)],
    ["placeName", "Town", placeName],
    ["taken", "Taken", taken && takenText(taken, lang)],
    ["author", "Owner", author],
    ["camera", "Camera", camera],
    ["serial", "Serial number", serial],
    ["lens", "Lens", lens],
    ["exposure", "Exposure", exposure],
    ["caption", "Caption", caption],
    ["notes", "Notes", notes],
    ["software", "Program", software],
    ["preview", "Hidden small copy", previewBytes ? formatBytes(previewBytes, lang) : undefined],
    ["attached", "Attached film or pictures", attachedBytes ? formatBytes(attachedBytes, lang) : undefined],
    ["credentials", "Proof of origin", blocks.includes("credentials") ? t("Content credentials") : undefined],
  ];
  return facts.flatMap(([id, label, value]) => (value ? [{ id, label, value }] : []));
}
