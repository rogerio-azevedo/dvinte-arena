import {hasCondition} from "../conditions";
import {hasAntimagicSuppressionAt} from "../flight";
import {hasDeathWardProtection,hasSpellImmunityAgainst} from "./p1a-rules";
import {isImmuneToMindAffecting} from "./p2-rules";
import {resolveSavingThrow,type SaveContext} from "../checks";
import {rollDice,type Rng} from "../dice";
import type {CombatState,Combatant,CombatEvent} from "../types";
import type {CanonicalRollResult} from "../interactive-rolls/types";
import {magicCircleEvilBonus} from "../combat/monster-specials";

import type {InstantDeathSpellId} from "./instant-death-catalog";
/** Target selection never checks HP threshold, wards, or private immunity. */
export function canTargetInstantDeath(target:Combatant):boolean{return !hasCondition(target,"dead")&&target.hp>-10;}
/** Authoritative only. PW threshold intentionally not tested before resistance. */
export function instantDeathImmunity(state:CombatState,target:Combatant,id:InstantDeathSpellId):boolean{
 return hasAntimagicSuppressionAt(state,target)||target.undead===true||target.construct===true||target.hasNoConScore===true||
 /\b(?:undead|construct)\b/i.test(target.creatureType??"")||hasDeathWardProtection(target).active||hasSpellImmunityAgainst(target,id)||
 (id==="power-word-kill"&&Boolean(isImmuneToMindAffecting(target)));
}
export interface InstantDeathSaveContinuation{
 kind:"spell-instant-death-save";casterId:string;targetId:string;spellId:"finger-of-death";spellLevel:number;dc:number;cl:number;spellName:string;
}
export function canResolveInstantDeathSave(state:CombatState,cont:InstantDeathSaveContinuation):boolean{
 const caster=state.combatants.find(c=>c.id===cont.casterId),target=state.combatants.find(c=>c.id===cont.targetId);
 return Boolean(caster&&target&&canTargetInstantDeath(target)&&!instantDeathImmunity(state,target,cont.spellId));
}
export function instantDeathSaveContext(state:CombatState,caster:Combatant,target:Combatant,name:string):SaveContext{
 return {source:"spell",school:"necromancy",sourceLabel:name,magicCircleEvilBonus:magicCircleEvilBonus(state,target,caster)};
}
type Hooks={log:(event:CombatEvent)=>void;hurt:(target:Combatant,damage:number)=>number;kill:(target:Combatant)=>void};
/** Canonical save settlement shared by human rolls/timeouts and automatic AI/local. */
export function resolveInstantDeathSave(state:CombatState,cont:InstantDeathSaveContinuation,rng:Rng,hooks:Hooks):CanonicalRollResult{
 if(!canResolveInstantDeathSave(state,cont))throw new Error("Continuação de magia indisponível.");
 const caster=state.combatants.find(c=>c.id===cont.casterId)!,target=state.combatants.find(c=>c.id===cont.targetId)!;
 const res=resolveSavingThrow(rng,target,"fort",cont.dc,instantDeathSaveContext(state,caster,target,cont.spellName),{actorId:caster.id,naturalAuto:true,dynamic:true,rulesVersion:state.rulesVersion});
 const summaryPt=res.passed?`${target.name} resiste ao efeito letal.`:`${target.name} falha em Fortitude.`;
 hooks.log({type:"save",actorId:caster.id,targetId:target.id,saveType:"fort",dice:res.outcome.dice,bonus:res.bonus,dc:cont.dc,total:res.total,modifiers:res.modifiers,natural:res.natural,check:res.outcome,message:summaryPt});
 if(!res.passed)hooks.kill(target);
 else {
  const damage=rollDice(rng,"3d6"),bonus=Math.min(25,Math.max(1,cont.cl)),total=damage.total+bonus,dealt=hooks.hurt(target,total);
  hooks.log({type:"damage",actorId:caster.id,targetId:target.id,dice:damage.rolls.map(value=>({sides:6,value})),bonus,total,dealt,message:`${target.name} sofre ${dealt} PV de dano de ${cont.spellName} após resistir.`});
 }
 const natural=res.roll??0;
 return {naturalRolls:[natural],natural,bonus:res.bonus,total:res.total,dc:cont.dc,passed:res.passed,summaryPt};
}
