// The sample photo is not a photo: this script traces it, ray by ray, so it belongs to nobody
// and may be passed on with the app. A fjord at blue hour with a row of fishing cabins.
//
//   node scripts/draw-photo.mjs 2400 4 fjord.raw     width, samples per pixel, output (raw RGB)
//   REGION=900,560,2100,1200 node …                  only a part of the picture, for trying things
//
// It takes about four minutes at full size. scripts/make-assets.mjs turns the result into a JPEG.
import { writeFileSync } from "node:fs";

const W = Number(process.argv[2] ?? 600);
const SPP = Number(process.argv[3] ?? 1);
const OUT = process.argv[4] ?? "fjord.raw";
const H = Math.round((W * 2) / 3);

// ---- noise ---------------------------------------------------------------------------------
const N = 256;
const table = new Float32Array(N * N);
{
  let s = 20260914;
  for (let i = 0; i < table.length; i++) {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    table[i] = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
}
let seed = 1;
const rnd = () => {
  seed = (seed + 0x6d2b79f5) >>> 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
let nx = 0;
let ny = 0;
/** Value noise 0..1 with its slope in nx, ny. */
function noise(x, y) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const uy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const dx = 30 * fx * fx * (fx * (fx - 2) + 1);
  const dy = 30 * fy * fy * (fy * (fy - 2) + 1);
  const x0 = xi & 255;
  const x1 = (xi + 1) & 255;
  const y0 = (yi & 255) << 8;
  const y1 = ((yi + 1) & 255) << 8;
  const a = table[y0 + x0];
  const b = table[y0 + x1];
  const c = table[y1 + x0];
  const d = table[y1 + x1];
  const k = a - b - c + d;
  nx = dx * (b - a + k * uy);
  ny = dy * (c - a + k * ux);
  return a + (b - a) * ux + (c - a) * uy + k * ux * uy;
}
function fbm(x, y, octaves) {
  let sum = 0;
  let amp = 0.5;
  for (let i = 0; i < octaves; i++) {
    sum += amp * noise(x, y);
    const rx = 1.6 * x + 1.2 * y;
    y = -1.2 * x + 1.6 * y + 17.3;
    x = rx + 9.1;
    amp *= 0.5;
  }
  return sum;
}
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const mix = (a, b, t) => a + (b - a) * t;

// ---- terrain -------------------------------------------------------------------------------
// Peaks placed by hand: x, z, height, slope. The rest is erosion noise.
const peaks = [
  [700, 2300, 900, 1.12, 980, 2700, 0.92],
  [980, 2700, 1040, 1.1, 1420, 2900, 0.7],
  [330, 2950, 640, 1.0, 640, 3200, 0.86],
  [470, 3020, 760, 1.05, 700, 3300, 0.8],
  [-420, 2750, 700, 1.0, -760, 2950, 0.95],
  [-760, 2700, 860, 1.08, -1080, 2500, 0.8],
  [-1180, 2300, 700, 1.05, -1500, 2700, 1.1],
  [-1700, 2900, 940, 1.0, -2100, 3100, 0.8],
  [-60, 4100, 820, 0.8, 260, 4300, 0.9],
  [1900, 3100, 960, 1.0, 2300, 3300, 0.9],
  [-2600, 3600, 1000, 0.9, -3100, 3900, 0.8],
  [2900, 3900, 1050, 0.9, 3500, 4200, 0.8],
  [-230, 1700, 250, 0.7, 60, 1850, 0.6],
];
function height(x, z, octaves) {
  // Bent coordinates, so nothing is straight.
  const wx = x + 150 * (noise(x * 0.0021 + 3.1, z * 0.0021 + 7.7) - 0.5) * 2;
  const wz = z + 150 * (noise(x * 0.0021 + 31.1, z * 0.0021 + 57.7) - 0.5) * 2;
  let base = 0;
  let total = 0;
  for (const [px, pz, h0, slope, qx, qz, fall] of peaks) {
    const ax = qx - px;
    const az = qz - pz;
    const along = clamp(((wx - px) * ax + (wz - pz) * az) / (ax * ax + az * az), 0, 1);
    const h = h0 * (1 + (fall - 1) * along) * (0.9 + 0.2 * noise(along * 7 + px, 3.3));
    const dx = wx - px - ax * along;
    const dz = (wz - pz - az * along) * 0.8;
    const r = Math.max(0, Math.sqrt(dx * dx + dz * dz + 1600) - 40);
    const v = h * Math.exp(-Math.pow((r * slope) / h, 1.12) * 1.05);
    const w = v * v * v;
    base += w * v;
    total += w;
  }
  base = base / (total + 1);
  // Erosion: every octave is weaker where the ground is already steep.
  let px = wx * 0.0034;
  let pz = wz * 0.0034;
  let a = 0;
  let b = 1;
  let dx = 0;
  let dz = 0;
  for (let i = 0; i < octaves; i++) {
    const n = noise(px + 11.3, pz + 5.1);
    dx += nx;
    dz += ny;
    a += (b * n) / (1 + dx * dx + dz * dz);
    b *= 0.5;
    const rx = 1.6 * px - 1.2 * pz;
    pz = 1.2 * px + 1.6 * pz;
    px = rx;
  }
  const shore = 108 + 10 * Math.sin(x * 0.021 + 1.2) + 7 * Math.sin(x * 0.057);
  const land = z - shore;
  const rough = smooth(320, 1500, land);
  const foot = land < 0 ? land * 0.08 : 26 * (1 - Math.exp(-land / 90)) + 3.2 * (1 - Math.exp(-land / 9)) * (0.4 + noise(x * 0.09, z * 0.09));
  const hill = 15 * Math.exp(-((x - 30) * (x - 30)) / 900 - ((z - 168) * (z - 168)) / 700) + 9 * Math.exp(-((x + 66) * (x + 66)) / 700 - ((z - 175) * (z - 175)) / 900);
  const hummock = land > 0 ? 7 * (noise(x * 0.045 + 5, z * 0.045 + 9) - 0.4) * smooth(8, 70, land) : 0;
  return foot + hill + hummock + base * smooth(150, 1700, land) + (a - 0.55) * (14 + 330 * rough) * smooth(-4, 160, land);
}
function grid(x0, z0, x1, z1, step, octaves) {
  const cols = Math.ceil((x1 - x0) / step) + 1;
  const rows = Math.ceil((z1 - z0) / step) + 1;
  const data = new Float32Array(cols * rows);
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) data[j * cols + i] = height(x0 + i * step, z0 + j * step, octaves);
  return { x0, z0, x1: x0 + (cols - 1) * step, z1: z0 + (rows - 1) * step, step, cols, rows, data };
}
const near = grid(-340, 80, 340, 640, W > 1000 ? 0.6 : 1.4, 12);
const far = grid(-4600, 560, 4600, 7000, W > 1000 ? 4 : 9, 10);
function sample(g, x, z) {
  const fx = (x - g.x0) / g.step;
  const fz = (z - g.z0) / g.step;
  const i = clamp(Math.floor(fx), 0, g.cols - 2);
  const j = clamp(Math.floor(fz), 0, g.rows - 2);
  const u = clamp(fx - i, 0, 1);
  const v = clamp(fz - j, 0, 1);
  const k = j * g.cols + i;
  const d = g.data;
  return (d[k] * (1 - u) + d[k + 1] * u) * (1 - v) + (d[k + g.cols] * (1 - u) + d[k + g.cols + 1] * u) * v;
}
const ground = (x, z) => (z < 636 && x > -339 && x < 339 ? sample(near, x, z) : z < 560 ? -5 : sample(far, x, z));

// ---- light ---------------------------------------------------------------------------------
const norm = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]);
  return [v[0] / l, v[1] / l, v[2] / l];
};
const sun = norm([-0.86, 0.13, -0.42]);
const sunColour = [3.3, 1.62, 0.98];
const skyLow = [0.86, 0.60, 0.55];
const skyMid = [0.47, 0.51, 0.66];
const skyHigh = [0.105, 0.19, 0.36];
const out = [0, 0, 0];
function sky(dx, dy, dz, clouds) {
  const e = Math.max(0, dy);
  const a = smooth(0, 0.17, e);
  const b = smooth(0.09, 0.62, e);
  let r = mix(mix(skyLow[0], skyMid[0], a), skyHigh[0], b);
  let g = mix(mix(skyLow[1], skyMid[1], a), skyHigh[1], b);
  let bl = mix(mix(skyLow[2], skyMid[2], a), skyHigh[2], b);
  // Brighter to the left, where the sun went down.
  const side = clamp(0.5 - dx * 0.62, 0, 1);
  r *= 0.82 + 0.38 * side;
  g *= 0.86 + 0.26 * side;
  bl *= 0.93 + 0.1 * side;
  if (clouds && dy > 0.015) {
    const t = 1 / (dy + 0.055);
    const cx = dx * t * 0.62;
    const cz = dz * t * 0.62;
    const bend = fbm(cx * 0.55 + 4.2, cz * 0.8 + 1.7, 3);
    const c = fbm(cx * 0.62 + bend * 1.5 + 2.2, cz * 2.1 + bend * 1.7, clouds);
    const streak = fbm(cx * 1.7 + 8.3, cz * 6.4 + bend * 3.3, clouds);
    const cover = smooth(0.44, 0.78, c * 0.74 + streak * 0.3) * smooth(0.015, 0.09, dy) * 0.86;
    const lit = smooth(0.4, 0.85, c + 0.16 * side);
    const cr = mix(0.52, 1.36, lit);
    const cg = mix(0.45, 0.80, lit);
    const cb = mix(0.55, 0.70, lit);
    r = mix(r, cr, cover);
    g = mix(g, cg, cover);
    bl = mix(bl, cb, cover);
  }
  out[0] = r;
  out[1] = g;
  out[2] = bl;
}

// ---- things made of planes -------------------------------------------------------------------
// A solid is a list of planes [nx, ny, nz, d] with n·p <= d inside.
const solids = [];
const box = (x0, x1, y0, y1, z0, z1) => [
  [-1, 0, 0, -x0], [1, 0, 0, x1], [0, -1, 0, -y0], [0, 1, 0, y1], [0, 0, -1, -z0], [0, 0, 1, z1],
];
function add(group, planes, material) {
  group.parts.push({ planes, material });
}
/** A cabin with its gable to the water. */
function cabin({ x, z, w, d, wall, pitch, turn, colour, lights, door }) {
  const base = 1.75;
  const cos = Math.cos(turn);
  const sin = Math.sin(turn);
  const top = base + wall + (w / 2) * Math.tan(pitch);
  const r = Math.hypot(w / 2 + 0.8, d + 0.8);
  const group = { x, z, cos, sin, parts: [], low: 0, high: top + 1.6, r, w, d, wall, base, colour, lights, door, pitch, id: solids.length };
  const nxr = Math.sin(pitch);
  const nyr = Math.cos(pitch);
  // Walls up to the roof.
  const at = nyr * (base + wall) + nxr * (w / 2);
  add(group, [[-1, 0, 0, w / 2], [1, 0, 0, w / 2], [0, -1, 0, -base], [0, 0, -1, 0], [0, 0, 1, d], [nxr, nyr, 0, at], [-nxr, nyr, 0, at]], "wall");
  // The two halves of the roof, with an overhang.
  const o = 0.42;
  const thick = 0.2;
  add(group, [[-1, 0, 0, 0.02], [1, 0, 0, w / 2 + o], [0, 0, -1, o], [0, 0, 1, d + o], [nxr, nyr, 0, at + thick], [-nxr, -nyr, 0, -at + 0.0]], "roof");
  add(group, [[1, 0, 0, 0.02], [-1, 0, 0, w / 2 + o], [0, 0, -1, o], [0, 0, 1, d + o], [-nxr, nyr, 0, at + thick], [nxr, -nyr, 0, -at + 0.0]], "roof");
  add(group, box(-w * 0.2 - 0.35, -w * 0.2 + 0.35, base + wall, top + 0.75, d * 0.5 - 0.35, d * 0.5 + 0.35), "chimney");
  // Piles.
  for (let i = 0; i <= 3; i++) add(group, box(-w / 2 + 0.1 + (i * (w - 0.45)) / 3, -w / 2 + 0.35 + (i * (w - 0.45)) / 3, -2, base, 0.25, 0.5), "pile");
  solids.push(group);
}
const red = [0.40, 0.045, 0.035];
const oxide = [0.33, 0.055, 0.04];
const ochre = [0.62, 0.36, 0.09];
const white = [0.62, 0.64, 0.66];
const slate = [0.09, 0.15, 0.2];
const rows = [
  { x: -58, z: 101, w: 7.6, d: 11, wall: 3.6, pitch: 0.72, turn: 0.1, colour: red, lights: [1, 0, 1], door: 0 },
  { x: -46.5, z: 99, w: 6.4, d: 9, wall: 3.1, pitch: 0.78, turn: 0.05, colour: oxide, lights: [1, 1, 0], door: 1 },
  { x: -36, z: 100.5, w: 7.2, d: 10, wall: 3.9, pitch: 0.74, turn: -0.03, colour: red, lights: [0, 1, 1], door: 0 },
  { x: -24.6, z: 98.5, w: 8.2, d: 12, wall: 4.4, pitch: 0.7, turn: 0.02, colour: white, lights: [1, 1, 1], door: 1 },
  { x: -13.2, z: 100, w: 6.2, d: 9, wall: 3.2, pitch: 0.8, turn: 0.04, colour: red, lights: [1, 0, 0], door: 0 },
  { x: -3.4, z: 98.6, w: 7.0, d: 10, wall: 3.7, pitch: 0.75, turn: -0.05, colour: oxide, lights: [1, 1, 1], door: 1 },
  { x: 8.2, z: 100.4, w: 8.6, d: 12, wall: 4.7, pitch: 0.69, turn: 0.0, colour: ochre, lights: [0, 1, 1], door: 0 },
  { x: 19.6, z: 98.8, w: 6.6, d: 9.5, wall: 3.3, pitch: 0.79, turn: 0.03, colour: red, lights: [1, 1, 0], door: 1 },
  { x: 29.8, z: 100.2, w: 7.0, d: 10, wall: 3.8, pitch: 0.74, turn: -0.04, colour: red, lights: [1, 0, 1], door: 0 },
  { x: 41.4, z: 98.7, w: 7.8, d: 11, wall: 4.1, pitch: 0.71, turn: -0.06, colour: slate, lights: [1, 1, 1], door: 1 },
  { x: 53, z: 100.8, w: 6.6, d: 9, wall: 3.3, pitch: 0.77, turn: -0.1, colour: oxide, lights: [0, 1, 1], door: 0 },
  { x: 63.4, z: 101.5, w: 7.4, d: 10, wall: 3.6, pitch: 0.74, turn: -0.12, colour: red, lights: [1, 1, 0], door: 1 },
];
for (const row of rows) cabin(row);
// The landing stage in front of the cabins, on piles.
{
  const group = { x: 0, z: 0, cos: 1, sin: 0, parts: [], low: -1, high: 2.9, r: 1e9, id: -1 };
  add(group, box(-75, 75, 1.5, 1.72, 94.6, 99), "deck");
  solids.push(group);
}
const piles = [];
for (let x = -74; x <= 74; x += 2.9) piles.push(x);
{
  const group = { x: 0, z: 0, cos: 1, sin: 0, parts: [], low: -1, high: 1.6, r: 1e9, id: -2, piles: true };
  solids.push(group);
}
// The church on the hill: nave, tower and spire.
{
  const x = 30;
  const z = 166;
  const turn = -0.32;
  const pitch = 0.86;
  const y = ground(x, z) - 0.6;
  const church = { x, z, cos: Math.cos(turn), sin: Math.sin(turn), parts: [], low: y, high: y + 23, r: 22, w: 9.5, d: 17, wall: 5.4, base: y, floor: y, colour: white, pitch, id: solids.length };
  const nxr = Math.sin(pitch);
  const nyr = Math.cos(pitch);
  const at = nyr * (y + 5.4) + nxr * 4.75;
  add(church, [[-1, 0, 0, 4.75], [1, 0, 0, 4.75], [0, -1, 0, -y], [0, 0, -1, 0], [0, 0, 1, 17], [nxr, nyr, 0, at], [-nxr, nyr, 0, at]], "chalk");
  add(church, [[-1, 0, 0, 0.02], [1, 0, 0, 5.1], [0, 0, -1, 0.3], [0, 0, 1, 17.3], [nxr, nyr, 0, at + 0.22], [-nxr, -nyr, 0, -at]], "roof");
  add(church, [[1, 0, 0, 0.02], [-1, 0, 0, 5.1], [0, 0, -1, 0.3], [0, 0, 1, 17.3], [-nxr, nyr, 0, at + 0.22], [nxr, -nyr, 0, -at]], "roof");
  add(church, box(-1.9, 1.9, y, y + 13.5, -3.4, 0.4), "chalk");
  // The spire: four steep faces.
  const s = Math.sin(1.33);
  const c = Math.cos(1.33);
  const lean = (shift) => c * (y + 13.5) + s * 2.1 + s * shift;
  add(church, [[s, c, 0, lean(0)], [-s, c, 0, lean(0)], [0, c, s, lean(-1.5)], [0, c, -s, lean(1.5)], [0, -1, 0, -(y + 13.5)]], "spire");
  solids.push(church);
}
// Lamps along the stage.
const lamps = [-52, -30, -8.6, 14.2, 35.6, 58];

let hitT = 0;
let hitN = [0, 0, 0];
let hitPart = null;
let hitGroup = null;
let hitL = [0, 0, 0];
function clip(planes, ox, oy, oz, dx, dy, dz, limit) {
  let t0 = 0.001;
  let t1 = limit;
  let enter = null;
  for (let i = 0; i < planes.length; i++) {
    const p = planes[i];
    const dn = p[0] * dx + p[1] * dy + p[2] * dz;
    const dist = p[3] - (p[0] * ox + p[1] * oy + p[2] * oz);
    if (dn < -1e-9) {
      const t = dist / dn;
      if (t > t0) {
        t0 = t;
        enter = p;
      }
    } else if (dn > 1e-9) {
      const t = dist / dn;
      if (t < t1) t1 = t;
    } else if (dist < 0) return -1;
    if (t0 > t1) return -1;
  }
  hitN = enter;
  return enter ? t0 : -1;
}
/** Nearest solid along the ray, or nothing. */
function village(ox, oy, oz, dx, dy, dz, limit) {
  hitT = limit;
  hitPart = null;
  // Everything lies between these two planes.
  if (dz > 1e-6) {
    const a = (94 - oz) / dz;
    const b = (190 - oz) / dz;
    if (b < 0) return false;
    const ya = oy + dy * Math.max(0, a);
    const yb = oy + dy * b;
    if (Math.min(ya, yb) > 60 || Math.max(ya, yb) < -1) return false;
  }
  let n = null;
  for (let g = 0; g < solids.length; g++) {
    const s = solids[g];
    if (s.piles) {
      const t = (95 - oz) / dz;
      if (t > 0 && t < hitT) {
        const y = oy + dy * t;
        const x = ox + dx * t;
        if (y < 1.55 && y > -2) {
          const k = Math.round((x + 74) / 2.9);
          const px = -74 + k * 2.9;
          if (Math.abs(x - px) < 0.13) {
            hitT = t;
            n = [0, 0, -1];
            hitPart = { material: "pile" };
            hitGroup = s;
            hitL = [x - px, y, 0];
          }
        }
      }
      continue;
    }
    if (s.r < 1e8) {
      // Distance of the ray to the axis of the cabin, seen from above.
      const cx = s.x - ox;
      const cz = s.z + s.d / 2 - oz;
      const l2 = dx * dx + dz * dz;
      const t = (cx * dx + cz * dz) / l2;
      const ex = cx - t * dx;
      const ez = cz - t * dz;
      if (ex * ex + ez * ez > s.r * s.r) continue;
    }
    const px = ox - s.x;
    const pz = oz - s.z;
    const lx = px * s.cos + pz * s.sin;
    const lz = -px * s.sin + pz * s.cos;
    const ldx = dx * s.cos + dz * s.sin;
    const ldz = -dx * s.sin + dz * s.cos;
    for (const part of s.parts) {
      const t = clip(part.planes, lx, oy, lz, ldx, dy, ldz, hitT);
      if (t > 0 && t < hitT) {
        hitT = t;
        n = [hitN[0] * s.cos - hitN[2] * s.sin, hitN[1], hitN[0] * s.sin + hitN[2] * s.cos, hitN[0], hitN[2]];
        hitPart = part;
        hitGroup = s;
        hitL = [lx + ldx * t, oy + dy * t, lz + ldz * t];
      }
    }
  }
  if (!hitPart) return false;
  hitN = n;
  return true;
}
const glow = [2.9, 1.55, 0.55];
function shadeVillage(x, y, z) {
  const m = hitPart.material;
  const s = hitGroup;
  const n = hitN;
  const [lx, ly, lz] = hitL;
  let r;
  let g;
  let b;
  let er = 0;
  let eg = 0;
  let eb = 0;
  let ao = 1;
  if (m === "wall") {
    const front = n[4] < -0.5;
    const u = front ? lx : lz;
    [r, g, b] = s.colour;
    // Upright boards, weathered differently.
    const board = Math.floor(u / 0.21);
    const inBoard = u / 0.21 - board;
    const tone = 0.8 + 0.34 * table[((board * 37 + s.id * 91) & 255) + 256 * 7] + 0.16 * (noise(u * 9 + s.id * 7, ly * 0.8) - 0.5);
    const gap = inBoard < 0.13 ? 0.62 : 1;
    r *= tone * gap;
    g *= tone * gap;
    b *= tone * gap;
    // White corner boards and barge boards.
    const half = front ? s.w / 2 : 0;
    const eave = s.base + s.wall + (s.w / 2 - Math.abs(lx)) * Math.tan(s.pitch);
    const trim = s.colour === white ? [0.16, 0.2, 0.24] : [0.7, 0.71, 0.72];
    if (front && (Math.abs(lx) > half - 0.17 || eave - ly < 0.24)) [r, g, b] = trim;
    ao *= 0.42 + 0.58 * smooth(0, 1.1, eave - ly + 0.1);
    ao *= 0.6 + 0.4 * smooth(s.base, s.base + 1.3, ly);
    if (front) {
      // Two windows and a door below, one window in the gable.
      const openings = [
        [-s.w * 0.25, s.base + 1.0, 1.15, 1.25, s.lights[0], 1],
        [s.w * 0.25, s.base + 1.0, 1.15, 1.25, s.lights[1], 1],
        [0, s.base + s.wall - 0.1, 0.95, 1.05, s.lights[2], 1],
      ];
      if (s.door !== undefined) openings.push([s.door ? s.w * 0.02 : -s.w * 0.02, s.base, 0.92, 2.05, 0, 0]);
      for (const [cx, cy, ow, oh, on, window] of openings) {
        const du = Math.abs(lx - cx) - ow / 2;
        const dv0 = cy - ly;
        const dv1 = ly - (cy + oh);
        const edge = Math.max(du, dv0, dv1);
        if (edge > 0.15) continue;
        if (edge > 0) {
          [r, g, b] = trim;
          ao = Math.max(ao, 0.72);
        } else if (window) {
          const mu = Math.abs(lx - cx) < 0.035 || Math.abs(ly - (cy + oh * 0.55)) < 0.035;
          if (mu) {
            [r, g, b] = trim;
          } else if (on) {
            r = g = b = 0;
            const drop = 0.75 + 0.45 * noise(lx * 3 + s.id * 13, ly * 2.2) + (ly - cy) * 0.12;
            const curtain = Math.abs(lx - cx) > ow * 0.3 ? 0.72 : 1;
            er = glow[0] * drop * curtain;
            eg = glow[1] * drop * curtain * curtain;
            eb = glow[2] * drop * curtain * curtain;
          } else {
            r = 0.02;
            g = 0.03;
            b = 0.045;
            er = 0.13;
            eg = 0.17;
            eb = 0.25;
          }
        } else {
          const plank = Math.floor((lx - cx) / 0.18);
          const k = 0.8 + 0.3 * table[(plank + 40 + s.id * 11) & 255];
          r = 0.07 * k;
          g = 0.12 * k;
          b = 0.14 * k;
        }
      }
    }
  } else if (m === "roof") {
    // Slate rows with a little snow that did not slide off.
    const down = (s.w / 2 - Math.abs(lx)) / Math.cos(s.pitch);
    const row = Math.floor(down / 0.3);
    const tile = 0.75 + 0.4 * table[((row * 57 + Math.floor(lz / 0.4 + (row & 1) * 0.5) * 13 + s.id * 5) & 255) + 256 * 3];
    r = 0.085 * tile;
    g = 0.098 * tile;
    b = 0.12 * tile;
    const snow = n[1] > 0.3 ? smooth(0.47, 0.58, fbm(lx * 0.7 + s.id * 3, lz * 0.42 + s.id, 5) + 0.05 * smooth(0, 3, down)) : 0;
    r = mix(r, 0.66, snow);
    g = mix(g, 0.7, snow);
    b = mix(b, 0.78, snow);
    if (n[4] < -0.5) {
      r = g = b = 0.6;
      if (s.colour === white) r = g = b = 0.2;
    }
    if (n[1] < -0.2) ao *= 0.4;
  } else if (m === "chimney") {
    const brick = 0.7 + 0.5 * table[(Math.floor(ly / 0.12) * 17 + Math.floor((lx + lz) / 0.25)) & 255];
    r = 0.2 * brick;
    g = 0.13 * brick;
    b = 0.12 * brick;
  } else if (m === "chalk" || m === "spire") {
    if (m === "chalk") {
      const lap = ((ly / 0.24) % 1 + 1) % 1 < 0.14 ? 0.8 : 1;
      r = 0.72 * lap;
      g = 0.73 * lap;
      b = 0.74 * lap;
      const up = ly - s.floor;
      const tower = lz < 0.41 && Math.abs(lx) <= 1.91;
      if (tower && n[4] < -0.5) {
        const arch = (cx, cy, hw, hh) => Math.abs(lx - cx) < hw && up > cy && up < cy + hh + Math.sqrt(Math.max(0, hw * hw - (lx - cx) * (lx - cx)));
        if (arch(0, 9.6, 0.55, 1.5)) r = g = b = 0.05;
        else if (arch(0, 4.6, 0.42, 1.5)) {
          r = g = b = 0;
          er = 2.4;
          eg = 1.35;
          eb = 0.5;
        } else if (arch(0, 0, 0.75, 2.1)) {
          r = 0.1;
          g = 0.05;
          b = 0.04;
        }
      }
      if (!tower && Math.abs(n[3]) > 0.5) {
        const w = (((lz - 2.2) / 3.4) % 1 + 1) % 1;
        const dw = Math.abs(w - 0.5) * 3.4;
        if (dw < 0.42 && up > 2 && up < 4 + Math.sqrt(Math.max(0, 0.18 - dw * dw)) && lz > 1.4) {
          r = g = b = 0;
          er = 2.2;
          eg = 1.2;
          eb = 0.42;
        }
      }
    } else {
      r = 0.1;
      g = 0.12;
      b = 0.15;
    }
  } else if (m === "deck") {
    const plank = Math.floor(x / 0.24);
    const k = 0.7 + 0.5 * table[(plank * 29) & 255];
    r = 0.17 * k;
    g = 0.155 * k;
    b = 0.145 * k;
    if (n[1] < 0.5) {
      r *= 0.55;
      g *= 0.55;
      b *= 0.55;
    }
  } else {
    r = 0.07;
    g = 0.06;
    b = 0.055;
    ao *= 0.35 + 0.65 * smooth(1.6, -0.2, y);
  }
  // Blue light from the whole sky, a little from the water below.
  const up = 0.5 + 0.5 * n[1];
  const face = 0.72 + 0.28 * Math.max(0, -n[0] * 0.75 - n[2] * 0.5);
  let lr = (0.46 * up + 0.42) * face * ao;
  let lg = (0.52 * up + 0.42) * face * ao;
  let lb = (0.70 * up + 0.50) * face * ao;
  // Lamps.
  for (const lamp of lamps) {
    const ddx = lamp - x;
    const ddy = 4.1 - y;
    const ddz = 95.4 - z;
    const d2 = ddx * ddx + ddy * ddy + ddz * ddz + 0.4;
    if (d2 > 160) continue;
    const l = Math.sqrt(d2);
    const cos = Math.max(0, (n[0] * ddx + n[1] * ddy + n[2] * ddz) / l);
    const k = (9 * (0.25 + 0.75 * cos)) / d2;
    lr += 1.5 * k;
    lg += 0.86 * k;
    lb += 0.34 * k;
  }
  out[0] = r * lr * 1.25 + er;
  out[1] = g * lg * 1.25 + eg;
  out[2] = b * lb * 1.25 + eb;
}

// ---- mountains -------------------------------------------------------------------------------
function marchLand(ox, oy, oz, dx, dy, dz) {
  let t = dz > 0 ? Math.max(0, (92 - oz) / dz) : 0;
  let last = t;
  const end = 6900 / Math.max(0.15, dz);
  for (let i = 0; i < 1500 && t < end; i++) {
    const x = ox + dx * t;
    const y = oy + dy * t;
    const z = oz + dz * t;
    if (y > 1500 && dy > 0) return -1;
    const h = y - ground(x, z);
    if (h < 0.0009 * t) {
      // Halve the last step for a clean edge.
      let a = last;
      let b = t;
      for (let k = 0; k < 7; k++) {
        const m = (a + b) / 2;
        if (oy + dy * m - ground(ox + dx * m, oz + dz * m) < 0) b = m;
        else a = m;
      }
      return b;
    }
    last = t;
    t += Math.max(0.1 + t * 0.0005, h * (t < 640 ? 0.3 : 0.17));
  }
  return -1;
}
function sunOnLand(x, y, z) {
  // Peaks behind the camera keep the valley in shade.
  const ridge = 330 + 130 * (fbm(x * 0.0016 + 3, z * 0.0011 + 9, 3) - 0.45) * 2;
  let light = smooth(ridge - 60, ridge + 150, y);
  if (light <= 0) return 0;
  let t = 12;
  for (let i = 0; i < 46; i++) {
    const h = y + sun[1] * t - ground(x + sun[0] * t, clamp(z + sun[2] * t, 90, 6990));
    if (h < 0) return 0;
    light = Math.min(light, 0.25 + (20 * h) / t);
    t += Math.max(9, h * 0.6);
    if (y + sun[1] * t > 1150) break;
  }
  return clamp(light, 0, 1);
}
function shadeLand(x, y, z, t) {
  const e = Math.max(0.35, t * 0.0011);
  const oct = t < 700 ? 13 : 12;
  const h0 = height(x, z, oct);
  const hx = height(x + e, z, oct);
  const hz = height(x, z + e, oct);
  let ax = -(hx - h0) / e;
  let az = -(hz - h0) / e;
  const l = 1 / Math.sqrt(ax * ax + az * az + 1);
  ax *= l;
  az *= l;
  const ay = l;
  const g1 = fbm(x * 0.02, z * 0.02 + y * 0.015, 6);
  const fine = fbm(x * 0.21 + y * 0.12, z * 0.21 + y * 0.19, 5);
  const strata = 0.5 + 0.5 * Math.sin(y * 0.115 + 7 * g1 + 0.003 * x);
  let r = mix(0.075, 0.175, g1) * (0.72 + 0.6 * fine) * (0.88 + 0.2 * strata);
  let g = r * 0.985;
  let b = r * 1.06;
  // Heather and grass near the water.
  const green = smooth(150, 14, y + 50 * (g1 - 0.5)) * smooth(0.55, 0.84, ay);
  const patch = fbm(x * 0.05 + 40, z * 0.05, 5);
  r = mix(r, mix(0.085, 0.19, patch) * (0.55 + 0.9 * fine), green);
  g = mix(g, mix(0.095, 0.115, patch) * (0.55 + 0.9 * fine), green);
  b = mix(b, 0.05 * (0.55 + 0.9 * fine), green);
  // Snow where it can lie.
  const level = smooth(70, 420, y + 190 * (g1 - 0.5));
  const lie = smooth(0.62 - 0.17 * level, 0.80 - 0.15 * level, ay + 0.12 * (fine - 0.5) + 0.05 * (g1 - 0.5));
  const field = fbm(x * 0.055 + 9, z * 0.03 + 2, 9);
  const drift = smooth(0.535, 0.56, field + 0.05 * (fbm(x * 0.9, z * 0.5, 4) - 0.5)) * smooth(0.6, 0.85, ay) * smooth(5, 10, y);
  const near = smooth(700, 260, t);
  const stones = smooth(0.655, 0.69, fbm(x * 1.15 + 3, z * 0.7 + 8, 6)) * near * green;
  const tuft = 0.72 + 0.62 * fbm(x * 1.7 + 11, z * 0.8 + y * 0.9, 5) * near + 0.31 * (1 - near);
  r *= tuft;
  g *= tuft;
  b *= tuft;
  const chip = 0.55 + 0.95 * fbm(x * 3.1 + y * 2.2, z * 1.9 + y * 2.7, 4);
  r = mix(r, 0.15 * chip, stones);
  g = mix(g, 0.148 * chip, stones);
  b = mix(b, 0.142 * chip, stones);
  const snow = Math.max(lie * smooth(24, 110, y + 85 * (g1 - 0.5)) * 0.97, drift * 0.9);
  r = mix(r, 0.72, snow);
  g = mix(g, 0.76, snow);
  b = mix(b, 0.84, snow);
  const lit = sunOnLand(x, y, z) * Math.max(0, ax * sun[0] + ay * sun[1] + az * sun[2]);
  const up = 0.5 + 0.5 * ay;
  const back = Math.max(0, -az * 0.55 - ax * 0.35) * 0.22;
  const hollow = 0.62 + 0.5 * smooth(0.25, 0.62, g1);
  out[0] = r * (sunColour[0] * lit + (0.30 * up + 0.10 + back) * hollow);
  out[1] = g * (sunColour[1] * lit + (0.39 * up + 0.12 + back) * hollow);
  out[2] = b * (sunColour[2] * lit + (0.60 * up + 0.17 + back) * hollow);
}
function haze(t, oy, dy, x) {
  const s = 1 - Math.exp(-t * 0.000098);
  const a = 0.0026 * smooth(60, 520, t);
  const k = 0.021;
  const low = Math.abs(dy) < 1e-5 ? a * Math.exp(-oy * k) * t : ((a / k) * Math.exp(-oy * k) * (1 - Math.exp(-t * dy * k))) / dy;
  const m = 1 - Math.exp(-Math.max(0, low));
  out[0] = out[0] * (1 - s) + s * 0.52;
  out[1] = out[1] * (1 - s) + s * 0.55;
  out[2] = out[2] * (1 - s) + s * 0.68;
  out[0] = out[0] * (1 - m) + m * 0.50;
  out[1] = out[1] * (1 - m) + m * 0.55;
  out[2] = out[2] * (1 - m) + m * 0.68;
}

// ---- a rowing boat ---------------------------------------------------------------------------
const boat = { x: -9.2, z: 36, turn: 0.34, len: 2.35, beam: 0.78, deep: 0.62, high: 0.43 };
function rowingBoat(ox, oy, oz, dx, dy, dz) {
  const c = Math.cos(boat.turn);
  const s = Math.sin(boat.turn);
  const px = ox - boat.x;
  const pz = oz - boat.z;
  const lx = px * c + pz * s;
  const lz = -px * s + pz * c;
  const ly = oy;
  const ldx = dx * c + dz * s;
  const ldz = -dx * s + dz * c;
  // The hull is the lower half of a long egg. Its rim rises at both ends.
  const A = (ldx / boat.len) ** 2 + (dy / boat.deep) ** 2 + (ldz / boat.beam) ** 2;
  const cy = ly - boat.high;
  const B = (lx * ldx) / boat.len ** 2 + (cy * dy) / boat.deep ** 2 + (lz * ldz) / boat.beam ** 2;
  const C = (lx / boat.len) ** 2 + (cy / boat.deep) ** 2 + (lz / boat.beam) ** 2 - 1;
  const D = B * B - A * C;
  if (D < 0) return -1;
  const q = Math.sqrt(D);
  for (const t of [(-B - q) / A, (-B + q) / A]) {
    if (t < 0) continue;
    const x = lx + ldx * t;
    const y = ly + dy * t;
    const z = lz + ldz * t;
    const rim = boat.high + 0.3 * (x / boat.len) ** 2;
    if (y > rim || y < -0.3) continue;
    const inside = t > (-B - q) / A + 1e-6;
    const m = [x / boat.len ** 2, (y - boat.high) / boat.deep ** 2, z / boat.beam ** 2];
    const l = Math.hypot(...m) * (inside ? -1 : 1);
    const nxl = m[0] / l;
    const nyl = m[1] / l;
    const nzl = m[2] / l;
    const wx = nxl * c - nzl * s;
    const wz = nxl * s + nzl * c;
    const stripe = rim - y < 0.09;
    const plank = Math.floor((y - 0.05) / 0.12);
    const lap = (y - 0.05) / 0.12 - plank < 0.14 ? 0.6 : 1;
    let col = inside ? [0.26, 0.15, 0.08] : stripe ? [0.55, 0.06, 0.045] : [0.72 * lap, 0.73 * lap, 0.74 * lap];
    if (stripe && inside) col = [0.36, 0.2, 0.1];
    const up = 0.5 + 0.5 * nyl;
    const face = 0.62 + 0.5 * Math.max(0, -wx * 0.75 - wz * 0.45);
    const shade = inside ? 0.62 : 1;
    out[0] = col[0] * (0.5 * up + 0.42) * face * shade * 1.2;
    out[1] = col[1] * (0.56 * up + 0.42) * face * shade * 1.2;
    out[2] = col[2] * (0.72 * up + 0.5) * face * shade * 1.2;
    return t;
  }
  return -1;
}

// ---- one ray ---------------------------------------------------------------------------------
function trace(ox, oy, oz, dx, dy, dz, clouds) {
  const b = rowingBoat(ox, oy, oz, dx, dy, dz);
  if (b > 0) return b;
  const land = marchLand(ox, oy, oz, dx, dy, dz);
  if (village(ox, oy, oz, dx, dy, dz, land > 0 ? land : 1e9)) {
    const t = hitT;
    shadeVillage(ox + dx * t, oy + dy * t, oz + dz * t);
    return t;
  }
  if (land > 0) {
    shadeLand(ox + dx * land, oy + dy * land, oz + dz * land, land);
    haze(land, oy, dy, ox + dx * land);
    return land;
  }
  sky(dx, dy, dz, clouds);
  haze(9000, oy, Math.max(0.0005, dy), 0);
  return -1;
}
const eye = [0, 3.3, 0];
const focal = W / 2 / Math.tan((59 / 2) * (Math.PI / 180));
const horizon = 0.565 * H;
const image = new Float32Array(W * H * 3);
const started = Date.now();
const part = (process.env.REGION ?? `0,0,${W},${H}`).split(",").map(Number);
for (let j = part[1]; j < part[3]; j++) {
  for (let i = part[0]; i < part[2]; i++) {
    let r = 0;
    let g = 0;
    let bb = 0;
    for (let s = 0; s < SPP; s++) {
      const u = i + (SPP > 1 ? ((s % 2) + rnd()) / 2 : 0.5);
      const v = j + (SPP > 1 ? ((s >> 1) % 2 + rnd()) / 2 : 0.5);
      let dx = (u - W / 2) / focal;
      let dy = (horizon - v) / focal;
      let dz = 1;
      const l = 1 / Math.sqrt(dx * dx + dy * dy + 1);
      dx *= l;
      dy *= l;
      dz *= l;
      let water = -1;
      if (dy < -1e-5) water = -eye[1] / dy;
      if (water > 0) {
        const wx = dx * water;
        const wz = dz * water;
        const boatT = rowingBoat(eye[0], eye[1], eye[2], dx, dy, dz);
        if (boatT > 0 && boatT < water) {
          r += out[0];
          g += out[1];
          bb += out[2];
          continue;
        }
        if (wz > 93.5 && village(eye[0], eye[1], eye[2], dx, dy, dz, water)) {
          const t = hitT;
          shadeVillage(eye[0] + dx * t, eye[1] + dy * t, eye[2] + dz * t);
          r += out[0];
          g += out[1];
          bb += out[2];
          continue;
        }
        if (wz > 118 || ground(wx, wz) > 0.02) {
          trace(eye[0], eye[1], eye[2], dx, dy, dz, 5);
          r += out[0];
          g += out[1];
          bb += out[2];
          continue;
        }
        // Ripples: long swells, short ones, and patches of wind.
        const wind = smooth(0.35, 0.72, fbm(wx * 0.03 + 5, wz * 0.055 + 2, 4));
        const calm = mix(0.3, 1, wind) * (0.45 + 0.55 * smooth(110, 14, wz));
        noise(wx * 0.35 + 3, wz * 0.8);
        let sx = nx * 0.010;
        let sz = ny * 0.026;
        noise(wx * 1.3 + 9, wz * 2.9 + 4);
        sx += nx * 0.011;
        sz += ny * 0.028;
        noise(wx * 3.7 + 1, wz * 8.3 + 8);
        sx += nx * 0.010;
        sz += ny * 0.024;
        noise(wx * 9.1 + 6, wz * 19 + 3);
        sx += nx * 0.006;
        sz += ny * 0.014;
        sx *= calm;
        sz *= calm;
        const nl = 1 / Math.sqrt(sx * sx + sz * sz + 1);
        const mx = -sx * nl;
        const mz = -sz * nl;
        const my = nl;
        const dn = dx * mx + dy * my + dz * mz;
        const rx = dx - 2 * dn * mx;
        const ry = Math.max(0.0008, Math.abs(dy - 2 * dn * my));
        const rz = dz - 2 * dn * mz;
        const cos = Math.max(0, -dn);
        const f = 0.03 + 0.97 * Math.pow(1 - cos, 5);
        trace(wx, 0.001, wz, rx, ry, rz, 4);
        const k = f * 0.94;
        r += out[0] * k + (1 - k) * 0.018;
        g += out[1] * k + (1 - k) * 0.046;
        bb += out[2] * k + (1 - k) * 0.062;
        continue;
      }
      trace(eye[0], eye[1], eye[2], dx, dy, dz, 7);
      r += out[0];
      g += out[1];
      bb += out[2];
    }
    const k = (j * W + i) * 3;
    image[k] = r / SPP;
    image[k + 1] = g / SPP;
    image[k + 2] = bb / SPP;
  }
}
// Lamp heads, drawn where they stand and again in the water.
const paint = (x, y, z, size, power) => {
  const px = W / 2 + (x / z) * focal;
  const py = horizon - ((y - eye[1]) / z) * focal;
  const rad = (size / z) * focal;
  const reach = Math.ceil(rad * 3 + 1);
  for (let j = Math.floor(py - reach); j <= py + reach; j++) {
    for (let i = Math.floor(px - reach); i <= px + reach; i++) {
      if (i < 0 || j < 0 || i >= W || j >= H) continue;
      const d = Math.hypot(i + 0.5 - px, j + 0.5 - py) / rad;
      const k = power * Math.exp(-d * d * 1.6);
      const at = (j * W + i) * 3;
      image[at] += 3.4 * k;
      image[at + 1] += 2.2 * k;
      image[at + 2] += 1.0 * k;
    }
  }
};
for (const lamp of lamps) paint(lamp, 4.1, 95.4, 0.16, 1.6);

console.log(`${W}x${H}, ${SPP} spp, ${((Date.now() - started) / 1000).toFixed(1)} s`);

// ---- the camera ------------------------------------------------------------------------------
// Light spills around bright windows.
function blur(src, radius) {
  const tmp = new Float32Array(src.length);
  const dst = new Float32Array(src.length);
  const weights = [];
  let total = 0;
  for (let i = -radius * 2; i <= radius * 2; i++) {
    const w = Math.exp(-(i * i) / (radius * radius));
    weights.push(w);
    total += w;
  }
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++)
      for (let c = 0; c < 3; c++) {
        let sum = 0;
        for (let k = 0; k < weights.length; k++) sum += weights[k] * src[(j * W + clamp(i + k - radius * 2, 0, W - 1)) * 3 + c];
        tmp[(j * W + i) * 3 + c] = sum / total;
      }
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++)
      for (let c = 0; c < 3; c++) {
        let sum = 0;
        for (let k = 0; k < weights.length; k++) sum += weights[k] * tmp[(clamp(j + k - radius * 2, 0, H - 1) * W + i) * 3 + c];
        dst[(j * W + i) * 3 + c] = sum / total;
      }
  return dst;
}
const bright = new Float32Array(image.length);
for (let i = 0; i < image.length; i += 3) {
  const l = Math.max(0, Math.max(image[i], image[i + 1], image[i + 2]) - 1.25);
  const s = l / (l + 1);
  bright[i] = image[i] * s;
  bright[i + 1] = image[i + 1] * s;
  bright[i + 2] = image[i + 2] * s;
}
const spill = blur(bright, Math.max(2, Math.round(W / 220)));
const wide = blur(bright, Math.max(3, Math.round(W / 70)));
const film = (x) => {
  const v = Math.max(0, x * 1.02);
  return (v * (2.51 * v + 0.03)) / (v * (2.43 * v + 0.59) + 0.14);
};
const bytes = Buffer.alloc(W * H * 3);
seed = 77;
for (let j = 0; j < H; j++) {
  for (let i = 0; i < W; i++) {
    const k = (j * W + i) * 3;
    const ex = (i / W - 0.5) * 2;
    const ey = (j / H - 0.5) * 2;
    const vignette = 1 - 0.2 * Math.pow(ex * ex * 0.75 + ey * ey * 0.6, 1.4);
    const grain = (rnd() + rnd() + rnd() - 1.5) * 0.017;
    for (let c = 0; c < 3; c++) {
      const v = film((image[k + c] + spill[k + c] * 0.55 + wide[k + c] * 0.32) * vignette);
      const coded = v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
      const own = (rnd() - 0.5) * 0.012;
      bytes[k + c] = clamp(Math.round((coded + (grain + own) * (1.15 - 0.6 * coded)) * 255), 0, 255);
    }
  }
}
writeFileSync(OUT, bytes);
console.log("done", ((Date.now() - started) / 1000).toFixed(1), "s");
