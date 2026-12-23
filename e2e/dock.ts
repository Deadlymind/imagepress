// The dock as a test uses it: what goes in, what the rows say, and the files that come out.
import { readFileSync } from "node:fs";
import { expect, type Page } from "@playwright/test";
import { png, type Sample } from "./samples";
import { watch } from "./site";

export const rows = (page: Page) => page.locator(".rows-list > .row");
export const total = (page: Page) => page.locator(".bed-weight").evaluate((element) => Number((element as HTMLElement).dataset.weight));
export const add = (page: Page, ...files: Sample[]) => page.locator("input[data-images]").setInputFiles(files);
export async function pressed(page: Page, count: number): Promise<void> {
  await expect(page.locator('.row[data-status="done"]')).toHaveCount(count, { timeout: 60_000 });
}
export async function saved(page: Page, act: () => Promise<void>): Promise<{ name: string; bytes: Buffer }> {
  const [download] = await Promise.all([page.waitForEvent("download"), act()]);
  return { name: download.suggestedFilename(), bytes: readFileSync(await download.path()) };
}
export const sizeOf = (bytes: Buffer) => {
  if (bytes.subarray(1, 4).toString() === "PNG") return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
  // JPEG: the first frame header.
  for (let at = 2; at < bytes.length; at += 2 + bytes.readUInt16BE(at + 2)) if ([0xc0, 0xc1, 0xc2].includes(bytes[at + 1])) return [bytes.readUInt16BE(at + 7), bytes.readUInt16BE(at + 5)];
  throw new Error("No size");
};

/** Two small pictures with enough in them that quality matters. */
export const harbour = () => png(720, 480, (x, y) => [128 + 90 * Math.sin(x / 9 + y / 31), 120 + 80 * Math.sin(y / 7), 150 + 60 * Math.cos((x + y) / 13), 255], "harbour.png");
export const lamp = () => png(400, 600, (x, y) => [255 - Math.hypot(x - 200, y - 200) / 2, 180 + 40 * Math.sin(y / 5), 70 + (x * y) % 40, x < 40 ? 0 : 255], "lamp.png");

/** Opens the dock with two pictures of one's own on it. */
export async function open(page: Page): Promise<string[]> {
  const problems = watch(page);
  await page.goto("/compress/");
  await expect(rows(page)).toHaveCount(3);
  await add(page, harbour(), lamp());
  await expect(rows(page)).toHaveCount(2);
  await pressed(page, 2);
  return problems;
}
export const names = (page: Page) => page.locator(".row-words strong").allTextContents();
export const weightsOf = (page: Page, where: string) => page.locator(`${where} [data-weight]`).evaluateAll((all) => all.map((one) => Number((one as HTMLElement).dataset.weight)));
/** What a file is, by its first bytes. */
export const kindOf = (bytes: Buffer) => (bytes.subarray(0, 3).toString("hex") === "ffd8ff" ? "jpg" : bytes.subarray(1, 4).toString() === "PNG" ? "png" : bytes.subarray(8, 12).toString() === "WEBP" ? "webp" : "unknown");
export const endingOf = (name: string) => name.slice(name.lastIndexOf(".") + 1);
