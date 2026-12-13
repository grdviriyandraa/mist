import { expect, test } from "@playwright/test";
import type { FinanceSnapshot } from "../src/features/finance/store";

test("journal and room follow pending, settled and reversed saving without a reload", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/lab/quests?checkpoint=station", { waitUntil: "domcontentloaded" });
  const commuter = page.getByRole("article", { name: "Quest komuter" });
  const saving = page.getByRole("article", { name: "Hidup Mandiri" });
  await expect(commuter.getByText("Selesai", { exact: true })).toBeVisible();
  await expect(saving.getByText("Tersedia", { exact: true })).toBeVisible();
  await expect(saving.getByRole("link")).toHaveAttribute("href", "/app/plan/utama");

  const endpoint = "/api/finance?persona=raka";
  async function update(data: Record<string, unknown>) {
    const result = await page.request.post(endpoint, { data });
    expect(result.ok(), await result.text()).toBeTruthy();
    return await result.json() as FinanceSnapshot;
  }

  const base = await (await page.request.get(endpoint)).json() as FinanceSnapshot;
  await update({ type: "approve", key: "quest-test-approve", expectedVersion: base.plan.version, plan: base.plan });
  await update({ type: "fund", key: "quest-test-funding", amount: 2_000_000, source: "external", outcome: "settled" });
  await update({ type: "pay", key: "quest-test-rent", billId: "rent", outcome: "settled" });
  await update({ type: "pay", key: "quest-test-essentials", billId: "essentials", outcome: "settled" });
  const pending = await update({ type: "save", key: "quest-test-saving", amount: 500_000, outcome: "pending" });
  const pendingEvent = pending.events.find(({ kind }) => kind === "save");
  expect(pendingEvent).toBeDefined();
  await expect(saving.getByRole("link")).toHaveAttribute("href", "/app/goals/utama");
  await expect(saving.getByText("Menunggu konfirmasi", { exact: true })).toBeVisible();
  await update({ type: "resolve", key: "quest-test-resolve", id: pendingEvent?.id, outcome: "settled" });
  await expect(saving.getByText("Selesai", { exact: true })).toBeVisible();

  await page.getByRole("link", { name: "Ruang saya" }).click();
  const roomProgress = page.getByRole("progressbar", { name: "Progres tabungan" });
  await expect(roomProgress).toHaveAttribute("value", "5");
  await update({ type: "reverse", key: "quest-test-reverse", id: pendingEvent?.id });
  await expect(roomProgress).toHaveAttribute("value", "0");
  await page.getByRole("link", { name: "Jurnal quest" }).click();
  await expect(saving.getByText("Perlu ditinjau", { exact: true })).toBeVisible();
  await expect(commuter.getByText("Selesai", { exact: true })).toBeVisible();
});
