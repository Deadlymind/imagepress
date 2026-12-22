import { describe, expect, it } from "vitest";
import { type Facts, inOrder, type Order } from "./order";
import { marks } from "./ruler";
import { MAX_FILE_BYTES, sortFiles } from "./sort-files";
import { automaticView, cutAt, placeOf, zoomOf } from "./stage";
import type { Row } from "./store";
import { canSave, totalsOf } from "./totals";

const file = (name: string, type = "", size = 10) => {
  const made = new File([new Uint8Array(1)], name, { type, lastModified: 5 });
  Object.defineProperty(made, "size", { value: size });
  return made;
};

describe("files that arrive", () => {
  it("takes images by type or by ending, and says what it leaves", () => {
    const sorted = sortFiles([file("a.jpg", "image/jpeg"), file("b.webp"), file("notes.txt", "text/plain"), file("huge.png", "image/png", MAX_FILE_BYTES + 1), file("none")], []);
    expect(sorted.good.map(({ format }) => format)).toEqual(["jpeg", "webp"]);
    expect(sorted.unsupported.map(({ name }) => name)).toEqual(["notes.txt", "none"]);
    expect(sorted.tooLarge.map(({ name }) => name)).toEqual(["huge.png"]);
  });

  it("knows the ones that are there already, also twice in one go", () => {
    const sorted = sortFiles([file("a.jpg"), file("b.jpg"), file("b.jpg")], [file("a.jpg")]);
    expect(sorted.good.map((one) => one.file.name)).toEqual(["b.jpg"]);
    expect(sorted.twins).toBe(2);
  });
});

describe("the order of the list", () => {
  const facts: Record<string, Facts> = {
    a: { name: "tile 10.png", before: 900, after: 300 },
    b: { name: "Tile 9.png", before: 100, after: 90 },
    c: { name: "awning.png", before: 400, after: 90 },
  };
  const list = Object.keys(facts).map((id) => ({ id }));
  const sorted = (order: Order) => inOrder(list, order, ({ id }) => facts[id]).map(({ id }) => id).join("");

  it("goes by name as people count, by weight, or by what is left to do", () => {
    expect(sorted("name")).toBe("cba");
    // Equals stay as they were.
    expect(sorted("heavy")).toBe("abc");
    expect(sorted("little")).toBe("bac");
  });

  it("gives back the same list when nothing moves, so there is nothing to undo", () => {
    expect(inOrder(list, "heavy", ({ id }) => facts[id])).toBe(list);
    expect(inOrder([{ id: "gone" }], "little", () => ({ name: "", before: 0, after: 0 }))).toEqual([{ id: "gone" }]);
  });
});

describe("the picture under the press", () => {
  const stage = { width: 1000, height: 300 };
  const photo = { width: 2400, height: 1600 };

  it("fills the slit with wide pictures, shows tall ones whole and small ones as they are", () => {
    expect(automaticView(photo, stage)).toBe("fill");
    expect(automaticView({ width: 1080, height: 1920 }, stage)).toBe("whole");
    expect(automaticView({ width: 320, height: 200 }, stage)).toBe("one");
    expect(zoomOf("fill", stage, photo)).toBeCloseTo(1000 / 2400);
    expect(zoomOf("whole", stage, photo)).toBeCloseTo(300 / 1600);
    expect(zoomOf("whole", stage, { width: 100, height: 100 })).toBe(1);
    expect(zoomOf("fill", stage, { width: 100, height: 100 })).toBe(10);
    expect(zoomOf("two", stage, photo)).toBe(2);
  });

  it("cannot be moved out of the slit", () => {
    const placed = placeOf(stage, photo, 1, { x: 5000, y: -5000 });
    expect(placed.left).toBe(0);
    expect(placed.top).toBe(300 - 1600);
    const small = placeOf(stage, { width: 200, height: 100 }, 1, { x: 40, y: 40 });
    expect(small).toMatchObject({ left: 400, top: 100, room: { x: 0, y: 0 } });
  });

  it("cuts where the line stands", () => {
    const small = placeOf(stage, { width: 200, height: 100 }, 1, { x: 0, y: 0 });
    expect(cutAt(0.5, stage, small)).toBe(100);
    expect(cutAt(0.1, stage, small)).toBe(0);
    expect(cutAt(0.9, stage, small)).toBe(200);
  });
});

describe("the scale", () => {
  it("has round marks that fit", () => {
    expect(marks(2_078_040)).toEqual([0, 500_000, 1_000_000, 1_500_000, 2_000_000]);
    expect(marks(900_000)).toEqual([0, 200_000, 400_000, 600_000, 800_000]);
    expect(marks(83)).toEqual([0, 20, 40, 60, 80]);
    expect(marks(0)).toEqual([0]);
    for (const most of [1, 7, 12, 99, 1234, 56_789, 4_000_000, 99_999_999]) {
      const list = marks(most);
      expect(list.length).toBeGreaterThanOrEqual(2);
      expect(list.length).toBeLessThanOrEqual(6);
    }
  });

  it("counts an image with its old weight until it is pressed, and leaves failures out", () => {
    const result = (size: number) => ({ key: "", output: { blob: new Blob([new Uint8Array(size)]) } }) as unknown as NonNullable<Row["result"]>;
    const row = (change: Partial<Row>): Row => ({ status: "done", progress: 0, result: null, stale: false, ...change });
    const rows = [
      { size: 100, row: row({ result: result(30) }) },
      { size: 200, row: row({ status: "working" }) },
      { size: 400, row: row({ status: "failed" }) },
      { size: 800, row: row({ status: "stopped", result: result(50), stale: true }) },
      { size: 1600, row: row({ status: "failed", result: result(60), stale: true }) },
    ];
    expect(totalsOf(rows)).toEqual({ images: 5, done: 1, working: 1, failed: 2, stopped: 1, stale: 1, weighed: 4, before: 2700, after: 340 });
    expect(rows.map((one) => canSave(one.row))).toEqual([true, false, false, true, true]);
  });
});
