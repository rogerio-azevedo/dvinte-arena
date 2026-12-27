import { effectiveAbilityBreakdown, hasNoConScore } from "../../ability-breakdown";
import { abilityModifier } from "../../character";
import { hasCondition } from "../../conditions";
import {
  projectEffectiveSheetView,
  type EffectiveSheetView,
  type ProjectEffectiveSheetInput,
} from "../../effective-sheet";
import { hasAntimagicSuppressionAt } from "../../flight";
import type {
  Ability,
  ActiveEffect,
  ActiveEffectBonusType,
  CombatState,
  Combatant,
  Condition,
  SaveType,
} from "../../types";
import { P6_MASS_BUFF_SPECS } from "./specs";
import type {
  P6AxisEvaluation,
  P6EffectiveSheetSupplement,
  P6ModifierContributionSummary,
  P6RageRestrictionView,
} from "./types";

const ALL_ABILITIES: readonly Ability[] = ["str", "dex", "con", "int", "wis", "cha"];
const FEAR_CONDITIONS: readonly Condition[] = ["shaken", "frightened", "panicked"];
const RAGE_ALLOWED_SKILLS = ["balance", "escape-artist", "intimidate", "ride"] as const;
const RAGE_ALLOWED_SKILL_SET = new Set<string>(RAGE_ALLOWED_SKILLS);
const RAGE_RESTRICTED_ABILITY_SET = new Set<Ability>(["cha", "dex", "int"]);

type CandidateEntry = {
  sourceEffectId: string;
  spellId: string;
  label: string;
  bonusType: ActiveEffectBonusType | "penalty";
  rawValue: number;
  /** Quando `true`, deduplica por `spellId` (mesma magia de conjuradores distintos não acumula). */
  dedupeBySpellId?: boolean;
};

function spellIdFromEffect(eff: ActiveEffect): string {
  return eff.effectSpecId.startsWith("spell:")
    ? eff.effectSpecId.slice("spell:".length).split(":")[0]!
    : eff.effectSpecId;
}

/**
 * Resolve empilhamento SRD 3.5 para um eixo numérico:
 * - Bônus tipados (`morale`, `luck`, `enhancement`, `resistance`, `size`, `deflection`, `circumstance`):
 *   apenas o maior de cada tipo prevalece; os demais ficam marcados como `"suppressed"`.
 * - Penalidades (`rawValue < 0`): empilham entre fontes distintas, mas a MESMA magia
 *   (ex.: dois lançamentos de `crushing-despair` por conjuradores diferentes) NÃO empilha consigo mesma.
 */
export function resolveP6AxisStacking(candidates: readonly CandidateEntry[]): P6AxisEvaluation {
  const contributions: P6ModifierContributionSummary[] = [];
  let total = 0;

  // 1. Bônus positivos agrupados por tipo
  const positiveByType = new Map<ActiveEffectBonusType, CandidateEntry[]>();
  const untypedPositive: CandidateEntry[] = [];
  const penalties: CandidateEntry[] = [];

  for (const cand of candidates) {
    if (cand.rawValue === 0) continue;
    if (cand.rawValue < 0) {
      penalties.push(cand);
    } else if (cand.bonusType === "untyped" || cand.bonusType === "dodge") {
      untypedPositive.push(cand);
    } else if (cand.bonusType !== "penalty") {
      const list = positiveByType.get(cand.bonusType) ?? [];
      list.push(cand);
      positiveByType.set(cand.bonusType, list);
    }
  }

  for (const [bType, pool] of positiveByType.entries()) {
    let bestIdx = 0;
    for (let i = 1; i < pool.length; i += 1) {
      if (pool[i]!.rawValue > pool[bestIdx]!.rawValue) bestIdx = i;
    }
    const winner = pool[bestIdx]!;
    total += winner.rawValue;
    for (let i = 0; i < pool.length; i += 1) {
      const item = pool[i]!;
      if (i === bestIdx) {
        contributions.push({
          sourceEffectId: item.sourceEffectId,
          spellId: item.spellId,
          label: item.label,
          bonusType: bType,
          rawValue: item.rawValue,
          appliedValue: item.rawValue,
          status: "applied",
        });
      } else {
        contributions.push({
          sourceEffectId: item.sourceEffectId,
          spellId: item.spellId,
          label: item.label,
          bonusType: bType,
          rawValue: item.rawValue,
          appliedValue: 0,
          status: "suppressed",
          reasonPt: `Suprimido por ${winner.label} (+${winner.rawValue} ${bType}); bônus do mesmo tipo não acumulam (SRD 3.5).`,
        });
      }
    }
  }

  for (const item of untypedPositive) {
    total += item.rawValue;
    contributions.push({
      sourceEffectId: item.sourceEffectId,
      spellId: item.spellId,
      label: item.label,
      bonusType: item.bonusType,
      rawValue: item.rawValue,
      appliedValue: item.rawValue,
      status: "applied",
    });
  }

  // 2. Penalidades: deduplica apenas mesma magia (`dedupeBySpellId`) — penalidades distintas acumulam
  const penaltiesBySpell = new Map<string, CandidateEntry[]>();
  const independentPenalties: CandidateEntry[] = [];
  for (const pen of penalties) {
    if (pen.dedupeBySpellId) {
      const list = penaltiesBySpell.get(pen.spellId) ?? [];
      list.push(pen);
      penaltiesBySpell.set(pen.spellId, list);
    } else {
      independentPenalties.push(pen);
    }
  }

  for (const pool of penaltiesBySpell.values()) {
    let worstIdx = 0;
    for (let i = 1; i < pool.length; i += 1) {
      if (pool[i]!.rawValue < pool[worstIdx]!.rawValue) worstIdx = i;
    }
    const winner = pool[worstIdx]!;
    total += winner.rawValue;
    for (let i = 0; i < pool.length; i += 1) {
      const item = pool[i]!;
      if (i === worstIdx) {
        contributions.push({
          sourceEffectId: item.sourceEffectId,
          spellId: item.spellId,
          label: item.label,
          bonusType: "penalty",
          rawValue: item.rawValue,
          appliedValue: item.rawValue,
          status: "applied",
        });
      } else {
        contributions.push({
          sourceEffectId: item.sourceEffectId,
          spellId: item.spellId,
          label: item.label,
          bonusType: "penalty",
          rawValue: item.rawValue,
          appliedValue: 0,
          status: "suppressed",
          reasonPt: `Sobreposição da mesma magia (${winner.label} ${winner.rawValue}); a mesma magia não acumula consigo mesma (SRD 3.5).`,
        });
      }
    }
  }

  for (const pen of independentPenalties) {
    total += pen.rawValue;
    contributions.push({
      sourceEffectId: pen.sourceEffectId,
      spellId: pen.spellId,
      label: pen.label,
      bonusType: "penalty",
      rawValue: pen.rawValue,
      appliedValue: pen.rawValue,
      status: "applied",
    });
  }

  return { total, contributions };
}

/** Verifica imunidade a medo concedida por `heroism-greater` (respeitando supressão por Campo Antimagia). */
export function hasP6FearImmunity(
  combatant: Combatant,
  state?: CombatState,
): { active: boolean; sourceEffectIds: readonly string[] } {
  if (state && hasAntimagicSuppressionAt(state, combatant)) {
    return { active: false, sourceEffectIds: [] };
  }
  const ids = (combatant.activeEffects ?? [])
    .filter((e) => e.effectSpecId === "spell:heroism-greater")
    .map((e) => e.id);
  return { active: ids.length > 0, sourceEffectIds: ids };
}

/** Verifica restrições ativas da magia `rage` (respeitando Campo Antimagia; sem fadiga ao encerrar). */
export function getP6RageRestrictions(
  combatant: Combatant,
  state?: CombatState,
): P6RageRestrictionView {
  if (state && hasAntimagicSuppressionAt(state, combatant)) {
    return {
      active: false,
      sourceEffectIds: [],
      blocksSpellcasting: false,
      blocksConcentrationSkill: false,
      blocksCombatExpertise: false,
      blocksCommandTriggerCompletionItems: false,
      allowedExceptionSkills: RAGE_ALLOWED_SKILLS,
      fatiguedOnEnd: false,
    };
  }
  const ids = (combatant.activeEffects ?? [])
    .filter((e) => e.effectSpecId === "spell:rage")
    .map((e) => e.id);
  const active = ids.length > 0;
  return {
    active,
    sourceEffectIds: ids,
    blocksSpellcasting: active,
    blocksConcentrationSkill: active,
    blocksCombatExpertise: active,
    blocksCommandTriggerCompletionItems: active,
    allowedExceptionSkills: RAGE_ALLOWED_SKILLS,
    fatiguedOnEnd: false,
  };
}

/**
 * Valida se uma perícia é permitida sob efeito da magia `rage` (idêntica à fúria bárbara SRD 3.5):
 * - Bloqueia Concentração sempre.
 * - Bloqueia perícias baseadas em CAR, DES ou INT, EXCETO:
 *   Equilíbrio (`balance`), Arte da Fuga (`escape-artist`), Intimidação (`intimidate`) e Cavalgar (`ride`).
 * - Perícias de FOR, CON (exceto Concentração) e SAB permanecem permitidas.
 */
export function isSkillAllowedDuringP6Rage(
  skillId: string,
  governingAbility: Ability,
): { allowed: boolean; reasonPt?: string } {
  const normalized = skillId.trim().toLowerCase();
  if (normalized === "concentration") {
    return {
      allowed: false,
      reasonPt: "Fúria impede o uso da perícia Concentração (SRD 3.5).",
    };
  }
  if (RAGE_ALLOWED_SKILL_SET.has(normalized)) {
    return { allowed: true };
  }
  if (RAGE_RESTRICTED_ABILITY_SET.has(governingAbility)) {
    return {
      allowed: false,
      reasonPt:
        "Fúria impede perícias baseadas em Carisma, Destreza ou Inteligência (exceto Equilíbrio, Arte da Fuga, Intimidação e Cavalgar).",
    };
  }
  return { allowed: true };
}

export type P6RageActionKind =
  | "melee-attack"
  | "ranged-attack"
  | "move"
  | "cast-spell"
  | "activate-command-item"
  | "activate-wand-or-scroll"
  | "combat-expertise"
  | "concentration-ability";

/** Valida se um tipo de ação tática é permitido sob efeito da magia `rage` (SRD 3.5). */
export function isActionAllowedDuringP6Rage(
  actionKind: P6RageActionKind,
): { allowed: boolean; reasonPt?: string } {
  switch (actionKind) {
    case "cast-spell":
      return { allowed: false, reasonPt: "Fúria impede conjuração de magias." };
    case "activate-command-item":
      return {
        allowed: false,
        reasonPt: "Fúria impede ativação de itens mágicos por palavra de comando.",
      };
    case "activate-wand-or-scroll":
      return {
        allowed: false,
        reasonPt: "Fúria impede uso de varinhas (gatilho) e pergaminhos (completamento).",
      };
    case "combat-expertise":
      return {
        allowed: false,
        reasonPt: "Fúria impede o uso de Especialização em Combate.",
      };
    case "concentration-ability":
      return {
        allowed: false,
        reasonPt: "Fúria impede habilidades que exigem paciência ou concentração.",
      };
    default:
      return { allowed: true };
  }
}

/**
 * Avalia o estado numérico completo SRD 3.5 de um combatente considerando TODOS os efeitos
 * ativos (incluindo os 11 efeitos P6-BUFFS + efeitos legados do motor como Bênção, Ajuda,
 * Heroísmo, Oração, Perdição, Poder Divino, Força dos Justos, Fúria Bárbara), com regras
 * estritas de não-empilhamento por tipo e deduplicação de mesma magia.
 */
export function evaluateP6EffectiveSheetSupplement(
  combatant: Combatant,
  state?: CombatState,
): P6EffectiveSheetSupplement {
  const suppressedByAntimagic = Boolean(state && hasAntimagicSuppressionAt(state, combatant));
  const effects = suppressedByAntimagic ? [] : (combatant.activeEffects ?? []);
  const fearImm = hasP6FearImmunity(combatant, state);
  const rageRestr = getP6RageRestrictions(combatant, state);
  const hasBarbarianRage = hasCondition(combatant, "raging");
  const hasSpellRage = rageRestr.active;

  // 1. Atributos: separa enhancement (já lido pelo motor), size (já lido) e morale (Fúria magia +2 vs Fúria bárbara +4)
  const abilities = {} as Record<
    Ability,
    {
      baseScore: number | null;
      nativeEffectiveScore: number | null;
      p6CompleteScore: number | null;
      p6MoraleBonus: number;
      p6EnhancementBonus: number;
      netAdditionalDelta: number;
    }
  >;

  let conDerivedHpBonus = 0;
  const hd = Math.max(1, Math.floor(combatant.hitDiceCount ?? combatant.level ?? 1));

  for (const ab of ALL_ABILITIES) {
    const nativeBr = effectiveAbilityBreakdown(combatant, ab);
    if (ab === "con" && hasNoConScore(combatant)) {
      abilities[ab] = {
        baseScore: null,
        nativeEffectiveScore: null,
        p6CompleteScore: null,
        p6MoraleBonus: 0,
        p6EnhancementBonus: 0,
        netAdditionalDelta: 0,
      };
      continue;
    }

    const p6Enh = effects.reduce((best, eff) => {
      const spId = spellIdFromEffect(eff);
      const spec = P6_MASS_BUFF_SPECS[spId as keyof typeof P6_MASS_BUFF_SPECS];
      if (spec?.numericEffect.abilityBonus?.bonusType === "enhancement") {
        return Math.max(best, spec.numericEffect.abilityBonus.bonuses[ab] ?? 0);
      }
      return best;
    }, 0);

    // Canal `morale` de atributos: Fúria Bárbara já adiciona +4 no nativeBr (não somar de novo!).
    // A magia Fúria adiciona +2 moral em FOR/CON; se o alvo NÃO está em Fúria Bárbara, ganha +2 líquido.
    // Se já está em Fúria Bárbara (+4 moral), +2 moral da magia Fúria fica suprimido (+0 líquido).
    let p6Morale = 0;
    let netAdditionalDelta = 0;
    if ((ab === "str" || ab === "con") && hasSpellRage) {
      p6Morale = 2;
      if (!hasBarbarianRage) {
        netAdditionalDelta = 2;
      }
    }

    const nativeScore = nativeBr.score ?? combatant.abilities[ab];
    const p6CompleteScore = nativeScore + netAdditionalDelta;

    if (ab === "con") {
      // Calcula PV extras derivados de CON (bears-endurance-mass + rage) sem dupla contagem com equipamento/base
      const baseConScore = nativeBr.baseScore ?? combatant.abilities.con;
      const conModGain = Math.max(0, abilityModifier(p6CompleteScore) - abilityModifier(baseConScore));
      const hasP6ConBuff = p6Enh > 0 || (hasSpellRage && !hasBarbarianRage);
      if (hasP6ConBuff && conModGain > 0) {
        conDerivedHpBonus = conModGain * hd;
      }
    }

    abilities[ab] = {
      baseScore: nativeBr.baseScore,
      nativeEffectiveScore: nativeScore,
      p6CompleteScore,
      p6MoraleBonus: p6Morale,
      p6EnhancementBonus: p6Enh,
      netAdditionalDelta,
    };
  }

  // 2. Ataques, Dano de Arma, TRs (Fort/Ref/Will), Perícias e Testes de Atributo
  const attackCandidates: CandidateEntry[] = [];
  const weaponDamageCandidates: CandidateEntry[] = [];
  const saveCandidates: Record<SaveType, CandidateEntry[]> = { fort: [], ref: [], will: [] };
  const skillCandidates: CandidateEntry[] = [];
  const abilityCheckCandidates: CandidateEntry[] = [];

  if (hasBarbarianRage) {
    saveCandidates.will.push({
      sourceEffectId: "condition:raging",
      spellId: "barbarian-rage",
      label: "Fúria Bárbara",
      bonusType: "morale",
      rawValue: 2,
    });
  }

  const hasFearCondition = FEAR_CONDITIONS.some((c) => hasCondition(combatant, c));
  const suppressedFearConditions = fearImm.active
    ? FEAR_CONDITIONS.filter((c) => hasCondition(combatant, c))
    : [];

  if (hasFearCondition && !fearImm.active) {
    for (const c of [attackCandidates, saveCandidates.fort, saveCandidates.ref, saveCandidates.will, skillCandidates, abilityCheckCandidates]) {
      c.push({
        sourceEffectId: "condition:fear",
        spellId: "condition:fear",
        label: "Medo (abalado/assustado/apavorado)",
        bonusType: "penalty",
        rawValue: -2,
        dedupeBySpellId: true,
      });
    }
  }

  for (const eff of effects) {
    const spId = spellIdFromEffect(eff);
    const label = eff.label?.trim() || spId;
    const p6Spec = P6_MASS_BUFF_SPECS[spId as keyof typeof P6_MASS_BUFF_SPECS];
    const dedupePenalty = Boolean(p6Spec?.numericEffect.nonStackingSameSpellPenalty);
    const bonusType: ActiveEffectBonusType = eff.bonusType ?? "untyped";

    if (eff.attackBonus) {
      attackCandidates.push({
        sourceEffectId: eff.id,
        spellId: spId,
        label,
        bonusType: eff.attackBonus < 0 ? "penalty" : bonusType,
        rawValue: eff.attackBonus,
        dedupeBySpellId: eff.attackBonus < 0 && dedupePenalty,
      });
    }

    if (eff.weaponDamageBonus) {
      weaponDamageCandidates.push({
        sourceEffectId: eff.id,
        spellId: spId,
        label,
        bonusType: eff.weaponDamageBonus < 0 ? "penalty" : bonusType,
        rawValue: eff.weaponDamageBonus,
        dedupeBySpellId: eff.weaponDamageBonus < 0 && dedupePenalty,
      });
    }

    if (eff.saveBonus) {
      for (const sv of ["fort", "ref", "will"] as const) {
        saveCandidates[sv].push({
          sourceEffectId: eff.id,
          spellId: spId,
          label,
          bonusType: eff.saveBonus < 0 ? "penalty" : bonusType,
          rawValue: eff.saveBonus,
          dedupeBySpellId: eff.saveBonus < 0 && dedupePenalty,
        });
      }
    }

    // Exclusivo de Vontade na magia `rage` (+1 moral SOMENTE em Vontade)
    if (p6Spec?.numericEffect.willSaveOnlyBonus) {
      saveCandidates.will.push({
        sourceEffectId: eff.id,
        spellId: spId,
        label,
        bonusType: p6Spec.numericEffect.bonusType,
        rawValue: p6Spec.numericEffect.willSaveOnlyBonus,
      });
    }

    // Testes de perícia (P6 + existentes `heroism`, `prayer`, `prayer:debuff`)
    if (p6Spec?.numericEffect.skillCheckBonus) {
      const val = p6Spec.numericEffect.skillCheckBonus;
      skillCandidates.push({
        sourceEffectId: eff.id,
        spellId: spId,
        label,
        bonusType: val < 0 ? "penalty" : p6Spec.numericEffect.bonusType,
        rawValue: val,
        dedupeBySpellId: val < 0 && dedupePenalty,
      });
    } else if (eff.effectSpecId === "spell:heroism") {
      skillCandidates.push({
        sourceEffectId: eff.id,
        spellId: "heroism",
        label,
        bonusType: "morale",
        rawValue: 2,
      });
    } else if (eff.effectSpecId === "spell:prayer") {
      skillCandidates.push({
        sourceEffectId: eff.id,
        spellId: "prayer",
        label,
        bonusType: "luck",
        rawValue: 1,
      });
    } else if (eff.effectSpecId === "spell:prayer:debuff") {
      skillCandidates.push({
        sourceEffectId: eff.id,
        spellId: "prayer:debuff",
        label,
        bonusType: "penalty",
        rawValue: -1,
        dedupeBySpellId: true,
      });
    }

    // Testes de atributo (`good-hope` +2 moral; `crushing-despair` -2 penalidade)
    if (p6Spec?.numericEffect.abilityCheckBonus) {
      const val = p6Spec.numericEffect.abilityCheckBonus;
      abilityCheckCandidates.push({
        sourceEffectId: eff.id,
        spellId: spId,
        label,
        bonusType: val < 0 ? "penalty" : p6Spec.numericEffect.bonusType,
        rawValue: val,
        dedupeBySpellId: val < 0 && dedupePenalty,
      });
    }
  }

  // Penalidade de CA da magia `rage`: −2 (não duplica −2 se o alvo já tem −2 da Fúria Bárbara)
  const acPenaltyFromP6 = hasSpellRage && !hasBarbarianRage ? -2 : 0;

  // PV temporários vindos das fontes P6 (`spell:heroism-greater`, `spell:virtue`)
  const tempHpFromP6 = (combatant.tempHpSources ?? [])
    .filter((s) => s.sourceId === "spell:heroism-greater" || s.sourceId === "spell:virtue")
    .reduce((sum, s) => sum + Math.max(0, s.remaining), 0);

  // Lacunas reais do motor compartilhado ativas neste combatente (transparência para o integrador)
  const sharedDeltas = new Set<string>();
  for (const eff of effects) {
    const spId = spellIdFromEffect(eff);
    const spec = P6_MASS_BUFF_SPECS[spId as keyof typeof P6_MASS_BUFF_SPECS];
    if (!spec) continue;
    for (const gap of spec.engineCompatibility.sharedIntegrationGaps) {
      sharedDeltas.add(gap);
    }
  }

  return {
    actorId: combatant.id,
    suppressedByAntimagic,
    abilities,
    attackBonus: resolveP6AxisStacking(attackCandidates),
    weaponDamageBonus: resolveP6AxisStacking(weaponDamageCandidates),
    saves: {
      fort: resolveP6AxisStacking(saveCandidates.fort),
      ref: resolveP6AxisStacking(saveCandidates.ref),
      will: resolveP6AxisStacking(saveCandidates.will),
    },
    skillChecks: resolveP6AxisStacking(skillCandidates),
    abilityChecks: resolveP6AxisStacking(abilityCheckCandidates),
    acPenaltyFromP6,
    fearImmunity: {
      active: fearImm.active,
      sourceEffectIds: fearImm.sourceEffectIds,
      suppressedFearConditions,
    },
    rageRestrictions: rageRestr,
    conDerivedHpBonus,
    tempHpFromP6,
    sharedEngineDeltasNeeded: Array.from(sharedDeltas),
  };
}

/**
 * Ponte somente leitura para Ficha Viva:
 * executa o projetor compartilhado REAL (`projectEffectiveSheetView`) sem modificá-lo
 * e devolve o suplemento numérico completo SRD 3.5 do lote P6-BUFFS para validação/integração.
 */
export function projectP6LiveSheetBridge(
  input: ProjectEffectiveSheetInput,
): {
  nativeSheet: EffectiveSheetView;
  p6Supplement: P6EffectiveSheetSupplement | null;
} {
  const nativeSheet = projectEffectiveSheetView(input);
  const p6Supplement = input.combatant
    ? evaluateP6EffectiveSheetSupplement(input.combatant, input.combat ?? undefined)
    : null;
  return { nativeSheet, p6Supplement };
}
