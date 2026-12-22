// Writes the EXIF block of a camera: enough of it to give the sample photo, and the test files,
// the same kind of baggage that a real photo carries.

const ASCII = 2;
const SHORT = 3;
const LONG = 4;
const RATIONAL = 5;
const BYTE = 1;

const text = (tag, value) => ({ tag, type: ASCII, count: Buffer.byteLength(value) + 1, data: Buffer.from(`${value}\0`) });
const short = (tag, value) => {
  const data = Buffer.alloc(2);
  data.writeUInt16BE(value);
  return { tag, type: SHORT, count: 1, data };
};
const long = (tag, value) => {
  const data = Buffer.alloc(4);
  data.writeUInt32BE(value);
  return { tag, type: LONG, count: 1, data };
};
const rational = (tag, ...pairs) => {
  const data = Buffer.alloc(pairs.length * 8);
  pairs.forEach(([top, bottom], index) => {
    data.writeUInt32BE(top, index * 8);
    data.writeUInt32BE(bottom, index * 8 + 4);
  });
  return { tag, type: RATIONAL, count: pairs.length, data };
};

/** One directory, with its long values behind it. `at` is where it starts in the file. */
function directory(fields, at, next = 0) {
  const sorted = [...fields].sort((a, b) => a.tag - b.tag);
  const head = Buffer.alloc(2 + sorted.length * 12 + 4);
  head.writeUInt16BE(sorted.length, 0);
  const tail = [];
  let free = at + head.length;
  sorted.forEach((field, index) => {
    const p = 2 + index * 12;
    head.writeUInt16BE(field.tag, p);
    head.writeUInt16BE(field.type, p + 2);
    head.writeUInt32BE(field.count, p + 4);
    if (field.data.length <= 4) field.data.copy(head, p + 8);
    else {
      head.writeUInt32BE(free, p + 8);
      const even = field.data.length % 2 ? Buffer.concat([field.data, Buffer.alloc(1)]) : field.data;
      tail.push(even);
      free += even.length;
    }
  });
  head.writeUInt32BE(next, head.length - 4);
  return Buffer.concat([head, ...tail]);
}

const degrees = (value) => {
  const abs = Math.abs(value);
  const whole = Math.floor(abs);
  const minutes = Math.floor((abs - whole) * 60);
  return [
    [whole, 1],
    [minutes, 1],
    [Math.round(((abs - whole) * 60 - minutes) * 60 * 1000), 1000],
  ];
};

/**
 * Builds the TIFF part of an EXIF block (big endian).
 * facts: { caption, make, model, software, taken, author, orientation, exposure: [top, bottom], aperture, iso,
 *          focalLength, lens, serial, place: { latitude, longitude, altitude }, preview: Buffer }
 */
export function makeExif(facts) {
  const main = [];
  if (facts.caption) main.push(text(0x010e, facts.caption));
  if (facts.make) main.push(text(0x010f, facts.make));
  if (facts.model) main.push(text(0x0110, facts.model));
  if (facts.orientation) main.push(short(0x0112, facts.orientation));
  if (facts.software) main.push(text(0x0131, facts.software));
  if (facts.taken) main.push(text(0x0132, facts.taken));
  if (facts.author) main.push(text(0x013b, facts.author));

  const camera = [];
  if (facts.exposure) camera.push(rational(0x829a, facts.exposure));
  if (facts.aperture) camera.push(rational(0x829d, [Math.round(facts.aperture * 10), 10]));
  if (facts.iso) camera.push(short(0x8827, facts.iso));
  if (facts.taken) camera.push(text(0x9003, facts.taken));
  if (facts.focalLength) camera.push(rational(0x920a, [facts.focalLength, 1]));
  if (facts.serial) camera.push(text(0xa431, facts.serial));
  if (facts.lens) camera.push(text(0xa434, facts.lens));

  const place = [];
  if (facts.place) {
    const { latitude, longitude, altitude } = facts.place;
    place.push(text(1, latitude < 0 ? "S" : "N"), rational(2, ...degrees(latitude)), text(3, longitude < 0 ? "W" : "E"), rational(4, ...degrees(longitude)));
    if (altitude !== undefined) place.push({ tag: 5, type: BYTE, count: 1, data: Buffer.from([altitude < 0 ? 1 : 0]) }, rational(6, [Math.round(Math.abs(altitude) * 10), 10]));
  }

  // The directories point at each other, so their sizes are needed first.
  const size = (fields) => directory(fields, 0).length;
  const start = 8;
  const mainFields = [...main, ...(camera.length ? [long(0x8769, 0)] : []), ...(place.length ? [long(0x8825, 0)] : [])];
  const cameraAt = start + size(mainFields);
  const placeAt = cameraAt + (camera.length ? size(camera) : 0);
  const previewAt = placeAt + (place.length ? size(place) : 0);
  const previewFields = (at) => [short(0x0103, 6), long(0x0201, at), long(0x0202, facts.preview?.length ?? 0)];
  const previewDataAt = previewAt + (facts.preview ? size(previewFields(0)) : 0);

  const head = Buffer.alloc(8);
  head.write("MM");
  head.writeUInt16BE(42, 2);
  head.writeUInt32BE(start, 4);
  const filled = [...main, ...(camera.length ? [long(0x8769, cameraAt)] : []), ...(place.length ? [long(0x8825, placeAt)] : [])];
  return Buffer.concat([
    head,
    directory(filled, start, facts.preview ? previewAt : 0),
    ...(camera.length ? [directory(camera, cameraAt)] : []),
    ...(place.length ? [directory(place, placeAt)] : []),
    ...(facts.preview ? [directory(previewFields(previewDataAt), previewAt), facts.preview] : []),
  ]);
}

/** One marker segment of a JPEG. */
export function segment(marker, data) {
  const head = Buffer.alloc(4);
  head.writeUInt16BE(marker, 0);
  head.writeUInt16BE(data.length + 2, 2);
  return Buffer.concat([head, data]);
}

/** Puts segments right behind the start of a JPEG. */
export const withSegments = (jpeg, ...segments) => Buffer.concat([jpeg.subarray(0, 2), ...segments, jpeg.subarray(2)]);

export const exifSegment = (tiff) => segment(0xffe1, Buffer.concat([Buffer.from("Exif\0\0"), tiff]));
