"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { roomDepth, roomWidth, type GamePresence, type Language, type RoomItem, type RoomTemplate } from "../../game/world";
import type {
  FurnitureChange, FurnitureEditPresence, FurnitureEditPreview, RoomCommand, RoomResponse, RoomSnapshot, SharedFurniture,
} from "./contracts";

const roomStorage = "mist-together-room";
const acceptedStorage = "mist-together-accepted";
const endpoint = "/api/collaboration";
const presenceInterval = 220;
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
    live.current = current;
    setRoom(current);
    setStatus("connected");
    if (snapshot.members.length > 1) setInviteUrl("");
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
    let timer: ReturnType<typeof setTimeout>;
    let nextSyncAt = 0;
    let inFlight = false;
    let failures = 0;
    let lastWrite = 0;
    let lastProjection = Date.now();
    let sent: RoomActivity = {};
    const currentEpoch = epoch.current;
    const currentRoomId = roomId;

    const peerIsOnline = () => live.current?.members.some((member) => member.id !== live.current?.selfId && member.online);
    const activityChanged = () => activity.current.avatar !== sent.avatar || activity.current.editing !== sent.editing;

    function schedule(delay: number) {
      clearTimeout(timer);
      nextSyncAt = Date.now() + delay;
      timer = setTimeout(() => void sync(), delay);
    }

    function wake() {
      if (disposed || inFlight || failures || document.hidden || !peerIsOnline()) return;
      const delay = Math.max(0, presenceInterval - (Date.now() - lastWrite));
      if (Date.now() + delay < nextSyncAt) schedule(delay);
    }

    function visibilityChanged() {
      if (!disposed && !inFlight && !document.hidden) schedule(0);
    }

    async function sync() {
      if (disposed || currentEpoch !== epoch.current) return;
      inFlight = true;
      const now = Date.now();
      const desired = activity.current;
      const writeAge = now - lastWrite;
      const peerOnline = peerIsOnline();
      const readProjection = live.current?.sharedGoalEligible && now - lastProjection >= projectionInterval;
      const writePresence = !readProjection && !document.hidden && writeAge >= presenceInterval && (
        writeAge >= presenceKeepAlive || peerOnline && (activityChanged() || Boolean(desired.editing && writeAge >= previewKeepAlive))
      );
      try {
        if (writePresence) lastWrite = now;
        const result = writePresence
          ? await request({ action: "heartbeat", roomId: currentRoomId, ...desired, live: true })
          : await request(undefined, currentRoomId, !readProjection);
        if (!disposed && currentEpoch === epoch.current) {
          if (writePresence) sent = desired;
          if (readProjection) lastProjection = Date.now();
          failures = 0;
          applySnapshot(result.room, currentEpoch, !readProjection);
          setNotice((previous) => previous === "unavailable" ? undefined : previous);
        }
      } catch (error) {
        failures++;
        if (!disposed) handleError(error, currentEpoch, currentRoomId);
      } finally {
        inFlight = false;
        if (!disposed && currentEpoch === epoch.current) {
          const editing = activity.current.editing || live.current?.members.some((member) => member.editing);
          const delay = document.hidden ? 3000
            : failures ? Math.min(3000, 550 * 2 ** failures)
            : !peerIsOnline() ? 850
            : activityChanged() ? Math.max(0, presenceInterval - (Date.now() - lastWrite))
            : editing ? 245 : 350;
          schedule(delay);
        }
      }
    }

    wakeSync.current = wake;
    document.addEventListener("visibilitychange", visibilityChanged);
    void sync();
    return () => {
      disposed = true;
      clearTimeout(timer);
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
      if (result.invite) setInviteUrl(new URL(`/lab/invite/${result.invite}`, location.origin).href);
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

  const saveFurniture = useCallback(async (next: RoomItem[], base?: SharedFurniture[]): Promise<FurnitureSaveResult> => {
    const current = live.current;
    if (!current) return { ok: false };
    const changes = difference(base ?? current.furniture, next);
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
