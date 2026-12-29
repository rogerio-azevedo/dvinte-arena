import {parseLegacyComposedId} from "@/lib/data/compendium/aliases";
import {NATIVE_THROWN_IDS,RETURNING_ID,THROWING_ID} from "@/lib/data/compendium/throwing-property";
import {getCatalogItem} from "@/lib/data/srd/items";
import {multiclassProficiencies} from "@/lib/game/multiclass";
import type {AttackProfile,CharacterBuild,Combatant,CombatState,Position} from "../types";
import {exactPrimaryWeaponInstance} from "./weapon-v2-runtime";
import {getCombatantEquipmentProfile} from "../wild-shape-equipment";
import {hasAntimagicSuppressionAt} from "../flight";
import {canAct,hasCondition} from "../conditions";
import {combatantElevationFeet,isCombatantAirborne} from "../terrain";

export interface WeaponThrowCertificate {
  version:"weapon-v12-throwing";instanceId:string;attackProfileId:string;baseId:string;enhancement:number;increment:number;returning:boolean;properties:string[];
}
export interface ArenaThrowingScope {version:"arena-sandbox-throw-v1";arenaId:string;stage:number;}
export function validArenaThrowingScope(scope:ArenaThrowingScope|undefined):scope is ArenaThrowingScope{
 return scope?.version==="arena-sandbox-throw-v1"&&typeof scope.arenaId==="string"&&scope.arenaId.length>0&&Number.isSafeInteger(scope.stage)&&scope.stage>0;
}
export function weaponThrowingEnabled(state:CombatState):boolean{return state.weaponThrowingPractice===true||validArenaThrowingScope(state.weaponThrowingArena);}
export interface InFlightWeapon{
  instanceId:string;itemId:string;attack:AttackProfile;origin:Position;landing:Position;
  launchElevation:number;launchRound:number;moved:boolean;launchMovedFeet:number;
}
const same=(a:readonly string[],b:readonly string[])=>a.length===b.length&&[...a].sort().join("|")===[...b].sort().join("|");
function configured(ids:readonly string[],baseId:string,nativeIncrement:number){
  if(!ids.length||ids.some(id=>id!==THROWING_ID&&id!==RETURNING_ID)||new Set(ids).size!==ids.length)return;
  const throwing=ids.includes(THROWING_ID),returning=ids.includes(RETURNING_ID);
  const increment=throwing?10:NATIVE_THROWN_IDS.has(baseId)?nativeIncrement:0;
  if(increment<=0||!throwing&&!returning)return;
  return {increment,returning};
}
export function buildThrowCertificate(build:CharacterBuild,itemId:string,kind:AttackProfile["kind"]):WeaponThrowCertificate|undefined{
  const inst=exactPrimaryWeaponInstance(build,itemId),p=inst?.composition,s=inst?.resolved?.weaponStats,parsed=inst&&parseLegacyComposedId(inst.itemId);
  if(!inst||!p||!s||!parsed||kind!=="melee"||s.kind!==kind||!Number.isInteger(p.enhancement)||p.enhancement<1||p.enhancement>5||
    parsed.baseId!==p.baseId||parsed.enhancement!==p.enhancement||!same(parsed.specialAbilityIds,p.specialAbilityIds??[]))return;
  const config=configured(p.specialAbilityIds??[],p.baseId,s.rangeIncrement);
  if(!config)return;
  const weapon=getCatalogItem(p.baseId),prof=multiclassProficiencies(build);
  if(!weapon||weapon.id!==p.baseId||weapon.slot!=="weapon"||weapon.twoHanded||weapon.proficiency==="exotic"||["gauntlet","unarmed-strike"].includes(p.baseId)||(build.classId==="monk"||build.classes?.some(c=>c.classId==="monk"))||
    !(weapon.proficiency==="simple"||prof.weaponProficiency==="martial"||prof.extraWeaponProficiencies.has(p.baseId)))return;
  return config?{version:"weapon-v12-throwing",instanceId:inst.instanceId,attackProfileId:itemId,baseId:p.baseId,enhancement:p.enhancement,properties:[...(p.specialAbilityIds??[])],...config}:undefined;
}
export function validThrowCertificate(actor:Combatant,attack:AttackProfile):WeaponThrowCertificate|undefined{
  const cert=attack.equipmentWeaponV12;
  if(!cert||cert.version!=="weapon-v12-throwing"||actor.weaponItemId!==attack.id||cert.attackProfileId!==attack.id||attack.kind!=="melee"||attack.twoHanded||attack.unarmed||actor.meldedEquipment||actor.activeTransformation||
    !Number.isInteger(cert.enhancement)||cert.enhancement<1||cert.enhancement>5||!Array.isArray(cert.properties))return;
  const bound=getCombatantEquipmentProfile(actor)?.items.filter(i=>i.slot==="weapon");
  if(bound?.length!==1||bound[0]?.itemId!==attack.id||bound[0].instanceId!==cert.instanceId)return;
  const proof=bound[0].weaponV7Evidence;
  if(!proof||proof.enhancement!==cert.enhancement||proof.baseId!==cert.baseId||proof.kind!=="melee"||!Array.isArray(proof.propertyIds)||proof.rangeIncrement!==attack.rangeIncrement)return;
  const parsed=parseLegacyComposedId(proof.canonicalItemId);
  if(!parsed||parsed.baseId!==cert.baseId||parsed.enhancement!==cert.enhancement||!same(parsed.specialAbilityIds,proof.propertyIds)||!same(cert.properties,proof.propertyIds))return;
  const config=configured(proof.propertyIds,cert.baseId,proof.rangeIncrement);
  return config?.increment===cert.increment&&config.returning===cert.returning?cert:undefined;
}
export function availableThrow(state:CombatState,actor:Combatant){
  if(!weaponThrowingEnabled(state)||actor.kind!=="pc"||actor.team!=="party"||actor.weaponInFlight||actor.attacks.length!==1||
    !canAct(actor)||actor.usedStandard||actor.usedFullRound||actor.attackSequence||hasCondition(actor,"prone")||hasCondition(actor,"grappled")||
    isCombatantAirborne(state.map,actor)||hasAntimagicSuppressionAt(state,actor))return;
  const attack=actor.attacks[0]!,cert=validThrowCertificate(actor,attack);
  if(cert&&state.weaponThrowingArena){
    // The online stage supports an exact, unambiguous primary physical object.
    if(!actor.ownerId||(actor.spareWeapons??[]).some(x=>x.itemId===attack.id)||(actor.droppedWeapons??[]).some(x=>x.itemId===attack.id))return;
  }
  return cert?{attack,cert}:undefined;
}
function unarmed(actor:Combatant):AttackProfile{
  const improved=actor.feats.includes("improved-unarmed-strike");
  return {id:"unarmed-strike",name:"Ataque desarmado",kind:"melee",damage:actor.size==="small"?"1d2":"1d3",damageType:"bludgeoning",critRange:20,critMultiplier:2,rangeIncrement:0,reachFeet:5,attackBonus:0,damageBonus:0,unarmed:true,light:true,defaultNonlethal:!improved};
}
export function dropOrLaunch(state:CombatState,actor:Combatant,attack:AttackProfile,cert:WeaponThrowCertificate,landing:Position):void{
  const receipt:InFlightWeapon={instanceId:cert.instanceId,itemId:attack.id,attack:structuredClone(attack),origin:{...actor.position},landing:{...landing},launchElevation:combatantElevationFeet(state.map,actor),launchRound:state.round,moved:false,launchMovedFeet:actor.movedFeet??0};
  actor.attacks=[unarmed(actor)];actor.weaponItemId="unarmed-strike";actor.weaponTwoHanded=false;
  actor.weaponThrownEmptyHand=true;
  if(cert.returning)actor.weaponInFlight=receipt;
  else putDown(actor,receipt,receipt.landing);
}
function putDown(actor:Combatant,receipt:InFlightWeapon,position:Position){
  actor.droppedWeapons=[...(actor.droppedWeapons??[]),{itemId:receipt.itemId,attack:receipt.attack,twoHanded:false,position:{...position},throwingInstanceId:receipt.instanceId}];
}
export function markThrownMovement(previous:CombatState,next:CombatState){
  if(!weaponThrowingEnabled(next))return;
  for(const actor of next.combatants){
    const receipt=actor.weaponInFlight,prior=previous.combatants.find(c=>c.id===actor.id);
    if(!receipt||!prior?.weaponInFlight)continue;
    if(prior.position.x!==actor.position.x||prior.position.y!==actor.position.y||combatantElevationFeet(previous.map,prior)!==combatantElevationFeet(next.map,actor)||
      (actor.movedFeet??0)>receipt.launchMovedFeet)receipt.moved=true;
  }
}
export function settleReturningAtTurnStart(state:CombatState,actor:Combatant):"caught"|"dropped"|undefined{
  const receipt=actor.weaponInFlight;
  if(!weaponThrowingEnabled(state)||!receipt||state.round<=receipt.launchRound)return;
  delete actor.weaponInFlight;
  const still=actor.position.x===receipt.origin.x&&actor.position.y===receipt.origin.y&&combatantElevationFeet(state.map,actor)===receipt.launchElevation;
  const landingSuppressed=hasAntimagicSuppressionAt(state,{position:receipt.landing,size:"small"});
  const canCatch=!landingSuppressed&&still&&!receipt.moved&&(actor.movedFeet??0)<=receipt.launchMovedFeet&&actor.weaponThrownEmptyHand&&actor.weaponItemId==="unarmed-strike"&&
    actor.attacks.length===1&&canAct(actor)&&!actor.activeTransformation&&!actor.meldedEquipment&&!hasCondition(actor,"grappled")&&!hasCondition(actor,"paralyzed")&&!hasAntimagicSuppressionAt(state,actor);
  if(canCatch){actor.attacks=[receipt.attack];actor.weaponItemId=receipt.itemId;actor.weaponTwoHanded=false;delete actor.weaponThrownEmptyHand;return "caught";}
  // SRD: failed catch drops in original throwing square. If the property itself
  // is suppressed at return time, the weapon stays at the impact square.
  putDown(actor,receipt,(landingSuppressed||hasAntimagicSuppressionAt(state,actor))?receipt.landing:receipt.origin);return "dropped";
}
