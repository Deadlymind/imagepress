/**
 * Finds the EXIF and XMP blocks of an AVIF file, and what it says about its colours.
 *
 * AVIF keeps everything in nested boxes. Metadata are "items" like the picture itself: one box (iinf)
 * says which item is what, another (iloc) says where its bytes are.
 */
import { ascii } from "./containers";

export interface HeifItem {
  kind: "exif" | "xmp";
  /** Where the bytes of this item are in the file. */
  ranges: { start: number; end: number }[];
}

interface Box {
  type: string;
  start: number;
  end: number;
}

function boxes(bytes: Uint8Array, from: number, to: number): Box[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const found: Box[] = [];
  let p = from;
  while (p + 8 <= to) {
    let size = view.getUint32(p);
    let head = 8;
    if (size === 1 && p + 16 <= to) {
      size = Number(view.getBigUint64(p + 8));
      head = 16;
    } else if (size === 0) size = to - p;
    if (size < head || p + size > to) break;
    found.push({ type: ascii(bytes, p + 4, 4), start: p + head, end: p + size });
    p += size;
  }
  return found;
}

/** The boxes of one kind that say something about the pictures in the file. */
function properties(bytes: Uint8Array, type: string): Uint8Array[] {
  const inside = (outer: Box | undefined, kind: string, skip = 0) => (outer ? boxes(bytes, outer.start + skip, outer.end).filter((box) => box.type === kind) : []);
  const [meta] = boxes(bytes, 0, bytes.length).filter((box) => box.type === "meta");
  const [all] = inside(meta, "iprp", 4);
  const [container] = inside(all, "ipco");
  return inside(container, type).map(({ start, end }) => bytes.subarray(start, end));
}

/** What an AVIF says about its colours: the content of its colour boxes, four letters in front. */
export const heifColours = (bytes: Uint8Array): Uint8Array[] => properties(bytes, "colr");

/** The size of the largest picture in the file. The others are small copies, tiles, or its transparency. */
export function heifSize(bytes: Uint8Array): { width: number; height: number } | null {
  const sizes = properties(bytes, "ispe").map((box) => {
    const view = new DataView(box.buffer, box.byteOffset, box.byteLength);
    return { width: view.getUint32(4), height: view.getUint32(8) };
  });
  return sizes.sort((a, b) => b.width * b.height - a.width * a.height)[0] ?? null;
}

export function heifItems(bytes: Uint8Array): HeifItem[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const meta = boxes(bytes, 0, bytes.length).find((box) => box.type === "meta");
  if (!meta) return [];
  // The meta box starts with a version and flags.
  const inner = boxes(bytes, meta.start + 4, meta.end);
  const info = inner.find((box) => box.type === "iinf");
  const locations = inner.find((box) => box.type === "iloc");
  const data = inner.find((box) => box.type === "idat");
  if (!info || !locations) return [];

  try {
    const wanted = new Map<number, HeifItem["kind"]>();
    const first = info.start + (bytes[info.start] === 0 ? 6 : 8);
    for (const entry of boxes(bytes, first, info.end)) {
      if (entry.type !== "infe") continue;
      const version = bytes[entry.start];
      if (version < 2) continue;
      const id = version === 2 ? view.getUint16(entry.start + 4) : view.getUint32(entry.start + 4);
      const at = entry.start + (version === 2 ? 8 : 10);
      const type = ascii(bytes, at, 4);
      if (type === "Exif") wanted.set(id, "exif");
      // The name of the item stands in front of its content type; both end with a zero.
      if (type === "mime" && ascii(bytes, at + 4, entry.end - at - 4).includes("rdf+xml")) wanted.set(id, "xmp");
    }
    if (!wanted.size) return [];

    const items: HeifItem[] = [];
    const version = bytes[locations.start];
    let p = locations.start + 4;
    const read = (size: number) => {
      const value = size === 0 ? 0 : size === 2 ? view.getUint16(p) : size === 4 ? view.getUint32(p) : Number(view.getBigUint64(p));
      p += size;
      return value;
    };
    const sizes = bytes[p];
    const more = bytes[p + 1];
    p += 2;
    const offsetSize = sizes >> 4;
    const lengthSize = sizes & 15;
    const baseSize = more >> 4;
    const indexSize = version ? more & 15 : 0;
    const count = read(version < 2 ? 2 : 4);
    for (let i = 0; i < count; i += 1) {
      const id = read(version < 2 ? 2 : 4);
      // 0: counted from the start of the file, 1: from the start of the idat box.
      const method = version ? read(2) & 15 : 0;
      p += 2;
      const base = read(baseSize) + (method === 1 ? (data?.start ?? 0) : 0);
      const extents = read(2);
      const ranges: HeifItem["ranges"] = [];
      for (let e = 0; e < extents; e += 1) {
        if (indexSize) read(indexSize);
        const start = base + read(offsetSize);
        const length = read(lengthSize);
        if (length > 0 && start >= 0 && start + length <= bytes.length) ranges.push({ start, end: start + length });
      }
      const kind = wanted.get(id);
      if (kind && ranges.length && method < 2) items.push({ kind, ranges });
    }
    return items;
  } catch {
    // A damaged box: better no answer than a wrong one.
    return [];
  }
}
