import type { SupportLevel, SupportedMode, TypedBonus } from "@/lib/data/compendium/schema";

/**
 * Mapeamento explícito entre entradas do compêndio e suporte real testado no motor DVinte.
 * Regra de ouro: nunca inferir suporte "automated" a partir de texto descritivo do SRD.
 */

export interface EntryEffectMapping {
  support: SupportLevel;
  supportedModes: SupportedMode[];
  effectRef?: string;
  limitationsPt?: string;
  bonuses?: TypedBonus[];
  tags?: string[];
  relatedIds?: string[];
  legacyCombat?: {
    target: "enemy" | "ally" | "self" | "area";
    rangeFeet: number;
    shape?: "cone" | "burst";
    radiusFeet?: number;
  };
}

export const ENTRY_EFFECT_MAP: Readonly<Record<string, EntryEffectMapping>> = {
  longsword: {
    support: "automated",
    supportedModes: ["compendium", "sheet", "shop", "arena", "story", "mesa"],
    effectRef: "weapon.melee.standard",
    tags: ["arma", "marcial", "corpo-a-corpo", "uma-mao", "corte"],
    relatedIds: [],
  },
  "cloak-resistance-1": {
    support: "automated",
    supportedModes: ["compendium", "sheet", "shop", "arena", "story", "mesa"],
    effectRef: "bonus.passive.resistance-saves",
    bonuses: [{ target: "save", bonusType: "resistance", saveType: "all", amount: 1 }],
    tags: ["item-magico", "maravilhoso", "ombros", "resistencia", "salvaguarda"],
    relatedIds: [],
  },
  "potion-cure-light": {
    support: "automated",
    supportedModes: ["compendium", "sheet", "shop", "arena", "story", "mesa"],
    effectRef: "consumable.potion.cure-light-wounds",
    tags: ["pocao", "consumivel", "cura", "magico"],
    limitationsPt:
      "Na Arena, o uso consome a poção imediatamente; administrar a aliados inconscientes ou mirar o frasco fica para resolução de mesa.",
    relatedIds: [],
  },
  fireball: {
    support: "partial",
    supportedModes: ["compendium", "sheet", "arena", "story", "mesa"],
    effectRef: "spell.evocation.fireball",
    tags: ["magia", "evocacao", "fogo", "area", "explosao", "circulo-3"],
    limitationsPt:
      "Dano em área (1d6/NC máx. 10d6), Reflexos metade, Evasão e RM são automáticos; detecção de fresta estreita, incêndio de objetos e derretimento de metais são arbitrados pelo mestre.",
    relatedIds: [],
    legacyCombat: {
      target: "area",
      rangeFeet: 400,
      shape: "burst",
      radiusFeet: 20,
    },
  },
};
