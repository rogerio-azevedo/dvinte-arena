import { encounterXp } from "@/lib/data/srd";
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
    monsters.map((monster) => monster.cr),
  );
  return builds.map((build) => mergeProgress(build, each, []));
}

export function mergeProgress(
  stored: CharacterBuild,
  xpGain: number,
  loot: string[],
  usedItems: string[] = [],
): CharacterBuild {
  const xp = stored.xp + xpGain;
  const level = Math.min(20, Math.max(stored.level, levelFromXp(xp)));
  const bag = [...(stored.bag ?? [])];
  for (const id of usedItems) {
    const index = bag.indexOf(id);
    if (index >= 0) bag.splice(index, 1);
  }
  return {
    ...stored,
    xp,
    level,
    spells: level > stored.level ? normalizeSpells({ ...stored, level }) : stored.spells,
    bag: [...bag, ...loot],
  };
}

export function restParty(builds: CharacterBuild[]): CharacterBuild[] {
  return builds.map((build) => ({ ...build }));
}
