import {explicitAlignWeaponEntries} from "@/lib/game/local-align-weapon";
import type {GmEncounterRunData,GmHeroMemberView} from "@/lib/game/gm-campaign/types";
import type {ActiveEffect,CombatAction} from "@/lib/rules/types";
import {alignWeaponInstance,ALIGN_WEAPON_POLES} from "@/lib/rules/spells/align-weapon-runtime";
export const isMesaAlignWeaponPilotEnabled=()=>process.env.GM_ALIGN_WEAPON_PILOT_ENABLED==="true";
export function configureMesaAlignWeapon(run:GmEncounterRunData,heroes:readonly GmHeroMemberView[],runId:string,optIn:boolean,verified:Record<string,string[]>){
  const eligible=optIn?explicitAlignWeaponEntries(run.combat,heroes.map(h=>({...h.build,id:h.heroId,ownerId:h.userId}))):{};
  run.combat.alignWeaponMesaRunId=runId;
  run.combat.alignWeaponLocalRunId=runId;
  run.combat.alignWeaponMesaVerifiedEffects=verified;
  if(optIn&&Object.keys(eligible).length){
    run.combat.alignWeaponPilot=true;
    run.combat.alignWeaponLocalEligibleEntries=eligible;
  }
}
export function verifyMesaAlignCarry(campaignId:string,hero:GmHeroMemberView,effect:ActiveEffect,source:{id:string;campaignId:string;status:string;data:GmEncounterRunData}|undefined):boolean{
  const receipt=effect.mesaAlignWeaponCarry;
  if(!receipt||!source||source.id!==receipt.sourceRunId||source.campaignId!==campaignId||source.status!=="finished"||
    !hero.vitals.spentPreparedEntryIds?.includes(receipt.entryId)||!effect.alignedWeapon||
    !ALIGN_WEAPON_POLES.includes(effect.alignedWeapon.alignment)||effect.effectSpecId!==`spell:align-weapon:${effect.alignedWeapon.instanceId}`||
    effect.sourceActorId!==hero.heroId||effect.school!=="transmutation"||!effect.dispellable||
    effect.metamagic||effect.isPersistentSpell||effect.durationKind!=="minutes"||!effect.casterLevel||
    effect.durationSeconds!==effect.casterLevel*60||!Number.isSafeInteger(effect.remainingSeconds)||effect.remainingSeconds!<=0||effect.remainingRounds!==Math.ceil(effect.remainingSeconds!/6))return false;
  const combat=source.data.combat,actor=combat.combatants.find(a=>a.id===hero.heroId&&a.ownerId===hero.userId);
  const original=actor?.activeEffects?.find(e=>e.id===effect.id&&e.mesaAlignWeaponCarry?.sourceRunId===source.id&&e.mesaAlignWeaponCarry.entryId===receipt.entryId);
  return !!original&&combat.alignWeaponMesaRunId===source.id&&!!combat.alignWeaponMesaVerifiedEffects?.[hero.heroId]?.includes(effect.id)&&
    !!actor?.preparedEntries?.some(e=>e.entryId===receipt.entryId&&e.spent&&e.spellId==="align-weapon"&&e.circle===2&&e.progressionId==="cleric"&&!e.domainRestricted&&!e.viaAnyspell&&!e.preparedMetamagic)&&
    !!alignWeaponInstance(actor,actor.attacks.find(a=>a.id===actor.weaponItemId))&&
    original.alignedWeapon?.instanceId===effect.alignedWeapon.instanceId&&original.alignedWeapon.alignment===effect.alignedWeapon.alignment&&
    original.casterLevel===effect.casterLevel&&effect.remainingSeconds!<= (original.remainingSeconds??0);
}
export function verifyMesaAlignCommand(run:GmEncounterRunData,runId:string,action:CombatAction,requesterId:string){
  const actor=run.combat.combatants.find(a=>a.id===action.actorId&&a.ownerId===requesterId&&a.team==="party"&&a.kind==="pc");
  if(!isMesaAlignWeaponPilotEnabled()||!actor||run.combat.alignWeaponMesaRunId!==runId||!run.combat.alignWeaponPilot||
    !run.combat.alignWeaponLocalEligibleEntries?.[actor.id]?.includes(action.preparedEntryId??""))return null;
  return {actorId:actor.id,runId};
}
