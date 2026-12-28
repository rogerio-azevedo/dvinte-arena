/** Explicit condition duration scoped to canonical combat initiative boundaries.
 * No clock wall time, spell registry, RNG or auth. Only host-created condition
 * effects use this optional metadata. Legacy duration and saves are untouched. */
import type {ActiveEffect,ActiveEffectConditionClock,Combatant,CombatState,Condition} from "./types";
import {hasPendingCombatResolution,hasBlockingPendingRolls} from "./interactive-rolls/core";
const CONDITION_ONLY_KEYS=new Set(["id","effectSpecId","sourceActorId","appliedRound","durationRounds","remainingRounds","durationSeconds","remainingSeconds","durationKind","conditions","casterLevel","dispellable","school","label","description","sourceLabel","visibility","hiddenFromPlayers","sourceHiddenFromPlayers","rulesVersion","conditionClock","untrackedConditionClaims","dc"]);
const supported=new Set<Condition>(["deafened","blinded","dazed","stunned","paralyzed"]);
function whole(n:unknown):n is number{return typeof n==="number"&&Number.isSafeInteger(n)&&n>=0;}
export function hasConditionClock(effect:ActiveEffect):boolean{return effect.conditionClock!==undefined;}
function validClock(clock:ActiveEffectConditionClock|undefined):clock is ActiveEffectConditionClock{
 if(!clock||clock.version!=="condition-clock-v1"||!clock.casterActorId||!clock.castActionId)return false;
 if(clock.mode==="caster-initiative")return Number.isFinite(clock.initiativeTotal)&&whole(clock.lastBoundaryRound)&&
   Array.isArray(clock.tieBeforeIds)&&Array.isArray(clock.tieAfterIds)&&
   [...clock.tieBeforeIds,...clock.tieAfterIds].every(id=>typeof id==="string"&&id!==clock.casterActorId)&&
   new Set([...clock.tieBeforeIds,...clock.tieAfterIds]).size===clock.tieBeforeIds.length+clock.tieAfterIds.length;
 if(clock.mode==="encounter-round")return whole(clock.lastBoundaryRound);
 return clock.mode==="game-time"||clock.mode==="manual";
}
function validSeconds(effect:ActiveEffect):boolean{
 if(effect.effectSpecId==="spell:enervation"){
  return whole(effect.enervationLevelCount)&&effect.enervationLevelCount>=1&&effect.enervationLevelCount<=8&&effect.spellLevel===4&&effect.dispellable===false&&
   Object.keys(effect).every(k=>CONDITION_ONLY_KEYS.has(k)||["enervationLevelCount","spellLevel"].includes(k))&&
   whole(effect.remainingSeconds)&&effect.remainingSeconds>0&&whole(effect.remainingRounds)&&effect.remainingRounds===Math.ceil(effect.remainingSeconds/6)&&
   whole(effect.durationSeconds)&&whole(effect.durationRounds)&&effect.durationSeconds===effect.durationRounds*6&&effect.remainingSeconds<=effect.durationSeconds&&
   effect.durationKind==="minutes"&&effect.conditions.length===0;
 }
 if(effect.effectSpecId==="spell:touch-of-idiocy"){
  const v=effect.abilityBonus?.int;
  return typeof v==="number"&&Number.isInteger(v)&&v<=-1&&v>=-6&&effect.abilityBonus?.wis===v&&effect.abilityBonus?.cha===v&&Object.keys(effect.abilityBonus).length===3&&
   (effect.spellLevel===2)&&(!effect.metamagic||(effect.metamagic.featId==="extend-spell"&&!effect.metamagic.paidWithDmm&&!effect.metamagic.turnUndeadSpent))&&
   Object.keys(effect).every(k=>CONDITION_ONLY_KEYS.has(k)||["spellLevel","metamagic","abilityBonus","idiocySuppressed"].includes(k))&&
   whole(effect.remainingSeconds)&&effect.remainingSeconds>0&&whole(effect.remainingRounds)&&effect.remainingRounds===Math.ceil(effect.remainingSeconds/6)&&
   whole(effect.durationSeconds)&&whole(effect.durationRounds)&&effect.durationSeconds===effect.durationRounds*6&&effect.remainingSeconds<=effect.durationSeconds&&
   effect.durationKind==="minutes"&&effect.conditions.length===0;
 }
 return (effect.effectSpecId!=="spell:ray-of-exhaustion"||((effect.spellLevel===undefined||effect.spellLevel===3)&&(!effect.metamagic||(effect.metamagic.featId==="extend-spell"&&!effect.metamagic.paidWithDmm&&!effect.metamagic.turnUndeadSpent))))&&Object.keys(effect).every(k=>CONDITION_ONLY_KEYS.has(k)||(effect.effectSpecId==="spell:ray-of-exhaustion"&&(k==="spellLevel"||k==="metamagic")))&&whole(effect.remainingSeconds)&&effect.remainingSeconds>0&&whole(effect.remainingRounds)&&
  effect.remainingRounds===Math.ceil(effect.remainingSeconds/6)&&whole(effect.durationSeconds)&&whole(effect.durationRounds)&&
  effect.durationSeconds===effect.durationRounds*6&&effect.remainingSeconds<=effect.durationSeconds&&
  (effect.durationKind==="rounds"||effect.durationKind==="minutes")&&effect.conditions.length===1&&effect.conditions.every(c=>supported.has(c)||
    (effect.effectSpecId==="spell:ray-of-exhaustion"&&(c==="fatigued"||c==="exhausted")));
}
export function hasAnchoredCondition(c:Combatant,condition:Condition):boolean{
 return (c.activeEffects??[]).some(e=>hasConditionClock(e)&&e.conditions.includes(condition));
}
/** A later untracked condition may have its own duration. Preserve it on
 * expiry; generic legacy/GM cleanup is still free to remove it explicitly. */
export function noteUntrackedConditionOverlap(c:Combatant,condition:Condition):void{
 if(!hasAnchoredCondition(c,condition))return;
 for(const e of c.activeEffects??[])if(e.conditions.includes(condition)&&!e.untrackedConditionClaims?.includes(condition))
   e.untrackedConditionClaims=[...(e.untrackedConditionClaims??[]),condition];
}
/** Build an anchor only before any effect mutation. Must be called at the
 * current caster's real initiative slot from authorized settlement. Finite
 * whole rounds, one supported condition, no raw/intrinsic overlap on entry. */
export function makeCasterAnchoredConditionEffect(state:CombatState,targetId:string,effect:ActiveEffect,castActionId:string):ActiveEffect|null{
 const caster=effect.sourceActorId;
 const initiative=state.initiative[state.turnIndex];
 const target=state.combatants.find(c=>c.id===targetId);
 if(state.status!=="active"||hasPendingCombatResolution(state)||hasBlockingPendingRolls(state)||!whole(state.round)||!caster||!initiative||initiative.id!==caster||!castActionId||!target||
   !state.combatants.some(c=>c.id===caster)||!Number.isFinite(initiative.total)||hasConditionClock(effect)||
   (!["spell:touch-of-idiocy","spell:enervation"].includes(effect.effectSpecId)&&effect.conditions.length!==1)||!validSeconds(effect)||effect.appliedRound!==state.round||effect.remainingSeconds!==effect.remainingRounds!*6||
   effect.durationRounds!==effect.remainingRounds||effect.durationSeconds!==effect.remainingSeconds||
   effect.conditions.some(c=>target.conditions.includes(c)&&!(target.activeEffects??[]).some(e=>e.conditions.includes(c))))return null;
 const before=state.initiative.slice(0,state.turnIndex).filter(i=>i.total===initiative.total).map(i=>i.id);
 const after=state.initiative.slice(state.turnIndex+1).filter(i=>i.total===initiative.total).map(i=>i.id);
 return {...structuredClone(effect),conditionClock:{version:"condition-clock-v1",mode:"caster-initiative",
   casterActorId:caster,castActionId,initiativeTotal:initiative.total,tieBeforeIds:before,tieAfterIds:after,lastBoundaryRound:state.round}};
}
function reachedSlot(state:CombatState,clock:Extract<ActiveEffectConditionClock,{mode:"caster-initiative"}>):boolean{
 const now=state.initiative[state.turnIndex];
 if(!now)return false;
 if(now.total<clock.initiativeTotal)return true;
 if(now.total>clock.initiativeTotal)return false;
 if(now.id===clock.casterActorId||clock.tieAfterIds.includes(now.id))return true;
 if(clock.tieBeforeIds.includes(now.id))return false;
 // A later insertion into the same tied count can use the actual ordering
 // while the original slot remains. If source absent and no historical tie
 // position is known, do not guess an earlier boundary; next strict lower
 // count or next round conclusively proves crossing.
 const sourceIndex=state.initiative.findIndex(i=>i.id===clock.casterActorId&&i.total===clock.initiativeTotal);
 return sourceIndex>=0&&state.turnIndex>=sourceIndex;
}
/** Called once after each actual turn-index advance, even skipped/dead slots.
 * Idempotent via lastBoundaryRound. At expiry remove only the effect's own
 * claims; independent timed/raw claims survive. Does not invoke other effect
 * mechanics, so anchors are limited to condition-only effects. */
export function advanceConditionClocks(state:CombatState):{targetId:string;effect:ActiveEffect}[]{
 const expired:{targetId:string;effect:ActiveEffect}[]=[];
 if(state.status!=="active"||hasPendingCombatResolution(state)||hasBlockingPendingRolls(state)||!whole(state.round))return expired;
 for(const unit of state.combatants){
  const current=unit.activeEffects??[];
  if(!current.some(hasConditionClock))continue;
  const kept:ActiveEffect[]=[],gone:ActiveEffect[]=[];
  for(const effect of current){
   const clock=effect.conditionClock;
   if(!validClock(clock)||!validSeconds(effect)||clock.mode==="game-time"||clock.mode==="manual"){kept.push(effect);continue;}
   const through=clock.mode==="encounter-round"?state.round:reachedSlot(state,clock)?state.round:state.round-1;
   const elapsed=Math.max(0,through-clock.lastBoundaryRound);
   if(!elapsed){kept.push(effect);continue;}
   const seconds=Math.max(0,effect.remainingSeconds!-elapsed*6);
   if(seconds===0){gone.push(effect);expired.push({targetId:unit.id,effect});continue;}
   kept.push({...effect,remainingSeconds:seconds,remainingRounds:Math.ceil(seconds/6),
    conditionClock:{...clock,lastBoundaryRound:through}});
  }
  unit.activeEffects=kept;
  const held=new Set(kept.flatMap(e=>e.conditions));
  const raw=new Set(gone.flatMap(e=>e.untrackedConditionClaims??[]));
  const ended=new Set(gone.flatMap(e=>e.conditions));
  if(gone.length)unit.conditions=unit.conditions.filter(c=>!ended.has(c)||held.has(c)||raw.has(c));
 }
 return expired;
}
/** Canonical vitals mirror/detach. This copies exact elapsed-game-time balance,
 * never wall-clock time or target-turn ticks. The live combat keeps its anchor. */
export function detachConditionClocks(effects:readonly ActiveEffect[]|undefined):ActiveEffect[]{
 return (effects??[]).map(e=>{
  const copy=structuredClone(e),clock=copy.conditionClock;
  if(validClock(clock)&&validSeconds(copy)&&(clock.mode==="caster-initiative"||clock.mode==="encounter-round"))
    copy.conditionClock={version:"condition-clock-v1",mode:"game-time",casterActorId:clock.casterActorId,castActionId:clock.castActionId};
  return copy;
 });
}
/** On a new battle, only explicitly detached remaining game time is known.
 * Round wraps charge six seconds. An imported stale combat anchor is manual,
 * never reused against a different initiative/round. */
export function activateCarriedConditionClocks(combatants:readonly Combatant[],startRound=1):void{
 for(const unit of combatants)for(const e of unit.activeEffects??[]){
  const clock=e.conditionClock;
  if(!validClock(clock)||!validSeconds(e)||clock.mode==="manual")continue;
  if(clock.mode==="game-time")
   e.conditionClock={version:"condition-clock-v1",mode:"encounter-round",casterActorId:clock.casterActorId,castActionId:clock.castActionId,lastBoundaryRound:startRound};
  else e.conditionClock={version:"condition-clock-v1",mode:"manual",casterActorId:clock.casterActorId,castActionId:clock.castActionId};
 }
}
export function isDetachedConditionClock(effect:ActiveEffect):boolean{
 return validClock(effect.conditionClock)&&effect.conditionClock.mode==="game-time"&&validSeconds(effect);
}
