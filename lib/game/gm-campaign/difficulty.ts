import { combinedEl, crPower } from "@/lib/data/srd";
import { elevationAt, hasTerrain } from "@/lib/rules/terrain";
import type { ArenaMap, CharacterBuild } from "@/lib/rules/types";
import { summarizeEncounterUnit } from "./creatures";
import type {
  GmCreatureSpec,
  GmDifficultyAssessment,
  GmDifficultyWarning,
  GmEncounterDraft,
} from "./types";

const RATING_LABELS: Record<GmDifficultyAssessment["rating"], string> = {
  trivial: "Muito fácil",
  favorable: "Favorável ao grupo",
  challenging: "Desafiador",
  hard: "Difícil",
  deadly: "Mortal / Muito exigente",
  incomplete: "Estimativa incompleta",
};

/**
 * Calcula estimativa advisory de dificuldade (NE/ND SRD 3.5) sem alterar estatísticas
 * nem reescalar criaturas selecionadas pelo mestre.
 */
export function evaluateEncounterDifficulty(
  draft: GmEncounterDraft,
  party: readonly CharacterBuild[],
  creatures: Record<string, GmCreatureSpec>,
  map: ArenaMap,
): GmDifficultyAssessment {
  const levels = party.length > 0 ? party.map((h) => Math.max(1, h.level)) : [1];
  const partyCount = party.length;
  const averagePartyLevel =
    Math.round((levels.reduce((sum, lvl) => sum + lvl, 0) / levels.length) * 10) / 10;
  const partyPower = levels.reduce((sum, lvl) => sum + crPower(lvl), 0);

  const enemyUnits = draft.units.filter((u) => u.team === "monsters");
  const visibleUnits = enemyUnits.filter((u) => !u.hidden);
  const hiddenUnits = enemyUnits.filter((u) => u.hidden);

  const visibleSummaries = visibleUnits.map((u) => ({
    unit: u,
    meta: summarizeEncounterUnit(u, creatures),
  }));
  const hiddenSummaries = hiddenUnits.map((u) => ({
    unit: u,
    meta: summarizeEncounterUnit(u, creatures),
  }));
  const allSummaries = [...visibleSummaries, ...hiddenSummaries];

  const missingCr = allSummaries.some((entry) => entry.meta.cr === null || entry.meta.cr <= 0);
  const visibleCrs = visibleSummaries
    .map((e) => e.meta.cr)
    .filter((cr): cr is number => cr !== null && cr > 0);
  const allCrs = allSummaries
    .map((e) => e.meta.cr)
    .filter((cr): cr is number => cr !== null && cr > 0);

  const visibleEl =
    !missingCr && visibleCrs.length > 0
      ? Math.round(combinedEl(visibleCrs) * 10) / 10
      : null;
  const totalEl =
    !missingCr && allCrs.length > 0
      ? Math.round(combinedEl(allCrs) * 10) / 10
      : null;

  // Ajuste de NE efetivo para grupos maiores/menores que 4 heróis (~+1 NE a cada dobra de poder)
  const effectivePartyLevel =
    partyCount > 0 ? Math.round((Math.log2(partyPower / 4) * 2 + 1) * 10) / 10 : averagePartyLevel;
  const referenceLevel = partyCount > 0 ? Math.max(1, effectivePartyLevel) : averagePartyLevel;
  const elDelta =
    visibleEl !== null ? Math.round((visibleEl - referenceLevel) * 10) / 10 : null;

  let rating: GmDifficultyAssessment["rating"] = "incomplete";
  if (missingCr || elDelta === null) {
    rating = "incomplete";
  } else if (elDelta <= -2) {
    rating = "trivial";
  } else if (elDelta < 0.5) {
    rating = "favorable";
  } else if (elDelta < 2) {
    rating = "challenging";
  } else if (elDelta < 3.5) {
    rating = "hard";
  } else {
    rating = "deadly";
  }

  const warnings: GmDifficultyWarning[] = [];

  if (missingCr) {
    warnings.push({
      code: "incomplete-cr",
      severity: "warn",
      message:
        "Há unidades sem ND confiável; o NE exibido é incompleto e nunca conta como zero silencioso.",
    });
  }

  const effectivePartyCount = Math.max(1, partyCount);
  if (visibleUnits.length >= effectivePartyCount * 2 && visibleUnits.length >= 4) {
    warnings.push({
      code: "action-economy",
      severity: "warn",
      message: `Economia de ações desfavorável: ${visibleUnits.length} inimigos visíveis contra ${effectivePartyCount} herói(s).`,
    });
  }

  if (hiddenUnits.length > 0) {
    warnings.push({
      code: "reinforcements",
      severity: "info",
      message: `${hiddenUnits.length} reforço(s) oculto(s) fora da onda inicial — NE combinado total sobe para ${totalEl ?? "indefinido"}.`,
    });
  }

  if (hasTerrain(map)) {
    const elevatedEnemies = visibleUnits.filter(
      (u) => elevationAt(map, u.position) > 0,
    ).length;
    if (elevatedEnemies > 0) {
      warnings.push({
        code: "verticality",
        severity: "info",
        message: `${elevatedEnemies} inimigo(s) começam em posição elevada (+1 ataque corpo a corpo / cobertura tática).`,
      });
    }
  }

  const casters = allSummaries.filter((e) => e.meta.isCaster).length;
  if (casters > 0) {
    warnings.push({
      code: "casters",
      severity: "info",
      message: `${casters} conjurador(es) no encontro; considere linhas de visão e foco em concentração.`,
    });
  }

  const controllers = allSummaries.filter(
    (e) => e.meta.hasSaveEffect || e.meta.hasGrapple,
  ).length;
  if (controllers > 0) {
    warnings.push({
      code: "special-control",
      severity: "info",
      message: `${controllers} criatura(s) com controle (agarrar/adesivo/paralisia por resistência).`,
    });
  }

  const partialSupport = allSummaries.filter((e) => e.meta.supportStatus !== "executable");
  if (partialSupport.length > 0) {
    const names = Array.from(new Set(partialSupport.map((e) => e.meta.name))).slice(0, 3);
    warnings.push({
      code: "partial-support",
      severity: "warn",
      message: `Habilidades parciais/pendentes no motor (${names.join(", ")}) — prepare arbitragem manual via Intervenção do Mestre.`,
    });
  }

  return {
    partyCount,
    averagePartyLevel,
    partyPower: Math.round(partyPower * 100) / 100,
    visibleEnemyCount: visibleUnits.length,
    hiddenEnemyCount: hiddenUnits.length,
    visibleEl,
    totalEl,
    elDelta,
    rating,
    ratingLabel: RATING_LABELS[rating],
    warnings,
  };
}
