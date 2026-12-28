/**
 * Private, pure verification contract for a future Mesa prebuff host.
 * This module neither authorizes casting nor persists, mints or signs receipts.
 * The caller MUST obtain a cast event from authoritative campaign/session storage
 * (never the client, vitals JSON alone, or an unverified MCP request).
 * No engine ingress calls this yet; no host flags or spell badges change.
 */
import type { ActiveEffect,AttackProfile,CombatAction,Combatant } from "../types";
import {ALIGN_WEAPON_POLES,alignWeaponInstance,alignWeaponError,alignedWeaponDrTags,type WeaponAlignment} from "./align-weapon-runtime";

export interface MesaAlignWeaponCastProof {
  version:1;
  campaignId:string;
  sessionId:string;
  heroId:string;
  ownerUserId:string;
  castId:string;
  effectId:string;
  preparedEntryId:string;
  instanceId:string;
  alignment:WeaponAlignment;
  casterLevel:number;
  castAtSeconds:number;
  expiresAtSeconds:number;
  source:"scene-normal-cleric-c2";
}

/** Private metadata proposed for the future writer; not added to the public
 * ActiveEffect type or accepted from a client. The same transaction must bind
 * this snapshot to the authoritative event. */
export interface MesaAlignWeaponEffectBinding {
  version:1;
  campaignId:string;
  sessionId:string;
  castId:string;
  preparedEntryId:string;
}
type BoundAlignWeaponEffect=ActiveEffect & {mesaAlignWeaponReceipt?:MesaAlignWeaponEffectBinding};

export interface MesaAlignWeaponApplication {
  campaignId:string;
  sessionId:string;
  heroId:string;
  ownerUserId:string;
  /** Canonical shared game clock, including combat time, not wall time or local round index. */
  elapsedSeconds:number;
  actor:Combatant;
  attack:AttackProfile;
  inAntimagic:boolean;
}

type RejectReason="missing-authoritative-proof"|"scope"|"invalid-source"|"expired"|"slot"|"instance"|"effect"|"antimagic";
export type MesaAlignWeaponApplicationResult=
  | {ok:true;alignmentTags:readonly WeaponAlignment[];remainingSeconds:number;castId:string}
  | {ok:false;reason:RejectReason;alignmentTags:readonly []};
const deny=(reason:RejectReason):MesaAlignWeaponApplicationResult=>({ok:false,reason,alignmentTags:[]});
const nonEmpty=(v:string)=>typeof v==="string"&&v.trim().length>0;
const whole=(v:number)=>Number.isSafeInteger(v)&&v>=0;

function isExactEffect(effect:ActiveEffect,proof:MesaAlignWeaponCastProof,budget:number):boolean{
  const total=proof.casterLevel*60;
  const seconds=effect.remainingSeconds,rounds=effect.remainingRounds;
  const binding=(effect as BoundAlignWeaponEffect).mesaAlignWeaponReceipt;
  return binding?.version===1&&binding.campaignId===proof.campaignId&&binding.sessionId===proof.sessionId&&
    binding.castId===proof.castId&&binding.preparedEntryId===proof.preparedEntryId&&
    effect.id===proof.effectId&&effect.sourceActorId===proof.heroId&&
    effect.effectSpecId===`spell:align-weapon:${proof.instanceId}`&&effect.alignedWeapon?.instanceId===proof.instanceId&&
    effect.alignedWeapon.alignment===proof.alignment&&effect.casterLevel===proof.casterLevel&&
    effect.durationKind==="minutes"&&effect.durationSeconds===total&&effect.durationRounds===total/6&&
    typeof seconds==="number"&&whole(seconds)&&seconds>0&&seconds<=budget&&
    typeof rounds==="number"&&whole(rounds)&&rounds===Math.ceil(seconds/6)&&
    effect.dispellable===true&&effect.school==="transmutation"&&!effect.metamagic&&!effect.isPersistentSpell&&
    effect.conditions.length===0;
}

/**
 * Validates application only. A valid result carries an alignment DR bypass
 * qualifier, never Holy/Unholy damage nor an automatic cast permission.
 * No effect is re-created; both the clock and the persisted effect must remain
 * live. Cross-session or old-day carry, duplicates and changed equipment fail
 * closed. A distinct future writer must enforce exactly-once slot spend and
 * establish the authoritative cast proof in the same CAS/ACL transaction.
 */
export function verifyMesaAlignWeaponApplication(
  input:MesaAlignWeaponApplication,
  authoritativeProof:MesaAlignWeaponCastProof|undefined,
):MesaAlignWeaponApplicationResult{
  const p=authoritativeProof;
  if(!p)return deny("missing-authoritative-proof");
  const {actor}=input;
  if(![p.campaignId,p.sessionId,p.heroId,p.ownerUserId,input.campaignId,input.sessionId,input.heroId,input.ownerUserId].every(nonEmpty)||
      p.campaignId!==input.campaignId||p.sessionId!==input.sessionId||p.heroId!==input.heroId||
      actor.id!==p.heroId||p.ownerUserId!==input.ownerUserId||actor.ownerId!==p.ownerUserId||actor.team!=="party")return deny("scope");
  if(p.version!==1||p.source!=="scene-normal-cleric-c2"||![p.castId,p.effectId,p.preparedEntryId,p.instanceId].every(nonEmpty)||
      !ALIGN_WEAPON_POLES.includes(p.alignment)||!whole(p.casterLevel)||p.casterLevel<3||
      !whole(p.castAtSeconds)||!whole(p.expiresAtSeconds)||!whole(input.elapsedSeconds)||
      p.expiresAtSeconds-p.castAtSeconds!==p.casterLevel*60||input.elapsedSeconds<p.castAtSeconds)return deny("invalid-source");
  const budget=p.expiresAtSeconds-input.elapsedSeconds;
  if(budget<=0)return deny("expired");
  const entries=actor.preparedEntries?.filter(e=>e.entryId===p.preparedEntryId)??[];
  const entry=entries[0];
  if(entries.length!==1||!entry||!entry.spent||entry.spellId!=="align-weapon"||entry.circle!==2||entry.progressionId!=="cleric"||
      entry.domainRestricted||entry.viaAnyspell||entry.preparedMetamagic)return deny("slot");
  const item=alignWeaponInstance(actor,input.attack);
  if(!item||item.instanceId!==p.instanceId)return deny("instance");
  const effects=(actor.activeEffects??[]).filter(e=>e.alignedWeapon?.instanceId===p.instanceId||e.effectSpecId===`spell:align-weapon:${p.instanceId}`);
  if(effects.length!==1||!isExactEffect(effects[0]!,p,budget))return deny("effect");
  if(input.inAntimagic)return deny("antimagic");
  const tags=alignedWeaponDrTags(actor,input.attack,false);
  if(tags.length!==1||tags[0]!==p.alignment)return deny("effect");
  return {ok:true,alignmentTags:tags,remainingSeconds:Math.min(budget,effects[0]!.remainingSeconds!),castId:p.castId};
}

/**
 * Stage a private cast event only from an exact engine before/after transition.
 * The caller must be inside the authorized Mesa CAS transaction: this is not
 * a writer or proof of database persistence. No public host calls it yet.
 */
export function stageMesaAlignWeaponCast(input: {
  campaignId:string;sessionId:string;ownerUserId:string;castId:string;
  before:Combatant;after:Combatant;action:CombatAction;
  previousSeconds:number;elapsedSeconds:number;
}):{proof:MesaAlignWeaponCastProof;actor:Combatant}|null{
  const {before,after,action}=input;
  if(![input.campaignId,input.sessionId,input.ownerUserId,input.castId].every(nonEmpty)||
      before.id!==after.id||before.ownerId!==input.ownerUserId||after.ownerId!==input.ownerUserId||
      before.team!=="party"||after.team!=="party"||action.actorId!==before.id||
      action.type!=="cast"||action.spellId!=="align-weapon"||alignWeaponError(before,action)||
      !whole(input.previousSeconds)||!whole(input.elapsedSeconds)||input.elapsedSeconds!==input.previousSeconds+6)return null;
  const spell=before.preparedEntries?.find(e=>e.entryId===action.preparedEntryId);
  const cl=before.casterProgressions?.find(p=>p.listId==="cleric"&&p.caster==="divine"&&p.casting==="prepared")?.casterLevel;
  if(!spell||!cl||!whole(cl)||cl<3)return null;
  const beforeEntries=before.preparedEntries??[],afterEntries=after.preparedEntries??[];
  // No other slot may change or disappear during this transition.
  if(beforeEntries.length!==afterEntries.length||new Set(beforeEntries.map(e=>e.entryId)).size!==beforeEntries.length||
      new Set(afterEntries.map(e=>e.entryId)).size!==afterEntries.length||
      !beforeEntries.every(e=> {
        const next=afterEntries.find(a=>a.entryId===e.entryId);
        return next&&JSON.stringify({...e,spent:e.entryId===spell.entryId?true:e.spent})===JSON.stringify(next);
      }))return null;
  const actor=structuredClone(after);
  const oldIds=new Set((before.activeEffects??[]).map(e=>e.id));
  const effects=(actor.activeEffects??[]).filter(e=>e.alignedWeapon?.instanceId===action.targetWeaponInstanceId);
  if(effects.length!==1||oldIds.has(effects[0]!.id)||!action.weaponAlignment||!action.targetWeaponInstanceId)return null;
  const effect=effects[0]! as BoundAlignWeaponEffect;
  if(effect.mesaAlignWeaponReceipt)return null;
  const proof:MesaAlignWeaponCastProof={version:1,source:"scene-normal-cleric-c2",campaignId:input.campaignId,
    sessionId:input.sessionId,ownerUserId:input.ownerUserId,heroId:actor.id,castId:input.castId,effectId:effect.id,
    preparedEntryId:spell.entryId,instanceId:action.targetWeaponInstanceId,alignment:action.weaponAlignment,casterLevel:cl,
    castAtSeconds:input.elapsedSeconds,expiresAtSeconds:input.elapsedSeconds+cl*60};
  effect.mesaAlignWeaponReceipt={version:1,campaignId:proof.campaignId,sessionId:proof.sessionId,castId:proof.castId,preparedEntryId:proof.preparedEntryId};
  const attack=actor.attacks.find(a=>a.id===actor.weaponItemId);
  if(!attack||effect.remainingSeconds!==cl*60||!verifyMesaAlignWeaponApplication({...input,heroId:actor.id,actor,attack,inAntimagic:false},proof).ok)return null;
  return {proof,actor};
}
