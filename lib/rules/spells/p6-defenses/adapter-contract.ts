import {
  createAlignmentWardState,
  evaluateAlignmentWardBonuses,
  evaluateAlignmentWardMentalControl,
  evaluateAlignmentWardSummonedBarrier,
} from "./alignment-wards";
import { createGlobeOfInvulnerabilityState, evaluateGlobeEffect } from "./globes";
import { createMindBlankState, evaluateMindBlankEffect } from "./mind-blank";
import {
  createEntropicShieldState,
  createProtectionFromArrowsState,
  evaluateEntropicShieldAttack,
  evaluateProtectionFromArrowsHit,
} from "./ranged-defenses";
import { validateP6DefenseCastEligibility } from "./shared";
import {
  createGreaterSpellImmunityState,
  evaluateGreaterSpellImmunityEffect,
  validateGreaterSpellImmunitySelection,
} from "./spell-immunity-greater";
import {
  P6_DEFENSE_CONTRACT_VERSION,
  P6_DEFENSE_SPELL_IDS,
  type AlignmentWardBonusInput,
  type AlignmentWardBonusResult,
  type AlignmentWardMentalControlInput,
  type AlignmentWardMentalControlResult,
  type AlignmentWardSummonedBarrierInput,
  type AlignmentWardSummonedBarrierResult,
  type CreateAlignmentWardInput,
  type CreateAlignmentWardResult,
  type EntropicShieldAttackInput,
  type EntropicShieldAttackResult,
  type EntropicShieldState,
  type GlobeEffectEvaluationInput,
  type GlobeEffectEvaluationResult,
  type GlobeOfInvulnerabilityState,
  type GlobeSpellId,
  type GreaterSpellImmunityEvaluationInput,
  type GreaterSpellImmunityEvaluationResult,
  type GreaterSpellImmunityState,
  type GreaterSpellImmunityValidationResult,
  type MindBlankEvaluationInput,
  type MindBlankEvaluationResult,
  type MindBlankState,
  type P6DefenseCastEligibilityInput,
  type P6DefenseCastEligibilityResult,
  type P6DefenseSpellId,
  type ProtectionFromArrowsHitInput,
  type ProtectionFromArrowsHitResult,
  type ProtectionFromArrowsState,
  type SpellImmunityCatalogEntry,
} from "./types";
import type { Position3D } from "../../types";

/**
 * Estado explícito de governança da fatia pura P6-DEFESA:
 * - Zero registro no motor compartilhado (`engine.ts`, `effects.ts`, `catalog.ts`, `runtime-contract.ts`).
 * - Zero promoção de badges no compêndio (`catalogPromoted: false`, todas permanecem `reference`).
 * - Integração futura somente por um integrador serial após fechamento das primitivas de estado listadas.
 */
export const P6_DEFENSE_INTEGRATION_STATUS = {
  contractVersion: P6_DEFENSE_CONTRACT_VERSION,
  spellIds: P6_DEFENSE_SPELL_IDS,
  runtimeRegistered: false as const,
  catalogPromoted: false as const,
  persistsStateDirectly: false as const,
  modifiesSharedPipelineFiles: false as const,
  blockedByMissingRuntimePrimitives: [
    "ranged-only-damage-reduction-scope-on-active-effect",
    "abjuration-ranged-attack-roll-miss-chance-distinct-from-illusion-concealment",
    "generalized-alignment-ward-poles-chaos-good-law-in-active-effect-and-stat-breakdowns",
    "summoned-vs-called-creature-provenance-and-outward-sr-barrier-check",
    "inward-magic-circle-planar-binding-diagram-and-silver-circle-state",
    "greater-spell-immunity-circle-8-cap-and-mutual-exclusion-with-spell-immunity",
    "mind-blank-divination-scrying-and-wish-intent-pipeline",
    "immobile-globe-of-invulnerability-zone-cast-order-and-targeted-vs-area-dispel",
  ] as const,
} as const;

export interface P6DefensePipelineRaccordEntry {
  readonly spellIds: readonly P6DefenseSpellId[];
  readonly targetFiles: readonly string[];
  readonly requiredStateExtensions: readonly string[];
  readonly adapterHookSummaryPt: string;
}

/**
 * Mapa declarativo de raccord no pipeline comum (somente leitura / documentação executável).
 * Nenhum dos arquivos listados em `targetFiles` é editado nesta fatia.
 */
export const P6_DEFENSE_PIPELINE_RACCORD: readonly P6DefensePipelineRaccordEntry[] = [
  {
    spellIds: ["protection-from-arrows"],
    targetFiles: [
      "lib/rules/types.ts",
      "lib/rules/spells/catalog.ts",
      "lib/rules/spells/effects.ts",
      "lib/rules/spells/p1a-rules.ts",
      "lib/rules/combat/engine.ts",
      "lib/rules/effective-sheet.ts",
      "lib/rules/spells/runtime-contract.ts",
    ],
    requiredStateExtensions: [
      "ActiveEffect.damageReductionEffect.scope?: 'all' | 'ranged-weapons-only'",
      "Attack resolution passing attackKind + isMagicalWeapon to DR evaluator",
    ],
    adapterHookSummaryPt:
      "Delegar criação do pool 10/NC (máx. 100) e avaliação por golpe a `evaluateProtectionFromArrowsHit` antes de drenar `damageReductionEffect`, garantindo que corpo a corpo, raios, magias e flechas mágicas não drenem a reserva e que outra RD maior/permanente sobreponha sem somar.",
  },
  {
    spellIds: ["entropic-shield"],
    targetFiles: [
      "lib/rules/types.ts",
      "lib/rules/spells/catalog.ts",
      "lib/rules/spells/effects.ts",
      "lib/rules/spells/p2-rules.ts",
      "lib/rules/combat/engine.ts",
      "lib/rules/effective-sheet.ts",
      "lib/rules/spells/runtime-contract.ts",
    ],
    requiredStateExtensions: [
      "ActiveEffect.rangedAttackRollMissChancePercent?: 20 (abjuration, não-ilusão)",
      "computeConcealment / attack resolver informando attackDistanceKind + requiresAttackRoll",
    ],
    adapterHookSummaryPt:
      "Acoplar `evaluateEntropicShieldAttack` ao cálculo de chance de falha em `p2-rules.ts` / `engine.ts` apenas para ataques à distância com jogada de ataque (flechas/raios/toque à distância), preservando 20% mesmo contra Visão da Verdade/Ver o Invisível/Visão às Cegas e sem somar com Nublar/Deslocamento.",
  },
  {
    spellIds: [
      "protection-from-chaos",
      "protection-from-good",
      "protection-from-law",
      "magic-circle-against-chaos",
      "magic-circle-against-good",
      "magic-circle-against-law",
    ],
    targetFiles: [
      "lib/rules/types.ts",
      "lib/rules/spells/catalog.ts",
      "lib/rules/spells/effects.ts",
      "lib/rules/stat-breakdowns.ts",
      "lib/rules/spells/p2-rules.ts",
      "lib/rules/combat/engine.ts",
      "lib/rules/effective-sheet.ts",
      "lib/rules/spells/runtime-contract.ts",
    ],
    requiredStateExtensions: [
      "ActiveEffect.alignmentWard?: { pole: 'chaos' | 'evil' | 'good' | 'law'; radiusFeet: 0 | 10; brokenAgainstActorIds?: string[] }",
      "Combatant.summonedOrigin?: 'summoned' | 'called' | 'native' + alignmentSubtypes",
      "Verificação de LoE + Antimagic Field na emanação de 10 pés e gate de tendência de Clérigo/Divindade",
    ],
    adapterHookSummaryPt:
      "Generalizar `protectionFromEvil` / `magicCircleAgainstEvilRadiusFeet` em `stat-breakdowns.ts` e `hasProtectionFromEvilMentalSuppression` em `p2-rules.ts` para os 4 polos via `evaluateAlignmentWardBonuses`, `evaluateAlignmentWardMentalControl` e `evaluateAlignmentWardSummonedBarrier`; manter modo `inward` bloqueado até existir subsistema de planar binding.",
  },
  {
    spellIds: ["spell-immunity-greater"],
    targetFiles: [
      "lib/rules/types.ts",
      "lib/rules/spells/catalog.ts",
      "lib/rules/spells/effects.ts",
      "lib/rules/spells/p1a-rules.ts",
      "lib/rules/combat/engine.ts",
      "lib/rules/effective-sheet.ts",
      "lib/rules/spells/runtime-contract.ts",
    ],
    requiredStateExtensions: [
      "ActiveEffect.spellImmunityMaxCircle?: 4 | 8 + substituição mútua entre `spell-immunity` e `spell-immunity-greater`",
      "Provenance explícita de efeito incidente (`spell` | `innate-sla` | `magic-item-sla` | `supernatural` | `extraordinary`)",
    ],
    adapterHookSummaryPt:
      "Estender `engine.ts` (hoje restrito a `spell.id === 'spell-immunity'`) e `p1a-rules.ts` para delegar seleção <= 8º círculo com RM: Sim a `validateGreaterSpellImmunitySelection`, remover instância prévia de `spell-immunity`/`spell-immunity-greater` no mesmo alvo e checar proveniência via `evaluateGreaterSpellImmunityEffect`.",
  },
  {
    spellIds: ["mind-blank"],
    targetFiles: [
      "lib/rules/types.ts",
      "lib/rules/spells/catalog.ts",
      "lib/rules/spells/effects.ts",
      "lib/rules/spells/p2-rules.ts",
      "lib/rules/combat/engine.ts",
      "lib/rules/effective-sheet.ts",
      "lib/rules/spells/runtime-contract.ts",
    ],
    requiredStateExtensions: [
      "ActiveEffect.grantsMindBlank?: boolean",
      "Metadados de divinationKind (`info-gathering` | `scrying-targeted` | `scrying-area`) e wishOrMiracleIntent no pipeline de resolução/exploração",
    ],
    adapterHookSummaryPt:
      "Consultar `evaluateMindBlankEffect` antes de RM/TR em `isImmuneToMindAffecting` (`p2-rules.ts`) e no futuro pipeline de adivinhação/vidência (P5), mantendo `see-invisibility` / `true-seeing` em `adjudication-required` explícito até decisão de regra de mesa.",
  },
  {
    spellIds: ["globe-of-invulnerability-lesser", "globe-of-invulnerability"],
    targetFiles: [
      "lib/rules/types.ts",
      "lib/rules/spells/catalog.ts",
      "lib/rules/spells/effects.ts",
      "lib/rules/combat/engine.ts",
      "lib/rules/spells/p1b-combat.ts",
      "lib/rules/effective-sheet.ts",
      "lib/rules/spells/runtime-contract.ts",
      "scripts/compendium/parsers/spells.ts",
    ],
    requiredStateExtensions: [
      "CombatZoneKind inclui 'globe-of-invulnerability-lesser' | 'globe-of-invulnerability' com `origin` imóvel, `maxExcludedSpellLevel: 3 | 4` e `castSequence`",
      "Metadado de círculo de classe do conjurador + `heightenedSpellLevel` separado do círculo de espaço metamágico",
      "Distinção targeted vs area em Dissipar Magia sobre zonas de globo",
    ],
    adapterHookSummaryPt:
      "Registrar zona imóvel de 10 pés em `engine.ts`, chamar `evaluateGlobeEffect` antes de RM/TR/dano para qualquer magia/SLA direcionada ou de área sobre alvos dentro da esfera (permitindo conjuração para fora/através e preservando efeitos pré-existentes), e corrigir parser de `globe-of-invulnerability` em `scripts/compendium/parsers/spells.ts`.",
  },
] as const;

export type P6DefenseAdapterCommand =
  | { readonly kind: "validate-cast"; readonly input: P6DefenseCastEligibilityInput }
  | { readonly kind: "protection-from-arrows:create"; readonly casterLevel: number }
  | { readonly kind: "protection-from-arrows:hit"; readonly input: ProtectionFromArrowsHitInput }
  | {
      readonly kind: "entropic-shield:create";
      readonly casterId: string;
      readonly casterLevel: number;
    }
  | { readonly kind: "entropic-shield:attack"; readonly input: EntropicShieldAttackInput }
  | { readonly kind: "alignment-ward:create"; readonly input: CreateAlignmentWardInput }
  | { readonly kind: "alignment-ward:bonuses"; readonly input: AlignmentWardBonusInput }
  | {
      readonly kind: "alignment-ward:mental-control";
      readonly input: AlignmentWardMentalControlInput;
    }
  | {
      readonly kind: "alignment-ward:summoned-barrier";
      readonly input: AlignmentWardSummonedBarrierInput;
    }
  | {
      readonly kind: "spell-immunity-greater:validate";
      readonly rawIds: readonly string[];
      readonly casterLevel: number;
      readonly catalogIndex: ReadonlyMap<string, SpellImmunityCatalogEntry>;
    }
  | {
      readonly kind: "spell-immunity-greater:create";
      readonly targetActorId: string;
      readonly casterLevel: number;
      readonly validatedSpellIds: readonly string[];
    }
  | {
      readonly kind: "spell-immunity-greater:evaluate";
      readonly input: GreaterSpellImmunityEvaluationInput;
    }
  | {
      readonly kind: "mind-blank:create";
      readonly targetActorId: string;
      readonly casterLevel: number;
      readonly extendSpell?: boolean;
    }
  | { readonly kind: "mind-blank:evaluate"; readonly input: MindBlankEvaluationInput }
  | {
      readonly kind: "globe:create";
      readonly spellId: GlobeSpellId;
      readonly casterId: string;
      readonly casterLevel: number;
      readonly origin: Position3D;
      readonly castSequence: number;
    }
  | { readonly kind: "globe:evaluate"; readonly input: GlobeEffectEvaluationInput };

export type P6DefenseAdapterResult =
  | P6DefenseCastEligibilityResult
  | ProtectionFromArrowsState
  | ProtectionFromArrowsHitResult
  | EntropicShieldState
  | EntropicShieldAttackResult
  | CreateAlignmentWardResult
  | AlignmentWardBonusResult
  | AlignmentWardMentalControlResult
  | AlignmentWardSummonedBarrierResult
  | GreaterSpellImmunityValidationResult
  | GreaterSpellImmunityState
  | GreaterSpellImmunityEvaluationResult
  | MindBlankState
  | MindBlankEvaluationResult
  | GlobeOfInvulnerabilityState
  | GlobeEffectEvaluationResult;

/**
 * Despachante puro de propostas P6-DEFESA: sem I/O, sem mutação de estado global e sem RNG.
 */
export function dispatchP6DefenseCommand(
  command: P6DefenseAdapterCommand,
): P6DefenseAdapterResult {
  switch (command.kind) {
    case "validate-cast":
      return validateP6DefenseCastEligibility(command.input);
    case "protection-from-arrows:create":
      return createProtectionFromArrowsState(command.casterLevel);
    case "protection-from-arrows:hit":
      return evaluateProtectionFromArrowsHit(command.input);
    case "entropic-shield:create":
      return createEntropicShieldState(command.casterId, command.casterLevel);
    case "entropic-shield:attack":
      return evaluateEntropicShieldAttack(command.input);
    case "alignment-ward:create":
      return createAlignmentWardState(command.input);
    case "alignment-ward:bonuses":
      return evaluateAlignmentWardBonuses(command.input);
    case "alignment-ward:mental-control":
      return evaluateAlignmentWardMentalControl(command.input);
    case "alignment-ward:summoned-barrier":
      return evaluateAlignmentWardSummonedBarrier(command.input);
    case "spell-immunity-greater:validate":
      return validateGreaterSpellImmunitySelection(
        command.rawIds,
        command.casterLevel,
        command.catalogIndex,
      );
    case "spell-immunity-greater:create":
      return createGreaterSpellImmunityState({
        targetActorId: command.targetActorId,
        casterLevel: command.casterLevel,
        validatedSpellIds: command.validatedSpellIds,
      });
    case "spell-immunity-greater:evaluate":
      return evaluateGreaterSpellImmunityEffect(command.input);
    case "mind-blank:create":
      return createMindBlankState({
        targetActorId: command.targetActorId,
        casterLevel: command.casterLevel,
        extendSpell: command.extendSpell,
      });
    case "mind-blank:evaluate":
      return evaluateMindBlankEffect(command.input);
    case "globe:create":
      return createGlobeOfInvulnerabilityState({
        spellId: command.spellId,
        casterId: command.casterId,
        casterLevel: command.casterLevel,
        origin: command.origin,
        castSequence: command.castSequence,
      });
    case "globe:evaluate":
      return evaluateGlobeEffect(command.input);
  }
}
