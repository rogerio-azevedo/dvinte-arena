import {
  canonicalizeSpellId,
  computeSpellRangeFeet,
} from "@/lib/rules/spells/runtime-contract";
import {
  R1_ALL_SPELL_IDS,
  type R1AnySpellId,
  type R1AuraStrength,
  type R1SrdSourceRef,
  type R1SpellSpec,
} from "./types";

/**
 * Snapshot SRD 3.5 fixado no repositório (`lib/data/compendium/legal.ts` e
 * `lib/data/compendium/generated/spells.json`). Nenhuma regra abaixo é derivada
 * por parser de texto livre; todos os campos foram conferidos campo a campo.
 */
export const R1_SRD_SNAPSHOT_PIN = {
  collection: "Revised System Reference Document v3.5" as const,
  rulesVersion: "srd-3.5-v1" as const,
  snapshotFile: "lib/data/compendium/generated/spells.json" as const,
  pinnedCommit: "c7f30a0ce11a579f75456746f278a4c75f67b4c1" as const,
  license: "OGL-1.0a" as const,
};

function makeSrdSource(upstreamFile: string, anchor: string): R1SrdSourceRef {
  return {
    ...R1_SRD_SNAPSHOT_PIN,
    upstreamFile,
    anchor,
  };
}

/** Ordem estrita de potência de aura mágica (SRD 3.5 Detect Magic). */
export const DETECT_MAGIC_AURA_STRENGTH_ORDER: readonly R1AuraStrength[] = [
  "none",
  "dim",
  "faint",
  "moderate",
  "strong",
  "overwhelming",
] as const;

export const DETECT_MAGIC_AURA_STRENGTH_LABEL_PT: Readonly<Record<R1AuraStrength, string>> = {
  none: "Nenhuma",
  dim: "Residual (tênue)",
  faint: "Fraca",
  moderate: "Moderada",
  strong: "Forte",
  overwhelming: "Avassaladora",
};

export interface LingeringAuraDurationSpec {
  originalStrength: Exclude<R1AuraStrength, "none" | "dim">;
  diceExpr: string;
  unit: "rounds" | "minutes" | "ten-minutes" | "days";
  minSeconds: number;
  maxSeconds: number;
  textPt: string;
}

/**
 * Tabela canônica SRD 3.5 de duração de aura residual (Lingering Aura — Detect Magic):
 * - Faint: 1d6 rounds (6s–36s)
 * - Moderate: 1d6 minutes (60s–360s)
 * - Strong: 1d6 × 10 minutes (600s–3600s)
 * - Overwhelming: 1d6 days (86400s–518400s)
 */
export const DETECT_MAGIC_LINGERING_TABLE: Readonly<
  Record<Exclude<R1AuraStrength, "none" | "dim">, LingeringAuraDurationSpec>
> = {
  faint: {
    originalStrength: "faint",
    diceExpr: "1d6",
    unit: "rounds",
    minSeconds: 6,
    maxSeconds: 36,
    textPt: "1d6 rodadas (6s a 36s)",
  },
  moderate: {
    originalStrength: "moderate",
    diceExpr: "1d6",
    unit: "minutes",
    minSeconds: 60,
    maxSeconds: 360,
    textPt: "1d6 minutos (60s a 360s)",
  },
  strong: {
    originalStrength: "strong",
    diceExpr: "1d6*10",
    unit: "ten-minutes",
    minSeconds: 600,
    maxSeconds: 3600,
    textPt: "1d6 × 10 minutos (600s a 3.600s)",
  },
  overwhelming: {
    originalStrength: "overwhelming",
    diceExpr: "1d6",
    unit: "days",
    minSeconds: 86_400,
    maxSeconds: 518_400,
    textPt: "1d6 dias (86.400s a 518.400s)",
  },
};

/**
 * Limiares canônicos SRD 3.5 de bloqueio de adivinhação (Detect Magic / Detect Poison):
 * - 1 pé de pedra = 12 polegadas
 * - 1 polegada de metal comum = 1 polegada
 * - folha fina de chumbo = qualquer espessura > 0
 * - 3 pés de madeira ou terra = 36 polegadas
 */
export const DIVINATION_BARRIER_THRESHOLDS_INCHES = {
  stone: 12,
  "common-metal": 1,
  wood: 36,
  dirt: 36,
} as const;

/** Constantes canônicas SRD 3.5 para Ler Magias. */
export const READ_MAGIC_CONSTANTS = {
  minutesPerLevel: 10,
  secondsPerLevel: 600,
  wordsPerMinute: 250,
  glyphOfWardingSpellcraftDc: 13,
  greaterGlyphOfWardingSpellcraftDc: 16,
  symbolBaseSpellcraftDc: 10,
} as const;

/** Constantes canônicas SRD 3.5 para Purificar Alimentos e Bebidas e Criar Água. */
export const WATER_AND_VOLUME_CONSTANTS = {
  purifyFixedRangeFeet: 10,
  purifyCubicFeetPerLevel: 1,
  waterGallonsPerCubicFoot: 8,
  waterWeightLbsPerGallon: 8,
  waterWeightLbsPerCubicFoot: 60,
  createWaterGallonsPerLevel: 2,
  createWaterMaxDispersionMultiplier: 3,
} as const;

/** Constantes canônicas SRD 3.5 para Detectar Veneno. */
export const DETECT_POISON_CONSTANTS = {
  identifyWisdomDc: 20,
  identifyCraftAlchemyDc: 20,
  areaCubeFeet: 5,
} as const;

export const R1_UTILITY_SPELLS: Readonly<Record<R1AnySpellId, R1SpellSpec>> = {
  "detect-magic": {
    id: "detect-magic",
    tier: "primary-ramza-summit",
    namePt: "Detectar Magia",
    nameEn: "Detect Magic",
    aliases: ["detect magic", "detectar magia"],
    school: "divination",
    descriptors: [],
    support: "reference",
    catalogPromoted: false,
    levelsByList: {
      bard: 0,
      cleric: 0,
      druid: 0,
      sorcerer: 0,
      wizard: 0,
    },
    castingTimePt: "1 ação padrão",
    rangeSpec: { kind: "fixed", baseFeet: 60 },
    targetingSummaryPt: "Emanação em cone de 18 m (60 pés)",
    duration: {
      kind: "concentration-minutes-per-level",
      minutesPerLevel: 1,
      dismissible: true,
      textPt: "Concentração, até 1 min./nível (D)",
    },
    savingThrow: { save: "none", effect: "none", objectOnly: false, textPt: "Nenhum" },
    spellResistance: { applies: false, objectOnly: false, textPt: "Não" },
    components: {
      verbal: true,
      somatic: true,
      material: false,
      focus: false,
      divineFocus: false,
      xpCost: false,
    },
    source: makeSrdSource("spells/spells-d-e.md", "detect-magic"),
    unmodeledCasesPt: [
      "Permanência (Permanency) sobre Detectar Magia requer adjudicação de campanha/XP.",
      "Distorção subjetiva de auras fracas em áreas mágicas saturadas depende de marcação explícita do Mestre.",
      "Nondetection, Magic Aura (Nystul) e efeitos de ocultação de aura exigem contexto pré-projetado pelo servidor/GM.",
      "Efeitos sobrenaturais (Su) sem metadado explícito de aura ou nível de conjurador exigem adjudicação GM.",
    ],
  },

  "read-magic": {
    id: "read-magic",
    tier: "primary-ramza-summit",
    namePt: "Ler Magias",
    nameEn: "Read Magic",
    aliases: ["read magic", "ler magias"],
    school: "divination",
    descriptors: [],
    support: "reference",
    catalogPromoted: false,
    levelsByList: {
      bard: 0,
      cleric: 0,
      druid: 0,
      paladin: 1,
      ranger: 1,
      sorcerer: 0,
      wizard: 0,
    },
    castingTimePt: "1 ação padrão",
    rangeSpec: { kind: "personal", baseFeet: 0 },
    targetingSummaryPt: "Você (inscrições mágicas acessíveis em linha de visão)",
    duration: {
      kind: "minutes-per-level",
      minutesPerLevel: 10,
      dismissible: false,
      textPt: "10 min./nível",
    },
    savingThrow: { save: "none", effect: "none", objectOnly: false, textPt: "Nenhum" },
    spellResistance: { applies: false, objectOnly: false, textPt: "Não" },
    components: {
      verbal: true,
      somatic: true,
      material: false,
      focus: true,
      divineFocus: false,
      xpCost: false,
      focusItemPt: "Um prisma de cristal límpido ou mineral",
    },
    source: makeSrdSource("spells/spells-p-r.md", "read-magic"),
    unmodeledCasesPt: [
      "Disparo efetivo de pergaminho amaldiçoado (cursed scroll) durante decifração exige adjudicação GM.",
      "Runas explosivas, Sepia Snake Sigil e armadilhas de leitura exigem interação explícita e resolução GM/armadilha.",
      "Permanência (Permanency) sobre Ler Magias não é automatizada.",
      "Transcrição de grimório, uso de pergaminho ou preparo ritual Anyspell possuem fluxos separados e não são concedidos por Ler Magias.",
    ],
  },

  "purify-food-and-drink": {
    id: "purify-food-and-drink",
    tier: "primary-ramza-summit",
    namePt: "Purificar Alimentos e Bebidas",
    nameEn: "Purify Food and Drink",
    aliases: ["purify food and drink", "purificar alimentos", "purificar alimentos e bebidas"],
    school: "transmutation",
    descriptors: [],
    support: "reference",
    catalogPromoted: false,
    levelsByList: {
      cleric: 0,
      druid: 0,
    },
    castingTimePt: "1 ação padrão",
    rangeSpec: { kind: "fixed", baseFeet: 10 },
    targetingSummaryPt: "Até 1 pé cúbico/nível de comida e água contaminadas (alcance fixo 3 m / 10 pés)",
    duration: {
      kind: "instantaneous",
      dismissible: false,
      textPt: "Instantânea",
    },
    savingThrow: {
      save: "will",
      effect: "negates",
      objectOnly: true,
      textPt: "Vontade anula (objeto)",
    },
    spellResistance: {
      applies: true,
      objectOnly: true,
      textPt: "Sim (objeto)",
    },
    components: {
      verbal: true,
      somatic: true,
      material: false,
      focus: false,
      divineFocus: false,
      xpCost: false,
    },
    source: makeSrdSource("spells/spells-p-r.md", "purify-food-and-drink"),
    unmodeledCasesPt: [
      "Cenas/inventários sem modelo estruturado de item alimentar ou volume (pés cúbicos / galões) exigem adjudicação GM explícita.",
      "Alimentos e bebidas de significância ritual/sagrada além de água profana (unholy water) exigem julgamento GM.",
      "Deterioração natural posterior depende exclusivamente do relógio autoritativo da Jornada (a magia não previne estrago futuro).",
    ],
  },

  "detect-poison": {
    id: "detect-poison",
    tier: "secondary-expansion",
    namePt: "Detectar Veneno",
    nameEn: "Detect Poison",
    aliases: ["detect poison", "detectar veneno"],
    school: "divination",
    descriptors: [],
    support: "reference",
    catalogPromoted: false,
    levelsByList: {
      assassin: 1,
      cleric: 0,
      druid: 0,
      paladin: 1,
      ranger: 1,
      sorcerer: 0,
      wizard: 0,
    },
    castingTimePt: "1 ação padrão",
    rangeSpec: { kind: "close", baseFeet: 25, perLevelFeet: 5, stepLevels: 2 },
    targetingSummaryPt: "Uma criatura, um objeto ou um cubo de 1,5 m (5 pés)",
    duration: {
      kind: "instantaneous",
      dismissible: false,
      textPt: "Instantânea",
    },
    savingThrow: { save: "none", effect: "none", objectOnly: false, textPt: "Nenhum" },
    spellResistance: { applies: false, objectOnly: false, textPt: "Não" },
    components: {
      verbal: true,
      somatic: true,
      material: false,
      focus: false,
      divineFocus: false,
      xpCost: false,
    },
    source: makeSrdSource("spells/spells-d-e.md", "detect-poison"),
    unmodeledCasesPt: [
      "Alvos sem metadado de envenenamento ou natureza venenosa exigem adjudicação GM.",
      "Venenos ocultos por efeitos mágicos específicos dependem da projeção autorizada do servidor/GM.",
    ],
  },

  "create-water": {
    id: "create-water",
    tier: "secondary-expansion",
    namePt: "Criar Água",
    nameEn: "Create Water",
    aliases: ["create water", "criar agua", "criar água"],
    school: "conjuration",
    subschool: "creation",
    descriptors: ["water"],
    support: "reference",
    catalogPromoted: false,
    levelsByList: {
      cleric: 0,
      druid: 0,
      paladin: 1,
    },
    castingTimePt: "1 ação padrão",
    rangeSpec: { kind: "close", baseFeet: 25, perLevelFeet: 5, stepLevels: 2 },
    targetingSummaryPt: "Até 2 galões de água/nível em recipiente ou espaço válido (até 3× o volume)",
    duration: {
      kind: "instantaneous",
      dismissible: false,
      textPt: "Instantânea",
    },
    savingThrow: { save: "none", effect: "none", objectOnly: false, textPt: "Nenhum" },
    spellResistance: { applies: false, objectOnly: false, textPt: "Não" },
    components: {
      verbal: true,
      somatic: true,
      material: false,
      focus: false,
      divineFocus: false,
      xpCost: false,
    },
    source: makeSrdSource("spells/spells-c.md", "create-water"),
    unmodeledCasesPt: [
      "Efeitos físicos secundários de dispersão de água (extinção de chamas, peso em estrutura frágil, lama) exigem adjudicação GM.",
      "Cenas sem recipiente ou volume espacial modelado exigem adjudicação GM em vez de inventar container.",
    ],
  },
};

const R1_ALIAS_MAP: Readonly<Record<string, R1AnySpellId>> = (() => {
  const map: Record<string, R1AnySpellId> = {};
  for (const id of R1_ALL_SPELL_IDS) {
    map[id] = id;
    for (const alias of R1_UTILITY_SPELLS[id].aliases) {
      map[canonicalizeSpellId(alias)] = id;
    }
  }
  return map;
})();

export function resolveR1SpellId(rawSpellId: string): R1AnySpellId | null {
  const canonical = canonicalizeSpellId(rawSpellId);
  return R1_ALIAS_MAP[canonical] ?? null;
}

export function getR1SpellSpec(rawSpellId: string): R1SpellSpec | null {
  const id = resolveR1SpellId(rawSpellId);
  return id ? R1_UTILITY_SPELLS[id] : null;
}

export function computeR1SpellRangeFeet(spellId: R1AnySpellId, casterLevel: number): number {
  const spec = R1_UTILITY_SPELLS[spellId];
  return computeSpellRangeFeet(spec.rangeSpec, spec.rangeSpec.baseFeet ?? 0, casterLevel);
}

export function computeR1SpellMaxDurationSeconds(
  spellId: R1AnySpellId,
  casterLevel: number,
): number {
  const spec = R1_UTILITY_SPELLS[spellId];
  const cl = Math.max(1, Math.floor(casterLevel));
  if (spec.duration.kind === "instantaneous") return 0;
  return cl * (spec.duration.minutesPerLevel ?? 1) * 60;
}
