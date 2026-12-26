import type { Combatant } from "./types";
export type TurningMode = "turn" | "rebuke";
export interface TurningCandidate {
  id: string;
  distanceFeet: number;
  hitDice: number;
  resistance: number;
}
export interface TurningOutcome {
  id: string;
  effectiveHitDice: number;
  effect: "destroy" | "turn" | "rebuke" | "command";
}

/** SRD 3.5: turning resistance adds to effective HD for turning adjudication. */
export function parseTurnResistance(qualities: string | undefined): number | undefined {
  if (!qualities?.trim()) return undefined;
  if (/immune to turn|turning immunity|cannot be turned|unturnable/i.test(qualities)) return undefined;
  const match = qualities.match(/(?:\+(\d+)\s+turn resistance|turn resistance\s+\+(\d+))/i);
  if (match) return Number(match[1] ?? match[2]);
  if (/turn resistance|turning resistance/i.test(qualities)) return undefined;
  return 0;
}
export function effectiveTurningHitDice(candidate: TurningCandidate): number {
  return candidate.hitDice + candidate.resistance;
}
/** Turning check is a Charisma ability check, not a save or attack roll. */
export function maxTurningHitDice(level: number, checkTotal: number): number {
  const offset = checkTotal <= 0 ? -4 : checkTotal >= 22 ? 4 : Math.floor((checkTotal - 1) / 3) - 3;
  return Math.max(0, level + offset);
}
/** Nearest eligible target first; stop if insufficient remaining HD.
 * Caller supplies only in-range, unobstructed eligible undead. */
export function resolveUndeadTurning(input: {
  level: number; checkTotal: number; damageTotal: number;
  candidates: readonly TurningCandidate[]; mode: TurningMode; greater?: boolean;
}): TurningOutcome[] {
  if (!Number.isInteger(input.level) || input.level <= 0) return [];
  const maximum = maxTurningHitDice(input.level, input.checkTotal);
  let budget = Math.max(0, input.damageTotal);
  const sorted = [...input.candidates].sort((a,b) => a.distanceFeet-b.distanceFeet || a.id.localeCompare(b.id));
  const result: TurningOutcome[] = [];
  for (const candidate of sorted) {
    const hd = effectiveTurningHitDice(candidate);
    if (!Number.isFinite(hd) || hd <= 0 || hd > maximum) continue;
    if (hd > budget + 1e-9) break;
    budget -= hd;
    const double = input.level >= 2 * hd;
    result.push({id:candidate.id,effectiveHitDice:hd,
      effect:input.mode==="turn" ? double || input.greater ? "destroy" : "turn" : double ? "command" : "rebuke"});
  }
  return result;
}
/** Single pool for ordinary turning and DMM. Failed debit has no side effect. */
export function spendTurningAttempts(actor: Pick<Combatant,"turnUndeadRemaining"|"turnUndeadSpent">, cost:number): boolean {
  const remaining=actor.turnUndeadRemaining;
  if (!Number.isInteger(cost) || cost<=0 || remaining===undefined || !Number.isInteger(remaining) || remaining<cost) return false;
  actor.turnUndeadRemaining=remaining-cost;
  actor.turnUndeadSpent=Math.max(0,actor.turnUndeadSpent??0)+cost;
  return true;
}

/** Sun greater turning spends one normal turn attempt AND one daily greater allowance.
 * Never debit either if the other cannot be paid. */
export function spendGreaterTurningAttempt(actor: Pick<Combatant,
  "turnUndeadRemaining" | "turnUndeadSpent" | "greaterTurningRemaining" | "greaterTurningSpent">): boolean {
  const greater = actor.greaterTurningRemaining;
  if (greater === undefined || !Number.isInteger(greater) || greater < 1) return false;
  if (!spendTurningAttempts(actor, 1)) return false;
  actor.greaterTurningRemaining = greater - 1;
  actor.greaterTurningSpent = Math.max(0, actor.greaterTurningSpent ?? 0) + 1;
  return true;
}
