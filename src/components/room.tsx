"use client";

import dynamic from "next/dynamic";
import { UsersRound } from "lucide-react";
import { useMemo, useState } from "react";
import Collaboration, { useCollaboration } from "@/features/collaboration/collaboration-experience";
import { templates, type RoomItem, type RoomTemplate } from "@/game/world";
import { translate, type Language, type Persona } from "./content";
import type { RoomBankSource } from "./room-bank";

const Game = dynamic(() => import("@/game/game-experience"), { ssr: false });

export function RoomExperience({ language, persona, progress, inviteToken, onOpenBank, roomKey, template, showTogether, resumeRoomId }: {
  language: Language;
  persona: Persona;
  progress: number;
  inviteToken?: string;
  onOpenBank: (source: RoomBankSource, persona: Persona, furnishingEstimate?: number) => void;
  roomKey?: string;
  template: RoomTemplate;
  showTogether?: boolean;
  resumeRoomId?: string | null;
}) {
  const collaboration = useCollaboration({ language, inviteToken, resumeRoomId });
  const room = collaboration.room;
  const editorState = collaboration.status === "offline" && (room || collaboration.restoring) ? "offline"
    : collaboration.restoring || collaboration.status === "connecting" ? "loading" : undefined;
  const self = room?.members.find((member) => member.id === room.selfId);
  const bankPersona = self ? (self.role === "owner" ? "raka" : "naya") : persona;
  const roomTemplate = room?.template ?? template;
  const source = { template: roomTemplate, roomId: room?.id };
  const openBank = () => onOpenBank(source, bankPersona);
  const [localFurniture, setLocalFurniture] = useState<RoomItem[]>();
  const remotePlayers = useMemo(() => room?.members
    .filter((member) => member.id !== room.selfId && member.online && member.avatar)
    .flatMap((member) => member.avatar ? [{ ...member.avatar, label: member.name }] : []), [room]);
  return <>
    <Game
      key={room?.id ?? "personal"}
      mode="room"
      language={language}
      progress={progress * 100}
      onOpenBank={openBank}
      onPlanFurnishing={(estimate) => onOpenBank(source, bankPersona, estimate)}
      storageKey={roomKey ?? persona}
      template={roomTemplate}
      roomItems={room?.furniture}
      remotePlayers={remotePlayers}
      playerLabel={self?.name}
      onInitialRoomItems={setLocalFurniture}
      onRoomItemsChange={setLocalFurniture}
      onSharedEdit={room ? (items) => collaboration.saveFurniture(items, room.furniture) : undefined}
      editorState={editorState}
      onPresence={room ? collaboration.publishPresence : undefined}
    />
    <details id="together" className="room-together panel" open={inviteToken || room || showTogether ? true : undefined}>
      <summary><UsersRound size={18} /> {translate(language, ["Together Mode", "Together Mode"])}</summary>
      <Collaboration language={language} inviteToken={inviteToken} controller={collaboration} initialTemplate={template} initialFurniture={localFurniture ?? templates[template].items} onOpenBank={openBank} />
    </details>
  </>;
}
