import { expect, test } from "@playwright/test";

test("walks to housing and keeps a room edit after reload", async ({ page }) => {
  await page.goto("/lab/explore", { waitUntil: "domcontentloaded" });
  await expect(page.getByText("Maya · Petugas stasiun")).toBeVisible();
  await page.getByRole("button", { name: "Hunian Nusa" }).click();
  await expect(page.getByText("Avatar sedang berjalan…")).toBeVisible();
  await expect(page.getByText("Arif · Pengelola hunian")).toBeVisible({ timeout: 8000 });
  await page.getByRole("radio", { name: /Apartemen Nusa/ }).check();
  await page.getByRole("button", { name: "Simpan skenario" }).click();
  await expect(page.getByRole("button", { name: "Skenario tersimpan" })).toBeVisible();

  await page.getByRole("button", { name: /Masuk ke kamar/ }).click();
  await expect(page).toHaveURL(/\/lab\/build\//);
  await expect(page.getByRole("heading", { name: "Katalog furnitur" })).toBeVisible();
  const itemSelect = page.getByLabel("Objek di kamar", { exact: true });
  const initialCount = await itemSelect.locator("option").count();
  await page.getByRole("button", { name: "Tanaman", exact: true }).click();
  await page.getByRole("button", { name: "Letakkan", exact: true }).click();
  await expect(itemSelect.locator("option")).toHaveCount(initialCount + 1);
  const added = await itemSelect.inputValue();
  expect(added).toBeTruthy();

  await page.getByRole("button", { name: "Putar", exact: true }).click();
  await page.getByRole("button", { name: "Warna 1", exact: true }).click();
  await expect(page.getByRole("button", { name: "Warna 1", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.getByLabel("Kolom", { exact: true }).selectOption("0");
  await page.getByLabel("Baris", { exact: true }).selectOption("0");
  await page.getByRole("button", { name: "Pindahkan", exact: true }).click();
  await expect(page.getByText("Posisi terhalang atau di luar ruang. Coba sel lain.")).toBeVisible();
  await expect(itemSelect.locator("option")).toHaveCount(initialCount + 1);

  const canvas = page.locator("canvas");
  await canvas.scrollIntoViewIfNeeded();
  const bounds = await canvas.boundingBox();
  if (!bounds) throw new Error("Room canvas is out of view.");
  await page.mouse.move(bounds.x + bounds.width * 535 / 1100, bounds.y + bounds.height * 435 / 670);
  await page.mouse.down();
  await page.mouse.move(bounds.x + bounds.width * 581 / 1100, bounds.y + bounds.height * 482 / 670, { steps: 7 });
  await page.mouse.up();
  await expect(page.getByLabel("Kolom", { exact: true })).toHaveValue("6");
  await expect(page.getByLabel("Baris", { exact: true })).toHaveValue("5");

  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(itemSelect.locator("option")).toHaveCount(initialCount + 1);
  await itemSelect.selectOption(added);
  await expect(page.getByRole("button", { name: "Warna 1", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByLabel("Kolom", { exact: true })).toHaveValue("6");
  await expect(page.getByLabel("Baris", { exact: true })).toHaveValue("5");
});

test("keeps workspace and apartment layouts separate on a narrow viewport", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/lab/explore", { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Hunian Nusa" }).click();
  await expect(page.getByText("Arif · Pengelola hunian")).toBeVisible();
  await page.goto("/lab/build/workspace", { waitUntil: "domcontentloaded" });
  await expect(page.getByText("Studio Kreator", { exact: true })).toBeVisible();
  const items = page.getByLabel("Objek di kamar", { exact: true });
  await expect(items.locator("option", { hasText: /^Meja kerja / })).toHaveCount(1);
  const original = await items.locator("option").count();
  const catalogueButton = page.getByRole("button", { name: "Lampu", exact: true });
  await catalogueButton.focus();
  await catalogueButton.press("Enter");
  const place = page.getByRole("button", { name: "Letakkan", exact: true });
  await place.focus();
  await place.press("Enter");
  await expect(items.locator("option")).toHaveCount(original + 1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

  await page.goto("/lab/build/apartment", { waitUntil: "domcontentloaded" });
  await expect(page.getByText("Apartemen Nusa", { exact: true })).toBeVisible();
  await expect(items.locator("option", { hasText: /^Kasur / })).toHaveCount(1);
  await expect(items.locator("option", { hasText: /^Meja kerja / })).toHaveCount(0);
  await expect(items.locator("option", { hasText: /^Lampu / })).toHaveCount(1);

  await page.goto("/lab/build/workspace", { waitUntil: "domcontentloaded" });
  await expect(items.locator("option")).toHaveCount(original + 1);
  await expect(items.locator("option", { hasText: /^Lampu / })).toHaveCount(2);
});
