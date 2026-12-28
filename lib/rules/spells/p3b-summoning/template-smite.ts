/** Private host-only contract for SRD 3.5 celestial/fiendish summon Smite.
 * No public action, RNG, attack modifier, persistence or engine integration here.
 * Admission must be called by the sealed host after verified template construction.
 * A resolved declaration is supplied only by canonical attack resolution, never wire input.
 */
export type SummonTemplateSmiteKind = "celestial" | "fiendish";
type CanonicalAlignment = "LB" | "NB" | "CB" | "LN" | "N" | "CN" | "LM" | "NM" | "CM";
const ALIGNMENTS = new Set<string>(["LB","NB","CB","LN","N","CN","LM","NM","CM"]);
export interface TemplateSmiteUse {
  readonly schemaVersion: 1;
  readonly occurrenceId: string;
  readonly actorId: string;
  readonly template: SummonTemplateSmiteKind;
  readonly hitDice: number;
  readonly remaining: 0 | 1;
  readonly spentAttemptId?: string;
}
export function admitTemplateSmite(input: {
  occurrenceId: string; actorId: string; template: SummonTemplateSmiteKind;
  verifiedTemplate: boolean; hitDice: number;
}): TemplateSmiteUse | null {
  if (!input.verifiedTemplate || !input.occurrenceId || !input.actorId ||
      !["celestial","fiendish"].includes(input.template) ||
      !Number.isSafeInteger(input.hitDice) || input.hitDice < 1) return null;
  return {schemaVersion:1,occurrenceId:input.occurrenceId,actorId:input.actorId,
    template:input.template,hitDice:input.hitDice,remaining:1};
}
export interface ResolvedSmiteAttempt {
  readonly occurrenceId: string;
  readonly actorId: string;
  readonly attemptId: string;
  readonly declaration: "template-smite";
  /** Actual resolved normal melee attack, not a touch, ranged attack, maneuver or preflight. */
  readonly actionKind: "normal-melee" | "other";
  readonly resolution: "hit" | "miss" | "unresolved";
  readonly targetAlignment: unknown;
  /** Host-confirmed: admission, current actor, turn and legality already validated. */
  readonly authorized: boolean;
}
export type TemplateSmiteResult =
  | { readonly kind:"spent"; readonly next:TemplateSmiteUse; readonly attackBonus:0; readonly extraDamage:number }
  | { readonly kind:"denied"|"replayed"; readonly next:TemplateSmiteUse; readonly attackBonus:0; readonly extraDamage:0 };
export function resolveTemplateSmiteAttempt(use: TemplateSmiteUse, attempt: ResolvedSmiteAttempt): TemplateSmiteResult {
  const refuse=(kind:"denied"|"replayed"):TemplateSmiteResult=>({kind,next:use,attackBonus:0,extraDamage:0});
  if (!attempt.authorized || !attempt.attemptId || attempt.occurrenceId!==use.occurrenceId ||
      attempt.actorId!==use.actorId || attempt.declaration!=="template-smite" ||
      attempt.actionKind!=="normal-melee" || !["hit","miss"].includes(attempt.resolution)) return refuse("denied");
  if (use.remaining===0) return refuse(use.spentAttemptId===attempt.attemptId?"replayed":"denied");
  if (typeof attempt.targetAlignment!=="string" || !ALIGNMENTS.has(attempt.targetAlignment)) return refuse("denied");
  const alignment=attempt.targetAlignment as CanonicalAlignment;
  const opposing= use.template==="celestial" ? alignment.endsWith("M") : alignment.endsWith("B");
  if (!opposing) return refuse("denied");
  return {kind:"spent",next:{...use,remaining:0,spentAttemptId:attempt.attemptId},
    attackBonus:0,extraDamage:attempt.resolution==="hit"?Math.min(20,use.hitDice):0};
}
