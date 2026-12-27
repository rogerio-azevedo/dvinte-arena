import {
  effectiveSaveBreakdown,
  immunityReasonForSave,
  type SaveContext,
} from "../../checks";
import { hasCondition, heal } from "../../conditions";
import { parseDice, rollDice, type Rng } from "../../dice";
import { hasAntimagicSuppressionAt } from "../../flight";
import {
  enqueuePendingRoll,
  shouldPromptInteractiveRollForCombatant,
} from "../../interactive-rolls/core";
import { magicCircleEvilBonus } from "../../combat/monster-specials";
import {
  ceilingAt,
  combatDistanceFeet,
  combatantElevationFeet,
  dnd3dGridFeet,
  footprintCells,
  hasCombatLineOfEffect,
  hasCombatantLineOfEffect,
  hasCombatantLineOfSight,
  verticalSpaceFeet,
} from "../../terrain";
import type {
  CombatAction,
  CombatEvent,
  CombatRuleVersion,
  CombatState,
  Combatant,
  DieRoll,
  Position,
  SaveType,
} from "../../types";
import { effectiveSpellRangeFeet, type SpellDef } from "../catalog";
import type { SpellEffectFamily } from "../effects";
import { hasDeathWardProtection } from "../p1a-rules";
import { validateMultiTargetPairwiseSpread } from "../p1b-rules";
import { classifyInflictMassTarget } from "./inflict-mass";

function diceFromRolls(sides: number, rolls: number[]): DieRoll[] {
  return rolls.map((value) => ({ sides, value }));
}

function sumDice(dice: readonly DieRoll[]): number {
  return dice.reduce((acc, d) => acc + d.value, 0);
}

/**
 * Coleta TODAS as criaturas vivas/mortas-vivas/constructos dentro do cilindro 3D SRD 3.5
 * de Coluna de Chamas (raio 10 pés × altura 40 pés, respeitando teto e linha de efeito).
 *
 * REGRA SRD 3.5 INVIOLÁVEL:
 * - Jamais poupa aliados nem o próprio conjurador quando dentro do cilindro.
 */
export function collectFlameStrikeRuntimeCylinderVictims(
  state: CombatState,
  originPos: Position,
  baseElevFeet: number,
  radiusFeet = 10,
  heightFeet = 40,
): Combatant[] {
  const unclippedTop = baseElevFeet + heightFeet;
  const originTopZ = Math.min(unclippedTop, ceilingAt(state.map, originPos));
  const victims: Combatant[] = [];

  for (const unit of state.combatants) {
    if (hasCondition(unit, "dead") || unit.hp <= -10) continue;
    if ((unit.undead || unit.construct) && unit.hp <= 0) continue;

    const cells = footprintCells(unit.position, unit.size);
    const inRadius = cells.some(
      (cell) =>
        dnd3dGridFeet(Math.abs(cell.x - originPos.x), Math.abs(cell.y - originPos.y), 0) <=
        radiusFeet,
    );
    if (!inRadius) continue;

    const unitBottomZ = combatantElevationFeet(state.map, unit);
    const unitTopZ = unitBottomZ + verticalSpaceFeet(unit.size);
    const localTopZ = Math.min(originTopZ, ceilingAt(state.map, unit.position));
    const verticallyInside = unitBottomZ < localTopZ && unitTopZ > baseElevFeet;
    if (!verticallyInside) continue;

    if (
      !hasCombatLineOfEffect(
        state,
        originPos,
        unit.position,
        "medium",
        unit.size,
        baseElevFeet,
        unitBottomZ,
      )
    ) {
      continue;
    }

    victims.push(unit);
  }

  return victims;
}

/**
 * Valida elegibilidade de um único alvo para `inflict-*-wounds-mass` no runtime.
 * Jamais permite usar energia negativa para curar aliados vivos ou alvos mortos/ambíguos.
 */
export function inflictMassSingleTargetEligibilityError(
  actor: Combatant,
  target: Combatant,
  spell: SpellDef,
  opts: { inflictConversion?: boolean; menuOnly?: boolean } = {},
): string | null {
  const classification = classifyInflictMassTarget(target);
  if (classification === "dead") {
    return `${target.name} está morto/destruído e não pode ser alvo de ${spell.name}.`;
  }
  if (classification === "ambiguous") {
    return `${target.name} possui classificação contraditória (morto-vivo e construto); ação rejeitada.`;
  }
  if (target.team === actor.team && classification === "living") {
    return `${spell.name} canaliza energia negativa e não cura aliados vivos.`;
  }
  if (opts.menuOnly) {
    if (classification === "construct") {
      return `${target.name} é um construto e é imune a energia negativa.`;
    }
    if (target.team !== actor.team && classification === "undead") {
      return `${spell.name} curaria um morto-vivo inimigo.`;
    }
  }
  if (opts.inflictConversion && classification === "construct") {
    return `${target.name} é um construto imune a energia negativa.`;
  }
  return null;
}

/**
 * Valida integralmente a lista de alvos de `inflict-*-wounds-mass` (reusando `validateMultiTargetPairwiseSpread`
 * de P1B para dispersão 3D <= 30 pés entre quaisquer dois alvos, alcance Curto por NC, LoS/LoE e limite 1/NC).
 */
export function resolveAndValidateInflictMassTargets(
  state: CombatState,
  actor: Combatant,
  spell: SpellDef,
  action: CombatAction,
  casterLevel: number,
  opts: { inflictConversion?: boolean; snapshotTargetIds?: readonly string[] } = {},
): { ok: true; targets: Combatant[] } | { ok: false; error: string } {
  const cl = Math.max(1, Math.floor(casterLevel));

  if (opts.snapshotTargetIds && opts.snapshotTargetIds.length > 0) {
    const restored: Combatant[] = [];
    for (const id of opts.snapshotTargetIds) {
      const unit = state.combatants.find((c) => c.id === id);
      if (!unit) continue;
      const cls = classifyInflictMassTarget(unit);
      if (cls === "dead" || cls === "ambiguous") continue;
      restored.push(unit);
    }
    return { ok: true, targets: restored };
  }

  const rangeFeet = effectiveSpellRangeFeet(spell, cl);
  const rawIds =
    action.targetIds !== undefined
      ? action.targetIds
      : action.targetId
        ? [action.targetId]
        : [];

  if (!Array.isArray(rawIds) || rawIds.length === 0) {
    return { ok: false, error: `Selecione ao menos um alvo válido para ${spell.name}.` };
  }

  const unique = new Set(rawIds);
  if (unique.size !== rawIds.length) {
    return { ok: false, error: `${spell.name} não permite selecionar o mesmo alvo duas vezes.` };
  }

  if (rawIds.length > cl) {
    return {
      ok: false,
      error: `${spell.name} permite no máximo ${cl} alvo${cl > 1 ? "s" : ""} (1 criatura/NC no NC ${cl}).`,
    };
  }

  const resolved: Combatant[] = [];
  for (const id of rawIds) {
    const target = state.combatants.find((c) => c.id === id);
    if (!target) {
      return { ok: false, error: "Alvo inválido na seleção múltipla." };
    }
    const eligErr = inflictMassSingleTargetEligibilityError(actor, target, spell, {
      inflictConversion: opts.inflictConversion,
    });
    if (eligErr) return { ok: false, error: eligErr };
    if (combatDistanceFeet(state, actor, target) > rangeFeet) {
      return { ok: false, error: `${target.name} está fora do alcance Curto de ${spell.name}.` };
    }
    if (
      !hasCombatantLineOfSight(state, actor, target) ||
      !hasCombatantLineOfEffect(state, actor, target)
    ) {
      return { ok: false, error: `Sem linha de visão/efeito até ${target.name}.` };
    }
    resolved.push(target);
  }

  const spreadErr = validateMultiTargetPairwiseSpread(state, resolved, 30);
  if (spreadErr) return { ok: false, error: spreadErr };

  return { ok: true, targets: resolved };
}

export interface R2MassInflictRuntimeHooks {
  logFn: (event: Omit<CombatEvent, "seq">) => void;
  spellDcFn: (castActor: Combatant, spellLevel: number, school?: string) => number;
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
  breakCharmOnHostileActFn: (state: CombatState, actor: Combatant, target: Combatant) => void;
  listedHpFn: (target: Combatant) => number | undefined;
  saveBannerTextFn: (
    saveType: SaveType,
    sourceLabel: string,
    kind: "spell",
  ) => { title: string; narrative: string; tooltip: string };
  nowMs?: number;
  snapshotTargetIds?: readonly string[];
  hiddenTargetIds?: ReadonlySet<string>;
  isTargetDetectable?: (attacker: Combatant, target: Combatant, state: CombatState) => boolean;
}

/**
 * Resolve a família **Inflict Wounds, Mass** (`inflict-light/moderate/serious/critical-wounds-mass`):
 * - Alcance Curto, até 1 criatura/NC, distância par-a-par <= 30 pés (9 m), sem ataque de toque.
 * - UM ÚNICO roll autoritativo compartilhado `Nd8 + min(cap, NC)` sem duplicação RNG.
 * - Vivos: dano de energia negativa (`magic`, ignora RD e resistências elementais), RM, Vontade metade (sem Evasão);
 *   Proteção contra a Morte / Soulfire concede imunidade total.
 * - Mortos-vivos: cura energia negativa limitada a `maxHp` (zero overheal), RM respeitada salvo si mesmo;
 *   mortos-vivos inimigos (involuntários) podem resistir com Vontade anula.
 * - Construtos: imunes (0 dano, sem RM/TR).
 * - Campo Antimagia: suprime individualmente no alvo.
 */
export function resolveR2MassInflictEffect(input: {
  state: CombatState;
  actor: Combatant;
  castActor: Combatant;
  spell: SpellDef;
  effect: Extract<SpellEffectFamily, { kind: "mass-negative-energy" }>;
  action: CombatAction;
  cl: number;
  rng: Rng;
  rulesVersion: CombatRuleVersion;
  hooks: R2MassInflictRuntimeHooks;
  inflictConversion?: boolean;
}): void {
  const {
    state,
    actor,
    castActor,
    spell,
    effect,
    action,
    cl,
    rng,
    rulesVersion,
    hooks,
    inflictConversion,
  } = input;

  const validated = resolveAndValidateInflictMassTargets(state, actor, spell, action, cl, {
    inflictConversion,
    snapshotTargetIds: hooks.snapshotTargetIds,
  });
  if (!validated.ok) throw new Error(validated.error);

  let sharedRoll: { dice: DieRoll[]; total: number } | null = null;
  const getSharedRoll = (): { dice: DieRoll[]; total: number } => {
    if (!sharedRoll) {
      const parsed = parseDice(effect.dice);
      const rolled = rollDice(rng, effect.dice);
      const dice = diceFromRolls(parsed.sides, rolled.rolls);
      const total = rolled.total + Math.min(effect.maxCasterBonus, cl);
      sharedRoll = { dice, total };
    }
    return sharedRoll;
  };

  const groupId = `spell-mass-inflict:${spell.id}:r${state.round}:${state.log.length}`;

  for (const target of validated.targets) {
    if (hasAntimagicSuppressionAt(state, target)) {
      hooks.logFn({
        type: "info",
        actorId: actor.id,
        targetId: target.id,
        message: `Campo Antimagia suprime ${spell.name} sobre ${target.name}.`,
      });
      continue;
    }

    const classification = classifyInflictMassTarget(target);
    if (classification === "construct") {
      hooks.logFn({
        type: "info",
        actorId: actor.id,
        targetId: target.id,
        message: `${target.name} é um construto e é imune à energia negativa de ${spell.name}.`,
      });
      continue;
    }

    if (classification === "dead" || classification === "ambiguous") continue;

    const targetHiddenFromCaster =
      Boolean(hooks.hiddenTargetIds?.has(target.id)) ||
      Boolean(hooks.isTargetDetectable && !hooks.isTargetDetectable(actor, target, state));

    if (classification === "undead") {
      if (hooks.spellResistedFn(state, castActor, target, rng, true, spell.id)) continue;
      const rolled = getSharedRoll();
      const unwilling = target.team !== actor.team;

      if (unwilling) {
        if (
          !targetHiddenFromCaster &&
          state.interactiveRolls?.enabled &&
          shouldPromptInteractiveRollForCombatant(state, target)
        ) {
          const dc = hooks.spellDcFn(castActor, spell.level, spell.school);
          const saveCtx: SaveContext = {
            source: "spell",
            school: spell.school,
            sourceLabel: spell.name,
            halfOnSave: false,
            magicCircleEvilBonus: magicCircleEvilBonus(state, target, castActor),
          };
          const imm = immunityReasonForSave(target, saveCtx);
          if (imm) {
            hooks.logFn({
              type: "save",
              actorId: actor.id,
              targetId: target.id,
              saveType: "will",
              dc,
              message: `${target.name} é imune (${imm}).`,
            });
            continue;
          }
          const bd = effectiveSaveBreakdown(target, "will", saveCtx);
          const banner = hooks.saveBannerTextFn("will", spell.name, "spell");
          enqueuePendingRoll(state.interactiveRolls, {
            groupId,
            kind: "save",
            subkind: "will",
            actor: target,
            dieSides: 20,
            bonus: bd.total,
            modifiers: bd.modifiers,
            dc,
            saveType: "will",
            sourceActorId: actor.id,
            sourceActorName: actor.name,
            sourceRef: spell.id,
            title: banner.title,
            narrative: banner.narrative,
            tooltip: banner.tooltip,
            nowMs: hooks.nowMs,
            continuation: {
              kind: "spell-damage-save",
              casterId: actor.id,
              targetId: target.id,
              spellId: spell.id,
              spellName: spell.name,
              spellLevel: spell.level,
              school: spell.school,
              saveType: "will",
              dc,
              onSave: "negates",
              evasionEligible: false,
              damageType: "magic",
              rolledDice: rolled.dice.map((d) => ({ ...d })),
              baseDamage: rolled.total,
              sourceLabelPt: "energia negativa",
              cl,
              rulesVersion,
              negativeEnergyHealUndead: true,
              targetedNoTouch: true,
            },
          });
          continue;
        }
        const saved = hooks.spellSaveFn(
          state,
          castActor,
          target,
          spell.level,
          "will",
          rng,
          spell.school,
          { sourceLabel: spell.name, halfOnSave: false },
        );
        if (saved) continue;
      }

      const beforeHp = target.hp;
      heal(target, rolled.total);
      const hpHealed = Math.max(0, target.hp - beforeHp);
      const hpLabel = hooks.listedHpFn(target);
      hooks.logFn({
        type: "heal",
        actorId: actor.id,
        targetId: target.id,
        dice: rolled.dice.map((d) => ({ ...d })),
        bonus: rolled.total - sumDice(rolled.dice),
        total: rolled.total,
        hpHealed,
        message: `${target.name} (morto-vivo) recupera ${hpHealed} PV com energia negativa (${spell.name})${hpLabel !== undefined ? ` (PV: ${hpLabel})` : ""}.`,
      });
      continue;
    }

    // Criatura viva: dano de energia negativa
    if (target.team !== actor.team) {
      hooks.breakCharmOnHostileActFn(state, actor, target);
    }

    const dw = hasDeathWardProtection(target);
    if (dw.active) {
      hooks.logFn({
        type: "info",
        actorId: actor.id,
        targetId: target.id,
        message: `${target.name} é imune a ${spell.name} (${dw.fromSoulfire ? "Soulfire" : "Proteção contra a Morte"} — energia negativa).`,
      });
      continue;
    }

    if (hooks.spellResistedFn(state, castActor, target, rng, target.team === actor.team, spell.id)) {
      continue;
    }

    const rolled = getSharedRoll();
    if (
      !targetHiddenFromCaster &&
      state.interactiveRolls?.enabled &&
      shouldPromptInteractiveRollForCombatant(state, target)
    ) {
      const dc = hooks.spellDcFn(castActor, spell.level, spell.school);
      const saveCtx: SaveContext = {
        source: "spell",
        school: spell.school,
        sourceLabel: spell.name,
        halfOnSave: true,
        magicCircleEvilBonus: magicCircleEvilBonus(state, target, castActor),
      };
      const imm = immunityReasonForSave(target, saveCtx);
      if (imm) {
        hooks.logFn({
          type: "save",
          actorId: actor.id,
          targetId: target.id,
          saveType: "will",
          dc,
          message: `${target.name} é imune (${imm}).`,
        });
        continue;
      }
      const bd = effectiveSaveBreakdown(target, "will", saveCtx);
      const banner = hooks.saveBannerTextFn("will", spell.name, "spell");
      enqueuePendingRoll(state.interactiveRolls, {
        groupId,
        kind: "save",
        subkind: "will",
        actor: target,
        dieSides: 20,
        bonus: bd.total,
        modifiers: bd.modifiers,
        dc,
        saveType: "will",
        sourceActorId: actor.id,
        sourceActorName: actor.name,
        sourceRef: spell.id,
        title: banner.title,
        narrative: banner.narrative,
        tooltip: banner.tooltip,
        nowMs: hooks.nowMs,
        continuation: {
          kind: "spell-damage-save",
          casterId: actor.id,
          targetId: target.id,
          spellId: spell.id,
          spellName: spell.name,
          spellLevel: spell.level,
          school: spell.school,
          saveType: "will",
          dc,
          onSave: "half",
          evasionEligible: false,
          damageType: "magic",
          rolledDice: rolled.dice.map((d) => ({ ...d })),
          baseDamage: rolled.total,
          sourceLabelPt: "energia negativa",
          cl,
          rulesVersion,
          targetedNoTouch: true,
        },
      });
      continue;
    }

    const saved = hooks.spellSaveFn(
      state,
      castActor,
      target,
      spell.level,
      "will",
      rng,
      spell.school,
      { sourceLabel: spell.name, halfOnSave: true },
    );
    const applied = saved ? Math.floor(rolled.total / 2) : rolled.total;
    const dealt =
      applied > 0
        ? hooks.hurtFn(state, target, applied, { damageType: "magic", ignoreDr: true })
        : 0;
    const hpLabel = hooks.listedHpFn(target);
    hooks.logFn({
      type: "damage",
      actorId: actor.id,
      targetId: target.id,
      dice: rolled.dice.map((d) => ({ ...d })),
      bonus: rolled.total - sumDice(rolled.dice),
      total: rolled.total,
      dealt,
      message: `${target.name} sofre ${dealt} de dano de energia negativa (${spell.name})${hpLabel !== undefined ? ` (PV: ${hpLabel})` : ""}.`,
    });
  }
}
