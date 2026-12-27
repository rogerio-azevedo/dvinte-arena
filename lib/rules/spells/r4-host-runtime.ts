/** R4 narrow GM-host pilot. The standard spell registry remains reference.
 * Only a sealed preflight admitted by the canonical engine/GM transaction
 * may start this private sequential P3 ledger. */
import type {CombatState,Combatant,CombatEvent,ActiveEffect,Condition} from "../types";
import type {CanonicalRollResult,PendingRollRequest} from "../interactive-rolls/types";
import {enqueuePendingRoll,archiveResolvedRoll} from "../interactive-rolls/core";
import {rollDie,rollDice,type Rng} from "../dice";
import {applyActiveEffect} from "../conditions";
import {makeCasterAnchoredConditionEffect} from "../condition-clock";
import {computeDeterministicFingerprint,type DivineWordProposal,type DivineWordResolutionInput,type DurationSpec} from "./r4-divine-words";
import {prepareR4ResolvedEffectProposals,type R4HostIntent,type R4Preflight} from "./r4-host-preflight";
export interface R4RuntimeHostContext {sessionId:string;runId:string;currentRevision:number;nextRevision:number}
type Rolls={srRolls:Record<string,{naturalD20:number}>;variableRolls:Record<string,{total:number;diceBreakdown:number[]}>};
export interface R4RuntimeLedger {
 version:"r4-runtime-v1";ledgerFingerprint:string;intent:R4HostIntent;runId:string;expectedRevision:number;stateFingerprint:string;proposal:DivineWordProposal;
 verbalGate:R4Preflight["verbalGate"];verbalD100?:number;rolls:Rolls;pendingPhaseId?:string;pendingRequestId?:string;
}
export interface R4RuntimeReceipt {actionId:string;spellId:string;status:"settled"|"verbal-failed"|"interrupted";slotSpent:true;revision:number;verbalD100?:number;rolls:DivineWordResolutionInput}
type Log=(state:CombatState,event:CombatEvent)=>void;
function stateDigest(s:CombatState){return computeDeterministicFingerprint({combatants:s.combatants,map:s.map,initiative:s.initiative,round:s.round,turnIndex:s.turnIndex,status:s.status,holds:s.holds,zones:s.zones,rulesVersion:s.rulesVersion});}
function validContext(l:R4RuntimeLedger,ctx:R4RuntimeHostContext|undefined,allowNext=false){
 return l.version==="r4-runtime-v1"&&!!ctx&&ctx.sessionId===l.intent.sessionId&&ctx.runId===l.runId&&ctx.nextRevision===ctx.currentRevision+1&&
  (l.expectedRevision===ctx.currentRevision||allowNext&&l.expectedRevision===ctx.nextRevision);
}
function validState(s:CombatState,l:R4RuntimeLedger){return s.status==="active"&&stateDigest(s)===l.stateFingerprint;}
function sealLedger(l:R4RuntimeLedger){const {ledgerFingerprint,...body}=l;void ledgerFingerprint;l.ledgerFingerprint=computeDeterministicFingerprint(body);}
function proposalValid(l:R4RuntimeLedger){
 const {replayFingerprint,...body}=l.proposal;
 const {ledgerFingerprint,...ledgerBody}=l;
 return replayFingerprint===computeDeterministicFingerprint(body)&&l.proposal.proposalId===l.intent.actionId&&
 ledgerFingerprint===computeDeterministicFingerprint(ledgerBody);
}
/** Prove the condition duration shape at both exact endpoints before any dice. */
export function canAnchorR4Duration(state:CombatState,casterId:string,target:Readonly<Combatant>,conditions:readonly Condition[],duration:Readonly<DurationSpec>):boolean{
 const values=duration.kind==="fixed"?[duration.fixedValue]:[duration.minValue,duration.maxValue];
 if(!["rounds","minutes"].includes(duration.unit)||conditions.length!==1)return false;
 return values.every(value=>{
  if(!Number.isSafeInteger(value)||value!<=0)return false;
  const rounds=value!*(duration.unit==="minutes"?10:1);
  const effect:ActiveEffect={id:"r4-preflight",effectSpecId:"spell:r4-preflight",sourceActorId:casterId,appliedRound:state.round,conditions:[...conditions],durationKind:"rounds",durationRounds:rounds,remainingRounds:rounds,durationSeconds:rounds*6,remainingSeconds:rounds*6,dispellable:false};
  return !!makeCasterAnchoredConditionEffect(state,target.id,effect,"r4-preflight");
 });
}
function finish(s:CombatState,l:R4RuntimeLedger,status:R4RuntimeReceipt["status"],revision:number,log:Log){
 const ir=s.interactiveRolls!;
 delete ir.pendingR4Cast;
 if(!ir.settledR4Casts?.some(r=>r.actionId===l.intent.actionId))
  ir.settledR4Casts=[...(ir.settledR4Casts??[]).slice(-63),{actionId:l.intent.actionId,spellId:l.intent.spellId,status,slotSpent:true,revision,verbalD100:l.verbalD100,rolls:structuredClone(l.rolls)}];
 if(status!=="settled")log(s,{type:"cast",actorId:l.intent.actorId,tag:"r4-host-pilot",message:status==="verbal-failed"?"A conjuração falhou pelo componente verbal.":"A conjuração foi interrompida."});
}
export function cancelR4Runtime(s:CombatState,ctx:R4RuntimeHostContext|undefined,nowMs:number,log:Log):boolean{
 const ir=s.interactiveRolls,l=ir?.pendingR4Cast;if(!ir||!l)return false;
 for(const req of ir.pending.filter(r=>r.continuation.kind==="r4-host-phase"&&r.continuation.actionId===l.intent.actionId)){
  archiveResolvedRoll(ir,{...req,status:"cancelled",cancelReason:"r4-interrupted",resolvedAtMs:nowMs,version:req.version+1});
 }
 finish(s,l,"interrupted",ctx?.nextRevision??l.expectedRevision,log);return true;
}
/** Called by the canonical reconciler and phase resolution. No orphan phase
 * survives invalid state, missing request, changed ownership or stale host rev. */
export function reconcileR4Runtime(s:CombatState,ctx:R4RuntimeHostContext|undefined,nowMs:number,log:Log):number{
 const ir=s.interactiveRolls,l=ir?.pendingR4Cast;if(!ir||!l)return 0;
 if(!validContext(l,ctx,true)||!validState(s,l)||!proposalValid(l)||
    !ir.pending.some(r=>r.id===l.pendingRequestId&&r.continuation.kind==="r4-host-phase"&&r.continuation.actionId===l.intent.actionId&&r.continuation.phaseId===l.pendingPhaseId))
   return cancelR4Runtime(s,ctx,nowMs,log)?1:0;
 return 0;
}
function queue(s:CombatState,l:R4RuntimeLedger,ctx:R4RuntimeHostContext,phaseId:string,nowMs:number,sr?:DivineWordProposal["phasePlan"]["phase1SpellResistance"][number]){
 const actor=s.combatants.find(c=>c.id===l.intent.actorId)!;
 const target=sr?s.combatants.find(c=>c.id===sr.targetActorId):undefined;
 const req=enqueuePendingRoll(s.interactiveRolls!,{kind:sr?"spell-resistance":"concentration",subkind:sr?"r4-spell-resistance":"r4-verbal",
   groupId:l.intent.actionId,actor,authorizedController:"player",dieSides:sr?20:100,bonus:sr?.totalBonus??0,
   modifiers:sr?[{label:"nível de conjurador",value:sr.effectiveCasterLevel},{label:"penetração",value:sr.srPenetrationBonus}]:[],
   ...(sr?{dc:sr.targetSr,dcVisibility:"gm-only" as const,sourceActorId:target?.id,sourceActorName:target?.name}:{chancePercent:20}),
   title:sr?"Resistência à Magia":"Componente verbal",narrative:sr?"Role para resolver a Resistência à Magia.":"Role a chance de falha verbal de 20%.",
   nowMs,visibility:"owner-and-gm",blocksTurnProgression:true,continuation:{kind:"r4-host-phase",actionId:l.intent.actionId,phaseId}});
 l.pendingPhaseId=phaseId;l.pendingRequestId=req.id;l.expectedRevision=ctx.nextRevision;sealLedger(l);
}
function resolveOrQueue(s:CombatState,l:R4RuntimeLedger,ctx:R4RuntimeHostContext,rng:Rng,nowMs:number,log:Log){
 if(l.verbalGate!=="none"&&l.verbalD100===undefined){queue(s,l,ctx,"verbal",nowMs);return;}
 if(l.verbalD100!==undefined&&l.verbalD100<=20){finish(s,l,"verbal-failed",ctx.nextRevision,log);return;}
 const next=l.proposal.phasePlan.phase1SpellResistance.find(r=>!l.rolls.srRolls[r.rollId]);
 if(next){queue(s,l,ctx,next.rollId,nowMs,next);return;}
 // No conditional dice before all SR phases finish. Roll only surviving targets.
 for(const item of l.proposal.phasePlan.phase3VariableRolls){
  if(item.contingentOnSrRollId){
   const sr=l.proposal.phasePlan.phase1SpellResistance.find(r=>r.rollId===item.contingentOnSrRollId);
   const rolled=l.rolls.srRolls[item.contingentOnSrRollId];
   if(!sr||!rolled||rolled.naturalD20+sr.totalBonus<sr.targetSr)continue;
  }
  const dice=rollDice(rng,item.dice);
  l.rolls.variableRolls[item.rollId]={total:dice.total,diceBreakdown:dice.rolls};
 }
 const proposed=prepareR4ResolvedEffectProposals(l.intent,l.proposal,s.round,l.rolls);
 // Current request has been archived; release mandatory ledger before preparing
 // all effects, never apply one until every clock can be created.
 delete s.interactiveRolls!.pendingR4Cast;
 if(proposed.kind!=="prepared-settlement"){finish(s,l,"interrupted",ctx.nextRevision,log);return;}
 const anchored=proposed.effects.map(p=>({target:s.combatants.find(c=>c.id===p.targetActorId),effect:makeCasterAnchoredConditionEffect(s,p.targetActorId,p.effect,l.intent.actionId)}));
 if(anchored.some(e=>!e.target||!e.effect)){finish(s,l,"interrupted",ctx.nextRevision,log);return;}
 for(const item of l.proposal.phasePlan.phase3VariableRolls){
  const rolled=l.rolls.variableRolls[item.rollId];if(!rolled)continue;
  const sides=Number(item.dice.split("d")[1]);
  log(s,{type:"buff",actorId:l.intent.actorId,targetId:item.targetActorId,tag:"r4-host-pilot-duration",dice:rolled.diceBreakdown.map(value=>({sides,value})),total:rolled.total,message:"Duração da condição resolvida."});
 }
 for(const e of anchored){
  applyActiveEffect(e.target!,e.effect!);
  log(s,{type:"condition",actorId:l.intent.actorId,targetId:e.target!.id,tag:"r4-host-pilot",message:`${e.target!.name}: ${e.effect!.conditions.join(", ")} (${e.effect!.remainingRounds} rodada(s)).`});
 }
 finish(s,l,"settled",ctx.nextRevision,log);
}
/** Called only after exact prepared entry and standard action debit by engine. */
export function startR4RuntimeAfterDebit(s:CombatState,p:R4Preflight,ctx:R4RuntimeHostContext,rng:Rng,nowMs:number,log:Log){
 const ir=s.interactiveRolls!;
 const l:R4RuntimeLedger={version:"r4-runtime-v1",ledgerFingerprint:"",intent:structuredClone(p.intent),runId:ctx.runId,expectedRevision:ctx.currentRevision,stateFingerprint:stateDigest(s),
  proposal:structuredClone(p.proposal),verbalGate:p.verbalGate,rolls:{srRolls:{},variableRolls:{}}};
 sealLedger(l);ir.pendingR4Cast=l;
 log(s,{type:"cast",actorId:p.intent.actorId,tag:"r4-host-pilot",message:`${p.proposal.spellSpec.namePtPhb}: conjuração iniciada.`});
 resolveOrQueue(s,l,ctx,rng,nowMs,log);
}
/** Actual canonical d100/d20 roll, called only from P3's authoritative path. */
export function resolveR4RuntimePhase(s:CombatState,req:PendingRollRequest,ctx:R4RuntimeHostContext|undefined,rng:Rng,log:Log):CanonicalRollResult{
 const l=s.interactiveRolls?.pendingR4Cast;
 if(!l||!validContext(l,ctx)||!validState(s,l)||!proposalValid(l)||req.id!==l.pendingRequestId||req.continuation.kind!=="r4-host-phase"||req.continuation.actionId!==l.intent.actionId||req.continuation.phaseId!==l.pendingPhaseId)
  throw Error("Conjuração indisponível para resolução.");
 if(req.actorId!==l.intent.actorId||req.groupId!==l.intent.actionId||req.authorizedController!=="player")throw Error("Fase de conjuração indisponível.");
 if(req.continuation.phaseId==="verbal"){
  if(req.dieSides!==100||req.bonus!==0||l.verbalD100!==undefined)throw Error("Fase verbal indisponível.");
  const natural=rollDie(rng,100);l.verbalD100=natural;sealLedger(l);
  return {naturalRolls:[natural],natural,bonus:0,total:natural,passed:natural>20,summaryPt:natural>20?"Componente verbal mantido.":"Falha verbal."};
 }
 const phaseId=req.continuation.phaseId;
 const sr=l.proposal.phasePlan.phase1SpellResistance.find(r=>r.rollId===phaseId);
 if(!sr||req.dieSides!==20||req.bonus!==sr.totalBonus||req.dc!==sr.targetSr||l.rolls.srRolls[sr.rollId])throw Error("Fase de conjuração indisponível.");
 const natural=rollDie(rng,20),total=natural+sr.totalBonus,passed=total>=sr.targetSr;
 l.rolls.srRolls[sr.rollId]={naturalD20:natural};sealLedger(l);
 log(s,{type:"spell-resistance",actorId:l.intent.actorId,tag:"r4-host-pilot",dice:[{sides:20,value:natural}],bonus:sr.totalBonus,total,message:passed?"Resistência à Magia superada.":"Magia resistida."});
 return {naturalRolls:[natural],natural,bonus:sr.totalBonus,total,passed,summaryPt:passed?"Resistência à Magia superada.":"Magia resistida."};
}
/** Only after archiving previous request; next phase or full atomic settlement. */
export function afterR4RuntimePhase(s:CombatState,ctx:R4RuntimeHostContext|undefined,rng:Rng,nowMs:number,log:Log){
 const l=s.interactiveRolls?.pendingR4Cast;
 if(!l)return;
 if(!ctx||!validContext(l,ctx)||!validState(s,l)||!proposalValid(l)){cancelR4Runtime(s,ctx,nowMs,log);return;}
 resolveOrQueue(s,l,ctx,rng,nowMs,log);
}
