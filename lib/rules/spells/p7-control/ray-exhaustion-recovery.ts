import { addCondition,hasCondition,removeCondition } from "../../conditions";
import type { Combatant } from "../../types";

/** Lesser Restoration downgrades exhaustion to fatigue; an existing finite
 * Ray must not turn into indefinite mundane fatigue when treated. Preserve
 * the same occurrence and remaining time. Other independent exhaustion
 * keeps the existing mundane recovery semantics and never loses its claim. */
export function downgradeRayExhaustionForLesserRestoration(target:Combatant):boolean {
  if(!hasCondition(target,"exhausted"))return false;
  const effects=target.activeEffects??[];
  const rays=effects.filter(e=>e.effectSpecId==="spell:ray-of-exhaustion"&&e.conditionClock&&
    (e.remainingRounds??0)>0&&e.conditions.includes("exhausted"));
  if(!rays.length)return false;
  const independentExhaustion=effects.some(e=>e.untrackedConditionClaims?.includes("exhausted")||
    (!rays.includes(e)&&e.conditions.includes("exhausted")));
  const independentFatigue=hasCondition(target,"fatigued")&&(!effects.some(e=>e.conditions.includes("fatigued"))||
    effects.some(e=>e.untrackedConditionClaims?.includes("fatigued")));
  removeCondition(target,"exhausted");
  target.activeEffects=effects.flatMap(e=>{
    if(rays.includes(e))return [{...e,conditions:["fatigued" as const]}];
    return e.conditions.includes("exhausted")?[]:[e];
  });
  addCondition(target,"fatigued",!(independentExhaustion||independentFatigue));
  return true;
}
