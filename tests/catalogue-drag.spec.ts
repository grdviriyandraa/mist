import { expect, test } from "@playwright/test";

test("catalogue drag uses a transparent native image and places the canvas preview", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.addInitScript(() => {
    const original = DataTransfer.prototype.setDragImage;
    DataTransfer.prototype.setDragImage = function (this: DataTransfer, image, x, y) {
      original.call(this, image, x, y);
      if (!(image instanceof HTMLImageElement)) return;
      const sample = document.createElement("canvas");
      sample.width = sample.height = 1;
      const pixels = sample.getContext("2d")!;
      pixels.drawImage(image, 0, 0);
      const style = getComputedStyle(image);
      document.documentElement.dataset.dragImage = [
        image.naturalWidth, image.naturalHeight, pixels.getImageData(0, 0, 1, 1).data[3],
        style.backgroundColor, style.boxShadow,
      ].join("|");
    };
  });
  await page.goto("/lab/build/workspace", { waitUntil: "domcontentloaded" });
  const plant = page.getByRole("button", { name: "Tanaman", exact: true });
  const items = page.getByRole("combobox", { name: "Objek di kamar" });
  const canvas = page.getByRole("region", { name: "Pembangun kamar" }).locator("canvas");
  await expect(plant).toBeEnabled();
  const originalCount = await items.locator("option").count();
  await plant.scrollIntoViewIfNeeded();
  await canvas.scrollIntoViewIfNeeded();
  const source = await plant.boundingBox();
  const target = await canvas.boundingBox();
  if (!source || !target) throw new Error("Catalogue or room canvas is outside the viewport.");
  const x = target.x + target.width * 535 / 1100;
  const y = target.y + target.height * 459 / 670;
  await page.mouse.move(source.x + source.width / 2, source.y + source.height / 2);
  await page.mouse.down();
  await page.mouse.move(x, y, { steps: 14 });
  await page.mouse.move(x + 1, y);

  await expect(page.locator("html")).toHaveAttribute("data-drag-image", "1|1|0|rgba(0, 0, 0, 0)|none");
  await expect(page.getByText("Posisi tersedia.", { exact: true })).toBeVisible();
  await page.mouse.up();
  await expect(items.locator("option")).toHaveCount(originalCount + 1);
  await expect(items.locator("option:checked")).toHaveText(/^Tanaman \d+$/);
});
