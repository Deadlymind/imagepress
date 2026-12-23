/** What a picture file says besides the picture: camera, owner, place, date, notes and hidden copies. */
import { ascii, gifBlocks, isGif, isHeif, isJpeg, isPng, isWebp, jpegEnd, jpegSegments, join, pngChunks, startsWith, webpChunks } from "./containers";
import { type ExifFacts, isPlace, type Place, readDate, readExif, tidy } from "./exif";
import { heifItems } from "./heif";

export type { Place } from "./exif";

/** The kinds of blocks that can be found in a file. */
export type Block = "exif" | "xmp" | "iptc" | "comment" | "text" | "credentials" | "attached";

export interface Contents {
  camera?: string;
  lens?: string;
  serial?: string;
  taken?: string;
  exposure?: string;
  place?: Place;
  /** City and country, when somebody wrote them down. */
  placeName?: string;
  author?: string;
  software?: string;
  caption?: string;
  /** Texts of a PNG, among them the prompts that picture generators leave behind. */
  notes?: string;
  previewBytes?: number;
  /** Data behind the end of the picture, such as the film of a motion photo. */
  attachedBytes?: number;
  orientation: number;
  blocks: Block[];
}

type Facts = Partial<Omit<Contents, "blocks" | "orientation">>;

const entities: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const plain = (value: string) =>
  value
    .replace(/&#(\d{1,7});/g, (_, code: string) => (Number(code) <= 0x10ffff ? String.fromCodePoint(Number(code)) : ""))
    .replace(/&(amp|lt|gt|quot|apos);/g, (_, name: string) => entities[name]);

/** Reads an XMP packet. It is XML, but the few values needed here can be picked out without a parser. */
function readXmp(xmp: string): Facts {
  const value = (name: string): string | undefined => {
    const match = new RegExp(`\\b${name}\\s*=\\s*"([^"]*)"|<${name}(?:\\s[^>]*)?>\\s*(?:<rdf:(?:Alt|Seq|Bag)[^>]*>\\s*<rdf:li[^>]*>)?([^<]*)<`).exec(xmp);
    return match ? tidy(plain(match[1] ?? match[2])) : undefined;
  };
  const angle = (name: string): number => {
    const match = /^(\d+),(\d+(?:\.\d+)?)(?:,(\d+(?:\.\d+)?))?([NSEW])$/.exec(value(name) ?? "");
    if (!match) return NaN;
    const degrees = Number(match[1]) + Number(match[2]) / 60 + Number(match[3] ?? 0) / 3600;
    return /[SW]/.test(match[4]) ? -degrees : degrees;
  };
  const latitude = angle("exif:GPSLatitude");
  const longitude = angle("exif:GPSLongitude");
  const placeName = [value("photoshop:City"), value("photoshop:Country")].filter(Boolean).join(", ");
  return {
    camera: tidy([value("tiff:Make"), value("tiff:Model")].filter(Boolean).join(" ")),
    lens: value("aux:Lens"),
    serial: value("aux:SerialNumber") ?? value("exifEX:BodySerialNumber"),
    taken: readDate(value("exif:DateTimeOriginal")) ?? readDate(value("photoshop:DateCreated")),
    place: isPlace(latitude, longitude) ? { latitude, longitude } : undefined,
    placeName: placeName || undefined,
    author: value("dc:creator") ?? value("dc:rights"),
    software: value("xmp:CreatorTool"),
    caption: value("dc:description") ?? value("dc:title"),
  };
}

/** The news-agency fields that Photoshop and picture desks write. */
function readIptc(data: Uint8Array): Facts {
  const found = new Map<number, string>();
  let p = "Photoshop 3.0\0".length;
  while (p + 12 <= data.length && ascii(data, p, 4) === "8BIM") {
    const id = (data[p + 4] << 8) | data[p + 5];
    const name = data[p + 6] + 1;
    let at = p + 6 + name + (name % 2);
    const size = ((data[at] << 24) | (data[at + 1] << 16) | (data[at + 2] << 8) | data[at + 3]) >>> 0;
    at += 4;
    const end = Math.min(data.length, at + size);
    if (id === 0x0404) {
      while (at + 5 <= end && data[at] === 0x1c) {
        const length = (data[at + 3] << 8) | data[at + 4];
        const text = tidy(new TextDecoder().decode(data.subarray(at + 5, Math.min(end, at + 5 + length))));
        if (data[at + 1] === 2 && text) found.set(data[at + 2], text);
        at += 5 + length;
      }
    }
    p = end + (size % 2);
  }
  const placeName = [found.get(90), found.get(101)].filter(Boolean).join(", ");
  return { author: found.get(80) ?? found.get(116), caption: found.get(120) ?? found.get(105), placeName: placeName || undefined };
}

const factsOf = (exif: ExifFacts): Facts => ({
  // "Canon" and "Canon EOS R6" need not be said twice.
  camera: exif.make && exif.model && !exif.model.toLowerCase().startsWith(exif.make.toLowerCase()) ? `${exif.make} ${exif.model}` : (exif.model ?? exif.make),
  lens: exif.lens,
  serial: exif.serial,
  taken: exif.taken,
  exposure: exif.exposure,
  place: exif.place,
  author: exif.author,
  software: exif.software,
  caption: exif.caption,
  previewBytes: exif.previewBytes,
});
const says = (facts: Facts) => Object.values(facts).some((value) => value !== undefined);

class Finder {
  readonly contents: Contents = { orientation: 1, blocks: [] };

  /** Earlier finds win: the camera's own block is more reliable than what programs copied from it. */
  add(block: Block, facts: Facts = {}): void {
    if (!this.contents.blocks.includes(block)) this.contents.blocks.push(block);
    for (const [key, value] of Object.entries(facts)) {
      if (value !== undefined && this.contents[key as keyof Facts] === undefined) Object.assign(this.contents, { [key]: value });
    }
  }

  exif(tiff: Uint8Array): void {
    const exif = readExif(tiff);
    if (!exif) return;
    this.contents.orientation = exif.orientation;
    const facts = factsOf(exif);
    // A block that only says which way is up is no news about anybody.
    if (says(facts) || tiff.length > 40) this.add("exif", facts);
  }

  xmp(data: Uint8Array): void {
    this.add("xmp", readXmp(new TextDecoder().decode(data)));
  }
}

const EXIF = "Exif\0\0";
const XMP = "http://ns.adobe.com/xap/1.0/\0";

function fromJpeg(bytes: Uint8Array, find: Finder): void {
  const { segments, picture } = jpegSegments(bytes);
  for (const { marker, data } of segments) {
    if (marker === 0xe1 && startsWith(data, EXIF)) find.exif(data.subarray(EXIF.length));
    else if (marker === 0xe1 && startsWith(data, XMP)) find.xmp(data.subarray(XMP.length));
    else if (marker === 0xed && startsWith(data, "Photoshop 3.0\0")) find.add("iptc", readIptc(data));
    else if (marker === 0xeb && ascii(data, 0, 400).includes("c2pa")) find.add("credentials");
    else if (marker === 0xfe) find.add("comment", { caption: tidy(new TextDecoder().decode(data)) });
  }
  const behind = bytes.length - jpegEnd(bytes, picture);
  if (behind > 256) find.add("attached", { attachedBytes: behind });
}

function fromPng(bytes: Uint8Array, find: Finder): void {
  const notes: string[] = [];
  for (const { type, data } of pngChunks(bytes)) {
    if (type === "eXIf") find.exif(startsWith(data, EXIF) ? data.subarray(EXIF.length) : data);
    else if (type === "caBX") find.add("credentials");
    else if (type === "tEXt" || type === "iTXt" || type === "zTXt") {
      const end = data.indexOf(0);
      if (end < 1) continue;
      const keyword = ascii(data, 0, end);
      if (type === "zTXt") {
        // Compressed: its name is enough to say that it is there.
        notes.push(keyword);
        find.add("text");
        continue;
      }
      let at = end + 1;
      let compressed = false;
      if (type === "iTXt") {
        compressed = data[at] === 1;
        at += 2;
        // Two more texts stand in front: the language and the translated name.
        for (let skip = 0; skip < 2; skip += 1) at = data.indexOf(0, at) + 1;
      }
      const body = data.subarray(at);
      if (keyword === "XML:com.adobe.xmp" && !compressed) {
        find.xmp(body);
        continue;
      }
      const text = compressed ? undefined : tidy(new TextDecoder(type === "tEXt" ? "latin1" : "utf-8").decode(body.subarray(0, 2000)));
      find.add("text", {
        software: keyword === "Software" ? text : undefined,
        author: keyword === "Author" ? text : undefined,
        caption: keyword === "Description" || keyword === "Title" ? text : undefined,
      });
      if (!/^(Software|Author|Description|Title)$/.test(keyword)) notes.push(text ? `${keyword}: ${text}` : keyword);
    }
  }
  if (notes.length) find.add("text", { notes: notes.join("; ").slice(0, 300) });
}

function fromWebp(bytes: Uint8Array, find: Finder): void {
  for (const { type, data } of webpChunks(bytes)) {
    if (type === "EXIF") find.exif(startsWith(data, EXIF) ? data.subarray(EXIF.length) : data);
    else if (type === "XMP ") find.xmp(data);
    else if (type === "C2PA") find.add("credentials");
  }
}

function fromGif(bytes: Uint8Array, find: Finder): void {
  for (const { kind, name, start, end } of gifBlocks(bytes).blocks) {
    // An XMP packet lies there in one piece. Behind it come 258 bytes that lead old programs out of it.
    if (name === "XMP DataXMP") find.xmp(bytes.subarray(start + 14, Math.max(start + 14, end - 258)));
    if (kind !== "comment") continue;
    const parts: Uint8Array[] = [];
    for (let p = start + 2; bytes[p]; p += bytes[p] + 1) parts.push(bytes.subarray(p + 1, p + 1 + bytes[p]));
    find.add("comment", { caption: tidy(new TextDecoder().decode(join(parts))) });
  }
}

function fromHeif(bytes: Uint8Array, find: Finder): void {
  for (const { kind, ranges } of heifItems(bytes)) {
    const data = join(ranges.map(({ start, end }) => bytes.subarray(start, end)));
    // Blanked blocks keep their place in the file but say nothing.
    if (!data.some((byte) => byte !== 0)) continue;
    if (kind === "xmp") find.xmp(data);
    else if (data.length > 4) {
      // Four bytes say how far the TIFF part is away.
      const skip = 4 + (((data[0] << 24) | (data[1] << 16) | (data[2] << 8) | data[3]) >>> 0);
      if (skip < data.length) find.exif(data.subarray(skip));
    }
  }
  // AVIF turns pictures with a property of the picture item, never with this field.
  find.contents.orientation = 1;
}

/** Reads everything there is, or answers null for formats that are not looked into and for damaged files. */
export function readBytes(bytes: Uint8Array): Contents | null {
  const find = new Finder();
  try {
    if (isJpeg(bytes)) fromJpeg(bytes, find);
    else if (isPng(bytes)) fromPng(bytes, find);
    else if (isWebp(bytes)) fromWebp(bytes, find);
    else if (isGif(bytes)) fromGif(bytes, find);
    else if (isHeif(bytes)) fromHeif(bytes, find);
    else return null;
  } catch {
    return null;
  }
  return find.contents;
}

export async function readContents(file: Blob): Promise<Contents | null> {
  return readBytes(new Uint8Array(await file.arrayBuffer()));
}
