/** Where the plate stands for a quality: 0 is all the way up, 1 all the way down. */
export const TOP_QUALITY = 95;
export const BOTTOM_QUALITY = 5;

const SPAN = TOP_QUALITY - BOTTOM_QUALITY;
/** Below 1, so that the useful qualities between 60 and 90 get more of the way. */
const CURVE = 0.7;

export const clampQuality = (quality: number) => Math.min(TOP_QUALITY, Math.max(BOTTOM_QUALITY, Math.round(quality)));
export const depthOf = (quality: number) => ((TOP_QUALITY - clampQuality(quality)) / SPAN) ** CURVE;
export const qualityAt = (depth: number) => clampQuality(TOP_QUALITY - SPAN * Math.min(1, Math.max(0, depth)) ** (1 / CURVE));
