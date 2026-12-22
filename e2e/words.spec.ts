// The layout under longer words, as many languages have them, and from right to left, on every kind of screen.
import { expect, type Page, test } from "@playwright/test";
import { dictionary, overflow, settle, shoot, watch } from "./site";

const SCREENS = [
  { width: 1440, height: 900 },
  { width: 1024, height: 768 },
  { width: 768, height: 1024 },
  { width: 390, height: 844 },
  { width: 360, height: 740 },
];
const PAGES = [
  { name: "home", address: "/" },
  { name: "dock", address: "/compress/" },
];
/** Marks a text that is long already. It has no width. */
const MARK = "\u2060";
const longer = (text: string) => `${text} ${text.slice(0, Math.ceil(text.length * 0.4)).replace(/[{}|=]/g, "")}${MARK}`;

/** Makes the texts longer that have no translation yet. */
async function stretch(page: Page): Promise<void> {
  await page.evaluate((mark) => {
    const skip = "script, style, pre, code, [translate=no]:not(html), [data-user-content], .ld-lang, .beam-name";
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const texts: Text[] = [];
    for (let node = walker.nextNode(); node; node = walker.nextNode()) texts.push(node as Text);
    for (const node of texts) {
      const text = node.data.trim();
      if (node.data.includes(mark) || node.parentElement?.closest(skip) || !/\p{Ll}{3,}/u.test(text)) continue;
      node.data = `${node.data} ${text.slice(0, Math.ceil(text.length * 0.4))}${mark}`;
    }
  }, MARK);
}

/** Waits until the page has worked out its figures. */
async function ready(page: Page, name: string): Promise<void> {
  if (name === "home") await expect(page.locator(".bed .text-btn")).toHaveAttribute("aria-busy", "false", { timeout: 30_000 });
  else await expect(page.locator('.row[data-status="done"]')).toHaveCount(3, { timeout: 60_000 });
}

/** Everything that sticks out sideways on any of the screens. */
async function wideAt(page: Page, picture: string): Promise<string[]> {
  const wide: string[] = [];
  for (const screen of SCREENS) {
    await page.setViewportSize(screen);
    await settle(page, 350);
    for (const found of await overflow(page)) wide.push(`${screen.width}: ${found}`);
    await shoot(page, `${picture}-${screen.width}`);
  }
  return wide;
}

for (const { name, address } of PAGES) {
  test(`${name} has room for words that are 40 percent longer`, async ({ page }) => {
    test.setTimeout(120_000);
    const words = Object.fromEntries(dictionary().map((key) => [key, longer(key)]));
    await page.route("**/locales/fr.json*", (route) => route.fulfill({ json: words }));
    await page.addInitScript(() => localStorage.setItem("loadout.language", "fr"));
    await page.goto(address);
    await ready(page, name);
    await stretch(page);
    expect(await wideAt(page, `long-${name}`)).toEqual([]);
  });

  test(`${name} fits in German and Arabic`, async ({ page }) => {
    test.setTimeout(120_000);
    const problems = watch(page);
    const wide: string[] = [];
    for (const lang of ["de", "ar"]) {
      await page.goto(`${address}?lang=${lang}`);
      await expect(page.locator("html")).toHaveAttribute("lang", lang);
      await ready(page, name);
      wide.push(...(await wideAt(page, `${lang}-${name}`)));
    }
    expect(wide).toEqual([]);
    expect(problems).toEqual([]);
  });
}
