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

export function isWide(bytes: Uint8Array): boolean {
  try {
    if (isJpeg(bytes)) {
      // Large profiles are spread over several segments, each with its number and their count in front.
      const parts = jpegSegments(bytes).segments.filter(({ marker, data }) => marker === 0xe2 && startsWith(data, PROFILE));
      return isWideProfile(join(parts.map(({ data }) => data.subarray(PROFILE.length + 2))));
    }
    if (isPng(bytes)) {
      const chunks = pngChunks(bytes);
      // The short form wins over the profile.
      const short = chunks.find(({ type }) => type === "cICP");
      if (short) return WIDE_SETS.has(short.data[0]);
      const long = chunks.find(({ type }) => type === "iCCP");
      // A name, a zero, the kind of compression, and the compressed profile.
      return long !== undefined && isWideProfile(unzlibSync(long.data.subarray(long.data.indexOf(0) + 2)));
    }
    if (isWebp(bytes)) {
      const chunk = webpChunks(bytes).find(({ type }) => type === "ICCP");
      return chunk !== undefined && isWideProfile(chunk.data);
    }
    if (isHeif(bytes)) return heifColours(bytes).some((box) => (startsWith(box, "nclx") ? WIDE_SETS.has((box[4] << 8) | box[5]) : isWideProfile(box.subarray(4))));
  } catch {
    // A damaged profile: browsers fall back to sRGB too.
  }
  return false;
}

/** The colour profile stands near the start in every format, so not all of a file has to be read. */
const HEAD = 2_000_000;
export const hasWideColours = async (file: Blob) => isWide(new Uint8Array(await file.slice(0, HEAD).arrayBuffer()));
