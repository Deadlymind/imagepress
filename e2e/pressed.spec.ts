// What comes out of the press, measured against what went in: the pixels, the size, the format, the weight and the words about them.
import { expect, type Page, test } from "@playwright/test";
import { unzipSync } from "fflate";
import { exifSegment, makeExif, withSegments } from "../scripts/exif.mjs";
import { readPng, writeApng, writeGif, writePng } from "../scripts/pictures.mjs";
import { add, harbour, kindOf, lamp, open, pressed, rows, saved, sizeOf, total, weightsOf } from "./dock";
import { png, type Sample } from "./samples";
import { settle, shoot, sizes, watch } from "./site";

const image = (name: string, buffer: Buffer, mimeType = "image/png"): Sample => ({ name, mimeType, buffer });
const format = (page: Page, name: string) => page.getByRole("radio", { name, exact: true }).check();
const filesOf = (zip: Buffer) => Object.entries(unzipSync(zip)).map(([name, data]) => ({ name, bytes: Buffer.from(data) }));
const troubles = (page: Page) => page.locator(".bed-troubles button");
/** Saves one image with the button in its row. */
const savedRow = (page: Page, at: number) => saved(page, () => rows(page).nth(at).getByRole("button", { name: /^Download/ }).click());

/** Draws in the browser and gives back the file. The words of a page come out as they do for people, not as the app would draw them. */
async function drawn(page: Page, what: "words" | "corners" | "leaves", type: string, quality = 1): Promise<Buffer> {
  const data = await page.evaluate(
    async ({ what, type, quality }) => {
      const canvas = new OffscreenCanvas(...((what === "words" ? [1200, 800] : [300, 200]) as [number, number]));
      const context = canvas.getContext("2d", { alpha: false });
      if (!context) throw new Error("No canvas");
      const { width, height } = canvas;
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, width, height);
      if (what === "words") {
        context.fillStyle = "#1d2733";
        context.font = "15px sans-serif";
        const words = "harbour quay ferry tide lamp rope gull net crate anchor fog dawn salt bell timber sail hull".split(" ");
        for (let y = 40, n = 3; y < 780; y += 24) {
          const line = Array.from({ length: 22 }, () => words[(n = (n * 16_807) % 2_147_483_647) % words.length]);
          context.fillText(line.join(" "), 40, y, 1120);
        }
      } else if (what === "leaves") {
        for (let i = 0; i < 4000; i += 1) {
          context.fillStyle = `hsl(${70 + ((i * 47) % 70)} 45% ${20 + ((i * 13) % 50)}%)`;
          context.fillRect((i * 7919) % 300, (i * 104_729) % 200, 3 + (i % 11), 2 + (i % 7));
        }
      } else {
        // Red, green, blue and yellow, clockwise from the upper left.
        ["#e01010", "#10a010", "#1010e0", "#e0e010"].forEach((colour, i) => {
          context.fillStyle = colour;
          context.fillRect(i === 1 || i === 2 ? 150 : 0, i > 1 ? 100 : 0, 150, 100);
        });
      }
      const bytes = new Uint8Array(await (await canvas.convertToBlob({ type, quality })).arrayBuffer());
      return btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(""));
    },
    { what, type, quality },
  );
  return Buffer.from(data, "base64");
}

/** Opens two files in the browser and says how large they are and how far their pixels are apart at most. */
const apart = (page: Page, a: Buffer, b: Buffer) =>
  page.evaluate(
    async (files) => {
      const [one, two] = await Promise.all(
        files.map(async (data) => {
          const picture = await createImageBitmap(new Blob([Uint8Array.from(atob(data), (letter) => letter.charCodeAt(0))]));
          const context = new OffscreenCanvas(picture.width, picture.height).getContext("2d");
          context?.drawImage(picture, 0, 0);
          return context?.getImageData(0, 0, picture.width, picture.height) as ImageData;
        }),
      );
      return { sizes: [one, two].map(({ width, height }) => [width, height]), most: one.data.reduce((most, value, i) => Math.max(most, Math.abs(value - two.data[i])), 0) };
    },
    [a, b].map((file) => file.toString("base64")),
  );

/** What a moving picture shows: how many frames, how long each one stands, how often it runs, and the colours at some places. */
const filmOf = (page: Page, file: Buffer, type: string, spots: readonly (readonly [number, number])[]) =>
  page.evaluate(
    async ({ data, type, spots }) => {
      const decoder = new ImageDecoder({ data: Uint8Array.from(atob(data), (letter) => letter.charCodeAt(0)), type, preferAnimation: true });
      await decoder.tracks.ready;
      const track = decoder.tracks.selectedTrack;
      if (!track) throw new Error("Nothing to see");
      const frames: { time: number; colours: number[][] }[] = [];
      for (let i = 0; i < track.frameCount; i += 1) {
        const { image } = await decoder.decode({ frameIndex: i });
        const context = new OffscreenCanvas(image.displayWidth, image.displayHeight).getContext("2d");
        context?.drawImage(image, 0, 0);
        frames.push({ time: (image.duration ?? 0) / 1000, colours: spots.map(([x, y]) => [...(context?.getImageData(x, y, 1, 1).data ?? [])]) });
        image.close();
      }
      return { loops: track.repetitionCount, frames };
    },
    { data: file.toString("base64"), type, spots },
  );
type Film = Awaited<ReturnType<typeof filmOf>>;

/** As many frames, each for as long, just as often, and showing the same. */
function expectSameFilm(before: Film, after: Film): void {
  expect(after.loops).toBe(before.loops);
  expect(after.frames.map(({ time }) => time)).toEqual(before.frames.map(({ time }) => time));
  before.frames.forEach(({ colours }, i) => colours.forEach((colour, spot) => colour.forEach((value, k) => expect(Math.abs(value - after.frames[i].colours[spot][k]), `frame ${i}, place ${spot}`).toBeLessThan(16))));
}

test("changes no pixel of a PNG that keeps all of its colours", async ({ page }) => {
  await page.goto("/compress/");
  await expect(rows(page)).toHaveCount(3);
  // A canvas has room for neither: it rounds the colours of see-through pixels, and it has eight bits for each.
  const veil = image("veil.png", writePng({ width: 256, height: 128, paint: (x: number, y: number) => [x, 255 - x, (x * 3) % 256, y * 2] }));
  const deep = image("deep.png", writePng({ width: 200, height: 100, depth: 16, type: 2, paint: (x: number, y: number) => [x * 327 + y, y * 655 + x, (x * y) % 65536] }));
  await add(page, veil, deep);
  await expect(rows(page)).toHaveCount(2);
  await page.getByRole("switch", { name: "Reduce PNG colours" }).uncheck();
  for (const row of [0, 1]) await expect(rows(page).nth(row)).toContainText("Every pixel kept", { timeout: 30_000 });
  await pressed(page, 2);
  const { bytes } = await saved(page, () => page.getByRole("button", { name: "Download ZIP (2)" }).click());
  filesOf(bytes).forEach((file, i) => {
    const sample = [veil, deep][i].buffer;
    const [before, after] = [readPng(sample), readPng(file.bytes)];
    expect([after.width, after.height, after.depth], file.name).toEqual([before.width, before.height, before.depth]);
    expect(Buffer.from(after.pixels.buffer).equals(Buffer.from(before.pixels.buffer)), file.name).toBe(true);
    expect(file.bytes.length, file.name).toBeLessThan(sample.length);
  });

  // At another size it is another picture, and then nobody may say so.
  await page.getByRole("combobox", { name: "Resize mode" }).selectOption({ label: "Scale by percentage" });
  await expect(rows(page).first()).toContainText("Lossless", { timeout: 30_000 });
  await expect(page.getByText("Every pixel kept")).toHaveCount(0, { timeout: 30_000 });
});

test("keeps a page of words whole when it fits without losing anything", async ({ page }) => {
  await page.goto("/compress/");
  await expect(rows(page)).toHaveCount(3);
  const letter = await drawn(page, "words", "image/png");
  const limit = Math.ceil((await drawn(page, "words", "image/webp")).length / 1000) + 2;
  await add(page, image("letter.png", letter));
  await format(page, "WebP");
  await page.getByRole("radio", { name: "Hit a size" }).check();
  await page.getByRole("textbox", { name: "Keep each file under" }).fill(String(limit));
  await expect(rows(page).first()).toContainText("Every pixel kept", { timeout: 60_000 });
  const { bytes } = await savedRow(page, 0);
  expect(kindOf(bytes)).toBe("webp");
  expect(bytes.length).toBeLessThanOrEqual(limit * 1000);
  // It used to shrink to 897 × 598 at quality 44.
  expect(await apart(page, letter, bytes)).toEqual({ sizes: [[1200, 800], [1200, 800]], most: 0 });
});

test("turns photos the right way up and takes the note about it out", async ({ page }) => {
  await page.goto("/compress/");
  await expect(rows(page)).toHaveCount(3);
  const plain = await drawn(page, "corners", "image/jpeg", 0.95);
  // 3 is upside down, 6 lies on its left side, 7 is mirrored as well.
  const turned = [1, 3, 6, 7].map((orientation) => image(`turned-${orientation}.jpg`, withSegments(plain, exifSegment(makeExif({ orientation, make: "Pinhole & Sons" }))), "image/jpeg"));
  await add(page, ...turned);
  await expect(rows(page)).toHaveCount(4);
  await format(page, "PNG");
  await expect(rows(page).nth(3)).toContainText("JPEG to PNG", { timeout: 30_000 });
  await pressed(page, 4);
  const { bytes } = await saved(page, () => page.getByRole("button", { name: "Download ZIP (4)" }).click());
  const [red, green, blue, yellow] = [[224, 16, 16], [16, 160, 16], [16, 16, 224], [224, 224, 16]];
  // Clockwise from the upper left, as the note asks for it.
  const wanted = [[red, green, blue, yellow], [blue, yellow, red, green], [yellow, red, green, blue], [blue, green, red, yellow]];
  filesOf(bytes).forEach((file, i) => {
    const { width, height, pixels, names } = readPng(file.bytes);
    expect([width, height], file.name).toEqual(i < 2 ? [300, 200] : [200, 300]);
    expect(names, file.name).not.toContain("eXIf");
    expect(file.bytes.includes("Pinhole"), file.name).toBe(false);
    const corners = [[20, 20], [width - 20, 20], [width - 20, height - 20], [20, height - 20]];
    corners.forEach(([x, y], corner) => {
      const colour = [...pixels.slice((y * width + x) * 4, (y * width + x) * 4 + 3)].map((value) => value / 257);
      colour.forEach((value, k) => expect(Math.abs(value - wanted[i][corner][k]), `${file.name}, corner ${corner}`).toBeLessThan(12));
    });
  });
});

test("goes by what is in a file and not by its name", async ({ page }) => {
  await page.goto("/compress/");
  await expect(rows(page)).toHaveCount(3);
  const heic = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from("ftypheic\0\0\0\0mif1heic"), Buffer.alloc(400)]);
  const [photo, page1] = [await drawn(page, "words", "image/jpeg", 0.98), await drawn(page, "words", "image/webp", 0.95)];
  await add(page, image("jpeg-inside.png", photo), image("webp-inside.jpg", page1, "image/jpeg"), image("phone.jpg", heic, "image/jpeg"));
  await expect(rows(page)).toHaveCount(3);
  await pressed(page, 2);
  await expect(rows(page).nth(0)).toContainText("JPEG, 1200");
  await expect(rows(page).nth(1)).toContainText("WebP, 1200");
  await expect(rows(page).nth(2)).toContainText("This is a HEIC photo, which this browser cannot open. Save it as JPEG first.");
  const { bytes } = await saved(page, () => page.getByRole("button", { name: "Download ZIP (2)" }).click());
  const files = filesOf(bytes);
  expect(files.map(({ name }) => name)).toEqual(["jpeg-inside-min.jpg", "webp-inside-min.webp"]);
  expect(files.map((file) => kindOf(file.bytes))).toEqual(["jpg", "webp"]);
  // Taken for a PNG it was handed back as heavy as it came.
  expect(files[0].bytes.length).toBeLessThan(photo.length * 0.8);
});

test("leaves out an image that fails with the new settings, and leads to it", async ({ page }) => {
  await page.goto("/compress/");
  await expect(rows(page)).toHaveCount(3);
  const wide = png(20_000, 60, (x, y) => [(x >> 4) % 256, y * 4, 90, 255], "panorama.png");
  await add(page, harbour(), wide, lamp());
  await expect(rows(page)).toHaveCount(3);
  await page.getByRole("combobox", { name: "Resize mode" }).selectOption({ label: "Limit width and height" });
  await expect(rows(page).nth(1)).toContainText("1920", { timeout: 30_000 });
  await pressed(page, 3);
  await expect(troubles(page)).toHaveCount(0);

  await page.getByRole("combobox", { name: "Resize mode" }).selectOption({ label: "Keep original size" });
  const row = rows(page).nth(1);
  await expect(row).toHaveAttribute("data-status", "failed", { timeout: 30_000 });
  await expect(row).toContainText("20000 × 60 px is more than this browser can draw. Set a smaller size under “Resize”.");
  await pressed(page, 2);
  // Nothing of the earlier result is left, in the row, on the scale, or in the ZIP.
  await expect(row.locator("[data-weight]")).toHaveCount(0);
  await expect(row.getByRole("button", { name: /^Download/ })).toHaveCount(0);
  const weights = await weightsOf(page, ".rows-list");
  expect(weights).toHaveLength(2);
  expect(await total(page)).toBe(weights[0] + weights[1]);
  await expect(troubles(page)).toHaveText(["1 image could not be pressed"]);
  await settle(page, 200);
  await shoot(page, "dock-trouble");
  await troubles(page).click();
  await expect(page.locator(".slit-name")).toHaveText("panorama.png");
  await expect(row.locator(".row-main")).toBeFocused();
  const { bytes } = await saved(page, () => page.getByRole("button", { name: "Download ZIP (2)" }).click());
  expect(filesOf(bytes).map(({ name }) => name)).toEqual(["harbour-min.png", "lamp-min.png"]);
});

test("lets an animation go on moving, or says that it stands still now", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/compress/");
  await expect(rows(page)).toHaveCount(3);
  // A red ball rolls over blue ground, and stands a little longer at the end.
  const colours = Array.from({ length: 256 }, (_, i) => (i < 200 ? [30 + (i >> 1), 60 + (i >> 1), 110 + Math.floor(i / 3)] : [217, 48, 31]));
  const film = writeGif({
    width: 240,
    height: 160,
    frames: 12,
    colours,
    paint: (x: number, y: number, i: number) => (Math.hypot(x - 30 - (i * 180) / 11, y - 80) < 24 ? 200 : Math.floor(((x + y) * 199) / 400)),
  });
  await add(page, image("ball.gif", film, "image/gif"));
  await expect(rows(page)).toHaveCount(1);
  // As it came: no browser writes a GIF.
  await expect(rows(page).first()).toContainText("Animation, left as it was", { timeout: 30_000 });
  const same = await savedRow(page, 0);
  expect(same.name).toBe("ball-min.gif");
  expect(same.bytes.equals(film)).toBe(true);
  await page.getByRole("tab", { name: "This image" }).click();
  await expect(page.getByText("With WebP as the format it goes on moving")).toBeVisible();

  await page.getByRole("tab", { name: "All images" }).click();
  await format(page, "WebP");
  await expect(rows(page).first()).toContainText("GIF to WebP", { timeout: 60_000 });
  await expect(rows(page).first()).toContainText("Still moves");
  await expect(troubles(page)).toHaveCount(0);
  await settle(page, 200);
  await shoot(page, "dock-animation");
  const moving = await savedRow(page, 0);
  expect(kindOf(moving.bytes)).toBe("webp");
  expect(moving.bytes.length).toBeLessThan(film.length / 4);
  // Where the ball begins, where it passes, where it ends, and the ground.
  const spots = [[30, 80], [120, 80], [210, 80], [120, 10]] as const;
  const before = await filmOf(page, film, "image/gif", spots);
  expect(before.frames).toHaveLength(12);
  expectSameFilm(before, await filmOf(page, moving.bytes, "image/webp", spots));

  await format(page, "JPEG");
  await expect(rows(page).first()).toContainText("Only the first frame was kept", { timeout: 30_000 });
  await expect(troubles(page)).toContainText(["1 animation is a still picture now"]);

  // A moving WebP moves on too, and what was pressed once does not get heavier.
  await format(page, "Original");
  await add(page, image("again.webp", moving.bytes, "image/webp"));
  await expect(rows(page)).toHaveCount(2);
  await pressed(page, 2);
  const again = await savedRow(page, 1);
  expect(again.bytes.length).toBeLessThanOrEqual(moving.bytes.length);
  expectSameFilm(before, await filmOf(page, again.bytes, "image/webp", spots));
});

test("keeps an animated PNG as it is when it is to stay a PNG", async ({ page }) => {
  await page.goto("/compress/");
  await expect(rows(page)).toHaveCount(3);
  // A bar that is half see-through walks over the picture.
  const film = writeApng({ width: 160, height: 90, frames: 6, delay: 120, paint: (x, y, i) => (Math.abs(x - 20 - i * 24) < 10 ? [217, 48, 31, 128] : [x, y * 2, 90, 255]) });
  await add(page, image("bar.png", film));
  await expect(rows(page)).toHaveCount(1);
  for (const name of ["Original", "PNG"]) {
    await format(page, name);
    await expect(rows(page).first()).toContainText("Animation, left as it was", { timeout: 30_000 });
    // It came back as a WebP although a PNG was asked for.
    const { name: called, bytes } = await savedRow(page, 0);
    expect(called).toBe("bar-min.png");
    expect(bytes.equals(film), name).toBe(true);
  }
  // It is about twice as heavy as this. Nothing can be done about that in this format, so it says so.
  await page.getByRole("radio", { name: "Hit a size" }).check();
  await page.getByRole("textbox", { name: "Keep each file under" }).fill("20");
  await expect(rows(page).first()).toContainText("Over target", { timeout: 30_000 });
  await expect(rows(page).first()).toContainText("Animation, left as it was");
  await expect(troubles(page)).toHaveText(["1 image is over the target size"]);
  await page.getByRole("radio", { name: "Keep the look" }).check();
  await format(page, "WebP");
  await expect(rows(page).first()).toContainText("PNG to WebP", { timeout: 30_000 });
  await expect(rows(page).first()).toContainText("Still moves");
  const spots = [[20, 45], [140, 45], [80, 10]] as const;
  const before = await filmOf(page, film, "image/png", spots);
  expect(before.frames).toHaveLength(6);
  expectSameFilm(before, await filmOf(page, (await savedRow(page, 0)).bytes, "image/webp", spots));
});

test("does not press what fits already", async ({ page }) => {
  await page.goto("/compress/");
  await expect(rows(page)).toHaveCount(3);
  const photo = await drawn(page, "words", "image/jpeg", 0.9);
  await add(page, image("noted.jpg", withSegments(photo, exifSegment(makeExif({ make: "Pinhole & Sons" }))), "image/jpeg"));
  await page.getByRole("radio", { name: "Hit a size" }).check();
  await page.getByRole("textbox", { name: "Keep each file under" }).fill(String(Math.ceil(photo.length / 1000) + 40));
  await expect(rows(page).first()).toContainText("Already small enough", { timeout: 30_000 });
  // The very picture that came in, without what the camera noted.
  const { bytes } = await savedRow(page, 0);
  expect(bytes.includes("Pinhole")).toBe(false);
  expect((await apart(page, photo, bytes)).most).toBe(0);
  expect(bytes.length).toBeLessThanOrEqual(photo.length);
});

test("says it loudly when a file got heavier, and why", async ({ page }) => {
  await page.goto("/compress/");
  await expect(rows(page)).toHaveCount(3);
  const photo = await drawn(page, "leaves", "image/jpeg", 0.5);
  await add(page, image("leaves.jpg", photo, "image/jpeg"), harbour());
  await expect(rows(page)).toHaveCount(2);
  await format(page, "PNG");
  await page.getByRole("switch", { name: "Reduce PNG colours" }).uncheck();
  await expect(rows(page).first()).toContainText("JPEG to PNG", { timeout: 30_000 });
  await expect(rows(page).first()).toContainText("Heavier than the original", { timeout: 30_000 });
  await pressed(page, 2);
  const [weight] = await weightsOf(page, ".rows-list");
  expect(weight).toBeGreaterThan(photo.length);
  // "+391%", and nowhere a minus.
  await expect(rows(page).first().locator(".row-share")).toContainText(`+${Math.round((weight / photo.length - 1) * 100)}%`);
  await expect(troubles(page)).toHaveText(["1 image got heavier"]);
  await page.getByRole("tab", { name: "This image" }).click();
  await expect(page.getByText("PNG stores a photo pixel by pixel")).toBeVisible();
});

test("weighs every file of a set of widths", async ({ page }) => {
  await open(page);
  await format(page, "WebP");
  await page.getByRole("switch", { name: "Make a set for a web page" }).check();
  const widths = page.getByRole("textbox", { name: "Widths in pixels" });
  await widths.fill("160, 320");
  await widths.blur();
  // Three files for the one, three for the other, and the page of markup.
  await expect(page.getByRole("button", { name: "Download ZIP (7)" })).toBeEnabled({ timeout: 60_000 });
  const { bytes } = await saved(page, () => page.getByRole("button", { name: "Download ZIP (7)" }).click());
  const files = filesOf(bytes);
  const weigh = (stem: string) => files.filter(({ name }) => name.startsWith(stem)).reduce((sum, file) => sum + file.bytes.length, 0);
  const [first, second] = await weightsOf(page, ".rows-list");
  expect([first, second]).toEqual([weigh("harbour-"), weigh("lamp-")]);
  expect(await total(page)).toBe(first + second);
  expect(files).toHaveLength(7);
  expect(files.map(({ name }) => name)).toContain("pictures.html");
});

test("saves once, however often somebody clicks", async ({ page }) => {
  await open(page);
  let count = 0;
  page.on("download", () => {
    count += 1;
  });
  await page.getByRole("button", { name: "Download ZIP (2)" }).dblclick();
  await rows(page).first().getByRole("button", { name: /^Download/ }).dblclick();
  await page.waitForTimeout(1500);
  expect(count).toBe(2);
});

test("asks to apply new settings before anything old is saved", async ({ page }) => {
  await open(page);
  await expect(page.locator(".bed-save")).toHaveClass(/btn-red/);
  await page.getByRole("switch", { name: "Live update" }).uncheck();
  await format(page, "JPEG");
  await expect(page.getByRole("button", { name: "Apply settings" })).toHaveClass(/btn-red/);
  await expect(page.locator(".bed-save")).not.toHaveClass(/btn-red/);
});

test("shows a small copy of every image before it is pressed", async ({ page }) => {
  await page.goto("/compress/");
  await pressed(page, 3);
  // Large enough to stay on the press for a moment.
  await add(page, png(1800, 1200, (x, y) => [128 + 90 * Math.sin(x / 9 + y / 31), 120 + 80 * Math.sin(y / 7), (x * y) % 256, 255], "field.png"));
  await expect(rows(page)).toHaveCount(1);
  await expect(page.locator('.row:is([data-status="working"], [data-status="waiting"]) .row-picture img')).toBeVisible({ timeout: 30_000 });
});

test("fits the narrowest phones, with everything in reach", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  const problems = watch(page);
  for (const route of ["/", "/compress/", "/faq/", "/privacy/"]) {
    await page.goto(route);
    if (route === "/compress/") await pressed(page, 3);
    await settle(page, 300);
    expect(await page.evaluate(() => [innerWidth, document.documentElement.scrollWidth]), route).toEqual([320, 320]);
    const outside = await page.locator(".beam :is(a, button, select), .dock-tools button").evaluateAll((all) =>
      all.flatMap((one) => {
        const { left, right, width } = one.getBoundingClientRect();
        return width && (left < 0 || right > innerWidth) ? [one.outerHTML.slice(0, 90)] : [];
      }),
    );
    expect(outside, route).toEqual([]);
  }
  await page.goto("/compress/");
  await pressed(page, 3);
  await shoot(page, "dock-narrowest");
  expect(problems).toEqual([]);
  await context.close();
});

test("has the buttons of the header in the order of all apps", async ({ page }) => {
  const order = () =>
    page.locator(".beam-row :is(a, button, .ld-lang)").evaluateAll((all) =>
      all
        .filter((one) => (one as HTMLElement).offsetWidth && !one.parentElement?.closest(".ld-lang"))
        .sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left)
        .map((one) => (one.matches(".beam-name") ? "name" : one.matches(".ld-design") ? "design" : one.matches(".ld-lang") ? "language" : one.matches(".k-loadout") ? "loadout" : one.matches(".beam-menu") ? "menu" : one.closest("nav") ? "page" : "theme")),
    );
  await page.setViewportSize(sizes.desktop);
  await page.goto("/compress/");
  await settle(page);
  expect((await order()).filter((name, i, all) => name !== all[i - 1])).toEqual(["name", "page", "design", "language", "theme", "loadout"]);
  await page.setViewportSize(sizes.phone);
  await settle(page);
  expect(await order()).toEqual(["name", "language", "theme", "menu", "loadout"]);
  // The other design is a row of the menu there.
  await page.getByRole("button", { name: "Open menu" }).click();
  await expect(page.locator("#pages").getByRole("link", { name: "Classic design" })).toBeVisible();
  await shoot(page, "beam-menu");
});

test("never tears the words of the header apart, in any language", async ({ page }) => {
  /** Words that stand in two lines, and what is missing from the bar and the menu together. */
  const faults = () =>
    page.locator(".beam").evaluate((bar) => {
      const seen = (one: Element | null) => !!one?.getClientRects().length;
      const found: string[] = [];
      for (const link of bar.querySelectorAll(".beam-row a, .beam-row button")) {
        if (!seen(link)) continue;
        const walk = document.createTreeWalker(link, NodeFilter.SHOW_TEXT);
        for (let text = walk.nextNode() as Text | null; text; text = walk.nextNode() as Text | null)
          for (const word of text.data.matchAll(/[\p{L}\p{M}\p{N}]+/gu)) {
            const range = document.createRange();
            range.setStart(text, word.index);
            range.setEnd(text, word.index + word[0].length);
            const lines = new Set([...range.getClientRects()].filter(({ width }) => width).map(({ top }) => Math.round(top)));
            // Japanese and Chinese may break between any two signs.
            if (lines.size > 1 && !/[\u3040-\u30ff\u4e00-\u9fff]/.test(word[0])) found.push(word[0]);
          }
      }
      if (seen(bar.querySelector(".beam-links")) === seen(bar.querySelector(".beam-menu"))) found.push("either the pages or the menu");
      if (seen(bar.querySelector(".beam-row > .ld-design")) === seen(bar.querySelector(".beam-menu"))) found.push("either the design button or the menu");
      if (document.documentElement.scrollWidth > innerWidth) found.push("too wide");
      return found;
    });
  const wrong: string[] = [];
  await page.goto("/");
  await settle(page);
  for (const language of ["en", "ar", "bn", "de", "es", "fr", "hi", "id", "it", "ja", "ko", "nl", "pl", "pt", "ru", "tr", "uk", "ur", "vi", "zh"]) {
    await page.evaluate((lang) => window.dispatchEvent(new CustomEvent("loadout-select", { detail: lang })), language);
    await expect(page.locator("html")).toHaveAttribute("lang", language);
    await page.waitForTimeout(120);
    for (const width of [721, 768, 900, 981, 1100, 1400]) {
      await page.setViewportSize({ width, height: 900 });
      for (const fault of await faults()) wrong.push(`${language} ${width}: ${fault}`);
    }
  }
  expect(wrong).toEqual([]);

  // A small tablet has the pages in the bar in English, and in the menu in Russian.
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.goto("/?lang=en");
  await expect(page.locator("#pages").getByRole("link")).toHaveCount(3);
  await expect(page.locator("#pages").getByRole("link", { name: "FAQ" })).toBeVisible();
  await page.goto("/?lang=ru");
  await expect(page.locator("html")).toHaveAttribute("lang", "ru");
  await expect(page.locator("#pages")).toBeHidden();
  await page.locator(".beam-menu").click();
  await expect(page.locator("#pages").getByRole("link")).toHaveCount(4);
  await shoot(page, "beam-menu-ru");
});

test("keeps the settings below the header to the very end of the page", async ({ page }) => {
  await page.setViewportSize(sizes.desktop);
  await page.goto("/compress/");
  await pressed(page, 3);
  await add(page, ...Array.from({ length: 14 }, (_, i) => png(200, 120, (x, y) => [x, y, i * 16, 255], `tile-${i}.png`)));
  await expect(rows(page)).toHaveCount(14);
  await pressed(page, 14);
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
  await page.waitForTimeout(300);
  const [plate, side, bed] = await Promise.all([".dock-head", ".dock-side", ".dock-bed"].map((place) => page.locator(place).evaluate((one) => one.getBoundingClientRect().toJSON() as DOMRect)));
  expect(side.top).toBeGreaterThanOrEqual(Math.max(0, plate.bottom) - 1);
  expect(side.bottom).toBeLessThanOrEqual(bed.bottom + 1);
  await shoot(page, "dock-end");
});

test("has the size of the picture that was asked for", async ({ page }) => {
  await open(page);
  await format(page, "JPEG");
  await page.getByRole("combobox", { name: "Resize mode" }).selectOption({ label: "Exact size" });
  await page.getByRole("textbox", { name: "Width", exact: true }).fill("500");
  await page.getByRole("textbox", { name: "Height", exact: true }).fill("500");
  // The first one is 720 × 480, the second 400 × 600: neither has 500 pixels each way.
  await expect(rows(page).first()).toContainText("Too small for 500 × 500 px", { timeout: 30_000 });
  await pressed(page, 2);
  const { bytes } = await savedRow(page, 0);
  expect(sizeOf(bytes)).toEqual([480, 480]);
  await page.getByRole("switch", { name: "Allow upscaling" }).check();
  await expect(page.getByText("Too small for")).toHaveCount(0, { timeout: 30_000 });
  await pressed(page, 2);
  expect(sizeOf((await savedRow(page, 0)).bytes)).toEqual([500, 500]);
});
