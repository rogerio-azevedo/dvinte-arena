import type { Position3D } from "../../types";
import { computeGridDistance3DFeet } from "./shared";
import type {
  GlobeEffectEvaluationInput,
  GlobeEffectEvaluationResult,
  GlobeOfInvulnerabilityState,
  GlobeSpellId,
} from "./types";

export function createGlobeOfInvulnerabilityState(params: {
  readonly spellId: GlobeSpellId;
  readonly casterId: string;
  readonly casterLevel: number;
  readonly origin: Position3D;
  readonly castSequence: number;
}): GlobeOfInvulnerabilityState {
  return {
    spellId: params.spellId,
    casterId: params.casterId,
    casterLevel: Math.max(1, Math.floor(params.casterLevel)),
    origin: { ...params.origin },
    radiusFeet: 10,
    immobile: true,
    maxExcludedSpellLevel: params.spellId === "globe-of-invulnerability" ? 4 : 3,
    castSequence: params.castSequence,
    active: true,
  };
}

/**
 * Avalia exclusão de efeitos mágicos sob `globe-of-invulnerability-lesser` (<= 3º círculo)
 * e `globe-of-invulnerability` (<= 4º círculo) segundo SRD 3.5 literal:
 * - Esfera imóvel de 10 pés de raio ancorada na origem da conjuração (conjurador pode sair e retornar sem penalidade).
 * - Exclui magias, SLAs e efeitos similares a magia de itens de nível <= 3 (Menor) ou <= 4 (Normal),
 *   usando o círculo apropriado à classe do conjurador (apenas Heighten Spell eleva o nível avaliado;
 *   metamagia comum de espaço maior NÃO fura o globo!).
 * - Independe de RM (`ignoresSpellResistance: true`): bloqueia inclusive magias com RM: Não (ex.: Flecha Ácida, Névoa Sólida).
 * - NÃO afeta habilidades Sobrenaturais (Su), Extraordinárias (Ex) nem armas mundanas.
 * - Qualquer magia pode ser conjurada PARA FORA ou ATRAVÉS do globo rumo a alvos externos.
 * - Efeitos JÁ ATIVOS antes da conjuração do globo NÃO são excluídos.
 * - Efeitos que entram no globo são SUPRIMIDOS, jamais dissipados (`dispelledIncomingEffect: false`).
 * - Dissipar Magia direcionado (`targeted`) PODE derrubar o globo; Dissipar Magia em área (`area`) NÃO derruba o globo.
 * - Globos sobrepostos não somam tetos (prevalece o maior teto aplicável: 3 ou 4, nunca 7).
 * - Falha fechado (`blocked-missing-state`) quando geometria, proveniência, nível de classe, ordem temporal ou modo de dispel faltam.
 */
export function evaluateGlobeEffect(
  input: GlobeEffectEvaluationInput,
): GlobeEffectEvaluationResult {
  const activeGlobes = input.globes.filter((g) => g.active);
  if (activeGlobes.length === 0) {
    return {
      status: "resolved",
      spellId: "globe-of-invulnerability-lesser",
      outcome: "no-active-globe",
      effectiveEvaluatedSpellLevel: null,
      highestActiveCap: 0,
      dispelledIncomingEffect: false,
      ignoresSpellResistance: true,
      reasonPt: "Nenhum Globo de Invulnerabilidade ativo.",
    };
  }

  const primaryGlobe = activeGlobes.reduce((best, cur) =>
    cur.maxExcludedSpellLevel > best.maxExcludedSpellLevel ? cur : best,
  );
  const highestActiveCap = primaryGlobe.maxExcludedSpellLevel;

  if (input.suppressedByAntimagic) {
    return {
      status: "resolved",
      spellId: primaryGlobe.spellId,
      outcome: "suppressed-by-antimagic",
      effectiveEvaluatedSpellLevel: null,
      highestActiveCap,
      dispelledIncomingEffect: false,
      ignoresSpellResistance: true,
      reasonPt: "Globo de Invulnerabilidade suprimido por Campo Antimagia.",
    };
  }

  if (input.dispelAttempt) {
    if (input.dispelAttempt.mode === "unknown") {
      return {
        status: "blocked-missing-state",
        spellId: primaryGlobe.spellId,
        missingStateKeys: ["dispelAttempt.mode"],
        reasonPt:
          "SRD 3.5 distingue Dissipar Magia direcionado (pode derrubar o globo) de Dissipar Magia em área (não derruba o globo); informe `dispelAttempt.mode`.",
      };
    }
    if (input.dispelAttempt.mode === "targeted") {
      return {
        status: "resolved",
        spellId: primaryGlobe.spellId,
        outcome: "dispel-targeted-can-bring-down-globe",
        effectiveEvaluatedSpellLevel: input.casterClassSpellLevel ?? null,
        highestActiveCap,
        dispelledIncomingEffect: false,
        ignoresSpellResistance: true,
        reasonPt: `${input.dispelAttempt.spellId} em modo direcionado (targeted) pode derrubar ${primaryGlobe.spellId} via teste normal de dissipação.`,
      };
    }
    return {
      status: "resolved",
      spellId: primaryGlobe.spellId,
      outcome: "dispel-area-blocked-by-globe",
      effectiveEvaluatedSpellLevel: input.casterClassSpellLevel ?? null,
      highestActiveCap,
      dispelledIncomingEffect: false,
      ignoresSpellResistance: true,
      reasonPt: `${input.dispelAttempt.spellId} em modo área (area) não pode derrubar ${primaryGlobe.spellId} segundo o SRD 3.5.`,
    };
  }

  if (input.incomingProvenance === "unknown") {
    return {
      status: "blocked-missing-state",
      spellId: primaryGlobe.spellId,
      missingStateKeys: ["incomingProvenance"],
      reasonPt:
        "Globo de Invulnerabilidade exige proveniência do efeito (magia/SLA/item-SLA vs Sobrenatural/Extraordinário/mundano).",
    };
  }

  if (
    input.incomingProvenance === "supernatural" ||
    input.incomingProvenance === "extraordinary" ||
    input.incomingProvenance === "mundane"
  ) {
    return {
      status: "resolved",
      spellId: primaryGlobe.spellId,
      outcome: "unaffected-non-spell-effect",
      effectiveEvaluatedSpellLevel: null,
      highestActiveCap,
      dispelledIncomingEffect: false,
      ignoresSpellResistance: true,
      reasonPt: `Globo de Invulnerabilidade não bloqueia efeitos do tipo "${input.incomingProvenance}" (somente magias, SLAs e efeitos similares a magia de itens).`,
    };
  }

  if (input.targetingOutsideGlobe || input.passingThroughToOutsideTarget) {
    return {
      status: "resolved",
      spellId: primaryGlobe.spellId,
      outcome: "allowed-cast-out-or-through",
      effectiveEvaluatedSpellLevel: input.casterClassSpellLevel ?? null,
      highestActiveCap,
      dispelledIncomingEffect: false,
      ignoresSpellResistance: true,
      reasonPt:
        "Pelo SRD 3.5, qualquer magia pode ser conjurada para fora ou através do Globo de Invulnerabilidade rumo a alvos fora da esfera.",
    };
  }

  let containingGlobes: GlobeOfInvulnerabilityState[];
  if (input.targetInsideGlobeOverride === "unknown") {
    return {
      status: "blocked-missing-state",
      spellId: primaryGlobe.spellId,
      missingStateKeys: ["targetPosition"],
      reasonPt:
        "Posição do alvo relativa à esfera imóvel de 10 pés do globo é desconhecida.",
    };
  } else if (input.targetInsideGlobeOverride === false) {
    containingGlobes = [];
  } else if (input.targetInsideGlobeOverride === true) {
    containingGlobes = activeGlobes;
  } else if (input.targetPosition !== undefined) {
    containingGlobes = activeGlobes.filter(
      (g) => computeGridDistance3DFeet(g.origin, input.targetPosition!) <= g.radiusFeet,
    );
  } else {
    return {
      status: "blocked-missing-state",
      spellId: primaryGlobe.spellId,
      missingStateKeys: ["targetPosition"],
      reasonPt:
        "Globo de Invulnerabilidade exige posição 3D do alvo (ou confirmação espacial explícita) para checar inclusão na esfera imóvel de 10 pés.",
    };
  }

  if (containingGlobes.length === 0) {
    return {
      status: "resolved",
      spellId: primaryGlobe.spellId,
      outcome: "unaffected-target-outside-globe",
      effectiveEvaluatedSpellLevel: input.casterClassSpellLevel ?? null,
      highestActiveCap,
      dispelledIncomingEffect: false,
      ignoresSpellResistance: true,
      reasonPt: "Alvo está fora da esfera imóvel de 10 pés do Globo de Invulnerabilidade.",
    };
  }

  if (
    input.casterClassSpellLevel === undefined ||
    !Number.isInteger(input.casterClassSpellLevel) ||
    input.casterClassSpellLevel < 0 ||
    input.casterClassSpellLevel > 9
  ) {
    return {
      status: "blocked-missing-state",
      spellId: primaryGlobe.spellId,
      missingStateKeys: ["casterClassSpellLevel"],
      reasonPt:
        "Globo de Invulnerabilidade exige o círculo efetivo da magia na classe do conjurador (0..9) para avaliar exclusão.",
    };
  }

  if (
    input.alreadyInEffectWhenGlobeCast === "unknown" &&
    input.incomingCastSequence === undefined
  ) {
    return {
      status: "blocked-missing-state",
      spellId: primaryGlobe.spellId,
      missingStateKeys: ["alreadyInEffectWhenGlobeCast"],
      reasonPt:
        "Globo de Invulnerabilidade não exclui magias já ativas antes de sua conjuração; informe `alreadyInEffectWhenGlobeCast` ou `incomingCastSequence`.",
    };
  }

  const effectiveEvaluatedSpellLevel =
    input.heightenedSpellLevel !== undefined
      ? Math.max(input.casterClassSpellLevel, Math.floor(input.heightenedSpellLevel))
      : input.casterClassSpellLevel;

  const nonPreexistingGlobes = containingGlobes.filter((g) => {
    if (input.alreadyInEffectWhenGlobeCast === true) return false;
    if (input.alreadyInEffectWhenGlobeCast === false) return true;
    return input.incomingCastSequence! > g.castSequence;
  });

  if (nonPreexistingGlobes.length === 0) {
    return {
      status: "resolved",
      spellId: primaryGlobe.spellId,
      outcome: "penetrates-preexisting-effect",
      effectiveEvaluatedSpellLevel,
      highestActiveCap,
      dispelledIncomingEffect: false,
      ignoresSpellResistance: true,
      reasonPt:
        "Magia já estava em vigor quando o Globo de Invulnerabilidade foi conjurado; não é excluída nem suprimida.",
    };
  }

  const applicableGlobe = nonPreexistingGlobes.reduce((best, cur) =>
    cur.maxExcludedSpellLevel > best.maxExcludedSpellLevel ? cur : best,
  );
  const applicableCap = applicableGlobe.maxExcludedSpellLevel;

  if (effectiveEvaluatedSpellLevel <= applicableCap) {
    const metamagicNote =
      input.metamagicSlotLevel !== undefined &&
      input.metamagicSlotLevel > effectiveEvaluatedSpellLevel
        ? ` (espaço metamágico ${input.metamagicSlotLevel}º sem Elevar Magia não aumenta o círculo avaliado)`
        : "";
    return {
      status: "resolved",
      spellId: applicableGlobe.spellId,
      outcome: "excluded-suppressed",
      effectiveEvaluatedSpellLevel,
      highestActiveCap: applicableCap,
      dispelledIncomingEffect: false,
      ignoresSpellResistance: true,
      reasonPt: `Efeito de ${effectiveEvaluatedSpellLevel}º círculo${metamagicNote} excluído/suprimido dentro de ${applicableGlobe.spellId} (teto <= ${applicableCap}º círculo, sem dissipar e independente de RM).`,
    };
  }

  return {
    status: "resolved",
    spellId: applicableGlobe.spellId,
    outcome: "penetrates-level-above-cap",
    effectiveEvaluatedSpellLevel,
    highestActiveCap: applicableCap,
    dispelledIncomingEffect: false,
    ignoresSpellResistance: true,
    reasonPt: `Efeito de ${effectiveEvaluatedSpellLevel}º círculo supera o teto de ${applicableGlobe.spellId} (<= ${applicableCap}º) e penetra normalmente.`,
  };
}
