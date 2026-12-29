import type {ActiveEffect,AttackProfile,Combatant,CombatState} from "../types";
import {getCombatantEquipmentProfile,getWildShapeEquipmentState} from "../wild-shape-equipment";
import {isVisionEffectActive,visionMagicSuppressedAt} from "../vision-magic";

type WeaponAttack = Pick<AttackProfile,"kind"> & Partial<Pick<AttackProfile,"id"|"unarmed"|"woodenWeapon"|"woodenWeaponInstanceId">>;
/** Exactly bound wooden primary, including mundane instances. No inference from catalog ID or name. */
export function spikesWeaponInstance(actor:Combatant,attack?:WeaponAttack):string|undefined {
  if(!attack||attack.kind!=="melee"||attack.unarmed||attack.woodenWeapon!==true||!attack.woodenWeaponInstanceId||
      attack.id!==actor.weaponItemId||actor.meldedEquipment)return undefined;
  const equipped=getCombatantEquipmentProfile(actor)?.items.filter(i=>i.slot==="weapon");
  if(equipped?.length!==1||equipped[0]?.itemId!==attack.id||equipped[0]?.instanceId!==attack.woodenWeaponInstanceId)return undefined;
  const mask=getWildShapeEquipmentState(actor);
  if(mask&&!mask.items.some(i=>i.slot==="weapon"&&i.instanceId===attack.woodenWeaponInstanceId&&i.status==="compatible"))return undefined;
  return attack.woodenWeaponInstanceId;
}
export function eligibleSpikesWeapon(actor:Combatant):string|undefined {
  return spikesWeaponInstance(actor,actor.attacks.find(a=>a.id===actor.weaponItemId));
}
/** Legacy effects lack a receipt; never promote them to the currently equipped weapon. */
export function spikesSuppressionReason(effect:ActiveEffect,actor:Combatant,attack?:WeaponAttack,state?:Pick<CombatState,"map"|"combatants">):string|undefined {
  if(effect.effectSpecId!=="spell:spikes")return undefined;
  if(!isVisionEffectActive(effect))return "Espinhos expirado.";
  if(!effect.spikesWeaponInstanceId)return "Espinhos legado sem instância física certificada.";
  if(spikesWeaponInstance(actor,attack)!==effect.spikesWeaponInstanceId)return "Espinhos vinculado a outra arma física, ausente ou fundida.";
  if(state&&visionMagicSuppressedAt(state,actor))return "Espinhos temporariamente suprimido por Campo Antimagia.";
  return undefined;
}
