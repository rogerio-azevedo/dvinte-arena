import { refreshCharacters } from "@/lib/client/characters";
import type { CharacterBuild } from "@/lib/rules/types";
import type { InventoryEquipmentCommand, InventoryClaspCommand } from "@/lib/game/inventory";

export type EquipmentCommand = Exclude<InventoryEquipmentCommand, InventoryClaspCommand>;
export type WildingClaspEquipmentCommand = InventoryClaspCommand;
export type ExtendedEquipmentCommand = InventoryEquipmentCommand;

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
