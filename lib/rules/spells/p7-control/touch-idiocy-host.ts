import {applyActiveEffect,canAct,hasCondition} from "../../conditions";
import {makeCasterAnchoredConditionEffect} from "../../condition-clock";
import {rollD20,rollDie,type Rng} from "../../dice";
import {enqueuePendingRoll,shouldPromptInteractiveRollForCombatant} from "../../interactive-rolls/core";
import type {CanonicalRollResult} from "../../interactive-rolls/types";
import type {ActiveEffect,CombatState,CombatEvent,Combatant,CombatPreparedSpellEntry,RollModifier} from "../../types";
import {hasAntimagicSuppressionAt} from "../../flight";
import {hasSpellImmunityAgainst} from "../p1a-rules";
import {isImmuneToMindAffecting} from "../p2-rules";
import {effectiveAbilityScoreFast} from "../../ability-breakdown";
import {advanceIdiocyContinuation,type IdiocyContinuation} from "./touch-idiocy-contract";

export interface IdiocyHostContinuation{kind:"p7-touch-idiocy";idiocy:IdiocyContinuation;template:ActiveEffect;sr:number;srBonus:number}
type Log=(e:CombatEvent)=>void;
export function createIdiocyHost(state:CombatState,cont:IdiocyContinuation,sr:number,srBonus:number):IdiocyHostContinuation|null{
 const c=cont.cast;
 const rounds=c.cl*100*(c.extended?2:1);
 const template=makeCasterAnchoredConditionEffect(state,c.targetId,{
   id:"idiocy:"+c.castActionId,effectSpecId:"spell:touch-of-idiocy",sourceActorId:c.casterId,appliedRound:state.round,
   durationKind:"minutes",durationRounds:rounds,remainingRounds:rounds,durationSeconds:rounds*6,remainingSeconds:rounds*6,
   conditions:[],casterLevel:c.cl,spellLevel:2,school:"enchantment",dispellable:true,label:"Toque da Idiotice",sourceLabel:"Magia",
   abilityBonus:{int:-1,wis:-1,cha:-1},...(c.extended?{metamagic:{featId:"extend-spell",paidWithDmm:false}}:{}),
   ...(c.sourceHiddenFromTarget?{sourceHiddenFromPlayers:true}:{})
 },c.castActionId);
 return template?{kind:"p7-touch-idiocy",idiocy:cont,template,sr,srBonus}:null;
}
export function liveIdiocyHost(state:CombatState,host:IdiocyHostContinuation):boolean{
 const c=host.idiocy.cast,caster=state.combatants.find(u=>u.id===c.casterId),target=state.combatants.find(u=>u.id===c.targetId);
 const entry=caster?.preparedEntries?.find(e=>e.entryId===c.occurrenceId);
 return Boolean(state.status==="active"&&state.endPolicy==="manual-gm"&&state.interactiveRolls?.enabled&&state.round===c.castRound&&
  state.initiative[state.turnIndex]?.id===c.casterId&&caster&&target&&!target.ownerId&&target.kind==="monster"&&!target.companionMeta&&canAct(caster)&&
  !hasCondition(target,"dead")&&target.hp>0&&entry?.spent&&entry.spellId==="touch-of-idiocy"&&entry.circle===c.slotCircle&&
  !hasAntimagicSuppressionAt(state,target)&&!hasAntimagicSuppressionAt(state,caster)&&
  !isImmuneToMindAffecting(target)&&!hasSpellImmunityAgainst(target,"touch-of-idiocy"));
}
function settlePenalty(state:CombatState,host:IdiocyHostContinuation,rng:Rng,log:Log){
 if(!liveIdiocyHost(state,host)||host.idiocy.stage!=="penalty")return;
 const cast=host.idiocy.cast,face=rollDie(rng,6);
 const next=advanceIdiocyContinuation(host.idiocy,{kind:"penalty",castActionId:cast.castActionId,sourceVerified:true,rollId:cast.castActionId+":penalty",face});
 if(!next||!("occurrence" in next)||!next.occurrence)return;
 const target=state.combatants.find(c=>c.id===cast.targetId)!;
 applyActiveEffect(target,{...host.template,abilityBonus:{int:-face,wis:-face,cha:-face}});
 log({type:"spell",actorId:cast.casterId,targetId:target.id,dice:[{sides:6,value:face}],total:face,tag:"touch-of-idiocy",message:`${target.name}: Toque da Idiotice (−${face} INT/SAB/CAR, mínimo 1).`});
}
export function enqueueOrResolveIdiocyHost(state:CombatState,host:IdiocyHostContinuation,rng:Rng,log:Log,nowMs?:number){
 if(!liveIdiocyHost(state,host))return;
 if(host.idiocy.stage==="penalty"){settlePenalty(state,host,rng,log);return;}
 if(host.idiocy.stage!=="sr")return;
 const cast=host.idiocy.cast,caster=state.combatants.find(c=>c.id===cast.casterId)!,target=state.combatants.find(c=>c.id===cast.targetId)!;
 const modifiers=[{label:"nível de conjurador e penetração",value:host.srBonus}];
 if(shouldPromptInteractiveRollForCombatant(state,caster))enqueuePendingRoll(state.interactiveRolls!,{
   kind:"spell-resistance",subkind:"spell-resistance",actor:caster,dieSides:20,bonus:host.srBonus,dc:host.sr,modifiers,dcVisibility:"gm-only",
   sourceActorId:target.id,sourceActorName:target.name,sourceRef:"touch-of-idiocy",
   title:"Resistência à Magia — Toque da Idiotice",narrative:"Role para superar a Resistência à Magia.",
   nowMs,visibility:"owner-and-gm",blocksTurnProgression:true,continuation:structuredClone(host),
 });
 else resolveIdiocyHostRoll(state,host,{bonus:host.srBonus,dc:host.sr,modifiers},rng,log);
}
export function resolveIdiocyHostRoll(state:CombatState,host:IdiocyHostContinuation,proof:{bonus:number;dc:number;modifiers:RollModifier[]},rng:Rng,log:Log):CanonicalRollResult{
 if(!liveIdiocyHost(state,host)||host.idiocy.stage!=="sr")throw new Error("Continuação de magia indisponível.");
 const cast=host.idiocy.cast,natural=rollD20(rng),total=natural+proof.bonus,passed=total>=proof.dc;
 const step=advanceIdiocyContinuation(host.idiocy,{kind:"sr",castActionId:cast.castActionId,sourceVerified:true,rollId:cast.castActionId+":sr",passed});
 if(!step)throw new Error("Continuação inválida.");
 const summaryPt=passed?"Resistência à Magia superada.":"Magia resistida.";
 log({type:"spell-resistance",actorId:cast.casterId,targetId:cast.targetId,dice:[{sides:20,value:natural}],bonus:proof.bonus,total,dc:proof.dc,modifiers:proof.modifiers,message:summaryPt});
 if(passed)settlePenalty(state,{...host,idiocy:step.continuation},rng,log);
 return {naturalRolls:[natural],natural,bonus:proof.bonus,total,dc:proof.dc,passed,summaryPt};
}
export function syncIdiocySuppression(state:CombatState){
 for(const target of state.combatants)for(const effect of target.activeEffects??[]){
   if(effect.effectSpecId==="spell:touch-of-idiocy"&&effect.conditionClock)effect.idiocySuppressed=hasAntimagicSuppressionAt(state,target);
 }
}
/** Narrow gate only for actors currently penalized by the timed effect.
 * Effective circle from canonical resolver; ambiguous progression fails closed. */
export function idiocyCastAbilityAllowed(actor:Combatant,entry:CombatPreparedSpellEntry|undefined,spellLevel:number,conversion=false):boolean{
 if(!actor.activeEffects?.some(e=>e.effectSpecId==="spell:touch-of-idiocy"&&e.conditionClock&&!e.idiocySuppressed))return true;
 const progression=entry?actor.casterProgressions?.find(p=>p.listId===entry.progressionId):undefined;
 if(entry&&!entry.viaAnyspell&&!progression)return false;
 if(!entry&&(actor.casterProgressions?.length??0)>1)return false;
 const ability=entry?.viaAnyspell?"wis":progression?.spellAbility??actor.spellAbility;
 const circle=conversion?spellLevel:entry?.viaAnyspell?.arcaneCircle??entry?.preparedMetamagic?.nativeCircle??entry?.nativeDomainCircle??spellLevel;
 return Number.isInteger(circle)&&circle>=0&&circle<=9&&(effectiveAbilityScoreFast(actor,ability)??0)>=10+circle;
}
