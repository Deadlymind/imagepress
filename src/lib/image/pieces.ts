/** At which size a picture is compared, and which pieces of it are looked at from close by. */

/** Longest side of a picture that is compared as a whole. */
const MOST_COMPARED = 1200;
const LEAST_COMPARED = 300;

/** The size at which two pictures are compared: half size, as seen on a screen, within reason. */
export function comparisonSize(width: number, height: number): { width: number; height: number } {
  const longest = Math.max(width, height);
  const target = Math.min(longest, MOST_COMPARED, Math.max(LEAST_COMPARED, Math.round(longest / 2)));
  const scale = target / longest;
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

export interface Pieces {
  /** Size of each piece in pixels of the picture. Both can be divided by eight. */
  width: number;
  height: number;
  /** Where each piece begins. */
  places: readonly { x: number; y: number }[];
}

/** Pieces with this side or, in a narrow picture, less. They are spread evenly, and none lies on another one. */
export function spread(width: number, height: number, side: number, most: number): Pieces | null {
  const piece = { width: Math.min(side, width) & ~7, height: Math.min(side, height) & ~7 };
  if (Math.min(piece.width, piece.height) < 16) return null;
  const cols = Math.min(Math.floor(width / piece.width), Math.max(1, Math.round(Math.sqrt((most * width) / height))));
  const rows = Math.min(Math.floor(height / piece.height), Math.max(1, Math.round(most / cols)));
  const places = Array.from({ length: cols * rows }, (_, i) => ({
    x: Math.round((((i % cols) + 0.5) * width) / cols - piece.width / 2),
    y: Math.round(((Math.floor(i / cols) + 0.5) * height) / rows - piece.height / 2),
  }));
  return { ...piece, places };
}

/**
 * Which pieces of a large picture to compare at half size as well. As a whole it is compared at a
 * quarter of its size or less, where coarse blocks melt into smooth areas: a photo of 24 megapixels
 * passed at quality 35, and looked it as soon as somebody zoomed in. Smaller pictures need none.
 */
export const closeUps = (width: number, height: number): Pieces | null => (Math.max(width, height) > 2 * MOST_COMPARED ? spread(width, height, 512, 16) : null);

/** Side of the pieces that are compared pixel by pixel, and how many of them, */
const CRISP = 256;
const MOST_CRISP = 12;
/** if at least this share of a piece is hard edges beside calm ground. */
const LEAST_CRISP = 0.004;

/** Where to look for words and hard edges: a small picture as a whole, and up to four megapixels nearly everywhere. */
export const samplesOf = (width: number, height: number): Pieces | null =>
  spread(width, height, width * height <= MOST_CRISP * CRISP * CRISP ? Math.max(width, height) : CRISP, 64);

/** The pieces with the most edges, or null when the picture has none worth a closer look. */
export function crispest(samples: Pieces, edges: readonly number[]): Pieces | null {
  const least = (LEAST_CRISP * samples.width * samples.height) / 16;
  const places = samples.places
    .map((place, i) => ({ place, edges: edges[i] }))
    .filter((one) => one.edges >= least)
    .sort((a, b) => b.edges - a.edges)
    .slice(0, MOST_CRISP)
    .map(({ place }) => place);
  return places.length ? { ...samples, places } : null;
}
