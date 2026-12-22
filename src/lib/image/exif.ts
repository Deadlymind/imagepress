/** Reads the parts of an EXIF block that say something about the photographer or the place. */

export interface Place {
  latitude: number;
  longitude: number;
  /** Metres above the sea. */
  altitude?: number;
}

export interface ExifFacts {
  make?: string;
  model?: string;
  lens?: string;
  /** Serial number of the camera or the lens: the same in every picture it takes. */
  serial?: string;
  software?: string;
  /** Local time of the camera, as "2026-03-07T17:42:10". */
  taken?: string;
  author?: string;
  caption?: string;
  /** For example "1/60 s, f/2.8, ISO 800, 35 mm". */
  exposure?: string;
  place?: Place;
  /** Size of the hidden small copy of the picture. */
  previewBytes?: number;
  /** 1 to 8. 1 means upright. */
  orientation: number;
}

interface Field {
  type: number;
  count: number;
  /** Where the value starts. */
  at: number;
}

/** Bytes per value of each TIFF type. */
const TYPE_SIZE: Record<number, number> = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8, 11: 4, 12: 8 };
const MOST_FIELDS = 512;

export const tidy = (value: string): string | undefined =>
  value
    // Cameras pad their texts with control characters.
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim() || undefined;

/** "2026:03:07 17:42:10" as "2026-03-07T17:42:10"; nothing for the zeros that cameras write without a clock. */
export function readDate(value: string | undefined): string | undefined {
  const match = /^(\d{4})[:-](\d{2})[:-](\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?/.exec(value ?? "");
  if (!match || match[1] === "0000" || match[2] === "00" || match[3] === "00") return undefined;
  const [, year, month, day, hour = "00", minute = "00", second = "00"] = match;
  if (Number(month) > 12 || Number(day) > 31 || Number(hour) > 23 || Number(minute) > 59) return undefined;
  return `${year}-${month}-${day}T${hour}:${minute}:${second}`;
}

export function isPlace(latitude: number, longitude: number): boolean {
  return Number.isFinite(latitude) && Number.isFinite(longitude) && Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180 && !(latitude === 0 && longitude === 0);
}

export function readExif(bytes: Uint8Array): ExifFacts | null {
  if (bytes.length < 14) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const order = view.getUint16(0);
  if (order !== 0x4949 && order !== 0x4d4d) return null;
  const little = order === 0x4949;
  if (view.getUint16(2, little) !== 42) return null;

  const inside = (at: number, length: number) => at >= 0 && at + length <= bytes.length;

  /** All fields of a directory, and where the next one starts. */
  const directory = (at: number): { fields: Map<number, Field>; next: number } => {
    const fields = new Map<number, Field>();
    if (!at || !inside(at, 2)) return { fields, next: 0 };
    const count = Math.min(MOST_FIELDS, view.getUint16(at, little));
    for (let i = 0; i < count; i += 1) {
      const p = at + 2 + i * 12;
      if (!inside(p, 12)) break;
      const type = view.getUint16(p + 2, little);
      const values = view.getUint32(p + 4, little);
      const length = (TYPE_SIZE[type] ?? 0) * values;
      if (!length) continue;
      const start = length <= 4 ? p + 8 : view.getUint32(p + 8, little);
      if (inside(start, length)) fields.set(view.getUint16(p, little), { type, count: values, at: start });
    }
    const end = at + 2 + count * 12;
    return { fields, next: inside(end, 4) ? view.getUint32(end, little) : 0 };
  };

  const number = (field: Field | undefined, index = 0): number => {
    if (!field || index >= field.count) return NaN;
    const at = field.at + index * TYPE_SIZE[field.type];
    switch (field.type) {
      case 1:
      case 7:
        return bytes[at];
      case 3:
        return view.getUint16(at, little);
      case 4:
        return view.getUint32(at, little);
      case 5:
        return view.getUint32(at, little) / view.getUint32(at + 4, little);
      case 9:
        return view.getInt32(at, little);
      case 10:
        return view.getInt32(at, little) / view.getInt32(at + 4, little);
      default:
        return NaN;
    }
  };

  const raw = (field: Field) => bytes.subarray(field.at, field.at + field.count * TYPE_SIZE[field.type]);
  const words = (field: Field | undefined): string | undefined => {
    if (!field) return undefined;
    const data = raw(field);
    const end = data.indexOf(0);
    return tidy(new TextDecoder().decode(end < 0 ? data : data.subarray(0, end)));
  };
  /** Windows writes its own fields as two-byte letters. */
  const wide = (field: Field | undefined) => (field ? tidy(new TextDecoder("utf-16le").decode(raw(field))) : undefined);
  /** A comment starts with eight letters that name its alphabet. */
  const comment = (field: Field | undefined): string | undefined => {
    if (!field || field.count <= 8) return undefined;
    const data = raw(field);
    const alphabet = new TextDecoder().decode(data.subarray(0, 8));
    if (alphabet.startsWith("UNICODE")) return tidy(new TextDecoder(little ? "utf-16le" : "utf-16be").decode(data.subarray(8)));
    return tidy(new TextDecoder().decode(data.subarray(8)));
  };

  const { fields: main, next } = directory(view.getUint32(4, little));
  const camera = directory(number(main.get(0x8769)) || 0).fields;
  const gps = directory(number(main.get(0x8825)) || 0).fields;
  const second = directory(next).fields;

  const angle = (field: Field | undefined, sign: string | undefined) => {
    const value = number(field) + (number(field, 1) || 0) / 60 + (number(field, 2) || 0) / 3600;
    return /^[SW]/i.test(sign ?? "") ? -value : value;
  };
  const latitude = angle(gps.get(2), words(gps.get(1)));
  const longitude = angle(gps.get(4), words(gps.get(3)));
  const height = number(gps.get(6)) * (number(gps.get(5)) === 1 ? -1 : 1);
  const place: Place | undefined = isPlace(latitude, longitude) ? { latitude, longitude, ...(Number.isFinite(height) ? { altitude: height } : {}) } : undefined;

  const time = number(camera.get(0x829a));
  const aperture = number(camera.get(0x829d));
  const iso = number(camera.get(0x8827));
  const length = number(camera.get(0x920a));
  const exposure = [
    time > 0 && (time >= 0.4 ? `${Math.round(time * 10) / 10} s` : `1/${Math.round(1 / time)} s`),
    aperture > 0 && `f/${Math.round(aperture * 10) / 10}`,
    iso > 0 && `ISO ${iso}`,
    length > 0 && `${Math.round(length)} mm`,
  ].filter(Boolean);

  const orientation = number(main.get(0x0112));
  const previewBytes = number(second.get(0x0202));
  return {
    make: words(main.get(0x010f)),
    model: words(main.get(0x0110)),
    lens: words(camera.get(0xa434)),
    serial: words(camera.get(0xa431)) ?? words(camera.get(0xa435)),
    software: words(main.get(0x0131)),
    taken: readDate(words(camera.get(0x9003))) ?? readDate(words(main.get(0x0132))),
    author: words(main.get(0x013b)) ?? words(camera.get(0xa430)) ?? wide(main.get(0x9c9d)) ?? words(main.get(0x8298)),
    caption: words(main.get(0x010e)) ?? comment(camera.get(0x9286)) ?? wide(main.get(0x9c9c)) ?? wide(main.get(0x9c9b)),
    exposure: exposure.length ? exposure.join(", ") : undefined,
    place,
    previewBytes: previewBytes > 0 && inside(number(second.get(0x0201)), 2) ? previewBytes : undefined,
    orientation: orientation >= 1 && orientation <= 8 ? orientation : 1,
  };
}

/** The smallest EXIF block there is: it only says which way is up. */
export function orientationExif(orientation: number): Uint8Array<ArrayBuffer> {
  const block = new Uint8Array(26);
  block.set([0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, orientation, 0, 0, 0, 0, 0, 0]);
  return block;
}
