/** Finds out whether a picture holds colours beyond sRGB, as photos of newer phones do. */
import { unzlibSync } from "fflate";
import { ascii, isHeif, isJpeg, isPng, isWebp, join, jpegSegments, pngChunks, startsWith, webpChunks } from "./containers";
import { heifColours } from "./heif";

/** The strength of the red in a colour profile: 0.436 in sRGB, 0.515 in Display P3, 0.610 in Adobe RGB. */
const WIDE_RED = 0.47;
/** Numbers for sets of colours in PNG and AVIF: BT.2020, DCI-P3 and Display P3. */
const WIDE_SETS = new Set([9, 11, 12]);

/** Looks up the red in the table of an ICC profile. */
function isWideProfile(profile: Uint8Array): boolean {
  if (profile.length < 132 || ascii(profile, 16, 4) !== "RGB ") return false;
  const view = new DataView(profile.buffer, profile.byteOffset, profile.byteLength);
  const entries = Math.min(view.getUint32(128), Math.floor((profile.length - 132) / 12));
  for (let i = 0; i < entries; i += 1) {
    const entry = 132 + i * 12;
    if (ascii(profile, entry, 4) !== "rXYZ") continue;
    const at = view.getUint32(entry + 4);
    // Behind a head of eight bytes stand three numbers with 16 binary places.
    return at + 12 <= profile.length && view.getInt32(at + 8) / 65536 > WIDE_RED;
  }
  return false;
}

const PROFILE = "ICC_PROFILE\0";

/** The colour profile of a file, unpacked, or null when it has none. */
export function profileOf(bytes: Uint8Array): Uint8Array | null {
  try {
    if (isJpeg(bytes)) {
      // Large profiles are spread over several segments, each with its number and their count in front.
      const parts = jpegSegments(bytes).segments.filter(({ marker, data }) => marker === 0xe2 && startsWith(data, PROFILE));
      return parts.length ? join(parts.map(({ data }) => data.subarray(PROFILE.length + 2))) : null;
    }
    if (isPng(bytes)) {
      const chunk = pngChunks(bytes).find(({ type }) => type === "iCCP");
      // A name, a zero, the kind of compression, and the compressed profile.
      return chunk ? unzlibSync(chunk.data.subarray(chunk.data.indexOf(0) + 2)) : null;
    }
    if (isWebp(bytes)) return webpChunks(bytes).find(({ type }) => type === "ICCP")?.data ?? null;
    if (isHeif(bytes)) return heifColours(bytes).find((box) => !startsWith(box, "nclx"))?.subarray(4) ?? null;
  } catch {
    // A damaged profile: browsers fall back to sRGB too.
  }
  return null;
}

/**
 * Whether the numbers in the file are the ones a canvas gets to hold: eight bits per channel in the usual colours. All
 * others are turned into something else when the browser draws them, if only by a hair.
 */
export function isUsual(bytes: Uint8Array): boolean {
  if (isHeif(bytes) || profileOf(bytes)) return false;
  if (!isPng(bytes)) return true;
  const has = new Set(pngChunks(bytes).map(({ type }) => type));
  return bytes[24] <= 8 && !has.has("iCCP") && !has.has("cICP") && (has.has("sRGB") || (!has.has("gAMA") && !has.has("cHRM")));
}

export function isWide(bytes: Uint8Array): boolean {
  // The short form wins over the profile.
  const [short] = isPng(bytes) ? pngChunks(bytes).filter(({ type }) => type === "cICP") : [];
  if (short) return WIDE_SETS.has(short.data[0]);
  if (isHeif(bytes) && heifColours(bytes).some((box) => startsWith(box, "nclx") && WIDE_SETS.has((box[4] << 8) | box[5]))) return true;
  const profile = profileOf(bytes);
  return profile !== null && isWideProfile(profile);
}

