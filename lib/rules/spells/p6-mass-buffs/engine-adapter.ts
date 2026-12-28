import { effectiveAbilityBreakdown } from "../../ability-breakdown";
import { combatantHasNoConScore } from "../../ability-damage";
import { effectiveSaveBreakdown, immunityReasonForSave, type SaveContext } from "../../checks";
import { applyActiveEffect, hasCondition } from "../../conditions";
import { type Rng } from "../../dice";
import { hasAntimagicSuppressionAt } from "../../flight";
import { isInstantaneousOrExpiredEffect } from "../../effect-duration";
import {
  enqueuePendingRoll,
  shouldPromptInteractiveRollForCombatant,
} from "../../interactive-rolls/core";
import { magicCircleEvilBonus } from "../../combat/monster-specials";
import { grantTemporaryHp } from "../../temporary-hp";
import {
  combatDistanceFeet,
  combatantElevationFeet,
  elevationAt,
  hasCombatantLineOfEffect,
  hasCombatantLineOfSight,
} from "../../terrain";
import type {
  Ability,
  CombatAction,
  CombatEvent,
  CombatRuleVersion,
  CombatState,
  Combatant,
  Position,
  SaveType,
} from "../../types";
import { effectiveSpellRangeFeet, type SpellDef } from "../catalog";
import { metamagicDuration } from "../metamagic";
import { validateMultiTargetPairwiseSpread } from "../p1b-rules";
import { isImmuneToMindAffecting } from "../p2-rules";
import { collectConeTargetsIncludingAllies, isCombatantDeadOrDestroyed } from "../p6-damage/shared";
import {
  P6_BUFFS_RUNTIME_SPELL_IDS,
  P6_MASS_ABILITY_BUFF_IDS,
  type P6BuffsRuntimeSpellId,
  type P6MassAbilityBuffId,
} from "./types";

export { P6_BUFFS_RUNTIME_SPELL_IDS, type P6BuffsRuntimeSpellId };

const P6_BUFFS_RUNTIME_SET = new Set<string>(P6_BUFFS_RUNTIME_SPELL_IDS);

export const P6_BUFFS_MULTI_TARGET_IDS = [
  ...P6_MASS_ABILITY_BUFF_IDS,
  "good-hope",
] as const;

const P6_BUFFS_MULTI_TARGET_SET = new Set<string>(P6_BUFFS_MULTI_TARGET_IDS);

/** 6 buffs divinos seguros de P6-BUFFS homologados para pré-buff em exploração (`scene_cast_buff`). */
export const P6_BUFFS_SCENE_SAFE_IDS = [
  "bears-endurance-mass",
  "bulls-strength-mass",
  "cats-grace-mass",
  "eagles-splendor-mass",
  "owls-wisdom-mass",
  "virtue",
] as const;

export const P6_BUFFS_RUNTIME_ALIASES: Readonly<Record<string, P6BuffsRuntimeSpellId>> = {
  "mass-bears-endurance": "bears-endurance-mass",
  "vigor-do-urso-em-massa": "bears-endurance-mass",
  "mass-bulls-strength": "bulls-strength-mass",
  "forca-do-touro-em-massa": "bulls-strength-mass",
  "mass-cats-grace": "cats-grace-mass",
  "agilidade-do-gato-em-massa": "cats-grace-mass",
  "mass-eagles-splendor": "eagles-splendor-mass",
  "esplendor-da-aguia-em-massa": "eagles-splendor-mass",
  "mass-foxs-cunning": "foxs-cunning-mass",
  "astucia-da-raposa-em-massa": "foxs-cunning-mass",
  "mass-owls-wisdom": "owls-wisdom-mass",
  "sabedoria-da-coruja-em-massa": "owls-wisdom-mass",
  "esperanca-renovada": "good-hope",
  "boa-esperanca": "good-hope",
  "desespero-esmagador": "crushing-despair",
  "greater-heroism": "heroism-greater",
  "heroismo-maior": "heroism-greater",
  virtude: "virtue",
};

const MASS_ABILITY_BY_SPELL_ID: Readonly<Record<P6MassAbilityBuffId, Ability>> = {
  "bears-endurance-mass": "con",
  "bulls-strength-mass": "str",
  "cats-grace-mass": "dex",
  "eagles-splendor-mass": "cha",
  "foxs-cunning-mass": "int",
  "owls-wisdom-mass": "wis",
};

const MASS_LABEL_PT_BY_SPELL_ID: Readonly<Record<P6MassAbilityBuffId, string>> = {
  "bears-endurance-mass": "Vigor do Urso em Massa",
  "bulls-strength-mass": "Força do Touro em Massa",
  "cats-grace-mass": "Agilidade do Gato em Massa",
  "eagles-splendor-mass": "Esplendor da Águia em Massa",
  "foxs-cunning-mass": "Astúcia da Raposa em Massa",
  "owls-wisdom-mass": "Sabedoria da Coruja em Massa",
};

export function isP6BuffsRuntimeSpellId(spellId: string): spellId is P6BuffsRuntimeSpellId {
  return P6_BUFFS_RUNTIME_SET.has(spellId);
}

export function isP6BuffMultiTargetSpellId(spellId: string): boolean {
  return P6_BUFFS_MULTI_TARGET_SET.has(spellId);
}

export function p6BuffSingleTargetEligibilityError(
  _actor: Combatant,
  target: Combatant,
  spell: SpellDef,
): string | null {
  if (isCombatantDeadOrDestroyed(target)) {
    return `${target.name} está morto/destruído e não pode ser alvo de ${spell.name}.`;
  }
  if (spell.id === "good-hope") {
    if (target.undead || /\bundead\b/i.test(target.creatureType ?? "") || target.construct || /\bconstruct\b/i.test(target.creatureType ?? "")) {
      return `${spell.name} afeta apenas criaturas vivas.`;
    }
    const mindImm = isImmuneToMindAffecting(target);
    if (mindImm) return `${target.name} é imune a ${spell.name} (${mindImm}).`;
  }
  if (spell.id === "heroism-greater") {
    const mindImm = isImmuneToMindAffecting(target);
    if (mindImm) return `${target.name} é imune a ${spell.name} (${mindImm}).`;
  }
  return null;
}

/**
 * Valida a lista explícita de alvos para as 7 magias multi-alvo de P6-BUFFS
 * (6 buffs de atributo em massa em Curto + `good-hope` em Médio):
 * 1 criatura/NC, distância par-a-par `<= 30 pés` (9 m), LoS/LoE e elegibilidade por alvo.
 */
export function resolveAndValidateP6BuffMultiTargets(
  state: CombatState,
  actor: Combatant,
  spell: SpellDef,
  action: CombatAction,
  casterLevel: number,
  opts: { snapshotTargetIds?: readonly string[] } = {},
): { ok: true; targets: Combatant[] } | { ok: false; error: string } {
  const cl = Math.max(1, Math.floor(casterLevel));

  if (opts.snapshotTargetIds && opts.snapshotTargetIds.length > 0) {
    const restored: Combatant[] = [];
    for (const id of opts.snapshotTargetIds) {
      const unit = state.combatants.find((c) => c.id === id);
      if (!unit || isCombatantDeadOrDestroyed(unit)) continue;
      if (p6BuffSingleTargetEligibilityError(actor, unit, spell)) continue;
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
  if (new Set(rawIds).size !== rawIds.length) {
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
    if (!target) return { ok: false, error: "Alvo inválido na seleção múltipla." };
    const eligErr = p6BuffSingleTargetEligibilityError(actor, target, spell);
    if (eligErr) return { ok: false, error: eligErr };
    if (combatDistanceFeet(state, actor, target) > rangeFeet) {
      return { ok: false, error: `${target.name} está fora do alcance de ${spell.name}.` };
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

/** Coleta TODAS as criaturas no cone 3D de 9 m de `crushing-despair` (atinge aliados; exclui conjurador). */
export function collectCrushingDespairConeVictims(
  state: CombatState,
  actor: Combatant,
  focus: Combatant | null,
  opts?: { focusPosition?: Position; focusElevationFeet?: number; snapshotTargetIds?: readonly string[] },
): Combatant[] {
  if (opts?.snapshotTargetIds && opts.snapshotTargetIds.length > 0) {
    return opts.snapshotTargetIds
      .map((id) => state.combatants.find((c) => c.id === id))
      .filter((u): u is Combatant => Boolean(u && u.id !== actor.id && !isCombatantDeadOrDestroyed(u)));
  }
  const anchorPos = opts?.focusPosition ?? focus?.position;
  if (!anchorPos) return [];
  const anchorElev =
    opts?.focusElevationFeet ??
    (focus ? combatantElevationFeet(state.map, focus) : elevationAt(state.map, anchorPos));
  const allPerceived = state.combatants.map((c) => c.id);
  const hits = collectConeTargetsIncludingAllies({
    state,
    actor,
    towardPosition: anchorPos,
    towardElevationFeet: anchorElev,
    lengthFeet: 30,
    perception: {
      verifiedByHost: true,
      viewerActorId: actor.id,
      visionRevision: "1",
      perceivedCombatantIds: allPerceived,
    },
  });
  return hits.map((h) => h.combatant);
}

/**
 * Aplica o resultado pós-Vontade de `crushing-despair` — compartilhado entre o motor síncrono
 * e a retomada interativa (`combat-runtime.ts`) para paridade total:
 * - Cancela/dissipa `good-hope` se ativa no alvo (sem aplicar `crushing-despair`).
 * - Deduplica instâncias prévias de `spell:crushing-despair` (inclusive cross-caster!), preservando a maior duração restante.
 */
export function applyP6CrushingDespairOutcome(input: {
  state: CombatState;
  casterId: string;
  target: Combatant;
  spellName: string;
  cl: number;
  durationRounds: number;
  metamagic?: CombatAction["metamagic"];
  rulesVersion: CombatRuleVersion;
  saved: boolean;
  logFn: (event: Omit<CombatEvent, "seq">) => void;
}): void {
  const { state, casterId, target, spellName, cl, durationRounds, metamagic, rulesVersion, saved, logFn } = input;
  if (saved || isCombatantDeadOrDestroyed(target)) return;

  const existingGoodHope = (target.activeEffects ?? []).find(
    (e) => e.effectSpecId === "spell:good-hope",
  );
  if (existingGoodHope) {
    target.activeEffects = (target.activeEffects ?? []).filter(
      (e) => e.effectSpecId !== "spell:good-hope",
    );
    logFn({
      type: "condition-end",
      actorId: casterId,
      targetId: target.id,
      message: `${spellName} e Esperança Renovada cancelam-se mutuamente em ${target.name}.`,
    });
    return;
  }

  const prevExisting = (target.activeEffects ?? []).filter(
    (e) => e.effectSpecId === "spell:crushing-despair",
  );
  const maxExistingRemaining = prevExisting.reduce(
    (best, e) => Math.max(best, e.remainingRounds ?? 0),
    0,
  );
  if (prevExisting.length > 0) {
    target.activeEffects = (target.activeEffects ?? []).filter(
      (e) => e.effectSpecId !== "spell:crushing-despair",
    );
  }
  const durMeta = metamagicDuration(durationRounds, "minutes", metamagic);
  const finalRounds = Math.max(durMeta.durationRounds ?? durationRounds, maxExistingRemaining);

  applyActiveEffect(target, {
    id: `eff-crushing-despair-${target.id}-${state.round}-${state.log.length}`,
    effectSpecId: "spell:crushing-despair",
    rulesVersion,
    sourceActorId: casterId,
    appliedRound: state.round,
    ...durMeta,
    durationRounds: finalRounds,
    remainingRounds: finalRounds,
    sourceLabel: "Magia",
    conditions: [],
    label: spellName,
    casterLevel: cl,
    dispellable: true,
    school: "enchantment",
    attackBonus: -2,
    weaponDamageBonus: -2,
    saveBonus: -2,
    skillBonus: -2,
    abilityCheckBonus: -2,
  });
  logFn({
    type: "condition",
    actorId: casterId,
    targetId: target.id,
    message: `${target.name} sofre ${spellName} (−2 em ataques, TRs, dano de arma, perícias e testes de atributo).`,
  });
}

export interface P6BuffsRuntimeHooks {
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
    ctx: { sourceLabel: string; descriptor?: "fear" | "mind-affecting" },
  ) => boolean;
  breakCharmOnHostileActFn: (state: CombatState, actor: Combatant, target: Combatant) => void;
  saveBannerTextFn: (
    saveType: SaveType,
    sourceLabel: string,
    kind: "spell",
  ) => { title: string; narrative: string; tooltip: string };
  nowMs?: number;
  focusPosition?: Position;
  focusElevationFeet?: number;
  snapshotTargetIds?: readonly string[];
  hiddenTargetIds?: ReadonlySet<string>;
  isTargetDetectable?: (attacker: Combatant, target: Combatant, state: CombatState) => boolean;
}

/** Resolve as 9 magias de buff de P6-BUFFS no motor canônico (6 atributos em massa + `good-hope` + `heroism-greater` + `virtue`). */
export function resolveP6MassBuffEffect(input: {
  state: CombatState;
  actor: Combatant;
  castActor: Combatant;
  spell: SpellDef;
  mechanic:
    | P6MassAbilityBuffId
    | "good-hope"
    | "heroism-greater"
    | "virtue";
  action: CombatAction;
  cl: number;
  rng: Rng;
  rulesVersion: CombatRuleVersion;
  hooks: P6BuffsRuntimeHooks;
}): void {
  const { state, actor, castActor, spell, mechanic, action, cl, rng, rulesVersion, hooks } = input;

  let recipients: Combatant[];
  if (isP6BuffMultiTargetSpellId(spell.id)) {
    const validated = resolveAndValidateP6BuffMultiTargets(state, actor, spell, action, cl, {
      snapshotTargetIds: hooks.snapshotTargetIds,
    });
    if (!validated.ok) throw new Error(validated.error);
    recipients = validated.targets;
  } else {
    const target = state.combatants.find((c) => c.id === action.targetId) ?? actor;
    const eligErr = p6BuffSingleTargetEligibilityError(actor, target, spell);
    if (eligErr) throw new Error(eligErr);
    recipients = [target];
  }

  const baseRounds = mechanic === "virtue" ? 10 : Math.max(10, cl * 10);
  const durMeta = metamagicDuration(baseRounds, "minutes", action.metamagic);

  for (const target of recipients) {
    if (hasAntimagicSuppressionAt(state, target)) {
      hooks.logFn({
        type: "info",
        actorId: actor.id,
        targetId: target.id,
        message: `Campo Antimagia suprime ${spell.name} sobre ${target.name}.`,
      });
      continue;
    }
    if (target.team !== actor.team) {
      if (hooks.spellResistedFn(state, castActor, target, rng, false, spell.id)) continue;
    }

    if (mechanic === "good-hope") {
      const existingDespair = (target.activeEffects ?? []).find(
        (e) => e.effectSpecId === "spell:crushing-despair",
      );
      if (existingDespair) {
        target.activeEffects = (target.activeEffects ?? []).filter(
          (e) => e.effectSpecId !== "spell:crushing-despair",
        );
        hooks.logFn({
          type: "condition-end",
          actorId: actor.id,
          targetId: target.id,
          message: `Esperança Renovada e Desespero Esmagador cancelam-se mutuamente em ${target.name}.`,
        });
        continue;
      }
      applyActiveEffect(target, {
        id: `eff-good-hope-${target.id}-${state.round}-${state.log.length}`,
        effectSpecId: "spell:good-hope",
        rulesVersion,
        sourceActorId: actor.id,
        appliedRound: state.round,
        ...durMeta,
        sourceLabel: "Magia",
        conditions: [],
        label: "Esperança Renovada",
        casterLevel: cl,
        dispellable: true,
        school: "enchantment",
        bonusType: "morale",
        attackBonus: 2,
        weaponDamageBonus: 2,
        saveBonus: 2,
        skillBonus: 2,
        abilityCheckBonus: 2,
      });
      hooks.logFn({
        type: "buff",
        actorId: actor.id,
        targetId: target.id,
        message: `${target.name} recebe Esperança Renovada (+2 moral em ataques, TRs, dano de arma, perícias e testes de atributo).`,
      });
      continue;
    }

    if (mechanic === "heroism-greater") {
      const buffId = `eff-heroism-greater-${target.id}-${state.round}-${state.log.length}`;
      const tempHp = Math.min(20, Math.max(1, cl));
      applyActiveEffect(target, {
        id: buffId,
        effectSpecId: "spell:heroism-greater",
        rulesVersion,
        sourceActorId: actor.id,
        appliedRound: state.round,
        ...durMeta,
        sourceLabel: "Magia",
        conditions: [],
        label: "Heroísmo Maior",
        casterLevel: cl,
        dispellable: true,
        school: "enchantment",
        bonusType: "morale",
        attackBonus: 4,
        saveBonus: 4,
        skillBonus: 4,
        grantsFearImmunity: true,
      });
      grantTemporaryHp(target, "spell:heroism-greater", tempHp, buffId);
      hooks.logFn({
        type: "buff",
        actorId: actor.id,
        targetId: target.id,
        total: tempHp,
        message: `${target.name} recebe Heroísmo Maior (+4 moral em ataques, TRs e perícias, imune a medo e +${tempHp} PV temporários).`,
      });
      continue;
    }

    if (mechanic === "virtue") {
      const buffId = `eff-virtue-${target.id}-${state.round}-${state.log.length}`;
      applyActiveEffect(target, {
        id: buffId,
        effectSpecId: "spell:virtue",
        rulesVersion,
        sourceActorId: actor.id,
        appliedRound: state.round,
        ...durMeta,
        sourceLabel: "Magia",
        conditions: [],
        label: "Virtude",
        casterLevel: cl,
        dispellable: true,
        school: "transmutation",
      });
      grantTemporaryHp(target, "spell:virtue", 1, buffId);
      hooks.logFn({
        type: "buff",
        actorId: actor.id,
        targetId: target.id,
        total: 1,
        message: `${target.name} recebe Virtude (+1 PV temporário por 1 minuto).`,
      });
      continue;
    }

    // 6 magias em massa de atributo (+4 melhoria)
    const ability = MASS_ABILITY_BY_SPELL_ID[mechanic];
    const labelPt = MASS_LABEL_PT_BY_SPELL_ID[mechanic];
    const noCon = ability === "con" && combatantHasNoConScore(target);
    const prevConMod =
      ability === "con" && !noCon ? effectiveAbilityBreakdown(target, "con").modifier : 0;

    // A repeated same-source CON buff must not remove its own real HP
    // receipt or shorten a still-valid longer (e.g. Extended) duration.
    // The cast is already paid; equal enhancement does not stack. Cross-
    // source receipt ownership/expiry remains a separate ledger problem.
    const ownConReceipt = ability === "con" && !noCon
      ? (target.activeEffects ?? []).find(e=>e.effectSpecId===`spell:${mechanic}` && e.sourceActorId===actor.id && (e.conBonusHpGranted??0)>0 && !isInstantaneousOrExpiredEffect(e))
      : undefined;
    if (ownConReceipt) {
      const oldSeconds=ownConReceipt.remainingSeconds ?? (ownConReceipt.remainingRounds===null?Infinity:(ownConReceipt.remainingRounds??0)*6);
      const newSeconds=durMeta.remainingRounds===null?Infinity:(durMeta.remainingRounds??0)*6;
      if(oldSeconds>=newSeconds){
        hooks.logFn({type:"buff",actorId:actor.id,targetId:target.id,message:`${target.name} mantém ${labelPt} de duração maior ou igual; melhoria não acumula.`});
        continue;
      }
      const replacementId=`eff-${mechanic}-${target.id}-${state.round}-${state.log.length}`;
      // Same canonical source, greater remaining duration. Transfer the
      // existing receipt to the refreshed occurrence, without changing HP.
      target.activeEffects=(target.activeEffects??[]).map(e=>e.id===ownConReceipt.id
        ? {...ownConReceipt,id:replacementId,rulesVersion,appliedRound:state.round,durationSeconds:undefined,remainingSeconds:undefined,...durMeta,metamagic:durMeta.metamagic,isPersistentSpell:durMeta.isPersistentSpell,casterLevel:cl}
        : e);
      hooks.logFn({type:"buff",actorId:actor.id,targetId:target.id,message:`${target.name} renova ${labelPt} (+4 melhoria em CON, sem novos PV).`});
      continue;
    }

    // Remove instância anterior desta mesma magia para atualizar duração limpa sem duplicar PV de CON
    const prevSame = (target.activeEffects ?? []).find((e) => e.effectSpecId === `spell:${mechanic}`);
    if (prevSame && prevSame.conBonusHpGranted) {
      target.maxHp = Math.max(1, target.maxHp - prevSame.conBonusHpGranted);
      if (!hasCondition(target, "dead")) {
        target.hp = Math.min(target.maxHp, target.hp - prevSame.conBonusHpGranted);
      }
      target.activeEffects = (target.activeEffects ?? []).filter((e) => e.id !== prevSame.id);
    }

    const modBeforeApply =
      ability === "con" && !noCon
        ? effectiveAbilityBreakdown(target, "con").modifier
        : prevConMod;

    const effId = `eff-${mechanic}-${target.id}-${state.round}-${state.log.length}`;
    applyActiveEffect(target, {
      id: effId,
      effectSpecId: `spell:${mechanic}`,
      rulesVersion,
      sourceActorId: actor.id,
      appliedRound: state.round,
      ...durMeta,
      sourceLabel: "Magia",
      conditions: [],
      label: labelPt,
      casterLevel: cl,
      dispellable: true,
      school: "transmutation",
      bonusType: "enhancement",
      abilityBonus: { [ability]: 4 },
    });

    let conHpNote = "";
    if (ability === "con" && !noCon) {
      const modAfterApply = effectiveAbilityBreakdown(target, "con").modifier;
      const netModGain = Math.max(0, modAfterApply - modBeforeApply);
      if (netModGain > 0) {
        const hd = Math.max(1, Math.floor(target.hitDiceCount ?? target.level ?? 1));
        const bonusHp = netModGain * hd;
        target.maxHp += bonusHp;
        if (!hasCondition(target, "dead")) {
          target.hp += bonusHp;
        }
        const appliedEff = (target.activeEffects ?? []).find((e) => e.id === effId);
        if (appliedEff) appliedEff.conBonusHpGranted = bonusHp;
        conHpNote = ` (+${bonusHp} PV reais reversíveis)`;
      }
    }

    hooks.logFn({
      type: "buff",
      actorId: actor.id,
      targetId: target.id,
      message: `${target.name} recebe ${labelPt} (+4 melhoria em ${ability.toUpperCase()})${conHpNote}.`,
    });
  }
}

/** Resolve `crushing-despair` (Cone 9 m, atinge aliados, Vontade anula, RM Sim, [Afeta a Mente], dissipa `good-hope`). */
export function resolveP6CrushingDespairEffect(input: {
  state: CombatState;
  actor: Combatant;
  castActor: Combatant;
  spell: SpellDef;
  action: CombatAction;
  cl: number;
  rng: Rng;
  rulesVersion: CombatRuleVersion;
  hooks: P6BuffsRuntimeHooks;
}): void {
  const { state, actor, castActor, spell, action, cl, rng, rulesVersion, hooks } = input;
  const focus = state.combatants.find((c) => c.id === action.targetId) ?? null;
  const focusPos = hooks.focusPosition ?? action.destination ?? focus?.position;
  const focusElev =
    hooks.focusElevationFeet ??
    action.destinationElevationFeet ??
    (focus ? combatantElevationFeet(state.map, focus) : focusPos ? elevationAt(state.map, focusPos) : 0);
  if (!focusPos) throw new Error("Alvo inválido");

  const victims = collectCrushingDespairConeVictims(state, actor, focus, {
    focusPosition: focusPos,
    focusElevationFeet: focusElev,
    snapshotTargetIds: hooks.snapshotTargetIds,
  });
  const baseRounds = Math.max(10, cl * 10);
  const groupId = `spell-p6-despair:r${state.round}:${state.log.length}`;

  const isHiddenFromCaster = (target: Combatant): boolean =>
    target.id !== actor.id &&
    (Boolean(hooks.hiddenTargetIds?.has(target.id)) ||
      Boolean(hooks.isTargetDetectable && !hooks.isTargetDetectable(actor, target, state)));

  for (const victim of victims) {
    if (victim.team !== actor.team) hooks.breakCharmOnHostileActFn(state, actor, victim);
    if (hasAntimagicSuppressionAt(state, victim)) {
      hooks.logFn({
        type: "info",
        actorId: actor.id,
        targetId: victim.id,
        message: `Campo Antimagia protege ${victim.name} contra ${spell.name}.`,
      });
      continue;
    }
    const mindImm = isImmuneToMindAffecting(victim);
    if (mindImm) {
      hooks.logFn({
        type: "info",
        actorId: actor.id,
        targetId: victim.id,
        message: `${victim.name} é imune a ${spell.name} (${mindImm}).`,
      });
      continue;
    }
    if (hooks.spellResistedFn(state, castActor, victim, rng, true, spell.id)) continue;

    if (
      !isHiddenFromCaster(victim) &&
      state.interactiveRolls?.enabled &&
      shouldPromptInteractiveRollForCombatant(state, victim)
    ) {
      const dc = hooks.spellDcFn(castActor, spell.level, spell.school);
      const saveCtx: SaveContext = {
        source: "spell",
        school: spell.school,
        descriptor: "mind-affecting",
        sourceLabel: spell.name,
        magicCircleEvilBonus: magicCircleEvilBonus(state, victim, castActor),
      };
      const imm = immunityReasonForSave(victim, saveCtx);
      if (imm) {
        hooks.logFn({
          type: "save",
          actorId: actor.id,
          targetId: victim.id,
          saveType: "will",
          dc,
          message: `${victim.name} é imune (${imm}).`,
        });
        continue;
      }
      const bd = effectiveSaveBreakdown(victim, "will", saveCtx);
      const banner = hooks.saveBannerTextFn("will", spell.name, "spell");
      enqueuePendingRoll(state.interactiveRolls, {
        groupId,
        kind: "save",
        subkind: "will",
        actor: victim,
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
          kind: "spell-control-save",
          casterId: actor.id,
          targetId: victim.id,
          spellId: spell.id,
          spellName: spell.name,
          spellLevel: spell.level,
          school: spell.school,
          effectId: "spell:crushing-despair",
          label: spell.name,
          saveType: "will",
          descriptor: "mind-affecting",
          dc,
          cl,
          rulesVersion,
          p6CrushingDespairRounds: baseRounds,
          ...(action.metamagic ? { p6Metamagic: { ...action.metamagic } } : {}),
        },
      });
      continue;
    }

    const saved = hooks.spellSaveFn(
      state,
      castActor,
      victim,
      spell.level,
      "will",
      rng,
      spell.school,
      { sourceLabel: spell.name, descriptor: "mind-affecting" },
    );
    applyP6CrushingDespairOutcome({
      state,
      casterId: actor.id,
      target: victim,
      spellName: spell.name,
      cl,
      durationRounds: baseRounds,
      metamagic: action.metamagic,
      rulesVersion,
      saved,
      logFn: hooks.logFn,
    });
  }
}
