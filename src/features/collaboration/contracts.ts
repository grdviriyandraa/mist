import type { GamePresence, RoomItem } from "../../game/world";

export type RoomFurniture = RoomItem;

export type SharedFurniture = RoomFurniture & { version: number };

export type AvatarPresence = GamePresence;

export type RoomMember = {
  id: string;
  name: string;
  role: "owner" | "partner";
  online: boolean;
  avatar?: AvatarPresence;
};

export type RoomMessage = {
  id: string;
  memberId: string;
  text: string;
  at: number;
};

export type RoomSnapshot = {
  id: string;
  revision: number;
  selfId: string;
  members: RoomMember[];
  furniture: SharedFurniture[];
  messages: RoomMessage[];
  shareProgress: boolean;
  sharedGoal?: { targetIdr: number; settledIdr: number };
};

export type FurnitureChange =
  | { kind: "put"; version: number; object: RoomFurniture }
  | { kind: "remove"; version: number; objectId: string };

export type RoomCommand =
  | { action: "create"; name: string; furniture?: RoomFurniture[] }
  | { action: "accept"; invite: string; name: string }
  | { action: "invite"; roomId: string }
  | { action: "heartbeat"; roomId: string; avatar?: AvatarPresence }
  | { action: "chat"; roomId: string; operationId: string; text: string }
  | { action: "edit"; roomId: string; operationId: string; changes: FurnitureChange[] }
  | { action: "consent"; roomId: string; share: boolean }
  | { action: "revoke"; roomId: string; memberId: string }
  | { action: "leave"; roomId: string };

export type RoomResponse = {
  room?: RoomSnapshot;
  invite?: string;
  notice?: string;
};
