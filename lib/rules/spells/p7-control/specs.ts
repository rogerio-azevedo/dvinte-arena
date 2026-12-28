import type { SpellDef, SpellList } from "../catalog";
import {
  P7_BLOCKED_SPECIAL_IDS,
  P7_CONTROL_SPELL_IDS,
  P7_SRD_PINNED_COMMIT,
  type P7BlockedSpecialSpellId,
  type P7BlockedSpellSpec,
  type P7ControlSpellId,
  type P7ControlSpellSpec,
} from "./types";

/**
 * Especificações SRD 3.5 verificadas campo a campo contra `lib/data/compendium/generated/spells.json`
 * (commit `c7f30a0ce11a579f75456746f278a4c75f67b4c1`, OGL 1.0a) e auditadas contra
 * `origin/main` (`b7802819`) e `qa/p6-integracao-2712` (`ad539f3c`) com zero duplicação.
 */
export const P7_CONTROL_SPECS: Readonly<Record<P7ControlSpellId, P7ControlSpellSpec>> = {
  "deep-slumber": {
    id: "deep-slumber",
    namePt: "Sono Profundo",
    nameEn: "Deep Slumber",
    aliases: ["deep slumber", "sono profundo"],
    family: "sleep-hd-burst",
    school: "enchantment",
    subschool: "compulsion",
    descriptors: ["mind-affecting"],
    isNegativeEnergy: false,
    requiresPcConsentForPvpControl: true,
    levelsByList: { assassin: 3, bard: 3, sorcerer: 3, wizard: 3 },
    castingTimePt: "1 rodada completa",
    castingTimeRounds: 1,
    completesNextTurn: true,
    components: { verbal: true, somatic: true, material: true },
    rangeSpec: { kind: "close", baseFeet: 25, perLevelFeet: 5, stepLevels: 2 },
    rangeTextPt: "Curto (7,5 m + 1,5 m/2 níveis)",
    targeting: {
      mode: "hd-burst",
      burstRadiusFeet: 10,
      hdBudget: 10,
      affectsAlliesInArea: true,
      livingOnly: true,
    },
    attack: { kind: "none", canCrit: false },
    save: {
      kind: "will-negates",
      saveType: "will",
      effect: "negates",
      textPt: "Vontade anula",
    },
    spellResistance: true,
    duration: {
      kind: "minutes-per-cl",
      roundsPerCl: 10,
      dismissible: false,
      dispellable: true,
      activeEffectDurationKind: "minutes",
      textPt: "1 min/NC",
    },
    metamagic: {
      extendEligible: true,
      persistentEligible: false,
      persistentBlockReasonPt:
        "Magia Persistente não se aplica a Sono Profundo (alcance Curto / explosão de área, não pessoal ou fixo).",
      dmmEligibleLists: [],
    },
    honestLimitationsPt: [
      "Requer `hitDiceCount` confiável para alocação SRD de 10 DV (nunca estima DV por PV ou ND).",
      "Despertar por ação padrão usa o fluxo de `wake-ally` / `awakenMagicalSleep` ampliado para `spell:deep-slumber` na integração serial.",
    ],
    srdSource: {
      collection: "Revised System Reference Document v3.5",
      file: "spells/spells-d-e.md",
      anchor: "deep-slumber",
      commit: P7_SRD_PINNED_COMMIT,
    },
    honestSupport: "reference",
  },

  "hold-animal": {
    id: "hold-animal",
    namePt: "Imobilizar Animal",
    nameEn: "Hold Animal",
    aliases: ["hold animal", "imobilizar animal"],
    family: "hold-animal",
    school: "enchantment",
    subschool: "compulsion",
    descriptors: ["mind-affecting"],
    isNegativeEnergy: false,
    requiresPcConsentForPvpControl: true,
    levelsByList: { "domain:animal": 2, druid: 2, ranger: 2 },
    castingTimePt: "1 ação padrão",
    castingTimeRounds: 0,
    completesNextTurn: false,
    components: { verbal: true, somatic: true, material: false },
    rangeSpec: { kind: "medium", baseFeet: 100, perLevelFeet: 10, stepLevels: 1 },
    rangeTextPt: "Médio (30 m + 3 m/nível)",
    targeting: {
      mode: "single-creature",
      requiredCreatureType: "animal",
      livingOnly: true,
    },
    attack: { kind: "none", canCrit: false },
    save: {
      kind: "will-negates",
      saveType: "will",
      effect: "negates",
      repeatedSaveEachTurn: true,
      textPt: "Vontade anula (novo TR rodada completa a cada turno)",
    },
    spellResistance: true,
    duration: {
      kind: "rounds-per-cl",
      roundsPerCl: 1,
      dismissible: true,
      dispellable: true,
      activeEffectDurationKind: "rounds",
      textPt: "1 rodada/NC (D)",
    },
    metamagic: {
      extendEligible: true,
      persistentEligible: false,
      persistentBlockReasonPt:
        "Magia Persistente não se aplica a Imobilizar Animal (alcance Médio em alvo único).",
      dmmEligibleLists: ["druid", "ranger", "domain:animal"],
    },
    honestLimitationsPt: [
      "Druida humanoide em Forma Selvagem conserva tipo `humanoid` no SRD 3.5 (Forma Alternativa) e é rejeitado corretamente.",
      "Dispensa voluntária `(D)` pelo conjurador depende de ação dedicada na integração serial.",
    ],
    srdSource: {
      collection: "Revised System Reference Document v3.5",
      file: "spells/spells-h-l.md",
      anchor: "hold-animal",
      commit: P7_SRD_PINNED_COMMIT,
    },
    honestSupport: "reference",
  },

  "hideous-laughter": {
    id: "hideous-laughter",
    namePt: "Gargalhada Histérica",
    nameEn: "Hideous Laughter",
    aliases: ["hideous laughter", "tasha's hideous laughter", "gargalhada histérica", "riso histérico"],
    family: "hideous-laughter",
    school: "enchantment",
    subschool: "compulsion",
    descriptors: ["mind-affecting"],
    isNegativeEnergy: false,
    requiresPcConsentForPvpControl: true,
    levelsByList: { bard: 1, sorcerer: 2, wizard: 2 },
    castingTimePt: "1 ação padrão",
    castingTimeRounds: 0,
    completesNextTurn: false,
    components: { verbal: true, somatic: true, material: true },
    rangeSpec: { kind: "close", baseFeet: 25, perLevelFeet: 5, stepLevels: 2 },
    rangeTextPt: "Curto (7,5 m + 1,5 m/2 níveis)",
    targeting: {
      mode: "single-creature",
      minIntelligenceScore: 3,
    },
    attack: { kind: "none", canCrit: false },
    save: {
      kind: "will-negates",
      saveType: "will",
      effect: "negates",
      differentTypeBonus: 4,
      textPt: "Vontade anula (+4 se tipo de criatura diferir do conjurador)",
    },
    spellResistance: true,
    duration: {
      kind: "rounds-per-cl",
      roundsPerCl: 1,
      dismissible: false,
      dispellable: true,
      activeEffectDurationKind: "rounds",
      textPt: "1 rodada/NC",
    },
    metamagic: {
      extendEligible: true,
      persistentEligible: false,
      persistentBlockReasonPt:
        "Magia Persistente não se aplica a Gargalhada Histérica (alcance Curto em alvo único).",
      dmmEligibleLists: [],
    },
    honestLimitationsPt: [
      "Alvo cai `prone` e perde ações enquanto ri, mas NÃO fica `helpless` (nem usa `dazed`, evitando interação indevida com imunidade a atordoamento/pasmo).",
      "Integração serial deve checar `effectSpecId === 'spell:hideous-laughter'` em `canAct()` preservando `isHelpless() === false`.",
    ],
    srdSource: {
      collection: "Revised System Reference Document v3.5",
      file: "spells/spells-h-l.md",
      anchor: "hideous-laughter",
      commit: P7_SRD_PINNED_COMMIT,
    },
    honestSupport: "reference",
  },

  "halt-undead": {
    id: "halt-undead",
    namePt: "Imobilizar Mortos-Vivos",
    nameEn: "Halt Undead",
    aliases: ["halt undead", "imobilizar mortos-vivos", "deter mortos-vivos"],
    family: "halt-undead",
    school: "necromancy",
    descriptors: [],
    isNegativeEnergy: false,
    requiresPcConsentForPvpControl: false,
    levelsByList: { sorcerer: 3, wizard: 3 },
    castingTimePt: "1 ação padrão",
    castingTimeRounds: 0,
    completesNextTurn: false,
    components: { verbal: true, somatic: true, material: true },
    rangeSpec: { kind: "medium", baseFeet: 100, perLevelFeet: 10, stepLevels: 1 },
    rangeTextPt: "Médio (30 m + 3 m/nível)",
    targeting: {
      mode: "multi-creature",
      fixedMaxTargets: 3,
      maxPairwiseSpreadFeet: 30,
      requiredCreatureType: "undead",
    },
    attack: { kind: "none", canCrit: false },
    save: {
      kind: "will-negates",
      saveType: "will",
      effect: "negates",
      mindlessUndeadNoSave: true,
      textPt: "Vontade anula (mortos-vivos sem mente não fazem TR)",
    },
    spellResistance: true,
    duration: {
      kind: "rounds-per-cl",
      roundsPerCl: 1,
      dismissible: false,
      dispellable: true,
      activeEffectDurationKind: "rounds",
      textPt: "1 rodada/NC",
    },
    metamagic: {
      extendEligible: true,
      persistentEligible: false,
      persistentBlockReasonPt:
        "Magia Persistente não se aplica a Imobilizar Mortos-Vivos (alcance Médio multi-alvo).",
      dmmEligibleLists: [],
    },
    honestLimitationsPt: [
      "Diferente de Imobilizar Pessoa, não concede TR repetido a cada rodada, mas quebra imediatamente se o morto-vivo imobilizado for atacado ou sofrer dano.",
      "Política padrão de quebra libera o morto-vivo atacado/ferido (helper puro também suporta modo estrito de quebra do conjunto inteiro se o Mestre optar pela leitura plural literal).",
    ],
    srdSource: {
      collection: "Revised System Reference Document v3.5",
      file: "spells/spells-h-l.md",
      anchor: "halt-undead",
      commit: P7_SRD_PINNED_COMMIT,
    },
    honestSupport: "reference",
  },

  scare: {
    id: "scare",
    namePt: "Assustar",
    nameEn: "Scare",
    aliases: ["scare", "assustar"],
    family: "fear-multi-target",
    school: "necromancy",
    descriptors: ["fear", "mind-affecting"],
    isNegativeEnergy: false,
    requiresPcConsentForPvpControl: true,
    levelsByList: { bard: 2, sorcerer: 2, wizard: 2 },
    castingTimePt: "1 ação padrão",
    castingTimeRounds: 0,
    completesNextTurn: false,
    components: { verbal: true, somatic: true, material: true },
    rangeSpec: { kind: "medium", baseFeet: 100, perLevelFeet: 10, stepLevels: 1 },
    rangeTextPt: "Médio (30 m + 3 m/nível)",
    targeting: {
      mode: "multi-creature",
      targetsPerClDivisor: 3,
      minCasterLevelForOneTarget: 3,
      maxPairwiseSpreadFeet: 30,
      livingOnly: true,
      maxAffectedHdExclusive: 6,
    },
    attack: { kind: "none", canCrit: false },
    save: {
      kind: "will-partial",
      saveType: "will",
      effect: "partial",
      textPt: "Vontade parcial (falha: assustado 1 rod/NC; sucesso: abalado 1 rod)",
    },
    spellResistance: true,
    duration: {
      kind: "rounds-per-cl",
      roundsPerCl: 1,
      dismissible: false,
      dispellable: true,
      activeEffectDurationKind: "rounds",
      textPt: "1 rodada/NC ou 1 rodada (ver Causar Medo)",
    },
    metamagic: {
      extendEligible: true,
      persistentEligible: false,
      persistentBlockReasonPt:
        "Magia Persistente não se aplica a Assustar (alcance Médio multi-alvo).",
      dmmEligibleLists: [],
    },
    honestLimitationsPt: [
      "Fuga de PC assustado/apavorado não sequestra `ownerId` nem executa pathfinding automático sobre PC real; aplica condição e exibe diretriz de fuga ao jogador/Mestre.",
      "Requer `hitDiceCount` confiável para verificar limiar `< 6 DV` (nunca infere DV de PV/ND).",
    ],
    srdSource: {
      collection: "Revised System Reference Document v3.5",
      file: "spells/spells-s.md",
      anchor: "scare",
      commit: P7_SRD_PINNED_COMMIT,
    },
    honestSupport: "reference",
  },

  "bestow-curse": {
    id: "bestow-curse",
    namePt: "Rogar Maldição",
    nameEn: "Bestow Curse",
    aliases: ["bestow curse", "rogar maldição", "rogar maldicao"],
    family: "bestow-curse",
    school: "necromancy",
    descriptors: [],
    isNegativeEnergy: false,
    requiresPcConsentForPvpControl: true,
    levelsByList: { cleric: 3, sorcerer: 4, wizard: 4 },
    castingTimePt: "1 ação padrão",
    castingTimeRounds: 0,
    completesNextTurn: false,
    components: { verbal: true, somatic: true, material: false },
    rangeSpec: { kind: "touch", baseFeet: 5 },
    rangeTextPt: "Toque",
    targeting: {
      mode: "single-creature",
    },
    attack: { kind: "melee-touch", canCrit: false, autoHitsWilling: true },
    save: {
      kind: "will-negates",
      saveType: "will",
      effect: "negates",
      textPt: "Vontade anula",
    },
    spellResistance: true,
    duration: {
      kind: "permanent",
      dismissible: false,
      dispellable: false,
      activeEffectDurationKind: "permanent",
      textPt: "Permanente (não dissipável por Dissipar Magia)",
    },
    metamagic: {
      extendEligible: false,
      extendBlockReasonPt: "Estender Magia não se aplica a magias de duração Permanente.",
      persistentEligible: false,
      persistentBlockReasonPt:
        "Magia Persistente não se aplica a Rogar Maldição (duração Permanente e alcance Toque).",
      dmmEligibleLists: [],
    },
    honestLimitationsPt: [
      "Apenas os 3 modos canônicos SRD são automatizados (−6 atributo mín. 1; −4 ataques/TRs/perícias/testes; 50% de perder a ação por turno). Maldição inventada livremente exige arbitragem do Mestre.",
      "Contramágica reativa contra `remove-curse` permanece sob arbitragem do Mestre.",
      "Remoção requer `remove-curse`, `break-enchantment` (≤ 5º círculo), `dispel-magic-greater`, `limited-wish`, `miracle` ou `wish`.",
    ],
    srdSource: {
      collection: "Revised System Reference Document v3.5",
      file: "spells/spells-a-b.md",
      anchor: "bestow-curse",
      commit: P7_SRD_PINNED_COMMIT,
    },
    honestSupport: "reference",
  },

  "ray-of-exhaustion": {
    id: "ray-of-exhaustion",
    namePt: "Raio da Exaustão",
    nameEn: "Ray of Exhaustion",
    aliases: ["ray of exhaustion", "raio da exaustão", "raio da exaustao"],
    family: "ray-of-exhaustion",
    school: "necromancy",
    descriptors: [],
    isNegativeEnergy: false,
    requiresPcConsentForPvpControl: false,
    levelsByList: { sorcerer: 3, wizard: 3 },
    castingTimePt: "1 ação padrão",
    castingTimeRounds: 0,
    completesNextTurn: false,
    components: { verbal: true, somatic: true, material: true },
    rangeSpec: { kind: "close", baseFeet: 25, perLevelFeet: 5, stepLevels: 2 },
    rangeTextPt: "Curto (7,5 m + 1,5 m/2 níveis)",
    targeting: {
      mode: "single-creature",
      livingOnly: true,
    },
    attack: { kind: "ranged-touch", canCrit: false },
    save: {
      kind: "fort-partial",
      saveType: "fort",
      effect: "partial",
      textPt: "Fortitude parcial (falha: exausto; sucesso: fatigado, ou exausto se já fatigado)",
    },
    spellResistance: true,
    duration: {
      kind: "minutes-per-cl",
      roundsPerCl: 10,
      dismissible: false,
      dispellable: true,
      activeEffectDurationKind: "minutes",
      textPt: "1 min/NC (encerra ao expirar)",
    },
    metamagic: {
      extendEligible: true,
      persistentEligible: false,
      persistentBlockReasonPt:
        "Magia Persistente não se aplica a Raio da Exaustão (alcance Curto / raio ofensivo).",
      dmmEligibleLists: [],
    },
    honestLimitationsPt: [
      "Por não causar dano de PV nem de atributo, o raio não aplica multiplicador de acerto crítico.",
      "Ao expirar ou ser dissipada, restaura apenas a condição adicionada por esta magia sem apagar fadiga pré-existente de outra fonte.",
    ],
    srdSource: {
      collection: "Revised System Reference Document v3.5",
      file: "spells/spells-p-r.md",
      anchor: "ray-of-exhaustion",
      commit: P7_SRD_PINNED_COMMIT,
    },
    honestSupport: "reference",
  },

  "waves-of-fatigue": {
    id: "waves-of-fatigue",
    namePt: "Ondas de Fadiga",
    nameEn: "Waves of Fatigue",
    aliases: ["waves of fatigue", "ondas de fadiga"],
    family: "waves-of-fatigue",
    school: "necromancy",
    descriptors: [],
    isNegativeEnergy: true,
    requiresPcConsentForPvpControl: false,
    levelsByList: { sorcerer: 5, wizard: 5 },
    castingTimePt: "1 ação padrão",
    castingTimeRounds: 0,
    completesNextTurn: false,
    components: { verbal: true, somatic: true, material: false },
    rangeSpec: { kind: "fixed", baseFeet: 30 },
    rangeTextPt: "9 m (cone de 30 pés)",
    targeting: {
      mode: "cone-burst",
      coneLengthFeet: 30,
      affectsAlliesInArea: true,
      livingOnly: true,
    },
    attack: { kind: "none", canCrit: false },
    save: {
      kind: "none",
      textPt: "Nenhum",
    },
    spellResistance: true,
    duration: {
      kind: "instantaneous",
      dismissible: false,
      dispellable: false,
      activeEffectDurationKind: "instantaneous",
      textPt: "Instantânea (fadiga persiste até 8 h de descanso ou Restauração/Cura Completa)",
    },
    metamagic: {
      extendEligible: false,
      extendBlockReasonPt: "Estender Magia não se aplica a magias de duração Instantânea.",
      persistentEligible: false,
      persistentBlockReasonPt: "Magia Persistente não se aplica a duração Instantânea.",
      dmmEligibleLists: [],
    },
    honestLimitationsPt: [
      "Cone 3D de 9 m afeta aliados na área (exclui apenas o conjurador); requer aviso de fogo amigo na UI.",
      "Não escala fadiga pré-existente para exaustão (SRD literal: 'no effect on a creature that is already fatigued').",
      "Por emanar energia negativa, é bloqueada por Proteção contra a Morte / Soulfire.",
    ],
    parserDiscrepancy: {
      shardFieldsMalformed: ["savingThrow.save='special'", "savingThrow.effect='special'"],
      explanationPt:
        "O shard local `spells.json` parseou 'Saving Throw: No' como `save: 'special', effect: 'special'`. O módulo P7 corrige para `none` conforme o texto SRD 3.5.",
    },
    srdSource: {
      collection: "Revised System Reference Document v3.5",
      file: "spells/spells-t-z.md",
      anchor: "waves-of-fatigue",
      commit: P7_SRD_PINNED_COMMIT,
    },
    honestSupport: "reference",
  },

  "waves-of-exhaustion": {
    id: "waves-of-exhaustion",
    namePt: "Ondas de Exaustão",
    nameEn: "Waves of Exhaustion",
    aliases: ["waves of exhaustion", "ondas de exaustão", "ondas de exaustao"],
    family: "waves-of-exhaustion",
    school: "necromancy",
    descriptors: [],
    isNegativeEnergy: true,
    requiresPcConsentForPvpControl: false,
    levelsByList: { sorcerer: 7, wizard: 7 },
    castingTimePt: "1 ação padrão",
    castingTimeRounds: 0,
    completesNextTurn: false,
    components: { verbal: true, somatic: true, material: false },
    rangeSpec: { kind: "fixed", baseFeet: 60 },
    rangeTextPt: "18 m (cone de 60 pés)",
    targeting: {
      mode: "cone-burst",
      coneLengthFeet: 60,
      affectsAlliesInArea: true,
      livingOnly: true,
    },
    attack: { kind: "none", canCrit: false },
    save: {
      kind: "none",
      textPt: "Nenhum",
    },
    spellResistance: true,
    duration: {
      kind: "instantaneous",
      dismissible: false,
      dispellable: false,
      activeEffectDurationKind: "instantaneous",
      textPt: "Instantânea (1 h de descanso → fatigado; 8 h → recuperado; ou Restauração/Cura Completa)",
    },
    metamagic: {
      extendEligible: false,
      extendBlockReasonPt: "Estender Magia não se aplica a magias de duração Instantânea.",
      persistentEligible: false,
      persistentBlockReasonPt: "Magia Persistente não se aplica a duração Instantânea.",
      dmmEligibleLists: [],
    },
    honestLimitationsPt: [
      "Cone 3D de 18 m afeta aliados na área (exclui apenas o conjurador); requer aviso de fogo amigo na UI.",
      "Promove criatura já fatigada para exausta sem acumular −2 com −6; não tem efeito sobre criatura já exausta.",
      "Por emanar energia negativa, é bloqueada por Proteção contra a Morte / Soulfire.",
    ],
    parserDiscrepancy: {
      shardFieldsMalformed: ["savingThrow.save='special'", "savingThrow.effect='special'"],
      explanationPt:
        "O shard local `spells.json` parseou 'Saving Throw: No' como `save: 'special', effect: 'special'`. O módulo P7 corrige para `none` conforme o texto SRD 3.5.",
    },
    srdSource: {
      collection: "Revised System Reference Document v3.5",
      file: "spells/spells-t-z.md",
      anchor: "waves-of-exhaustion",
      commit: P7_SRD_PINNED_COMMIT,
    },
    honestSupport: "reference",
  },

  "touch-of-idiocy": {
    id: "touch-of-idiocy",
    namePt: "Toque da Idiotice",
    nameEn: "Touch of Idiocy",
    aliases: ["touch of idiocy", "toque da idiotice", "toque de idiotice"],
    family: "mental-ability-penalty",
    school: "enchantment",
    subschool: "compulsion",
    descriptors: ["mind-affecting"],
    isNegativeEnergy: false,
    requiresPcConsentForPvpControl: true,
    levelsByList: { sorcerer: 2, wizard: 2 },
    castingTimePt: "1 ação padrão",
    castingTimeRounds: 0,
    completesNextTurn: false,
    components: { verbal: true, somatic: true, material: false },
    rangeSpec: { kind: "touch", baseFeet: 5 },
    rangeTextPt: "Toque",
    targeting: {
      mode: "single-creature",
      livingOnly: true,
    },
    attack: { kind: "melee-touch", canCrit: false, autoHitsWilling: true },
    save: {
      kind: "none",
      textPt: "Nenhum",
    },
    spellResistance: true,
    duration: {
      kind: "ten-minutes-per-cl",
      roundsPerCl: 100,
      dismissible: false,
      dispellable: true,
      activeEffectDurationKind: "minutes",
      textPt: "10 min/NC",
    },
    metamagic: {
      extendEligible: true,
      persistentEligible: false,
      persistentBlockReasonPt:
        "Magia Persistente não se aplica a Toque da Idiotice (alcance Toque em alvo ofensivo).",
      dmmEligibleLists: [],
    },
    honestLimitationsPt: [
      "Aplica PENALIDADE de 1d6 em INT, SAB e CAR (piso estrito 1 — NÃO é dano de atributo, jamais reduz a 0 e não empilha consigo mesma).",
      "Pode impedir conjuração de círculos cujo atributo mínimo (`10 + círculo`) fique acima do valor efetivo enquanto durar o efeito, sem apagar espaços preparados.",
    ],
    parserDiscrepancy: {
      shardFieldsMalformed: ["savingThrow.save='special'", "savingThrow.effect='special'"],
      explanationPt:
        "O shard local `spells.json` parseou 'Saving Throw: No' como `save: 'special', effect: 'special'`. O módulo P7 corrige para `none` conforme o texto SRD 3.5.",
    },
    srdSource: {
      collection: "Revised System Reference Document v3.5",
      file: "spells/spells-t-z.md",
      anchor: "touch-of-idiocy",
      commit: P7_SRD_PINNED_COMMIT,
    },
    honestSupport: "reference",
  },

  "chill-touch": {
    id: "chill-touch",
    namePt: "Toque Macabro",
    nameEn: "Chill Touch",
    aliases: ["chill touch", "toque macabro", "toque gelado"],
    family: "chill-touch-charges",
    school: "necromancy",
    descriptors: [],
    isNegativeEnergy: true,
    requiresPcConsentForPvpControl: false,
    levelsByList: { sorcerer: 1, wizard: 1 },
    castingTimePt: "1 ação padrão",
    castingTimeRounds: 0,
    completesNextTurn: false,
    components: { verbal: true, somatic: true, material: false },
    rangeSpec: { kind: "touch", baseFeet: 5 },
    rangeTextPt: "Toque",
    targeting: {
      mode: "single-creature",
      livingOrUndeadSplit: true,
    },
    attack: { kind: "melee-touch", canCrit: true, critRange: 20, critMultiplier: 2 },
    save: {
      kind: "split-by-target",
      saveType: "fort",
      effect: "partial",
      textPt: "Fortitude anula (apenas dano de FOR em vivos) ou Vontade anula (fuga em mortos-vivos)",
    },
    spellResistance: true,
    duration: {
      kind: "instantaneous",
      dismissible: false,
      dispellable: false,
      activeEffectDurationKind: "instantaneous",
      textPt: "Instantânea (até 1 toque/NC; fuga de morto-vivo dura 1d4 + NC rodadas)",
    },
    metamagic: {
      extendEligible: false,
      extendBlockReasonPt: "Estender Magia não se aplica a magias de duração Instantânea.",
      persistentEligible: false,
      persistentBlockReasonPt: "Magia Persistente não se aplica a duração Instantânea.",
      dmmEligibleLists: [],
    },
    honestLimitationsPt: [
      "Em vivos, causa 1d6 dano de energia negativa (sem TR) + 1 de DANO REAL DE FORÇA (Fortitude anula só o dano de FOR; pode zerar FOR → paralisado/indefeso; persiste após combate).",
      "Em mortos-vivos, causa 0 de dano e exige Vontade ou foge como apavorado (`panicked`) por `1d4 + NC` rodadas (atravessando imunidade genérica de morto-vivo a medo).",
      "Múltiplos toques (`1/NC`) são modelados no pool puro `P7ChillTouchChargePool`; na integração serial, o 1º toque dispara na conjuração e descargas 2..NC exigem slot de ação de toque em `Combatant` (perdidas ao conjurar outra magia).",
    ],
    srdSource: {
      collection: "Revised System Reference Document v3.5",
      file: "spells/spells-c.md",
      anchor: "chill-touch",
      commit: P7_SRD_PINNED_COMMIT,
    },
    honestSupport: "reference",
  },

  enervation: {
    id: "enervation",
    namePt: "Drenar Temporário",
    nameEn: "Enervation",
    aliases: ["enervation", "drenar temporário", "drenar temporario", "enervação"],
    family: "enervation-drain",
    school: "necromancy",
    descriptors: [],
    isNegativeEnergy: true,
    requiresPcConsentForPvpControl: false,
    levelsByList: { sorcerer: 4, wizard: 4 },
    castingTimePt: "1 ação padrão",
    castingTimeRounds: 0,
    completesNextTurn: false,
    components: { verbal: true, somatic: true, material: false },
    rangeSpec: { kind: "close", baseFeet: 25, perLevelFeet: 5, stepLevels: 2 },
    rangeTextPt: "Curto (7,5 m + 1,5 m/2 níveis)",
    targeting: {
      mode: "single-creature",
      livingOrUndeadSplit: true,
    },
    attack: { kind: "ranged-touch", canCrit: true, critRange: 20, critMultiplier: 2 },
    save: {
      kind: "none",
      textPt: "Nenhum",
    },
    spellResistance: true,
    duration: {
      kind: "instantaneous-with-timed-negative-levels",
      negativeLevelMaxHours: 15,
      undeadTempHpHours: 1,
      dismissible: false,
      dispellable: false,
      activeEffectDurationKind: "hours",
      textPt: "Instantânea (níveis negativos duram 1 h/NC, máx. 15 h; PV temp em morto-vivo 1 h)",
    },
    metamagic: {
      extendEligible: false,
      extendBlockReasonPt:
        "Estender Magia não se aplica a Drenar Temporário (duração Instantânea no cabeçalho SRD).",
      persistentEligible: false,
      persistentBlockReasonPt: "Magia Persistente não se aplica a duração Instantânea.",
      dmmEligibleLists: [],
    },
    honestLimitationsPt: [
      "Níveis negativos acumulam entre conjurações e nunca causam perda permanente de nível (expiram em `min(15, NC)` horas ou via Restauração).",
      "Morte instantânea (`negativeLevels >= hitDiceCount`) só dispara com `hitDiceCount` confiável (nunca estima DV por PV/ND).",
      "Quando o alvo conjurador possui múltiplas magias preparadas no maior círculo disponível, sinaliza `requiresPlayerSlotChoice: true` em vez de escolher arbitrariamente qual magia apagar.",
      "Em mortos-vivos, concede `1d4 × 5` PV temporários por 1 hora (não dobrado em crítico).",
    ],
    srdSource: {
      collection: "Revised System Reference Document v3.5",
      file: "spells/spells-d-e.md",
      anchor: "enervation",
      commit: P7_SRD_PINNED_COMMIT,
    },
    honestSupport: "reference",
  },
};

export const P7_BLOCKED_SPECIAL_SPECS: Readonly<
  Record<P7BlockedSpecialSpellId, P7BlockedSpellSpec>
> = {
  "ghoul-touch": {
    id: "ghoul-touch",
    namePt: "Toque do Carniçal",
    nameEn: "Ghoul Touch",
    aliases: ["ghoul touch", "toque do carniçal", "toque do carnical"],
    school: "necromancy",
    descriptors: [],
    levelsByList: { sorcerer: 2, wizard: 2 },
    blockedReasonPt:
      "Toque do Carniçal exige a condição compartilhada `sickened` (ausente em `Condition`), aura móvel de fedor de 3 m ancorada na vítima paralisada com TR de Fortitude recorrente e remoção cruzada por Neutralizar Veneno.",
    missingPrimitives: [
      "shared-condition-sickened-across-types-checks-stat-breakdowns-and-effective-sheet",
      "anchored-target-stench-aura-zone-with-entry-fortitude-saves",
      "neutralize-poison-stench-cross-removal",
    ],
    srdSource: {
      collection: "Revised System Reference Document v3.5",
      file: "spells/spells-f-g.md",
      anchor: "ghoul-touch",
      commit: P7_SRD_PINNED_COMMIT,
    },
    honestSupport: "reference",
  },
  eyebite: {
    id: "eyebite",
    namePt: "Olhar Macabro",
    nameEn: "Eyebite",
    aliases: ["eyebite", "olhar macabro", "olhar penetrante"],
    school: "necromancy",
    descriptors: ["evil"],
    levelsByList: { bard: 6, sorcerer: 6, wizard: 6 },
    blockedReasonPt:
      "Olhar Macabro exige condições compartilhadas `sickened` e `comatose` (coma catatônico distinto de sono, imune a despertar sem dissipação e sem imunidade élfica), ação de movimento sustentada de retargeting (`1 rod/3 NC`) e gatilho visual de re-escalada `shaken → panicked` ao ver o conjurador por `10 min/NC`.",
    missingPrimitives: [
      "shared-condition-sickened",
      "distinct-non-sleep-comatose-condition",
      "sustained-move-action-retargeting-loop-per-3-cl",
      "sight-based-fear-re-escalation-watcher",
      "remove-curse-only-override-for-disease-like-sickened",
    ],
    srdSource: {
      collection: "Revised System Reference Document v3.5",
      file: "spells/spells-d-e.md",
      anchor: "eyebite",
      commit: P7_SRD_PINNED_COMMIT,
    },
    honestSupport: "reference",
  },
  "symbol-of-pain": {
    id: "symbol-of-pain",
    namePt: "Símbolo da Dor",
    nameEn: "Symbol of Pain",
    aliases: ["symbol of pain", "símbolo da dor", "simbolo da dor"],
    school: "necromancy",
    descriptors: ["evil"],
    levelsByList: { cleric: 5, sorcerer: 5, wizard: 5 },
    blockedReasonPt:
      "Símbolo da Dor exige consumo obrigatório de componente material caro (1.000 PO em mercúrio, fósforo, diamante e opala em pó — política fail-closed), conjuração ritual de 10 minutos, entidade persistente de armadilha mágica com gatilhos configuráveis, Buscar/Operar Mecanismo CD 30 exclusivo de Ladino e temporizador de 1 hora após sair de 18 m.",
    missingPrimitives: [
      "mandatory-costly-material-component-1000gp-debit",
      "10-minute-ritual-casting-and-surface-scribed-trap-entity",
      "rogue-only-magic-trap-search-and-disable-dc-30",
      "proximity-trigger-zone-with-post-exit-1-hour-timer",
    ],
    srdSource: {
      collection: "Revised System Reference Document v3.5",
      file: "spells/spells-s.md",
      anchor: "symbol-of-pain",
      commit: P7_SRD_PINNED_COMMIT,
    },
    honestSupport: "reference",
  },
};

function normalizeSpellLookupKey(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/['’`]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

const CONTROL_ID_SET = new Set<string>(P7_CONTROL_SPELL_IDS);
const BLOCKED_ID_SET = new Set<string>(P7_BLOCKED_SPECIAL_IDS);

export const P7_CONTROL_ALIASES: Readonly<Record<string, P7ControlSpellId>> = (() => {
  const map: Record<string, P7ControlSpellId> = {};
  for (const id of P7_CONTROL_SPELL_IDS) {
    const spec = P7_CONTROL_SPECS[id];
    map[normalizeSpellLookupKey(id)] = id;
    map[normalizeSpellLookupKey(spec.nameEn)] = id;
    map[normalizeSpellLookupKey(spec.namePt)] = id;
    for (const alias of spec.aliases) {
      map[normalizeSpellLookupKey(alias)] = id;
    }
  }
  return Object.freeze(map);
})();

const BLOCKED_ALIASES: Readonly<Record<string, P7BlockedSpecialSpellId>> = (() => {
  const map: Record<string, P7BlockedSpecialSpellId> = {};
  for (const id of P7_BLOCKED_SPECIAL_IDS) {
    const spec = P7_BLOCKED_SPECIAL_SPECS[id];
    map[normalizeSpellLookupKey(id)] = id;
    map[normalizeSpellLookupKey(spec.nameEn)] = id;
    map[normalizeSpellLookupKey(spec.namePt)] = id;
    for (const alias of spec.aliases) {
      map[normalizeSpellLookupKey(alias)] = id;
    }
  }
  return Object.freeze(map);
})();

export function isP7ControlSpellId(raw: string): raw is P7ControlSpellId {
  return CONTROL_ID_SET.has(canonicalizeP7ControlSpellId(raw) ?? "");
}

export function canonicalizeP7ControlSpellId(raw: string): P7ControlSpellId | null {
  const key = normalizeSpellLookupKey(raw);
  return P7_CONTROL_ALIASES[key] ?? null;
}

export function isP7BlockedSpecialSpellId(raw: string): raw is P7BlockedSpecialSpellId {
  return BLOCKED_ID_SET.has(canonicalizeP7BlockedSpecialSpellId(raw) ?? "");
}

export function canonicalizeP7BlockedSpecialSpellId(raw: string): P7BlockedSpecialSpellId | null {
  const key = normalizeSpellLookupKey(raw);
  return BLOCKED_ALIASES[key] ?? null;
}

export function getP7ControlSpec(id: P7ControlSpellId): P7ControlSpellSpec {
  return P7_CONTROL_SPECS[id];
}

export function getP7BlockedSpecialSpec(id: P7BlockedSpecialSpellId): P7BlockedSpellSpec {
  return P7_BLOCKED_SPECIAL_SPECS[id];
}

function legacyClassesForSpec(spec: P7ControlSpellSpec): SpellList[] {
  const out: SpellList[] = [];
  if (spec.levelsByList.wizard !== undefined) out.push("wizard");
  if (spec.levelsByList.sorcerer !== undefined) out.push("sorcerer");
  if (spec.levelsByList.cleric !== undefined) out.push("cleric");
  return out;
}

function minCircleForSpec(spec: P7ControlSpellSpec): number {
  const vals = Object.values(spec.levelsByList).filter((v): v is number => typeof v === "number");
  return vals.length > 0 ? Math.min(...vals) : 1;
}

/**
 * Rascunho pronto de `SpellDef[]` para uso futuro pelo integrador serial (todos com `support: "reference"`).
 * NÃO é registrado em `lib/rules/spells/catalog.ts` nesta fatia pura.
 */
export const P7_CATALOG_SPELL_DEFS: readonly SpellDef[] = P7_CONTROL_SPELL_IDS.map((id) => {
  const spec = P7_CONTROL_SPECS[id];
  const isArea = spec.targeting.mode === "cone-burst" || spec.targeting.mode === "hd-burst";
  const levelsByList: Record<string, number> = {};
  for (const [k, v] of Object.entries(spec.levelsByList)) {
    if (typeof v === "number") levelsByList[k] = v;
  }
  return {
    id: spec.id,
    name: spec.namePt,
    level: minCircleForSpec(spec),
    school: spec.school,
    target: isArea ? "area" : "enemy",
    rangeFeet: spec.rangeSpec.baseFeet ?? 5,
    rangeSpec: spec.rangeSpec,
    ...(spec.castingTimeRounds > 0 ? { castingTimeRounds: spec.castingTimeRounds } : {}),
    ...(spec.completesNextTurn ? { completesNextTurn: true } : {}),
    support: "reference",
    description: `${spec.namePt} (${spec.nameEn}) — ${spec.duration.textPt}. ${spec.save.textPt}. RM: ${spec.spellResistance ? "Sim" : "Não"}.`,
    classes: legacyClassesForSpec(spec),
    ...(spec.targeting.mode === "cone-burst"
      ? { shape: "cone" as const, radiusFeet: spec.targeting.coneLengthFeet }
      : {}),
    ...(spec.targeting.mode === "hd-burst"
      ? { shape: "burst" as const, radiusFeet: spec.targeting.burstRadiusFeet }
      : {}),
    ...(spec.save.saveType ? { save: spec.save.saveType } : {}),
    levelsByList,
    ...(spec.descriptors.length > 0 ? { descriptors: [...spec.descriptors] } : {}),
    components: {
      verbal: spec.components.verbal,
      somatic: spec.components.somatic,
      material: spec.components.material,
    },
  };
});
