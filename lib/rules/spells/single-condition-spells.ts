import type { ActiveEffect, CombatState, Combatant, CombatRuleVersion } from "../types";
import { isImmuneToStun, applyActiveEffect, hasCondition } from "../conditions";
import { makeCasterAnchoredConditionEffect } from "../condition-clock";
import { hasAntimagicSuppressionAt } from "../flight";
import { rollDice, type Rng } from "../dice";
import { isImmuneToMindAffecting } from "./p2-rules";

export const SINGLE_CONDITION_SPELL_IDS = ["daze-monster", "power-word-blind", "power-word-stun"] as const;
export type SingleConditionSpellId = typeof SINGLE_CONDITION_SPELL_IDS[number];
export type PowerWordId = Exclude<SingleConditionSpellId,"daze-monster">;
export function isSingleConditionSpellId(id:string):id is SingleConditionSpellId {
  return (SINGLE_CONDITION_SPELL_IDS as readonly string[]).includes(id);
}
/** Only after a legal, debited cast. Never a target-menu eligibility predicate. */
export function singleConditionSpellCanAffect(state:CombatState,target:Combatant,id:SingleConditionSpellId):boolean {
  if (!Number.isFinite(target.hp)||hasCondition(target,"dead")||hasAntimagicSuppressionAt(state,target)||isImmuneToMindAffecting(target)) return false;
  if(id==="daze-monster") return !target.hasNoConScore && !target.undead && !target.construct &&
    Number.isSafeInteger(target.hitDiceCount) && target.hitDiceCount!>=1 && target.hitDiceCount!<=6;
  if(id==="power-word-blind") return !target.blindnessImmune && target.hp<=200;
  return !isImmuneToStun(target).immune && target.hp<=150;
}
/** Current REAL HP, not maximum, not temporary HP. A roll is generated only when a finite tier applies. */
export function powerWordDuration(id:PowerWordId,hp:number,rng:Rng):number|null|undefined {
  if(!Number.isFinite(hp))return undefined;
  if(id==="power-word-blind") {
    if(hp>200)return undefined;
    if(hp<=50)return null;
    return rollDice(rng,"1d4+1").total*(hp<=100?10:1);
  }
  if(hp>150)return undefined;
  return rollDice(rng,hp<=50?"4d4":hp<=100?"2d4":"1d4").total;
}
/** Server settlement only: the single current request is omitted *from the anchor preflight copy*,
 * never removed from its authoritative ledger. Other blockers remain blockers. */
export function applySingleConditionSpell(input:{state:CombatState;casterId:string;target:Combatant;id:SingleConditionSpellId;
  label:string;rounds:number|null;cl:number;rulesVersion:CombatRuleVersion;settlingRequestId?:string;actionId?:string}):boolean {
  const {state,casterId,target,id,label,rounds,cl,rulesVersion,settlingRequestId}=input;
  if(!singleConditionSpellCanAffect(state,target,id))return false;
  const condition=id==="daze-monster"?"dazed":id==="power-word-blind"?"blinded":"stunned";
  const effectId=`eff-${id}-${target.id}-${state.round}-${state.log.length}`;
  const priorPermanent=(target.activeEffects??[]).some(e=>e.effectSpecId===`spell:${id}`&&e.durationKind==="permanent");
  if(priorPermanent)return true;
  const raw=hasCondition(target,condition)&&!(target.activeEffects??[]).some(e=>e.conditions.includes(condition));
  const base:ActiveEffect={id:effectId,effectSpecId:`spell:${id}`,rulesVersion,sourceActorId:casterId,appliedRound:state.round,
    durationRounds:rounds,remainingRounds:rounds,durationKind:rounds===null?"permanent":rounds>=10&&id==="power-word-blind"?"minutes":"rounds",
    ...(rounds===null?{}:{durationSeconds:rounds*6,remainingSeconds:rounds*6}),conditions:[condition],label,casterLevel:cl,dispellable:true,school:"enchantment",sourceLabel:"Magia",
    ...(raw?{untrackedConditionClaims:[condition]}:{})};
  if(rounds===null){applyActiveEffect(target,base);return true;}
  let preflight=state;
  if(settlingRequestId&&state.interactiveRolls){
    const req=state.interactiveRolls.pending.find(r=>r.id===settlingRequestId);
    const cont=req?.continuation;
    const verified=cont&&((cont.kind==="spell-control-save"&&cont.spellId===id&&cont.casterId===casterId&&cont.targetId===target.id)||
      (cont.kind==="spell-resistance-check"&&cont.spellId===id&&cont.casterId===casterId&&cont.targetId===target.id&&state.interactiveRolls.settledSpellSrBatchIds?.includes(cont.groupId)));
    if(!verified)return false;
    preflight={...state,interactiveRolls:{...state.interactiveRolls,pending:state.interactiveRolls.pending.filter(r=>r.id!==settlingRequestId)}};
  }
  if(raw)preflight={...preflight,combatants:preflight.combatants.map(c=>c.id===target.id?{...c,conditions:c.conditions.filter(v=>v!==condition)}:c)};
  const anchored=makeCasterAnchoredConditionEffect(preflight,target.id,base,input.actionId??settlingRequestId??effectId);
  if(!anchored)return false;
  applyActiveEffect(target,anchored);return true;
}
