import { getP6BlockedSpecialSpec, isP6BlockedSpecialSpellId } from "./specs";
import { p6Failure } from "./shared";
import type { P6BlockedSpecialSpellId, P6BlockedSpellSpec, P6ValidationFailure } from "./types";

/**
 * Avalia fail-closed qualquer uma das 5 candidatas ESPECIAIS / BLOQUEADAS da triagem P6-DANO
 * (`flame-blade`, `produce-flame`, `fire-storm`, `sunbeam`, `prismatic-spray`).
 *
 * Nunca consome espaço de magia, nunca consome ação e expõe explicitamente as primitivas
 * de runtime ausentes para planejamento da integração futura.
 */
export function resolveBlockedP6DamageSpell(
  spellId: P6BlockedSpecialSpellId,
): P6ValidationFailure & { blockedSpec: P6BlockedSpellSpec } {
  const blockedSpec = getP6BlockedSpecialSpec(spellId);
  return {
    ...p6Failure("SPELL_BLOCKED_MISSING_PRIMITIVES", blockedSpec.blockedReasonPt, {
      missingPrimitives: blockedSpec.missingPrimitives,
    }),
    blockedSpec,
  };
}

/**
 * Helper de diagnóstico para o integrador/UI: retorna a especificação de bloqueio
 * se `rawSpellId` pertencer ao conjunto especial/bloqueado de P6-DANO, ou `null`.
 */
export function getP6BlockedSpecialReason(rawSpellId: string): {
  spellId: P6BlockedSpecialSpellId;
  reasonPt: string;
  missingPrimitives: readonly string[];
} | null {
  if (!isP6BlockedSpecialSpellId(rawSpellId)) return null;
  const spec = getP6BlockedSpecialSpec(rawSpellId);
  return {
    spellId: spec.id,
    reasonPt: spec.blockedReasonPt,
    missingPrimitives: spec.missingPrimitives,
  };
}
