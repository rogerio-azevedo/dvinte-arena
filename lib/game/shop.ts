import { getCatalogItem, getClass, listCatalogItems, wealthForLevel, type CatalogItem } from "@/lib/data/srd";
import type { CharacterBuild } from "@/lib/rules/types";

export interface ShopKit {
  weaponId: string;
  armorId: string | null;
  shieldId: string | null;
}

export const SUGGESTED_KITS: Record<string, ShopKit> = {
  fighter: { weaponId: "longsword", armorId: "chain-shirt", shieldId: "heavy-steel" },
  cleric: { weaponId: "mace", armorId: "chain-shirt", shieldId: "light-wooden" },
  rogue: { weaponId: "dagger", armorId: "studded-leather", shieldId: null },
  wizard: { weaponId: "quarterstaff", armorId: null, shieldId: null },
  ranger: { weaponId: "longbow", armorId: "leather", shieldId: null },
  barbarian: { weaponId: "battleaxe", armorId: "leather", shieldId: null },
  paladin: { weaponId: "longsword", armorId: "chain-shirt", shieldId: "heavy-steel" },
  sorcerer: { weaponId: "quarterstaff", armorId: null, shieldId: null },
  bard: { weaponId: "rapier", armorId: "leather", shieldId: null },
  druid: { weaponId: "quarterstaff", armorId: "leather", shieldId: null },
  monk: { weaponId: "quarterstaff", armorId: null, shieldId: null },
  warlock: { weaponId: "quarterstaff", armorId: "leather", shieldId: null },
  binder: { weaponId: "mace", armorId: "leather", shieldId: null },
};

const KIT_EXTRAS: Record<string, string[]> = {
  rogue: ["light-crossbow"],
  wizard: ["light-crossbow"],
  sorcerer: ["light-crossbow"],
};

export function budgetCp(classId: string, level: number): number {
  return wealthForLevel(classId, level) * 100;
}

export function priceCp(itemId: string): number {
  const item = getCatalogItem(itemId);
  if (!item) throw new Error(`Item desconhecido: ${itemId}`);
  return Math.round(item.price * 100);
}

export function formatCp(cp: number): string {
  const sign = cp < 0 ? "-" : "";
  const abs = Math.abs(cp);
  const gold = Math.floor(abs / 100);
  const silver = Math.floor((abs % 100) / 10);
  const copper = abs % 10;
  const parts: string[] = [];
  if (gold || (!silver && !copper)) parts.push(`${gold} PO`);
  if (silver) parts.push(`${silver} PP`);
  if (copper) parts.push(`${copper} PC`);
  return `${sign}${parts.join(" ")}`;
}

export function kitItemIds(classId: string): string[] {
  const kit = SUGGESTED_KITS[classId] ?? SUGGESTED_KITS.fighter!;
  return [kit.weaponId, kit.armorId, kit.shieldId, ...(KIT_EXTRAS[classId] ?? [])].filter(
    (id): id is string => Boolean(id),
  );
}

export function ownedIds(
  build: Pick<
    CharacterBuild,
    "weaponId" | "secondaryWeaponId" | "armorId" | "shieldId" | "bag" | "gear" | "slotlessGear"
  >,
): string[] {
  return [
    build.weaponId,
    build.secondaryWeaponId,
    build.armorId,
    build.shieldId,
    ...(build.bag ?? []),
    ...(build.slotlessGear ?? []),
    ...Object.values(build.gear ?? {}),
  ].filter((id): id is string => Boolean(id) && id !== "none");
}

export function spentCp(ids: string[]): number {
  return ids.reduce((sum, id) => sum + priceCp(id), 0);
}

export function shopItems(
  classId: string,
  extraWeaponProficiencies: readonly string[] = [],
): CatalogItem[] {
  const cls = getClass(classId);
  return listCatalogItems().filter((item) => {
    const baseWeaponId = item.baseId ?? item.id;
    if (
      item.slot === "weapon" &&
      item.proficiency === "martial" &&
      cls.weaponProficiency !== "martial" &&
      !cls.extraWeaponProficiencies?.includes(baseWeaponId) &&
      !extraWeaponProficiencies.includes(baseWeaponId)
    ) {
      return false;
    }
    if (item.slot === "armor") {
      if (cls.armorProficiency === "none") return false;
      if (cls.armorProficiency === "light" && item.armorKind !== "light") return false;
      if (cls.armorProficiency === "medium" && item.armorKind === "heavy") return false;
    }
    if (item.slot === "shield" && !cls.shield) return false;
    return item.price >= 0;
  });
}

export function validatePurchase(build: CharacterBuild): string | null {
  if (build.goldCp === undefined) return null;
  let spent = 0;
  try {
    spent = spentCp(ownedIds(build));
  } catch (error) {
    return error instanceof Error ? error.message : "Item inválido.";
  }
  const standardBudget = budgetCp(build.classId, build.level);
  const gmOverrideGp =
    build.abilityMethod === "gm-legacy-import" &&
    Boolean(build.legacyImport?.authorizedByUserId) &&
    build.legacyImport?.gmApprovedWealthOverrideGp !== undefined
      ? build.legacyImport.gmApprovedWealthOverrideGp
      : null;
  const budget =
    gmOverrideGp !== null
      ? Math.max(standardBudget, Math.round(gmOverrideGp * 100))
      : standardBudget;
  if (spent > budget) return "A compra passou do dinheiro disponível.";
  if (gmOverrideGp === null && build.goldCp !== budget - spent) {
    return "O troco não confere com a compra.";
  }
  if (build.goldCp < 0) return "A compra passou do dinheiro disponível.";
  const weapon = getCatalogItem(build.weaponId);
  if (!weapon || weapon.slot !== "weapon") return "Escolha uma arma.";
  return null;
}

export function purchaseFromKit(classId: string, level: number): {
  weaponId: string;
  armorId: string | null;
  shieldId: string | null;
  bag: string[];
  goldCp: number;
} {
  const kit = SUGGESTED_KITS[classId] ?? SUGGESTED_KITS.fighter!;
  const extras = KIT_EXTRAS[classId] ?? [];
  const ids = kitItemIds(classId);
  const spent = spentCp(ids);
  const budget = budgetCp(classId, level);
  return {
    weaponId: kit.weaponId,
    armorId: kit.armorId,
    shieldId: kit.shieldId,
    bag: extras,
    goldCp: Math.max(0, budget - spent),
  };
}
