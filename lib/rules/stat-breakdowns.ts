import {spikesSuppressionReason} from "./spells/spikes-runtime";
import {suppressedDefensiveSpellEffects} from "./spells/defensive-amf";
import { defendingValue,mercifulActive } from "./equipment-property-runtime/weapon-v9-runtime";
import { weaponRangeIncrement } from "./equipment-property-runtime/weapon-v7-riders";
import { reconcileTemporaryHpSources } from "./temporary-hp";
import { effectiveBab } from "./base-attack";
import {
  SIZE_AC_MOD,
  SIZE_ATTACK_MOD,
  abilityModifier,
  armorClass,
  iterativePenalties,
  sizeFootprintSquares,
} from "./character";
import {
  BONUS_TYPE_LABEL_PT,
  effectiveAbilityBreakdown,
  effectiveAbilityScoreFast,
  type AbilityBreakdownCombatant,
  type AbilityBreakdownResult,
  type BonusTypeTag,
  type ContributionStatus,
  type ModifierContribution,
} from "./ability-breakdown";
import { hasCondition, isHelpless } from "./conditions";
import { getBestFlightCapability } from "./flight";
import {
  doesWeaponEffectApplyToAttack,
  effectiveAttackReachFeet,
  hasFreedomOfMovement,
  isMasterworkAttack,
} from "./spells/p1a-rules";
import { activeNegativeLevels } from "./spells/p1b-rules";
import { applyBlinkSpeedReduction, hasActiveBlink } from "./spells/p2-rules";
import { combatDistanceFeet, hasCombatantLineOfEffect } from "./terrain";
import { isVisionEffectActive, visionMagicSuppressedAt } from "./vision-magic";
import {
  expertiseValue,
  finesseAbility,
  hasFeat,
  powerAttackDamageBonus,
  powerAttackValue,
} from "./combat/feats";
import {
  getCombatantNaturalAttackEnhancement,
  getWildShapeEquipmentState,
} from "./wild-shape-equipment";
import type {
  ActiveEffect,
  AttackKind,
  AttackProfile,
  CombatState,
  Combatant,
} from "./types";

export {
  BONUS_TYPE_LABEL_PT,
  effectiveAbilityBreakdown,
  type AbilityBreakdownCombatant,
  type AbilityBreakdownResult,
  type BonusTypeTag,
  type ContributionStatus,
  type ModifierContribution,
};

function effectLabel(eff: ActiveEffect, fallback: string): string {
  return eff.label?.trim() || fallback;
}

function hasAlignmentSubtype(
  creatureType: string | undefined,
  positivePattern: RegExp,
  negatedPattern: RegExp,
): boolean {
  if (!creatureType) return false;
  return positivePattern.test(creatureType) && !negatedPattern.test(creatureType);
}

function bearerFitsInEmanation(
  unit: Pick<Combatant, "size">,
  radiusFeet: number,
): boolean {
  return sizeFootprintSquares(unit.size) * 5 <= radiusFeet * 2;
}

function isEvilTarget(
  c: Pick<Combatant, "alignment" | "undead" | "creatureType"> | null | undefined,
): boolean {
  if (!c) return false;
  if (c.alignment?.endsWith("M")) return true;
  if (!c.alignment && c.undead) return true;
  return hasAlignmentSubtype(
    c.creatureType,
    /\bevil\b|malign/i,
    /\b(?:non|not|n[aã]o)[-\s]*(?:evil|malign)/i,
  );
}

/**
 * Verifica se o combatente está dentro de uma aura ativa de Círculo Mágico contra o Mal (10 pés / 3 m)
 * de si mesmo ou de qualquer portador: a emanação beneficia todas as criaturas
 * na área com linha de efeito, não apenas aliados.
 */
export function findActiveMagicCircleAgainstEvil(
  state: CombatState | undefined,
  target: Combatant,
): { active: boolean; sourceLabelPt?: string; sourceEffectId?: string } {
  if (state && visionMagicSuppressedAt(state, target)) return { active: false };
  const own = (target.activeEffects ?? []).find(
    (e) => isVisionEffectActive(e) && (e.magicCircleAgainstEvilRadiusFeet ?? 0) > 0,
  );
  if (own) {
    return {
      active: true,
      sourceLabelPt: effectLabel(own, "Círculo Mágico contra o Mal"),
      sourceEffectId: own.id,
    };
  }
  const ownProt = (target.activeEffects ?? []).find((e) => e.protectionFromEvil && isVisionEffectActive(e));
  if (ownProt) {
    return {
      active: true,
      sourceLabelPt: effectLabel(ownProt, "Proteção contra o Mal"),
      sourceEffectId: ownProt.id,
    };
  }
  if (!state) return { active: false };
  for (const unit of state.combatants) {
    if (unit.id === target.id) continue;
    if (hasCondition(unit, "dead") || unit.hp <= -10 || visionMagicSuppressedAt(state, unit)) continue;
    for (const eff of unit.activeEffects ?? []) {
      const radius = eff.magicCircleAgainstEvilRadiusFeet;
      if (!radius || radius <= 0 || !isVisionEffectActive(eff)) continue;
      if (!bearerFitsInEmanation(unit, radius)) continue;
      if (combatDistanceFeet(state, unit, target) <= radius && hasCombatantLineOfEffect(state, unit, target)) {
        return {
          active: true,
          sourceLabelPt: `${effectLabel(eff, "Círculo Mágico contra o Mal")} (${unit.name})`,
          sourceEffectId: eff.id,
        };
      }
    }
  }
  return { active: false };
}

function matchesAlignmentPole(
  c: Pick<Combatant, "alignment" | "undead" | "creatureType"> | null | undefined,
  pole: "chaos" | "evil" | "good" | "law",
): boolean {
  if (!c) return false;
  switch (pole) {
    case "evil":
      return isEvilTarget(c);
    case "good":
      if (c.alignment?.endsWith("B")) return true;
      return hasAlignmentSubtype(
        c.creatureType,
        /\bgood\b|bondos/i,
        /\b(?:non|not|n[aã]o)[-\s]*(?:good|bondos)/i,
      );
    case "chaos":
      if (c.alignment?.startsWith("C")) return true;
      return hasAlignmentSubtype(
        c.creatureType,
        /\bchaotic\b|ca[oó]tic/i,
        /\b(?:non|not|n[aã]o)[-\s]*(?:chaotic|ca[oó]tic)/i,
      );
    case "law":
      if (c.alignment?.startsWith("L")) return true;
      return hasAlignmentSubtype(
        c.creatureType,
        /\blawful\b|leal|ordeir/i,
        /\b(?:non|not|n[aã]o)[-\s]*(?:lawful|leal|ordeir)/i,
      );
  }
}

export function findActiveAlignmentWardForPole(
  state: CombatState | undefined,
  target: Combatant,
  pole: "chaos" | "evil" | "good" | "law",
): { active: boolean; sourceLabelPt?: string; sourceEffectId?: string } {
  if (state && visionMagicSuppressedAt(state, target)) return { active: false };
  if (pole === "evil") {
    const legacy = findActiveMagicCircleAgainstEvil(state, target);
    if (legacy.active) return legacy;
  }
  const ownWard = (target.activeEffects ?? []).find((e) => isVisionEffectActive(e) && e.alignmentWard?.pole === pole);
  if (ownWard) {
    return {
      active: true,
      sourceLabelPt: effectLabel(ownWard, `Proteção/Círculo (${pole})`),
      sourceEffectId: ownWard.id,
    };
  }
  if (!state) return { active: false };
  for (const unit of state.combatants) {
    if (unit.id === target.id) continue;
    if (hasCondition(unit, "dead") || unit.hp <= -10) continue;
    if (visionMagicSuppressedAt(state, unit)) continue;
    for (const eff of unit.activeEffects ?? []) {
      if (!isVisionEffectActive(eff) || eff.alignmentWard?.pole !== pole || eff.alignmentWard.radiusFeet <= 0) continue;
      if (!bearerFitsInEmanation(unit, eff.alignmentWard.radiusFeet)) continue;
      if (
        combatDistanceFeet(state, unit, target) <= eff.alignmentWard.radiusFeet &&
        hasCombatantLineOfEffect(state, unit, target)
      ) {
        return {
          active: true,
          sourceLabelPt: `${effectLabel(eff, `Círculo Mágico (${pole})`)} (${unit.name})`,
          sourceEffectId: eff.id,
        };
      }
    }
  }
  return { active: false };
}

export function findMatchingAlignmentWardForCombatant(
  state: CombatState | undefined,
  target: Combatant,
  source: Combatant | null | undefined,
): {
  active: boolean;
  bonus: 0 | 2;
  pole?: "chaos" | "evil" | "good" | "law";
  sourceLabelPt?: string;
  sourceEffectId?: string;
} {
  if (!source) return { active: false, bonus: 0 };
  for (const pole of ["evil", "chaos", "good", "law"] as const) {
    if (matchesAlignmentPole(source, pole)) {
      const ward = findActiveAlignmentWardForPole(state, target, pole);
      if (ward.active) {
        return {
          active: true,
          bonus: 2,
          pole,
          sourceLabelPt: ward.sourceLabelPt,
          sourceEffectId: ward.sourceEffectId,
        };
      }
    }
  }
  return { active: false, bonus: 0 };
}

export function magicCircleEvilBonusForCombatant(
  state: CombatState | undefined,
  target: Combatant,
  source: Combatant | null | undefined,
): number {
  return findMatchingAlignmentWardForCombatant(state, target, source).bonus;
}

export interface ActiveEffectAcDelta {
  dodgeBonus: number;
  luckBonus: number;
  deflectionBonus: number;
  naturalArmorBonus: number;
  naturalArmorEnhancement: number;
  naturalArmorBaseOverride: number;
  armorBonus: number;
  shieldBonus: number;
  armorEnhancementBonus: number;
  shieldEnhancementBonus: number;
  penalty: number;
}

export function activeEffectAcDeltaCanonical(target: Combatant): ActiveEffectAcDelta {
  let dodgeBonus = 0;
  let luckBonus = 0;
  let deflectionBonus = 0;
  let naturalArmorEnhancement = 0;
  let naturalArmorBaseOverride = 0;
  let armorBonus = 0;
  let shieldBonus = 0;
  let armorEnhancementBonus = 0;
  let shieldEnhancementBonus = 0;
  let penalty = 0;
  const fom = hasFreedomOfMovement(target);
  for (const eff of target.activeEffects ?? []) {
    if (eff.acBonus && eff.acBonus > 0) dodgeBonus += eff.acBonus;
    else if (eff.acBonus && eff.acBonus < 0) penalty += eff.acBonus;
    if (eff.luckAcBonus && eff.luckAcBonus > 0) luckBonus = Math.max(luckBonus, eff.luckAcBonus);
    if (eff.deflectionBonus) deflectionBonus = Math.max(deflectionBonus, eff.deflectionBonus);
    if (eff.naturalArmorBonus) {
      if (eff.naturalArmorBonusType === "base") {
        naturalArmorBaseOverride = Math.max(naturalArmorBaseOverride, eff.naturalArmorBonus);
      } else {
        naturalArmorEnhancement = Math.max(naturalArmorEnhancement, eff.naturalArmorBonus);
      }
    }
    if (eff.armorBonus) armorBonus = Math.max(armorBonus, eff.armorBonus);
    if (eff.shieldBonus) shieldBonus = Math.max(shieldBonus, eff.shieldBonus);
    if (eff.armorEnhancementBonus) {
      armorEnhancementBonus = Math.max(armorEnhancementBonus, eff.armorEnhancementBonus);
    }
    if (eff.shieldEnhancementBonus) {
      shieldEnhancementBonus = Math.max(shieldEnhancementBonus, eff.shieldEnhancementBonus);
    }
    if (eff.slowed && !fom) penalty -= 1;
  }
  return {
    dodgeBonus,
    luckBonus,
    deflectionBonus,
    naturalArmorBonus: naturalArmorEnhancement,
    naturalArmorEnhancement,
    naturalArmorBaseOverride,
    armorBonus,
    shieldBonus,
    armorEnhancementBonus,
    shieldEnhancementBonus,
    penalty,
  };
}

function isGloballyGrappledLocal(state: Pick<CombatState, "holds"> | undefined, id: string): boolean {
  if (!state?.holds?.length) return false;
  return state.holds.some(
    (hold) => hold.targetId === id || (hold.grapplerId === id && hold.mode !== "member"),
  );
}

function isGrapplingWithLocal(
  state: Pick<CombatState, "holds"> | undefined,
  aId: string,
  bId: string,
): boolean {
  if (!state?.holds?.length) return false;
  return state.holds.some(
    (hold) =>
      (hold.grapplerId === aId && hold.targetId === bId) ||
      (hold.grapplerId === bId && hold.targetId === aId),
  );
}

export function deniedDexReason(
  target: Combatant,
  attacker: Combatant | null,
  state?: CombatState,
  kind: "normal" | "touch" | "flat" = "normal",
  invisibleAttacker = false,
): string | null {
  if (isHelpless(target)) return "Indefeso";
  if (hasCondition(target, "blinded")) return "Cego";
  if (hasCondition(target, "stunned")) return "Atordoado";
  if (hasCondition(target, "rebuked")) return "Repreendido (acovardado)";
  if (hasCondition(target, "pinned")) return "Imobilizado";
  const flat = kind === "flat" || target.flatFooted || hasCondition(target, "flat-footed");
  if (flat && !target.uncannyDodge) return "Surpreso";
  if (invisibleAttacker && !target.uncannyDodge) return "Atacante invisível";
  if (
    state &&
    isGloballyGrappledLocal(state, target.id) &&
    (!attacker || !isGrapplingWithLocal(state, target.id, attacker.id))
  ) {
    return "Agarrado contra terceiros";
  }
  return null;
}

export interface AcBreakdownResult {
  total: number;
  deniedDex: boolean;
  deniedDexReasonPt?: string;
  contributions: ModifierContribution[];
  contextual: ModifierContribution[];
}

/**
 * Resolve o valor base de armadura vestida sem poluição de `mage-armor` legado.
 * Na Forma Selvagem com máscara por instância (`WildShapeEquipmentState`), respeita
 * armadura com propriedade `Wild` ou item preservado por Fecho Selvagem; em saves legados
 * sem máscara mantém bloqueio conservador (`0` quando `meldedEquipment`).
 */
export function resolveWornArmorBonus(target: Combatant): number {
  if (target.meldedEquipment) {
    return getWildShapeEquipmentState(target)?.preservedArmorBonus ?? 0;
  }
  const hasMageArmor = (target.activeEffects ?? []).some(
    (e) => e.effectSpecId === "spell:mage-armor",
  );
  if (hasMageArmor && typeof target.wornArmorBonus === "number") {
    return target.wornArmorBonus;
  }
  return target.armorBonus;
}

export function resolveWornArmorEnhancement(target: Combatant): number {
  if (target.meldedEquipment) {
    return getWildShapeEquipmentState(target)?.preservedArmorEnhancement ?? 0;
  }
  return target.wornArmorEnhancement ?? 0;
}

export function resolveWornShieldBonus(target: Combatant): number {
  if (target.weaponTwoHanded) return 0;
  if (target.meldedEquipment) {
    return getWildShapeEquipmentState(target)?.preservedShieldBonus ?? 0;
  }
  return target.wornShieldBonus ?? 0;
}

export function resolveWornShieldEnhancement(target: Combatant): number {
  if (target.weaponTwoHanded) return 0;
  if (target.meldedEquipment) {
    return getWildShapeEquipmentState(target)?.preservedShieldEnhancement ?? 0;
  }
  return target.wornShieldEnhancement ?? 0;
}

export function resolveWornNaturalArmorEnhancement(target: Combatant): number {
  if (target.meldedEquipment) {
    return getWildShapeEquipmentState(target)?.preservedNaturalArmorEnhancement ?? 0;
  }
  return target.naturalArmorEnhancement ?? 0;
}

/**
 * Resolve o valor base de deflexão de equipamento sem poluição de `shield-of-faith` legado.
 * Respeita a máscara por instância na Forma Selvagem (suspensa quando fundida/indisponível; ativa se preservada).
 */
export function resolveWornDeflection(target: Combatant): number {
  if (target.meldedEquipment) {
    const wsEq = getWildShapeEquipmentState(target);
    if (wsEq) return wsEq.preservedDeflection;
  }
  const maxSpellDefl = (target.activeEffects ?? []).reduce(
    (best, e) => Math.max(best, e.deflectionBonus ?? 0),
    0,
  );
  if (maxSpellDefl > 0) {
    if (typeof target.wornDeflection === "number") return target.wornDeflection;
    if (target.deflection === maxSpellDefl) return 0;
  }
  return target.deflection;
}

export function combatantAcFast(
  target: Combatant,
  attacker: Combatant | null,
  kind: "normal" | "touch" | "flat",
  cover = 0,
  opts: { movementAoo?: boolean; state?: CombatState; attackRange?: "melee" | "ranged"; invisibleAttacker?: boolean; ignoreArmorShield?: boolean } = {},
): number {
  const effects = target.activeEffects;
  const hasEffects = Boolean(effects && effects.length > 0);
  if (hasEffects) {
    return combatantAcBreakdown(target, attacker, kind, cover, opts).total;
  }
  // Caminho rápido sem alocações quando o combatente não possui activeEffects (fórmula idêntica a combatantAcBreakdown)
  const dexScore = effectiveAbilityScoreFast(target, "dex") ?? 10;
  const dexMod = abilityModifier(dexScore);
  const denyDex = Boolean(deniedDexReason(target, attacker, opts.state, kind, opts.invisibleAttacker));
  const mobility = opts.movementAoo && hasFeat(target, "mobility") ? 4 : 0;
  const dodge =
    target.dodge +
    expertiseValue(target) +
    mobility +
    (hasCondition(target, "total-defense") ? 4 : 0);
  const chargingPenalty = hasCondition(target, "charging") ? -2 : 0;
  const ragePenalty = hasCondition(target, "raging") ? -2 : 0;
  const pinnedPenalty = hasCondition(target, "pinned") ? -4 : 0;
  const stunnedPenalty = hasCondition(target, "stunned") || hasCondition(target, "rebuked") ? -2 : 0;
  const blindedPenalty = hasCondition(target, "blinded") ? -2 : 0;
  const proneMod = hasCondition(target, "prone")
    ? opts.attackRange === "ranged"
      ? 4
      : -4
    : 0;
  const circleDeflection = magicCircleEvilBonusForCombatant(opts.state, target, attacker);
  const effDeflection = Math.max(resolveWornDeflection(target), circleDeflection);
  const effDex = denyDex ? Math.min(0, dexMod) : Math.min(dexMod, target.maxDex ?? dexMod);
  const effDodge = denyDex ? 0 : dodge;
  const effCover = cover >= 99 ? 0 : cover;
  const defending=defendingValue(target,opts.state);
  if (kind === "touch") {
    return (
      10 +
      effDex +
      SIZE_ATTACK_MOD[target.size] +
      effDeflection +
      effDodge +
      chargingPenalty +
      proneMod +
      pinnedPenalty +
      stunnedPenalty +
      blindedPenalty +
      ragePenalty +
      effCover + defending
    );
  }
  const wornArmor = resolveWornArmorBonus(target);
  const wornShield = resolveWornShieldBonus(target);
  const finalShield = Math.max(
    target.meldedEquipment ? 0 : target.shieldBonus,
    wornShield,
    target.spellShieldBonus ?? 0,
  );
  const finalNatural = target.naturalArmor + resolveWornNaturalArmorEnhancement(target);
  return (
    armorClass({
      dexMod: denyDex ? Math.min(0, dexMod) : dexMod,
      size: target.size,
      armorBonus: opts.ignoreArmorShield ? 0 : wornArmor,
      shieldBonus: opts.ignoreArmorShield ? 0 : finalShield,
      naturalArmor: finalNatural,
      deflection: effDeflection,
      dodge: effDodge,
      maxDex: denyDex ? 0 : target.maxDex,
    }) +
    chargingPenalty +
    proneMod +
    pinnedPenalty +
    stunnedPenalty +
    blindedPenalty +
    ragePenalty +
    effCover + defending
  );
}

/**
 * Cálculo canônico de CA (Normal, Toque e Surpreso) — única fonte de verdade para motor de combate e Ficha Viva.
 */
export function combatantAcBreakdown(
  target: Combatant,
  attacker: Combatant | null,
  kind: "normal" | "touch" | "flat",
  cover = 0,
  opts: { movementAoo?: boolean; state?: CombatState; attackRange?: "melee" | "ranged"; invisibleAttacker?: boolean; ignoreArmorShield?: boolean } = {},
): AcBreakdownResult {
  const contributions: ModifierContribution[] = [];
  const contextual: ModifierContribution[] = [];

  // Read-only mask for the two specifically certified defensive spells.
  // Keep original effects, timers, sacrifices and equipment fields untouched.
  const suppressed = suppressedDefensiveSpellEffects(target, opts.state);
  if (suppressed.length) {
    const ids = new Set(suppressed.map(e => e.id));
    target = {...target, activeEffects: (target.activeEffects??[]).filter(e=>!ids.has(e.id))};
    for (const eff of suppressed) {
      const fields = [
        {value:eff.armorBonus, bonusType:"armor" as const},
        {value:eff.armorEnhancementBonus??eff.shieldEnhancementBonus, bonusType:"enhancement" as const},
      ];
      if (kind!=="touch"&&!opts.ignoreArmorShield) for (const field of fields) {
        if (field.value) contributions.push({label:effectLabel(eff,"Defesa mágica"),value:field.value,bonusType:field.bonusType,status:"suppressed",effectiveValue:0,sourceEffectId:eff.id,reasonPt:"Efeito temporariamente suprimido por Campo Antimagia."});
      }
      if (eff.meleeAttackerPenalty) contextual.push({label:effectLabel(eff,"Brilho protetor")+" — ataque do inimigo",value:eff.meleeAttackerPenalty,bonusType:"penalty",status:"suppressed",effectiveValue:0,sourceEffectId:eff.id,reasonPt:"Brilho temporariamente suprimido por Campo Antimagia."});
    }
  }

  contributions.push({ label: "Base", value: 10, bonusType: "base", status: "applied" });

  const dexInfo = effectiveAbilityBreakdown(target, "dex");
  const dexMod = dexInfo.modifier;
  const denyReason = deniedDexReason(target, attacker, opts.state, kind, opts.invisibleAttacker);
  const denyDex = Boolean(denyReason);
  const effDelta = activeEffectAcDeltaCanonical(target);
  const mobility = opts.movementAoo && hasFeat(target, "mobility") ? 4 : 0;

  // 1. Armadura (excluída em CA de Toque)
  const wsEq = getWildShapeEquipmentState(target);
  const wornArmor = resolveWornArmorBonus(target);
  const wornArmorEnh = resolveWornArmorEnhancement(target);
  const wornArmorLabel = wsEq?.preservedArmorLabelPt ?? "Armadura equipada";
  const armorEnhEffects = (target.activeEffects ?? []).filter((e) => (e.armorEnhancementBonus ?? 0) > 0);
  const maxArmorEnhEffect = armorEnhEffects.reduce(
    (best, e) => Math.max(best, e.armorEnhancementBonus ?? 0),
    0,
  );
  const meldedArmorWithoutWild = Boolean(target.meldedEquipment && wornArmor <= 0);
  const netArmorEnh = meldedArmorWithoutWild ? 0 : Math.max(0, maxArmorEnhEffect - wornArmorEnh);
  const enhancedWornArmor = wornArmor + netArmorEnh;
  const spellArmorEffects = (target.activeEffects ?? []).filter((e) => (e.armorBonus ?? 0) > 0);
  const maxSpellArmor = effDelta.armorBonus;
  const finalArmorBonus = kind === "touch" || opts.ignoreArmorShield ? 0 : Math.max(enhancedWornArmor, maxSpellArmor);

  if (kind !== "touch" && !opts.ignoreArmorShield) {
    if (enhancedWornArmor > 0 || maxSpellArmor > 0 || armorEnhEffects.length > 0) {
      const spellWins = maxSpellArmor > enhancedWornArmor;
      if (spellWins) {
        const winner = spellArmorEffects.reduce((best, cur) =>
          (cur.armorBonus ?? 0) > (best.armorBonus ?? 0) ? cur : best,
        );
        contributions.push({
          label: effectLabel(winner, "Armadura mágica"),
          value: winner.armorBonus!,
          bonusType: "armor",
          status: "applied",
          sourceEffectId: winner.id,
          ...(wornArmor > 0
            ? {
                reasonPt: `Substitui ${wornArmorLabel} (+${wornArmor}); ganho líquido +${winner.armorBonus! - wornArmor}.`,
                ruleNotePt: "SRD 3.5: bônus de armadura não acumulam.",
              }
            : {}),
        });
        if (wornArmor > 0) {
          contributions.push({
            label: wornArmorLabel,
            value: wornArmor,
            bonusType: "armor",
            status: "suppressed",
            effectiveValue: 0,
            reasonPt: `Suprimida por ${effectLabel(winner, "Armadura mágica")} (+${winner.armorBonus}).`,
            ruleNotePt: "SRD 3.5: bônus de armadura não acumulam.",
          });
        }
        for (const other of spellArmorEffects) {
          if (other.id === winner.id) continue;
          contributions.push({
            label: effectLabel(other, "Armadura mágica"),
            value: other.armorBonus!,
            bonusType: "armor",
            status: "suppressed",
            effectiveValue: 0,
            sourceEffectId: other.id,
            reasonPt: `Suprimida por ${effectLabel(winner, "Armadura mágica")} (+${winner.armorBonus}).`,
            ruleNotePt: "SRD 3.5: bônus de armadura não acumulam.",
          });
        }
        for (const enhEff of armorEnhEffects) {
          contributions.push({
            label: effectLabel(enhEff, "Vestimenta Mágica"),
            value: enhEff.armorEnhancementBonus!,
            bonusType: "enhancement",
            status: "suppressed",
            effectiveValue: 0,
            sourceEffectId: enhEff.id,
            reasonPt: `Armadura mágica (+${winner.armorBonus}) supera armadura aprimorada (+${enhancedWornArmor}).`,
          });
        }
      } else {
        if (wornArmor > 0) {
          contributions.push({
            label: wornArmorLabel,
            value: wornArmor,
            bonusType: "armor",
            status: "applied",
            ...(wsEq?.preservedArmorIsWild
              ? {
                  ruleNotePt:
                    "SRD 3.5 Wild: preserva bônus de armadura e aprimoramento na Forma Selvagem sem penalidade de armadura nem limite de DES.",
                }
              : {}),
          });
        }
        if (armorEnhEffects.length > 0) {
          const winnerEnh = armorEnhEffects.reduce((best, cur) =>
            (cur.armorEnhancementBonus ?? 0) > (best.armorEnhancementBonus ?? 0) ? cur : best,
          );
          if (netArmorEnh > 0) {
            contributions.push({
              label: effectLabel(winnerEnh, "Vestimenta Mágica (armadura)"),
              value: netArmorEnh,
              bonusType: "enhancement",
              status: "applied",
              effectiveValue: netArmorEnh,
              sourceEffectId: winnerEnh.id,
              ...(wornArmorEnh > 0
                ? {
                    reasonPt: `Melhoria +${winnerEnh.armorEnhancementBonus} sobre +${wornArmorEnh} da armadura (+${netArmorEnh} líquido).`,
                    ruleNotePt: "SRD 3.5: melhorias de armadura não acumulam.",
                  }
                : {}),
            });
          } else {
            contributions.push({
              label: effectLabel(winnerEnh, "Vestimenta Mágica (armadura)"),
              value: winnerEnh.armorEnhancementBonus!,
              bonusType: "enhancement",
              status: "suppressed",
              effectiveValue: 0,
              sourceEffectId: winnerEnh.id,
              reasonPt: meldedArmorWithoutWild
                ? "Vestimenta/armadura fundida na Forma Selvagem (sem propriedade Wild)."
                : `Suprimido por melhoria já presente na armadura (+${wornArmorEnh}).`,
              ruleNotePt: meldedArmorWithoutWild
                ? "SRD 3.5: equipamento fundido na Forma Selvagem cessa de funcionar sem propriedade Wild."
                : "SRD 3.5: melhorias de armadura não acumulam.",
            });
          }
          for (const other of armorEnhEffects) {
            if (other.id === winnerEnh.id) continue;
            contributions.push({
              label: effectLabel(other, "Melhoria em armadura"),
              value: other.armorEnhancementBonus!,
              bonusType: "enhancement",
              status: "suppressed",
              effectiveValue: 0,
              sourceEffectId: other.id,
              reasonPt: `Suprimido por ${effectLabel(winnerEnh, "Vestimenta Mágica")} (+${winnerEnh.armorEnhancementBonus}).`,
            });
          }
        }
        for (const sp of spellArmorEffects) {
          contributions.push({
            label: effectLabel(sp, "Armadura mágica"),
            value: sp.armorBonus!,
            bonusType: "armor",
            status: "suppressed",
            effectiveValue: 0,
            sourceEffectId: sp.id,
            reasonPt: `Suprimida por armadura equipada (+${enhancedWornArmor}).`,
            ruleNotePt: "SRD 3.5: bônus de armadura não acumulam.",
          });
        }
      }
    }
  }

  // 2. Escudo (excluído em CA de Toque)
  const wornShield = resolveWornShieldBonus(target);
  const wornShieldEnh = resolveWornShieldEnhancement(target);
  const wornShieldLabel = wsEq?.preservedShieldLabelPt ?? "Escudo equipado";
  const shieldEnhEffects = (target.activeEffects ?? []).filter((e) => (e.shieldEnhancementBonus ?? 0) > 0);
  const maxShieldEnhEffect = shieldEnhEffects.reduce(
    (best, e) => Math.max(best, e.shieldEnhancementBonus ?? 0),
    0,
  );
  const netShieldEnh = wornShield > 0 ? Math.max(0, maxShieldEnhEffect - wornShieldEnh) : 0;
  const enhancedWornShield = wornShield > 0 ? wornShield + netShieldEnh : 0;
  const spellShieldEffects = (target.activeEffects ?? []).filter(
    (e) => (e.shieldBonus ?? 0) > 0 || e.effectSpecId === "spell:shield",
  );
  const spellShieldVal = Math.max(target.spellShieldBonus ?? 0, effDelta.shieldBonus);
  const effectiveBaseShield = Math.max(
    target.meldedEquipment ? 0 : target.shieldBonus,
    enhancedWornShield,
    spellShieldVal,
  );
  const finalShieldBonus = kind === "touch" || opts.ignoreArmorShield ? 0 : effectiveBaseShield;

  if (kind !== "touch" && !opts.ignoreArmorShield && (finalShieldBonus > 0 || shieldEnhEffects.length > 0 || spellShieldVal > 0)) {
    const spellShieldWins =
      spellShieldVal > enhancedWornShield &&
      spellShieldVal >= (target.meldedEquipment ? 0 : target.shieldBonus);
    if (spellShieldWins) {
      const winner = spellShieldEffects[0];
      contributions.push({
        label: winner ? effectLabel(winner, "Escudo Arcano") : "Escudo Arcano",
        value: spellShieldVal,
        bonusType: "shield",
        status: "applied",
        ...(winner ? { sourceEffectId: winner.id } : {}),
        ...(enhancedWornShield > 0
          ? {
              reasonPt: `Substitui ${wornShieldLabel} (+${enhancedWornShield}); ganho líquido +${spellShieldVal - enhancedWornShield}.`,
              ruleNotePt: "SRD 3.5: bônus de escudo não acumulam.",
            }
          : {}),
      });
      if (enhancedWornShield > 0) {
        contributions.push({
          label: wornShieldLabel,
          value: enhancedWornShield,
          bonusType: "shield",
          status: "suppressed",
          effectiveValue: 0,
          reasonPt: `Suprimido por Escudo Arcano (+${spellShieldVal}).`,
          ruleNotePt: "SRD 3.5: bônus de escudo não acumulam.",
        });
      }
    } else {
      const baseShieldShown = wornShield > 0 ? wornShield : (target.meldedEquipment ? 0 : target.shieldBonus);
      if (baseShieldShown > 0) {
        contributions.push({
          label: wornShieldLabel,
          value: baseShieldShown,
          bonusType: "shield",
          status: "applied",
          ...(wsEq?.preservedShieldIsWild
            ? {
                ruleNotePt:
                  "SRD 3.5 Wild: preserva bônus de escudo e aprimoramento na Forma Selvagem sem penalidade de armadura.",
              }
            : {}),
        });
      }
      if (shieldEnhEffects.length > 0) {
        const winnerEnh = shieldEnhEffects.reduce((best, cur) =>
          (cur.shieldEnhancementBonus ?? 0) > (best.shieldEnhancementBonus ?? 0) ? cur : best,
        );
        if (netShieldEnh > 0) {
          contributions.push({
            label: effectLabel(winnerEnh, "Vestimenta Mágica (escudo)"),
            value: netShieldEnh,
            bonusType: "enhancement",
            status: "applied",
            effectiveValue: netShieldEnh,
            sourceEffectId: winnerEnh.id,
            ...(wornShieldEnh > 0
              ? {
                  reasonPt: `Melhoria +${winnerEnh.shieldEnhancementBonus} sobre +${wornShieldEnh} do escudo (+${netShieldEnh} líquido).`,
                }
              : {}),
          });
        } else {
          contributions.push({
            label: effectLabel(winnerEnh, "Vestimenta Mágica (escudo)"),
            value: winnerEnh.shieldEnhancementBonus!,
            bonusType: "enhancement",
            status: "suppressed",
            effectiveValue: 0,
            sourceEffectId: winnerEnh.id,
            reasonPt:
              wornShield <= 0
                ? target.meldedEquipment
                  ? "Escudo fundido na Forma Selvagem (sem propriedade Wild)."
                  : "Sem escudo equipado ativo."
                : `Suprimido por melhoria já presente no escudo (+${wornShieldEnh}).`,
          });
        }
      }
      if (spellShieldVal > 0) {
        const sp = spellShieldEffects[0];
        contributions.push({
          label: sp ? effectLabel(sp, "Escudo Arcano") : "Escudo Arcano",
          value: spellShieldVal,
          bonusType: "shield",
          status: "suppressed",
          effectiveValue: 0,
          ...(sp ? { sourceEffectId: sp.id } : {}),
          reasonPt: `Suprimido por escudo equipado (+${finalShieldBonus}).`,
          ruleNotePt: "SRD 3.5: bônus de escudo não acumulam.",
        });
      }
    }
  }

  // 3. Destreza (com teto de armadura e negação quando surpreso/indefeso/imobilizado)
  const cappedDex = target.maxDex === null ? dexMod : Math.min(dexMod, target.maxDex);
  const effDex = denyDex ? Math.min(0, dexMod) : cappedDex;
  if (denyDex && dexMod > 0) {
    contributions.push({
      label: "Destreza",
      value: cappedDex,
      bonusType: "ability",
      status: "suppressed",
      effectiveValue: 0,
      reasonPt: `Negada (${denyReason}).`,
    });
  } else if (effDex !== 0) {
    contributions.push({
      label: "Destreza",
      value: effDex,
      bonusType: "ability",
      status: "applied",
      ...(target.maxDex !== null && dexMod > target.maxDex
        ? { reasonPt: `Limitada pelo máximo de Destreza da armadura (+${target.maxDex}).` }
        : {}),
    });
  }

  // 4. Tamanho
  const sizeMod = SIZE_AC_MOD[target.size];
  if (sizeMod !== 0) {
    contributions.push({
      label: "Tamanho",
      value: sizeMod,
      bonusType: "size",
      status: "applied",
    });
  }

  // 5. Armadura Natural: Base/Inata vs Melhoria (Pele de Árvore vs Amuleto — NUNCA acumulam melhorias!)
  const baseNaturalArmor = Math.max(target.naturalArmor, effDelta.naturalArmorBaseOverride);
  const wornNaEnh = resolveWornNaturalArmorEnhancement(target);
  const wornNaEnhLabel = wsEq?.preservedNaturalArmorLabelPt ?? "Amuleto de Armadura Natural";
  const naEnhEffects = (target.activeEffects ?? []).filter(
    (e) => (e.naturalArmorBonus ?? 0) > 0 && e.naturalArmorBonusType !== "base",
  );
  const effNaEnh = Math.max(wornNaEnh, effDelta.naturalArmorEnhancement);
  const finalNaturalArmor = kind === "touch" ? 0 : baseNaturalArmor + effNaEnh;

  if (kind !== "touch") {
    if (baseNaturalArmor > 0) {
      contributions.push({
        label: target.activeTransformation
          ? `Armadura natural (${target.activeTransformation.formNamePt})`
          : "Armadura natural (base)",
        value: baseNaturalArmor,
        bonusType: "natural-armor",
        status: "applied",
      });
    }
    if (wornNaEnh > 0 || naEnhEffects.length > 0) {
      const bestSpellNa = naEnhEffects.length > 0
        ? naEnhEffects.reduce((best, cur) =>
            (cur.naturalArmorBonus ?? 0) > (best.naturalArmorBonus ?? 0) ? cur : best,
          )
        : null;
      const spellVal = bestSpellNa?.naturalArmorBonus ?? 0;
      const spellWins = spellVal > wornNaEnh;
      if (spellWins && bestSpellNa) {
        contributions.push({
          label: effectLabel(bestSpellNa, "Pele de Árvore"),
          value: spellVal,
          bonusType: "natural-armor-enhancement",
          status: "applied",
          effectiveValue: spellVal,
          sourceEffectId: bestSpellNa.id,
          ...(wornNaEnh > 0
            ? {
                reasonPt: `Substitui ${wornNaEnhLabel} (+${wornNaEnh}); ganho líquido +${spellVal - wornNaEnh}.`,
                ruleNotePt: "SRD 3.5: melhoria em armadura natural soma com AN base, mas não acumula com Amuleto.",
              }
            : {
                ruleNotePt: "SRD 3.5: bônus de melhoria em armadura natural soma com AN base.",
              }),
        });
        if (wornNaEnh > 0) {
          contributions.push({
            label: wornNaEnhLabel,
            value: wornNaEnh,
            bonusType: "natural-armor-enhancement",
            status: "suppressed",
            effectiveValue: 0,
            reasonPt: `Suprimido por ${effectLabel(bestSpellNa, "Pele de Árvore")} (+${spellVal}).`,
            ruleNotePt: "SRD 3.5: bônus de melhoria em armadura natural não acumulam.",
          });
        }
        for (const other of naEnhEffects) {
          if (other.id === bestSpellNa.id) continue;
          contributions.push({
            label: effectLabel(other, "Melhoria em armadura natural"),
            value: other.naturalArmorBonus!,
            bonusType: "natural-armor-enhancement",
            status: "suppressed",
            effectiveValue: 0,
            sourceEffectId: other.id,
            reasonPt: `Suprimido por ${effectLabel(bestSpellNa, "Pele de Árvore")} (+${spellVal}).`,
          });
        }
      } else {
        if (wornNaEnh > 0) {
          contributions.push({
            label: wornNaEnhLabel,
            value: wornNaEnh,
            bonusType: "natural-armor-enhancement",
            status: "applied",
          });
        }
        for (const eff of naEnhEffects) {
          contributions.push({
            label: effectLabel(eff, "Pele de Árvore"),
            value: eff.naturalArmorBonus!,
            bonusType: "natural-armor-enhancement",
            status: "suppressed",
            effectiveValue: 0,
            sourceEffectId: eff.id,
            reasonPt: `Suprimido por ${wornNaEnhLabel} (+${wornNaEnh}).`,
            ruleNotePt: "SRD 3.5: bônus de melhoria em armadura natural não acumulam.",
          });
        }
      }
    }
  }

  // 6. Deflexão (equipamento vs Escudo da Fé vs Círculo Mágico / Proteção de tendência)
  const wornDefl = resolveWornDeflection(target);
  const wornDeflLabel = wsEq?.preservedDeflectionLabelPt ?? "Deflexão (equipamento)";
  const matchingWard = findMatchingAlignmentWardForCombatant(opts.state, target, attacker);
  const circleDeflection = matchingWard.bonus;
  const deflEffects = (target.activeEffects ?? []).filter((e) => (e.deflectionBonus ?? 0) > 0);
  const rawTargetDefl = target.meldedEquipment && wsEq ? wsEq.preservedDeflection : target.deflection;
  const effDeflection = Math.max(rawTargetDefl, wornDefl, effDelta.deflectionBonus, circleDeflection);
  const unconditionalDefl = Math.max(wornDefl, effDelta.deflectionBonus);

  if (effDeflection > 0 || deflEffects.length > 0) {
    type DeflCandidate = { label: string; value: number; sourceEffectId?: string; isGear?: boolean };
    const candidates: DeflCandidate[] = [];
    if (wornDefl > 0) {
      candidates.push({ label: wornDeflLabel, value: wornDefl, isGear: true });
    }
    for (const eff of deflEffects) {
      candidates.push({
        label: effectLabel(eff, "Deflexão mágica"),
        value: eff.deflectionBonus!,
        sourceEffectId: eff.id,
      });
    }
    if (circleDeflection > 0) {
      candidates.push({
        label: matchingWard.sourceLabelPt ?? "Círculo Mágico contra o Mal",
        value: circleDeflection,
        ...(matchingWard.sourceEffectId ? { sourceEffectId: matchingWard.sourceEffectId } : {}),
      });
    }
    if (candidates.length === 0 && target.deflection > 0) {
      candidates.push({ label: "Deflexão", value: target.deflection });
    }
    let winnerIdx = 0;
    for (let i = 1; i < candidates.length; i += 1) {
      const cur = candidates[i]!;
      const best = candidates[winnerIdx]!;
      if (cur.value > best.value || (cur.value === best.value && cur.isGear && !best.isGear)) {
        winnerIdx = i;
      }
    }
    const winner = candidates[winnerIdx]!;
    for (let i = 0; i < candidates.length; i += 1) {
      const cand = candidates[i]!;
      if (i === winnerIdx) {
        contributions.push({
          label: cand.label,
          value: cand.value,
          bonusType: "deflection",
          status: "applied",
          ...(cand.sourceEffectId ? { sourceEffectId: cand.sourceEffectId } : {}),
          ...(!cand.isGear && wornDefl > 0
            ? {
                reasonPt: `Substitui deflexão de equipamento (+${wornDefl}); ganho líquido +${Math.max(0, cand.value - wornDefl)}.`,
                ruleNotePt: "SRD 3.5: bônus de deflexão não acumulam.",
              }
            : {}),
        });
      } else {
        contributions.push({
          label: cand.label,
          value: cand.value,
          bonusType: "deflection",
          status: "suppressed",
          effectiveValue: 0,
          ...(cand.sourceEffectId ? { sourceEffectId: cand.sourceEffectId } : {}),
          reasonPt: `Suprimido por ${winner.label} (+${winner.value}).`,
          ruleNotePt: "SRD 3.5: bônus de deflexão não acumulam.",
        });
      }
    }
  }

  // Contextual: auras/proteções de tendência quando o atacante é desconhecido (ex.: ficha)
  if (!attacker) {
    const poleMeta: Record<
      "evil" | "chaos" | "good" | "law",
      { creatures: string; short: string; fallback: string }
    > = {
      evil: { creatures: "Malignas", short: "Mal", fallback: "Círculo Mágico contra o Mal" },
      chaos: { creatures: "Caóticas", short: "Caos", fallback: "Círculo Mágico contra o Caos" },
      good: { creatures: "Bondosas", short: "Bem", fallback: "Círculo Mágico contra o Bem" },
      law: { creatures: "Ordeiras", short: "Ordem", fallback: "Círculo Mágico contra a Ordem" },
    };
    for (const pole of ["evil", "chaos", "good", "law"] as const) {
      const circleAura = findActiveAlignmentWardForPole(opts.state, target, pole);
      if (!circleAura.active) continue;
      const meta = poleMeta[pole];
      const netVsPole = Math.max(0, 2 - unconditionalDefl);
      contextual.push({
        label: circleAura.sourceLabelPt ?? meta.fallback,
        value: 2,
        effectiveValue: netVsPole,
        bonusType: "deflection",
        status: "contextual",
        ...(circleAura.sourceEffectId ? { sourceEffectId: circleAura.sourceEffectId } : {}),
        reasonPt:
          netVsPole > 0
            ? `+${netVsPole} líquido na CA contra criaturas ${meta.creatures} (deflexão +2).`
            : `Deflexão +2 vs ${meta.short} suprimida por deflexão ativa (+${unconditionalDefl}).`,
        ruleNotePt: `Bônus condicional contra criaturas ${meta.creatures}; não somado na CA geral.`,
      });
    }
  }

  // 7. Sorte na CA (ex.: Recitação +2/+3 — não acumula)
  const luckAcEffects = (target.activeEffects ?? []).filter((e) => (e.luckAcBonus ?? 0) > 0);
  const effLuck = effDelta.luckBonus;
  if (luckAcEffects.length > 0) {
    const winner = luckAcEffects.reduce((best, cur) =>
      (cur.luckAcBonus ?? 0) > (best.luckAcBonus ?? 0) ? cur : best,
    );
    for (const eff of luckAcEffects) {
      if (eff.id === winner.id) {
        contributions.push({
          label: effectLabel(eff, "Bônus de sorte (CA)"),
          value: eff.luckAcBonus!,
          bonusType: "luck",
          status: "applied",
          sourceEffectId: eff.id,
        });
      } else {
        contributions.push({
          label: effectLabel(eff, "Bônus de sorte (CA)"),
          value: eff.luckAcBonus!,
          bonusType: "luck",
          status: "suppressed",
          effectiveValue: 0,
          sourceEffectId: eff.id,
          reasonPt: `Suprimido por ${effectLabel(winner, "sorte")} (+${winner.luckAcBonus}).`,
          ruleNotePt: "SRD 3.5: bônus de sorte não acumulam.",
        });
      }
    }
  }

  // 8. Esquiva (Dodge — acumula em D&D 3.5; negada quando perde DES na CA)
  const expertise = expertiseValue(target);
  const totalDef = hasCondition(target, "total-defense") ? 4 : 0;
  const dodgeEffects = (target.activeEffects ?? []).filter((e) => (e.acBonus ?? 0) > 0);
  const rawDodgeTotal = target.dodge + effDelta.dodgeBonus + expertise + mobility + totalDef;
  const effDodge = denyDex ? 0 : rawDodgeTotal;

  const pushDodge = (label: string, value: number, sourceEffectId?: string) => {
    if (value <= 0) return;
    contributions.push({
      label,
      value,
      bonusType: "dodge",
      status: denyDex ? "suppressed" : "applied",
      ...(denyDex ? { effectiveValue: 0, reasonPt: `Bônus de esquiva perdido (${denyReason}).` } : {}),
      ...(sourceEffectId ? { sourceEffectId } : {}),
    });
  };
  pushDodge("Esquiva (base/talento)", target.dodge);
  for (const eff of dodgeEffects) {
    pushDodge(effectLabel(eff, "Esquiva mágica"), eff.acBonus!, eff.id);
  }
  pushDodge("Especialização em Combate", expertise);
  pushDodge("Defesa Total", totalDef);
  pushDodge("Mobilidade (AoO de movimento)", mobility);

  if (!opts.movementAoo && hasFeat(target, "mobility")) {
    contextual.push({
      label: "Mobilidade",
      value: 4,
      bonusType: "dodge",
      status: "contextual",
      reasonPt: "+4 de esquiva na CA contra ataques de oportunidade provocados por movimento.",
    });
  }

  // 9. Penalidades e estados de combate
  const chargingPenalty = hasCondition(target, "charging") ? -2 : 0;
  const ragePenalty = hasCondition(target, "raging") ? -2 : 0;
  const pinnedPenalty = hasCondition(target, "pinned") ? -4 : 0;
  const stunnedPenalty = hasCondition(target, "stunned") || hasCondition(target, "rebuked") ? -2 : 0;
  const blindedPenalty = hasCondition(target, "blinded") ? -2 : 0;
  const proneMod = hasCondition(target, "prone")
    ? opts.attackRange === "ranged"
      ? 4
      : -4
    : 0;

  if (chargingPenalty) {
    contributions.push({ label: "Investida", value: chargingPenalty, bonusType: "penalty", status: "applied" });
  }
  if (ragePenalty) {
    contributions.push({ label: "Fúria", value: ragePenalty, bonusType: "penalty", status: "applied" });
  }
  if (pinnedPenalty) {
    contributions.push({ label: "Imobilizado", value: pinnedPenalty, bonusType: "penalty", status: "applied" });
  }
  if (stunnedPenalty) {
    contributions.push({ label: hasCondition(target, "rebuked") ? "Repreendido (acovardado)" : "Atordoado", value: stunnedPenalty, bonusType: "penalty", status: "applied" });
  }
  if (blindedPenalty) {
    contributions.push({ label: "Cego", value: blindedPenalty, bonusType: "penalty", status: "applied" });
  }
  if (proneMod !== 0) {
    contributions.push({
      label: opts.attackRange === "ranged" ? "Caído (vs distância)" : "Caído (vs corpo a corpo)",
      value: proneMod,
      bonusType: proneMod > 0 ? "circumstance" : "penalty",
      status: "applied",
    });
    if (opts.attackRange !== "ranged") {
      contextual.push({
        label: "Caído contra ataques à distância",
        value: 4,
        bonusType: "circumstance",
        status: "contextual",
        reasonPt: "Alvo caído recebe +4 na CA contra ataques à distância (em vez de −4).",
      });
    }
  }
  for (const eff of target.activeEffects ?? []) {
    if (eff.acBonus && eff.acBonus < 0) {
      contributions.push({
        label: effectLabel(eff, "Penalidade na CA"),
        value: eff.acBonus,
        bonusType: "penalty",
        status: "applied",
        sourceEffectId: eff.id,
      });
    }
    if (eff.slowed && !hasFreedomOfMovement(target)) {
      contributions.push({
        label: effectLabel(eff, "Lentidão"),
        value: -1,
        bonusType: "penalty",
        status: "applied",
        sourceEffectId: eff.id,
      });
    }
    if (eff.meleeAttackerPenalty && eff.meleeAttackerPenalty < 0) {
      contextual.push({
        label: effectLabel(eff, "Brilho protetor") + " — ataque do inimigo",
        value: eff.meleeAttackerPenalty,
        bonusType: "penalty",
        status: "contextual",
        sourceEffectId: eff.id,
        reasonPt: `Impõe ${eff.meleeAttackerPenalty} nas jogadas de ataque corpo a corpo contra você; não altera a CA geral nem os ataques à distância.`,
      });
    }
  }

  const effCover = cover >= 99 ? 0 : cover;
  if (effCover > 0) {
    contributions.push({
      label: "Cobertura",
      value: effCover,
      bonusType: "circumstance",
      status: "applied",
    });
  }

  const defending=defendingValue(target,opts.state);
  if(defending)contributions.push({label:"Defensora",value:defending,bonusType:"untyped",status:"applied"});
  const total =
    kind === "touch"
      ? 10 +
        effDex +
        SIZE_ATTACK_MOD[target.size] +
        effDeflection +
        effLuck +
        effDodge +
        chargingPenalty +
        proneMod +
        pinnedPenalty +
        stunnedPenalty +
        blindedPenalty +
        ragePenalty +
        effDelta.penalty +
        effCover + defending
      : armorClass({
          dexMod: denyDex ? Math.min(0, dexMod) : dexMod,
          size: target.size,
          armorBonus: finalArmorBonus,
          shieldBonus: finalShieldBonus,
          naturalArmor: finalNaturalArmor,
          deflection: effDeflection,
          dodge: effDodge,
          maxDex: denyDex ? 0 : target.maxDex,
        }) +
        effLuck +
        chargingPenalty +
        proneMod +
        pinnedPenalty +
        stunnedPenalty +
        blindedPenalty +
        ragePenalty +
        effDelta.penalty +
        effCover + defending;

  return {
    total,
    deniedDex: denyDex,
    ...(denyReason ? { deniedDexReasonPt: denyReason } : {}),
    contributions,
    contextual,
  };
}

export interface ActiveEffectAttackBreakdown {
  total: number;
  contributions: ModifierContribution[];
  hasExtraAttack: boolean;
  extraAttackSourceLabel?: string;
  extraAttackSuppressedLabels: string[];
}

/**
 * Cálculo canônico de bônus de ataque provenientes de `activeEffects` (regras 3.5 de acumulação).
 */
export function activeEffectAttackBreakdown(
  actor: Combatant,
  attack?: Pick<AttackProfile, "kind" | "enhancementBonus"> & Partial<Pick<AttackProfile, "id" | "name" | "unarmed" | "masterwork" | "woodenWeapon" | "woodenWeaponInstanceId">>,
  state?:Pick<CombatState,"map"|"combatants">,
): ActiveEffectAttackBreakdown {
  const isMelee =
    !attack || attack.kind === "melee" || attack.kind === "natural" || attack.kind === "touch";
  const isNaturalOrUnarmed = Boolean(attack && (attack.kind === "natural" || attack.unarmed));
  const amuletNaturalEnh = isNaturalOrUnarmed ? getCombatantNaturalAttackEnhancement(actor) : 0;
  const amuletNaturalLabel =
    getWildShapeEquipmentState(actor)?.preservedNaturalAttackLabelPt ??
    `Amuleto dos Punhos Poderosos +${amuletNaturalEnh}`;
  const weaponEnh = attack?.enhancementBonus ?? 0;
  const masterworkAtkBase = isMasterworkAttack(attack) ? 1 : 0;
  const atkEnhBase = Math.max(weaponEnh, masterworkAtkBase);
  const fom = hasFreedomOfMovement(actor);
  const contributions: ModifierContribution[] = [];

  type Candidate = { label: string; value: number; sourceEffectId?: string; isGear?: boolean };
  const morale: Candidate[] = [];
  const luck: Candidate[] = [];
  const enhancement: Candidate[] = [];
  if (amuletNaturalEnh > 0) {
    enhancement.push({
      label: amuletNaturalLabel,
      value: amuletNaturalEnh,
      isGear: true,
    });
  }
  const extraAttackSources: string[] = [];
  let untypedAndPenalties = 0;
  const seenNegativeAttackSpecs = new Set<string>();
  let hasBlessEffect = false;

  for (const eff of actor.activeEffects ?? []) {
    const spikesReason=spikesSuppressionReason(eff,actor,attack,state);
    if(spikesReason){contributions.push({label:"Espinhos",value:0,bonusType:"enhancement",status:"suppressed",effectiveValue:0,sourceEffectId:eff.id,reasonPt:spikesReason});continue;}
    if (eff.weaponEnhancementScope && !doesWeaponEffectApplyToAttack(eff, attack, actor)) {
      continue;
    }
    const lbl = effectLabel(eff, eff.effectSpecId);
    const values: number[] = [];
    if (eff.attackBonus) values.push(eff.attackBonus);
    if (isMelee && eff.meleeAttackBonus) values.push(eff.meleeAttackBonus);
    for (const val of values) {
      if (val < 0) {
        const specKey = eff.effectSpecId || eff.id;
        if (seenNegativeAttackSpecs.has(specKey)) {
          contributions.push({
            label: lbl,
            value: val,
            bonusType: "penalty",
            status: "suppressed",
            effectiveValue: 0,
            sourceEffectId: eff.id,
            reasonPt: "SRD 3.5: penalidades da mesma magia não se acumulam.",
          });
        } else {
          seenNegativeAttackSpecs.add(specKey);
          untypedAndPenalties += val;
          contributions.push({
            label: lbl,
            value: val,
            bonusType: "penalty",
            status: "applied",
            sourceEffectId: eff.id,
          });
        }
      } else if (eff.bonusType === "morale") {
        morale.push({ label: lbl, value: val, sourceEffectId: eff.id });
      } else if (eff.bonusType === "luck") {
        luck.push({ label: lbl, value: val, sourceEffectId: eff.id });
      } else if (eff.bonusType === "enhancement") {
        enhancement.push({ label: lbl, value: val, sourceEffectId: eff.id });
      } else {
        untypedAndPenalties += val;
        contributions.push({
          label: lbl,
          value: val,
          bonusType: "untyped",
          status: "applied",
          sourceEffectId: eff.id,
        });
      }
    }
    if (eff.slowed && !fom) {
      untypedAndPenalties -= 1;
      contributions.push({
        label: effectLabel(eff, "Lentidão"),
        value: -1,
        bonusType: "penalty",
        status: "applied",
        sourceEffectId: eff.id,
      });
    }
    if (eff.effectSpecId === "spell:bless") hasBlessEffect = true;
    if (eff.extraAttack || (isMelee && eff.extraMeleeAttack)) {
      extraAttackSources.push(lbl);
    }
  }

  if (!hasBlessEffect && actor.feats.includes("blessed")) {
    morale.push({ label: "Bênção", value: 1 });
  }

  const resolveMaxPool = (
    pool: Candidate[],
    bonusType: "morale" | "luck",
    rulePt: string,
  ): number => {
    if (pool.length === 0) return 0;
    let bestIdx = 0;
    for (let i = 1; i < pool.length; i += 1) {
      if (pool[i]!.value > pool[bestIdx]!.value) bestIdx = i;
    }
    const winner = pool[bestIdx]!;
    for (let i = 0; i < pool.length; i += 1) {
      const item = pool[i]!;
      if (i === bestIdx) {
        contributions.push({
          label: item.label,
          value: item.value,
          bonusType,
          status: "applied",
          ...(item.sourceEffectId ? { sourceEffectId: item.sourceEffectId } : {}),
        });
      } else {
        contributions.push({
          label: item.label,
          value: item.value,
          bonusType,
          status: "suppressed",
          effectiveValue: 0,
          ...(item.sourceEffectId ? { sourceEffectId: item.sourceEffectId } : {}),
          reasonPt: `Suprimido por ${winner.label} (+${winner.value}).`,
          ruleNotePt: rulePt,
        });
      }
    }
    return winner.value;
  };

  const moraleMax = resolveMaxPool(morale, "morale", "SRD 3.5: bônus de moral não acumulam.");
  const luckMax = resolveMaxPool(luck, "luck", "SRD 3.5: bônus de sorte não acumulam.");

  let enhancementNetMax = 0;
  if (enhancement.length > 0) {
    let bestIdx = 0;
    for (let i = 1; i < enhancement.length; i += 1) {
      if (enhancement[i]!.value > enhancement[bestIdx]!.value) bestIdx = i;
    }
    const winner = enhancement[bestIdx]!;
    enhancementNetMax = Math.max(0, winner.value - atkEnhBase);
    for (let i = 0; i < enhancement.length; i += 1) {
      const item = enhancement[i]!;
      if (i === bestIdx && enhancementNetMax > 0) {
        contributions.push({
          label: item.label,
          value: enhancementNetMax,
          bonusType: "enhancement",
          status: "applied",
          effectiveValue: enhancementNetMax,
          ...(item.sourceEffectId ? { sourceEffectId: item.sourceEffectId } : {}),
          ...(atkEnhBase > 0
            ? {
                reasonPt:
                  weaponEnh > 0
                    ? `Melhoria +${item.value} sobre arma +${weaponEnh} (+${enhancementNetMax} líquido).`
                    : `Melhoria +${item.value} sobre obra-prima (+1 ataque) (+${enhancementNetMax} líquido).`,
                ruleNotePt: "SRD 3.5: melhorias de arma não acumulam com melhoria ou obra-prima.",
              }
            : {}),
        });
      } else {
        contributions.push({
          label: item.label,
          value: item.value,
          bonusType: "enhancement",
          status: "suppressed",
          effectiveValue: 0,
          ...(item.sourceEffectId ? { sourceEffectId: item.sourceEffectId } : {}),
          reasonPt:
            atkEnhBase >= item.value
              ? weaponEnh >= item.value
                ? `Suprimido por melhoria já presente na arma (+${weaponEnh}).`
                : "Suprimido pelo bônus +1 de ataque da arma obra-prima."
              : `Suprimido por ${winner.label} (+${winner.value}).`,
          ruleNotePt: "SRD 3.5: bônus de melhoria não acumulam.",
        });
      }
    }
  }

  return {
    total: moraleMax + luckMax + enhancementNetMax + untypedAndPenalties,
    contributions,
    hasExtraAttack: extraAttackSources.length > 0,
    ...(extraAttackSources[0] ? { extraAttackSourceLabel: extraAttackSources[0] } : {}),
    extraAttackSuppressedLabels: extraAttackSources.slice(1),
  };
}

export interface ActiveEffectDamageBreakdown {
  total: number;
  contributions: ModifierContribution[];
}

/**
 * Cálculo canônico de dano de armas (inclui dano de arma à distância).
 */
export function activeEffectMeleeDamageBreakdown(
  actor: Combatant,
  attack: Pick<AttackProfile, "kind" | "enhancementBonus"> & Partial<Pick<AttackProfile, "id" | "name" | "unarmed" | "masterwork" | "woodenWeapon" | "woodenWeaponInstanceId">>,
  state?:Pick<CombatState,"map"|"combatants">,
): ActiveEffectDamageBreakdown {
  const isMelee = attack.kind === "melee" || attack.kind === "natural";
  if (!isMelee && attack.kind !== "ranged") return { total: 0, contributions: [] };
  const isNaturalOrUnarmed = attack.kind === "natural" || Boolean(attack.unarmed);
  const amuletNaturalEnh = isNaturalOrUnarmed ? getCombatantNaturalAttackEnhancement(actor) : 0;
  const amuletNaturalLabel =
    getWildShapeEquipmentState(actor)?.preservedNaturalAttackLabelPt ??
    `Amuleto dos Punhos Poderosos +${amuletNaturalEnh}`;
  const weaponEnh = attack.enhancementBonus ?? 0;
  const contributions: ModifierContribution[] = [];
  type Candidate = { label: string; value: number; sourceEffectId?: string; isGear?: boolean };
  const morale: Candidate[] = [];
  const luck: Candidate[] = [];
  const enhancement: Candidate[] = [];
  if (amuletNaturalEnh > 0) {
    enhancement.push({
      label: amuletNaturalLabel,
      value: amuletNaturalEnh,
      isGear: true,
    });
  }
  let untypedAndPenalties = 0;
  const seenNegativeDamageSpecs = new Set<string>();

  for (const eff of actor.activeEffects ?? []) {
    const spikesReason=spikesSuppressionReason(eff,actor,attack,state);
    if(spikesReason){contributions.push({label:"Espinhos",value:0,bonusType:"enhancement",status:"suppressed",effectiveValue:0,sourceEffectId:eff.id,reasonPt:spikesReason});continue;}
    if (eff.weaponEnhancementScope && !doesWeaponEffectApplyToAttack(eff, attack, actor)) {
      continue;
    }
    const val = (isMelee ? eff.meleeDamageBonus ?? 0 : 0) + (eff.weaponDamageBonus ?? 0);
    if (!val) continue;
    const lbl = effectLabel(eff, eff.effectSpecId);
    if (val < 0) {
      const specKey = eff.effectSpecId || eff.id;
      if (seenNegativeDamageSpecs.has(specKey)) {
        contributions.push({
          label: lbl,
          value: val,
          bonusType: "penalty",
          status: "suppressed",
          effectiveValue: 0,
          sourceEffectId: eff.id,
          reasonPt: "SRD 3.5: penalidades da mesma magia não se acumulam.",
        });
      } else {
        seenNegativeDamageSpecs.add(specKey);
        untypedAndPenalties += val;
        contributions.push({
          label: lbl,
          value: val,
          bonusType: "penalty",
          status: "applied",
          sourceEffectId: eff.id,
        });
      }
    } else if (eff.bonusType === "morale") {
      morale.push({ label: lbl, value: val, sourceEffectId: eff.id });
    } else if (eff.bonusType === "luck") {
      luck.push({ label: lbl, value: val, sourceEffectId: eff.id });
    } else if (eff.bonusType === "enhancement") {
      enhancement.push({ label: lbl, value: val, sourceEffectId: eff.id });
    } else {
      untypedAndPenalties += val;
      contributions.push({
        label: lbl,
        value: val,
        bonusType: "untyped",
        status: "applied",
        sourceEffectId: eff.id,
      });
    }
  }

  const resolveMaxPool = (
    pool: Candidate[],
    bonusType: "morale" | "luck",
    rulePt: string,
  ): number => {
    if (pool.length === 0) return 0;
    let bestIdx = 0;
    for (let i = 1; i < pool.length; i += 1) {
      if (pool[i]!.value > pool[bestIdx]!.value) bestIdx = i;
    }
    const winner = pool[bestIdx]!;
    for (let i = 0; i < pool.length; i += 1) {
      const item = pool[i]!;
      if (i === bestIdx) {
        contributions.push({
          label: item.label,
          value: item.value,
          bonusType,
          status: "applied",
          ...(item.sourceEffectId ? { sourceEffectId: item.sourceEffectId } : {}),
        });
      } else {
        contributions.push({
          label: item.label,
          value: item.value,
          bonusType,
          status: "suppressed",
          effectiveValue: 0,
          ...(item.sourceEffectId ? { sourceEffectId: item.sourceEffectId } : {}),
          reasonPt: `Suprimido por ${winner.label} (+${winner.value}).`,
          ruleNotePt: rulePt,
        });
      }
    }
    return winner.value;
  };

  const moraleMax = resolveMaxPool(morale, "morale", "SRD 3.5: bônus de moral não acumulam.");
  const luckMax = resolveMaxPool(luck, "luck", "SRD 3.5: bônus de sorte não acumulam.");

  let enhancementNetMax = 0;
  if (enhancement.length > 0) {
    let bestIdx = 0;
    for (let i = 1; i < enhancement.length; i += 1) {
      if (enhancement[i]!.value > enhancement[bestIdx]!.value) bestIdx = i;
    }
    const winner = enhancement[bestIdx]!;
    enhancementNetMax = Math.max(0, winner.value - weaponEnh);
    for (let i = 0; i < enhancement.length; i += 1) {
      const item = enhancement[i]!;
      if (i === bestIdx && enhancementNetMax > 0) {
        contributions.push({
          label: item.label,
          value: enhancementNetMax,
          bonusType: "enhancement",
          status: "applied",
          effectiveValue: enhancementNetMax,
          ...(item.sourceEffectId ? { sourceEffectId: item.sourceEffectId } : {}),
          ...(weaponEnh > 0
            ? {
                reasonPt: `Melhoria +${item.value} sobre arma +${weaponEnh} (+${enhancementNetMax} líquido).`,
                ruleNotePt: "SRD 3.5: bônus de melhoria no dano não acumulam.",
              }
            : {}),
        });
      } else {
        contributions.push({
          label: item.label,
          value: item.value,
          bonusType: "enhancement",
          status: "suppressed",
          effectiveValue: 0,
          ...(item.sourceEffectId ? { sourceEffectId: item.sourceEffectId } : {}),
          reasonPt:
            weaponEnh >= item.value
              ? `Suprimido por melhoria já presente na arma (+${weaponEnh}).`
              : `Suprimido por ${winner.label} (+${winner.value}).`,
          ruleNotePt: "SRD 3.5: bônus de melhoria não acumulam.",
        });
      }
    }
  }

  return {
    total: moraleMax + luckMax + enhancementNetMax + untypedAndPenalties,
    contributions,
  };
}

export interface AttackProfileBreakdownResult {
  attackBonus: number;
  iterativeBonuses: number[];
  hasExtraAttack: boolean;
  extraAttackSourceLabel?: string;
  extraAttackSuppressedLabels: string[];
  attackContributions: ModifierContribution[];
  attackContextual: ModifierContribution[];
  damageBonus: number;
  damageContributions: ModifierContribution[];
  damageContextual: ModifierContribution[];
  critRange: number;
  critMultiplier: number;
  critContributions: ModifierContribution[];
  reachFeet: number;
  rangeIncrement: number;
}

/**
 * Cálculo canônico incondicional de acerto, dano, crítico e alcance para um `AttackProfile`
 * (exatamente alinhado com `resolveAttack` em `lib/rules/combat/engine.ts`).
 */
export function effectiveAttackProfileBreakdown(
  actor: Combatant,
  attack: AttackProfile,
  opts: { isTacticsV2?: boolean; state?:Pick<CombatState,"map"|"combatants"> } = {},
): AttackProfileBreakdownResult {
  const ranged = attack.kind === "ranged" || attack.kind === "ranged-touch";
  const strMod = effectiveAbilityBreakdown(actor, "str").modifier;
  const dexMod = effectiveAbilityBreakdown(actor, "dex").modifier;
  const chosen = finesseAbility(actor, attack, strMod, dexMod);
  const sizeMod = SIZE_ATTACK_MOD[actor.size];
  const effectAtk = activeEffectAttackBreakdown(actor, attack,opts.state);
  const power = !ranged && attack.kind !== "touch" ? powerAttackValue(actor) : 0;
  const expertise = !ranged && attack.kind !== "touch" ? expertiseValue(actor) : 0;
  const pronePenalty = !ranged && hasCondition(actor, "prone") ? -4 : 0;
  const negLevelPenalty = -activeNegativeLevels(actor);

  const attackContributions: ModifierContribution[] = [
    { label: effectiveBab(actor) !== actor.bab ? "BBA (Poder Divino)" : "BBA", value: effectiveBab(actor), bonusType: "base", status: "applied" },
    { label: chosen.name, value: chosen.value, bonusType: "ability", status: "applied" },
  ];
  if (sizeMod !== 0) {
    attackContributions.push({ label: "Tamanho", value: sizeMod, bonusType: "size", status: "applied" });
  }
  if (attack.attackBonus !== 0) {
    attackContributions.push({
      label: attack.kind === "natural" ? "Perfil natural" : "Arma / Foco",
      value: attack.attackBonus,
      bonusType: (attack.enhancementBonus ?? 0) > 0 ? "enhancement" : "item",
      status: "applied",
    });
  }
  attackContributions.push(...effectAtk.contributions);
  if (power > 0) {
    attackContributions.push({ label: "Ataque Poderoso", value: -power, bonusType: "penalty", status: "applied" });
  }
  if (expertise > 0) {
    attackContributions.push({
      label: "Especialização em Combate",
      value: -expertise,
      bonusType: "penalty",
      status: "applied",
    });
  }
  if (pronePenalty !== 0) {
    attackContributions.push({ label: "Caído", value: pronePenalty, bonusType: "penalty", status: "applied" });
  }
  if (negLevelPenalty !== 0) {
    attackContributions.push({
      label: `Níveis negativos (${Math.abs(negLevelPenalty)})`,
      value: negLevelPenalty,
      bonusType: "penalty",
      status: "applied",
      ruleNotePt: "SRD 3.5: cada nível negativo impõe −1 em jogadas de ataque.",
    });
  }

  const defending=defendingValue(actor,undefined,attack);
  if(defending)attackContributions.push({label:"Defensora",value:-defending,bonusType:"penalty",status:"applied"});
  const attackBonus =
    effectiveBab(actor) +
    chosen.value +
    sizeMod +
    attack.attackBonus - defending +
    effectAtk.total -
    power -
    expertise +
    pronePenalty +
    negLevelPenalty;

  const iterativeBonuses =
    attack.kind === "natural"
      ? [attackBonus]
      : iterativePenalties(effectiveBab(actor)).map((pen) => attackBonus + pen);

  const attackContextual: ModifierContribution[] = [];
  if (!ranged) {
    attackContextual.push({
      label: "Flanqueamento",
      value: 2,
      bonusType: "circumstance",
      status: "contextual",
      reasonPt: "+2 quando aliado ameaça o alvo do lado oposto.",
    });
    attackContextual.push({
      label: "Terreno elevado",
      value: 1,
      bonusType: "circumstance",
      status: "contextual",
      reasonPt: "+1 em ataque corpo a corpo de elevação superior.",
    });
  }
  if (attack.kind === "ranged" && actor.feats.includes("point-blank-shot")) {
    attackContextual.push({
      label: "Tiro Certeiro",
      value: 1,
      bonusType: "feat",
      status: "contextual",
      reasonPt: "+1 em ataque e dano contra alvos a até 9 m (30 pés).",
    });
  }
  if (actor.favoredEnemy) {
    attackContextual.push({
      label: `Inimigo Predileto (${actor.favoredEnemy})`,
      value: 2,
      bonusType: "class",
      status: "contextual",
      reasonPt: `Aplicável contra criaturas do tipo ${actor.favoredEnemy}.`,
    });
  }
  if (actor.smiteArmed && !ranged) {
    const chaMod = Math.max(0, effectiveAbilityBreakdown(actor, "cha").modifier);
    attackContextual.push({
      label: "Destruir o Mal (armado)",
      value: chaMod,
      bonusType: "class",
      status: "contextual",
      reasonPt: `+${chaMod} no ataque e +${actor.level} no dano contra alvo elegível.`,
    });
  }
  if (effectAtk.hasExtraAttack) {
    attackContextual.push({
      label: `Ataque extra (${effectAtk.extraAttackSourceLabel})`,
      value: 1,
      bonusType: "untyped",
      status: "contextual",
      reasonPt:
        effectAtk.extraAttackSuppressedLabels.length > 0
          ? `+1 ataque adicional com bônus máximo em Ataque Total (não acumula com ${effectAtk.extraAttackSuppressedLabels.join(", ")}).`
          : "+1 ataque adicional com bônus máximo em Ataque Total.",
    });
  }

  // Dano
  const useStrMult = opts.isTacticsV2 !== false;
  const effectiveStrDamage = ranged
    ? 0
    : useStrMult && attack.strMultiplier !== undefined && strMod >= 0
      ? Math.floor(strMod * attack.strMultiplier)
      : strMod;
  const effectDmg = activeEffectMeleeDamageBreakdown(actor, attack,opts.state);
  const powerDamage = powerAttackDamageBonus(actor, attack);

  const damageContributions: ModifierContribution[] = [];
  if (!ranged && effectiveStrDamage !== 0) {
    damageContributions.push({
      label:
        attack.strMultiplier && attack.strMultiplier !== 1
          ? `Força (×${attack.strMultiplier})`
          : "Força",
      value: effectiveStrDamage,
      bonusType: "ability",
      status: "applied",
    });
  }
  if (attack.damageBonus !== 0) {
    damageContributions.push({
      label: "Arma / Especialização",
      value: attack.damageBonus,
      bonusType: (attack.enhancementBonus ?? 0) > 0 ? "enhancement" : "item",
      status: "applied",
    });
  }
  damageContributions.push(...effectDmg.contributions);
  if (powerDamage > 0) {
    damageContributions.push({
      label: "Ataque Poderoso",
      value: powerDamage,
      bonusType: "feat",
      status: "applied",
    });
  }

  if(defending)damageContributions.push({label:"Defensora",value:-defending,bonusType:"penalty",status:"applied"});
  const damageBonus = effectiveStrDamage + attack.damageBonus + effectDmg.total + powerDamage - defending;
  const damageContextual: ModifierContribution[] = [];
  if(mercifulActive(actor,attack))damageContextual.push({label:"Misericordiosa: +1d6 (não letal)",value:1,bonusType:"item",status:"contextual"});
  if (actor.sneakAttackDice > 0) {
    damageContextual.push({
      label: `Ataque Furtivo (+${actor.sneakAttackDice}d6)`,
      value: actor.sneakAttackDice,
      bonusType: "class",
      status: "contextual",
      reasonPt: "Quando alvo está flanqueado ou sem DES na CA (exceto imunes a crítico).",
    });
  }
  if ((actor.justiciarLevel ?? 0) >= 1 && attack.kind === "melee") {
    const exaurirDice = Math.min(4, 1 + Math.floor(((actor.justiciarLevel ?? 1) - 1) / 3));
    damageContextual.push({
      label: `Exaurir (+${exaurirDice}d6 não letal)`,
      value: exaurirDice,
      bonusType: "class",
      status: "contextual",
      reasonPt: "Em modo Sob Custódia (não letal) com alvo exposto.",
    });
  }

  // Margem de ameaça / crítico (Espinhos dobra se não já dobrado)
  const critContributions: ModifierContribution[] = [];
  let critRange = attack.critRange;
  const doublingEffects = (actor.activeEffects ?? []).filter((e) => e.doublesWeaponCritRange&&!spikesSuppressionReason(e,actor,attack,opts.state));
  if (attack.kind === "melee" && doublingEffects.length > 0) {
    if (attack.critRangeAlreadyDoubled) {
      for (const eff of doublingEffects) {
        critContributions.push({
          label: effectLabel(eff, "Espinhos"),
          value: 0,
          bonusType: "enhancement",
          status: "suppressed",
          effectiveValue: 0,
          sourceEffectId: eff.id,
          reasonPt: "Margem de ameaça já dobrada (Afiada ou Sucesso Decisivo Aprimorado).",
          ruleNotePt: "SRD 3.5: efeitos que dobram margem de ameaça não acumulam.",
        });
      }
    } else {
      critRange = Math.max(15, 2 * attack.critRange - 21);
      const winner = doublingEffects[0]!;
      critContributions.push({
        label: effectLabel(winner, "Espinhos"),
        value: attack.critRange - critRange,
        bonusType: "enhancement",
        status: "applied",
        sourceEffectId: winner.id,
        reasonPt: `Dobra margem de ameaça (${attack.critRange}–20 → ${critRange}–20).`,
      });
      for (const other of doublingEffects.slice(1)) {
        critContributions.push({
          label: effectLabel(other, "Espinhos"),
          value: 0,
          bonusType: "enhancement",
          status: "suppressed",
          effectiveValue: 0,
          sourceEffectId: other.id,
          reasonPt: `Suprimido por ${effectLabel(winner, "Espinhos")}.`,
        });
      }
    }
  }

  return {
    attackBonus,
    iterativeBonuses,
    hasExtraAttack: effectAtk.hasExtraAttack,
    ...(effectAtk.extraAttackSourceLabel
      ? { extraAttackSourceLabel: effectAtk.extraAttackSourceLabel }
      : {}),
    extraAttackSuppressedLabels: effectAtk.extraAttackSuppressedLabels,
    attackContributions,
    attackContextual,
    damageBonus,
    damageContributions,
    damageContextual,
    critRange,
    critMultiplier: attack.critMultiplier,
    critContributions,
    reachFeet: effectiveAttackReachFeet(actor, attack),
    rangeIncrement: weaponRangeIncrement(actor,attack),
  };
}

export interface SpeedBreakdownResult {
  totalFeet: number;
  baseFeet: number;
  deltaFeet: number;
  contributions: ModifierContribution[];
  modes: {
    mode: "land" | "climb" | "fly";
    labelPt: string;
    baseFeet: number;
    currentFeet: number;
    deltaFeet: number;
    contributions: ModifierContribution[];
  }[];
}

/**
 * Cálculo canônico de deslocamento (exatamente alinhado com `effectiveSpeedFeet`).
 */
export function effectiveSpeedBreakdown(actor: Combatant): SpeedBreakdownResult {
  const contributions: ModifierContribution[] = [];
  const tr = actor.activeTransformation;
  const baseUnbuffed = tr ? tr.baseSnapshot.speed : actor.speed;

  if (tr) {
    contributions.push({
      label: `Forma: ${tr.formNamePt}`,
      value: actor.speed,
      bonusType: "transformation",
      status: "applied",
      reasonPt: `Substitui deslocamento natural (${tr.baseSnapshot.speed} pés).`,
    });
  } else {
    contributions.push({
      label: "Base",
      value: actor.speed,
      bonusType: "base",
      status: "applied",
    });
  }

  const speedEffects = (actor.activeEffects ?? []).filter((e) => (e.speedBonus ?? 0) > 0);
  const wsEqSpeed = getWildShapeEquipmentState(actor);
  const equipEnhSpeed = actor.meldedEquipment
    ? (wsEqSpeed?.preservedSpeedBonus ?? 0)
    : Math.max(0, actor.equipmentSpeedBonus ?? 0);
  let bonus = 0;
  if (speedEffects.length > 0) {
    const winner = speedEffects.reduce((best, cur) =>
      (cur.speedBonus ?? 0) > (best.speedBonus ?? 0) ? cur : best,
    );
    const netBonus = Math.max(0, winner.speedBonus! - equipEnhSpeed);
    bonus = netBonus;
    for (const eff of speedEffects) {
      if (eff.id === winner.id && netBonus > 0) {
        contributions.push({
          label: effectLabel(eff, "Bônus de deslocamento"),
          value: netBonus,
          bonusType: "enhancement",
          status: "applied",
          effectiveValue: netBonus,
          sourceEffectId: eff.id,
          ...(equipEnhSpeed > 0
            ? {
                reasonPt: `Melhoria +${eff.speedBonus} pés sobre equipamento (+${equipEnhSpeed} pés): +${netBonus} pés líquido.`,
                ruleNotePt: "SRD 3.5: bônus de melhoria em deslocamento não se acumulam.",
              }
            : {}),
        });
      } else {
        contributions.push({
          label: effectLabel(eff, "Bônus de deslocamento"),
          value: eff.speedBonus!,
          bonusType: "enhancement",
          status: "suppressed",
          effectiveValue: 0,
          sourceEffectId: eff.id,
          reasonPt:
            equipEnhSpeed >= eff.speedBonus!
              ? `Suprimido por melhoria de equipamento (+${equipEnhSpeed} pés).`
              : `Suprimido por ${effectLabel(winner, "deslocamento")} (+${winner.speedBonus} pés).`,
          ruleNotePt: "SRD 3.5: bônus de melhoria em deslocamento não se acumulam.",
        });
      }
    }
  }

  let speed = actor.speed + bonus;
  const slowedEff = (actor.activeEffects ?? []).find((e) => e.slowed);
  const entangled = hasCondition(actor, "entangled");
  const exhausted = hasCondition(actor, "exhausted");
  if (entangled || slowedEff) {
    if (hasFreedomOfMovement(actor)) {
      contributions.push({
        label: entangled ? "Enredado" : effectLabel(slowedEff!, "Lentidão"),
        value: 0,
        bonusType: "penalty",
        status: "suppressed",
        effectiveValue: 0,
        reasonPt: "Movimentação Livre impede redução de deslocamento.",
      });
    } else {
      const halved = Math.max(5, Math.floor(speed / 2 / 5) * 5);
      const loss = halved - speed;
      speed = halved;
      contributions.push({
        label: entangled && slowedEff
          ? "Enredado / Lentidão (metade)"
          : entangled
            ? "Enredado (metade)"
            : `${effectLabel(slowedEff!, "Lentidão")} (metade)`,
        value: loss,
        bonusType: "penalty",
        status: "applied",
        ...(slowedEff ? { sourceEffectId: slowedEff.id } : {}),
      });
    }
  }
  if (exhausted && !(entangled || slowedEff)) {
    const halved = Math.max(5, Math.floor(speed / 2 / 5) * 5);
    const loss = halved - speed;
    speed = halved;
    contributions.push({
      label: "Exausto (metade)",
      value: loss,
      bonusType: "penalty",
      status: "applied",
      ruleNotePt: "SRD 3.5: personagem exausto move-se à metade do deslocamento.",
    });
  }
  if (hasCondition(actor, "blinded") && !(entangled || slowedEff || exhausted)) {
    const halved = Math.max(5, Math.floor(speed / 2 / 5) * 5);
    const loss = halved - speed;
    speed = halved;
    contributions.push({
      label: "Cego (metade)",
      value: loss,
      bonusType: "penalty",
      status: "applied",
      ruleNotePt: "SRD 3.5: criatura cega move-se à metade do deslocamento.",
    });
  }
  if (hasActiveBlink(actor)) {
    const blinked = applyBlinkSpeedReduction(speed);
    const loss = blinked - speed;
    if (loss < 0) {
      speed = blinked;
      contributions.push({
        label: "Piscar (3/4 do deslocamento)",
        value: loss,
        bonusType: "penalty",
        status: "applied",
        ruleNotePt: "SRD 3.5: Piscar reduz deslocamento para três quartos.",
      });
    }
  }

  const modes: SpeedBreakdownResult["modes"] = [
    {
      mode: "land",
      labelPt: "Terrestre",
      baseFeet: baseUnbuffed,
      currentFeet: speed,
      deltaFeet: speed - baseUnbuffed,
      contributions,
    },
  ];
  if ((actor.climbSpeed ?? 0) > 0) {
    modes.push({
      mode: "climb",
      labelPt: "Escalada",
      baseFeet: actor.climbSpeed!,
      currentFeet: actor.climbSpeed!,
      deltaFeet: 0,
      contributions: [
        { label: "Deslocamento de escalada", value: actor.climbSpeed!, bonusType: "base", status: "applied" },
      ],
    });
  }
  const bestFlight = getBestFlightCapability(actor);
  if (bestFlight && bestFlight.effectiveSpeedFeet > 0) {
    const manLabel = bestFlight.rules.labelPt;
    const isNatural = bestFlight.capability.sourceKind === "natural";
    modes.push({
      mode: "fly",
      labelPt: `Voo (${manLabel})`,
      baseFeet: isNatural ? bestFlight.effectiveSpeedFeet : 0,
      currentFeet: bestFlight.effectiveSpeedFeet,
      deltaFeet: isNatural ? 0 : bestFlight.effectiveSpeedFeet,
      contributions: [
        {
          label: bestFlight.capability.labelPt || "Voo",
          value: bestFlight.effectiveSpeedFeet,
          bonusType: isNatural
            ? "base"
            : bestFlight.capability.sourceKind === "transformation"
              ? "transformation"
              : "untyped",
          status: "applied",
        },
      ],
    });
  }

  return {
    totalFeet: speed,
    baseFeet: baseUnbuffed,
    deltaFeet: speed - baseUnbuffed,
    contributions,
    modes,
  };
}

/**
 * Sincroniza campos espelhados legados no `Combatant` (`abilityBonus`, `armorBonus`, `spellShieldBonus`,
 * `shieldBonus`, `deflection`, `feats`) a partir dos valores de base (`worn*`) e dos `activeEffects` atuais.
 * Garante retorno limpo à base quando efeitos expiram, são dissipados ou limpos.
 */
export function syncLegacyCombatantBuffFields(target: Combatant): void {
  reconcileTemporaryHpSources(target);
  const effects = target.activeEffects ?? [];

  // 1. abilityBonus (espelho de bulls-strength para compatibilidade legada)
  const bullEff = effects.find((e) => e.effectSpecId === "spell:bulls-strength");
  if (bullEff?.abilityBonus?.str) {
    target.abilityBonus = { ...(target.abilityBonus ?? {}), str: bullEff.abilityBonus.str };
  } else if (target.abilityBonus?.str !== undefined) {
    const rest = { ...target.abilityBonus };
    delete rest.str;
    target.abilityBonus = Object.keys(rest).length > 0 ? rest : undefined;
  }

  // 2. spellShieldBonus / shieldBonus
  const maxSpellShield = effects.reduce((best, e) => {
    const v = e.shieldBonus ?? (e.effectSpecId === "spell:shield" ? 4 : 0);
    return Math.max(best, v);
  }, 0);
  target.spellShieldBonus = maxSpellShield;
  const wornShield = resolveWornShieldBonus(target);
  target.shieldBonus = Math.max(wornShield, maxSpellShield);

  // 3. armorBonus (somente se wornArmorBonus foi capturado)
  if (typeof target.wornArmorBonus === "number") {
    const wornArmor = target.meldedEquipment
      ? (getWildShapeEquipmentState(target)?.preservedArmorBonus ?? 0)
      : target.wornArmorBonus;
    const mageArmorVal = effects.reduce(
      (best, e) => (e.effectSpecId === "spell:mage-armor" ? Math.max(best, e.armorBonus ?? 4) : best),
      0,
    );
    target.armorBonus = Math.max(wornArmor, mageArmorVal);
  }

  // 4. deflection (somente se wornDeflection foi capturado)
  if (typeof target.wornDeflection === "number") {
    const wsEq = getWildShapeEquipmentState(target);
    const baseDefl = target.meldedEquipment && wsEq ? wsEq.preservedDeflection : target.wornDeflection;
    const maxSpellDefl = effects.reduce((best, e) => Math.max(best, e.deflectionBonus ?? 0), 0);
    target.deflection = Math.max(baseDefl, maxSpellDefl);
  }

  // 5. legacy feats ("blessed", "resistance")
  const hasBless = effects.some((e) => e.effectSpecId === "spell:bless");
  if (!hasBless && target.feats.includes("blessed")) {
    target.feats = target.feats.filter((f) => f !== "blessed");
  }
  const hasResistance = effects.some((e) => e.effectSpecId === "spell:resistance");
  if (!hasResistance && target.feats.includes("resistance")) {
    target.feats = target.feats.filter((f) => f !== "resistance");
  }
}

export function isAttackKindMelee(kind: AttackKind): boolean {
  return kind === "melee" || kind === "natural" || kind === "touch";
}
