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
  // Armas legadas / aliases
  "long-sword": "longsword",
  // Poções legadas / aliases
  "potion-of-cure-light-wounds": "potion-cure-light",
  // Itens maravilhosos legados / aliases
  "cloak-of-resistance-1": "cloak-resistance-1",
  "cloak-of-resistance-+1": "cloak-resistance-1",
  // Magias legadas / aliases
  "bola-de-fogo": "fireball",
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
