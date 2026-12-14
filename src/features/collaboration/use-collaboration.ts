"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { GamePresence, Language, RoomItem, RoomTemplate } from "../../game/world";
import type { FurnitureChange, RoomCommand, RoomResponse, RoomSnapshot, SharedFurniture } from "./contracts";

const roomStorage = "mist-together-room";
const acceptedStorage = "mist-together-accepted";
const endpoint = "/api/collaboration";

export type FurnitureSaveResult = { ok: true; furniture: SharedFurniture[] } | { ok: false };

type RoomRestore = {
  inviteToken?: string;
  resumeRoomId?: string | null;
};

class ResponseError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

async function request(input?: RoomCommand, roomId?: string): Promise<RoomResponse> {
  const options: RequestInit = {
    cache: "no-store", signal: AbortSignal.timeout(7000),
  };
  if (input) {
    options.method = "POST";
    options.headers = { "Content-Type": "application/json" };
    options.body = JSON.stringify(input);
  }
  const url = roomId ? `${endpoint}?roomId=${encodeURIComponent(roomId)}` : endpoint;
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
  const priorPose = useRef<GamePresence>(undefined);
  const lastPose = useRef(0);
  const poseTimeout = useRef<ReturnType<typeof setTimeout>>(undefined);

  const abandon = useCallback((affectedRoomId: string | undefined) => {
    epoch.current++;
    live.current = undefined;
    priorPose.current = undefined;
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

  const applySnapshot = useCallback((snapshot: RoomSnapshot | undefined, currentEpoch: number) => {
    if (!snapshot || currentEpoch !== epoch.current) return;
    const old = live.current;
    if (old?.id === snapshot.id && old.revision > snapshot.revision) return;
    live.current = snapshot;
    setRoom(snapshot);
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
    priorPose.current = undefined;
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
    let lastHeartbeat = 0;
    const currentEpoch = epoch.current;
    async function poll() {
      if (disposed || currentEpoch !== epoch.current || !roomId) return;
      try {
        const beat = Date.now() - lastHeartbeat > 4500 && document.visibilityState !== "hidden";
        if (beat) lastHeartbeat = Date.now();
        const result = beat ? await request({ action: "heartbeat", roomId }) : await request(undefined, roomId);
        if (!disposed) {
          applySnapshot(result.room, currentEpoch);
          setNotice((previous) => previous === "unavailable" ? undefined : previous);
        }
      } catch (error) {
        if (!disposed) handleError(error, currentEpoch, roomId);
      } finally {
        if (!disposed && currentEpoch === epoch.current) {
          timer = setTimeout(poll, document.visibilityState === "hidden" ? 3000 : 650);
        }
      }
    }
    void poll();
    return () => {
      disposed = true;
      clearTimeout(timer);
      clearTimeout(poseTimeout.current);
      poseTimeout.current = undefined;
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
      else applySnapshot(result.room, currentEpoch);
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
    const previous = priorPose.current;
    if (previous?.x === avatar.x && previous.y === avatar.y && previous.avatar === avatar.avatar
      && previous.emote === avatar.emote) return;
    priorPose.current = avatar;
    if (!live.current || poseTimeout.current) return;
    poseTimeout.current = setTimeout(() => {
      poseTimeout.current = undefined;
      const current = live.current;
      const pose = priorPose.current;
      if (!current || !pose) return;
      lastPose.current = Date.now();
      const currentEpoch = epoch.current;
      void request({ action: "heartbeat", roomId: current.id, avatar: pose })
        .catch((error: unknown) => handleError(error, currentEpoch, current.id));
    }, Math.max(0, 235 - (Date.now() - lastPose.current)));
  }, [handleError]);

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
    room: activeRoom, busy, status, notice, restoring, inviteUrl, publishPresence, saveFurniture,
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
