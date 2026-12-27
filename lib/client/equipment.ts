import { refreshCharacters } from "@/lib/client/characters";
import type { CharacterBuild, EquipSlot } from "@/lib/rules/types";

export type EquipmentCommand =
  | { action: "equip"; itemId: string; slot?: EquipSlot }
  | { action: "unequip"; slot: EquipSlot };

export type WildingClaspEquipmentCommand =
  | {
      action: "attach-clasp";
      claspInstanceId?: string;
      targetInstanceId?: string;
      targetSlot?: EquipSlot;
    }
  | {
      action: "detach-clasp";
      claspInstanceId?: string;
      targetInstanceId?: string;
      targetSlot?: EquipSlot;
    };

export type ExtendedEquipmentCommand = EquipmentCommand | WildingClaspEquipmentCommand;

export async function changeEquipment(
  id: string,
  command: ExtendedEquipmentCommand,
): Promise<CharacterBuild> {
  const res = await fetch(`/api/characters/${id}/equipment`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(command),
  });
  const body = (await res.json()) as { character?: CharacterBuild; error?: string };
  if (!res.ok || !body.character) {
    throw new Error(body.error ?? "Não foi possível mudar o equipamento.");
  }
  await refreshCharacters();
  return body.character;
}
