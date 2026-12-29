/** First opposed step of the MM III pp.40–41 Bote Saltador chain.
 * Fresh isolated training or server-authoritative Story main encounter. The later grapple/pin and shared-square
 * placement (including failed grapple) remain explicit adjudication. */
import { abilityModifier, SIZE_MANEUVER_MOD } from "../character";
import { activeNegativeLevels } from "../negative-levels";
import { hasFeat } from "./feats";
import { addCondition, hasCondition } from "../conditions";
import { enqueuePendingRoll, hasBlockingPendingRolls, resolveRollControllerForCombatant } from "../interactive-rolls/core";
import type { Rng } from "../dice";
import type { Combatant, CombatEvent, CombatState, RollModifier } from "../types";
import { isCombatantAirborne } from "../terrain";
import { FLESHRAKER_POUNCE_ID } from "./fleshraker";
import { formatOpposedCheck } from "./log-text";
import { effectiveAbilityScore, holdsForCombatant, resolveTripCheck, tripAttackerBonus, tripDefenderBonus } from "./maneuvers";

export const isFleshrakerTripEnabled=(s:CombatState):boolean=>s.fleshrakerPounceTripPractice===true||s.fleshrakerStoryTrip===true;
export const FLESHRAKER_POUNCE_TRIP_SOURCE = "fleshraker-leaping-pounce:trip";
type Log = (event: CombatEvent) => void;

/** Only called after the actual opposed trip succeeds. No extra dice/action,
 * no grip or faux occupancy; the later step requires its own exact rules. */
export function logPounceGrappleAdjudication(attacker: Combatant, target: Combatant, log: Log, tryGrapple=false): void {
  log({type:"monster-ability",actorId:attacker.id,targetId:target.id,sourceAbilityId:FLESHRAKER_POUNCE_ID,
    tag:"fleshraker-grapple-chain-manual",
    message:tryGrapple?"Bote Saltador: Derrubar concluído. Verificando Agarrar/Imobilizar neste treino.":"Bote Saltador: Derrubar concluído. Agarrar/Imobilizar e a posição sobreposta ainda exigem adjudicação do Mestre."});
}

export function tryTrainingPounceTrip(state:CombatState, attacker:Combatant, target:Combatant, rng:Rng, log:Log, nowMs?:number):boolean {
  const ir=state.interactiveRolls;
  // Do not reorder pending poison saves or reactions; no inference from
  // unresolved damage or altered ability scores. No airborne/shared-space pilot.
  if(!isFleshrakerTripEnabled(state)||!ir?.enabled||hasBlockingPendingRolls(state)||state.pendingAoo||state.pendingHellfireShield||
     isCombatantAirborne(state.map,attacker)||isCombatantAirborne(state.map,target)||hasCondition(attacker,"prone")||
     holdsForCombatant(state,attacker.id).length||holdsForCombatant(state,target.id).length)return false;
  const aControl=resolveRollControllerForCombatant(attacker,ir),tControl=resolveRollControllerForCombatant(target,ir);
  if(aControl==="gm"||tControl==="gm")return false;
  const aBonus=tripAttackerBonus(attacker),tBonus=tripDefenderBonus(target);
  const aStr=abilityModifier(effectiveAbilityScore(attacker,"str")),tStr=abilityModifier(effectiveAbilityScore(target,"str")),tDex=abilityModifier(effectiveAbilityScore(target,"dex"));
  const aMods:RollModifier[]=[{label:"Força",value:aStr}],tLabel=tDex>tStr?"Destreza":"Força",tMods:RollModifier[]=[{label:tLabel,value:Math.max(tStr,tDex)}];
  const add=(mods:RollModifier[],label:string,value:number)=>{if(value)mods.push({label,value});};
  add(aMods,"tamanho",SIZE_MANEUVER_MOD[attacker.size]);add(aMods,"Derrubar Aprimorado",hasFeat(attacker,"improved-trip")?4:0);add(aMods,"níveis negativos",-activeNegativeLevels(attacker));
  add(tMods,"tamanho",SIZE_MANEUVER_MOD[target.size]);add(tMods,"estabilidade",target.tripStabilityBonus??0);add(tMods,"níveis negativos",-activeNegativeLevels(target));
  if(aControl==="player"){
    enqueuePendingRoll(ir,{kind:"opposed",subkind:"trip",actor:attacker,dieSides:20,bonus:aBonus,modifiers:aMods,dcVisibility:"hidden",
      sourceActorId:target.id,sourceActorName:target.name,title:"Bote Saltador — Derrubar!",narrative:`${attacker.name} tenta derrubar ${target.name} sem ataque de toque adicional. Role Força (sem BBA).`,
      tooltip:"Teste oposto de Força contra Força/Destreza. Sem contra-derrubar. A etapa de agarrar permanece manual.",nowMs,
      continuation:{kind:"opposed-dual-human-initiator",maneuverKind:"trip",opposedCheckKind:"trip",attackerId:attacker.id,defenderId:target.id,
        attackerBonus:aBonus,defenderBonus:tBonus,attackerSkillLabel:"Força",defenderSkillLabel:tLabel,defenderModifiers:tMods,sourceLabel:FLESHRAKER_POUNCE_TRIP_SOURCE,
        ...(tControl==="ai"?{autoResolveDefender:true as const}:{})}});
  }else if(tControl==="player"){
    enqueuePendingRoll(ir,{kind:"opposed",subkind:"trip",actor:target,dieSides:20,bonus:tBonus,modifiers:tMods,dcVisibility:"hidden",
      sourceActorId:attacker.id,sourceActorName:attacker.name,title:"Bote Saltador — Manter o equilíbrio!",narrative:`${attacker.name} tenta derrubar ${target.name}. Role ${tLabel}.`,
      tooltip:"Teste oposto sem BBA. Sem contra-derrubar. A etapa de agarrar permanece manual.",nowMs,
      continuation:{kind:"opposed-trip-defend",attackerId:attacker.id,targetId:target.id,attackerBonus:aBonus,targetBonus:tBonus,sourceLabel:FLESHRAKER_POUNCE_TRIP_SOURCE}});
  }else{
    const check=resolveTripCheck(rng,attacker,target),success=check.winner==="actor";
    if(success)addCondition(target,"prone");
    const summary=formatOpposedCheck({actorName:attacker.name,targetName:target.name,actorRoll:check.actorRoll,actorBonus:check.actorBonus,actorTotal:check.actorTotal,targetRoll:check.targetRoll!,targetBonus:check.targetBonus!,targetTotal:check.targetTotal!,rerolls:check.rerolls});
    log({type:success?"trip":"trip-fail",actorId:attacker.id,targetId:target.id,sourceAbilityId:FLESHRAKER_POUNCE_ID,tag:FLESHRAKER_POUNCE_TRIP_SOURCE,
      dice:[{sides:20,value:check.actorRoll}],bonus:check.actorBonus,total:check.actorTotal,opposed:check,
      message:success?`${target.name} foi derrubado por Bote Saltador. ${summary}.`:`${target.name} resistiu ao Bote Saltador. ${summary}.`});
    if(success)logPounceGrappleAdjudication(attacker,target,log,state.fleshrakerPounceGrapplePractice===true);
  }
  return true;
}
