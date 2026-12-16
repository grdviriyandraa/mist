import { createHash, randomBytes, randomUUID } from "node:crypto";
import { normalizeRoomItems, roomDepth, roomWidth, templates, type RoomTemplate } from "../../game/world";
import type { AvatarPresence, FurnitureEditPreview, RoomResponse, RoomSnapshot } from "./contracts";
import { readStore, updateStore, type StoredMember, type StoredRoom, type StoreState } from "./storage";

export const collaborationCookie = "mist_room";
export const sessionSeconds = 1_209_600;
const sessionLife = sessionSeconds * 1000;
const inviteLife = 10 * 60_000;
const onlineWindow = 12_000;
const editingWindow = 2500;

export class CollaborationError extends Error {
  constructor(readonly status: number, readonly code: string) {
    super(code);
  }
}

export type VerifiedFinance = { projectionId: string };
type FinanceProjection = (projectionId: string, persona: "raka" | "naya") => Promise<number | null>;

const secret = () => randomBytes(32).toString("base64url");
const hash = (value: string) => createHash("sha256").update(value).digest("hex");

function id(value: unknown): string {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]{1,100}$/.test(value)) {
    throw new CollaborationError(400, "invalid");
  }
  return value;
}

function words(value: unknown, max: number): string {
  if (typeof value !== "string" || value.length > max * 2) {
    throw new CollaborationError(400, "invalid");
  }
  const result = value.replace(/[\u0000-\u001f\u007f]/g, " ").trim();
  if (!result || Array.from(result).length > max) throw new CollaborationError(400, "invalid");
  return result;
}

function record(value: unknown): Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new CollaborationError(400, "invalid");
  }
  return value as Record<string, unknown>;
}

function requireMembership(store: StoreState, token: string, roomId: string, now: number) {
  const session = Object.hasOwn(store.sessions, token) ? store.sessions[token] : undefined;
  const room = Object.hasOwn(store.rooms, roomId) ? store.rooms[roomId] : undefined;
  const member = room?.members.find((item) => item.id === session?.id);
  if (!session || session.expiresAt <= now || !room || room.expiresAt <= now || !member) {
    throw new CollaborationError(403, "access");
  }
  return { room, member };
}

function editingPreview(room: StoredRoom, editing: StoredMember["editing"], now: number): FurnitureEditPreview | undefined {
  if (!editing || editing.expiresAt <= now) return;
  const { itemId, x, y, rotation, version } = editing.presence;
  if (room.furniture.some((item) => item.id === itemId && item.version === version)) {
    return { itemId, x, y, rotation };
  }
}

function snapshot(room: StoredRoom, member: StoredMember, now: number): RoomSnapshot {
  const proposal = room.goalProposal;
  const approved = !!proposal && room.members.length === 2 && room.members.every(
    (person) => proposal.approvedMemberIds.includes(person.id),
  );
  return {
    id: room.id,
    template: room.template ?? "kos",
    selfId: member.id,
    revision: room.revision,
    members: room.members.map(({ id, name, role, seenAt, avatar, editing }) => ({
      id, name, role, online: now - seenAt < onlineWindow,
      avatar: now - seenAt < onlineWindow ? avatar : undefined,
      editing: editingPreview(room, editing, now),
    })),
    furniture: room.furniture,
    messages: room.messages,
    goalProposal: proposal && { ...proposal, approved },
    shareProgress: member.shared ?? false,
    sharedGoalEligible: approved && room.members.every((person) => person.shared && person.financeId) ? true : undefined,
  };
}

function remember(room: StoredRoom, operation: string) {
  room.operations.push(operation);
  if (room.operations.length > 180) room.operations.shift();
}

function memberRole(member: StoredMember) {
  if (member.role !== "owner") throw new CollaborationError(403, "owner");
}

function removePartner(room: StoredRoom, partnerId: string) {
  room.members = room.members.filter((item) => item.id !== partnerId);
  room.messages = room.messages.filter((message) => message.memberId !== partnerId);
  delete room.invite;
  const owner = room.members[0];
  delete owner.shared;
  delete owner.financeId;
  if (room.goalProposal) {
    room.goalProposal.version = room.revision + 1;
    room.goalProposal.approvedMemberIds = [];
  }
}

function prune(store: StoreState, now: number) {
  for (const [key, room] of Object.entries(store.rooms)) if (room.expiresAt <= now) delete store.rooms[key];
  for (const [key, session] of Object.entries(store.sessions)) {
    if (session.expiresAt <= now) delete store.sessions[key];
  }
}

function presence(value: unknown): AvatarPresence {
  const { x, y, avatar, emote } = record(value);
  if (typeof x !== "number" || typeof y !== "number" || !Number.isFinite(x) || !Number.isFinite(y)
    || x < -0.5 || y < -0.5 || x > roomWidth - 0.5 || y > roomDepth - 0.5
    || typeof avatar !== "number" || ![0, 1, 2, 3].includes(avatar)
    || (emote !== undefined && typeof emote !== "boolean")) {
    throw new CollaborationError(400, "invalid");
  }
  return { x, y, avatar, emote };
}

function editPresence(room: StoredRoom, value: unknown, now: number): StoredMember["editing"] {
  if (value === null) return;
  const { itemId: objectId, x, y, rotation, version } = record(value);
  const itemId = id(objectId);
  if (typeof x !== "number" || typeof y !== "number" || !Number.isFinite(x) || !Number.isFinite(y)
    || x < -2 || y < -2 || x > roomWidth + 2 || y > roomDepth + 2
    || (rotation !== 0 && rotation !== 1 && rotation !== 2 && rotation !== 3)
    || typeof version !== "number" || !Number.isSafeInteger(version) || version < 1) {
    throw new CollaborationError(400, "invalid");
  }
  if (room.furniture.some((item) => item.id === itemId && item.version === version)) {
    return { presence: { itemId, x, y, rotation, version }, expiresAt: now + editingWindow };
  }
}

function edit(room: StoredRoom, member: StoredMember, request: Record<string, unknown>) {
  const operation = `${member.id}:${id(request.operationId)}`;
  if (room.operations.includes(operation)) return;
  const changes = request.changes;
  if (!Array.isArray(changes) || !changes.length || changes.length > 90) {
    throw new CollaborationError(400, "invalid");
  }
  const furniture = new Map(room.furniture.map((item) => [item.id, item]));
  const modified = new Set<string>();
  for (const raw of changes) {
    const change = record(raw);
    const kind = change.kind;
    if (kind !== "put" && kind !== "remove") throw new CollaborationError(400, "invalid");
    const object = kind === "put" ? record(change.object) : undefined;
    const objectId = id(object ? object.id : change.objectId);
    const previous = furniture.get(objectId);
    if (modified.has(objectId) || change.version !== (previous?.version ?? 0)) {
      throw new CollaborationError(409, "conflict");
    }
    modified.add(objectId);
    if (object) {
      const item = normalizeRoomItems([object])?.[0];
      if (!item) throw new CollaborationError(400, "placement");
      furniture.set(objectId, { ...item, version: room.revision + 1 });
    } else {
      if (!previous) throw new CollaborationError(409, "conflict");
      furniture.delete(objectId);
    }
  }
  const canonical = [...furniture.values()];
  if (!normalizeRoomItems(canonical)) throw new CollaborationError(409, "placement");
  room.furniture = canonical;
  remember(room, operation);
}

export async function readRoom(rawToken: string | undefined, roomId: string, readFinance?: FinanceProjection) {
  const token = hash(rawToken ?? "");
  const requested = id(roomId);
  const readCurrent = () => readStore((state) => {
    const now = Date.now();
    const { room, member } = requireMembership(state, token, requested, now);
    const current = snapshot(room, member, now);
    const accounts = readFinance && current.sharedGoalEligible ? room.members.map((person) => ({
      memberId: person.id, projectionId: person.financeId!, persona: person.role === "owner" ? "raka" as const : "naya" as const,
    })) : undefined;
    const approvalKey = accounts && JSON.stringify([current.goalProposal?.version, accounts]);
    return { current, accounts, approvalKey };
  });
  const first = await readCurrent();
  if (!readFinance || !first.accounts) return { room: first.current };
  const settled = await Promise.all(first.accounts.map(({ projectionId, persona }) => readFinance(projectionId, persona)));
  const latest = await readCurrent();
  if (latest.approvalKey !== first.approvalKey || !latest.current.goalProposal
    || settled.some((value) => value === null)) return { room: latest.current };
  return {
    room: {
      ...latest.current,
      sharedGoal: {
        targetIdr: latest.current.goalProposal.targetIdr,
        settledIdr: settled.reduce<number>((sum, value) => sum + (value ?? 0), 0),
      },
    },
  };
}

export async function command(
  rawToken: string | undefined,
  input: unknown,
  finance: VerifiedFinance | undefined,
): Promise<{ response: RoomResponse; cookie?: string }> {
  const request = record(input);
  const action = request.action;
  const now = Date.now();
  const existingHash = hash(rawToken ?? "");
  return updateStore((store) => {
    if (action === "create" || action === "accept") {
      prune(store, now);
      const existing = store.sessions[existingHash];
      const cookie = existing ? undefined : secret();
      const session = existing ?? { id: randomUUID(), expiresAt: now + sessionLife };
      const role = action === "create" ? "owner" : "partner";
      const member = { id: session.id, name: words(request.name, 26), role, seenAt: now } as const;
      let room: StoredRoom;
      if (action === "create") {
        if (Object.values(store.rooms).filter((item) => item.members[0]?.id === member.id).length >= 4) {
          throw new CollaborationError(429, "roomLimit");
        }
        if (Object.keys(store.rooms).length >= 250) throw new CollaborationError(429, "roomLimit");
        const requestedTemplate = request.template ?? "kos";
        if (typeof requestedTemplate !== "string" || !Object.hasOwn(templates, requestedTemplate)) {
          throw new CollaborationError(400, "invalid");
        }
        const template = requestedTemplate as RoomTemplate;
        const objects = normalizeRoomItems(request.furniture ?? templates[template].items);
        if (!objects) throw new CollaborationError(400, "placement");
        room = {
          id: randomUUID(), revision: 1, template, expiresAt: now + sessionLife, members: [member],
          furniture: objects.map((item) => ({ ...item, version: 1 })),
          messages: [], operations: [],
        };
        store.rooms[room.id] = room;
      } else {
        const digest = hash(id(request.invite));
        const match = Object.values(store.rooms).find((item) => item.invite?.hash === digest);
        if (!match?.invite || match.invite.expiresAt <= now || match.members.length >= 2) {
          throw new CollaborationError(409, "expired");
        }
        if (match.members.some(({ id: memberId }) => memberId === member.id)) {
          throw new CollaborationError(409, "sameBrowser");
        }
        room = match;
        delete room.invite;
        room.members.push(member);
        room.revision++;
      }
      if (cookie) store.sessions[hash(cookie)] = session;
      return { cookie, response: { room: snapshot(room, member, now) } };
    }

    const { room, member } = requireMembership(store, existingHash, id(request.roomId), now);
    let invite: string | undefined;
    switch (action) {
      case "invite":
        memberRole(member);
        if (room.members.length === 2) throw new CollaborationError(409, "full");
        invite = secret();
        room.invite = { hash: hash(invite), expiresAt: now + inviteLife };
        break;
      case "chat": {
        const operation = `chat:${member.id}:${id(request.operationId)}`;
        if (room.operations.includes(operation)) break;
        const recent = room.messages.filter((message) => message.memberId === member.id && now - message.at < 10_000);
        if (recent.length >= 5) throw new CollaborationError(429, "slow");
        room.messages.push({ id: randomUUID(), memberId: member.id, at: now, text: words(request.text, 280) });
        if (room.messages.length > 100) room.messages.shift();
        remember(room, operation);
        break;
      }
      case "edit":
        edit(room, member, request);
        break;
      case "proposeTarget": {
        memberRole(member);
        const { targetIdr } = request;
        if (typeof targetIdr !== "number" || !Number.isSafeInteger(targetIdr)
          || targetIdr < 1 || targetIdr > 1_000_000_000) {
          throw new CollaborationError(400, "targetAmount");
        }
        if (targetIdr !== room.goalProposal?.targetIdr) {
          room.goalProposal = { version: room.revision + 1, targetIdr, approvedMemberIds: [] };
        }
        break;
      }
      case "approveTarget": {
        const proposal = room.goalProposal;
        if (typeof request.approve !== "boolean") throw new CollaborationError(400, "invalid");
        if (!proposal || request.version !== proposal.version) throw new CollaborationError(409, "targetChanged");
        proposal.approvedMemberIds = proposal.approvedMemberIds.filter((memberId) => memberId !== member.id);
        if (request.approve) proposal.approvedMemberIds.push(member.id);
        break;
      }
      case "heartbeat":
        if (request.avatar !== undefined) member.avatar = presence(request.avatar);
        if (request.editing !== undefined) member.editing = editPresence(room, request.editing, now);
        else if (member.editing && member.editing.expiresAt <= now) delete member.editing;
        break;
      case "consent":
        if (typeof request.share !== "boolean") throw new CollaborationError(400, "invalid");
        if (request.share && !finance) throw new CollaborationError(409, "finance");
        member.shared = request.share;
        member.financeId = request.share ? finance?.projectionId : undefined;
        break;
      case "revoke": {
        memberRole(member);
        const partnerId = id(request.memberId);
        if (!room.members.some((item) => item.role === "partner" && item.id === partnerId)) {
          throw new CollaborationError(400, "invalid");
        }
        removePartner(room, partnerId);
        break;
      }
      case "leave":
        if (member.role === "owner") {
          delete store.rooms[room.id];
        } else {
          removePartner(room, member.id);
          room.revision++;
        }
        return { response: {} };
      default:
        throw new CollaborationError(400, "invalid");
    }
    member.seenAt = now;
    room.revision++;
    return { response: { room: snapshot(room, member, now), invite } };
  });
}
