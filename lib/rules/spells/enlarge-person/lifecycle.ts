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

/** Only bodies in an actual, live held/engulfed relationship at this anchor
 * may share volume. Conditions alone are not proof. Never ignore by team. */
export function linkedGrowthOverlapIds(state:CombatState,target:Combatant):ReadonlySet<string>{
  const linked=new Set<string>();
  for(const h of state.holds??[]){
    if(h.targetId===target.id)linked.add(h.grapplerId);
    if(h.grapplerId===target.id)linked.add(h.targetId);
  }
  if(target.engulfedById&&target.conditions.includes("engulfed"))linked.add(target.engulfedById);
  for(const c of state.combatants)if(c.id!==target.id&&c.conditions.includes("engulfed")&&
    (c.engulfedById===target.id||(target.engulfedById&&target.conditions.includes("engulfed")&&c.engulfedById===target.engulfedById)))linked.add(c.id);
  const elevation=combatantElevationFeet(state.map,target);
  return new Set(state.combatants.filter(c=>linked.has(c.id)&&c.hp>-10&&!c.conditions.includes("dead")&&
    c.position.x===target.position.x&&c.position.y===target.position.y&&combatantElevationFeet(state.map,c)===elevation).map(c=>c.id));
}

/** All candidate cells remain in the CURRENT footprint, not casting location.
 * Check full 3D envelope, never choose a distant free square. */
export function currentFootprintShrinkAnchor(state:CombatState,target:Combatant,previousSize:Size):Position|null{
  const cells=footprintCells(target.position,target.size);
  const allowed=new Set(cells.map(key));
  const elevation=combatantElevationFeet(state.map,target);
  const linked=linkedGrowthOverlapIds(state,target);
  // Preserve the actual overlapping anchor while linked, so release can
  // recognize the relationship; never "escape" by shrinking to a side cell.
  if(linked.size){
    const volume=canOccupySpace3D(state,{id:target.id,size:previousSize},target.position,elevation,{ignoreCombatantIds:linked});
    return volume.ok?{...target.position}:null;
  }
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
    if(target.sizeGrowthRepairRequired&&target.hp>-10&&!target.conditions.includes("dead")){
      const repair=target.sizeGrowthRepairRequired, elevation=combatantElevationFeet(state.map,target);
      const volume=canOccupySpace3D(state,{id:target.id,size:repair.previousSize},target.position,elevation,
        {ignoreCombatantIds:linkedGrowthOverlapIds(state,target)});
      // Only settle on the actual current coordinate once the obstruction is
      // gone or the GM has placed the actor. No implicit movement.
      if(volume.ok){
        target.size=repair.previousSize;target.reachFeet=repair.previousReachFeet;
        delete target.sizeGrowthRepairRequired;
        changed.add(target.id);
        log?.({type:"info",targetId:target.id,message:"Geometria do tamanho restabelecida na posição atual."});
      }
    }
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
    if(effect.enlargeSelfCarryReceipt&&!effect.enlargePersonSuppressed&&!target.sizeGrowthRepairRequired){
      const volume=canOccupySpace3D(state,target,target.position,combatantElevationFeet(state.map,target),
        {ignoreCombatantIds:linkedGrowthOverlapIds(state,target)});
      if(!volume.ok||!volume.grounded){
        // A forced displacement already resolved by the host may have no
        // legal continuation. Do not silently change size or refund/teleport.
        target.sizeGrowthRepairRequired={previousSize:target.size,previousReachFeet:target.reachFeet};
        changed.add(target.id);
        log?.({type:"info",targetId:target.id,message:"Aumentar Pessoa: posição exige arbitragem do Mestre antes de continuar."});
      }
    }
    if(!effect.enlargePersonSuppressed||hasAntimagicSuppressionAt(state,target)||target.sizeGrowthRepairRequired)continue;
    if(target.size!==snap.previousSize||target.activeTransformation||target.activeEffects?.some(e=>e!==effect&&e.sizeGrowthSnapshot))continue;
    const linked=linkedGrowthOverlapIds(state,target);
    const anchor=linked.size?target.position:findValidTransformationAnchor(state,target,snap.newSize,target.position);
    if(!anchor||!footprintCells(anchor,snap.newSize).some(p=>key(p)===key(target.position)))continue;
    const elevation=combatantElevationFeet(state.map,target);
    const volume=canOccupySpace3D(state,{id:target.id,size:snap.newSize},anchor,elevation,{ignoreCombatantIds:linked});
    if(!volume.ok||!volume.grounded||hasAntimagicSuppressionAt(state,{...target,size:snap.newSize,position:anchor}))continue;
    target.position={...anchor};target.size=snap.newSize;target.reachFeet=snap.newReachFeet;
    effect.enlargePersonSuppressed=false;effect.abilitySizeBonus={str:2,dex:-2};snap.constrainedSpace=false;
    changed.add(target.id);
    log?.({type:"info",targetId:target.id,message:"Aumentar Pessoa volta a atuar com a duração restante."});
  }
  return changed;
}
