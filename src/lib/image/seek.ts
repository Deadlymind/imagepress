/**
 * Finds the lowest encoder quality that still reaches a wanted similarity, in as few encodes as possible.
 * The distance to a perfect score shrinks roughly by a constant factor per step of quality, so its
 * logarithm is close to a straight line. Each new guess is read off that line, and the guesses close
 * in from both sides. Where the line is bent they would creep along on one side, so the second in a row
 * there is followed by one in the middle.
 */
export interface Attempt {
  quality: number;
  similarity: number;
}

/** How fast the logarithm of the difference falls per step of quality, before two attempts tell. */
const USUAL_SLOPE = -0.045;
/** Two steps of quality apart is close enough: nobody sees them, and each encode takes time. */
const CLOSE = 2;

const difference = (attempt: Attempt) => Math.log(Math.max(1e-5, 1 - attempt.similarity));

export function nextQuality(attempts: readonly Attempt[], wanted: number, range: { min: number; max: number }, first: number): number | null {
  const clamp = (quality: number) => Math.min(range.max, Math.max(range.min, Math.round(quality)));
  if (!attempts.length) return clamp(first);
  const good = attempts.filter((attempt) => attempt.similarity >= wanted).sort((a, b) => a.quality - b.quality)[0];
  const bad = attempts.filter((attempt) => attempt.similarity < wanted).sort((a, b) => b.quality - a.quality)[0];
  const goal = Math.log(Math.max(1e-5, 1 - wanted));

  if (good && bad) {
    if (good.quality - bad.quality <= CLOSE) return null;
    const slope = (difference(good) - difference(bad)) / (good.quality - bad.quality);
    const [one, two] = attempts.slice(-2).map(({ similarity }) => similarity >= wanted);
    const creeping = attempts.length > 2 && one === two;
    const guess = slope < 0 && !creeping ? bad.quality + (goal - difference(bad)) / slope : (good.quality + bad.quality) / 2;
    // Rounded up, since a guess just below the line would fail; and always strictly between the two.
    return Math.min(good.quality - 1, Math.max(bad.quality + 1, Math.ceil(guess)));
  }
  // Only one side is known. Overshoot a little, so that the next attempt lands on the other side.
  if (good) {
    if (good.quality <= range.min) return null;
    const guess = good.quality + (goal - difference(good)) / USUAL_SLOPE - 2;
    return clamp(Math.min(good.quality - CLOSE, guess));
  }
  if (bad.quality >= range.max) return null;
  const guess = bad.quality + (goal - difference(bad)) / USUAL_SLOPE + 2;
  return clamp(Math.max(bad.quality + CLOSE, guess));
}

/** Runs the search. `attempt` encodes at a quality and says how alike the result is. */
export async function seekQuality<T extends Attempt>(
  wanted: number,
  range: { min: number; max: number },
  first: number,
  attempt: (quality: number) => Promise<T>,
  most = 7,
): Promise<{ best: T; reached: boolean }> {
  const attempts: T[] = [];
  while (attempts.length < most) {
    const quality = nextQuality(attempts, wanted, range, first);
    if (quality === null || attempts.some((one) => one.quality === quality)) break;
    attempts.push(await attempt(quality));
  }
  const good = attempts.filter((one) => one.similarity >= wanted).sort((a, b) => a.quality - b.quality)[0];
  if (good) return { best: good, reached: true };
  return { best: attempts.sort((a, b) => b.similarity - a.similarity)[0], reached: false };
}
