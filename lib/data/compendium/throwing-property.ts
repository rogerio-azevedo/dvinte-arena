export const THROWING_ID="ability-weap-throwing";
export const RETURNING_ID="ability-weap-returning";
/** Exact SRD manufactured thrown weapon IDs; launchers are not thrown. */
export const NATIVE_THROWN_IDS=new Set(["axe-throwing","club","dagger","hammer-light","sai","shortspear","spear","trident","dart","javelin","bolas","net","shuriken-5"]);
export function returningForgeEligible(baseId:string,kind:string,properties:readonly string[]){
  return NATIVE_THROWN_IDS.has(baseId)||(kind==="melee"&&properties.includes(THROWING_ID)&&!["gauntlet","unarmed-strike"].includes(baseId));
}
