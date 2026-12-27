import type {
  Ability,
  CombatAction,
  CombatState,
  Combatant,
  RollModifier,
} from "@/lib/rules/types";
import type { SpellDef } from "@/lib/rules/spells/catalog";
import { getSpellEffect } from "@/lib/rules/spells/effects";
import { effectiveSpellResistance } from "@/lib/rules/spells/p1b-rules";
import { resolveAndValidateP1bTargets } from "@/lib/rules/spells/p1b-combat";
import { penetrationBonus } from "@/lib/rules/combat/feats";
import { hasCondition } from "@/lib/rules/conditions";
import {
  enqueuePendingRoll,
  shouldPromptInteractiveRollForCombatant,
} from "./core";
import type { PendingRollRequest, PendingSpellSrBatch } from "./types";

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
  hostileCast: boolean;
  nowMs?: number;
  /** Quando true (ex.: Cure vs morto-vivo após toque acertar), só avalia o targetId específico. */
  singleTargetAfterTouch?: Combatant;
  hasSpellImmunityAgainst: (target: Combatant, spellId: string) => boolean;
  hasAntimagicSuppressionAt: (state: CombatState, target: Combatant) => boolean;
  hasMagicMissileShield: (target: Combatant) => boolean;
  hasDeathWardProtection: (target: Combatant) => boolean;
  isUndeadCombatant: (target: Combatant) => boolean;
  isConstructCombatant: (target: Combatant) => boolean;
  isLivingCureTarget: (target: Combatant) => boolean;
  isTargetableEnemy: (target: Combatant) => boolean;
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

/**
 * Coleta os alvos que realmente exigem rolagem interativa de RM para a conjuração atual.
 * Ignora imunidades determinísticas (Imunidade à Magia, Escudo Arcano vs Mísseis Mágicos,
 * Proteção contra a Morte, tipo de criatura incompatível) e alvos com RM <= 0.
 */
export function collectInteractiveSpellSrTargets(
  ctx: SpellSrAdapterContext,
): EligibleSrTarget[] {
  const { state, actor, spell, action, effectiveCl } = ctx;
  const seen = new Set<string>();
  const out: EligibleSrTarget[] = [];

  const pushIfEligible = (target: Combatant | undefined, includeAlly: boolean) => {
    if (!target || seen.has(target.id)) return;
    const item = isTargetEligibleForSrRoll(ctx, target, includeAlly);
    if (item) {
      seen.add(target.id);
      out.push(item);
    }
  };

  if (ctx.singleTargetAfterTouch) {
    pushIfEligible(ctx.singleTargetAfterTouch, false);
    return out;
  }

  const effect = getSpellEffect(spell.id);
  if (!effect) return out;

  switch (effect.kind) {
    case "magic-missile": {
      const target = state.combatants.find((c) => c.id === action.targetId);
      if (target && !ctx.hasMagicMissileShield(target)) {
        pushIfEligible(target, false);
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
              if (t.team !== actor.team) pushIfEligible(t, false);
            } else if (ctx.isLivingCureTarget(t)) {
              pushIfEligible(t, true);
            }
          }
        }
      } else {
        const target = state.combatants.find((c) => c.id === action.targetId) ?? actor;
        // Contra morto-vivo em alvo único, o ataque de toque corre antes da RM (tratado pós-toque!)
        if (!ctx.isUndeadCombatant(target) && ctx.isLivingCureTarget(target)) {
          pushIfEligible(target, true);
        }
      }
      break;
    }

    case "buff": {
      const primaryTarget = state.combatants.find((c) => c.id === action.targetId) ?? actor;
      if (effect.p1bMechanic === "spell-resistance") {
        pushIfEligible(primaryTarget, true);
      }
      if (effect.enemyPenalty && effect.alliesInRadiusFeet) {
        for (const foe of ctx.collectEnemyPenaltyFoes(state, actor, effect.alliesInRadiusFeet)) {
          pushIfEligible(foe, false);
        }
      }
      break;
    }

    case "ray-or-touch": {
      const target = state.combatants.find((c) => c.id === action.targetId);
      if (!target) break;
      if (effect.undeadOnly && !ctx.isUndeadCombatant(target)) break;
      if (effect.negativeEnergy && ctx.isConstructCombatant(target)) break;
      if (effect.negativeEnergy && ctx.isUndeadCombatant(target)) break;
      if (
        (effect.negativeEnergy || spell.descriptors?.includes("death")) &&
        ctx.hasDeathWardProtection(target)
      ) {
        break;
      }
      pushIfEligible(target, false);
      break;
    }

    case "area-damage": {
      const focus = state.combatants.find((c) => c.id === action.targetId);
      if (!focus) break;
      const victims = ctx.collectAreaVictims(state, actor, focus, spell);
      for (const enemy of victims) {
        pushIfEligible(enemy, false);
      }
      break;
    }

    case "control": {
      const focus = state.combatants.find((c) => c.id === action.targetId);
      if (!focus) break;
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
          pushIfEligible(victim, true);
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
          pushIfEligible(target, false);
        }
      }
      break;
    }

    case "cleanse": {
      if (effect.p1bMechanic === "remove-paralysis") {
        const validated = resolveAndValidateP1bTargets(state, actor, spell, action, effectiveCl);
        if (validated.ok) {
          for (const t of validated.targets) {
            pushIfEligible(t, true);
          }
        }
      } else if (effect.p1bMechanic) {
        const target = state.combatants.find((c) => c.id === action.targetId) ?? actor;
        pushIfEligible(target, true);
      }
      break;
    }

    default:
      break;
  }

  return out;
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

  const eligible = collectInteractiveSpellSrTargets(ctx);
  if (eligible.length === 0) return null;

  const groupId = `sr:${spell.id}:${actor.id}:r${state.round}:${ir.nextSeq}`;
  const pen = penetrationBonus(actor);
  const cl = Math.max(1, effectiveCl);
  const bonus = cl + pen;
  const modifiers: RollModifier[] = [{ label: "Nível de Conjurador", value: cl }];
  if (pen > 0) modifiers.push({ label: "Penetração em Magia", value: pen });

  const batch: PendingSpellSrBatch = {
    groupId,
    casterId: actor.id,
    spellId: spell.id,
    spellName: spell.name,
    effectiveCl: cl,
    ...(spellAbilityOverride ? { spellAbilityOverride } : {}),
    action: structuredClone(action),
    hostileCast,
    ...(ctx.singleTargetAfterTouch ? { touchAlreadyHit: true } : {}),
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
        action: structuredClone(action),
      },
    });
    enqueued.push(req);
  }

  return enqueued;
}
