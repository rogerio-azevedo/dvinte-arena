import { permitsPersistentRewardOrProgression } from "@/lib/rules/spells/p3b-summoning/state-projection";
import { encounterXp } from "@/lib/data/srd";
import { isArmorOfDragonshapeItemId } from "@/lib/rules/armor-dragonshape";
import { levelFromXp } from "@/lib/rules/character";
import type { CharacterBuild, Combatant } from "@/lib/rules/types";
import { normalizeSpells } from "./build-character";

export const MAX_STAGE = 8;
export const MAX_PARTY_SIZE = 6;

export function partyXpGain(levels: number[], monsterCrs: number[]): number {
  const party = Math.max(1, levels.length);
  const avgLevel = Math.max(1, Math.round(levels.reduce((sum, level) => sum + level, 0) / party));
  return encounterXp(monsterCrs, avgLevel, party);
}

export function awardXp(
  builds: CharacterBuild[],
  monsters: Combatant[],
): CharacterBuild[] {
  const each = partyXpGain(
    builds.map((build) => build.level),
    monsters.filter(permitsPersistentRewardOrProgression).map((monster) => monster.cr),
  );
  return builds.map((build) => mergeProgress(build, each, []));
}

export function mergeProgress(
  stored: CharacterBuild,
  xpGain: number,
  loot: string[],
  usedItems: string[] = [],
  usedItemInstances: { instanceId?: string; itemId: string; chargesSpent: number }[] = [],
): CharacterBuild {
  const xp = stored.xp + xpGain;
  const level = Math.min(20, Math.max(stored.level, levelFromXp(xp)));
  const bag = [...(stored.bag ?? [])];
  const inventoryInstances = stored.inventoryInstances
    ? stored.inventoryInstances.map((inst) => ({ ...inst }))
    : undefined;

  if (usedItemInstances.length > 0 && inventoryInstances) {
    for (const usage of usedItemInstances) {
      // Item diário renovável (Armor of Dragonshape) JAMAIS é destruído como consumível
      if (isArmorOfDragonshapeItemId(usage.itemId)) continue;
      const idx = inventoryInstances.findIndex(
        (inst) =>
          !inst.boundSlot &&
          !isArmorOfDragonshapeItemId(inst.itemId) &&
          (usage.instanceId ? inst.instanceId === usage.instanceId : inst.itemId === usage.itemId),
      );
      if (idx < 0) continue;
      const inst = inventoryInstances[idx]!;
      const curCharges = inst.charges ?? inst.quantity ?? 1;
      const nextCharges = curCharges - Math.max(1, usage.chargesSpent);
      if (nextCharges <= 0) {
        inventoryInstances.splice(idx, 1);
        const bagIdx = bag.indexOf(inst.itemId);
        if (bagIdx >= 0) bag.splice(bagIdx, 1);
      } else if (inst.charges !== undefined) {
        inventoryInstances[idx] = { ...inst, charges: nextCharges };
      } else {
        inventoryInstances[idx] = { ...inst, quantity: nextCharges };
      }
    }
  } else {
    for (const id of usedItems) {
      if (isArmorOfDragonshapeItemId(id)) continue;
      const index = bag.indexOf(id);
      if (index >= 0) bag.splice(index, 1);
      if (inventoryInstances) {
        const instIdx = inventoryInstances.findIndex(
          (inst) => !inst.boundSlot && inst.itemId === id,
        );
        if (instIdx >= 0) {
          const inst = inventoryInstances[instIdx]!;
          const curCharges = inst.charges ?? inst.quantity ?? 1;
          if (curCharges <= 1) {
            inventoryInstances.splice(instIdx, 1);
          } else if (inst.charges !== undefined) {
            inventoryInstances[instIdx] = { ...inst, charges: curCharges - 1 };
          } else {
            inventoryInstances[instIdx] = { ...inst, quantity: curCharges - 1 };
          }
        }
      }
    }
  }

  const nextClasses =
    stored.classes && stored.classes.length > 0 && level > stored.level
      ? (() => {
          const cloned = stored.classes.map((entry) => ({ ...entry }));
          const currentTotal = cloned.reduce((sum, entry) => sum + entry.level, 0);
          const delta = Math.max(0, level - currentTotal);
          if (delta > 0) {
            cloned[0] = { ...cloned[0]!, level: cloned[0]!.level + delta };
          }
          return cloned;
        })()
      : stored.classes;

  return {
    ...stored,
    xp,
    level,
    ...(nextClasses ? { classes: nextClasses } : {}),
    spells:
      level > stored.level
        ? normalizeSpells({ ...stored, level, ...(nextClasses ? { classes: nextClasses } : {}) })
        : stored.spells,
    bag: [...bag, ...loot],
    ...(inventoryInstances ? { inventoryInstances } : {}),
  };
}

export function restParty(builds: CharacterBuild[]): CharacterBuild[] {
  return builds.map((build) => ({ ...build }));
}
