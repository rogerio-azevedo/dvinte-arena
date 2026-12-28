import {removableNegativeLevels} from "../../negative-levels";
import {activeNegativeLevels,syncNegativeLevelHpShift,applyNegativeLevels,effectiveSpellResistance} from "../p1b-rules";
import {effectiveAbilityScoreFast} from "../../ability-breakdown";
import {applyActiveEffect,canAct,hasCondition} from "../../conditions";
import {makeCasterAnchoredConditionEffect} from "../../condition-clock";
import {enqueuePendingRoll} from "../../interactive-rolls/core";
import {hasAntimagicSuppressionAt} from "../../flight";
import {rollD20,rollDie,type Rng} from "../../dice";
import {advanceEnervation,prepareEnervation,summarizeEnervationLevels,type EnervationContinuation} from "./enervation-contract";
import {evaluateP7TargetImmunity} from "./immunities-and-consent";
import {P7_CONTROL_SPECS} from "./specs";
import type {ActiveEffect,Combatant,CombatState,CombatEvent,RollModifier} from "../../types";
import type {CanonicalRollResult} from "../../interactive-rolls/types";

type Log=(e:CombatEvent)=>void;
export interface EnervationHostContinuation{kind:"p7-enervation";enervation:EnervationContinuation;template:ActiveEffect;sr:number;srBonus:number}
/** Private GM pilot: target cast facts must not enter player legal menus. */
export function canPilotEnervationActor(state:CombatState,actor:Combatant):boolean{
 return state.endPolicy==="manual-gm"&&Boolean(state.interactiveRolls?.enabled&&state.interactiveRolls.gmUnitControl?.[actor.id]==="gm")&&
  !actor.ownerId&&actor.kind==="monster"&&!actor.companionMeta;
}
/** Only living non-caster NPCs with authoritative HD. No loss of an unseen spell slot:
 * any prepared or spontaneous progression, legacy spell/item source, or SLA fails closed. */
export function canPilotEnervationEntry(actor:Combatant,entry:import("../../types").CombatPreparedSpellEntry|undefined):boolean{
 const p=actor.casterProgressions?.find(p=>p.listId==="wizard"&&p.caster==="arcane"&&p.casting==="prepared");
 return Boolean(p&&p.maxUnlockedCircle>=4&&Number.isSafeInteger(p.casterLevel)&&p.casterLevel>=1&&entry?.spellId==="enervation"&&!entry.spent&&entry.progressionId==="wizard"&&entry.circle===4&&!entry.viaAnyspell&&!entry.domainRestricted&&!entry.preparedMetamagic&&(actor.arcaneSpellFailurePercent??0)===0&&(effectiveAbilityScoreFast(actor,p.spellAbility)??0)>=14);
}
export function canPilotEnervationTarget(target:Combatant):boolean{
 return target.kind==="monster"&&!target.ownerId&&!target.companionMeta&&!target.undead&&!target.construct&&!target.hasNoConScore&&
  !/\b(undead|construct)\b/i.test(target.creatureType??"")&&Number.isFinite(target.hitDiceCount)&&(target.hitDiceCount??0)>0&&
  !(target.casterProgressions?.length)&&!(target.preparedEntries?.length)&&!target.spells.length&&!target.spellSlots.length&&!(target.abilitiesSpec?.length);
}
export function prepareEnervationHost(state:CombatState,req:Parameters<typeof prepareEnervation>[1],srBonus:number):EnervationHostContinuation|null{
 const actor=state.combatants.find(c=>c.id===req.casterId),target=state.combatants.find(c=>c.id===req.targetId);
 if(!actor||!target||!canPilotEnervationActor(state,actor)||!canPilotEnervationTarget(target))return null;
 const enervation=prepareEnervation(state,req);
 if(!enervation)return null;
 const c=enervation.cast,sr=effectiveSpellResistance(target,{inAntimagic:false}),rounds=600*Math.min(15,c.cl);
 const template=makeCasterAnchoredConditionEffect(state,c.targetId,{
  id:"enervation:"+c.castActionId,effectSpecId:"spell:enervation",sourceActorId:c.casterId,appliedRound:state.round,
  durationKind:"minutes",durationRounds:rounds,remainingRounds:rounds,durationSeconds:rounds*6,remainingSeconds:rounds*6,
  conditions:[],casterLevel:c.cl,spellLevel:4,school:"necromancy",dispellable:false,label:"Enervação",sourceLabel:"Magia",enervationLevelCount:1,
  ...(c.sourceHiddenFromTarget?{sourceHiddenFromPlayers:true}:{})
 },c.castActionId);
 return template?{kind:"p7-enervation",enervation:{...enervation,cast:{...c,needsSr:sr>0}},template,sr,srBonus}:null;
}
export function liveEnervationHost(state:CombatState,host:EnervationHostContinuation):boolean{
 const c=host.enervation.cast,actor=state.combatants.find(u=>u.id===c.casterId),target=state.combatants.find(u=>u.id===c.targetId);
 const entry=actor?.preparedEntries?.find(e=>e.entryId===c.entryId);
 return Boolean(actor&&target&&canPilotEnervationActor(state,actor)&&canPilotEnervationTarget(target)&&state.status==="active"&&state.round===c.castRound&&
  state.initiative[state.turnIndex]?.id===c.casterId&&canAct(actor)&&!hasCondition(target,"dead")&&target.hp>0&&
  entry?.spent&&entry.spellId==="enervation"&&entry.circle===4&&entry.progressionId==="wizard"&&!entry.preparedMetamagic&&!entry.viaAnyspell&&!entry.domainRestricted&&
  !hasAntimagicSuppressionAt(state,actor)&&!hasAntimagicSuppressionAt(state,target)&&
  !evaluateP7TargetImmunity({state,actor,target,spec:P7_CONTROL_SPECS.enervation}).immune);
}
function settle(state:CombatState,host:EnervationHostContinuation,rng:Rng,log:Log){
 if(!liveEnervationHost(state,host)||host.enervation.stage!=="amount")return;
 const c=host.enervation.cast,target=state.combatants.find(t=>t.id===c.targetId)!;
 if(target.activeEffects?.some(e=>e.id===host.template.id))return;
 const face=rollDie(rng,4),step=advanceEnervation(host.enervation,{kind:"amount",verifiedByHost:true,castActionId:c.castActionId,rollId:c.castActionId+":amount",face});
 if(!step||!("levels" in step)||!step.levels)return;
 const amount=step.levels.length,summary=summarizeEnervationLevels(target,step.levels,activeNegativeLevels(target));
 if(!summary)return;
 const applied=applyNegativeLevels(target,amount);
 if(applied.applied!==amount)return;
 applyActiveEffect(target,{...host.template,enervationLevelCount:amount});
 log({type:"spell",actorId:c.casterId,targetId:target.id,dice:[{sides:4,value:face}],total:amount,tag:"enervation",message:`${target.name}: ${amount} nível(is) negativo(s) temporário(s).`});
 if(summary.dies){target.hp=Math.min(target.hp,-10);target.conditions=["dead"];log({type:"dead",actorId:target.id,targetId:target.id,message:`${target.name} morre por níveis negativos iguais ou superiores aos DV.`});}
}
export function enqueueOrResolveEnervationHost(state:CombatState,host:EnervationHostContinuation,rng:Rng,log:Log,nowMs?:number){
 if(!liveEnervationHost(state,host))return;
 if(host.enervation.stage==="amount"){settle(state,host,rng,log);return;}
 if(host.enervation.stage!=="sr")return;
 const c=host.enervation.cast,actor=state.combatants.find(u=>u.id===c.casterId)!,target=state.combatants.find(u=>u.id===c.targetId)!;
 enqueuePendingRoll(state.interactiveRolls!,{kind:"spell-resistance",subkind:"spell-resistance",actor,dieSides:20,bonus:host.srBonus,dc:host.sr,
  modifiers:[{label:"nível de conjurador e penetração",value:host.srBonus}],dcVisibility:"gm-only",sourceActorId:target.id,sourceActorName:target.name,sourceRef:"enervation",
  title:"Resistência à Magia — Enervação",narrative:"Role para superar a Resistência à Magia.",nowMs,visibility:"gm-only",blocksTurnProgression:true,continuation:structuredClone(host)});
}
export function resolveEnervationHostRoll(state:CombatState,host:EnervationHostContinuation,proof:{bonus:number;dc:number;modifiers:RollModifier[]},rng:Rng,log:Log):CanonicalRollResult{
 if(!liveEnervationHost(state,host)||host.enervation.stage!=="sr")throw new Error("Continuação de magia indisponível.");
 const c=host.enervation.cast,natural=rollD20(rng),total=natural+proof.bonus,passed=total>=proof.dc;
 const step=advanceEnervation(host.enervation,{kind:"sr",castActionId:c.castActionId,verifiedByHost:true,rollId:c.castActionId+":sr",passed});
 if(!step)throw new Error("Continuação inválida.");
 const summaryPt=passed?"Resistência à Magia superada.":"Magia resistida.";
 log({type:"spell-resistance",actorId:c.casterId,targetId:c.targetId,dice:[{sides:20,value:natural}],bonus:proof.bonus,total,dc:proof.dc,modifiers:proof.modifiers,message:summaryPt});
 if(passed)settle(state,{...host,enervation:step.continuation},rng,log);
 return {naturalRolls:[natural],natural,bonus:proof.bonus,total,dc:proof.dc,passed,summaryPt};
}
/** Called exactly once when canonical anchored clock removes the effect. */
export function settleExpiredEnervation(target:Combatant,effect:ActiveEffect):void{
 if(effect.effectSpecId!=="spell:enervation"||!effect.conditionClock||!Number.isSafeInteger(effect.enervationLevelCount)||effect.enervationLevelCount!<1)return;
 target.negativeLevels=Math.max(0,removableNegativeLevels(target)-effect.enervationLevelCount!);
 syncNegativeLevelHpShift(target);
}
