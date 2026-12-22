import { describe, expect, it } from "vitest";
import { formatBytes, formatMark } from "../format";
import { DEFAULT_SETTINGS } from "../image/settings";
import { readArrival, withoutWish } from "./arrival";
import type { Totals } from "./totals";
import { listOf, recipeText, tallyText, verdictOf } from "./words";

const batch = (change: Partial<Totals>): Totals => ({ images: 3, done: 3, working: 0, failed: 0, stopped: 0, stale: 0, weighed: 3, before: 2_000_000, after: 500_000, ...change });
const nothing = { images: 0, before: 0, after: 0, since: null };
/** With ordinary spaces, which are easier to read here. */
const plain = <T>(value: T): T => JSON.parse(JSON.stringify(value).replaceAll("\u00a0", " ")) as T;

describe("what the dock says", () => {
  it("writes weights as people read them", () => {
    expect(plain([0, 999, 1000, 9_940, 9_960, 999_400, 999_600, 1_250_000, 999_600_000].map((bytes) => formatBytes(bytes)))).toEqual(["0 B", "999 B", "1.0 KB", "9.9 KB", "10 KB", "999 KB", "1.00 MB", "1.25 MB", "1.00 GB"]);
    expect(plain([100_000, 250_000, 1_000_000, 1_500_000, 20_000_000, 500].map((bytes) => formatMark(bytes)))).toEqual(["100 KB", "250 KB", "1 MB", "1.5 MB", "20 MB", "500 B"]);
  });

  it("never parts a number from its unit", () => {
    for (const lang of ["en", "fr", "de", "ru", "ar", "hi", "ja"]) expect(formatBytes(2_080_000, lang)).not.toContain(" ");
  });

  it("keeps weights and lists short in every language", () => {
    expect(formatBytes(747_000, "ar")).toContain("ك.ب");
    expect(formatBytes(2_080_000, "ar")).toContain("م.ب");
    expect(["en", "fr", "ar", "ja"].map((lang) => listOf(["JPEG", "2400", "1 MB"], lang))).toEqual(["JPEG, 2400, 1 MB", "JPEG, 2400, 1 MB", "JPEG، 2400، 1 MB", "JPEG、2400、1 MB"]);
  });

  it("sums the batch up in a figure and a sentence", () => {
    expect(plain(verdictOf(batch({}), nothing))).toEqual({ figure: "500 KB", headline: "75% lighter than the originals", detail: "2.00 MB before, 1.50 MB taken off" });
    expect(plain(verdictOf(batch({ working: 1, done: 2 }), nothing))).toMatchObject({ headline: "2 of 3 images complete", detail: "2.00 MB before" });
    expect(verdictOf(batch({ after: 2_000_000 }), nothing).headline).toBe("As heavy as the originals");
    // Heavier by a hair is never called 0% larger.
    expect(verdictOf(batch({ after: 2_000_100 }), nothing).headline).toBe("1% larger than the originals");
    expect(verdictOf(batch({ done: 0, failed: 3, before: 0, after: 0 }), nothing).headline).toBe("Nothing to save yet");
  });

  it("knows that a single image has a single original", () => {
    const alone = (after: number) => verdictOf(batch({ weighed: 1, after }), nothing).headline;
    expect([500_000, 2_000_000, 2_200_000].map(alone)).toEqual(["75% lighter than the original", "As heavy as the original", "10% larger than the original"]);
  });

  it("shows on an empty scale what was taken off so far", () => {
    expect(plain(verdictOf(batch({ images: 0 }), nothing))).toMatchObject({ figure: "0 B", headline: "Nothing on the scale yet" });
    const saved = { images: 12, before: 9_000_000, after: 2_000_000, since: "2026-12-22" };
    expect(plain(verdictOf(batch({ images: 0 }), saved))).toMatchObject({ figure: "7.00 MB", headline: "taken off 12 images on this device since 22 December 2026" });
    expect(tallyText({ ...saved, images: 1, since: null })).toBe("taken off 1 image on this device");
  });

  it("describes a recipe in one line", () => {
    expect(recipeText(DEFAULT_SETTINGS)).toContain("Original format");
    expect(plain(recipeText({ ...DEFAULT_SETTINGS, format: "best", mode: "target", targetKB: 250 }))).toMatch(/^Best format for each image, under 250 KB/);
  });
});

describe("why the dock was opened", () => {
  it("reads the wish in the address, and takes it out again", () => {
    expect(readArrival("?sample=photo&quality=64")).toMatchObject({ quality: 64, best: false, expecting: false });
    expect(readArrival("?sample=photo&quality=64").samples).toHaveLength(1);
    expect(readArrival("?sample=1&format=best")).toMatchObject({ quality: null, best: true });
    expect(readArrival("?sample=1").samples).toHaveLength(3);
    expect(readArrival("?quality=64")).toEqual({ samples: null, quality: null, best: false, expecting: false });
    expect(readArrival("?receive=abc").expecting).toBe(true);
    expect(withoutWish("https://example.org/compress/?lang=de&sample=1&format=best")).toBe("https://example.org/compress/?lang=de");
  });
});
