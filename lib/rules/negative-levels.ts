import type {Combatant} from "./types";
/** The scalar represents removable drain; wielding sources are independent. */
export function removableNegativeLevels(c:Pick<Combatant,"negativeLevels">|null|undefined):number {
  return Math.max(0, Math.floor(c?.negativeLevels ?? 0));
}
export function weaponAlignmentNegativeLevels(c:Pick<Combatant,"weaponPropertyRuntimeVersion"|"weaponAlignmentSources">|null|undefined):number {
  if(c?.weaponPropertyRuntimeVersion!=="weapon-alignment-command-v1")return 0;
  const sources=Array.isArray(c.weaponAlignmentSources)?c.weaponAlignmentSources:[];
  return new Set(sources.filter(s=>s&&typeof s.instanceId==="string"&&s.instanceId&&["holy","unholy","axiomatic","anarchic"].includes(s.property)).map(s=>JSON.stringify([s.instanceId,s.property]))).size;
}
export function activeNegativeLevels(
  c: Pick<Combatant,"negativeLevels"|"weaponPropertyRuntimeVersion"|"weaponAlignmentSources"> | null | undefined,
): number {
  return removableNegativeLevels(c)+weaponAlignmentNegativeLevels(c);
}
