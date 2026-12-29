import type { CombatState, Combatant, CharacterBuild } from "@/lib/rules/types";

/** XP/loot/persistent sheet guards for actual consumers.
 * A raw proposed monster must NEVER enter an existing rewards pipeline until
 * the metadata-aware engine invariants are actually wired and tested. */
export function isTemporarySummon(c:Pick<Combatant,"temporarySummon">):boolean{return c.temporarySummon?.schemaVersion===1&&c.temporarySummon.kind==="temporary-summon";}
export function permitsPersistentRewardOrProgression(c:Pick<Combatant,"temporarySummon">):boolean{return !c.temporarySummon;}
/** Viewer projection MUST use server-derived sight IDs, never IDs provided by
 * a viewer. No raw occurrence, owner/controller, slot, coordinates or counts
 * for hidden summon actors. This metadata is not an authorization to command. */
export function projectVisibleSummonMetadata(state:CombatState,viewerId:string,visibleActorIds:ReadonlySet<string>):readonly {actorId:string;temporary:true;controllerIsViewer:boolean}[]{
  return state.combatants.filter(c=>isTemporarySummon(c)&&visibleActorIds.has(c.id)).map(c=>({actorId:c.id,temporary:true as const,controllerIsViewer:c.temporarySummon!.controllerId===viewerId}));
}
/** Use at the final DTO boundary, or before field-by-field projections. The
 * projectors still determine combatant visibility, logs, action/roll IDs, etc. */
export function stripPrivateSummonFields(state:CombatState):CombatState{
  if(!state.temporarySummonsHost&&!state.fleshrakerStoryTrip&&!state.fleshrakerOverlapView&&!state.fleshrakerPounceGrappleLedger&&!state.fleshrakerPounceGrapplePractice&&!state.fleshrakerPinnedRakePractice&&!state.combatants?.some(c=>c.temporarySummon))return state;
  const copy=structuredClone(state);delete copy.temporarySummonsHost;
  delete copy.fleshrakerStoryTrip;delete copy.fleshrakerOverlapView;delete copy.fleshrakerPounceGrappleLedger;delete copy.fleshrakerPounceGrapplePractice;delete copy.fleshrakerPinnedRakePractice;
  for(const c of copy.combatants ?? []) {
    if(c.pendingSpellCast?.summonHostPilot)delete c.pendingSpellCast;
    if (c.temporarySummon) {
      delete c.temporarySummon;
      delete c.ownerId;
      delete c.companionMeta;
    }
  }
  return copy;
}

/** Tombstones are retained until settlement, so removed actors also cannot
 * qualify as recipients. Reserved opaque IDs are never character identities. */
export function isTemporarySummonIdentity(state: Pick<CombatState, "combatants" | "temporarySummonsHost">, id: string): boolean {
  return id.startsWith("summon:") || !!state.combatants?.some(c => c.id === id && !permitsPersistentRewardOrProgression(c))
    || Object.values(state.temporarySummonsHost?.occurrences ?? {}).some(o => o.activeActorIds.includes(id) || o.removedActorIds.includes(id));
}
export function persistentRewardRecipients<T extends Pick<CharacterBuild, "id">>(state: Pick<CombatState, "combatants" | "temporarySummonsHost">, builds: readonly T[]): T[] {
  return builds.filter(b => !isTemporarySummonIdentity(state, b.id));
}
export function persistentRewardMonsters(state: Pick<CombatState, "combatants" | "temporarySummonsHost">): Combatant[] {
  return state.combatants.filter(c => c.team === "monsters" && !isTemporarySummonIdentity(state, c.id));
}
