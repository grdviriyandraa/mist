"use client";

import dynamic from "next/dynamic";
import { UsersRound } from "lucide-react";
import { useMemo, useState } from "react";
import Collaboration, { useCollaboration } from "@/features/collaboration/collaboration-experience";
import type { RoomItem } from "@/game/world";
import { translate, type Language, type Persona } from "./content";

const Game = dynamic(() => import("@/game/game-experience"), { ssr: false });

export function RoomExperience({ language, persona, progress, inviteToken, onOpenBank, roomKey }: {
  language: Language;
  persona: Persona;
  progress: number;
  inviteToken?: string;
  onOpenBank: (persona?: Persona) => void;
  roomKey?: string;
}) {
  const collaboration = useCollaboration({ language, inviteToken });
  const room = collaboration.room;
  const self = room?.members.find((member) => member.id === room.selfId);
  const openBank = () => onOpenBank(self ? (self.role === "owner" ? "raka" : "naya") : undefined);
  const [localFurniture, setLocalFurniture] = useState<RoomItem[]>();
  const remotePlayers = useMemo(() => room?.members
    .filter((member) => member.id !== room.selfId && member.online && member.avatar)
    .flatMap((member) => member.avatar ? [{ ...member.avatar, label: member.name }] : []), [room]);
  return <>
    <Game
      mode="room"
      language={language}
      progress={progress * 100}
      onOpenBank={openBank}
      storageKey={roomKey ?? persona}
      roomItems={room?.furniture}
      remotePlayers={remotePlayers}
      onRoomItemsChange={room ? (items) => { void collaboration.updateFurniture(items, room.furniture); } : setLocalFurniture}
      onPresence={room ? collaboration.publishPresence : undefined}
    />
    <details className="room-together panel" open={inviteToken || room ? true : undefined}>
      <summary><UsersRound size={18} /> {translate(language, ["Together Mode", "Together Mode"])}</summary>
      <Collaboration language={language} inviteToken={inviteToken} controller={collaboration} initialFurniture={localFurniture} onOpenBank={openBank} />
    </details>
  </>;
}
