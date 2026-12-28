import { applyInventoryEquipmentCommand, isInventoryClaspCommand, type InventoryEquipmentCommand } from "@/lib/game/inventory";
import { updateOwnedBuild, type OwnedBuildResult } from "./owned-build";

export type ServerEquipmentCommand = InventoryEquipmentCommand;

export async function changeEquipment(
  userId: string,
  id: string,
  command: ServerEquipmentCommand,
): Promise<OwnedBuildResult> {
  return updateOwnedBuild(userId, id, (current) => {
    const res = applyInventoryEquipmentCommand(current, command);
    if (!res.ok) return res;
    return {
      ok: true,
      build: { ...res.build, shopRevision: (current.shopRevision ?? 0) + 1 },
    };
  }, { globalCheckpointOnly: isInventoryClaspCommand(command) });
}
