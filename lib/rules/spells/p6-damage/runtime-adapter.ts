import { getMonster, isArenaMonsterId } from "@/lib/data/srd/monsters";
import { abilityModifier, SIZE_ATTACK_MOD } from "../../character";
import { effectiveBab } from "../../base-attack";
import {
  applyReflexDamageWithEvasion,
  effectiveSaveBreakdown,
  immunityReasonForSave,
  type SaveContext,
} from "../../checks";
import {
  addCondition,
  applyActiveEffect,
  heal,
  isImmuneToStun,
  removeCondition,
} from "../../conditions";
import { rollD20, rollDice, type Rng } from "../../dice";
import { hasAntimagicSuppressionAt } from "../../flight";
import {
  enqueuePendingRoll,
  shouldPromptInteractiveRollForCombatant,
} from "../../interactive-rolls/core";
import { magicCircleEvilBonus } from "../../combat/monster-specials";
import { damageText } from "../../combat/log-text";
import {
  combatCoverBonus,
  combatDistanceFeet,
  combatantElevationFeet,
  elevationAt,
  hasCombatantLineOfEffect,
  hasCombatantLineOfSight,
} from "../../terrain";
import type {
  AttackProfile,
  CombatAction,
  CombatEvent,
  CombatRuleVersion,
  CombatState,
  Combatant,
  Condition,
  DamageType,
  DieRoll,
  Position,
  SaveType,
} from "../../types";
import { effectiveSpellRangeFeet, type SpellDef } from "../catalog";
import { hasDeathWardProtection } from "../p1a-rules";
import { validateMultiTargetPairwiseSpread } from "../p1b-rules";
import { blinkAreaDamageMultiplier, isSonicDamageBlockedBySilence } from "../p2-rules";
import {
  computeFreezingSphereDiceCount,
  computeShoutDiceCount,
  computeShoutGreaterDiceCount,
  computeSunburstUndeadDiceCount,
} from "./area-spells";
import { computeSearingLightDiceSpec } from "./direct-rays";
import {
  collectBurstOrSpreadTargetsIncludingAlliesAndSelf,
  collectConeTargetsIncludingAllies,
  doesLinePenetrateSilenceZone,
  isCombatantDeadOrDestroyed,
  isConstructUnit,
  isLivingUnit,
  isOozeOrUltravioletUnit,
  isPlantUnit,
  isUndeadUnit,
  isWaterElementalUnit,
  previewDispelledDarknessInBurst,
} from "./shared";
import { computeBlightDiceCount, computeHarmAmount, computeHorridWiltingDiceCount, harmLivingDamageCeiling } from "./touch-necromancy";
import { P6_DAMAGE_RUNTIME_SPELL_IDS, type P6DamageRuntimeSpellId } from "./types";

export { P6_DAMAGE_RUNTIME_SPELL_IDS, type P6DamageRuntimeSpellId };

const P6_DAMAGE_RUNTIME_SET = new Set<string>(P6_DAMAGE_RUNTIME_SPELL_IDS);

export const P6_DAMAGE_RUNTIME_ALIASES: Readonly<Record<string, P6DamageRuntimeSpellId>> = {
  "raio-polar": "polar-ray",
  "luz-abrasadora": "searing-light",
  grito: "shout",
  "greater-shout": "shout-greater",
  "grito-maior": "shout-greater",
  "explosao-solar": "sunburst",
  "bola-de-fogo-controlavel": "delayed-blast-fireball",
  "murchar-horrendo": "horrid-wilting",
  "doenca-plena": "harm",
  "infligir-ferimentos-minimos": "inflict-minor-wounds",
  "esfera-congelante": "freezing-sphere",
  praga: "blight",
};

/** Explosões P6-DANO que aceitam ponto no mapa (`destination`) além de alvo direto. */
export const P6_DAMAGE_POINT_CAST_SPELL_IDS: ReadonlySet<string> = new Set([
  "delayed-blast-fireball",
  "freezing-sphere",
  "sunburst",
]);

/** Magias de área P6-DANO que atingem aliados (e o conjurador em explosões), jamais oferecendo exclusão de aliados. */
export const P6_DAMAGE_FRIENDLY_FIRE_AREA_SPELL_IDS: ReadonlySet<string> = new Set([
  "shout",
  "shout-greater",
  "sunburst",
  "delayed-blast-fireball",
  "freezing-sphere",
]);

export function isP6DamageRuntimeSpellId(spellId: string): spellId is P6DamageRuntimeSpellId {
  return P6_DAMAGE_RUNTIME_SET.has(spellId);
}

/** Condições limpas por `harm` ao curar um morto-vivo (espelho SRD 3.5 de `heal`). */
export const HARM_UNDEAD_CLEARED_CONDITIONS: readonly Condition[] = [
  "fatigued",
  "shaken",
  "frightened",
  "panicked",
  "dazed",
  "stunned",
  "paralyzed",
  "blinded",
  "deafened",
  "diseased",
  "exhausted",
  "confused",
] as const;

export function isCrystallineCombatant(
  target: Pick<Combatant, "creatureType" | "name" | "id" | "feats">,
): boolean {
  const hay = `${target.creatureType ?? ""} ${target.name} ${target.id} ${(target.feats ?? []).join(" ")}`.toLowerCase();
  return /\b(?:crystal|crystalline|cristal|cristalin\w*|crysmal)\b/.test(hay);
}

export function isSunlightVulnerableUndeadCombatant(
  target: Pick<Combatant, "undead" | "creatureType" | "name" | "id" | "feats">,
): boolean {
  if (!isUndeadUnit(target)) return false;
  const hay = `${target.creatureType ?? ""} ${target.name} ${target.id} ${(target.feats ?? []).join(" ")}`.toLowerCase();
  return /\b(?:vampir\w*|wraith|spectre|specter|shadow|bodak|sunlight-vulnerable|bright-light-vulnerable|sunlight-powerlessness)\b/.test(
    hay,
  );
}

/** Searing Light alone: canonical monster origin outranks display labels.
 * Preserve legacy untyped snapshots' existing resolver; their source cannot
 * be reconstructed. SRD template special qualities are independent of rename.
 * Vampire spawn's explicit sunlight weakness is a template-specific legacy
 * rule; shadow has no such quality. Do not change Sunburst in this patch. */
export function isSearingLightVulnerableUndeadCombatant(target: Combatant): boolean {
  if (!isUndeadUnit(target)) return false;
  const id=target.templateId;
  if (!id||!isArenaMonsterId(id)) return isSunlightVulnerableUndeadCombatant(target);
  const template=getMonster(id);
  return id==="vampire-spawn"||/\b(?:vulnerability to sunlight|sunlight powerlessness|daylight powerlessness|vulnerability to bright light)\b/i.test(template.specialQualitiesText??"");
}

export function isSunlightHarmedCombatant(
  target: Pick<Combatant, "undead" | "creatureType" | "name" | "id" | "feats">,
): boolean {
  if (isSunlightVulnerableUndeadCombatant(target)) return true;
  if (isOozeOrUltravioletUnit(target)) return true;
  const hay = `${target.creatureType ?? ""} ${target.name} ${target.id} ${(target.feats ?? []).join(" ")}`.toLowerCase();
  return /\b(?:fungus|fungi|fungo|mold|bolor|slime|limo|sunlight-harmed|light-blindness)\b/.test(hay);
}

function diceFromRolls(sides: number, rolls: number[]): DieRoll[] {
  return rolls.map((value) => ({ sides, value }));
}

function sumDice(dice: readonly DieRoll[]): number {
  return dice.reduce((acc, d) => acc + d.value, 0);
}

function rollNdS(rng: Rng, count: number, sides: number): { dice: DieRoll[]; total: number } {
  const dice: DieRoll[] = [];
  let total = 0;
  for (let i = 0; i < Math.max(1, count); i += 1) {
    const r = rollDice(rng, `1d${sides}`);
    dice.push(...diceFromRolls(sides, r.rolls));
    total += r.total;
  }
  return { dice, total };
}

/**
 * Valida elegibilidade de alvo único para magias P6-DANO no menu legal e no executor,
 * impedindo gasto indevido de slot em alvos inválidos (ex.: `blight` em não-planta, `harm` em aliado vivo).
 */
export function p6DamageSingleTargetEligibilityError(
  actor: Combatant,
  target: Combatant,
  spell: SpellDef,
  opts: { menuOnly?: boolean } = {},
): string | null {
  if (isCombatantDeadOrDestroyed(target)) {
    return `${target.name} está morto/destruído e não pode ser alvo de ${spell.name}.`;
  }
  if (isUndeadUnit(target) && isConstructUnit(target)) {
    return `${target.name} possui classificação contraditória (morto-vivo e construto); ação rejeitada.`;
  }

  switch (spell.id) {
    case "blight":
      if (!isPlantUnit(target)) {
        return `${spell.name} afeta apenas criaturas do tipo Planta.`;
      }
      return null;

    case "horrid-wilting":
      if (!isLivingUnit(target)) {
        return `${spell.name} afeta apenas criaturas vivas (mortos-vivos e construtos são imunes).`;
      }
      return null;

    case "harm":
    case "inflict-minor-wounds":
      if (target.team === actor.team && isLivingUnit(target)) {
        return `${spell.name} canaliza energia negativa e não cura aliados vivos.`;
      }
      if (opts.menuOnly) {
        if (isConstructUnit(target)) {
          return `${target.name} é um construto e é imune a energia negativa.`;
        }
        if (target.team !== actor.team && isUndeadUnit(target)) {
          return `${spell.name} curaria um morto-vivo inimigo.`;
        }
      }
      return null;

    default:
      return null;
  }
}

/**
 * Valida a lista explícita de alvos de `horrid-wilting` (Murchar Horrendo):
 * - Alcance Longo (`400 + 40 × NC`), sem limite de contagem, distância par-a-par `<= 60 pés` (18 m).
 * - Criaturas vivas apenas (mortos-vivos e construtos são rejeitados antes de gastar slot).
 * - Conjurador escolhe os alvos (pode poupar aliados).
 */
export function resolveAndValidateHorridWiltingTargets(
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
      if (!isLivingUnit(unit)) continue;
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
    return { ok: false, error: `Selecione ao menos um alvo vivo para ${spell.name}.` };
  }

  const unique = new Set(rawIds);
  if (unique.size !== rawIds.length) {
    return { ok: false, error: `${spell.name} não permite selecionar o mesmo alvo duas vezes.` };
  }

  const resolved: Combatant[] = [];
  for (const id of rawIds) {
    const target = state.combatants.find((c) => c.id === id);
    if (!target) {
      return { ok: false, error: "Alvo inválido na seleção múltipla." };
    }
    const eligErr = p6DamageSingleTargetEligibilityError(actor, target, spell);
    if (eligErr) return { ok: false, error: eligErr };
    if (combatDistanceFeet(state, actor, target) > rangeFeet) {
      return { ok: false, error: `${target.name} está fora do alcance Longo de ${spell.name}.` };
    }
    if (
      !hasCombatantLineOfSight(state, actor, target) ||
      !hasCombatantLineOfEffect(state, actor, target)
    ) {
      return { ok: false, error: `Sem linha de visão/efeito até ${target.name}.` };
    }
    resolved.push(target);
  }

  const spreadErr = validateMultiTargetPairwiseSpread(state, resolved, 60);
  if (spreadErr) return { ok: false, error: spreadErr };

  return { ok: true, targets: resolved };
}

/**
 * Coleta vítimas em área 3D para as 5 magias de área P6-DANO (`shout`, `shout-greater`,
 * `sunburst`, `delayed-blast-fireball`, `freezing-sphere`), reusando as primitivas 3D puras
 * de `p6-damage/shared.ts`:
 * - Cones (`shout`, `shout-greater`): incluem aliados na geometria 3D, excluem o conjurador.
 * - Explosões/Dispersões (`sunburst`, `delayed-blast-fireball`, `freezing-sphere`): incluem aliados E o próprio conjurador.
 */
export function collectP6AreaDamageVictims(
  state: CombatState,
  actor: Combatant,
  focus: Combatant | null,
  spell: SpellDef,
  opts?: {
    focusPosition?: Position;
    focusElevationFeet?: number;
    snapshotTargetIds?: readonly string[];
  },
): Combatant[] {
  if (opts?.snapshotTargetIds && opts.snapshotTargetIds.length > 0) {
    const out: Combatant[] = [];
    for (const id of opts.snapshotTargetIds) {
      const unit = state.combatants.find((c) => c.id === id);
      if (!unit || isCombatantDeadOrDestroyed(unit)) continue;
      if ((spell.id === "shout" || spell.id === "shout-greater") && unit.id === actor.id) continue;
      out.push(unit);
    }
    return out;
  }

  const anchorPos = opts?.focusPosition ?? focus?.position;
  if (!anchorPos) return [];
  const anchorElev =
    opts?.focusElevationFeet ??
    (focus ? combatantElevationFeet(state.map, focus) : elevationAt(state.map, anchorPos));
  const allPerceived = state.combatants.map((c) => c.id);

  if (spell.shape === "cone") {
    const coneHits = collectConeTargetsIncludingAllies({
      state,
      actor,
      towardPosition: anchorPos,
      towardElevationFeet: anchorElev,
      lengthFeet: spell.rangeFeet,
      perception: {
        verifiedByHost: true,
        viewerActorId: actor.id,
        visionRevision: "1",
        perceivedCombatantIds: allPerceived,
      },
    });
    return coneHits.map((h) => h.combatant);
  }

  const burstHits = collectBurstOrSpreadTargetsIncludingAlliesAndSelf({
    state,
    actor,
    centerPosition: anchorPos,
    centerElevationFeet: anchorElev,
    radiusFeet: spell.radiusFeet ?? 20,
    perception: {
      verifiedByHost: true,
      viewerActorId: actor.id,
      visionRevision: "1",
      perceivedCombatantIds: allPerceived,
    },
  });
  return burstHits.map((h) => h.combatant);
}

/** Aplica dano de `harm` em criatura viva respeitando o piso estrito SRD 3.5 de 1 PV mínimo. */
export function applyHarmLivingClampedDamage(
  state: CombatState,
  target: Combatant,
  rawDamage: number,
  hurtFn: (
    state: CombatState,
    target: Combatant,
    amount: number,
    options: { damageType: DamageType; ignoreDr: true },
  ) => number,
): number {
  const maxAllowed = harmLivingDamageCeiling(target);
  const clamped = Math.max(0, Math.min(rawDamage, maxAllowed));
  if (clamped <= 0) return 0;
  return hurtFn(state, target, clamped, { damageType: "magic", ignoreDr: true });
}

/** Aplica cura e limpeza de condições/dano de atributo de `harm` em morto-vivo (espelho SRD 3.5 de `heal`). */
export function applyHarmUndeadHealAndCleanse(input: {
  casterId: string;
  target: Combatant;
  amount: number;
  spellName: string;
  logFn: (event: Omit<CombatEvent, "seq">) => void;
  listedHpFn: (target: Combatant) => number | undefined;
}): number {
  const { casterId, target, amount, spellName, logFn, listedHpFn } = input;
  const beforeHp = target.hp;
  heal(target, amount);
  const hpHealed = Math.max(0, target.hp - beforeHp);
  const clearedSet = new Set<Condition>(HARM_UNDEAD_CLEARED_CONDITIONS);
  for (const cond of HARM_UNDEAD_CLEARED_CONDITIONS) {
    removeCondition(target, cond);
  }
  if (target.activeEffects?.length) {
    target.activeEffects = target.activeEffects.filter((eff) => {
      if (eff.durationKind === "permanent") return true;
      return !eff.conditions.some((c) => clearedSet.has(c));
    });
  }
  if (target.abilityDamage) {
    target.abilityDamage = undefined;
  }
  const hpLabel = listedHpFn(target);
  logFn({
    type: "heal",
    actorId: casterId,
    targetId: target.id,
    dice: [{ sides: 1, value: amount }],
    bonus: 0,
    total: amount,
    hpHealed,
    message: `${target.name} (morto-vivo) recupera ${hpHealed} PV e limpa aflições com ${spellName}${hpLabel !== undefined ? ` (PV: ${hpLabel})` : ""}.`,
  });
  return hpHealed;
}

/**
 * Aplica o resultado pós-Fortitude de `shout` / `shout-greater` — compartilhado entre o
 * motor síncrono e a retomada interativa (`combat-runtime.ts`) para paridade total.
 */
export function applyP6ShoutOutcomeToTarget(input: {
  state: CombatState;
  casterId: string;
  target: Combatant;
  spellId: "shout" | "shout-greater";
  spellName: string;
  cl: number;
  rulesVersion: CombatRuleVersion;
  saved: boolean;
  baseDamage: number;
  rolledDice: DieRoll[];
  deafenedRounds: number;
  logFn: (event: Omit<CombatEvent, "seq">) => void;
  hurtFn: (
    state: CombatState,
    target: Combatant,
    amount: number,
    options: { damageType: DamageType; ignoreDr: true },
  ) => number;
  listedHpFn: (target: Combatant) => number | undefined;
}): void {
  const {
    state,
    casterId,
    target,
    spellId,
    spellName,
    cl,
    rulesVersion,
    saved,
    baseDamage,
    rolledDice,
    deafenedRounds,
    logFn,
    hurtFn,
    listedHpFn,
  } = input;

  const applied = saved ? Math.floor(baseDamage / 2) : baseDamage;
  const dealt =
    applied > 0 ? hurtFn(state, target, applied, { damageType: "sonic", ignoreDr: true }) : 0;

  logFn({
    type: "damage",
    actorId: casterId,
    targetId: target.id,
    attackKind: "ranged-touch",
    dice: rolledDice.map((d) => ({ ...d })),
    bonus: applied - sumDice(rolledDice),
    total: applied,
    dealt,
    message: damageText({
      name: target.name,
      amount: dealt,
      source: "sônico",
      hp: listedHpFn(target),
    }),
  });

  if (isCombatantDeadOrDestroyed(target)) return;

  const isGreater = spellId === "shout-greater";
  if (!saved && isGreater) {
    const stunImm = isImmuneToStun(target);
    if (stunImm.immune) {
      logFn({
        type: "info",
        actorId: casterId,
        targetId: target.id,
        message: `${target.name} é imune a atordoamento (${stunImm.reasonPt ?? "imunidade"}).`,
      });
    } else {
      applyActiveEffect(target, {
        id: `eff-${spellId}-stun-${target.id}-${state.round}-${state.log.length}`,
        effectSpecId: `spell:${spellId}:stunned`,
        rulesVersion,
        sourceActorId: casterId,
        appliedRound: state.round,
        durationKind: "rounds",
        durationRounds: 1,
        remainingRounds: 1,
        conditions: ["stunned"],
        label: `${spellName} (Atordoado)`,
        casterLevel: cl,
        dispellable: true,
        school: "evocation",
      });
      logFn({
        type: "condition",
        tag: "stunned",
        actorId: casterId,
        targetId: target.id,
        message: `${target.name} fica atordoado por 1 rodada (${spellName}).`,
      });
    }
  }

  const finalDeafRounds = !saved
    ? Math.max(1, deafenedRounds)
    : isGreater
      ? Math.max(1, Math.floor(deafenedRounds / 2))
      : 0;

  if (finalDeafRounds > 0) {
    applyActiveEffect(target, {
      id: `eff-${spellId}-deaf-${target.id}-${state.round}-${state.log.length}`,
      effectSpecId: `spell:${spellId}:deafened`,
      rulesVersion,
      sourceActorId: casterId,
      appliedRound: state.round,
      durationKind: "rounds",
      durationRounds: finalDeafRounds,
      remainingRounds: finalDeafRounds,
      conditions: ["deafened"],
      label: `${spellName} (Surdo)`,
      casterLevel: cl,
      dispellable: true,
      school: "evocation",
    });
    logFn({
      type: "condition",
      tag: "deafened",
      actorId: casterId,
      targetId: target.id,
      message: `${target.name} fica surdo por ${finalDeafRounds} rodada${finalDeafRounds > 1 ? "s" : ""} (${spellName}).`,
    });
  }
}

/**
 * Aplica o resultado pós-Reflexos (com Evasão) de `sunburst` — compartilhado entre o
 * motor síncrono e a retomada interativa (`combat-runtime.ts`) para paridade total.
 */
export function applyP6SunburstOutcomeToTarget(input: {
  state: CombatState;
  casterId: string;
  target: Combatant;
  spellName: string;
  cl: number;
  rulesVersion: CombatRuleVersion;
  saved: boolean;
  baseDamage: number;
  rolledDice: DieRoll[];
  destroySunlightUndead: boolean;
  logFn: (event: Omit<CombatEvent, "seq">) => void;
  hurtFn: (
    state: CombatState,
    target: Combatant,
    amount: number,
    options: { damageType: DamageType; ignoreDr: true },
  ) => number;
  listedHpFn: (target: Combatant) => number | undefined;
}): void {
  const {
    state,
    casterId,
    target,
    spellName,
    cl,
    rulesVersion,
    saved,
    baseDamage,
    rolledDice,
    destroySunlightUndead,
    logFn,
    hurtFn,
    listedHpFn,
  } = input;

  const ev = applyReflexDamageWithEvasion(baseDamage, saved, target, true);
  const evasionNote =
    ev.evasionApplied === "evasion"
      ? " (Evasão)"
      : ev.evasionApplied === "improved-evasion"
        ? " (Evasão Aprimorada)"
        : "";

  const dealt =
    ev.damage > 0 ? hurtFn(state, target, ev.damage, { damageType: "magic", ignoreDr: true }) : 0;

  logFn({
    type: "damage",
    actorId: casterId,
    targetId: target.id,
    attackKind: "ranged-touch",
    dice: rolledDice.map((d) => ({ ...d })),
    bonus: ev.damage - sumDice(rolledDice),
    total: ev.damage,
    dealt,
    message:
      ev.damage === 0 && evasionNote
        ? `${target.name} esquiva totalmente de ${spellName}${evasionNote} (0 de dano).`
        : `${damageText({ name: target.name, amount: dealt, source: "luz solar", hp: listedHpFn(target) })}${evasionNote}`,
  });

  if (saved || isCombatantDeadOrDestroyed(target)) return;

  if (destroySunlightUndead) {
    target.hp = 0;
    addCondition(target, "dead");
    target.activeEffects = [];
    logFn({
      type: "dead",
      actorId: casterId,
      targetId: target.id,
      message: `${target.name} (morto-vivo vulnerável à luz solar) é destruído instantaneamente por ${spellName}!`,
    });
    return;
  }

  applyActiveEffect(target, {
    id: `eff-sunburst-blind-${target.id}-${state.round}-${state.log.length}`,
    effectSpecId: "spell:sunburst:blinded",
    rulesVersion,
    sourceActorId: casterId,
    appliedRound: state.round,
    durationKind: "permanent",
    durationRounds: null,
    remainingRounds: null,
    conditions: ["blinded"],
    label: `${spellName} (Cegueira permanente)`,
    casterLevel: cl,
    dispellable: false,
    school: "evocation",
  });
  logFn({
    type: "condition",
    tag: "blinded",
    actorId: casterId,
    targetId: target.id,
    message: `${target.name} fica cego permanentemente por ${spellName} (não dissipável; requer Remover Cegueira/Surdez).`,
  });
}

export interface P6DamageRuntimeHooks {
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
    ctx: { sourceLabel: string; halfOnSave?: boolean; evasionEligible?: boolean },
  ) => boolean;
  hurtFn: (
    state: CombatState,
    target: Combatant,
    amount: number,
    options: { damageType: DamageType; ignoreDr: true },
  ) => number;
  resolveAttackFn: (
    state: CombatState,
    actor: Combatant,
    target: Combatant,
    attack: AttackProfile,
    rng: Rng,
    opts?: { skipProvoke?: boolean },
  ) => void;
  breakCharmOnHostileActFn: (state: CombatState, actor: Combatant, target: Combatant) => void;
  listedHpFn: (target: Combatant) => number | undefined;
  saveBannerTextFn: (
    saveType: SaveType,
    sourceLabel: string,
    kind: "spell",
  ) => { title: string; narrative: string; tooltip: string };
  abilityScoreFn: (actor: Combatant, ability: "str" | "dex" | "con" | "int" | "wis" | "cha") => number;
  activeEffectAttackBonusFn: (actor: Combatant) => number;
  combatantAcFn: (
    target: Combatant,
    attacker: Combatant,
    mode: "touch",
    coverBonus: number,
    opts: { state: CombatState; attackRange: "melee" },
  ) => number;
  nowMs?: number;
  focusPosition?: Position;
  focusElevationFeet?: number;
  snapshotTargetIds?: readonly string[];
  hiddenTargetIds?: ReadonlySet<string>;
  isTargetDetectable?: (attacker: Combatant, target: Combatant, state: CombatState) => boolean;
}

function rollMeleeTouchAttack(input: {
  state: CombatState;
  actor: Combatant;
  target: Combatant;
  spellName: string;
  rng: Rng;
  abilityScoreFn: P6DamageRuntimeHooks["abilityScoreFn"];
  activeEffectAttackBonusFn: P6DamageRuntimeHooks["activeEffectAttackBonusFn"];
  combatantAcFn: P6DamageRuntimeHooks["combatantAcFn"];
  logFn: P6DamageRuntimeHooks["logFn"];
}): boolean {
  const { state, actor, target, spellName, rng, abilityScoreFn, activeEffectAttackBonusFn, combatantAcFn, logFn } = input;
  const strMod = abilityModifier(abilityScoreFn(actor, "str"));
  const sizeMod = SIZE_ATTACK_MOD[actor.size];
  const touchBonus = effectiveBab(actor) + strMod + sizeMod + activeEffectAttackBonusFn(actor);
  const touchD20 = rollD20(rng);
  const touchTotal = touchD20 + touchBonus;
  const touchCover = combatCoverBonus(state, actor, target, { melee: true });
  const appliedTouchCover = touchCover >= 99 ? 0 : touchCover;
  const touchAc = combatantAcFn(target, actor, "touch", appliedTouchCover, {
    state,
    attackRange: "melee",
  });
  const touchHits = touchD20 !== 1 && (touchD20 === 20 || touchTotal >= touchAc);
  logFn({
    type: touchHits ? "hit" : "miss",
    actorId: actor.id,
    targetId: target.id,
    attackKind: "touch",
    dice: [{ sides: 20, value: touchD20 }],
    bonus: touchBonus,
    dc: touchAc,
    total: touchTotal,
    cover: appliedTouchCover,
    message: `${actor.name} tenta tocar ${target.name} com ${spellName}: d20 ${touchD20} ${touchBonus >= 0 ? `+ ${touchBonus}` : `− ${Math.abs(touchBonus)}`} = ${touchTotal} vs CA toque ${touchAc}${appliedTouchCover > 0 ? ` (cobertura +${appliedTouchCover})` : ""} → ${touchHits ? "acerto" : "erro"}.`,
  });
  return touchHits;
}

/**
 * Resolve as 9 mecânicas especializadas de P6-DANO no motor canônico
 * (`searing-light`, `shout`, `shout-greater`, `sunburst`, `freezing-sphere`,
 * `horrid-wilting`, `harm`, `inflict-minor-wounds`, `blight`).
 * (`polar-ray` e `delayed-blast-fireball` imediata executam diretamente pelas famílias
 * `ray-or-touch` e `area-damage` com os mesmos gates de AMF/RM/TR/visibilidade.)
 */
export function resolveP6DamageEffect(input: {
  state: CombatState;
  actor: Combatant;
  castActor: Combatant;
  spell: SpellDef;
  mechanic:
    | "searing-light"
    | "shout"
    | "shout-greater"
    | "sunburst"
    | "freezing-sphere"
    | "horrid-wilting"
    | "harm"
    | "inflict-minor-wounds"
    | "blight";
  action: CombatAction;
  cl: number;
  rng: Rng;
  rulesVersion: CombatRuleVersion;
  hooks: P6DamageRuntimeHooks;
}): void {
  const { state, actor, castActor, spell, mechanic, action, cl, rng, rulesVersion, hooks } = input;
  const groupId = `spell-p6:${spell.id}:r${state.round}:${state.log.length}`;

  const isHiddenFromCaster = (target: Combatant): boolean =>
    target.id !== actor.id &&
    (Boolean(hooks.hiddenTargetIds?.has(target.id)) ||
      Boolean(hooks.isTargetDetectable && !hooks.isTargetDetectable(actor, target, state)));

  // 1. Searing Light (toque à distância, dano magic escalando por tipo, 20/×2 apenas em vivos)
  if (mechanic === "searing-light") {
    const target = state.combatants.find((c) => c.id === action.targetId);
    if (!target) throw new Error("Alvo inválido");
    if (target.team !== actor.team) hooks.breakCharmOnHostileActFn(state, actor, target);
    if (hasAntimagicSuppressionAt(state, target)) {
      hooks.logFn({
        type: "info",
        actorId: actor.id,
        targetId: target.id,
        message: `Campo Antimagia suprime ${spell.name} sobre ${target.name}.`,
      });
      return;
    }
    if (hooks.spellResistedFn(state, castActor, target, rng, target.team === actor.team, spell.id)) {
      return;
    }
    const spec = computeSearingLightDiceSpec(cl, target, {
      brightLightVulnerable: isSearingLightVulnerableUndeadCombatant(target),
    });
    const effectiveRange = effectiveSpellRangeFeet(spell, cl);
    const fakeAttack: AttackProfile = {
      id: spell.id,
      name: `${spell.name} (${spec.categoryLabelPt})`,
      kind: "ranged-touch",
      damage: `${spec.diceCount}d${spec.dieSides}`,
      damageType: "magic",
      critRange: 20,
      critMultiplier: 2,
      rangeIncrement: effectiveRange,
      reachFeet: effectiveRange,
      attackBonus: 0,
      damageBonus: 0,
    };
    hooks.resolveAttackFn(state, actor, target, fakeAttack, rng, { skipProvoke: true });
    return;
  }

  // 2. Harm & Inflict Minor Wounds (toque corpo a corpo, energia negativa)
  if (mechanic === "harm" || mechanic === "inflict-minor-wounds") {
    const target = state.combatants.find((c) => c.id === action.targetId);
    if (!target) throw new Error("Alvo inválido");
    const eligErr = p6DamageSingleTargetEligibilityError(actor, target, spell);
    if (eligErr) throw new Error(eligErr);
    if (hasAntimagicSuppressionAt(state, target)) {
      hooks.logFn({
        type: "info",
        actorId: actor.id,
        targetId: target.id,
        message: `Campo Antimagia suprime ${spell.name} sobre ${target.name}.`,
      });
      return;
    }
    if (isConstructUnit(target)) {
      hooks.logFn({
        type: "info",
        actorId: actor.id,
        targetId: target.id,
        message: `${target.name} é um construto e é imune à energia negativa de ${spell.name}.`,
      });
      return;
    }
    const baseAmount = mechanic === "harm" ? computeHarmAmount(cl) : 1;
    const isUndead = isUndeadUnit(target);
    if (isUndead) {
      const unwilling = target.team !== actor.team;
      if (unwilling) {
        const hit = rollMeleeTouchAttack({
          state,
          actor,
          target,
          spellName: spell.name,
          rng,
          abilityScoreFn: hooks.abilityScoreFn,
          activeEffectAttackBonusFn: hooks.activeEffectAttackBonusFn,
          combatantAcFn: hooks.combatantAcFn,
          logFn: hooks.logFn,
        });
        if (!hit) return;
      }
      if (hooks.spellResistedFn(state, castActor, target, rng, true, spell.id)) return;
      if (unwilling) {
        if (
          !isHiddenFromCaster(target) &&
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
              rolledDice: [{ sides: 1, value: baseAmount }],
              baseDamage: baseAmount,
              sourceLabelPt: "energia negativa",
              cl,
              rulesVersion,
              negativeEnergyHealUndead: true,
              ...(mechanic === "harm" ? { harmUndeadCleanse: true } : {}),
            },
          });
          return;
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
        if (saved) return;
      }
      if (mechanic === "harm") {
        applyHarmUndeadHealAndCleanse({
          casterId: actor.id,
          target,
          amount: baseAmount,
          spellName: spell.name,
          logFn: hooks.logFn,
          listedHpFn: hooks.listedHpFn,
        });
      } else {
        const beforeHp = target.hp;
        heal(target, 1);
        const hpHealed = Math.max(0, target.hp - beforeHp);
        const hpLabel = hooks.listedHpFn(target);
        hooks.logFn({
          type: "heal",
          actorId: actor.id,
          targetId: target.id,
          dice: [{ sides: 1, value: 1 }],
          bonus: 0,
          total: 1,
          hpHealed,
          message: `${target.name} (morto-vivo) recupera ${hpHealed} PV com ${spell.name}${hpLabel !== undefined ? ` (PV: ${hpLabel})` : ""}.`,
        });
      }
      return;
    }

    // Criatura viva
    if (target.team !== actor.team) hooks.breakCharmOnHostileActFn(state, actor, target);
    const dw = hasDeathWardProtection(target);
    if (dw.active) {
      hooks.logFn({
        type: "info",
        actorId: actor.id,
        targetId: target.id,
        message: `${target.name} é imune a ${spell.name} (${dw.fromSoulfire ? "Soulfire" : "Proteção contra a Morte"} — energia negativa).`,
      });
      return;
    }
    const hit = rollMeleeTouchAttack({
      state,
      actor,
      target,
      spellName: spell.name,
      rng,
      abilityScoreFn: hooks.abilityScoreFn,
      activeEffectAttackBonusFn: hooks.activeEffectAttackBonusFn,
      combatantAcFn: hooks.combatantAcFn,
      logFn: hooks.logFn,
    });
    if (!hit) return;
    if (hooks.spellResistedFn(state, castActor, target, rng, false, spell.id)) return;

    const onSave: "half" | "negates" = mechanic === "harm" ? "half" : "negates";
    if (
      !isHiddenFromCaster(target) &&
      state.interactiveRolls?.enabled &&
      shouldPromptInteractiveRollForCombatant(state, target)
    ) {
      const dc = hooks.spellDcFn(castActor, spell.level, spell.school);
      const saveCtx: SaveContext = {
        source: "spell",
        school: spell.school,
        sourceLabel: spell.name,
        halfOnSave: onSave === "half",
        magicCircleEvilBonus: magicCircleEvilBonus(state, target, castActor),
      };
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
          onSave,
          evasionEligible: false,
          damageType: "magic",
          rolledDice: [{ sides: 1, value: baseAmount }],
          baseDamage: baseAmount,
          sourceLabelPt: "energia negativa",
          cl,
          rulesVersion,
          ...(mechanic === "harm" ? { minHpFloor: 1 } : {}),
        },
      });
      return;
    }

    const saved = hooks.spellSaveFn(
      state,
      castActor,
      target,
      spell.level,
      "will",
      rng,
      spell.school,
      { sourceLabel: spell.name, halfOnSave: onSave === "half" },
    );
    const rawApplied = saved ? (onSave === "negates" ? 0 : Math.floor(baseAmount / 2)) : baseAmount;
    const dealt =
      mechanic === "harm"
        ? applyHarmLivingClampedDamage(state, target, rawApplied, hooks.hurtFn)
        : rawApplied > 0
          ? hooks.hurtFn(state, target, rawApplied, { damageType: "magic", ignoreDr: true })
          : 0;
    const hpLabel = hooks.listedHpFn(target);
    hooks.logFn({
      type: "damage",
      actorId: actor.id,
      targetId: target.id,
      attackKind: "touch",
      dice: [{ sides: 1, value: baseAmount }],
      bonus: 0,
      total: rawApplied,
      dealt,
      message:
        mechanic === "harm" && rawApplied > 0 && dealt < rawApplied
          ? `${target.name} sofre ${dealt} de dano de energia negativa (${spell.name}, piso mínimo de 1 PV)${hpLabel !== undefined ? ` (PV: ${hpLabel})` : ""}.`
          : damageText({ name: target.name, amount: dealt, source: "energia negativa", hp: hpLabel }),
    });
    return;
  }

  // 3. Blight (toque corpo a corpo 5 pés, apenas criatura Planta, 1d6/NC máx. 15d6 magic, Fort metade)
  if (mechanic === "blight") {
    const target = state.combatants.find((c) => c.id === action.targetId);
    if (!target) throw new Error("Alvo inválido");
    const eligErr = p6DamageSingleTargetEligibilityError(actor, target, spell);
    if (eligErr) throw new Error(eligErr);
    if (target.team !== actor.team) hooks.breakCharmOnHostileActFn(state, actor, target);
    if (hasAntimagicSuppressionAt(state, target)) {
      hooks.logFn({
        type: "info",
        actorId: actor.id,
        targetId: target.id,
        message: `Campo Antimagia suprime ${spell.name} sobre ${target.name}.`,
      });
      return;
    }
    const hit = rollMeleeTouchAttack({
      state,
      actor,
      target,
      spellName: spell.name,
      rng,
      abilityScoreFn: hooks.abilityScoreFn,
      activeEffectAttackBonusFn: hooks.activeEffectAttackBonusFn,
      combatantAcFn: hooks.combatantAcFn,
      logFn: hooks.logFn,
    });
    if (!hit) return;
    if (hooks.spellResistedFn(state, castActor, target, rng, target.team === actor.team, spell.id)) {
      return;
    }
    const rolled = rollNdS(rng, computeBlightDiceCount(cl), 6);
    if (
      !isHiddenFromCaster(target) &&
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
      const bd = effectiveSaveBreakdown(target, "fort", saveCtx);
      const banner = hooks.saveBannerTextFn("fort", spell.name, "spell");
      enqueuePendingRoll(state.interactiveRolls, {
        groupId,
        kind: "save",
        subkind: "fort",
        actor: target,
        dieSides: 20,
        bonus: bd.total,
        modifiers: bd.modifiers,
        dc,
        saveType: "fort",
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
          saveType: "fort",
          dc,
          onSave: "half",
          evasionEligible: false,
          damageType: "magic",
          rolledDice: rolled.dice.map((d) => ({ ...d })),
          baseDamage: rolled.total,
          sourceLabelPt: "dessecamento",
          cl,
          rulesVersion,
        },
      });
      return;
    }
    const saved = hooks.spellSaveFn(
      state,
      castActor,
      target,
      spell.level,
      "fort",
      rng,
      spell.school,
      { sourceLabel: spell.name, halfOnSave: true },
    );
    const applied = saved ? Math.floor(rolled.total / 2) : rolled.total;
    const dealt =
      applied > 0 ? hooks.hurtFn(state, target, applied, { damageType: "magic", ignoreDr: true }) : 0;
    hooks.logFn({
      type: "damage",
      actorId: actor.id,
      targetId: target.id,
      attackKind: "touch",
      dice: rolled.dice.map((d) => ({ ...d })),
      bonus: 0,
      total: applied,
      dealt,
      message: damageText({
        name: target.name,
        amount: dealt,
        source: "dessecamento",
        hp: hooks.listedHpFn(target),
      }),
    });
    return;
  }

  // 4. Horrid Wilting (multi-alvo Longo <= 60 pés, ilimitado, vivos apenas, sem bloqueio por Death Ward)
  if (mechanic === "horrid-wilting") {
    const validated = resolveAndValidateHorridWiltingTargets(state, actor, spell, action, cl, {
      snapshotTargetIds: hooks.snapshotTargetIds,
    });
    if (!validated.ok) throw new Error(validated.error);

    const diceCount = computeHorridWiltingDiceCount(cl);
    let sharedD6: { dice: DieRoll[]; total: number } | null = null;
    let sharedD8: { dice: DieRoll[]; total: number } | null = null;
    const getD6 = () => (sharedD6 ??= rollNdS(rng, diceCount, 6));
    const getD8 = () => (sharedD8 ??= rollNdS(rng, diceCount, 8));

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
      if (!isLivingUnit(target)) {
        hooks.logFn({
          type: "info",
          actorId: actor.id,
          targetId: target.id,
          message: `${target.name} não é uma criatura viva e é imune a ${spell.name}.`,
        });
        continue;
      }
      if (target.team !== actor.team) hooks.breakCharmOnHostileActFn(state, actor, target);
      if (hooks.spellResistedFn(state, castActor, target, rng, target.team === actor.team, spell.id)) {
        continue;
      }
      const usesD8 = isWaterElementalUnit(target) || isPlantUnit(target);
      const rolled = usesD8 ? getD8() : getD6();
      if (
        !isHiddenFromCaster(target) &&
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
        const bd = effectiveSaveBreakdown(target, "fort", saveCtx);
        const banner = hooks.saveBannerTextFn("fort", spell.name, "spell");
        enqueuePendingRoll(state.interactiveRolls, {
          groupId,
          kind: "save",
          subkind: "fort",
          actor: target,
          dieSides: 20,
          bonus: bd.total,
          modifiers: bd.modifiers,
          dc,
          saveType: "fort",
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
            saveType: "fort",
            dc,
            onSave: "half",
            evasionEligible: false,
            damageType: "magic",
            rolledDice: rolled.dice.map((d) => ({ ...d })),
            baseDamage: rolled.total,
            sourceLabelPt: "desidratação",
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
        "fort",
        rng,
        spell.school,
        { sourceLabel: spell.name, halfOnSave: true },
      );
      const applied = saved ? Math.floor(rolled.total / 2) : rolled.total;
      const dealt =
        applied > 0
          ? hooks.hurtFn(state, target, applied, { damageType: "magic", ignoreDr: true })
          : 0;
      hooks.logFn({
        type: "damage",
        actorId: actor.id,
        targetId: target.id,
        attackKind: "ranged-touch",
        dice: rolled.dice.map((d) => ({ ...d })),
        bonus: 0,
        total: applied,
        dealt,
        message: damageText({
          name: target.name,
          amount: dealt,
          source: "desidratação",
          hp: hooks.listedHpFn(target),
        }),
      });
    }
    return;
  }

  // 5. Shout & Shout Greater (Cone 30/60 pés, inclui aliados, bloqueado por Silêncio no trajeto/alvo,
  //    funciona em objetos -> mortos-vivos/construtos rolam Fortitude!)
  if (mechanic === "shout" || mechanic === "shout-greater") {
    const focus = state.combatants.find((c) => c.id === action.targetId) ?? null;
    const focusPos = hooks.focusPosition ?? action.destination ?? focus?.position;
    const focusElev =
      hooks.focusElevationFeet ??
      action.destinationElevationFeet ??
      (focus ? combatantElevationFeet(state.map, focus) : focusPos ? elevationAt(state.map, focusPos) : 0);
    if (!focusPos) throw new Error("Alvo inválido");

    const victims = collectP6AreaDamageVictims(state, actor, focus, spell, {
      focusPosition: focusPos,
      focusElevationFeet: focusElev,
      snapshotTargetIds: hooks.snapshotTargetIds,
    });

    const isGreater = mechanic === "shout-greater";
    let sharedBaseRoll: { dice: DieRoll[]; total: number } | null = null;
    let sharedCrystalRoll: { dice: DieRoll[]; total: number } | null = null;
    const getBaseRoll = () =>
      (sharedBaseRoll ??= rollNdS(
        rng,
        isGreater ? computeShoutGreaterDiceCount(cl, false) : computeShoutDiceCount(cl, false),
        6,
      ));
    const getCrystalRoll = () =>
      (sharedCrystalRoll ??= rollNdS(
        rng,
        isGreater ? computeShoutGreaterDiceCount(cl, true) : computeShoutDiceCount(cl, true),
        6,
      ));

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
      if (
        isSonicDamageBlockedBySilence(state, victim) ||
        doesLinePenetrateSilenceZone(state, actor.position, victim.position)
      ) {
        hooks.logFn({
          type: "info",
          actorId: actor.id,
          targetId: victim.id,
          tag: "silence-blocked-sonic",
          message: `Silêncio mágico bloqueia o cone sônico de ${spell.name} até ${victim.name}.`,
        });
        continue;
      }
      if (hooks.spellResistedFn(state, castActor, victim, rng, true, spell.id)) continue;

      const rolled = isCrystallineCombatant(victim) ? getCrystalRoll() : getBaseRoll();
      const blinkMult = blinkAreaDamageMultiplier(state, victim, "sonic");
      const baseDmg = blinkMult < 1 ? Math.floor(rolled.total * blinkMult) : rolled.total;
      const deafRoll = rollDice(rng, isGreater ? "4d6" : "2d6");

      if (
        !isHiddenFromCaster(victim) &&
        state.interactiveRolls?.enabled &&
        shouldPromptInteractiveRollForCombatant(state, victim)
      ) {
        const dc = hooks.spellDcFn(castActor, spell.level, spell.school);
        const saveCtx: SaveContext = {
          source: "spell",
          school: spell.school,
          sourceLabel: spell.name,
          halfOnSave: true,
          magicCircleEvilBonus: magicCircleEvilBonus(state, victim, castActor),
        };
        const bd = effectiveSaveBreakdown(victim, "fort", saveCtx);
        const banner = hooks.saveBannerTextFn("fort", spell.name, "spell");
        enqueuePendingRoll(state.interactiveRolls, {
          groupId,
          kind: "save",
          subkind: "fort",
          actor: victim,
          dieSides: 20,
          bonus: bd.total,
          modifiers: bd.modifiers,
          dc,
          saveType: "fort",
          sourceActorId: actor.id,
          sourceActorName: actor.name,
          sourceRef: spell.id,
          title: banner.title,
          narrative: banner.narrative,
          tooltip: banner.tooltip,
          nowMs: hooks.nowMs,
          continuation: {
            kind: "spell-area-save",
            casterId: actor.id,
            targetId: victim.id,
            spellId: spell.id,
            spellName: spell.name,
            spellLevel: spell.level,
            school: spell.school,
            saveType: "fort",
            dc,
            onSave: "partial",
            evasionEligible: false,
            damageType: "sonic",
            rolledDice: rolled.dice.map((d) => ({ ...d })),
            primaryDamage: baseDmg,
            secondaryDamage: 0,
            sourceLabelPt: "sônico",
            cl,
            rulesVersion,
            p6AreaMechanic: mechanic,
            p6DeafenedRounds: deafRoll.total,
          },
        });
        continue;
      }

      const saved = hooks.spellSaveFn(
        state,
        castActor,
        victim,
        spell.level,
        "fort",
        rng,
        spell.school,
        { sourceLabel: spell.name, halfOnSave: true },
      );
      applyP6ShoutOutcomeToTarget({
        state,
        casterId: actor.id,
        target: victim,
        spellId: mechanic,
        spellName: spell.name,
        cl,
        rulesVersion,
        saved,
        baseDamage: baseDmg,
        rolledDice: rolled.dice,
        deafenedRounds: deafRoll.total,
        logFn: hooks.logFn,
        hurtFn: hooks.hurtFn,
        listedHpFn: hooks.listedHpFn,
      });
    }
    return;
  }

  // 6. Sunburst (Explosão 80 pés Longo, inclui aliados e self, dissipa escuridão < 9º,
  //    Reflexos parcial + Evasão, cegueira permanente não dissipável, destrói morto-vivo vulnerável à luz)
  if (mechanic === "sunburst") {
    const focus = state.combatants.find((c) => c.id === action.targetId) ?? null;
    const focusPos = hooks.focusPosition ?? action.destination ?? focus?.position;
    const focusElev =
      hooks.focusElevationFeet ??
      action.destinationElevationFeet ??
      (focus ? combatantElevationFeet(state.map, focus) : focusPos ? elevationAt(state.map, focusPos) : 0);
    if (!focusPos) throw new Error("Alvo inválido");

    const radiusFeet = spell.radiusFeet ?? 80;
    const dispelledDarkness = previewDispelledDarknessInBurst(state, focusPos, radiusFeet, 9);
    for (const dark of dispelledDarkness) {
      if (dark.carrierCombatantId) {
        const carrier = state.combatants.find((c) => c.id === dark.carrierCombatantId);
        if (carrier?.activeEffects) {
          carrier.activeEffects = carrier.activeEffects.filter(
            (e) =>
              e.id !== dark.sourceId &&
              !(
                (e.effectSpecId === "spell:darkness" || e.effectSpecId === "spell:deeper-darkness") &&
                (e.spellLevel ?? 2) < 9
              ),
          );
        }
      }
      hooks.logFn({
        type: "info",
        actorId: actor.id,
        ...(dark.carrierCombatantId ? { targetId: dark.carrierCombatantId } : {}),
        message: `${spell.name} dissipa ${dark.labelPt} (${dark.spellLevel}º círculo < 9º) na área de explosão.`,
      });
    }

    const victims = collectP6AreaDamageVictims(state, actor, focus, spell, {
      focusPosition: focusPos,
      focusElevationFeet: focusElev,
      snapshotTargetIds: hooks.snapshotTargetIds,
    });

    let sharedNormalRoll: { dice: DieRoll[]; total: number } | null = null;
    let sharedUndeadRoll: { dice: DieRoll[]; total: number } | null = null;
    const getNormalRoll = () => (sharedNormalRoll ??= rollNdS(rng, 6, 6));
    const getUndeadRoll = () =>
      (sharedUndeadRoll ??= rollNdS(rng, computeSunburstUndeadDiceCount(cl), 6));

    for (const victim of victims) {
      if (victim.id !== actor.id && victim.team !== actor.team) {
        hooks.breakCharmOnHostileActFn(state, actor, victim);
      }
      if (hasAntimagicSuppressionAt(state, victim)) {
        hooks.logFn({
          type: "info",
          actorId: actor.id,
          targetId: victim.id,
          message: `Campo Antimagia protege ${victim.name} contra ${spell.name}.`,
        });
        continue;
      }
      if (hooks.spellResistedFn(state, castActor, victim, rng, true, spell.id)) continue;

      const undeadOrOoze = isUndeadUnit(victim) || isOozeOrUltravioletUnit(victim);
      const rolled = undeadOrOoze ? getUndeadRoll() : getNormalRoll();
      let baseDmg =
        !undeadOrOoze && isSunlightHarmedCombatant(victim) ? rolled.total * 2 : rolled.total;
      const blinkMult = blinkAreaDamageMultiplier(state, victim, "magic");
      if (blinkMult < 1) baseDmg = Math.floor(baseDmg * blinkMult);
      const destroySunlightUndead = isSunlightVulnerableUndeadCombatant(victim);

      if (
        !isHiddenFromCaster(victim) &&
        state.interactiveRolls?.enabled &&
        shouldPromptInteractiveRollForCombatant(state, victim)
      ) {
        const dc = hooks.spellDcFn(castActor, spell.level, spell.school);
        const saveCtx: SaveContext = {
          source: "spell",
          school: spell.school,
          sourceLabel: spell.name,
          halfOnSave: true,
          evasionEligible: true,
          magicCircleEvilBonus: magicCircleEvilBonus(state, victim, castActor),
        };
        const bd = effectiveSaveBreakdown(victim, "ref", saveCtx);
        const banner = hooks.saveBannerTextFn("ref", spell.name, "spell");
        enqueuePendingRoll(state.interactiveRolls, {
          groupId,
          kind: "save",
          subkind: "ref",
          actor: victim,
          dieSides: 20,
          bonus: bd.total,
          modifiers: bd.modifiers,
          dc,
          saveType: "ref",
          sourceActorId: actor.id,
          sourceActorName: actor.name,
          sourceRef: spell.id,
          title: banner.title,
          narrative: banner.narrative,
          tooltip: banner.tooltip,
          nowMs: hooks.nowMs,
          continuation: {
            kind: "spell-area-save",
            casterId: actor.id,
            targetId: victim.id,
            spellId: spell.id,
            spellName: spell.name,
            spellLevel: spell.level,
            school: spell.school,
            saveType: "ref",
            dc,
            onSave: "partial",
            evasionEligible: true,
            damageType: "magic",
            rolledDice: rolled.dice.map((d) => ({ ...d })),
            primaryDamage: baseDmg,
            secondaryDamage: 0,
            sourceLabelPt: "luz solar",
            cl,
            rulesVersion,
            p6AreaMechanic: "sunburst",
            p6DestroySunlightUndead: destroySunlightUndead,
          },
        });
        continue;
      }

      const saved = hooks.spellSaveFn(
        state,
        castActor,
        victim,
        spell.level,
        "ref",
        rng,
        spell.school,
        { sourceLabel: spell.name, halfOnSave: true, evasionEligible: true },
      );
      applyP6SunburstOutcomeToTarget({
        state,
        casterId: actor.id,
        target: victim,
        spellName: spell.name,
        cl,
        rulesVersion,
        saved,
        baseDamage: baseDmg,
        rolledDice: rolled.dice,
        destroySunlightUndead,
        logFn: hooks.logFn,
        hurtFn: hooks.hurtFn,
        listedHpFn: hooks.listedHpFn,
      });
    }
    return;
  }

  // 7. Freezing Sphere (explosão imediata 10 pés Longo, 1d6/NC máx. 15d6 frio; 1d8/NC máx. 15d8 elemental da água)
  if (mechanic === "freezing-sphere") {
    const focus = state.combatants.find((c) => c.id === action.targetId) ?? null;
    const focusPos = hooks.focusPosition ?? action.destination ?? focus?.position;
    const focusElev =
      hooks.focusElevationFeet ??
      action.destinationElevationFeet ??
      (focus ? combatantElevationFeet(state.map, focus) : focusPos ? elevationAt(state.map, focusPos) : 0);
    if (!focusPos) throw new Error("Alvo inválido");

    const victims = collectP6AreaDamageVictims(state, actor, focus, spell, {
      focusPosition: focusPos,
      focusElevationFeet: focusElev,
      snapshotTargetIds: hooks.snapshotTargetIds,
    });
    const diceCount = computeFreezingSphereDiceCount(cl);
    let sharedD6: { dice: DieRoll[]; total: number } | null = null;
    let sharedD8: { dice: DieRoll[]; total: number } | null = null;
    const getD6 = () => (sharedD6 ??= rollNdS(rng, diceCount, 6));
    const getD8 = () => (sharedD8 ??= rollNdS(rng, diceCount, 8));

    for (const victim of victims) {
      if (victim.id !== actor.id && victim.team !== actor.team) {
        hooks.breakCharmOnHostileActFn(state, actor, victim);
      }
      if (hasAntimagicSuppressionAt(state, victim)) {
        hooks.logFn({
          type: "info",
          actorId: actor.id,
          targetId: victim.id,
          message: `Campo Antimagia protege ${victim.name} contra ${spell.name}.`,
        });
        continue;
      }
      if (hooks.spellResistedFn(state, castActor, victim, rng, true, spell.id)) continue;

      const rolled = isWaterElementalUnit(victim) ? getD8() : getD6();
      const blinkMult = blinkAreaDamageMultiplier(state, victim, "cold");
      const baseDmg = blinkMult < 1 ? Math.floor(rolled.total * blinkMult) : rolled.total;

      if (
        !isHiddenFromCaster(victim) &&
        state.interactiveRolls?.enabled &&
        shouldPromptInteractiveRollForCombatant(state, victim)
      ) {
        const dc = hooks.spellDcFn(castActor, spell.level, spell.school);
        const saveCtx: SaveContext = {
          source: "spell",
          school: spell.school,
          sourceLabel: spell.name,
          halfOnSave: true,
          evasionEligible: true,
          magicCircleEvilBonus: magicCircleEvilBonus(state, victim, castActor),
        };
        const imm = immunityReasonForSave(victim, saveCtx);
        if (imm) {
          hooks.logFn({
            type: "save",
            actorId: actor.id,
            targetId: victim.id,
            saveType: "ref",
            dc,
            message: `${victim.name} é imune (${imm}).`,
          });
          continue;
        }
        const bd = effectiveSaveBreakdown(victim, "ref", saveCtx);
        const banner = hooks.saveBannerTextFn("ref", spell.name, "spell");
        enqueuePendingRoll(state.interactiveRolls, {
          groupId,
          kind: "save",
          subkind: "ref",
          actor: victim,
          dieSides: 20,
          bonus: bd.total,
          modifiers: bd.modifiers,
          dc,
          saveType: "ref",
          sourceActorId: actor.id,
          sourceActorName: actor.name,
          sourceRef: spell.id,
          title: banner.title,
          narrative: banner.narrative,
          tooltip: banner.tooltip,
          nowMs: hooks.nowMs,
          continuation: {
            kind: "spell-area-save",
            casterId: actor.id,
            targetId: victim.id,
            spellId: spell.id,
            spellName: spell.name,
            spellLevel: spell.level,
            school: spell.school,
            saveType: "ref",
            dc,
            onSave: "half",
            evasionEligible: true,
            damageType: "cold",
            rolledDice: rolled.dice.map((d) => ({ ...d })),
            primaryDamage: baseDmg,
            secondaryDamage: 0,
            sourceLabelPt: "frio",
            cl,
            rulesVersion,
          },
        });
        continue;
      }

      const saved = hooks.spellSaveFn(
        state,
        castActor,
        victim,
        spell.level,
        "ref",
        rng,
        spell.school,
        { sourceLabel: spell.name, halfOnSave: true, evasionEligible: true },
      );
      const ev = applyReflexDamageWithEvasion(baseDmg, saved, victim, true);
      const evasionNote =
        ev.evasionApplied === "evasion"
          ? " (Evasão)"
          : ev.evasionApplied === "improved-evasion"
            ? " (Evasão Aprimorada)"
            : "";
      const dealt =
        ev.damage > 0
          ? hooks.hurtFn(state, victim, ev.damage, { damageType: "cold", ignoreDr: true })
          : 0;
      hooks.logFn({
        type: "damage",
        actorId: actor.id,
        targetId: victim.id,
        attackKind: "ranged-touch",
        dice: rolled.dice.map((d) => ({ ...d })),
        bonus: ev.damage - sumDice(rolled.dice),
        total: ev.damage,
        dealt,
        message:
          ev.damage === 0 && evasionNote
            ? `${victim.name} esquiva totalmente de ${spell.name}${evasionNote} (0 de dano).`
            : `${damageText({ name: victim.name, amount: dealt, source: "frio", hp: hooks.listedHpFn(victim) })}${evasionNote}`,
      });
    }
    return;
  }
}
