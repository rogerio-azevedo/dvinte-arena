import { generateCharacter } from "@/lib/game/generate-character";
import { validateBuild } from "@/lib/game/build-character";
import { isAlignment } from "@/lib/game/alignment";
import type { CharacterBuild } from "@/lib/rules/types";

interface PresetHeroSeed {
  id: string;
  name: string;
  classId: string;
  tokenId: string;
  seed: number;
  defaultSelected: boolean;
}

const PILOT_PRESET_SEEDS: PresetHeroSeed[] = [
  { id: "valdoria-hero-aldric", name: "Aldric", classId: "fighter", tokenId: "solar-fighter-m", seed: 101, defaultSelected: true },
  { id: "valdoria-hero-helena", name: "Helena", classId: "cleric", tokenId: "solar-cleric-f", seed: 202, defaultSelected: true },
  { id: "valdoria-hero-milo", name: "Milo", classId: "rogue", tokenId: "solar-rogue-m", seed: 303, defaultSelected: true },
  { id: "valdoria-hero-lirael", name: "Lirael", classId: "wizard", tokenId: "solar-wizard-f", seed: 404, defaultSelected: true },
  { id: "valdoria-hero-theren", name: "Theren", classId: "ranger", tokenId: "solar-ranger-m", seed: 505, defaultSelected: false },
  { id: "valdoria-hero-grom", name: "Grom", classId: "barbarian", tokenId: "solar-barbarian-m", seed: 606, defaultSelected: false },
];

export const PILOT_CLASS_OPTIONS = [
  { id: "fighter", label: "Guerreiro" },
  { id: "cleric", label: "Clérigo" },
  { id: "rogue", label: "Ladino" },
  { id: "wizard", label: "Mago" },
  { id: "ranger", label: "Patrulheiro" },
  { id: "barbarian", label: "Bárbaro" },
  { id: "paladin", label: "Paladino" },
  { id: "sorcerer", label: "Feiticeiro" },
] as const;

export function buildPilotRoster(level = 1): CharacterBuild[] {
  return PILOT_PRESET_SEEDS.map((preset) => {
    const generated = generateCharacter({
      level,
      classId: preset.classId,
      seed: preset.seed,
    });
    return {
      ...generated,
      id: preset.id,
      name: preset.name,
      tokenId: preset.tokenId,
    };
  });
}

export function defaultPilotParty(): CharacterBuild[] {
  const defaultIds = new Set(
    PILOT_PRESET_SEEDS.filter((preset) => preset.defaultSelected).map((preset) => preset.id),
  );
  return buildPilotRoster().filter((hero) => defaultIds.has(hero.id));
}

export function createCampaignPilotHero(classId: string, seed: number, level = 1): CharacterBuild {
  const generated = generateCharacter({ level, classId, seed });
  return {
    ...generated,
    id: `valdoria-custom-${classId}-${seed}`,
  };
}

export function campaignHeroCopyId(id: string): string {
  return id.startsWith("valdoria-") ? id : `valdoria-copy-${id}`;
}

/**
 * Clona uma ficha local existente para uso isolado na campanha,
 * garantindo novo ID de campanha e nunca alterando a ficha original.
 */
export function cloneCharacterForCampaign(build: CharacterBuild): CharacterBuild {
  const clone: CharacterBuild = {
    ...build,
    id: campaignHeroCopyId(build.id),
    baseScores: { ...build.baseScores },
    skillRanks: { ...build.skillRanks },
    feats: [...build.feats],
    spells: [...build.spells],
    bag: build.bag ? [...build.bag] : [],
    gear: build.gear ? { ...build.gear } : undefined,
    levelScores: build.levelScores ? { ...build.levelScores } : undefined,
  };
  return clone;
}

export function isValidCampaignHero(candidate: unknown): candidate is CharacterBuild {
  if (!candidate || typeof candidate !== "object") return false;
  const record = candidate as Partial<CharacterBuild>;
  if (
    typeof record.id !== "string" ||
    !record.id.trim() ||
    typeof record.name !== "string" ||
    !record.name.trim() ||
    typeof record.raceId !== "string" ||
    typeof record.classId !== "string" ||
    typeof record.level !== "number" ||
    !isAlignment(record.alignment) ||
    typeof record.weaponId !== "string" ||
    !record.baseScores ||
    typeof record.baseScores !== "object" ||
    !Array.isArray(record.feats) ||
    !Array.isArray(record.spells)
  ) {
    return false;
  }
  try {
    // História e Co-op usam cópias isoladas de fichas já cadastradas. Uma
    // divergência de tendência de prestígio não deve ocultar um personagem jogável.
    // A Forja, a edição global e a campanha GM continuam com validação padrão.
    return validateBuild(record as CharacterBuild, {
      allowExistingPrestigeAlignmentForStoryPlay: true,
    }).length === 0;
  } catch {
    return false;
  }
}
