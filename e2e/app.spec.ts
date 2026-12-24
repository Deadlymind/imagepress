// The main journeys of ImagePress, in the built site and with the real encoders.
import { readFileSync } from "node:fs";
import { type Download, expect, type Page, test } from "@playwright/test";
import { unzipSync } from "fflate";
import { png, samples } from "./samples";
import { overflow, settle, shoot, sizes, watch } from "./site";

const slider = (page: Page) => page.getByRole("slider", { name: "Quality of the photo" });
const quality = async (page: Page) => Number(await slider(page).getAttribute("aria-valuenow"));
const weightOf = (page: Page) => page.locator(".bed-weight").evaluate((element) => Number((element as HTMLElement).dataset.weight));
const widthOfTitle = (page: Page) => page.locator("h1").evaluate((element) => Number(getComputedStyle(element).fontVariationSettings.match(/[\d.]+/)?.[0]));

/** Waits until the press has found its place by itself. */
async function atRest(page: Page): Promise<void> {
  await expect.poll(() => weightOf(page), { timeout: 30_000 }).toBeLessThan(1_500_000);
  await expect(page.locator(".bed .text-btn")).toHaveAttribute("aria-busy", "false", { timeout: 30_000 });
}

test.describe("the press on the home page", () => {
  test("comes down by itself to where the photo still looks the same", async ({ page }) => {
    const problems = watch(page);
    await page.goto("/");
    await atRest(page);
    const found = await quality(page);
    expect(found).toBeGreaterThan(40);
    expect(found).toBeLessThan(92);
    // The figures belong to the place where the plate stands, and they stay.
    await expect(page.locator(".bed-facts")).toContainText(new RegExp(`quality ${found}, similarity 9[89]\\.\\d`));
    const weight = await weightOf(page);
    await page.waitForTimeout(1500);
    expect([await quality(page), await weightOf(page)]).toEqual([found, weight]);
    await settle(page, 500);
    await shoot(page, "press-found");
    // The picture for the README.
    await page.setViewportSize(sizes.desktop);
    await settle(page, 500);
    await shoot(page, "press-rest");
    expect(problems).toEqual([]);
  });

  test("never shows the figures of one quality beside another", async ({ page }) => {
    // Written down at every change: the quality on the handle, the one the figures speak of, and the weight.
    await page.addInitScript(() => {
      const seen: { handle: number; told: number | null; weight: number; text: string }[] = [];
      Object.assign(window, { seen });
      const look = () => {
        const [handle, figure, facts] = [".grip", ".bed-weight", ".bed-facts"].map((place) => document.querySelector<HTMLElement>(place));
        if (!handle || !figure || !facts) return;
        const text = facts.textContent ?? "";
        const told = /quality (\d+)/.exec(text);
        const next = { handle: Number(handle.getAttribute("aria-valuenow")), told: told && Number(told[1]), weight: Number(figure.dataset.weight), text };
        if (JSON.stringify(next) !== JSON.stringify(seen.at(-1))) seen.push(next);
      };
      new MutationObserver(look).observe(document, { subtree: true, childList: true, characterData: true, attributes: true });
    });
    await page.goto("/");
    await atRest(page);
    const seen = await page.evaluate(() => (window as unknown as { seen: { handle: number; told: number | null; weight: number; text: string }[] }).seen);
    const [untouched] = seen;
    // One weight for each quality, and none before the first is known.
    const weights = new Map<number, number>();
    for (const { handle, told, weight, text } of seen) {
      if (told === null) {
        expect(weight).toBe(untouched.weight);
        // The plate is on its way down already.
        if (handle < 95) expect(text).toContain("Working it out");
      } else {
        expect(weights.get(told) ?? weight, `quality ${told}`).toBe(weight);
        weights.set(told, weight);
      }
    }
    expect(weights.size).toBeGreaterThan(1);
    expect(seen.at(-1)?.told).toBe(seen.at(-1)?.handle);
  });

  test("follows the keyboard, and the weight follows the plate", async ({ page }) => {
    await page.goto("/");
    await atRest(page);
    const [start, wide] = [await weightOf(page), await widthOfTitle(page)];
    const first = await quality(page);
    await slider(page).focus();
    await page.keyboard.press("ArrowDown");
    await expect(slider(page)).toHaveAttribute("aria-valuenow", String(first - 1));
    await page.keyboard.press("End");
    await expect(slider(page)).toHaveAttribute("aria-valuenow", "5");
    await expect.poll(() => weightOf(page)).toBeLessThan(start / 2);
    await expect.poll(() => widthOfTitle(page)).toBeLessThan(wide - 20);
    await page.waitForTimeout(500);
    await shoot(page, "press-down");
    const light = await weightOf(page);
    await page.keyboard.press("Home");
    await expect(slider(page)).toHaveAttribute("aria-valuenow", "95");
    await expect.poll(() => weightOf(page)).toBeGreaterThan(light * 3);
    await page.waitForTimeout(500);
    await shoot(page, "press-up");
  });

  test("can be dragged with a mouse, anywhere on the plate", async ({ page }) => {
    await page.goto("/");
    await atRest(page);
    const before = await quality(page);
    const plate = await page.locator(".plate").boundingBox();
    if (!plate) throw new Error("There is no plate.");
    await page.mouse.move(plate.x + 200, plate.y + 30);
    await page.mouse.down();
    await page.mouse.move(plate.x + 200, plate.y + 110, { steps: 12 });
    await shoot(page, "press-held");
    await page.mouse.up();
    const after = await quality(page);
    expect(after).toBeLessThan(before - 5);
    // The file on show belongs to the place where the plate stands.
    await expect.poll(() => page.locator(".bed-facts").textContent()).toContain("lighter");
    await expect.poll(() => weightOf(page)).toBeLessThan(1_000_000);
  });

  test("lets go of the photo when the page is left halfway", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator(".bed .text-btn")).toHaveAttribute("aria-busy", "true");
    await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "FAQ" }).click();
    await page.waitForURL("**/faq/");
    await page.waitForTimeout(1500);
    expect(page.workers()).toHaveLength(0);
  });

  test("starts nothing for a page that was left while its pictures were loading", async ({ page }) => {
    await page.route("**/samples/**", async (route) => {
      await new Promise((done) => setTimeout(done, 1500));
      await route.continue().catch(() => undefined);
    });
    await page.goto("/");
    await page.locator(".contest").scrollIntoViewIfNeeded();
    await page.waitForTimeout(400);
    await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "FAQ" }).click();
    await page.waitForURL("**/faq/");
    await page.waitForTimeout(3000);
    expect(page.workers()).toHaveLength(0);
  });

  test("keeps the photo in its place, however far the plate is down", async ({ page }) => {
    await page.goto("/");
    await atRest(page);
    for (const size of [sizes.phone, { width: 768, height: 1024 }, sizes.desktop, { width: 1920, height: 1080 }]) {
      await page.setViewportSize(size);
      const heights: number[][] = [];
      // From the widest letters to the narrowest.
      for (const key of ["Home", "End"]) {
        await slider(page).focus();
        await page.keyboard.press(key);
        await page.waitForTimeout(500);
        heights.push(await page.locator(":is(.plate, .slit)").evaluateAll((all) => all.map((one) => (one as HTMLElement).offsetHeight)));
      }
      expect(heights[1], `${size.width} px`).toEqual(heights[0]);
    }
  });

  test("can be dragged with a finger on a phone", async ({ browser }) => {
    const context = await browser.newContext({ viewport: sizes.phone, hasTouch: true, isMobile: true });
    const page = await context.newPage();
    await page.goto("/");
    await atRest(page);
    const before = await quality(page);
    const grip = await slider(page).boundingBox();
    if (!grip) throw new Error("There is no grip.");
    const client = await context.newCDPSession(page);
    const x = grip.x + grip.width / 2;
    const y = grip.y + grip.height / 2;
    await client.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    for (let step = 1; step <= 8; step += 1) await client.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y + step * 5 }] });
    await client.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    expect(await quality(page)).toBeLessThan(before - 5);
    expect(await page.evaluate(() => scrollY)).toBe(0);
    await page.waitForTimeout(600);
    await shoot(page, "press-phone");
    await context.close();
  });
});

test("the home page works out its figures on the spot", async ({ page }) => {
  test.setTimeout(120_000);
  const problems = watch(page);
  await page.goto("/");
  await atRest(page);

  // Names and widths stand there before anything is pressed. At the end the files have to bear them out.
  const code = page.locator(".markup code");
  const promised = await code.textContent();
  expect(promised).toContain("fjord-cabins-480w.webp 480w");

  await page.locator(".contest").scrollIntoViewIfNeeded();
  const lanes = page.locator(".lanes li");
  // One lane for each format this browser can write: Chrome has no AVIF encoder and says so once.
  await expect(page.locator('.lanes [data-state="done"]')).toHaveCount(3, { timeout: 60_000 });
  await expect(page.getByText("This browser cannot write AVIF, so it is not offered.")).toBeVisible();
  const weights = await lanes.locator("[data-weight]").evaluateAll((all) => all.map((one) => Number((one as HTMLElement).dataset.weight)));
  // A lossless PNG of a photo is far heavier than everything else.
  expect(Math.max(...weights)).toBe(weights.at(-1));
  await page.waitForTimeout(500);
  await shoot(page, "home-contest");
  await page.getByRole("radio", { name: "A screenshot" }).check({ force: true });
  await expect(page.locator('.lanes [data-state="done"]')).toHaveCount(3, { timeout: 60_000 });
  await page.waitForTimeout(500);
  await shoot(page, "home-contest-screenshot");

  await page.locator(".luggage").scrollIntoViewIfNeeded();
  const notes = page.getByRole("table");
  await expect(notes.getByRole("row", { name: /Place/ })).toContainText("67.9021° N, 14.0039° E", { timeout: 30_000 });
  await expect(notes.getByRole("row", { name: /Place/ })).toContainText("Gone");
  await expect(notes.getByRole("row", { name: /Serial number/ })).toContainText("PS9-004417");
  await page.waitForTimeout(300);
  await shoot(page, "home-luggage");
  // Nobody looks into a drawing for notes, so nothing is said about them either.
  await page.getByLabel("Check a photo of yours").setInputFiles(samples.svg());
  await expect(page.locator(".manifest-none")).toHaveText("Notes in SVG files are not read here. The pressed file carries none.", { timeout: 30_000 });

  await page.locator(".spread").scrollIntoViewIfNeeded();
  await expect(page.locator(".nest-size em")).toHaveCount(4, { timeout: 60_000 });
  expect(await code.textContent()).toBe(promised);
  await page.getByRole("button", { name: "Copy the markup" }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('<source\n    type="image/webp"');
  await shoot(page, "home-spread");
  await shoot(page, "home-all", true);
  expect(problems).toEqual([]);
});

const rows = (page: Page) => page.locator(".rows-list > .row");
const total = (page: Page) => page.locator(".bed-weight").evaluate((element) => Number((element as HTMLElement).dataset.weight));
/** Waits until so many images are pressed and none is on the press any more. */
async function pressed(page: Page, count: number): Promise<void> {
  await expect(page.locator('.row[data-status="done"]')).toHaveCount(count, { timeout: 90_000 });
  await expect(rows(page)).toHaveCount(count);
}
async function saved(page: Page, act: () => Promise<void>): Promise<{ name: string; bytes: Buffer }> {
  const [download] = await Promise.all([page.waitForEvent("download"), act()]);
  return { name: download.suggestedFilename(), bytes: readFileSync(await (download as Download).path()) };
}
test.describe("without a connection", () => {
  test.use({ serviceWorkers: "allow" });
  test("presses and saves as before", async ({ page, context }) => {
    test.setTimeout(150_000);
    await page.goto("/compress/");
    await page.waitForFunction(() => document.documentElement.dataset.offline === "ready", undefined, { timeout: 50_000 });
    await context.setOffline(true);
    await page.goto("/");
    await atRest(page);
    await expect(page.locator(".bed-facts")).toContainText("similarity");
    await page.goto("/compress/");
    await pressed(page, 3);
    await page.locator("input[data-images]").setInputFiles(png(480, 320, undefined, "ferry.png"));
    await pressed(page, 1);
    const { name, bytes } = await saved(page, () => page.getByRole("button", { name: "Download", exact: true }).click());
    expect(name).toBe("ferry-min.png");
    expect(bytes.subarray(1, 4).toString()).toBe("PNG");
  });
});

const filesIn = (zip: Buffer) => Object.entries(unzipSync(zip)).map(([name, bytes]) => ({ name, bytes: Buffer.from(bytes) }));

test.describe("the dock", () => {
  test("opens with samples, weighs them and saves a ZIP without their notes", async ({ page }) => {
    test.setTimeout(150_000);
    const problems = watch(page);
    await page.goto("/compress/");
    await pressed(page, 3);
    const weight = await total(page);
    expect(weight).toBeGreaterThan(100_000);
    expect(weight).toBeLessThan(1_200_000);
    await expect(rows(page).first()).toContainText("Place removed");
    await settle(page, 500);
    await shoot(page, "dock-done");
    // The scale is as tall as what stands on it, also after a walk down the page.
    await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
    await page.waitForTimeout(300);
    await page.evaluate(() => scrollTo(0, 0));
    await page.waitForTimeout(300);
    const heights = await page.locator(".dock-bed").evaluate((bed) => [(bed as HTMLElement).offsetHeight, [...bed.children].reduce((sum, child) => sum + (child as HTMLElement).offsetHeight, 0)]);
    expect(heights[0]).toBe(heights[1]);

    const { name, bytes } = await saved(page, () => page.getByRole("button", { name: "Download ZIP (3)" }).click());
    expect(name).toBe("imagepress-3-images.zip");
    const files = filesIn(bytes);
    expect(files.map((file) => file.name)).toEqual(["fjord-cabins-min.jpg", "tide-table-min.png", "shoal-poster-min.png"]);
    // The huge figure is what the files really weigh.
    expect(files.reduce((sum, file) => sum + file.bytes.length, 0)).toBe(weight);
    const [photo, table] = files;
    expect(photo.bytes.subarray(0, 3).toString("hex")).toBe("ffd8ff");
    for (const word of ["Pinhole", "Olive Aperture", "Exif", "xpacket"]) expect(photo.bytes.includes(word), `${word} is gone`).toBe(false);
    expect(table.bytes.subarray(1, 4).toString()).toBe("PNG");
    await expect(page.getByText("Saved imagepress-3-images.zip")).toBeVisible();
    expect(problems).toEqual([]);
  });

  test("goes back and forth, and keeps the work for the next visit", async ({ page }) => {
    test.setTimeout(150_000);
    await page.goto("/compress/?sample=photo");
    await pressed(page, 1);
    // One image has one original.
    await expect(page.locator(".dock-bed")).toContainText(/lighter than the original(?!s)/);
    const kept = await total(page);
    await page.getByRole("radio", { name: "Set the quality" }).check();
    await page.getByRole("textbox", { name: "Quality", exact: true }).fill("25");
    await expect.poll(() => total(page), { timeout: 30_000 }).toBeLessThan(kept / 1.5);
    await pressed(page, 1);
    const light = await total(page);
    await expect(rows(page).first()).toContainText("Quality 25");

    // One step for the number, one for the way to press.
    await page.keyboard.press("Escape");
    await page.locator("h1").click();
    await page.keyboard.press("ControlOrMeta+z");
    await page.keyboard.press("ControlOrMeta+z");
    await expect(page.getByRole("radio", { name: "Keep the look" })).toBeChecked();
    await expect.poll(() => total(page)).toBe(kept);
    await page.getByRole("button", { name: "Redo" }).click();
    await page.keyboard.press("ControlOrMeta+Shift+z");
    await expect.poll(() => total(page), { timeout: 30_000 }).toBe(light);

    await page.getByRole("textbox", { name: "Pattern" }).fill("cabins-{width}");
    await page.waitForTimeout(1500);
    await page.reload();
    await pressed(page, 1);
    expect(await total(page)).toBe(light);
    const { name, bytes } = await saved(page, () => page.keyboard.press("ControlOrMeta+s"));
    expect(name).toBe("cabins-2400.jpg");
    expect(bytes.length).toBe(light);
  });

  test("takes the photo over from the home page as it was pressed there", async ({ page }) => {
    test.setTimeout(120_000);
    await page.goto("/");
    await atRest(page);
    await slider(page).focus();
    await page.keyboard.press("PageDown");
    await expect.poll(async () => (await page.locator(".bed-facts").textContent())?.includes("similarity")).toBe(true);
    await page.waitForTimeout(1500);
    const [wanted, weight] = [await quality(page), await weightOf(page)];
    await page.getByRole("link", { name: "Open this photo in the compressor" }).click();
    await page.waitForURL("**/compress/**");
    await pressed(page, 1);
    await expect(rows(page).first()).toContainText(`Quality ${wanted}, for this image alone`);
    expect(await total(page)).toBe(weight);
    expect(new URL(page.url()).search).toBe("");

    await page.getByRole("tab", { name: "This image" }).click();
    const notes = page.getByRole("table");
    await expect(notes.getByRole("row", { name: /Place/ })).toContainText("67.9021° N, 14.0039° E");
    await expect(notes.getByRole("row", { name: /Place/ })).toContainText("Gone");
    await settle(page, 300);
    await shoot(page, "dock-image");
  });

  test("can be used with the keyboard alone", async ({ page }) => {
    test.setTimeout(120_000);
    await page.goto("/compress/");
    await pressed(page, 3);
    await page.keyboard.press("Tab");
    await page.keyboard.press("Enter");
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Add images" })).toBeFocused();

    const line = page.getByRole("slider", { name: "Comparison position" });
    await expect(line).toHaveText("Drag to compare");
    await line.focus();
    await page.keyboard.press("Home");
    await expect(line).toHaveAttribute("aria-valuenow", "0");
    await page.keyboard.press("PageUp");
    await page.keyboard.press("ArrowRight");
    await expect(line).toHaveAttribute("aria-valuenow", "12");
    // Whoever has moved it knows what it is for.
    await expect(line.getByText("Drag to compare")).toBeHidden();

    const names = page.locator(".row-main");
    await names.first().focus();
    await page.keyboard.press("ArrowDown");
    await expect(names.nth(1)).toBeFocused();
    await expect(names.nth(1)).toHaveAttribute("aria-current", "true");
    await expect(page.locator(".slit-name")).toHaveText("tide-table.png");
    await page.keyboard.press("k");
    await expect(page.locator(".slit-name")).toHaveText("fjord-cabins.jpg");
    await names.nth(1).focus();
    await page.keyboard.press("Delete");
    await expect(rows(page)).toHaveCount(2);
    // The one that moved up has the focus now.
    await expect(names.nth(1)).toBeFocused();
    await expect(names.nth(1)).toContainText("shoal-poster.svg");
    await page.keyboard.press("ControlOrMeta+z");
    await pressed(page, 3);
    const { name } = await saved(page, () => page.keyboard.press("ControlOrMeta+s"));
    expect(name).toBe("imagepress-3-images.zip");
  });

  test("works on a phone, with the settings in a sheet", async ({ browser }) => {
    test.setTimeout(150_000);
    const context = await browser.newContext({ viewport: sizes.phone, hasTouch: true, isMobile: true });
    const page = await context.newPage();
    const problems = watch(page);
    await page.goto("/compress/");
    await pressed(page, 3);
    await settle(page, 400);
    await shoot(page, "dock-phone");
    await page.getByRole("button", { name: "Settings", exact: true }).tap();
    const sheet = page.getByRole("complementary", { name: "Settings" });
    await expect(sheet).toBeVisible();
    await sheet.getByText("Hit a size").tap();
    await sheet.getByRole("button", { name: "100\u00a0KB" }).tap();
    await page.waitForTimeout(400);
    await shoot(page, "dock-phone-settings");
    await sheet.getByRole("button", { name: "Close the settings" }).tap();
    await expect(sheet).toBeHidden();
    await pressed(page, 3);
    await expect.poll(async () => Math.max(...(await page.locator(".bar-after [data-weight]").evaluateAll((all) => all.map((one) => Number((one as HTMLElement).dataset.weight))))), { timeout: 60_000 }).toBeLessThanOrEqual(100_000);
    await pressed(page, 3);
    expect(await overflow(page)).toEqual([]);
    await page.evaluate(() => scrollTo(0, 330));
    await settle(page, 300);
    await shoot(page, "dock-phone-list");
    const { bytes } = await saved(page, () => page.getByRole("button", { name: "Download ZIP (3)" }).tap());
    for (const file of filesIn(bytes)) expect(file.bytes.length).toBeLessThanOrEqual(100_000);
    expect(problems).toEqual([]);
    await context.close();
  });
});

test("shows every image of the list on a phone held sideways", async ({ page }) => {
  for (const [width, height] of [
    [568, 320],
    [667, 375],
    [844, 390],
  ]) {
    await page.setViewportSize({ width, height });
    await page.goto("/compress/?sample=1");
    const rows = page.locator(".rows-list > .row");
    await expect(rows).toHaveCount(3);
    for (const row of await rows.all()) {
      const seen = await row.evaluate((one) => {
        one.scrollIntoView({ block: "center", behavior: "instant" });
        const { left, right, top, bottom } = one.getBoundingClientRect();
        const hit = document.elementFromPoint((left + right) / 2, Math.min((top + bottom) / 2, top + 40));
        return !!hit && one.contains(hit);
      });
      expect(seen, `a row at ${width} × ${height}`).toBe(true);
    }
  }
});
