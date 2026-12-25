import type { CharacterBlueprint } from "@/lib/server/gm-copilot/character-build";
import type { LegacyImportBlueprintInput } from "@/lib/rules/legacy-import";
import type { LegacyPendingArea } from "@/lib/rules/types";

export interface BaltazarPendingConfirmation {
  id: string;
  category:
    | "progression"
    | "invocations"
    | "vestige"
    | "attributes-hp"
    | "items"
    | "rules-ruling"
    | "identity";
  owner: "Marcos Paz" | "Mestre (Rogério)" | "Marcos Paz + Mestre";
  questionPt: string;
  observedHintPt: string;
  blockingRosterRegistration: boolean;
}

/**
 * Snapshot fiel dos campos efetivamente observados na ficha legada #27
 * (`http://localhost:5173/characterview/27`).
 * Nenhuma escolha ausente no legado foi preenchida como fato observado.
 */
export const BALTAZAR_LEGACY_OBSERVED = {
  sourceSystem: "dvinte-legacy-v1",
  sourceCharacterId: "27",
  sourceUrl: "http://localhost:5173/characterview/27",
  name: "Baltazar Magiceye",
  playerName: "Marcos Paz",
  campaignTarget: "As Cinzas do Primeiro Deus",
  raceId: "human",
  alignment: "CB",
  deity: null,
  level: 13,
  classesObserved: [
    { classId: "warlock", level: 8, namePt: "Bruxo" },
    { classId: "binder", level: 1, namePt: "Pactuante" },
    { classId: "hellfire-warlock", level: 3, namePt: "Bruxo do Fogo Infernal" },
    { classId: "green-star-adept", level: 1, namePt: "Adepto da Estrela Verde" },
  ] as const,
  baseScoresObserved: { str: 15, dex: 16, con: 13, int: 10, wis: 10, cha: 16 },
  scoresWithItemsObserved: { str: 15, dex: 16, con: 15, int: 10, wis: 10, cha: 18 },
  historicalHp: 76,
  historicalAc: 31,
  historicalBab: 10,
  rulesBab: 8,
  historicalInitiative: 3,
  historicalXpText: "45",
  historicalSaves: {
    fort: { total: 11, base: 5, ability: 2, other: 4 },
    ref: { total: 10, base: 3, ability: 3, other: 4 },
    will: { total: 17, base: 13, ability: 0, other: 4 },
  },
  profile: {
    gender: "Homem",
    age: 21,
    height: "2,10 m",
    weight: "95 kg",
    eyes: "Levemente verdes",
    hair: "Careca tatuado",
    skin: "Branca tatuada",
    portraitPendingMigration: true,
  },
  observedLegacyAttacks: [
    {
      label: "Rajada Mística",
      damageDice: "12d6",
      rangeMeters: 18,
      crit: "20/x2",
      legacyDamageType: "perfurante",
      engineNotePt:
        "Poder Sp (6d6 base Bruxo efetivo 11 + 6d6 Fogo Infernal), toque à distância; NÃO é arma física nem perfurante.",
    },
    {
      label: "Glaive Mística Infernal",
      damageDice: "12d6",
      rangeMeters: 3,
      crit: "20/x2",
      legacyDamageType: "cortante",
      engineNotePt:
        "Invocação de forma (Dragon Magic, p. 82), ação de rodada completa, toque corpo a corpo iterativo (+8/+3); NÃO é arma física.",
    },
  ] as const,
  historicalInventoryTotalGp: 114_660,
  level13StandardWblGp: 110_000,
  historicalPartyBuffsSeparated: [
    "Recitação (+2 ataque/CA/resistências) — buff de grupo separado do inventário permanente",
    "Círculo Mágico contra o Mal (+2 CA/resistências) — buff de grupo separado do inventário permanente",
    "Ira Justa dos Fiéis (+3 ataque/dano) — buff de grupo separado do inventário permanente",
  ] as const,
  historicalClassFeatureSeparatedFromInventory:
    "Armadura natural Baltazar +1 — corresponde ao Rigor de Metal Estelar (Adepto da Estrela Verde nv 1), não é item duplicável.",
} as const;

export const BALTAZAR_PENDING_CONFIRMATIONS: readonly BaltazarPendingConfirmation[] = [
  {
    id: "class-order",
    category: "progression",
    owner: "Marcos Paz + Mestre",
    questionPt:
      "Confirmar ordem exata dos 13 níveis (Bruxo 8 / Pactuante 1 / Bruxo do Fogo Infernal 3 / Adepto da Estrela Verde 1). Atenção: Conhecimento (Planos) 12 exige entrar em Bruxo do Fogo Infernal somente a partir do nível 10 (nível pré-entrada >= 9).",
    observedHintPt: "Legado #27 mostra apenas os totais por classe (8/1/3/1), sem a ordem nível a nível.",
    blockingRosterRegistration: true,
  },
  {
    id: "invocations-7",
    category: "invocations",
    owner: "Marcos Paz",
    questionPt:
      "Confirmar quais são exatamente as 7 invocações conhecidas (até grau Superior para Bruxo efetivo 11), incluindo Glaive Mística e qual essência pré-requisito do Hellfire Warlock (Rajada de Enxofre ou Rajada da Geada Infernal).",
    observedHintPt: "Legado #27 cita Rajada Mística e Glaive Mística Infernal nos ataques, mas não lista as 7 invocações.",
    blockingRosterRegistration: true,
  },
  {
    id: "vestige-naberius",
    category: "vestige",
    owner: "Marcos Paz",
    questionPt:
      "Confirmar se o vestígio habitual vinculado é de fato Naberius (hipótese muito provável pela recuperação de 1 dano CON/rodada com Fogo Infernal, mas não consta explícito no legado #27).",
    observedHintPt: "Pactuante 1 aparece na classe, porém nenhum vestígio está gravado na ficha antiga.",
    blockingRosterRegistration: true,
  },
  {
    id: "feats-skills-languages",
    category: "progression",
    owner: "Marcos Paz",
    questionPt:
      "Confirmar talentos (Conjuração em Combate obrigatória para Adepto da Estrela Verde + demais talentos de Humano nv 1/3/6/9/12), distribuição exata de graduações de perícias (Planos 12, Arcano 8, Intimidar 6, Identificar Magia 6, Decifrar Escrita 2, Arq/Geo/Hist 2 cada) e idioma Infernal.",
    observedHintPt: "Legado #27 não expõe talentos, graduações de perícia nem idiomas.",
    blockingRosterRegistration: true,
  },
  {
    id: "attributes-and-gsa-shift",
    category: "attributes-hp",
    owner: "Marcos Paz + Mestre",
    questionPt:
      "Confirmar se os atributos base anotados (FOR 15, DES 16, CON 13, INT 10, SAB 10, CAR 16) JÁ incluem o +1 FOR / −1 DES do Adepto da Estrela Verde nv 1 e os aumentos de nível (nv 4/8/12), além do método de geração de atributos e rolagem dos 76 PV históricos.",
    observedHintPt:
      "Sem essa confirmação, aplicar +1 FOR / −1 DES automaticamente deslocaria FOR 15→16 e DES 16→15.",
    blockingRosterRegistration: true,
  },
  {
    id: "bab-divergence",
    category: "progression",
    owner: "Mestre (Rogério)",
    questionPt:
      "Confirmar adoção do BBA oficial +8 (+6 Bruxo 8 + 0 Pactuante 1 + 2 Hellfire 3 + 0 Adepto 1; iterativos +8/+3) no lugar do '+10' exibido no legado (compatível com toque corpo a corpo +8 + FOR +2).",
    observedHintPt:
      "As resistências base (Fort 5 / Ref 3 / Von 13) conferem exatamente com a progressão oficial 8/1/3/1.",
    blockingRosterRegistration: false,
  },
  {
    id: "xp-unit-and-portrait",
    category: "identity",
    owner: "Marcos Paz + Mestre",
    questionPt:
      "Confirmar a unidade do campo 'XP: 45' na ficha antiga e confirmar o retrato/miniatura para migração.",
    observedHintPt: "Valor literal '45' no legado sem unidade explícita.",
    blockingRosterRegistration: false,
  },
  {
    id: "gsa-cl-ruling",
    category: "rules-ruling",
    owner: "Mestre (Rogério)",
    questionPt:
      "Confirmar arbitragem de errata: Adepto da Estrela Verde nv 1 soma +1 ao Nível de Conjurador de Invocação do Bruxo (NC 12 candidato, sem aumentar dados de rajada nem invocações conhecidas) ou mantém NC 11?",
    observedHintPt:
      "O motor suporta ambas via `supplementRulings.gsaAdvancesWarlockCasterLevel` (padrão `true` -> NC 12 candidato).",
    blockingRosterRegistration: false,
  },
  {
    id: "hellfire-glaive-cost-ruling",
    category: "rules-ruling",
    owner: "Mestre (Rogério)",
    questionPt:
      "Confirmar arbitragem de mesa sobre custo de 1 dano CON do Fogo Infernal na Glaive Mística: pago 1× por ativação completa (`per-activation`, padrão) ou 1× por ataque/AoO (`per-attack`)?",
    observedHintPt:
      "Política configurável via `supplementRulings.hellfireGlaiveCostPolicy` para transparência total em log e teste.",
    blockingRosterRegistration: false,
  },
  {
    id: "items-origins-and-asf",
    category: "items",
    owner: "Marcos Paz + Mestre",
    questionPt:
      "Confirmar origem/regra de: (1) Skin of Ectoplasmic Armor (falha arcana 25% aplica-se ou Bruxo ignora por contar como armadura leve? — configurável via `ectoplasmicSkinAsfAppliesToWarlock`); (2) Braçadeiras do Shield (4.000 PO: bônus permanente +4 escudo ou ativações diárias?); (3) Tooth of Dahlver-Nar (8.000 PO: qual dente específico justifica +2 CA anotado?); (4) Couro Soulfire +1 (25.160 PO exatos) e Crown of Flames (8.500 PO).",
    observedHintPt:
      "Total histórico de equipamentos = 114.660 PO (vs. WBL 110.000 PO no nv 13), exigindo autorização GM explícita.",
    blockingRosterRegistration: true,
  },
];

const CATEGORY_MAP: Record<
  BaltazarPendingConfirmation["category"],
  LegacyPendingArea
> = {
  progression: "class-order",
  invocations: "invocations",
  vestige: "vestige",
  "attributes-hp": "abilities",
  items: "equipment",
  "rules-ruling": "ruling",
  identity: "portrait",
};

export function buildBaltazarLegacyBlueprintInput(opts?: {
  allowIncompleteChoices?: boolean;
  abilityAuditNote?: string;
}): LegacyImportBlueprintInput {
  const allowIncompleteChoices = opts?.allowIncompleteChoices ?? true;
  return {
    sourceSystem: "dvinte-legacy",
    sourceRef: `characterview/${BALTAZAR_LEGACY_OBSERVED.sourceCharacterId}`,
    sourceLabelPt: "Ficha legada #27 — Baltazar Magiceye (Marcos Paz)",
    playerLabel: BALTAZAR_LEGACY_OBSERVED.playerName,
    abilityPolicy: "legacy-declared",
    abilityAuditNote:
      opts?.abilityAuditNote ??
      "Importação legada de Baltazar Magiceye (#27) — patrimônio histórico 114.660 PO, PV históricos 76 e atributos rolados preservados para revisão do Mestre Rogério e Marcos Paz.",
    historicalMaxHp: BALTAZAR_LEGACY_OBSERVED.historicalHp,
    hpDivergenceReason:
      "PV históricos 76 preservados de rolagens de dados de vida da mesa legada #27 (delta fixo aplicado sobre a média SRD).",
    gmApprovedWealthOverrideGp: 115_000,
    observedSnapshot: {
      bab: BALTAZAR_LEGACY_OBSERVED.historicalBab,
      ac: BALTAZAR_LEGACY_OBSERVED.historicalAc,
      hp: BALTAZAR_LEGACY_OBSERVED.historicalHp,
      xpRaw: BALTAZAR_LEGACY_OBSERVED.historicalXpText,
      fort: BALTAZAR_LEGACY_OBSERVED.historicalSaves.fort.total,
      ref: BALTAZAR_LEGACY_OBSERVED.historicalSaves.ref.total,
      will: BALTAZAR_LEGACY_OBSERVED.historicalSaves.will.total,
      wealthGp: BALTAZAR_LEGACY_OBSERVED.historicalInventoryTotalGp,
    },
    historicalBuffs: [
      {
        namePt: "Recitação",
        legacyNotationPt: "+2 ataque/CA/resistências anotado como item no legado",
        activeByDefault: false,
        notePt: "Buff temporário de grupo separado do inventário permanente.",
      },
      {
        namePt: "Círculo Mágico contra o Mal",
        legacyNotationPt: "+2 CA/resistências anotado como item no legado",
        activeByDefault: false,
        notePt: "Buff temporário de grupo separado do inventário permanente.",
      },
      {
        namePt: "Ira Justa dos Fiéis",
        legacyNotationPt: "+3 ataque/dano anotado como item no legado",
        activeByDefault: false,
        notePt: "Buff temporário de grupo separado do inventário permanente.",
      },
    ],
    legacyAnnotations: [
      BALTAZAR_LEGACY_OBSERVED.historicalClassFeatureSeparatedFromInventory,
    ],
    allowIncompleteChoices,
    pendingReviewItems: BALTAZAR_PENDING_CONFIRMATIONS.map((c) => ({
      id: c.id,
      area: CATEGORY_MAP[c.category],
      summary: `[${c.owner}] ${c.questionPt}`.slice(0, 395),
      candidateNotePt: c.observedHintPt.slice(0, 395),
      blockingPublish: c.blockingRosterRegistration,
    })),
  };
}

/**
 * Rascunho legado HONESTO (allowIncompleteChoices=true):
 * reflete somente os fatos observados em #27 + pré-requisitos mínimos marcados como pendentes,
 * bloqueado de publicação como ficha executável até confirmação de Marcos Paz e do Mestre.
 */
export function buildBaltazarLegacyDraftBlueprint(): CharacterBlueprint {
  return {
    mode: "custom",
    abilityMethod: "gm-legacy-import",
    pointBuyBudget: 32,
    name: BALTAZAR_LEGACY_OBSERVED.name,
    raceId: BALTAZAR_LEGACY_OBSERVED.raceId,
    classId: "warlock",
    level: 13,
    classes: [
      { classId: "warlock", level: 8 },
      { classId: "binder", level: 1 },
      { classId: "hellfire-warlock", level: 3 },
      { classId: "green-star-adept", level: 1 },
    ],
    alignment: "CB",
    baseScores: { ...BALTAZAR_LEGACY_OBSERVED.baseScoresObserved },
    levelScores: {},
    feats: ["combat-casting"],
    languages: ["Comum", "Infernal"],
    skillRanks: {
      intimidate: 6,
      "knowledge-planes": 12,
      spellcraft: 6,
      "knowledge-arcana": 8,
      "decipher-script": 2,
      "knowledge-architecture": 2,
      "knowledge-geography": 2,
      "knowledge-history": 2,
    },
    warlockInvocations: ["eldritch-glaive", "brimstone-blast"],
    binderState: {
      activePacts: [],
      candidateVestigeId: "naberius",
    },
    gmApprovedRituals: ["starmetal-infusion"],
    weaponId: "dagger",
    armorId: "leather-soulfire",
    shieldId: null,
    gear: {
      neck: "amulet-health-2",
      ring1: "ring-freedom-of-movement",
      eyes: "goggles-of-the-golden-sun",
      head: "crown-of-flames",
      arms: "bracers-of-shield-legacy",
      shoulders: "banner-of-the-storms-eye",
    },
    slotlessGear: ["skin-of-ectoplasmic-armor", "tooth-of-dahlver-nar"],
    bag: [],
    supplementRulings: {
      gsaAdvancesWarlockCasterLevel: true,
      hellfireGlaiveCostPolicy: "per-activation",
      ectoplasmicSkinAsfAppliesToWarlock: true,
    },
    profile: {
      gender: BALTAZAR_LEGACY_OBSERVED.profile.gender,
      age: BALTAZAR_LEGACY_OBSERVED.profile.age,
      heightCm: 210,
      weightKg: 95,
      eyes: BALTAZAR_LEGACY_OBSERVED.profile.eyes,
      hair: BALTAZAR_LEGACY_OBSERVED.profile.hair,
      skin: BALTAZAR_LEGACY_OBSERVED.profile.skin,
    },
    legacyImport: buildBaltazarLegacyBlueprintInput({ allowIncompleteChoices: true }),
  };
}

/**
 * Fixture SINTÉTICA / CANDIDATA de aceitação (exclusiva para preview/testes automatizados/Arena Sandbox).
 * Preenche explicitamente escolhas hipotéticas de invocações, talentos, perícias e pacto com Naberius
 * para exercitar toda a mecânica de combate ponta a ponta SEM jamais cadastrar ficha falsa em produção.
 */
export function buildBaltazarCandidateExecutableBlueprint(overrides?: {
  gsaAdvancesWarlockCasterLevel?: boolean;
  hellfireGlaiveCostPolicy?: "per-activation" | "per-attack";
  ectoplasmicSkinAsfAppliesToWarlock?: boolean;
  bindNaberius?: boolean;
}): CharacterBlueprint {
  const draft = buildBaltazarLegacyDraftBlueprint();
  return {
    ...draft,
    // Hipótese explícita: baseScores (14/17/13/10/10/16) de forma que GSA nv1 (+1 FOR, -1 DES)
    // resulta exatamente em 15/16/13/10/10/16 (e com Amuleto +2 CON + Crown +2 CAR -> 15/16/15/10/10/18).
    baseScores: { str: 14, dex: 17, con: 13, int: 10, wis: 10, cha: 16 },
    levelScores: {},
    feats: [
      "combat-casting",
      "point-blank-shot",
      "precise-shot",
      "weapon-finesse",
      "toughness",
      "improved-initiative",
    ],
    warlockInvocations: [
      // 7 invocações válidas para Bruxo efetivo 11 (até grau Superior)
      "eldritch-glaive",
      "eldritch-spear",
      "see-the-unseen",
      "brimstone-blast",
      "hellrime-blast",
      "fell-flight",
      "vitriolic-blast",
    ],
    binderState: {
      activePacts:
        overrides?.bindNaberius === false
          ? []
          : [
              {
                vestigeId: "naberius",
                pactQuality: "good",
                bindingCheckRoll: 14,
                bindingCheckTotal: 19,
                bindingDc: 15,
                effectiveBinderLevel: 1,
                signShown: true,
                influenceActive: false,
              },
            ],
      candidateVestigeId: "naberius",
    },
    supplementRulings: {
      gsaAdvancesWarlockCasterLevel: overrides?.gsaAdvancesWarlockCasterLevel ?? true,
      hellfireGlaiveCostPolicy: overrides?.hellfireGlaiveCostPolicy ?? "per-activation",
      ectoplasmicSkinAsfAppliesToWarlock: overrides?.ectoplasmicSkinAsfAppliesToWarlock ?? false,
    },
    legacyImport: buildBaltazarLegacyBlueprintInput({
      allowIncompleteChoices: false,
      abilityAuditNote:
        "FIXTURE CANDIDATA SINTÉTICA PARA TESTE/HOMOLOGAÇÃO — NÃO CADASTRAR EM PRODUÇÃO ANTES DA CONFIRMAÇÃO DE MARCOS PAZ.",
    }),
  };
}

export function formatBaltazarGmReportPt(): string {
  const blocking = BALTAZAR_PENDING_CONFIRMATIONS.filter((c) => c.blockingRosterRegistration);
  const rulings = BALTAZAR_PENDING_CONFIRMATIONS.filter((c) => !c.blockingRosterRegistration);
  return [
    `# Relatório de Migração Legada — ${BALTAZAR_LEGACY_OBSERVED.name} (#${BALTAZAR_LEGACY_OBSERVED.sourceCharacterId})`,
    `Jogador: ${BALTAZAR_LEGACY_OBSERVED.playerName} · Campanha alvo: ${BALTAZAR_LEGACY_OBSERVED.campaignTarget}`,
    "",
    "## Divergências Matemáticas Detectadas",
    `- BBA: legado informa +${BALTAZAR_LEGACY_OBSERVED.historicalBab}; progressão D&D 3.5 oficial (8/1/3/1) = +${BALTAZAR_LEGACY_OBSERVED.rulesBab} (iterativos +8/+3).`,
    "- Resistências base: Fort 5 / Ref 3 / Von 13 conferem 100% com Bruxo 8 / Pactuante 1 / Hellfire 3 / Adepto 1.",
    "- Bruxo efetivo 11 (6d6 normal / 12d6 Fogo Infernal; 7 invocações até Superior), mas passivos de Bruxo real = nível 8 (RD 2/ferro frio, Resiliência Infernal 1/dia; SEM RD 3 nem Resistência a Energia 5 do Bruxo 10/11).",
    "- Adepto da Estrela Verde nv 1 concede RD 1/adamantina SEPARADA de RD 2/ferro frio (não somam para RD 3) e +1 armadura natural (explica 'Armadura natural Baltazar +1').",
    `- Patrimônio histórico: ${BALTAZAR_LEGACY_OBSERVED.historicalInventoryTotalGp.toLocaleString("pt-BR")} PO (vs. WBL padrão nv 13 = ${BALTAZAR_LEGACY_OBSERVED.level13StandardWblGp.toLocaleString("pt-BR")} PO) — requer override GM explícito.`,
    "- Buffs históricos de grupo separados do inventário permanente: Recitação, Círculo Mágico contra o Mal e Ira Justa dos Fiéis.",
    "",
    "## Pendências Bloqueantes antes de Cadastrar no Elenco",
    ...blocking.map((item, idx) => `${idx + 1}. [${item.owner}] ${item.questionPt}`),
    "",
    "## Arbitragens de Regras / Erratas Recomendadas",
    ...rulings.map((item, idx) => `${idx + 1}. [${item.owner}] ${item.questionPt}`),
  ].join("\n");
}
