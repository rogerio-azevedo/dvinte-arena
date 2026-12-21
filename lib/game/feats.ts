import { FEATS, WEAPONS, getClass, getRace } from "@/lib/data/srd";
import type { CharacterBuild } from "@/lib/rules/types";

export interface FeatSelection {
  feats: string[];
  weaponFocusId?: string;
}

export function featSlotsFor(raceId: string, classId: string, level: number): number {
  const race = getRace(raceId);
  const cls = getClass(classId);
  return (
    1 +
    (level >= 3 ? 1 : 0) +
    (race.bonusFeat ? 1 : 0) +
    cls.bonusFeatLevels.filter((slot) => slot <= level).length
  );
}

export function focusWeaponsFor(classId: string) {
  const cls = getClass(classId);
  return WEAPONS.filter((weapon) => cls.weaponProficiency === "martial" || weapon.proficiency === "simple");
}

export function replaceFeats(
  build: CharacterBuild,
  selection: FeatSelection,
): { ok: true; build: CharacterBuild } | { ok: false; error: string } {
  const { feats, weaponFocusId } = selection;
  if (feats.some((id) => !FEATS.some((feat) => feat.id === id))) {
    return { ok: false, error: "Talento desconhecido." };
  }
  if (new Set(feats).size !== feats.length) return { ok: false, error: "Não repita talentos." };
  const slots = featSlotsFor(build.raceId, build.classId, build.level);
  if (feats.length !== slots) {
    return { ok: false, error: `Escolha ${slots} talento${slots > 1 ? "s" : ""}.` };
  }
  const focused = feats.includes("weapon-focus");
  if (focused && !focusWeaponsFor(build.classId).some((weapon) => weapon.id === weaponFocusId)) {
    return { ok: false, error: "Escolha uma arma que a classe usa para o Foco em Arma." };
  }
  return { ok: true, build: { ...build, feats, weaponFocusId: focused ? weaponFocusId : undefined } };
}
