import { summarizeBuild } from "@/lib/game/build-character";
import { abilityModifier } from "@/lib/rules/character";
import {
  computeAnimalCompanionSheet,
  type AnimalCompanionRecord,
  type ComputedAnimalCompanionSheet,
} from "@/lib/rules/companions";
import { createRng, rollDie } from "@/lib/rules/dice";
import type { CharacterBuild, Combatant, HeroVitals } from "@/lib/rules/types";
import { P5_RESURRECTION_SPECS } from "./specs";
import type {
  CompanionDeathPenaltyResult,
  DeathMetadataRecord,
  HeroDeathPenaltyResult,
  P5ResurrectionSpellId,
} from "./types";

/**
 * Calcula estatísticas efetivas de um Companheiro Animal sob penalidades permanentes de morte
 * (`deathLostHd` e `deathLostCon`, Decisão D5 — SRD 3.5 `rule-sa-level-loss` + `raise-dead`).
 * Função pura e determinística, pronta para acoplar em `computeAnimalCompanionSheet` na integração.
 */
export function computeCompanionStatsWithDeathPenalties(
  baseSheet: ComputedAnimalCompanionSheet,
  deathLostHd: number,
  deathLostCon: number,
): {
  effectiveTotalHd: number;
  effectiveCon: number;
  maxHp: number;
  bab: number;
  saves: { fort: number; ref: number; will: number };
  poisonSaveDc: number | null;
  maxFeats: number;
  skillPointsBudget: number;
} {
  const safeLostHd = Math.max(0, Math.floor(deathLostHd));
  const safeLostCon = Math.max(0, Math.floor(deathLostCon));

  const baseHdTotal = Math.max(1, baseSheet.totalHd);
  const effectiveTotalHd = Math.max(1, baseHdTotal - safeLostHd);
  const actualLostHd = baseHdTotal - effectiveTotalHd;

  const baseCon = baseSheet.abilities.con;
  const effectiveCon = Math.max(1, baseCon - safeLostCon);
  const baseConMod = abilityModifier(baseCon);
  const effectiveConMod = abilityModifier(effectiveCon);
  const dexMod = abilityModifier(baseSheet.abilities.dex);
  const wisMod = abilityModifier(baseSheet.abilities.wis);

  // Perda de PV por DVs perdidos (Animal = d8 → média 4,5 + mod CON base) + perda por redução permanente de CON nos DVs restantes.
  const hpLossFromLostHd =
    actualLostHd > 0 ? Math.max(actualLostHd, Math.floor(actualLostHd * (4.5 + baseConMod))) : 0;
  const conModDrop = Math.max(0, baseConMod - effectiveConMod);
  const hpLossFromCon = conModDrop * effectiveTotalHd;
  const maxHp = Math.max(effectiveTotalHd, baseSheet.maxHp - hpLossFromLostHd - hpLossFromCon);

  const bab = Math.floor(effectiveTotalHd * 0.75);
  const saves = {
    fort: 2 + Math.floor(effectiveTotalHd / 2) + effectiveConMod,
    ref: 2 + Math.floor(effectiveTotalHd / 2) + dexMod,
    will: Math.floor(effectiveTotalHd / 3) + wisMod,
  };

  const hasPoison = baseSheet.abilitiesSpec.some((spec) => spec.effect.kind === "poison");
  const poisonSaveDc = hasPoison
    ? 10 + Math.floor(effectiveTotalHd / 2) + effectiveConMod
    : null;

  const maxFeats = 1 + Math.floor(effectiveTotalHd / 3);
  const skillPointsPerHd = Math.max(1, 2 + abilityModifier(baseSheet.abilities.int));
  const skillPointsBudget = skillPointsPerHd * (effectiveTotalHd + 3);

  return {
    effectiveTotalHd,
    effectiveCon,
    maxHp,
    bab,
    saves,
    poisonSaveDc,
    maxFeats,
    skillPointsBudget,
  };
}

/**
 * Avalia e calcula a penalidade permanente SRD 3.5 de *Reviver os Mortos* / *Ressurreição* /
 * *Ressurreição Verdadeira* sobre um Companheiro Animal (Decisão D5).
 * - Se `effectiveTotalHdBefore > 1`: perde 1 DV permanente (`deathLostHd += 1`).
 * - Se `effectiveTotalHdBefore === 1`: perde 2 pontos permanentes de CON (`deathLostCon += 2`);
 *   se isso reduzir CON para <= 0, a criatura NÃO pode ser revivida/ressuscitada.
 * - Irreparável por Restauração / Restauração Maior / descanso.
 */
export function evaluateCompanionResurrectionPenalty(input: {
  ownerBuild: Pick<CharacterBuild, "classId" | "level" | "classes" | "feats">;
  companion: AnimalCompanionRecord;
  deathMetadata?: DeathMetadataRecord | null;
  spellId: P5ResurrectionSpellId;
}): CompanionDeathPenaltyResult {
  const spec = P5_RESURRECTION_SPECS[input.spellId];
  const baseSheet = computeAnimalCompanionSheet(input.ownerBuild, input.companion);
  const previousDeathLostHd = Math.max(0, Math.floor(input.deathMetadata?.deathLostHd ?? 0));
  const previousDeathLostCon = Math.max(0, Math.floor(input.deathMetadata?.deathLostCon ?? 0));

  const before = computeCompanionStatsWithDeathPenalties(
    baseSheet,
    previousDeathLostHd,
    previousDeathLostCon,
  );

  let deltaLostHd = 0;
  let deltaLostCon = 0;

  if (spec.imposesPermanentPenalty) {
    if (before.effectiveTotalHd > 1) {
      deltaLostHd = 1;
    } else {
      if (before.effectiveCon - 2 <= 0) {
        return {
          survivable: false,
          blockReason: {
            code: "con-too-low-for-penalty",
            messagePt: `${input.companion.name} possui 1 DV efetivo e CON ${before.effectiveCon}; perder 2 pontos de Constituição reduziria CON a 0 ou menos (bloqueado pelo SRD 3.5).`,
          },
          baseTotalHd: baseSheet.totalHd,
          previousDeathLostHd,
          previousDeathLostCon,
          deltaLostHd: 0,
          deltaLostCon: 0,
          nextDeathLostHd: previousDeathLostHd,
          nextDeathLostCon: previousDeathLostCon,
          effectiveTotalHdBefore: before.effectiveTotalHd,
          effectiveTotalHdAfter: before.effectiveTotalHd,
          effectiveConBefore: before.effectiveCon,
          effectiveConAfter: before.effectiveCon,
          previousMaxHp: before.maxHp,
          nextMaxHp: before.maxHp,
          hpOnReturn: 0,
          nextBab: before.bab,
          nextSaves: before.saves,
          nextPoisonSaveDc: before.poisonSaveDc,
          nextMaxFeats: before.maxFeats,
          nextSkillPointsBudget: before.skillPointsBudget,
          restorationImmutable: true,
          summaryPt: "Constituição insuficiente para suportar a penalidade permanente de ressurreição.",
        };
      }
      deltaLostCon = 2;
    }
  }

  const nextDeathLostHd = previousDeathLostHd + deltaLostHd;
  const nextDeathLostCon = previousDeathLostCon + deltaLostCon;
  const after = computeCompanionStatsWithDeathPenalties(
    baseSheet,
    nextDeathLostHd,
    nextDeathLostCon,
  );

  const hpOnReturn =
    spec.hpOnReturnMode === "equal-to-hd"
      ? Math.min(after.maxHp, after.effectiveTotalHd)
      : after.maxHp;

  const penaltyLabel = !spec.imposesPermanentPenalty
    ? "sem perda de DV ou CON"
    : deltaLostHd > 0
      ? `−${deltaLostHd} DV permanente (${before.effectiveTotalHd} → ${after.effectiveTotalHd} DV, PV máx. ${before.maxHp} → ${after.maxHp}, BBA +${after.bab}, Fort +${after.saves.fort}${after.poisonSaveDc !== null ? `, veneno CD ${after.poisonSaveDc}` : ""})`
      : `−${deltaLostCon} CON permanente (${before.effectiveCon} → ${after.effectiveCon} CON, PV máx. ${before.maxHp} → ${after.maxHp})`;

  return {
    survivable: true,
    baseTotalHd: baseSheet.totalHd,
    previousDeathLostHd,
    previousDeathLostCon,
    deltaLostHd,
    deltaLostCon,
    nextDeathLostHd,
    nextDeathLostCon,
    effectiveTotalHdBefore: before.effectiveTotalHd,
    effectiveTotalHdAfter: after.effectiveTotalHd,
    effectiveConBefore: before.effectiveCon,
    effectiveConAfter: after.effectiveCon,
    previousMaxHp: before.maxHp,
    nextMaxHp: after.maxHp,
    hpOnReturn,
    nextBab: after.bab,
    nextSaves: after.saves,
    nextPoisonSaveDc: after.poisonSaveDc,
    nextMaxFeats: after.maxFeats,
    nextSkillPointsBudget: after.skillPointsBudget,
    restorationImmutable: true,
    summaryPt: `${spec.namePt}: ${penaltyLabel}; retorna com ${hpOnReturn}/${after.maxHp} PV.`,
  };
}

/**
 * Aplica de forma pura as penalidades permanentes `deathLostHd` / `deathLostCon` sobre um `Combatant`
 * de companheiro animal recém-construído (pronto para acoplamento na próxima luta e após reload).
 */
export function applyCompanionDeathPenaltiesToCombatant(
  combatant: Combatant,
  penalty: CompanionDeathPenaltyResult,
): Combatant {
  const next = structuredClone(combatant);
  next.level = penalty.effectiveTotalHdAfter;
  next.hitDiceCount = penalty.effectiveTotalHdAfter;
  next.maxHp = penalty.nextMaxHp;
  next.hp = Math.min(penalty.nextMaxHp, next.hp);
  next.bab = penalty.nextBab;
  next.saves = { ...penalty.nextSaves };
  next.abilities = {
    ...next.abilities,
    con: penalty.effectiveConAfter,
  };
  next.deathLostLevels = penalty.nextDeathLostHd;
  next.deathLostCon = penalty.nextDeathLostCon;
  if (next.abilitiesSpec && penalty.nextPoisonSaveDc !== null) {
    next.abilitiesSpec = next.abilitiesSpec.map((spec) => {
      if (spec.effect.kind !== "poison") return spec;
      return {
        ...spec,
        effect: {
          ...spec.effect,
          saveDc: penalty.nextPoisonSaveDc!,
        },
      };
    });
  }
  return next;
}

/**
 * Avalia penalidades permanentes de morte para heróis (`deathLostLevels` / `deathLostCon`, Decisão D5),
 * incluindo a perda aleatória determinística de 50% das magias preparadas / espaços restantes em *Reviver os Mortos*.
 */
export function evaluateHeroResurrectionPenalty(input: {
  heroBuild: CharacterBuild;
  currentVitals?: HeroVitals | null;
  spellId: P5ResurrectionSpellId;
  /** Seed determinística para o teste de 50% de perda de magias preparadas/espaços (Reviver os Mortos). */
  rngSeed: number;
  preparedEntryIdsRemaining?: readonly string[];
  spontaneousSlotsRemainingByCircle?: Readonly<Record<string, number>>;
}): HeroDeathPenaltyResult {
  const spec = P5_RESURRECTION_SPECS[input.spellId];
  const baseSummary = summarizeBuild(input.heroBuild);
  const previousDeathLostLevels = Math.max(0, Math.floor(input.currentVitals?.deathLostLevels ?? 0));
  const previousDeathLostCon = Math.max(0, Math.floor(input.currentVitals?.deathLostCon ?? 0));

  const effectiveLevelBefore = Math.max(1, input.heroBuild.level - previousDeathLostLevels);
  const effectiveConBefore = Math.max(1, baseSummary.scores.con - previousDeathLostCon);

  let deltaLostLevels = 0;
  let deltaLostCon = 0;
  if (spec.imposesPermanentPenalty) {
    if (effectiveLevelBefore > 1) {
      deltaLostLevels = 1;
    } else {
      if (effectiveConBefore - 2 <= 0) {
        return {
          survivable: false,
          blockReason: {
            code: "con-too-low-for-penalty",
            messagePt: `${input.heroBuild.name} está no 1º nível efetivo com CON ${effectiveConBefore}; perder 2 pontos de Constituição reduziria CON a 0 ou menos (bloqueado pelo SRD 3.5).`,
          },
          previousLevel: input.heroBuild.level,
          previousDeathLostLevels,
          previousDeathLostCon,
          deltaLostLevels: 0,
          deltaLostCon: 0,
          nextDeathLostLevels: previousDeathLostLevels,
          nextDeathLostCon: previousDeathLostCon,
          effectiveLevelBefore,
          effectiveLevelAfter: effectiveLevelBefore,
          effectiveConBefore,
          effectiveConAfter: effectiveConBefore,
          estimatedMaxHpLoss: 0,
          nextMaxHp: Math.max(1, baseSummary.hp),
          hpOnReturn: 0,
          attackAndSavePenaltyFromLostLevels: previousDeathLostLevels,
          lostPreparedEntryIds: [],
          lostSpontaneousSlotsByCircle: {},
          restorationImmutable: true,
          summaryPt: "Constituição insuficiente para suportar a penalidade permanente de ressurreição.",
        };
      }
      deltaLostCon = 2;
    }
  }

  const nextDeathLostLevels = previousDeathLostLevels + deltaLostLevels;
  const nextDeathLostCon = previousDeathLostCon + deltaLostCon;
  const effectiveLevelAfter = Math.max(1, input.heroBuild.level - nextDeathLostLevels);
  const effectiveConAfter = Math.max(1, baseSummary.scores.con - nextDeathLostCon);

  const avgHpPerLevel = Math.max(1, Math.floor(baseSummary.hp / Math.max(1, input.heroBuild.level)));
  const hpLossFromLevels = nextDeathLostLevels * avgHpPerLevel;
  const conModDrop = Math.max(
    0,
    abilityModifier(baseSummary.scores.con) - abilityModifier(effectiveConAfter),
  );
  const hpLossFromCon = conModDrop * effectiveLevelAfter;
  const estimatedMaxHpLoss = hpLossFromLevels + hpLossFromCon;
  const nextMaxHp = Math.max(effectiveLevelAfter, baseSummary.hp - estimatedMaxHpLoss);
  const hpOnReturn =
    spec.hpOnReturnMode === "equal-to-hd" ? Math.min(nextMaxHp, effectiveLevelAfter) : nextMaxHp;

  const lostPreparedEntryIds: string[] = [];
  const lostSpontaneousSlotsByCircle: Record<string, number> = {};

  if (spec.losesHalfPreparedSpellsForCasters) {
    const rng = createRng(input.rngSeed);
    for (const entryId of input.preparedEntryIdsRemaining ?? []) {
      if (rollDie(rng, 100) <= 50) {
        lostPreparedEntryIds.push(entryId);
      }
    }
    for (const [circle, count] of Object.entries(input.spontaneousSlotsRemainingByCircle ?? {})) {
      let lost = 0;
      for (let i = 0; i < Math.max(0, Math.floor(count)); i += 1) {
        if (rollDie(rng, 100) <= 50) lost += 1;
      }
      if (lost > 0) lostSpontaneousSlotsByCircle[circle] = lost;
    }
  }

  const summaryPt = !spec.imposesPermanentPenalty
    ? `${spec.namePt}: sem perda de nível ou CON; retorna com ${hpOnReturn}/${nextMaxHp} PV.`
    : deltaLostLevels > 0
      ? `${spec.namePt}: −1 nível permanente (${effectiveLevelBefore} → ${effectiveLevelAfter}, PV máx. estimado ${nextMaxHp}); retorna com ${hpOnReturn}/${nextMaxHp} PV.`
      : `${spec.namePt}: −2 CON permanente (${effectiveConBefore} → ${effectiveConAfter} CON, PV máx. estimado ${nextMaxHp}); retorna com ${hpOnReturn}/${nextMaxHp} PV.`;

  return {
    survivable: true,
    previousLevel: input.heroBuild.level,
    previousDeathLostLevels,
    previousDeathLostCon,
    deltaLostLevels,
    deltaLostCon,
    nextDeathLostLevels,
    nextDeathLostCon,
    effectiveLevelBefore,
    effectiveLevelAfter,
    effectiveConBefore,
    effectiveConAfter,
    estimatedMaxHpLoss,
    nextMaxHp,
    hpOnReturn,
    attackAndSavePenaltyFromLostLevels: nextDeathLostLevels,
    lostPreparedEntryIds,
    lostSpontaneousSlotsByCircle,
    restorationImmutable: true,
    summaryPt,
  };
}
