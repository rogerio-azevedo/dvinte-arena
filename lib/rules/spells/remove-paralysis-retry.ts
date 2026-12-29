import {effectiveSaveBreakdownDetailed,SAVE_LABEL} from "../checks";
import {hasCondition,removeCondition} from "../conditions";
import {rollD20,type Rng} from "../dice";
import {hasAntimagicSuppressionAt} from "../flight";
import {magicCircleEvilBonusForCombatant,syncLegacyCombatantBuffFields} from "../stat-breakdowns";
import type {ActiveEffect,CombatEvent,CombatRuleVersion,CombatState,Combatant,SaveType} from "../types";
import type {CanonicalRollResult} from "../interactive-rolls/types";
import {isParalyzedByZeroAbilityScore,isRemoveParalysisTargetEffect} from "./p1b-rules";

export interface RemoveParalysisRetryContinuation {
  kind:"remove-paralysis-retry";
  casterId:string;targetId:string;effectId:string;effectSpecId:string;appliedRound:number;
  dc:number;saveType:SaveType;resistance:2|4;count:2|3|4;rulesVersion:CombatRuleVersion;
}

/** A new save must refer to the original effect's actual DC and save type.
 * Legacy bare paralysis with no witness cannot invent a DC in interactive play. */
function originalSave(e:ActiveEffect) {
  const dc=e.repeatedSave?.dc??e.dc;
  const save=e.repeatedSave?.save??e.saveType??
    (e.slowed||["spell:hold-person","spell:hold-monster"].includes(e.effectSpecId)?"will":undefined);
  return Number.isInteger(dc)&&dc!>0&&save?{dc:dc!,saveType:save}:null;
}
export function makeRemoveParalysisRetry(caster:Combatant,target:Combatant,e:ActiveEffect,count:number,rulesVersion:CombatRuleVersion):RemoveParalysisRetryContinuation|null {
  const original=originalSave(e);
  if(!original||!isRemoveParalysisTargetEffect(e)||(count!==2&&count!==3&&count!==4))return null;
  return {kind:"remove-paralysis-retry",casterId:caster.id,targetId:target.id,effectId:e.id,effectSpecId:e.effectSpecId,appliedRound:e.appliedRound,...original,resistance:count===2?4:2,count,rulesVersion};
}
export function liveRemoveParalysisRetry(state:CombatState,c:RemoveParalysisRetryContinuation){
  const target=state.combatants.find(a=>a.id===c.targetId);
  if(!target||state.status!=="active"||target.hp<=-10||hasCondition(target,"dead")||hasAntimagicSuppressionAt(state,target))return null;
  const rows=(target.activeEffects??[]).filter(e=>e.id===c.effectId);
  const e=rows[0],original=e&&originalSave(e);
  if(rows.length!==1||!e||!original||!isRemoveParalysisTargetEffect(e)||e.effectSpecId!==c.effectSpecId||e.appliedRound!==c.appliedRound||original.dc!==c.dc||original.saveType!==c.saveType)return null;
  return {target,e};
}
export function removeParalysisRetryBonus(state:CombatState,target:Combatant,e:ActiveEffect,c:RemoveParalysisRetryContinuation){
  const source=state.combatants.find(a=>a.id===e.sourceActorId);
  const bd=effectiveSaveBreakdownDetailed(target,c.saveType,{
    source:e.effectSpecId.startsWith("spell:")?"spell":"ability",
    school:e.repeatedSave?.school??e.school,
    descriptor:e.repeatedSave?.descriptor??(e.conditions.includes("paralyzed")?"paralysis":undefined),
    sourceLabel:"Remover Paralisia (novo TR)",
    magicCircleEvilBonus:magicCircleEvilBonusForCombatant(state,target,source),
  });
  const current=bd.contributions.filter(x=>x.bonusType==="resistance"&&x.status==="applied").reduce((best,x)=>Math.max(best,x.effectiveValue??x.value),0);
  const net=Math.max(0,c.resistance-current);
  return {bonus:bd.total+net,modifiers:[...bd.modifiers,...(net?[{label:"Remover Paralisia (resistência líquida)",value:net}]:[])]};
}
export function settleRemoveParalysisRetry(state:CombatState,c:RemoveParalysisRetryContinuation,rng:Rng,log:(event:CombatEvent)=>void,onEffectsRemoved:(target:Combatant,e:ActiveEffect)=>void):CanonicalRollResult {
  const live=liveRemoveParalysisRetry(state,c);
  if(!live)throw Error("Efeito original de Remover Paralisia indisponível.");
  const {target,e}=live;
  const {bonus,modifiers}=removeParalysisRetryBonus(state,target,e,c);
  const roll=rollD20(rng),total=roll+bonus;
  const passed=c.rulesVersion==="checks-v3"?roll!==1&&(roll===20||total>=c.dc):total>=c.dc;
  const summaryPt=`${target.name} ${passed?"resiste":"falha"} no novo TR de ${SAVE_LABEL[c.saveType]} (${total} vs CD ${c.dc}; +${c.resistance} resistência, ${c.count} alvos) de Remover Paralisia.`;
  log({type:"save",actorId:c.casterId,targetId:target.id,saveType:c.saveType,dice:[{sides:20,value:roll}],bonus,modifiers,dc:c.dc,total,...(roll===1||roll===20?{natural:roll as 1|20}:{}),message:summaryPt});
  if(passed){
    target.activeEffects=(target.activeEffects??[]).filter(x=>x.id!==e.id);
    const retained=new Set((target.activeEffects??[]).flatMap(x=>[...x.conditions,...(x.untrackedConditionClaims??[])]));
    for(const cond of e.conditions){
      if(retained.has(cond)||e.untrackedConditionClaims?.includes(cond))continue;
      if((cond==="paralyzed"||cond==="helpless")&&isParalyzedByZeroAbilityScore(target))continue;
      if(cond==="helpless"&&(hasCondition(target,"unconscious")||hasCondition(target,"sleeping")||hasCondition(target,"petrified")||target.restraint))continue;
      removeCondition(target,cond);
    }
    if(e.conditions.includes("paralyzed")&&!retained.has("paralyzed")&&!isParalyzedByZeroAbilityScore(target)&&!e.untrackedConditionClaims?.includes("paralyzed")){
      removeCondition(target,"paralyzed");
      if(!retained.has("helpless")&&!e.untrackedConditionClaims?.includes("helpless")&&!hasCondition(target,"unconscious")&&!hasCondition(target,"sleeping")&&!hasCondition(target,"petrified")&&!target.restraint)removeCondition(target,"helpless");
    }
    onEffectsRemoved(target,e);
    syncLegacyCombatantBuffFields(target);
  }
  return {naturalRolls:[roll],natural:roll,bonus,total,dc:c.dc,natural20:roll===20,natural1:roll===1,passed,summaryPt};
}
