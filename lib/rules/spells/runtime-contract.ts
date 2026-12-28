import { SELF_UTILITY_SPELL_IDS, isSelfUtilitySpellId } from "./self-utility-catalog";
import { PRIORITY_VERIFIED_SPELL_IDS, getPriorityVerifiedIngress } from "./verified-priority-ingress";
import type { SupportLevel } from "@/lib/data/compendium/schema";
import {
  ANYSPELL_PREPARATION_SPELL_IDS,
  NON_PLAYABLE_SPELL_GLOSSARY_IDS,
  canonicalizeSpellId,
  isAnyspellPreparationSpellId,
  isNonPlayableSpellGlossaryId,
} from "./canonical-id";
import { SPELL_EFFECTS } from "./effects";
import { P1A_SPELL_IDS } from "./p1a-catalog";
import { P1B_SPELL_IDS } from "./p1b-catalog";
import { P2_SPELL_IDS } from "./p2-catalog";
import { R2_INFLICT_MASS_IDS } from "./r2-damage/types";
import {INSTANT_DEATH_SPELL_IDS,isInstantDeathSpellId} from "./instant-death-catalog";
import { P7_CONTROL_RUNTIME_SPELL_IDS } from "./p7-control/runtime-ids";
import { P6_DAMAGE_RUNTIME_SPELL_IDS } from "./p6-damage/types";
import { P6_BUFFS_RUNTIME_SPELL_IDS } from "./p6-mass-buffs/types";
import { P6_DEFENSE_RUNTIME_SPELL_IDS } from "./p6-defenses/types";

export const SPELL_RUNTIME_CONTRACT_VERSION = "spell-runtime-p2-v1" as const;

export const VISION_RUNTIME_SPELL_IDS = [
  "light",
  "darkvision",
  "darkness",
  "see-invisibility",
  "daylight",
] as const;

export const FLIGHT_RUNTIME_SPELL_IDS = [
  "fly",
  "feather-fall",
  "antimagic-field",
] as const;

export const TRANSFORM_RUNTIME_SPELL_IDS = ["polymorph", "draconic-polymorph"] as const;

/**
 * Registros com rota no motor atualmente mantidos honestamente como `reference` no compêndio:
 * - Um P0 ainda Consulta (oito com QA real já Parcial)
 * - Dois P1A ainda Consulta (12 com QA real já Parcial)
 * - Dois P1B ainda Consulta (12 com QA real já Parcial)
 * - Dois P2 ainda Consulta (15 com QA real já Parcial)
 */
export const P0_RUNTIME_UNPROMOTED_REFERENCE_SPELL_IDS = [
  "antimagic-field",
  "darkness",
  "darkvision",
  "daylight",
  "feather-fall",
  "fly",
  "light",
  "polymorph",
  "see-invisibility",
] as const;

export const RUNTIME_UNPROMOTED_REFERENCE_SPELL_IDS = [
  ...P0_RUNTIME_UNPROMOTED_REFERENCE_SPELL_IDS.filter(id => !getPriorityVerifiedIngress(id)),
  ...P1A_SPELL_IDS.filter(id => !getPriorityVerifiedIngress(id)),
  ...P1B_SPELL_IDS.filter(id => !getPriorityVerifiedIngress(id)),
  ...P2_SPELL_IDS.filter(id => !getPriorityVerifiedIngress(id)),
  ...P6_DAMAGE_RUNTIME_SPELL_IDS,
  ...P6_BUFFS_RUNTIME_SPELL_IDS,
  ...P6_DEFENSE_RUNTIME_SPELL_IDS,
  ...P7_CONTROL_RUNTIME_SPELL_IDS,
  ...INSTANT_DEATH_SPELL_IDS.filter(id => !getPriorityVerifiedIngress(id)),
  ...SELF_UTILITY_SPELL_IDS,
  "vigorous-circle",
  "vigor-lesser",
  "regenerate",
  "find-traps",
] as const;

export const PARTIAL_CATALOG_SPELL_IDS = [
  "fireball",
  "luminous-armor-greater",
  "magic-circle-against-evil",
  "magic-vestment",
  "spikes",
  "expeditious-retreat",
  "false-life",
  "daze-monster", "power-word-blind", "power-word-stun",
  // Arena Online verified; full multi-surface QA remains open.
  ...R2_INFLICT_MASS_IDS,
  ...PRIORITY_VERIFIED_SPELL_IDS,
] as const;

const VISION_RUNTIME_SET = new Set<string>(VISION_RUNTIME_SPELL_IDS);
const TRANSFORM_RUNTIME_SET = new Set<string>(TRANSFORM_RUNTIME_SPELL_IDS);
const RUNTIME_UNPROMOTED_REFERENCE_SET = new Set<string>(RUNTIME_UNPROMOTED_REFERENCE_SPELL_IDS);
const PARTIAL_CATALOG_SET = new Set<string>(PARTIAL_CATALOG_SPELL_IDS);

export type SpellExecutionRoute =
  | "spell-effects"
  | "vision"
  | "transform"
  | "anyspell-preparation"
  | "glossary-entry"
  | "reference-only";

export interface SpellRangeSpec {
  kind: "personal" | "touch" | "close" | "medium" | "long" | "fixed" | "unlimited" | "special";
  baseFeet?: number;
  perLevelFeet?: number;
  stepLevels?: number;
}

export function getSpellExecutionRoute(spellId: string): SpellExecutionRoute {
  const canonical = canonicalizeSpellId(spellId);
  if (isNonPlayableSpellGlossaryId(canonical)) return "glossary-entry";
  if (isAnyspellPreparationSpellId(canonical)) return "anyspell-preparation";
  if (TRANSFORM_RUNTIME_SET.has(canonical)) return "transform";
  if (VISION_RUNTIME_SET.has(canonical)) return "vision";
  if (Object.prototype.hasOwnProperty.call(SPELL_EFFECTS, canonical)) return "spell-effects";
  return "reference-only";
}

/**
 * Contrato de executabilidade de combate: 124 rotas registradas
 * (`SPELL_EFFECTS` 118, visão/luz 5, `polymorph` 1), cinco bloqueadas por custos.
 * Exclui rituais Anyspell, verbetes de glossário e rotas específicas de exploração.
 */
/** A rota está registrada, mas não pode gastar slot sem os componentes/XP obrigatórios. */
export function spellMandatoryResourceBlockReason(spellId: string): string | null {
  switch (canonicalizeSpellId(spellId)) {
    case "stoneskin": return "Pele Rochosa exige consumo de pó de diamante de 250 PO. A conjuração automática aguarda suporte ao componente material.";
    case "shield-other": return "Escudo no Outro exige dois anéis de platina de 50 PO cada como foco. A conjuração automática aguarda validação dos focos.";
    case "restoration": return "Restauração exige consumo de pó de diamante de 100 PO. A conjuração automática aguarda suporte ao componente material.";
    case "restoration-greater": return "Restauração Maior exige custo obrigatório de 500 XP. A conjuração automática aguarda suporte ao débito de XP em conjuração.";
    case "true-seeing": return "Visão da Verdade exige consumo de unguento ocular de 250 PO. A conjuração automática aguarda suporte ao componente material.";
    default: return null;
  }
}
export function isSpellRuntimeExecutable(spellId: string): boolean {
  if (spellMandatoryResourceBlockReason(spellId)) return false;
  const route = getSpellExecutionRoute(spellId);
  return route === "spell-effects" || route === "vision" || route === "transform";
}

/**
 * Magias executáveis diretamente pela ação genérica `cast` (118 IDs após cinco bloqueios obrigatórios).
 * `polymorph` exige a rota especializada `transform` (com seleção de forma e fonte explícita).
 */
export function isSpellCastActionExecutable(spellId: string): boolean {
  if (spellMandatoryResourceBlockReason(spellId)) return false;
  const route = getSpellExecutionRoute(spellId);
  return route === "spell-effects" || route === "vision";
}

/**
 * Retorna o selo honesto do catálogo para qualquer magia — jamais promove badge
 * apenas porque existe rota de execução no motor.
 */
export function getHonestCatalogSupportForSpell(spellId: string): SupportLevel {
  const canonical = canonicalizeSpellId(spellId);
  const route = getSpellExecutionRoute(canonical);
  if (
    route === "glossary-entry" ||
    route === "anyspell-preparation" ||
    route === "reference-only" ||
    RUNTIME_UNPROMOTED_REFERENCE_SET.has(canonical)
  ) {
    return "reference";
  }
  if (PARTIAL_CATALOG_SET.has(canonical)) {
    return "partial";
  }
  return "automated";
}

/**
 * Calcula o alcance efetivo em pés (SRD 3.5) a partir do especificador de alcance e do NC real:
 * - Pessoal: 0 pés
 * - Toque: 5 pés
 * - Curto: 25 + 5 × floor(NC / 2) pés
 * - Médio: 100 + 10 × NC pés
 * - Longo: 400 + 40 × NC pés
 * - Fixo: `baseFeet` (cones/linhas/emanações com alcance não escalável)
 */
export function computeSpellRangeFeet(
  range: SpellRangeSpec | undefined,
  fallbackFeet: number,
  casterLevel: number,
): number {
  const cl = Math.max(1, Math.floor(casterLevel));
  if (!range) return Math.max(0, fallbackFeet);
  switch (range.kind) {
    case "personal":
      return 0;
    case "touch":
      return range.baseFeet ?? 5;
    case "close": {
      const base = range.baseFeet ?? 25;
      const per = range.perLevelFeet ?? 5;
      const step = Math.max(1, range.stepLevels ?? 2);
      return base + Math.floor(cl / step) * per;
    }
    case "medium": {
      const base = range.baseFeet ?? 100;
      const per = range.perLevelFeet ?? 10;
      const step = Math.max(1, range.stepLevels ?? 1);
      return base + Math.floor(cl / step) * per;
    }
    case "long": {
      const base = range.baseFeet ?? 400;
      const per = range.perLevelFeet ?? 40;
      const step = Math.max(1, range.stepLevels ?? 1);
      return base + Math.floor(cl / step) * per;
    }
    case "fixed":
      return range.baseFeet ?? Math.max(0, fallbackFeet);
    default:
      return Math.max(0, fallbackFeet);
  }
}

const P1A_SET = new Set<string>(P1A_SPELL_IDS);
const P1B_SET = new Set<string>(P1B_SPELL_IDS);
const P2_SET = new Set<string>(P2_SPELL_IDS);
const R2_INFLICT_MASS_SET = new Set<string>(R2_INFLICT_MASS_IDS);
const P7_CONTROL_SET = new Set<string>(P7_CONTROL_RUNTIME_SPELL_IDS);
const P6_DAMAGE_SET = new Set<string>(P6_DAMAGE_RUNTIME_SPELL_IDS);
const P6_BUFFS_SET = new Set<string>(P6_BUFFS_RUNTIME_SPELL_IDS);
const P6_DEFENSE_SET = new Set<string>(P6_DEFENSE_RUNTIME_SPELL_IDS);

/** Os 75 registros runtime da linha de base P0 (imutável para regressão). */
export const P0_ALL_RUNTIME_SPELL_IDS: readonly string[] = [
  ...Object.keys(SPELL_EFFECTS).filter(
    (id) =>
      !P1A_SET.has(id) &&
      !P1B_SET.has(id) &&
      !P2_SET.has(id) &&
      !R2_INFLICT_MASS_SET.has(id) &&
      !P6_DAMAGE_SET.has(id) &&
      !P6_BUFFS_SET.has(id) &&
      !P6_DEFENSE_SET.has(id) &&
      !P7_CONTROL_SET.has(id) && !isInstantDeathSpellId(id) && !isSelfUtilitySpellId(id) && id !== "vigorous-circle" && id !== "vigor-lesser" && id !== "regenerate" && id !== "find-traps" && id !== "expeditious-retreat" && id !== "false-life" && id !== "daze-monster" && id !== "power-word-blind" && id !== "power-word-stun",
  ),
  ...VISION_RUNTIME_SPELL_IDS,
  "polymorph",
];

/** Registros runtime com handler (124 = 75 P0 + 14 P1A + 14 P1B + 17 P2 + 4 R2-B), incluindo 5 bloqueados por componentes/XP obrigatórios. */
export const ALL_RUNTIME_SPELL_IDS: readonly string[] = [
  ...Object.keys(SPELL_EFFECTS),
  ...VISION_RUNTIME_SPELL_IDS,
  ...TRANSFORM_RUNTIME_SPELL_IDS,
];

export const P0_ALL_AUDITED_SPELL_IDS: readonly string[] = [
  ...P0_ALL_RUNTIME_SPELL_IDS,
  ...ANYSPELL_PREPARATION_SPELL_IDS,
  ...NON_PLAYABLE_SPELL_GLOSSARY_IDS,
];

/** Todos os registros auditados nas ondas P0 + P1A + P1B + P2 + R2-B (80 P0 + 14 P1A + 14 P1B + 17 P2 + 4 R2-B = 129). */
export const ALL_AUDITED_SPELL_IDS: readonly string[] = [
  ...ALL_RUNTIME_SPELL_IDS,
  ...ANYSPELL_PREPARATION_SPELL_IDS,
  ...NON_PLAYABLE_SPELL_GLOSSARY_IDS,
];

export {
  ANYSPELL_PREPARATION_SPELL_IDS,
  NON_PLAYABLE_SPELL_GLOSSARY_IDS,
  P1A_SPELL_IDS,
  P1B_SPELL_IDS,
  P2_SPELL_IDS,
  R2_INFLICT_MASS_IDS,
  P6_DAMAGE_RUNTIME_SPELL_IDS,
  P6_BUFFS_RUNTIME_SPELL_IDS,
  P6_DEFENSE_RUNTIME_SPELL_IDS,
  P7_CONTROL_RUNTIME_SPELL_IDS,
  canonicalizeSpellId,
  isAnyspellPreparationSpellId,
  isNonPlayableSpellGlossaryId,
};
