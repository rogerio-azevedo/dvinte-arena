import {isFleshrakerTripEnabled} from "./fleshraker-pounce-trip";
import {pounceOverlapPairs} from "./fleshraker-overlap-view";
/** Local isolated P1B host. No server/Arena Online/Story/Mesa ingress. */
import type {CombatAction,CombatState,Combatant,Hold,OpposedCheckSummary} from "../types";
import {restoreRng,rollD20} from "../dice";
import {footprintCells,combatantElevationFeet,isCombatantAirborne} from "../terrain";
import {canOccupySpace3D} from "../flight";
import {hasCondition} from "../conditions";
import {enqueuePendingRoll,hasBlockingPendingRolls,resolveRollControllerForCombatant} from "../interactive-rolls/core";
import {holdsForCombatant,resolveOpposedCheck} from "./maneuvers";
import {resolveCombatConsumableFromLegacyId} from "../spells/consumables";
import {canonicalizeSpellId} from "../spells/canonical-id";
import {FLESHRAKER_POUNCE_ID,hasFleshrakerLeapingPounce} from "./fleshraker";
import {capturePrivatePounceCharge,commitCanonicalPounceGrapple,pouncePlanIdentity,inspectPounceOverlap,preparePrivatePounceGrapple,type PounceGrappleLedger,type PounceGrapplePlan} from "./fleshraker-pounce-grapple-private";

export const FLESHRAKER_POUNCE_GRAPPLE_SOURCE="fleshraker-leaping-pounce:grapple";
const newLedger=():PounceGrappleLedger=>({version:"fleshraker-pounce-grapple-v1",witness:null,receipts:[],leases:[]});
const requestIsGrapple=(r:NonNullable<CombatState["interactiveRolls"]>["pending"][number])=>"sourceLabel" in r.continuation&&r.continuation.sourceLabel===FLESHRAKER_POUNCE_GRAPPLE_SOURCE;
const bodyGeometryStable=(c:Combatant)=>footprintCells(c.position,c.size).length===1&&!c.activeTransformation&&!c.sizeGrowthRepairRequired&&
  !c.activeEffects?.some(e=>e.sizeGrowthSnapshot||e.grantsFlight);
const bodyStable=(c:Combatant)=>bodyGeometryStable(c)&&!c.pendingSpellCast;
const geometrySpellId=(id:string|undefined)=>Boolean(id&&/^(?:enlarge-person|reduce-person|animal-growth|righteous-might|polymorph|draconic-polymorph|alter-self|shapechange|baleful-polymorph|fly|overland-flight|levitate|air-walk|gaseous-form)$/.test(canonicalizeSpellId(id)));
const pendingGeometryAffects=(s:CombatState,ids:ReadonlySet<string>)=>s.combatants.some(c=>{
  const pending=c.pendingSpellCast;
  return Boolean(pending&&geometrySpellId(pending.spellId)&&[pending.targetId??c.id,...(pending.targetIds??[])].some(id=>ids.has(id)));
});
const localGeometry=(s:CombatState,plan:PounceGrapplePlan)=>{
  const ids=new Set([plan.sourceId,plan.targetId]);
  return [...ids].every(id=>{const c=s.combatants.find(a=>a.id===id);return Boolean(c&&bodyStable(c));})&&!pendingGeometryAffects(s,ids);
};
const reasons:Record<string,string>={"host-or-pending":"rolagem ou reação pendente","charge-witness":"investida sem recibo de continuidade","trip-witness":"Derrubar sem prova completa","injury-witness":"sem ferimento confirmado","actors":"alvo ou fonte inelegível","geometry":"espaço/saída indisponível","freedom-of-movement":"Movimentação Livre","already-settled":"teste já concluído","charge":"ação não corresponde à investida"};
const manual=(s:CombatState,l:PounceGrappleLedger,reason:string)=>{
  if(l.witness) s.log.push({type:"monster-ability",actorId:l.witness.sourceId,targetId:l.witness.targetId,sourceAbilityId:FLESHRAKER_POUNCE_ID,
    tag:"fleshraker-grapple-chain-manual",manualAdjudication:true,message:`Bote Saltador: Agarrar/Imobilizar ainda exigem adjudicação neste caso (${reasons[reason]??reason}).`});
  l.witness=null;delete l.pendingPlan;
};

/** A successful P1B Hold has a canonical receipt. A projected Hold is
 * already redacted by both-visible pair and can guide menus, never supply
 * authority. Generic Holds and unrelated ability IDs are not certified. */
function pounceHeldPairs(s:CombatState):Hold[]{
  const holds=(s.holds??[]).filter(h=>h.mode==="normal"&&h.sourceAbilityId===FLESHRAKER_POUNCE_ID&&h.initiatingAttackId===FLESHRAKER_POUNCE_ID);
  if(s.fleshrakerPounceGrapplePractice||s.fleshrakerPounceGrappleLedger)
    return s.fleshrakerPounceGrapplePractice?holds.filter(h=>s.fleshrakerPounceGrappleLedger?.receipts.some(r=>r.outcome==="pinned"&&r.holdId===h.id)):[];
  return holds;
}
const samePosition=(a:Combatant,b:Combatant)=>a.position.x===b.position.x&&a.position.y===b.position.y;
const aliveBody=(a:Combatant)=>a.hp>-10&&!hasCondition(a,"dead");
function certifiedHoldGeometry(s:CombatState,h:Hold,source:Combatant,target:Combatant):boolean{
  const elev=combatantElevationFeet(s.map,source);
  return samePosition(source,target)&&source.position.x===h.anchor.x&&source.position.y===h.anchor.y&&bodyGeometryStable(source)&&bodyGeometryStable(target)&&!pendingGeometryAffects(s,new Set([source.id,target.id]))&&
    !isCombatantAirborne(s.map,source)&&!isCombatantAirborne(s.map,target)&&combatantElevationFeet(s.map,target)===elev&&
    [source,target].every(c=>{
      const v=canOccupySpace3D(s,c,h.anchor,elev,{ignoreCombatantIds:new Set([c.id===source.id?target.id:source.id])});
      return v.ok&&v.grounded;
    });
}
/** Existing normal Hold release may have no free square. Never pretend that
 * removing the Hold also moved the bodies. Keep a distinct certified lease
 * until a genuine departure is legal; no extra prone or attack. */
function reconcileCertifiedHolds(before:CombatState,s:CombatState):void{
  if(s.status!=="active"||!s.fleshrakerPounceGrapplePractice)return;
  const ledger=s.fleshrakerPounceGrappleLedger;if(!ledger)return;
  for(const h of pounceHeldPairs(before)){
    const source=s.combatants.find(c=>c.id===h.grapplerId),target=s.combatants.find(c=>c.id===h.targetId);
    if(!source||!target||!aliveBody(source)||!aliveBody(target))continue;
    const stillHeld=s.holds?.some(x=>x.id===h.id);
    if(!stillHeld&&!samePosition(source,target)){
      if([source,target].some(c=>{const v=canOccupySpace3D(s,c,c.position,combatantElevationFeet(s.map,c));return !v.ok||!v.grounded;}))
        throw Error("Saída do Agarrar do Bote sem volume legal.");
      continue;
    }
    if(!certifiedHoldGeometry(s,h,source,target))throw Error("Geometria do Agarrar do Bote exige saída legal.");
    if(stillHeld)continue;
    if(holdsForCombatant(s,source.id).length||holdsForCombatant(s,target.id).length)throw Error("O Bote exige saída antes de novo vínculo.");
    const receipt=ledger.receipts.find(r=>r.holdId===h.id&&r.outcome==="pinned");
    if(!receipt||ledger.leases.some(l=>l.sourceId===source.id&&l.targetId===target.id))continue;
    if(!h.escapeSquare)throw Error("Recibo de saída do Bote inválido.");
    ledger.leases.push({version:"fleshraker-pounce-overlap-v1",id:receipt.id+":release",sourceId:source.id,targetId:target.id,
      anchor:{...h.anchor},targetPreviousPosition:{...h.escapeSquare},elevationFeet:combatantElevationFeet(s.map,source),
      sourceSize:source.size,targetSize:target.size,round:s.round,turnIndex:s.turnIndex});
    s.log.push({type:"monster-ability",actorId:source.id,targetId:target.id,sourceAbilityId:FLESHRAKER_POUNCE_ID,
      tag:"fleshraker-release-overlap",message:"Agarrar encerrado; ambos ainda compartilham o espaço até haver uma saída legal."});
  }
}

/** While sharing a square, no body-changing voluntary action is authorized
 * until a normal legal departure. All normal grounded moves, stand-up,
 * attacks, healing and saves remain available. No global occupancy override. */
export function localPounceOverlapActionBlocked(s:CombatState,action:CombatAction):boolean{
  const leases=pounceOverlapPairs(s),held=pounceHeldPairs(s);
  if(!leases.length&&!held.length)return false;
  const participants=new Set([...leases.flatMap(l=>[l.sourceId,l.targetId]),...held.flatMap(h=>[h.grapplerId,h.targetId])]);
  if(participants.has(action.actorId)&&["transform","revert-form","fly","climb","hop-up","jump-down","long-jump","grapple-start"].includes(action.type))return true;
  if(action.type==="grapple-start"&&action.targetId&&participants.has(action.targetId))return true;
  // A spell or scroll that changes body footprint/flight can otherwise
  // leave a delayed save that cannot be safely settled from the overlap.
  const ids=[action.actorId,action.targetId,...(action.targetIds??[])];
  const affected=ids.some(id=>id&&participants.has(id));
  const spellTargets=[...(action.targetId?[action.targetId]:[]),...(action.targetIds??[])];
  const geometryAffected=(spellTargets.length?spellTargets:[action.actorId]).some(id=>participants.has(id));
  const actor=s.combatants.find(c=>c.id===action.actorId);
  let spellId=action.spellId;
  if(!spellId&&actor&&action.type==="use-item"){
    const item=actor.consumableInstances?.find(c=>action.consumableInstanceId?c.instanceId===action.consumableInstanceId:c.itemId===action.itemId);
    spellId=item?.spellId??(action.itemId?resolveCombatConsumableFromLegacyId(action.itemId)?.spellId:undefined);
  }
  if(geometryAffected&&(geometrySpellId(spellId)||action.transformationSource||action.abilityId==="fell-flight"))return true;
  const grasp=actor?.abilitiesSpec?.some(spec=>["improved-grab","adhesive","engulf"].includes(spec.effect.kind)&&(!spec.attackIds||!action.attackId||spec.attackIds.includes(action.attackId)));
  if(affected&&grasp&&action.grabIntent!=="off"&&["attack","full-attack","charge","monster-ability"].includes(action.type))return true;
  return false;
}

/** Reconcile the authoritative cloned result before committing it. Reject a
 * newly invalid geometry atomically, leaving the previous legal state. */
export function reconcileLocalPounceLeases(s:CombatState):void{
  if(!s.fleshrakerPounceGrapplePractice)return;
  const l=s.fleshrakerPounceGrappleLedger;if(!l?.leases.length)return;
  const checked=inspectPounceOverlap(s,l);
  if(!checked.ok)throw Error("O espaço compartilhado do Bote exige uma saída legal antes desta ação.");
  for(const lease of checked.leases){
    const bodies=s.combatants.filter(c=>c.id===lease.sourceId||c.id===lease.targetId);
    if(bodies.some(c=>!bodyGeometryStable(c)||holdsForCombatant(s,c.id).length)||pendingGeometryAffects(s,new Set([lease.sourceId,lease.targetId])))throw Error("Saia do espaço compartilhado do Bote antes de mudar forma, voo ou iniciar outro agarrão.");
  }
  l.leases=checked.leases;
}

/** Called once per applied action, including resolve-roll and timeout.
 * Capture only real before/after charge; pending P1A rolls may resume it. */
export function advanceLocalPounceGrapple(before:CombatState,s:CombatState,action:CombatAction,nowMs?:number):void{
  if(s.fleshrakerPounceGrapplePractice!==true||!isFleshrakerTripEnabled(s))return;
  reconcileCertifiedHolds(before,s);
  reconcileLocalPounceLeases(s);
  if(s.status!=="active"){if(s.fleshrakerPounceGrappleLedger){s.fleshrakerPounceGrappleLedger.witness=null;delete s.fleshrakerPounceGrappleLedger.pendingPlan;}return;}
  let l=s.fleshrakerPounceGrappleLedger;
  if(action.type==="charge"){
    const actor=before.combatants.find(c=>c.id===action.actorId);
    if(!actor||!hasFleshrakerLeapingPounce(before,actor))return;
    l=s.fleshrakerPounceGrappleLedger??=newLedger();
    l.witness=capturePrivatePounceCharge(before,s);delete l.pendingPlan;
  }
  if(!l?.witness)return;
  if(l.pendingPlan){
    if(s.interactiveRolls?.pending.some(requestIsGrapple))return;
    manual(s,l,"teste interrompido");
    return;
  }
  if(hasBlockingPendingRolls(s)||s.pendingAoo||s.pendingHellfireShield)return;
  const prepared=preparePrivatePounceGrapple({combat:s,ledger:l});
  if(!prepared.ok){
    // No separate grapple stage on prior trip fail/miss; only explicit
    // pending adjudication when a real trip succeeded but cannot continue.
    const w=l.witness;
    if(s.log.slice(w.logStart).some(e=>e.actorId===w.sourceId&&e.targetId===w.targetId&&e.tag==="fleshraker-leaping-pounce:trip"&&e.type==="trip"))manual(s,l,prepared.reason);
    else l.witness=null;
    return;
  }
  const p=prepared.plan,ir=s.interactiveRolls!;
  if(!localGeometry(s,p)){manual(s,l,"forma, voo ou tamanho exige geometria ampliada");return;}
  const a=s.combatants.find(c=>c.id===p.sourceId)!,t=s.combatants.find(c=>c.id===p.targetId)!;
  const ac=resolveRollControllerForCombatant(a,ir),tc=resolveRollControllerForCombatant(t,ir);
  if(ac==="gm"||tc==="gm"){manual(s,l,"controle do Mestre");return;}
  l.pendingPlan=p;
  if(ac==="player"){
    enqueuePendingRoll(ir,{kind:"opposed",subkind:"grapple",actor:a,dieSides:20,bonus:p.sourceBonus,modifiers:[{label:"Agarrar",value:p.sourceBonus}],
      dcVisibility:"hidden",sourceActorId:t.id,sourceActorName:t.name,title:"Bote Saltador — Agarrar!",narrative:`${a.name} derrubou ${t.name}; teste oposto para imobilizar.`,
      tooltip:"Agarrar do Bote não consome outra ação nem causa dano adicional.",nowMs,continuation:{kind:"opposed-dual-human-initiator",maneuverKind:"grapple-start",opposedCheckKind:"grapple",
        attackerId:a.id,defenderId:t.id,attackerBonus:p.sourceBonus,defenderBonus:p.targetBonus,attackerSkillLabel:"Agarrar",defenderSkillLabel:"Agarrar",
        defenderModifiers:[{label:"Agarrar",value:p.targetBonus}],sourceLabel:FLESHRAKER_POUNCE_GRAPPLE_SOURCE,...(tc==="ai"?{autoResolveDefender:true as const}:{})}});
  }else{
    const rng=restoreRng(s.rngState);
    if(tc==="player"){
      const attackerRoll=rollD20(rng);
      enqueuePendingRoll(ir,{kind:"opposed",subkind:"grapple",actor:t,dieSides:20,bonus:p.targetBonus,modifiers:[{label:"Agarrar",value:p.targetBonus}],
        dcVisibility:"hidden",sourceActorId:a.id,sourceActorName:a.name,title:"Bote Saltador — Resistir ao agarrão!",narrative:`${a.name} tenta imobilizar ${t.name}.`,
        tooltip:"Teste oposto de Agarrar do Bote.",nowMs,continuation:{kind:"opposed-dual-human-responder",maneuverKind:"grapple-start",opposedCheckKind:"grapple",
          attackerId:a.id,defenderId:t.id,attackerRoll,attackerBonus:p.sourceBonus,attackerTotal:attackerRoll+p.sourceBonus,defenderBonus:p.targetBonus,
          attackerSkillLabel:"Agarrar",defenderSkillLabel:"Agarrar",sourceLabel:FLESHRAKER_POUNCE_GRAPPLE_SOURCE}});
    }else{
      const check=resolveOpposedCheck(rng,"grapple",p.sourceBonus,p.targetBonus);
      commitCanonicalPounceGrapple(s,l,p,check);l.witness=null;delete l.pendingPlan;
    }
    s.rngState=rng.state();
  }
}

/** Sole P3 outcome bridge. During resolution the canonical pending request
 * has not been archived yet; revalidate with only that known request removed
 * from a read-only probe. Do not replace shared roll state or RNG. */
export function settleLocalPounceGrappleP3(s:CombatState,sourceId:string,targetId:string,check:OpposedCheckSummary):string{
  const l=s.fleshrakerPounceGrappleLedger,p=l?.pendingPlan,ir=s.interactiveRolls;
  if(s.fleshrakerPounceGrapplePractice!==true||!l||!p||!ir||p.sourceId!==sourceId||p.targetId!==targetId)throw Error("Recibo P3 de Bote não autorizado.");
  const relevant=ir.pending.filter(r=>r.status==="pending");
  if(!relevant.length||relevant.some(r=>!requestIsGrapple(r)))throw Error("Continuação P3 de Bote inválida.");
  const probe={...s,interactiveRolls:{...ir,pending:[]}};
  const checked=preparePrivatePounceGrapple({combat:probe,ledger:l});
  // Action/log cursor and RNG legitimately advanced through the first P3
  // die. Exact occurrence/body/bonuses may not change.
  if(!checked.ok||pouncePlanIdentity(checked.plan,false)!==pouncePlanIdentity(p,false)||!localGeometry(s,p)){
    manual(s,l,"geometria ou atributos alterados durante o teste");
    return s.log.at(-1)!.message;
  }
  commitCanonicalPounceGrapple(s,l,p,check);l.witness=null;delete l.pendingPlan;
  // The later-damage note is informational; the actual P3 result is the
  // canonical pin/failure event, not its scope caveat.
  return (s.log.at(-1)?.tag==="fleshraker-story-rake-manual"?s.log.at(-2):s.log.at(-1))!.message;
}
