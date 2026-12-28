import type { Alignment, Position3D } from "../../types";
import { computeSpellRangeFeet } from "../runtime-contract";
import {
  P6_DEFENSE_ALIASES,
  P6_DEFENSE_EXCLUDED_CANDIDATES,
  P6_DEFENSE_SPECS,
} from "./specs";
import {
  P6_DEFENSE_SPELL_IDS,
  type AlignmentDescriptor,
  type AlignmentPole,
  type GoodEvilAxis,
  type LawChaosAxis,
  type P6DefenseCastEligibilityInput,
  type P6DefenseCastEligibilityResult,
  type P6DefenseDurationResult,
  type P6DefenseExcludedCandidateAudit,
  type P6DefenseSpellId,
  type P6DefenseSpellSpec,
} from "./types";

const P6_DEFENSE_ID_SET = new Set<string>(P6_DEFENSE_SPELL_IDS);

function normalizeKey(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function canonicalizeP6DefenseSpellId(rawId: string): string {
  const key = normalizeKey(rawId);
  return P6_DEFENSE_ALIASES[key] ?? key;
}

export function isP6DefenseSpellId(rawId: string): rawId is P6DefenseSpellId {
  return P6_DEFENSE_ID_SET.has(canonicalizeP6DefenseSpellId(rawId));
}

export function getP6DefenseSpec(spellId: P6DefenseSpellId): P6DefenseSpellSpec {
  return P6_DEFENSE_SPECS[spellId];
}

export function getP6CostBlockedDefenseAudit(
  rawId: string,
): P6DefenseExcludedCandidateAudit | null {
  const key = normalizeKey(rawId);
  if (key === "protection-from-spells") {
    return P6_DEFENSE_EXCLUDED_CANDIDATES["protection-from-spells"];
  }
  return null;
}

export function decomposeAlignmentPt(alignment: Alignment): {
  lawChaos: LawChaosAxis;
  goodEvil: GoodEvilAxis;
} {
  if (alignment === "N") {
    return { lawChaos: "N", goodEvil: "N" };
  }
  const lc = alignment[0] as LawChaosAxis;
  const ge = alignment[1] as GoodEvilAxis;
  return { lawChaos: lc, goodEvil: ge };
}

export function alignmentMatchesPole(
  alignment: Alignment | undefined,
  subtypes: readonly AlignmentDescriptor[] | undefined,
  pole: AlignmentPole,
): boolean {
  const subSet = new Set(subtypes ?? []);
  switch (pole) {
    case "chaos":
      if (subSet.has("chaotic")) return true;
      return alignment ? decomposeAlignmentPt(alignment).lawChaos === "C" : false;
    case "law":
      if (subSet.has("lawful")) return true;
      return alignment ? decomposeAlignmentPt(alignment).lawChaos === "L" : false;
    case "good":
      if (subSet.has("good")) return true;
      return alignment ? decomposeAlignmentPt(alignment).goodEvil === "B" : false;
    case "evil":
      if (subSet.has("evil")) return true;
      return alignment ? decomposeAlignmentPt(alignment).goodEvil === "M" : false;
  }
}

export function isAlignmentOpposedToDescriptor(
  alignment: Alignment,
  descriptor: AlignmentDescriptor,
): boolean {
  const { lawChaos, goodEvil } = decomposeAlignmentPt(alignment);
  switch (descriptor) {
    case "lawful":
      return lawChaos === "C";
    case "chaotic":
      return lawChaos === "L";
    case "good":
      return goodEvil === "M";
    case "evil":
      return goodEvil === "B";
  }
}

export function computeP6DefenseRangeFeet(
  spellId: P6DefenseSpellId,
  casterLevel: number,
): number {
  const spec = P6_DEFENSE_SPECS[spellId];
  return computeSpellRangeFeet(spec.rangeSpec, spec.rangeSpec.baseFeet ?? 0, casterLevel);
}

/**
 * Calcula duração canônica SRD 3.5 em rodadas (1 rodada = 6 s) e segundos.
 * - `extendSpell`: dobra duração de magias elegíveis (nunca multiplica reserva de absorção!).
 * - `persistentSpell`: fixa em 24h (14.400 rodadas / 86.400 s) apenas se `spec.persistentSpellEligible === true`
 *   (no lote P6-DEFESA, apenas `entropic-shield`, que é Pessoal e não-descarregável).
 */
export function computeP6DefenseDuration(
  spellId: P6DefenseSpellId,
  casterLevel: number,
  options?: { readonly extendSpell?: boolean; readonly persistentSpell?: boolean },
): P6DefenseDurationResult {
  const spec = P6_DEFENSE_SPECS[spellId];
  const cl = Math.max(1, Math.floor(casterLevel));

  let baseSeconds: number;
  switch (spec.durationKind) {
    case "rounds-per-level":
      baseSeconds = cl * 6;
      break;
    case "minutes-per-level":
      baseSeconds = cl * 60;
      break;
    case "ten-minutes-per-level":
      baseSeconds = cl * 600;
      break;
    case "hours-per-level-or-discharge":
      baseSeconds = cl * 3600;
      break;
    case "fixed-24-hours":
      baseSeconds = 24 * 3600;
      break;
  }

  let extended = false;
  let persistent = false;
  let warningPt: string | undefined;

  if (options?.persistentSpell && spec.persistentSpellEligible) {
    baseSeconds = 24 * 3600;
    persistent = true;
  } else if (options?.extendSpell && spec.extendSpellEligible) {
    baseSeconds *= 2;
    extended = true;
    if (spec.dischargeable) {
      warningPt =
        "Estender Magia dobra apenas a duração temporal; a reserva máxima de absorção (10/NC, máx. 100) NÃO é multiplicada.";
    }
  }

  return {
    rounds: Math.floor(baseSeconds / 6),
    seconds: baseSeconds,
    extended,
    persistent,
    dismissible: spec.dismissible,
    dischargeable: spec.dischargeable,
    ...(warningPt ? { warningPt } : {}),
  };
}

/**
 * Distância 3D SRD 3.5 em pés (diagonal 1-2-1 aproximada por Chebyshev + metade da segunda maior dimensão,
 * consistente com geometria discreta de 5 pés do grid).
 */
export function computeGridDistance3DFeet(a: Position3D, b: Position3D): number {
  const dx = Math.abs(a.x - b.x) * 5;
  const dy = Math.abs(a.y - b.y) * 5;
  const dz = Math.abs(a.elevationFeet - b.elevationFeet);
  const dims = [dx, dy, dz].sort((u, v) => v - u);
  const primary = dims[0]!;
  const secondary = dims[1]!;
  const tertiary = dims[2]!;
  // Regra SRD 3.5: cada 2º passo diagonal custa +5 pés (equivale a floor(steps / 2) * 5)
  const diagSteps = Math.floor((secondary + tertiary) / 5);
  return primary + Math.floor(diagSteps / 2) * 5;
}

/**
 * Valida elegibilidade de conjuração pura (lista, círculo, NC, alcance, alvo Pessoal,
 * restrição de alinhamento de Clérigo/Divindade e metamagia), falhando fechado quando
 * estado obrigatório não foi fornecido.
 */
export function validateP6DefenseCastEligibility(
  input: P6DefenseCastEligibilityInput,
): P6DefenseCastEligibilityResult {
  const spec = P6_DEFENSE_SPECS[input.spellId];

  if (!Number.isInteger(input.casterLevel) || input.casterLevel < 1) {
    return {
      status: "ineligible",
      spellId: input.spellId,
      code: "invalid-caster-level",
      reasonPt: `Nível de conjurador inválido (${String(input.casterLevel)}). Exige inteiro >= 1.`,
    };
  }

  const requiredCircle = spec.levelsByList[input.casterClassList];
  if (requiredCircle === undefined) {
    return {
      status: "ineligible",
      spellId: input.spellId,
      code: "spell-not-on-list",
      reasonPt: `${spec.namePt} não pertence à lista ${input.casterClassList} no SRD 3.5.`,
    };
  }

  if (!Number.isInteger(input.preparedOrSlotCircle) || input.preparedOrSlotCircle < requiredCircle) {
    return {
      status: "ineligible",
      spellId: input.spellId,
      code: "slot-circle-too-low",
      reasonPt: `${spec.namePt} exige círculo mínimo ${requiredCircle} na lista ${input.casterClassList} (recebido ${input.preparedOrSlotCircle}).`,
    };
  }

  if (input.persistentSpell && !spec.persistentSpellEligible) {
    return {
      status: "ineligible",
      spellId: input.spellId,
      code: "metamagic-ineligible",
      reasonPt: `${spec.namePt} não é elegível para Magia Persistente (alcance ${spec.rangeSpec.kind}, descarregável=${String(spec.dischargeable)}).`,
    };
  }

  if (input.extendSpell && !spec.extendSpellEligible) {
    return {
      status: "ineligible",
      spellId: input.spellId,
      code: "metamagic-ineligible",
      reasonPt: `${spec.namePt} não é elegível para Estender Magia.`,
    };
  }

  // Regra SRD 3.5: Clérigos (incluindo domínios de clérigo) não podem conjurar magias
  // com descritor de alinhamento oposto ao próprio alinhamento ou ao de sua divindade.
  const isClericOrDomainList =
    input.casterClassList === "cleric" || input.casterClassList.startsWith("domain:");
  if (isClericOrDomainList && spec.descriptors.length > 0) {
    if (!input.casterAlignment || input.casterAlignment === "unknown") {
      return {
        status: "blocked-missing-state",
        spellId: input.spellId,
        missingStateKeys: ["casterAlignment"],
        reasonPt: `${spec.namePt} possui descritor [${spec.descriptors.join(", ")}] e exige tendência conhecida do conjurador divino para validar restrição de Clérigo/SRD 3.5.`,
      };
    }
    for (const desc of spec.descriptors) {
      if (isAlignmentOpposedToDescriptor(input.casterAlignment, desc)) {
        return {
          status: "ineligible",
          spellId: input.spellId,
          code: "cleric-alignment-opposed",
          reasonPt: `Clérigo de tendência ${input.casterAlignment} não pode conjurar ${spec.namePt} (descritor [${desc}] oposto).`,
        };
      }
    }
    if (input.deityAlignment === "unknown") {
      return {
        status: "blocked-missing-state",
        spellId: input.spellId,
        missingStateKeys: ["deityAlignment"],
        reasonPt: `${spec.namePt} possui descritor [${spec.descriptors.join(", ")}] e a tendência da divindade não foi informada (use null explicitamente para clérigo sem divindade).`,
      };
    }
    if (input.deityAlignment) {
      for (const desc of spec.descriptors) {
        if (isAlignmentOpposedToDescriptor(input.deityAlignment, desc)) {
          return {
            status: "ineligible",
            spellId: input.spellId,
            code: "deity-alignment-opposed",
            reasonPt: `Divindade de tendência ${input.deityAlignment} proíbe ${spec.namePt} (descritor [${desc}] oposto).`,
          };
        }
      }
    }
  }

  if (spec.targetingKind === "self") {
    if (input.targetActorId && input.targetActorId !== input.casterActorId) {
      return {
        status: "ineligible",
        spellId: input.spellId,
        code: "personal-target-only",
        reasonPt: `${spec.namePt} tem alcance Pessoal e afeta exclusivamente o próprio conjurador.`,
      };
    }
  }

  const effectiveRangeFeet = computeP6DefenseRangeFeet(input.spellId, input.casterLevel);

  const requiresTargetDistanceCheck =
    spec.targetingKind === "target" ||
    (spec.targetingKind === "area" && spec.rangeSpec.kind === "touch");

  if (requiresTargetDistanceCheck) {
    if (input.targetActorId && input.targetActorId !== input.casterActorId) {
      if (input.distanceToTargetFeet === undefined) {
        return {
          status: "blocked-missing-state",
          spellId: input.spellId,
          missingStateKeys: ["distanceToTargetFeet"],
          reasonPt: `${spec.namePt} exige distância conhecida até o alvo para validar alcance (${effectiveRangeFeet} pés).`,
        };
      }
      if (input.distanceToTargetFeet > effectiveRangeFeet) {
        return {
          status: "ineligible",
          spellId: input.spellId,
          code: "out-of-range",
          reasonPt: `Alvo fora do alcance de ${spec.namePt} (${input.distanceToTargetFeet} pés > ${effectiveRangeFeet} pés no NC ${input.casterLevel}).`,
        };
      }
    }
  }

  const duration = computeP6DefenseDuration(input.spellId, input.casterLevel, {
    extendSpell: input.extendSpell,
    persistentSpell: input.persistentSpell,
  });

  return {
    status: "eligible",
    spellId: input.spellId,
    requiredCircle,
    effectiveRangeFeet,
    duration,
  };
}
