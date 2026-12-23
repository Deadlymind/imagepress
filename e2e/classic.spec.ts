// Settings that people choose in one design and look for in the other. Runs with both designs behind the real web server.
import { readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";
import { exifSegment, makeExif, withSegments } from "../scripts/exif.mjs";
import { listen, open, stored } from "./both/steps";

const underClassicName = async (page: Page) => (await stored(page))["local imagepress:settings:v1"];
const limit = (page: Page) => page.getByRole("textbox", { name: "Keep each file under" });

test("settings of the classic design are there in the new one, and stay as they were left there", async ({ page }) => {
  const faults = listen(page);
  await open(page, "/compress/", "classic");
  await page.getByRole("radio", { name: "Target size" }).click();
  await limit(page).fill("120");
  await page.getByRole("textbox", { name: "Text to add to file names" }).fill("-web");
  const first = await underClassicName(page);
  expect(JSON.parse(first)).toMatchObject({ mode: "target", targetKB: 120, naming: { mode: "suffix", text: "-web" } });

  // They arrive here, and what is chosen here is kept beside them.
  await open(page, "/compress/", "new");
  const pattern = page.getByRole("textbox", { name: "Pattern" });
  await expect(page.getByRole("radio", { name: "Hit a size" })).toBeChecked();
  await expect(limit(page)).toHaveValue("120");
  await expect(pattern).toHaveValue("{name}-web");
  await page.getByRole("radio", { name: "WebP", exact: true }).check();
  await limit(page).fill("90");
  await limit(page).press("Enter");
  await page.reload();
  await expect(page.getByRole("radio", { name: "WebP", exact: true })).toBeChecked();
  await expect(limit(page)).toHaveValue("90");
  // The classic design has its own, letter by letter.
  expect(await underClassicName(page)).toBe(first);

  // Later another choice over there: only that one comes along, and only once.
  await open(page, "/compress/", "classic");
  await expect(limit(page)).toHaveValue("120");
  await page.getByRole("textbox", { name: "Text to add to file names" }).fill("-small");
  await open(page, "/compress/", "new");
  await expect(pattern).toHaveValue("{name}-small");
  await expect(page.getByRole("radio", { name: "WebP", exact: true })).toBeChecked();
  await expect(limit(page)).toHaveValue("90");
  await pattern.fill("{name}-mine");
  await page.reload();
  await expect(pattern).toHaveValue("{name}-mine");
  expect(faults).toEqual([]);
});

test("clearing the settings on the privacy page clears them in both designs, and the way back is open", async ({ page }) => {
  const faults = listen(page);
  await open(page, "/compress/", "classic");
  await page.getByRole("textbox", { name: "Text to add to file names" }).fill("-web");
  const first = await underClassicName(page);
  await open(page, "/privacy/", "new");
  const clear = page.getByRole("button", { name: "Clear settings and recipes" });
  await clear.click();
  expect(await underClassicName(page)).toBeUndefined();
  await page.locator(".k-toast").getByRole("button", { name: "Undo" }).click();
  expect(await underClassicName(page)).toBe(first);
  await clear.click();
  await open(page, "/compress/", "classic");
  await expect(page.getByRole("textbox", { name: "Text to add to file names" })).toHaveValue("-min");
  expect(faults).toEqual([]);
});

test("a photo that is handed back as it was leaves its place behind in the classic design as well", async ({ page }) => {
  const faults = listen(page);
  await open(page, "/compress/", "classic");
  // So coarse already that pressing it once more would only make it heavier.
  const data = await page.evaluate(async () => {
    const canvas = new OffscreenCanvas(300, 200);
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) throw new Error("No canvas");
    for (let i = 0; i < 4000; i += 1) {
      context.fillStyle = `hsl(${70 + ((i * 47) % 70)} 45% ${20 + ((i * 13) % 50)}%)`;
      context.fillRect((i * 7919) % 300, (i * 104_729) % 200, 3 + (i % 11), 2 + (i % 7));
    }
    const bytes = new Uint8Array(await (await canvas.convertToBlob({ type: "image/jpeg", quality: 0.2 })).arrayBuffer());
    return btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(""));
  });
  const plain = Buffer.from(data, "base64");
  const noted = withSegments(plain, exifSegment(makeExif({ make: "Pinhole & Sons", author: "Olive Aperture", place: { latitude: 67.90214, longitude: 14.00387, altitude: 3 } })));
  await page.locator('input[type="file"]').first().setInputFiles({ name: "leaves.jpg", mimeType: "image/jpeg", buffer: noted });
  await expect(page.getByText("Already optimised")).toBeVisible();
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: /^Download leaves/ }).click()]);
  const bytes = readFileSync(await download.path());
  for (const word of ["Pinhole", "Olive"]) {
    expect(noted.includes(word)).toBe(true);
    expect(bytes.includes(word)).toBe(false);
  }
  // Nothing else is gone: it is the file from before the camera's notes were put in, byte by byte.
  expect(bytes.equals(plain)).toBe(true);
  expect(faults).toEqual([]);
});
