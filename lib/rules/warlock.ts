import { abilityModifier } from "./character";
import type { CharacterBuild, DamageType } from "./types";

export type InvocationGrade = "least" | "lesser" | "greater" | "dark";
export type InvocationCategory = "blast-shape" | "eldritch-essence" | "utility";
export type FeatureSupportStatus = "executable" | "sheet-only" | "manual";

export interface WarlockInvocationDef {
  id: string;
  namePt: string;
  nameEn: string;
  grade: InvocationGrade;
  category: InvocationCategory;
  /** Nível equivalente de magia (para CD, Concentração, Globo de Invulnerabilidade, etc.). */
  equivalentSpellLevel: number;
  action: "standard" | "full-round" | "swift" | "passive";
  rangeFeet?: number;
  damageTypeOverride?: DamageType;
  save?: {
    type: "fort" | "ref" | "will";
    effectPt: string;
  };
  srApplies: boolean;
  support: FeatureSupportStatus;
  sourceRefPt: string;
  summaryPt: string;
}

export interface ClassFeatureStatus {
  level: number;
  id: string;
  name: string;
  status: FeatureSupportStatus;
  summaryPt: string;
}

export const INVOCATION_GRADE_RANK: Record<InvocationGrade, number> = {
  least: 1,
  lesser: 2,
  greater: 3,
  dark: 4,
};

export const INVOCATION_GRADE_LABEL_PT: Record<InvocationGrade, string> = {
  least: "Mínima",
  lesser: "Menor",
  greater: "Superior",
  dark: "Sombria",
};

/** Tabela 1-1 do Bruxo (Complete Arcane, p. 7) — dados da Rajada Mística (níveis 1–20). */
const WARLOCK_BLAST_DICE_TABLE = [
  0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 6, 7, 7, 7, 8, 8, 8, 9,
] as const;

/** Tabela 1-1 do Bruxo (Complete Arcane, p. 7) — total de invocações conhecidas (níveis 1–20). */
const WARLOCK_INVOCATIONS_KNOWN_TABLE = [
  0, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 7, 7, 8, 8, 9, 10, 10, 11, 11, 12,
] as const;

/** Catálogo validado de invocações de Bruxo (Complete Arcane + Dragon Magic) com texto próprio em PT-BR e suporte honesto. */
export const WARLOCK_INVOCATIONS: readonly WarlockInvocationDef[] = [
  // --- Blast Shapes (Formas) ---
  {
    id: "eldritch-glaive",
    namePt: "Glaive Mística",
    nameEn: "Eldritch Glaive",
    grade: "least",
    category: "blast-shape",
    equivalentSpellLevel: 2,
    action: "full-round",
    rangeFeet: 10,
    srApplies: true,
    support: "executable",
    sourceRefPt: "Dragon Magic, p. 82",
    summaryPt:
      "Forma de rajada (ação de rodada completa, alcance 3 m, toque corpo a corpo): realiza ataques iterativos conforme BBA usando o dano da Rajada Mística (sem somar FOR nem dano de arma física) e ameaça a área para AoO até o início do próximo turno.",
  },
  {
    id: "eldritch-spear",
    namePt: "Lança Mística",
    nameEn: "Eldritch Spear",
    grade: "least",
    category: "blast-shape",
    equivalentSpellLevel: 2,
    action: "standard",
    rangeFeet: 250,
    srApplies: true,
    support: "executable",
    sourceRefPt: "Complete Arcane, p. 133",
    summaryPt:
      "Forma de rajada que estende o alcance da Rajada Mística para 75 m (250 pés) em ataque de toque à distância.",
  },
  {
    id: "hideous-blow",
    namePt: "Golpe Hediondo",
    nameEn: "Hideous Blow",
    grade: "least",
    category: "blast-shape",
    equivalentSpellLevel: 1,
    action: "standard",
    rangeFeet: 5,
    srApplies: true,
    support: "manual",
    sourceRefPt: "Complete Arcane, p. 134",
    summaryPt:
      "Canaliza a Rajada Mística em um único golpe corpo a corpo com arma física (ação padrão; provoca AoO salvo conjuração defensiva; arbitrado em mesa).",
  },
  {
    id: "eldritch-chain",
    namePt: "Corrente Mística",
    nameEn: "Eldritch Chain",
    grade: "lesser",
    category: "blast-shape",
    equivalentSpellLevel: 4,
    action: "standard",
    rangeFeet: 60,
    srApplies: true,
    support: "manual",
    sourceRefPt: "Complete Arcane, p. 133",
    summaryPt:
      "A rajada salta para alvos secundários adicionais (1 por 5 níveis de conjurador) causando metade do dano nos saltos (resolução manual em mesa).",
  },
  {
    id: "eldritch-cone",
    namePt: "Cone Místico",
    nameEn: "Eldritch Cone",
    grade: "greater",
    category: "blast-shape",
    equivalentSpellLevel: 5,
    action: "standard",
    rangeFeet: 30,
    save: { type: "ref", effectPt: "Metade do dano em Reflexos" },
    srApplies: true,
    support: "manual",
    sourceRefPt: "Complete Arcane, p. 133",
    summaryPt:
      "Projeta a Rajada Mística em cone de 9 m sem jogada de ataque (Reflexos reduz à metade; resolução manual em mesa).",
  },
  {
    id: "eldritch-doom",
    namePt: "Ruína Mística",
    nameEn: "Eldritch Doom",
    grade: "dark",
    category: "blast-shape",
    equivalentSpellLevel: 8,
    action: "standard",
    rangeFeet: 20,
    save: { type: "ref", effectPt: "Metade do dano em Reflexos" },
    srApplies: true,
    support: "manual",
    sourceRefPt: "Complete Arcane, p. 133",
    summaryPt:
      "Explosão de rajada em raio de 6 m centrada no Bruxo atingindo inimigos escolhidos (Reflexos metade; resolução manual em mesa).",
  },

  // --- Eldritch Essences (Essências) ---
  {
    id: "frightful-blast",
    namePt: "Rajada Aterradora",
    nameEn: "Frightful Blast",
    grade: "least",
    category: "eldritch-essence",
    equivalentSpellLevel: 2,
    action: "standard",
    save: { type: "will", effectPt: "Abalado por 1 minuto (10 rodadas) se falhar em Vontade" },
    srApplies: true,
    support: "executable",
    sourceRefPt: "Complete Arcane, p. 133",
    summaryPt:
      "Essência de rajada que impõe condição abalado por 10 rodadas caso o alvo falhe em teste de Vontade.",
  },
  {
    id: "sickening-blast",
    namePt: "Rajada Nauseante",
    nameEn: "Sickening Blast",
    grade: "least",
    category: "eldritch-essence",
    equivalentSpellLevel: 2,
    action: "standard",
    save: { type: "fort", effectPt: "Enjoado por 1 minuto se falhar em Fortitude" },
    srApplies: true,
    support: "sheet-only",
    sourceRefPt: "Complete Arcane, p. 135",
    summaryPt:
      "Essência de rajada que impõe condição enjoado (−2 ataque/dano/resistências/perícias) em falha de Fortitude.",
  },
  {
    id: "brimstone-blast",
    namePt: "Rajada de Enxofre",
    nameEn: "Brimstone Blast",
    grade: "lesser",
    category: "eldritch-essence",
    equivalentSpellLevel: 3,
    action: "standard",
    damageTypeOverride: "fire",
    save: {
      type: "ref",
      effectPt: "Incendeia (2d6 fogo/rodada por 1 rodada a cada 5 níveis de invocador, mín. 1; sem somar; apagar custa rodada completa)",
    },
    srApplies: true,
    support: "executable",
    sourceRefPt: "Complete Arcane, p. 132",
    summaryPt:
      "Essência exigida por Hellfire Warlock: converte a Rajada Mística para dano de fogo e obriga teste de Reflexos ou o alvo pega fogo (2d6 fogo/rodada).",
  },
  {
    id: "hellrime-blast",
    namePt: "Rajada de Geada Infernal",
    nameEn: "Hellrime Blast",
    grade: "lesser",
    category: "eldritch-essence",
    equivalentSpellLevel: 4,
    action: "standard",
    damageTypeOverride: "cold",
    save: {
      type: "fort",
      effectPt: "Penalidade de −4 em Destreza por 10 minutos se falhar em Fortitude; não acumula",
    },
    srApplies: true,
    support: "executable",
    sourceRefPt: "Complete Arcane, p. 133",
    summaryPt:
      "Essência exigida por Hellfire Warlock: converte a Rajada Mística para dano de frio e impõe −4 em Destreza por 10 minutos em falha de Fortitude.",
  },
  {
    id: "vitriolic-blast",
    namePt: "Rajada Vitriólica",
    nameEn: "Vitriolic Blast",
    grade: "greater",
    category: "eldritch-essence",
    equivalentSpellLevel: 6,
    action: "standard",
    damageTypeOverride: "acid",
    srApplies: false,
    support: "executable",
    sourceRefPt: "Complete Arcane, p. 136",
    summaryPt:
      "Essência superior: converte a rajada para dano de ácido, ignora Resistência à Magia e causa 2d6 de ácido contínuo por rodada (1 rodada/5 níveis).",
  },
  {
    id: "utterdark-blast",
    namePt: "Rajada das Trevas Absolutas",
    nameEn: "Utterdark Blast",
    grade: "dark",
    category: "eldritch-essence",
    equivalentSpellLevel: 8,
    action: "standard",
    save: { type: "fort", effectPt: "Impõe 2 níveis negativos em falha de Fortitude" },
    srApplies: true,
    support: "manual",
    sourceRefPt: "Complete Arcane, p. 136",
    summaryPt:
      "Essência sombria de energia negativa que impõe níveis negativos em falha de Fortitude (arbitrada em mesa).",
  },

  // --- Invocações Utilitárias (Least / Lesser / Greater / Dark) ---
  {
    id: "see-the-unseen",
    namePt: "Ver o Invisível",
    nameEn: "See the Unseen",
    grade: "least",
    category: "utility",
    equivalentSpellLevel: 2,
    action: "standard",
    srApplies: false,
    support: "executable",
    sourceRefPt: "Complete Arcane, p. 135",
    summaryPt: "Concede Visão no Escuro 18 m e Ver o Invisível por 24 horas (Sp à vontade).",
  },
  {
    id: "dark-ones-own-luck",
    namePt: "Sorte do Obscuro",
    nameEn: "Dark One's Own Luck",
    grade: "least",
    category: "utility",
    equivalentSpellLevel: 2,
    action: "standard",
    srApplies: false,
    support: "sheet-only",
    sourceRefPt: "Complete Arcane, p. 133",
    summaryPt: "Soma bônus de sorte igual ao mod. Carisma (máx. nível de classe) a uma resistência escolhida por 24h.",
  },
  {
    id: "beguiling-influence",
    namePt: "Influência Sedutora",
    nameEn: "Beguiling Influence",
    grade: "least",
    category: "utility",
    equivalentSpellLevel: 2,
    action: "standard",
    srApplies: false,
    support: "sheet-only",
    sourceRefPt: "Complete Arcane, p. 132",
    summaryPt: "Concede +6 de bônus sem tipo em Blefar, Diplomacia e Intimidar por 24 horas.",
  },
  {
    id: "devils-sight",
    namePt: "Visão Diabólica",
    nameEn: "Devil's Sight",
    grade: "least",
    category: "utility",
    equivalentSpellLevel: 2,
    action: "standard",
    srApplies: false,
    support: "manual",
    sourceRefPt: "Complete Arcane, p. 133",
    summaryPt: "Enxerga normalmente até 9 m em escuridão comum e mágica por 24 horas.",
  },
  {
    id: "entropic-warding",
    namePt: "Proteção Entrópica",
    nameEn: "Entropic Warding",
    grade: "least",
    category: "utility",
    equivalentSpellLevel: 2,
    action: "standard",
    srApplies: false,
    support: "manual",
    sourceRefPt: "Complete Arcane, p. 133",
    summaryPt: "Impõe 20% de chance de falha contra ataques à distância e dificulta rastreamento.",
  },
  {
    id: "fell-flight",
    namePt: "Voo Sinistro",
    nameEn: "Fell Flight",
    grade: "lesser",
    category: "utility",
    equivalentSpellLevel: 3,
    action: "standard",
    srApplies: false,
    support: "executable",
    sourceRefPt: "Complete Arcane, p. 133",
    summaryPt: "Concede deslocamento de voo igual ao terrestre com manobrabilidade boa por 24 horas.",
  },
  {
    id: "flee-the-scene",
    namePt: "Fugir de Cena",
    nameEn: "Flee the Scene",
    grade: "lesser",
    category: "utility",
    equivalentSpellLevel: 4,
    action: "standard",
    srApplies: false,
    support: "manual",
    sourceRefPt: "Complete Arcane, p. 133",
    summaryPt: "Teleporte de curto alcance (como Porta Dimensional curta) deixando imagem ilusória por 1 rodada.",
  },
  {
    id: "walk-unseen",
    namePt: "Caminhar Invisível",
    nameEn: "Walk Unseen",
    grade: "lesser",
    category: "utility",
    equivalentSpellLevel: 2,
    action: "standard",
    srApplies: false,
    support: "manual",
    sourceRefPt: "Complete Arcane, p. 136",
    summaryPt: "Invisibilidade (como a magia, pessoal) por 24 horas à vontade.",
  },
  {
    id: "voracious-dispelling",
    namePt: "Dissipação Voraz",
    nameEn: "Voracious Dispelling",
    grade: "lesser",
    category: "utility",
    equivalentSpellLevel: 4,
    action: "standard",
    srApplies: false,
    support: "manual",
    sourceRefPt: "Complete Arcane, p. 136",
    summaryPt: "Dissipar Magia à vontade causando 1 ponto de dano por nível de magia dissipada.",
  },
  {
    id: "chilling-tentacles",
    namePt: "Tentáculos Gélidos",
    nameEn: "Chilling Tentacles",
    grade: "greater",
    category: "utility",
    equivalentSpellLevel: 5,
    action: "standard",
    srApplies: false,
    support: "manual",
    sourceRefPt: "Complete Arcane, p. 132",
    summaryPt: "Cria área de tentáculos que agarram e causam 2d6 de frio por rodada (arbitrada em mesa).",
  },
  {
    id: "devour-magic",
    namePt: "Devorar Magia",
    nameEn: "Devour Magic",
    grade: "greater",
    category: "utility",
    equivalentSpellLevel: 6,
    action: "standard",
    srApplies: false,
    support: "manual",
    sourceRefPt: "Complete Arcane, p. 133",
    summaryPt: "Dissipar Magia Maior por toque concedendo 5 PV temporários por nível de magia dissipada.",
  },
  {
    id: "dark-foresight",
    namePt: "Previsão Sombria",
    nameEn: "Dark Foresight",
    grade: "dark",
    category: "utility",
    equivalentSpellLevel: 9,
    action: "standard",
    srApplies: false,
    support: "manual",
    sourceRefPt: "Complete Arcane, p. 132",
    summaryPt: "Efeito similar a Previsão (Foresight) com alerta telepático a um aliado.",
  },
];

const INVOCATION_MAP = new Map(WARLOCK_INVOCATIONS.map((inv) => [inv.id, inv]));

export function getWarlockInvocation(id: string): WarlockInvocationDef | null {
  return INVOCATION_MAP.get(id) ?? null;
}

export function warlockEldritchBlastDice(effectiveInvokingLevel: number): number {
  if (effectiveInvokingLevel <= 0) return 0;
  const clamped = Math.min(20, Math.max(0, Math.floor(effectiveInvokingLevel)));
  return WARLOCK_BLAST_DICE_TABLE[clamped] ?? 9;
}

export function warlockInvocationsKnownCount(effectiveInvokingLevel: number): number {
  if (effectiveInvokingLevel <= 0) return 0;
  const clamped = Math.min(20, Math.max(0, Math.floor(effectiveInvokingLevel)));
  return WARLOCK_INVOCATIONS_KNOWN_TABLE[clamped] ?? 12;
}

export function warlockMaxInvocationGrade(effectiveInvokingLevel: number): InvocationGrade | null {
  if (effectiveInvokingLevel <= 0) return null;
  if (effectiveInvokingLevel >= 16) return "dark";
  if (effectiveInvokingLevel >= 11) return "greater";
  if (effectiveInvokingLevel >= 6) return "lesser";
  return "least";
}

/** RD/ferro frio depende EXCLUSIVAMENTE dos níveis reais de Bruxo (nunca de prestígios). */
export function warlockColdIronDr(realWarlockLevel: number): number {
  if (realWarlockLevel < 3) return 0;
  return Math.min(5, 1 + Math.floor((realWarlockLevel - 3) / 4));
}

/** Resiliência Infernal (nv 8, 13, 18 de Bruxo real): cura acelerada 1/2/5 por 2 minutos (20 rodadas), 1/dia. */
export function warlockFiendishResilienceHeal(realWarlockLevel: number): number {
  if (realWarlockLevel < 8) return 0;
  if (realWarlockLevel >= 18) return 5;
  if (realWarlockLevel >= 13) return 2;
  return 1;
}

/** Resistência a Energia do Bruxo real (nv 10 = 5, nv 20 = 10 — não concedida antes do 10º nível real). */
export function warlockEnergyResistanceAmount(realWarlockLevel: number): number {
  if (realWarlockLevel >= 20) return 10;
  if (realWarlockLevel >= 10) return 5;
  return 0;
}

export function hellfireBlastExtraDice(hellfireLevel: number): number {
  if (hellfireLevel <= 0) return 0;
  return Math.min(3, Math.floor(hellfireLevel)) * 2;
}

export function hellfireFireResistance(hellfireLevel: number): number {
  return hellfireLevel >= 2 ? 10 : 0;
}

export function hellfireInfusionUsesPerDay(hellfireLevel: number, chaScore: number): number {
  if (hellfireLevel < 2) return 0;
  return Math.max(1, abilityModifier(chaScore));
}

export function hellfireShieldSaveDc(characterLevel: number, chaScore: number): number {
  return 10 + Math.floor(Math.max(1, characterLevel) / 2) + abilityModifier(chaScore);
}

/**
 * Calcula nível equivalente de magia, CD de resistência e CD de Concentração defensiva
 * para Rajada Mística combinada com no máximo 1 forma e 1 essência (Complete Arcane + Errata 3.5).
 */
export function resolveEldritchBlastMetrics(input: {
  effectiveInvokingLevel: number;
  invocationCasterLevel: number;
  hellfireWarlockLevel: number;
  chaScore: number;
  shapeId?: string;
  essenceId?: string;
  hellfire?: boolean;
}): {
  baseDice: number;
  hellfireDice: number;
  totalDice: number;
  equivalentSpellLevel: number;
  saveDc: number;
  defensiveConcentrationDc: number;
  rangeFeet: number;
  damageType: DamageType;
  srApplies: boolean;
  shape: WarlockInvocationDef | null;
  essence: WarlockInvocationDef | null;
  error?: string;
} {
  const shape = input.shapeId ? getWarlockInvocation(input.shapeId) : null;
  const essence = input.essenceId ? getWarlockInvocation(input.essenceId) : null;

  if (input.shapeId && (!shape || shape.category !== "blast-shape")) {
    return {
      baseDice: 0,
      hellfireDice: 0,
      totalDice: 0,
      equivalentSpellLevel: 1,
      saveDc: 11,
      defensiveConcentrationDc: 16,
      rangeFeet: 60,
      damageType: "magic",
      srApplies: true,
      shape: null,
      essence: null,
      error: `Forma de rajada inválida: ${input.shapeId}`,
    };
  }
  if (input.essenceId && (!essence || essence.category !== "eldritch-essence")) {
    return {
      baseDice: 0,
      hellfireDice: 0,
      totalDice: 0,
      equivalentSpellLevel: 1,
      saveDc: 11,
      defensiveConcentrationDc: 16,
      rangeFeet: 60,
      damageType: "magic",
      srApplies: true,
      shape: null,
      essence: null,
      error: `Essência mística inválida: ${input.essenceId}`,
    };
  }

  const baseDice = warlockEldritchBlastDice(input.effectiveInvokingLevel);
  const hellfireDice = input.hellfire ? hellfireBlastExtraDice(input.hellfireWarlockLevel) : 0;
  // Errata oficial Complete Arcane: Rajada base equivale a magia de 1º círculo; forma/essência eleva ao maior.
  const equivalentSpellLevel = Math.max(
    1,
    shape?.equivalentSpellLevel ?? 0,
    essence?.equivalentSpellLevel ?? 0,
  );
  const chaMod = abilityModifier(input.chaScore);
  const saveDc = 10 + equivalentSpellLevel + chaMod;
  const defensiveConcentrationDc = 15 + equivalentSpellLevel;
  const rangeFeet = shape?.rangeFeet ?? 60;
  const damageType: DamageType = essence?.damageTypeOverride ?? "magic";
  const srApplies = essence ? essence.srApplies : true;

  return {
    baseDice,
    hellfireDice,
    totalDice: baseDice + hellfireDice,
    equivalentSpellLevel,
    saveDc,
    defensiveConcentrationDc,
    rangeFeet,
    damageType,
    srApplies,
    shape,
    essence,
  };
}

/**
 * Valida seleção de invocações do Bruxo:
 * - sem duplicatas
 * - dentro do limite de `warlockInvocationsKnownCount(effectiveInvokingLevel)`
 * - dentro do grau máximo permitido (`warlockMaxInvocationGrade`)
 */
export function validateWarlockInvocationsSelection(
  invocationIds: readonly string[],
  effectiveInvokingLevel: number,
): string[] {
  const errors: string[] = [];
  if (invocationIds.length === 0) return errors;
  if (effectiveInvokingLevel <= 0) {
    return ["Invocações exigem ao menos 1 nível de Bruxo."];
  }
  const maxCount = warlockInvocationsKnownCount(effectiveInvokingLevel);
  const maxGrade = warlockMaxInvocationGrade(effectiveInvokingLevel);
  const maxRank = maxGrade ? INVOCATION_GRADE_RANK[maxGrade] : 0;

  if (invocationIds.length > maxCount) {
    errors.push(
      `Limite de invocações excedido: ${invocationIds.length} selecionadas, máximo ${maxCount} para nível efetivo de invocação ${effectiveInvokingLevel}.`,
    );
  }
  const seen = new Set<string>();
  for (const id of invocationIds) {
    if (seen.has(id)) {
      errors.push(`Invocação repetida: "${id}".`);
      continue;
    }
    seen.add(id);
    const def = getWarlockInvocation(id);
    if (!def) {
      errors.push(`Invocação desconhecida: "${id}".`);
      continue;
    }
    if (INVOCATION_GRADE_RANK[def.grade] > maxRank) {
      errors.push(
        `Invocação "${def.namePt}" (${INVOCATION_GRADE_LABEL_PT[def.grade]}) exige nível efetivo de invocação superior ao atual (${effectiveInvokingLevel}).`,
      );
    }
  }
  return errors;
}

export function warlockUnlockedFeatures(
  realWarlockLevel: number,
  effectiveInvokingLevel: number,
  invocationCasterLevel: number,
): ClassFeatureStatus[] {
  if (realWarlockLevel <= 0) return [];
  const blastDice = warlockEldritchBlastDice(effectiveInvokingLevel);
  const knownCount = warlockInvocationsKnownCount(effectiveInvokingLevel);
  const maxGrade = warlockMaxInvocationGrade(effectiveInvokingLevel) ?? "least";
  const features: ClassFeatureStatus[] = [
    {
      level: 1,
      id: "eldritch-blast",
      name: `Rajada Mística ${blastDice}d6 (SM)`,
      status: "executable",
      summaryPt: `Habilidade similar a magia à vontade (toque à distância 18 m, crítico 20/×2, RM aplicável, nível efetivo de invocação ${effectiveInvokingLevel}, NC ${invocationCasterLevel}).`,
    },
    {
      level: 1,
      id: "warlock-invocations",
      name: `Invocações (${knownCount}, até ${INVOCATION_GRADE_LABEL_PT[maxGrade]})`,
      status: "executable",
      summaryPt: `Sistema próprio de invocações à vontade (não usa espaços diários de magia; ignora falha arcana apenas em armadura leve).`,
    },
  ];
  if (realWarlockLevel >= 2) {
    features.push({
      level: 2,
      id: "detect-magic-at-will",
      name: "Detectar Magia à vontade (SM)",
      status: "sheet-only",
      summaryPt: "Pode usar Detectar Magia à vontade como habilidade similar a magia (resolução narrativa/mesa).",
    });
  }
  const dr = warlockColdIronDr(realWarlockLevel);
  if (dr > 0) {
    features.push({
      level: 3,
      id: "warlock-dr-cold-iron",
      name: `Redução de Dano ${dr}/ferro frio (Sob)`,
      status: "executable",
      summaryPt: `Reduz em ${dr} o dano físico de armas que não sejam de ferro frio (derivado do nível real de Bruxo ${realWarlockLevel}; não soma com outras RDs).`,
    });
  }
  if (realWarlockLevel >= 4) {
    features.push({
      level: 4,
      id: "deceive-item",
      name: "Enganar Item (Ext)",
      status: "sheet-only",
      summaryPt: "Pode escolher 10 em testes de Usar Instrumento Mágico mesmo sob ameaça ou distração.",
    });
  }
  const resilience = warlockFiendishResilienceHeal(realWarlockLevel);
  if (resilience > 0) {
    features.push({
      level: 8,
      id: "fiendish-resilience",
      name: `Resiliência Infernal ${resilience} (Sob)`,
      status: "executable",
      summaryPt: `1×/dia (ação livre): recebe Cura Acelerada ${resilience} por 2 minutos (20 rodadas).`,
    });
  }
  const energyRes = warlockEnergyResistanceAmount(realWarlockLevel);
  if (energyRes > 0) {
    features.push({
      level: 10,
      id: "warlock-energy-resistance",
      name: `Resistência a Energia ${energyRes} (Sob)`,
      status: "sheet-only",
      summaryPt: `Resistência ${energyRes} a dois tipos de energia escolhidos no 10º nível real de Bruxo.`,
    });
  }
  if (realWarlockLevel >= 12) {
    features.push({
      level: 12,
      id: "imbue-item",
      name: "Imbuir Item (Sob)",
      status: "manual",
      summaryPt: "Emula pré-requisitos de magia na criação de itens mágicos com teste de Usar Instrumento Mágico.",
    });
  }
  return features;
}

export function hellfireWarlockUnlockedFeatures(
  hellfireLevel: number,
  chaScore: number,
  characterLevel: number,
): ClassFeatureStatus[] {
  if (hellfireLevel <= 0) return [];
  const extraDice = hellfireBlastExtraDice(hellfireLevel);
  const features: ClassFeatureStatus[] = [
    {
      level: 1,
      id: "hellfire-blast",
      name: `Rajada de Fogo Infernal +${extraDice}d6 (SM)`,
      status: "executable",
      summaryPt: `Soma +${extraDice}d6 de dano infernal (ignora resistência/imunidade a fogo comum) à Rajada Mística/Glaive ao custo de 1 ponto de dano de CON por ativação (bloqueado sem CON ou imune a dano de atributo).`,
    },
  ];
  if (hellfireLevel >= 2) {
    const uses = hellfireInfusionUsesPerDay(hellfireLevel, chaScore);
    features.push(
      {
        level: 2,
        id: "hellfire-fire-resistance",
        name: "Resistência a Fogo 10 (Ext)",
        status: "executable",
        summaryPt: "Concede Resistência a Fogo 10 (acumula com resistências a fogo existentes).",
      },
      {
        level: 2,
        id: "hellfire-infusion",
        name: `Infusão Infernal (${uses}×/dia) (Sob)`,
        status: "manual",
        summaryPt: `Ação rápida (${uses}×/dia, Car mín. 1): infunde item mágico com cargas aplicando Potencializar, Ampliar, Aumentar ou Substituição de Energia. Requer arbitragem do Mestre até suporte de item com cargas/metamagia; não consome usos no motor.`,
      },
    );
  }
  if (hellfireLevel >= 3) {
    const dc = hellfireShieldSaveDc(characterLevel, chaScore);
    features.push({
      level: 3,
      id: "hellfire-shield",
      name: `Escudo Infernal (CD Ref ${dc}) (SM)`,
      status: "executable",
      summaryPt: `Ação imediata reativa a ataque corpo a corpo (somente com consentimento/ativação explícita): acerto automático com dano da Rajada + Fogo Infernal (Reflexos CD ${dc} metade) ao custo real de 1 dano de CON.`,
    });
  }
  return features;
}

export function hasWarlockLanguage(
  build: Pick<CharacterBuild, "languages">,
  languageId: string,
): boolean {
  const target = languageId.trim().toLowerCase();
  return (build.languages ?? []).some((lang) => lang.trim().toLowerCase() === target);
}
