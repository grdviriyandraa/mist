import { expect, test } from "@playwright/test";

test("keeps the grabbed corner of a large rug under the pointer", async ({ page }) => {
  await page.goto("/lab/build/workspace", { waitUntil: "domcontentloaded" });
  const select = page.getByRole("combobox", { name: "Objek di kamar" });
  await select.selectOption("f-rug-3-4");
  const canvas = page.locator("canvas");
  await canvas.scrollIntoViewIfNeeded();
  const bounds = await canvas.boundingBox();
  if (!bounds) throw new Error("Room canvas is out of view.");
  await page.mouse.move(bounds.x + bounds.width * 489 / 1100, bounds.y + bounds.height * 436 / 670);
  await page.mouse.down();
  await page.mouse.move(bounds.x + bounds.width * 489 / 1100, bounds.y + bounds.height * 482 / 670, { steps: 8 });
  await expect(canvas).toHaveAttribute("data-cursor", "moving");
  await expect(page.getByLabel("Kolom", { exact: true })).toHaveValue("3");
  await page.mouse.up();
  await expect(page.getByLabel("Kolom", { exact: true })).toHaveValue("4");
  await expect(page.getByLabel("Baris", { exact: true })).toHaveValue("5");
  await page.getByRole("button", { name: /Batal$/ }).click();
  await expect(page.getByLabel("Kolom", { exact: true })).toHaveValue("3");
  await expect(page.getByLabel("Baris", { exact: true })).toHaveValue("4");

  await select.selectOption("");
  await canvas.click({ position: { x: bounds.width * 286 / 1100, y: bounds.height * 358 / 670 } });
  await expect(select).toHaveValue("");
  await canvas.click({ position: { x: bounds.width * 259 / 1100, y: bounds.height * 358 / 670 } });
  await expect(select).toHaveValue("f-plant-0-6");
});

test("rotates the sofa while held and keeps blocked placements out of history", async ({ page }) => {
  await page.goto("/lab/build/workspace", { waitUntil: "domcontentloaded" });
  await expect(page.getByText("Ruang pribadi", { exact: true })).toBeVisible();
  const canvas = page.locator("canvas");
  await canvas.scrollIntoViewIfNeeded();
  const bounds = await canvas.boundingBox();
  if (!bounds) throw new Error("Room canvas is out of view.");
  const point = (x: number, y: number) => ({ x: bounds.x + bounds.width * x / 1100, y: bounds.y + bounds.height * y / 670 });
  const sofa = point(551, 299);
  const blocked = point(445, 215);
  await page.mouse.move(sofa.x, sofa.y);
  await page.mouse.down();
  await page.mouse.move(blocked.x, blocked.y, { steps: 5 });
  await expect(page.getByText("Posisi terhalang.", { exact: true })).toBeVisible();
  await page.mouse.up();
  await expect(page.getByRole("button", { name: /Batal$/ })).toBeDisabled();

  const place = point(566, 367);
  await page.mouse.move(sofa.x, sofa.y);
  await page.mouse.down();
  await page.mouse.move(place.x, place.y, { steps: 5 });
  await expect(canvas).toHaveAttribute("data-cursor", "moving");
  await page.keyboard.press("r");
  await page.mouse.up();
  await expect(page.getByText(/1 × 2 petak/)).toBeVisible();
  await expect(page.getByLabel("Kolom", { exact: true })).toHaveValue("4");
  await expect(page.getByLabel("Baris", { exact: true })).toHaveValue("3");
  await page.getByRole("button", { name: /Batal$/ }).click();
  await expect(page.getByText(/2 × 1 petak/)).toBeVisible();
  await expect(page.getByLabel("Kolom", { exact: true })).toHaveValue("2");
});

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
  await page.mouse.move(bounds.x + bounds.width * 535 / 1100, bounds.y + bounds.height * 450 / 670);
  await page.mouse.down();
  await page.mouse.move(bounds.x + bounds.width * 581 / 1100, bounds.y + bounds.height * 473 / 670, { steps: 7 });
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

  await page.getByRole("button", { name: "Atur rencana tabungan" }).click();
  await expect(page).toHaveURL(/\/app\/plan\/utama\?from=room$/);
  await expect(page.getByText("Estimasi furnitur sekali beli", { exact: true })).toBeVisible();
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Kembali ke kamar" }).click();
  await expect(page).toHaveURL(/\/lab\/build\/workspace\?from=bank$/);
  await expect(items.locator("option", { hasText: /^Lampu / })).toHaveCount(2);

  await page.goto("/lab/build/apartment", { waitUntil: "domcontentloaded" });
  await expect(page.getByText("Apartemen Nusa", { exact: true })).toBeVisible();
  await expect(items.locator("option", { hasText: /^Kasur / })).toHaveCount(1);
  await expect(items.locator("option", { hasText: /^Meja kerja / })).toHaveCount(0);
  await expect(items.locator("option", { hasText: /^Lampu / })).toHaveCount(1);

  await page.goto("/lab/build/workspace", { waitUntil: "domcontentloaded" });
  await expect(items.locator("option")).toHaveCount(original + 1);
  await expect(items.locator("option", { hasText: /^Lampu / })).toHaveCount(2);
});

test("each tab keeps its room, furnishing estimate, and banking persona through reload", async ({ page, context }) => {
  await page.goto("/lab/build/workspace");
  await page.getByRole("button", { name: "Tanaman", exact: true }).click();
  await page.getByRole("button", { name: "Letakkan", exact: true }).click();
  await expect(page.getByText("Tata letak disimpan.", { exact: true })).toBeVisible();
  const studioItems = page.getByRole("combobox", { name: "Objek di kamar" });
  const editedItem = await studioItems.inputValue();
  expect(editedItem).toMatch(/^item-/);

  await page.getByRole("button", { name: "Atur rencana tabungan" }).click();
  await expect(page.getByText("Dari tata letak Studio Kreator", { exact: true })).toBeVisible();

  const other = await context.newPage();
  try {
    await other.goto("/discover/creator");
    await other.getByRole("link", { name: "Mulai skenario" }).click();
    await other.goto("/lab/build/apartment");
    await other.getByRole("button", { name: "Atur rencana tabungan" }).click();
    await expect(other.getByText("Dari tata letak Apartemen Nusa", { exact: true })).toBeVisible();
    await expect(other.getByLabel("Proyeksi pendapatan bulanan")).toHaveValue("4800000");

    await page.reload();
    await expect(page.getByText("Dari tata letak Studio Kreator", { exact: true })).toBeVisible();
    await expect(page.getByText("Estimasi furnitur sekali beli", { exact: true }).locator("..")).toContainText("Rp3.075.000");
    await expect(page.getByLabel("Kebutuhan dan tagihan")).toHaveValue("4200000");
    await page.getByRole("button", { name: "Kembali ke kamar" }).click();
    await expect(page).toHaveURL(/\/lab\/build\/workspace\?from=bank$/);
    await studioItems.selectOption(editedItem);
    await expect(page.getByLabel("Kolom", { exact: true })).toHaveValue("5");
    await expect(page.getByLabel("Baris", { exact: true })).toHaveValue("5");

    await other.getByRole("navigation", { name: "Navigasi utama" }).getByRole("link", { name: "Ruang saya" }).click();
    await expect(other).toHaveURL(/\/lab\/build\/apartment\?from=bank$/);
    await expect(other.getByText("Apartemen Nusa", { exact: true })).toBeVisible();
  } finally {
    await other.close();
  }
});

test.describe("city conversations", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });

  test("follows a commuter's choices with keyboard and tap", async ({ page }) => {
    await page.goto("/lab/explore", { waitUntil: "domcontentloaded" });
    const commute = page.getByRole("button", { name: "Berapa lama waktu komuternya?" });
    await commute.press("Enter");
    await expect(page.getByRole("heading", { name: "Berapa lama waktu komuternya?" })).toBeFocused();
    await expect(page.getByText(/Kos Mandiri 22 menit\. Apartemen Nusa sekitar 12 menit/)).toBeVisible();
    await page.getByRole("button", { name: "Kembali ke pertanyaan" }).tap();
    await expect(commute).toBeFocused();

    await page.getByRole("button", { name: "Bagaimana menghitung biaya harian?" }).tap();
    await page.getByRole("button", { name: "Temui Sari di ruko" }).press("Enter");
    await expect(page.getByRole("heading", { name: "Sari · Pedagang" })).toBeFocused();
    await page.getByRole("button", { name: "Apa saja kebutuhan pokok?" }).tap();
    await expect(page.getByRole("heading", { name: "Apa saja kebutuhan pokok?" })).toBeFocused();
    await page.getByRole("button", { name: "Tinjau tagihan" }).tap();
    await expect(page).toHaveURL(/\/app\/payments\/utama$/);
  });
});
