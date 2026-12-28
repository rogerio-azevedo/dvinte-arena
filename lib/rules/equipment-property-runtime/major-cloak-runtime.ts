/** Host-gated Major Cloak pilot. A host must supply its durable context/day
 * ledger; this adapter never creates a fresh daily budget from combat entry.
 * Uses authoritative wearer-turn intervals, never charges per attack/render.
 */
import type {CombatState,Combatant} from "../types";
import {getCombatantEquipmentProfile,getWildShapeEquipmentState} from "../wild-shape-equipment";
import {canAct} from "../conditions";
import {activateRoundItem,tickRoundItem,stopRoundItem,type RoundItemLedger,type RoundItemEvidence} from "./round-items";

export interface RoundItemCombatContext {
  contextId:string; dayId:string; encounterId:string;
  /** One shared ledger per physical instance (not per wearer or encounter). */
  ledgers:Record<string,RoundItemLedger>;
}
type ClockState=Pick<CombatState,"round"|"turnIndex"|"initiative"|"roundItemContext">;

function wornCloak(actor:Combatant):string|null {
  const entries=getCombatantEquipmentProfile(actor)?.items.filter(i=>i.slot==="shoulders"&&i.itemId==="cloak-of-displacement-major");
  if(entries?.length!==1||!entries[0]?.instanceId||entries[0].roundItemEvidence!=="cloak-of-displacement-major"||
      actor.meldedEquipment)return null;
  const mask=getWildShapeEquipmentState(actor);
  if(mask&&mask.items.find(i=>i.slot==="shoulders"&&i.instanceId===entries[0]!.instanceId)?.status!=="compatible")return null;
  return entries[0].instanceId;
}
function interval(state:ClockState,actor:Combatant):string|null {
  const context=state.roundItemContext;
  const ownerIndex=state.initiative.findIndex(i=>i.id===actor.id);
  if(!context?.encounterId||!context.contextId||!context.dayId||ownerIndex<0||!Number.isInteger(state.round)||state.round<1)return null;
  const round=state.round-(state.turnIndex<ownerIndex?1:0);
  if(round<1)return null;
  return JSON.stringify([context.encounterId,actor.id,round]);
}
function selected(state:ClockState,actor:Combatant):{ledger:RoundItemLedger;evidence:RoundItemEvidence}|null{
  const context=state.roundItemContext;
  const instanceId=wornCloak(actor);
  const roundId=interval(state,actor);
  if(!context||!instanceId||!roundId||!Object.prototype.hasOwnProperty.call(context.ledgers,instanceId))return null;
  const ledger=context.ledgers[instanceId]!;
  if(ledger.itemId!=="cloak-of-displacement-major"||ledger.instanceId!==instanceId||
    ledger.contextId!==context.contextId||ledger.dayId!==context.dayId||
    !Array.isArray(ledger.chargedRoundIds)||ledger.chargedRoundIds.length>15||
    new Set(ledger.chargedRoundIds).size!==ledger.chargedRoundIds.length)return null;
  const onOwnTurn=state.initiative[state.turnIndex]?.id===actor.id;
  return {ledger,evidence:{itemId:"cloak-of-displacement-major",instanceId,contextId:context.contextId,
    wearerId:actor.id,slot:"shoulders",activeEquipped:true,melded:false,equippedInstanceId:instanceId,
    dayId:context.dayId,roundId,onOwnTurn,canAct:canAct(actor),
    actionAvailable:actor.usedStandard||actor.usedFullRound?"unavailable":"standard"}};
}
export function majorCloakCommandOptions(state:ClockState,actor:Combatant):{instanceId:string;armed:boolean}[]{
  const s=selected(state,actor);if(!s||!s.evidence.onOwnTurn||!s.evidence.canAct||s.evidence.actionAvailable!=="standard")return [];
  if(s.ledger.active && s.ledger.activeWearerId===actor.id)return [{instanceId:s.ledger.instanceId,armed:false}];
  const result=activateRoundItem(s.ledger,s.evidence);
  return result.kind==="ready"?[{instanceId:s.ledger.instanceId,armed:true}]:[];
}
export function executeMajorCloakCommand(state:ClockState,actor:Combatant,instanceId:string,armed:boolean):
  {ok:true;remaining:number;active:boolean}|{ok:false}{
  const context=state.roundItemContext;
  if(!context||!majorCloakCommandOptions(state,actor).some(a=>a.instanceId===instanceId&&a.armed===armed))return {ok:false};
  const s=selected(state,actor)!;
  const result=armed?activateRoundItem(s.ledger,s.evidence):null;
  const ledger=armed?result?.kind==="ready"?result.ledger:null:stopRoundItem(s.ledger,"authorized-command");
  if(!ledger)return {ok:false};
  context.ledgers[instanceId]=ledger;
  return {ok:true,remaining:15-ledger.chargedRoundIds.length,active:ledger.active};
}
/** Called at each owner's initiative, even if they lose the actual turn. */
export function tickMajorCloakAtOwnerTurn(state:ClockState,actor:Combatant):void{
  const context=state.roundItemContext;if(!context||state.initiative[state.turnIndex]?.id!==actor.id)return;
  const s=selected(state,actor);
  for(const [key,ledger] of Object.entries(context.ledgers)){
    if(key!==ledger.instanceId)continue;
    if(ledger.itemId!=="cloak-of-displacement-major"||!ledger.active||ledger.activeWearerId!==actor.id)continue;
    if(!s||s.ledger.instanceId!==ledger.instanceId||actor.hp<=-10||actor.conditions.includes("dead")){
      const stopped=stopRoundItem(ledger,"unequipped");if(stopped)context.ledgers[ledger.instanceId]=stopped;
      continue;
    }
    const result=tickRoundItem(ledger,s.evidence);
    if(result.kind==="ready")context.ledgers[ledger.instanceId]=result.ledger;
  }
}
export function suspendMajorCloakIfIncompatible(state:ClockState,actor:Combatant):void{
  const context=state.roundItemContext;if(!context)return;
  const item=wornCloak(actor);
  for(const [key,ledger] of Object.entries(context.ledgers)){
    if(key!==ledger.instanceId)continue;
    if(ledger.itemId==="cloak-of-displacement-major"&&ledger.active&&ledger.activeWearerId===actor.id&&
      (ledger.instanceId!==item||actor.hp<=-10||actor.conditions.includes("dead"))){
      const stopped=stopRoundItem(ledger,"melded");if(stopped)context.ledgers[ledger.instanceId]=stopped;
    }
  }
}
export function hasActiveMajorCloak(state:ClockState,actor:Combatant):boolean{
  const s=selected(state,actor);
  return Boolean(s&&s.ledger.active===true&&s.ledger.activeWearerId===actor.id&&
    s.ledger.chargedRoundIds.includes(s.evidence.roundId)&&actor.hp>-10&&!actor.conditions.includes("dead"));
}

/** Project only a real owner's equipped receipts; never a delegated actor. */
export function projectMajorCloakContextForOwner(combat: CombatState, viewerId: string | null): RoundItemCombatContext | undefined {
  const context = combat.roundItemContext;
  if (!context || !viewerId) return;
  const owners = new Set((combat.combatants ?? []).filter(c => c.ownerId === viewerId)
    .flatMap(c => (getCombatantEquipmentProfile(c)?.items ?? [])
      .filter(i => i.slot === "shoulders" && i.roundItemEvidence === "cloak-of-displacement-major")
      .map(i => i.instanceId).filter(Boolean)));
  const ledgers = Object.fromEntries(Object.entries(context.ledgers).filter(([id]) => owners.has(id)));
  if (!Object.keys(ledgers).length) return;
  return { ...context, ledgers: structuredClone(ledgers) };
}

/** Owner-only display candidate; caller must never submit the projected
 * instance as a command unless its exact legal action is present. */
export function projectMajorCloakOwnerView(state:ClockState,actor:Combatant):
  {remaining:number|null;active:boolean;instanceId:string;available:boolean}|null {
  const profile=getCombatantEquipmentProfile(actor)?.items.filter(i=>i.slot==="shoulders"&&i.roundItemEvidence==="cloak-of-displacement-major");
  if(profile?.length!==1||!profile[0]?.instanceId)return null;
  const instanceId=profile[0].instanceId;
  const s=selected(state,actor);
  const ledger=state.roundItemContext?.ledgers[instanceId];
  const valid=ledger?.instanceId===instanceId&&Array.isArray(ledger.chargedRoundIds)&&ledger.chargedRoundIds.length<=15&&
    ledger.contextId===state.roundItemContext?.contextId&&ledger.dayId===state.roundItemContext?.dayId;
  return {instanceId,remaining:valid?15-ledger.chargedRoundIds.length:null,
    active:hasActiveMajorCloak(state,actor),available:Boolean(s)};
}
