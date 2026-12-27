import {
  attachWildingClaspOnBuild,
  detachWildingClaspOnBuild,
  equipItem,
  unequipItem,
} from "@/lib/game/inventory";
import type { EquipSlot } from "@/lib/rules/types";
import { updateOwnedBuild, type OwnedBuildResult } from "./owned-build";

export type ServerEquipmentCommand =
  | { action: "equip"; itemId: string; slot?: EquipSlot }
  | { action: "unequip"; slot: EquipSlot }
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

export async function changeEquipment(
  userId: string,
  id: string,
  command: ServerEquipmentCommand,
): Promise<OwnedBuildResult> {
  return updateOwnedBuild(userId, id, (current) => {
    const res =
      command.action === "equip"
        ? equipItem(current, command.itemId, command.slot)
        : command.action === "unequip"
          ? unequipItem(current, command.slot)
          : command.action === "attach-clasp"
            ? attachWildingClaspOnBuild(current, {
                claspInstanceId: command.claspInstanceId,
                targetInstanceId: command.targetInstanceId,
                targetSlot: command.targetSlot,
              })
            : detachWildingClaspOnBuild(current, {
                claspInstanceId: command.claspInstanceId,
                targetInstanceId: command.targetInstanceId,
                targetSlot: command.targetSlot,
              });
    if (!res.ok) return res;
    return {
      ok: true,
      build: {
        ...res.build,
        shopRevision: (current.shopRevision ?? 0) + 1,
      },
    };
  });
}
