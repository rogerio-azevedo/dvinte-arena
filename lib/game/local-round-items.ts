/** Journal strictly local to the current isolated training run. No character
 * writes. A separate synchronous ledger prevents asynchronous whole-snapshot
 * save failures from restoring spent cloak rounds on refresh.
 */
import type { CharacterBuild,CombatState } from "../rules/types";
import type { RoundItemCombatContext } from "../rules/equipment-property-runtime/major-cloak-runtime";
import { stopRoundItem,type RoundItemLedger } from "../rules/equipment-property-runtime/round-items";

export const LOCAL_ROUND_ITEM_JOURNAL="dvinte.localArena.roundItems.v1";
export type LocalRoundStorage=Pick<Storage,"getItem"|"setItem"|"removeItem">;
const stamp=(context:RoundItemCombatContext)=>JSON.stringify(context);
function read(storage:LocalRoundStorage):string|null{return storage.getItem(LOCAL_ROUND_ITEM_JOURNAL);}
function save(storage:LocalRoundStorage,context:RoundItemCombatContext):boolean{
  const text=stamp(context);storage.setItem(LOCAL_ROUND_ITEM_JOURNAL,text);
  return read(storage)===text;
}
/** Only an explicit new isolated training run receives an initial budget.
 * Duplicate physical instance IDs across copies fail closed; no newly equipped
 * item gets a fresh budget during a continuing run. */
export function createLocalRoundContext(builds:readonly CharacterBuild[],storage:LocalRoundStorage,
  contextId:string,encounterId:string):RoundItemCombatContext|undefined{
  if(!contextId||!encounterId)return undefined;
  const ids=builds.flatMap(build=>{
    if(build.gear?.shoulders!=="cloak-of-displacement-major")return [];
    const equipped=(build.inventoryInstances??[]).filter(i=>i.boundSlot==="shoulders"&&i.itemId==="cloak-of-displacement-major"&&i.quantity===1);
    return equipped.length===1&&equipped[0]?.instanceId?[equipped[0].instanceId]:[];
  });
  const unique=ids.filter(id=>ids.filter(other=>other===id).length===1);
  if(!unique.length)return undefined;
  const dayId="training-day-1";
  const ledgers=Object.fromEntries(unique.map(instanceId=>[instanceId,{itemId:"cloak-of-displacement-major",
    instanceId,contextId,dayId,chargedRoundIds:[],active:false,activeWearerId:null} satisfies RoundItemLedger]));
  const context:RoundItemCombatContext={contextId,dayId,encounterId,ledgers};
  try{return save(storage,context)?context:undefined;}catch{return undefined;}
}
/** Carry spent intervals, deactivate at encounter boundary (out-of-combat
 * time not modeled here), never refill on rematch or next stage. */
export function continueLocalRoundContext(previous:RoundItemCombatContext|undefined,storage:LocalRoundStorage,encounterId:string):
  RoundItemCombatContext|undefined{
  if(!previous||!encounterId||encounterId===previous.encounterId)return undefined;
  try{
    if(read(storage)!==stamp(previous))return undefined;
    const ledgers:Record<string,RoundItemLedger>={};
    for(const [id,l] of Object.entries(previous.ledgers)){
      const stopped=stopRoundItem(l,"authorized-command");if(!stopped||id!==stopped.instanceId)return undefined;
      ledgers[id]=stopped;
    }
    const next={...previous,encounterId,ledgers};
    return save(storage,next)?next:undefined;
  }catch{return undefined;}
}
function monotonic(previous:RoundItemCombatContext,next:RoundItemCombatContext):boolean{
  if(previous.contextId!==next.contextId||previous.dayId!==next.dayId||previous.encounterId!==next.encounterId)return false;
  const keys=Object.keys(previous.ledgers);
  if(keys.length!==Object.keys(next.ledgers).length)return false;
  return keys.every(id=>{
    const a=previous.ledgers[id],b=next.ledgers[id];
    return !!a&&!!b&&a.instanceId===b.instanceId&&a.itemId===b.itemId&&a.contextId===b.contextId&&a.dayId===b.dayId&&
      b.chargedRoundIds.length<=15&&new Set(b.chargedRoundIds).size===b.chargedRoundIds.length&&
      a.chargedRoundIds.every((r,i)=>b.chargedRoundIds[i]===r);
  });
}
export function stripLocalRoundContext(state:CombatState):CombatState{
  const next={...state};delete next.roundItemContext;return next;
}
/** Write ahead before accepting a client combat update. On journal failure
 * remove this capability; no resurrection/reset of an older ledger on reload.
 * A repeated identical write (React StrictMode/replay) is safe. */
export function commitLocalRoundContext(previous:CombatState,next:CombatState,storage:LocalRoundStorage):CombatState{
  if(!previous.roundItemContext||!next.roundItemContext)return next.roundItemContext?stripLocalRoundContext(previous):next;
  try{
    if(!monotonic(previous.roundItemContext,next.roundItemContext))return stripLocalRoundContext(previous);
    const current=read(storage);
    if(current===stamp(next.roundItemContext))return next;
    if(current!==stamp(previous.roundItemContext))return stripLocalRoundContext(previous);
    // Reject the entire proposed transition on failure; keeping its damage after
    // an unpaid cloak interval would grant a free effect despite stripping context.
    return save(storage,next.roundItemContext)?next:stripLocalRoundContext(previous);
  }catch{return stripLocalRoundContext(previous);}
}
/** Never trust a stale whole-combat snapshot if its journal advanced or disappeared. */
export function restoreLocalRoundContext(state:CombatState,storage:LocalRoundStorage,isolated:boolean):CombatState{
  if(!state.roundItemContext)return state;
  if(!isolated)return stripLocalRoundContext(state);
  try{return read(storage)===stamp(state.roundItemContext)?state:stripLocalRoundContext(state);}
  catch{return stripLocalRoundContext(state);}
}
