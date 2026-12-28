import { DIVINE_WORD_EFFECT_DEFINITIONS, DIVINE_WORD_SPECS } from "./sources";
import type {
  AlignmentDescriptor,
  DivineWordDomainId,
  DivineWordEffectKind,
  DivineWordSpellId,
  DivineWordSpellSpec,
} from "./types";

export type RuntimePrimitiveReadiness =
  | "present-in-types-only-unwired"
  | "missing-in-runtime"
  | "partial-requires-r4b-wiring";

export interface DivineWordMatrixRow {
  readonly spellId: DivineWordSpellId;
  readonly nameEn: string;
  readonly namePtPhb: string;
  readonly catalogSupportBadge: "reference";
  readonly badgePromotedInR4A: false;
  readonly runtimeCastingActivatedInR4A: false;
  readonly alignmentDescriptor: AlignmentDescriptor;
  readonly blocksOpposedCasterOrDeity: AlignmentDescriptor;
  readonly affectsTargetCondition: string;
  readonly clericCircle: 7;
  readonly coreDomains: readonly DivineWordDomainId[];
  readonly catalogSupplementDomains: readonly DivineWordDomainId[];
  readonly rangeAndRadiusFeet: 40;
  readonly areaShape: "spread";
  readonly requiresHearingForMainEffects: boolean;
  readonly banishmentIndependentOfHearing: true;
  readonly hasDeathDescriptor: false;
  readonly tierEqCl: DivineWordEffectKind;
  readonly tierLteClMinus1: readonly DivineWordEffectKind[];
  readonly tierLteClMinus5: readonly DivineWordEffectKind[];
  readonly tierLteClMinus10: readonly DivineWordEffectKind[];
  readonly banishmentWillPenalty: -4;
  readonly banishmentLockoutHours: 24;
  readonly requiredR4BPrimitives: readonly {
    readonly primitive: string;
    readonly readiness: RuntimePrimitiveReadiness;
    readonly notePt: string;
  }[];
}

function buildMatrixRow(
  spec: DivineWordSpellSpec,
  affectsTargetCondition: string,
  requiredR4BPrimitives: DivineWordMatrixRow["requiredR4BPrimitives"],
): DivineWordMatrixRow {
  const allDomains = Object.keys(spec.levelsByList).filter((k): k is DivineWordDomainId =>
    k.startsWith("domain:"),
  );
  const supplementSet = new Set<string>(spec.catalogOnlySupplementDomains);
  const coreDomains = allDomains.filter((d) => !supplementSet.has(d));

  return Object.freeze({
    spellId: spec.id,
    nameEn: spec.nameEn,
    namePtPhb: spec.namePtPhb,
    catalogSupportBadge: "reference",
    badgePromotedInR4A: false,
    runtimeCastingActivatedInR4A: false,
    alignmentDescriptor: spec.alignmentDescriptor,
    blocksOpposedCasterOrDeity: spec.opposedAlignmentPole,
    affectsTargetCondition,
    clericCircle: 7,
    coreDomains: Object.freeze(coreDomains),
    catalogSupplementDomains: spec.catalogOnlySupplementDomains,
    rangeAndRadiusFeet: spec.rangeFeet,
    areaShape: spec.areaShape,
    requiresHearingForMainEffects: spec.requiresHearingForMainEffects,
    banishmentIndependentOfHearing: spec.banishmentIndependentOfHearing,
    hasDeathDescriptor: spec.hasDeathDescriptor,
    tierEqCl: spec.tiers[0].addedEffect,
    tierLteClMinus1: spec.tiers[1].cumulativeEffects,
    tierLteClMinus5: spec.tiers[2].cumulativeEffects,
    tierLteClMinus10: spec.tiers[3].cumulativeEffects,
    banishmentWillPenalty: spec.banishmentSavingThrow.penalty,
    banishmentLockoutHours: spec.banishmentSavingThrow.returnLockoutHours,
    requiredR4BPrimitives: Object.freeze(requiredR4BPrimitives),
  });
}

const SHARED_R4B_PRIMITIVES: DivineWordMatrixRow["requiredR4BPrimitives"] = Object.freeze([
  Object.freeze({
    primitive: "planar-context-and-banishment-state",
    readiness: "missing-in-runtime",
    notePt:
      "CombatState/Combatant ainda não modela plano atual, plano natal, subtipo extraplanar nem remoção por banimento com trava de retorno 24h separada de morte/loot.",
  }),
  Object.freeze({
    primitive: "real-hd-and-creature-type-coverage",
    readiness: "partial-requires-r4b-wiring",
    notePt:
      "Combatant possui `hitDiceCount?: number` opcional, mas nem todas as fichas/monstros garantem DV reais (incluindo frações) e tipo/subtipos estruturados completos.",
  }),
  Object.freeze({
    primitive: "cleric-alignment-deity-casting-gate",
    readiness: "missing-in-runtime",
    notePt:
      "Fluxo de legalidade de conjuração precisa consultar tendência do clérigo, tendência da divindade e regra de domínio/círculo antes de habilitar ação.",
  }),
  Object.freeze({
    primitive: "spread-corner-turning-loe",
    readiness: "partial-requires-r4b-wiring",
    notePt:
      "Área de dispersão (spread 40 pés) contorna esquinas; precisa de validação dedicada distinta de explosão em linha reta e sem autoexcluir conjurador/aliados.",
  }),
  Object.freeze({
    primitive: "shared-sr-then-banishment-will-and-duration-rolls",
    readiness: "partial-requires-r4b-wiring",
    notePt:
      "Requer orquestração P3 interativa/host em fases: 1 RM compartilhada por alvo → Vontade -4 apenas para banimento → rolagens de duração/magnitude → settlement atômico único.",
  }),
]);

export const DIVINE_WORD_MATRIX: readonly DivineWordMatrixRow[] = Object.freeze([
  buildMatrixRow(DIVINE_WORD_SPECS.dictum, "nonlawful", [
    ...SHARED_R4B_PRIMITIVES,
    Object.freeze({
      primitive: "slowed-active-effect-with-2d4-rounds-and-haste-interaction",
      readiness: "partial-requires-r4b-wiring",
      notePt:
        "ActiveEffect já possui `slowed?: boolean` e magia `slow`, mas falta duração sorteada 2d4 rodadas no fluxo de resolução + interação oficial com `haste`.",
    }),
    Object.freeze({
      primitive: "deafened-and-paralyzed-timed-durations",
      readiness: "present-in-types-only-unwired",
      notePt:
        "Condições `deafened`, `paralyzed` e `helpless` existem em `Condition`, faltando amarração com durações sorteadas 1d4 rodadas e 1d10 minutos (10–100 rodadas).",
    }),
  ]),
  buildMatrixRow(DIVINE_WORD_SPECS["holy-word"], "nongood", [
    ...SHARED_R4B_PRIMITIVES,
    Object.freeze({
      primitive: "hearing-gate-for-deafened-vs-banishment",
      readiness: "missing-in-runtime",
      notePt:
        "Necessita separar imunidade auditiva de alvo surdo (bloqueia pacote principal) do banimento extraplanar (independente de audição).",
    }),
    Object.freeze({
      primitive: "blinded-deafened-paralyzed-timed-durations",
      readiness: "present-in-types-only-unwired",
      notePt:
        "Condições `deafened`, `blinded`, `paralyzed` e `helpless` existem em `Condition`, faltando amarração com durações sorteadas 1d4 rodadas, 2d4 rodadas e 1d10 minutos.",
    }),
  ]),
  buildMatrixRow(DIVINE_WORD_SPECS.blasphemy, "nonevil", [
    ...SHARED_R4B_PRIMITIVES,
    Object.freeze({
      primitive: "weakened-temporary-strength-decrease-2d6-for-2d4-rounds",
      readiness: "missing-in-runtime",
      notePt:
        "Falta primitiva dedicada para redução temporária de Força 2d6 por 2d4 rodadas distinta de dano permanente/dreno, com regra explícita para Força 0 e adjudicação Morto-Vivo/Constructo.",
    }),
    Object.freeze({
      primitive: "dazed-1-round-and-paralyzed-1d10-minutes",
      readiness: "present-in-types-only-unwired",
      notePt:
        "Condições `dazed`, `paralyzed` e `helpless` existem em `Condition`, faltando aplicação concorrente sem confundir `dazed` com `stunned` ou `mind-affecting`.",
    }),
  ]),
  buildMatrixRow(DIVINE_WORD_SPECS["word-of-chaos"], "nonchaotic", [
    ...SHARED_R4B_PRIMITIVES,
    Object.freeze({
      primitive: "hearing-gate-for-deafened-vs-banishment",
      readiness: "missing-in-runtime",
      notePt:
        "Necessita separar imunidade auditiva de alvo surdo (bloqueia pacote principal) do banimento extraplanar (independente de audição).",
    }),
    Object.freeze({
      primitive: "confusion-behavior-table-per-round-and-mind-affecting",
      readiness: "missing-in-runtime",
      notePt:
        "Condição `confused` existe em `Condition`, mas falta motor da tabela comportamental por rodada da magia `confusion` (1d10 minutos) e verificação estrita de ação mental.",
    }),
  ]),
]);

export const DIVINE_WORD_EFFECT_MATRIX = DIVINE_WORD_EFFECT_DEFINITIONS;
