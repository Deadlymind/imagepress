export const siteConfig = {
  name: "ImagePress",
  tagline: "Free batch image compressor, resizer and converter",
  description:
    "Compress, resize and convert images in your browser for free. Batch process JPEG, PNG, WebP, AVIF, GIF, BMP and SVG, hit a target file size, compare before and after, and download everything as a ZIP. Your images never leave your device.",
  /** Set NEXT_PUBLIC_SITE_URL at build time to your production URL. */
  url: (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/$/, ""),
  source: "https://github.com/Deadlymind/imagepress",
  loadout: "https://deadlymind.com/loadout",
  keywords: [
    "image compressor",
    "compress images online",
    "batch image resizer",
    "convert png to webp",
    "convert jpg to webp",
    "reduce image file size",
    "compress image to 100kb",
    "bulk image converter",
    "remove exif data",
    "free image optimizer",
  ],
};

/** The pages of the header, and what the command palette can go to. */
export const pages = [
  { href: "/compress/", label: "Compressor", title: "Compressor" },
  { href: "/faq/", label: "FAQ", title: "Frequently asked questions" },
  { href: "/privacy/", label: "Privacy", title: "Privacy policy" },
] as const;
