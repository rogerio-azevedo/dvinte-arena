import { canonicalizeSpellId } from "../canonical-id";
import type {
  GreaterSpellImmunityEvaluationInput,
  GreaterSpellImmunityEvaluationResult,
  GreaterSpellImmunityState,
  GreaterSpellImmunityValidationResult,
  SpellImmunityCatalogEntry,
} from "./types";

const FORBIDDEN_BROAD_CATEGORIES = new Set<string>([
  "abjuration",
  "conjuration",
  "divination",
  "enchantment",
  "evocation",
  "illusion",
  "necromancy",
  "transmutation",
  "universal",
  "mind-affecting",
  "death",
  "fear",
  "fire",
  "cold",
  "acid",
  "electricity",
  "sonic",
  "force",
  "good",
  "evil",
  "lawful",
  "chaotic",
]);

function isBroadCategoryToken(raw: string): boolean {
  const normalized = raw.trim().toLowerCase();
  if (
    normalized.startsWith("school:") ||
    normalized.startsWith("domain:") ||
    normalized.startsWith("descriptor:") ||
    normalized.startsWith("all-") ||
    normalized.startsWith("group:")
  ) {
    return true;
  }
  return FORBIDDEN_BROAD_CATEGORIES.has(normalized);
}

/** Máximo de magias protegidas por `spell-immunity-greater` (SRD 3.5: 1 a cada 4 NC). */
export function greaterSpellImmunityMaxCount(casterLevel: number): number {
  return Math.floor(Math.max(0, Math.floor(casterLevel)) / 4);
}

/** Constrói índice puro consultável a partir de qualquer lista de metadados de magias do compêndio. */
export function buildSpellImmunityCatalogIndex(
  entries: readonly SpellImmunityCatalogEntry[],
): ReadonlyMap<string, SpellImmunityCatalogEntry> {
  const map = new Map<string, SpellImmunityCatalogEntry>();
  for (const entry of entries) {
    map.set(canonicalizeSpellId(entry.id), entry);
  }
  return map;
}

/**
 * Valida seleção de magias para `spell-immunity-greater` (SRD 3.5):
 * - Exige NC >= 4 (1 magia por 4 níveis de conjurador).
 * - Cada magia deve ser uma magia específica (jamais escola, domínio, descritor ou grupo).
 * - Círculo <= 8 (rejeita magias de 9º círculo como Chuva de Meteoros, Desejo, Milagre, Palavra de Poder: Matar).
 * - Exige `allowsSpellResistance === true` (RM: Sim); rejeita magias com RM: Não.
 */
export function validateGreaterSpellImmunitySelection(
  rawIds: readonly string[],
  casterLevel: number,
  catalogIndex: ReadonlyMap<string, SpellImmunityCatalogEntry>,
): GreaterSpellImmunityValidationResult {
  const maxAllowedSpells = greaterSpellImmunityMaxCount(casterLevel);
  if (maxAllowedSpells <= 0) {
    return {
      status: "invalid",
      spellId: "spell-immunity-greater",
      code: "caster-level-too-low",
      reasonPt:
        "Spell Immunity, Greater requer nível de conjurador 4 ou superior (1 magia a cada 4 NC).",
    };
  }

  if (rawIds.length === 0) {
    return {
      status: "invalid",
      spellId: "spell-immunity-greater",
      code: "empty-selection",
      reasonPt: "Escolha ao menos 1 magia específica elegível para Spell Immunity, Greater.",
    };
  }

  const seen = new Set<string>();
  const canonicalSpellIds: string[] = [];
  const namesPt: string[] = [];

  for (const raw of rawIds) {
    if (isBroadCategoryToken(raw)) {
      return {
        status: "invalid",
        spellId: "spell-immunity-greater",
        code: "category-not-allowed",
        reasonPt: `Spell Immunity, Greater protege apenas contra magias específicas, jamais escola, domínio, descritor ou grupo ("${raw}").`,
      };
    }

    const canonical = canonicalizeSpellId(raw);
    if (seen.has(canonical)) continue;

    const meta = catalogIndex.get(canonical);
    if (!meta) {
      return {
        status: "invalid",
        spellId: "spell-immunity-greater",
        code: "unknown-spell",
        reasonPt: `Magia desconhecida para Spell Immunity, Greater: "${raw}".`,
      };
    }

    if (meta.minCircle > 8) {
      return {
        status: "invalid",
        spellId: "spell-immunity-greater",
        code: "exceeds-circle-8",
        reasonPt: `${meta.namePt} (${meta.minCircle}º círculo) excede o teto de 8º círculo de Spell Immunity, Greater.`,
      };
    }

    if (!meta.allowsSpellResistance) {
      return {
        status: "invalid",
        spellId: "spell-immunity-greater",
        code: "spell-does-not-allow-sr",
        reasonPt: `${meta.namePt} possui RM: Não e não pode ser bloqueada por Spell Immunity, Greater (RM imbatível só atua onde RM se aplica).`,
      };
    }

    seen.add(canonical);
    canonicalSpellIds.push(canonical);
    namesPt.push(meta.namePt);
  }

  if (canonicalSpellIds.length > maxAllowedSpells) {
    return {
      status: "invalid",
      spellId: "spell-immunity-greater",
      code: "exceeds-cl-limit",
      reasonPt: `No NC ${casterLevel}, Spell Immunity, Greater protege no máximo ${maxAllowedSpells} magia(s) (selecionadas: ${canonicalSpellIds.length}).`,
    };
  }

  return {
    status: "valid",
    spellId: "spell-immunity-greater",
    maxAllowedSpells,
    canonicalSpellIds,
    namesPt,
  };
}

/**
 * Cria o estado puro de `spell-immunity-greater`.
 * Declara explicitamente `supersedesActiveSpellIds: ["spell-immunity", "spell-immunity-greater"]`
 * conforme SRD 3.5: uma criatura só pode manter UMA Imunidade à Magia (comum ou maior) ativa por vez.
 */
export function createGreaterSpellImmunityState(params: {
  readonly targetActorId: string;
  readonly casterLevel: number;
  readonly validatedSpellIds: readonly string[];
}): GreaterSpellImmunityState {
  const cl = Math.max(4, Math.floor(params.casterLevel));
  return {
    spellId: "spell-immunity-greater",
    targetActorId: params.targetActorId,
    casterLevel: cl,
    maxAllowedSpells: greaterSpellImmunityMaxCount(cl),
    immuneSpellIds: [...params.validatedSpellIds],
    maxSpellCircle: 8,
    supersedesActiveSpellIds: ["spell-immunity", "spell-immunity-greater"],
    active: true,
  };
}

/**
 * Avalia um efeito mágico/habilidade incidente contra `spell-immunity-greater`:
 * - Concede RM imbatível contra magias, SLAs inatas de criaturas e efeitos similares a magia de itens
 *   que correspondam a um ID nomeado E permitam RM (`incomingAllowsSpellResistance === true`).
 * - NÃO protege contra habilidades Sobrenaturais (`Su`), Extraordinárias (`Ex`) ou ataques mundanos
 *   (ex.: sopro de dragão, ataque visual/gaze).
 * - NÃO protege contra magias com RM: Não, mesmo que o ID estivesse indevidamente presente.
 * - Falha fechado (`blocked-missing-state`) se proveniência, ID canônico ou flag de RM forem desconhecidos.
 */
export function evaluateGreaterSpellImmunityEffect(
  input: GreaterSpellImmunityEvaluationInput,
): GreaterSpellImmunityEvaluationResult {
  const { state } = input;

  if (!state.active) {
    return {
      status: "resolved",
      spellId: "spell-immunity-greater",
      immune: false,
      unbeatableSrTriggered: false,
      reasonCode: "inactive",
      reasonPt: "Spell Immunity, Greater está inativa.",
    };
  }

  if (input.suppressedByAntimagic) {
    return {
      status: "resolved",
      spellId: "spell-immunity-greater",
      immune: false,
      unbeatableSrTriggered: false,
      reasonCode: "suppressed-by-antimagic",
      reasonPt: "Spell Immunity, Greater está suprimida por Campo Antimagia.",
    };
  }

  if (input.incomingProvenance === "unknown") {
    return {
      status: "blocked-missing-state",
      spellId: "spell-immunity-greater",
      missingStateKeys: ["incomingProvenance"],
      reasonPt:
        "Spell Immunity, Greater exige distinguir magia/SLA/item-SLA de habilidades Sobrenaturais (Su) e Extraordinárias (Ex).",
    };
  }

  if (
    input.incomingProvenance === "supernatural" ||
    input.incomingProvenance === "extraordinary" ||
    input.incomingProvenance === "mundane"
  ) {
    return {
      status: "resolved",
      spellId: "spell-immunity-greater",
      immune: false,
      unbeatableSrTriggered: false,
      reasonCode: "non-spell-ability-not-blocked",
      reasonPt: `Spell Immunity, Greater não protege contra habilidades do tipo "${input.incomingProvenance}" (ex.: sopro ou ataque visual).`,
    };
  }

  const missing: string[] = [];
  if (!input.incomingSpellId) missing.push("incomingSpellId");
  if (input.incomingAllowsSpellResistance === "unknown") {
    missing.push("incomingAllowsSpellResistance");
  }
  if (missing.length > 0) {
    return {
      status: "blocked-missing-state",
      spellId: "spell-immunity-greater",
      missingStateKeys: missing,
      reasonPt:
        "Spell Immunity, Greater exige ID canônico da magia/SLA incidente e confirmação de que RM se aplica.",
    };
  }

  if (input.incomingAllowsSpellResistance === false) {
    return {
      status: "resolved",
      spellId: "spell-immunity-greater",
      immune: false,
      unbeatableSrTriggered: false,
      reasonCode: "sr-does-not-apply",
      reasonPt:
        "A magia/SLA incidente ignora Resistência à Magia (RM: Não); RM imbatível de Spell Immunity, Greater não se aplica.",
    };
  }

  const canonical = canonicalizeSpellId(input.incomingSpellId!);
  if (!state.immuneSpellIds.includes(canonical)) {
    return {
      status: "resolved",
      spellId: "spell-immunity-greater",
      immune: false,
      unbeatableSrTriggered: false,
      reasonCode: "not-in-named-list",
      reasonPt: `Magia/SLA "${canonical}" não consta na lista ativa de Spell Immunity, Greater.`,
    };
  }

  return {
    status: "resolved",
    spellId: "spell-immunity-greater",
    immune: true,
    unbeatableSrTriggered: true,
    reasonCode: "immune-unbeatable-sr",
    reasonPt: `RM imbatível acionada por Spell Immunity, Greater contra "${canonical}" (${input.incomingProvenance}); nenhum teste de NC pode superar.`,
  };
}
