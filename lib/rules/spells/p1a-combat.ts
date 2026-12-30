import { shrinkGrowthAtCurrentPosition, ENLARGE_PERSON_EFFECT } from "./enlarge-person/lifecycle";
import { clericAlignmentDescriptorError } from "../combat/artifact-substitution";
import { applyActiveEffect, hasCondition, syncVitalConditions } from "../conditions";
import { syncLegacyCombatantBuffFields } from "../stat-breakdowns";
import { P6_MASS_CON_EFFECT_ID } from "../effect-duration";
import { reconcileMassConHp } from "./p6-mass-buffs/con-hp-ledger";
import { combatDistanceFeet } from "../terrain";
import { findValidTransformationAnchor } from "../transformation";
import type {
  ActiveEffect,
  CombatAction,
  CombatEvent,
  CombatRuleVersion,
  CombatState,
  Combatant,
  EnergyProtectionType,
} from "../types";
import type { SpellDef } from "./catalog";
import type { SpellEffectFamily } from "./effects";
import { metamagicDuration } from "./metamagic";
import {
  ENERGY_PROTECTION_LABEL_PT,
  computeProtectionFromEnergyPool,
  computeResistEnergyAmount,
  computeRighteousMightDr,
  computeStoneskinPool,
  findActiveSizeGrowthEffect,
  isEnergyProtectionType,
  listEligibleManufacturedWeapons,
  listEligibleNaturalWeapons,
  naturalReachForTallSize,
  nextLargerSize,
  validateSpellImmunitySelection,
} from "./p1a-rules";
import { computeSpellRangeFeet } from "./runtime-contract";

type BuffSpellEffect = Extract<SpellEffectFamily, { kind: "buff" }>;

function isLivingCreature(target: Pick<Combatant, "undead" | "construct" | "creatureType">): boolean {
  if (target.undead || target.construct) return false;
  const type = target.creatureType ?? "";
  return !/\b(?:undead|construct)\b/i.test(type);
}

/**
 * Validação de elegibilidade de alvo e parâmetros específica do lote P1A,
 * usada tanto em `getLegalActions` quanto em `applyAction` / `resolvePreparedSceneBuff`.
 */
export function p1aSpellTargetEligibilityError(
  actor: Combatant,
  target: Combatant,
  spell: SpellDef,
  effect: BuffSpellEffect,
  casterLevel: number,
  action?: Partial<
    Pick<
      CombatAction,
      "energyType" | "targetWeaponId" | "magicFangMode" | "spellImmunityIds"
    >
  >,
): string | null {
  const mech = effect.p1aMechanic;
  if (!mech) return null;
  const cl = Math.max(1, Math.floor(casterLevel));

  switch (mech) {
    case "magic-weapon":
    case "magic-weapon-greater": {
      if (mech === "magic-weapon-greater" && cl < 4) {
        return `${spell.name} requer nível de conjurador 4 ou superior (+1 a cada 4 NC).`;
      }
      const eligible = listEligibleManufacturedWeapons(target);
      if (eligible.length === 0) {
        return `${spell.name} exige uma arma manufaturada equipada (ou golpe desarmado de Monge); não afeta armas naturais.`;
      }
      if (action?.targetWeaponId && !eligible.some((atk) => atk.id === action.targetWeaponId)) {
        return `${spell.name}: a arma selecionada não é elegível em ${target.name}.`;
      }
      return null;
    }

    case "magic-fang":
    case "magic-fang-greater": {
      if (!isLivingCreature(target)) {
        return `${spell.name} só afeta criaturas vivas (não afeta mortos-vivos nem constructos).`;
      }
      const eligible = listEligibleNaturalWeapons(target);
      if (eligible.length === 0) {
        return `${spell.name} exige ao menos uma arma natural ou golpe desarmado em ${target.name}.`;
      }
      if (mech === "magic-fang-greater" && action?.magicFangMode === "single" && cl < 4) {
        return `${spell.name} em arma natural única requer nível de conjurador 4 ou superior (use o modo todas as armas naturais para +1).`;
      }
      if (
        action?.targetWeaponId &&
        action.magicFangMode !== "all" &&
        !eligible.some((atk) => atk.id === action.targetWeaponId)
      ) {
        return `${spell.name}: o ataque natural selecionado não é elegível em ${target.name}.`;
      }
      return null;
    }

    case "righteous-might": {
      if (target.id !== actor.id) {
        return `${spell.name} tem alcance Pessoal e só afeta o próprio conjurador.`;
      }
      if(target.activeEffects?.some(e=>e.effectSpecId===ENLARGE_PERSON_EFFECT))return "Aumentos mágicos de tamanho não se acumulam.";
      return null;
    }

    case "protection-from-evil": {
      if (spell.descriptors?.length) {
        const alignErr = clericAlignmentDescriptorError(
          actor.alignment,
          actor.deityId,
          spell.descriptors,
        );
        if (alignErr) return alignErr;
      }
      return null;
    }

    case "resist-energy":
    case "protection-from-energy": {
      if (action?.energyType !== undefined && !isEnergyProtectionType(action.energyType)) {
        return `${spell.name} exige energia válida (ácido, frio, eletricidade, fogo ou sônico).`;
      }
      return null;
    }

    case "stoneskin":
      return null;

    case "shield-other": {
      if (target.id === actor.id) {
        return `${spell.name} exige outro aliado voluntário (nunca o próprio conjurador).`;
      }
      if (target.team !== actor.team) {
        return `${spell.name} só pode ser conjurada sobre um aliado voluntário.`;
      }
      return null;
    }

    case "death-ward": {
      if (!isLivingCreature(target)) {
        return `${spell.name} exige uma criatura viva.`;
      }
      return null;
    }

    case "freedom-of-movement":
      return null;

    case "spell-immunity": {
      const check = validateSpellImmunitySelection(action?.spellImmunityIds, cl);
      if (!check.ok) return check.error;
      return null;
    }
  }
}

export function resolveP1aBuffEffect(input: {
  state: CombatState;
  actor: Combatant;
  primaryTarget: Combatant;
  spell: SpellDef;
  effect: BuffSpellEffect;
  action: CombatAction;
  cl: number;
  durationRounds: number;
  durationKind: ActiveEffect["durationKind"];
  rulesVersion: CombatRuleVersion;
  logFn: (event: Omit<CombatEvent, "seq">) => void;
}): void {
  const {
    state,
    actor,
    primaryTarget,
    spell,
    effect,
    action,
    cl,
    durationRounds,
    durationKind,
    rulesVersion,
    logFn,
  } = input;

  const mech = effect.p1aMechanic;
  if (!mech) return;

  const eligErr = p1aSpellTargetEligibilityError(actor, primaryTarget, spell, effect, cl, action);
  if (eligErr) throw new Error(eligErr);

  const durFields = metamagicDuration(durationRounds, durationKind, action.metamagic);

  switch (mech) {
    case "magic-weapon":
    case "magic-weapon-greater": {
      const eligible = listEligibleManufacturedWeapons(primaryTarget);
      const weapon =
        (action.targetWeaponId
          ? eligible.find((atk) => atk.id === action.targetWeaponId)
          : undefined) ?? eligible[0]!;
      const bonus = mech === "magic-weapon" ? 1 : Math.min(5, Math.floor(cl / 4));
      applyActiveEffect(primaryTarget, {
        id: `eff-${spell.id}-${weapon.id}-${primaryTarget.id}-${state.round}-${state.log.length}`,
        effectSpecId: `spell:${spell.id}:${weapon.id}`,
        rulesVersion,
        sourceActorId: actor.id,
        appliedRound: state.round,
        ...durFields,
        sourceLabel: "Magia",
        conditions: [],
        label: `${effect.label} (${weapon.name} +${bonus})`,
        casterLevel: cl,
        dispellable: true,
        school: spell.school,
        bonusType: "enhancement",
        attackBonus: bonus,
        weaponDamageBonus: bonus,
        weaponEnhancementScope: "manufactured",
        weaponTargetAttackId: weapon.id,
        makesWeaponMagical: true,
      });
      logFn({
        type: "buff",
        actorId: actor.id,
        targetId: primaryTarget.id,
        message: `${primaryTarget.name} recebe ${effect.label} em ${weapon.name} (+${bonus} melhoria, arma mágica).`,
      });
      return;
    }

    case "magic-fang":
    case "magic-fang-greater": {
      const eligible = listEligibleNaturalWeapons(primaryTarget);
      const mode: "single" | "all" =
        mech === "magic-fang"
          ? "single"
          : action.magicFangMode ?? (cl >= 4 ? "single" : "all");

      if (mode === "all") {
        applyActiveEffect(primaryTarget, {
          id: `eff-${spell.id}-all-${primaryTarget.id}-${state.round}-${state.log.length}`,
          effectSpecId: `spell:${spell.id}:all`,
          rulesVersion,
          sourceActorId: actor.id,
          appliedRound: state.round,
          ...durFields,
          sourceLabel: "Magia",
          conditions: [],
          label: `${effect.label} (todas naturais +1)`,
          casterLevel: cl,
          dispellable: true,
          school: spell.school,
          bonusType: "enhancement",
          attackBonus: 1,
          weaponDamageBonus: 1,
          weaponEnhancementScope: "natural-all",
          makesWeaponMagical: true,
        });
        logFn({
          type: "buff",
          actorId: actor.id,
          targetId: primaryTarget.id,
          message: `${primaryTarget.name} recebe ${effect.label} em todas as armas naturais (+1 melhoria, mágicas).`,
        });
        return;
      }

      const weapon =
        (action.targetWeaponId
          ? eligible.find((atk) => atk.id === action.targetWeaponId)
          : undefined) ?? eligible[0]!;
      const bonus = mech === "magic-fang" ? 1 : Math.min(5, Math.floor(cl / 4));
      applyActiveEffect(primaryTarget, {
        id: `eff-${spell.id}-${weapon.id}-${primaryTarget.id}-${state.round}-${state.log.length}`,
        effectSpecId: `spell:${spell.id}:${weapon.id}`,
        rulesVersion,
        sourceActorId: actor.id,
        appliedRound: state.round,
        ...durFields,
        sourceLabel: "Magia",
        conditions: [],
        label: `${effect.label} (${weapon.name} +${bonus})`,
        casterLevel: cl,
        dispellable: true,
        school: spell.school,
        bonusType: "enhancement",
        attackBonus: bonus,
        weaponDamageBonus: bonus,
        weaponEnhancementScope: "natural-single",
        weaponTargetAttackId: weapon.id,
        makesWeaponMagical: true,
      });
      logFn({
        type: "buff",
        actorId: actor.id,
        targetId: primaryTarget.id,
        message: `${primaryTarget.name} recebe ${effect.label} em ${weapon.name} (+${bonus} melhoria, arma natural mágica).`,
      });
      return;
    }

    case "righteous-might": {
      const dr = computeRighteousMightDr(actor, cl);
      const existingSame = (actor.activeEffects ?? []).find(
        (e) => e.effectSpecId === effect.effectId,
      );
      const existingOtherGrowth = (actor.activeEffects ?? []).find(
        (e) => e.effectSpecId !== effect.effectId && Boolean(e.sizeGrowthSnapshot),
      );

      let snapshot: NonNullable<ActiveEffect["sizeGrowthSnapshot"]>;
      let spaceNote = "";

      if (existingSame?.sizeGrowthSnapshot) {
        // Recasting refreshes duration without double-growing size or double-granting bonus HP.
        snapshot = { ...existingSame.sizeGrowthSnapshot };
        spaceNote = snapshot.constrainedSpace
          ? " (espaço restrito — tamanho preservado)"
          : ` (tamanho ${snapshot.newSize} mantido)`;
      } else {
        const previousSize = actor.size;
        const previousReachFeet = actor.reachFeet;
        const previousPosition = { ...actor.position };
        const desiredSize = nextLargerSize(previousSize);
        let newSize = previousSize;
        let newReachFeet = previousReachFeet;
        let constrainedSpace = false;

        if (existingOtherGrowth || !desiredSize) {
          constrainedSpace = true;
          spaceNote = existingOtherGrowth
            ? " (efeitos mágicos de aumento de tamanho não acumulam)"
            : " (já no tamanho máximo)";
        } else {
          const anchor = findValidTransformationAnchor(state, actor, desiredSize, actor.position);
          if (!anchor) {
            constrainedSpace = true;
            spaceNote = " (espaço insuficiente: crescimento físico contido sem teletransporte)";
          } else {
            actor.size = desiredSize;
            actor.position = { ...anchor };
            newSize = desiredSize;
            newReachFeet = Math.max(previousReachFeet, naturalReachForTallSize(desiredSize));
            actor.reachFeet = newReachFeet;
            spaceNote = ` (${previousSize} → ${newSize}, alcance ${Math.round(newReachFeet * 0.3)} m)`;
          }
        }

        // +2 bônus de tamanho em CON (+1 mod. CON = +1 PV/DV) — errata PHB 3.5 (02/06/2006, p. 273).
        const noCon = Boolean(actor.hasNoConScore || actor.undead || actor.construct);
        const bonusHpGranted = noCon ? 0 : Math.max(1, Math.floor(actor.level || 1));
        if (bonusHpGranted > 0) {
          actor.maxHp += bonusHpGranted;
          actor.hp += bonusHpGranted;
        }
        snapshot = {
          previousSize,
          newSize,
          previousReachFeet,
          newReachFeet,
          previousPosition,
          constrainedSpace,
          bonusHpGranted,
        };
      }

      applyActiveEffect(actor, {
        id: `eff-${spell.id}-${actor.id}-${state.round}-${state.log.length}`,
        effectSpecId: effect.effectId,
        rulesVersion,
        sourceActorId: actor.id,
        appliedRound: state.round,
        ...durFields,
        sourceLabel: "Magia",
        conditions: [],
        label: effect.label,
        casterLevel: cl,
        dispellable: true,
        school: spell.school,
        abilitySizeBonus: { str: 4, con: 2 },
        naturalArmorBonus: 2,
        naturalArmorBonusType: "enhancement",
        damageReductionEffect: { amount: dr.amount, bypass: dr.bypass },
        sizeGrowthSnapshot: snapshot,
      });
      logFn({
        type: "buff",
        actorId: actor.id,
        targetId: actor.id,
        message: `${actor.name} recebe ${effect.label}${spaceNote}: +4 FOR, +2 CON (tamanho), +2 armadura natural (melhoria), RD ${dr.amount}/${dr.bypass === "good" ? "bem" : "mal"}.`,
      });
      return;
    }

    case "protection-from-evil": {
      applyActiveEffect(primaryTarget, {
        id: `eff-${spell.id}-${primaryTarget.id}-${state.round}-${state.log.length}`,
        effectSpecId: effect.effectId,
        rulesVersion,
        sourceActorId: actor.id,
        appliedRound: state.round,
        ...durFields,
        sourceLabel: "Magia",
        conditions: [],
        label: effect.label,
        casterLevel: cl,
        dispellable: true,
        school: spell.school,
        protectionFromEvil: true,
      });
      logFn({
        type: "buff",
        actorId: actor.id,
        targetId: primaryTarget.id,
        message: `${primaryTarget.name} recebe ${effect.label} (+2 deflexão e +2 resistência vs Mal; suprime controle mental).`,
      });
      return;
    }

    case "resist-energy": {
      const energyType: EnergyProtectionType = action.energyType ?? "fire";
      const amount = computeResistEnergyAmount(cl);
      const labelPt = ENERGY_PROTECTION_LABEL_PT[energyType];
      applyActiveEffect(primaryTarget, {
        id: `eff-${spell.id}-${energyType}-${primaryTarget.id}-${state.round}-${state.log.length}`,
        effectSpecId: `spell:resist-energy:${energyType}`,
        rulesVersion,
        sourceActorId: actor.id,
        appliedRound: state.round,
        ...durFields,
        sourceLabel: "Magia",
        conditions: [],
        label: `${effect.label} (${labelPt} ${amount})`,
        casterLevel: cl,
        dispellable: true,
        school: spell.school,
        energyResistance: { type: energyType, amount },
      });
      logFn({
        type: "buff",
        actorId: actor.id,
        targetId: primaryTarget.id,
        message: `${primaryTarget.name} recebe ${effect.label} (${labelPt}: resistência ${amount}).`,
      });
      return;
    }

    case "protection-from-energy": {
      const energyType: EnergyProtectionType = action.energyType ?? "fire";
      const pool = computeProtectionFromEnergyPool(cl);
      const labelPt = ENERGY_PROTECTION_LABEL_PT[energyType];
      applyActiveEffect(primaryTarget, {
        id: `eff-${spell.id}-${energyType}-${primaryTarget.id}-${state.round}-${state.log.length}`,
        effectSpecId: `spell:protection-from-energy:${energyType}`,
        rulesVersion,
        sourceActorId: actor.id,
        appliedRound: state.round,
        ...durFields,
        sourceLabel: "Magia",
        conditions: [],
        label: `${effect.label} (${labelPt} · ${pool} PV)`,
        casterLevel: cl,
        dispellable: true,
        school: spell.school,
        energyAbsorption: { type: energyType, remaining: pool, max: pool },
      });
      logFn({
        type: "buff",
        actorId: actor.id,
        targetId: primaryTarget.id,
        message: `${primaryTarget.name} recebe ${effect.label} (${labelPt}: absorve até ${pool} de dano antes de Resistir a Energia).`,
      });
      return;
    }

    case "stoneskin": {
      const pool = computeStoneskinPool(cl);
      applyActiveEffect(primaryTarget, {
        id: `eff-${spell.id}-${primaryTarget.id}-${state.round}-${state.log.length}`,
        effectSpecId: effect.effectId,
        rulesVersion,
        sourceActorId: actor.id,
        appliedRound: state.round,
        ...durFields,
        sourceLabel: "Magia",
        conditions: [],
        label: `${effect.label} (RD 10/adamante · ${pool} PV)`,
        casterLevel: cl,
        dispellable: true,
        school: spell.school,
        damageReductionEffect: {
          amount: 10,
          bypass: "adamantine",
          remainingAbsorption: pool,
          maxAbsorption: pool,
        },
      });
      logFn({
        type: "buff",
        actorId: actor.id,
        targetId: primaryTarget.id,
        message: `${primaryTarget.name} recebe ${effect.label} (RD 10/adamante até absorver ${pool} de dano).`,
      });
      return;
    }

    case "shield-other": {
      const maxRangeFeet = computeSpellRangeFeet(
        { kind: "close", baseFeet: 25, perLevelFeet: 5, stepLevels: 2 },
        25,
        cl,
      );
      if (primaryTarget.wornDeflection === undefined) {
        primaryTarget.wornDeflection = primaryTarget.deflection;
      }
      primaryTarget.deflection = Math.max(primaryTarget.deflection, 1);
      applyActiveEffect(primaryTarget, {
        id: `eff-${spell.id}-${primaryTarget.id}-${state.round}-${state.log.length}`,
        effectSpecId: effect.effectId,
        rulesVersion,
        sourceActorId: actor.id,
        appliedRound: state.round,
        ...durFields,
        sourceLabel: "Magia",
        conditions: [],
        label: `${effect.label} (${actor.name})`,
        casterLevel: cl,
        dispellable: true,
        school: spell.school,
        bonusType: "resistance",
        deflectionBonus: 1,
        saveBonus: 1,
        shieldOtherLink: { casterId: actor.id, maxRangeFeet },
      });
      logFn({
        type: "buff",
        actorId: actor.id,
        targetId: primaryTarget.id,
        message: `${primaryTarget.name} recebe ${effect.label} de ${actor.name} (+1 deflexão, +1 resistência, divide dano de PV até ${Math.round(maxRangeFeet * 0.3)} m).`,
      });
      return;
    }

    case "death-ward": {
      applyActiveEffect(primaryTarget, {
        id: `eff-${spell.id}-${primaryTarget.id}-${state.round}-${state.log.length}`,
        effectSpecId: effect.effectId,
        rulesVersion,
        sourceActorId: actor.id,
        appliedRound: state.round,
        ...durFields,
        sourceLabel: "Magia",
        conditions: [],
        label: effect.label,
        casterLevel: cl,
        dispellable: true,
        school: spell.school,
        grantsDeathWard: true,
      });
      logFn({
        type: "buff",
        actorId: actor.id,
        targetId: primaryTarget.id,
        message: `${primaryTarget.name} recebe ${effect.label} (imune a efeitos de morte, dreno de energia e energia negativa).`,
      });
      return;
    }

    case "freedom-of-movement": {
      applyActiveEffect(primaryTarget, {
        id: `eff-${spell.id}-${primaryTarget.id}-${state.round}-${state.log.length}`,
        effectSpecId: effect.effectId,
        rulesVersion,
        sourceActorId: actor.id,
        appliedRound: state.round,
        ...durFields,
        sourceLabel: "Magia",
        conditions: [],
        label: effect.label,
        casterLevel: cl,
        dispellable: true,
        school: spell.school,
        grantsFreedomOfMovement: true,
      });
      logFn({
        type: "buff",
        actorId: actor.id,
        targetId: primaryTarget.id,
        message: `${primaryTarget.name} recebe ${effect.label} (imune a paralisia, teia, lentidão, terreno difícil e sucesso automático contra agarrar).`,
      });
      return;
    }

    case "spell-immunity": {
      const check = validateSpellImmunitySelection(action.spellImmunityIds, cl);
      if (!check.ok) throw new Error(check.error);
      // SRD 3.5: uma criatura só pode ter uma Imunidade à Magia ativa por vez.
      primaryTarget.activeEffects = (primaryTarget.activeEffects ?? []).filter(
        (e) => e.effectSpecId !== effect.effectId && !e.spellImmunitySpellIds?.length,
      );
      applyActiveEffect(primaryTarget, {
        id: `eff-${spell.id}-${primaryTarget.id}-${state.round}-${state.log.length}`,
        effectSpecId: effect.effectId,
        rulesVersion,
        sourceActorId: actor.id,
        appliedRound: state.round,
        ...durFields,
        sourceLabel: "Magia",
        conditions: [],
        label: `${effect.label} (${check.namesPt.join(", ")})`,
        casterLevel: cl,
        dispellable: true,
        school: spell.school,
        spellImmunitySpellIds: check.ids,
      });
      logFn({
        type: "buff",
        actorId: actor.id,
        targetId: primaryTarget.id,
        message: `${primaryTarget.name} recebe ${effect.label} contra: ${check.namesPt.join(", ")} (RM imbatível).`,
      });
      return;
    }
  }
}

/**
 * Reverte tamanho, alcance, âncora e PV temporários de CON de efeitos como Força dos Justos
 * quando expiram, são dissipados ou encerram por morte.
 */
export function revertSizeGrowthEffectsOnCombatant(
  state: CombatState,
  target: Combatant,
  removedEffects: readonly ActiveEffect[],
  logFn?: (event: Omit<CombatEvent, "seq">) => void,
): void {
  const growthEffects = removedEffects.filter((e) => Boolean(e.sizeGrowthSnapshot));
  const removedMassCon = removedEffects.filter(e => e.effectSpecId === P6_MASS_CON_EFFECT_ID);
  if (removedMassCon.length > 0) {
    const delta = reconcileMassConHp(target, removedMassCon);
    if (delta < 0) logFn?.({
      type: "info", targetId: target.id,
      message: `${target.name} perde ${-delta} PV reais concedidos pelo Vigor do Urso em Massa ao término da melhoria de Constituição.`,
    });
  }
  const standaloneConEffects = removedEffects.filter(
    (e) => e.effectSpecId !== P6_MASS_CON_EFFECT_ID && !e.sizeGrowthSnapshot && (e.conBonusHpGranted ?? 0) > 0,
  );
  for (const eff of standaloneConEffects) {
    const bonusHp = eff.conBonusHpGranted ?? 0;
    if (bonusHp <= 0) continue;
    target.maxHp = Math.max(1, target.maxHp - bonusHp);
    if (!hasCondition(target, "dead")) {
      target.hp = Math.min(target.maxHp, target.hp - bonusHp);
      syncVitalConditions(target);
    }
    logFn?.({
      type: "info",
      targetId: target.id,
      message: `${target.name} perde ${bonusHp} PV reais concedidos por ${eff.label ?? eff.effectSpecId} ao término do aumento de Constituição.`,
    });
  }
  if (growthEffects.length === 0) return;
  // Se outro efeito de crescimento ainda estiver ativo, não reverte tamanho.
  const stillGrowing = Boolean(findActiveSizeGrowthEffect(target));

  for (const eff of growthEffects) {
    const snap = eff.sizeGrowthSnapshot!;
    let reverted=true;
    if (!stillGrowing && (!snap.constrainedSpace||target.sizeGrowthRepairRequired)) {
      reverted=shrinkGrowthAtCurrentPosition(state,target,snap,logFn);
    }
    const bonusHp = snap.bonusHpGranted ?? 0;
    if (bonusHp > 0) {
      target.maxHp = Math.max(1, target.maxHp - bonusHp);
      if (!hasCondition(target, "dead")) {
        target.hp = Math.min(target.maxHp, target.hp - bonusHp);
        syncVitalConditions(target);
      }
    }
    logFn?.({
      type: "condition-end",
      actorId: target.id,
      targetId: target.id,
      message: reverted ? `${target.name} encerra ${eff.label ?? "Força dos Justos"}.` : `${target.name}: fim de ${eff.label ?? "aumento de tamanho"}; posição requer arbitragem.`,
    });
  }
}

/**
 * Encerra vínculos de Escudo no Outro quando o conjurador morreu ou saiu do alcance Curto da magia
 * (SRD 3.5: "If you and the subject of the spell move out of range of each other, the spell ends.").
 */
export function reconcileShieldOtherLinks(
  state: CombatState,
  logFn?: (event: Omit<CombatEvent, "seq">) => void,
): void {
  for (const unit of state.combatants) {
    if (!unit.activeEffects?.length) continue;
    const broken = unit.activeEffects.filter((eff) => {
      const link = eff.shieldOtherLink;
      if (!link) return false;
      const caster = state.combatants.find((c) => c.id === link.casterId);
      if (!caster || hasCondition(caster, "dead") || caster.hp <= -10) return true;
      return combatDistanceFeet(state, caster, unit) > link.maxRangeFeet;
    });
    if (broken.length === 0) continue;
    const brokenIds = new Set(broken.map((e) => e.id));
    unit.activeEffects = unit.activeEffects.filter((e) => !brokenIds.has(e.id));
    syncLegacyCombatantBuffFields(unit);
    for (const eff of broken) {
      logFn?.({
        type: "condition-end",
        targetId: unit.id,
        message: `${eff.label ?? "Escudo no Outro"} em ${unit.name} encerrou (conjurador morto ou fora do alcance Curto).`,
      });
    }
  }
}
