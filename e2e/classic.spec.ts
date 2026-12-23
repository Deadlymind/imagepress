// Settings that people choose in one design and look for in the other. Runs with both designs behind the real web server.
import { expect, type Page, test } from "@playwright/test";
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
