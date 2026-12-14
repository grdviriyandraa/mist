import { templates, type RoomTemplate } from "@/game/world";
import { isPersona, type Persona } from "./content";

export type RoomBankSource = { template: RoomTemplate; roomId?: string };
export type RoomBankHandoff = RoomBankSource & { persona: Persona; estimate?: number };
export type RoomJourney = "bank" | "room";

export const roomBankStorage = "mylab-room-bank";

export function parseRoomBankHandoff(raw: string | null): RoomBankHandoff | undefined {
  if (!raw) return;
  try {
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== "object") return;
    const { persona, template, roomId, estimate } = value as Record<string, unknown>;
    if (typeof persona !== "string" || !isPersona(persona) || typeof template !== "string" || !Object.hasOwn(templates, template)) return;
    if (roomId !== undefined && (typeof roomId !== "string" || !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(roomId))) return;
    if (estimate !== undefined && (typeof estimate !== "number" || !Number.isSafeInteger(estimate) || estimate < 0)) return;
    return { persona, template: template as RoomTemplate, roomId, estimate };
  } catch {
    return;
  }
}
