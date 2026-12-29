/** SRD Brilliant Energy is valid for melee, thrown weapons and ammunition,
 * not the bow/crossbow/sling itself. Inventory launch/ammunition is not yet
 * certified by V10; valid-but-unimplemented entries remain Consulta. */
export const BRILLIANT_ENERGY_PROPERTY_ID="ability-weap-brilliant-energy";
const RANGED_BRILLIANT_BASE_IDS=new Set(["dart","javelin","bolas","net","shuriken-5","arrows-20","bolts-crossbow-10","bolts-repeating-5","bullets-sling-10"]);
export function brilliantEnergyForgeEligible(baseId:string,attackKind:"melee"|"ranged"):boolean{
 return attackKind==="melee"||RANGED_BRILLIANT_BASE_IDS.has(baseId);
}
