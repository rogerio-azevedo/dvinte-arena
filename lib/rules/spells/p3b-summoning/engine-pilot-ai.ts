/** Host-only selection for the single-wolf pilot: existing canonical IA,
 * restricted by the temporary creature's own perception. No new tactics,
 * no user input/registry/endpoint and no auto-resolution of P3. */
import type {CombatState} from "@/lib/rules/types";
import {evaluateMonsterActions} from "@/lib/ai/tactics";
import {getVerifiedSnaPilotPerceivedEnemyIds,type SnaCanonicalEngineHost} from "@/lib/rules/combat/engine";
import {hasBlockingPendingRolls,hasPendingCombatResolution} from "@/lib/rules/interactive-rolls/core";
import type {SummonHostLocator} from "./host-lifecycle";

export function chooseVerifiedSnaAutomaticAction(state:CombatState,loc:SummonHostLocator,host:SnaCanonicalEngineHost){
  if(hasBlockingPendingRolls(state)||hasPendingCombatResolution(state))return null;
  const visible=getVerifiedSnaPilotPerceivedEnemyIds(state,loc,host);if(!visible)return null;
  const result=evaluateMonsterActions(state,{visibleEnemyIds:visible});
  const allowed=new Set(["attack","full-attack","move","five-foot-step","charge","total-defense","end-turn"]);
  if(!allowed.has(result.chosen.type))return null; // unsupported action is manual, never invented.
  return result.chosen;
}
