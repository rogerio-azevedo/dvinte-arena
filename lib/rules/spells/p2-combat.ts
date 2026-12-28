import { abilityModifier } from "../character";
import {
  effectiveSaveBreakdown,
  effectiveSaveBreakdownDetailed,
  immunityReasonForSave,
  SAVE_LABEL,
  type SaveContext,
} from "../checks";
import { addCondition, hasCondition, removeCondition } from "../conditions";
import { rollD20, rollDice, rollDie, type Rng } from "../dice";
import { distanceFeet, keyOf } from "../grid";
import {
  enqueuePendingRoll,
  findRollRequest,
  shouldPromptInteractiveRollForCombatant,
} from "../interactive-rolls/core";
import type { RollContinuation } from "../interactive-rolls/types";
import { effectiveAbilityScore, resolveOpposedCheck } from "../combat/maneuvers";
import { hasBlindsightOnTarget } from "../combat-vision";
import { syncLegacyCombatantBuffFields } from "../stat-breakdowns";
import {
  combatantElevationFeet,
  footprintCells,
  hasCombatLineOfEffect,
} from "../terrain";
import { visionMagicSuppressedAt } from "../vision-magic";
import type {
  ActiveEffect,
  CheckOutcome,
  CombatAction,
  CombatEvent,
  CombatRuleVersion,
  CombatState,
  CombatZone,
  Combatant,
  Position,
  SaveType,
} from "../types";
import { effectiveSpellRangeFeet, type SpellDef } from "./catalog";
import { evaluateP7PcControlPolicy, primaryCreatureTypeKey } from "./p7-control/immunities-and-consent";
import { P7_CONTROL_SPECS } from "./p7-control/specs";
import { metamagicDuration } from "./metamagic";
import { hasFreedomOfMovement } from "./p1a-rules";
import {
  buildRepeatedSaveCheckSpec,
  canAttemptHoldRepeatedSave,
  charmAnimalTargetError,
  computeMirrorImageAc,
  dominateTargetControlError,
  getActiveMentalInfluenceEffect,
  getActiveMirrorImageEffect,
  getEffectiveZoneCells,
  hasActiveTrueSeeing,
  hasEffectiveInvisibility,
  hasProtectionFromEvilMentalSuppression,
  isCellInSleetStorm,
  isHumanoidCreature,
  isImmuneToMindAffecting,
  isCharmTargetThreatenedOrAttacked,
  isValidSpellDestination,
  mentalControlTargetError,
  sleetStormBalanceModifier,
} from "./p2-rules";

export interface P2ResolutionHooks {
  logFn: (event: Omit<CombatEvent, "seq">) => void;
  applyActiveEffectFn: (target: Combatant, effect: ActiveEffect) => void;
  spellDcFn: (actor: Combatant, level: number, school?: string) => number;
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
    ctx: {
      sourceLabel: string;
      descriptor?: "fear" | "sleep" | "mind-affecting" | "paralysis" | "poison" | "disease";
      extraBonus?: { label: string; value: number };
    },
  ) => boolean;
  collectBurstCellsFn: (state: CombatState, center: Position, radiusFeet: number) => string[];
  onEffectsRemovedFn: (
    state: CombatState,
    target: Combatant,
    removed: readonly ActiveEffect[],
    rng: Rng,
  ) => void;
  allowGmArbitrationOnPc?: boolean;
  nowMs?: number;
  magicCircleEvilBonusFn?: (state: CombatState, target: Combatant, caster: Combatant) => number;
}

function p2SaveBanner(
  saveType: SaveType,
  sourceLabel: string,
): { title: string; narrative: string; tooltip: string } {
  const label = SAVE_LABEL[saveType];
  if (saveType === "will") {
    return {
      title: `Vontade — Resistir a ${sourceLabel}!`,
      narrative: `Role Vontade para resistir ao efeito de ${sourceLabel}.`,
      tooltip:
        "Teste de Vontade (SRD 3.5): 20 natural passa automaticamente, 1 natural falha automaticamente.",
    };
  }
  if (saveType === "fort") {
    return {
      title: `Fortitude — Resistir a ${sourceLabel}!`,
      narrative: `Role Fortitude para resistir ao efeito de ${sourceLabel}.`,
      tooltip:
        "Teste de Fortitude (SRD 3.5): 20 natural passa automaticamente, 1 natural falha automaticamente.",
    };
  }
  return {
    title: `${label} — Resistir a ${sourceLabel}!`,
    narrative: `Role ${label} para resistir ao efeito de ${sourceLabel}.`,
    tooltip: `Teste de ${label} (SRD 3.5): 20 natural passa automaticamente, 1 natural falha automaticamente.`,
  };
}

function shouldPromptP2InteractiveSave(
  state: CombatState,
  target: Combatant,
): boolean {
  return Boolean(
    state.interactiveRolls?.enabled &&
      shouldPromptInteractiveRollForCombatant(state, target),
  );
}

function tryEnqueueP2SpellSave(input: {
  state: CombatState;
  actor: Combatant;
  target: Combatant;
  spellId: string;
  spellName: string;
  saveType: SaveType;
  dc: number;
  school?: string;
  descriptor?: "fear" | "sleep" | "mind-affecting" | "paralysis" | "poison" | "disease";
  extraBonus?: { label: string; value: number };
  groupId?: string;
  continuation: RollContinuation;
  hooks: Pick<P2ResolutionHooks, "logFn" | "nowMs" | "magicCircleEvilBonusFn">;
}): "queued" | "immune" | "sync" {
  const { state, actor, target, spellId, spellName, saveType, dc, school, descriptor, extraBonus, groupId, continuation, hooks } = input;
  const prompt=spellId==="charm-animal" ? shouldPromptInteractiveRollForCombatant(state,target,{allowGmNpcPrompt:true}) : shouldPromptP2InteractiveSave(state,target);
  if (!prompt) {
    return "sync";
  }
  const saveCtx: SaveContext = {
    source: "spell",
    school,
    descriptor,
    sourceLabel: spellName,
    ...(hooks.magicCircleEvilBonusFn
      ? { magicCircleEvilBonus: hooks.magicCircleEvilBonusFn(state, target, actor) }
      : {}),
    ...(extraBonus ? { extraBonus } : {}),
  };
  const immuneReason = immunityReasonForSave(target, saveCtx);
  if (immuneReason) {
    hooks.logFn({
      type: "save",
      actorId: actor.id,
      targetId: target.id,
      saveType,
      dc,
      check: {
        kind: "save",
        saveType,
        actorId: actor.id,
        targetId: target.id,
        sourceLabel: spellName,
        dice: [],
        bonus: 0,
        modifiers: [],
        total: 0,
        dc,
        status: "immune",
        appliedSummary: immuneReason,
        rulesVersion: rulesVersionOf(state),
      },
      message: `${target.name} é imune (${immuneReason}).`,
    });
    return "immune";
  }
  const bd = effectiveSaveBreakdown(target, saveType, saveCtx);
  const banner = p2SaveBanner(saveType, spellName);
  enqueuePendingRoll(state.interactiveRolls!, {
    ...(groupId ? { groupId } : {}),
    kind: "save",
    subkind: saveType,
    actor: target,
    dieSides: 20,
    bonus: bd.total,
    modifiers: bd.modifiers,
    dc,
    saveType,
    sourceActorId: actor.id,
    sourceActorName: actor.name,
    sourceRef: spellId,
    title: banner.title,
    narrative: banner.narrative,
    tooltip: banner.tooltip,
    nowMs: hooks.nowMs,
    blocksTurnProgression: true,
    continuation,
  });
  return "queued";
}

export function createP2SilenceZone(input: {
  state: CombatState;
  casterId: string;
  casterName: string;
  center: Position;
  anchorTarget?: Combatant;
  dc: number;
  cl: number;
  radiusFeet: number;
  durationRounds: number;
  collectBurstCellsFn: P2ResolutionHooks["collectBurstCellsFn"];
  logFn: P2ResolutionHooks["logFn"];
}): void {
  const { state, casterId, casterName, center, anchorTarget, dc, cl, radiusFeet, durationRounds, collectBurstCellsFn, logFn } = input;
  const cells = collectBurstCellsFn(state, center, radiusFeet);
  const zone: CombatZone = {
    id: `zone-silence-${state.round}-${state.log.length}`,
    kind: "silence",
    cells,
    expiresRound: state.round + durationRounds,
    sourceActorId: casterId,
    dc,
    label: "Silêncio",
    spellId: "silence",
    casterLevel: cl,
    dispellable: true,
    school: "illusion",
    origin: { ...center },
    radiusFeet,
    ...(anchorTarget ? { anchorActorId: anchorTarget.id } : {}),
  };
  state.zones = [...(state.zones ?? []), zone];
  logFn({
    type: "cast",
    actorId: casterId,
    ...(anchorTarget ? { targetId: anchorTarget.id } : {}),
    tag: "silence",
    message: anchorTarget
      ? `${casterName} centra Silêncio sobre ${anchorTarget.name} (emanação móvel 6 m · ${cl} min).`
      : `${casterName} cria zona de Silêncio em (${center.x},${center.y}) (emanação estacionária 6 m · ${cl} min · sem TR/RM).`,
  });
}

export function applyP2GlitterdustOutlineEffect(input: {
  state: CombatState;
  casterId: string;
  victim: Combatant;
  effectId: string;
  dc: number;
  cl: number;
  spellLevel: number;
  durationRounds: number;
  blinded: boolean;
  rulesVersion: CombatRuleVersion;
  applyActiveEffectFn: P2ResolutionHooks["applyActiveEffectFn"];
}): void {
  const { state, casterId, victim, effectId, dc, cl, spellLevel, durationRounds, blinded, rulesVersion, applyActiveEffectFn } = input;
  applyActiveEffectFn(victim, {
    id: effectId,
    effectSpecId: "spell:glitterdust",
    rulesVersion,
    sourceActorId: casterId,
    appliedRound: state.round,
    durationKind: "rounds",
    durationRounds,
    remainingRounds: durationRounds,
    durationSeconds: durationRounds * 6,
    remainingSeconds: durationRounds * 6,
    conditions: blinded ? ["blinded"] : [],
    dc,
    label: "Poeira Ofuscante",
    sourceLabel: "Magia",
    description: blinded
      ? "Cego e coberto por poeira brilhante (delineia invisibilidade; −40 Esconder-se)."
      : "Coberto por poeira brilhante (delineia invisibilidade; −40 Esconder-se).",
    casterLevel: cl,
    spellLevel,
    dispellable: true,
    school: "conjuration",
    glitterdustOutlined: true,
    hidePenalty: -40,
  });
}

export function applyP2GlitterdustBlindnessOnEffect(input: {
  casterId: string;
  victim: Combatant;
  effectId: string;
  durationRounds: number;
  logFn: P2ResolutionHooks["logFn"];
}): boolean {
  const { casterId, victim, effectId, durationRounds, logFn } = input;
  if (victim.blindnessImmune || hasCondition(victim, "dead") || victim.hp <= -10) {
    return false;
  }
  const existing = (victim.activeEffects ?? []).find((e) => e.id === effectId);
  if (!existing) {
    // O efeito de delineamento foi dissipado/removido antes da resolução do save
    return false;
  }
  if (!existing.conditions.includes("blinded")) {
    existing.conditions = [...existing.conditions, "blinded"];
  }
  existing.description =
    "Cego e coberto por poeira brilhante (delineia invisibilidade; −40 Esconder-se).";
  addCondition(victim, "blinded");
  syncLegacyCombatantBuffFields(victim);
  logFn({
    type: "condition",
    actorId: casterId,
    targetId: victim.id,
    tag: "blinded",
    message: `${victim.name} é coberto por Poeira Ofuscante, fica cego e delineado (−40 Esconder-se · ${durationRounds} rodadas).`,
  });
  return true;
}

export function applyP2BlindnessDeafnessEffect(input: {
  state: CombatState;
  casterId: string;
  target: Combatant;
  chosenCondition: "blinded" | "deafened";
  dc: number;
  cl: number;
  spellLevel: number;
  rulesVersion: CombatRuleVersion;
  applyActiveEffectFn: P2ResolutionHooks["applyActiveEffectFn"];
  logFn: P2ResolutionHooks["logFn"];
}): void {
  const { state, casterId, target, chosenCondition, dc, cl, spellLevel, rulesVersion, applyActiveEffectFn, logFn } = input;
  if (chosenCondition === "blinded" && target.blindnessImmune) return;
  applyActiveEffectFn(target, {
    id: `eff-blindness-deafness-${chosenCondition}-${target.id}-${state.round}-${state.log.length}`,
    effectSpecId: `spell:blindness-deafness:${chosenCondition}`,
    rulesVersion,
    sourceActorId: casterId,
    appliedRound: state.round,
    durationKind: "permanent",
    durationRounds: null,
    remainingRounds: null,
    conditions: [chosenCondition],
    dc,
    label: chosenCondition === "blinded" ? "Cegueira (Cegueira/Surdez)" : "Surdez (Cegueira/Surdez)",
    sourceLabel: "Magia",
    description:
      chosenCondition === "blinded"
        ? "Cego permanentemente (−2 CA, perde DES na CA, 50% falha em ataques, visão bloqueada)."
        : "Surdo permanentemente (20% falha em magias verbais, −4 iniciativa).",
    casterLevel: cl,
    spellLevel,
    dispellable: true,
    school: "necromancy",
    saveType: "fort",
  });
  logFn({
    type: "condition",
    actorId: casterId,
    targetId: target.id,
    tag: chosenCondition,
    message: `${target.name} sofre ${chosenCondition === "blinded" ? "cegueira" : "surdez"} permanente por Cegueira/Surdez.`,
  });
}

export function applyP7LaughterEffect(input: {
  state: CombatState;
  casterId: string;
  target: Combatant;
  dc: number;
  cl: number;
  spellLevel: number;
  metamagic?: CombatAction["metamagic"];
  rulesVersion: CombatRuleVersion;
  applyActiveEffectFn: P2ResolutionHooks["applyActiveEffectFn"];
  logFn: P2ResolutionHooks["logFn"];
}): void {
  const { state, casterId, target, dc, cl, spellLevel, metamagic, rulesVersion, applyActiveEffectFn, logFn } = input;
  const duration = metamagicDuration(Math.max(1, cl), "rounds", metamagic);
  // Falling prone is an instantaneous posture change; expiry/dispel must not
  // stand the creature up, and laughter never makes it helpless.
  addCondition(target, "prone");
  applyActiveEffectFn(target, {
    id: `eff-hideous-laughter-${target.id}-${state.round}-${state.log.length}`,
    effectSpecId: "spell:hideous-laughter",
    sourceActorId: casterId, rulesVersion, appliedRound: state.round,
    ...duration, durationSeconds: duration.durationRounds! * 6, remainingSeconds: duration.remainingRounds! * 6,
    conditions: ["laughing"], dc, casterLevel: cl, spellLevel, school: "enchantment",
    saveType: "will", dispellable: true, label: "Gargalhada Histérica", sourceLabel: "Magia",
    description: "Prostrado, não pode agir; não fica indefeso pela gargalhada.",
  });
  logFn({ type: "condition", actorId: casterId, targetId: target.id, tag: "laughing",
    message: `${target.name} cai prostrado e não pode agir de tanto rir (${duration.durationRounds} rodadas).` });
}

export function applyP2HoldMonsterEffect(input: {
  state: CombatState;
  casterId: string;
  target: Combatant;
  dc: number;
  cl: number;
  spellLevel: number;
  durationRounds: number;
  rulesVersion: CombatRuleVersion;
  spellId?: "hold-animal" | "hold-monster";
  metamagic?: CombatAction["metamagic"];
  applyActiveEffectFn: P2ResolutionHooks["applyActiveEffectFn"];
  logFn: P2ResolutionHooks["logFn"];
}): void {
  const { state, casterId, target, dc, cl, spellLevel, durationRounds, rulesVersion, applyActiveEffectFn, logFn } = input;
  const spellId = input.spellId ?? "hold-monster";
  const label = spellId === "hold-animal" ? "Imobilizar Animal" : "Imobilizar Monstro";
  const effectiveDuration = metamagicDuration(durationRounds, "rounds", input.metamagic).durationRounds!;
  if (hasFreedomOfMovement(target)) {
    logFn({
      type: "info",
      actorId: casterId,
      targetId: target.id,
      message: `Movimentação Livre protege ${target.name} contra a paralisia de ${label}.`,
    });
    return;
  }
  applyActiveEffectFn(target, {
    id: `eff-${spellId}-${target.id}-${state.round}-${state.log.length}`,
    effectSpecId: `spell:${spellId}`,
    rulesVersion,
    sourceActorId: casterId,
    appliedRound: state.round,
    ...metamagicDuration(durationRounds, "rounds", input.metamagic),
    durationSeconds: effectiveDuration * 6,
    remainingSeconds: effectiveDuration * 6,
    conditions: ["paralyzed"],
    dc,
    label,
    sourceLabel: "Magia",
    description: `Paralisado (${effectiveDuration} rodadas; novo teste de Vontade CD ${dc} como ação completa a cada turno).`,
    casterLevel: cl,
    spellLevel,
    dispellable: true,
    school: "enchantment",
    saveType: "will",
    repeatedSave: {
      save: "will",
      dc,
      timing: "on-turn-full-round",
      descriptor: "mind-affecting",
      school: "enchantment",
      sourceLabel: `${label} (novo TR)`,
    },
  });
  logFn({
    type: "condition",
    actorId: casterId,
    targetId: target.id,
    tag: "paralyzed",
    message: `${target.name} fica paralisado por ${label} (${effectiveDuration} rodadas · novo TR de Vontade CD ${dc} por turno).`,
  });
}

export function applyP2CharmPersonEffect(input: {
  spellId?: "charm-person" | "charm-animal";
  state: CombatState;
  casterId: string;
  casterName: string;
  casterTeam: Combatant["team"];
  target: Combatant;
  dc: number;
  cl: number;
  spellLevel: number;
  durationRounds: number;
  rulesVersion: CombatRuleVersion;
  applyActiveEffectFn: P2ResolutionHooks["applyActiveEffectFn"];
  logFn: P2ResolutionHooks["logFn"];
}): void {
  const { state, casterId, casterName, casterTeam, target, dc, cl, spellLevel, durationRounds, rulesVersion, applyActiveEffectFn, logFn } = input;
  const spellId=input.spellId??"charm-person";
  if(spellId==="charm-animal"&&(charmAnimalTargetError(target)||visionMagicSuppressedAt(state,target)))return;
  const label=spellId==="charm-animal"?"Enfeitiçar Animal":"Enfeitiçar Pessoa";
  const isRealPc = Boolean(target.ownerId) || target.kind === "pc";
  const suppressedNow = hasProtectionFromEvilMentalSuppression(state, target);
  applyActiveEffectFn(target, {
    id: `eff-${spellId}-${target.id}-${state.round}-${state.log.length}`,
    effectSpecId: `spell:${spellId}`,
    rulesVersion,
    sourceActorId: casterId,
    appliedRound: state.round,
    durationKind: "hours",
    durationRounds,
    remainingRounds: durationRounds,
    durationSeconds: durationRounds * 6,
    remainingSeconds: durationRounds * 6,
    conditions: [],
    dc,
    label,
    sourceLabel: "Magia",
    description: isRealPc
      ? `Atitude amistosa com ${casterName} (arbitragem de cena/GM; nunca transfere controle do PC; quebra se ameaçado/atacado).`
      : `Atitude amistosa com ${casterName} (não ataca o conjurador; quebra imediatamente se ameaçado/atacado pelo grupo).`,
    casterLevel: cl,
    spellLevel,
    dispellable: true,
    school: "enchantment",
    saveType: "will",
    mentalInfluence: {
      kind: "charm",
      controllerActorId: casterId,
      controllerTeam: casterTeam,
      requiresGmArbitration: isRealPc,
      brokenOnThreat: true,
      suppressedByProtectionFromEvil: true,
    },
  });
  logFn({
    type: "condition",
    actorId: casterId,
    targetId: target.id,
    tag: "charmed",
    message: `${target.name} fica enfeitiçado por ${casterName} (${cl} h)${suppressedNow ? " — influência atualmente suprimida por Proteção contra o Mal" : ""}.`,
  });
}

export function applyP2DominatePersonEffect(input: {
  state: CombatState;
  casterId: string;
  casterName: string;
  casterTeam: Combatant["team"];
  target: Combatant;
  dc: number;
  cl: number;
  spellLevel: number;
  durationRounds: number;
  rulesVersion: CombatRuleVersion;
  applyActiveEffectFn: P2ResolutionHooks["applyActiveEffectFn"];
  logFn: P2ResolutionHooks["logFn"];
}): void {
  const { state, casterId, casterName, casterTeam, target, dc, cl, spellLevel, durationRounds, rulesVersion, applyActiveEffectFn, logFn } = input;
  const isRealPc = Boolean(target.ownerId) || target.kind === "pc";
  const suppressedNow = hasProtectionFromEvilMentalSuppression(state, target);
  applyActiveEffectFn(target, {
    id: `eff-dominate-person-${target.id}-${state.round}-${state.log.length}`,
    effectSpecId: "spell:dominate-person",
    rulesVersion,
    sourceActorId: casterId,
    appliedRound: state.round,
    durationKind: "days",
    durationRounds,
    remainingRounds: durationRounds,
    durationSeconds: durationRounds * 6,
    remainingSeconds: durationRounds * 6,
    conditions: [],
    dc,
    label: "Dominar Pessoa",
    sourceLabel: "Magia",
    description: isRealPc
      ? `Vínculo telepático sob arbitragem explícita do Mestre (dono do PC preservado; ordens autodestrutivas bloqueadas; +2 Vontade contra a natureza).`
      : `Dominado por ${casterName} (${cl} dia(s) · ordens via ação de movimento; autodestrutivas bloqueadas; +2 Vontade contra a natureza).`,
    casterLevel: cl,
    spellLevel,
    dispellable: true,
    school: "enchantment",
    saveType: "will",
    mentalInfluence: {
      kind: "dominate",
      controllerActorId: casterId,
      controllerTeam: casterTeam,
      directive: "stand-still",
      requiresGmArbitration: isRealPc,
      suppressedByProtectionFromEvil: true,
    },
  });
  logFn({
    type: "condition",
    actorId: casterId,
    targetId: target.id,
    tag: "dominated",
    message: `${target.name} é dominado por ${casterName} (${cl} dia(s))${suppressedNow ? " — controle atualmente suprimido por Proteção contra o Mal" : isRealPc ? " — arbitragem do Mestre (sem transferência de dono do PC)" : ""}.`,
  });
}

function rulesVersionOf(state: CombatState): CombatRuleVersion {
  return state.rulesVersion ?? "checks-v3";
}

function isLiving(target: Combatant): boolean {
  return (
    !target.undead &&
    !target.construct &&
    !/\b(?:undead|construct)\b/i.test(target.creatureType ?? "")
  );
}

/**
 * Validação de elegibilidade de alvo para magias do lote P2 (antes de consumir ação ou espaço).
 */
export function p2SingleTargetEligibilityError(
  actor: Combatant,
  target: Combatant,
  spell: SpellDef,
  opts: { allowGmArbitrationOnPc?: boolean } = {},
): string | null {
  switch (spell.id) {
    case "invisibility":
    case "invisibility-greater":
    case "true-seeing":
    case "blur":
    case "displacement": {
      if (target.team !== actor.team) {
        return `${spell.name} exige você ou um aliado voluntário ao alcance de toque.`;
      }
      if (hasCondition(target, "dead") || target.hp <= -10) {
        return `${spell.name} exige criatura viva/ativa.`;
      }
      return null;
    }
    case "mirror-image":
    case "blink":
    case "obscuring-mist": {
      if (target.id !== actor.id) return `${spell.name} afeta apenas o próprio conjurador.`;
      return null;
    }
    case "blindness-deafness": {
      if (!isLiving(target)) return `${spell.name} afeta apenas criaturas vivas.`;
      return null;
    }
    case "hideous-laughter": {
      if (!actor.creatureType || !target.creatureType) return "Gargalhada Histérica exige tipos de criatura conhecidos.";
      if (target.flight && target.flight.mode !== "grounded") return "Gargalhada Histérica sobre alvo em voo aguarda arbitragem da queda.";
      const policy = evaluateP7PcControlPolicy({
        actor, target, spec: P7_CONTROL_SPECS["hideous-laughter"],
        consent: { gmAuthorizedPvpControl: opts.allowGmArbitrationOnPc === true },
      });
      return policy.allowed ? null : (policy.rejectionReasonPt ?? "Controle exige autorização do Mestre.");
    }
    case "hold-animal": {
      if (!isLiving(target) || !/^animal(?:\s|$)/i.test(target.creatureType?.trim() ?? "")) {
        return `${spell.name} exige criatura do tipo Animal.`;
      }
      const policy = evaluateP7PcControlPolicy({
        actor, target, spec: P7_CONTROL_SPECS["hold-animal"],
        consent: { gmAuthorizedPvpControl: opts.allowGmArbitrationOnPc === true },
      });
      return policy.allowed ? null : (policy.rejectionReasonPt ?? "Controle exige autorização do Mestre.");
    }
    case "hold-monster": {
      if (!isLiving(target)) return `${spell.name} afeta apenas criaturas vivas.`;
      return null;
    }
    case "charm-animal": return charmAnimalTargetError(target);
    case "charm-person": {
      if (!isHumanoidCreature(target)) return `${spell.name} afeta apenas criaturas humanoides.`;
      const ctrlErr = mentalControlTargetError("charm-person", actor, target, {
        allowGmArbitrationOnPc: opts.allowGmArbitrationOnPc,
      });
      if (ctrlErr) return ctrlErr;
      return null;
    }
    case "dominate-person": {
      if (!isHumanoidCreature(target)) return `${spell.name} afeta apenas criaturas humanoides.`;
      const ctrlErr = mentalControlTargetError("dominate-person", actor, target, {
        allowGmArbitrationOnPc: opts.allowGmArbitrationOnPc,
      });
      if (ctrlErr) return ctrlErr;
      return null;
    }
    default:
      return null;
  }
}

/**
 * Resolve as magias P2 da família `buff` (`invisibility`, `invisibility-greater`, `true-seeing`,
 * `mirror-image`, `blur`, `displacement`, `blink`, `obscuring-mist`).
 */
export function resolveP2BuffEffect(input: {
  state: CombatState;
  actor: Combatant;
  spell: SpellDef;
  action: CombatAction;
  cl: number;
  rng: Rng;
  hooks: P2ResolutionHooks;
}): void {
  const { state, actor, spell, action, cl, rng, hooks } = input;
  const rulesVersion = rulesVersionOf(state);
  const castActor = { ...actor, casterLevel: cl };

  if (spell.id === "obscuring-mist") {
    const baseRounds = Math.max(1, 10 * cl);
    const cells = hooks.collectBurstCellsFn(state, actor.position, spell.radiusFeet ?? 20);
    const zone: CombatZone = {
      id: `zone-obscuring-mist-${state.round}-${state.log.length}`,
      kind: "obscuring-mist",
      cells,
      expiresRound: state.round + baseRounds,
      sourceActorId: actor.id,
      label: "Névoa Obscurecente",
      spellId: "obscuring-mist",
      casterLevel: cl,
      dispellable: true,
      school: "conjuration",
      origin: { ...actor.position },
      radiusFeet: spell.radiusFeet ?? 20,
      heightFeet: 20,
      obscuresVision: true,
      blocksSightBeyondFeet: 5,
    };
    state.zones = [...(state.zones ?? []), zone];
    hooks.logFn({
      type: "cast",
      actorId: actor.id,
      tag: "obscuring-mist",
      message: `${actor.name} evoca Névoa Obscurecente estacionária (raio 6 m, ${cl} min · 20% a 1,5 m / 50% além).`,
    });
    return;
  }

  const target =
    spell.target === "self"
      ? actor
      : state.combatants.find((c) => c.id === action.targetId) ?? actor;

  // SRD 3.5: magias com RM Sim (inofensivo) ainda testam RM contra aliados que não o próprio conjurador
  const hasHarmlessSr =
    spell.id === "invisibility" ||
    spell.id === "invisibility-greater" ||
    spell.id === "true-seeing" ||
    spell.id === "blur" ||
    spell.id === "displacement";
  if (hasHarmlessSr && target.id !== actor.id) {
    if (hooks.spellResistedFn(state, castActor, target, rng, true, spell.id)) {
      return;
    }
  }

  if (spell.id === "invisibility" || spell.id === "invisibility-greater") {
    const isGreater = spell.id === "invisibility-greater";
    const baseRounds = isGreater ? Math.max(1, cl) : Math.max(1, 10 * cl);
    const dur = metamagicDuration(baseRounds, isGreater ? "rounds" : "minutes", action.metamagic);
    const effectId = `eff-${spell.id}-${target.id}-${state.round}-${state.log.length}`;
    hooks.applyActiveEffectFn(target, {
      id: effectId,
      effectSpecId: `spell:${spell.id}`,
      rulesVersion,
      sourceActorId: actor.id,
      appliedRound: state.round,
      ...dur,
      durationSeconds: (dur.durationRounds ?? baseRounds) * 6,
      remainingSeconds: (dur.remainingRounds ?? baseRounds) * 6,
      conditions: [],
      label: spell.name,
      sourceLabel: "Magia",
      description: isGreater
        ? "Invisível (não encerra ao atacar; 50% falha, +2 ataque e nega DES)."
        : "Invisível (encerra imediatamente ao realizar ataque ou magia hostil; 50% falha, +2 ataque e nega DES).",
      casterLevel: cl,
      spellLevel: spell.level,
      dispellable: true,
      school: "illusion",
    });
    hooks.logFn({
      type: "buff",
      actorId: actor.id,
      targetId: target.id,
      tag: spell.id,
      message: `${target.name} fica sob ${spell.name} (${isGreater ? `${dur.durationRounds} rodadas` : `${cl} min`}).`,
    });
    return;
  }

  if (spell.id === "true-seeing") {
    const baseRounds = Math.max(1, 10 * cl);
    const dur = metamagicDuration(baseRounds, "minutes", action.metamagic);
    hooks.applyActiveEffectFn(target, {
      id: `eff-true-seeing-${target.id}-${state.round}-${state.log.length}`,
      effectSpecId: "spell:true-seeing",
      rulesVersion,
      sourceActorId: actor.id,
      appliedRound: state.round,
      ...dur,
      durationSeconds: (dur.durationRounds ?? baseRounds) * 6,
      remainingSeconds: (dur.remainingRounds ?? baseRounds) * 6,
      conditions: [],
      label: "Visão da Verdade",
      sourceLabel: "Magia",
      description:
        "Enxerga até 36 m através de escuridão, invisibilidade, Nublar, Deslocamento e Imagem Espelhada (não atravessa paredes ou névoa).",
      casterLevel: cl,
      spellLevel: spell.level,
      dispellable: true,
      school: "divination",
    });
    hooks.logFn({
      type: "buff",
      actorId: actor.id,
      targetId: target.id,
      tag: "true-seeing",
      message: `${target.name} recebe Visão da Verdade (36 m · ${cl} min).`,
    });
    return;
  }

  if (spell.id === "mirror-image") {
    const baseRounds = Math.max(1, 10 * cl);
    const dur = metamagicDuration(baseRounds, "minutes", action.metamagic);
    const roll = rollDie(rng, 4);
    const bonusImages = Math.floor(cl / 3);
    const images = Math.min(8, roll + bonusImages);
    hooks.applyActiveEffectFn(target, {
      id: `eff-mirror-image-${target.id}-${state.round}-${state.log.length}`,
      effectSpecId: "spell:mirror-image",
      rulesVersion,
      sourceActorId: actor.id,
      appliedRound: state.round,
      ...dur,
      durationSeconds: (dur.durationRounds ?? baseRounds) * 6,
      remainingSeconds: (dur.remainingRounds ?? baseRounds) * 6,
      conditions: [],
      label: "Imagem Espelhada",
      sourceLabel: "Magia",
      description: `${images} imagem(ns) ilusória(s) (CA ${computeMirrorImageAc(target)}).`,
      casterLevel: cl,
      spellLevel: spell.level,
      dispellable: true,
      school: "illusion",
      mirrorImagesRemaining: images,
    });
    hooks.logFn({
      type: "buff",
      actorId: actor.id,
      targetId: target.id,
      tag: "mirror-image",
      dice: [{ sides: 4, value: roll }],
      bonus: bonusImages,
      total: images,
      message: `${target.name} cria ${images} imagem(ns) espelhada(s) (1d4=${roll} + ${bonusImages}, máx. 8 · CA ${computeMirrorImageAc(target)}).`,
    });
    return;
  }

  if (spell.id === "blur") {
    const baseRounds = Math.max(1, 10 * cl);
    const dur = metamagicDuration(baseRounds, "minutes", action.metamagic);
    hooks.applyActiveEffectFn(target, {
      id: `eff-blur-${target.id}-${state.round}-${state.log.length}`,
      effectSpecId: "spell:blur",
      rulesVersion,
      sourceActorId: actor.id,
      appliedRound: state.round,
      ...dur,
      durationSeconds: (dur.durationRounds ?? baseRounds) * 6,
      remainingSeconds: (dur.remainingRounds ?? baseRounds) * 6,
      conditions: [],
      label: "Nublar",
      sourceLabel: "Magia",
      description: "Camuflagem ilusória (20% de falha em ataques; anulada por Visão da Verdade/Visão às Cegas).",
      casterLevel: cl,
      spellLevel: spell.level,
      dispellable: true,
      school: "illusion",
      concealmentPercent: 20,
      illusionConcealment: true,
    });
    hooks.logFn({
      type: "buff",
      actorId: actor.id,
      targetId: target.id,
      tag: "blur",
      message: `${target.name} recebe Nublar (20% de falha ilusória · ${cl} min).`,
    });
    return;
  }

  if (spell.id === "displacement") {
    const baseRounds = Math.max(1, cl);
    const dur = metamagicDuration(baseRounds, "rounds", action.metamagic);
    hooks.applyActiveEffectFn(target, {
      id: `eff-displacement-${target.id}-${state.round}-${state.log.length}`,
      effectSpecId: "spell:displacement",
      rulesVersion,
      sourceActorId: actor.id,
      appliedRound: state.round,
      ...dur,
      durationSeconds: (dur.durationRounds ?? baseRounds) * 6,
      remainingSeconds: (dur.remainingRounds ?? baseRounds) * 6,
      conditions: [],
      label: "Deslocamento",
      sourceLabel: "Magia",
      description: "50% de falha ilusória em ataques sem impedir seleção de alvo (anulada por Visão da Verdade/Visão às Cegas).",
      casterLevel: cl,
      spellLevel: spell.level,
      dispellable: true,
      school: "illusion",
      concealmentPercent: 50,
      illusionConcealment: true,
    });
    hooks.logFn({
      type: "buff",
      actorId: actor.id,
      targetId: target.id,
      tag: "displacement",
      message: `${target.name} recebe Deslocamento (50% de falha ilusória · ${dur.durationRounds} rodadas).`,
    });
    return;
  }

  if (spell.id === "blink") {
    const baseRounds = Math.max(1, cl);
    const dur = metamagicDuration(baseRounds, "rounds", action.metamagic);
    hooks.applyActiveEffectFn(target, {
      id: `eff-blink-${target.id}-${state.round}-${state.log.length}`,
      effectSpecId: "spell:blink",
      rulesVersion,
      sourceActorId: actor.id,
      appliedRound: state.round,
      ...dur,
      durationSeconds: (dur.durationRounds ?? baseRounds) * 6,
      remainingSeconds: (dur.remainingRounds ?? baseRounds) * 6,
      conditions: [],
      label: "Piscar",
      sourceLabel: "Magia",
      description:
        "50% falha defensiva (20% contra Ver o Invisível/energia), metade dano de área/queda, +2 ataque negando DES, 20% falha própria e 3/4 de velocidade.",
      casterLevel: cl,
      spellLevel: spell.level,
      dispellable: true,
      school: "transmutation",
      blinking: true,
    });
    hooks.logFn({
      type: "buff",
      actorId: actor.id,
      targetId: target.id,
      tag: "blink",
      message: `${target.name} ativa Piscar (${dur.durationRounds} rodadas · 3/4 velocidade, 50% defensivo / 20% ofensivo).`,
    });
  }
}

/**
 * Resolve as magias P2 da família `control` (`glitterdust`, `blindness-deafness`, `silence`,
 * `fog-cloud`, `solid-fog`, `sleet-storm`, `hold-monster`, `charm-person`, `dominate-person`).
 */
export function resolveP2ControlEffect(input: {
  state: CombatState;
  actor: Combatant;
  spell: SpellDef;
  action: CombatAction;
  cl: number;
  rng: Rng;
  hooks: P2ResolutionHooks;
}): void {
  const { state, actor, spell, action, cl, rng, hooks } = input;
  const rulesVersion = rulesVersionOf(state);
  const castActor = { ...actor, casterLevel: cl };
  const rangeFeet = effectiveSpellRangeFeet(spell, cl);

  // 1. Zonas puras posicionáveis (Fog Cloud, Solid Fog, Sleet Storm) — sem RM, sem TR
  if (spell.id === "fog-cloud" || spell.id === "solid-fog" || spell.id === "sleet-storm") {
    const focusTarget = action.targetId
      ? state.combatants.find((c) => c.id === action.targetId)
      : undefined;
    const center = action.destination ?? focusTarget?.position;
    if (!isValidSpellDestination(state.map, center)) {
      throw new Error(`Informe um ponto ou alvo válido para ${spell.name}.`);
    }
    if (
      distanceFeet(actor.position, center) > rangeFeet ||
      !hasCombatLineOfEffect(
        state,
        actor.position,
        center,
        actor.size,
        "medium",
        combatantElevationFeet(state.map, actor),
        0,
      )
    ) {
      throw new Error(`Ponto de conjuração fora de alcance ou sem linha de efeito para ${spell.name}.`);
    }
    const radius = spell.radiusFeet ?? (spell.id === "sleet-storm" ? 40 : 20);
    const durationRounds =
      spell.id === "fog-cloud"
        ? Math.max(1, 100 * cl)
        : spell.id === "solid-fog"
          ? Math.max(1, 10 * cl)
          : Math.max(1, cl);
    const cells = hooks.collectBurstCellsFn(state, center, radius);
    const zone: CombatZone = {
      id: `zone-${spell.id}-${state.round}-${state.log.length}`,
      kind: spell.id,
      cells,
      expiresRound: state.round + durationRounds,
      sourceActorId: actor.id,
      label: spell.name,
      spellId: spell.id,
      casterLevel: cl,
      dispellable: true,
      school: "conjuration",
      origin: { ...center },
      radiusFeet: radius,
      heightFeet: 20,
      obscuresVision: true,
      blocksSightBeyondFeet: spell.id === "sleet-storm" ? 0 : 5,
    };
    state.zones = [...(state.zones ?? []), zone];
    hooks.logFn({
      type: "cast",
      actorId: actor.id,
      tag: spell.id,
      message:
        spell.id === "sleet-storm"
          ? `${actor.name} conjura Sleet Storm em (${center.x},${center.y}) (raio 12 m · ${durationRounds} rodadas · visão bloqueada, Equilíbrio CD 10, apaga chamas).`
          : spell.id === "solid-fog"
            ? `${actor.name} conjura Névoa Sólida em (${center.x},${center.y}) (raio 6 m · ${cl} min · velocidade 1,5 m, −2 corpo a corpo, bloqueia armas à distância).`
            : `${actor.name} conjura Fog Cloud em (${center.x},${center.y}) (raio 6 m · ${cl * 10} min · 20% a 1,5 m / 50% além).`,
    });
    return;
  }

  // 2. Silêncio (ponto sem TR/RM OU criatura com Vontade anula + RM se hostil e emanação móvel)
  if (spell.id === "silence") {
    const focusTarget = action.targetId
      ? state.combatants.find((c) => c.id === action.targetId)
      : undefined;
    const isPointCast = Boolean(action.destination) && !focusTarget;
    const center = isPointCast ? action.destination : focusTarget?.position;
    if (!isValidSpellDestination(state.map, center)) {
      throw new Error("Informe um ponto ou criatura válida para Silêncio.");
    }
    if (
      distanceFeet(actor.position, center) > rangeFeet ||
      !hasCombatLineOfEffect(
        state,
        actor.position,
        center,
        actor.size,
        focusTarget?.size ?? "medium",
        combatantElevationFeet(state.map, actor),
        focusTarget ? combatantElevationFeet(state.map, focusTarget) : 0,
      )
    ) {
      throw new Error("Alvo ou ponto fora de alcance ou sem linha de efeito para Silêncio.");
    }

    const durationRounds = Math.max(1, 10 * cl);
    const radius = spell.radiusFeet ?? 20;
    const dc = hooks.spellDcFn(castActor, spell.level, spell.school);

    if (focusTarget) {
      const unwilling = focusTarget.team !== actor.team;
      if (unwilling || focusTarget.id !== actor.id) {
        if (hooks.spellResistedFn(state, castActor, focusTarget, rng, true, "silence")) return;
      }
      if (unwilling) {
        const queued = tryEnqueueP2SpellSave({
          state,
          actor,
          target: focusTarget,
          spellId: spell.id,
          spellName: spell.name,
          saveType: "will",
          dc,
          school: spell.school,
          continuation: {
            kind: "p2-silence-save",
            casterId: actor.id,
            targetId: focusTarget.id,
            spellLevel: spell.level,
            dc,
            cl,
            radiusFeet: radius,
            durationRounds,
            rulesVersion,
          },
          hooks,
        });
        if (queued === "queued" || queued === "immune") return;
        const saved = hooks.spellSaveFn(state, castActor, focusTarget, spell.level, "will", rng, spell.school, {
          sourceLabel: spell.name,
        });
        if (saved) return;
      }
    }

    createP2SilenceZone({
      state,
      casterId: actor.id,
      casterName: actor.name,
      center,
      anchorTarget: focusTarget,
      dc,
      cl,
      radiusFeet: radius,
      durationRounds,
      collectBurstCellsFn: hooks.collectBurstCellsFn,
      logFn: hooks.logFn,
    });
    return;
  }

  // 3. Poeira Ofuscante (Glitterdust): sem RM; delineia invisíveis e aplica −40 Esconder-se SEM teste; Vontade anula apenas a cegueira!
  if (spell.id === "glitterdust") {
    const focusTarget = action.targetId
      ? state.combatants.find((c) => c.id === action.targetId)
      : undefined;
    const center = action.destination ?? focusTarget?.position;
    if (!isValidSpellDestination(state.map, center)) {
      throw new Error("Informe um ponto ou alvo válido para Poeira Ofuscante.");
    }
    if (
      distanceFeet(actor.position, center) > rangeFeet ||
      !hasCombatLineOfEffect(
        state,
        actor.position,
        center,
        actor.size,
        "medium",
        combatantElevationFeet(state.map, actor),
        0,
      )
    ) {
      throw new Error("Ponto fora de alcance ou sem linha de efeito para Poeira Ofuscante.");
    }
    const radius = spell.radiusFeet ?? 10;
    const dur = Math.max(1, cl);
    const dc = hooks.spellDcFn(castActor, spell.level, spell.school);
    const spreadCells = new Set(hooks.collectBurstCellsFn(state, center, radius));
    const affected = state.combatants.filter(
      (c) =>
        !hasCondition(c, "dead") &&
        c.hp > -10 &&
        footprintCells(c.position, c.size).some((cell) => spreadCells.has(keyOf(cell))),
    );
    if (affected.length === 0) {
      hooks.logFn({
        type: "info",
        actorId: actor.id,
        tag: "glitterdust",
        message: `Poeira Ofuscante cobre (${center.x},${center.y}) (raio 3 m), sem criaturas alcançadas.`,
      });
      return;
    }
    const groupId = `p2-glitterdust:r${state.round}:${state.interactiveRolls?.nextSeq ?? state.log.length}`;
    for (let idx = 0; idx < affected.length; idx += 1) {
      const victim = affected[idx]!;
      const effectId = `eff-glitterdust-${victim.id}-${state.round}-${state.log.length}-${idx}`;
      // SRD 3.5: o delineamento (−40 Esconder-se / anula ocultação de invisibilidade) ocorre SEMPRE, SEM teste!
      if (victim.blindnessImmune) {
        applyP2GlitterdustOutlineEffect({
          state,
          casterId: actor.id,
          victim,
          effectId,
          dc,
          cl,
          spellLevel: spell.level,
          durationRounds: dur,
          blinded: false,
          rulesVersion,
          applyActiveEffectFn: hooks.applyActiveEffectFn,
        });
        hooks.logFn({
          type: "condition",
          actorId: actor.id,
          targetId: victim.id,
          tag: "glitterdust-outlined",
          message: `${victim.name} é imune à cegueira, mas permanece delineado por Poeira Ofuscante (−40 Esconder-se · ${dur} rodadas).`,
        });
        continue;
      }

      if (shouldPromptP2InteractiveSave(state, victim)) {
        applyP2GlitterdustOutlineEffect({
          state,
          casterId: actor.id,
          victim,
          effectId,
          dc,
          cl,
          spellLevel: spell.level,
          durationRounds: dur,
          blinded: false,
          rulesVersion,
          applyActiveEffectFn: hooks.applyActiveEffectFn,
        });
        const queued = tryEnqueueP2SpellSave({
          state,
          actor,
          target: victim,
          spellId: spell.id,
          spellName: spell.name,
          saveType: "will",
          dc,
          school: spell.school,
          groupId,
          continuation: {
            kind: "p2-glitterdust-save",
            casterId: actor.id,
            targetId: victim.id,
            effectId,
            spellLevel: spell.level,
            dc,
            cl,
            durationRounds: dur,
            rulesVersion,
          },
          hooks,
        });
        hooks.logFn({
          type: "condition",
          actorId: actor.id,
          targetId: victim.id,
          tag: "glitterdust-outlined",
          message:
            queued === "queued"
              ? `${victim.name} é delineado por Poeira Ofuscante (−40 Esconder-se · ${dur} rodadas · aguardando Vontade contra cegueira).`
              : `${victim.name} é delineado por Poeira Ofuscante (−40 Esconder-se · ${dur} rodadas).`,
        });
        continue;
      }

      const saved = hooks.spellSaveFn(state, castActor, victim, spell.level, "will", rng, spell.school, {
        sourceLabel: spell.name,
      });
      const blinded = !saved && !victim.blindnessImmune;
      applyP2GlitterdustOutlineEffect({
        state,
        casterId: actor.id,
        victim,
        effectId,
        dc,
        cl,
        spellLevel: spell.level,
        durationRounds: dur,
        blinded,
        rulesVersion,
        applyActiveEffectFn: hooks.applyActiveEffectFn,
      });
      hooks.logFn({
        type: "condition",
        actorId: actor.id,
        targetId: victim.id,
        tag: blinded ? "blinded" : "glitterdust-outlined",
        message: blinded
          ? `${victim.name} é coberto por Poeira Ofuscante, fica cego e delineado (−40 Esconder-se · ${dur} rodadas).`
          : `${victim.name} resiste à cegueira, mas permanece delineado por Poeira Ofuscante (−40 Esconder-se · ${dur} rodadas).`,
      });
    }
    return;
  }

  // 4. Alvo único obrigatório para Blindness/Deafness, Hold Monster, Charm Person e Dominate Person
  const target = state.combatants.find((c) => c.id === action.targetId);
  if (!target) throw new Error("Alvo inválido");

  // 4a. Cegueira/Surdez (Necromancia, apenas V, criatura viva, Permanente, Fortitude anula, RM Sim)
  if (spell.id === "blindness-deafness") {
    if (!isLiving(target)) {
      hooks.logFn({
        type: "miss",
        actorId: actor.id,
        targetId: target.id,
        message: `Cegueira/Surdez não afeta ${target.name} (exige criatura viva).`,
      });
      return;
    }
    const chosenCondition: "blinded" | "deafened" =
      action.blindnessDeafnessChoice === "deafened" ? "deafened" : "blinded";
    if (chosenCondition === "blinded" && target.blindnessImmune) {
      hooks.logFn({
        type: "info",
        actorId: actor.id,
        targetId: target.id,
        message: `${target.name} é imune à cegueira.`,
      });
      return;
    }
    if (hooks.spellResistedFn(state, castActor, target, rng, false, spell.id)) return;
    const dc = hooks.spellDcFn(castActor, spell.level, spell.school);
    const queued = tryEnqueueP2SpellSave({
      state,
      actor,
      target,
      spellId: spell.id,
      spellName: spell.name,
      saveType: "fort",
      dc,
      school: spell.school,
      continuation: {
        kind: "p2-blindness-deafness-save",
        casterId: actor.id,
        targetId: target.id,
        chosenCondition,
        spellLevel: spell.level,
        dc,
        cl,
        rulesVersion,
      },
      hooks,
    });
    if (queued === "queued" || queued === "immune") return;
    const saved = hooks.spellSaveFn(state, castActor, target, spell.level, "fort", rng, spell.school, {
      sourceLabel: spell.name,
    });
    if (saved) return;
    applyP2BlindnessDeafnessEffect({
      state,
      casterId: actor.id,
      target,
      chosenCondition,
      dc,
      cl,
      spellLevel: spell.level,
      rulesVersion,
      applyActiveEffectFn: hooks.applyActiveEffectFn,
      logFn: hooks.logFn,
    });
    return;
  }

  if (spell.id === "hideous-laughter") {
    const mindImm = isImmuneToMindAffecting(target);
    if (mindImm || effectiveAbilityScore(target, "int") <= 2) {
      hooks.logFn({ type: "info", actorId: actor.id, targetId: target.id,
        message: `${target.name} é imune a Gargalhada Histérica (${mindImm ?? "INT 2 ou inferior"}).` });
      return;
    }
    if (hooks.spellResistedFn(state, castActor, target, rng, false, spell.id)) return;
    const dc = hooks.spellDcFn(castActor, spell.level, spell.school);
    const differentType = primaryCreatureTypeKey(actor) !== primaryCreatureTypeKey(target);
    const extraBonus = differentType ? { label: "tipo de criatura diferente", value: 4 } : undefined;
    const queued = tryEnqueueP2SpellSave({
      state, actor, target, spellId: spell.id, spellName: spell.name, saveType: "will", dc,
      school: spell.school, descriptor: "mind-affecting", extraBonus,
      continuation: { kind: "p7-laughter-save", casterId: actor.id, targetId: target.id, dc, cl,
        spellLevel: spell.level, differentType, metamagic: action.metamagic, rulesVersion },
      hooks,
    });
    if (queued === "queued" || queued === "immune") return;
    if (hooks.spellSaveFn(state, castActor, target, spell.level, "will", rng, spell.school, {
      sourceLabel: spell.name, descriptor: "mind-affecting", ...(extraBonus ? {extraBonus} : {}),
    })) return;
    applyP7LaughterEffect({ state, casterId: actor.id, target, dc, cl, spellLevel: spell.level,
      metamagic: action.metamagic, rulesVersion, applyActiveEffectFn: hooks.applyActiveEffectFn, logFn: hooks.logFn });
    return;
  }

  // 4b. Imobilizar Monstro (Encantamento [Afeta a Mente], criatura viva, 1 rod/NC, Vontade anula + novo TR toda rodada)
  if (spell.id === "hold-monster" || spell.id === "hold-animal") {
    const mindImm = isImmuneToMindAffecting(target);
    if (!isLiving(target) || mindImm) {
      hooks.logFn({
        type: "info",
        actorId: actor.id,
        targetId: target.id,
        message: `${target.name} é imune a ${spell.name} (${mindImm ?? "criatura não viva"}).`,
      });
      return;
    }
    if (hasFreedomOfMovement(target)) {
      hooks.logFn({
        type: "info",
        actorId: actor.id,
        targetId: target.id,
        message: `Movimentação Livre protege ${target.name} contra a paralisia de ${spell.name}.`,
      });
      return;
    }
    if (hooks.spellResistedFn(state, castActor, target, rng, false, spell.id)) return;
    const dc = hooks.spellDcFn(castActor, spell.level, spell.school);
    const dur = Math.max(1, cl);
    const queued = tryEnqueueP2SpellSave({
      state,
      actor,
      target,
      spellId: spell.id,
      spellName: spell.name,
      saveType: "will",
      dc,
      school: spell.school,
      descriptor: "mind-affecting",
      continuation: {
        kind: "p2-hold-monster-save",
        ...(spell.id === "hold-animal" ? { spellId: "hold-animal" as const } : {}),
        casterId: actor.id,
        targetId: target.id,
        spellLevel: spell.level,
        dc,
        cl,
        durationRounds: dur,
        ...(spell.id === "hold-animal" && action.metamagic ? { metamagic: action.metamagic } : {}),
        rulesVersion,
      },
      hooks,
    });
    if (queued === "queued" || queued === "immune") return;
    const saved = hooks.spellSaveFn(state, castActor, target, spell.level, "will", rng, spell.school, {
      sourceLabel: spell.name,
      descriptor: "mind-affecting",
    });
    if (saved) return;
    applyP2HoldMonsterEffect({
      state,
      casterId: actor.id,
      target,
      spellId: spell.id,
      ...(spell.id === "hold-animal" && action.metamagic ? { metamagic: action.metamagic } : {}),
      dc,
      cl,
      spellLevel: spell.level,
      durationRounds: dur,
      rulesVersion,
      applyActiveEffectFn: hooks.applyActiveEffectFn,
      logFn: hooks.logFn,
    });
    return;
  }

  // 4c. Enfeitiçar Pessoa (Encantamento [Afeta a Mente], humanoide, 1 h/NC, Vontade +5 se ameaçado/atacado, sem sequestro de PC)
  if (spell.id === "charm-person" || spell.id === "charm-animal") {
    const animal=spell.id==="charm-animal";
    if(animal&&visionMagicSuppressedAt(state,target))return;
    const mindImm = isImmuneToMindAffecting(target);
    const targetErr=animal?charmAnimalTargetError(target):(!isHumanoidCreature(target)?"exige humanoide":null);
    if (targetErr || mindImm) {
      hooks.logFn({
        type: "info",
        actorId: actor.id,
        targetId: target.id,
        message: `${spell.name} não afeta ${target.name} (${mindImm ?? targetErr}).`,
      });
      return;
    }
    const ctrlErr = mentalControlTargetError("charm-person", actor, target, {
      allowGmArbitrationOnPc: !animal&&hooks.allowGmArbitrationOnPc,
    });
    if (ctrlErr) {
      throw new Error(ctrlErr);
    }
    if (hooks.spellResistedFn(state, castActor, target, rng, false, spell.id)) return;
    const dc = hooks.spellDcFn(castActor, spell.level, spell.school);
    const durRounds = Math.max(1, 600 * cl);
    const threatened = isCharmTargetThreatenedOrAttacked(state, actor, target);
    const extraBonus = threatened
      ? { label: "ameaçado/atacado (Enfeitiçar)", value: 5 }
      : undefined;
    const queued = tryEnqueueP2SpellSave({
      state,
      actor,
      target,
      spellId: spell.id,
      spellName: spell.name,
      saveType: "will",
      dc,
      school: spell.school,
      descriptor: "mind-affecting",
      extraBonus,
      continuation: {
        kind: "p2-charm-person-save",
        ...(animal?{spellId:"charm-animal" as const}:{}),
        casterId: actor.id,
        targetId: target.id,
        spellLevel: spell.level,
        dc,
        cl,
        durationRounds: durRounds,
        threatenedBonus: threatened,
        gmAuthorizedPcControl: !animal&&Boolean(hooks.allowGmArbitrationOnPc),
        rulesVersion,
      },
      hooks,
    });
    if (queued === "queued" || queued === "immune") return;
    const saved = hooks.spellSaveFn(state, castActor, target, spell.level, "will", rng, spell.school, {
      sourceLabel: spell.name,
      descriptor: "mind-affecting",
      ...(extraBonus ? { extraBonus } : {}),
    });
    if (saved) return;
    applyP2CharmPersonEffect({
      ...(animal?{spellId:"charm-animal" as const}:{}),
      state,
      casterId: actor.id,
      casterName: actor.name,
      casterTeam: actor.team,
      target,
      dc,
      cl,
      spellLevel: spell.level,
      durationRounds: durRounds,
      rulesVersion,
      applyActiveEffectFn: hooks.applyActiveEffectFn,
      logFn: hooks.logFn,
    });
    return;
  }

  // 4d. Dominar Pessoa (1 dia/NC, humanoide, Vontade anula, RM Sim, nunca sequestra PC real)
  if (spell.id === "dominate-person") {
    const mindImm = isImmuneToMindAffecting(target);
    if (!isHumanoidCreature(target) || mindImm) {
      hooks.logFn({
        type: "info",
        actorId: actor.id,
        targetId: target.id,
        message: `Dominar Pessoa não afeta ${target.name} (${mindImm ?? "exige humanoide"}).`,
      });
      return;
    }
    const ctrlErr = dominateTargetControlError(actor, target, {
      allowGmArbitrationOnPc: hooks.allowGmArbitrationOnPc,
    });
    if (ctrlErr) {
      throw new Error(ctrlErr);
    }
    if (hooks.spellResistedFn(state, castActor, target, rng, false, spell.id)) return;
    const dc = hooks.spellDcFn(castActor, spell.level, spell.school);
    const durRounds = Math.max(1, 14400 * cl);
    const queued = tryEnqueueP2SpellSave({
      state,
      actor,
      target,
      spellId: spell.id,
      spellName: spell.name,
      saveType: "will",
      dc,
      school: spell.school,
      descriptor: "mind-affecting",
      continuation: {
        kind: "p2-dominate-person-save",
        casterId: actor.id,
        targetId: target.id,
        spellLevel: spell.level,
        dc,
        cl,
        durationRounds: durRounds,
        gmAuthorizedPcControl: Boolean(hooks.allowGmArbitrationOnPc),
        rulesVersion,
      },
      hooks,
    });
    if (queued === "queued" || queued === "immune") return;
    const saved = hooks.spellSaveFn(state, castActor, target, spell.level, "will", rng, spell.school, {
      sourceLabel: spell.name,
      descriptor: "mind-affecting",
    });
    if (saved) return;
    applyP2DominatePersonEffect({
      state,
      casterId: actor.id,
      casterName: actor.name,
      casterTeam: actor.team,
      target,
      dc,
      cl,
      spellLevel: spell.level,
      durationRounds: durRounds,
      rulesVersion,
      applyActiveEffectFn: hooks.applyActiveEffectFn,
      logFn: hooks.logFn,
    });
  }
}

/**
 * Resolve interceptação por Imagem Espelhada em ataques diretos ou magias direcionadas individuais.
 * Retorna `{ intercepted: true, destroyed: boolean }` quando o alvo sorteado foi uma imagem ilusória.
 */
export function resolveP2MirrorImageInterception(input: {
  state: CombatState;
  attacker: Combatant;
  defender: Combatant;
  attackTotal?: number;
  autoHit?: boolean;
  attackerHasBlindsight?: boolean;
  rng: Rng;
  logFn: (event: Omit<CombatEvent, "seq">) => void;
}): { intercepted: boolean; destroyed: boolean } {
  const { state, attacker, defender, rng, logFn } = input;
  const suppressed = visionMagicSuppressedAt(state, defender);
  const eff = getActiveMirrorImageEffect(defender, suppressed);
  if (!eff || (eff.mirrorImagesRemaining ?? 0) <= 0) {
    return { intercepted: false, destroyed: false };
  }

  // SRD 3.5: atacante precisa enxergar as imagens; cego, Blindsight (alcance+LoE real), True Seeing ou defensor invisível anulam
  const attackerBlindsight =
    input.attackerHasBlindsight !== undefined
      ? input.attackerHasBlindsight
      : hasBlindsightOnTarget(state, attacker, defender);
  if (hasCondition(attacker, "blinded") || attackerBlindsight) {
    return { intercepted: false, destroyed: false };
  }
  if (hasActiveTrueSeeing(state, attacker, defender)) {
    return { intercepted: false, destroyed: false };
  }
  if (hasEffectiveInvisibility(state, defender)) {
    return { intercepted: false, destroyed: false };
  }

  const remaining = eff.mirrorImagesRemaining!;
  const totalTargets = remaining + 1;
  const pick = rollDie(rng, totalTargets);
  if (pick === 1) {
    // Escolheu o conjurador real
    return { intercepted: false, destroyed: false };
  }

  const imageAc = computeMirrorImageAc(defender);
  const destroyed = Boolean(input.autoHit || (input.attackTotal !== undefined && input.attackTotal >= imageAc));
  if (destroyed) {
    eff.mirrorImagesRemaining = remaining - 1;
    eff.description = `${eff.mirrorImagesRemaining} imagem(ns) ilusória(s) (CA ${imageAc}).`;
    if (eff.mirrorImagesRemaining <= 0) {
      defender.activeEffects = (defender.activeEffects ?? []).filter((e) => e.id !== eff.id);
    }
    logFn({
      type: "miss",
      actorId: attacker.id,
      targetId: defender.id,
      tag: "mirror-image-destroyed",
      dice: [{ sides: totalTargets, value: pick }],
      dc: imageAc,
      total: input.attackTotal ?? imageAc,
      message: `Imagem Espelhada: ${attacker.name} atinge e destrói uma imagem de ${defender.name} (CA ${imageAc}; ${Math.max(0, remaining - 1)} restante(s)).`,
    });
  } else {
    logFn({
      type: "miss",
      actorId: attacker.id,
      targetId: defender.id,
      tag: "mirror-image-missed",
      dice: [{ sides: totalTargets, value: pick }],
      dc: imageAc,
      total: input.attackTotal ?? 0,
      message: `Imagem Espelhada: ${attacker.name} mira uma imagem ilusória de ${defender.name} e erra (CA ${imageAc}; ${remaining} restante(s)).`,
    });
  }
  return { intercepted: true, destroyed };
}

/**
 * Enfileira a resistência repetida de início de turno (ex.: Imobilizar Monstro — ação completa)
 * quando o alvo paralisado é um jogador humano com rolagens interativas ativas, sem consumir RNG,
 * sem antecipar tick de duração nem encerrar o turno antes do clique ou timeout.
 */
export function tryEnqueueP2RepeatedSaveAtTurnStart(input: {
  state: CombatState;
  actor: Combatant;
  nowMs?: number;
  magicCircleEvilBonusFn?: (state: CombatState, target: Combatant, caster: Combatant) => number;
}): { queued: boolean } {
  const { state, actor, nowMs, magicCircleEvilBonusFn } = input;
  if (!shouldPromptP2InteractiveSave(state, actor)) {
    return { queued: false };
  }
  if (!canAttemptHoldRepeatedSave(actor)) {
    return { queued: false };
  }
  const turnKey = `${state.round}:${state.turnIndex}:${actor.id}`;
  const repeatedEffects = (actor.activeEffects ?? []).filter(
    (e) =>
      Boolean(e.repeatedSave) &&
      e.repeatedSave!.timing === "on-turn-full-round" &&
      e.repeatedSave!.lastAttemptedTurnKey !== turnKey &&
      !visionMagicSuppressedAt(state, actor),
  );
  if (repeatedEffects.length === 0) {
    return { queued: false };
  }

  const eff = repeatedEffects[0]!;
  const spec = buildRepeatedSaveCheckSpec(eff);
  if (!spec || spec.kind !== "save") {
    return { queued: false };
  }
  const ir = state.interactiveRolls!;
  const stableId = `roll:p2-hold-repeat:${actor.id}:${eff.id}:r${state.round}:t${state.turnIndex}`;
  const existing = findRollRequest(ir, stableId);
  if (existing) {
    if (existing.isPending) {
      ir.resumeAfterPending = { kind: "skip-inactive" };
      return { queued: true };
    }
    return { queued: false };
  }

  const caster = eff.sourceActorId
    ? state.combatants.find((c) => c.id === eff.sourceActorId)
    : undefined;
  const effLabel = eff.label ?? eff.effectSpecId;
  const saveCtx: SaveContext = {
    source: "spell",
    school: spec.school,
    descriptor: spec.descriptor,
    sourceLabel: spec.sourceLabel,
    ...(caster && magicCircleEvilBonusFn
      ? { magicCircleEvilBonus: magicCircleEvilBonusFn(state, actor, caster) }
      : {}),
  };
  const bd = effectiveSaveBreakdown(actor, spec.saveType, saveCtx);
  const label = SAVE_LABEL[spec.saveType];
  enqueuePendingRoll(ir, {
    id: stableId,
    kind: "save",
    subkind: spec.saveType,
    actor,
    dieSides: 20,
    bonus: bd.total,
    modifiers: bd.modifiers,
    dc: spec.dc,
    saveType: spec.saveType,
    ...(eff.sourceActorId ? { sourceActorId: eff.sourceActorId } : {}),
    ...(caster ? { sourceActorName: caster.name } : {}),
    sourceRef: eff.effectSpecId === "spell:hold-animal" ? "hold-animal" : "hold-monster",
    title: `${label} — Tentar quebrar ${effLabel}!`,
    narrative: `${actor.name} gasta ação de rodada completa para tentar novo TR de ${label} contra ${effLabel}.`,
    tooltip: `Teste de ${label} repetido (SRD 3.5): ação completa no turno do alvo; 20 natural passa e 1 natural falha automaticamente.`,
    nowMs,
    blocksTurnProgression: true,
    continuation: {
      kind: "p2-hold-repeated-save",
      actorId: actor.id,
      effectId: eff.id,
      effectLabel: effLabel,
      ...(eff.sourceActorId ? { sourceActorId: eff.sourceActorId } : {}),
      saveType: spec.saveType,
      dc: spec.dc,
      ...(spec.descriptor ? { descriptor: spec.descriptor } : {}),
      ...(spec.school ? { school: spec.school } : {}),
      turnKey,
      round: state.round,
      turnIndex: state.turnIndex,
      rulesVersion: rulesVersionOf(state),
    },
  });
  ir.resumeAfterPending = { kind: "skip-inactive" };
  return { queued: true };
}

/**
 * Executa a resistência repetida modular de início de turno (ex.: Imobilizar Monstro —
 * ação completa de Vontade toda rodada no turno do alvo; sem pre-roll falso).
 * Retorna `{ attempted: boolean; broken: boolean; consumedTurn: boolean }`.
 */
export function resolveP2RepeatedSavesAtTurnStart(input: {
  state: CombatState;
  actor: Combatant;
  rng: Rng;
  hooks: Pick<P2ResolutionHooks, "logFn" | "onEffectsRemovedFn">;
}): { attempted: boolean; broken: boolean; consumedTurn: boolean } {
  const { state, actor, rng, hooks } = input;
  if (!canAttemptHoldRepeatedSave(actor)) {
    return { attempted: false, broken: false, consumedTurn: false };
  }
  const turnKey = `${state.round}:${state.turnIndex}:${actor.id}`;
  const repeatedEffects = (actor.activeEffects ?? []).filter(
    (e) =>
      Boolean(e.repeatedSave) &&
      e.repeatedSave!.timing === "on-turn-full-round" &&
      e.repeatedSave!.lastAttemptedTurnKey !== turnKey &&
      !visionMagicSuppressedAt(state, actor),
  );
  if (repeatedEffects.length === 0) {
    return { attempted: false, broken: false, consumedTurn: false };
  }

  // SRD 3.5 Hold Monster: tentar se libertar é uma ação de rodada completa (no máx. 1 tentativa por turno)
  const eff = repeatedEffects[0]!;
  const spec = buildRepeatedSaveCheckSpec(eff);
  if (!spec || spec.kind !== "save") {
    return { attempted: false, broken: false, consumedTurn: false };
  }
  eff.repeatedSave!.lastAttemptedTurnKey = turnKey;
  actor.usedFullRound = true;
  actor.usedStandard = true;
  actor.usedMove = true;

  const breakdown = effectiveSaveBreakdownDetailed(actor, spec.saveType, {
    source: "spell",
    school: spec.school,
    descriptor: spec.descriptor,
    sourceLabel: spec.sourceLabel,
  });
  const d20 = rollD20(rng);
  const total = d20 + breakdown.total;
  const natural: 1 | 20 | undefined = d20 === 20 ? 20 : d20 === 1 ? 1 : undefined;
  const success = d20 !== 1 && (d20 === 20 || total >= spec.dc);
  const check: CheckOutcome = {
    kind: "save",
    saveType: spec.saveType,
    actorId: actor.id,
    targetId: actor.id,
    sourceLabel: spec.sourceLabel,
    dice: [{ sides: 20, value: d20 }],
    bonus: breakdown.total,
    modifiers: breakdown.modifiers,
    total,
    dc: spec.dc,
    ...(natural ? { natural } : {}),
    status: success ? "success" : "fail",
    appliedSummary: success
      ? `Liberta-se de ${eff.label ?? eff.effectSpecId} (ação completa consumida)`
      : `Permanece sob ${eff.label ?? eff.effectSpecId}`,
    rulesVersion: rulesVersionOf(state),
  };

  hooks.logFn({
    type: "save",
    actorId: actor.id,
    targetId: actor.id,
    saveType: spec.saveType,
    dice: [{ sides: 20, value: d20 }],
    bonus: breakdown.total,
    dc: spec.dc,
    total,
    modifiers: breakdown.modifiers,
    ...(natural ? { natural } : {}),
    check,
    message: `${actor.name} tenta novo TR de ${SAVE_LABEL[spec.saveType]} contra ${eff.label ?? eff.effectSpecId}: d20(${d20}) + ${breakdown.total} = ${total} vs CD ${spec.dc} → ${success ? "sucesso (liberta-se, ação completa gasta)" : "falha (continua paralisado)"}.`,
  });

  if (success) {
    actor.activeEffects = (actor.activeEffects ?? []).filter((e) => e.id !== eff.id);
    const retained = new Set(actor.activeEffects.flatMap((e) => e.conditions));
    for (const cond of eff.conditions) {
      if (!retained.has(cond)) removeCondition(actor, cond);
    }
    syncLegacyCombatantBuffFields(actor);
    hooks.onEffectsRemovedFn(state, actor, [eff], rng);
    hooks.logFn({
      type: "condition-end",
      actorId: actor.id,
      targetId: actor.id,
      message: `${actor.name} quebra ${eff.label ?? eff.effectSpecId} no teste repetido.`,
    });
    return { attempted: true, broken: true, consumedTurn: true };
  }

  return { attempted: true, broken: false, consumedTurn: true };
}

/**
 * Executa o novo teste de Vontade (+2) de Dominar Pessoa quando a criatura é forçada
 * a agir contra a própria natureza (ex.: atacar seus aliados originais).
 * Retorna `true` se a criatura PASSOU e quebrou a dominação!
 */
export function resolveP2DominateAgainstNatureSave(input: {
  state: CombatState;
  target: Combatant;
  effect: ActiveEffect;
  rng: Rng;
  hooks: Pick<P2ResolutionHooks, "logFn" | "onEffectsRemovedFn" | "nowMs" | "magicCircleEvilBonusFn">;
}): boolean {
  const { state, target, effect, rng, hooks } = input;
  const dc = effect.dc ?? 15;
  const caster = effect.sourceActorId
    ? state.combatants.find((c) => c.id === effect.sourceActorId)
    : undefined;
  if (shouldPromptP2InteractiveSave(state, target)) {
    const saveCtx: SaveContext = {
      source: "spell",
      school: "enchantment",
      descriptor: "mind-affecting",
      sourceLabel: "Dominar Pessoa (contra a natureza +2)",
      extraBonus: { label: "contra a natureza", value: 2 },
      ...(caster && hooks.magicCircleEvilBonusFn
        ? { magicCircleEvilBonus: hooks.magicCircleEvilBonusFn(state, target, caster) }
        : {}),
    };
    const bd = effectiveSaveBreakdown(target, "will", saveCtx);
    enqueuePendingRoll(state.interactiveRolls!, {
      kind: "save",
      subkind: "will",
      actor: target,
      dieSides: 20,
      bonus: bd.total,
      modifiers: bd.modifiers,
      dc,
      saveType: "will",
      ...(effect.sourceActorId ? { sourceActorId: effect.sourceActorId } : {}),
      ...(caster ? { sourceActorName: caster.name } : {}),
      sourceRef: "dominate-person",
      title: "Vontade (+2) — Resistir a ordem contra a natureza!",
      narrative: `${target.name} recebe novo TR de Vontade (+2) contra Dominar Pessoa.`,
      tooltip: "SRD 3.5 Dominar Pessoa: ordem contrária à natureza concede novo TR de Vontade com bônus +2.",
      nowMs: hooks.nowMs,
      blocksTurnProgression: true,
      continuation: {
        kind: "p2-dominate-against-nature-save",
        casterId: effect.sourceActorId ?? target.id,
        targetId: target.id,
        effectId: effect.id,
        dc,
        rulesVersion: rulesVersionOf(state),
      },
    });
    return false;
  }
  const breakdown = effectiveSaveBreakdownDetailed(target, "will", {
    source: "spell",
    school: "enchantment",
    descriptor: "mind-affecting",
    sourceLabel: "Dominar Pessoa (contra a natureza)",
  });
  const bonus = breakdown.total + 2;
  const modifiers = [...breakdown.modifiers, { label: "contra a natureza", value: 2 }];
  const d20 = rollD20(rng);
  const total = d20 + bonus;
  const natural: 1 | 20 | undefined = d20 === 20 ? 20 : d20 === 1 ? 1 : undefined;
  const success = d20 !== 1 && (d20 === 20 || total >= dc);
  const check: CheckOutcome = {
    kind: "save",
    saveType: "will",
    actorId: target.id,
    targetId: target.id,
    sourceLabel: "Dominar Pessoa (contra a natureza +2)",
    dice: [{ sides: 20, value: d20 }],
    bonus,
    modifiers,
    total,
    dc,
    ...(natural ? { natural } : {}),
    status: success ? "success" : "fail",
    appliedSummary: success ? "Quebra Dominar Pessoa" : "Permanece dominado",
    rulesVersion: rulesVersionOf(state),
  };

  hooks.logFn({
    type: "save",
    actorId: target.id,
    targetId: target.id,
    saveType: "will",
    dice: [{ sides: 20, value: d20 }],
    bonus,
    dc,
    total,
    modifiers,
    ...(natural ? { natural } : {}),
    check,
    message: `${target.name} resiste à ordem contrária à sua natureza (Vontade +2): d20(${d20}) + ${bonus} = ${total} vs CD ${dc} → ${success ? "sucesso (dominação quebrada!)" : "falha (obedece à ordem)"}.`,
  });

  if (success) {
    target.activeEffects = (target.activeEffects ?? []).filter((e) => e.id !== effect.id);
    syncLegacyCombatantBuffFields(target);
    hooks.onEffectsRemovedFn(state, target, [effect], rng);
    hooks.logFn({
      type: "condition-end",
      actorId: target.id,
      targetId: target.id,
      message: `${target.name} se liberta de Dominar Pessoa.`,
    });
    return true;
  }
  return false;
}

/**
 * Ação de movimento `dominate-command`: redireciona a diretiva de um humanoide NPC dominado.
 * - Exige autorização estrita (`controllerActorId === actor.id`) — zero permissão cruzada.
 * - Bloqueada sobre PC real (`requiresGmArbitration` / `ownerId` / `kind === "pc"`).
 * - Bloqueada quando suprimida por Proteção contra o Mal ou Campo Antimagia.
 * - Bloqueia ordens autodestrutivas; `"fight-for-caster"` contra aliados dispara novo TR Vontade +2.
 */
export function resolveP2DominateCommand(input: {
  state: CombatState;
  actor: Combatant;
  target: Combatant;
  directive: "stand-still" | "fight-for-caster" | "retreat";
  rng: Rng;
  hooks: Pick<P2ResolutionHooks, "logFn" | "onEffectsRemovedFn" | "nowMs" | "magicCircleEvilBonusFn">;
}): void {
  const { state, actor, target, directive, rng, hooks } = input;
  const rawDom = (target.activeEffects ?? []).find(
    (e) => e.effectSpecId === "spell:dominate-person" && e.mentalInfluence?.kind === "dominate",
  );
  if (!rawDom || !rawDom.mentalInfluence) {
    throw new Error("O alvo não está sob Dominar Pessoa.");
  }
  if (rawDom.mentalInfluence.controllerActorId !== actor.id) {
    throw new Error("Apenas o conjurador de Dominar Pessoa pode redirecionar o comando.");
  }
  if (rawDom.mentalInfluence.requiresGmArbitration || Boolean(target.ownerId) || target.kind === "pc") {
    throw new Error("Comandos de dominação sobre PC real exigem arbitragem explícita do Mestre.");
  }
  if (visionMagicSuppressedAt(state, target) || visionMagicSuppressedAt(state, actor)) {
    throw new Error("Campo Antimagia suprime o vínculo telepático de Dominar Pessoa.");
  }
  if (hasProtectionFromEvilMentalSuppression(state, target)) {
    throw new Error("Proteção contra o Mal suprime o controle telepático sobre o alvo.");
  }
  if (!["stand-still", "fight-for-caster", "retreat"].includes(directive)) {
    throw new Error("Diretiva de dominação não suportada ou autodestrutiva.");
  }

  rawDom.mentalInfluence.directive = directive;
  hooks.logFn({
    type: "info",
    actorId: actor.id,
    targetId: target.id,
    tag: "dominate-command",
    message: `${actor.name} redireciona Dominar Pessoa em ${target.name} (ação de movimento): diretiva "${directive === "stand-still" ? "Ficar parado" : directive === "retreat" ? "Recuar" : "Lutar pelo conjurador"}".`,
  });

  // Ordem contra a natureza (atacar próprios aliados) concede novo teste de Vontade +2
  if (directive === "fight-for-caster" && target.team !== actor.team) {
    resolveP2DominateAgainstNatureSave({ state, target, effect: rawDom, rng, hooks });
  }
}

/**
 * SRD 3.5 Charm Person: qualquer ameaça ou ataque do conjurador ou de seus aliados
 * contra a criatura enfeitiçada quebra imediatamente a magia.
 */
export function breakCharmOnHostileAct(
  state: CombatState,
  aggressor: Combatant,
  target: Combatant,
  logFn: (event: Omit<CombatEvent, "seq">) => void,
): boolean {
  const toBreak = (target.activeEffects ?? []).filter(
    (e) =>
      (e.effectSpecId === "spell:charm-person" || e.effectSpecId === "spell:charm-animal") &&
      e.mentalInfluence?.kind === "charm" &&
      e.mentalInfluence.brokenOnThreat !== false &&
      e.mentalInfluence.controllerTeam === aggressor.team,
  );
  if (toBreak.length === 0) return false;
  const removedIds = new Set(toBreak.map((e) => e.id));
  target.activeEffects = (target.activeEffects ?? []).filter((e) => !removedIds.has(e.id));
  syncLegacyCombatantBuffFields(target);
  logFn({
    type: "condition-end",
    actorId: aggressor.id,
    targetId: target.id,
    tag: "charm-broken",
    message: `Ação hostil de ${aggressor.name} quebra imediatamente ${toBreak.some(e=>e.effectSpecId==="spell:charm-animal")?"Enfeitiçar Animal":"Enfeitiçar Pessoa"} em ${target.name}.`,
  });
  return true;
}

/**
 * SRD 3.5 Charm Person: teste oposto de Carisma para convencer criatura enfeitiçada a fazer algo
 * fora do habitual (ordens suicidas/obviamente nocivas sempre rejeitadas; sem tentativas repetidas).
 */
export function resolveCharmOpposedCharismaCheck(input: {
  state: CombatState;
  caster: Combatant;
  target: Combatant;
  rng: Rng;
  selfDestructive?: boolean;
}): { allowed: boolean; persuaded: boolean; reasonPt?: string; check?: CheckOutcome } {
  const { state, caster, target, rng } = input;
  if (input.selfDestructive) {
    return {
      allowed: false,
      persuaded: false,
      reasonPt: "SRD 3.5: criatura enfeitiçada jamais obedece a ordens suicidas ou obviamente nocivas.",
    };
  }
  const active = getActiveMentalInfluenceEffect(state, target);
  if (!active || active.mentalInfluence?.kind !== "charm" || active.mentalInfluence.controllerActorId !== caster.id) {
    return {
      allowed: false,
      persuaded: false,
      reasonPt: "O alvo não está sob Enfeitiçar Pessoa ativo deste conjurador.",
    };
  }
  const casterCha = abilityModifier(effectiveAbilityScore(caster, "cha"));
  const targetCha = abilityModifier(effectiveAbilityScore(target, "cha"));
  const opposed = resolveOpposedCheck(rng, "trip", casterCha, targetCha);
  const persuaded = opposed.winner === "actor";
  const check: CheckOutcome = {
    kind: "opposed",
    actorId: caster.id,
    targetId: target.id,
    sourceLabel: "Enfeitiçar Pessoa — Teste Oposto de Carisma",
    dice: [{ sides: 20, value: opposed.actorRoll }],
    bonus: casterCha,
    total: opposed.actorTotal,
    opposed,
    status: persuaded ? "success" : "fail",
    appliedSummary: persuaded ? "Alvo convencido pelo conjurador" : "Alvo recusa o pedido (sem nova tentativa)",
    rulesVersion: rulesVersionOf(state),
  };
  return { allowed: true, persuaded, check };
}

/**
 * SRD 3.5 Obscuring Mist: Bola de Fogo, Coluna de Chamas ou Mãos Flamejantes queimam
 * a névoa nas células atingidas pela área de fogo. (Fog Cloud e Solid Fog NÃO queimam!)
 */
export function burnObscuringMistCells(
  state: CombatState,
  burnedCells: ReadonlySet<string>,
  spellName: string,
  logFn: (event: Omit<CombatEvent, "seq">) => void,
): number {
  if (!state.zones?.length || burnedCells.size === 0) return 0;
  let removedCount = 0;
  const nextZones: CombatZone[] = [];
  for (const zone of state.zones) {
    if (zone.kind !== "obscuring-mist" || zone.expiresRound < state.round) {
      nextZones.push(zone);
      continue;
    }
    const surviving = zone.cells.filter((c) => !burnedCells.has(c));
    const burned = zone.cells.length - surviving.length;
    if (burned > 0) {
      removedCount += burned;
      if (surviving.length > 0) {
        nextZones.push({ ...zone, cells: surviving });
      }
      logFn({
        type: "info",
        tag: "obscuring-mist-burned",
        message: `${spellName} queima ${burned} casa(s) de Névoa Obscurecente${surviving.length === 0 ? " (nuvem totalmente dispersa)" : ""}.`,
      });
    } else {
      nextZones.push(zone);
    }
  }
  state.zones = nextZones;
  return removedCount;
}

/**
 * Permite que Dissipar Magia / Dissipar Magia Maior em área dissipem zonas mágicas ativas
 * (Névoa Obscurecente, Fog Cloud, Névoa Sólida, Sleet Storm, Silêncio) sobrepostas à área.
 */
export function dispelP2ZonesInArea(input: {
  state: CombatState;
  actor: Combatant;
  areaCells: ReadonlySet<string>;
  cl: number;
  maxClBonus: number;
  rng: Rng;
  logFn: (event: Omit<CombatEvent, "seq">) => void;
}): number {
  const { state, actor, areaCells, cl, maxClBonus, rng, logFn } = input;
  if (!state.zones?.length || areaCells.size === 0) return 0;
  const bonus = Math.min(maxClBonus, cl);
  let dispelledCount = 0;
  const remainingZones: CombatZone[] = [];
  for (const zone of state.zones) {
    if (zone.expiresRound < state.round || zone.dispellable === false || !zone.spellId) {
      remainingZones.push(zone);
      continue;
    }
    const cells = getEffectiveZoneCells(state, zone);
    const overlaps = cells.some((c) => areaCells.has(c));
    if (!overlaps) {
      remainingZones.push(zone);
      continue;
    }
    const autoSuccess = zone.sourceActorId === actor.id;
    const dc = 11 + Math.max(1, zone.casterLevel ?? 1);
    const roll = autoSuccess ? 20 : rollD20(rng);
    const total = autoSuccess ? dc : roll + bonus;
    const ok = autoSuccess || total >= dc;
    logFn({
      type: "dispel",
      actorId: actor.id,
      ...(autoSuccess ? {} : { dice: [{ sides: 20, value: roll }], bonus, dc, total }),
      message: ok
        ? `${actor.name} dissipa zona ${zone.label ?? zone.spellId}${autoSuccess ? " (própria magia)" : ` (${total} vs CD ${dc})`}.`
        : `${actor.name} falha ao dissipar zona ${zone.label ?? zone.spellId} (${total} vs CD ${dc}).`,
    });
    if (ok) {
      dispelledCount += 1;
    } else {
      remainingZones.push(zone);
    }
  }
  state.zones = remainingZones;
  return dispelledCount;
}

/**
 * SRD 3.5 Sleet Storm: atravessar área gelada exige teste de Equilíbrio CD 10.
 * - Sucesso (≥ 10): move normalmente (à metade do deslocamento, já contabilizado pelo custo de terreno difícil).
 * - Falha por 1–4 (6..9): não consegue se mover nesta rodada (movimento interrompido).
 * - Falha por 5 ou mais (≤ 5): cai `prone` e movimento interrompido.
 * Movimentação Livre ignora a penalidade de solo gelado.
 */
export function checkSleetStormBalanceForPath(input: {
  state: CombatState;
  actor: Combatant;
  path: readonly Position[];
  rng: Rng;
  logFn: (event: Omit<CombatEvent, "seq">) => void;
}): { passed: boolean; fellProne: boolean } {
  const { state, actor, path, rng, logFn } = input;
  if (hasFreedomOfMovement(actor)) return { passed: true, fellProne: false };
  const elev = combatantElevationFeet(state.map, actor);
  const touchesSleet = path.some((pos) => isCellInSleetStorm(state, pos, actor.size, elev));
  if (!touchesSleet) return { passed: true, fellProne: false };

  const dc = 10;
  const bonus = sleetStormBalanceModifier(actor);
  const d20 = rollD20(rng);
  const total = d20 + bonus;
  const passed = total >= dc;
  const fellProne = !passed && total <= dc - 5;
  if (fellProne) {
    addCondition(actor, "prone");
  }
  const check: CheckOutcome = {
    kind: "skill",
    actorId: actor.id,
    sourceLabel: "Equilíbrio (Sleet Storm)",
    dice: [{ sides: 20, value: d20 }],
    bonus,
    modifiers: [{ label: "Equilíbrio", value: bonus }],
    total,
    dc,
    status: passed ? "success" : "fail",
    appliedSummary: passed
      ? "Mantém o equilíbrio no gelo (metade da velocidade)"
      : fellProne
        ? "Falha por 5+ — escorrega e cai no gelo"
        : "Não consegue avançar no gelo nesta rodada",
    rulesVersion: rulesVersionOf(state),
  };
  logFn({
    type: "check",
    actorId: actor.id,
    tag: fellProne ? "sleet-storm-prone" : passed ? "sleet-storm-balance-ok" : "sleet-storm-halted",
    dice: [{ sides: 20, value: d20 }],
    bonus,
    dc,
    total,
    check,
    message: passed
      ? `${actor.name} mantém o equilíbrio em Sleet Storm (Equilíbrio ${total} vs CD ${dc}).`
      : fellProne
        ? `${actor.name} escorrega em Sleet Storm (Equilíbrio ${total} vs CD ${dc}, falha por 5+) e cai!`
        : `${actor.name} falha em Equilíbrio (${total} vs CD ${dc}) e não consegue se mover em Sleet Storm nesta rodada.`,
  });
  return { passed, fellProne };
}

/**
 * Rola a redução de dano de queda ao cair em Névoa Sólida (1d6 por 3 m de névoa atravessados).
 */
export function rollSolidFogFallReduction(rng: Rng, reductionDice: number): number {
  if (reductionDice <= 0) return 0;
  return rollDice(rng, `${reductionDice}d6`).total;
}
