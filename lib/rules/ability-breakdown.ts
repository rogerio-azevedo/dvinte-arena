import { abilityModifier } from "./character";
import { hasFreedomOfMovement } from "./spells/p1a-rules";
import { getWildShapeEquipmentState } from "./wild-shape-equipment";
import type { Ability, ActiveEffect, Combatant } from "./types";

export type BonusTypeTag =
  | "base"
  | "racial"
  | "class"
  | "level"
  | "armor"
  | "shield"
  | "natural-armor"
  | "natural-armor-enhancement"
  | "deflection"
  | "dodge"
  | "enhancement"
  | "morale"
  | "luck"
  | "resistance"
  | "circumstance"
  | "size"
  | "ability"
  | "feat"
  | "item"
  | "condition"
  | "penalty"
  | "ability-damage"
  | "ability-drain"
  | "transformation"
  | "untyped";

export type ContributionStatus = "applied" | "suppressed" | "contextual" | "info";

export interface ModifierContribution {
  id?: string;
  label: string;
  value: number;
  bonusType: BonusTypeTag;
  status: ContributionStatus;
  /** Ganho líquido quando substitui parcialmente um bônus menor do mesmo tipo. */
  effectiveValue?: number;
  /** Motivo legível em PT-BR quando suprimido, parcial ou contextual. */
  reasonPt?: string;
  /** ID do ActiveEffect correspondente (nunca vaza segredo de fonte oculta). */
  sourceEffectId?: string;
  /** Regra SRD 3.5 aplicável. */
  ruleNotePt?: string;
}

export const BONUS_TYPE_LABEL_PT: Readonly<Record<BonusTypeTag, string>> = {
  base: "Base",
  racial: "Racial",
  class: "Classe",
  level: "Nível",
  armor: "Armadura",
  shield: "Escudo",
  "natural-armor": "Armadura Natural",
  "natural-armor-enhancement": "Melhoria (Arm. Natural)",
  deflection: "Deflexão",
  dodge: "Esquiva",
  enhancement: "Melhoria",
  morale: "Moral",
  luck: "Sorte",
  resistance: "Resistência",
  circumstance: "Circunstância",
  size: "Tamanho",
  ability: "Atributo",
  feat: "Talento",
  item: "Item",
  condition: "Condição",
  penalty: "Penalidade",
  "ability-damage": "Dano de atributo",
  "ability-drain": "Dreno de atributo",
  transformation: "Transformação",
  untyped: "Sem tipo",
};

const ABILITY_NAME_PT: Record<Ability, string> = {
  str: "Força",
  dex: "Destreza",
  con: "Constituição",
  int: "Inteligência",
  wis: "Sabedoria",
  cha: "Carisma",
};

export function hasNoConScore(
  c: Pick<Combatant, "hasNoConScore" | "construct" | "undead" | "creatureType">,
): boolean {
  if (c.hasNoConScore || c.construct || c.undead) return true;
  const t = (c.creatureType ?? "").toLowerCase();
  return t.includes("construct") || t.includes("undead");
}

export function effectiveAbilityScoreFast(
  combatant: AbilityBreakdownCombatant,
  ability: Ability,
): number | null {
  if (ability === "con" && hasNoConScore(combatant)) return null;
  const hasEffects = (combatant.activeEffects?.length ?? 0) > 0;
  const hasConds = (combatant.conditions?.length ?? 0) > 0;
  if (
    !hasEffects &&
    !hasConds &&
    !combatant.abilityBonus &&
    !combatant.abilityDamage &&
    !combatant.abilityDrain
  ) {
    return Math.max(0, combatant.abilities[ability]);
  }
  return effectiveAbilityBreakdown(combatant, ability).score;
}

function effectLabel(eff: ActiveEffect, fallback: string): string {
  return eff.label?.trim() || fallback;
}

export interface AbilityBreakdownResult {
  ability: Ability;
  /** Valor efetivo final (`null` para CON em constructos/mortos-vivos). */
  score: number | null;
  /** Modificador efetivo final (`0` quando `score === null`). */
  modifier: number;
  /** Valor base de referência (sem buffs temporários/dano/dreno, preservando forma natural). */
  baseScore: number | null;
  baseModifier: number;
  /** Delta líquido em relação ao valor atual de `combatant.abilities[ability]` (já inclui forma se transformado). */
  runtimeDelta: number;
  /** Bônus de melhoria de equipamento atualmente ativo (0 se mesclado na transformação). */
  activeEquipmentEnhancement: number;
  /** Maior bônus de melhoria vindo de efeitos/magias ativos. */
  maxEffectEnhancement: number;
  /** Ganho líquido de melhoria sobre o equipamento ativo (`>= 0`). */
  netEnhancementGain: number;
  contributions: ModifierContribution[];
  contextual: ModifierContribution[];
}

export type AbilityBreakdownCombatant = Pick<
  Combatant,
  | "abilities"
  | "abilityBonus"
  | "abilityDamage"
  | "abilityDrain"
  | "equipmentAbilityBonuses"
  | "meldedEquipment"
  | "activeTransformation"
  | "warshaperLevel"
  | "freedomOfMovement"
  | "hasNoConScore"
  | "construct"
  | "undead"
  | "creatureType"
> & {
  conditions?: Combatant["conditions"];
  activeEffects?: Combatant["activeEffects"];
};

/**
 * Cálculo canônico D&D 3.5 de atributo efetivo (única fonte de verdade para motor de combate e Ficha Viva).
 */
export function effectiveAbilityBreakdown(
  combatant: AbilityBreakdownCombatant,
  ability: Ability,
  opts: { ignoreAbilityLoss?: boolean } = {},
): AbilityBreakdownResult {
  if (ability === "con" && hasNoConScore(combatant)) {
    return {
      ability,
      score: null,
      modifier: 0,
      baseScore: null,
      baseModifier: 0,
      runtimeDelta: 0,
      activeEquipmentEnhancement: 0,
      maxEffectEnhancement: 0,
      netEnhancementGain: 0,
      contributions: [
        {
          label: "Sem Constituição",
          value: 0,
          bonusType: "base",
          status: "info",
          reasonPt: "Constructos e mortos-vivos não possuem valor de Constituição (mod. +0).",
        },
      ],
      contextual: [],
    };
  }

  const contributions: ModifierContribution[] = [];
  const contextual: ModifierContribution[] = [];
  const conds = combatant.conditions ?? [];
  const effects = combatant.activeEffects ?? [];
  const tr = combatant.activeTransformation;
  const melded = Boolean(combatant.meldedEquipment || tr?.equipmentMelds);
  const wsEq = getWildShapeEquipmentState(combatant);
  const gearAll = combatant.equipmentAbilityBonuses ?? tr?.baseSnapshot.equipmentAbilityBonuses;
  const gearBonusRaw = Math.max(0, gearAll?.[ability] ?? 0);
  const activeGearEnh = wsEq
    ? Math.max(0, wsEq.preservedAbilities[ability] ?? 0)
    : melded
      ? 0
      : gearBonusRaw;
  const preservedGearLabel = wsEq?.preservedAbilityLabels?.[ability];

  const isPhysical = ability === "str" || ability === "dex" || ability === "con";
  const warshaperMorphic =
    Boolean(tr) && (combatant.warshaperLevel ?? 0) >= 2 && (ability === "str" || ability === "con")
      ? 4
      : 0;
  const draconicPolymorphBonus =
    tr?.sourceKind === "draconic-polymorph"
      ? ability === "str"
        ? 8
        : ability === "con"
          ? 2
          : 0
      : 0;

  const coreWithoutGearAndMorphic =
    combatant.abilities[ability] - activeGearEnh - warshaperMorphic - draconicPolymorphBonus;

  if (tr && isPhysical) {
    contributions.push({
      label: `Forma: ${tr.formNamePt}`,
      value: coreWithoutGearAndMorphic,
      bonusType: "transformation",
      status: "applied",
      reasonPt: `Substitui atributo físico natural (${tr.baseSnapshot.abilities[ability]}).`,
    });
    if (draconicPolymorphBonus > 0) {
      contributions.push({
        label: "Metamorfose Dracônica",
        value: draconicPolymorphBonus,
        bonusType: "transformation",
        status: "applied",
        reasonPt: "Bônus da magia sobre os atributos médios da forma (+8 FOR e +2 CON).",
      });
    }
    if (warshaperMorphic > 0) {
      contributions.push({
        label: "Corpo Mórfico (Metamorfo de Guerra)",
        value: warshaperMorphic,
        bonusType: "class",
        status: "applied",
        reasonPt: "Ativo somente enquanto transformado (+4 FOR e +4 CON).",
      });
    }
  } else {
    contributions.push({
      label: "Base da ficha",
      value: coreWithoutGearAndMorphic,
      bonusType: "base",
      status: "applied",
    });
  }

  type EnhCandidate = {
    label: string;
    value: number;
    sourceEffectId?: string;
    isGear?: boolean;
  };
  const enhCandidates: EnhCandidate[] = [];

  if (gearBonusRaw > 0 || activeGearEnh > 0) {
    if (activeGearEnh > 0) {
      enhCandidates.push({
        label: preservedGearLabel ?? `Equipamento (${ABILITY_NAME_PT[ability]})`,
        value: activeGearEnh,
        isGear: true,
      });
      if (gearBonusRaw > activeGearEnh) {
        contributions.push({
          label: `Equipamento mesclado (${ABILITY_NAME_PT[ability]})`,
          value: gearBonusRaw,
          bonusType: "enhancement",
          status: "suppressed",
          effectiveValue: 0,
          reasonPt: "Item não preservado fundiu-se à forma temporária.",
          ruleNotePt: "SRD 3.5 Forma Alternativa: itens fundidos ficam inativos.",
        });
      }
    } else if (melded) {
      const unavailableMatch = wsEq?.items.find(
        (item) =>
          item.status === "unavailable" &&
          item.suppressedEffectsPt.some((text) =>
            text.toLowerCase().includes(ABILITY_NAME_PT[ability].slice(0, 3).toLowerCase()),
          ),
      );
      contributions.push({
        label: unavailableMatch
          ? `${unavailableMatch.namePt} (${ABILITY_NAME_PT[ability]})`
          : `Equipamento (${ABILITY_NAME_PT[ability]})`,
        value: gearBonusRaw,
        bonusType: "enhancement",
        status: "suppressed",
        effectiveValue: 0,
        reasonPt:
          unavailableMatch?.reasonPt ??
          "Equipamento mesclado à forma temporária (não funciona enquanto transformado).",
        ruleNotePt: "SRD 3.5 Forma Alternativa: itens mesclados ficam inativos salvo exceção legal (Fecho Selvagem).",
      });
    }
  }

  let maxEffectEnh = 0;
  const spellPenaltyEntries: {
    label: string;
    value: number;
    sourceEffectId?: string;
    isRayOfEnfeeblement: boolean;
    isHellrime?: boolean;
  }[] = [];

  const idiocyPenalties:{id:string;label:string;value:number;suppressed:boolean}[]=[];
  for (const eff of effects) {
    const val = eff.abilityBonus?.[ability] ?? 0;
    if(eff.effectSpecId==="spell:touch-of-idiocy"&&eff.conditionClock&&val<0){
      idiocyPenalties.push({id:eff.id,label:effectLabel(eff,"Toque da Idiotice"),value:val,suppressed:Boolean(eff.idiocySuppressed)});
      continue;
    }
    if (val > 0) {
      maxEffectEnh = Math.max(maxEffectEnh, val);
      enhCandidates.push({
        label: effectLabel(eff, `Melhoria em ${ABILITY_NAME_PT[ability]}`),
        value: val,
        sourceEffectId: eff.id,
      });
    } else if (val < 0) {
      spellPenaltyEntries.push({
        label: effectLabel(eff, `Penalidade em ${ABILITY_NAME_PT[ability]}`),
        value: val,
        sourceEffectId: eff.id,
        isRayOfEnfeeblement: eff.effectSpecId === "spell:ray-of-enfeeblement",
        isHellrime: ability === "dex" && eff.effectSpecId === "invocation:hellrime-dex-penalty",
      });
    }
  }

  const legacyBonus = combatant.abilityBonus?.[ability] ?? 0;
  if (legacyBonus > 0 && maxEffectEnh < legacyBonus) {
    const bullEff =
      ability === "str"
        ? effects.find((e) => e.effectSpecId === "spell:bulls-strength")
        : undefined;
    maxEffectEnh = Math.max(maxEffectEnh, legacyBonus);
    enhCandidates.push({
      label: bullEff ? effectLabel(bullEff, "Força do Touro") : `Melhoria temporária (${ABILITY_NAME_PT[ability]})`,
      value: legacyBonus,
      ...(bullEff ? { sourceEffectId: bullEff.id } : {}),
    });
  } else if (legacyBonus < 0) {
    spellPenaltyEntries.push({
      label: `Penalidade temporária (${ABILITY_NAME_PT[ability]})`,
      value: legacyBonus,
      isRayOfEnfeeblement: false,
    });
  }

  let appliedEnhValue = 0;
  if (enhCandidates.length > 0) {
    let winnerIdx = 0;
    for (let i = 1; i < enhCandidates.length; i += 1) {
      const cur = enhCandidates[i]!;
      const best = enhCandidates[winnerIdx]!;
      if (cur.value > best.value || (cur.value === best.value && cur.isGear && !best.isGear)) {
        winnerIdx = i;
      }
    }
    const winner = enhCandidates[winnerIdx]!;
    appliedEnhValue = winner.value;
    for (let i = 0; i < enhCandidates.length; i += 1) {
      const cand = enhCandidates[i]!;
      if (i === winnerIdx) {
        const netOverGear = cand.isGear ? cand.value : Math.max(0, cand.value - activeGearEnh);
        contributions.push({
          label: cand.label,
          value: cand.value,
          bonusType: "enhancement",
          status: "applied",
          effectiveValue: cand.value,
          ...(cand.sourceEffectId ? { sourceEffectId: cand.sourceEffectId } : {}),
          ...(!cand.isGear && activeGearEnh > 0
            ? {
                reasonPt: `Substitui melhoria de equipamento (+${activeGearEnh}); ganho líquido +${netOverGear}.`,
                ruleNotePt: "SRD 3.5: bônus de melhoria não se acumulam.",
              }
            : {}),
        });
      } else {
        contributions.push({
          label: cand.label,
          value: cand.value,
          bonusType: "enhancement",
          status: "suppressed",
          effectiveValue: 0,
          ...(cand.sourceEffectId ? { sourceEffectId: cand.sourceEffectId } : {}),
          reasonPt: `Suprimido por ${winner.label} (+${winner.value}).`,
          ruleNotePt: "SRD 3.5: bônus de melhoria não se acumulam; aplica-se apenas o maior.",
        });
      }
    }
  }

  let runningScore = coreWithoutGearAndMorphic + draconicPolymorphBonus + warshaperMorphic + appliedEnhValue;

  // Bônus de tamanho em atributos (ex.: Força dos Justos +4 FOR / +2 CON — acumula com melhoria, mas não com outro bônus de tamanho).
  const sizeBonusCandidates: Array<{ label: string; value: number; sourceEffectId: string }> = [];
  for (const eff of effects) {
    const sval = eff.abilitySizeBonus?.[ability] ?? 0;
    if (sval > 0) {
      sizeBonusCandidates.push({
        label: effectLabel(eff, `Tamanho (${ABILITY_NAME_PT[ability]})`),
        value: sval,
        sourceEffectId: eff.id,
      });
    }
  }
  if (sizeBonusCandidates.length > 0) {
    let bestIdx = 0;
    for (let i = 1; i < sizeBonusCandidates.length; i += 1) {
      if (sizeBonusCandidates[i]!.value > sizeBonusCandidates[bestIdx]!.value) bestIdx = i;
    }
    const winner = sizeBonusCandidates[bestIdx]!;
    runningScore += winner.value;
    for (let i = 0; i < sizeBonusCandidates.length; i += 1) {
      const cand = sizeBonusCandidates[i]!;
      if (i === bestIdx) {
        contributions.push({
          label: cand.label,
          value: cand.value,
          bonusType: "size",
          status: "applied",
          sourceEffectId: cand.sourceEffectId,
          ruleNotePt: "SRD 3.5: bônus de tamanho acumula com melhoria, mas não com outro bônus de tamanho.",
        });
      } else {
        contributions.push({
          label: cand.label,
          value: cand.value,
          bonusType: "size",
          status: "suppressed",
          effectiveValue: 0,
          sourceEffectId: cand.sourceEffectId,
          reasonPt: `Suprimido por ${winner.label} (+${winner.value}).`,
          ruleNotePt: "SRD 3.5: bônus do mesmo tipo (tamanho) não se acumulam.",
        });
      }
    }
  }

  // Enlarge Person's -2 DEX is a size penalty, not damage or drain.
  // One most severe size penalty; cannot lower the ability below 1 by itself.
  const sizePenalty=effects.filter(e=>(e.abilitySizeBonus?.[ability]??0)<0)
    .sort((a,b)=>(a.abilitySizeBonus?.[ability]??0)-(b.abilitySizeBonus?.[ability]??0))[0];
  if(sizePenalty){
    const raw=sizePenalty.abilitySizeBonus![ability]!;
    const applied=Math.max(raw,Math.min(0,1-runningScore));
    runningScore+=applied;
    contributions.push({label:effectLabel(sizePenalty,"Penalidade de tamanho"),value:applied,
      bonusType:"size",status:"applied",sourceEffectId:sizePenalty.id,
      ruleNotePt:"A penalidade de tamanho não reduz o atributo abaixo de 1."});
  }

  if (conds.includes("raging") && (ability === "str" || ability === "con")) {
    runningScore += 4;
    contributions.push({
      label: "Fúria",
      value: 4,
      bonusType: "condition",
      status: "applied",
      ruleNotePt: "Fúria concede +4 em Força e Constituição.",
    });
  }
  if (conds.includes("exhausted") && (ability === "str" || ability === "dex")) {
    runningScore -= 6;
    contributions.push({
      label: "Exausto",
      value: -6,
      bonusType: "penalty",
      status: "applied",
      ruleNotePt: "Exausto impõe −6 em Força e Destreza e metade do deslocamento (não acumula com Fatigado).",
    });
  } else if (conds.includes("fatigued") && (ability === "str" || ability === "dex")) {
    runningScore -= 2;
    contributions.push({
      label: "Fatigado",
      value: -2,
      bonusType: "penalty",
      status: "applied",
      ruleNotePt: "Fatigado impõe −2 em Força e Destreza.",
    });
  }
  if (conds.includes("entangled") && ability === "dex") {
    if (hasFreedomOfMovement(combatant)) {
      contributions.push({
        label: "Enredado",
        value: -4,
        bonusType: "penalty",
        status: "suppressed",
        effectiveValue: 0,
        reasonPt: "Ignorado por Movimentação Livre.",
      });
    } else {
      runningScore -= 4;
      contributions.push({
        label: "Enredado",
        value: -4,
        bonusType: "penalty",
        status: "applied",
        ruleNotePt: "SRD 3.5: Enredado impõe −4 em Destreza.",
      });
    }
  }

  const hellrimeWinner = spellPenaltyEntries.filter(p=>p.isHellrime).reduce<typeof spellPenaltyEntries[number] | undefined>(
    (best,p) => !best || p.value < best.value ? p : best, undefined,
  );
  for (const pen of spellPenaltyEntries) {
    if (pen.isHellrime && pen !== hellrimeWinner) {
      contributions.push({
        label: pen.label, value: pen.value, bonusType: "penalty", status: "suppressed", effectiveValue: 0,
        ...(pen.sourceEffectId ? {sourceEffectId:pen.sourceEffectId} : {}),
        reasonPt: "Geada Infernal não acumula com outras Rajadas de Geada Infernal.",
      });
      continue;
    }
    let appliedPen = pen.value;
    if (pen.isRayOfEnfeeblement && runningScore + appliedPen < 1) {
      appliedPen = Math.min(0, 1 - runningScore);
    }
    runningScore += appliedPen;
    contributions.push({
      label: pen.label,
      value: appliedPen,
      bonusType: "penalty",
      status: "applied",
      ...(pen.sourceEffectId ? { sourceEffectId: pen.sourceEffectId } : {}),
      ...(pen.isRayOfEnfeeblement
        ? { ruleNotePt: "Raio do Enfraquecimento não reduz Força abaixo de 1." }
        : {}),
    });
  }

  if (!opts.ignoreAbilityLoss) {
    const dmg = Math.max(0, combatant.abilityDamage?.[ability] ?? 0);
    if (dmg > 0) {
      runningScore -= dmg;
      contributions.push({
        label: `Dano de ${ABILITY_NAME_PT[ability]}`,
        value: -dmg,
        bonusType: "ability-damage",
        status: "applied",
        ruleNotePt: "Dano temporário de atributo (recupera com descanso ou Restauração).",
      });
    }
    const drain = Math.max(0, combatant.abilityDrain?.[ability] ?? 0);
    if (drain > 0) {
      runningScore -= drain;
      contributions.push({
        label: `Dreno de ${ABILITY_NAME_PT[ability]}`,
        value: -drain,
        bonusType: "ability-drain",
        status: "applied",
        ruleNotePt: "Dreno permanente de atributo (exige Restauração ou Naberius 1/hora).",
      });
    }
  }

  const strongest=idiocyPenalties.filter(p=>!p.suppressed).sort((a,b)=>a.value-b.value||a.id.localeCompare(b.id))[0];
  for(const penalty of idiocyPenalties){
    const applies=penalty===strongest;
    const value=applies&&runningScore>0?Math.max(penalty.value,1-runningScore):0;
    runningScore+=value;
    contributions.push({label:penalty.label,value:applies?value:penalty.value,bonusType:"penalty",status:applies?"applied":"suppressed",
      effectiveValue:value,sourceEffectId:penalty.id,reasonPt:penalty.suppressed?"Campo Antimagia":applies?"Penalidade não reduz atributo positivo abaixo de 1.":"Mesmo efeito: somente a maior penalidade ativa."});
  }
  const finalScore = Math.max(0, runningScore);
  const baseScore = tr ? tr.baseSnapshot.abilities[ability] : combatant.abilities[ability];
  const netEnhancementGain = Math.max(0, maxEffectEnh - activeGearEnh);

  return {
    ability,
    score: finalScore,
    modifier: abilityModifier(finalScore),
    baseScore,
    baseModifier: abilityModifier(baseScore),
    runtimeDelta: finalScore - combatant.abilities[ability],
    activeEquipmentEnhancement: activeGearEnh,
    maxEffectEnhancement: maxEffectEnh,
    netEnhancementGain,
    contributions,
    contextual,
  };
}
