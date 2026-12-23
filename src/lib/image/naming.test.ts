import { describe, expect, it } from "vitest";
import { countFiles, filesOf, type Finished, parcelsOf } from "./export";
import { fillPattern, type NameFacts, safeStem, uniqueNames, unknownTokens } from "./naming";
import { DEFAULT_SETTINGS } from "./settings";
import type { ProcessOutput } from "./types";

const facts: NameFacts = { original: "fjord-cabins.jpg", number: 7, count: 120, width: 1200, height: 800, quality: 71, format: "webp", date: "2026-12-22", taken: "2026-03-07" };

describe("file names", () => {
  it("fills every token", () => {
    expect(fillPattern("{name}-{width}x{height}-q{quality}", facts)).toBe("fjord-cabins-1200x800-q71");
    expect(fillPattern("{taken} {number} {format}", facts)).toBe("2026-03-07 007 webp");
    expect(fillPattern("{date}-{number}", { ...facts, count: 3, number: 2, taken: null })).toBe("2026-12-22-02");
    expect(fillPattern("{taken}", { ...facts, taken: null })).toBe("2026-12-22");
  });

  it("leaves unknown tokens and reports them", () => {
    expect(fillPattern("{name}-{hight}", facts)).toBe("fjord-cabins-{hight}");
    expect(unknownTokens("{name}-{hight}")).toEqual(["hight"]);
  });

  it("writes names that every system takes", () => {
    expect(safeStem('a/b\\c:d*e?"f"<g>|h')).toBe("a-b-c-d-e-f-g-h");
    expect(safeStem("CON")).toBe("_CON");
    expect(safeStem("nul.txt")).toBe("_nul.txt");
    expect(safeStem("  ..secret.. ")).toBe("secret");
    expect(safeStem("...")).toBe("image");
    expect([...safeStem("🐟".repeat(300))]).toHaveLength(120);
  });

  it("falls back to the old name when a pattern comes out empty", () => {
    expect(fillPattern(" . ", facts)).toBe("fjord-cabins");
  });

  it("numbers repeats without hitting a name that exists", () => {
    expect(uniqueNames(["a.jpg", "A.jpg", "a (2).jpg", "a.jpg"])).toEqual(["a.jpg", "A (3).jpg", "a (2).jpg", "a (4).jpg"]);
  });
});

describe("the list of files to save", () => {
  const blob = (size: number) => new Blob([new Uint8Array(size)]);
  const output = (change: Partial<ProcessOutput> = {}): ProcessOutput => ({
    blob: blob(10),
    width: 1200,
    height: 800,
    format: "webp",
    quality: 71,
    colors: null,
    missed: null,
    score: 98.8,
    kept: null,
    exact: false,
    wanted: null,
    animation: null,
    tried: [],
    widths: [],
    fallback: null,
    before: null,
    after: null,
    thumb: null,
    srcWidth: 2400,
    srcHeight: 1600,
    ...change,
  });
  const photo = (change?: Partial<ProcessOutput>, original = "fjord-cabins.jpg"): Finished => ({ output: output(change), original });

  it("names one file per image", () => {
    const parcels = parcelsOf([photo(), photo()], "{name}-min", DEFAULT_SETTINGS.widths, "2026-12-22");
    expect(filesOf(parcels).map((file) => file.name)).toEqual(["fjord-cabins-min.webp", "fjord-cabins-min (2).webp"]);
    expect(parcels.map((parcel) => parcel.markup)).toEqual([null, null]);
  });

  it("adds every width, the fallback and a page with the markup", async () => {
    const widths = [480, 1200].map((width) => ({ blob: blob(width), width, height: Math.round((width * 2) / 3), format: "webp" as const }));
    const fallback = { blob: blob(3), width: 800, height: 533, format: "jpeg" as const };
    const parcels = parcelsOf([photo({ widths, fallback })], "{name}", { ...DEFAULT_SETTINGS.widths, on: true, shown: 800 }, "2026-12-22");
    expect(parcels[0].name).toBe("fjord-cabins.webp");
    expect(parcels[0].markup).toContain("fjord-cabins-480w.webp 480w");
    const files = filesOf(parcels);
    expect(files.map((file) => file.name)).toEqual(["fjord-cabins-480w.webp", "fjord-cabins-1200w.webp", "fjord-cabins-800w.jpg", "pictures.html"]);
    const page = await files[3].blob.text();
    expect(page).toContain(parcels[0].markup ?? "nothing");
    expect(page).toContain("<h2>fjord-cabins.webp</h2>");
    expect(countFiles(parcels)).toBe(4);
  });

  it("loses no file when an image is called what a width of another one is called", () => {
    const widths = [{ blob: blob(5), width: 480, height: 320, format: "webp" as const }];
    const film = photo({ format: "webp", animation: "moves" }, "fjord-480w.gif");
    const files = filesOf(parcelsOf([photo({ widths }, "fjord.jpg"), film], "{name}", { ...DEFAULT_SETTINGS.widths, on: true }, "2026-12-22"));
    expect(files.map(({ name }) => name)).toEqual(["fjord-480w.webp", "fjord-480w (2).webp", "pictures.html"]);
  });
});
