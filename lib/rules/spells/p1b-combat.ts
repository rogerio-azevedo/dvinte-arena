import {hasAntimagicSuppressionAt} from "../flight";
import {enqueuePendingRoll,shouldPromptInteractiveRollForCombatant} from "../interactive-rolls/core";
import {makeRemoveParalysisRetry,removeParalysisRetryBonus,settleRemoveParalysisRetry} from "./remove-paralysis-retry";
import { removableNegativeLevels } from "../negative-levels";
import { healCombatantAbilityDamage, healCombatantAbilityDrain } from "../ability-damage";
import { effectiveSaveBreakdownDetailed, SAVE_LABEL } from "../checks";
import { addCondition, hasCondition, heal, removeCondition, syncVitalConditions } from "../conditions";
import { parseDice, rollD20, rollDice, type Rng } from "../dice";

function diceFromRolls(sides: number, rolls: number[]): DieRoll[] {
  return rolls.map((value) => ({ sides, value }));
}

function sumDice(dice: readonly DieRoll[]): number {
  return dice.reduce((acc, d) => acc + d.value, 0);
}
import { syncLegacyCombatantBuffFields } from "../stat-breakdowns";
import { combatDistanceFeet, hasCombatantLineOfEffect, hasCombatantLineOfSight } from "../terrain";
import { revertTransformationOnCombatant } from "../transformation";
import type {
  Ability,
  ActiveEffect,
  CombatAction,
  CombatEvent,
  CombatRuleVersion,
  CombatState,
  Combatant,
  DieRoll,
  SaveType,
} from "../types";
import { effectiveSpellRangeFeet, type SpellDef } from "./catalog";
import { isLivingCureTarget } from "./cleric-cure-conversion";
import type { SpellEffectFamily } from "./effects";
import { metamagicDuration } from "./metamagic";
import { dispelP2ZonesInArea } from "./p2-combat";
import { downgradeRayExhaustionForLesserRestoration } from "./p7-control/ray-exhaustion-recovery";
import {
  ABILITY_LABEL_PT,
  ALL_ABILITY_KEYS,
  HEAL_MASS_CLEARED_CONDITIONS,
  computeSpellResistanceSpellValue,
  getP1bMaxSpreadFeet,
  getP1bMaxTargets,
  inferParalysisEffectSaveType,
  isBreakEnchantmentEligibleEffect,
  isCurseEffect,
  isDiseaseEffect,
  isGreaterDispelEligibleEffect,
  isMagicalAbilityPenaltyEffect,
  isMentalAfflictionEffect,
  isP1bMultiTargetSpell,
  isParalyzedByZeroAbilityScore,
  isRemoveParalysisTargetEffect,
  reconcileRestoredVitals,
  syncNegativeLevelHpShift,
  validateMultiTargetPairwiseSpread,
} from "./p1b-rules";

export interface P1bResolutionHooks {
  nowMs?: number;
  logFn: (event: Omit<CombatEvent, "seq">) => void;
  spellResistedFn: (
    state: CombatState,
    castActor: Combatant,
    target: Combatant,
    rng: Rng,
    includeAlly: boolean,
    spellId: string,
  ) => boolean;
  spellSaveFn: (
    state: CombatState,
    castActor: Combatant,
    target: Combatant,
    spellLevel: number,
    save: SaveType,
    rng: Rng,
    school: string | undefined,
    ctx: { sourceLabel: string; halfOnSave?: boolean },
  ) => boolean;
  hurtFn: (
    state: CombatState,
    target: Combatant,
    amount: number,
    options: { damageType: "magic"; ignoreDr: true },
  ) => number;
  onEffectsRemovedFn: (
    state: CombatState,
    target: Combatant,
    removed: readonly ActiveEffect[],
    rng: Rng,
  ) => void;
  onTransformationDispelledFn: (
    state: CombatState,
    target: Combatant,
    rng: Rng,
    reasonPt: string,
  ) => void;
  listedHpFn: (target: Combatant) => number | undefined;
  listedNonlethalFn: (target: Combatant) => number | undefined;
}

function isUndead(target: Combatant): boolean {
  return Boolean(target.undead || /\bundead\b/i.test(target.creatureType ?? ""));
}

function isConstruct(target: Combatant): boolean {
  return Boolean(target.construct || /\bconstruct\b/i.test(target.creatureType ?? ""));
}

/**
 * Valida elegibilidade de um único alvo para qualquer magia P1B.
 */
export function p1bSingleTargetEligibilityError(
  actor: Combatant,
  target: Combatant,
  spell: SpellDef,
  opts: { cureConversion?: boolean } = {},
): string | null {
  switch (spell.id) {
    case "vigorous-circle":
    case "vigor-mass-lesser":
    case "vigor-lesser":
      return target.team === actor.team && !target.hasNoConScore && !hasCondition(target,"petrified") && isLivingCureTarget(target)
        ? null : `${spell.name} exige criatura viva aliada elegível.`;
    case "cure-light-wounds-mass":
    case "cure-moderate-wounds-mass":
    case "cure-serious-wounds-mass":
    case "cure-critical-wounds-mass":
    case "heal-mass": {
      if (opts.cureConversion) {
        if (target.team !== actor.team || !isLivingCureTarget(target)) {
          return "Conversão espontânea de cura exige alvos aliados vivos elegíveis.";
        }
        return null;
      }
      if (target.team === actor.team) {
        if (!isLivingCureTarget(target)) {
          return isUndead(target)
            ? `${spell.name} canaliza energia positiva e não cura mortos-vivos.`
            : isConstruct(target)
              ? `${spell.name} não cura construtos.`
              : `${spell.name} exige uma criatura viva elegível.`;
        }
        return null;
      }
      if (!isUndead(target) || hasCondition(target, "dead") || target.hp <= 0) {
        return `${spell.name} só pode ser usada ofensivamente contra mortos-vivos.`;
      }
      return null;
    }

    case "restoration-lesser":
    case "restoration":
    case "restoration-greater":
    case "remove-disease": {
      if (target.team !== actor.team) {
        return `${spell.name} exige um aliado elegível.`;
      }
      if (!isLivingCureTarget(target)) {
        return isConstruct(target)
          ? `${spell.name} não afeta construtos.`
          : isUndead(target)
            ? `${spell.name} não afeta mortos-vivos.`
            : `${spell.name} exige uma criatura viva.`;
      }
      return null;
    }

    case "remove-paralysis":
    case "remove-blindness-deafness":
    case "break-enchantment":
    case "spell-resistance": {
      if (target.team !== actor.team) {
        return `${spell.name} exige um aliado voluntário.`;
      }
      if (hasCondition(target, "dead") || target.hp <= -10) {
        return `${spell.name} não afeta criaturas mortas.`;
      }
      if (spell.id === "remove-paralysis" && isConstruct(target)) {
        return `${spell.name} não afeta construtos.`;
      }
      return null;
    }

    case "dispel-magic-greater": {
      if (hasCondition(target, "dead") || target.hp <= -10) {
        return `${spell.name} exige um alvo ativo.`;
      }
      return null;
    }

    default:
      return null;
  }
}

/**
 * Resolve e valida integralmente a lista de alvos de uma magia P1B multi-alvo
 * (sem duplicatas, limite por NC / fixo, alcance, LoS, LoE, elegibilidade e distância <= 30 pés entre quaisquer dois alvos).
 */
export function resolveAndValidateP1bTargets(
  state: CombatState,
  actor: Combatant,
  spell: SpellDef,
  action: CombatAction,
  casterLevel: number,
  opts: { cureConversion?: boolean } = {},
): { ok: true; targets: Combatant[] } | { ok: false; error: string } {
  const cl = Math.max(1, Math.floor(casterLevel));
  const rangeFeet = effectiveSpellRangeFeet(spell, cl);
  const multi = isP1bMultiTargetSpell(spell.id);

  if (action.targetIds !== undefined) {
    if (!multi) {
      return { ok: false, error: `${spell.name} aceita apenas um alvo por conjuração.` };
    }
    if (!Array.isArray(action.targetIds) || action.targetIds.length === 0) {
      return { ok: false, error: `Selecione ao menos um alvo válido para ${spell.name}.` };
    }
    const unique = new Set(action.targetIds);
    if (unique.size !== action.targetIds.length) {
      return { ok: false, error: `${spell.name} não permite selecionar o mesmo alvo duas vezes.` };
    }
    const maxTargets = getP1bMaxTargets(spell.id, cl);
    if (maxTargets !== null && action.targetIds.length > maxTargets) {
      return {
        ok: false,
        error: `${spell.name} permite no máximo ${maxTargets} alvo${maxTargets > 1 ? "s" : ""} (NC ${cl}).`,
      };
    }
    const resolved: Combatant[] = [];
    for (const id of action.targetIds) {
      const target = state.combatants.find((c) => c.id === id);
      if (!target) {
        return { ok: false, error: "Alvo inválido na seleção múltipla." };
      }
      const eligErr = p1bSingleTargetEligibilityError(actor, target, spell, opts);
      if (eligErr) return { ok: false, error: eligErr };
      if (combatDistanceFeet(state, actor, target) > rangeFeet) {
        return { ok: false, error: `${target.name} está fora do alcance de ${spell.name}.` };
      }
      if (!hasCombatantLineOfSight(state, actor, target) || !hasCombatantLineOfEffect(state, actor, target)) {
        return { ok: false, error: `Sem linha de visão/efeito até ${target.name}.` };
      }
      resolved.push(target);
    }
    const spreadErr = validateMultiTargetPairwiseSpread(state, resolved, getP1bMaxSpreadFeet(spell.id));
    if (spreadErr) return { ok: false, error: spreadErr };
    return { ok: true, targets: resolved };
  }

  const single = state.combatants.find((c) => c.id === action.targetId);
  if (!single) {
    return { ok: false, error: `Escolha um alvo válido para ${spell.name}.` };
  }
  const eligErr = p1bSingleTargetEligibilityError(actor, single, spell, opts);
  if (eligErr) return { ok: false, error: eligErr };
  if (combatDistanceFeet(state, actor, single) > rangeFeet) {
    return { ok: false, error: `${single.name} está fora do alcance de ${spell.name}.` };
  }
  if (!hasCombatantLineOfSight(state, actor, single) || !hasCombatantLineOfEffect(state, actor, single)) {
    return { ok: false, error: `Sem linha de visão/efeito até ${single.name}.` };
  }
  return { ok: true, targets: [single] };
}

/**
 * Resolve as 4 magias de Curar Ferimentos em Massa + Cura Completa em Massa (`heal-mass`).
 * - Alcance Curto, sem ataque de toque (magia direcionada multi-alvo).
 * - Vivos aliados: cura imediata (+ igual dano não letal); `heal-mass` cura 10×NC (máx. 250) + limpa condições/dano de atributo.
 * - Mortos-vivos inimigos: dano de energia positiva sujeito a RM e Vontade metade (`heal-mass` nunca reduz abaixo de 1 PV).
 * - Construtos e mortos-vivos aliados: rejeitados fail-closed.
 */
export function resolveP1bMassCureEffect(input: {
  state: CombatState;
  actor: Combatant;
  castActor: Combatant;
  spell: SpellDef;
  effect: Extract<SpellEffectFamily, { kind: "cure" }>;
  action: CombatAction;
  cl: number;
  rng: Rng;
  hooks: P1bResolutionHooks;
  cureConversion?: boolean;
}): void {
  const { state, actor, castActor, spell, effect, action, cl, rng, hooks, cureConversion } = input;
  const validated = resolveAndValidateP1bTargets(state, actor, spell, action, cl, { cureConversion });
  if (!validated.ok) throw new Error(validated.error);

  let amount: number;
  let healDice: DieRoll[];
  if (effect.perCasterLevel) {
    amount = Math.min(effect.maxFlatHeal ?? 250, effect.perCasterLevel * cl);
    healDice = [{ sides: 1, value: amount }];
  } else {
    const parsed = parseDice(effect.dice);
    const rolled = rollDice(rng, effect.dice);
    healDice = diceFromRolls(parsed.sides, rolled.rolls);
    amount = rolled.total + Math.min(effect.maxCasterBonus, cl);
  }

  for (const target of validated.targets) {
    if (isUndead(target)) {
      if (target.team === actor.team) {
        throw new Error(`${spell.name} canaliza energia positiva e não cura mortos-vivos.`);
      }
      if (hooks.spellResistedFn(state, castActor, target, rng, false, spell.id)) continue;
      const saved = hooks.spellSaveFn(state, castActor, target, spell.level, "will", rng, spell.school, {
        sourceLabel: spell.name,
        halfOnSave: true,
      });
      let applied = saved ? Math.floor(amount / 2) : amount;
      if (spell.id === "heal-mass") {
        applied = target.hp > 1 ? Math.min(applied, target.hp - 1) : 0;
      }
      const dealt = applied > 0 ? hooks.hurtFn(state, target, applied, { damageType: "magic", ignoreDr: true }) : 0;
      const hpLabel = hooks.listedHpFn(target);
      hooks.logFn({
        type: "damage",
        actorId: actor.id,
        targetId: target.id,
        dice: healDice,
        bonus: amount - sumDice(healDice),
        total: amount,
        dealt,
        message: `${target.name} sofre ${dealt} de dano de energia positiva (${spell.name}${spell.id === "heal-mass" && target.hp === 1 ? ", mínimo 1 PV" : ""})${hpLabel !== undefined ? ` (PV: ${hpLabel})` : ""}.`,
      });
      continue;
    }

    // Harmless still permits spell resistance; accepting a save is not lowering RM.
    if (hooks.spellResistedFn(state, castActor, target, rng, true, spell.id)) continue;
    const beforeHp = target.hp;
    const beforeNl = target.nonlethalDamage ?? 0;
    heal(target, amount);
    const hpHealed = Math.max(0, target.hp - beforeHp);
    const nlHealed = Math.max(0, beforeNl - (target.nonlethalDamage ?? 0));

    const cleansedNotes: string[] = [];
    if (spell.id === "heal-mass") {
      for (const cond of HEAL_MASS_CLEARED_CONDITIONS) {
        if (hasCondition(target, cond)) {
          removeCondition(target, cond);
          cleansedNotes.push(cond);
        }
      }
      const beforeEffects = target.activeEffects ?? [];
      const removedEffects = beforeEffects.filter(
        (e) =>
          e.effectSpecId.startsWith("poison:") ||
          isDiseaseEffect(e) ||
          isMentalAfflictionEffect(e) ||
          e.conditions.some((c) => HEAL_MASS_CLEARED_CONDITIONS.includes(c)),
      );
      if (removedEffects.length > 0) {
        const removedSet = new Set(removedEffects.map((e) => e.id));
        target.activeEffects = beforeEffects.filter((e) => !removedSet.has(e.id));
        hooks.onEffectsRemovedFn(state, target, removedEffects, rng);
      }
      const abilityHealed = healCombatantAbilityDamage(target, 999);
      if (Object.keys(abilityHealed.healed).length > 0) {
        cleansedNotes.push("dano de atributo");
      }
      syncVitalConditions(target);
    }

    const hpLabel = hooks.listedHpFn(target);
    hooks.logFn({
      type: "heal",
      actorId: actor.id,
      targetId: target.id,
      dice: healDice,
      bonus: amount - sumDice(healDice),
      total: amount,
      hpHealed,
      message: `${target.name} recupera ${hpHealed} PV${nlHealed > 0 ? ` e ${nlHealed} contusão` : ""} (${spell.name}${cleansedNotes.length > 0 ? ` · limpa ${cleansedNotes.join(", ")}` : ""})${hpLabel !== undefined ? ` (PV: ${hpLabel})` : ""}.`,
    });
  }
}

/**
 * Resolve Restauração Menor, Restauração (testável isoladamente; fail-closed por 100 PO no cast)
 * e Restauração Maior (testável isoladamente; fail-closed por 500 XP no cast).
 */
export function resolveP1bRestorationEffect(input: {
  state: CombatState;
  actor: Combatant;
  target: Combatant;
  spell: SpellDef;
  action: CombatAction;
  cl: number;
  rng: Rng;
  logFn: (event: Omit<CombatEvent, "seq">) => void;
}): void {
  const { actor, target, spell, action, cl, rng, logFn } = input;
  const eligErr = p1bSingleTargetEligibilityError(actor, target, spell);
  if (eligErr) throw new Error(eligErr);

  const summaryParts: string[] = [];

  if (spell.id === "restoration-lesser") {
    const requestedAbility = action.restorationAbility;
    const damagedAbilities = ALL_ABILITY_KEYS.filter((ab) => (target.abilityDamage?.[ab] ?? 0) > 0);
    const penalizedAbilities = ALL_ABILITY_KEYS.filter((ab) =>
      (target.activeEffects ?? []).some((e) => isMagicalAbilityPenaltyEffect(e, ab)),
    );

    const chosenMode: "cure-damage" | "dispel-penalty" =
      action.restorationMode ??
      (requestedAbility
        ? (target.abilityDamage?.[requestedAbility] ?? 0) > 0
          ? "cure-damage"
          : penalizedAbilities.includes(requestedAbility)
            ? "dispel-penalty"
            : "cure-damage"
        : damagedAbilities.length > 0
          ? "cure-damage"
          : penalizedAbilities.length > 0
            ? "dispel-penalty"
            : "cure-damage");

    if (chosenMode === "dispel-penalty") {
      const targetAb: Ability =
        requestedAbility ?? penalizedAbilities[0] ?? "str";
      const before = target.activeEffects ?? [];
      const dispelled = before.filter((e) => isMagicalAbilityPenaltyEffect(e, targetAb));
      if (dispelled.length > 0) {
        const ids = new Set(dispelled.map((e) => e.id));
        target.activeEffects = before.filter((e) => !ids.has(e.id));
        syncLegacyCombatantBuffFields(target);
        summaryParts.push(`dissipa penalidades mágicas em ${ABILITY_LABEL_PT[targetAb]}`);
      }
    } else {
      const targetAb: Ability =
        requestedAbility ??
        damagedAbilities.sort(
          (a, b) => (target.abilityDamage?.[b] ?? 0) - (target.abilityDamage?.[a] ?? 0),
        )[0] ??
        "str";
      const rolled = rollDice(rng, "1d4");
      const res = healCombatantAbilityDamage(target, rolled.total, [targetAb]);
      const cured = res.healed[targetAb] ?? 0;
      if (cured > 0) {
        summaryParts.push(`cura ${cured} de dano temporário em ${ABILITY_LABEL_PT[targetAb]} (1d4=${rolled.total})`);
      }
    }

    // SRD 3.5: também elimina fadiga e reduz exaustão para fadiga.
    if (hasCondition(target, "exhausted")) {
      if(!downgradeRayExhaustionForLesserRestoration(target)) {
        removeCondition(target, "exhausted");
        target.activeEffects = (target.activeEffects ?? []).filter(
          (e) => !e.conditions.includes("exhausted"),
        );
        addCondition(target, "fatigued");
      }
      summaryParts.push("melhora exaustão para fadiga");
    } else if (hasCondition(target, "fatigued")) {
      removeCondition(target, "fatigued");
      target.activeEffects = (target.activeEffects ?? []).filter(
        (e) => !e.conditions.includes("fatigued"),
      );
      summaryParts.push("elimina fadiga");
    }

    reconcileRestoredVitals(target);
    logFn({
      type: "heal",
      actorId: actor.id,
      targetId: target.id,
      message: `${actor.name} conclui ${spell.name} em ${target.name}: ${summaryParts.length > 0 ? summaryParts.join("; ") : "nenhum dano temporário ou fadiga a restaurar"} (não restaura dreno permanente nem níveis negativos).`,
    });
    return;
  }

  if (spell.id === "restoration") {
    // 1. Dissipa penalidades mágicas de atributo
    const before = target.activeEffects ?? [];
    const dispelledPen = before.filter((e) => isMagicalAbilityPenaltyEffect(e));
    if (dispelledPen.length > 0) {
      const ids = new Set(dispelledPen.map((e) => e.id));
      target.activeEffects = before.filter((e) => !ids.has(e.id));
      summaryParts.push("dissipa penalidades mágicas de atributo");
    }

    // 2. Cura TODO dano temporário de atributo
    const dmgRes = healCombatantAbilityDamage(target, 999);
    if (Object.keys(dmgRes.healed).length > 0) {
      summaryParts.push("cura todo dano temporário de atributo");
    }

    // 3. Restaura TODO dreno permanente de UM único atributo escolhido
    const drainedAbilities = ALL_ABILITY_KEYS.filter((ab) => (target.abilityDrain?.[ab] ?? 0) > 0);
    const chosenDrainAb: Ability | undefined =
      action.restorationAbility && drainedAbilities.includes(action.restorationAbility)
        ? action.restorationAbility
        : drainedAbilities.sort(
            (a, b) => (target.abilityDrain?.[b] ?? 0) - (target.abilityDrain?.[a] ?? 0),
          )[0];
    if (chosenDrainAb) {
      const drainRes = healCombatantAbilityDrain(target, 999, [chosenDrainAb]);
      const cured = drainRes.healed[chosenDrainAb] ?? 0;
      if (cured > 0) {
        summaryParts.push(`restaura ${cured} de dreno permanente em ${ABILITY_LABEL_PT[chosenDrainAb]}`);
      }
    }

    // 4. Remove níveis negativos e restaura 1 nível drenado dentro de 1 dia/NC (nunca níveis perdidos por morte)
    const prevNeg = removableNegativeLevels(target);
    if (prevNeg > 0) {
      target.negativeLevels = 0;
      target.activeEffects=target.activeEffects?.filter(e=>e.effectSpecId!=="spell:enervation");
      syncNegativeLevelHpShift(target);
      summaryParts.push(`dissipa ${prevNeg} nível(is) negativo(s)`);
    }
    if ((target.drainedLevels ?? 0) > 0) {
      const ageDays = target.drainedLevelAgeDays ?? 0;
      if (ageDays <= cl) {
        target.drainedLevels = Math.max(0, (target.drainedLevels ?? 0) - 1);
        summaryParts.push("restaura 1 nível drenado");
      } else {
        summaryParts.push(`nível drenado há ${ageDays} dias excede janela de ${cl} dia(s)/NC`);
      }
    }

    // 5. Elimina fadiga e exaustão
    if (hasCondition(target, "exhausted") || hasCondition(target, "fatigued")) {
      removeCondition(target, "exhausted");
      removeCondition(target, "fatigued");
      target.activeEffects = (target.activeEffects ?? []).filter(
        (e) => !e.conditions.includes("exhausted") && !e.conditions.includes("fatigued"),
      );
      summaryParts.push("elimina fadiga e exaustão");
    }

    syncLegacyCombatantBuffFields(target);
    reconcileRestoredVitals(target);
    logFn({
      type: "heal",
      actorId: actor.id,
      targetId: target.id,
      message: `${actor.name} conclui ${spell.name} em ${target.name}: ${summaryParts.length > 0 ? summaryParts.join("; ") : "estado já restaurado"}.`,
    });
    return;
  }

  if (spell.id === "restoration-greater") {
    // 1. Dissipa todas as penalidades mágicas de atributo e aflições mentais (confusão/insanidade)
    const before = target.activeEffects ?? [];
    const removed = before.filter(
      (e) =>
        isMagicalAbilityPenaltyEffect(e) ||
        isMentalAfflictionEffect(e) ||
        e.conditions.includes("exhausted") ||
        e.conditions.includes("fatigued"),
    );
    if (removed.length > 0) {
      const ids = new Set(removed.map((e) => e.id));
      target.activeEffects = before.filter((e) => !ids.has(e.id));
      summaryParts.push("dissipa penalidades mágicas e aflições mentais");
    }

    // 2. Cura todo dano temporário e todo dreno permanente em TODOS os atributos
    const dmgRes = healCombatantAbilityDamage(target, 999);
    const drainRes = healCombatantAbilityDrain(target, 999);
    if (Object.keys(dmgRes.healed).length > 0) summaryParts.push("cura todo dano temporário");
    if (Object.keys(drainRes.healed).length > 0) summaryParts.push("restaura todo dreno permanente");

    // 3. Remove todos os níveis negativos e todos os níveis drenados (até 1 semana/NC; nunca por morte)
    const prevNeg = removableNegativeLevels(target);
    if (prevNeg > 0) {
      target.negativeLevels = 0;
      target.activeEffects=target.activeEffects?.filter(e=>e.effectSpecId!=="spell:enervation");
      syncNegativeLevelHpShift(target);
      summaryParts.push(`dissipa ${prevNeg} nível(is) negativo(s)`);
    }
    if ((target.drainedLevels ?? 0) > 0) {
      const ageDays = target.drainedLevelAgeDays ?? 0;
      if (ageDays <= cl * 7) {
        const restored = target.drainedLevels!;
        target.drainedLevels = 0;
        summaryParts.push(`restaura ${restored} nível(is) drenado(s)`);
      } else {
        summaryParts.push(`níveis drenados há ${ageDays} dias excedem janela de ${cl * 7} dias (1 semana/NC)`);
      }
    }

    // 4. Elimina fadiga, exaustão e confusão
    for (const cond of ["fatigued", "exhausted", "confused"] as const) {
      if (hasCondition(target, cond)) {
        removeCondition(target, cond);
        summaryParts.push(`remove ${cond}`);
      }
    }

    syncLegacyCombatantBuffFields(target);
    reconcileRestoredVitals(target);
    logFn({
      type: "heal",
      actorId: actor.id,
      targetId: target.id,
      message: `${actor.name} conclui ${spell.name} em ${target.name}: ${summaryParts.length > 0 ? summaryParts.join("; ") : "estado já restaurado"}.`,
    });
  }
}

/**
 * Resolve **Remove Paralysis** (SRD 3.5):
 * - Até 4 criaturas a até 9 m entre si em alcance Curto.
 * - 1 alvo: anula automaticamente paralisia temporária / Lentidão.
 * - 2 alvos: novo TR com +4 bônus de resistência (não acumula com outro bônus de resistência).
 * - 3–4 alvos: novo TR com +2 bônus de resistência.
 * - Jamais restaura atributos reduzidos a 0 (não remove paralisia causada por FOR/DES = 0).
 */
export function resolveP1bRemoveParalysisEffect(input: {
  state: CombatState;
  actor: Combatant;
  spell: SpellDef;
  action: CombatAction;
  cl: number;
  rng: Rng;
  rulesVersion: CombatRuleVersion;
  hooks: P1bResolutionHooks;
}): void {
  const { state, actor, spell, action, cl, rng, rulesVersion, hooks } = input;
  const validated = resolveAndValidateP1bTargets(state, actor, spell, action, cl);
  if (!validated.ok) throw new Error(validated.error);

  const targets = validated.targets;
  const count = targets.length;
  const grantedResistanceBonus = count === 1 ? null : count === 2 ? 4 : 2;

  for (const target of targets) {
    if (state.interactiveRolls?.enabled&&hasAntimagicSuppressionAt(state,target)) continue;
    if (hooks.spellResistedFn(state, {...actor, casterLevel:cl}, target, rng, true, spell.id)) continue;
    const matchingEffects = (target.activeEffects ?? []).filter(isRemoveParalysisTargetEffect);
    const zeroScoreParalyzed = isParalyzedByZeroAbilityScore(target);
    const hasBareParalysis = hasCondition(target, "paralyzed") && matchingEffects.length === 0;

    if (matchingEffects.length === 0 && !hasBareParalysis) {
      hooks.logFn({
        type: "info",
        actorId: actor.id,
        targetId: target.id,
        message: `${target.name} não sofre de paralisia ou Lentidão removível por ${spell.name}.`,
      });
      continue;
    }

    if (zeroScoreParalyzed && matchingEffects.length === 0) {
      hooks.logFn({
        type: "info",
        actorId: actor.id,
        targetId: target.id,
        message: `${spell.name} não remove a paralisia de ${target.name} causada por atributo reduzido a 0 (não restaura dano/dreno de atributo).`,
      });
      continue;
    }

    if (grantedResistanceBonus === null) {
      // 1 criatura: anulação automática
      if (matchingEffects.length > 0) {
        const ids = new Set(matchingEffects.map((e) => e.id));
        target.activeEffects = (target.activeEffects ?? []).filter((e) => !ids.has(e.id));
        hooks.onEffectsRemovedFn(state, target, matchingEffects, rng);
      }
      if (!zeroScoreParalyzed) {
        removeCondition(target, "paralyzed");
        if (
          !hasCondition(target, "unconscious") &&
          !hasCondition(target, "sleeping") &&
          !hasCondition(target, "petrified") &&
          !target.restraint
        ) {
          removeCondition(target, "helpless");
        }
      }
      syncLegacyCombatantBuffFields(target);
      hooks.logFn({
        type: "buff",
        actorId: actor.id,
        targetId: target.id,
        message: `${actor.name} liberta ${target.name} de paralisia/Lentidão automaticamente (${spell.name}, 1 alvo).`,
      });
      continue;
    }

    // Modern hosts: the same P3 permission/timer used by other saves.
    // Only original effect identifiers and known DCs become server-side requests.
    if (state.interactiveRolls?.enabled) {
      let eligible = 0;
      for (const effect of matchingEffects) {
        const continuation = makeRemoveParalysisRetry(actor,target,effect,count,rulesVersion);
        if (!continuation) continue;
        eligible++;
        if (shouldPromptInteractiveRollForCombatant(state,target)) {
          const detail=removeParalysisRetryBonus(state,target,effect,continuation);
          enqueuePendingRoll(state.interactiveRolls,{
            kind:"save",subkind:continuation.saveType,actor:target,dieSides:20,
            bonus:detail.bonus,modifiers:detail.modifiers,dc:continuation.dc,saveType:continuation.saveType,
            visibility:"owner-and-gm",sourceActorId:actor.id,sourceActorName:actor.name,sourceRef:spell.id,
            title:`${SAVE_LABEL[continuation.saveType]} — Remover Paralisia`,
            narrative:`${target.name}: novo teste para se libertar da condição.`,
            tooltip:`Bônus de resistência +${continuation.resistance}, não acumulativo.`,
            nowMs:hooks.nowMs,continuation,
          });
        } else {
          settleRemoveParalysisRetry(state,continuation,rng,hooks.logFn,(t,e)=>hooks.onEffectsRemovedFn(state,t,[e],rng));
        }
      }
      if (eligible!==matchingEffects.length||hasBareParalysis)hooks.logFn({type:"info",actorId:actor.id,targetId:target.id,message:`${spell.name}: condição sem CD/tipo original; Mestre deve arbitrar o novo TR.`});
      continue;
    }

    // 2 alvos (+4 resistência) ou 3–4 alvos (+2 resistência): novo TR por efeito
    const effectsToTest: Array<{ eff: ActiveEffect | null; dc: number; saveType: SaveType; label: string }> =
      matchingEffects.length > 0
        ? matchingEffects.map((eff) => ({
            eff,
            dc: eff.dc ?? 15,
            saveType: inferParalysisEffectSaveType(eff),
            label: eff.label ?? eff.effectSpecId,
          }))
        : [{ eff: null, dc: 15, saveType: "fort", label: "Paralisia" }];

    const freedEffects: ActiveEffect[] = [];
    let freedBare = false;

    for (const item of effectsToTest) {
      const bd = effectiveSaveBreakdownDetailed(target, item.saveType, {
        source: "spell",
        sourceLabel: `${item.label} (${spell.name})`,
      });
      const existingResistance = bd.contributions
        .filter((c) => c.bonusType === "resistance" && c.status === "applied")
        .reduce((best, c) => Math.max(best, c.effectiveValue ?? c.value), 0);
      const netResistanceGain = Math.max(0, grantedResistanceBonus - existingResistance);
      const totalBonus = bd.total + netResistanceGain;
      const roll = rollD20(rng);
      const total = roll + totalBonus;
      const v3 = rulesVersion === "checks-v3";
      const passed = v3 ? roll !== 1 && (roll === 20 || total >= item.dc) : total >= item.dc;

      hooks.logFn({
        type: "save",
        actorId: actor.id,
        targetId: target.id,
        saveType: item.saveType,
        dice: [{ sides: 20, value: roll }],
        bonus: totalBonus,
        dc: item.dc,
        total,
        message: passed
          ? `${target.name} resiste ao novo TR de ${SAVE_LABEL[item.saveType]} (${total} vs CD ${item.dc}, +${grantedResistanceBonus} resistência [${count} alvos]) e se liberta de ${item.label}.`
          : `${target.name} falha no novo TR de ${SAVE_LABEL[item.saveType]} (${total} vs CD ${item.dc}, +${grantedResistanceBonus} resistência [${count} alvos]) contra ${item.label}.`,
      });

      if (passed) {
        if (item.eff) freedEffects.push(item.eff);
        else freedBare = true;
      }
    }

    if (freedEffects.length > 0) {
      const ids = new Set(freedEffects.map((e) => e.id));
      target.activeEffects = (target.activeEffects ?? []).filter((e) => !ids.has(e.id));
      hooks.onEffectsRemovedFn(state, target, freedEffects, rng);
    }
    const stillParalyzedByEffect = (target.activeEffects ?? []).some((e) =>
      e.conditions.includes("paralyzed"),
    );
    if ((freedEffects.length > 0 || freedBare) && !stillParalyzedByEffect && !zeroScoreParalyzed) {
      removeCondition(target, "paralyzed");
      if (
        !hasCondition(target, "unconscious") &&
        !hasCondition(target, "sleeping") &&
        !hasCondition(target, "petrified") &&
        !target.restraint
      ) {
        removeCondition(target, "helpless");
      }
    }
    syncLegacyCombatantBuffFields(target);
  }
}

/**
 * Resolve **Remove Blindness/Deafness** (SRD 3.5):
 * Cura cegueira OU surdez (escolha do conjurador, nunca ambas em uma mesma conjuração),
 * normal ou mágica (inclusive permanente).
 */
export function resolveP1bRemoveBlindnessDeafnessEffect(input: {
  state: CombatState;
  actor: Combatant;
  target: Combatant;
  spell: SpellDef;
  action: CombatAction;
  rng: Rng;
  hooks: P1bResolutionHooks;
}): void {
  const { state, actor, target, spell, action, rng, hooks } = input;
  const eligErr = p1bSingleTargetEligibilityError(actor, target, spell);
  if (eligErr) throw new Error(eligErr);

  const chosen: "blinded" | "deafened" =
    action.cleanseChoice ??
    (hasCondition(target, "blinded")
      ? "blinded"
      : hasCondition(target, "deafened")
        ? "deafened"
        : "blinded");
  const labelPt = chosen === "blinded" ? "cegueira" : "surdez";

  const hadCond = hasCondition(target, chosen);
  removeCondition(target, chosen);
  const removedEffects: ActiveEffect[] = [];
  const nextEffects: ActiveEffect[] = [];
  for (const eff of target.activeEffects ?? []) {
    if (!eff.conditions.includes(chosen)) {
      nextEffects.push(eff);
      continue;
    }
    const remainingConds = eff.conditions.filter((c) => c !== chosen);
    if (remainingConds.length === 0) {
      removedEffects.push(eff);
    } else {
      nextEffects.push({ ...eff, conditions: remainingConds });
    }
  }
  target.activeEffects = nextEffects;
  if (removedEffects.length > 0) {
    hooks.onEffectsRemovedFn(state, target, removedEffects, rng);
  }

  hooks.logFn({
    type: "heal",
    actorId: actor.id,
    targetId: target.id,
    message:
      hadCond || removedEffects.length > 0
        ? `${actor.name} cura ${labelPt} em ${target.name} (${spell.name}).`
        : `${actor.name} conjura ${spell.name} (${labelPt}) em ${target.name}, sem condição correspondente ativa.`,
  });
}

/**
 * Resolve **Remover Doença** (SRD 3.5):
 * Cura todas as doenças ativas e parasitas (doenças especiais podem exigir teste de NC ou ser imunes).
 * Instantânea: não cura dano de atributo prévio nem previne reinfecção futura.
 */
export function resolveP1bRemoveDiseaseEffect(input: {
  state: CombatState;
  actor: Combatant;
  target: Combatant;
  spell: SpellDef;
  cl: number;
  rng: Rng;
  hooks: P1bResolutionHooks;
}): void {
  const { state, actor, target, spell, cl, rng, hooks } = input;
  const eligErr = p1bSingleTargetEligibilityError(actor, target, spell);
  if (eligErr) throw new Error(eligErr);

  const diseaseEffects = (target.activeEffects ?? []).filter(isDiseaseEffect);
  const curedIds = new Set<string>();
  const blockedLabels: string[] = [];

  for (const eff of diseaseEffects) {
    if (eff.diseaseUnremovableBySpell) {
      blockedLabels.push(eff.label ?? eff.effectSpecId);
      continue;
    }
    if (typeof eff.diseaseRemovalCheckDc === "number") {
      const roll = rollD20(rng);
      const total = roll + cl;
      const ok = total >= eff.diseaseRemovalCheckDc;
      hooks.logFn({
        type: "check",
        actorId: actor.id,
        targetId: target.id,
        dice: [{ sides: 20, value: roll }],
        bonus: cl,
        dc: eff.diseaseRemovalCheckDc,
        total,
        message: ok
          ? `${actor.name} supera o teste de NC (${total} vs CD ${eff.diseaseRemovalCheckDc}) e cura ${eff.label ?? "doença especial"} em ${target.name}.`
          : `${actor.name} falha no teste de NC (${total} vs CD ${eff.diseaseRemovalCheckDc}) contra ${eff.label ?? "doença especial"} em ${target.name}.`,
      });
      if (ok) curedIds.add(eff.id);
      else blockedLabels.push(eff.label ?? eff.effectSpecId);
      continue;
    }
    curedIds.add(eff.id);
  }

  const removed = diseaseEffects.filter((e) => curedIds.has(e.id));
  if (removed.length > 0) {
    target.activeEffects = (target.activeEffects ?? []).filter((e) => !curedIds.has(e.id));
    hooks.onEffectsRemovedFn(state, target, removed, rng);
  }
  const stillDiseased = (target.activeEffects ?? []).some(isDiseaseEffect);
  const hadBareDisease = hasCondition(target, "diseased") && diseaseEffects.length === 0;
  if (!stillDiseased) {
    removeCondition(target, "diseased");
  }

  hooks.logFn({
    type: "heal",
    actorId: actor.id,
    targetId: target.id,
    message:
      removed.length > 0 || hadBareDisease
        ? `${actor.name} cura doenças em ${target.name} (${spell.name})${blockedLabels.length > 0 ? `; permanecem: ${blockedLabels.join(", ")}` : ""}.`
        : blockedLabels.length > 0
          ? `${spell.name} não conseguiu remover doença especial em ${target.name}: ${blockedLabels.join(", ")}.`
          : `${target.name} não apresenta doenças ativas para ${spell.name}.`,
  });
}

/**
 * Resolve **Quebrar Encantamento** (SRD 3.5):
 * - Até 1 criatura/NC a até 9 m entre si em alcance Curto (após 1 minuto = 10 rodadas de conjuração).
 * - Encantamentos, transmutações e maldições (mesmo instantâneos/permanentes se <= 5º círculo quando não dissipáveis).
 * - Teste de NC: `1d20 + min(cl, 15)` vs `CD 11 + NC do efeito` (ou `CD 25` para item mágico amaldiçoado).
 * - Sem RM.
 */
export function resolveP1bBreakEnchantmentEffect(input: {
  state: CombatState;
  actor: Combatant;
  spell: SpellDef;
  action: CombatAction;
  cl: number;
  rng: Rng;
  hooks: P1bResolutionHooks;
}): void {
  const { state, actor, spell, action, cl, rng, hooks } = input;
  const validated = resolveAndValidateP1bTargets(state, actor, spell, action, cl);
  if (!validated.ok) throw new Error(validated.error);

  const bonus = Math.min(15, Math.max(1, cl));

  for (const target of validated.targets) {
    const eligible = (target.activeEffects ?? []).filter((eff) =>
      isBreakEnchantmentEligibleEffect(eff, target, actor, state.combatants),
    );
    const hasBarePetrified =
      hasCondition(target, "petrified") && !eligible.some((e) => e.conditions.includes("petrified"));
    const eligiblePolymorph =
      target.activeTransformation?.sourceKind === "polymorph" &&
      (target.activeTransformation.casterActorId !== target.id || target.team !== actor.team)
        ? target.activeTransformation
        : undefined;

    if (eligible.length === 0 && !hasBarePetrified && !eligiblePolymorph) {
      hooks.logFn({
        type: "info",
        actorId: actor.id,
        targetId: target.id,
        message: `${target.name} não possui encantamento, transmutação ou maldição elegível para ${spell.name}.`,
      });
      continue;
    }

    const removedIds = new Set<string>();
    for (const eff of eligible) {
      const dc = eff.isCursedItemEffect ? 25 : 11 + Math.max(1, eff.casterLevel ?? 1);
      const roll = rollD20(rng);
      const total = roll + bonus;
      const ok = total >= dc;
      hooks.logFn({
        type: "dispel",
        actorId: actor.id,
        targetId: target.id,
        dice: [{ sides: 20, value: roll }],
        bonus,
        dc,
        total,
        message: ok
          ? `${actor.name} quebra ${eff.label ?? eff.effectSpecId} em ${target.name} (${total} vs CD ${dc}, máx. +15).`
          : `${actor.name} falha ao quebrar ${eff.label ?? eff.effectSpecId} em ${target.name} (${total} vs CD ${dc}, máx. +15).`,
      });
      if (ok) removedIds.add(eff.id);
    }

    if (hasBarePetrified) {
      const dc = 11 + 11; // Carne para Pedra padrão NC 11 (instantânea/transmutação)
      const roll = rollD20(rng);
      const total = roll + bonus;
      const ok = total >= dc;
      hooks.logFn({
        type: "dispel",
        actorId: actor.id,
        targetId: target.id,
        dice: [{ sides: 20, value: roll }],
        bonus,
        dc,
        total,
        message: ok
          ? `${actor.name} reverte a petrificação em ${target.name} (${total} vs CD ${dc}).`
          : `${actor.name} falha ao reverter petrificação em ${target.name} (${total} vs CD ${dc}).`,
      });
      if (ok) removeCondition(target, "petrified");
    }

    if (eligiblePolymorph) {
      const dc = 11 + Math.max(1, eligiblePolymorph.sourceLevel);
      const roll = rollD20(rng);
      const total = roll + bonus;
      const ok = total >= dc;
      hooks.logFn({
        type: "dispel",
        actorId: actor.id,
        targetId: target.id,
        dice: [{ sides: 20, value: roll }],
        bonus,
        dc,
        total,
        message: ok
          ? `${actor.name} quebra ${eligiblePolymorph.sourceLabelPt} em ${target.name} (${total} vs CD ${dc}).`
          : `${actor.name} falha ao quebrar ${eligiblePolymorph.sourceLabelPt} em ${target.name} (${total} vs CD ${dc}).`,
      });
      if (ok) {
        revertTransformationOnCombatant(state, target);
        hooks.onTransformationDispelledFn(state, target, rng, "transmutação quebrada");
      }
    }

    if (removedIds.size > 0) {
      const removed = (target.activeEffects ?? []).filter((e) => removedIds.has(e.id));
      target.activeEffects = (target.activeEffects ?? []).filter((e) => !removedIds.has(e.id));
      hooks.onEffectsRemovedFn(state, target, removed, rng);
    }
  }
}

/**
 * Resolve **Dissipar Magia Maior** (SRD 3.5):
 * - Alcance Médio, sem RM, bônus de teste de NC até **+20** (`min(cl, 20)`).
 * - Pode dissipar qualquer efeito que *Remover Maldição* remove, mesmo quando `dispellable: false`.
 * - Sucesso automático contra magias lançadas pelo próprio conjurador (`sourceActorId === actor.id`).
 * - Modo `"targeted"` (padrão): 1 criatura (inimiga ou aliada), testa cada efeito elegível (ou `dispelEffectId` específico).
 * - Modo `"area"`: explosão de 6 m (20 pés) centrada no alvo, testa do maior NC ao menor em cada criatura e encerra ao dissipar 1 efeito por criatura.
 */
export function resolveP1bGreaterDispelEffect(input: {
  state: CombatState;
  actor: Combatant;
  spell: SpellDef;
  action: CombatAction;
  cl: number;
  rng: Rng;
  hooks: P1bResolutionHooks;
}): void {
  const { state, actor, spell, action, cl, rng, hooks } = input;
  const primaryTarget = state.combatants.find((c) => c.id === action.targetId);
  if (!primaryTarget) throw new Error("Escolha um alvo válido para Dissipar Magia Maior.");

  const bonus = Math.min(20, Math.max(1, cl));
  const mode: "targeted" | "area" = action.dispelMode === "area" ? "area" : "targeted";

  const dispelSingleCreature = (target: Combatant, stopAfterFirst: boolean, onlyEffectId?: string) => {
    const candidates = (target.activeEffects ?? [])
      .filter((e) => isGreaterDispelEligibleEffect(e) && (!onlyEffectId || e.id === onlyEffectId))
      .sort((a, b) => (b.casterLevel ?? 1) - (a.casterLevel ?? 1));
    const dispellableForm =
      !onlyEffectId && target.activeTransformation?.dispellable
        ? target.activeTransformation
        : undefined;

    if (candidates.length === 0 && !dispellableForm) {
      if (!stopAfterFirst) {
        hooks.logFn({
          type: "info",
          actorId: actor.id,
          targetId: target.id,
          message: `${target.name} não possui efeitos mágicos ou maldições elegíveis para ${spell.name}.`,
        });
      }
      return;
    }

    const removedIds = new Set<string>();
    let dispelledCount = 0;

    // Intercala transformação dissipável na ordem de maior NC quando em área
    type CandidateItem =
      | { kind: "effect"; eff: ActiveEffect; cl: number }
      | { kind: "form"; form: NonNullable<Combatant["activeTransformation"]>; cl: number };

    const ordered: CandidateItem[] = [
      ...candidates.map((eff) => ({ kind: "effect" as const, eff, cl: Math.max(1, eff.casterLevel ?? 1) })),
      ...(dispellableForm
        ? [{ kind: "form" as const, form: dispellableForm, cl: Math.max(1, dispellableForm.sourceLevel) }]
        : []),
    ].sort((a, b) => b.cl - a.cl);

    for (const item of ordered) {
      if (stopAfterFirst && dispelledCount >= 1) break;
      const dc = 11 + item.cl;

      if (item.kind === "effect") {
        const autoOwn = item.eff.sourceActorId === actor.id;
        const roll = autoOwn ? 20 : rollD20(rng);
        const total = autoOwn ? dc : roll + bonus;
        const ok = autoOwn || total >= dc;
        const curseTag = isCurseEffect(item.eff) && !item.eff.dispellable ? " [maldição]" : "";
        hooks.logFn({
          type: "dispel",
          actorId: actor.id,
          targetId: target.id,
          ...(autoOwn ? {} : { dice: [{ sides: 20, value: roll }], bonus }),
          dc,
          total,
          message: ok
            ? `${actor.name} dissipa ${item.eff.label ?? item.eff.effectSpecId}${curseTag} em ${target.name} (${autoOwn ? "sucesso automático — magia própria" : `${total} vs CD ${dc}`}).`
            : `${actor.name} falha ao dissipar ${item.eff.label ?? item.eff.effectSpecId}${curseTag} em ${target.name} (${total} vs CD ${dc}).`,
        });
        if (ok) {
          removedIds.add(item.eff.id);
          dispelledCount += 1;
        }
      } else {
        const autoOwn = item.form.casterActorId === actor.id;
        const roll = autoOwn ? 20 : rollD20(rng);
        const total = autoOwn ? dc : roll + bonus;
        const ok = autoOwn || total >= dc;
        hooks.logFn({
          type: "dispel",
          actorId: actor.id,
          targetId: target.id,
          ...(autoOwn ? {} : { dice: [{ sides: 20, value: roll }], bonus }),
          dc,
          total,
          message: ok
            ? `${actor.name} dissipa ${item.form.sourceLabelPt} (${item.form.formNamePt}) em ${target.name} (${autoOwn ? "sucesso automático — magia própria" : `${total} vs CD ${dc}`}).`
            : `${actor.name} falha ao dissipar ${item.form.sourceLabelPt} (${item.form.formNamePt}) em ${target.name} (${total} vs CD ${dc}).`,
        });
        if (ok) {
          revertTransformationOnCombatant(state, target);
          hooks.onTransformationDispelledFn(state, target, rng, "transformação dissipada");
          dispelledCount += 1;
        }
      }
    }

    if (removedIds.size > 0) {
      const removed = (target.activeEffects ?? []).filter((e) => removedIds.has(e.id));
      target.activeEffects = (target.activeEffects ?? []).filter((e) => !removedIds.has(e.id));
      hooks.onEffectsRemovedFn(state, target, removed, rng);
    }
  };

  if (mode === "area") {
    const radiusFeet = spell.radiusFeet ?? 20;
    const affected = state.combatants.filter(
      (c) =>
        !hasCondition(c, "dead") &&
        c.hp > -10 &&
        combatDistanceFeet(state, primaryTarget, c) <= radiusFeet &&
        hasCombatantLineOfEffect(state, primaryTarget, c),
    );
    for (const target of affected) {
      dispelSingleCreature(target, true);
    }
    const areaCells = new Set<string>();
    for (let y = 0; y < state.map.height; y += 1) {
      for (let x = 0; x < state.map.width; x += 1) {
        const dx = Math.abs(x - primaryTarget.position.x);
        const dy = Math.abs(y - primaryTarget.position.y);
        const dist = (Math.max(dx, dy) + Math.floor(Math.min(dx, dy) / 2)) * 5;
        if (dist <= radiusFeet) areaCells.add(`${x},${y}`);
      }
    }
    dispelP2ZonesInArea({
      state,
      actor,
      areaCells,
      cl,
      maxClBonus: 20,
      rng,
      logFn: hooks.logFn,
    });
    return;
  }

  dispelSingleCreature(primaryTarget, false, action.dispelEffectId);
}

/**
 * Resolve **Resistência à Magia** (SRD 3.5):
 * Toque, 1 min/NC, RM = 12 + NC (não acumula; prevalece o maior valor entre inata e magia).
 */
export function resolveP1bSpellResistanceBuff(input: {
  state: CombatState;
  actor: Combatant;
  primaryTarget: Combatant;
  spell: SpellDef;
  effect: Extract<SpellEffectFamily, { kind: "buff" }>;
  action: CombatAction;
  cl: number;
  durationRounds: number;
  durationKind: ActiveEffect["durationKind"];
  rulesVersion: CombatRuleVersion;
  logFn: (event: Omit<CombatEvent, "seq">) => void;
}): void {
  const { state, actor, primaryTarget, spell, effect, action, cl, durationRounds, durationKind, rulesVersion, logFn } =
    input;
  const eligErr = p1bSingleTargetEligibilityError(actor, primaryTarget, spell);
  if (eligErr) throw new Error(eligErr);

  const srValue = computeSpellResistanceSpellValue(cl);
  const durFields = metamagicDuration(durationRounds, durationKind, action.metamagic);

  const nextEffect: ActiveEffect = {
    id: `eff-${spell.id}-${primaryTarget.id}-${state.round}-${state.log.length}`,
    effectSpecId: effect.effectId,
    rulesVersion,
    sourceActorId: actor.id,
    appliedRound: state.round,
    ...durFields,
    sourceLabel: "Magia",
    description: `Resistência à Magia ${srValue} (12 + NC ${cl}; não acumula com outra RM).`,
    conditions: [],
    label: `${effect.label} (RM ${srValue})`,
    casterLevel: cl,
    dispellable: true,
    school: spell.school,
    spellLevel: spell.level,
    spellResistanceValue: srValue,
  };

  // Substitui instância anterior da própria magia Resistência à Magia mantendo a maior RM/duração
  const existing = (primaryTarget.activeEffects ?? []).filter((e) => e.effectSpecId !== effect.effectId);
  primaryTarget.activeEffects = [...existing, nextEffect];

  logFn({
    type: "buff",
    actorId: actor.id,
    targetId: primaryTarget.id,
    message: `${primaryTarget.name} recebe ${effect.label} (RM ${srValue}, ${Math.round((durFields.remainingRounds ?? durationRounds) / 10)} min).`,
  });
}
