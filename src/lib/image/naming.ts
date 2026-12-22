import { t } from "@/i18n";
import { OUTPUT_EXT } from "./formats";
import { DEFAULT_SETTINGS } from "./settings";
import type { NamingSettings, OutputFormat } from "./types";

// Characters that are not allowed in file names on Windows, macOS or Linux.
const ILLEGAL = /[<>:"/\\|?*\u0000-\u001f]/g;

/** Localize an untouched suggestion only. Even a typed literal "-min" belongs to the user. */
export function displayNaming(naming: NamingSettings, lang: string): NamingSettings {
  if (lang === "en" || naming !== DEFAULT_SETTINGS.naming) return naming;
  return { ...naming, text: t("-min") };
}

export function cleanNamePart(text: string): string {
  return text.replace(ILLEGAL, "").slice(0, 40);
}

function splitName(name: string): string {
  const dot = name.lastIndexOf(".");
  const stem = dot > 0 ? name.slice(0, dot) : name;
  return stem.replace(ILLEGAL, "_").trim() || t("image");
}

/** Builds the download name for one image, e.g. `photo.png` → `photo-min.webp`. */
export function outputName(originalName: string, format: OutputFormat, naming: NamingSettings): string {
  const stem = splitName(originalName);
  const text = cleanNamePart(naming.text);
  const named = naming.mode === "suffix" ? `${stem}${text}` : naming.mode === "prefix" ? `${text}${stem}` : stem;
  return `${named}.${OUTPUT_EXT[format]}`;
}

/** Makes names unique inside one ZIP by appending ` (2)`, ` (3)`… to repeats. */
export function uniqueNames(names: string[]): string[] {
  const seen = new Map<string, number>();
  const taken = new Set(names.map((n) => n.toLowerCase()));
  return names.map((name) => {
    const key = name.toLowerCase();
    const count = seen.get(key) ?? 0;
    seen.set(key, count + 1);
    if (count === 0) return name;
    const dot = name.lastIndexOf(".");
    const stem = dot > 0 ? name.slice(0, dot) : name;
    const ext = dot > 0 ? name.slice(dot) : "";
    let n = count + 1;
    let candidate = `${stem} (${n})${ext}`;
    while (taken.has(candidate.toLowerCase())) {
      n += 1;
      candidate = `${stem} (${n})${ext}`;
    }
    taken.add(candidate.toLowerCase());
    return candidate;
  });
}
