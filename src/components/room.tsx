"use client";

import dynamic from "next/dynamic";
import { ArrowDown, ArrowUpRight, House, UserRound, UserRoundPlus, UsersRound } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import Collaboration, { useCollaboration } from "@/features/collaboration/collaboration-experience";
import { templates, type RoomItem, type RoomTemplate } from "@/game/world";
import { translate, type Language, type Persona } from "./content";
import type { RoomBankSource } from "./room-bank";

const Game = dynamic(() => import("@/game/game-experience"), { ssr: false });

function moveFocusTo(target: HTMLElement | null | undefined) {
  if (!target) return;
  target.focus({ preventScroll: true });
  target.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
}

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
  const togetherPanel = useRef<HTMLDetailsElement>(null);
  const editor = useRef<HTMLDivElement>(null);
  const [localFurniture, setLocalFurniture] = useState<RoomItem[]>();
  const remotePlayers = useMemo(() => room?.members
    .filter((member) => member.id !== room.selfId && member.online && member.avatar)
    .flatMap((member) => member.avatar ? [{ ...member.avatar, label: member.name }] : []), [room]);
  const remoteEdits = useMemo(() => room?.members.flatMap((member) =>
    member.id !== room.selfId && member.online && member.editing
      ? [{ memberId: member.id, label: member.name, preview: member.editing }]
      : []), [room]);
  const t = (pair: readonly [string, string]) => translate(language, pair);
  const lobbyFirst = Boolean(inviteToken || showTogether);
  const lobby = <details id="together" className="room-together" ref={togetherPanel} open={lobbyFirst || room ? true : undefined}>
    <summary><UsersRound size={20} aria-hidden="true" /> Together Mode</summary>
    <Collaboration language={language} inviteToken={inviteToken} controller={collaboration} initialTemplate={template} initialFurniture={localFurniture ?? templates[template].items} designReady={localFurniture !== undefined} onOpenBank={openBank} />
    {lobbyFirst && room && <button type="button" className="room-editor-link" onClick={() => moveFocusTo(editor.current?.querySelector("canvas"))}>
      <House size={17} aria-hidden="true" /> {t(["Tata kamar bersama", "Arrange the room together"])} <ArrowDown size={16} aria-hidden="true" />
    </button>}
  </details>;

  return <>
    {lobbyFirst ? lobby : <div className="room-session">
      <span className="room-session-label">
        {room ? <UsersRound size={18} aria-hidden="true" /> : <UserRound size={18} aria-hidden="true" />}
        <strong>{room ? t(["Tata bersama", "Edit together"]) : t(["Tata sendiri", "Edit on your own"])}</strong>
        {room && <span>{t([`${room.members.length}/2 anggota`, `${room.members.length}/2 members`])}</span>}
      </span>
      <button type="button" className="room-session-action" aria-controls="together" onClick={() => {
        const panel = togetherPanel.current;
        if (!panel) return;
        panel.open = true;
        moveFocusTo(panel.querySelector("summary"));
      }}>
        {room ? <UsersRound size={17} aria-hidden="true" /> : <UserRoundPlus size={17} aria-hidden="true" />}
        {room ? t(["Kelola Together Mode", "Manage Together Mode"]) : t(["Buka Together Mode", "Open Together Mode"])}
        <ArrowUpRight size={15} aria-hidden="true" />
      </button>
    </div>}
    <div className="room-editor-view" ref={editor}>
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
        remoteEdits={collaboration.status === "connected" ? remoteEdits : undefined}
        playerLabel={self?.name}
        onInitialRoomItems={setLocalFurniture}
        onRoomItemsChange={setLocalFurniture}
        onSharedEdit={room ? (items, expected) => collaboration.saveFurniture(items, room.furniture, expected) : undefined}
        editorState={editorState}
        onPresence={room ? collaboration.publishPresence : undefined}
        onEditPreview={room ? collaboration.publishEditing : undefined}
      />
    </div>
    {!lobbyFirst && lobby}
  </>;
}
