import { makeCasterAnchoredConditionEffect } from "../../condition-clock";
import type { ActiveEffect, CombatState } from "../../types";
import { evaluateFatigueExhaustionTransition } from "./effects-and-recovery";
import { fatigueExhaustionImmunityReason } from "./immunities-and-consent";
import { hasBlockingPendingRolls,hasPendingCombatResolution } from "../../interactive-rolls/core";

/** Server-only cast checkpoint. The canonical host validates/debits this exact
 * occurrence, computes DC/SR/immunity, and owns CAS + RNG. Never project this
 * object or accept it from a combat action. This module performs no I/O or RNG. */
export interface RayExhaustionCheckpoint {
  readonly casterId: string;
  readonly targetId: string;
  readonly castActionId: string;
  readonly occurrenceId: string;
  readonly cl: number;
  readonly dc: number;
  readonly effectiveSpellLevel: 3;
  readonly slotCircle: 3 | 4;
  readonly extended: boolean;
  readonly needsSr: boolean;
}
export type RayExhaustionStage = "touch" | "sr" | "fort" | "settled";
export interface RayExhaustionContinuation {
  readonly version: "ray-exhaustion-v1";
  readonly cast: RayExhaustionCheckpoint;
  readonly stage: RayExhaustionStage;
  readonly initiallyFatigued: boolean;
  readonly initiallyExhausted: boolean;
  readonly failureEffect?: ActiveEffect;
  readonly successEffect?: ActiveEffect;
}
export type RayExhaustionProof = { kind: "touch" | "sr" | "fort"; passed: boolean };
export interface RayExhaustionStep {
  readonly continuation: RayExhaustionContinuation;
  readonly outcome?: "miss" | "resisted" | "immune-or-already-exhausted" | "fatigued" | "exhausted";
  readonly effect?: ActiveEffect;
}

/** Prepare duration anchors BEFORE opening a pending roll or changing state.
 * An anchor cannot be fabricated at a later target/caster initiative slot. */
export function prepareRayExhaustionContinuation(state:CombatState, cast:RayExhaustionCheckpoint):RayExhaustionContinuation|null {
  if (!cast.castActionId || !cast.occurrenceId || !Number.isSafeInteger(cast.cl) || cast.cl<1 ||
    !Number.isSafeInteger(cast.dc) || cast.dc<1 || cast.effectiveSpellLevel!==3 || cast.slotCircle!==(cast.extended?4:3) ||
    state.initiative[state.turnIndex]?.id!==cast.casterId || state.status!=="active" ||
    hasPendingCombatResolution(state)||hasBlockingPendingRolls(state)||!state.combatants.some(c=>c.id===cast.casterId)) return null;
  const target=state.combatants.find(c=>c.id===cast.targetId);
  if (!target || target.id===cast.casterId || fatigueExhaustionImmunityReason(target) || target.conditions.includes("dead")) return null;
  const initiallyFatigued=target.conditions.includes("fatigued");
  const initiallyExhausted=target.conditions.includes("exhausted");
  const durationRounds=cast.cl*10*(cast.extended?2:1), durationSeconds=durationRounds*6;
  if (!Number.isSafeInteger(durationSeconds)) return null;
  const build=(condition:"fatigued"|"exhausted"):ActiveEffect|null=>makeCasterAnchoredConditionEffect(state,target.id,{
    id:`ray-exhaustion:${cast.castActionId}:${condition}`,effectSpecId:"spell:ray-of-exhaustion",
    sourceActorId:cast.casterId,appliedRound:state.round,casterLevel:cast.cl,spellLevel:3,...(cast.extended?{metamagic:{featId:"extend-spell" as const,paidWithDmm:false}}:{}),school:"necromancy",dc:cast.dc,
    label:"Raio da Exaustão",sourceLabel:"Magia",conditions:[condition],durationKind:"minutes",
    durationRounds,remainingRounds:durationRounds,durationSeconds,remainingSeconds:durationSeconds,dispellable:true,
  },cast.castActionId);
  // Already exhausted cannot be made into a new source; keep the terminal case
  // explicit so no save effect can extend an existing exhaustion.
  if(initiallyExhausted) return {version:"ray-exhaustion-v1",cast:{...cast},stage:"touch",initiallyFatigued,initiallyExhausted};
  const failureEffect=build("exhausted");
  const successEffect=initiallyFatigued?failureEffect:build("fatigued");
  if(!failureEffect||!successEffect)return null;
  return {version:"ray-exhaustion-v1",cast:{...cast},stage:"touch",initiallyFatigued,initiallyExhausted,failureEffect,successEffect};
}

/** Advance only the current stage with an authoritative proof. Invalid, stale
 * and replayed proofs are rejected (no mutation); the host must persist the new
 * continuation atomically with the authoritative roll receipt and effect. */
export function advanceRayExhaustionContinuation(cont:RayExhaustionContinuation,proof:RayExhaustionProof):RayExhaustionStep|null {
  if (cont.version!=="ray-exhaustion-v1"||cont.stage==="settled"||proof.kind!==cont.stage||typeof proof.passed!=="boolean")return null;
  const next=(stage:RayExhaustionStage):RayExhaustionContinuation=>({...structuredClone(cont),stage});
  if(proof.kind==="touch") {
    if(!proof.passed)return {continuation:next("settled"),outcome:"miss"};
    if(cont.initiallyExhausted)return {continuation:next("settled"),outcome:"immune-or-already-exhausted"};
    return {continuation:next(cont.cast.needsSr?"sr":"fort")};
  }
  if(proof.kind==="sr")return proof.passed?{continuation:next("fort")}:{continuation:next("settled"),outcome:"resisted"};
  const transition=evaluateFatigueExhaustionTransition({spellId:"ray-of-exhaustion",target:{conditions:cont.initiallyFatigued?["fatigued"]:[]},saveSucceeded:proof.passed});
  const effect=proof.passed?cont.successEffect:cont.failureEffect;
  if(!effect||!transition.resultingCondition||effect.conditions.length!==1||effect.conditions[0]!==transition.resultingCondition)return null;
  return {continuation:next("settled"),outcome:transition.resultingCondition,effect:structuredClone(effect)};
}
