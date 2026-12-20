/**
 * A corrected copy of one step of UPNG 2.1.0's colour reduction.
 *
 * UPNG splits a group of colours along the direction in which they differ most, and finds that direction
 * by power iteration that always starts from (0.5, 0.5, 0.5, 0.5). Colours that differ only across that
 * start (pure red against pure blue: their channels add up to the same number) turn it into a zero
 * vector, the group is never split, and every pixel in it comes out as the average: purple.
 *
 * This is the same calculation started from the channel with the widest spread, which always has a part
 * along a direction the colours really differ in. Everything it returns has the shape UPNG expects.
 */

export type QuantStats = { R: number[]; m: number[]; N: number };

export type QuantSplit = {
  Cov: number[];
  q: number[];
  e: number[];
  L: number;
  eMq255: number;
  eMq: number;
  rgba: number;
};

const dot = (x: number[], y: number[]) => x[0] * y[0] + x[1] * y[1] + x[2] * y[2] + x[3] * y[3];

export function splitStats(stats: QuantStats): QuantSplit {
  const { R, m, N } = stats;
  const iN = N === 0 ? 0 : 1 / N;
  const cov: number[] = [];
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 4; j++) cov.push(R[i * 4 + j] - m[i] * m[j] * iN);
  }

  let axis = 0;
  for (let i = 1; i < 4; i++) if (cov[i * 5] > cov[axis * 5]) axis = i;

  let e = [0.5, 0.5, 0.5, 0.5];
  let L = 0;
  if (N !== 0 && cov[axis * 5] > 1e-12) {
    let b = [0, 0, 0, 0];
    b[axis] = 1;
    let length = 0;
    for (let i = 0; i < 24; i++) {
      const next = [
        cov[0] * b[0] + cov[1] * b[1] + cov[2] * b[2] + cov[3] * b[3],
        cov[4] * b[0] + cov[5] * b[1] + cov[6] * b[2] + cov[7] * b[3],
        cov[8] * b[0] + cov[9] * b[1] + cov[10] * b[2] + cov[11] * b[3],
        cov[12] * b[0] + cov[13] * b[1] + cov[14] * b[2] + cov[15] * b[3],
      ];
      const nextLength = Math.sqrt(dot(next, next));
      if (!(nextLength > 0) || !Number.isFinite(nextLength)) break;
      b = [next[0] / nextLength, next[1] / nextLength, next[2] / nextLength, next[3] / nextLength];
      const settled = i > 0 && Math.abs(nextLength - length) < 1e-9;
      length = nextLength;
      if (settled) break;
    }
    if (length > 0) {
      e = b;
      L = length;
    }
  }

  const q = [m[0] * iN, m[1] * iN, m[2] * iN, m[3] * iN];
  const ia = q[3] < 0.001 ? 0 : 1 / q[3];
  return {
    Cov: cov,
    q,
    e,
    L,
    eMq255: dot([255 * q[0], 255 * q[1], 255 * q[2], 255 * q[3]], e),
    eMq: dot(e, q),
    rgba:
      ((Math.round(255 * q[3]) << 24) |
        (Math.round(255 * q[2] * ia) << 16) |
        (Math.round(255 * q[1] * ia) << 8) |
        (Math.round(255 * q[0] * ia) << 0)) >>>
      0,
  };
}
