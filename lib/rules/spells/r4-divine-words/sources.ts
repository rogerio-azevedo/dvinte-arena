import type {
  DivineWordEffectDefinition,
  DivineWordEffectKind,
  DivineWordSpellId,
  DivineWordSpellSpec,
} from "./types";

/**
 * Fontes primárias verificadas localmente (sem dedução pela prosa importada):
 * 1. Revised System Reference Document v3.5 (OGL 1.0a), commit pinado do repositório:
 *    `c7f30a0ce11a579f75456746f278a4c75f67b4c1` (`lib/data/compendium/generated/spells.json` e `classes.json`).
 * 2. Player's Handbook 3.5 local (`D&D Livro do Jogador 3.5.pdf`, Devir) para tabelas DV completas
 *    (omitidas na descrição importada do compêndio) e auditoria de discrepâncias de impressão/tradução.
 * 3. Monster Manual 3.5 local (`dd-3e-livro-dos-monstros-3-5-v-scanner-devir-biblioteca-elfica.pdf`)
 *    para traços de tipos/subtipos (`Constructo`, `Dragão`, `Elemental`, `Limo`, `Morto-Vivo`, `Planta`,
 *    `Inseto`/Vermin, `Enxame`, `Planar`/Extraplanar, `Nativo`, `Bem`, `Caótico`, `Leal`, `Mal`).
 */
export const SRD_PRIMARY_COLLECTION = "Revised System Reference Document v3.5" as const;
export const SRD_PINNED_COMMIT = "c7f30a0ce11a579f75456746f278a4c75f67b4c1" as const;

export const DIVINE_WORD_EFFECT_DEFINITIONS: Readonly<
  Record<DivineWordEffectKind, DivineWordEffectDefinition>
> = Object.freeze({
  deafened: Object.freeze({
    kind: "deafened",
    labelPt: "Surdo (Deafened)",
    duration: Object.freeze({
      kind: "rolled",
      unit: "rounds",
      dice: "1d4",
      minValue: 1,
      maxValue: 4,
    }),
    mindAffecting: false,
    enchantmentSubEffect: false,
    srdTextSummaryEn: "The creature is deafened for 1d4 rounds.",
  }),
  slowed: Object.freeze({
    kind: "slowed",
    labelPt: "Lento (Slowed)",
    duration: Object.freeze({
      kind: "rolled",
      unit: "rounds",
      dice: "2d4",
      minValue: 2,
      maxValue: 8,
    }),
    mindAffecting: false,
    enchantmentSubEffect: false,
    countersAndDispelsHasteNote: true,
    srdTextSummaryEn: "The creature is slowed, as by the slow spell, for 2d4 rounds.",
  }),
  blinded: Object.freeze({
    kind: "blinded",
    labelPt: "Cego (Blinded)",
    duration: Object.freeze({
      kind: "rolled",
      unit: "rounds",
      dice: "2d4",
      minValue: 2,
      maxValue: 8,
    }),
    mindAffecting: false,
    enchantmentSubEffect: false,
    srdTextSummaryEn:
      "The creature is blinded for 2d4 rounds. (Errata Devir PHB PT-BR p. 231 imprimiu 1d4; prevalece SRD 3.5 2d4 rodadas.)",
  }),
  dazed: Object.freeze({
    kind: "dazed",
    labelPt: "Pasmo (Dazed)",
    duration: Object.freeze({
      kind: "fixed",
      unit: "rounds",
      fixedValue: 1,
      minValue: 1,
      maxValue: 1,
    }),
    mindAffecting: false,
    enchantmentSubEffect: false,
    srdTextSummaryEn:
      "The creature can take no actions for 1 round, though it defends itself normally.",
  }),
  weakened: Object.freeze({
    kind: "weakened",
    labelPt: "Enfraquecido (Weakened)",
    duration: Object.freeze({
      kind: "rolled",
      unit: "rounds",
      dice: "2d4",
      minValue: 2,
      maxValue: 8,
    }),
    magnitudeDice: "2d6",
    magnitudeMin: 2,
    magnitudeMax: 12,
    mindAffecting: false,
    enchantmentSubEffect: false,
    srdTextSummaryEn:
      "The creature's Strength score decreases by 2d6 points for 2d4 rounds.",
  }),
  stunned: Object.freeze({
    kind: "stunned",
    labelPt: "Atordoado (Stunned)",
    duration: Object.freeze({
      kind: "fixed",
      unit: "rounds",
      fixedValue: 1,
      minValue: 1,
      maxValue: 1,
    }),
    mindAffecting: false,
    enchantmentSubEffect: false,
    srdTextSummaryEn: "The creature is stunned for 1 round.",
  }),
  paralyzed: Object.freeze({
    kind: "paralyzed",
    labelPt: "Paralisado e Indefeso (Paralyzed & Helpless)",
    duration: Object.freeze({
      kind: "rolled",
      unit: "minutes",
      dice: "1d10",
      minValue: 1,
      maxValue: 10,
    }),
    appliesHelpless: true,
    mindAffecting: false,
    enchantmentSubEffect: false,
    srdTextSummaryEn: "The creature is paralyzed and helpless for 1d10 minutes.",
  }),
  confused: Object.freeze({
    kind: "confused",
    labelPt: "Confuso (Confused — Encantamento / Ação Mental)",
    duration: Object.freeze({
      kind: "rolled",
      unit: "minutes",
      dice: "1d10",
      minValue: 1,
      maxValue: 10,
    }),
    mindAffecting: true,
    enchantmentSubEffect: true,
    requiresPerRoundConfusionTable: true,
    srdTextSummaryEn:
      "The creature is confused, as by the confusion spell, for 1d10 minutes. This is a mind-affecting enchantment effect.",
  }),
  killed: Object.freeze({
    kind: "killed",
    labelPt: "Morto / Destruído (Killed)",
    duration: Object.freeze({
      kind: "instantaneous",
      unit: "instantaneous",
    }),
    mindAffecting: false,
    enchantmentSubEffect: false,
    srdTextSummaryEn:
      "Living creatures die. Undead creatures are destroyed. (No [Death] descriptor on spell.)",
  }),
});

const SHARED_BANISHMENT_SAVE = Object.freeze({
  save: "will" as const,
  penalty: -4 as const,
  negatesOnlyBanishment: true as const,
  returnLockoutHours: 24 as const,
  returnLockoutMinutes: 1440 as const,
  returnLockoutRounds: 14400 as const,
  returnLockoutSeconds: 86400 as const,
});

const SHARED_COMPONENTS = Object.freeze({
  verbal: true as const,
  somatic: false as const,
  material: false as const,
  focus: false as const,
  divineFocus: false as const,
  xpCost: false as const,
});

export const DIVINE_WORD_SPECS: Readonly<Record<DivineWordSpellId, DivineWordSpellSpec>> =
  Object.freeze({
    dictum: Object.freeze({
      id: "dictum",
      nameEn: "Dictum",
      namePtPhb: "Ditado",
      school: "evocation",
      descriptors: Object.freeze(["lawful", "sonic"] as const),
      alignmentDescriptor: "lawful",
      opposedAlignmentPole: "chaotic",
      hasDeathDescriptor: false,
      levelsByList: Object.freeze({
        cleric: 7,
        "domain:law": 7,
        "domain:inquisition": 7,
      }),
      catalogOnlySupplementDomains: Object.freeze(["domain:inquisition"] as const),
      components: SHARED_COMPONENTS,
      castingTime: "1-standard-action",
      rangeFeet: 40,
      areaShape: "spread",
      areaRadiusFeet: 40,
      areaCenteredOnCaster: true,
      duration: "instantaneous",
      mainEffectsSavingThrow: "none",
      banishmentSavingThrow: SHARED_BANISHMENT_SAVE,
      spellResistanceApplies: true,
      requiresHearingForMainEffects: false,
      banishmentIndependentOfHearing: true,
      hearingRuleNotePt:
        "SRD 3.5 (spells-d-e.md#dictum) e PHB 3.5 (Ditado, p. 201 PDF / 197 livro) NÃO exigem que o alvo ouça o dictum para os efeitos principais de DV ('Any nonlawful creature within the area of a dictum spell...'). Surdez simples não protege; somente Silêncio (barreira contra [Sônico]) ou imunidade sônica bloqueia o pacote principal. Banimento é explicitamente independente de audição.",
      tiers: Object.freeze([
        Object.freeze({
          band: "eq-cl-band",
          hdThresholdOffsetFromCl: 0,
          addedEffect: "deafened",
          cumulativeEffects: Object.freeze(["deafened"] as const),
        }),
        Object.freeze({
          band: "lte-cl-minus-1",
          hdThresholdOffsetFromCl: -1,
          addedEffect: "slowed",
          cumulativeEffects: Object.freeze(["slowed", "deafened"] as const),
        }),
        Object.freeze({
          band: "lte-cl-minus-5",
          hdThresholdOffsetFromCl: -5,
          addedEffect: "paralyzed",
          cumulativeEffects: Object.freeze(["paralyzed", "slowed", "deafened"] as const),
        }),
        Object.freeze({
          band: "lte-cl-minus-10",
          hdThresholdOffsetFromCl: -10,
          addedEffect: "killed",
          cumulativeEffects: Object.freeze(["killed", "paralyzed", "slowed", "deafened"] as const),
        }),
      ] as const),
      sources: Object.freeze({
        srdCollection: SRD_PRIMARY_COLLECTION,
        srdCommit: SRD_PINNED_COMMIT,
        srdFile: "spells/spells-d-e.md",
        srdAnchor: "dictum",
        srdLicense: "OGL-1.0a",
        phbPtBrName: "Ditado",
        phbPtBrPdfPages: "201",
        phbPtBrBookPages: "197",
        discrepanciesPt: Object.freeze([
          "PHB PT-BR (Devir, PDF p. 201) imprimiu Área como 'dispersão de 9 m de raio' mantendo Alcance 12 m; Revised SRD 3.5 (c7f30a0c) e errata PHB 3.5 unificam Alcance 40 pés (12 m) e Área 40-ft.-radius spread.",
          "spells.json do compêndio importa `savingThrow: none` e omite a tabela de faixas de DV; o texto SRD/PHB inclui Vontade (-4) apenas para o banimento extraplanar e tabela completa de 4 faixas.",
          "`domain:inquisition` (7º círculo) consta no catálogo do repositório (suplemento Complete Divine), ausente na tabela core do PHB 3.5 (Clérigo 7, Ordem 7); sua posse exige validação explícita do host.",
        ]),
      }),
    }),

    "holy-word": Object.freeze({
      id: "holy-word",
      nameEn: "Holy Word",
      namePtPhb: "Palavra Sagrada",
      school: "evocation",
      descriptors: Object.freeze(["good", "sonic"] as const),
      alignmentDescriptor: "good",
      opposedAlignmentPole: "evil",
      hasDeathDescriptor: false,
      levelsByList: Object.freeze({
        cleric: 7,
        "domain:good": 7,
      }),
      catalogOnlySupplementDomains: Object.freeze([] as const),
      components: SHARED_COMPONENTS,
      castingTime: "1-standard-action",
      rangeFeet: 40,
      areaShape: "spread",
      areaRadiusFeet: 40,
      areaCenteredOnCaster: true,
      duration: "instantaneous",
      mainEffectsSavingThrow: "none",
      banishmentSavingThrow: SHARED_BANISHMENT_SAVE,
      spellResistanceApplies: true,
      requiresHearingForMainEffects: true,
      banishmentIndependentOfHearing: true,
      hearingRuleNotePt:
        "SRD 3.5 (spells-h-l.md#holy-word) e PHB 3.5 (Palavra Sagrada, p. 230–231 PDF / 226–227 livro) EXIGEM audição para os efeitos principais ('Any nongood creature within the area that hears the holy word...'). Criatura surda ou incapaz de ouvir fica imune ao pacote principal de DV, mas o banimento extraplanar permanece aplicável independentemente de audição.",
      tiers: Object.freeze([
        Object.freeze({
          band: "eq-cl-band",
          hdThresholdOffsetFromCl: 0,
          addedEffect: "deafened",
          cumulativeEffects: Object.freeze(["deafened"] as const),
        }),
        Object.freeze({
          band: "lte-cl-minus-1",
          hdThresholdOffsetFromCl: -1,
          addedEffect: "blinded",
          cumulativeEffects: Object.freeze(["blinded", "deafened"] as const),
        }),
        Object.freeze({
          band: "lte-cl-minus-5",
          hdThresholdOffsetFromCl: -5,
          addedEffect: "paralyzed",
          cumulativeEffects: Object.freeze(["paralyzed", "blinded", "deafened"] as const),
        }),
        Object.freeze({
          band: "lte-cl-minus-10",
          hdThresholdOffsetFromCl: -10,
          addedEffect: "killed",
          cumulativeEffects: Object.freeze(["killed", "paralyzed", "blinded", "deafened"] as const),
        }),
      ] as const),
      sources: Object.freeze({
        srdCollection: SRD_PRIMARY_COLLECTION,
        srdCommit: SRD_PINNED_COMMIT,
        srdFile: "spells/spells-h-l.md",
        srdAnchor: "holy-word",
        srdLicense: "OGL-1.0a",
        phbPtBrName: "Palavra Sagrada",
        phbPtBrPdfPages: "230–231",
        phbPtBrBookPages: "226–227",
        discrepanciesPt: Object.freeze([
          "PHB PT-BR (Devir, PDF p. 231) contém dois erros de tradução/revisão: imprimiu Cegueira como '1d4 rodadas' (Revised SRD 3.5 c7f30a0c: '2d4 rounds') e 'mais PV que o nível de conjurador' (Revised SRD 3.5: 'Creatures whose HD exceed your caster level'). Prevalece SRD 3.5 (2d4 rodadas e DV).",
          "spells.json do compêndio importa `savingThrow: none` e omite a tabela de faixas de DV.",
        ]),
      }),
    }),

    blasphemy: Object.freeze({
      id: "blasphemy",
      nameEn: "Blasphemy",
      namePtPhb: "Blasfêmia",
      school: "evocation",
      descriptors: Object.freeze(["evil", "sonic"] as const),
      alignmentDescriptor: "evil",
      opposedAlignmentPole: "good",
      hasDeathDescriptor: false,
      levelsByList: Object.freeze({
        cleric: 7,
        "domain:evil": 7,
      }),
      catalogOnlySupplementDomains: Object.freeze([] as const),
      components: SHARED_COMPONENTS,
      castingTime: "1-standard-action",
      rangeFeet: 40,
      areaShape: "spread",
      areaRadiusFeet: 40,
      areaCenteredOnCaster: true,
      duration: "instantaneous",
      mainEffectsSavingThrow: "none",
      banishmentSavingThrow: SHARED_BANISHMENT_SAVE,
      spellResistanceApplies: true,
      requiresHearingForMainEffects: false,
      banishmentIndependentOfHearing: true,
      hearingRuleNotePt:
        "SRD 3.5 (spells-a-b.md#blasphemy) e PHB 3.5 (Blasfêmia, p. 181–182 PDF / 177–178 livro) NÃO exigem que o alvo ouça a blasfêmia para os efeitos principais de DV ('Any nonevil creature within the area of a blasphemy spell...'). Surdez simples não protege; somente Silêncio (barreira contra [Sônico]) ou imunidade sônica bloqueia o pacote principal. Banimento é explicitamente independente de audição.",
      tiers: Object.freeze([
        Object.freeze({
          band: "eq-cl-band",
          hdThresholdOffsetFromCl: 0,
          addedEffect: "dazed",
          cumulativeEffects: Object.freeze(["dazed"] as const),
        }),
        Object.freeze({
          band: "lte-cl-minus-1",
          hdThresholdOffsetFromCl: -1,
          addedEffect: "weakened",
          cumulativeEffects: Object.freeze(["weakened", "dazed"] as const),
        }),
        Object.freeze({
          band: "lte-cl-minus-5",
          hdThresholdOffsetFromCl: -5,
          addedEffect: "paralyzed",
          cumulativeEffects: Object.freeze(["paralyzed", "weakened", "dazed"] as const),
        }),
        Object.freeze({
          band: "lte-cl-minus-10",
          hdThresholdOffsetFromCl: -10,
          addedEffect: "killed",
          cumulativeEffects: Object.freeze(["killed", "paralyzed", "weakened", "dazed"] as const),
        }),
      ] as const),
      sources: Object.freeze({
        srdCollection: SRD_PRIMARY_COLLECTION,
        srdCommit: SRD_PINNED_COMMIT,
        srdFile: "spells/spells-a-b.md",
        srdAnchor: "blasphemy",
        srdLicense: "OGL-1.0a",
        phbPtBrName: "Blasfêmia",
        phbPtBrPdfPages: "181–182",
        phbPtBrBookPages: "177–178",
        discrepanciesPt: Object.freeze([
          "PHB PT-BR (Devir, PDF p. 182) imprimiu Alcance como '9 m' mantendo Área 'dispersão de 12 m de raio'; Revised SRD 3.5 (c7f30a0c) e errata PHB 3.5 unificam Alcance 40 pés (12 m) e Área 40-ft.-radius spread.",
          "spells.json do compêndio importa `savingThrow: none` e omite a tabela de faixas de DV.",
          "SRD/PHB descreve Weakened como redução de 2d6 pontos no valor de Força por 2d4 rodadas sem classificar explicitamente como penalidade vs dano de habilidade física nem fixar mínimo 1; alvos Morto-Vivo/Constructo com Força e piso de Força 0 são sinalizados para adjudicação.",
        ]),
      }),
    }),

    "word-of-chaos": Object.freeze({
      id: "word-of-chaos",
      nameEn: "Word of Chaos",
      namePtPhb: "Palavra do Caos",
      school: "evocation",
      descriptors: Object.freeze(["chaotic", "sonic"] as const),
      alignmentDescriptor: "chaotic",
      opposedAlignmentPole: "lawful",
      hasDeathDescriptor: false,
      levelsByList: Object.freeze({
        cleric: 7,
        "domain:chaos": 7,
      }),
      catalogOnlySupplementDomains: Object.freeze([] as const),
      components: SHARED_COMPONENTS,
      castingTime: "1-standard-action",
      rangeFeet: 40,
      areaShape: "spread",
      areaRadiusFeet: 40,
      areaCenteredOnCaster: true,
      duration: "instantaneous",
      mainEffectsSavingThrow: "none",
      banishmentSavingThrow: SHARED_BANISHMENT_SAVE,
      spellResistanceApplies: true,
      requiresHearingForMainEffects: true,
      banishmentIndependentOfHearing: true,
      hearingRuleNotePt:
        "SRD 3.5 (spells-t-z.md#word-of-chaos) e PHB 3.5 (Palavra do Caos, p. 230 PDF / 226 livro) EXIGEM audição para os efeitos principais ('Any nonchaotic creature within the area who hears the word of chaos...'). Criatura surda ou incapaz de ouvir fica imune ao pacote principal de DV, mas o banimento extraplanar permanece aplicável independentemente de audição.",
      tiers: Object.freeze([
        Object.freeze({
          band: "eq-cl-band",
          hdThresholdOffsetFromCl: 0,
          addedEffect: "deafened",
          cumulativeEffects: Object.freeze(["deafened"] as const),
        }),
        Object.freeze({
          band: "lte-cl-minus-1",
          hdThresholdOffsetFromCl: -1,
          addedEffect: "stunned",
          cumulativeEffects: Object.freeze(["stunned", "deafened"] as const),
        }),
        Object.freeze({
          band: "lte-cl-minus-5",
          hdThresholdOffsetFromCl: -5,
          addedEffect: "confused",
          cumulativeEffects: Object.freeze(["confused", "stunned", "deafened"] as const),
        }),
        Object.freeze({
          band: "lte-cl-minus-10",
          hdThresholdOffsetFromCl: -10,
          addedEffect: "killed",
          cumulativeEffects: Object.freeze(["killed", "confused", "stunned", "deafened"] as const),
        }),
      ] as const),
      sources: Object.freeze({
        srdCollection: SRD_PRIMARY_COLLECTION,
        srdCommit: SRD_PINNED_COMMIT,
        srdFile: "spells/spells-t-z.md",
        srdAnchor: "word-of-chaos",
        srdLicense: "OGL-1.0a",
        phbPtBrName: "Palavra do Caos",
        phbPtBrPdfPages: "230",
        phbPtBrBookPages: "226",
        discrepanciesPt: Object.freeze([
          "spells.json do compêndio omitiu `targeting.radiusFeet` devido ao espaço tipográfico '40-ft.- radius spread' no markdown SRD; tanto o texto SRD quanto o PHB PT-BR (PDF p. 230) confirmam raio de 40 pés (12 m).",
          "spells.json do compêndio importa `savingThrow: none` e omite a tabela de faixas de DV.",
        ]),
      }),
    }),
  });

export function getDivineWordSpec(spellId: DivineWordSpellId): DivineWordSpellSpec {
  return DIVINE_WORD_SPECS[spellId];
}
