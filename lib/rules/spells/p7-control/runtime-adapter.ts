import { applyCombatantAbilityDamage } from "../../ability-damage";
import { effectiveSaveBreakdownDetailed, type SaveContext } from "../../checks";
import {
  addCondition,
  applyActiveEffect,
  hasCondition,
  removeCondition,
  syncVitalConditions,
} from "../../conditions";
import { absorbTemporaryHp, clearTemporaryHp, grantTemporaryHp } from "../../temporary-hp";
import type { CombatEvent, CombatState } from "../../types";
import { applyNegativeLevels } from "../p1b-rules";
import { resolveBlockedP7ControlSpell } from "./blocked-specials";
import {
  bestowCurseSpecIdForChoice,
  buildEnervationLivingProposal,
  buildEnervationUndeadTempHpProposal,
  buildP7ActiveEffect,
  buildP7DurationSchedule,
  buildTouchOfIdiocyPenaltyProposal,
  createChillTouchChargePool,
  currentFearStage,
  evaluateChillTouchAbilityDamage,
  evaluateFatigueExhaustionTransition,
  evaluateFearEscalation,
  evaluateMentalPenaltySpellcastingImpact,
} from "./effects-and-recovery";
import { isUndeadCreature } from "./immunities-and-consent";
import {
  canonicalizeP7BlockedSpecialSpellId,
  canonicalizeP7ControlSpellId,
  getP7ControlSpec,
} from "./specs";
import {
  p7Failure,
  resolveP7Targets,
  validateP7CastingImpediments,
  validateP7SlotOrigin,
} from "./targeting-and-slots";
import {
  P7_BLOCKED_SPECIAL_IDS,
  P7_CONTROL_CONTRACT_VERSION,
  P7_CONTROL_SPELL_IDS,
  type P7AuthoritativeRollInput,
  type P7BestowCurseChoice,
  type P7CastPlan,
  type P7CastRequest,
  type P7ControlSpellId,
  type P7HostPrivateResolution,
  type P7PreflightResult,
  type P7ResolveResult,
  type P7RollRequirement,
  type P7TargetResolutionOutcome,
} from "./types";

/**
 * Governança explícita da fatia paralela P7-CONTROLE/DEBUFFS:
 * - Zero alterações em arquivos compartilhados (`engine.ts`, `effects.ts`, `types.ts`,
 *   `catalog.ts`, `runtime-contract.ts`, `coverage-matrix.ts`, `ActionBar`, CSV, stores ou badges).
 * - Todas as 12 magias inéditas + 3 especiais bloqueadas mantêm selo honesto `reference` até QA real.
 */
export const P7_CONTROL_INTEGRATION_STATUS = Object.freeze({
  contractVersion: P7_CONTROL_CONTRACT_VERSION,
  runtimeRegistered: false as const, // all twelve not yet registered
  registeredRuntimeIds: ["hold-animal", "hideous-laughter", "waves-of-fatigue", "waves-of-exhaustion", "ray-of-exhaustion", "touch-of-idiocy", "enervation"] as const,
  catalogPromoted: false as const,
  honestCatalogSupport: "reference" as const,
  newSpellIds: P7_CONTROL_SPELL_IDS,
  blockedSpecialIds: P7_BLOCKED_SPECIAL_IDS,
  requiresAuthoritativeRolls: true as const,
  mutatesSharedEngineDirectly: false as const,
  preservesPcOwnerIdAlways: true as const,
});

/**
 * Manifesto cirúrgico de integração serial para o integrador futuro conectar P7-CONTROLE/DEBUFFS
 * sem duplicar regras nem violar limites de P0/P5/P6.
 */
export const P7_SERIAL_INTEGRATION_MANIFEST = Object.freeze({
  contractVersion: P7_CONTROL_CONTRACT_VERSION,
  sharedFilesToWireSerially: [
    {
      file: "lib/rules/spells/canonical-id.ts",
      changePt:
        "Registrar `P7_CONTROL_ALIASES` para os 12 IDs canônicos (mantendo os 3 bloqueados apenas como referência documentada).",
    },
    {
      file: "lib/rules/spells/catalog.ts & lib/rules/spells/effects.ts",
      changePt:
        "Exportar `P7_CONTROL_SPELL_IDS` e `P7_CATALOG_SPELL_DEFS` (todos com `support: 'reference'`) e declarar discriminante `p7ControlMechanic` em `SPELL_EFFECTS` delegando ao módulo puro.",
    },
    {
      file: "lib/rules/types.ts & lib/rules/conditions.ts",
      changePt:
        "Reconhecer `spell:hideous-laughter` em `canAct()` bloqueando ações sem marcar `helpless` nem `dazed`; adicionar campo opcional `chillTouchCharges?: P7ChillTouchChargePool` em `Combatant` e hook de quebra de `spell:halt-undead` ao receber ataque ou dano.",
    },
    {
      file: "lib/rules/ability-breakdown.ts & lib/rules/checks.ts & lib/rules/stat-breakdowns.ts",
      changePt:
        "Aplicar piso estrito 1 para penalidades de `spell:touch-of-idiocy` e `spell:bestow-curse:ability-*` (igual `ray-of-enfeeblement`), impedir empilhamento de `touch-of-idiocy` consigo mesma e incluir −4 de `spell:bestow-curse:rolls-penalty` em perícias e testes de atributo.",
    },
    {
      file: "lib/rules/sleep-allocation.ts",
      changePt:
        "Estender `hasMagicalSleep` e `awakenMagicalSleep` para reconhecer `spell:deep-slumber` além de `spell:sleep`.",
    },
    {
      file: "lib/rules/effective-sheet.ts",
      changePt:
        "Exibir na Ficha Viva: penalidade de `touch-of-idiocy` (piso 1 + círculos temporariamente bloqueados), modos de `bestow-curse` (não dissipável), `hideous-laughter` (sem `helpless`), `halt-undead` (quebra em ataque/dano), `ray-of-exhaustion` temporário e níveis negativos temporários de `enervation`.",
    },
    {
      file: "lib/rules/spells/metamagic.ts & lib/rules/spells/runtime-contract.ts & lib/rules/spells/coverage-matrix.ts",
      changePt:
        "Permitir `extend-spell` apenas nas 7 magias P7 de duração variável (`deep-slumber`, `hold-animal`, `hideous-laughter`, `halt-undead`, `scare`, `ray-of-exhaustion`, `touch-of-idiocy`; bloquear nas 5 Instantâneas/Permanentes); manter `persistent-spell` fail-closed nas 12; preservar badge `reference` até QA serial real.",
    },
    {
      file: "lib/rules/combat/engine.ts & lib/rules/interactive-rolls/combat-runtime.ts & ActionBar UI",
      changePt:
        "Conectar `planP7ControlCast` / `resolveP7ControlCast` / `projectP7PlanForViewer` à fila de TR humano e RM manual; adicionar seletor de modo de `bestow-curse` (3 modos canônicos), aviso de fogo amigo em cones (`waves-*`) e `deep-slumber`, prompt de consentimento/GM para PvP mental entre PCs, e rolagens de turno 50% de `bestow-curse:inaction-chance`.",
    },
  ] as const,
  deferredSpecialSpells: P7_BLOCKED_SPECIAL_IDS,
});

function fnv1aHex(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + ((i & 0xff) << 1);
    h2 = Math.imul(h2, 0x01000193);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, "0")}${(h2 >>> 0).toString(16).padStart(8, "0")}`;
}

function validateBestowCurseChoice(
  choice: P7BestowCurseChoice | undefined,
):
  | { ok: true; choice: Exclude<P7BestowCurseChoice, { mode: "custom" }> }
  | ReturnType<typeof p7Failure> {
  if (!choice) {
    return p7Failure(
      "MISSING_CURSE_CHOICE",
      "Rogar Maldição exige escolher um dos 3 efeitos canônicos SRD (−6 atributo mín. 1, −4 ataques/TRs/perícias/testes ou 50% sem ação por turno).",
    );
  }
  if (choice.mode === "custom") {
    return p7Failure(
      "CUSTOM_CURSE_REQUIRES_GM",
      "Maldição customizada ('invent your own curse') não é automatizada — exige arbitragem direta do Mestre.",
      { requiresGmArbitration: true },
    );
  }
  if (choice.mode === "ability-decrease") {
    const valid = ["str", "dex", "con", "int", "wis", "cha"].includes(choice.ability);
    if (!valid) {
      return p7Failure("INVALID_CURSE_CHOICE", "Atributo inválido para Rogar Maldição.");
    }
  }
  return { ok: true, choice };
}

/**
 * Preflight e planejamento determinístico puro de uma conjuração P7-CONTROLE/DEBUFFS:
 * - Zero `Math.random()`, zero mutação de `CombatState`.
 * - Valida bloqueios especiais, slot exato, impedimentos, alcance/LoE 3D, tipo de criatura,
 *   consentimento PvP sobre PCs e constrói `rollRequirements` congelados com `replayFingerprint`.
 */
export function planP7ControlCast(request: P7CastRequest): P7PreflightResult {
  const blockedId = canonicalizeP7BlockedSpecialSpellId(request.spellId);
  if (blockedId) {
    const blocked = resolveBlockedP7ControlSpell(blockedId);
    return {
      ok: false,
      code: blocked.code,
      reasonPt: blocked.reasonPt,
      consumesSlot: false,
      consumesAction: false,
      requiresGmArbitration: true,
      missingPrimitives: blocked.missingPrimitives,
    };
  }

  const spellId = canonicalizeP7ControlSpellId(request.spellId);
  if (!spellId) {
    return p7Failure(
      "UNKNOWN_SPELL_ID",
      `Magia "${request.spellId}" não pertence ao lote P7-CONTROLE/DEBUFFS.`,
    );
  }

  const spec = getP7ControlSpec(spellId);
  const actor = request.state.combatants.find((c) => c.id === request.actorId);
  if (!actor) {
    return p7Failure("ACTOR_NOT_FOUND", "Conjurador não encontrado no encontro.");
  }

  let validatedCurseChoice: Exclude<P7BestowCurseChoice, { mode: "custom" }> | undefined;
  if (spec.id === "bestow-curse") {
    const curseCheck = validateBestowCurseChoice(request.curseChoice);
    if (!curseCheck.ok) return curseCheck;
    validatedCurseChoice = curseCheck.choice;
  }

  const slotCheck = validateP7SlotOrigin(actor, spec, request.origin);
  if (!slotCheck.ok) return slotCheck;

  const impCheck = validateP7CastingImpediments(
    request.state,
    actor,
    spec,
    slotCheck.proposal.requiresFullRoundAction,
  );
  if (!impCheck.ok) return impCheck;

  const targeting = resolveP7Targets({
    request,
    actor,
    spec,
    casterLevel: slotCheck.proposal.casterLevel,
    saveDc: slotCheck.proposal.saveDc,
  });
  if (!targeting.ok) return targeting;

  const isExtended = slotCheck.proposal.metamagic?.featId === "extend-spell";
  const durationSchedule = buildP7DurationSchedule(spec, slotCheck.proposal.casterLevel, isExtended);

  const rollRequirements: P7RollRequirement[] = [];
  if (impCheck.deafnessMiscastCheckRequired) {
    rollRequirements.push({
      rollKey: "deafness-miscast",
      kind: "deafness-miscast",
      spellId: spec.id,
      actorId: actor.id,
      failThresholdPercent: 20,
      perceivedByCaster: true,
    });
  }

  const clCheckBonus = slotCheck.proposal.casterLevel + Math.max(0, actor.spellPenetration ?? 0);

  for (const t of targeting.targets) {
    if (t.immunity.immune) continue;

    if (t.requiresTouchAttack && t.touchAttackKind && t.touchAttackBonus !== undefined && t.touchAc !== undefined) {
      const canCritThisTarget =
        spec.attack.canCrit &&
        (spec.id === "chill-touch" || spec.id === "enervation") &&
        t.targetBranch !== "undead";
      rollRequirements.push({
        rollKey: `touch:${t.targetId}`,
        kind: "touch-attack",
        spellId: spec.id,
        actorId: actor.id,
        targetId: t.targetId,
        targetName: t.targetName,
        attackKind: t.touchAttackKind,
        attackBonus: t.touchAttackBonus,
        touchAc: t.touchAc,
        canCrit: canCritThisTarget,
        perceivedByCaster: t.perceivedByCaster,
      });
    }

    if (t.requiresSrCheck) {
      rollRequirements.push({
        rollKey: `sr:${t.targetId}`,
        kind: "spell-resistance",
        spellId: spec.id,
        actorId: actor.id,
        targetId: t.targetId,
        targetName: t.targetName,
        casterLevelCheckBonus: clCheckBonus,
        effectiveSr: t.effectiveSr,
        perceivedByCaster: t.perceivedByCaster,
      });
    }

    if (t.requiresSave && t.saveType && t.saveDc !== undefined) {
      rollRequirements.push({
        rollKey: `save:${t.targetId}`,
        kind: "save",
        spellId: spec.id,
        targetId: t.targetId,
        targetName: t.targetName,
        saveType: t.saveType,
        dc: t.saveDc,
        ...(t.contextualSaveBonus ? { contextualBonus: t.contextualSaveBonus } : {}),
        requiresHumanPlayerRoll: t.requiresHumanPlayerSave,
        perceivedByCaster: t.perceivedByCaster,
      });
    }

    // Rolagens de efeito (dados SRD)
    if (spec.id === "touch-of-idiocy") {
      rollRequirements.push({
        rollKey: `effect:${t.targetId}:idiocy-penalty`,
        kind: "effect-dice",
        spellId: spec.id,
        targetId: t.targetId,
        targetName: t.targetName,
        purpose: "touch-of-idiocy-penalty",
        formula: "1d6",
        minValue: 1,
        maxValue: 6,
        perceivedByCaster: t.perceivedByCaster,
      });
    } else if (spec.id === "chill-touch") {
      if (t.targetBranch === "undead") {
        rollRequirements.push({
          rollKey: `effect:${t.targetId}:undead-panic-d4`,
          kind: "effect-dice",
          spellId: spec.id,
          targetId: t.targetId,
          targetName: t.targetName,
          purpose: "chill-touch-undead-panic-rounds",
          formula: "1d4",
          minValue: 1,
          maxValue: 4,
          perceivedByCaster: t.perceivedByCaster,
        });
      } else {
        rollRequirements.push({
          rollKey: `effect:${t.targetId}:chill-damage`,
          kind: "effect-dice",
          spellId: spec.id,
          targetId: t.targetId,
          targetName: t.targetName,
          purpose: "chill-touch-damage",
          formula: "1d6",
          minValue: 1,
          maxValue: 12, // 2d6 em acerto crítico confirmado
          perceivedByCaster: t.perceivedByCaster,
        });
      }
    } else if (spec.id === "enervation") {
      if (t.targetBranch === "undead") {
        rollRequirements.push({
          rollKey: `effect:${t.targetId}:enervation-undead-d4`,
          kind: "effect-dice",
          spellId: spec.id,
          targetId: t.targetId,
          targetName: t.targetName,
          purpose: "enervation-undead-temp-hp",
          formula: "1d4",
          minValue: 1,
          maxValue: 4,
          perceivedByCaster: t.perceivedByCaster,
        });
      } else {
        rollRequirements.push({
          rollKey: `effect:${t.targetId}:enervation-neg-levels`,
          kind: "effect-dice",
          spellId: spec.id,
          targetId: t.targetId,
          targetName: t.targetName,
          purpose: "enervation-negative-levels",
          formula: "1d4",
          minValue: 1,
          maxValue: 8, // 2d4 em acerto crítico confirmado
          perceivedByCaster: t.perceivedByCaster,
        });
      }
    }
  }

  const warningsPt: string[] = [];
  if (targeting.friendlyFireWarning) {
    warningsPt.push(
      `Aviso de fogo amigo: ${spec.namePt} inclui ${targeting.friendlyFireAllyIds.length} aliado(s) na área/seleção.`,
    );
  }
  if (spec.completesNextTurn) {
    warningsPt.push(
      `${spec.namePt} tem tempo de conjuração de 1 rodada completa e conclui no início do próximo turno do conjurador.`,
    );
  }

  const fingerprintSeed = JSON.stringify({
    v: P7_CONTROL_CONTRACT_VERSION,
    actionId: request.actionId ?? `${request.state.round}:${actor.id}:${spec.id}`,
    round: request.state.round,
    actorId: actor.id,
    spellId: spec.id,
    slot: slotCheck.proposal,
    curseChoice: validatedCurseChoice ?? null,
    targets: targeting.targets.map((t) => ({
      id: t.targetId,
      imm: t.immunity.code ?? null,
      sr: t.effectiveSr,
      dc: t.saveDc ?? null,
    })),
    rolls: rollRequirements.map((r) => r.rollKey),
  });

  return {
    ok: true,
    contractVersion: P7_CONTROL_CONTRACT_VERSION,
    replayFingerprint: fnv1aHex(fingerprintSeed),
    spellId: spec.id,
    actorId: actor.id,
    actorName: actor.name,
    rulesVersion: request.rulesVersion ?? request.state.rulesVersion ?? "checks-v3",
    slotDebit: slotCheck.proposal,
    durationSchedule,
    ...(validatedCurseChoice ? { curseChoice: validatedCurseChoice } : {}),
    friendlyFireWarning: targeting.friendlyFireWarning,
    friendlyFireAllyIds: targeting.friendlyFireAllyIds,
    ...(targeting.areaOrigin ? { areaOrigin: targeting.areaOrigin } : {}),
    ...(targeting.areaOriginElevationFeet !== undefined
      ? { areaOriginElevationFeet: targeting.areaOriginElevationFeet }
      : {}),
    ...(targeting.hdAllocationSummary ? { hdAllocationSummary: targeting.hdAllocationSummary } : {}),
    deafnessMiscastCheckRequired: impCheck.deafnessMiscastCheckRequired,
    targets: targeting.targets,
    rollRequirements,
    warningsPt,
  };
}

/** Alias explícito de preflight (reutiliza `planP7ControlCast` sem efeitos colaterais). */
export function preflightP7ControlCast(request: P7CastRequest): P7PreflightResult {
  return planP7ControlCast(request);
}

function lookupRoll(
  rollsByKey: Map<string, P7AuthoritativeRollInput>,
  rollKey: string,
  minVal: number,
  maxVal: number,
): { ok: true; roll: P7AuthoritativeRollInput } | ReturnType<typeof p7Failure> {
  const roll = rollsByKey.get(rollKey);
  if (!roll) {
    return p7Failure(
      "MISSING_AUTHORITATIVE_ROLL",
      `Rolagem autoritativa ausente para "${rollKey}".`,
    );
  }
  if (!Number.isFinite(roll.value) || roll.value < minVal || roll.value > maxVal) {
    return p7Failure(
      "INVALID_AUTHORITATIVE_ROLL",
      `Valor de rolagem inválido (${roll.value}) para "${rollKey}" (esperado ${minVal}..${maxVal}).`,
    );
  }
  return { ok: true, roll };
}

function saveDescriptorForSpell(
  spellId: P7ControlSpellId,
): SaveContext["descriptor"] {
  switch (spellId) {
    case "deep-slumber":
      return "sleep";
    case "scare":
      return "fear";
    case "hold-animal":
    case "hideous-laughter":
      return "mind-affecting";
    default:
      return undefined;
  }
}

/**
 * Resolve deterministicamente um `P7CastPlan` congelado consumindo EXCLUSIVAMENTE rolagens
 * autoritativas injetadas (`authoritativeRolls`) — zero `Math.random()`, zero mutação do estado.
 */
export function resolveP7ControlCast(input: {
  plan: P7CastPlan;
  state: CombatState;
  authoritativeRolls: readonly P7AuthoritativeRollInput[];
  expectedReplayFingerprint?: string;
}): P7ResolveResult {
  const { plan, state, authoritativeRolls, expectedReplayFingerprint } = input;
  if (expectedReplayFingerprint && expectedReplayFingerprint !== plan.replayFingerprint) {
    return p7Failure(
      "FROZEN_PLAN_MISMATCH",
      "Fingerprint do plano congelado diverge da intenção original.",
    );
  }

  const spec = getP7ControlSpec(plan.spellId);
  const actor = state.combatants.find((c) => c.id === plan.actorId);
  if (!actor) {
    return p7Failure("ACTOR_NOT_FOUND", "Conjurador não encontrado para resolução.");
  }

  const rollsByKey = new Map<string, P7AuthoritativeRollInput>();
  for (const r of authoritativeRolls) {
    rollsByKey.set(r.rollKey, r);
  }

  const events: CombatEvent[] = [];

  // 1. Checagem de falha verbal por Surdez (20%)
  if (plan.deafnessMiscastCheckRequired) {
    const deafRoll = lookupRoll(rollsByKey, "deafness-miscast", 1, 100);
    if (!deafRoll.ok) return deafRoll;
    if (deafRoll.roll.value <= 20) {
      events.push({
        type: "spell",
        actorId: actor.id,
        message: `${actor.name} falha ao conjurar ${spec.namePt} devido à Surdez (d100 = ${deafRoll.roll.value} ≤ 20%).`,
      });
      return {
        ok: true,
        contractVersion: P7_CONTROL_CONTRACT_VERSION,
        replayFingerprint: plan.replayFingerprint,
        spellId: plan.spellId,
        actorId: actor.id,
        actorName: actor.name,
        slotDebit: plan.slotDebit,
        miscastByDeafness: true,
        outcomes: plan.targets.map((t) => ({
          targetId: t.targetId,
          targetName: t.targetName,
          perceivedByCaster: t.perceivedByCaster,
          status: "miscast",
          conditionsApplied: [],
          conditionsRemoved: [],
          summaryPt: `Conjuração de ${spec.namePt} perdida por Surdez.`,
        })),
        events,
      };
    }
  }

  const cl = plan.slotDebit.casterLevel;
  const clCheckBonus = cl + Math.max(0, actor.spellPenetration ?? 0);
  const outcomes: P7TargetResolutionOutcome[] = [];
  let chillTouchConsumedInitial = false;

  for (const plannedTarget of plan.targets) {
    const targetUnit = state.combatants.find((c) => c.id === plannedTarget.targetId);
    if (!targetUnit) continue;

    // 2. Imunidade pré-rolagem
    if (plannedTarget.immunity.immune) {
      const msg = `${plannedTarget.targetName} é imune a ${spec.namePt}: ${plannedTarget.immunity.reasonPt ?? "imunidade"}.`;
      events.push({
        type: "spell",
        actorId: actor.id,
        targetId: targetUnit.id,
        message: msg,
      });
      outcomes.push({
        targetId: targetUnit.id,
        targetName: targetUnit.name,
        perceivedByCaster: plannedTarget.perceivedByCaster,
        status: "immune",
        conditionsApplied: [],
        conditionsRemoved: [],
        summaryPt: msg,
      });
      continue;
    }

    // 3. Jogada de ataque de toque (corpo a corpo ou à distância)
    let touchHit = true;
    let touchCritical = false;
    if (plannedTarget.requiresTouchAttack) {
      const touchCheck = lookupRoll(rollsByKey, `touch:${targetUnit.id}`, 1, 20);
      if (!touchCheck.ok) return touchCheck;
      const nat = touchCheck.roll.natural ?? touchCheck.roll.value;
      const bonus = plannedTarget.touchAttackBonus ?? 0;
      const touchAc = plannedTarget.touchAc ?? 10;
      const total = touchCheck.roll.totalOverride ?? touchCheck.roll.value + bonus;
      touchHit = nat !== 1 && (nat === 20 || total >= touchAc);
      if (!touchHit) {
        const msg = `${actor.name} erra o ataque de toque de ${spec.namePt} contra ${targetUnit.name} (${total} contra CA de toque ${touchAc}).`;
        events.push({
          type: "miss",
          actorId: actor.id,
          targetId: targetUnit.id,
          message: msg,
        });
        outcomes.push({
          targetId: targetUnit.id,
          targetName: targetUnit.name,
          perceivedByCaster: plannedTarget.perceivedByCaster,
          status: "missed-touch",
          touchHit: false,
          conditionsApplied: [],
          conditionsRemoved: [],
          summaryPt: msg,
        });
        continue;
      }

      const canCritHere =
        spec.attack.canCrit &&
        (spec.id === "chill-touch" || spec.id === "enervation") &&
        !isUndeadCreature(targetUnit);
      if (nat === 20 && canCritHere) {
        const confirmCheck = lookupRoll(rollsByKey, `crit-confirm:${targetUnit.id}`, 1, 20);
        if (!confirmCheck.ok) return confirmCheck;
        const cNat = confirmCheck.roll.natural ?? confirmCheck.roll.value;
        const cTotal = confirmCheck.roll.totalOverride ?? confirmCheck.roll.value + bonus;
        touchCritical = cNat !== 1 && (cNat === 20 || cTotal >= touchAc);
      }
      if (spec.id === "chill-touch") {
        chillTouchConsumedInitial = true;
      }
    }

    // 4. Resistência à Magia (RM)
    let srPassed = true;
    if (plannedTarget.requiresSrCheck) {
      const srCheck = lookupRoll(rollsByKey, `sr:${targetUnit.id}`, 1, 20);
      if (!srCheck.ok) return srCheck;
      const srTotal = srCheck.roll.totalOverride ?? srCheck.roll.value + clCheckBonus;
      srPassed = srTotal >= plannedTarget.effectiveSr;
      if (!srPassed) {
        const msg = `${targetUnit.name} resiste a ${spec.namePt} por RM ${plannedTarget.effectiveSr} (teste ${srTotal}).`;
        events.push({
          type: "spell",
          actorId: actor.id,
          targetId: targetUnit.id,
          message: msg,
        });
        outcomes.push({
          targetId: targetUnit.id,
          targetName: targetUnit.name,
          perceivedByCaster: plannedTarget.perceivedByCaster,
          status: "resisted-sr",
          touchHit,
          touchCritical,
          srPassed: false,
          conditionsApplied: [],
          conditionsRemoved: [],
          summaryPt: msg,
        });
        continue;
      }
    }

    // 5. Teste de Resistência (TR — humano interativo para PCs)
    let saveSucceeded: boolean | undefined;
    let saveTotal: number | undefined;
    if (plannedTarget.requiresSave && plannedTarget.saveType && plannedTarget.saveDc !== undefined) {
      const saveCheck = lookupRoll(rollsByKey, `save:${targetUnit.id}`, 1, 20);
      if (!saveCheck.ok) return saveCheck;
      const nat = saveCheck.roll.natural ?? saveCheck.roll.value;
      const saveCtx: SaveContext = {
        source: "spell",
        school: spec.school,
        descriptor: saveDescriptorForSpell(spec.id),
        sourceLabel: spec.namePt,
        ...(plannedTarget.contextualSaveBonus
          ? { extraBonus: plannedTarget.contextualSaveBonus }
          : {}),
      };
      const breakdown = effectiveSaveBreakdownDetailed(targetUnit, plannedTarget.saveType, saveCtx);
      saveTotal = saveCheck.roll.totalOverride ?? saveCheck.roll.value + breakdown.total;
      saveSucceeded = nat === 20 ? true : nat === 1 ? false : saveTotal >= plannedTarget.saveDc;
    }

    // 6. Resolução específica por magia (12 IDs)
    const effectId = `p7-${spec.id}-${plan.replayFingerprint.slice(0, 8)}-${targetUnit.id}`;
    const hiddenSource = !plannedTarget.perceivedByCaster;
    const notice = plannedTarget.pcControlPolicy.behavioralNoticePt;

    switch (spec.id) {
      case "deep-slumber": {
        if (saveSucceeded) {
          const msg = `${targetUnit.name} resiste a Sono Profundo (Vontade ${saveTotal} contra CD ${plannedTarget.saveDc}).`;
          events.push({ type: "save", actorId: actor.id, targetId: targetUnit.id, message: msg });
          outcomes.push({
            targetId: targetUnit.id,
            targetName: targetUnit.name,
            perceivedByCaster: plannedTarget.perceivedByCaster,
            status: "resisted-save",
            srPassed,
            saveSucceeded: true,
            saveTotal,
            saveDc: plannedTarget.saveDc,
            conditionsApplied: [],
            conditionsRemoved: [],
            summaryPt: msg,
          });
          break;
        }
        const eff = buildP7ActiveEffect({
          id: effectId,
          spec,
          sourceActorId: actor.id,
          appliedRound: state.round,
          casterLevel: cl,
          spellLevel: plan.slotDebit.nativeSpellLevel,
          schedule: plan.durationSchedule,
          conditions: ["sleeping"],
          saveDc: plannedTarget.saveDc,
          saveType: "will",
          sourceHiddenFromPlayers: hiddenSource,
          description: "Sono mágico profundo (indefeso; desperta ao sofrer dano ou ação padrão Ajuda).",
        });
        const msg = `${targetUnit.name} cai em Sono Profundo por ${plan.durationSchedule.durationRounds} rodadas (Vontade ${saveTotal} contra CD ${plannedTarget.saveDc}).`;
        events.push({ type: "spell", actorId: actor.id, targetId: targetUnit.id, message: msg });
        outcomes.push({
          targetId: targetUnit.id,
          targetName: targetUnit.name,
          perceivedByCaster: plannedTarget.perceivedByCaster,
          status: "affected",
          srPassed,
          saveSucceeded: false,
          saveTotal,
          saveDc: plannedTarget.saveDc,
          conditionsApplied: ["sleeping"],
          conditionsRemoved: [],
          effectToApply: eff,
          ...(notice ? { behavioralNoticePt: notice } : {}),
          summaryPt: msg,
        });
        break;
      }

      case "hold-animal": {
        if (saveSucceeded) {
          const msg = `${targetUnit.name} resiste a Imobilizar Animal (Vontade ${saveTotal} contra CD ${plannedTarget.saveDc}).`;
          events.push({ type: "save", actorId: actor.id, targetId: targetUnit.id, message: msg });
          outcomes.push({
            targetId: targetUnit.id,
            targetName: targetUnit.name,
            perceivedByCaster: plannedTarget.perceivedByCaster,
            status: "resisted-save",
            srPassed,
            saveSucceeded: true,
            saveTotal,
            saveDc: plannedTarget.saveDc,
            conditionsApplied: [],
            conditionsRemoved: [],
            summaryPt: msg,
          });
          break;
        }
        const eff = buildP7ActiveEffect({
          id: effectId,
          spec,
          sourceActorId: actor.id,
          appliedRound: state.round,
          casterLevel: cl,
          spellLevel: plan.slotDebit.nativeSpellLevel,
          schedule: plan.durationSchedule,
          conditions: ["paralyzed"],
          saveDc: plannedTarget.saveDc,
          saveType: "will",
          sourceHiddenFromPlayers: hiddenSource,
          description: "Animal paralisado; novo TR de Vontade (rodada completa mental) a cada turno.",
          repeatedSave: {
            save: "will",
            dc: plannedTarget.saveDc ?? plan.slotDebit.saveDc,
            timing: "on-turn-full-round",
            descriptor: "mind-affecting",
            school: "enchantment",
            sourceLabel: "Imobilizar Animal",
          },
        });
        const msg = `${targetUnit.name} fica paralisado por Imobilizar Animal por ${plan.durationSchedule.durationRounds} rodadas (Vontade ${saveTotal} contra CD ${plannedTarget.saveDc}).`;
        events.push({ type: "spell", actorId: actor.id, targetId: targetUnit.id, message: msg });
        outcomes.push({
          targetId: targetUnit.id,
          targetName: targetUnit.name,
          perceivedByCaster: plannedTarget.perceivedByCaster,
          status: "affected",
          srPassed,
          saveSucceeded: false,
          saveTotal,
          saveDc: plannedTarget.saveDc,
          conditionsApplied: ["paralyzed"],
          conditionsRemoved: [],
          effectToApply: eff,
          ...(notice ? { behavioralNoticePt: notice } : {}),
          summaryPt: msg,
        });
        break;
      }

      case "hideous-laughter": {
        if (saveSucceeded) {
          const msg = `${targetUnit.name} resiste a Gargalhada Histérica (Vontade ${saveTotal} contra CD ${plannedTarget.saveDc}).`;
          events.push({ type: "save", actorId: actor.id, targetId: targetUnit.id, message: msg });
          outcomes.push({
            targetId: targetUnit.id,
            targetName: targetUnit.name,
            perceivedByCaster: plannedTarget.perceivedByCaster,
            status: "resisted-save",
            srPassed,
            saveSucceeded: true,
            saveTotal,
            saveDc: plannedTarget.saveDc,
            conditionsApplied: [],
            conditionsRemoved: [],
            summaryPt: msg,
          });
          break;
        }
        const eff = buildP7ActiveEffect({
          id: effectId,
          spec,
          sourceActorId: actor.id,
          appliedRound: state.round,
          casterLevel: cl,
          spellLevel: plan.slotDebit.nativeSpellLevel,
          schedule: plan.durationSchedule,
          conditions: ["prone"],
          saveDc: plannedTarget.saveDc,
          saveType: "will",
          sourceHiddenFromPlayers: hiddenSource,
          description: "Gargalhada incontrolável: cai prostrado e não realiza ações, mas NÃO fica indefeso (helpless).",
        });
        const msg = `${targetUnit.name} cai prostrado em Gargalhada Histérica por ${plan.durationSchedule.durationRounds} rodadas (sem ações, mas não indefeso).`;
        events.push({ type: "spell", actorId: actor.id, targetId: targetUnit.id, message: msg });
        outcomes.push({
          targetId: targetUnit.id,
          targetName: targetUnit.name,
          perceivedByCaster: plannedTarget.perceivedByCaster,
          status: "affected",
          srPassed,
          saveSucceeded: false,
          saveTotal,
          saveDc: plannedTarget.saveDc,
          conditionsApplied: ["prone"],
          conditionsRemoved: [],
          effectToApply: eff,
          incapacitatedWithoutHelpless: true,
          ...(notice ? { behavioralNoticePt: notice } : {}),
          summaryPt: msg,
        });
        break;
      }

      case "halt-undead": {
        if (plannedTarget.requiresSave && saveSucceeded) {
          const msg = `${targetUnit.name} (morto-vivo inteligente) resiste a Imobilizar Mortos-Vivos (Vontade ${saveTotal} contra CD ${plannedTarget.saveDc}).`;
          events.push({ type: "save", actorId: actor.id, targetId: targetUnit.id, message: msg });
          outcomes.push({
            targetId: targetUnit.id,
            targetName: targetUnit.name,
            perceivedByCaster: plannedTarget.perceivedByCaster,
            status: "resisted-save",
            srPassed,
            saveSucceeded: true,
            saveTotal,
            saveDc: plannedTarget.saveDc,
            conditionsApplied: [],
            conditionsRemoved: [],
            summaryPt: msg,
          });
          break;
        }
        const eff = buildP7ActiveEffect({
          id: effectId,
          spec,
          sourceActorId: actor.id,
          appliedRound: state.round,
          casterLevel: cl,
          spellLevel: plan.slotDebit.nativeSpellLevel,
          schedule: plan.durationSchedule,
          conditions: ["paralyzed"],
          ...(plannedTarget.saveDc !== undefined ? { saveDc: plannedTarget.saveDc } : {}),
          saveType: "will",
          sourceHiddenFromPlayers: hiddenSource,
          description:
            "Morto-vivo imobilizado (quebra imediatamente se atacado ou sofrer dano; sem TR repetido por turno).",
        });
        const noSaveNote = plannedTarget.requiresSave
          ? `Vontade ${saveTotal} contra CD ${plannedTarget.saveDc}`
          : "morto-vivo sem mente — sem TR";
        const msg = `${targetUnit.name} é imobilizado por Imobilizar Mortos-Vivos por ${plan.durationSchedule.durationRounds} rodadas (${noSaveNote}).`;
        events.push({ type: "spell", actorId: actor.id, targetId: targetUnit.id, message: msg });
        outcomes.push({
          targetId: targetUnit.id,
          targetName: targetUnit.name,
          perceivedByCaster: plannedTarget.perceivedByCaster,
          status: "affected",
          srPassed,
          ...(saveSucceeded !== undefined ? { saveSucceeded } : {}),
          ...(saveTotal !== undefined ? { saveTotal } : {}),
          ...(plannedTarget.saveDc !== undefined ? { saveDc: plannedTarget.saveDc } : {}),
          conditionsApplied: ["paralyzed"],
          conditionsRemoved: [],
          effectToApply: eff,
          breaksOnAttackOrDamage: true,
          summaryPt: msg,
        });
        break;
      }

      case "scare": {
        const incomingStage = saveSucceeded ? "shaken" : "frightened";
        const durationRounds = saveSucceeded ? 1 : (plan.durationSchedule.durationRounds ?? cl);
        const durationSeconds = durationRounds * 6;
        const escalation = evaluateFearEscalation(currentFearStage(targetUnit), incomingStage);
        const eff = buildP7ActiveEffect({
          id: effectId,
          spec,
          sourceActorId: actor.id,
          appliedRound: state.round,
          casterLevel: cl,
          spellLevel: plan.slotDebit.nativeSpellLevel,
          schedule: plan.durationSchedule,
          remainingRoundsOverride: durationRounds,
          remainingSecondsOverride: durationSeconds,
          conditions: [escalation.resulting],
          saveDc: plannedTarget.saveDc,
          saveType: "will",
          sourceHiddenFromPlayers: hiddenSource,
          description: `Medo (${escalation.resulting}): −2 em ataques, TRs, perícias e testes de atributo.`,
        });
        const msg = saveSucceeded
          ? `${targetUnit.name} passa em Vontade (${saveTotal} contra CD ${plannedTarget.saveDc}) e fica ${escalation.resulting} por 1 rodada (Assustar).`
          : `${targetUnit.name} falha em Vontade (${saveTotal} contra CD ${plannedTarget.saveDc}) e fica ${escalation.resulting} por ${durationRounds} rodadas (Assustar).`;
        events.push({ type: "spell", actorId: actor.id, targetId: targetUnit.id, message: msg });
        outcomes.push({
          targetId: targetUnit.id,
          targetName: targetUnit.name,
          perceivedByCaster: plannedTarget.perceivedByCaster,
          status: saveSucceeded ? "partial" : "affected",
          srPassed,
          saveSucceeded,
          saveTotal,
          saveDc: plannedTarget.saveDc,
          conditionsApplied: [escalation.resulting],
          conditionsRemoved: escalation.conditionsToRemove,
          effectToApply: eff,
          requiresGmArbitration: plannedTarget.pcControlPolicy.requiresGmArbitration,
          ...(notice ? { behavioralNoticePt: notice } : {}),
          summaryPt: msg,
        });
        break;
      }

      case "bestow-curse": {
        if (saveSucceeded) {
          const msg = `${targetUnit.name} resiste a Rogar Maldição (Vontade ${saveTotal} contra CD ${plannedTarget.saveDc}).`;
          events.push({ type: "save", actorId: actor.id, targetId: targetUnit.id, message: msg });
          outcomes.push({
            targetId: targetUnit.id,
            targetName: targetUnit.name,
            perceivedByCaster: plannedTarget.perceivedByCaster,
            status: "resisted-save",
            touchHit,
            srPassed,
            saveSucceeded: true,
            saveTotal,
            saveDc: plannedTarget.saveDc,
            conditionsApplied: [],
            conditionsRemoved: [],
            summaryPt: msg,
          });
          break;
        }
        const curseChoice = plan.curseChoice!;
        const curseSpecId = bestowCurseSpecIdForChoice(curseChoice);
        const existingSameModeIds = (targetUnit.activeEffects ?? [])
          .filter((e) => e.effectSpecId === curseSpecId)
          .map((e) => e.id);

        if (curseChoice.mode === "ability-decrease") {
          const penalties = { [curseChoice.ability]: 6 };
          const castImpact =
            curseChoice.ability === targetUnit.spellAbility
              ? evaluateMentalPenaltySpellcastingImpact(targetUnit, penalties)
              : undefined;
          const eff = buildP7ActiveEffect({
            id: effectId,
            spec,
            effectSpecId: curseSpecId,
            sourceActorId: actor.id,
            appliedRound: state.round,
            casterLevel: cl,
            spellLevel: plan.slotDebit.nativeSpellLevel,
            schedule: plan.durationSchedule,
            conditions: [],
            saveDc: plannedTarget.saveDc,
            saveType: "will",
            sourceHiddenFromPlayers: hiddenSource,
            label: `Rogar Maldição (−6 ${curseChoice.ability.toUpperCase()})`,
            description: `Redução permanente de −6 em ${curseChoice.ability.toUpperCase()} (mínimo 1; não dissipável).`,
            abilityBonus: { [curseChoice.ability]: -6 },
            isCurse: true,
            removableByRemoveCurse: true,
          });
          const msg = `${targetUnit.name} sofre Rogar Maldição: −6 em ${curseChoice.ability.toUpperCase()} (mínimo 1, Permanente).`;
          events.push({ type: "spell", actorId: actor.id, targetId: targetUnit.id, message: msg });
          outcomes.push({
            targetId: targetUnit.id,
            targetName: targetUnit.name,
            perceivedByCaster: plannedTarget.perceivedByCaster,
            status: "affected",
            touchHit,
            srPassed,
            saveSucceeded: false,
            saveTotal,
            saveDc: plannedTarget.saveDc,
            conditionsApplied: [],
            conditionsRemoved: [],
            effectToApply: eff,
            effectsToRemoveIds: existingSameModeIds,
            abilityPenalty: {
              kind: "ability-penalty",
              spellId: "bestow-curse",
              penalties,
              minimumScoreFloor: 1,
              isAbilityDamage: false,
              ...(castImpact
                ? {
                    blockedSpellCircles: castImpact.blockedSpellCircles,
                    maxCastableSpellLevelAfter: castImpact.maxCastableSpellLevelAfter,
                  }
                : {}),
            },
            ...(notice ? { behavioralNoticePt: notice } : {}),
            summaryPt: msg,
          });
        } else if (curseChoice.mode === "rolls-penalty") {
          const eff = buildP7ActiveEffect({
            id: effectId,
            spec,
            effectSpecId: curseSpecId,
            sourceActorId: actor.id,
            appliedRound: state.round,
            casterLevel: cl,
            spellLevel: plan.slotDebit.nativeSpellLevel,
            schedule: plan.durationSchedule,
            conditions: [],
            saveDc: plannedTarget.saveDc,
            saveType: "will",
            sourceHiddenFromPlayers: hiddenSource,
            label: "Rogar Maldição (−4 testes)",
            description: "−4 em ataques, testes de resistência, testes de atributo e perícias (Permanente; não dissipável).",
            attackBonus: -4,
            saveBonus: -4,
            isCurse: true,
            removableByRemoveCurse: true,
          });
          const msg = `${targetUnit.name} sofre Rogar Maldição: −4 em ataques, TRs, perícias e testes de atributo (Permanente).`;
          events.push({ type: "spell", actorId: actor.id, targetId: targetUnit.id, message: msg });
          outcomes.push({
            targetId: targetUnit.id,
            targetName: targetUnit.name,
            perceivedByCaster: plannedTarget.perceivedByCaster,
            status: "affected",
            touchHit,
            srPassed,
            saveSucceeded: false,
            saveTotal,
            saveDc: plannedTarget.saveDc,
            conditionsApplied: [],
            conditionsRemoved: [],
            effectToApply: eff,
            effectsToRemoveIds: existingSameModeIds,
            ...(notice ? { behavioralNoticePt: notice } : {}),
            summaryPt: msg,
          });
        } else {
          const eff = buildP7ActiveEffect({
            id: effectId,
            spec,
            effectSpecId: curseSpecId,
            sourceActorId: actor.id,
            appliedRound: state.round,
            casterLevel: cl,
            spellLevel: plan.slotDebit.nativeSpellLevel,
            schedule: plan.durationSchedule,
            conditions: [],
            saveDc: plannedTarget.saveDc,
            saveType: "will",
            sourceHiddenFromPlayers: hiddenSource,
            label: "Rogar Maldição (50% sem ação)",
            description: "50% de chance a cada turno de não realizar nenhuma ação (Permanente; não dissipável).",
            isCurse: true,
            removableByRemoveCurse: true,
          });
          const msg = `${targetUnit.name} sofre Rogar Maldição: 50% de chance a cada turno de perder a ação (Permanente).`;
          events.push({ type: "spell", actorId: actor.id, targetId: targetUnit.id, message: msg });
          outcomes.push({
            targetId: targetUnit.id,
            targetName: targetUnit.name,
            perceivedByCaster: plannedTarget.perceivedByCaster,
            status: "affected",
            touchHit,
            srPassed,
            saveSucceeded: false,
            saveTotal,
            saveDc: plannedTarget.saveDc,
            conditionsApplied: [],
            conditionsRemoved: [],
            effectToApply: eff,
            effectsToRemoveIds: existingSameModeIds,
            inactionChancePercent: 50,
            ...(notice ? { behavioralNoticePt: notice } : {}),
            summaryPt: msg,
          });
        }
        break;
      }

      case "ray-of-exhaustion": {
        const trans = evaluateFatigueExhaustionTransition({
          spellId: "ray-of-exhaustion",
          target: targetUnit,
          saveSucceeded,
        });
        if (!trans.applied || !trans.resultingCondition) {
          const msg = trans.noEffectReasonPt ?? "Raio da Exaustão sem efeito.";
          events.push({ type: "spell", actorId: actor.id, targetId: targetUnit.id, message: msg });
          outcomes.push({
            targetId: targetUnit.id,
            targetName: targetUnit.name,
            perceivedByCaster: plannedTarget.perceivedByCaster,
            status: "no-effect",
            touchHit,
            srPassed,
            saveSucceeded,
            saveTotal,
            saveDc: plannedTarget.saveDc,
            conditionsApplied: [],
            conditionsRemoved: [],
            summaryPt: msg,
          });
          break;
        }
        const eff = buildP7ActiveEffect({
          id: effectId,
          spec,
          sourceActorId: actor.id,
          appliedRound: state.round,
          casterLevel: cl,
          spellLevel: plan.slotDebit.nativeSpellLevel,
          schedule: plan.durationSchedule,
          conditions: [trans.resultingCondition],
          saveDc: plannedTarget.saveDc,
          saveType: "fort",
          sourceHiddenFromPlayers: hiddenSource,
          description: `${trans.resultingCondition === "exhausted" ? "Exausto" : "Fatigado"} temporário (encerra ao expirar a magia).`,
        });
        const msg = `${targetUnit.name} fica ${trans.resultingCondition === "exhausted" ? "exausto" : "fatigado"} por ${plan.durationSchedule.durationRounds} rodadas (Raio da Exaustão, Fortitude ${saveTotal} contra CD ${plannedTarget.saveDc}).`;
        events.push({ type: "spell", actorId: actor.id, targetId: targetUnit.id, message: msg });
        outcomes.push({
          targetId: targetUnit.id,
          targetName: targetUnit.name,
          perceivedByCaster: plannedTarget.perceivedByCaster,
          status: saveSucceeded && trans.resultingCondition === "fatigued" ? "partial" : "affected",
          touchHit,
          srPassed,
          saveSucceeded,
          saveTotal,
          saveDc: plannedTarget.saveDc,
          conditionsApplied: trans.conditionsToAdd,
          conditionsRemoved: trans.conditionsToRemove,
          effectToApply: eff,
          summaryPt: msg,
        });
        break;
      }

      case "waves-of-fatigue":
      case "waves-of-exhaustion": {
        const trans = evaluateFatigueExhaustionTransition({
          spellId: spec.id,
          target: targetUnit,
        });
        if (!trans.applied || !trans.resultingCondition) {
          const msg = trans.noEffectReasonPt ?? `${spec.namePt} sem efeito sobre ${targetUnit.name}.`;
          events.push({ type: "spell", actorId: actor.id, targetId: targetUnit.id, message: msg });
          outcomes.push({
            targetId: targetUnit.id,
            targetName: targetUnit.name,
            perceivedByCaster: plannedTarget.perceivedByCaster,
            status: "no-effect",
            srPassed,
            conditionsApplied: [],
            conditionsRemoved: [],
            summaryPt: msg,
          });
          break;
        }
        const msg = `${targetUnit.name} fica ${trans.resultingCondition === "exhausted" ? "exausto" : "fatigado"} (${spec.namePt}, Instantânea — não dissipável).`;
        events.push({ type: "spell", actorId: actor.id, targetId: targetUnit.id, message: msg });
        outcomes.push({
          targetId: targetUnit.id,
          targetName: targetUnit.name,
          perceivedByCaster: plannedTarget.perceivedByCaster,
          status: "affected",
          srPassed,
          conditionsApplied: trans.conditionsToAdd,
          conditionsRemoved: trans.conditionsToRemove,
          summaryPt: msg,
        });
        break;
      }

      case "touch-of-idiocy": {
        const penRoll = lookupRoll(rollsByKey, `effect:${targetUnit.id}:idiocy-penalty`, 1, 6);
        if (!penRoll.ok) return penRoll;
        const built = buildTouchOfIdiocyPenaltyProposal(targetUnit, penRoll.roll.value);
        // Preserva a maior duração restante se já existia Toque da Idiotice no alvo
        const prevMaxRemaining = Math.max(
          0,
          ...(targetUnit.activeEffects ?? [])
            .filter((e) => e.effectSpecId === "spell:touch-of-idiocy")
            .map((e) => e.remainingRounds ?? 0),
        );
        const finalRounds = Math.max(prevMaxRemaining, plan.durationSchedule.durationRounds ?? cl * 100);
        const eff = buildP7ActiveEffect({
          id: effectId,
          spec,
          sourceActorId: actor.id,
          appliedRound: state.round,
          casterLevel: cl,
          spellLevel: plan.slotDebit.nativeSpellLevel,
          schedule: plan.durationSchedule,
          remainingRoundsOverride: finalRounds,
          remainingSecondsOverride: finalRounds * 6,
          conditions: [],
          sourceHiddenFromPlayers: hiddenSource,
          label: `Toque da Idiotice (−${built.effectiveMagnitude} INT/SAB/CAR)`,
          description: `Penalidade de −${built.effectiveMagnitude} em INT, SAB e CAR (mínimo 1; não é dano de atributo; não empilha consigo mesma).`,
          abilityBonus: {
            int: -built.effectiveMagnitude,
            wis: -built.effectiveMagnitude,
            cha: -built.effectiveMagnitude,
          },
        });
        const msg = `${targetUnit.name} sofre penalidade de −${built.effectiveMagnitude} em INT, SAB e CAR (mínimo 1) por Toque da Idiotice.`;
        events.push({ type: "spell", actorId: actor.id, targetId: targetUnit.id, message: msg });
        outcomes.push({
          targetId: targetUnit.id,
          targetName: targetUnit.name,
          perceivedByCaster: plannedTarget.perceivedByCaster,
          status: "affected",
          touchHit,
          srPassed,
          conditionsApplied: [],
          conditionsRemoved: [],
          effectToApply: eff,
          effectsToRemoveIds: built.replacesEffectIds,
          abilityPenalty: built.proposal,
          summaryPt: msg,
        });
        break;
      }

      case "chill-touch": {
        if (isUndeadCreature(targetUnit)) {
          if (saveSucceeded) {
            const msg = `${targetUnit.name} (morto-vivo) resiste à fuga de Toque Macabro (Vontade ${saveTotal} contra CD ${plannedTarget.saveDc}).`;
            events.push({ type: "save", actorId: actor.id, targetId: targetUnit.id, message: msg });
            outcomes.push({
              targetId: targetUnit.id,
              targetName: targetUnit.name,
              perceivedByCaster: plannedTarget.perceivedByCaster,
              status: "resisted-save",
              touchHit,
              srPassed,
              saveSucceeded: true,
              saveTotal,
              saveDc: plannedTarget.saveDc,
              conditionsApplied: [],
              conditionsRemoved: [],
              summaryPt: msg,
            });
            break;
          }
          const panicRoll = lookupRoll(rollsByKey, `effect:${targetUnit.id}:undead-panic-d4`, 1, 4);
          if (!panicRoll.ok) return panicRoll;
          const panicRounds = panicRoll.roll.value + cl;
          const esc = evaluateFearEscalation(currentFearStage(targetUnit), "panicked");
          const eff = buildP7ActiveEffect({
            id: effectId,
            spec,
            effectSpecId: "spell:chill-touch:undead-panic",
            sourceActorId: actor.id,
            appliedRound: state.round,
            casterLevel: cl,
            spellLevel: plan.slotDebit.nativeSpellLevel,
            schedule: plan.durationSchedule,
            remainingRoundsOverride: panicRounds,
            remainingSecondsOverride: panicRounds * 6,
            conditions: [esc.resulting],
            saveDc: plannedTarget.saveDc,
            saveType: "will",
            sourceHiddenFromPlayers: hiddenSource,
            label: "Toque Macabro (Apavorado)",
            description: `Morto-vivo foge como apavorado por ${panicRounds} rodadas (1d4 + NC).`,
          });
          const msg = `${targetUnit.name} (morto-vivo) falha em Vontade e foge apavorado por ${panicRounds} rodadas (Toque Macabro).`;
          events.push({ type: "spell", actorId: actor.id, targetId: targetUnit.id, message: msg });
          outcomes.push({
            targetId: targetUnit.id,
            targetName: targetUnit.name,
            perceivedByCaster: plannedTarget.perceivedByCaster,
            status: "affected",
            touchHit,
            srPassed,
            saveSucceeded: false,
            saveTotal,
            saveDc: plannedTarget.saveDc,
            conditionsApplied: [esc.resulting],
            conditionsRemoved: esc.conditionsToRemove,
            effectToApply: eff,
            ...(notice ? { behavioralNoticePt: notice } : {}),
            summaryPt: msg,
          });
          break;
        }

        // Criatura viva: 1d6 energia negativa (2d6 em crítico) + 1 dano de FOR (2 em crítico; Fortitude anula só o dano de FOR)
        const dmgMax = touchCritical ? 12 : 6;
        const dmgMin = touchCritical ? 2 : 1;
        const dmgRoll = lookupRoll(rollsByKey, `effect:${targetUnit.id}:chill-damage`, dmgMin, dmgMax);
        if (!dmgRoll.ok) return dmgRoll;
        const hpDamage = Math.floor(dmgRoll.roll.value);

        const strImmune = plannedTarget.immunity.partialImmunityKind === "str-damage-only";
        const appliesStrDamage = !strImmune && saveSucceeded === false;
        const strDamageAmount = touchCritical ? 2 : 1;
        const strEval = appliesStrDamage
          ? evaluateChillTouchAbilityDamage(targetUnit, strDamageAmount)
          : undefined;

        const msg = appliesStrDamage
          ? `${targetUnit.name} sofre ${hpDamage} de dano de energia negativa e ${strDamageAmount} de DANO REAL DE FORÇA (Toque Macabro${touchCritical ? ", crítico ×2" : ""}).`
          : `${targetUnit.name} sofre ${hpDamage} de dano de energia negativa (Toque Macabro${touchCritical ? ", crítico ×2" : ""}; ${strImmune ? "imune a dano de atributo" : `passou em Fortitude ${saveTotal} contra CD ${plannedTarget.saveDc} evitando dano de FOR`}).`;
        events.push({
          type: "damage",
          actorId: actor.id,
          targetId: targetUnit.id,
          dealt: hpDamage,
          message: msg,
        });
        outcomes.push({
          targetId: targetUnit.id,
          targetName: targetUnit.name,
          perceivedByCaster: plannedTarget.perceivedByCaster,
          status: appliesStrDamage ? "affected" : "partial",
          touchHit,
          touchCritical,
          srPassed,
          ...(saveSucceeded !== undefined ? { saveSucceeded } : {}),
          ...(saveTotal !== undefined ? { saveTotal } : {}),
          ...(plannedTarget.saveDc !== undefined ? { saveDc: plannedTarget.saveDc } : {}),
          hpDamageDealt: hpDamage,
          hpDamageType: "magic",
          conditionsApplied: strEval?.triggersZeroStrParalysis ? ["paralyzed", "helpless"] : [],
          conditionsRemoved: [],
          ...(strEval ? { abilityDamage: strEval.proposal } : {}),
          summaryPt: msg,
        });
        break;
      }

      case "enervation": {
        if (isUndeadCreature(targetUnit)) {
          const d4Roll = lookupRoll(rollsByKey, `effect:${targetUnit.id}:enervation-undead-d4`, 1, 4);
          if (!d4Roll.ok) return d4Roll;
          const tempProposal = buildEnervationUndeadTempHpProposal(d4Roll.roll.value);
          const eff = buildP7ActiveEffect({
            id: effectId,
            spec,
            effectSpecId: tempProposal.sourceId,
            sourceActorId: actor.id,
            appliedRound: state.round,
            casterLevel: cl,
            spellLevel: plan.slotDebit.nativeSpellLevel,
            schedule: plan.durationSchedule,
            remainingRoundsOverride: tempProposal.durationRounds,
            remainingSecondsOverride: tempProposal.durationSeconds,
            conditions: [],
            sourceHiddenFromPlayers: hiddenSource,
            label: `Drenar Temporário (+${tempProposal.amount} PV temp)`,
            description: `Morto-vivo energizado com ${tempProposal.amount} PV temporários por 1 hora.`,
          });
          const msg = `${targetUnit.name} (morto-vivo) recebe ${tempProposal.amount} PV temporários por 1 hora (Drenar Temporário).`;
          events.push({ type: "spell", actorId: actor.id, targetId: targetUnit.id, message: msg });
          outcomes.push({
            targetId: targetUnit.id,
            targetName: targetUnit.name,
            perceivedByCaster: plannedTarget.perceivedByCaster,
            status: "affected",
            touchHit,
            touchCritical: false, // PV temporários em morto-vivo não dobram em crítico
            srPassed,
            conditionsApplied: [],
            conditionsRemoved: [],
            effectToApply: eff,
            tempHpGrant: tempProposal,
            summaryPt: msg,
          });
          break;
        }

        const minNeg = touchCritical ? 2 : 1;
        const maxNeg = touchCritical ? 8 : 4;
        const negRoll = lookupRoll(rollsByKey, `effect:${targetUnit.id}:enervation-neg-levels`, minNeg, maxNeg);
        if (!negRoll.ok) return negRoll;
        const negProposal = buildEnervationLivingProposal({
          target: targetUnit,
          casterLevel: cl,
          rolledNegativeLevels: negRoll.roll.value,
        });
        const eff = buildP7ActiveEffect({
          id: effectId,
          spec,
          sourceActorId: actor.id,
          appliedRound: state.round,
          casterLevel: cl,
          spellLevel: plan.slotDebit.nativeSpellLevel,
          schedule: plan.durationSchedule,
          remainingRoundsOverride: negProposal.durationRounds,
          remainingSecondsOverride: negProposal.durationSeconds,
          conditions: [],
          sourceHiddenFromPlayers: hiddenSource,
          label: `Drenar Temporário (${negProposal.count} nível(is) negativo(s))`,
          description: `${negProposal.count} nível(is) negativo(s) temporário(s) por ${negProposal.durationHours} h (sem risco de dreno permanente; −1 em ataques/TRs/perícias/testes/NC e −5 PV/nível).`,
        });
        const deathNote = negProposal.causesInstantDeath
          ? " Total de níveis negativos atingiu os DVs — alvo morre instantaneamente!"
          : "";
        const slotChoiceNote = negProposal.requiresPlayerSlotChoice
          ? ` Jogador deve escolher qual magia preparada de ${negProposal.highestSpellCircleAffected}º círculo perder.`
          : "";
        const msg = `${targetUnit.name} ganha ${negProposal.count} nível(is) negativo(s) por ${negProposal.durationHours} h (Drenar Temporário${touchCritical ? ", crítico ×2" : ""}).${deathNote}${slotChoiceNote}`;
        events.push({ type: "spell", actorId: actor.id, targetId: targetUnit.id, message: msg });
        outcomes.push({
          targetId: targetUnit.id,
          targetName: targetUnit.name,
          perceivedByCaster: plannedTarget.perceivedByCaster,
          status: "affected",
          touchHit,
          touchCritical,
          srPassed,
          conditionsApplied: negProposal.causesInstantDeath ? ["dead"] : [],
          conditionsRemoved: [],
          effectToApply: negProposal.causesInstantDeath ? undefined : eff,
          negativeLevels: negProposal,
          requiresGmArbitration: negProposal.requiresPlayerSlotChoice,
          summaryPt: msg,
        });
        break;
      }
    }
  }

  const chillTouchChargePool =
    spec.id === "chill-touch"
      ? createChillTouchChargePool({
          casterId: actor.id,
          castActionId: plan.replayFingerprint,
          casterLevel: cl,
          saveDc: plan.slotDebit.saveDc,
          initialTouchConsumed: chillTouchConsumedInitial,
        })
      : undefined;

  return {
    ok: true,
    contractVersion: P7_CONTROL_CONTRACT_VERSION,
    replayFingerprint: plan.replayFingerprint,
    spellId: plan.spellId,
    actorId: actor.id,
    actorName: actor.name,
    slotDebit: plan.slotDebit,
    miscastByDeafness: false,
    ...(chillTouchChargePool ? { chillTouchChargePool } : {}),
    outcomes,
    events,
  };
}

/**
 * Simulador puro e IMUTÁVEL de aplicação de uma `P7HostPrivateResolution` sobre um `CombatState`
 * (para testes determinísticos e blueprint do integrador serial; nunca muta o `state` recebido).
 */
export function applyP7ControlResolutionToCombatState(
  state: CombatState,
  resolution: P7HostPrivateResolution,
): CombatState {
  const next: CombatState = structuredClone(state);
  const actor = next.combatants.find((c) => c.id === resolution.actorId);
  if (actor) {
    // Debitar ação
    if (resolution.slotDebit.requiresFullRoundAction) {
      actor.usedFullRound = true;
      actor.usedStandard = true;
      actor.usedMove = true;
    } else {
      actor.usedStandard = true;
    }

    // Debitar espaço exato
    if (
      (resolution.slotDebit.originKind === "prepared" ||
        resolution.slotDebit.originKind === "anyspell") &&
      resolution.slotDebit.preparedEntryId
    ) {
      const entry = actor.preparedEntries?.find(
        (e) => e.entryId === resolution.slotDebit.preparedEntryId,
      );
      if (entry) entry.spent = true;
    } else if (
      resolution.slotDebit.originKind === "spontaneous" &&
      resolution.slotDebit.spontaneousSlotLevel !== undefined
    ) {
      const slot = actor.spellSlots.find(
        (s) => s.level === resolution.slotDebit.spontaneousSlotLevel,
      );
      if (slot && slot.remaining > 0) slot.remaining -= 1;
    }

    if (resolution.slotDebit.turnUndeadCost > 0 && actor.turnUndeadRemaining !== undefined) {
      actor.turnUndeadRemaining = Math.max(
        0,
        actor.turnUndeadRemaining - resolution.slotDebit.turnUndeadCost,
      );
    }
  }

  for (const outcome of resolution.outcomes) {
    const target = next.combatants.find((c) => c.id === outcome.targetId);
    if (!target) continue;

    // Remover efeitos substituídos (ex.: sobreposição de mesmo modo de bestow-curse ou touch-of-idiocy)
    if (outcome.effectsToRemoveIds?.length) {
      const removeSet = new Set(outcome.effectsToRemoveIds);
      target.activeEffects = (target.activeEffects ?? []).filter((e) => !removeSet.has(e.id));
    }

    // Remover condições substituídas (ex.: fatigued -> exhausted, shaken -> frightened/panicked)
    for (const cond of outcome.conditionsRemoved) {
      removeCondition(target, cond);
    }

    // Dano de PV (ex.: chill-touch 1d6 energia negativa)
    if (outcome.hpDamageDealt && outcome.hpDamageDealt > 0) {
      const absorbed = absorbTemporaryHp(target, outcome.hpDamageDealt);
      const remainingDamage = Math.max(0, outcome.hpDamageDealt - absorbed);
      if (remainingDamage > 0) {
        target.hp -= remainingDamage;
      }
      syncVitalConditions(target);
    }

    // Dano REAL de atributo (chill-touch 1 FOR — pode zerar FOR → paralisado + indefeso)
    if (outcome.abilityDamage && !hasCondition(target, "dead")) {
      applyCombatantAbilityDamage(
        target,
        outcome.abilityDamage.ability,
        outcome.abilityDamage.amount,
      );
    }

    // Níveis negativos (enervation — acumulam e matam se >= DV)
    if (outcome.negativeLevels && !hasCondition(target, "dead")) {
      applyNegativeLevels(target, outcome.negativeLevels.count);
      if (outcome.negativeLevels.causesInstantDeath) {
        target.hp = -10;
        target.conditions = ["dead"];
        target.activeEffects = [];
        clearTemporaryHp(target);
      }
    }

    // PV temporários em morto-vivo (enervation 1d4 × 5 por 1h)
    if (outcome.tempHpGrant && !hasCondition(target, "dead")) {
      grantTemporaryHp(
        target,
        outcome.tempHpGrant.sourceId,
        outcome.tempHpGrant.amount,
        outcome.effectToApply?.id ?? outcome.tempHpGrant.sourceId,
      );
    }

    // Aplicar ActiveEffect ou condições instantâneas (`waves-of-fatigue` / `waves-of-exhaustion`)
    if (outcome.effectToApply && !hasCondition(target, "dead")) {
      applyActiveEffect(target, outcome.effectToApply);
    } else if (!hasCondition(target, "dead")) {
      for (const cond of outcome.conditionsApplied) {
        if (cond !== "dead") addCondition(target, cond, false);
      }
    }
  }

  next.log = [...next.log, ...resolution.events];
  return next;
}
