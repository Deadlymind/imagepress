import { describe, expect, it } from "vitest";
import { formatBytes, formatChange, formatMark, imageError, percentSaved } from "../format";
import { DEFAULT_SETTINGS } from "../image/settings";
import type { ProcessOutput } from "../image/types";
import { readArrival, withoutWish } from "./arrival";
import type { Totals } from "./totals";
import { animationText, heavierBecause, listOf, recipeText, strengthOf, tallyText, troubleText, verdictOf } from "./words";

const batch = (change: Partial<Totals>): Totals => ({ images: 3, done: 3, working: 0, failed: 0, stopped: 0, stale: 0, weighed: 3, before: 2_000_000, after: 500_000, troubles: [], ...change });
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
    // By a hair is neither 0% nor 1%, and not "as heavy" either.
    expect(plain(verdictOf(batch({ after: 2_000_100 }), nothing))).toEqual({ figure: "2.00 MB", headline: "About as heavy as the originals", detail: "2.00 MB before, 100 B more now" });
    expect(plain(verdictOf(batch({ after: 1_999_000 }), nothing))).toMatchObject({ headline: "About as heavy as the originals", detail: "2.00 MB before, 1.0 KB taken off" });
    expect(plain(verdictOf(batch({ after: 2_500_000 }), nothing))).toEqual({ figure: "2.50 MB", headline: "25% larger than the originals", detail: "2.00 MB before, 500 KB more now" });
    expect(verdictOf(batch({ done: 0, failed: 3, before: 0, after: 0 }), nothing).headline).toBe("Nothing to save yet");
  });

  it("knows that a single image has a single original", () => {
    const alone = (after: number) => verdictOf(batch({ weighed: 1, after }), nothing).headline;
    expect([500_000, 2_000_000, 2_200_000].map(alone)).toEqual(["75% lighter than the original", "As heavy as the original", "10% larger than the original"]);
  });

  it("shows on an empty scale what was taken off so far", () => {
    expect(plain(verdictOf(batch({ images: 0 }), nothing))).toMatchObject({ figure: "0 KB", headline: "Nothing on the scale yet" });
    const saved = { images: 12, before: 9_000_000, after: 2_000_000, since: "2026-12-22" };
    expect(plain(verdictOf(batch({ images: 0 }), saved))).toMatchObject({ figure: "7.00 MB", headline: "taken off 12 images on this device since 22 December 2026" });
    expect(tallyText({ ...saved, images: 1, since: null })).toBe("taken off 1 image on this device");
  });

  it("rounds a change the way people do, and never to a plain zero when something changed", () => {
    // 152,126 to 151,600 bytes is a third of a percent.
    const changes: [before: number, after: number, text: string][] = [[2_078_040, 764_739, "−63%"], [152_126, 746_500, "+391%"], [152_126, 151_600, "≈0%"], [152_126, 152_400, "≈0%"], [100, 100, "0%"], [1000, 994, "−1%"], [1000, 1004, "≈0%"], [100_000, 1, "−99%"]];
    for (const [before, after, text] of changes) expect(formatChange(before, after, "en"), text).toBe(text);
    expect(Object.is(percentSaved(1000, 1001), 0)).toBe(true);
  });

  it("says how hard an image was pressed", () => {
    const output = (change: Partial<ProcessOutput>) => ({ kept: null, animation: null, exact: false, quality: null, colors: null, score: null, ...change }) as ProcessOutput;
    const says = (change: Partial<ProcessOutput>, own = false) => strengthOf(output(change), own, "en");
    expect(says({ quality: 71, score: 98.8 })).toBe("Quality 71, similarity 98.8");
    expect(says({ quality: 71, score: 98.8 }, true)).toBe("Quality 71, for this image alone, similarity 98.8");
    expect(says({ colors: 16, score: 99.4 })).toBe("16 colours, similarity 99.4");
    expect(says({ exact: true, score: 100 })).toBe("Every pixel kept");
    // Written without loss, but from fewer pixels or finer colours than there were.
    expect(says({ score: 99.7 })).toBe("Lossless, similarity 99.7");
    expect(says({})).toBe("Lossless");
    expect(says({ kept: "lightest" })).toBe("Already optimised");
    expect(says({ kept: "fits" })).toBe("Already small enough");
    expect(says({ kept: "moves", animation: "moves" })).toBe("Animation, left as it was");
    expect(says({ kept: "lightest", animation: "moves" })).toBe("Animation, left as it was");
  });

  it("says why a file got heavier", () => {
    const set = [{ blob: new Blob([]), width: 1, height: 1, format: "webp" as const }];
    expect(heavierBecause({ format: "webp", widths: set }, "jpeg")).toContain("set");
    expect(heavierBecause({ format: "png", widths: [] }, "jpeg")).toContain("PNG stores a photo pixel by pixel");
    expect(heavierBecause({ format: "webp", widths: [] }, "svg")).toContain("shapes");
    expect(heavierBecause({ format: "webp", widths: [] }, "jpeg")).toContain("pressed hard before");
  });

  it("says what became of an animation, and only advises what helps", () => {
    const stays = { animation: "moves", kept: "moves" } as const;
    expect(animationText(stays, "original", true)).toContain("WebP");
    // An animated PNG that is to stay a PNG.
    expect(animationText(stays, "png", true)).toContain("WebP");
    expect(animationText(stays, "original", false)).not.toContain("WebP");
    expect(animationText(stays, "webp", true)).toContain("too long");
    expect(animationText({ animation: "moves", kept: null }, "webp", true)).toContain("goes on moving");
    expect(animationText({ animation: "lost", kept: null }, "jpeg", true)).toContain("WebP goes on moving");
    expect(animationText({ animation: "lost", kept: null }, "jpeg", false)).not.toContain("WebP");
    // Pressing did not make it lighter. The hint about that is enough.
    expect(animationText({ animation: "moves", kept: "lightest" }, "webp", true)).toBe("");
    expect(animationText({ animation: null, kept: null }, "webp", true)).toBe("");
  });

  it("counts what went wrong", () => {
    expect((["failed", "still", "over", "below", "heavier"] as const).map((kind) => troubleText(kind, 1))).toEqual(["1 image could not be pressed", "1 animation is a still picture now", "1 image is over the target size", "1 image looks worse than you asked for", "1 image got heavier"]);
    expect(troubleText("heavier", 3)).toBe("3 images got heavier");
  });

  it("passes on what the press says, with its numbers", () => {
    expect(imageError("20000 × 400 px is more than this browser can open.")).toBe("20000 × 400 px is more than this browser can open.");
    expect(imageError()).toBe("This image could not be processed.");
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
