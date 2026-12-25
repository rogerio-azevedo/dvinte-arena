import { abilityModifier } from "./character";
import { combatantHasNoConScore } from "./ability-damage";
import { hasCondition, isHelpless } from "./conditions";
import { rollD20, rollDie, type Rng } from "./dice";
import { greenStarAdeptUnnaturalMetabolismBonus } from "./green-star-adept";
import type {
  CheckOutcome,
  CombatRuleVersion,
  Combatant,
  RollModifier,
  SaveType,
} from "./types";

export const SAVE_LABEL: Record<SaveType, string> = {
  fort: "Fortitude",
  ref: "Reflexos",
  will: "Vontade",
};

export interface SaveContext {
  source?: "spell" | "trap" | "poison" | "ability" | "disease";
  school?: string;
  descriptor?: "fear" | "sleep" | "mind-affecting" | "paralysis" | "poison" | "disease";
  sourceLabel?: string;
  halfOnSave?: boolean;
  evasionEligible?: boolean;
  immuneCreatureTypes?: string[];
  immuneRaces?: string[];
  /** Bônus de resistência condicional da aura Círculo Mágico contra o Mal (+2 vs criaturas Malignas). */
  magicCircleEvilBonus?: number;
}

export function canUseEvasion(
  target: Pick<Combatant, "evasion" | "improvedEvasion" | "armorCategory" | "conditions">,
): boolean {
  if (!target.evasion && !target.improvedEvasion) return false;
  if (isHelpless(target)) return false;
  // PHB 3.5 p.41: Evasão só funciona sem armadura ou com armadura leve.
  if (target.armorCategory === "medium" || target.armorCategory === "heavy") return false;
  return true;
}

export function immunityReasonForSave(
  target: Pick<
    Combatant,
    | "raceId"
    | "creatureType"
    | "undead"
    | "construct"
    | "freedomOfMovement"
    | "deathAndNegativeEnergyImmune"
    | "fearAuraSuppressRadiusFeet"
    | "diseaseImmune"
    | "poisonImmune"
  >,
  ctx: SaveContext = {},
): string | null {
  const creatureType = (target.creatureType ?? "").toLowerCase();
  const raceId = (target.raceId ?? "").toLowerCase();

  if (ctx.descriptor === "paralysis" && target.freedomOfMovement) {
    return "Movimentação Livre impede paralisia";
  }
  if (ctx.descriptor === "fear" && (target.fearAuraSuppressRadiusFeet ?? 0) > 0) {
    return "Estandarte do Olho da Tempestade suprime medo";
  }
  if (
    target.deathAndNegativeEnergyImmune &&
    (ctx.school === "necromancy" ||
      /morte|death|dreno|energia negativa|negative energy|inflict|infligir/i.test(
        ctx.sourceLabel ?? "",
      ))
  ) {
    return "Soulfire (imune a efeitos de morte, dreno e energia negativa)";
  }

  if (ctx.descriptor === "sleep") {
    if (target.undead) return "morto-vivo imune a sono";
    if (target.construct) return "constructo imune a sono";
    if (raceId === "elf" || raceId === "half-elf") {
      return raceId === "elf" ? "elfo imune a sono mágico" : "meio-elfo imune a sono mágico";
    }
  }
  if (ctx.descriptor === "mind-affecting" || ctx.descriptor === "fear") {
    if (target.undead) return "morto-vivo imune a efeitos mentais";
    if (target.construct) return "constructo imune a efeitos mentais";
  }
  if (ctx.descriptor === "disease" || ctx.source === "disease") {
    if (target.diseaseImmune) return "Saúde Divina (imune a doenças naturais e mágicas)";
    if (target.undead) return "morto-vivo imune a doença";
    if (target.construct) return "constructo imune a doença";
  }
  if (ctx.descriptor === "poison" || ctx.source === "poison") {
    if (target.poisonImmune) return "Corpo Divino (imune a venenos)";
    if (target.undead) return "morto-vivo imune a veneno";
    if (target.construct) return "constructo imune a veneno";
  }

  if (ctx.immuneCreatureTypes?.length) {
    for (const immuneType of ctx.immuneCreatureTypes) {
      const normalized = immuneType.toLowerCase();
      if (normalized === "undead" && (target.undead || creatureType.includes("undead"))) {
        return "morto-vivo imune";
      }
      if (normalized === "construct" && (target.construct || creatureType.includes("construct"))) {
        return "constructo imune";
      }
      if (creatureType && creatureType.includes(normalized)) {
        return `imune (${immuneType})`;
      }
    }
  }

  if (ctx.immuneRaces?.length && raceId) {
    for (const immuneRace of ctx.immuneRaces) {
      if (raceId === immuneRace.toLowerCase()) {
        return raceId === "elf" ? "elfo imune" : `imune (${immuneRace})`;
      }
    }
  }

  return null;
}

/**
 * Calcula o bônus efetivo de resistência e seus modificadores discriminados conforme D&D 3.5:
 * - Preserva partes base da ficha (`saveParts`) + ajustes de runtime (ex.: magia Resistência +1).
 * - Aplica condições dinâmicas de combate (Fúria +2 Fort/+2 Vontade moral, Fatigado −1 Ref,
 *   Enredado −2 Ref, Abalado/Assustado/Apavorado −2 em todas).
 * - Aplica bônus raciais condicionais (Anão +2 vs magia/veneno, Elfo/Meio-elfo +2 vs encantamento,
 *   Gnomo +2 vs ilusão, Halfling +2 vs medo) e Sentir Armadilhas (Ladino/Bárbaro nv 3+).
 */
export function effectiveSaveBreakdown(
  target: Combatant,
  save: SaveType,
  ctx: SaveContext = {},
): { total: number; modifiers: RollModifier[] } {
  const modifiers: RollModifier[] = [];
  const parts = target.saveParts?.[save];

  if (parts && parts.length > 0) {
    let baseSum = 0;
    for (const part of parts) {
      baseSum += part.value;
      if (part.value !== 0 || part.label === "base") {
        modifiers.push({ label: part.label, value: part.value });
      }
    }
    // Se algum buff de combate alterou target.saves[save] (ex.: magia Resistência +1), refletir o delta.
    const runtimeDelta = target.saves[save] - baseSum;
    if (runtimeDelta !== 0) {
      modifiers.push({
        label: target.feats.includes("resistance") && runtimeDelta === 1 ? "magia Resistência" : "ajuste",
        value: runtimeDelta,
      });
    }
  } else {
    modifiers.push({ label: SAVE_LABEL[save], value: target.saves[save] });
  }

  // Condições dinâmicas de combate (PHB 3.5)
  if (hasCondition(target, "raging")) {
    if (save === "fort") modifiers.push({ label: "fúria (+4 CON)", value: 2 });
    if (save === "will") modifiers.push({ label: "fúria (moral)", value: 2 });
  }
  if (hasCondition(target, "fatigued") && save === "ref") {
    modifiers.push({ label: "fatigado (−2 DES)", value: -1 });
  }
  if (hasCondition(target, "entangled") && save === "ref") {
    modifiers.push({ label: "enredado (−4 DES)", value: -2 });
  }
  if (
    hasCondition(target, "shaken") ||
    hasCondition(target, "frightened") ||
    hasCondition(target, "panicked")
  ) {
    modifiers.push({ label: "medo", value: -2 });
  }

  // Dano e dreno de atributo reduzem o modificador da resistência correspondente (respeitando criaturas sem CON).
  const saveAbility = save === "fort" ? "con" : save === "ref" ? "dex" : "wis";
  if (!(saveAbility === "con" && combatantHasNoConScore(target))) {
    const dmgAttr = Math.max(0, target.abilityDamage?.[saveAbility] ?? 0);
    const drainAttr = Math.max(0, target.abilityDrain?.[saveAbility] ?? 0);
    const totalLoss = dmgAttr + drainAttr;
    if (totalLoss > 0) {
      const baseScore = target.abilities[saveAbility] + (target.abilityBonus?.[saveAbility] ?? 0);
      const reduced = Math.max(0, baseScore - totalLoss);
      const delta = abilityModifier(reduced) - abilityModifier(baseScore);
      if (delta !== 0) {
        const label =
          dmgAttr > 0 && drainAttr > 0
            ? `dano/dreno de ${saveAbility.toUpperCase()}`
            : drainAttr > 0
              ? `dreno de ${saveAbility.toUpperCase()}`
              : `dano de atributo (${saveAbility.toUpperCase()})`;
        modifiers.push({ label, value: delta });
      }
    }
  }

  // Metabolismo Inatural (Adepto da Estrela Verde 2º/5º/8º): +2/+4/+6 vs veneno/sono/paralisia/necromancia
  const gsaMetab = greenStarAdeptUnnaturalMetabolismBonus(target.greenStarAdeptLevel ?? 0);
  if (
    gsaMetab > 0 &&
    (ctx.descriptor === "poison" ||
      ctx.descriptor === "sleep" ||
      ctx.descriptor === "paralysis" ||
      ctx.school === "necromancy")
  ) {
    modifiers.push({ label: "Metabolismo Inatural", value: gsaMetab });
  }

  // Bônus / penalidades de efeitos ativos (Bênção vs medo, Heroísmo, Velocidade, Lentidão, Perdição, Oração, Recitação).
  let moraleSaveMax = 0;
  let luckSaveMax = 0;
  let resistanceSaveMax = 0;
  let untypedSaveSum = 0;
  let activeRefBonus = 0;
  let activeFearBonus = 0;
  let hasSlow = false;
  let hasBlessEffect = false;
  for (const eff of target.activeEffects ?? []) {
    if (eff.saveBonus) {
      if (eff.saveBonus < 0) untypedSaveSum += eff.saveBonus;
      else if (eff.bonusType === "morale") moraleSaveMax = Math.max(moraleSaveMax, eff.saveBonus);
      else if (eff.bonusType === "luck") luckSaveMax = Math.max(luckSaveMax, eff.saveBonus);
      else if (eff.bonusType === "resistance") {
        resistanceSaveMax = Math.max(resistanceSaveMax, eff.saveBonus);
      } else {
        untypedSaveSum += eff.saveBonus;
      }
    }
    if (eff.refBonus) activeRefBonus += eff.refBonus;
    if (eff.fearSaveBonus) {
      activeFearBonus = Math.max(activeFearBonus, eff.fearSaveBonus);
      if (eff.effectSpecId === "spell:bless") hasBlessEffect = true;
    }
    if (eff.slowed) hasSlow = true;
  }
  const existingResistance = (target.saveParts?.[save] ?? []).reduce(
    (maxVal, part) =>
      part.label.toLowerCase().includes("resist") ? Math.max(maxVal, part.value) : maxVal,
    target.feats.includes("resistance") ? 1 : 0,
  );
  const netResistanceEffect = Math.max(0, resistanceSaveMax - existingResistance);
  const activeSaveBonus = moraleSaveMax + luckSaveMax + netResistanceEffect + untypedSaveSum;
  if (activeSaveBonus !== 0) {
    modifiers.push({ label: "efeitos ativos", value: activeSaveBonus });
  }
  if (ctx.magicCircleEvilBonus && ctx.magicCircleEvilBonus > 0) {
    const netCircleResistance = Math.max(
      0,
      ctx.magicCircleEvilBonus - Math.max(existingResistance, resistanceSaveMax),
    );
    if (netCircleResistance > 0) {
      modifiers.push({ label: "Círculo Mágico contra o Mal", value: netCircleResistance });
    }
  }
  if (save === "ref" && activeRefBonus !== 0) {
    modifiers.push({ label: "velocidade", value: activeRefBonus });
  }
  if (save === "ref" && hasSlow) {
    modifiers.push({ label: "lentidão", value: -1 });
  }
  if (ctx.descriptor === "fear") {
    const fearBonus = Math.max(
      activeFearBonus,
      !hasBlessEffect && target.feats.includes("blessed") ? 1 : 0,
    );
    if (fearBonus > 0) {
      modifiers.push({ label: "moral vs medo", value: fearBonus });
    }
  }

  // Traços raciais condicionais (PHB 3.5)
  const raceId = (target.raceId ?? "").toLowerCase();
  if (raceId === "dwarf") {
    if (ctx.source === "poison" || ctx.descriptor === "poison") {
      modifiers.push({ label: "anão vs veneno", value: 2 });
    } else if (ctx.source === "spell") {
      modifiers.push({ label: "anão vs magia", value: 2 });
    }
  }
  if ((raceId === "elf" || raceId === "half-elf") && ctx.school === "enchantment") {
    modifiers.push({ label: "ancestralidade élfica vs encantamento", value: 2 });
  }
  if (raceId === "gnome" && ctx.school === "illusion") {
    modifiers.push({ label: "gnomo vs ilusão", value: 2 });
  }
  if (raceId === "halfling" && ctx.descriptor === "fear") {
    modifiers.push({ label: "halfling vs medo", value: 2 });
  }

  // Sentir Armadilhas (PHB 3.5 p.41/p.25: Ladino ou Bárbaro a partir do 3º nível, +1 a cada 3 níveis)
  if (
    ctx.source === "trap" &&
    save === "ref" &&
    (target.classId === "rogue" || target.classId === "barbarian") &&
    target.level >= 3
  ) {
    const trapSense = Math.floor(target.level / 3);
    if (trapSense > 0) {
      modifiers.push({ label: "Sentir Armadilhas", value: trapSense });
    }
  }

  const total = modifiers.reduce((sum, item) => sum + item.value, 0);
  return { total, modifiers };
}

export function resolveSavingThrow(
  rng: Rng,
  target: Combatant,
  save: SaveType,
  dc: number,
  ctx: SaveContext = {},
  opts: {
    actorId?: string;
    naturalAuto?: boolean;
    rulesVersion?: CombatRuleVersion;
    dynamic?: boolean;
  } = {},
): {
  passed: boolean;
  immune: boolean;
  immuneReason?: string;
  roll?: number;
  bonus: number;
  total: number;
  natural?: 1 | 20;
  modifiers: RollModifier[];
  outcome: CheckOutcome;
} {
  const sourceLabel = ctx.sourceLabel ?? SAVE_LABEL[save];
  const immuneReason = opts.dynamic !== false ? immunityReasonForSave(target, ctx) : null;
  if (immuneReason) {
    const outcome: CheckOutcome = {
      kind: "save",
      saveType: save,
      actorId: opts.actorId ?? target.id,
      targetId: target.id,
      sourceLabel,
      dice: [],
      bonus: 0,
      modifiers: [],
      total: 0,
      dc,
      status: "immune",
      appliedSummary: immuneReason,
      rulesVersion: opts.rulesVersion,
    };
    return {
      passed: true,
      immune: true,
      immuneReason,
      bonus: 0,
      total: 0,
      modifiers: [],
      outcome,
    };
  }

  const breakdown =
    opts.dynamic === false
      ? { total: target.saves[save], modifiers: [{ label: SAVE_LABEL[save], value: target.saves[save] }] }
      : effectiveSaveBreakdown(target, save, ctx);

  const roll = rollD20(rng);
  const total = roll + breakdown.total;
  const naturalAuto = opts.naturalAuto !== false;
  const natural: 1 | 20 | undefined = roll === 1 ? 1 : roll === 20 ? 20 : undefined;
  const passed = naturalAuto
    ? roll !== 1 && (roll === 20 || total >= dc)
    : total >= dc;

  const outcome: CheckOutcome = {
    kind: "save",
    saveType: save,
    actorId: opts.actorId ?? target.id,
    targetId: target.id,
    sourceLabel,
    dice: [{ sides: 20, value: roll }],
    bonus: breakdown.total,
    modifiers: breakdown.modifiers,
    total,
    dc,
    ...(natural && naturalAuto ? { natural } : {}),
    status: passed ? "success" : "fail",
    rulesVersion: opts.rulesVersion,
  };

  return {
    passed,
    immune: false,
    roll,
    bonus: breakdown.total,
    total,
    natural: naturalAuto ? natural : undefined,
    modifiers: breakdown.modifiers,
    outcome,
  };
}

export function applyReflexDamageWithEvasion(
  baseDamage: number,
  passed: boolean,
  target: Pick<Combatant, "evasion" | "improvedEvasion" | "armorCategory" | "conditions">,
  evasionEligible = true,
): { damage: number; evasionApplied?: "evasion" | "improved-evasion" } {
  if (evasionEligible && canUseEvasion(target)) {
    if (passed) {
      return { damage: 0, evasionApplied: target.improvedEvasion ? "improved-evasion" : "evasion" };
    }
    if (target.improvedEvasion) {
      return { damage: Math.floor(baseDamage / 2), evasionApplied: "improved-evasion" };
    }
  }
  return { damage: passed ? Math.floor(baseDamage / 2) : baseDamage };
}

/**
 * PHB 3.5 p.119: personagem morrendo (-1 a -9 PV) rola d% por rodada com 10% de chance de estabilizar.
 */
export function resolveDyingStabilizeCheck(
  rng: Rng,
  actor: Combatant,
  rulesVersion: CombatRuleVersion = "checks-v3",
): { stabilized: boolean; roll: number; outcome: CheckOutcome } {
  const roll = rollDie(rng, 100);
  const stabilized = roll <= 10;
  const outcome: CheckOutcome = {
    kind: "special",
    subkind: "dying-stabilize",
    actorId: actor.id,
    targetId: actor.id,
    sourceLabel: "Estabilização (10%)",
    dice: [{ sides: 100, value: roll }],
    bonus: 0,
    modifiers: [],
    total: roll,
    dc: 10,
    status: stabilized ? "success" : "fail",
    appliedSummary: stabilized ? "Estabilizou" : "Perde 1 PV",
    rulesVersion,
  };
  return { stabilized, roll, outcome };
}

/**
 * PHB 3.5 p.119: aliado adjacente realiza teste de Cura (CD 15) para estabilizar personagem morrendo.
 */
export function resolveHealStabilizeCheck(
  rng: Rng,
  healer: Combatant,
  target: Combatant,
  rulesVersion: CombatRuleVersion = "checks-v3",
): { stabilized: boolean; roll: number; bonus: number; total: number; outcome: CheckOutcome } {
  const dc = 15;
  const bonus =
    typeof healer.heal === "number" && Number.isFinite(healer.heal)
      ? healer.heal
      : abilityModifier(healer.abilities.wis);
  const roll = rollD20(rng);
  const total = roll + bonus;
  const stabilized = total >= dc;
  const outcome: CheckOutcome = {
    kind: "skill",
    subkind: "heal-stabilize",
    actorId: healer.id,
    targetId: target.id,
    sourceLabel: `Cura para estabilizar ${target.name}`,
    dice: [{ sides: 20, value: roll }],
    bonus,
    modifiers: [{ label: "Cura", value: bonus }],
    total,
    dc,
    status: stabilized ? "success" : "fail",
    appliedSummary: stabilized ? `${target.name} estabilizado` : "Não estabilizou",
    rulesVersion,
  };
  return { stabilized, roll, bonus, total, outcome };
}
