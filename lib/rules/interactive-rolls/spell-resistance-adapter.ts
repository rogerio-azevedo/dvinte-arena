import { charmAnimalTargetError } from "../spells/p2-rules";
import {instantDeathImmunity} from "../spells/instant-death";
import type {
  Ability,
  CombatAction,
  CombatState,
  Combatant,
  RollModifier,
} from "@/lib/rules/types";
import type { SpellDef } from "@/lib/rules/spells/catalog";
import { collectP7WavesVictims, p7WavesImmunity } from "@/lib/rules/spells/p7-control/waves-host";
import { isP7WavesSpellId } from "@/lib/rules/spells/p7-control/runtime-ids";
import { getSpellEffect } from "@/lib/rules/spells/effects";
import { effectiveSpellResistance } from "@/lib/rules/spells/p1b-rules";
import { resolveAndValidateP1bTargets } from "@/lib/rules/spells/p1b-combat";
import { resolveAndValidateInflictMassTargets } from "@/lib/rules/spells/r2-damage/runtime-adapter";
import { resolveAndValidateHorridWiltingTargets } from "@/lib/rules/spells/p6-damage/runtime-adapter";
import { doesLinePenetrateSilenceZone, isPlantUnit } from "@/lib/rules/spells/p6-damage/shared";
import { collectCrushingDespairConeVictims } from "@/lib/rules/spells/p6-mass-buffs/engine-adapter";
import { isImmuneToMindAffecting, isSonicDamageBlockedBySilence } from "@/lib/rules/spells/p2-rules";
import { hasAntimagicSuppressionAt } from "@/lib/rules/flight";
import { penetrationBonus } from "@/lib/rules/combat/feats";
import { hasCondition } from "@/lib/rules/conditions";
import { combatantElevationFeet, elevationAt } from "@/lib/rules/terrain";
import {
  enqueuePendingRoll,
  shouldPromptInteractiveRollForCombatant,
} from "./core";
import type { PendingRollRequest, PendingSpellSrBatch, SpellSrCastMetadata } from "./types";

/**
 * Adapter modular de Resistência à Magia (RM / Spell Resistance — D&D 3.5).
 *
 * Arquitetura e boundary com P2 (motor de magias em outra frente):
 * - NÃO reimplementa efeitos de magia, áreas, dano ou saves.
 * - Recebe callbacks mínimos do motor canônico (`collectAreaVictims`, `collectSleepVictims`,
 *   `hasSpellImmunityAgainst`, `hasAntimagicAt`, etc.) para descobrir quais alvos elegíveis
 *   realmente exigem rolagem de RM (`1d20 + NC + Penetração em Magia >= RM`).
 * - Quando o conjurador é controlado por humano e há >= 1 alvo com RM > 0 elegível,
 *   enfileira 1 pedido interativo por alvo no mesmo `groupId` e guarda um `PendingSpellSrBatch`
 *   serializável (server-only) em `state.interactiveRolls.pendingSpellSrBatches`.
 * - Assim que todos os pedidos de RM do lote são resolvidos (clique ou timeout 10s),
 *   o motor executa `resolveSpellEffect` EXATAMENTE UMA VEZ passando `srPreResolvedOutcomes`,
 *   sem gastar slot de novo, sem duplicar dano e encadeando normalmente nos saves dos alvos!
 * - Novas magias de P2 que fluem por `resolveSpell` -> `resolveSpellEffect` -> `spellResisted`
 *   herdam automaticamente o fluxo interativo assim que declararem seus alvos no `getSpellEffect`
 *   (ou no resolver multi-alvo).
 */
export interface SpellSrAdapterContext {
  state: CombatState;
  actor: Combatant;
  spell: SpellDef;
  action: CombatAction;
  effectiveCl: number;
  spellAbilityOverride?: Ability;
  /** Metadados canônicos server-only congelados para retomada pós-RM sem deriva de círculo/origem/metamagia. */
  castMetadata?: SpellSrCastMetadata;
  hostileCast: boolean;
  nowMs?: number;
  /** Quando true (ex.: Cure vs morto-vivo após toque acertar), só avalia o targetId específico. */
  singleTargetAfterTouch?: Combatant;
  /** Predicado opcional de percepção do conjurador; alvos ocultos em AoE resolvem RM privadamente no host sem espera observável. */
  isTargetPerceivedByCaster?: (target: Combatant) => boolean;
  hasSpellImmunityAgainst: (target: Combatant, spellId: string) => boolean;
  hasAntimagicSuppressionAt: (state: CombatState, target: Combatant) => boolean;
  hasMagicMissileShield: (target: Combatant) => boolean;
  hasDeathWardProtection: (target: Combatant) => boolean;
  isUndeadCombatant: (target: Combatant) => boolean;
  isConstructCombatant: (target: Combatant) => boolean;
  isLivingCureTarget: (target: Combatant) => boolean;
  isTargetableEnemy: (target: Combatant) => boolean;
  collectAreaDamageVictims: (
    state: CombatState,
    actor: Combatant,
    focus: Combatant | null,
    spell: SpellDef,
    cl: number,
    opts?: { focusPosition?: { x: number; y: number }; focusElevationFeet?: number },
  ) => Combatant[];
  collectAreaVictims: (state: CombatState, actor: Combatant, focus: Combatant, spell: SpellDef) => Combatant[];
  collectSleepVictims: (state: CombatState, actor: Combatant, focus: Combatant, spell: SpellDef, hdBudget: number, maxTargetHd?: number) => Combatant[];
  collectEnemyPenaltyFoes: (state: CombatState, actor: Combatant, radiusFeet: number) => Combatant[];
}

export interface EligibleSrTarget {
  target: Combatant;
  sr: number;
}

function isTargetEligibleForSrRoll(
  ctx: SpellSrAdapterContext,
  target: Combatant,
  includeAlly: boolean,
): EligibleSrTarget | null {
  if (target.id === ctx.actor.id) return null;
  if (!includeAlly && target.team === ctx.actor.team) return null;
  // Imunidade à Magia é determinística (sem rolagem de d20)
  if (ctx.hasSpellImmunityAgainst(target, ctx.spell.id)) return null;
  const sr = effectiveSpellResistance(target, {
    inAntimagic: ctx.hasAntimagicSuppressionAt(ctx.state, target),
  });
  if (sr <= 0) return null;
  return { target, sr };
}

export interface InteractiveSpellSrPlan {
  eligible: EligibleSrTarget[];
  /** Todos os alvos legais selecionados no instante da conjuração (com ou sem RM), na ordem canônica. */
  snapshotTargetIds: string[];
  /** Alvos ocultos do conjurador no instante da conjuração (resolvidos privadamente no host sem prompt/espera). */
  hiddenTargetIds: string[];
  focusPosition?: { x: number; y: number };
  focusElevationFeet?: number;
}

/**
 * Coleta os alvos legais da conjuração e filtra quais realmente exigem rolagem interativa de RM.
 * Reutiliza a seleção canônica do motor (incluindo `chainSecondaryRadiusFeet`, AoE, multi-alvo P1B,
 * `hdBudget`, etc.) para que NUNCA haja divergência entre pedidos de RM e execução da magia.
 */
export function collectInteractiveSpellSrPlan(
  ctx: SpellSrAdapterContext,
): InteractiveSpellSrPlan {
  const { state, actor, spell, action, effectiveCl } = ctx;
  const seen = new Set<string>();
  const out: EligibleSrTarget[] = [];
  const snapshotTargetIds: string[] = [];
  const seenSnapshot = new Set<string>();
  const hiddenTargetIds: string[] = [];
  const seenHidden = new Set<string>();

  const recordTarget = (target: Combatant | undefined, includeAlly: boolean) => {
    if (!target) return;
    if (!seenSnapshot.has(target.id)) {
      seenSnapshot.add(target.id);
      snapshotTargetIds.push(target.id);
    }
    const perceived =
      target.id === actor.id ||
      !ctx.isTargetPerceivedByCaster ||
      ctx.isTargetPerceivedByCaster(target);
    if (!perceived) {
      if (!seenHidden.has(target.id)) {
        seenHidden.add(target.id);
        hiddenTargetIds.push(target.id);
      }
      // Alvos ocultos NUNCA enfileiram prompt interativo de RM para o conjurador (zero espera/sinal observável).
      return;
    }
    if (seen.has(target.id)) return;
    const item = isTargetEligibleForSrRoll(ctx, target, includeAlly);
    if (item) {
      seen.add(target.id);
      out.push(item);
    }
  };

  if (ctx.singleTargetAfterTouch) {
    recordTarget(ctx.singleTargetAfterTouch, false);
    return {
      eligible: out,
      snapshotTargetIds,
      hiddenTargetIds,
      focusPosition: { ...ctx.singleTargetAfterTouch.position },
      focusElevationFeet: combatantElevationFeet(state.map, ctx.singleTargetAfterTouch),
    };
  }

  const effect = getSpellEffect(spell.id);
  if (!effect) return { eligible: out, snapshotTargetIds, hiddenTargetIds };
  // P2 possui seleção, imunidades e ordem de resolução próprias. Preserva o contrato
  // publicado até que cada família tenha adapter RM + save específico homologado.
  if ((effect.kind === "control" || effect.kind === "buff") && effect.p2Mechanic && spell.id!=="charm-animal") {
    return { eligible: out, snapshotTargetIds, hiddenTargetIds };
  }

  const focusFromAction = action.targetId
    ? state.combatants.find((c) => c.id === action.targetId)
    : undefined;
  const focusPosition = focusFromAction
    ? { ...focusFromAction.position }
    : action.destination
      ? { ...action.destination }
      : undefined;
  const focusElevationFeet = focusFromAction
    ? combatantElevationFeet(state.map, focusFromAction)
    : action.destination
      ? (action.destinationElevationFeet ?? elevationAt(state.map, action.destination))
      : undefined;

  switch (effect.kind) {
    case "instant-death":{
      // Never depend on secret hit-point threshold; resolve resistance first.
      if(focusFromAction&&!instantDeathImmunity(state,focusFromAction,effect.mechanic))recordTarget(focusFromAction,true);
      break;
    }
    case "magic-missile": {
      const target = focusFromAction;
      if (target && !ctx.hasMagicMissileShield(target)) {
        recordTarget(target, false);
      }
      break;
    }

    case "cure": {
      if (effect.massMultiTarget) {
        const validated = resolveAndValidateP1bTargets(state, actor, spell, action, effectiveCl, {
          cureConversion: action.type === "convert-cleric-cure",
        });
        if (validated.ok) {
          for (const t of validated.targets) {
            if (ctx.isUndeadCombatant(t)) {
              if (t.team !== actor.team) recordTarget(t, false);
            } else if (ctx.isLivingCureTarget(t)) {
              recordTarget(t, true);
            }
          }
        }
      } else {
        const target = focusFromAction ?? actor;
        // Contra morto-vivo em alvo único, o ataque de toque corre antes da RM (tratado pós-toque!)
        if (!ctx.isUndeadCombatant(target) && ctx.isLivingCureTarget(target)) {
          recordTarget(target, true);
        }
      }
      break;
    }

    case "p8-regenerate": {
      const target = focusFromAction ?? actor;
      if (target.team === actor.team && ctx.isLivingCureTarget(target)) recordTarget(target, true);
      break;
    }
    case "buff": {
      if(spell.id==="vigorous-circle"||spell.id==="vigor-mass-lesser"){
        const checked=resolveAndValidateP1bTargets(state,actor,spell,action,effectiveCl);
        if(checked.ok) for(const target of checked.targets)
          if(!hasAntimagicSuppressionAt(state,target)) recordTarget(target,true);
        break;
      }
      if(spell.id==="vigor-lesser"){
        const target=focusFromAction??actor;
        if(target.team===actor.team&&!target.hasNoConScore&&ctx.isLivingCureTarget(target)&&!hasAntimagicSuppressionAt(state,target))recordTarget(target,true);
        break;
      }
      const primaryTarget = focusFromAction ?? actor;
      if (effect.p1bMechanic === "spell-resistance") {
        recordTarget(primaryTarget, true);
      }
      if (effect.enemyPenalty && effect.alliesInRadiusFeet) {
        for (const foe of ctx.collectEnemyPenaltyFoes(state, actor, effect.alliesInRadiusFeet)) {
          recordTarget(foe, false);
        }
      }
      break;
    }

    case "ray-or-touch": {
      const target = focusFromAction;
      if (!target) break;
      if (hasAntimagicSuppressionAt(state, target)) break;
      if (effect.undeadOnly && !ctx.isUndeadCombatant(target)) break;
      if (effect.p6DamageMechanic === "blight" && !isPlantUnit(target)) break;
      if (effect.negativeEnergy && ctx.isConstructCombatant(target)) break;
      if (effect.negativeEnergy && ctx.isUndeadCombatant(target)) {
        if (effect.p6DamageMechanic === "harm" || effect.p6DamageMechanic === "inflict-minor-wounds") {
          recordTarget(target, true);
        }
        break;
      }
      if (
        (effect.negativeEnergy || spell.descriptors?.includes("death")) &&
        ctx.hasDeathWardProtection(target)
      ) {
        break;
      }
      recordTarget(target, effect.p6DamageMechanic === "searing-light" || effect.p6DamageMechanic === "blight");
      break;
    }

    case "area-damage": {
      const focus = focusFromAction ?? null;
      if (!focus && !focusPosition) break;
      const victims = ctx.collectAreaDamageVictims(state, actor, focus, spell, effectiveCl, {
        focusPosition,
        focusElevationFeet,
      });
      const includeAllies = Boolean(effect.affectsAlliesAndSelf);
      for (const victim of victims) {
        if (
          (effect.splitFireDivine || effect.affectsAlliesAndSelf || effect.p6DamageMechanic) &&
          hasAntimagicSuppressionAt(state, victim)
        ) {
          continue;
        }
        if (
          effect.damageType === "sonic" &&
          (isSonicDamageBlockedBySilence(state, victim) ||
            ((effect.p6DamageMechanic === "shout" || effect.p6DamageMechanic === "shout-greater") &&
              doesLinePenetrateSilenceZone(state, actor.position, victim.position)))
        ) {
          continue;
        }
        recordTarget(victim, includeAllies);
      }
      break;
    }

    case "p6-multi-damage": {
      const validated = resolveAndValidateHorridWiltingTargets(
        state,
        actor,
        spell,
        action,
        effectiveCl,
      );
      if (validated.ok) {
        for (const t of validated.targets) {
          if (hasAntimagicSuppressionAt(state, t)) continue;
          if (ctx.isConstructCombatant(t) || ctx.isUndeadCombatant(t)) continue;
          recordTarget(t, true);
        }
      }
      break;
    }

    case "mass-negative-energy": {
      const validated = resolveAndValidateInflictMassTargets(
        state,
        actor,
        spell,
        action,
        effectiveCl,
        { inflictConversion: action.type === "convert-cleric-inflict" },
      );
      if (validated.ok) {
        for (const t of validated.targets) {
          if (hasAntimagicSuppressionAt(state, t)) continue;
          if (ctx.isConstructCombatant(t)) continue;
          if (!ctx.isUndeadCombatant(t) && ctx.hasDeathWardProtection(t)) continue;
          recordTarget(t, true);
        }
      }
      break;
    }

    case "p7-waves": {
      if (isP7WavesSpellId(spell.id)) {
        for (const victim of collectP7WavesVictims(state, actor, spell, action)) {
          if (!p7WavesImmunity(state, actor, victim, spell.id)) recordTarget(victim, true);
        }
      }
      break;
    }
    case "power-word": {
      const target=focusFromAction;
      if(target&&!hasAntimagicSuppressionAt(state,target)) recordTarget(target,false);
      break;
    }
    case "control": {
      const focus = focusFromAction;
      if (effect.p6ControlMechanic === "crushing-despair") {
        if (!focus && !focusPosition) break;
        const victims = collectCrushingDespairConeVictims(state, actor, focus ?? null, {
          focusPosition,
          focusElevationFeet,
        });
        for (const victim of victims) {
          if (hasAntimagicSuppressionAt(state, victim)) continue;
          if (isImmuneToMindAffecting(victim)) continue;
          recordTarget(victim, true);
        }
        break;
      }
      if (!focus) break;
      if(spell.id==="charm-animal"){
        if(!charmAnimalTargetError(focus)&&!isImmuneToMindAffecting(focus)&&!hasAntimagicSuppressionAt(state,focus))recordTarget(focus,false);
        break;
      }
      if (effect.hdBudget) {
        const victims = ctx.collectSleepVictims(
          state,
          actor,
          focus,
          spell,
          effect.hdBudget,
          effect.maxTargetHd,
        );
        for (const victim of victims) {
          recordTarget(victim, true);
        }
      } else {
        const targets =
          spell.target === "area" ? ctx.collectAreaVictims(state, actor, focus, spell) : [focus];
        for (const target of targets) {
          if (effect.livingOnly && (target.undead || target.construct)) continue;
          const creatureType = (target.creatureType ?? "humanoid").toLowerCase();
          const hd = Math.max(1, Math.round(target.maxHp / (effect.colorSpray ? 5 : 4)));
          if (effect.humanoidOnly && !creatureType.includes("humanoid")) continue;
          if (effect.maxTargetHd && hd > effect.maxTargetHd) continue;
          recordTarget(target, false);
        }
      }
      break;
    }

    case "cleanse": {
      if (effect.p1bMechanic === "remove-paralysis") {
        const validated = resolveAndValidateP1bTargets(state, actor, spell, action, effectiveCl);
        if (validated.ok) {
          for (const t of validated.targets) {
            recordTarget(t, true);
          }
        }
      } else if (effect.p1bMechanic) {
        const target = focusFromAction ?? actor;
        recordTarget(target, true);
      }
      break;
    }

    default:
      break;
  }

  return {
    eligible: out,
    snapshotTargetIds,
    hiddenTargetIds,
    ...(focusPosition ? { focusPosition } : {}),
    ...(focusElevationFeet !== undefined ? { focusElevationFeet } : {}),
  };
}

export function collectInteractiveSpellSrTargets(
  ctx: SpellSrAdapterContext,
): EligibleSrTarget[] {
  return collectInteractiveSpellSrPlan(ctx).eligible;
}

/**
 * Tenta enfileirar pedidos interativos de RM para o conjurador humano.
 * Retorna `true` se a execução de `resolveSpellEffect` deve aguardar as rolagens de RM.
 */
export function tryEnqueueInteractiveSpellSr(
  ctx: SpellSrAdapterContext,
): PendingRollRequest[] | null {
  const { state, actor, spell, action, effectiveCl, spellAbilityOverride, hostileCast, nowMs } = ctx;
  const ir = state.interactiveRolls;
  if (!ir?.enabled) return null;
  if (!shouldPromptInteractiveRollForCombatant(state, actor)) return null;
  if (hasCondition(actor, "dead") || actor.hp <= -10) return null;

  const plan = collectInteractiveSpellSrPlan(ctx);
  const eligible = plan.eligible;
  if (eligible.length === 0) return null;

  const groupId = `sr:${spell.id}:${actor.id}:r${state.round}:${ir.nextSeq}`;
  const pen = penetrationBonus(actor);
  const cl = Math.max(1, effectiveCl);
  const bonus = cl + pen;
  const modifiers: RollModifier[] = [{ label: "Nível de Conjurador", value: cl }];
  if (pen > 0) modifiers.push({ label: "Penetração em Magia", value: pen });

  const canonicalMeta: SpellSrCastMetadata = {
    ...(ctx.castMetadata ?? {}),
    effectiveSpellLevel: ctx.castMetadata?.effectiveSpellLevel ?? spell.level,
    ...(ctx.castMetadata?.spellSchool ?? spell.school
      ? { spellSchool: ctx.castMetadata?.spellSchool ?? spell.school }
      : {}),
    ...(ctx.castMetadata?.spellAbilityOverride ?? spellAbilityOverride
      ? { spellAbilityOverride: ctx.castMetadata?.spellAbilityOverride ?? spellAbilityOverride }
      : {}),
    ...(ctx.castMetadata?.preparedEntryId ?? action.preparedEntryId
      ? { preparedEntryId: ctx.castMetadata?.preparedEntryId ?? action.preparedEntryId }
      : {}),
    ...(ctx.castMetadata?.effectiveMetamagic ?? action.metamagic
      ? {
          effectiveMetamagic: {
            ...(ctx.castMetadata?.effectiveMetamagic ?? action.metamagic)!,
          },
        }
      : {}),
    ...(ctx.castMetadata?.viaAnyspell
      ? { viaAnyspell: structuredClone(ctx.castMetadata.viaAnyspell) }
      : {}),
  };

  const batch: PendingSpellSrBatch = {
    groupId,
    casterId: actor.id,
    spellId: spell.id,
    spellName: spell.name,
    effectiveCl: cl,
    ...canonicalMeta,
    action: structuredClone(action),
    hostileCast,
    ...(ctx.singleTargetAfterTouch ? { touchAlreadyHit: true } : {}),
    ...(plan.focusPosition ? { focusPosition: plan.focusPosition } : {}),
    ...(plan.focusElevationFeet !== undefined
      ? { focusElevationFeet: plan.focusElevationFeet }
      : {}),
    ...(plan.snapshotTargetIds.length > 0 ? { snapshotTargetIds: plan.snapshotTargetIds } : {}),
    ...(plan.hiddenTargetIds.length > 0 ? { hiddenTargetIds: plan.hiddenTargetIds } : {}),
    ...(action.actionId ? { actionId: action.actionId } : {}),
    stateRevision: ir.revision,
    srOutcomes: {},
    pendingTargetIds: eligible.map((e) => e.target.id),
  };

  ir.pendingSpellSrBatches = {
    ...(ir.pendingSpellSrBatches ?? {}),
    [groupId]: batch,
  };

  const enqueued: PendingRollRequest[] = [];
  for (const { target, sr } of eligible) {
    const req = enqueuePendingRoll(ir, {
      groupId,
      kind: "spell-resistance",
      subkind: "spell-resistance",
      actor,
      dieSides: 20,
      bonus,
      modifiers,
      dc: sr,
      sourceActorId: target.id,
      sourceActorName: target.name,
      sourceRef: spell.id,
      title: `Resistência à Magia — ${target.name}`,
      narrative: `${target.name} possui Resistência à Magia contra ${spell.name}. ${actor.name}, role 1d20 + ${bonus} para superar!`,
      tooltip:
        "Resistência à Magia (SRD 3.5): 1d20 + Nível de Conjurador + Penetração em Magia contra a RM do alvo (1 e 20 naturais NÃO são falha/sucesso automáticos).",
      nowMs,
      continuation: {
        kind: "spell-resistance-check",
        groupId,
        casterId: actor.id,
        targetId: target.id,
        targetName: target.name,
        spellId: spell.id,
        spellName: spell.name,
        sr,
        effectiveCl: cl,
        ...canonicalMeta,
        ...(canonicalMeta.viaAnyspell ? { viaAnyspell: structuredClone(canonicalMeta.viaAnyspell) } : {}),
        ...(canonicalMeta.effectiveMetamagic
          ? { effectiveMetamagic: { ...canonicalMeta.effectiveMetamagic } }
          : {}),
        action: structuredClone(action),
      },
    });
    enqueued.push(req);
  }

  return enqueued;
}
