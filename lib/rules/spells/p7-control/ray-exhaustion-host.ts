import { effectiveSaveBreakdown, immunityReasonForSave, type SaveContext } from "../../checks";
import { addCondition,applyActiveEffect,hasCondition } from "../../conditions";
import { rollD20,type Rng } from "../../dice";
import { enqueuePendingRoll,shouldPromptInteractiveRollForCombatant } from "../../interactive-rolls/core";
import type { CanonicalRollResult } from "../../interactive-rolls/types";
import { magicCircleEvilBonus } from "../../combat/monster-specials";
import { hasAntimagicSuppressionAt } from "../../flight";
import { hasSpellImmunityAgainst } from "../p1a-rules";
import type { CombatState,CombatEvent,RollModifier } from "../../types";
import { fatigueExhaustionImmunityReason } from "./immunities-and-consent";
import { advanceRayExhaustionContinuation,type RayExhaustionContinuation } from "./ray-exhaustion-continuation";

export interface RayHostContinuation {
  kind:"p7-ray-exhaustion";
  ray:RayExhaustionContinuation;
  sr:number;
  srBonus:number;
  sourceHiddenFromTarget:boolean;
  castRound:number;
}
type Log=(event:CombatEvent)=>void;
/** Only the timed Ray claim is suppressed in an Antimagic Field. The existing
 * character condition is retained when a mundane/independent claim also
 * sustains it. Keep the anchor and clock intact; entering/leaving AMF is not a
 * dispel or a new cast and may never create another raw condition receipt. */
export function syncRayExhaustionSuppression(state:CombatState):void {
  for (const unit of state.combatants) {
    if (hasCondition(unit,"dead")) continue;
    const all=unit.activeEffects??[];
    const rays=all.filter(e=>e.effectSpecId==="spell:ray-of-exhaustion"&&e.conditionClock&&(e.remainingRounds??0)>0);
    if (!rays.length) continue;
    const suppressed=hasAntimagicSuppressionAt(state,unit);
    for(const condition of ["fatigued","exhausted"] as const) {
      if(!rays.some(e=>e.conditions.includes(condition)))continue;
      const independent=all.some(e=>e.untrackedConditionClaims?.includes(condition)||
        (!rays.includes(e)&&e.conditions.includes(condition)));
      if(suppressed&&!independent) {
        // removeCondition clears provenance; suppression must never do that.
        unit.conditions=unit.conditions.filter(c=>c!==condition);
      } else if(!hasCondition(unit,condition)) addCondition(unit,condition,true);
    }
  }
}

/** Existing canonical combat rolls own this checkpoint. Re-check mutable state
 * before any random draw; a GM interruption cannot apply a stale condition. */
export function liveRayHost(state:CombatState,host:RayHostContinuation):boolean {
  const {cast}=host.ray;
  const caster=state.combatants.find(c=>c.id===cast.casterId),target=state.combatants.find(c=>c.id===cast.targetId);
  const occurrence=caster?.preparedEntries?.find(e=>e.entryId===cast.occurrenceId);
  return Boolean(state.status==="active"&&state.endPolicy==="manual-gm"&&state.interactiveRolls?.enabled&&state.round===host.castRound&&
    state.initiative[state.turnIndex]?.id===cast.casterId&&caster&&target&&occurrence?.spent&&occurrence.spellId==="ray-of-exhaustion"&&occurrence.circle===cast.slotCircle&&
    !hasCondition(caster,"dead")&&!hasCondition(target,"dead")&&target.hp>0&&!fatigueExhaustionImmunityReason(target)&&
    !hasSpellImmunityAgainst(target,"ray-of-exhaustion")&&!hasAntimagicSuppressionAt(state,target)&&
    target.conditions.includes("fatigued")===host.ray.initiallyFatigued&&target.conditions.includes("exhausted")===host.ray.initiallyExhausted);
}
function rollInputs(state:CombatState,host:RayHostContinuation) {
  const {cast,stage}=host.ray;
  const caster=state.combatants.find(c=>c.id===cast.casterId)!;
  const target=state.combatants.find(c=>c.id===cast.targetId)!;
  if(stage==="sr")return {actor:caster,source:target,bonus:host.srBonus,dc:host.sr,modifiers:[{label:"nível de conjurador e penetração",value:host.srBonus}],kind:"spell-resistance" as const,immune:false};
  const ctx:SaveContext={source:"spell",school:"necromancy",sourceLabel:"Raio da Exaustão",magicCircleEvilBonus:magicCircleEvilBonus(state,target,caster)};
  const bd=effectiveSaveBreakdown(target,"fort",ctx);
  return {actor:target,source:caster,bonus:bd.total,dc:cast.dc,modifiers:bd.modifiers,kind:"save" as const,immune:Boolean(immunityReasonForSave(target,ctx))};
}
export function enqueueOrResolveRayHost(state:CombatState,host:RayHostContinuation,rng:Rng,log:Log,nowMs?:number):void {
  if(!liveRayHost(state,host)||host.ray.stage==="settled"||host.ray.stage==="touch")return;
  const req=rollInputs(state,host);
  if(req.immune)return;
  if(shouldPromptInteractiveRollForCombatant(state,req.actor)) {
    enqueuePendingRoll(state.interactiveRolls!,{
      kind:req.kind,subkind:req.kind==="save"?"fort":"spell-resistance",actor:req.actor,dieSides:20,bonus:req.bonus,dc:req.dc,
      modifiers:req.modifiers,...(req.kind==="spell-resistance"?{dcVisibility:"gm-only" as const}:{}),...(req.kind==="save"?{saveType:"fort" as const}:{}),
      sourceActorId:req.source.id,sourceActorName:req.source.name,sourceRef:"ray-of-exhaustion",
      sourceHiddenFromPlayers:req.kind==="save"&&host.sourceHiddenFromTarget,
      title:req.kind==="save"?"Fortitude — Raio da Exaustão":"Resistência à Magia — Raio da Exaustão",
      narrative:req.kind==="save"?"Role Fortitude; sucesso reduz o efeito, salvo fadiga prévia.":"Role para superar a Resistência à Magia.",
      nowMs,visibility:"owner-and-gm",blocksTurnProgression:true,continuation:structuredClone(host),
    });
  }else resolveRayHostRoll(state,host,{bonus:req.bonus,dc:req.dc,modifiers:req.modifiers},rng,log,nowMs);
}
/** Called only by the canonical resolve-roll switch (manual, timeout or AI).
 * No client-provided total; a single RNG draw per stage and canonical archive. */
export function resolveRayHostRoll(state:CombatState,host:RayHostContinuation,proof:{bonus:number;dc:number;modifiers:RollModifier[]},rng:Rng,log:Log,nowMs?:number):CanonicalRollResult {
  if(!liveRayHost(state,host)||!["sr","fort"].includes(host.ray.stage))throw new Error("Continuação de magia indisponível.");
  const {cast,stage}=host.ray;
  const target=state.combatants.find(c=>c.id===cast.targetId)!;
  const natural=rollD20(rng),total=natural+proof.bonus;
  const passed=stage==="fort"?(natural===20||(natural!==1&&total>=proof.dc)):total>=proof.dc;
  const next=advanceRayExhaustionContinuation(host.ray,{kind:stage as "sr"|"fort",passed});
  if(!next)throw new Error("Continuação de magia inválida.");
  const summaryPt=stage==="sr"?(passed?"Resistência à Magia superada.":"Magia resistida."):(passed?"Fortitude bem-sucedida.":"Fortitude falhou.");
  log({type:stage==="sr"?"spell-resistance":"save",actorId:cast.casterId,targetId:cast.targetId,...(stage==="fort"?{saveType:"fort" as const}:{}),dice:[{sides:20,value:natural}],bonus:proof.bonus,total,dc:proof.dc,modifiers:proof.modifiers,message:summaryPt});
  if(next.effect) {
    applyActiveEffect(target,{...next.effect,...(host.sourceHiddenFromTarget?{sourceHiddenFromPlayers:true}:{})});
    log({type:"condition",actorId:cast.casterId,targetId:target.id,tag:next.outcome,message:`${target.name} fica ${next.outcome==="exhausted"?"exausto":"fatigado"} (Raio da Exaustão).`});
  }else if(next.continuation.stage!=="settled")enqueueOrResolveRayHost(state,{...host,ray:next.continuation},rng,log,nowMs);
  return {naturalRolls:[natural],natural,bonus:proof.bonus,total,dc:proof.dc,passed,summaryPt};
}
