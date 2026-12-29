/** Native monk Ki Strike + Ki Focus: DR qualification only.
 * SRD 3.5 pinned c7f30a0c, monk class and ability-weap-ki-focus.
 * Never grants a feat, a damage bonus, an action or a material to an item.
 * Object hardness, Stunning Fist and Quivering Palm are separate hosts. */
import {parseLegacyComposedId} from "@/lib/data/compendium/aliases";
import {getWeaponShard} from "@/lib/data/compendium/shards";
import type {AttackProfile,Combatant} from "../types";
import {getCombatantEquipmentProfile} from "../wild-shape-equipment";
export const KI_FOCUS_ID="ability-weap-ki-focus";
const excluded=()=>({magic:false,lawful:false,adamantine:false});
function certifiedPrimaryFocus(actor:Combatant,attack:AttackProfile):boolean{
 if(attack.unarmed||attack.id!==actor.weaponItemId||attack.kind!=="melee"||!attack.equipmentPhysicalInstanceId)return false;
 const equipped=getCombatantEquipmentProfile(actor)?.items.filter(i=>i.slot==="weapon"&&i.itemId===attack.id);
 if(equipped?.length!==1||equipped[0]?.instanceId!==attack.equipmentPhysicalInstanceId)return false;
 const proof=equipped[0].weaponV2Evidence;
 if(!proof?.canonicalItemId||!Array.isArray(proof.propertyIds)||proof.propertyIds.filter(x=>x===KI_FOCUS_ID).length!==1)return false;
 const parsed=parseLegacyComposedId(proof.canonicalItemId);
 if(!parsed||parsed.baseId!==proof.baseId||parsed.enhancement!==proof.enhancement||!Number.isInteger(proof.enhancement)||proof.enhancement<1||proof.enhancement>5||
  JSON.stringify([...parsed.specialAbilityIds].sort())!==JSON.stringify([...proof.propertyIds].sort()))return false;
 const base=getWeaponShard().find(w=>w.id===proof.baseId);
 return !!base&&base.attackKind==="melee"&&base.handedness!=="unarmed"&&base.handedness!=="ammunition";
}
export function kiStrikeDrQualifiers(actor:Combatant,attack:AttackProfile,inAntimagic:boolean){
 const level=actor.kiStrikeMonkLevel;
 if(actor.kind!=="pc"||typeof level!=="number"||!Number.isSafeInteger(level)||level<4||level>20||actor.activeTransformation||actor.meldedEquipment||inAntimagic||
   attack.kind!=="melee"||actor.weaponItemId!==attack.id||actor.attacks.filter(a=>a.id===attack.id).length!==1)return excluded();
 // Existing build adapter represents a canonical unarmed weapon by ID even
 // in older profiles without the optional unarmed UI flag. Nothing else
 // qualifies: a manufactured focus never becomes an actual unarmed strike.
 const nativeUnarmed=attack.id==="unarmed-strike"&&!attack.equipmentPhysicalInstanceId&&attack.damageType==="bludgeoning";
 if(!nativeUnarmed&&!certifiedPrimaryFocus(actor,attack))return excluded();
 return {magic:true,lawful:level>=10,adamantine:level>=16};
}
