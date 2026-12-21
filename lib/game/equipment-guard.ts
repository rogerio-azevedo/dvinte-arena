import { isMagicItemId } from "@/lib/data/srd";
import type { CharacterBuild } from "@/lib/rules/types";

export function equipmentForSave(
  existing: CharacterBuild | null,
  incoming: CharacterBuild,
): { ok: true; build: CharacterBuild } | { ok: false; error: string } {
  if (!existing) {
    if (
      isMagicItemId(incoming.weaponId) ||
      isMagicItemId(incoming.armorId) ||
      isMagicItemId(incoming.shieldId) ||
      (incoming.bag?.length ?? 0) > 0 ||
      Object.keys(incoming.gear ?? {}).length > 0
    ) {
      return { ok: false, error: "Itens mágicos não entram na criação." };
    }
    return {
      ok: true,
      build: { ...incoming, bag: undefined, gear: undefined, weaponFocusId: undefined },
    };
  }
  return {
    ok: true,
    build: {
      ...incoming,
      bag: existing.bag,
      gear: existing.gear,
      weaponId: existing.weaponId,
      armorId: existing.armorId,
      shieldId: existing.shieldId,
      weaponFocusId: existing.weaponFocusId,
    },
  };
}
