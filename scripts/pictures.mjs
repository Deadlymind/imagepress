// Writes and reads picture files with Node alone. The tests check with it what the app makes, without asking the app.
import { crc32, deflateSync, inflateSync } from "node:zlib";

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
/** Samples of one pixel, for each kind of PNG. */
const SAMPLES = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };
/** The first pixel of each pass of an interlaced PNG, and the steps across and down. */
const LACED = [[0, 0, 8, 8], [4, 0, 8, 8], [0, 4, 4, 8], [2, 0, 4, 4], [0, 2, 2, 4], [1, 0, 2, 2], [0, 1, 1, 2]];
const WHOLE = [[0, 0, 1, 1]];

/** What a filter foretells for a byte, from the ones before it, above it and before that. */
function foretell(filter, left, up, corner) {
  if (filter < 4) return [0, left, up, (left + up) >> 1][filter];
  const guess = left + up - corner;
  const [a, b, c] = [left, up, corner].map((one) => Math.abs(guess - one));
  return a <= b && a <= c ? left : b <= c ? up : corner;
}

function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type, "latin1"), Buffer.from(data)]);
  const numbers = Buffer.alloc(8);
  numbers.writeUInt32BE(body.length - 4, 0);
  numbers.writeUInt32BE(crc32(body), 4);
  return Buffer.concat([numbers.subarray(0, 4), body, numbers.subarray(4)]);
}

/**
 * A PNG of any kind. `paint` gives the samples of a pixel, as numbers of `depth` bits. The rows use all five filters in turn.
 * @param {{ width: number, height: number, depth?: number, type?: number, laced?: boolean, chunks?: [string, number[]][], paint: (x: number, y: number) => number[] }} kind
 */
export function writePng({ width, height, depth = 8, type = 6, laced = false, chunks = [], paint }) {
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head.set([depth, type, 0, 0, laced ? 1 : 0], 8);
  return Buffer.concat([SIGNATURE, chunk("IHDR", head), ...chunks.map(([name, data]) => chunk(name, data)), chunk("IDAT", pack({ width, height, depth, type, laced, paint })), chunk("IEND", [])]);
}

/** The pixels of a PNG as they stand in the file. */
function pack({ width, height, depth, type, laced, paint }) {
  const per = SAMPLES[type];
  const back = Math.max(1, (per * depth) >> 3);
  const rows = [];
  for (const [x0, y0, across, down] of laced ? LACED : WHOLE) {
    const count = Math.ceil((width - x0) / across);
    if (count < 1) continue;
    let above = Buffer.alloc(Math.ceil((count * per * depth) / 8));
    for (let y = y0, turn = 0; y < height; y += down, turn += 1) {
      const row = Buffer.alloc(above.length);
      for (let i = 0; i < count; i += 1) {
        paint(x0 + i * across, y).forEach((value, k) => {
          const bit = (i * per + k) * depth;
          if (depth === 16) row.writeUInt16BE(value, bit >> 3);
          else row[bit >> 3] |= value << (8 - depth - (bit & 7));
        });
      }
      const filter = turn % 5;
      const rest = Buffer.alloc(row.length + 1);
      rest[0] = filter;
      for (let i = 0; i < row.length; i += 1) rest[i + 1] = (row[i] - foretell(filter, i < back ? 0 : row[i - back], above[i], i < back ? 0 : above[i - back])) & 255;
      rows.push(rest);
      above = row;
    }
  }
  return deflateSync(Buffer.concat(rows));
}

/**
 * A PNG that moves. `paint` gives red, green, blue and alpha of a pixel in a frame, `delay` is in milliseconds.
 * @param {{ width: number, height: number, frames: number, delay?: number, paint: (x: number, y: number, frame: number) => number[] }} film
 */
export function writeApng({ width, height, frames, delay = 80, paint }) {
  let turn = 0;
  const numbers = (...all) => {
    const bytes = Buffer.alloc(all.length * 4);
    all.forEach((value, i) => bytes.writeUInt32BE(value, i * 4));
    return bytes;
  };
  const head = numbers(width, height, 0x08060000, 0).subarray(0, 13);
  const out = [SIGNATURE, chunk("IHDR", head), chunk("acTL", numbers(frames, 0))];
  for (let frame = 0; frame < frames; frame += 1) {
    // Size, place, time as a fraction of 1000, and that the frame replaces the one before.
    out.push(chunk("fcTL", numbers(turn, width, height, 0, 0, delay * 65536 + 1000, 0).subarray(0, 26)));
    turn += 1;
    const data = pack({ width, height, depth: 8, type: 6, laced: false, paint: (x, y) => paint(x, y, frame) });
    if (!frame) out.push(chunk("IDAT", data));
    else {
      out.push(chunk("fdAT", Buffer.concat([numbers(turn), data])));
      turn += 1;
    }
  }
  return Buffer.concat([...out, chunk("IEND", [])]);
}

/** Reads a PNG: every pixel as red, green, blue and alpha of 16 bits each, and the names of its chunks. */
export function readPng(file) {
  const bytes = Buffer.from(file);
  const found = new Map();
  const names = [];
  for (let at = 8; at < bytes.length; ) {
    const end = at + 8 + bytes.readUInt32BE(at);
    const name = bytes.toString("latin1", at + 4, at + 8);
    if (bytes.readUInt32BE(end) !== crc32(bytes.subarray(at + 4, end))) throw new Error(`The checksum of ${name} is wrong.`);
    if (names.at(-1) !== name) names.push(name);
    found.set(name, Buffer.concat([found.get(name) ?? Buffer.alloc(0), bytes.subarray(at + 8, end)]));
    at = end + 4;
  }
  const head = found.get("IHDR");
  const [width, height, depth, type] = [head.readUInt32BE(0), head.readUInt32BE(4), head[8], head[9]];
  const palette = found.get("PLTE");
  const clear = found.get("tRNS");
  const packed = inflateSync(found.get("IDAT"));
  const per = SAMPLES[type];
  const back = Math.max(1, (per * depth) >> 3);
  const full = (value) => (depth === 16 ? value : (value * 65535) / (2 ** depth - 1));
  // One colour can stand for "see-through" where there is no alpha.
  const isKey = (samples) => clear !== undefined && samples.every((value, k) => clear.readUInt16BE(k * 2) === value);
  const colourOf = (samples) => {
    if (type === 3) return [...[0, 1, 2].map((k) => palette[samples[0] * 3 + k]), clear?.[samples[0]] ?? 255].map((value) => value * 257);
    const alpha = type === 4 || type === 6 ? full(samples[per - 1]) : isKey(samples) ? 0 : 65535;
    return type === 0 || type === 4 ? [full(samples[0]), full(samples[0]), full(samples[0]), alpha] : [...samples.slice(0, 3).map(full), alpha];
  };

  const pixels = new Uint16Array(width * height * 4);
  let at = 0;
  for (const [x0, y0, across, down] of head[12] ? LACED : WHOLE) {
    const count = Math.ceil((width - x0) / across);
    if (count < 1) continue;
    let above = Buffer.alloc(Math.ceil((count * per * depth) / 8));
    for (let y = y0; y < height; y += down) {
      const filter = packed[at];
      const row = Buffer.from(packed.subarray(at + 1, at + 1 + above.length));
      at += 1 + above.length;
      for (let i = 0; i < row.length; i += 1) row[i] = (row[i] + foretell(filter, i < back ? 0 : row[i - back], above[i], i < back ? 0 : above[i - back])) & 255;
      for (let i = 0; i < count; i += 1) {
        const samples = Array.from({ length: per }, (_, k) => {
          const bit = (i * per + k) * depth;
          return depth === 16 ? row.readUInt16BE(bit >> 3) : (row[bit >> 3] >> (8 - depth - (bit & 7))) & (2 ** depth - 1);
        });
        pixels.set(colourOf(samples), (y * width + x0 + i * across) * 4);
      }
      above = row;
    }
  }
  return { width, height, depth, type, names, pixels };
}

/** A GIF that really moves. `paint(x, y, frame)` gives the number of one of the 256 `colours`; `clear` is the one that is see-through. */
export function writeGif({ width, height, frames, colours, paint, delay = 8, loops = 0, clear = -1 }) {
  const word = (value) => [value & 255, value >> 8];
  const out = [Buffer.from("GIF89a"), Buffer.from([...word(width), ...word(height), 0xf7, 0, 0]), Buffer.from(Array.from({ length: 256 }, (_, i) => colours[i] ?? [0, 0, 0]).flat())];
  out.push(Buffer.from([0x21, 0xff, 11]), Buffer.from("NETSCAPE2.0"), Buffer.from([3, 1, ...word(loops), 0]));
  for (let frame = 0; frame < frames; frame += 1) {
    out.push(Buffer.from([0x21, 0xf9, 4, clear < 0 ? 4 : 9, ...word(delay), Math.max(0, clear), 0, 0x2c, 0, 0, 0, 0, ...word(width), ...word(height), 0, 8]));
    // Codes of nine bits that are never pressed together: the table is emptied before it needs a tenth bit.
    const data = [];
    let [rest, bits] = [0, 0];
    const write = (code) => {
      rest |= code << bits;
      bits += 9;
      for (; bits >= 8; bits -= 8, rest >>= 8) data.push(rest & 255);
    };
    for (let i = 0; i < width * height; i += 1) {
      if (i % 250 === 0) write(256);
      write(paint(i % width, Math.floor(i / width), frame));
    }
    write(257);
    if (bits) data.push(rest & 255);
    for (let i = 0; i < data.length; i += 255) out.push(Buffer.from([Math.min(255, data.length - i), ...data.slice(i, i + 255)]));
    out.push(Buffer.from([0]));
  }
  return Buffer.concat([...out, Buffer.from([0x3b])]);
}
