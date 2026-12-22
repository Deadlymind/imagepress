// The finer points of the dock: what comes in, what is asked for, and what goes out.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { unzipSync } from "fflate";
import { isWide } from "../src/lib/image/colours";
import { webpChunks } from "../src/lib/image/containers";
import { gif, webp } from "../src/lib/image/fixtures";
import { png, type Sample, samples } from "./samples";
import { report, settle, shoot, sizes, watch } from "./site";

const rows = (page: Page) => page.locator(".rows-list > .row");
const total = (page: Page) => page.locator(".bed-weight").evaluate((element) => Number((element as HTMLElement).dataset.weight));
const add = (page: Page, ...files: Sample[]) => page.locator("input[data-images]").setInputFiles(files);
async function pressed(page: Page, count: number): Promise<void> {
  await expect(page.locator('.row[data-status="done"]')).toHaveCount(count, { timeout: 60_000 });
}
async function saved(page: Page, act: () => Promise<void>): Promise<{ name: string; bytes: Buffer }> {
  const [download] = await Promise.all([page.waitForEvent("download"), act()]);
  return { name: download.suggestedFilename(), bytes: readFileSync(await download.path()) };
}
const sizeOf = (bytes: Buffer) => {
  if (bytes.subarray(1, 4).toString() === "PNG") return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
  // JPEG: the first frame header.
  for (let at = 2; at < bytes.length; at += 2 + bytes.readUInt16BE(at + 2)) if ([0xc0, 0xc1, 0xc2].includes(bytes[at + 1])) return [bytes.readUInt16BE(at + 7), bytes.readUInt16BE(at + 5)];
  throw new Error("No size");
};

/** The chunks of a WebP file that hold the picture itself. The browser may add a colour profile, which has no place in a frame. */
const pictureIn = (file: Buffer) =>
  webpChunks(file)
    .filter(({ type }) => ["ALPH", "VP8 ", "VP8L"].includes(type))
    .flatMap(({ start, end }) => [...file.subarray(start, end)]);

/** Two small pictures with enough in them that quality matters. */
const harbour = () => png(720, 480, (x, y) => [128 + 90 * Math.sin(x / 9 + y / 31), 120 + 80 * Math.sin(y / 7), 150 + 60 * Math.cos((x + y) / 13), 255], "harbour.png");
const lamp = () => png(400, 600, (x, y) => [255 - Math.hypot(x - 200, y - 200) / 2, 180 + 40 * Math.sin(y / 5), 70 + (x * y) % 40, x < 40 ? 0 : 255], "lamp.png");

/** Opens the dock with two pictures of one's own on it. */
async function open(page: Page): Promise<string[]> {
  const problems = watch(page);
  await page.goto("/compress/");
  await expect(rows(page)).toHaveCount(3);
  await add(page, harbour(), lamp());
  await expect(rows(page)).toHaveCount(2);
  await pressed(page, 2);
  return problems;
}
const names = (page: Page) => page.locator(".row-words strong").allTextContents();
const weightsOf = (page: Page, where: string) => page.locator(`${where} [data-weight]`).evaluateAll((all) => all.map((one) => Number((one as HTMLElement).dataset.weight)));
/** What a file is, by its first bytes. */
const kindOf = (bytes: Buffer) => (bytes.subarray(0, 3).toString("hex") === "ffd8ff" ? "jpg" : bytes.subarray(1, 4).toString() === "PNG" ? "png" : bytes.subarray(8, 12).toString() === "WEBP" ? "webp" : "unknown");
const endingOf = (name: string) => name.slice(name.lastIndexOf(".") + 1);

test("own images take the place of the samples, and come back after a reload", async ({ page }) => {
  const problems = await open(page);
  expect(await names(page)).toEqual(["harbour.png", "lamp.png"]);
  await rows(page).nth(1).locator(".row-main").click();
  await page.getByRole("tab", { name: "This image" }).click();
  await page.getByRole("switch", { name: "Quality for this image alone" }).check();
  await pressed(page, 2);
  await page.waitForTimeout(1500);
  await page.reload();
  await pressed(page, 2);
  expect(await names(page)).toEqual(["harbour.png", "lamp.png"]);
  await rows(page).nth(1).locator(".row-main").click();
  await page.getByRole("tab", { name: "This image" }).click();
  await expect(page.getByRole("switch", { name: "Quality for this image alone" })).toBeChecked();

  // Without permission to keep it, the batch is gone next time.
  await page.getByRole("tab", { name: "All images" }).click();
  await page.getByRole("switch", { name: "Keep the batch for next time" }).uncheck();
  await page.waitForTimeout(600);
  await page.reload();
  await expect(rows(page)).toHaveCount(3);
  expect((await names(page))[0]).toBe("fjord-cabins.jpg");
  expect(problems).toEqual([]);
});

test("has everything as it was after a look at another page", async ({ page }) => {
  const problems = await open(page);
  // Kept in this tab only, so nothing of it comes from the device.
  await page.getByRole("switch", { name: "Keep the batch for next time" }).uncheck();
  await rows(page).nth(1).locator(".row-main").click();
  const weight = await total(page);
  let workers = 0;
  page.on("worker", () => {
    workers += 1;
  });
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "FAQ" }).click();
  await page.waitForURL("**/faq/");
  await page.goBack();
  await pressed(page, 2);
  expect(await names(page)).toEqual(["harbour.png", "lamp.png"]);
  await expect(page.locator(".slit-name")).toHaveText("lamp.png");
  expect(await total(page)).toBe(weight);
  // Nothing was pressed again for that.
  await page.waitForTimeout(500);
  expect(workers).toBe(0);
  // Whoever wants to be asked first is still asked first afterwards.
  await page.getByRole("switch", { name: "Live update" }).uncheck();
  await page.getByRole("radio", { name: "JPEG" }).check();
  await expect(rows(page).first()).toContainText("Old settings");
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "FAQ" }).click();
  await page.waitForURL("**/faq/");
  await page.goBack();
  await expect(rows(page).first()).toContainText("Old settings");
  await page.waitForTimeout(500);
  expect(workers).toBe(0);
  await page.getByRole("button", { name: "Apply settings" }).click();
  await expect(rows(page).first()).toContainText("PNG to JPEG", { timeout: 30_000 });
  await page.waitForTimeout(600);
  await page.reload();
  await expect(rows(page)).toHaveCount(3);
  expect(problems).toEqual([]);
});

test("keeps the work of two tabs apart, and offers the other one", async ({ page, context }) => {
  const problems = await open(page);
  await page.waitForTimeout(1300);
  const second = await context.newPage();
  const others = watch(second);
  await second.goto("/compress/");
  await pressed(second, 2);
  // What changes in the first second is taken for the work of the app itself.
  await second.waitForTimeout(1300);
  await second.getByRole("button", { name: "Remove lamp.png" }).click();
  await expect(rows(second)).toHaveCount(1);
  await second.waitForTimeout(1300);

  // The first tab knows nothing of that and goes on with its own.
  await add(page, png(300, 200, (x, y) => [90 + 60 * Math.sin(x / 11), 140 + 50 * Math.cos(y / 9), 170, 255], "quay.png"));
  await pressed(page, 3);
  await page.waitForTimeout(1300);
  expect(problems).toEqual([]);
  await page.close();

  await second.reload();
  await pressed(second, 3);
  expect(await names(second)).toEqual(["harbour.png", "lamp.png", "quay.png"]);
  await expect(second.locator(".k-toasts")).toContainText("You also changed this in another tab.");
  await shoot(second, "dock-other-tab");
  await second.getByRole("button", { name: "Show the other one" }).click();
  await expect(rows(second)).toHaveCount(1);
  expect(await names(second)).toEqual(["harbour.png"]);
  await second.waitForTimeout(1300);
  await second.setViewportSize({ width: 390, height: 844 });
  await settle(second, 400);
  await shoot(second, "dock-other-tab-phone");
  await second.setViewportSize({ width: 1280, height: 720 });
  await second.getByRole("button", { name: "Switch back" }).click();
  await pressed(second, 3);
  expect(await names(second)).toEqual(["harbour.png", "lamp.png", "quay.png"]);

  // Whoever has chosen is asked once more, here after a look at another page. The files of both are still there.
  await second.waitForTimeout(1300);
  await second.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "FAQ" }).click();
  await second.waitForURL("**/faq/");
  await second.goBack();
  await pressed(second, 3);
  await second.getByRole("button", { name: "Show the other one" }).click();
  await expect(rows(second)).toHaveCount(1);
  await pressed(second, 1);
  // Changing over is a step like any other.
  await second.getByRole("button", { name: "Undo" }).click();
  await pressed(second, 3);

  // The privacy page counts the images of both, and clears all of them.
  await second.waitForTimeout(1300);
  await second.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Privacy" }).click();
  await expect(second.getByText("3 images are saved here now.")).toBeVisible();
  await second.getByRole("button", { name: "Clear saved work" }).click();
  await expect(second.getByText("No images are saved here now.")).toBeVisible();
  const left = await second.evaluate(
    () =>
      new Promise<string[]>((done, fail) => {
        const request = indexedDB.open("loadout");
        request.onerror = () => fail(request.error);
        request.onsuccess = () => {
          const keys = request.result.transaction("drafts").objectStore("drafts").getAllKeys();
          keys.onsuccess = () => done(keys.result.map(String));
        };
      }),
  );
  expect(left.filter((key) => /^batch(~|$|-file-)/.test(key))).toEqual([]);
  await second.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Compressor" }).click();
  await pressed(second, 3);
  expect((await names(second))[0]).toBe("fjord-cabins.jpg");
  expect(others).toEqual([]);
});

test("forgets settings and recipes at once when asked to", async ({ page }) => {
  await open(page);
  await page.getByRole("radio", { name: "JPEG" }).check();
  await page.getByRole("button", { name: "Save as a recipe" }).click();
  await page.getByRole("textbox", { name: "Name of the recipe" }).fill("Shop tiles");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Shop tiles" })).toBeVisible();
  await page.getByRole("contentinfo").getByRole("link", { name: "Privacy" }).click();
  await page.getByRole("button", { name: "Clear settings and recipes" }).click();
  // A recipe is something somebody made, so there is a way back.
  const stored = () => page.evaluate(() => localStorage.getItem("imagepress:recipes:v1") ?? "");
  expect(await stored()).not.toContain("Shop tiles");
  await page.locator(".k-toast").getByRole("button", { name: "Undo" }).click();
  expect(await stored()).toContain("Shop tiles");
  await page.getByRole("button", { name: "Clear settings and recipes" }).click();
  await page.goBack();
  // The images are something else, with a button of their own.
  await expect(rows(page)).toHaveCount(2);
  await expect(page.getByRole("radio", { name: "Original" })).toBeChecked();
  await expect(page.getByRole("button", { name: "Shop tiles" })).toHaveCount(0);
});

/** The colour at one place of a file, in the numbers of Display P3. */
const colourAt = (page: Page, file: Buffer, x: number, y: number) =>
  page.evaluate(
    async ({ data, x, y }) => {
      const picture = await createImageBitmap(new Blob([Uint8Array.from(atob(data), (letter) => letter.charCodeAt(0))]));
      const context = new OffscreenCanvas(picture.width, picture.height).getContext("2d", { colorSpace: "display-p3" });
      context?.drawImage(picture, 0, 0);
      return [...(context?.getImageData(x, y, 1, 1).data ?? [])];
    },
    { data: file.toString("base64"), x, y },
  );

test("keeps the wide colours of a photo", async ({ page }) => {
  await page.goto("/compress/");
  await expect(rows(page)).toHaveCount(3);
  // Half of it is a red that the usual range does not hold; the other half has many colours.
  const photo = Buffer.from(
    await page.evaluate(async () => {
      const canvas = new OffscreenCanvas(480, 320);
      const context = canvas.getContext("2d", { colorSpace: "display-p3" });
      if (!context) throw new Error("This browser has no wide canvas.");
      context.fillStyle = "color(display-p3 1 0 0)";
      context.fillRect(0, 0, 480, 320);
      for (let i = 0; i < 4800; i += 1) {
        context.fillStyle = `color(display-p3 ${0.4 + ((i * 37) % 101) / 202} ${((i * 53) % 97) / 240} ${((i * 29) % 89) / 200})`;
        context.fillRect(240 + (i % 60) * 4, Math.floor(i / 60) * 4, 4, 4);
      }
      const bytes = new Uint8Array(await (await canvas.convertToBlob({ type: "image/jpeg", quality: 1 })).arrayBuffer());
      return btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(""));
    }),
    "base64",
  );
  expect(isWide(photo)).toBe(true);
  await add(page, { name: "poppies.jpg", mimeType: "image/jpeg", buffer: photo });
  await expect(rows(page)).toHaveCount(1);
  await page.getByRole("radio", { name: "Set the quality" }).check();
  for (const [format, told] of [["JPEG", "Quality 80"], ["WebP", "JPEG to WebP"], ["PNG", "188 colours"]]) {
    await page.getByRole("radio", { name: format, exact: true }).check();
    await expect(rows(page).first()).toContainText(told, { timeout: 30_000 });
    const { bytes } = await saved(page, () => rows(page).first().getByRole("button", { name: /^Download/ }).click());
    expect(isWide(bytes), format).toBe(true);
    const [red, green] = await colourAt(page, bytes, 60, 160);
    // Brought into the usual range it would be 234 and 51.
    expect(red, format).toBeGreaterThan(245);
    expect(green, format).toBeLessThan(25);
  }
});

test("says what it leaves out and what went wrong", async ({ page }) => {
  await page.goto("/compress/");
  await expect(rows(page)).toHaveCount(3);
  const broken: Sample = { name: "torn.jpg", mimeType: "image/jpeg", buffer: Buffer.from("ffd8ffe000104a46494600010100000100010000ffdb0043000806", "hex") };
  await add(page, harbour(), samples.text(), broken);
  await expect(page.getByText("1 file skipped: not a supported image")).toBeVisible();
  await expect(page.getByText("notes.txt")).toBeVisible();
  await expect(rows(page)).toHaveCount(2);
  await pressed(page, 1);
  const torn = rows(page).nth(1);
  await expect(torn).toHaveAttribute("data-status", "failed");
  await expect(torn.getByRole("button", { name: "Try again" })).toBeVisible();
  await torn.locator(".row-main").click();
  await expect(page.locator(".slit-room").getByRole("alert")).toBeVisible();
  await settle(page, 300);
  await shoot(page, "dock-failed");
  // What failed is not part of the sum or of the download.
  await expect(page.getByRole("button", { name: "Download", exact: true })).toBeEnabled();

  await page.getByRole("button", { name: "Clear the list" }).click();
  await expect(page.getByRole("heading", { name: "Drop images here" })).toBeVisible();
  await settle(page, 300);
  await shoot(page, "dock-empty");
  await page.locator(".k-toast").getByRole("button", { name: "Undo" }).click();
  await expect(rows(page)).toHaveCount(2);
});

test("takes images that are dropped and pasted", async ({ page }) => {
  await page.goto("/compress/");
  await expect(rows(page)).toHaveCount(3);
  const hand = async (kind: "drop" | "paste", sample: Sample) =>
    page.evaluate(
      ({ kind, name, type, data }) => {
        const files = new DataTransfer();
        files.items.add(new File([Uint8Array.from(atob(data), (letter) => letter.charCodeAt(0))], name, { type }));
        if (kind === "paste") document.body.dispatchEvent(new ClipboardEvent("paste", { clipboardData: files, bubbles: true, cancelable: true }));
        else for (const step of ["dragenter", "dragover", "drop"]) document.body.dispatchEvent(new DragEvent(step, { dataTransfer: files, bubbles: true, cancelable: true }));
      },
      { kind, name: sample.name, type: sample.mimeType, data: sample.buffer.toString("base64") },
    );
  await hand("drop", harbour());
  await expect(rows(page)).toHaveCount(1);
  await hand("paste", { ...lamp(), name: "image.png" });
  await expect(rows(page)).toHaveCount(2);
  expect(await names(page)).toEqual(["harbour.png", "pasted-1.png"]);
});

test("converts, resizes and names files as asked", async ({ page }) => {
  await open(page);
  await page.getByRole("radio", { name: "JPEG" }).check();
  await page.getByRole("combobox", { name: "Resize mode" }).selectOption({ label: "Exact size" });
  await page.getByRole("textbox", { name: "Width", exact: true }).fill("300");
  await page.getByRole("textbox", { name: "Height", exact: true }).fill("200");
  const pattern = page.getByRole("textbox", { name: "Pattern" });
  await pattern.fill("{number}-{name}-{wide}");
  await expect(page.getByText("{wide} means nothing here, so it stays as it is.")).toBeVisible();
  await pattern.fill("{number}-{name}-");
  await page.getByRole("group", { name: "Put into the pattern" }).getByRole("button", { name: "Width" }).click();
  await expect(pattern).toHaveValue("{number}-{name}-{width}");
  await expect(pattern).toBeFocused();
  await expect(page.locator(".name-example")).toContainText("01-harbour-300.jpg");
  await pressed(page, 2);
  await expect(rows(page).first()).toContainText("PNG to JPEG");
  const { bytes } = await saved(page, () => page.getByRole("button", { name: "Download ZIP (2)" }).click());
  const files = Object.entries(unzipSync(bytes)).map(([name, data]) => ({ name, bytes: Buffer.from(data) }));
  expect(files.map(({ name }) => name)).toEqual(["01-harbour-300.jpg", "02-lamp-300.jpg"]);
  for (const file of files) expect(sizeOf(file.bytes)).toEqual([300, 200]);
});

test("finds the best format for each image", async ({ page }) => {
  test.setTimeout(150_000);
  // The link of the home page: the samples, each in the format that suits it.
  await page.goto("/compress/?sample=1&format=best");
  await pressed(page, 3);
  expect(new URL(page.url()).search).toBe("");
  await expect(page.getByRole("radio", { name: "Best for each image" })).toBeChecked();
  await page.getByRole("tab", { name: "This image" }).click();
  await expect(page.locator(".tried li")).toHaveCount(3);
  await settle(page, 300);
  await shoot(page, "dock-best");

  await add(page, harbour(), lamp());
  await expect(rows(page)).toHaveCount(2);
  await pressed(page, 2);
  const trials = page.locator(".tried li");
  await expect(trials).toHaveText([/^JPEG/, /^WebP/, /^PNG/]);
  const all = await weightsOf(page, ".tried");
  expect((await weightsOf(page, ".bar-after"))[0]).toBe(Math.min(...all));
  // A picture with see-through places is never tried as a JPEG.
  await rows(page).nth(1).locator(".row-main").click();
  await expect(trials).toHaveText([/^WebP/, /^PNG/]);

  // Under a limit the one that looks best wins, and the list says how alike each one is.
  await page.getByRole("tab", { name: "All images" }).click();
  await page.getByRole("radio", { name: "Hit a size" }).check();
  await page.getByRole("textbox", { name: "Keep each file under" }).fill("30");
  await expect.poll(async () => Math.max(...(await weightsOf(page, ".bar-after"))), { timeout: 60_000 }).toBeLessThanOrEqual(30_000);
  await pressed(page, 2);
  await page.getByRole("tab", { name: "This image" }).click();
  await expect(trials.first()).toContainText("similarity");
  await settle(page, 200);
  await shoot(page, "dock-best-size");
  const { bytes } = await saved(page, () => page.getByRole("button", { name: "Download ZIP (2)" }).click());
  const files = Object.entries(unzipSync(bytes));
  expect(files).toHaveLength(2);
  for (const [name, data] of files) {
    expect(kindOf(Buffer.from(data)), name).toBe(endingOf(name));
    expect(data.length, name).toBeLessThanOrEqual(30_000);
  }
});

test("takes whole folders", async ({ page }, info) => {
  const shop = path.join(info.outputDir, "shop");
  mkdirSync(path.join(shop, "more"), { recursive: true });
  const write = (name: string, buffer: Buffer) => writeFileSync(path.join(shop, name), buffer);
  write("tile 10.png", harbour().buffer);
  write("tile 9.png", lamp().buffer);
  write("prices.csv", Buffer.from("tile,price"));
  write("more/last.png", png(200, 200).buffer);
  await page.goto("/compress/");
  await expect(rows(page)).toHaveCount(3);
  await page.locator("input[data-folder]").setInputFiles(shop);
  await expect(rows(page)).toHaveCount(3);
  await expect.poll(() => names(page)).toEqual(["last.png", "tile 9.png", "tile 10.png"]);
  await expect(page.locator(".k-toast")).toHaveCount(0);
  await pressed(page, 3);

  /** Drops a folder as a browser hands it over. */
  const drop = (files: string[]) =>
    page.evaluate(
      ({ files, data }) => {
        const file = (name: string) => new File([Uint8Array.from(atob(data), (letter) => letter.charCodeAt(0))], name);
        const inside = files.map((name) => ({ isFile: true, isDirectory: false, name, file: (done: (file: File) => void) => done(file(name)) }));
        const portions: unknown[][] = [inside, []];
        const folder = { isFile: false, isDirectory: true, name: "folder", createReader: () => ({ readEntries: (done: (entries: unknown[]) => void) => done(portions.shift() ?? []) }) };
        const event = new DragEvent("drop", { bubbles: true, cancelable: true });
        Object.defineProperty(event, "dataTransfer", { value: { types: ["Files"], files: [], items: [{ kind: "file", webkitGetAsEntry: () => folder }] } });
        document.body.dispatchEvent(event);
      },
      { files, data: png(120, 90).buffer.toString("base64") },
    );
  await drop(["read me.txt"]);
  await expect(page.getByText("There are no images in this folder.")).toBeVisible();
  await drop(["b.png", "read me.txt", "a.png"]);
  await expect(rows(page)).toHaveCount(5);
  expect((await names(page)).slice(3)).toEqual(["a.png", "b.png"]);
});

test("takes more than a hundred images at once", async ({ page }) => {
  test.setTimeout(180_000);
  const problems = watch(page);
  await page.goto("/compress/");
  await pressed(page, 3);
  type Held = { held: File[]; seen: { longest: number } };
  const many = Array.from({ length: 120 }, (_, i) => png(240, 160, (x, y) => [128 + 90 * Math.sin((x + i) / 9), 120 + 80 * Math.sin((y - i) / 7), (i * 53) % 256, 255], `tile ${i + 1}.png`));
  // The files lie ready in the page, because handing them over is the work of the test.
  await page.evaluate(
    (files) => {
      const held = files.map(({ name, data }) => new File([Uint8Array.from(atob(data), (one) => one.charCodeAt(0))], name, { type: "image/png" }));
      const seen = { longest: 0 };
      Object.assign(window, { held, seen });
      new PerformanceObserver((list) => {
        for (const { duration } of list.getEntries()) seen.longest = Math.max(seen.longest, Math.round(duration));
      }).observe({ entryTypes: ["longtask"] });
    },
    many.map(({ name, buffer }) => ({ name, data: buffer.toString("base64") })),
  );
  const run = async () => {
    await page.waitForTimeout(500);
    const start = Date.now();
    await page.evaluate(() => {
      const { held, seen } = window as unknown as Held;
      seen.longest = 0;
      const bag = new DataTransfer();
      for (const file of held) bag.items.add(file);
      const field = document.querySelector("input[data-images]") as HTMLInputElement;
      field.files = bag.files;
      field.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await expect(rows(page)).toHaveCount(120);
    const listed = Date.now() - start;
    await expect(page.locator('.row[data-status="done"]')).toHaveCount(120, { timeout: 60_000 });
    return { listed, done: Date.now() - start, longest: await page.evaluate(() => (window as unknown as Held).seen.longest) };
  };
  const tries = [await run()];
  await page.getByRole("button", { name: "Clear the list" }).click();
  await expect(rows(page)).toHaveCount(0);
  tries.push(await run());
  report("many", tries);
  // The page answers while all that goes on, and the list does not weigh it down. Other tests run on the
  // same machine at the same time, so the quieter of the two tries says what the app itself takes.
  expect(Math.min(...tries.map(({ longest }) => longest))).toBeLessThan(1000);
  await rows(page).nth(60).scrollIntoViewIfNeeded();
  await settle(page, 400);
  await shoot(page, "dock-many");
  const weight = await total(page);
  const { bytes } = await saved(page, () => page.getByRole("button", { name: "Download ZIP (120)" }).click());
  const files = Object.entries(unzipSync(bytes));
  expect(files).toHaveLength(120);
  expect(files.reduce((sum, [, data]) => sum + data.length, 0)).toBe(weight);
  expect(problems).toEqual([]);
});

test("presses a photo of fifty megapixels", async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto("/compress/");
  await expect(rows(page)).toHaveCount(3);
  // As large as the main camera of a newer phone makes them.
  const photo = Buffer.from(
    await page.evaluate(async () => {
      const canvas = new OffscreenCanvas(8160, 6120);
      const context = canvas.getContext("2d");
      if (!context) throw new Error("No canvas");
      const sky = context.createLinearGradient(0, 0, 0, 6120);
      sky.addColorStop(0, "#8fb4d8");
      sky.addColorStop(1, "#223344");
      context.fillStyle = sky;
      context.fillRect(0, 0, 8160, 6120);
      for (let i = 0; i < 40_000; i += 1) {
        context.fillStyle = `hsl(${(i * 47) % 360} 50% ${30 + ((i * 13) % 40)}%)`;
        context.fillRect((i * 7919) % 8160, (i * 104_729) % 6120, 6 + (i % 30), 6 + (i % 17));
      }
      const url = await new Promise<string>((done) => {
        const reader = new FileReader();
        reader.onload = () => done(String(reader.result));
        void canvas.convertToBlob({ type: "image/jpeg", quality: 0.95 }).then((blob) => reader.readAsDataURL(blob));
      });
      return url.slice(url.indexOf(",") + 1);
    }),
    "base64",
  );
  expect(sizeOf(photo)).toEqual([8160, 6120]);
  const start = Date.now();
  await add(page, { name: "tower.jpg", mimeType: "image/jpeg", buffer: photo });
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).first()).toHaveAttribute("data-status", "done", { timeout: 120_000 });
  report("large", { before: photo.length, after: await total(page), done: Date.now() - start });
  // Seen small, quality 21 would do. Close up it shows, so the press stops well above that.
  const strength = Number(/Quality (\d+)/.exec(await rows(page).first().innerText())?.[1]);
  expect(strength).toBeGreaterThan(50);
  await settle(page, 400);
  await shoot(page, "dock-fifty");
  const { bytes } = await saved(page, () => page.getByRole("button", { name: "Download", exact: true }).click());
  expect(sizeOf(bytes)).toEqual([8160, 6120]);
  expect(bytes.length).toBeLessThan(photo.length);
});

test("leaves an animation whole when it can, and says so when it cannot", async ({ page }) => {
  await page.goto("/compress/");
  await expect(rows(page)).toHaveCount(3);
  // Two frames, packed the way encoders do it, around a picture the browser wrote.
  const still = Buffer.from(
    await page.evaluate(async () => {
      const canvas = new OffscreenCanvas(64, 48);
      // Without see-through places the file holds nothing but the picture.
      const context = canvas.getContext("2d", { alpha: false });
      if (context) context.fillStyle = "#d9301f";
      context?.fillRect(8, 8, 30, 20);
      const bytes = new Uint8Array(await (await canvas.convertToBlob({ type: "image/webp", quality: 0.5 })).arrayBuffer());
      return btoa(String.fromCharCode(...bytes));
    }),
    "base64",
  );
  const size = [63, 0, 0, 47, 0, 0];
  const frame = Uint8Array.from([0, 0, 0, 0, 0, 0, ...size, 100, 0, 0, 0, ...pictureIn(still)]);
  const film = webp(["VP8X", Uint8Array.from([2, 0, 0, 0, ...size])], ["ANIM", new Uint8Array(6)], ["ANMF", frame], ["ANMF", frame]);
  await add(page, { name: "wave.webp", mimeType: "image/webp", buffer: Buffer.from(film) }, { name: "wave.gif", mimeType: "image/gif", buffer: Buffer.from(gif(2)) });
  await expect(rows(page)).toHaveCount(2);
  await expect(rows(page).first()).toContainText("Animation, left as it was", { timeout: 30_000 });
  await expect(rows(page).nth(1)).toContainText("Only the first frame was kept", { timeout: 30_000 });
  const { name, bytes } = await saved(page, () => rows(page).first().getByRole("button", { name: /^Download/ }).click());
  expect(name).toBe("wave-min.webp");
  expect(bytes.equals(Buffer.from(film))).toBe(true);

  await page.getByRole("radio", { name: "JPEG" }).check();
  await expect(rows(page).first()).toContainText("WebP to JPEG");
  await expect(rows(page).first()).toContainText("Only the first frame was kept");
});

test("makes a set of widths with its markup", async ({ page }) => {
  await open(page);
  await page.getByRole("radio", { name: "WebP" }).check();
  await page.getByRole("switch", { name: "Make a set for a web page" }).check();
  const widths = page.getByRole("textbox", { name: "Widths in pixels" });
  await widths.fill("320, 160, 9999, 160");
  await widths.blur();
  await expect(widths).toHaveValue("160, 320");
  await pressed(page, 2);
  await expect(page.getByRole("button", { name: "Download ZIP (2)" })).toBeEnabled({ timeout: 30_000 });
  await page.getByRole("tab", { name: "This image" }).click();
  await expect(page.locator(".files li")).toHaveCount(3);
  await settle(page, 200);
  await shoot(page, "dock-widths");
  await page.getByRole("button", { name: "Copy the markup" }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain("harbour-min-160w.webp 160w");
  const { bytes } = await saved(page, () => page.getByRole("button", { name: "Download ZIP (2)" }).click());
  const files = unzipSync(bytes);
  expect(Object.keys(files).sort()).toEqual(["harbour-min-160w.webp", "harbour-min-320w.webp", "harbour-min-720w.jpg", "lamp-min-160w.webp", "lamp-min-320w.webp", "lamp-min-400w.png", "pictures.html"]);
  const markup = Buffer.from(files["pictures.html"]).toString();
  expect(markup).toContain('<source\n    type="image/webp"');
  expect(markup).toContain('src="lamp-min-400w.png"');
});

test("gives every width of a set the quality it needs", async ({ page }) => {
  await open(page);
  await page.getByRole("radio", { name: "WebP" }).check();
  await page.getByRole("switch", { name: "Make a set for a web page" }).check();
  const widths = page.getByRole("textbox", { name: "Widths in pixels" });
  await widths.fill("320, 720");
  await widths.blur();
  await expect(page.getByRole("button", { name: "Download ZIP (2)" })).toBeEnabled({ timeout: 60_000 });
  await pressed(page, 2);
  const files = page.locator(".files li");
  const weigh = async () => {
    await page.getByRole("tab", { name: "This image" }).click();
    await expect(files).toHaveCount(3);
    const found = (await files.locator("b").allTextContents()).map(Number.parseFloat);
    await page.getByRole("tab", { name: "All images" }).click();
    return found;
  };
  const [narrow, wide] = await weigh();
  const strength = /Quality (\d+)/.exec(await rows(page).first().innerText())?.[1] ?? "";
  expect(strength).not.toBe("");

  // The same quality for all widths: the wide file stays as it is, the narrow one gets lighter and would look worse.
  await page.getByRole("radio", { name: "Set the quality" }).check();
  await page.getByRole("textbox", { name: "Quality", exact: true }).fill(strength);
  await page.getByRole("textbox", { name: "Quality", exact: true }).blur();
  await expect.poll(async () => (await weigh())[0], { timeout: 30_000 }).toBeLessThan(narrow * 0.9);
  await expect(rows(page).first()).toContainText(`Quality ${strength}`);
  expect((await weigh())[1]).toBe(wide);
});

test("keeps words sharp and skies smooth", async ({ page }) => {
  await page.goto("/compress/");
  await pressed(page, 3);
  // A sunset without a cloud, with the fine noise that keeps it smooth.
  await add(
    page,
    png(900, 600, (x, y) => {
      const noise = (((x * 7919 + y * 104_729) * 48_271) % 233) / 233 - 0.5;
      return [38 + y * 0.3 + noise, 44 + y * 0.17 + noise, 92 + y * 0.02 + noise, 255];
    }, "sunset.png"),
  );
  await expect(rows(page)).toHaveCount(1);
  await page.getByRole("radio", { name: "JPEG" }).check();
  await expect(rows(page).first()).toContainText("PNG to JPEG", { timeout: 30_000 });
  await pressed(page, 1);
  const strengthOf = async (row: number) => Number(/Quality (\d+)/.exec(await rows(page).nth(row).innerText())?.[1]);
  // Quality 30 leaves a sky of steps.
  expect(await strengthOf(0)).toBeGreaterThan(50);

  await page.goto("/compress/?sample=table");
  await expect(rows(page).first()).toContainText("tide-table");
  await expect(rows(page).first()).toContainText("PNG to JPEG", { timeout: 60_000 });
  await pressed(page, 1);
  // Seen small, quality 30 would do, with dirt around every letter.
  expect(await strengthOf(0)).toBeGreaterThan(60);
  await settle(page, 200);
  await shoot(page, "dock-words");
});

test("waits for the word when live update is off", async ({ page }) => {
  await open(page);
  const before = await total(page);
  await page.getByRole("switch", { name: "Live update" }).uncheck();
  await page.getByRole("radio", { name: "JPEG" }).check();
  await expect(page.getByText("Settings changed. 2 images still use the old ones.")).toBeVisible();
  await expect(rows(page).first()).toContainText("Old settings");
  expect(await total(page)).toBe(before);
  await settle(page, 200);
  await shoot(page, "dock-stale");
  await page.getByRole("button", { name: "Apply settings" }).click();
  await expect(rows(page).first()).toContainText("PNG to JPEG", { timeout: 30_000 });
  await expect(page.getByText("Settings changed.")).toHaveCount(0);
});

test("keeps settings under a name", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Thumbnail" }).click();
  await expect(page.getByRole("button", { name: "Thumbnail" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("radio", { name: "JPEG" }).check();
  await expect(page.getByRole("button", { name: "Thumbnail" })).toHaveAttribute("aria-pressed", "false");
  const keep = page.getByRole("button", { name: "Save as a recipe" });
  await keep.click();
  await expect(page.getByRole("textbox", { name: "Name of the recipe" })).toBeFocused();
  // Escape takes the form away, and the keyboard goes on where it was.
  await page.keyboard.press("Escape");
  await expect(page.getByRole("textbox", { name: "Name of the recipe" })).toHaveCount(0);
  await expect(keep).toBeFocused();
  await page.keyboard.press("Enter");
  await page.getByRole("textbox", { name: "Name of the recipe" }).fill("  Shop   tiles ");
  await page.keyboard.press("Enter");
  const own = page.getByRole("button", { name: "Shop tiles" });
  await expect(own).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "Rename" })).toBeFocused();
  await page.getByRole("button", { name: "Web", exact: true }).click();
  await page.reload();
  await own.click();
  await expect(page.getByRole("radio", { name: "JPEG" })).toBeChecked();

  const { name, bytes } = await saved(page, () => page.getByRole("button", { name: "Export" }).click());
  expect(name).toBe("imagepress-recipes.json");
  expect(JSON.parse(bytes.toString()).recipes).toMatchObject([{ name: "Shop tiles", settings: { format: "jpeg", resize: { mode: "exact", width: 320 } } }]);
  const bring = (content: Buffer) => page.locator('input[aria-label="Import recipes"]').setInputFiles({ name: "recipes.json", mimeType: "application/json", buffer: content });
  await bring(bytes);
  await expect(page.getByText("You have these recipes already.")).toBeVisible();
  await bring(Buffer.from("no recipe at all"));
  await expect(page.getByText("This file holds no recipes.")).toBeVisible();

  await page.getByRole("button", { name: "Rename" }).click();
  await page.getByRole("textbox", { name: "Name of the recipe" }).fill("Shelf tiles");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.getByRole("button", { name: "Shelf tiles" })).toHaveCount(0);
  await page.locator(".k-toast").getByRole("button", { name: "Undo" }).click();
  await expect(page.getByRole("button", { name: "Shelf tiles" })).toHaveAttribute("aria-pressed", "true");
});

test("puts the list in order, as a step that can be taken back", async ({ page }) => {
  await page.goto("/compress/");
  await pressed(page, 3);
  const sort = page.getByRole("combobox", { name: "Sort the list" });
  const came = ["fjord-cabins.jpg", "tide-table.png", "shoal-poster.svg"];
  expect(await names(page)).toEqual(came);
  await sort.selectOption({ label: "By name" });
  await expect.poll(() => names(page)).toEqual(["fjord-cabins.jpg", "shoal-poster.svg", "tide-table.png"]);
  // It is a deed and not a state, and nothing goes on the press again for it.
  await expect(sort).toHaveValue("");
  await expect(page.locator('.row[data-status="done"]')).toHaveCount(3);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect.poll(() => names(page)).toEqual(came);

  await page.keyboard.press("ControlOrMeta+k");
  await page.getByRole("combobox", { name: "Search or run a command" }).fill("least");
  await page.keyboard.press("Enter");
  const left = () => rows(page).evaluateAll((all) => all.map((row) => Number(row.querySelector<HTMLElement>(".bar-after")?.style.getPropertyValue("--share")) / Number(row.querySelector<HTMLElement>(".bar-before")?.style.getPropertyValue("--share"))));
  await expect.poll(async () => (await left()).every((share, index, all) => !index || share <= all[index - 1])).toBe(true);
  await sort.selectOption({ label: "Heaviest first" });
  await expect.poll(async () => (await weightsOf(page, ".bar-after")).every((weight, index, all) => !index || weight <= all[index - 1])).toBe(true);
});

test("shows the picture large, with the list below it", async ({ page }) => {
  await page.goto("/compress/");
  await pressed(page, 3);
  const height = () => page.locator(".slit-stage").evaluate((element) => element.clientHeight);
  const before = await height();
  const large = page.getByRole("button", { name: "Large picture" });
  await large.click();
  await expect(large).toHaveAttribute("aria-pressed", "true");
  expect(await height()).toBeGreaterThan(before * 1.8);
  // It ends exactly where the scale begins.
  const [tools, bed] = [await page.locator(".slit-tools").boundingBox(), await page.locator(".dock-bed").boundingBox()];
  expect(Math.abs((tools?.y ?? 0) + (tools?.height ?? 0) - (bed?.y ?? 0))).toBeLessThan(2);
  await settle(page, 300);
  await shoot(page, "dock-large");
  await page.keyboard.press("j");
  await expect(page.locator(".slit-name")).toHaveText("tide-table.png");
  await expect(large).toHaveAttribute("aria-pressed", "true");
  // Whoever chooses from the list gets it back beside the picture.
  await rows(page).first().locator(".row-main").click();
  await expect(large).toHaveAttribute("aria-pressed", "false");
  expect(await height()).toBe(before);
  await page.keyboard.press("f");
  await expect(large).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("f");
  await expect(large).toHaveAttribute("aria-pressed", "false");
});

test("remembers how far down each page of the settings was", async ({ page }) => {
  await open(page);
  const settings = page.locator(".side-scroll");
  const place = () => settings.evaluate((element) => Math.round(element.scrollTop));
  await settings.evaluate((element) => element.scrollTo(0, 400));
  expect(await place()).toBe(400);
  await page.getByRole("tab", { name: "This image" }).click();
  expect(await place()).toBe(0);
  await page.getByRole("tab", { name: "All images" }).click();
  expect(await place()).toBe(400);
});

test("keeps messages in sight while the settings are open on a phone", async ({ browser }) => {
  const context = await browser.newContext({ viewport: sizes.phone, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  await open(page);
  await page.getByRole("button", { name: "Settings", exact: true }).tap();
  await page.getByRole("button", { name: "Save as a recipe" }).tap();
  await page.getByRole("textbox", { name: "Name of the recipe" }).fill("Shop tiles");
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "Delete", exact: true }).tap();
  const undo = page.locator(".k-toast").filter({ hasText: "Recipe deleted" }).getByRole("button", { name: "Undo" });
  await expect(undo).toBeVisible();
  await settle(page, 400);
  await shoot(page, "dock-phone-message");
  // This fails when the sheet lies on top of it.
  await undo.tap();
  await expect(page.getByRole("button", { name: "Shop tiles", includeHidden: true })).toHaveAttribute("aria-pressed", "true");
  await context.close();
});

test("counts what it has taken off, once for each image", async ({ page }) => {
  await open(page);
  const label = page.getByText(/taken off 2 images on this device since/);
  await saved(page, () => page.getByRole("button", { name: "Download ZIP (2)" }).click());
  await expect(label).toBeVisible();
  const said = await label.locator("..").textContent();
  await saved(page, () => page.getByRole("button", { name: "Download ZIP (2)" }).click());
  await expect(label.locator("..")).toHaveText(said ?? "");
  await page.getByRole("button", { name: "Set the counter to zero" }).click();
  await expect(label).toHaveCount(0);
  await page.locator(".k-toast").filter({ hasText: "The counter is at zero" }).getByRole("button", { name: "Undo" }).click();
  await expect(label.locator("..")).toHaveText(said ?? "");
});
