import type {Combatant} from "./types";
import {sanitizeWeaponAlignmentSources} from "./equipment-property-runtime/weapon-property-state";
/** The scalar represents removable drain; wielding sources are independent. */
export function removableNegativeLevels(c:Pick<Combatant,"negativeLevels">|null|undefined):number {
  return Math.max(0, Math.floor(c?.negativeLevels ?? 0));
}
export function weaponAlignmentNegativeLevels(c:Pick<Combatant,"weaponPropertyRuntimeVersion"|"weaponAlignmentSources">|null|undefined):number {
  if(c?.weaponPropertyRuntimeVersion!=="weapon-alignment-command-v1")return 0;
  return sanitizeWeaponAlignmentSources(c.weaponAlignmentSources).length;
}
export function activeNegativeLevels(
  c: Pick<Combatant,"negativeLevels"|"weaponPropertyRuntimeVersion"|"weaponAlignmentSources"> | null | undefined,
): number {
  return removableNegativeLevels(c)+weaponAlignmentNegativeLevels(c);
}
