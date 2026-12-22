import { describe, expect, it } from "vitest";
import { filesIn, picturesInOrder, picturesOf } from "./folder";

const file = (name: string, type = "") => new File([new Uint8Array(1)], name, { type });
const fileEntry = (name: string, broken = false) =>
  ({ isFile: true, isDirectory: false, name, file: (done: (file: File) => void, fail: (error: Error) => void) => (broken ? fail(new Error("Gone")) : done(file(name))) }) as unknown as FileSystemEntry;
/** Like a browser, it hands over only so many entries at a time. */
const folderEntry = (name: string, entries: FileSystemEntry[], portion = 2) =>
  ({
    isFile: false,
    isDirectory: true,
    name,
    createReader: () => {
      const left = [...entries];
      return { readEntries: (done: (entries: FileSystemEntry[]) => void) => done(left.splice(0, portion)) };
    },
  }) as unknown as FileSystemEntry;

describe("folders", () => {
  it("reads everything in and below them, in the order of the names", async () => {
    const holiday = folderEntry("holiday", [fileEntry("img10.jpg"), fileEntry("img2.jpg"), folderEntry("day 1", [fileEntry("b.png"), fileEntry("a.png"), fileEntry("c.png")]), fileEntry("lost.jpg", true), folderEntry("empty", [])]);
    expect((await filesIn(holiday)).map(({ name }) => name)).toEqual(["a.png", "b.png", "c.png", "img2.jpg", "img10.jpg"]);
    expect((await filesIn(fileEntry("one.jpg"))).map(({ name }) => name)).toEqual(["one.jpg"]);
  });

  it("takes the pictures and leaves the rest", () => {
    const files = [file("cover.jpg"), file("notes.txt", "text/plain"), file(".DS_Store"), file("._cover.jpg"), file("logo.svg"), file("Thumbs.db")];
    expect(picturesOf(files).map(({ name }) => name)).toEqual(["cover.jpg", "logo.svg"]);
  });

  it("sorts what the file dialog found by path, and numbers by their value", () => {
    const at = (path: string) => Object.defineProperty(file(path.slice(path.lastIndexOf("/") + 1)), "webkitRelativePath", { value: path });
    const found = [at("shop/10.png"), at("shop/9.png"), at("shop/b/1.png"), at("shop/a/1.png"), at("shop/a/list.csv")];
    expect(picturesInOrder(found).map((one) => one.webkitRelativePath)).toEqual(["shop/9.png", "shop/10.png", "shop/a/1.png", "shop/b/1.png"]);
  });
});
