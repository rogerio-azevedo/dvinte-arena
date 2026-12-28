/** Lifecycle adapter for the host-only F3-A contract. No cast registry or
 * client proof ingestion. Call only after authoritative settlement of the
 * full-round spell, exact debit and RM/Fortitude/consent receipts. */
import type { ActiveEffect, CombatState, Combatant, CombatEvent, Position, Size } from "../../types";
import { applyActiveEffect } from "../../conditions";
import { combatantElevationFeet, footprintCells } from "../../terrain";
import { canOccupySpace3D, hasAntimagicSuppressionAt } from "../../flight";
import { findValidTransformationAnchor } from "../../transformation";
import { settleEnlargePerson, type EnlargePersonCheckpoint, type EnlargePersonRequest, type EnlargePersonPlan } from "./contract";

export const ENLARGE_PERSON_EFFECT="spell:enlarge-person";
type Log=(ev:Omit<CombatEvent,"seq">)=>void;
const key=(p:Position)=>`${p.x},${p.y}`;

/** All candidate cells remain in the CURRENT footprint, not casting location.
 * Check full 3D envelope, never choose a distant free square. */
export function currentFootprintShrinkAnchor(state:CombatState,target:Combatant,previousSize:Size):Position|null{
  const cells=footprintCells(target.position,target.size);
  const allowed=new Set(cells.map(key));
  const elevation=combatantElevationFeet(state.map,target);
  for(const anchor of cells){
    if(!footprintCells(anchor,previousSize).every(p=>allowed.has(key(p))))continue;
    const volume=canOccupySpace3D(state,{id:target.id,size:previousSize},anchor,elevation);
    if(volume.ok)return {...anchor};
  }
  return null;
}
export function shrinkGrowthAtCurrentPosition(state:CombatState,target:Combatant,snap:NonNullable<ActiveEffect["sizeGrowthSnapshot"]>,log?:Log):boolean{
  const anchor=currentFootprintShrinkAnchor(state,target,snap.previousSize);
  target.reachFeet=snap.previousReachFeet;
  if(!anchor){
    // Invalid imported geometry needs actual GM adjudication; never teleport,
    // attack with stale reach, heal or silently move through another creature.
    target.sizeGrowthRepairRequired={previousSize:snap.previousSize,previousReachFeet:snap.previousReachFeet};
    log?.({type:"info",actorId:target.id,targetId:target.id,message:`${target.name}: retorno de tamanho exige arbitragem do Mestre (volume atual inconsistente).`});
    return false;
  }
  target.position=anchor;target.size=snap.previousSize;
  delete target.sizeGrowthRepairRequired;
  return true;
}

export function applyEnlargePersonAfterHostCompletion(state:CombatState,request:EnlargePersonRequest,
  checkpoint:EnlargePersonCheckpoint,proof:Parameters<typeof settleEnlargePerson>[3],log?:Log):
  {ok:true;effect:ActiveEffect}|{ok:false;reason:string}{
  const receipt=JSON.stringify([checkpoint.casterId,checkpoint.entryId,checkpoint.startedRound]);
  if(state.enlargePersonSettlementReceipts?.includes(receipt))return {ok:false,reason:"continuation"};
  const result=settleEnlargePerson(state,request,checkpoint,proof);
  if(!result.ok)return result;
  return applyVerifiedEnlargePersonPlan(state,result.value,receipt,checkpoint.casterLevel,checkpoint.startedRound,log);
}

/** Trusted engine caller only; no HTTP/client ingress. */
export function applyVerifiedEnlargePersonPlan(state:CombatState,plan:EnlargePersonPlan,receipt:string,cl:number,startedRound:number,log?:Log):
  {ok:true;effect:ActiveEffect}|{ok:false;reason:string}{
  if(state.enlargePersonSettlementReceipts?.includes(receipt))return {ok:false,reason:"continuation"};
  const target=state.combatants.find(c=>c.id===plan.targetId);
  if(!target||target.size!==plan.previousSize||target.activeEffects?.some(e=>e.sizeGrowthSnapshot))return {ok:false,reason:"target"};
  if(target.sizeGrowthRepairRequired)return {ok:false,reason:"space"};
  if(hasAntimagicSuppressionAt(state,{...target,size:plan.newSize,position:plan.applyAt}))return {ok:false,reason:"magic"};
  const snapshot:NonNullable<ActiveEffect["sizeGrowthSnapshot"]>={
    previousSize:plan.previousSize,newSize:plan.newSize,previousReachFeet:plan.previousReachFeet,
    newReachFeet:plan.newReachFeet,previousPosition:{...target.position},constrainedSpace:false,bonusHpGranted:0,
  };
  const effect:ActiveEffect={
    id:`eff-enlarge-person-${plan.casterId}-${plan.entryId}-${startedRound}`,
    effectSpecId:ENLARGE_PERSON_EFFECT,sourceActorId:plan.casterId,appliedRound:state.round,
    ...(state.rulesVersion?{rulesVersion:state.rulesVersion}:{}),sourceLabel:"Magia",label:"Aumentar Pessoa",
    conditions:[],casterLevel:cl,school:"transmutation",dispellable:true,
    remainingRounds:plan.durationRounds,durationRounds:plan.durationRounds,durationKind:"minutes",
    remainingSeconds:plan.durationSeconds,durationSeconds:plan.durationSeconds,
    abilitySizeBonus:plan.abilitySizeModifiers,sizeGrowthSnapshot:snapshot,
  };
  target.size=plan.newSize;target.reachFeet=plan.newReachFeet;target.position={...plan.applyAt};
  applyActiveEffect(target,effect);
  state.enlargePersonSettlementReceipts=[...(state.enlargePersonSettlementReceipts??[]),receipt];
  log?.({type:"buff",actorId:plan.casterId,targetId:target.id,message:`${target.name}: Aumentar Pessoa (+2 FOR, −2 DES; tamanho/alcance ajustados; ${cl} min).`});
  return {ok:true,effect};
}

/** At AMF/geometry boundary, suppress the measured physical changes while
 * ordinary effect clock continues. If return growth cannot fit, stay suppressed
 * pending adjudication (no crush, damage or free extra movement). */
export function reconcileEnlargePersonSuppression(state:CombatState,log?:Log):Set<string>{
  const changed=new Set<string>();
  for(const target of state.combatants){
    const effect=target.activeEffects?.find(e=>e.effectSpecId===ENLARGE_PERSON_EFFECT&&e.sizeGrowthSnapshot);
    if(!effect||!effect.sizeGrowthSnapshot||effect.enlargePersonCarryBlocked||target.hp<=-10)continue;
    const snap=effect.sizeGrowthSnapshot;
    if(!effect.enlargePersonSuppressed && hasAntimagicSuppressionAt(state,target)){
      shrinkGrowthAtCurrentPosition(state,target,snap,log);
      effect.enlargePersonSuppressed=true;effect.abilitySizeBonus={};snap.constrainedSpace=true;
      changed.add(target.id);
      log?.({type:"info",targetId:target.id,message:"Aumentar Pessoa suprimido por Campo Antimagia; duração continua."});
      continue;
    }
    if(!effect.enlargePersonSuppressed||hasAntimagicSuppressionAt(state,target)||target.sizeGrowthRepairRequired)continue;
    if(target.size!==snap.previousSize||target.activeTransformation||target.activeEffects?.some(e=>e!==effect&&e.sizeGrowthSnapshot))continue;
    const anchor=findValidTransformationAnchor(state,target,snap.newSize,target.position);
    if(!anchor||!footprintCells(anchor,snap.newSize).some(p=>key(p)===key(target.position)))continue;
    const elevation=combatantElevationFeet(state.map,target);
    const volume=canOccupySpace3D(state,{id:target.id,size:snap.newSize},anchor,elevation);
    if(!volume.ok||!volume.grounded||hasAntimagicSuppressionAt(state,{...target,size:snap.newSize,position:anchor}))continue;
    target.position={...anchor};target.size=snap.newSize;target.reachFeet=snap.newReachFeet;
    effect.enlargePersonSuppressed=false;effect.abilitySizeBonus={str:2,dex:-2};snap.constrainedSpace=false;
    changed.add(target.id);
    log?.({type:"info",targetId:target.id,message:"Aumentar Pessoa volta a atuar com a duração restante."});
  }
  return changed;
}
