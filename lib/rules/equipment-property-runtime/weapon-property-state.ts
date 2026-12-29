/** Versioned, data-only state. Legacy combat snapshots deliberately have no marker. */
export const WEAPON_PROPERTY_RUNTIME_VERSION = "weapon-alignment-command-v1" as const;
export type WeaponAlignmentProperty = "holy" | "unholy" | "axiomatic" | "anarchic";
export interface WeaponAlignmentSource {instanceId:string; property:WeaponAlignmentProperty}
export const ELEMENT_COMMAND_PROPERTIES = ["ability-weap-flaming","ability-weap-flaming-burst","ability-weap-frost","ability-weap-icy-burst","ability-weap-shock","ability-weap-shocking-burst","ability-weap-merciful"] as const;
export type ElementCommandProperty = typeof ELEMENT_COMMAND_PROPERTIES[number];
export interface WeaponElementCommand {instanceId:string; propertyId:ElementCommandProperty; armed:boolean}
export const ELEMENT_COMMAND_LABEL: Record<ElementCommandProperty,string> = {
  "ability-weap-flaming":"Flamejante", "ability-weap-flaming-burst":"Explosão Flamejante",
  "ability-weap-frost":"Gélida", "ability-weap-icy-burst":"Explosão Gélida",
  "ability-weap-merciful":"Misericordiosa (Merciful)",
  "ability-weap-shock":"Elétrica", "ability-weap-shocking-burst":"Explosão Elétrica",
};
export function isElementCommandProperty(id:unknown):id is ElementCommandProperty {
  return ELEMENT_COMMAND_PROPERTIES.some(p=>p===id);
}
export function elementCommandEnergy(id:ElementCommandProperty):string {
  if(id==="ability-weap-flaming"||id==="ability-weap-flaming-burst")return "fire";
  if(id==="ability-weap-frost"||id==="ability-weap-icy-burst")return "cold";
  return id==="ability-weap-merciful"?"merciful":"electricity";
}
export function sanitizeWeaponElementCommands(raw:unknown):WeaponElementCommand[] {
  if(!Array.isArray(raw)||raw.length>64)return [];
  const result:WeaponElementCommand[]=[];
  for(const c of raw){
    if(!c||typeof c.instanceId!=="string"||!c.instanceId||c.instanceId.length>160||!isElementCommandProperty(c.propertyId)||typeof c.armed!=="boolean")continue;
    if(raw.filter(x=>x?.instanceId===c.instanceId&&x?.propertyId===c.propertyId).length!==1)continue;
    result.push({instanceId:c.instanceId,propertyId:c.propertyId,armed:c.armed});
  }
  return result;
}
export function weaponElementIsArmed(actor:{weaponPropertyRuntimeVersion?:typeof WEAPON_PROPERTY_RUNTIME_VERSION;weaponElementCommands?:WeaponElementCommand[]},instanceId:string,propertyId:ElementCommandProperty):boolean {
  if(actor.weaponPropertyRuntimeVersion!==WEAPON_PROPERTY_RUNTIME_VERSION)return true;
  // Preserve the historic start-of-encounter active state. Explicit command
  // receipts then remain until an opposite command; neither AMF nor swap resets it.
  return sanitizeWeaponElementCommands(actor.weaponElementCommands).find(c=>c.instanceId===instanceId&&c.propertyId===propertyId)?.armed??true;
}
/** One certified primary instance, distinct alignment properties only. */
export function sanitizeWeaponAlignmentSources(raw:unknown):WeaponAlignmentSource[] {
  if(!Array.isArray(raw)||raw.length>4)return [];
  const result:WeaponAlignmentSource[]=[];
  for(const item of raw){
    if(!item||typeof item.instanceId!=="string"||!item.instanceId||item.instanceId.length>160||
       !["holy","unholy","axiomatic","anarchic"].includes(item.property)||
       (result.length>0&&result[0]!.instanceId!==item.instanceId)||result.some(r=>r.property===item.property))return [];
    result.push({instanceId:item.instanceId,property:item.property});
  }
  return result;
}
/** Never refund a bare unexplained delta on hydration/import. The authoritative
 * prior instance receipt must account for the entire capped reduction. */
export function weaponAlignmentVitalsHpDelta(vitals:{weaponAlignmentHpDelta?:number;weaponAlignmentSources?:WeaponAlignmentSource[]}):number {
  const delta=sanitizeWeaponAlignmentHpDelta(vitals.weaponAlignmentHpDelta);
  return delta>=-5*sanitizeWeaponAlignmentSources(vitals.weaponAlignmentSources).length?delta:0;
}
export function sanitizeWeaponAlignmentHpDelta(raw:unknown):number {
  return typeof raw==="number"&&Number.isInteger(raw)&&raw<=0&&raw>=-20?raw:0;
}
