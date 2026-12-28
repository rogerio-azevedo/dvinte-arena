import { abilityModifier } from "./character";
import { effectiveAbilityBreakdown, type ModifierContribution } from "./ability-breakdown";
import { combatantHasNoConScore } from "./ability-damage";
import { hasCondition, isHelpless } from "./conditions";
import { rollD20, rollDie, type Rng } from "./dice";
import { greenStarAdeptUnnaturalMetabolismBonus } from "./green-star-adept";
import { hasDeathWardProtection, hasFreedomOfMovement } from "./spells/p1a-rules";
import { weaponAlignmentNegativeLevels } from "./negative-levels";
import { activeNegativeLevels } from "./spells/p1b-rules";
import { getWildShapeEquipmentState } from "./wild-shape-equipment";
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
  /** Host-proven suppression of magical protection at the subject. */
  poisonWardSuppressed?: boolean;
  halfOnSave?: boolean;
  evasionEligible?: boolean;
  immuneCreatureTypes?: string[];
  immuneRaces?: string[];
  /** Bônus de resistência condicional da aura Círculo Mágico contra o Mal (+2 vs criaturas Malignas). */
  magicCircleEvilBonus?: number;
  /** Bônus contextual explícito (ex.: +5 de Enfeitiçar Pessoa quando ameaçado/atacado, +2 Dominar contra a natureza). */
  extraBonus?: { label: string; value: number };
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
  > & { activeEffects?: Combatant["activeEffects"] },
  ctx: SaveContext = {},
): string | null {
  const creatureType = (target.creatureType ?? "").toLowerCase();
  const raceId = (target.raceId ?? "").toLowerCase();

  if (ctx.descriptor === "paralysis" && hasFreedomOfMovement(target)) {
    return "Movimentação Livre impede paralisia";
  }
  if (ctx.descriptor === "fear" && (target.fearAuraSuppressRadiusFeet ?? 0) > 0) {
    return "Estandarte do Olho da Tempestade suprime medo";
  }
  if (ctx.descriptor === "fear" && (target.activeEffects ?? []).some((e) => e.grantsFearImmunity)) {
    return "Heroísmo Maior (imune a efeitos de medo)";
  }
  const deathWard = hasDeathWardProtection(target);
  if (
    deathWard.active &&
    /morte|death|dreno|energia negativa|negative energy|inflict|infligir|enervation|slay|finger of death|circle of death|destruction/i.test(
      ctx.sourceLabel ?? "",
    )
  ) {
    return deathWard.fromSoulfire
      ? "Soulfire (imune a efeitos de morte, dreno e energia negativa)"
      : "Proteção contra a Morte (imune a efeitos de morte, dreno e energia negativa)";
  }

  if (ctx.descriptor === "sleep") {
    if ((target.activeEffects ?? []).some((e) => Boolean(e.grantsMindBlank))) {
      return "Mente em Branco (imune a efeitos mentais)";
    }
    if (target.undead) return "morto-vivo imune a sono";
    if (target.construct) return "constructo imune a sono";
    if (raceId === "elf" || raceId === "half-elf") {
      return raceId === "elf" ? "elfo imune a sono mágico" : "meio-elfo imune a sono mágico";
    }
  }
  if (ctx.descriptor === "mind-affecting" || ctx.descriptor === "fear") {
    if ((target.activeEffects ?? []).some((e) => Boolean(e.grantsMindBlank))) {
      return "Mente em Branco (imune a efeitos mentais)";
    }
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
    if (!ctx.poisonWardSuppressed && (target.activeEffects ?? []).some((effect) =>
      effect.effectSpecId === "spell:neutralize-poison" && effect.durationKind !== "permanent" && typeof effect.remainingRounds === "number" &&
      Number.isFinite(effect.remainingRounds) && effect.remainingRounds > 0 &&
      (effect.remainingSeconds === undefined || (typeof effect.remainingSeconds === "number" && Number.isFinite(effect.remainingSeconds) && effect.remainingSeconds > 0)))) {
      return "Neutralizar Veneno (imunidade temporária)";
    }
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

export interface DetailedSaveBreakdown {
  total: number;
  modifiers: RollModifier[];
  contributions: ModifierContribution[];
  contextual: ModifierContribution[];
}

function savePartBonusType(label: string): ModifierContribution["bonusType"] {
  const lower = label.toLowerCase();
  if (lower === "base") return "base";
  if (lower.includes("resist")) return "resistance";
  if (lower.includes("raça") || lower.includes("raca")) return "racial";
  if (lower.includes("talento")) return "feat";
  if (lower.includes("constit") || lower.includes("destrez") || lower.includes("sabedor")) return "ability";
  if (lower.includes("graça") || lower.includes("prestíg")) return "class";
  return "untyped";
}

/**
 * Calcula o bônus efetivo de resistência com breakdown estruturado (fontes aplicadas, suprimidas e contextuais)
 * conforme D&D 3.5 — única fonte de verdade para `resolveSavingThrow` e Ficha Viva.
 */
export function effectiveSaveBreakdownDetailed(
  target: Combatant,
  save: SaveType,
  ctx: SaveContext = {},
  opts: { includeContextualWhenUnscoped?: boolean; magicCircleAuraActive?: boolean } = {},
): DetailedSaveBreakdown {
  const modifiers: RollModifier[] = [];
  const contributions: ModifierContribution[] = [];
  const contextual: ModifierContribution[] = [];
  const parts = target.saveParts?.[save];
  const includeContextual = Boolean(opts.includeContextualWhenUnscoped);

  const wsEq = getWildShapeEquipmentState(target);
  if (parts && parts.length > 0) {
    let baseSum = 0;
    for (const part of parts) {
      baseSum += part.value;
      if (part.value !== 0 || part.label === "base") {
        const isResPart = part.label.toLowerCase().includes("resist");
        const displayLabel =
          isResPart && wsEq?.preservedResistanceLabelPt
            ? wsEq.preservedResistanceLabelPt
            : part.label;
        modifiers.push({ label: part.label, value: part.value });
        contributions.push({
          label: displayLabel,
          value: part.value,
          bonusType: savePartBonusType(part.label),
          status: "applied",
        });
      }
    }
    if (wsEq && wsEq.equipmentMelds && wsEq.baseResistance > wsEq.preservedResistance) {
      const meldedResItem = wsEq.items.find(
        (item) =>
          (item.status === "melded" || item.status === "unavailable") &&
          item.suppressedEffectsPt.some((s) => s.toLowerCase().includes("resist")),
      );
      contributions.push({
        label: meldedResItem ? `${meldedResItem.namePt} (resistência)` : "Equipamento mesclado (resistência)",
        value: wsEq.baseResistance,
        bonusType: "resistance",
        status: "suppressed",
        effectiveValue: 0,
        reasonPt:
          meldedResItem?.reasonPt ??
          "Equipamento de resistência mesclado na forma temporária (inativo).",
        ruleNotePt: "SRD 3.5 Forma Alternativa: itens mesclados ficam inativos salvo com Fecho Selvagem.",
      });
    }
    const hasResistanceSpellEffect = (target.activeEffects ?? []).some(
      (e) => e.effectSpecId === "spell:resistance",
    );
    const runtimeDelta = target.saves[save] - baseSum;
    if (runtimeDelta !== 0 && !hasResistanceSpellEffect) {
      const lbl = target.feats.includes("resistance") && runtimeDelta === 1 ? "magia Resistência" : "ajuste";
      modifiers.push({ label: lbl, value: runtimeDelta });
      contributions.push({
        label: lbl,
        value: runtimeDelta,
        bonusType: lbl === "magia Resistência" ? "resistance" : "untyped",
        status: "applied",
      });
    }
  } else {
    modifiers.push({ label: SAVE_LABEL[save], value: target.saves[save] });
    contributions.push({
      label: SAVE_LABEL[save],
      value: target.saves[save],
      bonusType: "base",
      status: "applied",
    });
  }

  // Delta do modificador do atributo governante (CON/DES/SAB) derivado de `effectiveAbilityBreakdown`:
  // cobre Vigor do Urso (+4 CON), Agilidade do Gato (+4 DES), Sabedoria da Coruja (+4 SAB),
  // Fúria (+4 CON), Fatigado (−2 DES), Enredado (−4 DES), dano e dreno de atributo — sem dupla contagem!
  const saveAbility = save === "fort" ? "con" : save === "ref" ? "dex" : "wis";
  if (!(saveAbility === "con" && combatantHasNoConScore(target))) {
    const abInfo = effectiveAbilityBreakdown(target, saveAbility);
    const baseMod = abilityModifier(target.abilities[saveAbility]);
    const abModDelta = abInfo.modifier - baseMod;
    if (abModDelta !== 0) {
      const abName = saveAbility.toUpperCase();
      const reasons: string[] = [];
      if (save === "fort" && hasCondition(target, "raging")) reasons.push("fúria (+4 CON)");
      if (save === "ref" && hasCondition(target, "exhausted")) reasons.push("exausto (−6 DES)");
      else if (save === "ref" && hasCondition(target, "fatigued")) reasons.push("fatigado (−2 DES)");
      if (save === "ref" && hasCondition(target, "entangled") && !hasFreedomOfMovement(target)) {
        reasons.push("enredado (−4 DES)");
      }
      if ((target.abilityDamage?.[saveAbility] ?? 0) > 0) reasons.push(`dano ${abName}`);
      if ((target.abilityDrain?.[saveAbility] ?? 0) > 0) reasons.push(`dreno ${abName}`);
      if (abInfo.netEnhancementGain > 0) {
        const appliedEnh = abInfo.contributions.find(
          (c) => c.bonusType === "enhancement" && c.status === "applied" && c.sourceEffectId,
        );
        reasons.push(appliedEnh?.label ?? `melhoria em ${abName}`);
      }
      const label = reasons.length > 0 ? reasons.join(" · ") : `ajuste de ${abName}`;
      modifiers.push({ label, value: abModDelta });
      contributions.push({
        label,
        value: abModDelta,
        bonusType: abModDelta > 0 ? "ability" : "penalty",
        status: "applied",
      });
    }
  }

  // Penalidade de medo (Abalado / Assustado / Apavorado: −2 em todos os TRs)
  if (
    hasCondition(target, "shaken") ||
    hasCondition(target, "frightened") ||
    hasCondition(target, "panicked")
  ) {
    modifiers.push({ label: "medo", value: -2 });
    contributions.push({
      label: "Medo (abalado/assustado/apavorado)",
      value: -2,
      bonusType: "penalty",
      status: "applied",
    });
  }

  // Níveis negativos (SRD 3.5: −1 em todos os TRs por nível negativo)
  const negLvls = activeNegativeLevels(target);
  if (negLvls > 0) {
    modifiers.push({ label: `níveis negativos (${negLvls})`, value: -negLvls });
    contributions.push({
      label: `Níveis negativos (${negLvls})`,
      value: -negLvls,
      bonusType: "penalty",
      status: "applied",
      ruleNotePt: "SRD 3.5: cada nível negativo impõe −1 em ataques, TRs, perícias e NC.",
    });
  }

  // Metabolismo Inatural (Adepto da Estrela Verde 2º/5º/8º): +2/+4/+6 vs veneno/sono/paralisia/necromancia
  const gsaMetab = greenStarAdeptUnnaturalMetabolismBonus(target.greenStarAdeptLevel ?? 0);
  if (gsaMetab > 0) {
    const matchesMetab =
      ctx.descriptor === "poison" ||
      ctx.descriptor === "sleep" ||
      ctx.descriptor === "paralysis" ||
      ctx.school === "necromancy";
    if (matchesMetab) {
      modifiers.push({ label: "Metabolismo Inatural", value: gsaMetab });
      contributions.push({
        label: "Metabolismo Inatural",
        value: gsaMetab,
        bonusType: "class",
        status: "applied",
      });
    } else if (includeContextual) {
      contextual.push({
        label: "Metabolismo Inatural",
        value: gsaMetab,
        bonusType: "class",
        status: "contextual",
        reasonPt: `+${gsaMetab} contra veneno, sono, paralisia e necromancia.`,
      });
    }
  }

  if (ctx.extraBonus && ctx.extraBonus.value !== 0) {
    modifiers.push({ label: ctx.extraBonus.label, value: ctx.extraBonus.value });
    contributions.push({
      label: ctx.extraBonus.label,
      value: ctx.extraBonus.value,
      bonusType: ctx.extraBonus.value > 0 ? "circumstance" : "penalty",
      status: "applied",
    });
  }

  // Acumulação SRD 3.5 de efeitos ativos nos TRs: Moral, Sorte, Resistência e Sem Tipo / Penalidades
  type SaveCandidate = { label: string; value: number; sourceEffectId?: string; isBaseEquipment?: boolean };
  const moralePool: SaveCandidate[] = [];
  const luckPool: SaveCandidate[] = [];
  const resistancePool: SaveCandidate[] = [];
  const fearBonusPool: SaveCandidate[] = [];
  let untypedSaveSum = 0;
  const seenNegativeSaveSpecs = new Set<string>();
  let activeRefBonus = 0;
  let hasSlow = false;
  let hasBlessEffect = false;

  if (save === "will" && hasCondition(target, "raging")) {
    moralePool.push({ label: "Fúria (moral)", value: 2 });
  }

  const existingEquipmentResistance = (target.saveParts?.[save] ?? []).reduce(
    (maxVal, part) =>
      part.label.toLowerCase().includes("resist") ? Math.max(maxVal, part.value) : maxVal,
    0,
  );
  const legacyFeatResistance =
    existingEquipmentResistance === 0 &&
    target.feats.includes("resistance") &&
    !(target.activeEffects ?? []).some((e) => e.effectSpecId === "spell:resistance")
      ? 1
      : 0;
  const baselineResistance = Math.max(existingEquipmentResistance, legacyFeatResistance);
  if (baselineResistance > 0) {
    resistancePool.push({
      label: existingEquipmentResistance > 0 ? "Equipamento (resistência)" : "Resistência (legado)",
      value: baselineResistance,
      isBaseEquipment: true,
    });
  }

  for (const eff of target.activeEffects ?? []) {
    const lbl = eff.label?.trim() || eff.effectSpecId;
    if (eff.saveBonus) {
      if (eff.saveBonus < 0) {
        const specKey = eff.effectSpecId || eff.id;
        if (seenNegativeSaveSpecs.has(specKey)) {
          contributions.push({
            label: lbl,
            value: eff.saveBonus,
            bonusType: "penalty",
            status: "suppressed",
            effectiveValue: 0,
            sourceEffectId: eff.id,
            reasonPt: "SRD 3.5: penalidades da mesma magia não se acumulam.",
          });
        } else {
          seenNegativeSaveSpecs.add(specKey);
          untypedSaveSum += eff.saveBonus;
          contributions.push({
            label: lbl,
            value: eff.saveBonus,
            bonusType: "penalty",
            status: "applied",
            sourceEffectId: eff.id,
          });
        }
      } else if (eff.bonusType === "morale") {
        moralePool.push({ label: lbl, value: eff.saveBonus, sourceEffectId: eff.id });
      } else if (eff.bonusType === "luck") {
        luckPool.push({ label: lbl, value: eff.saveBonus, sourceEffectId: eff.id });
      } else if (eff.bonusType === "resistance") {
        resistancePool.push({ label: lbl, value: eff.saveBonus, sourceEffectId: eff.id });
      } else {
        untypedSaveSum += eff.saveBonus;
        contributions.push({
          label: lbl,
          value: eff.saveBonus,
          bonusType: "untyped",
          status: "applied",
          sourceEffectId: eff.id,
        });
      }
    }
    if (eff.refBonus) {
      activeRefBonus += eff.refBonus;
      if (save === "ref") {
        contributions.push({
          label: lbl,
          value: eff.refBonus,
          bonusType: "dodge",
          status: "applied",
          sourceEffectId: eff.id,
        });
      }
    }
    if (eff.fearSaveBonus) {
      fearBonusPool.push({ label: lbl, value: eff.fearSaveBonus, sourceEffectId: eff.id });
      if (eff.effectSpecId === "spell:bless") hasBlessEffect = true;
    }
    if (eff.slowed && !hasFreedomOfMovement(target)) {
      hasSlow = true;
      if (save === "ref") {
        contributions.push({
          label: lbl,
          value: -1,
          bonusType: "penalty",
          status: "applied",
          sourceEffectId: eff.id,
        });
      }
    }
  }

  const resolveMaxSavePool = (
    pool: SaveCandidate[],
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

  const moraleSaveMax = resolveMaxSavePool(moralePool, "morale", "SRD 3.5: bônus de moral não acumulam.");
  const luckSaveMax = resolveMaxSavePool(luckPool, "luck", "SRD 3.5: bônus de sorte não acumulam.");

  // Resistência: compara base (saveParts) com efeitos `resistance` (ex.: magia Resistência +1 vs Manto +2)
  let resistanceSaveMax = 0;
  let netResistanceEffect = 0;
  if (resistancePool.length > 0) {
    let bestIdx = 0;
    for (let i = 1; i < resistancePool.length; i += 1) {
      const cur = resistancePool[i]!;
      const best = resistancePool[bestIdx]!;
      if (cur.value > best.value || (cur.value === best.value && cur.isBaseEquipment && !best.isBaseEquipment)) {
        bestIdx = i;
      }
    }
    const winner = resistancePool[bestIdx]!;
    resistanceSaveMax = winner.value;
    netResistanceEffect = Math.max(0, resistanceSaveMax - baselineResistance);
    for (let i = 0; i < resistancePool.length; i += 1) {
      const item = resistancePool[i]!;
      if (item.isBaseEquipment) {
        if (i !== bestIdx) {
          // Marca a entrada base já adicionada como suprimida
          const baseEntry = contributions.find(
            (c) => c.bonusType === "resistance" && c.status === "applied" && !c.sourceEffectId,
          );
          if (baseEntry) {
            baseEntry.status = "suppressed";
            baseEntry.effectiveValue = 0;
            baseEntry.reasonPt = `Substituído por ${winner.label} (+${winner.value}).`;
            baseEntry.ruleNotePt = "SRD 3.5: bônus de resistência não acumulam.";
          }
        }
        continue;
      }
      if (i === bestIdx && netResistanceEffect > 0) {
        contributions.push({
          label: item.label,
          value: item.value,
          bonusType: "resistance",
          status: "applied",
          effectiveValue: netResistanceEffect,
          ...(item.sourceEffectId ? { sourceEffectId: item.sourceEffectId } : {}),
          ...(baselineResistance > 0
            ? {
                reasonPt: `Substitui resistência de equipamento (+${baselineResistance}); ganho líquido +${netResistanceEffect}.`,
                ruleNotePt: "SRD 3.5: bônus de resistência não acumulam.",
              }
            : {}),
        });
      } else {
        contributions.push({
          label: item.label,
          value: item.value,
          bonusType: "resistance",
          status: "suppressed",
          effectiveValue: 0,
          ...(item.sourceEffectId ? { sourceEffectId: item.sourceEffectId } : {}),
          reasonPt: `Suprimido por ${winner.label} (+${winner.value}).`,
          ruleNotePt: "SRD 3.5: bônus de resistência não acumulam.",
        });
      }
    }
  }

  const activeSaveBonus = moraleSaveMax + luckSaveMax + netResistanceEffect + untypedSaveSum;
  if (activeSaveBonus !== 0) {
    modifiers.push({ label: "efeitos ativos", value: activeSaveBonus });
  }

  const effectiveResSoFar = Math.max(baselineResistance, resistanceSaveMax);
  if (ctx.magicCircleEvilBonus && ctx.magicCircleEvilBonus > 0) {
    const netCircleResistance = Math.max(0, ctx.magicCircleEvilBonus - effectiveResSoFar);
    if (netCircleResistance > 0) {
      modifiers.push({ label: "Círculo Mágico contra o Mal", value: netCircleResistance });
      contributions.push({
        label: "Círculo Mágico contra o Mal",
        value: ctx.magicCircleEvilBonus,
        effectiveValue: netCircleResistance,
        bonusType: "resistance",
        status: "applied",
      });
    }
  } else if (
    includeContextual &&
    (opts.magicCircleAuraActive ||
      (target.activeEffects ?? []).some(
        (e) =>
          (e.magicCircleAgainstEvilRadiusFeet ?? 0) > 0 ||
          Boolean(e.protectionFromEvil) ||
          Boolean(e.alignmentWard),
      ))
  ) {
    const netVsEvil = Math.max(0, 2 - effectiveResSoFar);
    const wardEff = (target.activeEffects ?? []).find((e) => Boolean(e.alignmentWard));
    const wardLabel = wardEff
      ? (wardEff.label ?? "Proteção/Círculo de Tendência")
      : !opts.magicCircleAuraActive &&
          !(target.activeEffects ?? []).some((e) => (e.magicCircleAgainstEvilRadiusFeet ?? 0) > 0)
        ? "Proteção contra o Mal"
        : "Círculo Mágico contra o Mal";
    contextual.push({
      label: wardLabel,
      value: 2,
      effectiveValue: netVsEvil,
      bonusType: "resistance",
      status: "contextual",
      reasonPt:
        netVsEvil > 0
          ? `+${netVsEvil} líquido contra efeitos de criaturas do polo oposto (+2 resistência).`
          : `Resistência +2 suprimida por resistência ativa (+${effectiveResSoFar}).`,
    });
  }

  if (save === "ref" && activeRefBonus !== 0) {
    modifiers.push({ label: "velocidade", value: activeRefBonus });
  }
  if (save === "ref" && hasSlow) {
    modifiers.push({ label: "lentidão", value: -1 });
  }

  if (!hasBlessEffect && target.feats.includes("blessed")) {
    fearBonusPool.push({ label: "Bênção", value: 1 });
  }
  const maxFearBonus = fearBonusPool.reduce((best, item) => Math.max(best, item.value), 0);
  if (ctx.descriptor === "fear" && maxFearBonus > 0) {
    // Em TR contra medo, o bônus moral contra medo não acumula com bônus moral geral já aplicado (ex.: Heroísmo/Fúria)
    const netFearMorale = Math.max(0, maxFearBonus - moraleSaveMax);
    if (netFearMorale > 0) {
      modifiers.push({ label: "moral vs medo", value: netFearMorale });
      contributions.push({
        label: "Moral vs medo",
        value: maxFearBonus,
        effectiveValue: netFearMorale,
        bonusType: "morale",
        status: "applied",
      });
    }
  } else if (includeContextual && maxFearBonus > 0) {
    const topFear = fearBonusPool.reduce((best, cur) => (cur.value > best.value ? cur : best));
    const netFear = Math.max(0, maxFearBonus - moraleSaveMax);
    contextual.push({
      label: `${topFear.label} (vs medo)`,
      value: maxFearBonus,
      effectiveValue: netFear,
      bonusType: "morale",
      status: "contextual",
      ...(topFear.sourceEffectId ? { sourceEffectId: topFear.sourceEffectId } : {}),
      reasonPt:
        netFear > 0
          ? `+${netFear} líquido contra efeitos de medo.`
          : `Suprimido por bônus de moral maior (+${moraleSaveMax}).`,
    });
  }

  // Traços raciais condicionais (PHB 3.5)
  const raceId = (target.raceId ?? "").toLowerCase();
  if (raceId === "dwarf") {
    if (ctx.source === "poison" || ctx.descriptor === "poison") {
      modifiers.push({ label: "anão vs veneno", value: 2 });
      contributions.push({ label: "Anão vs veneno", value: 2, bonusType: "racial", status: "applied" });
    } else if (ctx.source === "spell") {
      modifiers.push({ label: "anão vs magia", value: 2 });
      contributions.push({ label: "Anão vs magia", value: 2, bonusType: "racial", status: "applied" });
    } else if (includeContextual) {
      contextual.push({
        label: "Anão vs magia e veneno",
        value: 2,
        bonusType: "racial",
        status: "contextual",
        reasonPt: "+2 racial em resistências contra magias, habilidades similares e venenos.",
      });
    }
  }
  if (raceId === "elf" || raceId === "half-elf") {
    if (ctx.school === "enchantment") {
      modifiers.push({ label: "ancestralidade élfica vs encantamento", value: 2 });
      contributions.push({
        label: "Ancestralidade élfica vs encantamento",
        value: 2,
        bonusType: "racial",
        status: "applied",
      });
    } else if (includeContextual) {
      contextual.push({
        label: "Ancestralidade élfica vs encantamento",
        value: 2,
        bonusType: "racial",
        status: "contextual",
        reasonPt: "+2 racial contra magias e efeitos de encantamento.",
      });
    }
  }
  if (raceId === "gnome") {
    if (ctx.school === "illusion") {
      modifiers.push({ label: "gnomo vs ilusão", value: 2 });
      contributions.push({ label: "Gnomo vs ilusão", value: 2, bonusType: "racial", status: "applied" });
    } else if (includeContextual) {
      contextual.push({
        label: "Gnomo vs ilusão",
        value: 2,
        bonusType: "racial",
        status: "contextual",
        reasonPt: "+2 racial contra ilusões.",
      });
    }
  }
  if (raceId === "halfling") {
    if (ctx.descriptor === "fear") {
      modifiers.push({ label: "halfling vs medo", value: 2 });
      contributions.push({ label: "Halfling vs medo", value: 2, bonusType: "morale", status: "applied" });
    } else if (includeContextual) {
      contextual.push({
        label: "Halfling vs medo",
        value: 2,
        bonusType: "morale",
        status: "contextual",
        reasonPt: "+2 de moral contra medo.",
      });
    }
  }

  // Sentir Armadilhas (PHB 3.5 p.41/p.25: Ladino ou Bárbaro a partir do 3º nível, +1 a cada 3 níveis)
  if (save === "ref") {
    // Novas fichas carregam a soma das progressões reais (Ladino e Bárbaro).
    // Snapshots legados sem este campo retêm o cálculo anterior para compatibilidade.
    const trapSense = target.trapSenseBonus ??
      ((target.classId === "rogue" || target.classId === "barbarian") ? Math.floor(target.level / 3) : 0);
    if (trapSense > 0) {
      if (ctx.source === "trap") {
        modifiers.push({ label: "Sentir Armadilhas", value: trapSense });
        contributions.push({
          label: "Sentir Armadilhas",
          value: trapSense,
          bonusType: "class",
          status: "applied",
        });
      } else if (includeContextual) {
        contextual.push({
          label: "Sentir Armadilhas",
          value: trapSense,
          bonusType: "class",
          status: "contextual",
          reasonPt: `+${trapSense} em Reflexos contra armadilhas.`,
        });
      }
    }
  }

  const total = modifiers.reduce((sum, item) => sum + item.value, 0);
  return { total, modifiers, contributions, contextual };
}

/**
 * Calcula o bônus efetivo de resistência e seus modificadores discriminados conforme D&D 3.5.
 */
export function effectiveSaveBreakdown(
  target: Combatant,
  save: SaveType,
  ctx: SaveContext = {},
): { total: number; modifiers: RollModifier[] } {
  const detailed = effectiveSaveBreakdownDetailed(target, save, ctx);
  return { total: detailed.total, modifiers: detailed.modifiers };
}

/** Exact chance of failing the same saving throw without consuming combat RNG.
 * Used by deterministic AI only after its perception filter has selected a target.
 */
export function estimateSavingThrowFailureProbability(
  target: Combatant,
  save: SaveType,
  dc: number,
  ctx: SaveContext = {},
  opts: { naturalAuto?: boolean; dynamic?: boolean } = {},
): number {
  if (opts.dynamic !== false && immunityReasonForSave(target, ctx)) return 0;
  const bonus = opts.dynamic === false ? target.saves[save] : effectiveSaveBreakdown(target, save, ctx).total;
  let failures = 0;
  for (let roll = 1; roll <= 20; roll++) {
    const passed = opts.naturalAuto !== false
      ? roll !== 1 && (roll === 20 || roll + bonus >= dc)
      : roll + bonus >= dc;
    if (!passed) failures++;
  }
  return failures / 20;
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
  const bonus = (typeof healer.heal === "number" && Number.isFinite(healer.heal)
      ? healer.heal
      : abilityModifier(healer.abilities.wis))-weaponAlignmentNegativeLevels(healer);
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
