import {
  canonicalizeP7BlockedSpecialSpellId,
  getP7BlockedSpecialSpec,
} from "./specs";
import type {
  P7BlockedSpecialSpellId,
  P7BlockedSpellSpec,
  P7ValidationFailure,
} from "./types";

/**
 * Avalia fail-closed qualquer uma das 3 candidatas BLOQUEADAS/ADIADAS da triagem P7-CONTROLE
 * (`ghoul-touch`, `eyebite`, `symbol-of-pain`).
 *
 * Nunca consome espaço de magia, nunca consome ação e expõe explicitamente as primitivas
 * de runtime ausentes para planejamento da integração futura.
 */
export function resolveBlockedP7ControlSpell(
  spellId: P7BlockedSpecialSpellId,
): P7ValidationFailure & { blockedSpec: P7BlockedSpellSpec } {
  const blockedSpec = getP7BlockedSpecialSpec(spellId);
  return {
    ok: false,
    code: "SPELL_BLOCKED_MISSING_PRIMITIVES",
    reasonPt: blockedSpec.blockedReasonPt,
    consumesSlot: false,
    consumesAction: false,
    requiresGmArbitration: true,
    missingPrimitives: blockedSpec.missingPrimitives,
    blockedSpec,
  };
}

/**
 * Helper de diagnóstico para o integrador/UI: retorna o motivo estruturado se `rawSpellId`
 * pertencer ao conjunto bloqueado/adiado de P7-CONTROLE, ou `null`.
 */
export function getP7BlockedSpecialReason(rawSpellId: string): {
  spellId: P7BlockedSpecialSpellId;
  reasonPt: string;
  missingPrimitives: readonly string[];
} | null {
  const canonical = canonicalizeP7BlockedSpecialSpellId(rawSpellId);
  if (!canonical) return null;
  const spec = getP7BlockedSpecialSpec(canonical);
  return {
    spellId: spec.id,
    reasonPt: spec.blockedReasonPt,
    missingPrimitives: spec.missingPrimitives,
  };
}
