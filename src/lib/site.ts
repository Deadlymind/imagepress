export const siteConfig = {
  name: "ImagePress",
  tagline: "Free batch image compressor, resizer and converter",
  description:
    "Compress, resize and convert images in your browser for free. Batch process JPEG, PNG, WebP, AVIF, GIF, BMP and SVG, hit a target file size, compare before and after, and download everything as a ZIP. Your images never leave your device.",
  /** Set NEXT_PUBLIC_SITE_URL at build time to your production URL. */
  url: (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/$/, ""),
  keywords: [
    "image compressor",
    "compress images online",
    "batch image resizer",
    "convert png to webp",
    "convert jpg to webp",
    "reduce image file size",
    "compress image to 100kb",
    "bulk image converter",
    "free image optimizer",
  ],
};

export const navLinks = [
  { href: "/#features", label: "Features" },
  { href: "/faq/", label: "FAQ" },
  { href: "/privacy/", label: "Privacy" },
];
