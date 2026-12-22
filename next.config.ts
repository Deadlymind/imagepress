import type { NextConfig } from "next";

/**
 * ImagePress runs entirely in the browser, so it is built as a static export: `next build` writes
 * plain HTML, CSS and JS to `out/`, which any static file host can serve.
 */
const nextConfig: NextConfig = {
  output: "export",
  trailingSlash: true,
  images: { unoptimized: true },
};

export default nextConfig;
