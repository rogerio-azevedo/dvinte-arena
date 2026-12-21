import { encounterXp } from "@/lib/data/srd";
import { levelFromXp } from "@/lib/rules/character";
import type { CharacterBuild, Combatant } from "@/lib/rules/types";
import { defaultSpellsForClass } from "./build-character";

export const MAX_STAGE = 8;

export function awardXp(
  builds: CharacterBuild[],
  monsters: Combatant[],
): CharacterBuild[] {
  const livingParty = builds.length;
  const avgLevel = Math.max(
    1,
    Math.round(builds.reduce((sum, b) => sum + b.level, 0) / Math.max(1, livingParty)),
  );
  const each = encounterXp(
    monsters.map((m) => m.cr),
    avgLevel,
    livingParty,
  );
  return builds.map((build) => {
    const xp = build.xp + each;
    const level = Math.min(3, Math.max(build.level, levelFromXp(xp)));
    return {
      ...build,
      xp,
      level,
      spells:
        level > build.level
          ? defaultSpellsForClass(build.classId, level)
          : build.spells,
    };
  });
}

export function restParty(builds: CharacterBuild[]): CharacterBuild[] {
  return builds.map((build) => ({ ...build }));
}
