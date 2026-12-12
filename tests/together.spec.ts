import { expect, test, type APIRequestContext } from "@playwright/test";
import type { RoomSnapshot } from "../src/features/collaboration/contracts";

async function roomState(request: APIRequestContext, roomId: string) {
  const result = await request.get(`/api/collaboration?roomId=${roomId}`);
  expect(result.ok()).toBeTruthy();
  return ((await result.json()) as { room: RoomSnapshot }).room;
}

test("two isolated browser sessions share a private, persistent design and chat", async ({ browser, baseURL }) => {
  test.setTimeout(75_000);
  const ownerContext = await browser.newContext({ baseURL });
  const partnerContext = await browser.newContext({ baseURL });
  const thirdContext = await browser.newContext({ baseURL });
  try {
    const owner = await ownerContext.newPage();
    await owner.goto("/lab/build/raka");
    const togetherToggle = owner.locator("summary").filter({ hasText: "Together Mode" });
    await togetherToggle.click();
    const ownerPanel = owner.getByRole("region", { name: "Together Mode" });
    await ownerPanel.getByRole("button", { name: /Buat ruang privat|Create private room/i }).click();
    await ownerPanel.getByRole("button", { name: /Buat tautan undangan|Create invitation link/i }).click();
    const invite = await ownerPanel.getByRole("textbox", { name: /Buat tautan undangan|Create invitation link/i }).inputValue();
    expect(invite).toMatch(/\/lab\/invite\/[\w-]+$/);
    const roomId = await owner.evaluate(() => localStorage.getItem("mist-together-room"));
    expect(roomId).toBeTruthy();
    if (!roomId) throw new Error("The owner did not save the active room");

    const partner = await partnerContext.newPage();
    await partner.goto(invite);
    const partnerPanel = partner.getByRole("region", { name: "Together Mode" });
    await partnerPanel.getByRole("button", { name: /Terima undangan|Accept invitation/i }).click();
    await expect(ownerPanel.getByText("Naya", { exact: true })).toBeVisible();
    await expect(partnerPanel.getByText("Raka", { exact: true })).toBeVisible();

    const third = await thirdContext.newPage();
    await third.goto(invite);
    const thirdPanel = third.getByRole("region", { name: "Together Mode" });
    await thirdPanel.getByRole("button", { name: /Terima undangan|Accept invitation/i }).click();
    await expect(thirdPanel.getByRole("alert")).toContainText(/sudah dipakai|was used/i);
    const trespass = await third.request.get(`/api/collaboration?roomId=${roomId}`);
    expect(trespass.status()).toBe(403);

    const message = "Coba sofa di dekat meja";
    await partnerPanel.getByRole("textbox", { name: /Pesan untuk pasangan|Message your partner/i }).fill(message);
    await partnerPanel.getByRole("button", { name: /^(Kirim|Send)$/i }).click();
    await expect(ownerPanel.getByRole("log").getByText(message)).toBeVisible();

    const first = await roomState(owner.request, roomId);
    const sofa = first.furniture.find(({ kind }) => kind === "sofa");
    expect(sofa).toBeTruthy();
    if (!sofa) throw new Error("The shared room did not seed a sofa");
    const update = await owner.request.post("/api/collaboration", {
      data: {
        action: "edit", roomId, operationId: "playwright-move-sofa",
        changes: [{ kind: "put", version: sofa.version, object: { ...sofa, y: 3 } }],
      },
    });
    expect(update.ok()).toBeTruthy();
    expect((await roomState(partner.request, roomId)).furniture.find((item) => item.id === sofa.id)?.y).toBe(3);
    const firstPartner = await roomState(partner.request, roomId);

    await partner.reload();
    await expect(partnerPanel.getByRole("log").getByText(message)).toBeVisible();
    expect((await roomState(partner.request, roomId)).selfId).toBe(firstPartner.selfId);
    await ownerPanel.getByRole("button", { name: /Cabut akses|Revoke access/i }).click();
    await expect(partnerPanel.getByRole("alert")).toContainText(/Akses ruang ini sudah berakhir|Access to this room has ended/i);
    expect((await partner.request.get(`/api/collaboration?roomId=${roomId}`)).status()).toBe(403);
  } finally {
    await Promise.all([ownerContext.close(), partnerContext.close(), thirdContext.close()]);
  }
});
