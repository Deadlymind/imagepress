import { describe, expect, it } from "vitest";
import { hasRoom } from "./pool";

describe("how many pictures are on the press at once", () => {
  const ROOM = 50_000_000;
  it("takes as many as fit, and a huge one alone", () => {
    const phone = 12_000_000;
    expect(hasRoom([], phone, ROOM)).toBe(true);
    expect(hasRoom([phone, phone, phone], phone, ROOM)).toBe(true);
    expect(hasRoom([phone, phone, phone, phone], phone, ROOM)).toBe(false);
    // A hundred megapixels fit nowhere, so they wait until the press is empty, and then nothing else goes beside them.
    expect(hasRoom([phone], 100_000_000, ROOM)).toBe(false);
    expect(hasRoom([], 100_000_000, ROOM)).toBe(true);
    expect(hasRoom([100_000_000], 1000, ROOM)).toBe(false);
  });
});
