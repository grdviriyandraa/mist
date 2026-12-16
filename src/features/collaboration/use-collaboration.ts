"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { roomDepth, roomWidth, type FurnitureEditExpectation, type GamePresence, type Language, type RoomItem, type RoomTemplate } from "../../game/world";
import type {
  FurnitureChange, FurnitureEditPresence, FurnitureEditPreview, RoomCommand, RoomResponse, RoomSnapshot, SharedFurniture,
} from "./contracts";

const roomStorage = "mist-together-room";
const acceptedStorage = "mist-together-accepted";
const endpoint = "/api/collaboration";
const presenceInterval = 150;
const presenceKeepAlive = 4200;
const previewKeepAlive = 850;
const projectionInterval = 1700;

export type FurnitureSaveResult = { ok: true; furniture: SharedFurniture[] } | { ok: false };

type RoomRestore = {
  inviteToken?: string;
  resumeRoomId?: string | null;
};

type RoomActivity = {
  avatar?: GamePresence;
  editing?: FurnitureEditPresence | null;
};

class ResponseError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

async function request(input?: RoomCommand, roomId?: string, liveOnly = false): Promise<RoomResponse> {
  const options: RequestInit = {
    cache: "no-store", signal: AbortSignal.timeout(7000),
  };
  if (input) {
    options.method = "POST";
    options.headers = { "Content-Type": "application/json" };
    options.body = JSON.stringify(input);
  }
  const url = roomId ? `${endpoint}?roomId=${encodeURIComponent(roomId)}${liveOnly ? "&live=1" : ""}` : endpoint;
  const result = await fetch(url, options);
  const body = await result.json() as RoomResponse;
  if (!result.ok) throw new ResponseError(result.status, body.notice ?? "unavailable");
  return body;
}

function operationId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (item) => item.toString(16).padStart(2, "0")).join("");
}

function difference(base: RoomSnapshot["furniture"], next: RoomItem[]): FurnitureChange[] {
  const before = new Map(base.map((item) => [item.id, item]));
  const changes: FurnitureChange[] = [];
  for (const item of next) {
    const previous = before.get(item.id);
    before.delete(item.id);
    if (!previous || item.x !== previous.x || item.y !== previous.y || item.kind !== previous.kind
      || item.color !== previous.color || item.scale !== previous.scale || item.rotation !== previous.rotation) {
      changes.push({ kind: "put", version: previous?.version ?? 0, object: item });
    }
  }
  for (const old of before.values()) changes.push({ kind: "remove", objectId: old.id, version: old.version });
  return changes;
}

export function useCollaboration({ inviteToken, resumeRoomId }: RoomRestore & { language: Language }) {
  const [room, setRoom] = useState<RoomSnapshot>();
  const [notice, setNotice] = useState<string>();
  const [status, setStatus] = useState<"idle" | "connected" | "connecting" | "offline">("idle");
  const [busy, setBusy] = useState(false);
  const [inviteUrl, setInviteUrl] = useState("");
  const [restored, setRestored] = useState<RoomRestore>();
  const restoring = !restored || restored.inviteToken !== inviteToken || restored.resumeRoomId !== resumeRoomId;
  const live = useRef<RoomSnapshot>(undefined);
  const epoch = useRef(0);
  const sending = useRef(false);
  const activity = useRef<RoomActivity>({});
  const wakeSync = useRef<() => void>(undefined);

  const abandon = useCallback((affectedRoomId: string | undefined) => {
    epoch.current++;
    live.current = undefined;
    activity.current = {};
    setRoom(undefined);
    setInviteUrl("");
    setStatus("idle");
    try {
      if (affectedRoomId && localStorage.getItem(roomStorage) === affectedRoomId) {
        localStorage.removeItem(roomStorage);
        localStorage.removeItem(acceptedStorage);
      }
    } catch { /* Session remains usable without storage. */ }
  }, []);

  const applySnapshot = useCallback((snapshot: RoomSnapshot | undefined, currentEpoch: number, liveOnly = false) => {
    if (!snapshot || currentEpoch !== epoch.current) return;
    const old = live.current;
    if (old?.id === snapshot.id && old.revision > snapshot.revision) return;
    const current = liveOnly && snapshot.sharedGoalEligible && old?.id === snapshot.id
      && old.goalProposal?.version === snapshot.goalProposal?.version
      ? { ...snapshot, sharedGoal: old.sharedGoal }
      : snapshot;
    setStatus("connected");
    if (current.members.length > 1) setInviteUrl("");
    if (old?.id === current.id && old.revision === current.revision && old.selfId === current.selfId
      && old.shareProgress === current.shareProgress && old.sharedGoalEligible === current.sharedGoalEligible
      && old.sharedGoal?.settledIdr === current.sharedGoal?.settledIdr && old.sharedGoal?.targetIdr === current.sharedGoal?.targetIdr
      && JSON.stringify(old.members) === JSON.stringify(current.members)) return;
    live.current = current;
    setRoom(current);
  }, []);

  const handleError = useCallback((error: unknown, currentEpoch: number, affectedRoomId?: string) => {
    if (currentEpoch !== epoch.current) return;
    if (error instanceof ResponseError) {
      if (error.status === 403 && error.message === "access") abandon(affectedRoomId);
      if (error.status >= 500) setStatus("offline");
      setNotice(error.message);
    } else {
      setNotice("unavailable");
      setStatus("offline");
    }
  }, [abandon]);

  useEffect(() => {
    let saved = resumeRoomId ?? null;
    if (resumeRoomId === undefined) {
      try {
        if (!inviteToken || localStorage.getItem(acceptedStorage) === inviteToken) {
          saved = localStorage.getItem(roomStorage);
        }
      } catch { /* Optional storage. */ }
    }
    let disposed = false;
    let retry: ReturnType<typeof setTimeout>;
    const currentEpoch = ++epoch.current;
    live.current = undefined;
    activity.current = {};
    const finish = () => {
      if (!disposed) setRestored({ inviteToken, resumeRoomId });
    };
    queueMicrotask(() => {
      if (disposed || currentEpoch !== epoch.current) return;
      setRoom(undefined);
      setNotice(undefined);
      setInviteUrl("");
      setStatus("idle");
    });
    async function restore(savedId: string) {
      try {
        const result = await request(undefined, savedId);
        if (!disposed && currentEpoch === epoch.current) {
          applySnapshot(result.room, currentEpoch);
          setNotice(undefined);
        }
        finish();
      } catch (error) {
        if (disposed || currentEpoch !== epoch.current) {
          finish();
          return;
        }
        handleError(error, currentEpoch, savedId);
        if (!(error instanceof ResponseError) || error.status >= 500) {
          retry = setTimeout(() => void restore(savedId), 1250);
        } else finish();
      }
    }
    if (saved !== null) void restore(saved);
    else queueMicrotask(finish);
    return () => {
      disposed = true;
      clearTimeout(retry);
    };
  }, [inviteToken, resumeRoomId, applySnapshot, handleError]);

  const activeRoom = restoring ? undefined : room;
  const roomId = activeRoom?.id;
  useEffect(() => {
    if (!roomId) return;
    let disposed = false;
    let readTimer: ReturnType<typeof setTimeout>;
    let writeTimer: ReturnType<typeof setTimeout>;
    let projectionTimer: ReturnType<typeof setTimeout>;
    let reading = false;
    let writing = false;
    let readFailures = 0;
    let writeFailures = 0;
    let retryWriteAt = 0;
    let lastWrite = 0;
    let sent: RoomActivity = {};
    const currentEpoch = epoch.current;
    const currentRoomId = roomId;
    const active = () => !disposed && currentEpoch === epoch.current;
    const peerIsOnline = () => {
      const current = live.current;
      return current?.members.some((member) => member.id !== current.selfId && member.online);
    };
    const activityChanged = () => activity.current.avatar !== sent.avatar || activity.current.editing !== sent.editing;
    const backoff = (attempts: number) => Math.min(3000, 550 * 2 ** attempts);

    function scheduleWrite() {
      clearTimeout(writeTimer);
      if (!active() || writing || document.hidden) return;
      const peerOnline = peerIsOnline();
      const period = peerOnline && activityChanged() ? presenceInterval
        : peerOnline && activity.current.editing ? previewKeepAlive : presenceKeepAlive;
      const due = Math.max(retryWriteAt, lastWrite + period);
      writeTimer = setTimeout(() => void writePresence(), Math.max(0, due - Date.now()));
    }

    async function writePresence() {
      if (!active() || document.hidden) return;
      writing = true;
      const desired = activity.current;
      lastWrite = Date.now();
      try {
        await request({ action: "heartbeat", roomId: currentRoomId, ...desired, live: true });
        sent = desired;
        writeFailures = 0;
        retryWriteAt = 0;
      } catch (error) {
        retryWriteAt = Date.now() + backoff(++writeFailures);
        if (active() && error instanceof ResponseError && error.status === 403) {
          handleError(error, currentEpoch, currentRoomId);
        }
      } finally {
        writing = false;
        scheduleWrite();
      }
    }

    function readCadence() {
      if (document.hidden) return 3000;
      if (readFailures) return backoff(readFailures);
      if (!peerIsOnline()) return 850;
      const editing = activity.current.editing || live.current?.members.some((member) => member.editing);
      return editing ? 115 : 320;
    }

    async function readSnapshot() {
      if (!active() || reading) return;
      reading = true;
      const start = Date.now();
      try {
        const result = await request(undefined, currentRoomId, true);
        if (active()) {
          readFailures = 0;
          applySnapshot(result.room, currentEpoch, true);
          setNotice((previous) => previous === "unavailable" ? undefined : previous);
          scheduleWrite();
        }
      } catch (error) {
        readFailures++;
        if (active()) handleError(error, currentEpoch, currentRoomId);
      } finally {
        reading = false;
        if (active()) {
          const delay = readFailures ? readCadence() : Math.max(20, readCadence() - (Date.now() - start));
          readTimer = setTimeout(() => void readSnapshot(), delay);
        }
      }
    }

    async function refreshProjection() {
      if (!active()) return;
      try {
        if (document.hidden || !live.current?.sharedGoalEligible) return;
        const { room: projected } = await request(undefined, currentRoomId);
        const current = live.current;
        if (!active() || !projected || !current || current.id !== projected.id) return;
        const stillEligible = projected.sharedGoalEligible && current.sharedGoalEligible
          && projected.goalProposal?.version === current.goalProposal?.version;
        if (!stillEligible && projected.revision < current.revision) return;
        const sharedGoal = stillEligible ? projected.sharedGoal : undefined;
        if (current.sharedGoal?.settledIdr === sharedGoal?.settledIdr
          && current.sharedGoal?.targetIdr === sharedGoal?.targetIdr) return;
        // Slow finance reads never replace a newer room or drag snapshot.
        const merged = { ...current, sharedGoal };
        live.current = merged;
        setRoom(merged);
      } catch (error) {
        if (active() && error instanceof ResponseError && error.status === 403) {
          handleError(error, currentEpoch, currentRoomId);
        }
      } finally {
        if (active()) projectionTimer = setTimeout(() => void refreshProjection(), projectionInterval);
      }
    }

    function visibilityChanged() {
      if (!active()) return;
      scheduleWrite();
      if (!document.hidden && !reading) {
        clearTimeout(readTimer);
        void readSnapshot();
      }
    }

    wakeSync.current = scheduleWrite;
    document.addEventListener("visibilitychange", visibilityChanged);
    void readSnapshot();
    scheduleWrite();
    projectionTimer = setTimeout(() => void refreshProjection(), projectionInterval);
    return () => {
      disposed = true;
      clearTimeout(readTimer);
      clearTimeout(writeTimer);
      clearTimeout(projectionTimer);
      wakeSync.current = undefined;
      document.removeEventListener("visibilitychange", visibilityChanged);
    };
  }, [roomId, applySnapshot, handleError]);

  const submit = useCallback(async (input: RoomCommand, onAcknowledged?: (room: RoomSnapshot | undefined) => void) => {
    if (restoring) return false;
    if (sending.current) {
      setNotice("busy");
      return false;
    }
    sending.current = true;
    setBusy(true);
    setNotice(undefined);
    if (input.action === "create" || input.action === "accept") setStatus("connecting");
    const currentEpoch = epoch.current;
    try {
      const result = await request(input);
      if (currentEpoch !== epoch.current) return false;
      if ((input.action === "create" || input.action === "accept") && result.room) {
        try {
          localStorage.setItem(roomStorage, result.room.id);
          if (input.action === "accept") localStorage.setItem(acceptedStorage, input.invite);
          else localStorage.removeItem(acceptedStorage);
        } catch { /* Session remains usable without storage. */ }
      }
      if (input.action === "leave") abandon(input.roomId);
      else applySnapshot(result.room, currentEpoch, input.action === "edit");
      onAcknowledged?.(result.room);
      if (result.invite) setInviteUrl(result.inviteUrl ?? new URL(`/lab/invite/${result.invite}`, location.origin).href);
      return true;
    } catch (error) {
      handleError(error, currentEpoch, "roomId" in input ? input.roomId : undefined);
      if (input.action === "create" || input.action === "accept") {
        setStatus((previous) => previous === "connecting" ? "idle" : previous);
      }
      if (error instanceof ResponseError && error.status === 409
        && (input.action === "edit" || input.action === "approveTarget")) {
        try { applySnapshot((await request(undefined, input.roomId)).room, currentEpoch); }
        catch (refreshError) { handleError(refreshError, currentEpoch, input.roomId); }
      }
      return false;
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }, [abandon, handleError, applySnapshot, restoring]);

  const publishPresence = useCallback((avatar: GamePresence) => {
    const previous = activity.current.avatar;
    if (previous?.x === avatar.x && previous.y === avatar.y && previous.avatar === avatar.avatar
      && previous.emote === avatar.emote) return;
    activity.current = { ...activity.current, avatar };
    wakeSync.current?.();
  }, []);

  const publishEditing = useCallback((preview: FurnitureEditPreview | null) => {
    const previous = activity.current.editing;
    if (!preview) {
      if (!previous) return;
      activity.current = { ...activity.current, editing: null };
    } else {
      const item = live.current?.furniture.find(({ id }) => id === preview.itemId);
      if (!item || !Number.isFinite(preview.x) || !Number.isFinite(preview.y)) return;
      const x = Math.round(Math.max(-2, Math.min(roomWidth + 2, preview.x)) * 100) / 100;
      const y = Math.round(Math.max(-2, Math.min(roomDepth + 2, preview.y)) * 100) / 100;
      const version = previous?.itemId === preview.itemId ? previous.version : item.version;
      if (previous?.itemId === preview.itemId && previous.x === x && previous.y === y && previous.rotation === preview.rotation) return;
      activity.current = { ...activity.current, editing: { ...preview, x, y, version } };
    }
    wakeSync.current?.();
  }, []);

  const saveFurniture = useCallback(async (next: RoomItem[], base?: SharedFurniture[], expected?: FurnitureEditExpectation): Promise<FurnitureSaveResult> => {
    const current = live.current;
    if (!current) return { ok: false };
    const changes = difference(base ?? current.furniture, next).map((change) => {
      const itemId = change.kind === "put" ? change.object.id : change.objectId;
      return itemId === expected?.itemId ? { ...change, version: expected.version } : change;
    });
    let saved: RoomSnapshot | undefined = current;
    if (changes.length && !await submit({ action: "edit", roomId: current.id, operationId: operationId(), changes }, (room) => { saved = room; })) {
      return { ok: false };
    }
    return saved?.id === current.id ? { ok: true, furniture: saved.furniture } : { ok: false };
  }, [submit]);

  return {
    room: activeRoom, busy, status, notice, restoring, inviteUrl, publishPresence, publishEditing, saveFurniture,
    create: (name: string, furniture?: RoomItem[], template?: RoomTemplate) => submit({ action: "create", name, furniture, template }),
    accept: (name: string) => inviteToken ? submit({ action: "accept", invite: inviteToken, name }) : Promise.resolve(false),
    generateInvite: () => roomId ? submit({ action: "invite", roomId }) : Promise.resolve(false),
    sendMessage: (text: string) => roomId ? submit({ action: "chat", roomId, operationId: operationId(), text }) : Promise.resolve(false),
    proposeTarget: (targetIdr: number) => roomId ? submit({ action: "proposeTarget", roomId, targetIdr }) : Promise.resolve(false),
    approveTarget: (version: number, approve: boolean) => roomId ? submit({ action: "approveTarget", roomId, version, approve }) : Promise.resolve(false),
    setConsent: (share: boolean) => roomId ? submit({ action: "consent", roomId, share }) : Promise.resolve(false),
    revoke: (memberId: string) => roomId ? submit({ action: "revoke", roomId, memberId }) : Promise.resolve(false),
    leave: () => roomId ? submit({ action: "leave", roomId }) : Promise.resolve(false),
  };
}

export type CollaborationController = ReturnType<typeof useCollaboration>;
