import type { CombatState,Position } from "../types";

/** View-only geometry, not a Hold, receipt, entitlement or mutation authority.
 * Coordinates and pair IDs are already visible to that particular viewer. */
export type FleshrakerOverlapView = {
  sourceId:string;
  targetId:string;
  anchor:Position;
  elevationFeet:number;
};
export type PounceOverlapContext = Pick<CombatState,"map">&Partial<Pick<CombatState,
  "fleshrakerPounceGrapplePractice"|"fleshrakerPounceGrappleLedger"|"fleshrakerOverlapView">>;

/** Legal-action/preview helpers can read projected geometry. Authority with
 * a private ledger MUST NOT consult the view, even if both fields appear. */
export function pounceOverlapPairs(state:PounceOverlapContext):readonly FleshrakerOverlapView[]{
  if(state.fleshrakerPounceGrapplePractice||state.fleshrakerPounceGrappleLedger)
    return state.fleshrakerPounceGrapplePractice?state.fleshrakerPounceGrappleLedger?.leases??[]:[];
  return state.fleshrakerOverlapView??[];
}

/** Call only at Story's final viewer boundary, using server sight IDs.
 * Lease IDs, witness/plan, history, escape square, round and private
 * geometry never cross the boundary. No empty field reveals a hidden pair. */
export function projectStoryPounceOverlapView(authority:CombatState,visibleIds:ReadonlySet<string>):FleshrakerOverlapView[]|undefined{
  if(authority.status!=="active"||!authority.fleshrakerStoryTrip||!authority.fleshrakerPounceGrapplePractice)return undefined;
  const visiblePairs=(authority.fleshrakerPounceGrappleLedger?.leases??[]).flatMap(lease=>{
    if(!visibleIds.has(lease.sourceId)||!visibleIds.has(lease.targetId))return [];
    const source=authority.combatants.find(c=>c.id===lease.sourceId),target=authority.combatants.find(c=>c.id===lease.targetId);
    if(!source||!target||source.hp<=0||target.hp<=0||source.position.x!==lease.anchor.x||source.position.y!==lease.anchor.y||
      target.position.x!==lease.anchor.x||target.position.y!==lease.anchor.y)return [];
    return [{sourceId:source.id,targetId:target.id,anchor:{x:lease.anchor.x,y:lease.anchor.y},elevationFeet:lease.elevationFeet}];
  });
  return visiblePairs.length?visiblePairs:undefined;
}
