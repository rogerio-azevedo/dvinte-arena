import type { EquipmentComposition } from "./schema";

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
 * Reconhece IDs compostos legados (`mw-<base>` e `plus<1..5>-<base>`)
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
  return null;
}
