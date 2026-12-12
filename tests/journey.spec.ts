import { expect, test } from "@playwright/test";

test("landing and sharing work at mobile viewport", async ({ page, browser, baseURL }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Mulai hidup yang kamu rancang." })).toBeVisible();
  await expect(page.getByRole("img", { name: /Ilustrasi kawasan komuter/ })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.getByRole("button", { name: "Switch to English" }).click();
  await expect(page.getByRole("heading", { name: "Start building the life you want." })).toBeVisible();
  await page.getByRole("button", { name: "Navigation menu" }).click();
  await expect(page.getByRole("navigation").getByRole("link", { name: "My room" })).toBeVisible();
  await Promise.all([
    page.waitForResponse((response) => response.url().includes("/api/finance") && response.ok()),
    page.goto("/app/continuity"),
  ]);
  await page.getByRole("combobox", { name: "Life stage" }).selectOption("housing");
  await expect(page.getByRole("heading", { name: "House Chaser" })).toBeVisible();
  await page.getByRole("button", { name: "Copy link" }).click();
  const link = await page.getByRole("link", { name: "Open card" }).getAttribute("href");
  expect(link).toMatch(/^\/share\//);
  if (!link) throw new Error("Share link missing");

  const guestContext = await browser.newContext({ baseURL });
  try {
    const guest = await guestContext.newPage();
    await guest.goto(link);
    await expect(guest.getByRole("heading", { name: "Mulai dari gaji pertama" })).toBeVisible();
    await page.getByRole("button", { name: "Revoke link" }).click();
    await expect(page.getByRole("status")).toHaveText("Link revoked.");
    await guest.reload();
    await expect(guest.getByRole("heading", { name: "Kartu tidak tersedia" })).toBeVisible();
  } finally {
    await guestContext.close();
  }
});
