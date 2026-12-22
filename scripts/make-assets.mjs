// Draws the bundled sample images. All artwork is made here, so it may be passed on with the app.
//
//   node scripts/draw-photo.mjs 2400 4 fjord.raw    only when the photo itself should change
//   node scripts/make-assets.mjs [fjord.raw]
//
// Uses sharp, which is installed alongside Next.js.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { exifSegment, makeExif, withSegments } from "./exif.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const samples = path.join(root, "public", "samples");
await mkdir(samples, { recursive: true });
const wrote = (file, size) => console.log("wrote", path.relative(root, file), size);

/** Small seeded generator, so every run draws the same pictures. */
function random(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 1. The photo, with everything a camera writes into the file (JPEG) ------------------------
if (process.argv[2]) {
  const raw = await readFile(process.argv[2]);
  const photo = () => sharp(raw, { raw: { width: 2400, height: 1600, channels: 3 } });
  const preview = await photo().resize(240).jpeg({ quality: 70 }).toBuffer();
  const jpeg = await photo().jpeg({ quality: 96, chromaSubsampling: "4:4:4" }).toBuffer();
  // Everything here is made up. The place is open water in the Vestfjord.
  const exif = makeExif({
    caption: "Ours is the yellow one",
    make: "Pinhole & Sons",
    model: "Model Nine",
    software: "Darkroom 4.2",
    taken: "2026:03:07 17:42:10",
    author: "Olive Aperture",
    orientation: 1,
    exposure: [1, 60],
    aperture: 2.8,
    iso: 800,
    focalLength: 35,
    lens: "35 mm f/2",
    serial: "PS9-004417",
    place: { latitude: 67.90214, longitude: 14.00387, altitude: 3 },
    preview,
  });
  const file = path.join(samples, "fjord-cabins.jpg");
  const full = withSegments(jpeg, exifSegment(exif));
  await writeFile(file, full);
  wrote(file, full.length);
  // Shown until the photo itself has arrived.
  const small = path.join(samples, "fjord-cabins-small.webp");
  wrote(small, (await photo().resize(1200).webp({ quality: 72 }).toFile(small)).size);
}

// 2. A tide table on a transparent ground (PNG) ---------------------------------------------
{
  const W = 1600;
  const H = 1100;
  const font = "font-family=\"Segoe UI, Helvetica Neue, Arial, sans-serif\"";
  // Moon and sun each pull their own tide; together they make the uneven curve.
  const level = (hour) => 1.62 + 1.06 * Math.cos(((hour - 5.3) / 12.4206) * 2 * Math.PI) + 0.34 * Math.cos(((hour - 6.1) / 12) * 2 * Math.PI) + 0.09 * Math.cos(((hour - 2) / 23.93) * 2 * Math.PI);
  const clock = (hour) => {
    const minutes = Math.round((((hour % 24) + 24) % 24) * 60) % 1440;
    return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
  };
  const turns = [];
  for (let hour = -1; hour < 24 * 7; hour += 0.05) {
    const [a, b, c] = [level(hour - 0.05), level(hour), level(hour + 0.05)];
    if ((b > a && b >= c) || (b < a && b <= c)) turns.push({ hour, high: b > a, height: b });
  }
  const box = { x: 110, y: 300, w: 1380, h: 330 };
  const px = (hour) => box.x + (hour / 24) * box.w;
  const py = (height) => box.y + box.h - ((height + 0.2) / 3.8) * box.h;
  const curve = Array.from({ length: 241 }, (_, i) => `${px(i / 10).toFixed(1)} ${py(level(i / 10)).toFixed(1)}`).join(" L");
  const today = turns.filter(({ hour }) => hour >= 0 && hour < 24);
  const hours = Array.from({ length: 9 }, (_, i) => i * 3)
    .map((hour) => `<path d="M${px(hour)} ${box.y}V${box.y + box.h}" stroke="#d5dee6" stroke-width="2"/><text x="${px(hour)}" y="${box.y + box.h + 40}" text-anchor="middle" font-size="24" fill="#51606e">${String(hour).padStart(2, "0")}</text>`)
    .join("");
  const marks = today
    .map(({ hour, high, height }) => {
      const y = py(height);
      return `<circle cx="${px(hour).toFixed(1)}" cy="${y.toFixed(1)}" r="9" fill="#fff" stroke="#15324b" stroke-width="5"/><text x="${px(hour).toFixed(1)}" y="${(high ? y - 48 : y - 58).toFixed(1)}" text-anchor="middle" font-size="28" font-weight="700" fill="#15324b">${clock(hour)}</text><text x="${px(hour).toFixed(1)}" y="${(high ? y - 20 : y - 28).toFixed(1)}" text-anchor="middle" font-size="24" fill="#15324b">${height.toFixed(1)} m</text>`;
    })
    .join("");
  const days = ["Sunday 8", "Monday 9", "Tuesday 10", "Wednesday 11", "Thursday 12"];
  const table = days
    .map((day, index) => {
      const y = 794 + index * 46;
      const list = turns.filter(({ hour }) => hour >= (index + 1) * 24 && hour < (index + 2) * 24);
      const cells = list
        .slice(0, 4)
        .map(({ hour, high, height }, i) => `<text x="${470 + i * 262}" y="${y}" font-size="26" fill="${high ? "#15324b" : "#51606e"}" font-weight="${high ? 700 : 400}">${clock(hour)}</text><text x="${560 + i * 262}" y="${y}" font-size="26" fill="#51606e">${height.toFixed(1)} m</text>`)
        .join("");
      return `${index % 2 ? "" : `<path d="M80 ${y - 34}h1440v48H80z" fill="#eaf0f5"/>`}<text x="110" y="${y}" font-size="26" fill="#15324b">${day} March</text>${cells}`;
    })
    .join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs><clipPath id="sheet"><rect x="40" y="40" width="1520" height="1020" rx="36"/></clipPath></defs>
  <g clip-path="url(#sheet)" ${font}>
    <path d="M0 0h${W}v${H}H0z" fill="#f8fafc"/>
    <path d="M0 0h${W}v196H0z" fill="#15324b"/>
    <text x="110" y="146" font-size="60" font-weight="700" fill="#fff">Tides at Kabelsund</text>
    <text x="1490" y="142" text-anchor="end" font-size="32" fill="#c7d8e6">Saturday 7 March 2026</text>
    ${hours}
    <path d="M${curve} L${px(24)} ${box.y + box.h} L${box.x} ${box.y + box.h}Z" fill="#3b7fb0"/>
    <path d="M${curve}" fill="none" stroke="#15324b" stroke-width="6"/>
    <path d="M${px(14.3)} ${box.y - 40}V${box.y + box.h}" stroke="#d2331f" stroke-width="5"/>
    <path d="M${px(14.3) - 62} ${box.y - 76}h124v44h-124z" fill="#d2331f"/><text x="${px(14.3)}" y="${box.y - 45}" text-anchor="middle" font-size="26" font-weight="700" fill="#fff">Now</text>
    ${marks}
    <text x="110" y="738" font-size="30" font-weight="700" fill="#15324b">The next five days</text>
    ${table}
    <path d="M0 1006h${W}v${H - 1006}H0z" fill="#f4c13d"/>
    <text x="110" y="1043" font-size="25" fill="#3a2b00">Boats at the inner pier fall dry below 0.4 m. Yes, yours too.</text>
  </g>
</svg>`;
  const file = path.join(samples, "tide-table.png");
  wrote(file, (await sharp(Buffer.from(svg)).png({ compressionLevel: 6 }).toFile(file)).size);
}

// 3. A shoal, in which one fish has other plans (SVG) ----------------------------------------
{
  const rand = random(12);
  const S = 1200;
  const colours = ["#d2331f", "#f8fafc", "#f4c13d", "#7fb0d3", "#d2331f", "#f8fafc"];
  const n = (value) => String(Math.round(value * 10) / 10);
  const fish = (x, y, size, colour, turn, back) => {
    const l = size;
    const h = size * 0.3;
    const stripes = Array.from({ length: 4 }, (_, i) => `M${n(-l * 0.16 + i * l * 0.12)} ${n(-h * (0.86 - i * 0.12))}Q${n(-l * 0.1 + i * l * 0.12)} 0 ${n(-l * 0.16 + i * l * 0.12)} ${n(h * (0.86 - i * 0.12))}`).join("");
    const scales = Array.from({ length: 5 }, (_, i) => `M${n(l * 0.02 + i * l * 0.07)} ${n(-h * 0.36)}q${n(l * 0.035)} ${n(h * 0.2)} 0 ${n(h * 0.4)}m0 ${n(-h * 0.02)}q${n(l * 0.035)} ${n(h * 0.2)} 0 ${n(h * 0.4)}`).join("");
    return `<g transform="translate(${n(x)} ${n(y)}) rotate(${n(turn)})${back ? " scale(-1 1)" : ""}">
<path fill="${colour}" d="M${n(-l * 0.5)} 0C${n(-l * 0.34)} ${n(-h * 1.15)} ${n(l * 0.12)} ${n(-h * 1.2)} ${n(l * 0.36)} ${n(-h * 0.12)}L${n(l * 0.54)} ${n(-h * 0.9)}Q${n(l * 0.47)} 0 ${n(l * 0.54)} ${n(h * 0.9)}L${n(l * 0.36)} ${n(h * 0.12)}C${n(l * 0.12)} ${n(h * 1.2)} ${n(-l * 0.34)} ${n(h * 1.15)} ${n(-l * 0.5)} 0Z"/>
<path fill="none" stroke="#15324b" stroke-width="${n(size * 0.035)}" stroke-linecap="round" d="${stripes}${scales}"/>
<circle cx="${n(-l * 0.33)}" cy="${n(-h * 0.24)}" r="${n(size * 0.045)}" fill="#15324b"/>
</g>`;
  };
  let shoal = "";
  const rows = 13;
  const columns = 9;
  for (let row = 0; row < rows; row += 1) {
    for (let column = -1; column <= columns; column += 1) {
      const wave = Math.sin(row * 0.75 + column * 0.5);
      const x = ((column + (row % 2 ? 0.5 : 0) + 0.25) / columns) * S;
      const y = ((row + 0.5) / rows) * S + wave * 9;
      const size = 104 + 13 * Math.sin(column * 0.8 - row * 0.5) + rand() * 6;
      const other = row === 7 && column === 5;
      shoal += `${fish(x, y, size, other ? "#f4c13d" : colours[Math.floor(rand() * (colours.length - 2)) + (rand() > 0.6 ? 2 : 0)], other ? 0 : wave * 9 + rand() * 4 - 2, other)}\n`;
    }
  }
  // Drawn on a 1200 unit grid but sized 600 × 600, like most illustrations exported for the web.
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${S / 2}" height="${S / 2}" viewBox="0 0 ${S} ${S}">
<title>Shoal</title>
<path fill="#1f4a6b" d="M0 0h${S}v${S}H0z"/>
${shoal}</svg>
`;
  const file = path.join(samples, "shoal-poster.svg");
  await writeFile(file, svg);
  wrote(file, svg.length);
}
