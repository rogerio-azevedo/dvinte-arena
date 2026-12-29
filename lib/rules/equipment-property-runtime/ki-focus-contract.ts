/** Private prerequisite contract only; no native special Ki attack currently
 * executes. SRD 3.5 OGL (c7f30a0c), ability-weap-ki-focus. A weapon channels a
 * wielder's OWN special Ki ability as if unarmed for that ability; it does not
 * grant that ability or change the manufactured attack's other properties. */
import {parseLegacyComposedId} from "@/lib/data/compendium/aliases";
import {getWeaponShard} from "@/lib/data/compendium/shards";
import {classLevelOf} from "@/lib/game/multiclass";
import type {AttackProfile,CharacterBuild,Combatant} from "../types";
import {getCombatantEquipmentProfile} from "../wild-shape-equipment";
import {exactPrimaryWeaponInstance} from "./weapon-v2-runtime";
export const KI_FOCUS_ID="ability-weap-ki-focus";
export type NativeKiAbility="stunning-fist"|"ki-strike"|"quivering-palm";
const obligations={
  "stunning-fist":"native-prestrike-use-receipt-and-save",
  "ki-strike":"native-ki-strike-dr-qualification",
  "quivering-palm":"native-weekly-prestrike-and-delayed-receipt",
} as const;
/** Inspects a host-owned current build and combatant; no client-supplied proof
 * can declare a native runtime ready. This must never be used as a legal action. */
export function inspectKiFocusCandidate(build:CharacterBuild,actor:Combatant,attack:AttackProfile,ability:NativeKiAbility,inAntimagic:boolean){
  if(!Object.prototype.hasOwnProperty.call(obligations,ability)||inAntimagic!==false||actor.id!==build.id||actor.ownerId!==build.ownerId||!actor.ownerId||actor.kind!=="pc"||actor.activeTransformation||actor.meldedEquipment||
    attack.kind!=="melee"||attack.unarmed||attack.id!==actor.weaponItemId||actor.attacks.filter(a=>a.id===attack.id&&a.kind==="melee"&&!a.unarmed).length!==1)return {kind:"ineligible" as const};
  const inst=exactPrimaryWeaponInstance(build,attack.id),co=inst?.composition,parsed=inst?parseLegacyComposedId(inst.itemId):undefined;
  if(!inst||!co||!parsed||inst.campaignArtifact||!inst.identified||parsed.baseId!==co.baseId||parsed.enhancement!==co.enhancement||!Number.isInteger(co.enhancement)||co.enhancement<1||co.enhancement>5||
    co.specialAbilityIds.filter(x=>x===KI_FOCUS_ID).length!==1||parsed.specialAbilityIds.filter(x=>x===KI_FOCUS_ID).length!==1||inst.resolved?.weaponStats?.kind!=="melee")return {kind:"ineligible" as const};
  const base=getWeaponShard().find(x=>x.id===co.baseId),equipped=getCombatantEquipmentProfile(actor)?.items.filter(i=>i.slot==="weapon"&&i.instanceId===inst.instanceId&&i.itemId===attack.id);
  const proof=equipped?.[0]?.weaponV2Evidence;
  if(!base||base.attackKind!=="melee"||base.handedness==="unarmed"||base.handedness==="ammunition"||equipped?.length!==1||!proof||proof.canonicalItemId!==inst.itemId||proof.baseId!==co.baseId||proof.enhancement!==co.enhancement||proof.propertyIds.filter(x=>x===KI_FOCUS_ID).length!==1)return {kind:"ineligible" as const};
  const monk=classLevelOf(build,"monk");
  // Stunning Fist needs an actual selected feat, not monk class alone.
  const hasSource=ability==="stunning-fist"?actor.feats.includes("stunning-fist")&&build.feats.includes("stunning-fist"):ability==="ki-strike"?monk>=4:monk>=15;
  if(!hasSource)return {kind:"native-source-absent" as const};
  // No native use/DR/weekly delayed-state host exists. The only honest
  // positive result is a candidate awaiting that very implementation.
  return {kind:"requires-native-host" as const,ability,instanceId:inst.instanceId,obligation:obligations[ability],treatAsUnarmedOnlyForAbility:true,grantsAbility:false,canExecute:false};
}
