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

  test("declines an unused invite at the ten-minute deadline and accepts a replacement", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      const owner = await command(undefined, { action: "create", name: "Raka" }, undefined);
      const roomId = owner.response.room!.id;
      const { response: { invite } } = await command(owner.cookie, { action: "invite", roomId }, undefined);
      vi.setSystemTime(Date.now() + 10 * 60_000);
      await expect(command(undefined, { action: "accept", invite, name: "Naya" }, undefined))
        .rejects.toMatchObject({ code: "expired" });
      expect((await readRoom(owner.cookie, roomId)).room.members).toHaveLength(1);
      const replacement = await command(owner.cookie, { action: "invite", roomId }, undefined);
      const partner = await command(undefined, {
        action: "accept", invite: replacement.response.invite, name: "Naya",
      }, undefined);
      expect(partner.response.room?.members).toHaveLength(2);
    } finally {
      vi.useRealTimers();
    }
  });

  test("persists the selected template and reads older rooms as kos", async () => {
    const owner = await command(undefined, { action: "create", name: "Raka", template: "workspace" }, undefined);
    const roomId = owner.response.room!.id;
    expect((await readRoom(owner.cookie, roomId)).room.template).toBe("workspace");
    expect(owner.response.room?.furniture.some(({ kind }) => kind === "desk")).toBe(true);
    delete memory.state.rooms[roomId].template;
    expect((await readRoom(owner.cookie, roomId)).room.template).toBe("kos");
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
    const moved = state.furniture.find(({ id }) => id === sofa.id)!;
    await command(owner.cookie, { action: "edit", roomId, operationId: "move-back", changes: [
      { kind: "put", version: moved.version, object: sofa },
    ] }, undefined);
    await expect(command(partner.cookie, { ...moveSofa, operationId: "stale-after-return" }, undefined))
      .rejects.toMatchObject({ code: "conflict" });
    expect((await readRoom(partner.cookie, roomId)).room.furniture.find(({ id }) => id === sofa.id)?.y).toBe(sofa.y);
  });

  test("keeps editable furniture drafts private and separate from the confirmed room", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      const { owner, partner, roomId } = await createPair();
      const original = partner.response.room!.furniture;
      const sofa = original.find(({ kind }) => kind === "sofa")!;
      const preview = { itemId: sofa.id, x: 4.45, y: 3.1, rotation: 1 };
      const heartbeat = { action: "heartbeat", roomId, editing: { ...preview, version: sofa.version } };
      await expect(command(undefined, heartbeat, undefined)).rejects.toMatchObject({ code: "access" });
      await command(owner.cookie, heartbeat, undefined);
      const partnerRoom = () => readRoom(partner.cookie, roomId).then(({ room }) => room);
      const ownerDraft = async () => (await partnerRoom()).members.find((member) => member.id === owner.response.room!.selfId)?.editing;
      expect(await ownerDraft()).toEqual(preview);
      expect((await partnerRoom()).furniture).toEqual(original);

      await command(owner.cookie, { ...heartbeat, editing: null }, undefined);
      expect(await ownerDraft()).toBeUndefined();
      await command(owner.cookie, heartbeat, undefined);
      vi.setSystemTime(Date.now() + 2500);
      expect(await ownerDraft()).toBeUndefined();

      await command(owner.cookie, heartbeat, undefined);
      await command(partner.cookie, { action: "edit", roomId, operationId: "move-sofa", changes: [
        { kind: "put", version: sofa.version, object: { ...sofa, y: 3 } },
      ] }, undefined);
      expect(await ownerDraft()).toBeUndefined();
      await command(owner.cookie, heartbeat, undefined);
      expect(await ownerDraft()).toBeUndefined();
      expect((await partnerRoom()).furniture.find(({ id }) => id === sofa.id)?.y).toBe(3);
    } finally {
      vi.useRealTimers();
    }
  });

  test("shares only verified aggregate progress with dual consent and retracts it on revocation", async () => {
    const { owner, partner, roomId } = await createPair();
    const consent = { action: "consent", roomId, share: true };
    const ledger = new Map([["finance-owner", 500_000], ["finance-partner", 200_000]]);
    const project = async (ref: string) => ledger.get(ref) ?? null;
    const read = (cookie?: string) => readRoom(cookie, roomId, project);
    await expect(command(owner.cookie, consent, undefined)).rejects.toMatchObject({ code: "finance" });
    await command(owner.cookie, consent, { projectionId: "finance-owner" });
    expect((await read(partner.cookie)).room.sharedGoal).toBeUndefined();
    await command(partner.cookie, consent, { projectionId: "finance-partner" });
    expect((await read(owner.cookie)).room.sharedGoal).toBeUndefined();
    await command(owner.cookie, { action: "proposeTarget", roomId, targetIdr: 30_000_000 }, undefined);
    const version = (await readRoom(owner.cookie, roomId)).room.goalProposal!.version;
    const approve = { action: "approveTarget", roomId, version, approve: true };
    await command(owner.cookie, approve, undefined);
    expect((await read(partner.cookie)).room.sharedGoal).toBeUndefined();
    await command(partner.cookie, approve, undefined);
    expect((await readRoom(owner.cookie, roomId)).room.sharedGoalEligible).toBe(true);
    expect((await read(owner.cookie)).room.sharedGoal?.settledIdr).toBe(700_000);
    ledger.set("finance-partner", 100_000);
    expect((await read(owner.cookie)).room.sharedGoal?.settledIdr).toBe(600_000);

    let releaseLookup!: () => void;
    const wait = new Promise<void>((resolve) => { releaseLookup = resolve; });
    let projectionStarted!: () => void;
    const started = new Promise<void>((resolve) => { projectionStarted = resolve; });
    const racingRead = readRoom(owner.cookie, roomId, async (ref) => {
      projectionStarted();
      await wait;
      return project(ref);
    });
    await started;
    await command(partner.cookie, { ...consent, share: false }, undefined);
    releaseLookup();
    expect((await racingRead).room.sharedGoal).toBeUndefined();
    expect((await readRoom(owner.cookie, roomId)).room.sharedGoalEligible).toBeUndefined();
    await command(owner.cookie, { action: "revoke", roomId, memberId: partner.response.room!.selfId }, undefined);
    await expect(read(partner.cookie)).rejects.toMatchObject({ status: 403 });
    const state = (await read(owner.cookie)).room;
    expect(state.shareProgress).toBe(false);
    expect(state.sharedGoal).toBeUndefined();
    expect(state.goalProposal?.approved).toBe(false);
    expect(state.goalProposal?.approvedMemberIds).toEqual([]);
    expect(state.goalProposal?.version).toBeGreaterThan(version);
  });

  test("revising an amount invalidates preceding approvals without granting progress visibility", async () => {
    const { owner, partner, roomId } = await createPair();
    const propose = (targetIdr: number) => ({ action: "proposeTarget", roomId, targetIdr });
    const approve = (version: number) => ({ action: "approveTarget", roomId, version, approve: true });
    await expect(command(partner.cookie, propose(30_000_000), undefined)).rejects.toMatchObject({ code: "owner" });
    await command(owner.cookie, propose(30_000_000), undefined);
    const version = (await readRoom(owner.cookie, roomId)).room.goalProposal!.version;
    await command(owner.cookie, approve(version), undefined);
    await command(owner.cookie, propose(32_000_000), undefined);
    await expect(command(partner.cookie, approve(version), undefined)).rejects.toMatchObject({ code: "targetChanged" });
    const updated = (await readRoom(partner.cookie, roomId)).room.goalProposal!;
    expect(updated.targetIdr).toBe(32_000_000);
    expect(updated.approvedMemberIds).toEqual([]);
    await Promise.all([command(owner.cookie, approve(updated.version), undefined), command(partner.cookie, approve(updated.version), undefined)]);
    const result = (await readRoom(owner.cookie, roomId)).room;
    expect(result.goalProposal?.approved).toBe(true);
    expect(result.sharedGoal).toBeUndefined();
  });
});
