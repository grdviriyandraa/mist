import { devices, expect, test, type APIRequestContext, type BrowserContext, type Locator, type Page } from "@playwright/test";
import type { RoomSnapshot } from "../src/features/collaboration/contracts";

test("Together Mode has an entry directly above the mobile studio editor", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 780 });
  await page.goto("/lab/build/workspace");
  const lobby = page.getByRole("region", { name: "Together Mode" });
  const summary = page.locator("#together > summary");
  await expect(lobby).toBeHidden();
  await page.getByRole("button", { name: "Buka Together Mode" }).click();
  await expect(summary).toBeFocused();
  await expect(lobby.getByRole("button", { name: "Buat ruang privat" })).toBeVisible();
  await expect(page.getByText("Studio Kreator", { exact: true })).toBeVisible();
});

test("only enables shared undo after the room acknowledges the edit", async ({ page }) => {
  await page.goto("/lab/build/together", { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Buat ruang privat" }).click();
  const room = page.getByRole("region", { name: "Pembangun kamar" });
  const items = room.getByRole("combobox", { name: "Objek di kamar" });
  await expect(room.getByText("Ruang bersama", { exact: true })).toBeVisible();
  const count = await items.locator("option").count();

  let reply: () => void = () => {};
  const waitForReply = new Promise<void>((resolve) => { reply = resolve; });
  let rejected = false;
  await page.route("**/api/collaboration", async (route) => {
    if (!rejected && route.request().method() === "POST" && route.request().postDataJSON()?.action === "edit") {
      rejected = true;
      await waitForReply;
      await route.fulfill({ status: 409, json: { notice: "conflict" } });
    } else await route.continue();
  });
  try {
    await room.getByRole("button", { name: "Tanaman", exact: true }).click();
    await room.getByRole("button", { name: "Letakkan", exact: true }).click();
    await expect(room.getByText("Menyimpan perubahan…", { exact: true })).toBeVisible();
    await expect(room.getByRole("button", { name: /Batal$/ })).toBeDisabled();
    await expect(items.locator("option")).toHaveCount(count);
  } finally {
    reply();
  }

  await expect(room.getByText(/Perubahan belum terkonfirmasi/)).toBeVisible();
  await expect(room.getByRole("button", { name: /Batal$/ })).toBeDisabled();
  await room.getByRole("button", { name: "Letakkan", exact: true }).click();
  await expect(items.locator("option")).toHaveCount(count + 1);
  const undo = room.getByRole("button", { name: /Batal$/ });
  await expect(undo).toBeEnabled();
  await undo.click();
  await expect(items.locator("option")).toHaveCount(count);
});

async function roomState(request: APIRequestContext, roomId: string) {
  const result = await request.get(`/api/collaboration?roomId=${roomId}`);
  expect(result.ok()).toBeTruthy();
  return ((await result.json()) as { room: RoomSnapshot }).room;
}

async function openShareablePreview(context: BrowserContext, baseURL: string | undefined) {
  const shareKey = process.env.MIST_E2E_VERCEL_SHARE;
  if (!shareKey) return;
  const url = new URL("/lab/build/workspace", baseURL);
  url.searchParams.set("_vercel_share", shareKey);
  const granted = await context.request.get(url.href).catch(() => undefined);
  expect(granted?.status(), "The shareable link should open Preview without Vercel login").toBe(200);
  expect((await context.cookies(baseURL)).some(({ name }) => name === "_vercel_jwt")).toBe(true);
}

async function canvasPoint(canvas: Locator, x: number, y: number) {
  await canvas.scrollIntoViewIfNeeded();
  const bounds = await canvas.boundingBox();
  if (!bounds) throw new Error("The room canvas is out of view.");
  return {
    x: Math.round(bounds.x + bounds.width * x / 1100),
    y: Math.round(bounds.y + bounds.height * y / 670),
  };
}

async function mobileEditor(page: Page) {
  const game = page.getByRole("region", { name: "Pembangun kamar" });
  const canvas = game.locator("canvas");
  const indicator = game.getByRole("status", { name: "Editor jarak jauh" });
  const items = game.getByRole("combobox", { name: "Objek di kamar" });
  await expect(game.getByText("Ruang bersama", { exact: true })).toBeVisible();
  const session = await page.context().newCDPSession(page);
  return {
    game, canvas, indicator,
    async drag(type: "touchStart" | "touchMove", x: number, y: number) {
      await session.send("Input.dispatchTouchEvent", { type, touchPoints: [await canvasPoint(canvas, x, y)] });
    },
    async release() {
      await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    },
    async position(id: string) {
      await items.selectOption("");
      await items.selectOption(id);
      return Promise.all([
        game.getByLabel("Kolom", { exact: true }).inputValue(),
        game.getByLabel("Baris", { exact: true }).inputValue(),
      ]);
    },
  };
}

test("two phones converge on concurrent drags and recover after a disconnect", async ({ browser, baseURL }) => {
  test.setTimeout(100_000);
  const phone = { ...devices["iPhone 13"], baseURL, reducedMotion: "reduce" as const };
  const ownerContext = await browser.newContext(phone);
  const partnerContext = await browser.newContext(phone);
  try {
    await Promise.all([openShareablePreview(ownerContext, baseURL), openShareablePreview(partnerContext, baseURL)]);
    const ownerPage = await ownerContext.newPage();
    await ownerPage.goto("/lab/build/workspace");
    await expect(ownerPage.getByText("Ruang pribadi", { exact: true })).toBeVisible();
    await ownerPage.getByRole("button", { name: "Buka Together Mode" }).tap();
    const lobby = ownerPage.getByRole("region", { name: "Together Mode" });
    await lobby.getByRole("button", { name: "Buat ruang privat" }).tap();
    await lobby.getByRole("button", { name: "Buat tautan undangan" }).tap();
    const invite = await lobby.getByRole("textbox", { name: "Buat tautan undangan" }).inputValue();
    const roomId = await ownerPage.evaluate(() => localStorage.getItem("mist-together-room"));
    if (!roomId) throw new Error("The shared room was not created.");
    const partnerPage = await partnerContext.newPage();
    await partnerPage.goto(invite);
    await partnerPage.getByRole("button", { name: "Terima undangan" }).tap();
    await expect(lobby.getByText("Naya", { exact: true })).toBeVisible();

    const [owner, partner] = await Promise.all([mobileEditor(ownerPage), mobileEditor(partnerPage)]);
    const rug = "f-rug-3-4";
    const sofa = "f-sofa-2-2";
    const checkBoth = async (id: string, x: number, y: number) => {
      for (const editor of [owner, partner]) {
        await expect.poll(() => editor.position(id)).toEqual([String(x), String(y)]);
      }
    };

    await test.step("different objects can be moved at the same time", async () => {
      await Promise.all([owner.drag("touchStart", 489, 436), partner.drag("touchStart", 551, 299)]);
      await Promise.all([owner.drag("touchMove", 489, 482), partner.drag("touchMove", 551, 345)]);
      await expect(owner.indicator).toHaveAttribute("data-item-id", sofa);
      await expect(partner.indicator).toHaveAttribute("data-item-id", rug);
      await Promise.all([owner.release(), partner.release()]);
      await checkBoth(rug, 4, 5);
      await checkBoth(sofa, 3, 3);
    });

    await test.step("a later drop on the same object cannot overwrite the first commit", async () => {
      await Promise.all([owner.drag("touchStart", 489, 482), partner.drag("touchStart", 489, 482)]);
      await Promise.all([owner.drag("touchMove", 489, 436), partner.drag("touchMove", 489, 528)]);
      await expect(owner.canvas).toHaveAttribute("data-cursor", "moving");
      await expect(partner.canvas).toHaveAttribute("data-cursor", "moving");
      await expect(owner.indicator).toHaveCount(0);
      await expect(partner.indicator).toHaveCount(0);
      await owner.release();
      await expect.poll(async () => (await roomState(ownerPage.request, roomId)).furniture.find(({ id }) => id === rug)?.y).toBe(4);
      await partner.release();
      await checkBoth(rug, 3, 4);
      await expect(owner.indicator).toHaveCount(0);
      await expect(partner.indicator).toHaveCount(0);
    });

    await test.step("an interrupted drag clears and the reconnecting phone catches up", async () => {
      await partner.drag("touchStart", 489, 436);
      await partner.drag("touchMove", 489, 482);
      await expect(owner.indicator).toHaveAttribute("data-item-id", rug);
      await partnerContext.setOffline(true);
      await expect(partner.game.getByText("Koneksi ruang terputus", { exact: true })).toBeVisible();
      await expect(partner.canvas).not.toHaveAttribute("data-cursor", "moving");
      await expect(owner.indicator).toHaveCount(0, { timeout: 6000 });
      await owner.drag("touchStart", 551, 345);
      await owner.drag("touchMove", 551, 299);
      await owner.release();
      await expect.poll(() => owner.position(sofa)).toEqual(["2", "2"]);
      await partnerContext.setOffline(false);
      await expect(partner.game.getByText("Ruang bersama", { exact: true })).toBeVisible();
      await partner.release();
      await checkBoth(sofa, 2, 2);
      await checkBoth(rug, 3, 4);
      await partner.drag("touchStart", 489, 436);
      await partner.drag("touchMove", 489, 482);
      await partner.release();
      await checkBoth(rug, 4, 5);
      const [ownerState, partnerState] = await Promise.all([
        roomState(ownerPage.request, roomId), roomState(partnerPage.request, roomId),
      ]);
      expect(ownerState.furniture).toEqual(partnerState.furniture);
    });
  } finally {
    await Promise.all([ownerContext.close(), partnerContext.close()]);
  }
});

test("two phones see who is dragging furniture before its position is saved", async ({ browser, baseURL }, testInfo) => {
  test.setTimeout(90_000);
  const phone = { ...devices["iPhone 13"], baseURL, reducedMotion: "no-preference" as const };
  const ownerContext = await browser.newContext(phone);
  const partnerContext = await browser.newContext(phone);
  try {
    await Promise.all([openShareablePreview(ownerContext, baseURL), openShareablePreview(partnerContext, baseURL)]);
    const owner = await ownerContext.newPage();
    await owner.goto("/lab/build/workspace", { waitUntil: "domcontentloaded" });
    await expect(owner.getByText("Ruang pribadi", { exact: true })).toBeVisible();
    await owner.getByRole("button", { name: "Buka Together Mode" }).tap();
    const ownerLobby = owner.getByRole("region", { name: "Together Mode" });
    await ownerLobby.getByRole("button", { name: "Buat ruang privat" }).tap();
    await ownerLobby.getByRole("button", { name: "Buat tautan undangan" }).tap();
    const invite = await ownerLobby.getByRole("textbox", { name: "Buat tautan undangan" }).inputValue();
    const roomId = await owner.evaluate(() => localStorage.getItem("mist-together-room"));
    if (!roomId) throw new Error("The room was not created.");

    const partner = await partnerContext.newPage();
    await partner.goto(invite, { waitUntil: "domcontentloaded" });
    const partnerLobby = partner.getByRole("region", { name: "Together Mode" });
    await partnerLobby.getByRole("button", { name: "Terima undangan" }).tap();
    await expect(ownerLobby.getByText("Naya", { exact: true })).toBeVisible();
    await partner.getByRole("button", { name: "Tata kamar bersama" }).tap();

    const ownerGame = owner.getByRole("region", { name: "Pembangun kamar" });
    const partnerGame = partner.getByRole("region", { name: "Pembangun kamar" });
    const ownerCanvas = ownerGame.locator("canvas");
    const partnerCanvas = partnerGame.locator("canvas");
    const rug = "f-rug-3-4";
    const partnerItems = partnerGame.getByRole("combobox", { name: "Objek di kamar" });
    await partnerItems.selectOption(rug);
    await expect(partnerGame.getByLabel("Kolom", { exact: true })).toHaveValue("3");
    await expect(partnerGame.getByLabel("Baris", { exact: true })).toHaveValue("4");

    const touch = await ownerContext.newCDPSession(owner);
    const start = await canvasPoint(ownerCanvas, 489, 436);
    const drop = await canvasPoint(ownerCanvas, 489, 482);
    const partnerIndicator = partnerGame.getByRole("status", { name: "Editor jarak jauh" });
    await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [start] });
    const began = Date.now();
    await expect(partnerIndicator).toContainText("Raka", { timeout: 4500 });
    const indicatorMs = Date.now() - began;
    await expect(partnerIndicator).toHaveAttribute("data-item-id", rug);
    const firstPosition = await partnerIndicator.getAttribute("style");
    const motion = await partnerIndicator.evaluateHandle((badge: HTMLElement) => {
      const positions = new Set<string>();
      const observer = new MutationObserver(() => positions.add(badge.style.top));
      observer.observe(badge, { attributes: true, attributeFilter: ["style"] });
      return { positions, observer };
    });
    await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [drop] });
    const moved = Date.now();
    await expect(ownerCanvas).toHaveAttribute("data-cursor", "moving");
    await expect(partnerIndicator).not.toHaveAttribute("style", firstPosition ?? "", { timeout: 4500 });
    const previewMs = Date.now() - moved;
    await expect.poll(() => motion.evaluate(({ positions }) => positions.size)).toBeGreaterThanOrEqual(2);
    await motion.evaluate(({ observer }) => observer.disconnect());
    await expect(partnerLobby.getByText("Sedang mengedit", { exact: true })).toBeVisible();
    await expect(partnerGame.getByLabel("Kolom", { exact: true })).toHaveValue("3");
    await expect(partnerGame.getByLabel("Baris", { exact: true })).toHaveValue("4");
    expect((await roomState(partner.request, roomId)).furniture.find(({ id }) => id === rug)).toMatchObject({ x: 3, y: 4 });
    if (process.env.MIST_E2E_VERCEL_SHARE) {
      await partnerCanvas.locator("..").screenshot({ path: testInfo.outputPath("preview-live-edit.png"), scale: "css" });
    }

    await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    const released = Date.now();
    await expect.poll(async () => {
      // The inspector's coordinate controls hold a draft. Reselect to read the live item.
      await partnerItems.selectOption("");
      await partnerItems.selectOption(rug);
      return partnerGame.getByLabel("Baris", { exact: true }).inputValue();
    }, { timeout: 4500 }).toBe("5");
    const committedMs = Date.now() - released;
    await expect(partnerGame.getByLabel("Kolom", { exact: true })).toHaveValue("4");
    await expect(partnerIndicator).toHaveCount(0);

    await owner.emulateMedia({ reducedMotion: "reduce" });
    const partnerTouch = await partnerContext.newCDPSession(partner);
    await partnerTouch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [await canvasPoint(partnerCanvas, 489, 482)] });
    const ownerIndicator = ownerGame.getByRole("status", { name: "Editor jarak jauh" });
    await expect(ownerIndicator).toContainText("Naya", { timeout: 4500 });
    const reversePosition = await ownerIndicator.getAttribute("style");
    await partnerTouch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [await canvasPoint(partnerCanvas, 489, 436)] });
    await expect(ownerIndicator).not.toHaveAttribute("style", reversePosition ?? "", { timeout: 4500 });
    await partnerTouch.send("Input.dispatchTouchEvent", { type: "touchCancel", touchPoints: [] });
    await expect(ownerIndicator).toHaveCount(0, { timeout: 4500 });
    await expect(ownerGame.getByLabel("Baris", { exact: true })).toHaveValue("5");

    await partnerGame.getByRole("button", { name: "Atur rencana tabungan" }).tap();
    await expect(partner.getByText("Dari tata letak Studio Kreator", { exact: true })).toBeVisible();
    await partner.getByRole("button", { name: "Kembali ke kamar" }).tap();
    await expect(partner).toHaveURL(/\/lab\/build\/together\?from=bank$/);
    await partner.reload({ waitUntil: "domcontentloaded" });
    await partnerItems.selectOption(rug);
    await expect(partnerGame.getByLabel("Kolom", { exact: true })).toHaveValue("4");
    await expect(partnerGame.getByLabel("Baris", { exact: true })).toHaveValue("5");
    if (process.env.MIST_E2E_VERCEL_SHARE) {
      console.log(`Preview sync in ms (one run): indicator ${indicatorMs}, drag ${previewMs}, drop ${committedMs}`);
    }
    await expect(partnerGame.getByRole("status", { name: "Editor jarak jauh" })).toHaveCount(0);
  } finally {
    await Promise.all([ownerContext.close(), partnerContext.close()]);
  }
});

test("bank returns to the captured shared room even when another tab changes the active room", async ({ page, context }) => {
  await page.goto("/lab/build/workspace");
  await page.locator("summary").filter({ hasText: "Together Mode" }).click();
  const together = page.getByRole("region", { name: "Together Mode" });
  await together.getByRole("button", { name: "Buat ruang privat" }).click();
  await expect(together.getByRole("button", { name: "Buat tautan undangan" })).toBeVisible();
  const original = await page.evaluate(() => localStorage.getItem("mist-together-room"));
  if (!original) throw new Error("No active studio room was saved");
  await page.getByRole("button", { name: "Atur rencana tabungan" }).click();
  await expect(page.getByText("Dari tata letak Studio Kreator", { exact: true })).toBeVisible();

  const alternate = await context.newPage();
  try {
    const created = await alternate.request.post("/api/collaboration", {
      data: { action: "create", name: "Ruang lain", template: "apartment" },
    });
    expect(created.ok()).toBeTruthy();
    const otherRoom = ((await created.json()) as { room: RoomSnapshot }).room.id;
    expect(otherRoom).not.toBe(original);
    await alternate.goto("/app/workspace");
    await alternate.evaluate((id) => localStorage.setItem("mist-together-room", id), otherRoom);
    await alternate.goto("/lab/build/together");
    await expect(alternate.getByText("Apartemen Nusa", { exact: true })).toBeVisible();

    await page.getByRole("button", { name: "Kembali ke kamar" }).click();
    await expect(page).toHaveURL(/\/lab\/build\/together\?from=bank$/);
    await expect(page.getByText("Studio Kreator", { exact: true })).toBeVisible();
    await expect(together.getByText("Raka", { exact: false }).first()).toBeVisible();
    await page.reload();
    await expect(page.getByText("Studio Kreator", { exact: true })).toBeVisible();
    await expect(together.getByText("Raka", { exact: false }).first()).toBeVisible();
    await expect.poll(() => alternate.evaluate(() => localStorage.getItem("mist-together-room"))).toBe(otherRoom);

    const removed = await alternate.request.post("/api/collaboration", { data: { action: "leave", roomId: original } });
    expect(removed.ok()).toBeTruthy();
    await page.reload();
    await expect(together.getByRole("alert")).toContainText(/Akses ruang ini sudah berakhir/);
    await expect(page.getByText("Apartemen Nusa", { exact: true })).toHaveCount(0);
    expect(await alternate.evaluate(() => localStorage.getItem("mist-together-room"))).toBe(otherRoom);
  } finally {
    await alternate.close();
  }
});

test("two isolated browser sessions share a private design, chat and consented goal", async ({ browser, baseURL }) => {
  test.setTimeout(100_000);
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

    const compose = partnerPanel.getByRole("textbox", { name: /Pesan untuk pasangan|Message your partner/i });
    const starter = "Coba pindahkan sofa ke dekat jendela.";
    await partnerPanel.getByRole("button", { name: starter, exact: true }).click();
    await expect(compose).toHaveValue(starter);
    await expect(compose).toBeFocused();
    await expect(ownerPanel.getByRole("log").getByText(starter, { exact: true })).toHaveCount(0);
    const message = "Coba sofa di dekat meja";
    await compose.fill(message);
    await partnerPanel.getByRole("button", { name: /^(Kirim|Send)$/i }).click();
    await expect(ownerPanel.getByRole("log").getByText(message)).toBeVisible();

    await ownerPanel.getByRole("button", { name: /Ajukan target|Propose target/i }).click();
    await expect(partnerPanel.getByText(/(?:Rp|IDR)\s*30[.,]000[.,]000/)).toBeVisible();
    const initialTarget = (await roomState(partner.request, roomId)).goalProposal;
    if (!initialTarget) throw new Error("Shared target was not proposed");
    await ownerPanel.getByRole("button", { name: /^Setujui target$|^Approve target$/i }).click();
    await expect(partnerPanel.getByText(/Persetujuan 1\/2|Approvals 1\/2/)).toBeVisible();
    await ownerPanel.getByRole("spinbutton", { name: /Nominal target|Target amount/i }).fill("32000000");
    await ownerPanel.getByRole("button", { name: /Perbarui target|Update target/i }).click();
    await expect(partnerPanel.getByText(/(?:Rp|IDR)\s*32[.,]000[.,]000/)).toBeVisible();
    const stale = await partner.request.post("/api/collaboration", {
      data: { action: "approveTarget", roomId, version: initialTarget.version, approve: true },
    });
    expect(stale.status()).toBe(409);
    await ownerPanel.getByRole("button", { name: /^Setujui target$|^Approve target$/i }).click();
    await partnerPanel.getByRole("button", { name: /^Setujui target$|^Approve target$/i }).click();
    await expect(ownerPanel.getByText(/Keduanya setuju|Both approved/)).toBeVisible();
    expect((await roomState(owner.request, roomId)).sharedGoal).toBeUndefined();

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
    const conflictingEdit = await partner.request.post("/api/collaboration", {
      data: {
        action: "edit", roomId, operationId: "playwright-stale-sofa",
        changes: [{ kind: "put", version: sofa.version, object: { ...sofa, y: 4 } }],
      },
    });
    expect(conflictingEdit.status()).toBe(409);
    expect(await conflictingEdit.json()).toMatchObject({ notice: "conflict" });
    const firstPartner = await roomState(partner.request, roomId);
    expect(firstPartner.furniture.find((item) => item.id === sofa.id)).toMatchObject({ y: 3 });

    // Start the UI edit from the freshly confirmed version created by the API checks.
    await owner.reload({ waitUntil: "domcontentloaded" });
    const ownerEditor = owner.getByRole("region", { name: "Pembangun kamar" });
    const partnerEditor = partner.getByRole("region", { name: "Pembangun kamar" });
    await expect(ownerEditor.getByText("Ruang bersama", { exact: true })).toBeVisible();
    await ownerEditor.getByLabel("Objek di kamar", { exact: true }).selectOption(sofa.id);
    await expect(ownerEditor.getByLabel("Baris", { exact: true })).toHaveValue("3");
    await partnerEditor.getByLabel("Objek di kamar", { exact: true }).selectOption(sofa.id);
    await ownerEditor.getByRole("button", { name: "Warna 1", exact: true }).click();
    await expect(ownerEditor.getByRole("button", { name: "Warna 1", exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect(partnerEditor.getByRole("button", { name: "Warna 1", exact: true })).toHaveAttribute("aria-pressed", "true");
    await partnerEditor.getByRole("button", { name: "Warna 2", exact: true }).click();
    const partnerColor = ownerEditor.getByRole("button", { name: "Warna 2", exact: true });
    await expect(partnerColor).toHaveAttribute("aria-pressed", "true");
    await ownerEditor.getByRole("button", { name: /Batal$/ }).click();
    await expect(ownerEditor.getByText(/Objek sudah diubah anggota lain/)).toBeVisible();
    await expect(partnerColor).toHaveAttribute("aria-pressed", "true");

    const offlineMessage = "Sofa sudah dipindah";
    try {
      await partnerContext.setOffline(true);
      await expect(partnerPanel.getByRole("status")).toHaveText(/Menyambungkan kembali|Reconnecting/i);
      await ownerPanel.getByRole("textbox", { name: /Pesan untuk pasangan|Message your partner/i }).fill(offlineMessage);
      await ownerPanel.getByRole("button", { name: /^(Kirim|Send)$/i }).click();
      await expect(ownerPanel.getByRole("log").getByText(offlineMessage)).toBeVisible();
      await expect(partnerPanel.getByRole("log").getByText(offlineMessage)).toHaveCount(0);
    } finally {
      await partnerContext.setOffline(false);
    }
    await expect(partnerPanel.getByRole("status")).toHaveText(/^(Terhubung|Connected)$/i);
    await expect(partnerPanel.getByRole("log").getByText(offlineMessage)).toBeVisible();

    await partner.reload();
    await expect(partnerPanel.getByRole("log").getByText(message)).toBeVisible();
    expect((await roomState(partner.request, roomId)).selfId).toBe(firstPartner.selfId);

    await partnerEditor.getByRole("button", { name: "Atur rencana tabungan" }).click();
    await expect(partner).toHaveURL(/\/app\/plan\/utama\?from=room$/);
    await partner.getByRole("navigation", { name: "Menu finansial" }).getByRole("button", { name: "Ringkasan" }).click();
    await expect(partner.getByText("Naya • My Lab", { exact: true })).toBeVisible();
    await partner.getByRole("button", { name: "Kembali ke kamar" }).click();
    await expect(partner).toHaveURL(/\/lab\/build\/together\?from=bank$/);
    await expect(partnerPanel.getByRole("log").getByText(message)).toBeVisible();

    const ownerBank = "/api/finance?persona=raka";
    const guestBank = "/api/finance?persona=naya";
    const ownerWallet = await owner.request.get(ownerBank);
    expect(ownerWallet.ok()).toBeTruthy();
    const initialPlan = (await ownerWallet.json()).plan;
    expect((await partner.request.get(guestBank)).ok()).toBeTruthy();
    const share = { action: "consent", roomId, share: true };
    expect((await owner.request.post("/api/collaboration", { data: share })).ok()).toBeTruthy();
    expect((await partner.request.post("/api/collaboration", { data: share })).ok()).toBeTruthy();
    await expect(partnerPanel.getByText(/Tabungan bersama|Shared savings/i)).toBeVisible();

    await owner.goto("/app/workspace");
    const operations = [
      { type: "approve", key: "together-plan", expectedVersion: initialPlan.version, plan: initialPlan },
      { type: "fund", key: "together-fund", source: "external", amount: 2_000_000, outcome: "settled" },
      { type: "save", key: "together-save", amount: 500_000, outcome: "settled" },
    ];
    for (const data of operations) {
      const result = await owner.request.post(ownerBank, { data });
      expect(result.ok(), await result.text()).toBeTruthy();
    }
    await expect(partnerPanel.getByText(/(?:Rp|IDR)\s*500[.,]000\s*\//)).toBeVisible();
    await partnerPanel.getByRole("button", { name: /Cabut izin progres|Revoke progress sharing/i }).click();
    await expect(partnerPanel.getByText(/Tabungan bersama|Shared savings/i)).toHaveCount(0);
    expect(await (await owner.request.get(ownerBank)).json()).toMatchObject({ financials: { saved: 500_000 } });

    const partnerInitial = await partner.request.get(guestBank);
    expect(partnerInitial.ok()).toBeTruthy();
    const partnerPlan = (await partnerInitial.json()).plan;
    const partnerApproval = await partner.request.post(guestBank, {
      data: { type: "approve", key: "together-partner-plan", expectedVersion: partnerPlan.version, plan: partnerPlan },
    });
    expect(partnerApproval.ok()).toBeTruthy();
    const partnerFunding = await partner.request.post(guestBank, {
      data: { type: "fund", key: "together-partner-fund", amount: 1_000_000, outcome: "settled", source: "external" },
    });
    expect(partnerFunding.ok(), await partnerFunding.text()).toBeTruthy();
    const partnerFunds = (await partnerFunding.json()).financials;
    expect(partnerFunds.funded).toBe(1_000_000);
    const beforeReset = await roomState(partner.request, roomId);

    await owner.goto("/demo");
    await owner.getByRole("button", { name: /^(Reset sesi|Reset session)$/i }).click();
    await expect(owner.getByText(/Sesi pribadi direset|Personal session reset/i)).toBeVisible();
    expect(await (await owner.request.get(ownerBank)).json()).toMatchObject({ financials: { saved: 0, funded: 0 } });
    expect(await (await partner.request.get(guestBank)).json()).toMatchObject({ financials: partnerFunds });
    const afterReset = await roomState(partner.request, roomId);
    expect(afterReset.selfId).toBe(beforeReset.selfId);
    expect(afterReset.furniture).toEqual(beforeReset.furniture);
    expect(afterReset.messages).toEqual(beforeReset.messages);
    expect(afterReset.goalProposal).toEqual(beforeReset.goalProposal);
    await expect(partnerPanel.getByRole("log").getByText(offlineMessage)).toBeVisible();

    await owner.goto("/lab/build/raka");
    await ownerPanel.getByRole("button", { name: /Cabut akses|Revoke access/i }).click();
    await expect(partnerPanel.getByRole("alert")).toContainText(/Akses ruang ini sudah berakhir|Access to this room has ended/i);
    expect((await partner.request.get(`/api/collaboration?roomId=${roomId}`)).status()).toBe(403);
  } finally {
    await Promise.all([ownerContext.close(), partnerContext.close(), thirdContext.close()]);
  }
});
