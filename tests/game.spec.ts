import { expect, test } from "@playwright/test";

test("walks to housing and keeps a room edit after reload", async ({ page }) => {
  await page.goto("/lab/explore");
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

  await page.reload();
  await expect(itemSelect.locator("option")).toHaveCount(initialCount + 1);
  await itemSelect.selectOption(added);
  await expect(page.getByRole("button", { name: "Warna 1", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByLabel("Kolom", { exact: true })).toHaveValue("5");
  await expect(page.getByLabel("Baris", { exact: true })).toHaveValue("5");
});
