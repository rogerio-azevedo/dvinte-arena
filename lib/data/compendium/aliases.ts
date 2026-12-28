import { BANE_PROPERTY_ID, parseBaneDesignationToken, type BaneDesignation } from "./bane-designation";
import type { EquipmentComposition, SpecialMaterialId } from "./schema";

const VALID_SPECIAL_MATERIALS = new Set<SpecialMaterialId>([
  "adamantine",
  "darkwood",
  "dragonhide",
  "cold-iron",
  "mithral",
  "alchemical-silver",
]);

export class UnknownCompendiumEntryError extends Error {
  readonly requestedId: string;

  constructor(requestedId: string) {
    super(`Entrada desconhecida no compêndio: ${requestedId}`);
    this.name = "UnknownCompendiumEntryError";
    this.requestedId = requestedId;
  }
}

/**
 * Mapa explícito de IDs legados (ou sinônimos antigos de saves) para IDs canônicos.
 * Mantém retrocompatibilidade sem fallback silencioso.
 */
export const LEGACY_ID_ALIASES: Readonly<Record<string, string>> = {
  // Armas legadas / sinônimos SRD
  "long-sword": "longsword",
  "heavy-mace": "mace",
  "mace-heavy": "mace",
  "crossbow-light": "light-crossbow",
  // Escudos legados / sinônimos SRD
  "shield-light-wooden": "light-wooden",
  "shield-heavy-steel": "heavy-steel",
  // Bens legados / sinônimos SRD
  "alchemists-fire-flask": "alchemists-fire",
  "holy-water-flask": "holy-water",
  "backpack-empty": "backpack",
  "rope-hempen-50-ft": "rope",
  "rope-hemp-50-ft": "rope",
  "rations-trail-per-day": "rations",
  // Poções legadas / sinônimos SRD
  "potion-of-cure-light-wounds": "potion-cure-light",
  "potion-of-cure-moderate-wounds": "potion-cure-moderate",
  "potion-of-cure-serious-wounds": "potion-cure-serious",
  // Itens mágicos legados / sinônimos SRD
  "belt-of-giant-strength-4": "belt-giant-strength-4",
  "belt-of-giant-strength-+4": "belt-giant-strength-4",
  "belt-of-giant-strength-6": "belt-giant-strength-6",
  "belt-of-giant-strength-+6": "belt-giant-strength-6",
  "cloak-of-resistance-1": "cloak-resistance-1",
  "cloak-of-resistance-+1": "cloak-resistance-1",
  "boots-of-striding-and-springing": "boots-striding",
  "ring-of-protection-1": "ring-protection-1",
  "ring-of-force-shield": "ring-force-shield",
  "amulet-of-natural-armor-1": "amulet-natural-armor-1",
  "amulet-of-health-2": "amulet-health-2",
  "periapt-of-wisdom-2": "periapt-wisdom-2",
  "bracers-of-armor-1": "bracers-armor-1",
  "gauntlets-of-ogre-power": "gauntlets-ogre-power",
  "gloves-of-dexterity-2": "gloves-dexterity-2",
  "headband-of-intellect-2": "headband-intellect-2",
  // Magias legadas / sinônimos
  "bola-de-fogo": "fireball",
  // Especialidades de Conhecimento -> entrada canônica "knowledge" no compêndio
  "knowledge-arcana": "knowledge",
  "knowledge-architecture": "knowledge",
  "knowledge-architecture-and-engineering": "knowledge",
  "knowledge-dungeoneering": "knowledge",
  "knowledge-geography": "knowledge",
  "knowledge-history": "knowledge",
  "knowledge-local": "knowledge",
  "knowledge-nature": "knowledge",
  "knowledge-nobility": "knowledge",
  "knowledge-nobility-and-royalty": "knowledge",
  "knowledge-religion": "knowledge",
  "knowledge-planes": "knowledge",
  "knowledge-the-planes": "knowledge",
  // Monstros legados -> IDs canônicos do Bestiário SRD 3.5
  kobold: "kobold-1st-level-warrior",
  goblin: "goblin-1st-level-warrior",
  skeleton: "human-warrior-skeleton",
  orc: "orc-1st-level-warrior",
  zombie: "human-commoner-zombie",
  hobgoblin: "hobgoblin-1st-level-warrior",
  "young-adult-red-dragon": "red-dragon-young-adult",
};

export function normalizeCompendiumId(id: string): string {
  const cleaned = id.trim().toLowerCase();
  return LEGACY_ID_ALIASES[cleaned] ?? cleaned;
}

/**
 * Reconhece IDs compostos legados (`mw-<base>` e `plus<1..5>-<base>`) e o formato canônico
 * de composição (`<base>--mat-<material>[--mw|--plus<1..5>][--ab-<habilidade>]...`)
 * para evitar explosão cartesiana mantendo compatibilidade integral com saves antigos.
 */
export function parseLegacyComposedId(id: string): EquipmentComposition | null {
  const normalized = normalizeCompendiumId(id);
  const mw = normalized.match(/^mw-([a-z0-9-]+)$/);
  if (mw) {
    return {
      baseId: normalizeCompendiumId(mw[1]!),
      masterwork: true,
      enhancement: 0,
      specialAbilityIds: [],
    };
  }
  const plus = normalized.match(/^plus([1-5])-([a-z0-9-]+)$/);
  if (plus) {
    return {
      baseId: normalizeCompendiumId(plus[2]!),
      masterwork: true,
      enhancement: Number(plus[1]),
      specialAbilityIds: [],
    };
  }
  if (normalized.includes("--")) {
    const [rawBase, ...tokens] = normalized.split("--");
    if (!rawBase || tokens.length === 0) return null;
    let masterwork = false;
    let materialId: SpecialMaterialId | undefined;
    let enhancement = 0;
    const specialAbilityIds: string[] = [];
    let baneDesignation: BaneDesignation|undefined;

    for (const token of tokens) {
      if (token === "mw") {
        masterwork = true;
      } else if (token.startsWith("mat-")) {
        const candidate = token.slice(4) as SpecialMaterialId;
        if (!VALID_SPECIAL_MATERIALS.has(candidate)) return null;
        if (materialId) return null;
        materialId = candidate;
      } else if (/^plus[1-5]$/.test(token)) {
        if (enhancement > 0) return null;
        enhancement = Number(token.slice(4));
        masterwork = true;
      } else if (token.startsWith("bane-")) {
        if(baneDesignation)return null;
        baneDesignation=parseBaneDesignationToken(token.slice(5));
        if(!baneDesignation)return null;
      } else if (token.startsWith("ab-") && token.length > 3) {
        specialAbilityIds.push(token.slice(3));
      } else {
        return null;
      }
    }

    if(baneDesignation&&specialAbilityIds.filter(id=>id===BANE_PROPERTY_ID).length!==1)return null;
    return {
      baseId: normalizeCompendiumId(rawBase),
      masterwork,
      ...(materialId ? { materialId } : {}),
      enhancement,
      specialAbilityIds,
      ...(baneDesignation?{baneDesignation}:{}),
    };
  }
  return null;
}
