import { applyActiveEffect, hasCondition } from "../../conditions";
import { EFFECT_ROUND_SECONDS } from "../../effect-duration";
import type { CombatEvent, CombatRuleVersion, CombatState, Combatant } from "../../types";
import {
  applyP6ConBonusHp,
  applyP6TempHpGrant,
  buildP6ActiveEffect,
  buildP6DurationSchedule,
  computeP6ConBonusHpDelta,
  computeP6TempHpGrant,
  createP6RageConcentrationState,
  evaluateP6CounterDispelInteraction,
} from "./clock-and-effects";
import {
  validateP6CastingImpediments,
  validateP6ExactSlotOrigin,
} from "./slot-metamagic";
import {
  P6_CATALOG_SPELL_DEFS,
  P6_MASS_BUFF_SPECS,
  canonicalizeP6MassBuffSpellId,
  getP6SpellSpec,
  isP6ExcludedAlreadyFunctionalId,
} from "./specs";
import { projectP6LiveSheetBridge } from "./stacking-and-sheet";
import { resolveP6Targets } from "./targeting";
import {
  P6_EXCLUDED_ALREADY_FUNCTIONAL_IDS,
  P6_MASS_BUFFS_CONTRACT_VERSION,
  P6_MASS_BUFF_SPELL_IDS,
  type P6AuthoritativeRollOutcome,
  type P6CastPlan,
  type P6CastRequest,
  type P6CastResolution,
  type P6ConHpAdjustment,
  type P6PreflightResult,
  type P6ProjectedPlan,
  type P6ProjectedResolution,
  type P6RejectionCode,
  type P6RollRequirement,
  type P6SlotDebitProposal,
  type P6TargetResolutionOutcome,
  type P6TempHpGrant,
  type P6ViewerRole,
} from "./types";

/**
 * Estado explícito de governança desta fatia P6-BUFFS:
 * - Zero alterações em arquivos compartilhados (`engine.ts`, `effects.ts`, `types.ts`,
 *   `effective-sheet.ts`, `catalog.ts`, `runtime-contract.ts`, UI, store, CSV ou DB).
 * - Selo do compêndio preservado intacto (`reference`).
 * - Pronto para ligação controlada pelo integrador serial.
 */
export const P6_MASS_BUFFS_INTEGRATION_STATUS = Object.freeze({
  contractVersion: P6_MASS_BUFFS_CONTRACT_VERSION,
  runtimeRegistered: false as const,
  catalogPromoted: false as const,
  honestCatalogSupport: "reference" as const,
  newSpellIds: P6_MASS_BUFF_SPELL_IDS,
  excludedAlreadyFunctionalIds: P6_EXCLUDED_ALREADY_FUNCTIONAL_IDS,
  requiresAuthoritativeRolls: true as const,
  mutatesSharedEngineDirectly: false as const,
});

/**
 * Manifesto cirúrgico para o integrador serial conectar o lote P6-BUFFS sem duplicar regras.
 */
export const P6_SERIAL_INTEGRATION_MANIFEST = Object.freeze({
  contractVersion: P6_MASS_BUFFS_CONTRACT_VERSION,
  sharedFilesToWireSerially: [
    {
      file: "lib/rules/spells/canonical-id.ts",
      changePt: "Registrar P6_MASS_BUFF_ALIASES para os 11 IDs canônicos (excluindo `aid`, já presente).",
    },
    {
      file: "lib/rules/spells/catalog.ts",
      changePt: "Exportar `P6_MASS_BUFF_SPELL_IDS` e acrescentar `P6_CATALOG_SPELL_DEFS` mantendo `support: 'reference'`.",
    },
    {
      file: "lib/rules/spells/effects.ts",
      changePt: "Declarar discriminante de integração (`p6MassBuffMechanic`) ou `tempHpFlat` / `tempHpMaxCl` / multi-alvo explícito sem duplicar regras.",
    },
    {
      file: "lib/rules/types.ts & lib/rules/ability-breakdown.ts & lib/rules/checks.ts & lib/rules/stat-breakdowns.ts",
      changePt: "Adicionar suporte a `abilityMoraleBonus` (Fúria magia), `willSaveBonus` isolado, `grantsFearImmunity` (Heroísmo Maior), deduplicação cross-caster de penalidade da mesma magia (`crushing-despair`) e não-duplicação de −2 CA entre `spell:rage` e condição `raging`.",
    },
    {
      file: "lib/rules/effect-duration.ts & lib/rules/ability-damage.ts",
      changePt: "Adicionar `spell:heroism-greater` a `TEMP_HP_EFFECT_SPEC_IDS` (`spell:virtue` já existe) e conectar ajuste reversível de PV derivado de CON (`bears-endurance-mass` e `rage`).",
    },
    {
      file: "lib/rules/effective-sheet.ts",
      changePt: "Incluir `spell:good-hope` (+2 moral), `spell:heroism-greater` (+4 moral + imunidade a medo) e `spell:crushing-despair` (−2) em `buildEffectiveSkills` e `capabilities.immunitiesPt`.",
    },
    {
      file: "lib/rules/spells/metamagic.ts",
      changePt: "Permitir `extend-spell` nos 10 elegíveis (bloqueando `rage`), manter `persistent-spell` fail-closed nos 11 e avaliar inclusão futura em `SCENE_BUFFS` apenas para os 6 divinos seguros (`bears/bulls/cats/eagles/owls-mass`, `virtue`).",
    },
    {
      file: "lib/rules/combat/engine.ts & lib/rules/spells/runtime-contract.ts & lib/rules/spells/coverage-matrix.ts",
      changePt: "Ligar preflight/plan/resolve de `p6-mass-buffs/runtime-adapter.ts` (incluindo cone 30 pés sem filtrar aliados, contramágica/dissipação mútua `good-hope` <-> `crushing-despair`, concentração + 1 rod/NC de `rage` e teto 20 PV temp em `heroism-greater`), preservando badge `reference` até QA real.",
    },
  ] as const,
});

function fnv1aHex(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= code ^ (i & 0xff);
    h2 = Math.imul(h2, 0x01000193);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, "0")}${(h2 >>> 0).toString(16).padStart(8, "0")}`;
}

export function computeP6ReplayFingerprint(payload: unknown): string {
  return `p6b:${fnv1aHex(JSON.stringify(payload))}`;
}

function deepFreeze<T>(value: T): Readonly<T> {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const key of Object.keys(value as Record<string, unknown>)) {
      deepFreeze((value as Record<string, unknown>)[key]);
    }
  }
  return value;
}

function isActionAlreadyApplied(
  actionId: string,
  appliedActionIds?: ReadonlySet<string> | readonly string[],
): boolean {
  if (!appliedActionIds) return false;
  if (appliedActionIds instanceof Set) return appliedActionIds.has(actionId);
  return (appliedActionIds as readonly string[]).includes(actionId);
}

/**
 * Preflight 100% puro e livre de efeitos colaterais para todas as 11 magias P6-BUFFS.
 * Valida: identidade inédita (rejeita `aid` já existente), idempotência por `actionId`,
 * origem exata do espaço (sem fallback legado), metamagia/DMM, impedimentos de conjuração,
 * alcance/geometria/dispersão 3D <= 30 pés/cone sem poupar aliados, percepção e agenda de duração.
 */
export function preflightP6MassBuffCast(
  state: CombatState,
  request: P6CastRequest,
  opts: { requireRuntimeExecutableEntry?: boolean } = {},
): P6PreflightResult {
  if (!request.actionId || !request.actionId.trim()) {
    return {
      ok: false,
      code: "ILLEGAL_ACTION_STATE",
      errorPt: "actionId é obrigatório para rastreabilidade e idempotência.",
    };
  }
  if (isActionAlreadyApplied(request.actionId, request.appliedActionIds)) {
    return {
      ok: false,
      code: "DUPLICATE_ACTION",
      errorPt: `Ação '${request.actionId}' já foi aplicada anteriormente.`,
    };
  }

  const canonical = canonicalizeP6MassBuffSpellId(request.spellId);
  if (isP6ExcludedAlreadyFunctionalId(canonical)) {
    return {
      ok: false,
      code: "EXCLUDED_ALREADY_FUNCTIONAL",
      errorPt: `'${canonical}' já está ativa no motor padrão (PHASE5_SPELL_IDS) e foi excluída do lote P6-BUFFS.`,
    };
  }

  const spec = getP6SpellSpec(canonical);
  if (!spec) {
    return {
      ok: false,
      code: "UNKNOWN_SPELL",
      errorPt: `Magia '${request.spellId}' não pertence ao lote P6-BUFFS.`,
    };
  }

  const actor = state.combatants.find((c) => c.id === request.actorId);
  if (!actor) {
    return {
      ok: false,
      code: "ACTOR_NOT_FOUND",
      errorPt: `Conjurador '${request.actorId}' não encontrado no estado.`,
    };
  }

  const slotResult = validateP6ExactSlotOrigin(actor, spec, request.origin, opts);
  if (!slotResult.ok) {
    return slotResult;
  }

  const impedimentResult = validateP6CastingImpediments(
    state,
    actor,
    spec,
    slotResult.origin.castingTimeKind,
    { allowOutOfTurnPreview: request.allowOutOfTurnPreview },
  );
  if (!impedimentResult.ok) {
    return impedimentResult;
  }

  const targetResult = resolveP6Targets(
    state,
    actor,
    spec,
    request.targeting,
    slotResult.origin.casterLevel,
    slotResult.origin.spellSaveDc,
  );
  if (!targetResult.ok) {
    return targetResult;
  }

  const duration = buildP6DurationSchedule(
    spec,
    slotResult.origin.casterLevel,
    slotResult.origin.effectiveMetamagic,
  );

  const gmAdjudicationNotes: string[] = [];
  if (spec.numericEffect.countersAndDispelsSpellId) {
    gmAdjudicationNotes.push(
      `Dissipação ativa sobre alvos afetados por '${spec.numericEffect.countersAndDispelsSpellId}' é automática; contramágica reativa (ação preparada fora de turno) permanece sob arbitragem do Mestre.`,
    );
  }
  if (spec.id === "rage") {
    gmAdjudicationNotes.push(
      "Manutenção de concentração a cada rodada consome ação padrão; ao cessar concentração, o efeito persiste por +1 rodada/NC sem causar fadiga.",
    );
  }
  if (spec.id === "bears-endurance-mass") {
    gmAdjudicationNotes.push(
      "PV ganhos por aumento temporário de CON não são PV temporários e são perdidos quando o efeito termina ou é dissipado.",
    );
  }

  return {
    ok: true,
    spell: spec,
    origin: slotResult.origin,
    rangeFeet: targetResult.rangeFeet,
    maxTargets: targetResult.maxTargets,
    targets: targetResult.targets,
    duration,
    requiresDeafnessCheck: impedimentResult.requiresDeafnessCheck,
    gmAdjudicationNotes,
  };
}

/**
 * Planeja a conjuração sem chamar `Math.random()` nem mutar estado.
 * Produz `P6CastPlan` congelado com `replayFingerprint` determinístico e lista exata
 * de rolagens autoritativas pendentes (surdez 20%, RM por alvo, TR por alvo).
 */
export function planP6MassBuffCast(
  state: CombatState,
  request: P6CastRequest,
  opts: { requireRuntimeExecutableEntry?: boolean } = {},
): { ok: true; plan: Readonly<P6CastPlan> } | { ok: false; code: P6RejectionCode; errorPt: string } {
  const preflight = preflightP6MassBuffCast(state, request, opts);
  if (!preflight.ok) return preflight;

  const requiredRolls: P6RollRequirement[] = [];

  if (preflight.requiresDeafnessCheck) {
    requiredRolls.push({
      rollId: `deaf:${request.actionId}:${request.actorId}`,
      kind: "verbal-deafness",
      actorId: request.actorId,
      dieSides: 100,
      dc: 21,
      visibility: "public",
      descriptionPt: `Falha verbal por Surdez (20%, sucesso em 21–100 no d100) para ${preflight.spell.namePt}.`,
    });
  }

  for (const target of preflight.targets) {
    if (target.status !== "eligible") continue;
    const visibility = target.perceivedByCaster ? "public" : "host-private";
    if (target.requiresSrCheck) {
      requiredRolls.push({
        rollId: `sr:${request.actionId}:${target.targetId}`,
        kind: "spell-resistance",
        actorId: request.actorId,
        targetId: target.targetId,
        dieSides: 20,
        dc: target.spellResistanceValue,
        spellResistance: target.spellResistanceValue,
        casterLevel: preflight.origin.casterLevel,
        visibility,
        descriptionPt: `Teste de NC (${preflight.origin.casterLevel}) contra RM ${target.spellResistanceValue} de ${target.targetName}.`,
      });
    }
    if (target.requiresSave && target.saveType && target.saveDc !== undefined) {
      requiredRolls.push({
        rollId: `save:${request.actionId}:${target.targetId}`,
        kind: "saving-throw",
        actorId: target.targetId,
        targetId: target.targetId,
        dieSides: 20,
        dc: target.saveDc,
        saveType: target.saveType,
        visibility,
        descriptionPt: `Teste de Resistência (${target.saveType.toUpperCase()} CD ${target.saveDc}) de ${target.targetName} contra ${preflight.spell.namePt}.`,
      });
    }
  }

  const fingerprintPayload = {
    v: P6_MASS_BUFFS_CONTRACT_VERSION,
    actionId: request.actionId,
    stateRevision: request.stateRevision,
    casterId: request.actorId,
    spellId: preflight.spell.id,
    origin: {
      castingMode: preflight.origin.castingMode,
      progressionId: preflight.origin.progressionId,
      listId: preflight.origin.listId,
      slotCircle: preflight.origin.slotCircle,
      preparedEntryId: preflight.origin.preparedEntryId ?? null,
      casterLevel: preflight.origin.casterLevel,
      spellSaveDc: preflight.origin.spellSaveDc,
      metamagic: preflight.origin.effectiveMetamagic?.featId ?? null,
      paidWithDmm: preflight.origin.effectiveMetamagic?.paidWithDmm ?? false,
    },
    targets: preflight.targets.map((t) => ({
      id: t.targetId,
      status: t.status,
      sr: t.requiresSrCheck ? t.spellResistanceValue : 0,
      save: t.requiresSave ? `${t.saveType}:${t.saveDc}` : null,
      opp: t.existingOpposingEffectIds,
    })),
    durationRounds: preflight.duration.durationRounds,
    durationKind: preflight.duration.durationKind,
  };

  const plan: P6CastPlan = {
    contractVersion: P6_MASS_BUFFS_CONTRACT_VERSION,
    actionId: request.actionId,
    stateRevision: request.stateRevision,
    replayFingerprint: computeP6ReplayFingerprint(fingerprintPayload),
    casterId: request.actorId,
    spell: preflight.spell,
    origin: preflight.origin,
    rangeFeet: preflight.rangeFeet,
    maxTargets: preflight.maxTargets,
    targets: preflight.targets,
    duration: preflight.duration,
    requiredRolls,
    gmAdjudicationNotes: preflight.gmAdjudicationNotes,
    visibility: "host-private",
  };

  return { ok: true, plan: deepFreeze(plan) };
}

/**
 * Projeção de plano por audiência: para `"player"`, oculta integralmente alvos e pedidos
 * de rolagem marcados `host-private` (jamais vaza presença de criatura invisível no cone).
 */
export function projectP6PlanForViewer(
  plan: Readonly<P6CastPlan>,
  viewerRole: P6ViewerRole,
): P6ProjectedPlan {
  if (viewerRole === "gm") {
    return {
      contractVersion: plan.contractVersion,
      actionId: plan.actionId,
      spellId: plan.spell.id,
      casterId: plan.casterId,
      viewerRole: "gm",
      visibleTargets: plan.targets,
      requiredRolls: plan.requiredRolls,
      hasOnlyHiddenPendingRolls: false,
      hiddenTargetCount: plan.targets.filter((t) => !t.perceivedByCaster).length,
    };
  }

  const visibleTargets = plan.targets.filter((t) => t.perceivedByCaster);
  const visibleRolls = plan.requiredRolls.filter((r) => r.visibility === "public");
  const hasOnlyHiddenPendingRolls =
    plan.requiredRolls.length > 0 && visibleRolls.length === 0;

  return {
    contractVersion: plan.contractVersion,
    actionId: plan.actionId,
    spellId: plan.spell.id,
    casterId: plan.casterId,
    viewerRole: "player",
    visibleTargets,
    requiredRolls: visibleRolls,
    hasOnlyHiddenPendingRolls,
  };
}

/**
 * Resolve o plano P6-BUFFS de maneira 100% determinística usando exclusivamente
 * os resultados de rolagem autoritativos injetados (zero `Math.random()`, zero mutação in-place).
 */
export function resolveP6MassBuffCast(
  state: CombatState,
  plan: Readonly<P6CastPlan>,
  rollOutcomes: readonly P6AuthoritativeRollOutcome[] = [],
  opts: {
    expectedFingerprint?: string;
    rulesVersion?: CombatRuleVersion;
    consumedRollSourceIds?: ReadonlySet<string> | readonly string[];
  } = {},
): P6CastResolution {
  const reject = (errorCode: P6CastResolution["errorCode"], errorPt: string): P6CastResolution => ({
    contractVersion: P6_MASS_BUFFS_CONTRACT_VERSION,
    status: "rejected",
    actionId: plan.actionId,
    stateRevision: plan.stateRevision,
    replayFingerprint: plan.replayFingerprint,
    spellId: plan.spell.id,
    casterId: plan.casterId,
    shouldSpendSlot: false,
    slotDebit: null,
    targetOutcomes: [],
    activeEffectsToApply: [],
    effectsToDispel: [],
    tempHpGrants: [],
    conHpAdjustments: [],
    events: [],
    consumedRollSourceIds: [],
    gmAdjudicationNotes: plan.gmAdjudicationNotes,
    errorCode,
    errorPt,
    visibility: "host-private",
  });

  if (opts.expectedFingerprint && opts.expectedFingerprint !== plan.replayFingerprint) {
    return reject("PLAN_FINGERPRINT_MISMATCH", "Fingerprint do plano congelado diverge.");
  }

  // Valida unicidade e não reutilização de rollSourceIds
  const priorConsumed =
    opts.consumedRollSourceIds instanceof Set
      ? opts.consumedRollSourceIds
      : new Set(opts.consumedRollSourceIds ?? []);
  const seenSources = new Set<string>();
  const outcomeByRollId = new Map<string, P6AuthoritativeRollOutcome>();

  for (const out of rollOutcomes) {
    if (!out.rollSourceId || seenSources.has(out.rollSourceId) || priorConsumed.has(out.rollSourceId)) {
      return reject(
        "DUPLICATE_ROLL_SOURCE",
        `Fonte de rolagem '${out.rollSourceId}' duplicada ou já consumida.`,
      );
    }
    seenSources.add(out.rollSourceId);
    outcomeByRollId.set(out.rollId, out);
  }

  const slotDebit: P6SlotDebitProposal = {
    casterId: plan.casterId,
    castingMode: plan.origin.castingMode,
    progressionId: plan.origin.progressionId,
    slotCircle: plan.origin.slotCircle,
    ...(plan.origin.preparedEntryId ? { preparedEntryId: plan.origin.preparedEntryId } : {}),
    turnUndeadSpent: plan.origin.turnUndeadCost,
    castingTimeKind: plan.origin.castingTimeKind,
  };

  const usedRollSources: string[] = [];

  // 1. Gate de Surdez (20% falha verbal) — se falhar, gasta espaço e ação sem aplicar efeitos!
  const deafReq = plan.requiredRolls.find((r) => r.kind === "verbal-deafness");
  if (deafReq) {
    const deafOutcome = outcomeByRollId.get(deafReq.rollId);
    if (!deafOutcome) {
      return reject(
        "MISSING_ROLL_OUTCOME",
        `Rolagem obrigatória ausente: '${deafReq.rollId}'.`,
      );
    }
    usedRollSources.push(deafOutcome.rollSourceId);
    const failedVerbal = !deafOutcome.passed || deafOutcome.naturalRoll <= 20;
    if (failedVerbal) {
      return {
        contractVersion: P6_MASS_BUFFS_CONTRACT_VERSION,
        status: "spell-failed-deafness",
        actionId: plan.actionId,
        stateRevision: plan.stateRevision,
        replayFingerprint: plan.replayFingerprint,
        spellId: plan.spell.id,
        casterId: plan.casterId,
        shouldSpendSlot: true,
        slotDebit,
        targetOutcomes: [],
        activeEffectsToApply: [],
        effectsToDispel: [],
        tempHpGrants: [],
        conHpAdjustments: [],
        events: [
          {
            type: "cast",
            actorId: plan.casterId,
            message: `Falha verbal por Surdez (${deafOutcome.naturalRoll}%): ${plan.spell.namePt} é perdida e o espaço é consumido.`,
          },
        ],
        consumedRollSourceIds: usedRollSources,
        gmAdjudicationNotes: plan.gmAdjudicationNotes,
        visibility: "host-private",
      };
    }
  }

  const targetOutcomes: P6TargetResolutionOutcome[] = [];
  const activeEffectsToApply: { targetId: string; effect: ReturnType<typeof buildP6ActiveEffect> }[] = [];
  const effectsToDispel: { targetId: string; effectIds: readonly string[] }[] = [];
  const tempHpGrants: P6TempHpGrant[] = [];
  const conHpAdjustments: P6ConHpAdjustment[] = [];
  const events: (Omit<CombatEvent, "seq"> & { hiddenFromPlayers?: boolean })[] = [];
  const rageEffectIdsByTarget: Record<string, string> = {};

  events.push({
    type: "cast",
    actorId: plan.casterId,
    message: `Conjura ${plan.spell.namePt} (NC ${plan.origin.casterLevel}, ${plan.duration.labelPt}).`,
  });

  const rulesVersion = opts.rulesVersion ?? state.rulesVersion ?? "checks-v3";

  for (let idx = 0; idx < plan.targets.length; idx += 1) {
    const tPlan = plan.targets[idx]!;
    const targetUnit = state.combatants.find((c) => c.id === tPlan.targetId);
    const hidden = !tPlan.perceivedByCaster;

    if (!targetUnit) {
      targetOutcomes.push({
        targetId: tPlan.targetId,
        targetName: tPlan.targetName,
        perceivedByCaster: tPlan.perceivedByCaster,
        outcome: "no-effect",
        reasonPt: "Alvo não encontrado no momento da resolução.",
        dispelledEffectIds: [],
      });
      continue;
    }

    if (tPlan.status === "suppressed-antimagic") {
      targetOutcomes.push({
        targetId: tPlan.targetId,
        targetName: tPlan.targetName,
        perceivedByCaster: tPlan.perceivedByCaster,
        outcome: "suppressed-antimagic",
        reasonPt: tPlan.reasonPt ?? "Suprimido por Campo Antimagia.",
        dispelledEffectIds: [],
      });
      events.push({
        type: "info",
        actorId: plan.casterId,
        targetId: tPlan.targetId,
        message: tPlan.reasonPt ?? `Campo Antimagia suprime ${plan.spell.namePt} sobre ${tPlan.targetName}.`,
        ...(hidden ? { hiddenFromPlayers: true } : {}),
      });
      continue;
    }

    if (
      tPlan.status === "immune-mind-affecting" ||
      tPlan.status === "immune-spell-immunity" ||
      tPlan.status === "ineligible-non-living" ||
      tPlan.status === "ineligible-unwilling"
    ) {
      targetOutcomes.push({
        targetId: tPlan.targetId,
        targetName: tPlan.targetName,
        perceivedByCaster: tPlan.perceivedByCaster,
        outcome: "immune",
        reasonPt: tPlan.reasonPt ?? "Alvo imune ou inelegível.",
        dispelledEffectIds: [],
      });
      events.push({
        type: "info",
        actorId: plan.casterId,
        targetId: tPlan.targetId,
        message: tPlan.reasonPt ?? `${tPlan.targetName} não é afetado por ${plan.spell.namePt}.`,
        ...(hidden ? { hiddenFromPlayers: true } : {}),
      });
      continue;
    }

    if (tPlan.status === "no-con-score") {
      targetOutcomes.push({
        targetId: tPlan.targetId,
        targetName: tPlan.targetName,
        perceivedByCaster: tPlan.perceivedByCaster,
        outcome: "no-effect",
        reasonPt: tPlan.reasonPt ?? "Alvo sem valor de Constituição.",
        dispelledEffectIds: [],
      });
      events.push({
        type: "info",
        actorId: plan.casterId,
        targetId: tPlan.targetId,
        message: tPlan.reasonPt ?? `${tPlan.targetName} não possui Constituição e não recebe bônus.`,
        ...(hidden ? { hiddenFromPlayers: true } : {}),
      });
      continue;
    }

    // 2. Resistência à Magia (SR)
    if (tPlan.requiresSrCheck) {
      const srRollId = `sr:${plan.actionId}:${tPlan.targetId}`;
      const srOutcome = outcomeByRollId.get(srRollId);
      if (!srOutcome) {
        return reject("MISSING_ROLL_OUTCOME", `Rolagem de RM ausente para '${tPlan.targetId}'.`);
      }
      usedRollSources.push(srOutcome.rollSourceId);
      const penetrated = srOutcome.passed && srOutcome.total >= tPlan.spellResistanceValue;
      if (!penetrated) {
        targetOutcomes.push({
          targetId: tPlan.targetId,
          targetName: tPlan.targetName,
          perceivedByCaster: tPlan.perceivedByCaster,
          outcome: "resisted-sr",
          reasonPt: `RM ${tPlan.spellResistanceValue} resistiu (${srOutcome.total}).`,
          dispelledEffectIds: [],
        });
        events.push({
          type: "info",
          actorId: plan.casterId,
          targetId: tPlan.targetId,
          message: `Resistência à Magia (${tPlan.spellResistanceValue}) de ${tPlan.targetName} bloqueia ${plan.spell.namePt}.`,
          ...(hidden ? { hiddenFromPlayers: true } : {}),
        });
        continue;
      }
    }

    // 3. Teste de Resistência (Will/Fort)
    if (tPlan.requiresSave && tPlan.saveType && tPlan.saveDc !== undefined) {
      const saveRollId = `save:${plan.actionId}:${tPlan.targetId}`;
      const saveOutcome = outcomeByRollId.get(saveRollId);
      if (!saveOutcome) {
        return reject("MISSING_ROLL_OUTCOME", `Rolagem de TR ausente para '${tPlan.targetId}'.`);
      }
      usedRollSources.push(saveOutcome.rollSourceId);
      const saved =
        saveOutcome.naturalRoll === 20 ||
        (saveOutcome.naturalRoll !== 1 && saveOutcome.passed && saveOutcome.total >= tPlan.saveDc);
      if (saved) {
        targetOutcomes.push({
          targetId: tPlan.targetId,
          targetName: tPlan.targetName,
          perceivedByCaster: tPlan.perceivedByCaster,
          outcome: "saved",
          reasonPt: `Passou no TR de ${tPlan.saveType.toUpperCase()} (${saveOutcome.total} vs CD ${tPlan.saveDc}).`,
          dispelledEffectIds: [],
        });
        events.push({
          type: "save",
          actorId: plan.casterId,
          targetId: tPlan.targetId,
          saveType: tPlan.saveType,
          dc: tPlan.saveDc,
          total: saveOutcome.total,
          message: `${tPlan.targetName} resiste a ${plan.spell.namePt} (${tPlan.saveType.toUpperCase()} ${saveOutcome.total} vs CD ${tPlan.saveDc}).`,
          ...(hidden ? { hiddenFromPlayers: true } : {}),
        });
        continue;
      }
    }

    // 4. Contramágica e dissipação mútua SRD 3.5 (`good-hope` <-> `crushing-despair`)
    const counterDispel = evaluateP6CounterDispelInteraction(targetUnit, plan.spell);
    if (counterDispel.cancelsOpposing) {
      effectsToDispel.push({
        targetId: tPlan.targetId,
        effectIds: counterDispel.opposingEffectIds,
      });
      targetOutcomes.push({
        targetId: tPlan.targetId,
        targetName: tPlan.targetName,
        perceivedByCaster: tPlan.perceivedByCaster,
        outcome: "counter-dispelled",
        reasonPt: `${plan.spell.namePt} dissipa e cancela mutuamente '${plan.spell.numericEffect.countersAndDispelsSpellId}' em ${tPlan.targetName}.`,
        dispelledEffectIds: counterDispel.opposingEffectIds,
      });
      events.push({
        type: "info",
        actorId: plan.casterId,
        targetId: tPlan.targetId,
        message: `${plan.spell.namePt} dissipa o efeito oposto ativo em ${tPlan.targetName} (cancelamento mútuo SRD 3.5).`,
        ...(hidden ? { hiddenFromPlayers: true } : {}),
      });
      continue;
    }

    // 5. Construção do ActiveEffect, PV temporários e ajuste reversível de PV por CON
    const effectId = `eff-${plan.spell.id}-${tPlan.targetId}-${plan.actionId}-${idx}`;
    const tempHpGrant = computeP6TempHpGrant(
      plan.spell,
      tPlan.targetId,
      effectId,
      plan.origin.casterLevel,
    );
    const conHpAdj = computeP6ConBonusHpDelta(targetUnit, plan.spell, effectId);

    const activeEffect = buildP6ActiveEffect({
      spec: plan.spell,
      effectId,
      casterId: plan.casterId,
      casterLevel: plan.origin.casterLevel,
      spellLevel: plan.origin.effectiveSpellLevelForDc,
      appliedRound: state.round,
      schedule: plan.duration,
      rulesVersion,
      saveDc: plan.origin.spellSaveDc,
      metamagic: plan.origin.effectiveMetamagic,
      tempHpAmount: tempHpGrant?.amount,
    });

    activeEffectsToApply.push({ targetId: tPlan.targetId, effect: activeEffect });
    if (tempHpGrant) tempHpGrants.push(tempHpGrant);
    if (conHpAdj && conHpAdj.hpDelta > 0) conHpAdjustments.push(conHpAdj);
    if (plan.spell.id === "rage") {
      rageEffectIdsByTarget[tPlan.targetId] = effectId;
    }

    targetOutcomes.push({
      targetId: tPlan.targetId,
      targetName: tPlan.targetName,
      perceivedByCaster: tPlan.perceivedByCaster,
      outcome: "applied",
      reasonPt: `${plan.spell.namePt} aplicado a ${tPlan.targetName} (${plan.duration.labelPt}).`,
      appliedEffect: activeEffect,
      dispelledEffectIds: [],
      ...(tempHpGrant ? { tempHpGrant } : {}),
      ...(conHpAdj ? { conHpAdjustment: conHpAdj } : {}),
    });

    events.push({
      type: plan.spell.numericEffect.polarity === "buff" ? "buff" : "condition",
      actorId: plan.casterId,
      targetId: tPlan.targetId,
      message: `${tPlan.targetName} recebe ${plan.spell.namePt} (${plan.duration.labelPt}).`,
      ...(hidden ? { hiddenFromPlayers: true } : {}),
    });
  }

  const rageConcentrationState =
    plan.spell.id === "rage" && Object.keys(rageEffectIdsByTarget).length > 0
      ? createP6RageConcentrationState({
          castActionId: plan.actionId,
          casterId: plan.casterId,
          casterLevel: plan.origin.casterLevel,
          startedRound: state.round,
          effectIdsByTargetId: rageEffectIdsByTarget,
        })
      : undefined;

  return {
    contractVersion: P6_MASS_BUFFS_CONTRACT_VERSION,
    status: "resolved",
    actionId: plan.actionId,
    stateRevision: plan.stateRevision,
    replayFingerprint: plan.replayFingerprint,
    spellId: plan.spell.id,
    casterId: plan.casterId,
    shouldSpendSlot: true,
    slotDebit,
    targetOutcomes,
    activeEffectsToApply,
    effectsToDispel,
    tempHpGrants,
    conHpAdjustments,
    ...(rageConcentrationState ? { rageConcentrationState } : {}),
    events,
    consumedRollSourceIds: usedRollSources,
    gmAdjudicationNotes: plan.gmAdjudicationNotes,
    visibility: "host-private",
  };
}

function stripHiddenFlag(
  ev: Omit<CombatEvent, "seq"> & { hiddenFromPlayers?: boolean },
): Omit<CombatEvent, "seq"> {
  const copy = { ...ev };
  delete copy.hiddenFromPlayers;
  return copy;
}

/**
 * Redige a resolução por audiência: para `"player"`, omite alvos e eventos ocultos
 * (garantindo zero vazamento lateral em cones com criaturas invisíveis).
 */
export function projectP6ResolutionForViewer(
  resolution: Readonly<P6CastResolution>,
  viewerRole: P6ViewerRole,
): P6ProjectedResolution {
  if (viewerRole === "gm") {
    return {
      contractVersion: resolution.contractVersion,
      status: resolution.status,
      actionId: resolution.actionId,
      spellId: resolution.spellId,
      casterId: resolution.casterId,
      viewerRole: "gm",
      shouldSpendSlot: resolution.shouldSpendSlot,
      visibleTargetOutcomes: resolution.targetOutcomes,
      events: resolution.events.map(stripHiddenFlag),
      hiddenOutcomeCount: resolution.targetOutcomes.filter((o) => !o.perceivedByCaster).length,
      gmAdjudicationNotes: resolution.gmAdjudicationNotes,
    };
  }

  return {
    contractVersion: resolution.contractVersion,
    status: resolution.status,
    actionId: resolution.actionId,
    spellId: resolution.spellId,
    casterId: resolution.casterId,
    viewerRole: "player",
    shouldSpendSlot: resolution.shouldSpendSlot,
    visibleTargetOutcomes: resolution.targetOutcomes.filter((o) => o.perceivedByCaster),
    events: resolution.events.filter((ev) => !ev.hiddenFromPlayers).map(stripHiddenFlag),
  };
}

/**
 * Aplica uma resolução P6-BUFFS validada sobre um CLONE imutável de `CombatState`
 * (jamais muta o `state` de entrada nem o motor compartilhado).
 * Usado para simulação determinística, validação de Ficha Viva e referência exata para o integrador serial.
 */
export function applyP6ResolutionToCombatState(
  state: CombatState,
  resolution: Readonly<P6CastResolution>,
): CombatState {
  const next = structuredClone(state);
  if (!resolution.shouldSpendSlot || !resolution.slotDebit) {
    return next;
  }

  const caster = next.combatants.find((c) => c.id === resolution.casterId);
  if (caster) {
    const debit = resolution.slotDebit;
    if (debit.castingMode === "prepared" && debit.preparedEntryId && caster.preparedEntries) {
      const entry = caster.preparedEntries.find((e) => e.entryId === debit.preparedEntryId);
      if (entry) entry.spent = true;
    } else if (debit.castingMode === "spontaneous" && caster.spellSlots) {
      const slot = caster.spellSlots.find((s) => s.level === debit.slotCircle);
      if (slot && slot.remaining > 0) slot.remaining -= 1;
    }
    if (debit.turnUndeadSpent > 0 && caster.turnUndeadRemaining !== undefined) {
      caster.turnUndeadRemaining = Math.max(0, caster.turnUndeadRemaining - debit.turnUndeadSpent);
      caster.turnUndeadSpent = (caster.turnUndeadSpent ?? 0) + debit.turnUndeadSpent;
    }
    if (debit.castingTimeKind === "full-round") {
      caster.usedFullRound = true;
      caster.usedStandard = true;
      caster.usedMove = true;
    } else {
      caster.usedStandard = true;
    }
  }

  // 1. Remove efeitos opostos dissipados (`good-hope` <-> `crushing-despair`)
  for (const dispel of resolution.effectsToDispel) {
    const target = next.combatants.find((c) => c.id === dispel.targetId);
    if (!target || !target.activeEffects) continue;
    const removeSet = new Set(dispel.effectIds);
    target.activeEffects = target.activeEffects.filter((e) => !removeSet.has(e.id));
  }

  // 2. Aplica ActiveEffects (com deduplicação cross-caster para penalidade da mesma magia)
  const spec = getP6SpellSpec(resolution.spellId);
  for (const item of resolution.activeEffectsToApply) {
    const target = next.combatants.find((c) => c.id === item.targetId);
    if (!target) continue;

    if (spec?.numericEffect.nonStackingSameSpellPenalty) {
      const existing = target.activeEffects ?? [];
      const sameIdx = existing.findIndex((e) => e.effectSpecId === item.effect.effectSpecId);
      if (sameIdx >= 0) {
        const prev = existing[sameIdx]!;
        const prevRem = prev.remainingRounds ?? 0;
        const nextRem = item.effect.remainingRounds ?? 0;
        const bestRounds = Math.max(prevRem, nextRem);
        existing[sameIdx] = {
          ...item.effect,
          remainingRounds: bestRounds,
          durationRounds: Math.max(prev.durationRounds ?? bestRounds, item.effect.durationRounds ?? bestRounds),
          remainingSeconds: bestRounds * EFFECT_ROUND_SECONDS,
          durationSeconds: Math.max(prev.durationRounds ?? bestRounds, item.effect.durationRounds ?? bestRounds) * EFFECT_ROUND_SECONDS,
        };
        target.activeEffects = existing;
        continue;
      }
    }

    // Proteção adicional de `rage`: se o alvo já está com condição `raging` do Bárbaro,
    // preserva o efeito de magia sem duplicar −2 na CA em leituras legadas.
    const effectToApply =
      resolution.spellId === "rage" && hasCondition(target, "raging")
        ? { ...item.effect, acBonus: undefined }
        : item.effect;
    applyActiveEffect(target, effectToApply);
  }

  // 3. Aplica PV temporários via `grantTemporaryHp` canônico
  for (const grant of resolution.tempHpGrants) {
    const target = next.combatants.find((c) => c.id === grant.targetId);
    if (!target) continue;
    applyP6TempHpGrant(target, grant);
  }

  // 4. Aplica PV derivados de CON (reversíveis, não PV temporários)
  for (const adj of resolution.conHpAdjustments) {
    const target = next.combatants.find((c) => c.id === adj.targetId);
    if (!target) continue;
    applyP6ConBonusHp(target, adj);
  }

  // 5. Registra eventos no log do clone
  for (const ev of resolution.events) {
    next.log.push({ ...stripHiddenFlag(ev), seq: next.log.length });
  }

  return next;
}

/** Cria a fachada de adaptador puro P6-BUFFS para testes e futura ligação serial. */
export function createP6MassBuffsAdapter() {
  return Object.freeze({
    status: P6_MASS_BUFFS_INTEGRATION_STATUS,
    manifest: P6_SERIAL_INTEGRATION_MANIFEST,
    specs: P6_MASS_BUFF_SPECS,
    catalogSpellDefs: P6_CATALOG_SPELL_DEFS,
    preflight: preflightP6MassBuffCast,
    plan: planP6MassBuffCast,
    resolve: resolveP6MassBuffCast,
    projectPlan: projectP6PlanForViewer,
    projectResolution: projectP6ResolutionForViewer,
    applyToStateClone: applyP6ResolutionToCombatState,
    projectLiveSheet: projectP6LiveSheetBridge,
  });
}

export type P6MassBuffsAdapter = ReturnType<typeof createP6MassBuffsAdapter>;

/** Helper de conveniência para verificar se um combatente possui qualquer efeito P6-BUFFS ativo. */
export function listActiveP6EffectsOnCombatant(combatant: Combatant): readonly string[] {
  const set = new Set<string>(P6_MASS_BUFF_SPELL_IDS.map((id) => `spell:${id}`));
  return (combatant.activeEffects ?? [])
    .filter((e) => set.has(e.effectSpecId))
    .map((e) => e.effectSpecId);
}
