import { expect, test } from "@playwright/test";

test("entering the room animates from the town and respects reduced motion", async ({ page }) => {
  for (const reducedMotion of ["no-preference", "reduce"] as const) {
    await page.emulateMedia({ reducedMotion });
    await page.goto("/lab/explore", { waitUntil: "domcontentloaded" });
    await page.evaluate(() => {
      const root = document.documentElement;
      const observer = new MutationObserver(() => {
        if (!root.matches(".lab-travel-native, .lab-travel-fallback")) return;
        root.dataset.roomTransitionSeen = "yes";
        observer.disconnect();
      });
      observer.observe(root, { attributes: true, attributeFilter: ["class"] });
    });
    await page.getByRole("button", { name: /Masuk ke kamar/ }).click();
    await expect(page).toHaveURL(/\/lab\/build\/home$/);
    await expect(page.getByRole("region", { name: "Pembangun kamar" }).locator("canvas")).toBeVisible();
    if (reducedMotion === "reduce") {
      await expect(page.locator("html")).not.toHaveAttribute("data-room-transition-seen");
    } else {
      await expect(page.locator("html")).toHaveAttribute("data-room-transition-seen", "yes");
      await expect(page.locator(".lab-travel-native, .lab-travel-fallback")).toHaveCount(0);
    }
  }
});

test("commuter, campus and employer campaigns retain their entry points", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/discover/commuter", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("img", { name: "QR checkpoint stasiun" })).toBeVisible();
  const qr = await page.request.get("/api/checkpoint");
  expect(qr.ok()).toBeTruthy();
  expect(qr.headers()["content-type"]).toContain("image/png");
  await page.getByRole("link", { name: "Mulai skenario" }).click();
  await expect(page.getByRole("link", { name: "Gaji pertama." })).toBeVisible();
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(page.getByRole("link", { name: "Gaji pertama." })).toBeVisible();

  await page.goto("/discover", { waitUntil: "domcontentloaded" });
  await page.getByRole("link", { name: /Kampus & komunitas/ }).click();
  await page.getByRole("radio", { name: /Kelas anggaran alumni/ }).check();
  await expect(page.getByText("Gunakan biaya hunian dari kota untuk menyusun anggaran pertama.")).toBeVisible();
  await page.getByRole("link", { name: "Mulai skenario" }).click();
  await expect(page.getByRole("link", { name: "Kelas anggaran alumni." })).toBeVisible();
  await page.getByRole("link", { name: "Kelas anggaran alumni." }).click();
  await expect(page.getByRole("radio", { name: /Kelas anggaran alumni/ })).toBeChecked();

  await page.goto("/discover/employer", { waitUntil: "domcontentloaded" });
  await expect(page.getByText(/undangan HR simulasi/i)).toBeVisible();
  await page.getByRole("link", { name: "Mulai skenario" }).click();
  await expect(page).toHaveURL(/\/app\/onboarding$/);
  await expect(page.getByRole("heading", { name: "Tujuan demo Raka" })).toBeVisible();
  await page.getByRole("button", { name: "Langsung ke rencana" }).click();
  await expect(page.getByRole("heading", { name: "Rancang alokasi bulanan" })).toBeVisible();
});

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
