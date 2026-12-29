/** Arena Sandbox PvE stage witness. Combat JSON is the only mutable custody
 * state; the participant's isolated build remains the exact physical receipt.
 * No local practice flag, shared inventory writes, or production migrations. */
import type {ArenaRecord} from "../models";
import type {CombatState,CharacterBuild,Combatant,AttackProfile} from "@/lib/rules/types";
import {validArenaThrowingScope,type ArenaThrowingScope} from "@/lib/rules/equipment-property-runtime/weapon-v12-throwing";
import {exactPrimaryWeaponInstance} from "@/lib/rules/equipment-property-runtime/weapon-v2-runtime";

type Scope=Pick<ArenaRecord,"id"|"stage"|"progressionPolicy"|"mode">;
const supported=(r:Scope)=>r.progressionPolicy==="sandbox"&&r.mode==="multiplayer";
export function freshArenaThrowingScope(r:Scope):ArenaThrowingScope|undefined{
 return supported(r)?{version:"arena-sandbox-throw-v1",arenaId:r.id,stage:r.stage}:undefined;
}
export function arenaThrowingScopeMatches(r:Scope,s:CombatState):boolean{
 const c=s.weaponThrowingArena;
 return validArenaThrowingScope(c)&&supported(r)&&c.arenaId===r.id&&c.stage===r.stage&&!s.weaponThrowingPractice;
}
export function startArenaThrowingScope(r:Scope,s:CombatState,prior?:CombatState):CombatState{
 if(!supported(r)||s.weaponThrowingPractice||s.weaponThrowingArena)return s;
 if(prior&&!arenaThrowingScopeMatches({...r,stage:r.stage-1},prior))return s;
 const scope=freshArenaThrowingScope(r);
 return scope?{...s,weaponThrowingArena:scope}:s;
}
function receiptAttack(a:Combatant):AttackProfile[]{
 return [...(a.weaponInFlight?[a.weaponInFlight.attack]:[]),...(a.droppedWeapons??[]).filter(w=>w.throwingInstanceId!==undefined).map(w=>w.attack)];
}
function receiptMatches(build:CharacterBuild,a:Combatant,attack:AttackProfile):boolean{
 const cert=attack.equipmentWeaponV12;
 if(!cert||cert.attackProfileId!==attack.id||a.ownerId!==build.ownerId||a.id!==build.id)return false;
 const instance=exactPrimaryWeaponInstance(build,attack.id);
 return Boolean(instance&&instance.instanceId===cert.instanceId&&instance.itemId===attack.id);
}
/** Validate every outstanding thrown object against immutable server participant
 * snapshot. Fail closed instead of inventing merges with transformation. */
export function validateArenaThrowingCustody(r:Scope,s:CombatState,builds:CharacterBuild[]):boolean{
 if(!s.weaponThrowingArena)return !s.weaponThrowingPractice&&s.combatants.every(a=>!a.weaponInFlight&&!a.droppedWeapons?.some(w=>w.throwingInstanceId!==undefined));
 if(!arenaThrowingScopeMatches(r,s))return false;
 for(const a of s.combatants){
  const away=receiptAttack(a);
  if(!away.length){if(a.weaponThrownEmptyHand)return false;continue;}
  const build=builds.find(b=>b.id===a.id&&b.ownerId===a.ownerId);
  if(!build||a.kind!=="pc"||a.team!=="party"||a.activeTransformation||a.meldedEquipment||away.length!==1)return false;
  const attack=away[0]!,cert=attack.equipmentWeaponV12;
  if(!cert||!receiptMatches(build,a,attack)||(a.droppedWeapons??[]).some(w=>w.throwingInstanceId!==undefined&&w.throwingInstanceId!==cert.instanceId)||a.weaponInFlight&&(a.weaponInFlight.instanceId!==cert.instanceId||a.weaponInFlight.itemId!==attack.id))return false;
  if(a.attacks.some(x=>x.id===attack.id||x.equipmentWeaponV12?.instanceId===cert.instanceId)||
    a.spareWeapons?.some(x=>x.itemId===attack.id||x.attack.equipmentWeaponV12?.instanceId===cert.instanceId))return false;
 }
 return true;
}
/** Only after PvE victory, the arena's staging area recovers its exact item.
 * Before victory combat state is untouched. Defeat never moves inventory.
 * A subsequent stage starts from the same isolated build, not a minted copy. */
export function settleArenaThrowingVictory(r:Scope,s:CombatState,builds:CharacterBuild[]):CombatState{
 if(!arenaThrowingScopeMatches(r,s)||s.status!=="party_won")return s;
 if(!validateArenaThrowingCustody(r,s,builds))throw Error("Custódia de arma arremessada inconsistente.");
 if(!s.combatants.some(a=>receiptAttack(a).length))return s;
 const next=structuredClone(s);
 for(const a of next.combatants){
  const away=receiptAttack(a);
  if(!away.length)continue;
  const attack=away[0]!;
  delete a.weaponInFlight;
  a.droppedWeapons=(a.droppedWeapons??[]).filter(w=>w.throwingInstanceId!==attack.equipmentWeaponV12!.instanceId);
  // Between stages the same item returns to its isolated equipment slot;
  // there is no combat action or extra strike on a completed encounter.
  if(a.weaponThrownEmptyHand&&a.weaponItemId==="unarmed-strike"&&a.hp>0&&!a.activeTransformation){
   a.attacks=[attack];a.weaponItemId=attack.id;a.weaponTwoHanded=false;delete a.weaponThrownEmptyHand;
  }else {a.spareWeapons=[...(a.spareWeapons??[]),{itemId:attack.id,attack,twoHanded:false,ready:true}];delete a.weaponThrownEmptyHand;}
  next.log.push({type:"info",actorId:a.id,tag:"arena-throwing-victory-recovery",message:"Após vencer, a arena recolhe a mesma arma arremessada para a próxima etapa."});
 }
 return next;
}
