import { sanitizeWeaponAlignmentHpDelta } from "../equipment-property-runtime/weapon-property-state";
import { removableNegativeLevels,weaponAlignmentNegativeLevels } from "../negative-levels";
import { effectiveAbilityScoreDetailed, syncConHpFromAbilityShift } from "../ability-damage";
import { hasCondition, syncVitalConditions } from "../conditions";
import { combatDistanceFeet } from "../terrain";
import type { Ability, ActiveEffect, CombatState, Combatant, Condition, SaveType } from "../types";
import { canonicalizeSpellId } from "./canonical-id";
import { P1B_SPELL_IDS } from "./p1b-catalog";

export const ALL_ABILITY_KEYS: readonly Ability[] = ["str", "dex", "con", "int", "wis", "cha"] as const;

export const ABILITY_LABEL_PT: Readonly<Record<Ability, string>> = {
  str: "Força",
  dex: "Destreza",
  con: "Constituição",
  int: "Inteligência",
  wis: "Sabedoria",
  cha: "Carisma",
};

const P1B_SET = new Set<string>(P1B_SPELL_IDS);

export function isP1bSpellId(spellId: string): boolean {
  return P1B_SET.has(canonicalizeSpellId(spellId));
}

/**
 * Motivos obrigatórios de bloqueio fail-closed do lote P1B por componentes materiais/XP
 * ainda sem débito automático no motor (zero conjuração ou cura gratuita).
 */
export const P1B_MANDATORY_RESOURCE_BLOCK_REASONS: Readonly<Record<string, string>> = {
  restoration:
    "Restauração exige consumo de pó de diamante de 100 PO. A conjuração automática aguarda suporte ao componente material.",
  "restoration-greater":
    "Restauração Maior exige custo obrigatório de 500 XP. A conjuração automática aguarda suporte ao débito de XP em conjuração.",
};

/**
 * Calcula a Resistência à Magia efetiva de um combatente segundo SRD 3.5:
 * RM nunca acumula — prevalece sempre o maior valor entre RM inata/classe/item e magias ativas
 * (ex.: magia Resistência à Magia = 12 + NC). Dentro de Campo Antimagia, RM concedida por magia
 * é suprimida.
 */
export function effectiveSpellResistance(
  c: Pick<Combatant, "spellResistance" | "activeEffects"> | null | undefined,
  opts?: { inAntimagic?: boolean },
): number {
  if (!c) return 0;
  let best = Math.max(0, Math.floor(c.spellResistance ?? 0));
  if (!opts?.inAntimagic) {
    for (const eff of c.activeEffects ?? []) {
      const granted = Math.max(0, Math.floor(eff.spellResistanceValue ?? 0));
      if (granted > best) best = granted;
    }
  }
  return best;
}

/** SRD 3.5 Resistência à Magia: RM igual a 12 + nível de conjurador. */
export function computeSpellResistanceSpellValue(casterLevel: number): number {
  return 12 + Math.max(1, Math.floor(casterLevel));
}

/** Quantidade de níveis negativos temporários ativos (penalidade −1 ataques/TRs/perícias/NC e −5 PV por nível). */
export { activeNegativeLevels } from "../negative-levels";

/**
 * Sincroniza de forma determinística e idempotente a redução de PV efetivos (−5 por nível negativo, SRD 3.5)
 * sem jamais aplicar duas vezes em reload/recálculo e restaurando exatamente ao remover níveis negativos.
 */
export function syncNegativeLevelHpShift(target: Combatant): { hpDelta: number; died: boolean } {
  const neg = removableNegativeLevels(target);
  const prevApplied = target.negativeLevelHpDeltaApplied ?? 0;
  const prevWeapon=sanitizeWeaponAlignmentHpDelta(target.weaponAlignmentHpDeltaApplied);
  const neutralMax=target.maxHp-prevApplied-prevWeapon;
  // Allocate the capped reduction deterministically. If max HP bottoms out at
  // 1, dropping a weapon must not undo a still-active spell penalty, nor vice versa.
  const weaponDelta=Math.max(1,neutralMax-5*weaponAlignmentNegativeLevels(target))-neutralMax;
  const nextMax=Math.max(1,neutralMax+weaponDelta-5*neg);
  const spellDelta=nextMax-neutralMax-weaponDelta;
  const actualDiff=nextMax-target.maxHp;
  target.maxHp=nextMax;
  if(actualDiff!==0&&!hasCondition(target,"dead")){
    target.hp=Math.min(target.maxHp,target.hp+actualDiff);
    syncVitalConditions(target);
  }
  if(weaponDelta)target.weaponAlignmentHpDeltaApplied=weaponDelta;
  else delete target.weaponAlignmentHpDeltaApplied;
  if(spellDelta||prevApplied||target.negativeLevelHpDeltaApplied!==undefined)target.negativeLevelHpDeltaApplied=spellDelta;
  return {hpDelta:actualDiff,died:hasCondition(target,"dead")};
}

/** Aplica níveis negativos temporários (respeita Proteção contra a Morte / Soulfire / mortos-vivos / construtos). */
export function applyNegativeLevels(
  target: Combatant,
  count: number,
  opts?: { deathWardActive?: boolean },
): { applied: number; immuneReason?: string } {
  if (count <= 0) return { applied: 0 };
  if (target.undead || /\bundead\b/i.test(target.creatureType ?? "")) {
    return { applied: 0, immuneReason: "morto-vivo imune a níveis negativos" };
  }
  if (target.construct || /\bconstruct\b/i.test(target.creatureType ?? "")) {
    return { applied: 0, immuneReason: "constructo imune a níveis negativos" };
  }
  if (opts?.deathWardActive || target.deathAndNegativeEnergyImmune || target.activeEffects?.some((e) => e.grantsDeathWard)) {
    return { applied: 0, immuneReason: "Proteção contra a Morte bloqueia dreno de energia" };
  }
  target.negativeLevels = removableNegativeLevels(target) + Math.floor(count);
  syncNegativeLevelHpShift(target);
  return { applied: Math.floor(count) };
}

/** Condições encerradas por Cura Completa em Massa (`heal-mass`) conforme SRD 3.5. */
export const HEAL_MASS_CLEARED_CONDITIONS: readonly Condition[] = [
  "blinded",
  "confused",
  "dazed",
  "deafened",
  "diseased",
  "exhausted",
  "fatigued",
  "stunned",
] as const;

/** Verifica se a magia P1B/R2-B suporta seleção explícita multi-alvo (`targetIds`). */
export function isP1bMultiTargetSpell(spellId: string): boolean {
  const id = canonicalizeSpellId(spellId);
  return (
    id === "cure-light-wounds-mass" ||
    id === "cure-moderate-wounds-mass" ||
    id === "cure-serious-wounds-mass" ||
    id === "cure-critical-wounds-mass" ||
    id === "heal-mass" ||
    id === "remove-paralysis" ||
    id === "break-enchantment" ||
    id === "inflict-light-wounds-mass" ||
    id === "inflict-moderate-wounds-mass" ||
    id === "inflict-serious-wounds-mass" ||
    id === "inflict-critical-wounds-mass" ||
    id === "horrid-wilting" ||
    id === "bears-endurance-mass" ||
    id === "bulls-strength-mass" ||
    id === "cats-grace-mass" ||
    id === "eagles-splendor-mass" ||
    id === "foxs-cunning-mass" ||
    id === "owls-wisdom-mass" ||
    id === "vigorous-circle" ||
    id === "vigor-mass-lesser" ||
    id === "good-hope"
  );
}

/** Limite máximo de alvos SRD 3.5 (`null` = ilimitado, sujeito apenas a alcance Curto e dispersão 30 pés). */
export function getP1bMaxTargets(spellId: string, casterLevel: number): number | null {
  const cl = Math.max(1, Math.floor(casterLevel));
  switch (canonicalizeSpellId(spellId)) {
    case "cure-light-wounds-mass":
    case "cure-moderate-wounds-mass":
    case "cure-serious-wounds-mass":
    case "cure-critical-wounds-mass":
    case "inflict-light-wounds-mass":
    case "inflict-moderate-wounds-mass":
    case "inflict-serious-wounds-mass":
    case "inflict-critical-wounds-mass":
    case "break-enchantment":
    case "bears-endurance-mass":
    case "bulls-strength-mass":
    case "cats-grace-mass":
    case "eagles-splendor-mass":
    case "foxs-cunning-mass":
    case "owls-wisdom-mass":
    case "good-hope":
      return cl;
    case "vigorous-circle":
    case "vigor-mass-lesser":
      return Math.floor(cl/2);
    case "remove-paralysis":
      return 4;
    case "heal-mass":
    case "horrid-wilting":
      return null;
    default:
      return 1;
  }
}

/** Distância máxima entre quaisquer dois alvos selecionados em magias multi-alvo (SRD 3.5: 30 pés / 9 m; 60 pés / 18 m em Murchar Horrendo). */
export function getP1bMaxSpreadFeet(spellId: string): number {
  const id = canonicalizeSpellId(spellId);
  if (id === "horrid-wilting") return 60;
  return isP1bMultiTargetSpell(id) ? 30 : 0;
}

/** Valida distância par-a-par <= maxSpreadFeet entre TODOS os pares de alvos selecionados (SRD 3.5). */
export function validateMultiTargetPairwiseSpread(
  state: CombatState,
  targets: readonly Combatant[],
  maxSpreadFeet = 30,
): string | null {
  for (let i = 0; i < targets.length; i += 1) {
    for (let j = i + 1; j < targets.length; j += 1) {
      const a = targets[i]!;
      const b = targets[j]!;
      const dist = combatDistanceFeet(state, a, b);
      if (dist > maxSpreadFeet) {
        return `Alvos selecionados excedem a distância máxima de ${Math.round(maxSpreadFeet * 0.3)} m entre si (${a.name} e ${b.name} estão a ${Math.round(dist * 0.3)} m).`;
      }
    }
  }
  return null;
}

/** Verifica se a criatura está paralisada especificamente por FOR ou DES efetiva <= 0 (não curável por Remover Paralisia). */
export function isParalyzedByZeroAbilityScore(target: Combatant): boolean {
  const str = effectiveAbilityScoreDetailed(target, "str");
  const dex = effectiveAbilityScoreDetailed(target, "dex");
  return (str !== null && str <= 0) || (dex !== null && dex <= 0);
}

/** Identifica efeitos ativos de paralisia temporária ou Lentidão elegíveis para Remover Paralisia (SRD 3.5). */
export function isRemoveParalysisTargetEffect(eff: ActiveEffect): boolean {
  return Boolean(eff.slowed) || eff.conditions.includes("paralyzed");
}

/** Infere o tipo de TR original de um efeito de paralisia/lentidão para novo TR em Remover Paralisia (2–4 alvos). */
export function inferParalysisEffectSaveType(eff: ActiveEffect): SaveType {
  if (eff.saveType) return eff.saveType;
  if (eff.slowed || eff.effectSpecId === "spell:hold-person" || eff.school === "enchantment") {
    return "will";
  }
  return "fort";
}

/** Verifica se um efeito ativo representa uma doença (SRD 3.5 Remover Doença / Cura Completa em Massa). */
export function isDiseaseEffect(eff: ActiveEffect): boolean {
  return (
    Boolean(eff.isDisease) ||
    eff.effectSpecId.startsWith("disease:") ||
    eff.conditions.includes("diseased")
  );
}

/** Verifica se um efeito ativo representa uma penalidade mágica em um atributo específico (Restauração Menor/Normal/Maior). */
export function isMagicalAbilityPenaltyEffect(eff: ActiveEffect, ability?: Ability): boolean {
  if (!eff.abilityBonus) return false;
  if (ability) return (eff.abilityBonus[ability] ?? 0) < 0;
  return ALL_ABILITY_KEYS.some((ab) => (eff.abilityBonus?.[ab] ?? 0) < 0);
}

/** Verifica se um efeito ativo é uma aflição mental (confusão, insanidade, enfraquecimento mental) curável por Restauração Maior / Cura Completa em Massa. */
export function isMentalAfflictionEffect(eff: ActiveEffect): boolean {
  return (
    Boolean(eff.isMentalAffliction) ||
    eff.conditions.includes("confused") ||
    /confusion|insanity|feeblemind/i.test(eff.effectSpecId)
  );
}

/** Verifica se um efeito ativo é uma maldição removível por Remover Maldição / Dissipar Magia Maior / Quebrar Encantamento. */
export function isCurseEffect(eff: ActiveEffect): boolean {
  return (
    Boolean(eff.isCurse || eff.removableByRemoveCurse || eff.isCursedItemEffect) ||
    /(?:^|:)curse\b|bestow-curse|maldi/i.test(eff.effectSpecId)
  );
}

/**
 * Elegibilidade SRD 3.5 para **Dissipar Magia Maior**:
 * - Qualquer efeito mágico dissipável (`dispellable: true`), EXCETO Campo Antimagia.
 * - ADICIONALMENTE: qualquer efeito que *Remover Maldição* possa remover (`isCurse` / `removableByRemoveCurse`),
 *   MESMO quando `dispellable: false` (o que *Dissipar Magia* comum NÃO consegue dissipar).
 */
export function isGreaterDispelEligibleEffect(eff: ActiveEffect): boolean {
  if ((eff.antimagicFieldRadiusFeet ?? 0) > 0 && !isCurseEffect(eff)) return false;
  if (eff.dispellable) return true;
  return Boolean(eff.isCurse || eff.removableByRemoveCurse);
}

const ADVERSE_BREAK_CONDITIONS = new Set<Condition>([
  "paralyzed",
  "petrified",
  "confused",
  "blinded",
  "deafened",
  "dazed",
  "stunned",
  "shaken",
  "frightened",
  "panicked",
  "fatigued",
  "exhausted",
  "entangled",
  "sleeping",
  "unconscious",
  "helpless",
]);

function hasNegativeStatModifier(eff: ActiveEffect): boolean {
  if ((eff.attackBonus ?? 0) < 0 || (eff.saveBonus ?? 0) < 0 || (eff.acBonus ?? 0) < 0) return true;
  if ((eff.fearSaveBonus ?? 0) < 0 || (eff.speedBonus ?? 0) < 0) return true;
  if (eff.abilityBonus && ALL_ABILITY_KEYS.some((ab) => (eff.abilityBonus?.[ab] ?? 0) < 0)) return true;
  return false;
}

/**
 * Elegibilidade SRD 3.5 para **Quebrar Encantamento**:
 * - Escolas permitidas: Encantamento, Transmutação ou Maldição (incl. petrificação e item amaldiçoado).
 * - Nunca afeta Abjuração (exceto maldição), Evocação, Conjuração (exceto maldição), Ilusão, Adivinhação ou Necromancia não-maldição.
 * - Se não puder ser dissipado por *Dissipar Magia* (`dispellable === false`) e não for item amaldiçoado,
 *   funciona SOMENTE se a magia for de **5º círculo ou inferior** (`(eff.spellLevel ?? 0) <= 5`).
 * - Em aliados, libera efeitos adversos/maldições/lançados por inimigos sem remover buffs benéficos do próprio grupo.
 */
export function isBreakEnchantmentEligibleEffect(
  eff: ActiveEffect,
  target: Combatant,
  actor: Combatant,
  combatants?: readonly Combatant[],
): boolean {
  if ((eff.antimagicFieldRadiusFeet ?? 0) > 0 && !isCurseEffect(eff)) return false;
  const curse = isCurseEffect(eff);
  const schoolMatch = eff.school === "enchantment" || eff.school === "transmutation";
  const petrifiedMatch = eff.conditions.includes("petrified");
  if (!curse && !schoolMatch && !petrifiedMatch) return false;

  // Regra SRD 3.5: se a magia não pode ser dissipada por Dissipar Magia, Quebrar Encantamento só funciona se <= 5º círculo.
  if (eff.dispellable === false && !eff.isCursedItemEffect && (eff.spellLevel ?? 0) > 5) {
    return false;
  }

  // Em aliados, preserva buffs benéficos do próprio time (ex.: Força do Touro, Arma Mágica, Força dos Justos).
  if (target.team === actor.team) {
    const sourceActor = eff.sourceActorId
      ? combatants?.find((c) => c.id === eff.sourceActorId)
      : undefined;
    const fromEnemy = Boolean(sourceActor && sourceActor.team !== target.team);
    const adverse =
      curse ||
      petrifiedMatch ||
      Boolean(eff.slowed) ||
      eff.conditions.some((c) => ADVERSE_BREAK_CONDITIONS.has(c)) ||
      hasNegativeStatModifier(eff) ||
      fromEnemy;
    return adverse;
  }

  return true;
}

/** Recalcula e limpa condições/PV ligadas a CON e níveis negativos após restauração. */
export function reconcileRestoredVitals(target: Combatant): void {
  syncConHpFromAbilityShift(target);
  syncNegativeLevelHpShift(target);
  syncVitalConditions(target);
}
