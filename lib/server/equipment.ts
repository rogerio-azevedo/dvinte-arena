import { equipItem, unequipItem } from "@/lib/game/inventory";
import type { EquipSlot } from "@/lib/rules/types";
import { updateOwnedBuild, type OwnedBuildResult } from "./owned-build";

export async function changeEquipment(
  userId: string,
  id: string,
  command: { action: "equip"; itemId: string; slot?: EquipSlot } | { action: "unequip"; slot: EquipSlot },
): Promise<OwnedBuildResult> {
  return updateOwnedBuild(userId, id, (current) =>
    command.action === "equip"
      ? equipItem(current, command.itemId, command.slot)
      : unequipItem(current, command.slot),
  );
}
