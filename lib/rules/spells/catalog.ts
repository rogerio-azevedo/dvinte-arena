import { getLegacySpellFromCompendium } from "@/lib/data/compendium/adapters";

export type SpellTarget = "enemy" | "ally" | "self" | "area";

export type SpellList = "wizard" | "sorcerer" | "cleric";

export interface SpellDef {
  id: string;
  name: string;
  level: number;
  school: string;
  target: SpellTarget;
  rangeFeet: number;
  description: string;
  classes: SpellList[];
  /** Cone, explosão ou linha de área. */
  shape?: "cone" | "burst" | "line";
  radiusFeet?: number;
  save?: "ref" | "will" | "fort";
  /** Nível de círculo por lista conjuradora SRD 3.5 (todas as 9 listas + domínios). */
  levelsByList?: Record<string, number>;
  /** Componentes de conjuração 3.5 (padrão: verbal e gestual). */
  components?: {
    verbal?: boolean;
    somatic?: boolean;
    material?: boolean;
  };
}

export const LEGACY_SPELL_IDS = [
  "magic-missile",
  "sleep",
  "color-spray",
  "burning-hands",
  "mage-armor",
  "shield",
  "ray-of-frost",
  "cure-light-wounds",
  "bless",
  "disrupt-undead",
  "acid-splash",
  "daze",
  "resistance",
  "touch-of-fatigue",
  "shocking-grasp",
  "scorching-ray",
  "bulls-strength",
  "cure-minor-wounds",
  "shield-of-faith",
  "inflict-light-wounds",
  "cure-moderate-wounds",
  "fireball",
  "ice-storm",
  "cone-of-cold",
  "cure-serious-wounds",
  "cure-critical-wounds",
  "flame-strike",
] as const;

export const PHASE5_SPELL_IDS = [
  "lightning-bolt",
  "chain-lightning",
  "sound-burst",
  "acid-arrow",
  "vampiric-touch",
  "ray-of-enfeeblement",
  "inflict-moderate-wounds",
  "inflict-serious-wounds",
  "inflict-critical-wounds",
  "barkskin",
  "cats-grace",
  "bears-endurance",
  "foxs-cunning",
  "owls-wisdom",
  "eagles-splendor",
  "haste",
  "heroism",
  "aid",
  "prayer",
  "spell-heal",
  "cause-fear",
  "fear",
  "bane",
  "hold-person",
  "slow",
  "web",
  "entangle",
  "dispel-magic",
  "remove-fear",
  "neutralize-poison",
] as const;

export const ENGINE_SPELL_IDS = [...LEGACY_SPELL_IDS, ...PHASE5_SPELL_IDS] as const;

/** Todas as 57 magias executadas pelo motor derivam diretamente do compêndio canônico SRD 3.5. */
export const SPELLS: SpellDef[] = ENGINE_SPELL_IDS.map((id) => getLegacySpellFromCompendium(id));

export function getSpell(id: string): SpellDef {
  const spell = SPELLS.find((item) => item.id === id);
  if (!spell) throw new Error(`Magia desconhecida: ${id}`);
  return spell;
}
