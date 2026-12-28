import { getMonster } from "@/lib/data/srd/monsters";
import { effectiveSaveBreakdown } from "../../checks";
import { rollD20, type Rng } from "../../dice";
import { hasAntimagicSuppressionAt } from "../../flight";
import { enqueuePendingRoll } from "../../interactive-rolls/core";
import type { CanonicalRollResult, PendingRollRequest } from "../../interactive-rolls/types";
import type { ActiveEffect, CombatState, Combatant, CombatAction } from "../../types";
import { evaluateHideWard, recordHideWardWill, type HideWard } from "./contract";

export const HIDE_WARD_EFFECT = "spell:hide-from-undead";
export type HideWardPrivate = { ward: HideWard };

function observerFacts(unit: Combatant) {
  let species: "not-undead" | "mindless-undead" | "intelligent-undead" | "unknown" = "not-undead";
  if (unit.undead || /\bundead\b/i.test(unit.creatureType ?? "")) {
    species = "unknown";
    if (unit.templateId) {
      try {
        const template = getMonster(unit.templateId);
        if (template.undead || /^undead\b/i.test(template.type)) {
          if (template.tacticalProfile === "mindless" || template.intelligence === 0) species = "mindless-undead";
          else if (Number.isFinite(template.intelligence) && template.intelligence > 0) species = "intelligent-undead";
        }
      } catch { /* Unknown is never inferred as mindless. */ }
    }
    if (species === "unknown" && unit.tacticalProfile === "mindless") species = "mindless-undead";
  }
  return { id: unit.id, species, hasIndependentReasonToSearch: false };
}
function activeWardEffects(target: Combatant): ActiveEffect[] {
  return (target.activeEffects ?? []).filter(e => e.effectSpecId === HIDE_WARD_EFFECT &&
    Boolean(e.hideWardPrivate) && (e.remainingSeconds === undefined || (typeof e.remainingSeconds === "number" && Number.isFinite(e.remainingSeconds) && e.remainingSeconds > 0)) &&
    (e.remainingRounds === undefined || (typeof e.remainingRounds === "number" && Number.isFinite(e.remainingRounds) && e.remainingRounds > 0)));
}
function elapsed(effect: ActiveEffect, ward: HideWard) {
  const remaining = effect.remainingSeconds ?? ((effect.remainingRounds ?? 0) * 6);
  return Math.max(0, ward.endAtSeconds - Math.max(0, remaining));
}

/** Observer-specific gate before any sight/smell/blindsight/tremorsense. Never an invisibility flag. */
export function hideWardBlocksObserver(state: Pick<CombatState, "map" | "combatants">, observerId: string, targetId: string): boolean {
  if (observerId === targetId) return false;
  const observer = state.combatants.find(c => c.id === observerId);
  const target = state.combatants.find(c => c.id === targetId);
  if (!observer || !target || !activeWardEffects(target).length) return false;
  if (hasAntimagicSuppressionAt(state, target)) return false;
  const facts = observerFacts(observer);
  if (facts.species === "not-undead") return false;
  return activeWardEffects(target).some(e => {
    const ward = e.hideWardPrivate!.ward;
    const result = evaluateHideWard(ward, facts, target.id, elapsed(e, ward), false);
    // Unclassified undead or unresolved intelligent save remains sealed; no identity targeting.
    return result !== "ordinary-perception";
  });
}
export function hasPotentialHideWardTarget(state: Pick<CombatState, "map" | "combatants">, observerId: string): boolean {
  return state.combatants.some(c => hideWardBlocksObserver(state, observerId, c.id));
}
export function actionTargetsHiddenWard(state: CombatState, action: CombatAction): boolean {
  const ids = [action.targetId, ...(action.targetIds ?? []), ...(action.sequence ?? []).map(s => s.targetId)];
  if (action.holdId) {
    const hold = state.holds?.find(h => h.id === action.holdId);
    if (hold) ids.push(hold.grapplerId, hold.targetId);
  }
  return ids.some(id => Boolean(id && hideWardBlocksObserver(state, action.actorId, id)));
}
/** Host calls only on validated offensive/touch/turn attempt. Break all effects sharing cast ID. */
export function breakHideWardForActor(state: CombatState, actor: Combatant): void {
  const casts = new Set(activeWardEffects(actor).map(e => e.hideWardPrivate!.ward.plan.castId));
  if (!casts.size) return;
  for (const c of state.combatants) c.activeEffects = c.activeEffects?.filter(e =>
    !e.hideWardPrivate || !casts.has(e.hideWardPrivate.ward.plan.castId));
  if (state.interactiveRolls) state.interactiveRolls.pending = state.interactiveRolls.pending.filter(r =>
    r.continuation.kind !== "hide-ward-will" || !casts.has(r.continuation.castId));
}

/** Private, nonblocking GM request. Unknown or player-owned undead need adjudication; do not infer or auto-roll. */
export function enqueueHideWardObserverSaves(state: CombatState, nowMs?: number): void {
  const ir = state.interactiveRolls;
  if (!ir?.enabled || ir.phase !== "combat") return;
  for (const target of state.combatants) for (const effect of activeWardEffects(target)) {
    if (hasAntimagicSuppressionAt(state, target)) continue;
    const ward = effect.hideWardPrivate!.ward;
    for (const observer of state.combatants) {
      if (observer.id === target.id || observer.hp <= 0 || observer.ownerId || observer.kind === "pc" ||
        observerFacts(observer).species !== "intelligent-undead" || ward.observerWill[observer.id]) continue;
      const castId = ward.plan.castId;
      if (ir.pending.some(r => r.continuation.kind === "hide-ward-will" && r.continuation.castId === castId && r.actorId === observer.id)) continue;
      const breakdown = effectiveSaveBreakdown(observer, "will", { source: "spell", school: "abjuration" });
      enqueuePendingRoll(ir, {
        id: `hide-ward-will:${castId}:${observer.id}`, kind: "save", subkind: "hide-ward-will", actor: observer, authorizedController: "gm",
        dieSides: 20, bonus: breakdown.total, modifiers: breakdown.modifiers, dc: ward.plan.saveDc,
        dcVisibility: "gm-only", saveType: "will", visibility: "gm-only", blocksTurnProgression: false,
        title: "Esconder-se dos Mortos-Vivos — Vontade privada", narrative: "Resolva uma vez a percepção deste morto-vivo.",
        sourceHiddenFromPlayers: true, nowMs, continuation: { kind: "hide-ward-will", castId, observerId: observer.id },
      });
    }
  }
}
export function resolveHideWardObserverRoll(state: CombatState, req: PendingRollRequest, rng: Rng): CanonicalRollResult {
  const cont = req.continuation;
  if (cont.kind !== "hide-ward-will" || req.actorId !== cont.observerId || req.dc === undefined) throw Error("Rolagem privada inválida.");
  const observer = state.combatants.find(c => c.id === cont.observerId);
  const effect = state.combatants.flatMap(activeWardEffects).find(e => e.hideWardPrivate!.ward.plan.castId === cont.castId);
  if (!observer || !effect || observerFacts(observer).species !== "intelligent-undead" ||
      effect.hideWardPrivate!.ward.observerWill[observer.id]) {
    // Stale/expired request archives as no-op; never roll or reveal an ID.
    return { naturalRolls: [], natural: 0, bonus: 0, total: 0, summaryPt: "Proteção encerrada ou teste já resolvido." };
  }
  const natural = rollD20(rng);
  const total = natural + req.bonus;
  const passed = natural !== 1 && (natural === 20 || total >= req.dc);
  const ward = effect.hideWardPrivate!.ward;
  const next = recordHideWardWill(ward, observerFacts(observer), {
    castId: cont.castId, observerId: observer.id, resolvedByHost: true, result: passed ? "pass" : "fail",
  }, elapsed(effect, ward));
  if (next) for (const recipient of state.combatants) for (const member of activeWardEffects(recipient)) {
    if (member.hideWardPrivate!.ward.plan.castId === cont.castId) {
      member.hideWardPrivate = { ward: next };
    }
  }
  // No CombatEvent: only GM-only P3 archive preserves the secret.
  return { naturalRolls: [natural], natural, total, bonus: req.bonus, dc: req.dc, passed,
    natural20: natural === 20, natural1: natural === 1, summaryPt: passed ? "Vontade superada." : "Não percebe a proteção." };
}
