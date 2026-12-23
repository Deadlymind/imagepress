import { describe, expect, it } from "vitest";
import { type Facts, inOrder, type Order } from "./order";
import { marks } from "./ruler";
import { MAX_FILE_BYTES, sortFiles } from "./sort-files";
import { automaticView, cutAt, placeOf, zoomOf } from "./stage";
import type { ProcessOutput } from "../image/types";
import { savedBytes, savedFiles } from "../image/weight";
import type { Row } from "./store";
import { canSave, totalsOf, troublesOf } from "./totals";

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

});

describe("what the scale adds up", () => {
  const blob = (size: number) => new Blob([new Uint8Array(size)]);
  const variant = (size: number) => ({ blob: blob(size), width: 1, height: 1, format: "webp" as const });
  const output = (size: number, change: Partial<ProcessOutput> = {}) => ({ blob: blob(size), widths: [], fallback: null, animation: null, missed: null, ...change }) as unknown as ProcessOutput;
  const row = (change: Partial<Row>): Row => ({ status: "done", progress: 0, result: null, stale: false, ...change });
  const pressed = (made: ProcessOutput) => row({ result: { key: "", output: made } });
  const nothing = { images: 0, done: 0, working: 0, failed: 0, stopped: 0, stale: 0, weighed: 0, before: 0, after: 0, troubles: [] };

  it("counts an image with its old weight until it is pressed, and leaves failures out", () => {
    const rows = [
      { id: "a", size: 100, row: pressed(output(30)) },
      { id: "b", size: 200, row: row({ status: "working" }) },
      { id: "c", size: 400, row: row({ status: "failed" }) },
      { id: "d", size: 800, row: row({ status: "stopped", result: { key: "", output: output(50) }, stale: true }) },
    ];
    expect(totalsOf(rows)).toEqual({ ...nothing, images: 4, done: 1, working: 1, failed: 1, stopped: 1, stale: 1, weighed: 3, before: 1100, after: 280, troubles: [{ kind: "failed", ids: ["c"] }] });
    expect(rows.map((one) => canSave(one.row))).toEqual([true, false, false, true]);
    expect(totalsOf([])).toEqual(nothing);
  });

  it("weighs every file of a set of widths, and not the single picture that is not saved", () => {
    const set = output(500, { widths: [variant(100), variant(250)], fallback: variant(70) });
    expect(savedFiles(set).map(({ size }) => size)).toEqual([100, 250, 70]);
    expect(savedBytes(set)).toBe(420);
    expect(savedBytes(output(500))).toBe(500);
    expect(totalsOf([{ id: "a", size: 400, row: pressed(set) }])).toMatchObject({ before: 400, after: 420, troubles: [{ kind: "heavier", ids: ["a"] }] });
  });

  it("names what went wrong, the worst first, and who is concerned", () => {
    const rows = [
      { id: "plain", size: 100, row: pressed(output(99)) },
      { id: "equal", size: 100, row: pressed(output(100)) },
      { id: "heavier", size: 100, row: pressed(output(101)) },
      { id: "over", size: 100, row: pressed(output(90, { missed: "size" })) },
      { id: "below", size: 100, row: pressed(output(90, { missed: "look" })) },
      { id: "still", size: 100, row: pressed(output(130, { animation: "lost" })) },
      { id: "moves", size: 100, row: pressed(output(100, { animation: "moves" })) },
      { id: "failed", size: 100, row: row({ status: "failed" }) },
      // While it is on the press again, nobody knows.
      { id: "again", size: 100, row: { ...pressed(output(300)), status: "working" as const } },
    ];
    expect(totalsOf(rows).troubles).toEqual([
      { kind: "failed", ids: ["failed"] },
      { kind: "still", ids: ["still"] },
      { kind: "over", ids: ["over"] },
      { kind: "below", ids: ["below"] },
      { kind: "heavier", ids: ["heavier", "still"] },
    ]);
    expect(troublesOf(output(10), 10)).toEqual([]);
  });
});
