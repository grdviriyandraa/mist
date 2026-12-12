import { beforeEach, describe, expect, test, vi } from "vitest";
import type { StoreState } from "./storage";

const memory = vi.hoisted((): { state: StoreState } => ({ state: { rooms: {}, sessions: {} } }));

vi.mock("./storage", () => ({
  readStore: async (read: (state: StoreState) => unknown) => read(memory.state),
  updateStore: async (update: (state: StoreState) => unknown) => {
    const draft = structuredClone(memory.state);
    const result = update(draft);
    memory.state = draft;
    return result;
  },
}));

const { command, readRoom } = await import("./service");

async function createPair() {
  const owner = await command(undefined, { action: "create", name: "Raka" }, undefined);
  const roomId = owner.response.room!.id;
  const { response: { invite } } = await command(owner.cookie, { action: "invite", roomId }, undefined);
  const partner = await command(undefined, { action: "accept", invite, name: "Naya" }, undefined);
  return { roomId, owner, partner, invite };
}

describe("private collaboration room", () => {
  beforeEach(() => {
    memory.state = { rooms: {}, sessions: {} };
  });

  test("isolates guests and invalidates the invitation after independent acceptance", async () => {
    const owner = await command(undefined, { action: "create", name: "Raka" }, undefined);
    const roomId = owner.response.room!.id;
    const { response: { invite } } = await command(owner.cookie, { action: "invite", roomId }, undefined);
    const accept = { action: "accept", invite, name: "Naya" };
    await expect(command(owner.cookie, accept, undefined)).rejects.toMatchObject({ code: "sameBrowser" });
    const partner = await command(undefined, accept, undefined);
    expect(partner.cookie).not.toBe(owner.cookie);
    await expect(command(undefined, accept, undefined)).rejects.toMatchObject({ code: "expired" });
    await expect(readRoom(undefined, roomId)).rejects.toMatchObject({ status: 403 });
    await expect(command(partner.cookie, { action: "invite", roomId }, undefined))
      .rejects.toMatchObject({ code: "owner" });
  });

  test("declines an unused invite after its time limit", async () => {
    const owner = await command(undefined, { action: "create", name: "Raka" }, undefined);
    const roomId = owner.response.room!.id;
    const { response: { invite } } = await command(owner.cookie, { action: "invite", roomId }, undefined);
    memory.state.rooms[roomId].invite!.expiresAt = Date.now() - 1;
    await expect(command(undefined, { action: "accept", invite, name: "Naya" }, undefined))
      .rejects.toMatchObject({ code: "expired" });
  });

  test("retains distinct edits and rejects a stale version of the same item", async () => {
    const { owner, partner, roomId } = await createPair();
    const furniture = partner.response.room!.furniture;
    const sofa = furniture.find(({ kind }) => kind === "sofa")!;
    const lamp = furniture.find(({ kind }) => kind === "lamp")!;
    const moveSofa = { action: "edit", roomId, operationId: "move1", changes: [
      { kind: "put", version: sofa.version, object: { ...sofa, y: 3 } },
    ] };
    const moveLamp = { action: "edit", roomId, operationId: "move2", changes: [
      { kind: "put", version: lamp.version, object: { ...lamp, y: 3 } },
    ] };
    await Promise.all([command(owner.cookie, moveSofa, undefined), command(partner.cookie, moveLamp, undefined)]);
    const state = (await readRoom(owner.cookie, roomId)).room;
    expect(state.furniture.find(({ kind }) => kind === "sofa")?.y).toBe(3);
    expect(state.furniture.find(({ kind }) => kind === "lamp")?.y).toBe(3);
    // A repeated operation remains idempotent even after its object version changes.
    await command(owner.cookie, moveSofa, undefined);
    await expect(command(partner.cookie, { ...moveSofa, operationId: "stale" }, undefined))
      .rejects.toMatchObject({ code: "conflict" });
  });

  test("shares only verified aggregate progress with dual consent and retracts it on revocation", async () => {
    const { owner, partner, roomId } = await createPair();
    const consent = { action: "consent", roomId, share: true };
    await expect(command(owner.cookie, consent, undefined)).rejects.toMatchObject({ code: "finance" });
    await command(owner.cookie, consent, { id: "finance-owner", saved: 500_000 });
    expect((await readRoom(partner.cookie, roomId)).room.sharedGoal).toBeUndefined();
    await command(partner.cookie, consent, { id: "finance-partner", saved: 200_000 });
    expect((await readRoom(owner.cookie, roomId)).room.sharedGoal?.settledIdr).toBe(700_000);
    await command(partner.cookie, { action: "heartbeat", roomId }, { id: "finance-partner", saved: 100_000 });
    expect((await readRoom(owner.cookie, roomId)).room.sharedGoal?.settledIdr).toBe(600_000);
    await command(owner.cookie, { action: "revoke", roomId, memberId: partner.response.room!.selfId }, undefined);
    await expect(readRoom(partner.cookie, roomId)).rejects.toMatchObject({ status: 403 });
    const state = (await readRoom(owner.cookie, roomId)).room;
    expect(state.shareProgress).toBe(false);
    expect(state.sharedGoal).toBeUndefined();
  });
});
