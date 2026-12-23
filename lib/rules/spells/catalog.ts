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
  /** Cone na direção do alvo, ou explosão ao redor dele. */
  shape?: "cone" | "burst";
  radiusFeet?: number;
  save?: "ref" | "will" | "fort";
  /** Componentes de conjuração 3.5 (padrão: verbal e gestual). */
  components?: {
    verbal?: boolean;
    somatic?: boolean;
    material?: boolean;
  };
}

const LEGACY_SPELL_IDS = [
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

/** Todas as 27 magias executadas pelo motor derivam diretamente do compêndio canônico SRD 3.5. */
export const SPELLS: SpellDef[] = LEGACY_SPELL_IDS.map((id) => getLegacySpellFromCompendium(id));

export function getSpell(id: string): SpellDef {
  const spell = SPELLS.find((item) => item.id === id);
  if (!spell) throw new Error(`Magia desconhecida: ${id}`);
  return spell;
}
