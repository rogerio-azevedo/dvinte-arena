import { getCatalogItem, isMagicItemId } from "@/lib/data/srd";
import type { CharacterBuild } from "@/lib/rules/types";
import { validatePurchase } from "./shop";

function isPremiumGear(id: string | null | undefined): boolean {
  if (!id) return false;
  return isMagicItemId(id) || id.startsWith("mw-");
}

function legacyBuild(incoming: CharacterBuild): { ok: true; build: CharacterBuild } | { ok: false; error: string } {
  const ids = [
    incoming.weaponId,
    incoming.armorId,
    incoming.shieldId,
    ...(incoming.bag ?? []),
    ...Object.values(incoming.gear ?? {}),
  ];
  if (ids.some((id) => isPremiumGear(id))) {
    return { ok: false, error: "Itens mágicos e de obra-prima não entram na criação." };
  }
  return {
    ok: true,
    build: { ...incoming, bag: undefined, gear: undefined, weaponFocusId: undefined, goldCp: undefined },
  };
}

export function equipmentForSave(
  existing: CharacterBuild | null,
  incoming: CharacterBuild,
  options: { legacy?: boolean } = {},
): { ok: true; build: CharacterBuild } | { ok: false; error: string } {
  if (!existing) {
    if (options.legacy) return legacyBuild(incoming);
    if (incoming.goldCp === undefined) {
      return { ok: false, error: "A criação precisa do dinheiro da compra." };
    }
    const paid = { ...incoming, gear: undefined, weaponFocusId: undefined };
    const problem = validatePurchase(paid);
    if (problem) return { ok: false, error: problem };
    for (const id of [paid.weaponId, paid.armorId, paid.shieldId, ...(paid.bag ?? [])]) {
      if (id && !getCatalogItem(id) && id !== "none") {
        return { ok: false, error: "Item inválido." };
      }
    }
    return { ok: true, build: paid };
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
      goldCp: existing.goldCp,
    },
  };
}
