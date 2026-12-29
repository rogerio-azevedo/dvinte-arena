import type {CharacterBuild,CombatAction,CombatState} from "../rules/types";
import {certifyHellfireWandPractice} from "./hellfire-wand-practice";
import {executeDetachedHellfireWandEnlarge,stowDetachedHellfireWandPractice} from "../rules/combat/engine";
import type {SpellTriggerHostWitness} from "../rules/spells/spell-trigger-authorization";
import type {LocalRoundStorage} from "./local-round-items";
export const LOCAL_HELLFIRE_WAND_JOURNAL="dvinte.localArena.hellfireWand.v1";
type Receipt=ReturnType<typeof executeDetachedHellfireWandEnlarge>["receipt"];
interface CertifiedWand{witness:SpellTriggerHostWitness;initialCharges:number}
export interface LocalHellfireWandPracticeHost{version:"local-hellfire-wand-v1";runId:string;seed:number;actorId:string;ownerId:string;wands:CertifiedWand[];initialRemaining:number;receipts:Receipt[];heldInstanceId?:string;nextOperation:number}
const actorFor=(s:CombatState,h:LocalHellfireWandPracticeHost)=>s.combatants.find(c=>c.id===h.actorId&&c.ownerId===h.ownerId);
const isNat=(n:number)=>Number.isSafeInteger(n)&&n>=0;
function valid(s:CombatState,h:LocalHellfireWandPracticeHost){
 const a=actorFor(s,h);
 if(!a||s.weaponThrowingPractice!==true||s.endPolicy==="manual-gm"||s.seed!==h.seed||h.version!=="local-hellfire-wand-v1"||!h.runId||s.localDancingPractice||s.combatants.filter(c=>c.team==="party").length!==1||!isNat(h.initialRemaining)||!isNat(h.nextOperation)||!Array.isArray(h.wands)||!h.wands.length||!Array.isArray(h.receipts)||new Set(h.wands.map(w=>w.witness.heldInstanceId)).size!==h.wands.length||new Set(h.receipts.map(r=>r.operationId)).size!==h.receipts.length||h.initialRemaining-h.receipts.length!==a.hellfireInfusionRemaining)return false;
 if(h.receipts.some(r=>r.actorId!==h.actorId||!r.held||r.chargesSpent!==1||r.dailySpent!==1||!h.wands.some(w=>w.witness.heldInstanceId===r.instanceId)||!r.operationId.startsWith(h.runId+":")))return false;
 if(h.heldInstanceId&&h.receipts.at(-1)?.instanceId!==h.heldInstanceId)return false;
 return h.wands.every(w=>{const id=w.witness.heldInstanceId,items=(a.consumableInstances??[]).filter(i=>i.instanceId===id);return w.witness.runId===h.runId&&w.witness.actorId===h.actorId&&w.witness.ownerId===h.ownerId&&isNat(w.initialCharges)&&items.length===1&&items[0]!.itemId===w.witness.verifiedCatalogItemId&&items[0]!.spellId===w.witness.verifiedSpellId&&items[0]!.casterLevel===w.witness.verifiedCasterLevel&&items[0]!.charges===w.initialCharges-h.receipts.filter(r=>r.instanceId===id).length;});
}
// Include the actual entire combat snapshot, not merely the receipt, to fail
// closed after stale or divergent reload. This pilot cap is one PC and a small
// map; storage quota failure abandons rather than grants a new item.
const stamp=(s:CombatState)=>JSON.stringify(s);
function write(s:CombatState,storage:LocalRoundStorage){const value=stamp(s);storage.setItem(LOCAL_HELLFIRE_WAND_JOURNAL,value);if(storage.getItem(LOCAL_HELLFIRE_WAND_JOURNAL)!==value)throw Error("Journal de Infusão indisponível.");}
export function startLocalHellfireWandPractice(state:CombatState,builds:readonly CharacterBuild[],storage:LocalRoundStorage,runId:string,optIn:boolean):CombatState{
 if(!optIn||!runId||state.weaponThrowingPractice!==true||state.endPolicy==="manual-gm"||state.localDancingPractice||state.localHellfireWandPractice||builds.length!==1)return state;
 const build=builds[0]!,a=state.combatants.find(c=>c.id===build.id&&c.ownerId===build.ownerId),remaining=a?.hellfireInfusionRemaining??0;
 if(!a||!a.ownerId||remaining<=0||state.combatants.filter(c=>c.team==="party").length!==1)return state;
 const wands=(a.consumableInstances??[]).flatMap(item=>{if(!item.instanceId)return [];const witness=certifyHellfireWandPractice(build,state,{runId,actorId:a.id,ownerId:a.ownerId!,instanceId:item.instanceId,itemId:item.itemId},0);return witness&&witness.umdRanks>=1&&witness.warlockClassLevel>=4&&witness.umdModifier>=10?[{witness,initialCharges:item.charges}]:[];});
 if(!wands.length)return state;
 const host:LocalHellfireWandPracticeHost={version:"local-hellfire-wand-v1",runId,seed:state.seed,actorId:a.id,ownerId:a.ownerId,wands,initialRemaining:remaining,receipts:[],nextOperation:0};const next={...state,localHellfireWandPractice:host};
 if(!valid(next,host))return state;write(next,storage);return next;
}
export function restoreLocalHellfireWandPractice(state:CombatState,storage:LocalRoundStorage,isolated:boolean){const h=state.localHellfireWandPractice;if(!h)return state;if(!isolated||!valid(state,h)||storage.getItem(LOCAL_HELLFIRE_WAND_JOURNAL)!==stamp(state))throw Error("Treino de Infusão inválido ou desatualizado. Inicie novo treino.");return state;}
export function localHellfireAcceptsOrdinaryAction(s:CombatState,a:CombatAction){const h=s.localHellfireWandPractice;if(!h||a.actorId!==h.actorId)return true;if(a.type==="use-item"&&h.wands.some(w=>w.witness.heldInstanceId===a.consumableInstanceId||w.witness.verifiedCatalogItemId===a.itemId))return false;return !h.heldInstanceId||["move","five-foot-step","withdraw","total-defense","end-turn","decline-aoo","resolve-roll","resolve-rolls-batch"].includes(a.type);}
const op=(h:LocalHellfireWandPracticeHost)=>h.runId+":"+h.nextOperation;
function execute(s:CombatState,h:LocalHellfireWandPracticeHost,w:CertifiedWand,targetId:string){const a=actorFor(s,h)!;return executeDetachedHellfireWandEnlarge(s,{authorizedHost:true,request:{runId:h.runId,actorId:h.actorId,ownerId:h.ownerId,instanceId:w.witness.heldInstanceId,itemId:w.witness.verifiedCatalogItemId},witness:w.witness,operationId:op(h),targetId,expectedRound:s.round,expectedTurnIndex:s.turnIndex,expectedRngState:s.rngState,expectedCharges:a.consumableInstances!.find(i=>i.instanceId===w.witness.heldInstanceId)!.charges,expectedRemaining:a.hellfireInfusionRemaining!,method:"umd-take10",metamagic:"enlarge"});}
export function getLocalHellfireWandActions(s:CombatState,actorId:string):CombatAction[]{const h=s.localHellfireWandPractice;if(!h||h.actorId!==actorId||!valid(s,h))return [];
 if(h.heldInstanceId){try{stowDetachedHellfireWandPractice(s,h.actorId,h.ownerId);return [{type:"hellfire-practice-stow",actorId,consumableInstanceId:h.heldInstanceId}];}catch{return [];}}
 const actions:CombatAction[]=[];for(const w of h.wands)for(const target of s.combatants.filter(c=>c.team==="monsters"&&!c.ownerId)){try{execute(s,h,w,target.id);actions.push({type:"hellfire-practice-enlarge",actorId,itemId:w.witness.verifiedCatalogItemId,consumableInstanceId:w.witness.heldInstanceId,targetId:target.id});}catch{/* fail closed */}}return actions;}
export function dispatchLocalHellfireWandPractice(s:CombatState,a:CombatAction):CombatState{const h=s.localHellfireWandPractice;if(!h||!getLocalHellfireWandActions(s,a.actorId).some(x=>x.type===a.type&&x.itemId===a.itemId&&x.consumableInstanceId===a.consumableInstanceId&&x.targetId===a.targetId))throw Error("Infusão indisponível neste treino.");
 const clean={...a,actionId:op(h)};let next:CombatState;
 if(a.type==="hellfire-practice-enlarge"){const w=h.wands.find(x=>x.witness.heldInstanceId===a.consumableInstanceId)!;const result=execute(s,h,w,a.targetId!);next={...result.combat,localHellfireWandPractice:{...h,heldInstanceId:result.receipt.instanceId,receipts:[...h.receipts,result.receipt],nextOperation:h.nextOperation+1}};}
 else if(a.type==="hellfire-practice-stow"){const stowed=stowDetachedHellfireWandPractice(s,h.actorId,h.ownerId);next={...stowed,localHellfireWandPractice:{...h,heldInstanceId:undefined,nextOperation:h.nextOperation+1}};}else throw Error("Infusão indisponível neste treino.");
 return {...next,actionLog:[...next.actionLog,clean]};}
export function commitLocalHellfireWandPractice(previous:CombatState,next:CombatState,storage:LocalRoundStorage){const p=previous.localHellfireWandPractice,h=next.localHellfireWandPractice;if(!p){if(h)throw Error("Host inesperado.");return next;}if(!h||p.runId!==h.runId||p.actorId!==h.actorId||p.ownerId!==h.ownerId||p.initialRemaining!==h.initialRemaining||JSON.stringify(p.wands)!==JSON.stringify(h.wands)||!valid(previous,p)||!valid(next,h)||h.nextOperation<p.nextOperation||JSON.stringify(h.receipts.slice(0,p.receipts.length))!==JSON.stringify(p.receipts))throw Error("Treino Infusão inválido.");const current=storage.getItem(LOCAL_HELLFIRE_WAND_JOURNAL);if(current===stamp(next))return next;if(current!==stamp(previous))throw Error("Treino atualizado. Inicie novo treino.");write(next,storage);return next;}
