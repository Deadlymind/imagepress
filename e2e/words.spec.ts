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
/** Beyond what most people have: large screens, a small laptop under its browser bars, and a phone on its side. */
const EDGES = [
  { width: 2560, height: 1440 },
  { width: 1920, height: 1080 },
  { width: 1366, height: 640 },
  { width: 844, height: 390 },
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
  if (name === "home") {
    // The plate moves only once the photo is there; the untouched photo weighs two megabytes.
    await expect.poll(() => page.locator(".bed-weight").evaluate((element) => Number((element as HTMLElement).dataset.weight)), { timeout: 30_000 }).toBeLessThan(1_500_000);
    await expect(page.locator(".bed .text-btn")).toHaveAttribute("aria-busy", "false", { timeout: 30_000 });
  } else await expect(page.locator('.row[data-status="done"]')).toHaveCount(3, { timeout: 60_000 });
}

/** Words that are torn, cut off or on top of each other, at the places where the room is short. */
async function cramped(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const found: string[] = [];
    const box = (selector: string) => document.querySelector(selector)?.getBoundingClientRect();
    const name = box(".beam-name span");
    if (!name || name.height > 40) found.push("the name of the app breaks");
    const [before, after] = [box(".tag-before"), box(".tag-after")];
    if (before && after && before.right > after.left) found.push("the labels on the picture overlap");
    const [title, plate] = [document.querySelector<HTMLElement>(".dock-title"), box(".dock-plate")];
    if (title && plate) {
      const { top, bottom } = title.getBoundingClientRect();
      if (top < plate.top - 1 || bottom > plate.bottom + 1 || title.scrollWidth > title.clientWidth + 1 || title.scrollHeight > title.clientHeight + 3) found.push("the title is cut off");
    }
    const photo = box(".slit");
    if (photo && photo.height < 149) found.push(`only ${Math.round(photo.height)} pixels are left for the photo`);
    for (const button of document.querySelectorAll<HTMLElement>(":is(.bed, .dock-bed) .btn")) if (button.offsetHeight > 76) found.push(`too many lines on a button: ${button.innerText}`);
    const sheet = document.querySelector<HTMLElement>(".side-scroll");
    if (sheet && sheet.scrollWidth > sheet.clientWidth + 1) found.push("the settings scroll sideways");
    return found;
  });
}

/** Everything that does not fit on one of the screens. */
async function misfits(page: Page, picture: string, prepare?: (page: Page) => Promise<void>): Promise<string[]> {
  const list: string[] = [];
  for (const screen of SCREENS) {
    await page.setViewportSize(screen);
    await prepare?.(page);
    await settle(page, 350);
    for (const found of [...(await overflow(page)), ...(await cramped(page))]) list.push(`${screen.width}: ${found}`);
    await shoot(page, `${picture}-${screen.width}`);
    // The settings are a sheet there, with the most words of the whole site.
    const settings = page.locator(".bed-settings");
    if (screen.width !== 390 || !(await settings.count())) continue;
    await settings.click();
    await prepare?.(page);
    await settle(page, 350);
    for (const found of await cramped(page)) list.push(`sheet: ${found}`);
    await shoot(page, `${picture}-sheet`);
    await page.keyboard.press("Escape");
  }
  return list;
}

for (const { name, address } of PAGES) {
  test(`${name} fits on very large and very low screens`, async ({ page }) => {
    test.setTimeout(120_000);
    const list: string[] = [];
    for (const screen of EDGES) {
      await page.setViewportSize(screen);
      await page.goto(address);
      await ready(page, name);
      await settle(page, 600);
      // On its side a phone has no room for a tall photo; there the page scrolls.
      for (const found of [...(await overflow(page)), ...(screen.height > 500 ? await cramped(page) : [])]) list.push(`${screen.width}: ${found}`);
      await shoot(page, `edge-${name}-${screen.width}`);
    }
    expect(list).toEqual([]);
  });

  test(`${name} has room for words that are 40 percent longer`, async ({ page }) => {
    test.setTimeout(120_000);
    const words = Object.fromEntries(dictionary().map((key) => [key, longer(key)]));
    await page.route("**/locales/fr.json*", (route) => route.fulfill({ json: words }));
    await page.addInitScript(() => localStorage.setItem("loadout.language", "fr"));
    await page.goto(address);
    await ready(page, name);
    expect(await misfits(page, `long-${name}`, stretch)).toEqual([]);
  });

  test(`${name} fits in German and Arabic`, async ({ page }) => {
    test.setTimeout(120_000);
    const problems = watch(page);
    const list: string[] = [];
    for (const lang of ["de", "ar"]) {
      await page.goto(`${address}?lang=${lang}`);
      await expect(page.locator("html")).toHaveAttribute("lang", lang);
      await ready(page, name);
      list.push(...(await misfits(page, `${lang}-${name}`)));
    }
    expect(list).toEqual([]);
    expect(problems).toEqual([]);
  });
}
