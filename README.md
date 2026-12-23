# ImagePress

![The ImagePress home page: a steel press has come down on a photo of fishing cabins, and the scale below it shows what the photo weighs now](.github/screenshot.jpg)

**[imagepress.deadlymind.com](https://imagepress.deadlymind.com)**

A press for images. Drop in a batch and it comes out lighter, in the size and format you want. Everything happens in your browser: there is no server, no account and no upload.

## What it does

- **Keep the look.** Finds the smallest file that still looks the same, for every image on its own, and says the similarity it reached. Large photos are compared close up as well, and words and sharp edges pixel by pixel. Three levels of strictness.
- **Set the quality** for the whole batch, or for one image alone.
- **Hit a size.** The best picture that fits under a number of kilobytes. It can shrink the dimensions when quality alone is not enough, and leaves alone what fits already.
- **Lose nothing.** A PNG is packed anew without changing a single pixel, also one with 16 bits per colour or with half see-through parts.
- **Animations go on moving.** A GIF, PNG or WebP that moves becomes a lighter WebP that does too, every frame pressed on its own.
- **Convert.** Opens JPEG, PNG, WebP, AVIF, GIF, BMP and SVG. Writes JPEG, PNG and WebP, and AVIF where the browser can.
- **Best for each image.** Presses every image in each of these formats and keeps the lightest file, or the best looking one when you asked for a size.
- **Wide colours stay.** Photos of newer phones hold colours beyond the usual range (Display P3). They are pressed with them, in browsers that can draw them.
- **Resize** to a limit, a percentage or an exact size with cover, contain or stretch. Nothing is enlarged unless you allow it.
- **Several widths for a web page,** each with the quality it needs, and with the finished `<picture>` markup in the ZIP.
- **See what a file says about you:** camera, owner, place, date, serial number, hidden previews. The press takes it out, reads the finished file once more and says what is gone.
- **Say what went wrong.** Images that got heavier, missed their size or stand still now are named above the download button, one click away.
- **Compare** the original and the result under a line you drag: whole, filling, at 100% or at 200%, and as large as the window allows.
- **Whole folders.** Drop one, or choose it, and every image in it goes under the press.
- **Sort the list** by name, by weight, or by how little was taken off.
- **Name files by a pattern** such as `{name}-{width}` or `{number}-{date}`, with a live example.
- **Recipes.** Four to start from. Save, rename, import and export your own.
- **Undo and redo** for the list and for every setting. The batch is still there on your next visit, and two tabs with different batches keep both.
- **A counter** of the weight taken off on this device, which you can set to zero.

Files can be up to 100 MB each. The practical limit of a batch is the memory of your device.

It works with mouse, touch and keyboard (press `?` for the shortcuts), in light and dark, in 20 languages, and without a connection once it has been opened.

## Privacy

Images never leave the device. The current batch (up to 250 MB), the settings, the recipes and the counter stay in the storage of your browser, so that closing the tab loses nothing. You can switch that off, and clear everything on the [privacy page](https://imagepress.deadlymind.com/privacy/). There are no analytics and no third-party scripts. The one cookie there is remembers the design if you change it.

## Two designs

Two designs of this app live at the same address: the classic one, which visitors see first, and this new one. The button in the header changes between them, and a cookie remembers the choice. The branch `new-design` holds the finished state of the new design, [`main`](https://github.com/Deadlymind/imagepress/tree/main) the classic one. `.github/workflows/publish.yml` on `main` builds both and publishes them together, and `src/design/` explains how the change works. What was set in the classic design is taken over here, and stays there as it is (`src/lib/dock/kept-settings.ts`).

## How it is built

[Next.js](https://nextjs.org) as a static export, React, TypeScript and plain CSS. The images are pressed by the browser's own encoders in a pool of Web Workers; [UPNG.js](https://github.com/photopea/UPNG.js) reduces the colours of PNG files and [fflate](https://github.com/101arrowz/fflate) packs the ZIP. Type: Anybody, whose letters get narrower as images get lighter, and Hanken Grotesk.

Parts that may be worth a look:

- `src/lib/image/similarity.ts` measures how alike two pictures look: structural similarity on brightness, in overlapping windows. Flat areas are left out and the worst tenth counts as much as all the rest, because the eye goes to the spot that is wrong. Pieces of large pictures are compared close up as well, since coarse blocks vanish when a photo of 24 megapixels is made small enough to compare. Colours are averaged in small squares and compared too, so a palette that turns red into brown does not pass. Edges beside calm ground, which are letters and lines above all, are read pixel by pixel: there the eye finds the dirt that a JPEG leaves around words, and at half size it is gone. `ground.ts` looks at calm ground for steps between neighbours, in brightness and in colour, so that a smooth sky does not fall into blocks or patches. `pieces.ts` picks the parts of the picture that are worth that closer look.
- `src/lib/image/seek.ts` finds the lowest quality that reaches a wanted similarity. The logarithm of the difference is almost a straight line over quality, so three to five encodes are usually enough.
- `src/lib/image/repack.ts` unpacks a PNG, finds the shortest form that still holds every sample, and packs it again. A canvas cannot do that: it rounds the colours of half see-through pixels and has eight bits per channel.
- `src/lib/image/frames.ts` and `moving.ts` put a moving WebP together out of stills, since a canvas only writes those. Of every frame only the part that changed is kept.
- `src/lib/image/contents.ts` reads EXIF, XMP, IPTC and text blocks out of JPEG, PNG, WebP, GIF and AVIF without a library. `strip.ts` takes them out of a file without touching a pixel, for images that are handed back as they were.
- `src/lib/dock/store.ts` keeps files, jobs and results outside React. The list and the settings are one immutable document, and results are kept per setting, so undo shows an earlier result at once.

### The sample pictures

The photo of the cabins is not a photo. `scripts/draw-photo.mjs`, a small ray tracer written for this app, renders the fjord, the cabins and the water in about four minutes. `scripts/make-assets.mjs` turns the result into a JPEG, writes made-up camera notes into it, and draws the tide table and the poster. Nothing was taken from anywhere else, so the pictures may be passed on with the app.

## Development

Node.js 22 or newer.

```bash
npm install
npm run dev
```

| Command             | What it does                                                    |
| ------------------- | --------------------------------------------------------------- |
| `npm run dev`       | Development server on http://localhost:3000                     |
| `npm run build`     | Builds the static site into `out/`                              |
| `npm start`         | Serves `out/`                                                   |
| `npm run lint`      | ESLint                                                          |
| `npm run typecheck` | Route types and `tsc --noEmit`                                  |
| `npm test`          | Unit tests (Vitest)                                             |
| `npm run e2e`       | Tests of the built site in Chrome (Playwright), after a build   |

`http://localhost:3000/compress/?sample=1` opens the compressor with the sample pictures.

Set `NEXT_PUBLIC_SITE_URL` to the address of your site when you build. It is used for canonical links, the sitemap and social cards. `out/` can be served by any static host.
