/** File names made from a pattern such as "{name}-{width}". */
import { OUTPUT_EXT } from "./formats";
import type { OutputFormat } from "./types";

export const TOKENS = ["name", "number", "width", "height", "quality", "format", "date", "taken"] as const;
export type Token = (typeof TOKENS)[number];

export interface NameFacts {
  /** The name the image came with, ending included. */
  original: string;
  /** Position in the batch, counted from 1, and how many there are. */
  number: number;
  count: number;
  width: number;
  height: number;
  /** `null` for lossless files. */
  quality: number | null;
  format: OutputFormat;
  /** Today, and the day the picture was taken, as "2026-03-07". */
  date: string;
  taken: string | null;
}

// Not allowed in file names on Windows, macOS or Linux, control characters included.
const ILLEGAL = /[<>:"/\\|?*\u0000-\u001f\u007f]+/g;
/** Names that Windows keeps for devices, with any ending. */
const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)$/i;
const LONGEST = 120;

/** Turns any text into something every system accepts as a file name without its ending. */
export function safeStem(text: string, fallback = "image"): string {
  const clean = text
    .normalize("NFC")
    .replace(ILLEGAL, "-")
    .replace(/\s+/g, " ")
    // A name must not start with a space or end with a dot or a space.
    .replace(/^[\s.]+|[\s.]+$/g, "");
  // Cut by letters, so that no letter outside the basic plane is torn apart.
  const short = [...clean].slice(0, LONGEST).join("").replace(/[\s.]+$/, "");
  if (!short) return fallback;
  return RESERVED.test(short.split(".")[0]) ? `_${short}` : short;
}

export function stemOf(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(0, dot) : name;
}

/** Tokens in a pattern that do not exist, such as "{hight}". */
export function unknownTokens(pattern: string): string[] {
  return [...pattern.matchAll(/\{([^{}]*)\}/g)].map((match) => match[1]).filter((name) => !TOKENS.includes(name as Token));
}

/** The file name without its ending. */
export function fillPattern(pattern: string, facts: NameFacts): string {
  const digits = Math.max(2, String(facts.count).length);
  const values: Record<Token, string> = {
    name: stemOf(facts.original),
    number: String(facts.number).padStart(digits, "0"),
    width: String(facts.width),
    height: String(facts.height),
    quality: String(facts.quality ?? 100),
    format: OUTPUT_EXT[facts.format],
    date: facts.date,
    taken: facts.taken ?? facts.date,
  };
  const filled = pattern.replace(/\{([^{}]*)\}/g, (token, name: string) => values[name as Token] ?? token);
  return safeStem(filled, safeStem(values.name));
}

/** Makes names unique inside one ZIP by appending ` (2)`, ` (3)`… to repeats. */
export function uniqueNames(names: readonly string[]): string[] {
  const seen = new Map<string, number>();
  const taken = new Set(names.map((name) => name.toLowerCase()));
  return names.map((name) => {
    const key = name.toLowerCase();
    const count = seen.get(key) ?? 0;
    seen.set(key, count + 1);
    if (count === 0) return name;
    const dot = name.lastIndexOf(".");
    const stem = dot > 0 ? name.slice(0, dot) : name;
    const ending = dot > 0 ? name.slice(dot) : "";
    let n = count + 1;
    let candidate = `${stem} (${n})${ending}`;
    while (taken.has(candidate.toLowerCase())) {
      n += 1;
      candidate = `${stem} (${n})${ending}`;
    }
    taken.add(candidate.toLowerCase());
    return candidate;
  });
}

/** A day as "2026-03-07", in the time zone of the visitor. */
export function dayOf(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
