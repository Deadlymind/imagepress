// Generates the bundled sample images and the Open Graph image.
// Run with: node scripts/make-assets.mjs
// Uses sharp, which is installed alongside Next.js. All artwork is drawn here, so the
// samples are free to redistribute.
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const samples = path.join(root, "public", "samples");
await mkdir(samples, { recursive: true });

/** Small seeded generator so every run produces the same files. */
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 1. A photo-like harbour scene with film grain (JPEG) ------------------------------------
{
  const rand = rng(7);
  const W = 2400;
  const H = 1600;
  const horizon = 930;
  let stars = "";
  for (let i = 0; i < 160; i++) {
    stars += `<circle cx="${(rand() * W).toFixed(0)}" cy="${(rand() * 520).toFixed(0)}" r="${(0.6 + rand() * 1.6).toFixed(1)}" fill="#fff" opacity="${(0.15 + rand() * 0.6).toFixed(2)}"/>`;
  }
  let clouds = "";
  for (let i = 0; i < 26; i++) {
    const cx = rand() * W;
    const cy = 260 + rand() * 520;
    clouds += `<ellipse cx="${cx.toFixed(0)}" cy="${cy.toFixed(0)}" rx="${(160 + rand() * 380).toFixed(0)}" ry="${(14 + rand() * 38).toFixed(0)}" fill="${rand() > 0.5 ? "#ffd9b0" : "#f08a7b"}" opacity="${(0.12 + rand() * 0.25).toFixed(2)}"/>`;
  }
  const ridge = (base, amp, step, seed) => {
    const r = rng(seed);
    let d = `M0 ${horizon} L0 ${base}`;
    for (let x = 0; x <= W; x += step) d += ` L${x} ${(base - r() * amp).toFixed(0)}`;
    return `${d} L${W} ${horizon} Z`;
  };
  let ripples = "";
  for (let i = 0; i < 420; i++) {
    const y = horizon + 6 + Math.pow(rand(), 1.6) * (H - horizon - 10);
    const depth = (y - horizon) / (H - horizon);
    const w = 20 + rand() * 180 * (0.3 + depth);
    const x = rand() * W;
    const nearSun = Math.max(0, 1 - Math.abs(x - 1560) / (160 + depth * 520));
    ripples += `<rect x="${x.toFixed(0)}" y="${y.toFixed(0)}" width="${w.toFixed(0)}" height="${(1.5 + depth * 5).toFixed(1)}" rx="2" fill="${nearSun > 0.25 ? "#ffd27a" : "#a9c1e8"}" opacity="${(0.08 + nearSun * 0.55 + rand() * 0.12).toFixed(2)}"/>`;
  }
  let boats = "";
  for (const [bx, by, s] of [
    [520, 1010, 1],
    [1010, 975, 0.6],
    [1960, 1060, 1.35],
    [2240, 990, 0.7],
  ]) {
    boats += `<g transform="translate(${bx} ${by}) scale(${s})" fill="#141a2c"><path d="M-70 0h140l-22 26h-96z"/><rect x="-3" y="-120" width="6" height="120"/><path d="M6 -112 L62 -12 H6z" opacity=".9"/><path d="M-6 -96 L-48 -12 H-6z" opacity=".8"/></g>`;
  }
  let lights = "";
  for (let i = 0; i < 70; i++) {
    const x = rand() * W;
    lights += `<circle cx="${x.toFixed(0)}" cy="${(horizon - 6 - rand() * 60).toFixed(0)}" r="${(1.5 + rand() * 2.5).toFixed(1)}" fill="#ffd89a" opacity="${(0.5 + rand() * 0.5).toFixed(2)}"/>`;
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#141b3c"/><stop offset=".45" stop-color="#5a3f78"/><stop offset=".75" stop-color="#e0736a"/><stop offset="1" stop-color="#ffc27a"/></linearGradient>
    <linearGradient id="sea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c9795f"/><stop offset=".18" stop-color="#5b4a78"/><stop offset="1" stop-color="#0d1430"/></linearGradient>
    <radialGradient id="glow" cx=".65" cy=".58" r=".5"><stop offset="0" stop-color="#fff1c4" stop-opacity=".95"/><stop offset=".25" stop-color="#ffb55e" stop-opacity=".55"/><stop offset="1" stop-color="#ff8a5e" stop-opacity="0"/></radialGradient>
    <filter id="grain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="3" seed="4"/><feColorMatrix values="0 0 0 0 0.5  0 0 0 0 0.5  0 0 0 0 0.5  0.9 0 0 0 -0.28"/></filter>
    <filter id="soft"><feGaussianBlur stdDeviation="14"/></filter>
    <filter id="haze"><feGaussianBlur stdDeviation="3"/></filter>
  </defs>
  <rect width="${W}" height="${horizon}" fill="url(#sky)"/>
  ${stars}
  <rect width="${W}" height="${horizon}" fill="url(#glow)"/>
  <g filter="url(#soft)">${clouds}</g>
  <circle cx="1560" cy="${horizon - 70}" r="92" fill="#fff3cf"/>
  <path d="${ridge(horizon - 150, 190, 60, 11)}" fill="#3d3566" opacity=".75" filter="url(#haze)"/>
  <path d="${ridge(horizon - 70, 130, 40, 23)}" fill="#272649"/>
  <path d="${ridge(horizon - 22, 60, 26, 31)}" fill="#15182f"/>
  ${lights}
  <rect y="${horizon}" width="${W}" height="${H - horizon}" fill="url(#sea)"/>
  ${ripples}
  ${boats}
  <rect width="${W}" height="${H}" filter="url(#grain)" opacity=".55"/>
</svg>`;
  const out = path.join(samples, "harbour-dusk.jpg");
  await sharp(Buffer.from(svg)).jpeg({ quality: 93, chromaSubsampling: "4:4:4" }).toFile(out);
  console.log("wrote", path.relative(root, out));
}

// 2. An app window on a transparent background (PNG) ---------------------------------------
{
  const rand = rng(21);
  const W = 1600;
  const H = 1100;
  let bars = "";
  for (let i = 0; i < 12; i++) {
    const h = 60 + rand() * 250;
    bars += `<rect x="${(560 + i * 76).toFixed(0)}" y="${(760 - h).toFixed(0)}" width="48" height="${h.toFixed(0)}" rx="8" fill="url(#bar)" opacity="${(0.55 + rand() * 0.45).toFixed(2)}"/>`;
  }
  let rows = "";
  for (let i = 0; i < 7; i++) {
    rows += `<rect x="150" y="${330 + i * 62}" width="${(150 + rand() * 130).toFixed(0)}" height="14" rx="7" fill="#cdd3e1"/><circle cx="118" cy="${337 + i * 62}" r="11" fill="${i === 1 ? "#e11d48" : "#dfe3ee"}"/>`;
  }
  let cards = "";
  for (let i = 0; i < 3; i++) {
    cards += `<g transform="translate(${540 + i * 318} 210)"><rect width="290" height="150" rx="18" fill="#fff" stroke="#e6e9f2"/><rect x="24" y="26" width="90" height="12" rx="6" fill="#c3c9d9"/><rect x="24" y="62" width="${(120 + rand() * 90).toFixed(0)}" height="30" rx="8" fill="#1d2233"/><rect x="24" y="112" width="60" height="12" rx="6" fill="${i === 0 ? "#10b981" : i === 1 ? "#e11d48" : "#f59e0b"}"/></g>`;
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>
    <linearGradient id="bar" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fb7185"/><stop offset="1" stop-color="#e11d48"/></linearGradient>
    <linearGradient id="win" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#f4f6fb"/></linearGradient>
    <linearGradient id="line" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#6366f1"/><stop offset="1" stop-color="#22d3ee"/></linearGradient>
    <filter id="shadow" x="-10%" y="-10%" width="120%" height="130%"><feGaussianBlur in="SourceAlpha" stdDeviation="34"/><feOffset dy="30"/><feComponentTransfer><feFuncA type="linear" slope=".33"/></feComponentTransfer><feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge></filter>
  </defs>
  <g filter="url(#shadow)">
    <rect x="70" y="60" width="1460" height="930" rx="30" fill="url(#win)"/>
    <path d="M70 90a30 30 0 0 1 30-30h1400a30 30 0 0 1 30 30v54H70z" fill="#eceff6"/>
    <circle cx="112" cy="102" r="10" fill="#ff5f57"/><circle cx="146" cy="102" r="10" fill="#febc2e"/><circle cx="180" cy="102" r="10" fill="#28c840"/>
    <rect x="560" y="84" width="480" height="36" rx="18" fill="#fff" stroke="#dfe3ee"/>
    <rect x="70" y="144" width="400" height="846" fill="#f3f5fa"/>
    <path d="M70 960V144h400v846H100a30 30 0 0 1-30-30z" fill="#f3f5fa"/>
    <rect x="100" y="190" width="200" height="22" rx="11" fill="#1d2233"/>
    <rect x="100" y="250" width="120" height="12" rx="6" fill="#aab1c4"/>
    ${rows}
    ${cards}
    <rect x="540" y="400" width="926" height="400" rx="18" fill="#fff" stroke="#e6e9f2"/>
    ${bars}
    <path d="M572 640 C 700 520, 780 700, 900 560 S 1120 470, 1230 540 S 1380 430, 1440 470" fill="none" stroke="url(#line)" stroke-width="7" stroke-linecap="round"/>
    <rect x="540" y="830" width="450" height="120" rx="18" fill="#fff" stroke="#e6e9f2"/>
    <rect x="1016" y="830" width="450" height="120" rx="18" fill="#1d2233"/>
    <rect x="570" y="862" width="200" height="14" rx="7" fill="#c3c9d9"/><rect x="570" y="896" width="320" height="14" rx="7" fill="#e3e7f0"/>
    <rect x="1046" y="862" width="160" height="14" rx="7" fill="#5b6378"/><rect x="1046" y="896" width="280" height="22" rx="11" fill="#fb7185"/>
  </g>
</svg>`;
  const out = path.join(samples, "app-window.png");
  await sharp(Buffer.from(svg)).png({ compressionLevel: 6 }).toFile(out);
  console.log("wrote", path.relative(root, out));
}

// 3. A generative vector poster (SVG) -----------------------------------------------------
{
  const rand = rng(99);
  const S = 1200;
  const N = 44;
  const cell = S / N;
  const palette = ["#e11d48", "#fb7185", "#fda4af", "#1d2233", "#f59e0b", "#0ea5e9"];
  let dots = "";
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const cx = (x + 0.5) * cell;
      const cy = (y + 0.5) * cell;
      const wave = Math.sin(x / 5.2) * Math.cos(y / 4.1) + Math.sin((x + y) / 7.3);
      const r = Math.max(1.2, (0.5 + 0.5 * Math.sin(wave * 2.2 + rand() * 0.4)) * cell * 0.48);
      const c = palette[Math.min(palette.length - 1, Math.floor(((wave + 2) / 4) * palette.length + rand() * 0.9))];
      dots += `<circle cx="${cx.toFixed(2)}" cy="${cy.toFixed(2)}" r="${r.toFixed(2)}" fill="${c}"/>\n`;
    }
  }
  // Drawn on a 1200 unit grid but sized 600 × 600, like most icons and illustrations exported for the web.
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${S / 2}" height="${S / 2}" viewBox="0 0 ${S} ${S}">
<title>Halftone poster</title>
<rect width="${S}" height="${S}" fill="#fff7f5"/>
${dots}</svg>
`;
  const out = path.join(samples, "halftone-poster.svg");
  await writeFile(out, svg);
  console.log("wrote", path.relative(root, out));
}

// 4. Open Graph image ---------------------------------------------------------------------
{
  const rows = [
    { name: "team-photo-min.webp", pct: 91, w: 9 },
    { name: "screenshot-min.png", pct: 73, w: 27 },
    { name: "logo-min.png", pct: 45, w: 55 },
  ];
  const font = "Segoe UI, Helvetica Neue, Arial, sans-serif";
  const card = rows
    .map((row, i) => {
      const y = 184 + i * 104;
      return `<text x="716" y="${y}" font-family="Consolas, Menlo, monospace" font-size="22" fill="#27272a">${row.name}</text>
      <text x="1092" y="${y}" text-anchor="end" font-family="Consolas, Menlo, monospace" font-size="22" font-weight="700" fill="#047857">−${row.pct}%</text>
      <rect x="716" y="${y + 18}" width="376" height="14" rx="7" fill="#f1f1f3"/>
      <rect x="716" y="${y + 18}" width="${(376 * row.w) / 100}" height="14" rx="7" fill="#e11d48"/>`;
    })
    .join("\n");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <pattern id="hatch" width="20" height="20" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="1.5" height="20" fill="#18181b" opacity=".06"/></pattern>
    <filter id="shadow" x="-10%" y="-10%" width="120%" height="130%"><feGaussianBlur in="SourceAlpha" stdDeviation="18"/><feOffset dy="14"/><feComponentTransfer><feFuncA type="linear" slope=".16"/></feComponentTransfer><feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge></filter>
  </defs>
  <rect width="1200" height="630" fill="#fffafa"/>
  <rect width="1200" height="630" fill="url(#hatch)"/>
  <g transform="translate(72 72) scale(2.25)">
    <rect width="32" height="32" rx="8" fill="#e11d48"/><path d="M7 7.5h18M7 24.5h18" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/><rect x="9.5" y="11.5" width="13" height="9" rx="2" fill="#fff"/><path d="m11.5 18.5 3-3.4 2.3 2.4 1.5-1.5 2.2 2.5z" fill="#e11d48"/><circle cx="18.9" cy="14.2" r="1.1" fill="#e11d48"/>
  </g>
  <text x="164" y="124" font-family="${font}" font-size="40" font-weight="700" fill="#18181b">Image<tspan fill="#e11d48">Press</tspan></text>
  <text font-family="${font}" font-size="68" font-weight="800" fill="#18181b" letter-spacing="-2">
    <tspan x="72" y="268">Squeeze every</tspan>
    <tspan x="72" y="346">image.</tspan>
    <tspan x="72" y="424" fill="#e11d48">Keep every detail.</tspan>
  </text>
  <text x="72" y="490" font-family="${font}" font-size="24" fill="#52525b">Free batch image compressor, resizer and converter.</text>
  <text x="72" y="526" font-family="${font}" font-size="24" fill="#52525b">Runs in your browser. Nothing is uploaded.</text>
  <g filter="url(#shadow)"><rect x="680" y="112" width="448" height="342" rx="24" fill="#fff"/></g>
  <rect x="680" y="112" width="448" height="342" rx="24" fill="none" stroke="#e4e4e7"/>
  ${card}
  <g font-family="${font}" font-size="21" font-weight="600" fill="#be123c">
    <rect x="680" y="490" width="96" height="44" rx="22" fill="#ffe4e6"/><text x="728" y="519" text-anchor="middle">JPEG</text>
    <rect x="788" y="490" width="88" height="44" rx="22" fill="#ffe4e6"/><text x="832" y="519" text-anchor="middle">PNG</text>
    <rect x="888" y="490" width="100" height="44" rx="22" fill="#ffe4e6"/><text x="938" y="519" text-anchor="middle">WebP</text>
    <rect x="1000" y="490" width="92" height="44" rx="22" fill="#ffe4e6"/><text x="1046" y="519" text-anchor="middle">AVIF</text>
  </g>
</svg>`;
  const out = path.join(root, "public", "og.png");
  await sharp(Buffer.from(svg)).png({ compressionLevel: 9, palette: true, quality: 90 }).toFile(out);
  console.log("wrote", path.relative(root, out));
}
