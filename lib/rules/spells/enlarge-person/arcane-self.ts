/** Private host-only self pilot. No generic cast registry or client-supplied
 * eligibility flags. All slot/known-source and component proofs read from a
 * trusted source build; host owns identity, revision and actual persistence. */
import type {CharacterBuild,Combatant,CombatState,CombatEvent,PendingSpellCast} from "../../types";
import {effectiveAbilityScoreFast} from "../../ability-breakdown";
import {activeNegativeLevels} from "../p1b-rules";
import {canAct,hasCondition} from "../../conditions";
import {canOccupySpace3D,hasAntimagicSuppressionAt} from "../../flight";
import {combatantElevationFeet,isCombatantAirborne} from "../../terrain";
import {canonicalizeSpellId} from "../canonical-id";
import {applyAbilityBonusSlots,summarizeBuild} from "@/lib/game/build-character";
import {hasBlockingPendingRolls,hasPendingCombatResolution,enqueuePendingRoll,resolveRollControllerForCombatant} from "../../interactive-rolls/core";
import type {CanonicalRollResult,PendingRollRequest} from "../../interactive-rolls/types";
import { getSpell } from "../catalog";
import { isSpellBlockedBySilence } from "../p2-rules";
import {concentrationBonus} from "../../combat/feats";
import {rollD20,type Rng} from "../../dice";
import {planEnlargePersonGeometry,prepareEnlargePerson} from "./contract";
import {applyVerifiedEnlargePersonPlan} from "./lifecycle";

export interface ArcaneEnlargeSelfHostIntent{
  actionId:string;actorId:string;ownerUserId:string;sessionId:string;expectedRevision:number;
  sourceBuild:CharacterBuild;preparedEntryId?:string;slotCircle?:1;
  selfConsent:true;
}
export interface ArcaneEnlargeSelfHostContext{sessionId:string;currentRevision:number;nextRevision:number;nowMs:number;sourceRunId?:string}
export interface ArcaneEnlargeSelfPending{
  actionId:string;ownerUserId:string;listId:"wizard"|"sorcerer"|"cleric";entryId?:string;slotRemainingAfter?:number;
  damageSeq:number;pendingRollId?:string;sourceRunId?:string;
}
type Log=(ev:CombatEvent)=>void;
const SPELL="enlarge-person";
function deny(message:string):never{throw new Error(message);}
function pouch(build:CharacterBuild):boolean{
  return Boolean(build.feats.includes("eschew-materials")||
    (build.inventoryInstances
      ?build.inventoryInstances.some(i=>i.itemId==="spell-component-pouch"&&i.quantity>0)
      :build.bag?.includes("spell-component-pouch")));
}
export function verifyArcaneEnlargeSelfSource(state:CombatState,intent:ArcaneEnlargeSelfHostIntent,ctx:ArcaneEnlargeSelfHostContext){
  const actor=state.combatants.find(c=>c.id===intent.actorId);
  if(!actor||state.status!=="active"||state.endPolicy!=="manual-gm"||
    !state.interactiveRolls?.enabled||state.interactiveRolls.phase!=="combat"||
    state.initiative[state.turnIndex]?.id!==actor.id||hasBlockingPendingRolls(state)||hasPendingCombatResolution(state))deny("Mesa/turno indisponível.");
  if(!intent.actionId||intent.sessionId!==ctx.sessionId||state.interactiveRolls.sessionId!==ctx.sessionId||
      intent.expectedRevision!==ctx.currentRevision||ctx.nextRevision!==ctx.currentRevision+1||
      state.enlargeSelfStartedIds?.includes(intent.actionId))deny("Recibo ou revisão de conjuração inválidos.");
  const build=intent.sourceBuild;
  if(!intent.selfConsent||!actor.ownerId||actor.ownerId!==intent.ownerUserId||build.id!==actor.id||build.ownerId!==actor.ownerId||
    resolveRollControllerForCombatant(actor,state.interactiveRolls)!=="player")deny("Apenas o próprio jogador pode consentir neste piloto.");
  if(!canAct(actor)||actor.hp<=0||actor.pendingSpellCast||actor.activeTransformation||actor.sizeGrowthRepairRequired||
    hasCondition(actor,"grappled")||hasCondition(actor,"pinned")||actor.restraint||
    isCombatantAirborne(state.map,actor)||hasAntimagicSuppressionAt(state,actor))deny("Conjuração indisponível no estado atual.");
  // Strength domain is the only divine source for this spell in 3.5.
  // Multiclass/prestige progression is canonical; do not require base classId.
  if(intent.preparedEntryId==="prep:cleric:1:dom:enlarge-person"){
    if(intent.slotCircle!==undefined||!pouch(build))deny("Componente material ou origem de domínio sem prova.");
    const progs=actor.casterProgressions?.filter(p=>p.listId==="cleric"&&p.caster==="divine"&&p.casting==="prepared")??[];
    if(progs.length!==1)deny("Progressão divina ambígua.");
    const prog=progs[0]!;
    const entry=actor.preparedEntries?.find(e=>e.entryId===intent.preparedEntryId);
    const req={casterId:actor.id,targetId:actor.id,preparedEntryId:intent.preparedEntryId,sourceBuild:build,targetWillingVerifiedByHost:true};
    const contract=prepareEnlargePerson(state,req);
    if(!contract.ok||!entry||entry.spent)deny("Domínio Força C1 indisponível.");
    return {actor,prog,cl:contract.value.casterLevel,entry,slot:undefined,listId:"cleric"} as const;
  }
  if(build.classId!=="wizard"&&build.classId!=="sorcerer")deny("Piloto restrito a Mago, Feiticeiro ou domínio Força C1.");
  const listId=build.classId;
  if(build.classes?.some(c=>c.classId!==listId))deny("Piloto de classe única.");
  const spellCasting=listId==="wizard"?"prepared":"spontaneous";
  // Restrict to one progression; don't conflate slots of multiclass sorcerers.
  const prog=actor.casterProgressions?.find(p=>p.listId===listId&&p.caster==="arcane"&&p.casting===spellCasting);
  if(!prog||actor.casterProgressions?.length!==1||prog.maxUnlockedCircle<1||
      (effectiveAbilityScoreFast(actor,prog.spellAbility)??0)<11||!pouch(build))deny("Fonte arcana ou componente material sem prova.");
  if(actor.spellcasting!==spellCasting)deny("Tipo de conjuração ambíguo.");
  const cl=Math.max(1,prog.casterLevel-activeNegativeLevels(actor));
  if(listId==="wizard"){
    const grimoire=build.grimoire;
    if(!grimoire?.spellbook?.some(id=>canonicalizeSpellId(id)===SPELL)||!intent.preparedEntryId||intent.slotCircle!==undefined)deny("Exige magia inscrita e preparo exato de Mago C1.");
    const raw=grimoire.preparedSpells??{};
    if(raw["wizard:1"]&&raw["1"])deny("Preparo ambíguo.");
    const prep=raw["wizard:1"]??raw["1"]??[];
    const entry=actor.preparedEntries?.find(e=>e.entryId===intent.preparedEntryId);
    const i=prep.findIndex((id,i)=>canonicalizeSpellId(id)===SPELL&&entry?.entryId===`prep:wizard:1:${i}:enlarge-person`);
    const cap=applyAbilityBonusSlots(prog.baseSlotsPerDay,summarizeBuild(build).scores[prog.spellAbility])[1]??0;
    if(!entry||i<0||i>=cap||entry.spent||entry.spellId!==SPELL||entry.circle!==1||entry.progressionId!=="wizard"||
      entry.domainRestricted||entry.viaAnyspell||entry.preparedMetamagic)deny("Preparo exato indisponível.");
    const plan=planEnlargePersonGeometry(state,{casterId:actor.id,targetId:actor.id,preparedEntryId:entry.entryId,targetWillingVerifiedByHost:true},cl);
    if(!plan.ok)deny(`Alvo/volume indisponível (${plan.reason}).`);
    return {actor,prog,cl,entry,slot:undefined,listId} as const;
  }
  if(intent.slotCircle!==1||intent.preparedEntryId||!build.grimoire?.knownSpells?.some(id=>canonicalizeSpellId(id)===SPELL))deny("Exige magia conhecida e slot C1 explícito de Feiticeiro.");
  const slots=actor.spellSlots.filter(s=>s.level===1);
  if(slots.length!==1||slots[0]!.remaining<=0)deny("Slot C1 indisponível.");
  const plan=planEnlargePersonGeometry(state,{casterId:actor.id,targetId:actor.id,preparedEntryId:"sorcerer:C1",targetWillingVerifiedByHost:true},cl);
  if(!plan.ok)deny(`Alvo/volume indisponível (${plan.reason}).`);
  return {actor,prog,cl,slot:slots[0],entry:undefined,listId} as const;
}

export function arcaneEnlargeSelfInterrupted(state:CombatState,actor:Combatant):boolean{
  return !canAct(actor)||actor.hp<=0||hasAntimagicSuppressionAt(state,actor)||
    isSpellBlockedBySilence(state,actor,getSpell(SPELL));
}
export function enqueueNextEnlargeSelfConcentration(state:CombatState,actor:Combatant,nowMs:number,log:Log):void{
  const pending=actor.pendingSpellCast, cast=pending?.arcaneEnlargeSelf;
  if(!pending||!cast||cast.pendingRollId||!pending.pendingDamageChecks?.length)return;
  const ir=state.interactiveRolls;
  if(!ir?.enabled||actor.ownerId!==cast.ownerUserId||arcaneEnlargeSelfInterrupted(state,actor)||
     resolveRollControllerForCombatant(actor,ir)==="ai"){
    actor.pendingSpellCast=undefined;
    log({type:"concentration",actorId:actor.id,message:"Aumentar Pessoa interrompido; espaço permanece gasto."});
    return;
  }
  const dc=10+pending.pendingDamageChecks[0]!+1;
  const bonus=concentrationBonus(actor);
  const id=`roll:enlarge-self:${cast.actionId}:${cast.damageSeq}`;
  cast.pendingRollId=id;
  enqueuePendingRoll(ir,{id,kind:"concentration",subkind:"enlarge-self-damage",actor,dieSides:20,bonus,
    modifiers:[{label:"Concentração",value:bonus}],dc,
    title:"Concentração — manter Aumentar Pessoa!",narrative:"Você sofreu dano durante a conjuração. Role Concentração para mantê-la.",
    nowMs,visibility:"owner-and-gm",blocksTurnProgression:true,
    continuation:{kind:"enlarge-self-concentration",castId:cast.actionId}});
}
export function resolveEnlargeSelfConcentration(state:CombatState,req:PendingRollRequest,rng:Rng,log:Log):CanonicalRollResult{
  const actor=state.combatants.find(c=>c.id===req.actorId),pending=actor?.pendingSpellCast,cast=pending?.arcaneEnlargeSelf;
  if(req.continuation.kind!=="enlarge-self-concentration"||!actor||!pending||!cast||cast.actionId!==req.continuation.castId||
    cast.pendingRollId!==req.id||actor.ownerId!==cast.ownerUserId||req.authorizedOwnerUserId!==cast.ownerUserId||!pending.pendingDamageChecks?.length||req.dc!==10+pending.pendingDamageChecks[0]!+1)deny("Pedido de concentração obsoleto.");
  const natural=rollD20(rng),total=natural+req.bonus,dc=req.dc!,passed=total>=dc;
  const summaryPt=passed?`Concentração mantida (${total} vs CD ${dc}).`:`Concentração falhou (${total} vs CD ${dc}); magia perdida.`;
  if(passed){
    pending.pendingDamageChecks.shift();delete cast.pendingRollId;cast.damageSeq++;
  }else actor.pendingSpellCast=undefined;
  log({type:"concentration",actorId:actor.id,dice:[{sides:20,value:natural}],bonus:req.bonus,dc,total,message:summaryPt});
  return {naturalRolls:[natural],natural,bonus:req.bonus,total,dc,passed,summaryPt};
}

export function completeArcaneEnlargeSelf(state:CombatState,actor:Combatant,pending:PendingSpellCast,log:Log):void{
  const cast=pending.arcaneEnlargeSelf;
  if(!cast)return;
  const prog=actor.casterProgressions?.find(p=>p.listId===cast.listId);
  const cl=prog?Math.max(1,prog.casterLevel-activeNegativeLevels(actor)):0;
  const paid=cast.listId!=="sorcerer"?actor.preparedEntries?.some(e=>e.entryId===cast.entryId&&e.spent&&e.spellId===SPELL&&e.circle===1&&e.progressionId===cast.listId&&Boolean(e.domainRestricted)===(cast.listId==="cleric")):
    actor.spellSlots.some(s=>s.level===1&&typeof cast.slotRemainingAfter==="number"&&s.remaining<=cast.slotRemainingAfter);
  const current=state.initiative[state.turnIndex]?.id===actor.id;
  if(!paid||!current||state.status!=="active"||state.round!==pending.startedRound+1||pending.roundsCompleted!==1||pending.roundsTotal!==1||
      !canAct(actor)||actor.hp<=0||actor.ownerId!==cast.ownerUserId||cl!==pending.casterLevel||
      pending.pendingDamageChecks?.length||cast.pendingRollId||hasAntimagicSuppressionAt(state,actor)||isSpellBlockedBySilence(state,actor,getSpell(SPELL))){
    log({type:"concentration",actorId:actor.id,message:"Aumentar Pessoa não pôde concluir; espaço permanece gasto."});return;
  }
  const result=planEnlargePersonGeometry(state,{casterId:actor.id,targetId:actor.id,preparedEntryId:cast.entryId??"sorcerer:C1",targetWillingVerifiedByHost:true},cl);
  if(!result.ok||!canOccupySpace3D(state,{id:actor.id,size:actor.size},actor.position,combatantElevationFeet(state.map,actor)).ok){
    log({type:"info",actorId:actor.id,message:"Aumentar Pessoa não pôde concluir neste volume; espaço permanece gasto."});return;
  }
  // Own spell/voluntary save: no RM check against own spell; Fortitude explicitly waived.
  const applied=applyVerifiedEnlargePersonPlan(state,result.value,`arcane-self:${cast.actionId}`,cl,pending.startedRound,log);
  if(!applied.ok)log({type:"info",actorId:actor.id,message:"Aumentar Pessoa não pôde concluir; espaço permanece gasto."});
  else if(cast.listId==="cleric"&&cast.sourceRunId&&cast.entryId==="prep:cleric:1:dom:enlarge-person"){
    const effect=actor.activeEffects?.find(e=>e.id===applied.effect.id);
    if(effect)effect.enlargeSelfCarryReceipt={sourceRunId:cast.sourceRunId,castId:cast.actionId,entryId:cast.entryId};
  }
}
