import type { GamePresence, RoomItem, RoomTemplate } from "../../game/world";

export type RoomFurniture = RoomItem;

export type SharedFurniture = RoomFurniture & { version: number };

export type AvatarPresence = GamePresence;

export type FurnitureEditPreview = Pick<RoomFurniture, "x" | "y" | "rotation"> & { itemId: string };

export type FurnitureEditPresence = FurnitureEditPreview & { version: number };

export type RoomMember = {
  id: string;
  name: string;
  role: "owner" | "partner";
  online: boolean;
  avatar?: AvatarPresence;
  editing?: FurnitureEditPreview;
};

export type RoomMessage = {
  id: string;
  memberId: string;
  text: string;
  at: number;
};

export type GoalProposal = {
  version: number;
  targetIdr: number;
  approvedMemberIds: string[];
};

export type RoomSnapshot = {
  id: string;
  revision: number;
  template: RoomTemplate;
  selfId: string;
  members: RoomMember[];
  furniture: SharedFurniture[];
  messages: RoomMessage[];
  goalProposal?: GoalProposal & { approved: boolean };
  shareProgress: boolean;
  sharedGoalEligible?: true;
  sharedGoal?: { targetIdr: number; settledIdr: number };
};

export type FurnitureChange =
  | { kind: "put"; version: number; object: RoomFurniture }
  | { kind: "remove"; version: number; objectId: string };

export type RoomCommand =
  | { action: "create"; name: string; furniture?: RoomFurniture[]; template?: RoomTemplate }
  | { action: "accept"; invite: string; name: string }
  | { action: "invite"; roomId: string }
  | { action: "heartbeat"; roomId: string; avatar?: AvatarPresence; editing?: FurnitureEditPresence | null; live?: true }
  | { action: "chat"; roomId: string; operationId: string; text: string }
  | { action: "edit"; roomId: string; operationId: string; changes: FurnitureChange[] }
  | { action: "proposeTarget"; roomId: string; targetIdr: number }
  | { action: "approveTarget"; roomId: string; version: number; approve: boolean }
  | { action: "consent"; roomId: string; share: boolean }
  | { action: "revoke"; roomId: string; memberId: string }
  | { action: "leave"; roomId: string };

export type RoomResponse = {
  room?: RoomSnapshot;
  invite?: string;
  inviteUrl?: string;
  notice?: string;
};
