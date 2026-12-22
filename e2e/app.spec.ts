// The main journeys of ImagePress, in the built site and with the real encoders.
import { expect, type Page, test } from "@playwright/test";
import { settle, shoot, sizes, watch } from "./site";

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
    await expect(page.locator(".bed-facts")).toContainText(/similarity 9[89]\.\d of 100/);
    await settle(page, 500);
    await shoot(page, "press-found");
    expect(problems).toEqual([]);
  });

  test("follows the keyboard, and the weight follows the plate", async ({ page }) => {
    await page.goto("/");
    await atRest(page);
    const [start, wide] = [await weightOf(page), await widthOfTitle(page)];
    await slider(page).focus();
    await page.keyboard.press("ArrowDown");
    await expect(slider(page)).toHaveAttribute("aria-valuenow", String((await quality(page)) || 0));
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

  await page.locator(".contest").scrollIntoViewIfNeeded();
  const lanes = page.locator(".lanes li");
  await expect(page.locator('.lanes [data-state="done"], .lanes [data-state="missing"]')).toHaveCount(4, { timeout: 60_000 });
  const weights = await lanes.locator("[data-weight]").evaluateAll((all) => all.map((one) => Number((one as HTMLElement).dataset.weight)));
  // A lossless PNG of a photo is far heavier than everything else.
  expect(Math.max(...weights)).toBe(weights.at(-1));
  await page.waitForTimeout(500);
  await shoot(page, "home-contest");
  await page.getByRole("radio", { name: "A screenshot" }).check({ force: true });
  await expect(page.locator('.lanes [data-state="done"], .lanes [data-state="missing"]')).toHaveCount(4, { timeout: 60_000 });
  await page.waitForTimeout(500);
  await shoot(page, "home-contest-screenshot");

  await page.locator(".luggage").scrollIntoViewIfNeeded();
  const notes = page.getByRole("table");
  await expect(notes.getByRole("row", { name: /Place/ })).toContainText("67.9021° N, 14.0039° E", { timeout: 30_000 });
  await expect(notes.getByRole("row", { name: /Place/ })).toContainText("Gone");
  await expect(notes.getByRole("row", { name: /Serial number/ })).toContainText("PS9-004417");
  await page.waitForTimeout(300);
  await shoot(page, "home-luggage");

  await page.locator(".spread").scrollIntoViewIfNeeded();
  await expect(page.locator(".markup code")).toContainText("fjord-cabins-480w.webp 480w", { timeout: 60_000 });
  await expect(page.locator(".nest-size em")).toHaveCount(4);
  await page.getByRole("button", { name: "Copy the markup" }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('<source\n    type="image/webp"');
  await shoot(page, "home-spread");
  await shoot(page, "home-all", true);
  expect(problems).toEqual([]);
});
