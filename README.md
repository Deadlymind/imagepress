# ImagePress

**Live site: [imagepress.deadlymind.com](https://imagepress.deadlymind.com)**

A free batch image compressor, resizer and converter that runs entirely in the browser. There is no backend, database, authentication or paid API: images are decoded, resized and encoded on the user's device, in Web Workers.

## Two designs

Two designs of this app live at the same address: the classic one, which visitors see first, and the new one. The button in the header changes between them, and a cookie remembers the choice. This branch holds the classic design; the new one is in the branch [`new-design`](https://github.com/Deadlymind/imagepress/tree/new-design). `.github/workflows/publish.yml` builds both and publishes them together, and `src/design/` explains how the change works.

## Features

- **Add images**: drag and drop (anywhere on the page), the file picker, or paste from the clipboard (`Ctrl+V` or the Paste button). Many at once, up to 100 MB each.
- **Input formats**: JPEG, PNG, WebP, AVIF, GIF (first frame), BMP and SVG (rasterised, and rendered at the output size so enlarged vectors stay sharp).
- **Output formats**: JPEG, PNG and WebP, plus AVIF where the browser can encode it. Encoder support is detected at runtime and unsupported formats are hidden. "Original" keeps each image's own format (GIF, BMP and SVG become PNG).
- **Quality slider**, or **target file size**: a search over encoder quality finds the highest quality that lands under a given number of kilobytes, and can shrink the dimensions step by step when quality alone is not enough.
- **PNG colour reduction**: PNG output can be reduced to a palette of up to 256 colours (the technique dedicated PNG optimisers use), or kept lossless.
- **Resize**: limit width and height, scale by percentage, or set an exact size with cover, contain or stretch. Images are never upscaled unless you allow it.
- **Background colour** for transparent images that are saved as JPEG.
- **Results**: a row per image with thumbnail, original and new dimensions, original and new size and percent saved, plus totals for the whole batch. Images that would get bigger in the same format and size keep every pixel and are marked "Already optimised"; only what a camera wrote beside the picture is taken out.
- **Before and after comparison**: a slider dialog that wipes between the original and the compressed image, usable with mouse, touch and keyboard.
- **Responsive while working**: encoding runs in a pool of Web Workers with `OffscreenCanvas`, with per-file progress, cancel for one image or the whole batch, and a main-thread fallback where workers or `OffscreenCanvas` are unavailable.
- **Download**: one file at a time, or everything as a ZIP. File names take a suffix or prefix, and duplicates inside a ZIP are numbered.
- **Presets and memory**: one-click presets for web, email, social and thumbnails. Settings are remembered in `localStorage`. Live update re-compresses the batch as you change settings, or switch it off and apply changes when you are ready.
- **Sample images**: a photo (JPEG), a screenshot with transparency (PNG) and a vector poster (SVG) are bundled, so the tool can be tried without uploading anything.
- **Pages and SEO**: landing page, FAQ (with FAQPage JSON-LD), privacy policy, light and dark mode, Open Graph image, `sitemap.xml`, `robots.txt` and a web manifest.

## Tech stack

Next.js 16 (App Router, static export) · TypeScript · Tailwind CSS v4 · shadcn/ui (Radix) · Web Workers and OffscreenCanvas · UPNG.js · fflate · Lucide icons · next-themes · Sonner

## Getting started

Requirements: Node.js 20.9 or newer.

```bash
npm install
npm run dev
```

Open http://localhost:3000. Try http://localhost:3000/compress/?sample=1 to load the sample images.

### Scripts

| Script              | What it does                                                         |
| ------------------- | -------------------------------------------------------------------- |
| `npm run dev`       | Starts the development server                                        |
| `npm run build`     | Builds the static site into `out/` (then runs the export fix below)  |
| `npm start`         | Serves `out/` locally (runs `npx serve`)                             |
| `npm run lint`      | Runs ESLint                                                          |
| `npm run typecheck` | Generates route types and runs `tsc --noEmit`                        |
| `npm run check`     | Runs lint, type check and build together                             |

`node scripts/make-assets.mjs` regenerates the sample images in `public/samples/` and the Open Graph image. All of that artwork is drawn by the script.

## Configuration

| Variable               | Purpose                                                                                                   |
| ---------------------- | --------------------------------------------------------------------------------------------------------- |
| `NEXT_PUBLIC_SITE_URL` | Your production URL, for example `https://imagepress.example.com`. Used for canonical URLs, Open Graph, the sitemap and robots.txt. Defaults to `http://localhost:3000`. **Set it at build time.** |

```bash
NEXT_PUBLIC_SITE_URL=https://your-domain.com npm run build
```

On Windows PowerShell:

```powershell
$env:NEXT_PUBLIC_SITE_URL="https://your-domain.com"; npm run build
```

## Deployment

`next.config.ts` sets `output: "export"`, so `npm run build` produces a fully static site in `out/` that any static host can serve. The site uses trailing slashes (`/compress/` maps to `/compress/index.html`), so no rewrites are needed.

### Vercel

1. Import the repository in Vercel. The Next.js preset is detected automatically.
2. Add the `NEXT_PUBLIC_SITE_URL` environment variable.
3. Deploy. Vercel serves the static export.

### Netlify

- Build command: `npm run build`
- Publish directory: `out`
- Environment variable: `NEXT_PUBLIC_SITE_URL`

### Cloudflare Pages

- Framework preset: None
- Build command: `npm run build`
- Build output directory: `out`
- Environment variables: `NEXT_PUBLIC_SITE_URL`, and `NODE_VERSION=20` if needed

### GitHub Pages

Deploy the `out/` folder, for example with the `actions/upload-pages-artifact` and `actions/deploy-pages` actions after running `npm ci && npm run build`. Add an empty `out/.nojekyll` file so the `_next` folder is served.

The site expects to be served from the root of a domain (a custom domain or a `username.github.io` repository). To serve it from a project subpath such as `/imagepress`, add `basePath: "/imagepress"` to `next.config.ts`, include the subpath in `NEXT_PUBLIC_SITE_URL`, and update the absolute paths in `src/app/manifest.ts`, `src/lib/image/samples.ts` and the sitemap link in `src/components/site/site-footer.tsx`.

### Any other static host (S3, nginx, Apache, …)

Upload the contents of `out/`. Serve `404.html` for unknown paths. For nginx:

```nginx
location / {
  try_files $uri $uri/ $uri.html =404;
}
error_page 404 /404.html;
```

### Building on Windows

Next.js 16.5 writes the per-page prefetch files of a static export with Windows path separators, which breaks client-side navigation (the next page stays empty). `scripts/fix-export.mjs` runs automatically after `npm run build` and renames those files. It does nothing on macOS and Linux, where the export is already correct.

## Project structure

```
src/
  app/
    (site)/               Landing page, compressor (/compress), FAQ and privacy
    layout.tsx            Root layout, metadata, fonts, theme and toasts
    sitemap.ts, robots.ts, manifest.ts, icon.svg
  components/
    tool/                 Workspace: dropzone, settings panel, result list, compare dialog
                          use-batch.ts (batch state) and use-settings.ts (saved settings)
    landing/              Landing page dropzone
    site/                 Header, footer, logo, theme toggle
    ui/                   shadcn/ui components
  lib/
    image/
      plan.ts             Pure geometry: output size, crop and placement for every resize mode
      pipeline.ts         Resize and encode, quality and target-size search (worker and main thread)
      worker.ts           Web Worker entry point
      pool.ts             Worker pool, queue, cancel, main-thread fallback
      decode.ts           Main-thread decoding and SVG rasterising
      formats.ts          Format detection and "keep original" rules
      support.ts          Runtime detection of WebP and AVIF encoding
      settings.ts         Defaults, presets, validation and localStorage
      naming.ts           Output file names
      download.ts         Single downloads and ZIP
      samples.ts          Bundled sample images
scripts/
  make-assets.mjs         Generates the samples and the Open Graph image
  fix-export.mjs          Post-build fix for static exports built on Windows
public/
  samples/                Sample images
  og.png                  Open Graph image
```

Each image is one job. A job is decoded in a worker with `createImageBitmap` (SVG is rasterised on the page first, because workers cannot decode it), drawn onto an `OffscreenCanvas` according to a `RenderPlan`, and encoded with the browser's own encoders. Large downscales are done in halving steps for cleaner results. Cancelling a running job terminates its worker, which is the only way to interrupt an encode, and a fresh worker takes its place.

## Privacy

Nothing a user adds is sent anywhere. The app is static HTML, CSS and JavaScript. Images are read with the browser File and Clipboard APIs, and results are generated as local downloads. EXIF data, including location, never ends up in a result. The only things saved are the light or dark theme preference and the compression settings, in `localStorage`.

## Limitations

- Output formats depend on the browser. At the time of writing, Chrome, Edge and Firefox encode JPEG, PNG and WebP but not AVIF, so the AVIF option only appears in browsers that add it. Older Safari versions cannot encode WebP; the presets fall back to JPEG there.
- JPEG, WebP and AVIF are written by the browser's built-in encoders, so results vary slightly between browsers and are not as small as the best dedicated encoders (MozJPEG, for example).
- PNG colour reduction runs in JavaScript and is skipped for images above 16 megapixels, which are saved as lossless PNG instead. It does not dither, so smooth gradients can show banding at low quality.
- Only the first frame of an animated GIF, WebP or AVIF is kept.
- Colour profiles are converted to sRGB, and metadata is not preserved. An image marked "Already optimised" is the original picture without its metadata; its colour profile stays.
- Very large images and very large batches are limited by the device's memory. The canvas size limit of the browser (16,384 pixels per side in Chrome) also applies.
