/** Local isolated Dancing host, first encounter only. No public API, GM,
 * Arena online or Story ingress. Write-ahead journal rejects stale reload;
 * a training session may be abandoned, never mutate official characters. */
import {InventoryItemInstanceSchema,type InventoryItemInstance} from "../data/compendium/schema";
import type {CharacterBuild,CombatAction,CombatState,Combatant} from "../rules/types";
import {DANCING_ID,DancingLedgerSchema,dancingHandDoesNotHold,hasExactDancingSource,retrievedCooldownAllowsNewLaunch,type DancingLedger} from "../rules/equipment-property-runtime/dancing-contract";
import {beginDetachedDancingPractice,cancelDetachedDancingPractice,retrieveDetachedDancingPractice,runDetachedDancingPracticeRound,type DetachedDancingPractice} from "../rules/combat/engine";
import {hasBlockingPendingRolls} from "../rules/interactive-rolls/core";
import type {LocalRoundStorage} from "./local-round-items";
export const LOCAL_DANCING_JOURNAL="dvinte.localArena.dancing.v1";
export interface LocalDancingPracticeHost{
 version:"local-dancing-v1";runId:string;seed:number;actorId:string;ownerId:string;item:InventoryItemInstance;
 history:DancingLedger[];custody?:DetachedDancingPractice;nextOperation:number;
}
const auth=(h:LocalDancingPracticeHost)=>({scopeId:h.runId,runId:h.runId+":cycle:"+h.history.length,actorId:h.actorId,ownerId:h.ownerId,authorizedHost:true,isolatedPractice:true});
const actorFor=(state:CombatState,h:LocalDancingPracticeHost)=>state.combatants.find(c=>c.id===h.actorId&&c.ownerId===h.ownerId);
function physicalOwnerCount(actor:Combatant,h:LocalDancingPracticeHost){
 const matches=(a:Combatant["attacks"][number])=>a.equipmentPhysicalInstanceId===h.item.instanceId||a.id===h.item.itemId;
 return actor.attacks.filter(matches).length+(actor.spareWeapons??[]).filter(w=>matches(w.attack)).length+(actor.droppedWeapons??[]).filter(w=>matches(w.attack)).length;
}
function validate(state:CombatState,h:LocalDancingPracticeHost):boolean{
 if(state.weaponThrowingPractice!==true||state.endPolicy==="manual-gm"||h.version!=="local-dancing-v1"||!h.runId||state.seed!==h.seed||
  !Number.isSafeInteger(h.nextOperation)||h.nextOperation<0||!Array.isArray(h.history)||!InventoryItemInstanceSchema.safeParse(h.item).success||
  h.item.composition?.specialAbilityIds.length!==1||h.item.composition.specialAbilityIds[0]!==DANCING_ID||state.combatants.filter(c=>c.team==="party").length!==1)return false;
 const actor=actorFor(state,h);if(!actor)return false;
 const matchesHistory=(s:DancingLedger,i:number)=>DancingLedgerSchema.safeParse(s).success&&s.scopeId===h.runId&&s.runId===h.runId+":cycle:"+i&&
  s.actorId===h.actorId&&s.ownerId===h.ownerId&&s.instanceId===h.item.instanceId&&s.canonicalItemId===h.item.itemId;
 if(h.history.some((s,i)=>!matchesHistory(s,i)||s.phase==="dancing"||s.phase==="cancelled"))return false;
 if(!h.custody)return h.history.length===0&&hasExactDancingSource(actor,[h.item],h.item.instanceId)&&physicalOwnerCount(actor,h)===1;
 const {ledger,physicalAttack}=h.custody;
 if(!matchesHistory(ledger,h.history.length)||physicalAttack?.id!==ledger.weapon.attackId||physicalAttack.equipmentPhysicalInstanceId!==h.item.instanceId)return false;
 if(ledger.phase==="dancing")return physicalOwnerCount(actor,h)===0&&dancingHandDoesNotHold(actor,ledger);
 return physicalOwnerCount(actor,h)===1;
}
function stamp(state:CombatState):string{
 const h=state.localDancingPractice;
 return JSON.stringify({h,seed:state.seed,round:state.round,turn:state.turnIndex,status:state.status,rng:state.rngState,actions:state.actionLog.length,events:state.log.length,
  actors:state.combatants.map(c=>({id:c.id,hp:c.hp,position:c.position,weapon:c.weaponItemId,empty:c.weaponDancingEmptyHand,
    attacks:c.attacks,spares:c.spareWeapons,drops:c.droppedWeapons,usedStandard:c.usedStandard,usedMove:c.usedMove,usedFullRound:c.usedFullRound}))});
}
function write(storage:LocalRoundStorage,next:CombatState){
 const value=stamp(next);storage.setItem(LOCAL_DANCING_JOURNAL,value);
 if(storage.getItem(LOCAL_DANCING_JOURNAL)!==value)throw Error("Journal do treino de Dancing indisponível.");
}
export function startLocalDancingPractice(state:CombatState,builds:readonly CharacterBuild[],storage:LocalRoundStorage,runId:string,isolated:boolean):CombatState{
 if(!isolated||!runId||state.weaponThrowingPractice!==true||state.endPolicy==="manual-gm"||state.localDancingPractice||state.combatants.filter(c=>c.team==="party").length!==1)return state;
 const actor=state.combatants.find(c=>c.team==="party"&&c.kind==="pc"),build=builds.find(b=>b.id===actor?.id);
 if(!actor||!actor.ownerId||!build||build.ownerId!==actor.ownerId||actor.droppedWeapons?.length||builds.length!==1)return state;
 const items=build.inventoryInstances??[],bound=items.filter(i=>i.boundSlot==="weapon"),item=bound[0];
 if(bound.length!==1||!item||!hasExactDancingSource(actor,items,item.instanceId))return state;
 const host:LocalDancingPracticeHost={version:"local-dancing-v1",runId,seed:state.seed,actorId:actor.id,ownerId:actor.ownerId,item:structuredClone(item),history:[],nextOperation:0};
 const next={...state,localDancingPractice:host};
 try{if(!validate(next,host))return state;write(storage,next);return next;}catch{return state;}
}
export function restoreLocalDancingPractice(state:CombatState,storage:LocalRoundStorage,isolated:boolean):CombatState{
 const h=state.localDancingPractice;if(!h)return state;
 if(!isolated||!validate(state,h)||storage.getItem(LOCAL_DANCING_JOURNAL)!==stamp(state))throw Error("Snapshot do treino Dancing indisponível ou antigo. Inicie novo treino.");
 return state;
}
function attach(state:CombatState,h:LocalDancingPracticeHost,custody:DetachedDancingPractice):CombatState{
 const next={...state,localDancingPractice:{...h,custody,nextOperation:h.nextOperation+1}};
 if(!validate(next,next.localDancingPractice))throw Error("Posse de arma dançarina inconsistente.");
 return next;
}
function nextOp(h:LocalDancingPracticeHost,kind:string){return h.runId+":"+h.nextOperation+":"+kind;}
function launchable(state:CombatState,h:LocalDancingPracticeHost,actor:Combatant){
 if(!hasExactDancingSource(actor,[h.item],h.item.instanceId)||physicalOwnerCount(actor,h)!==1)return false;
 const prior=h.custody?.ledger;
 if(!prior)return true;
 if(prior.phase==="retrieved")return retrievedCooldownAllowsNewLaunch(prior,state.round);
 return prior.phase==="dropped"; // only after the real ground pickup restored exact item
}
function readyTurn(state:CombatState,h:LocalDancingPracticeHost){
 return state.status==="active"&&!state.pendingAoo&&!state.pendingHellfireShield&&!hasBlockingPendingRolls(state)&&state.initiative[state.turnIndex]?.id===h.actorId;
}
function newCycle(h:LocalDancingPracticeHost):LocalDancingPracticeHost{
 if(!h.custody)return h;
 return {...h,history:[...h.history,h.custody.ledger],custody:undefined};
}
function autoBoundary(state:CombatState,strict=false):CombatState{
 const h=state.localDancingPractice;
 if(!h?.custody||h.custody.ledger.phase!=="dancing")return state;
 if(!validate(state,h))throw Error("Posse de arma dançarina inconsistente.");
 const {ledger}=h.custody,expected=ledger.launchRound+ledger.roundsCompleted;
 // A skipped actor round or ended encounter is not allowed to leave an
 // extra wieldable copy. The pilot abandons unsupported lifecycle and drops.
 const skipped=state.round>expected;
 if(state.status!=="active"||skipped){
  const result=cancelDetachedDancingPractice(state,auth(h),h.custody,nextOp(h,"cancel"));
  return attach(result.combat,h,result.custody);
 }
 if(!readyTurn(state,h)||state.round!==expected)return state;
 try{
  const result=runDetachedDancingPracticeRound(state,auth(h),[h.item],h.custody,{opId:nextOp(h,"round")});
  const next=attach(result.combat,h,result.custody);
  return next.status!=="active"&&next.localDancingPractice?.custody?.ledger.phase==="dancing"?autoBoundary(next):next;
 }catch(err){
  if(strict)throw err;
  const result=cancelDetachedDancingPractice(state,auth(h),h.custody,nextOp(h,"cancel"));
  return attach(result.combat,h,result.custody);
 }
}
export function getLocalDancingPracticeActions(state:CombatState,actorId:string):CombatAction[]{
 const h=state.localDancingPractice;
 if(!h||h.actorId!==actorId||!validate(state,h)||!readyTurn(state,h))return [];
 const actor=actorFor(state,h)!;
 try{
  if(h.custody?.ledger.phase==="dancing"){
    retrieveDetachedDancingPractice(state,auth(h),[h.item],h.custody,nextOp(h,"retrieve-preview"));
    return [{type:"dancing-practice-retrieve",actorId,itemId:h.item.instanceId}];
  }
  if(!launchable(state,h,actor))return [];
  const cycle=newCycle(h);
  beginDetachedDancingPractice(state,auth(cycle),[h.item],{instanceId:h.item.instanceId,opId:nextOp(h,"launch-preview"),recordAbsentUnderLock:true});
  return [{type:"dancing-practice-launch",actorId,itemId:h.item.instanceId}];
 }catch{return [];}
}
/** Only the local caller may dispatch the two private commands. The ordinary
 * combat reducer and every server route have no ingress for either action. */
export function dispatchLocalDancingPractice(state:CombatState,action:CombatAction):CombatState{
 const h=state.localDancingPractice;
 if(!h||!getLocalDancingPracticeActions(state,action.actorId).some(a=>a.type===action.type&&a.itemId===action.itemId)||
  action.actionId&&state.actionLog.some(a=>a.actionId===action.actionId))throw Error("Ação de Dancing indisponível no treino.");
 const clean={type:action.type,actorId:action.actorId,itemId:action.itemId,actionId:nextOp(h,action.type)} satisfies CombatAction;
 let result:CombatState;
 if(action.type==="dancing-practice-launch"){
  const cycle=newCycle(h);
  const started=beginDetachedDancingPractice(state,auth(cycle),[h.item],{instanceId:h.item.instanceId,opId:clean.actionId,recordAbsentUnderLock:true});
  result=autoBoundary(attach(started.combat,cycle,started.custody),true);
 }else if(action.type==="dancing-practice-retrieve"&&h.custody){
  const restored=retrieveDetachedDancingPractice(state,auth(h),[h.item],h.custody,clean.actionId);
  result=attach(restored.combat,h,restored.custody);
 }else throw Error("Ação de Dancing indisponível.");
 return {...result,actionLog:[...result.actionLog,clean]};
}
/** Run after real applyPlayerAction/stepMonsterAction/expireArenaPendingRolls.
 * Journal first; retry of the exact already committed state no-ops. A stale
 * run/corrupted save is rejected instead of granting a fresh item. */
export function commitLocalDancingPractice(previous:CombatState,next:CombatState,storage:LocalRoundStorage):CombatState{
 const prior=previous.localDancingPractice;if(!prior){if(next.localDancingPractice)throw Error("Treino Dancing inválido.");return next;}
 const h=next.localDancingPractice;
 if(!h||h.runId!==prior.runId||h.actorId!==prior.actorId||JSON.stringify(h.item)!==JSON.stringify(prior.item)||!validate(previous,prior)||!validate(next,h)||
  h.nextOperation<prior.nextOperation||JSON.stringify(h.history.slice(0,prior.history.length))!==JSON.stringify(prior.history))throw Error("Treino Dancing inválido.");
 const old=stamp(previous),current=storage.getItem(LOCAL_DANCING_JOURNAL);
 // React dev StrictMode may replay a functional state updater, including
 // the exact same AI turn. Recompute the deterministic settled transition
 // before comparing, so replayed scheduler damage/custody is not rejected.
 const settled=autoBoundary(next);
 if(current===stamp(settled))return settled;
 if(current!==old)throw Error("Treino Dancing foi atualizado; inicie novo treino.");
 write(storage,settled);return settled;
}
