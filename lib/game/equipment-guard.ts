import { getCatalogItem, isMagicItemId } from "@/lib/data/srd";
import type { CharacterBuild } from "@/lib/rules/types";
import {
  getWildingClaspBindings,
  withWildingClaspBindings,
} from "@/lib/rules/wild-shape-equipment";
import { validatePurchase } from "./shop";

function isPremiumGear(id: string | null | undefined): boolean {
  if (!id) return false;
  return isMagicItemId(id) || id.startsWith("mw-");
}

function legacyBuild(incoming: CharacterBuild): { ok: true; build: CharacterBuild } | { ok: false; error: string } {
  const ids = [
    incoming.weaponId,
    incoming.secondaryWeaponId,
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
    build: {
      ...incoming,
      gmApprovedRituals: undefined,
      bag: undefined,
      gear: undefined,
      secondaryWeaponId: undefined,
      weaponFocusId: incoming.feats.includes("weapon-focus") ? incoming.weaponFocusId : undefined,
      spellFocusSchool: incoming.feats.includes("spell-focus") ? incoming.spellFocusSchool : undefined,
      skillFocusId: incoming.feats.includes("skill-focus") ? incoming.skillFocusId : undefined,
      ...(incoming.feats.includes("divine-metamagic") && incoming.divineMetamagicFeatId
        ? { divineMetamagicFeatId: incoming.divineMetamagicFeatId }
        : { divineMetamagicFeatId: undefined }),
      goldCp: undefined,
    },
  };
}

export function equipmentForSave(
  existing: CharacterBuild | null,
  incoming: CharacterBuild,
  options: { legacy?: boolean } = {},
): { ok: true; build: CharacterBuild } | { ok: false; error: string } {
  if (!existing) {
    if (incoming.abilityMethod === "gm-legacy-import" || incoming.legacyImport !== undefined) {
      return {
        ok: false,
        error: "Importação legada é autorizada somente para o Mestre no elenco da campanha.",
      };
    }
    if (incoming.gmApprovedRituals && incoming.gmApprovedRituals.length > 0) {
      return {
        ok: false,
        error:
          "Aprovações narrativas/rituais de prestígio exigem autorização auditada do Mestre da campanha.",
      };
    }
    if (options.legacy) return legacyBuild(incoming);
    if (incoming.goldCp === undefined) {
      return { ok: false, error: "A criação precisa do dinheiro da compra." };
    }
    const paid = {
      ...incoming,
      gear: undefined,
      secondaryWeaponId: undefined,
      weaponFocusId: incoming.feats.includes("weapon-focus") ? incoming.weaponFocusId : undefined,
      spellFocusSchool: incoming.feats.includes("spell-focus") ? incoming.spellFocusSchool : undefined,
      skillFocusId: incoming.feats.includes("skill-focus") ? incoming.skillFocusId : undefined,
      ...(incoming.feats.includes("divine-metamagic") && incoming.divineMetamagicFeatId
        ? { divineMetamagicFeatId: incoming.divineMetamagicFeatId }
        : { divineMetamagicFeatId: undefined }),
    };
    const problem = validatePurchase(paid);
    if (problem) return { ok: false, error: problem };
    for (const id of [paid.weaponId, paid.armorId, paid.shieldId, ...(paid.bag ?? [])]) {
      if (id && !getCatalogItem(id) && id !== "none") {
        return { ok: false, error: "Item inválido." };
      }
    }
    return { ok: true, build: withWildingClaspBindings(paid, []) };
  }
  return {
    ok: true,
    build: withWildingClaspBindings(
      {
        ...incoming,
        pointBuyBudget: existing.pointBuyBudget,
        abilityMethod: existing.abilityMethod,
        rolledAbilityPool: existing.rolledAbilityPool,
        legacyImport: existing.legacyImport,
        gmApprovedRituals: existing.gmApprovedRituals,
        bag: existing.bag,
        gear: existing.gear,
        weaponId: existing.weaponId,
        secondaryWeaponId: existing.secondaryWeaponId,
        armorId: existing.armorId,
        shieldId: existing.shieldId,
        weaponFocusId: existing.weaponFocusId,
        spellFocusSchool: existing.spellFocusSchool,
        skillFocusId: existing.skillFocusId,
        divineMetamagicFeatId: existing.divineMetamagicFeatId,
        goldCp: existing.goldCp,
        inventoryInstances: existing.inventoryInstances,
        shopRevision: existing.shopRevision,
        processedEconomyKeys: existing.processedEconomyKeys,
        economyLog: existing.economyLog,
        rulesVersion: existing.rulesVersion,
        grimoire: existing.grimoire,
        deityId: existing.deityId ?? incoming.deityId,
        domains: existing.domains ?? incoming.domains,
        classes: existing.classes ?? incoming.classes,
      },
      getWildingClaspBindings(existing),
    ),
  };
}
