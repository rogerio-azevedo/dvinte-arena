/** SRD 3.5 Align Weapon (Cleric 2): gated owned, wielded melee instance pilot.
 * No target/choice default, no alignment riders, no transfer of item effects. */
import type { ActiveEffect, AttackProfile, CombatAction, Combatant } from "../types";
import { getCombatantEquipmentProfile, getWildShapeEquipmentState } from "../wild-shape-equipment";
import { clericAlignmentDescriptorError } from "../combat/artifact-substitution";

export const ALIGN_WEAPON_POLES = ["good","evil","lawful","chaotic"] as const;
export type WeaponAlignment = typeof ALIGN_WEAPON_POLES[number];
export const ALIGN_WEAPON_LABELS: Record<WeaponAlignment,string> = {
  good:"Bem",evil:"Mal",lawful:"Ordem",chaotic:"Caos",
};
const alignedPropertyIds = new Set(["ability-weap-holy","ability-weap-unholy","ability-weap-axiomatic","ability-weap-anarchic"]);

/** Exact active representation, not a matching catalog ID on a second copy. */
export function alignWeaponInstance(actor:Combatant, attack:AttackProfile|undefined){
  if(!attack || attack.kind!=="melee" || attack.unarmed || !attack.equipmentPhysicalInstanceId ||
      attack.id!==actor.weaponItemId || actor.meldedEquipment)return null;
  const matches=getCombatantEquipmentProfile(actor)?.items.filter(i=>i.slot==="weapon"&&i.itemId===attack.id);
  if(matches?.length!==1 || matches[0]?.instanceId!==attack.equipmentPhysicalInstanceId ||
      !matches[0]?.weaponV2Evidence) return null;
  const mask=getWildShapeEquipmentState(actor);
  if(mask && !mask.items.some(i=>i.slot==="weapon"&&i.instanceId===attack.equipmentPhysicalInstanceId&&i.status==="compatible")) return null;
  return matches[0];
}
function activeAlignmentEffects(actor:Combatant,instanceId:string) {
  return (actor.activeEffects??[]).filter(e=>e.alignedWeapon?.instanceId===instanceId &&
    e.effectSpecId===`spell:align-weapon:${instanceId}` && (e.remainingRounds??0)>0 &&
    ALIGN_WEAPON_POLES.includes(e.alignedWeapon.alignment));
}
export function alignWeaponError(actor:Combatant,action:Partial<CombatAction>,expectedSpent=false):string|null {
  if(action.targetId!==actor.id)return "Piloto Alinhar Arma exige arma própria empunhada.";
  const attack=actor.attacks.find(a=>a.id===actor.weaponItemId);
  const item=alignWeaponInstance(actor,attack);
  if(!item || !item.instanceId || action.targetWeaponInstanceId!==item.instanceId)return "Selecione a instância exata da arma manufaturada empunhada.";
  const pole=action.weaponAlignment;
  if(!pole || !ALIGN_WEAPON_POLES.includes(pole)) return "Escolha a tendência da arma.";
  if(!actor.alignment)return "Tendência do clérigo precisa estar definida.";
  const error=clericAlignmentDescriptorError(actor.alignment,actor.deityId,[pole]);
  if(error)return error;
  if(item.weaponV2Evidence!.propertyIds.some(p=>alignedPropertyIds.has(p)) ||
      activeAlignmentEffects(actor,item.instanceId).length) return "Alinhar Arma não afeta arma já alinhada.";
  const entry=actor.preparedEntries?.find(e=>e.entryId===action.preparedEntryId);
  if(!entry || entry.spellId!=="align-weapon" || entry.spent!==expectedSpent || entry.circle!==2 ||
      entry.progressionId!=="cleric" || entry.domainRestricted || entry.viaAnyspell || entry.preparedMetamagic || action.metamagic)
    return "Alinhar Arma exige preparo normal explícito de Clérigo 2 (sem metamagia no piloto).";
  const progression=actor.casterProgressions?.find(p=>p.listId==="cleric"&&p.caster==="divine"&&p.casting==="prepared");
  if(!progression || progression.maxUnlockedCircle<2 || progression.casterLevel<3) return "Progressão divina de Clérigo inválida.";
  return null;
}
export function alignedWeaponEffect(actor:Combatant,action:CombatAction,cl:number,round:number,rulesVersion:ActiveEffect["rulesVersion"]):ActiveEffect{
  const id=action.targetWeaponInstanceId!, pole=action.weaponAlignment!;
  const turns=10*Math.max(1,Math.floor(cl));
  return {id:`eff-align-weapon-${id}-${round}-${action.preparedEntryId}`,
    effectSpecId:`spell:align-weapon:${id}`,sourceActorId:actor.id,appliedRound:round,rulesVersion,
    conditions:[],sourceLabel:"Magia",label:`Alinhar Arma (${ALIGN_WEAPON_LABELS[pole]})`,
    casterLevel:cl,dispellable:true,school:"transmutation",remainingRounds:turns,durationRounds:turns,
    durationKind:"minutes",durationSeconds:turns*6,remainingSeconds:turns*6,
    alignedWeapon:{instanceId:id,alignment:pole}};
}
export function alignedWeaponDrTags(actor:Combatant,attack:AttackProfile,inAntimagic:boolean):readonly WeaponAlignment[]{
  if(inAntimagic)return [];
  const item=alignWeaponInstance(actor,attack);
  if(!item?.instanceId || item.weaponV2Evidence?.propertyIds.some(p=>alignedPropertyIds.has(p)))return [];
  const effects=activeAlignmentEffects(actor,item.instanceId);
  // Contradictory/corrupt duplicate active spells fail closed.
  return effects.length===1?[effects[0]!.alignedWeapon!.alignment]:[];
}
