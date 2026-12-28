import type {
  CanonicalDiamondCatalogItem,
  P5BoundarySpellId,
  P5BoundarySpellSpec,
  P5ResurrectionSpellId,
  P5ResurrectionSpellSpec,
} from "./types";

const SECONDS_PER_DAY = 24 * 60 * 60;
const SECONDS_PER_YEAR = 365 * SECONDS_PER_DAY;

/**
 * Especificações SRD 3.5 verificadas contra `lib/data/compendium/generated/spells.json`
 * (commit `c7f30a0ce11a579f75456746f278a4c75f67b4c1`, OGL-1.0a).
 */
export const P5_RESURRECTION_SPECS: Readonly<
  Record<P5ResurrectionSpellId, P5ResurrectionSpellSpec>
> = {
  "raise-dead": {
    id: "raise-dead",
    namePt: "Reviver os Mortos",
    nameEn: "Raise Dead",
    srdFile: "spells/spells-p-r.md",
    srdAnchor: "raise-dead",
    clericCircle: 5,
    minCasterLevel: 9,
    minWisdom: 15,
    castingTimeSeconds: 60,
    castingTimeLabelPt: "1 minuto",
    diamondCostGp: 5_000,
    diamondCostCp: 500_000,
    requiresHolyWater: false,
    maxDeadSecondsPerCl: SECONDS_PER_DAY,
    maxDeadLabelPt: "1 dia por nível de conjurador",
    bodyRequirement: "whole",
    allowsDeathEffect: false,
    allowsDestroyedUndead: false,
    allowsElementalAndOutsider: false,
    allowsConstructOrActiveUndead: false,
    allowsOldAge: false,
    allowsSpontaneousCureConversion: false,
    imposesPermanentPenalty: true,
    hpOnReturnMode: "equal-to-hd",
    losesHalfPreparedSpellsForCasters: true,
    curesNormalPoisonAndDisease: true,
    // Pergaminho SRD 3.5: 5 × 9 × 25 PO (1.125 PO) + 5.000 PO diamantes = 6.125 PO
    canonicalScrollMinPriceCp: 612_500,
    // Serviço de templo SRD 3.5: 9 × 50 PO = 450 PO
    templeServiceFeeMinClCp: 45_000,
  },
  resurrection: {
    id: "resurrection",
    namePt: "Ressurreição",
    nameEn: "Resurrection",
    srdFile: "spells/spells-p-r.md",
    srdAnchor: "resurrection",
    clericCircle: 7,
    minCasterLevel: 13,
    minWisdom: 17,
    castingTimeSeconds: 600,
    castingTimeLabelPt: "10 minutos",
    diamondCostGp: 10_000,
    diamondCostCp: 1_000_000,
    requiresHolyWater: true,
    maxDeadSecondsPerCl: 10 * SECONDS_PER_YEAR,
    maxDeadLabelPt: "10 anos por nível de conjurador",
    bodyRequirement: "partial",
    allowsDeathEffect: true,
    allowsDestroyedUndead: true,
    allowsElementalAndOutsider: false,
    allowsConstructOrActiveUndead: false,
    allowsOldAge: false,
    allowsSpontaneousCureConversion: false,
    imposesPermanentPenalty: true,
    hpOnReturnMode: "full",
    losesHalfPreparedSpellsForCasters: false,
    curesNormalPoisonAndDisease: true,
    // Pergaminho SRD 3.5: 7 × 13 × 25 PO (2.275 PO) + 10.000 PO diamantes = 12.275 PO
    canonicalScrollMinPriceCp: 1_227_500,
    // Serviço de templo SRD 3.5: 13 × 70 PO = 910 PO
    templeServiceFeeMinClCp: 91_000,
  },
  "true-resurrection": {
    id: "true-resurrection",
    namePt: "Ressurreição Verdadeira",
    nameEn: "True Resurrection",
    srdFile: "spells/spells-t-z.md",
    srdAnchor: "true-resurrection",
    clericCircle: 9,
    minCasterLevel: 17,
    minWisdom: 19,
    castingTimeSeconds: 600,
    castingTimeLabelPt: "10 minutos",
    diamondCostGp: 25_000,
    diamondCostCp: 2_500_000,
    requiresHolyWater: true,
    maxDeadSecondsPerCl: 10 * SECONDS_PER_YEAR,
    maxDeadLabelPt: "10 anos por nível de conjurador",
    bodyRequirement: "none",
    allowsDeathEffect: true,
    allowsDestroyedUndead: true,
    allowsElementalAndOutsider: true,
    allowsConstructOrActiveUndead: false,
    allowsOldAge: false,
    allowsSpontaneousCureConversion: false,
    imposesPermanentPenalty: false,
    hpOnReturnMode: "full",
    losesHalfPreparedSpellsForCasters: false,
    curesNormalPoisonAndDisease: true,
    // Pergaminho SRD 3.5: 9 × 17 × 25 PO (3.825 PO) + 25.000 PO diamantes = 28.825 PO
    canonicalScrollMinPriceCp: 2_882_500,
    // Serviço de templo SRD 3.5: 17 × 90 PO = 1.530 PO
    templeServiceFeeMinClCp: 153_000,
  },
};

export const P5_RESURRECTION_SPELL_IDS: readonly P5ResurrectionSpellId[] = [
  "raise-dead",
  "resurrection",
  "true-resurrection",
] as const;

/**
 * Magias adjacentes mantidas explicitamente fora da automação direta de retorno idêntico
 * para evitar duplicação com P6 e evitar adjudicação indevida.
 */
export const P5_BOUNDARY_SPECS: Readonly<Record<P5BoundarySpellId, P5BoundarySpellSpec>> = {
  "gentle-repose": {
    id: "gentle-repose",
    namePt: "Repouso Tranquilo",
    nameEn: "Gentle Repose",
    lists: { cleric: 2, sorcerer: 3, wizard: 3 },
    castingTimeLabelPt: "1 ação padrão",
    materialCostGp: 0,
    handling: "preservation-hook",
    reasonPt:
      "Preserva o cadáver por 1 dia/NC pausando o prazo de Reviver os Mortos, sem ressuscitar. Campo `gentleReposeUntilElapsedSeconds` reservado no contrato.",
  },
  reincarnate: {
    id: "reincarnate",
    namePt: "Reencarnar",
    nameEn: "Reincarnate",
    lists: { druid: 4 },
    castingTimeLabelPt: "10 minutos (+1 hora para formar o novo corpo)",
    materialCostGp: 1_000,
    handling: "adjudication-only",
    reasonPt:
      "Cria um novo corpo de outra espécie (para não-humanoides, o SRD 3.5 exige tabela criada pelo Mestre). Não substitui Reviver os Mortos nem devolve o mesmo corpo animal.",
  },
};

export const HOLY_WATER_ITEM_ID = "holy-water" as const;
export const HOLY_WATER_PRICE_CP = 2_500 as const; // 25 PO SRD 3.5

/**
 * Definições canônicas de diamantes físicos e pó de diamante para futura integração ao catálogo/economia
 * (Decisão D1: diamantes físicos somáveis até atingir o valor exigido; pó de diamante separado de diamantes inteiros).
 */
export const CANONICAL_DIAMOND_CATALOG_ITEMS: readonly CanonicalDiamondCatalogItem[] = [
  {
    itemId: "diamond-500gp",
    namePt: "Diamante (500 PO)",
    nameEn: "Diamond (500 gp)",
    category: "diamond",
    eligibleForResurrection: true,
    priceCp: 50_000,
    valueGp: 500,
    tradeGood: true,
    consumable: true,
    summaryPt: "Gema física de diamante avaliada em 500 PO; somável como componente material de magias de ressurreição.",
  },
  {
    itemId: "diamond-1000gp",
    namePt: "Diamante (1.000 PO)",
    nameEn: "Diamond (1,000 gp)",
    category: "diamond",
    eligibleForResurrection: true,
    priceCp: 100_000,
    valueGp: 1_000,
    tradeGood: true,
    consumable: true,
    summaryPt: "Gema física de diamante avaliada em 1.000 PO; somável como componente material de magias de ressurreição.",
  },
  {
    itemId: "diamond-5000gp",
    namePt: "Diamante de Ressurreição (5.000 PO)",
    nameEn: "Diamond (5,000 gp)",
    category: "diamond",
    eligibleForResurrection: true,
    priceCp: 500_000,
    valueGp: 5_000,
    tradeGood: true,
    consumable: true,
    summaryPt: "Diamante físico de 5.000 PO — componente material obrigatório de Reviver os Mortos (Clérigo 5º).",
  },
  {
    itemId: "diamond-10000gp",
    namePt: "Diamante Maior (10.000 PO)",
    nameEn: "Diamond (10,000 gp)",
    category: "diamond",
    eligibleForResurrection: true,
    priceCp: 1_000_000,
    valueGp: 10_000,
    tradeGood: true,
    consumable: true,
    summaryPt: "Diamante físico de 10.000 PO — componente material obrigatório de Ressurreição (Clérigo 7º).",
  },
  {
    itemId: "diamond-25000gp",
    namePt: "Diamante Soberano (25.000 PO)",
    nameEn: "Diamond (25,000 gp)",
    category: "diamond",
    eligibleForResurrection: true,
    priceCp: 2_500_000,
    valueGp: 25_000,
    tradeGood: true,
    consumable: true,
    summaryPt: "Diamante físico de 25.000 PO — componente material obrigatório de Ressurreição Verdadeira (Clérigo 9º).",
  },
  {
    itemId: "diamond-dust-100gp",
    namePt: "Pó de Diamante (100 PO)",
    nameEn: "Diamond Dust (100 gp)",
    category: "diamond-dust",
    eligibleForResurrection: false,
    priceCp: 10_000,
    valueGp: 100,
    tradeGood: true,
    consumable: true,
    summaryPt: "Pó de diamante de 100 PO (Restauração). Não substitui diamantes inteiros exigidos por Reviver os Mortos / Ressurreição.",
  },
  {
    itemId: "diamond-dust-250gp",
    namePt: "Pó de Diamante (250 PO)",
    nameEn: "Diamond Dust (250 gp)",
    category: "diamond-dust",
    eligibleForResurrection: false,
    priceCp: 25_000,
    valueGp: 250,
    tradeGood: true,
    consumable: true,
    summaryPt: "Pó de diamante de 250 PO (Pele Rochosa). Não substitui diamantes inteiros exigidos por Reviver os Mortos / Ressurreição.",
  },
] as const;

export function getCanonicalDiamondCatalogItem(
  itemId: string,
): CanonicalDiamondCatalogItem | undefined {
  return CANONICAL_DIAMOND_CATALOG_ITEMS.find((item) => item.itemId === itemId);
}

export function isP5ResurrectionSpellId(id: string): id is P5ResurrectionSpellId {
  return id === "raise-dead" || id === "resurrection" || id === "true-resurrection";
}
