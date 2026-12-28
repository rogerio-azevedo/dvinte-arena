import type { InventoryItemInstance } from "@/lib/data/compendium/schema";
import type { MonsterDef } from "@/lib/data/srd/monster-def";
import { COMBAT_ROUND_SECONDS } from "@/lib/rules/transformation";
import {
  ARMOR_DRAGONSHAPE_MAX_DURATION_SECONDS,
  validateArmorOfDragonshapeInstance,
} from "./catalog";
import {
  canPersistDragonshapeActivationInContext,
  consumeArmorDailyCharge,
  getArmorDailyChargeState,
} from "./charges";
import {
  evaluateDragonshapeFormEligibility,
  type DragonshapeEligibilityActorInput,
} from "./forms";
import {
  DEFAULT_DRAGONSHAPE_ADJUDICATION_POLICY,
  evaluateDragonshapeEquipmentMeldGate,
  evaluateDragonshapeMultimorphGate,
  evaluateDragonshapeWarshaperPolicy,
  filterDragonshapeFormAbilities,
} from "./gates";
import { resolveArmorDragonshapeEnergyResistance } from "./resistance";
import {
  ARMOR_DRAGONSHAPE_SOURCE_KIND,
  type ArmorDragonshapeActiveTransformationContract,
  type ArmorDragonshapeDailyChargeLedger,
  type DragonshapeAbilityFilterResult,
  type DragonshapeActionCost,
  type DragonshapeAdjudicationPolicy,
  type DragonshapeBlocker,
  type DragonshapeEquipmentMeldEvaluation,
  type DragonshapeGameClockSnapshot,
  type DragonshapePersistenceCapabilities,
  type DragonshapeResistanceEvaluation,
  type DragonshapeWarshaperEvaluation,
} from "./types";

export const ARMOR_DRAGONSHAPE_SOURCE_LABEL_PT = "Armadura da Forma Dracônica" as const;

export interface ArmorDragonshapeActivationActorInput extends DragonshapeEligibilityActorInput {
  readonly actorId: string;
  readonly actorName: string;
  readonly hp: number;
  readonly isDead?: boolean;
  readonly isIncapacitated?: boolean;
  readonly warshaperLevel?: number;
  /**
   * Usos restantes da Forma Selvagem NORMAL do druida.
   * Presente apenas para demonstrar e garantir invariante: mesmo com `0`, a Armadura da Forma
   * Dracônica PODE ativar usando sua própria carga diária (e nunca decrementa este número).
   */
  readonly wildShapeUsesRemaining?: number;
  readonly activeDragonshape?: ArmorDragonshapeActiveTransformationContract | null;
}

export interface PlanArmorDragonshapeActivationInput {
  readonly actor: ArmorDragonshapeActivationActorInput;
  readonly equippedArmorInstance: InventoryItemInstance | null | undefined;
  readonly formId: string;
  readonly monster: MonsterDef;
  readonly ledger: ArmorDragonshapeDailyChargeLedger | null | undefined;
  readonly clock: DragonshapeGameClockSnapshot;
  readonly persistence: DragonshapePersistenceCapabilities;
  /** Resultado da checagem de ocupação/footprint 2D/3D (se false, bloqueia ANTES de gastar carga). */
  readonly hasValidSpace: boolean;
  readonly activationId: string;
  readonly idempotencyKey: string;
  readonly isMultimorphSwap?: boolean;
  readonly policy?: DragonshapeAdjudicationPolicy;
}

export type PlanArmorDragonshapeActivationResult =
  | {
      readonly ok: true;
      readonly activeState: ArmorDragonshapeActiveTransformationContract;
      readonly nextLedger: ArmorDragonshapeDailyChargeLedger;
      readonly activationAction: DragonshapeActionCost;
      readonly consumesWildShapeUse: false;
      readonly consumesArmorDailyCharge: boolean;
      readonly applyInitialHeal: boolean;
      readonly isMultimorphSwap: boolean;
      readonly abilityFilter: DragonshapeAbilityFilterResult;
      readonly meldGate: DragonshapeEquipmentMeldEvaluation;
      readonly warshaper: DragonshapeWarshaperEvaluation;
      readonly resistanceDuringForm: DragonshapeResistanceEvaluation;
    }
  | {
      readonly ok: false;
      readonly primaryBlocker: DragonshapeBlocker;
      readonly blockers: readonly DragonshapeBlocker[];
      /** Ledger preservado intacto em qualquer falha (nunca gasta carga se a validação falhar). */
      readonly nextLedger: ArmorDragonshapeDailyChargeLedger;
      readonly consumesWildShapeUse: false;
      readonly consumesArmorDailyCharge: false;
    };

/**
 * Planejamento puro, determinístico e fail-closed de uma ativação da Armadura da Forma Dracônica.
 *
 * Garantias centrais:
 * - Fonte separada `sourceKind: "armor-dragonshape"`.
 * - Nunca consome usos normais de Forma Selvagem (`consumesWildShapeUse: false`), inclusive
 *   quando `wildShapeUsesRemaining === 0`.
 * - Carga diária por `instanceId` só é consumida no final, após passar por TODOS os gates
 *   (persistência, vitalidade/ação, integridade da armadura, cor/porte/DV/familiaridade,
 *   Multiforme, idempotência e espaço/footprint).
 * - Nunca inventa sopro, talento Dragon Wild Shape, magias ou Ex/Su/Sp não autorizados.
 */
export function planArmorDragonshapeActivation(
  input: PlanArmorDragonshapeActivationInput,
): PlanArmorDragonshapeActivationResult {
  const safeLedger: ArmorDragonshapeDailyChargeLedger = input.ledger ?? {};
  const policy = input.policy ?? DEFAULT_DRAGONSHAPE_ADJUDICATION_POLICY;
  const fail = (
    primaryBlocker: DragonshapeBlocker,
    extraBlockers?: readonly DragonshapeBlocker[],
  ): PlanArmorDragonshapeActivationResult => ({
    ok: false,
    primaryBlocker,
    blockers: extraBlockers && extraBlockers.length > 0 ? extraBlockers : [primaryBlocker],
    nextLedger: safeLedger,
    consumesWildShapeUse: false,
    consumesArmorDailyCharge: false,
  });

  // 1) Guard de persistência da rota
  const persistGuard = canPersistDragonshapeActivationInContext(input.persistence);
  if (!persistGuard.allowed) {
    return fail({
      code: "unsafe-persistence-context",
      gate: "persistence",
      reasonPt: persistGuard.reasonPt,
    });
  }

  // 2) Gate de vitalidade e ação do ator
  if (input.actor.isDead || input.actor.hp <= 0 || input.actor.isIncapacitated) {
    return fail({
      code: "actor-incapacitated",
      gate: "action",
      reasonPt: `${input.actor.actorName} não pode gastar uma ação (${policy.activationAction}) para ativar a Armadura da Forma Dracônica enquanto incapacitado ou fora de combate.`,
    });
  }

  // 3) Já está na mesma forma dracônica
  if (input.actor.activeDragonshape?.formId === input.formId) {
    return fail({
      code: "already-in-same-form",
      gate: "actor",
      reasonPt: `${input.actor.actorName} já está na forma ${input.actor.activeDragonshape.formNamePt}.`,
    });
  }

  // 4) Elegibilidade completa (FS de classe, armadura equipada, allowlist 26, cor, porte, DV, familiaridade)
  const eligibility = evaluateDragonshapeFormEligibility({
    actor: input.actor,
    equippedArmorInstance: input.equippedArmorInstance,
    formId: input.formId,
    monster: input.monster,
    policy,
  });
  if (!eligibility.eligible || !eligibility.candidate || eligibility.hd === null) {
    return fail(
      eligibility.primaryBlocker ?? {
        code: "unknown-or-disallowed-form",
        gate: "allowlist",
        reasonPt: `Forma "${input.formId}" não elegível para a Armadura da Forma Dracônica.`,
      },
      eligibility.blockers,
    );
  }

  const armorCheck = validateArmorOfDragonshapeInstance(input.equippedArmorInstance);
  if (!armorCheck.valid || !armorCheck.variant || !armorCheck.instanceId) {
    return fail({
      code: "invalid-armor-instance",
      gate: "equipment",
      reasonPt: armorCheck.errorsPt[0] ?? "Instância inválida da Armadura da Forma Dracônica.",
    });
  }

  // 5) Gate de Multiforme (quando já está em forma dracônica e solicita troca)
  const wantsMultimorph = Boolean(input.isMultimorphSwap);
  let remainingDurationSeconds: number = ARMOR_DRAGONSHAPE_MAX_DURATION_SECONDS;
  let formRevision = 1;
  let activationId = input.activationId.trim() || `adragon:${input.actor.actorId}:${input.clock.elapsedSeconds}`;
  let applyInitialHeal = policy.initialHealPolicy === "wild-shape-rest-heal";
  let consumesArmorDailyCharge = true;

  if (wantsMultimorph) {
    const multimorphGate = evaluateDragonshapeMultimorphGate({
      active: input.actor.activeDragonshape,
      targetCandidate: eligibility.candidate,
      warshaperLevel: input.actor.warshaperLevel ?? 0,
      isCompanion: input.actor.isCompanion,
      policy,
    });
    if (!multimorphGate.allowed) {
      return fail({
        code: multimorphGate.code,
        gate: "multimorph",
        reasonPt: multimorphGate.reasonPt,
      });
    }
    remainingDurationSeconds = multimorphGate.preservedRemainingDurationSeconds;
    formRevision = input.actor.activeDragonshape!.formRevision + 1;
    activationId = input.actor.activeDragonshape!.activationId;
    applyInitialHeal = false; // Multiforme jamais cura novamente
    consumesArmorDailyCharge = false;
  } else {
    // 6) Disponibilidade da carga diária + replay guard ANTES de verificar consumo
    const existingRecord = safeLedger[armorCheck.instanceId];
    const cleanKey = input.idempotencyKey.trim();
    if (!cleanKey) {
      return fail({
        code: "invalid-armor-instance",
        gate: "daily-charge",
        reasonPt: "Chave de idempotência obrigatória para ativar a Armadura da Forma Dracônica.",
      });
    }
    if (existingRecord && existingRecord.lastIdempotencyKey === cleanKey) {
      return fail({
        code: "duplicate-idempotency-key",
        gate: "daily-charge",
        reasonPt: `Comando duplicado/replay bloqueado para a chave "${cleanKey}".`,
      });
    }
    const chargeState = getArmorDailyChargeState(safeLedger, input.equippedArmorInstance);
    if (!chargeState.available) {
      return fail({
        code: "daily-charge-exhausted",
        gate: "daily-charge",
        reasonPt: chargeState.reasonPt,
      });
    }
  }

  // 7) Gate espacial / footprint: bloqueia ANTES de consumir carga diária
  if (!input.hasValidSpace) {
    return fail({
      code: "no-space-for-size",
      gate: "space",
      reasonPt: `Sem espaço livre para assumir a forma ${eligibility.candidate.namePt} (${eligibility.candidate.size}); a carga diária não foi gasta.`,
    });
  }

  // 8) Filtro estrito Ex/Su/Sp, meld e Metamorfo de Guerra
  const abilityFilter = filterDragonshapeFormAbilities(input.monster);
  const meldGate = evaluateDragonshapeEquipmentMeldGate(policy);
  const warshaper = evaluateDragonshapeWarshaperPolicy(input.actor.warshaperLevel ?? 0, {
    isCompanion: input.actor.isCompanion,
    policy,
  });

  // 9) Consumo atômico da carga diária (somente em nova ativação; nunca em Multiforme)
  let nextLedger = safeLedger;
  if (consumesArmorDailyCharge) {
    const consumed = consumeArmorDailyCharge(safeLedger, {
      instance: input.equippedArmorInstance,
      clock: input.clock,
      context: input.persistence.context,
      activationId,
      idempotencyKey: input.idempotencyKey,
    });
    if (!consumed.ok) {
      return fail({
        code: consumed.code,
        gate: "daily-charge",
        reasonPt: consumed.errorPt,
      });
    }
    nextLedger = consumed.ledger;
  }

  const resistanceDuringForm = resolveArmorDragonshapeEnergyResistance({
    equippedArmorInstance: input.equippedArmorInstance,
    isArmorEquippedInArmorSlot: true,
    isArmorMelded: true,
    activeTransformationSourceKind: ARMOR_DRAGONSHAPE_SOURCE_KIND,
    policy,
  });

  const existingMorphicHp =
    wantsMultimorph && input.actor.activeDragonshape
      ? input.actor.activeDragonshape.morphicBodyHpBonusApplied
      : 0;
  const morphicBodyHpBonusApplied =
    existingMorphicHp > 0
      ? existingMorphicHp
      : warshaper.morphicBodyHpBonusPerHd * Math.max(1, Math.floor(input.actor.characterLevel));

  const activeState: ArmorDragonshapeActiveTransformationContract = Object.freeze({
    contractVersion: "armor-dragonshape-v1",
    activationId,
    formRevision,
    sourceKind: ARMOR_DRAGONSHAPE_SOURCE_KIND,
    sourceLabelPt: ARMOR_DRAGONSHAPE_SOURCE_LABEL_PT,
    armorInstanceId: armorCheck.instanceId,
    armorItemId: armorCheck.variant.itemId,
    color: armorCheck.variant.color,
    energyType: armorCheck.variant.energyType,
    formId: eligibility.candidate.formId,
    formNamePt: eligibility.candidate.namePt,
    formSize: eligibility.candidate.size,
    formHd: eligibility.hd,
    tokenId: eligibility.candidate.tokenId,
    tokenUrl: eligibility.candidate.tokenUrl,
    totalDurationSeconds: ARMOR_DRAGONSHAPE_MAX_DURATION_SECONDS,
    remainingDurationSeconds,
    activationAction: policy.activationAction,
    revertAction: policy.revertAction,
    consumesWildShapeUse: false,
    consumesArmorDailyCharge: true,
    initialHealApplied: wantsMultimorph
      ? Boolean(input.actor.activeDragonshape?.initialHealApplied)
      : applyInitialHeal,
    equipmentMelds: true,
    armorItselfInheritsWild: false,
    armorResistanceActiveWhileMelded: meldGate.armorResistanceActiveWhileMelded,
    allowsNormalSpellcasting: false,
    canVoluntarilyRevert: true,
    dispellable: policy.dispelPolicy === "magic-item-suppressible-1d4-rounds",
    suppressedInAntimagicField: true,
    isSuppressedByAntimagic: false,
    allowedAnimationClips: eligibility.candidate.allowedAnimationClips,
    forbiddenAnimationClips: eligibility.candidate.forbiddenAnimationClips,
    grantedAbilities: abilityFilter.grantedSpecs,
    speedFeet: input.monster.speed,
    ...(input.monster.flySpeed !== undefined ? { flySpeedFeet: input.monster.flySpeed } : {}),
    ...(input.monster.flyManeuverability
      ? { flyManeuverability: input.monster.flyManeuverability }
      : {}),
    reachFeet: input.monster.reachFeet + warshaper.morphicReachBonusFeet,
    naturalArmor: input.monster.naturalArmor,
    morphicBodyHpBonusApplied,
    policySnapshot: policy,
  });

  return {
    ok: true,
    activeState,
    nextLedger,
    activationAction: policy.activationAction,
    consumesWildShapeUse: false,
    consumesArmorDailyCharge,
    applyInitialHeal,
    isMultimorphSwap: wantsMultimorph,
    abilityFilter,
    meldGate,
    warshaper,
    resistanceDuringForm,
  };
}

export type DragonshapeRevertTrigger =
  | "voluntary"
  | "duration-expired"
  | "death"
  | "antimagic-suppression";

export interface ArmorDragonshapeRevertPlan {
  readonly reverted: boolean;
  readonly trigger: DragonshapeRevertTrigger;
  readonly actionCost: DragonshapeActionCost | "none";
  readonly restoresExactBaseSnapshot: boolean;
  readonly removeMorphicBodyHpBonus: number;
  /** Invariante: reverter/expirar/morrer/AMF NUNCA devolve a carga diária gasta. */
  readonly refundsArmorDailyCharge: false;
  /** Invariante: reverter NUNCA altera os usos normais de Forma Selvagem. */
  readonly modifiesWildShapeUses: false;
  /** Invariante: reverter NUNCA concede cura extra. */
  readonly grantsHealOnRevert: false;
  readonly nextActiveState: ArmorDragonshapeActiveTransformationContract | null;
  readonly reasonPt: string;
}

/**
 * Planeja o retorno à forma natural (voluntário, fim das 7h, morte ou supressão em AMF)
 * garantindo restauração exata sem drift de PV, sem devolução de carga e sem tocar FS normal.
 */
export function planArmorDragonshapeRevert(
  activeState: ArmorDragonshapeActiveTransformationContract | null | undefined,
  trigger: DragonshapeRevertTrigger,
): ArmorDragonshapeRevertPlan {
  if (!activeState) {
    return {
      reverted: false,
      trigger,
      actionCost: "none",
      restoresExactBaseSnapshot: false,
      removeMorphicBodyHpBonus: 0,
      refundsArmorDailyCharge: false,
      modifiesWildShapeUses: false,
      grantsHealOnRevert: false,
      nextActiveState: null,
      reasonPt: "Nenhuma transformação ativa da Armadura da Forma Dracônica para reverter.",
    };
  }

  if (trigger === "antimagic-suppression") {
    return {
      reverted: false,
      trigger,
      actionCost: "none",
      restoresExactBaseSnapshot: true,
      removeMorphicBodyHpBonus: activeState.morphicBodyHpBonusApplied,
      refundsArmorDailyCharge: false,
      modifiesWildShapeUses: false,
      grantsHealOnRevert: false,
      nextActiveState: Object.freeze({
        ...activeState,
        isSuppressedByAntimagic: true,
      }),
      reasonPt:
        "Transformação dracônica temporariamente suprimida em Campo Antimagia; o relógio continua correndo e a carga diária permanece gasta.",
    };
  }

  const reasonByTrigger: Record<Exclude<DragonshapeRevertTrigger, "antimagic-suppression">, string> = {
    voluntary: `Retorno voluntário da forma ${activeState.formNamePt} (ação ${activeState.revertAction}); snapshot base restaurado e carga diária mantida gasta.`,
    "duration-expired": `Duração máxima de 7 horas (25.200 s) expirada na forma ${activeState.formNamePt}; retorno automático ao snapshot base.`,
    death: `Morte encerra a forma ${activeState.formNamePt} e restaura a forma natural sem recarregar o item.`,
  };

  return {
    reverted: true,
    trigger,
    actionCost: trigger === "voluntary" ? activeState.revertAction : "none",
    restoresExactBaseSnapshot: true,
    removeMorphicBodyHpBonus: activeState.morphicBodyHpBonusApplied,
    refundsArmorDailyCharge: false,
    modifiesWildShapeUses: false,
    grantsHealOnRevert: false,
    nextActiveState: null,
    reasonPt: reasonByTrigger[trigger],
  };
}

/**
 * Avança o relógio de tempo de jogo (segundos) da forma dracônica ativa (máximo 7h = 25.200 s).
 * Em combate: 6 segundos por rodada; fora de combate: minutos/horas narrativos.
 * Pausar a sessão ou recarregar a página (F5) nunca avança este relógio (`elapsedSeconds <= 0`).
 */
export function tickArmorDragonshapeDuration(
  activeState: ArmorDragonshapeActiveTransformationContract | null | undefined,
  elapsedSeconds: number,
): {
  readonly next: ArmorDragonshapeActiveTransformationContract | null;
  readonly expired: boolean;
  readonly revertPlan: ArmorDragonshapeRevertPlan | null;
} {
  if (!activeState) {
    return { next: null, expired: false, revertPlan: null };
  }
  if (!Number.isFinite(elapsedSeconds) || elapsedSeconds <= 0) {
    return { next: activeState, expired: false, revertPlan: null };
  }
  const remaining = Math.max(0, activeState.remainingDurationSeconds - Math.floor(elapsedSeconds));
  if (remaining <= 0) {
    return {
      next: null,
      expired: true,
      revertPlan: planArmorDragonshapeRevert(activeState, "duration-expired"),
    };
  }
  return {
    next: Object.freeze({
      ...activeState,
      remainingDurationSeconds: remaining,
    }),
    expired: false,
    revertPlan: null,
  };
}

/**
 * Bloqueia vestir, desequipar ou trocar a armadura fundida enquanto a transformação dracônica
 * está ativa (protege contra dup/bypass de equipamento enquanto melded).
 */
export function canUnequipOrSwapArmorDuringDragonshape(
  activeState: ArmorDragonshapeActiveTransformationContract | null | undefined,
  targetArmorInstanceId?: string | null,
): { readonly allowed: boolean; readonly blocker: DragonshapeBlocker | null } {
  if (!activeState || activeState.isSuppressedByAntimagic) {
    return { allowed: true, blocker: null };
  }
  if (
    !targetArmorInstanceId ||
    targetArmorInstanceId === activeState.armorInstanceId
  ) {
    return {
      allowed: false,
      blocker: {
        code: "armor-removal-blocked-while-transformed",
        gate: "meld",
        reasonPt:
          "Não é possível remover, trocar ou equipar outra armadura enquanto a Armadura da Forma Dracônica está fundida na forma ativa; reverta à forma natural primeiro.",
      },
    };
  }
  return {
    allowed: false,
    blocker: {
      code: "armor-removal-blocked-while-transformed",
      gate: "meld",
      reasonPt:
        "O slot de armadura está bloqueado enquanto a transformação dracônica está ativa; reverta à forma natural antes de trocar de armadura.",
    },
  };
}

/** Formata duração restante em tempo de jogo legível em PT-BR (horas/minutos/rodadas). */
export function formatDragonshapeDurationPt(remainingSeconds: number): string {
  const sec = Math.max(0, Math.floor(remainingSeconds));
  if (sec >= 3600) {
    const hours = Math.floor(sec / 3600);
    const mins = Math.floor((sec % 3600) / 60);
    return mins > 0 ? `${hours}h ${mins}min` : `${hours}h`;
  }
  if (sec >= 60) {
    const mins = Math.floor(sec / 60);
    const remSec = sec % 60;
    return remSec > 0 ? `${mins}min ${remSec}s` : `${mins}min`;
  }
  const rounds = Math.ceil(sec / COMBAT_ROUND_SECONDS);
  return `${rounds} rod. (${sec}s)`;
}
