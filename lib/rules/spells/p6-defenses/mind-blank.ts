import { canonicalizeSpellId } from "../canonical-id";
import type {
  MindBlankEvaluationInput,
  MindBlankEvaluationResult,
  MindBlankState,
} from "./types";

const WISH_FAMILY_IDS = new Set<string>(["wish", "miracle", "limited-wish"]);

export function createMindBlankState(params: {
  readonly targetActorId: string;
  readonly casterLevel: number;
  readonly extendSpell?: boolean;
}): MindBlankState {
  const baseSeconds = 24 * 3600;
  return {
    spellId: "mind-blank",
    targetActorId: params.targetActorId,
    casterLevel: Math.max(1, Math.floor(params.casterLevel)),
    durationSeconds: params.extendSpell ? baseSeconds * 2 : baseSeconds,
    dispellable: true,
    active: true,
  };
}

/**
 * Avalia proteção real de `mind-blank` (SRD 3.5):
 * - Imunidade real (independente de RM) a TODAS as magias e efeitos `[mind-affecting]`
 *   (encantamentos, emoções, leitura de pensamentos, medo mental, Palavras de Poder mentais, etc.).
 * - Imunidade real a adivinhações de coleta de informação sobre o sujeito.
 * - Vidência direcionada (`scrying-targeted`): falha completamente.
 * - Vidência de área (`scrying-area`, ex.: Olho Arcano): a magia funciona na área, mas o sujeito
 *   simplesmente não é detectado.
 * - `wish`, `miracle` e `limited-wish`: frustrados quando usados para afetar a mente do sujeito
 *   ou obter informação sobre ele; usos alheios (ex.: replicar dano físico/elemental) não são bloqueados.
 * - Adivinhações sensoriais contra camuflagem/invisibilidade (`see-invisibility`, `true-seeing`):
 *   ambiguidade conhecida SRD/FAQ -> devolve `adjudication-required` explícito para decisão do GM.
 * - Falha fechado (`blocked-missing-state`) quando metadados mentais/adivinhação/intenção de Wish estiverem ausentes.
 */
export function evaluateMindBlankEffect(
  input: MindBlankEvaluationInput,
): MindBlankEvaluationResult {
  if (!input.state.active) {
    return {
      status: "resolved",
      spellId: "mind-blank",
      protected: false,
      outcome: "inactive",
      ignoresSpellResistance: true,
      reasonPt: "Mente em Branco está inativa.",
    };
  }

  if (input.suppressedByAntimagic) {
    return {
      status: "resolved",
      spellId: "mind-blank",
      protected: false,
      outcome: "suppressed-by-antimagic",
      ignoresSpellResistance: true,
      reasonPt: "Mente em Branco está suprimida por Campo Antimagia.",
    };
  }

  const canonicalSpellId = input.incomingSpellId
    ? canonicalizeSpellId(input.incomingSpellId)
    : undefined;

  const isWishFamily =
    (canonicalSpellId !== undefined && WISH_FAMILY_IDS.has(canonicalSpellId)) ||
    (input.wishOrMiracleIntent !== undefined && input.wishOrMiracleIntent !== "none");

  if (isWishFamily) {
    if (!input.wishOrMiracleIntent || input.wishOrMiracleIntent === "unknown") {
      return {
        status: "blocked-missing-state",
        spellId: "mind-blank",
        missingStateKeys: ["wishOrMiracleIntent"],
        reasonPt:
          "Mente em Branco frustra Desejo/Milagre/Desejo Restrito apenas quando usados para afetar a mente ou obter informação; informe `wishOrMiracleIntent`.",
      };
    }
    if (
      input.wishOrMiracleIntent === "affect-mind" ||
      input.wishOrMiracleIntent === "gather-information"
    ) {
      return {
        status: "resolved",
        spellId: "mind-blank",
        protected: true,
        outcome: "foiled-wish-or-miracle",
        ignoresSpellResistance: true,
        reasonPt: `Mente em Branco frustra ${canonicalSpellId ?? "Desejo/Milagre"} usado para "${input.wishOrMiracleIntent}".`,
      };
    }
  }

  if (input.isMindAffecting === "unknown" || input.divinationKind === "unknown") {
    const missing: string[] = [];
    if (input.isMindAffecting === "unknown") missing.push("isMindAffecting");
    if (input.divinationKind === "unknown") missing.push("divinationKind");
    return {
      status: "blocked-missing-state",
      spellId: "mind-blank",
      missingStateKeys: missing,
      reasonPt:
        "Mente em Branco exige saber se o efeito possui descritor [mind-affecting] e se é adivinhação de coleta de informação/vidência.",
    };
  }

  if (input.isMindAffecting === true) {
    return {
      status: "resolved",
      spellId: "mind-blank",
      protected: true,
      outcome: "immune-mind-affecting",
      ignoresSpellResistance: true,
      reasonPt:
        "Imunidade real de Mente em Branco bloqueia o efeito [mind-affecting] (independe de RM e de TR).",
    };
  }

  switch (input.divinationKind) {
    case "info-gathering":
      return {
        status: "resolved",
        spellId: "mind-blank",
        protected: true,
        outcome: "immune-divination-info-gathering",
        ignoresSpellResistance: true,
        reasonPt:
          "Imunidade real de Mente em Branco bloqueia coleta de informação por adivinhação sobre o alvo.",
      };

    case "scrying-targeted":
      return {
        status: "resolved",
        spellId: "mind-blank",
        protected: true,
        outcome: "foiled-scrying-targeted",
        ignoresSpellResistance: true,
        reasonPt:
          "Tentativa de vidência direcionada especificamente ao alvo falha completamente por Mente em Branco.",
      };

    case "scrying-area":
      return {
        status: "resolved",
        spellId: "mind-blank",
        protected: true,
        outcome: "area-scrying-works-subject-undetected",
        ignoresSpellResistance: true,
        reasonPt:
          "Vidência de área (ex.: Olho Arcano) continua funcionando na área, mas o alvo sob Mente em Branco simplesmente não é detectado.",
      };

    case "sensory-pierce-concealment":
      return {
        status: "adjudication-required",
        spellId: "mind-blank",
        topic: "mind-blank-vs-sensory-divination",
        reasonPt:
          "Interação entre Mente em Branco e adivinhações sensoriais de visão (Ver o Invisível / Visão da Verdade) é divergência clássica SRD/FAQ 3.5; requer decisão explícita do Mestre em mesa.",
      };

    case "self-combat-insight":
    case "none":
      return {
        status: "resolved",
        spellId: "mind-blank",
        protected: false,
        outcome: "not-protected",
        ignoresSpellResistance: true,
        reasonPt:
          "Efeito não é [mind-affecting] nem adivinhação de coleta de informação/vidência sobre o alvo; Mente em Branco não bloqueia.",
      };
  }
}
