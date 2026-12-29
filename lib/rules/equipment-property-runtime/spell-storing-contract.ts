/** Private, unwired host contract. SRD 3.5 (OGL 1.0a), weapon property
 * ability-weap-spell-storing, pinned c7f30a0c. No tool/action/route may accept
 * these authority facts from the client. The host must derive them under the
 * same durable lock as the source slot, weapon instance and combat reducer.
 * This module does NOT cast, debit, persist or grant a live capability. */
import { z } from "zod";
import { parseLegacyComposedId } from "@/lib/data/compendium/aliases";
import { getWeaponShard, getSpellShard } from "@/lib/data/compendium/shards";
import type { InventoryItemInstance } from "@/lib/data/compendium/schema";
import type { Combatant } from "../types";
import { getCombatantEquipmentProfile } from "../wild-shape-equipment";
import { activeNegativeLevels } from "../negative-levels";

export const SPELL_STORING_ID = "ability-weap-spell-storing";
const SPELL = "shocking-grasp" as const; // Deliberate first pilot: exact prepared Wizard C1.
const id = z.string().min(1).max(256).refine(x=>x.trim()===x);
const chargeSchema=z.object({castId:id,entryId:id,sourceActorId:id,spellId:z.literal(SPELL),circle:z.literal(1),loadCasterLevel:z.number().int().positive()}).strict();
const hitSchema=z.object({hitId:id,runId:id,targetId:id,castId:id,weaponInstanceId:id,attackProfileId:id,deadlineAtMs:z.number().int().nonnegative().optional()}).strict();
const receiptSchema=z.object({opId:id,kind:z.enum(["load","offer","decline","discharge","transfer","retire"]),castId:id,hitId:id.optional(),fromActorId:id.optional(),fromOwnerId:id.optional(),toActorId:id.optional(),toOwnerId:id.optional(),retireReason:z.enum(["sell","destroy","account-removal"]).optional()}).strict();
export const SpellStoragePreviewSchema=z.object({
  version:z.literal("spell-storing-preview-v1"),scopeId:id,ownerId:id,actorId:id,instanceId:id,canonicalItemId:id,
  revision:z.number().int().nonnegative(),charge:chargeSchema.nullable(),pending:hitSchema.nullable(),receipts:z.array(receiptSchema),
}).strict().superRefine((s,ctx)=>{
  // Ledger receipts are append-only under the host lock. Reject truncated or
  // fabricated snapshots that would allow an earlier charge/hit to repeat.
  const errors:string[]=[];
  if(s.revision!==s.receipts.length||new Set(s.receipts.map(r=>r.opId)).size!==s.receipts.length) errors.push("revision/receipt mismatch");
  let loaded:string|null=null, pending:string|null=null,loadedBy:string|null=null,retired=false;
  const firstTransfer=s.receipts.find(r=>r.kind==="transfer");
  let currentActor=firstTransfer?.fromActorId??s.actorId,currentOwner=firstTransfer?.fromOwnerId??s.ownerId;
  const casts=new Set<string>(),hits=new Set<string>();
  for(const r of s.receipts){
    if(retired)errors.push("retired physical instance cannot reopen");
    if(r.kind==="load"){
      if(loaded||pending||r.hitId||casts.has(r.castId)) errors.push("invalid repeated load");
      casts.add(r.castId);loaded=r.castId;loadedBy=currentActor;
    } else if(r.kind==="offer"){
      if(!loaded||loaded!==r.castId||pending||!r.hitId||hits.has(r.hitId)) errors.push("invalid hit offer");
      if(r.hitId)hits.add(r.hitId);pending=r.hitId??null;
    } else if(r.kind==="transfer"){
      if(!loaded||loaded!==r.castId||pending||r.hitId||r.fromActorId!==currentActor||r.fromOwnerId!==currentOwner||
         !r.toActorId||!r.toOwnerId||r.toActorId===currentActor||r.toOwnerId===currentOwner||r.retireReason)errors.push("invalid custody transfer");
      currentActor=r.toActorId??"";currentOwner=r.toOwnerId??"";
    } else if(r.kind==="retire"){
      if(!loaded||loaded!==r.castId||pending||r.hitId||!r.retireReason)errors.push("invalid retirement");
      loaded=null;loadedBy=null;retired=true;
    } else {
      if(!loaded||loaded!==r.castId||!pending||pending!==r.hitId) errors.push("unpaired hit decision");
      pending=null;if(r.kind==="discharge"){loaded=null;loadedBy=null;}
    }
    if(r.kind!=="transfer"&&(r.fromActorId||r.fromOwnerId||r.toActorId||r.toOwnerId))errors.push("unexpected custody data");
    if(r.kind!=="retire"&&r.retireReason)errors.push("unexpected retirement");
  }
  if(currentActor!==s.actorId||currentOwner!==s.ownerId||(s.charge?.castId??null)!==loaded||(s.pending?.hitId??null)!==pending||
     (s.charge&&s.charge.sourceActorId!==loadedBy)||
     (s.pending&&(s.pending.castId!==loaded||s.pending.weaponInstanceId!==s.instanceId))) errors.push("invalid current charge or pending hit");
  if(errors.length) ctx.addIssue({code:"custom",message:errors[0]!});
});
export type SpellStoragePreview=z.infer<typeof SpellStoragePreviewSchema>;
export type StoredSpellPreview=z.infer<typeof chargeSchema>;
export type PendingSpellStorageHit=z.infer<typeof hitSchema>;
type Receipt=z.infer<typeof receiptSchema>;
/** INTERNAL server facts only, separately authenticated and GM-enabled. */
export type SpellStorageAuthority={scopeId:string;authenticatedUserId:string;actorId:string;gmPilotEnabled:boolean;isolatedMesaPreview:boolean};
export type InstanceEvidence={actor:Combatant;items:readonly InventoryItemInstance[]};
export type Operation={opId:string;expectedRevision:number};
type Rejection={ok:false;reason:string};
type Transition={ok:true;state:SpellStoragePreview;result:"applied"}|Rejection;
const reject=(reason:string):Rejection=>({ok:false,reason});

/** New exact primary manufactured melee instance, validated against the physical
 * inventory and combat projection. Never infer the property from display name. */
function exactWeapon(e:InstanceEvidence,instanceId:string):InventoryItemInstance|undefined{
  const a=e.actor, own=e.items.filter(i=>i.instanceId===instanceId), equipped=e.items.filter(i=>i.boundSlot==="weapon");
  const w=own[0], co=w?.composition, parsed=w?parseLegacyComposedId(w.itemId):undefined;
  if(a.kind!=="pc"||a.activeTransformation||a.meldedEquipment||!a.weaponItemId||own.length!==1||equipped.length!==1||equipped[0]!==w||
    !w||w.quantity!==1||w.boundSlot!=="weapon"||w.identified!==true||w.campaignArtifact||!co||!parsed||
    (a.weaponItemId!==w.itemId&&a.weaponItemId!==w.instanceId)||
    parsed.baseId!==co.baseId||parsed.enhancement!==co.enhancement||!Number.isInteger(co.enhancement)||co.enhancement<1||co.enhancement>5||
    co.specialAbilityIds.filter(x=>x===SPELL_STORING_ID).length!==1||parsed.specialAbilityIds.filter(x=>x===SPELL_STORING_ID).length!==1||w.resolved?.weaponStats?.kind!=="melee") return;
  const base=getWeaponShard().find(x=>x.id===co.baseId);
  if(!base||base.attackKind!=="melee"||base.handedness==="unarmed"||base.handedness==="ammunition") return;
  const item=getCombatantEquipmentProfile(a)?.items.filter(i=>i.slot==="weapon"&&i.instanceId===instanceId&&i.itemId===a.weaponItemId);
  const proof=item?.[0]?.weaponV2Evidence;
  if(item?.length!==1||!proof||proof.canonicalItemId!==w.itemId||proof.baseId!==co.baseId||proof.enhancement!==co.enhancement||
    proof.propertyIds.filter(x=>x===SPELL_STORING_ID).length!==1) return;
  if(a.attacks.filter(x=>x.id===a.weaponItemId&&x.kind==="melee"&&!x.unarmed).length!==1) return;
  return w;
}
function owner(auth:SpellStorageAuthority,e:InstanceEvidence):boolean{
  return auth.gmPilotEnabled===true&&auth.isolatedMesaPreview===true&&!!auth.scopeId&&!!auth.authenticatedUserId&&auth.actorId===e.actor.id&&e.actor.ownerId===auth.authenticatedUserId;
}
function ready(state:SpellStoragePreview,auth:SpellStorageAuthority,e:InstanceEvidence,op:Operation):Rejection|null{
  if(!SpellStoragePreviewSchema.safeParse(state).success||state.receipts.some(r=>r.kind==="retire")) return reject("invalid-ledger");
  if(!owner(auth,e)||auth.scopeId!==state.scopeId||auth.actorId!==state.actorId||auth.authenticatedUserId!==state.ownerId) return reject("owner-or-scope-required");
  if(!id.safeParse(op.opId).success||state.receipts.some(x=>x.opId===op.opId)) return reject("operation-id-replayed");
  if(op.expectedRevision!==state.revision) return reject("stale-revision");
  if(exactWeapon(e,state.instanceId)?.itemId!==state.canonicalItemId) return reject("weapon-instance-unavailable");
  return null;
}
function advance(s:SpellStoragePreview,receipt:Receipt,patch:Partial<Pick<SpellStoragePreview,"charge"|"pending">>):Transition {
  const next={...s,...patch,revision:s.revision+1,receipts:[...s.receipts,receipt]};
  return SpellStoragePreviewSchema.safeParse(next).success?{ok:true,state:next,result:"applied"}:reject("invalid-transition");
}
/** Host must prove record absence for this physical instance under its lock. A missing
 * projection, a legacy snapshot or a weapon transfer is NOT proof of absence. */
export function openEmptySpellStoragePreview(auth:SpellStorageAuthority,e:InstanceEvidence,instanceId:string,recordAbsentUnderLock:boolean):Transition{
  const w=exactWeapon(e,instanceId);
  if(recordAbsentUnderLock!==true)return reject("existing-or-unknown-ledger");
  if(!owner(auth,e)||!w)return reject("owner-or-weapon-required");
  const state={version:"spell-storing-preview-v1" as const,scopeId:auth.scopeId,ownerId:auth.authenticatedUserId,actorId:auth.actorId,instanceId,canonicalItemId:w.itemId,
    revision:0,charge:null,pending:null,receipts:[]};
  return SpellStoragePreviewSchema.safeParse(state).success?{ok:true,state,result:"applied"}:reject("invalid-instance");
}
/** This is a proof of the canonical cast, not permission to fake a slot debit.
 * Caller must obtain before/after from the real casting adapter without writing
 * either until storage and after actor can be committed atomically via CAS. */
export type SettledLoadCast={castId:string;entryId:string;spellId:string;circle:number;time:"standard";targetInstanceId:string;completedSuccessfully:boolean;componentsAndRestrictionsSettled:boolean;antimagicSuppressed:boolean;afterActor:Combatant};
function settledCharge(before:Combatant,cast:SettledLoadCast,instanceId:string):StoredSpellPreview|undefined{
  if(cast.spellId!==SPELL||cast.circle!==1||cast.time!=="standard"||cast.targetInstanceId!==instanceId||cast.completedSuccessfully!==true||cast.componentsAndRestrictionsSettled!==true||cast.antimagicSuppressed!==false)return;
  const spec=getSpellShard().find(s=>s.id===SPELL);
  if(!spec||spec.targeting.kind!=="target"||spec.castingTimePt!=="1 ação padrão"||spec.levelsByList.wizard!==1||spec.components.material||spec.components.focus||spec.components.divineFocus||spec.components.xpCost)return;
  const entries=before.preparedEntries??[], selected=entries.filter(e=>e.entryId===cast.entryId), entry=selected[0];
  const progs=before.casterProgressions?.filter(p=>p.listId==="wizard")??[], prog=progs[0];
  if(before.spellcasting!=="prepared"||selected.length!==1||!entry||entry.spellId!==SPELL||entry.circle!==1||entry.progressionId!=="wizard"||entry.spent||!entry.executable||entry.domainRestricted||entry.viaAnyspell||entry.preparedMetamagic||
    progs.length!==1||!prog||prog.caster!=="arcane"||prog.casting!=="prepared"||prog.spellAbility!=="int"||prog.maxUnlockedCircle<1||!Number.isInteger(prog.casterLevel)||prog.casterLevel<1||before.usedStandard||before.usedFullRound||before.pendingSpellCast)return;
  const after=cast.afterActor;
  if(after.spellcasting!==before.spellcasting||after.id!==before.id||after.ownerId!==before.ownerId||after.weaponItemId!==before.weaponItemId||!after.usedStandard||after.usedFullRound||after.pendingSpellCast)return;
  // Same semantics as the existing exact-prepared helper: one occurrence and,
  // if present, its legacy mirror; no spontaneous slot, no other occurrence.
  const expectedEntries=entries.map(e=>e.entryId===entry.entryId?{...e,spent:true}:e);
  let debitMirror=false;
  const expectedMirror=before.spells.map(e=>e.id===SPELL&&e.remaining>0&&!debitMirror?(debitMirror=true,{...e,remaining:e.remaining-1}):e);
  const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
  if(!same(after.preparedEntries,expectedEntries)||!same(after.spells,expectedMirror)||!same(after.spellSlots,before.spellSlots)||!same(after.casterProgressions,before.casterProgressions))return;
  const loadCasterLevel=Math.max(1,prog.casterLevel-activeNegativeLevels(before));
  const result={castId:cast.castId,entryId:entry.entryId,sourceActorId:before.id,spellId:SPELL,circle:1 as const,loadCasterLevel};
  return chargeSchema.safeParse(result).success?result:undefined;
}
export function settleSpellStorageLoad(state:SpellStoragePreview,auth:SpellStorageAuthority,e:InstanceEvidence,op:Operation,cast:SettledLoadCast):Transition{
  const err=ready(state,auth,e,op);if(err)return err;
  if(state.charge||state.pending)return reject("already-charged");
  const charge=settledCharge(e.actor,cast,state.instanceId);
  if(!charge||state.receipts.some(r=>r.castId===charge.castId))return reject("invalid-or-replayed-cast");
  return advance(state,{opId:op.opId,kind:"load",castId:charge.castId},{charge});
}
/** Canonical landed strike evidence, never reconstructed from a client log or raw
 * damage before RD/mitigation. Temporary HP consumption counts if host confirms
 * damage reached the creature. No offer on a miss, no-damage hit or object. */
export type SettledWeaponHit={hitId:string;runId:string;targetId:string;weaponInstanceId:string;attackProfileId:string;actorId:string;landed:boolean;damageAfterMitigation:number;
  actualCreature:boolean;targetEligibleAfterHit:boolean;antimagicSuppressed:boolean;continuationHeld:boolean;deadlineAtMs?:number};
export function offerSpellStorageDischarge(state:SpellStoragePreview,auth:SpellStorageAuthority,e:InstanceEvidence,op:Operation,hit:SettledWeaponHit):Transition{
  const err=ready(state,auth,e,op);if(err)return err;
  const charge=state.charge;
  if(!charge||state.pending||hit.weaponInstanceId!==state.instanceId||hit.attackProfileId!==e.actor.weaponItemId||hit.actorId!==state.actorId||hit.targetId===state.actorId||
    hit.landed!==true||!Number.isInteger(hit.damageAfterMitigation)||hit.damageAfterMitigation<=0||hit.actualCreature!==true||hit.targetEligibleAfterHit!==true||hit.antimagicSuppressed!==false||hit.continuationHeld!==true||
    state.receipts.some(r=>r.hitId===hit.hitId))return reject("ineligible-or-replayed-hit");
  const pending={hitId:hit.hitId,runId:hit.runId,targetId:hit.targetId,castId:charge.castId,weaponInstanceId:hit.weaponInstanceId,attackProfileId:hit.attackProfileId,...(hit.deadlineAtMs!==undefined?{deadlineAtMs:hit.deadlineAtMs}:{})};
  return advance(state,{opId:op.opId,kind:"offer",castId:charge.castId,hitId:hit.hitId},{pending});
}
export function declineSpellStorageDischarge(state:SpellStoragePreview,auth:SpellStorageAuthority,e:InstanceEvidence,op:Operation,hitId:string):Transition{
  const err=ready(state,auth,e,op);if(err)return err;
  if(!state.pending||state.pending.hitId!==hitId||!state.charge)return reject("pending-hit-required");
  return advance(state,{opId:op.opId,kind:"decline",castId:state.charge.castId,hitId},{pending:null});
}
/** Plan only: the held hit supplies its target. This is explicitly an item cast,
 * no new touch attack/crit/slot/action. The source caster level at loading is a
 * fact, not a claim about the discharge CL/DC; the host must settle that policy
 * before enabling this preview. RM and energy resistance remain mandatory. */
export function planSpellStorageDischarge(state:SpellStoragePreview,auth:SpellStorageAuthority,e:InstanceEvidence,op:Operation,hitId:string,stillEligible:boolean,antimagicSuppressed:boolean){
  const err=ready(state,auth,e,op);if(err)return err;
  if(!state.pending||!state.charge||state.pending.hitId!==hitId||stillEligible!==true||antimagicSuppressed!==false)return reject("pending-hit-required");
  return {ok:true as const,source:"item" as const,spellId:SPELL,instanceId:state.instanceId,hitId,runId:state.pending.runId,targetId:state.pending.targetId,
    castId:state.charge.castId,loadCasterLevel:state.charge.loadCasterLevel,actionCost:"free" as const,requiresSpellResistance:true,requiresEnergyMitigation:true,
    requiresAdditionalAttackRoll:false,spendSourceSlot:false};
}
export type SettledItemCast={hitId:string;runId:string;targetId:string;instanceId:string;castId:string;spellId:string;attemptedAsItem:boolean;actionCost:"free";additionalAttackRoll:boolean;sourceSlotSpent:boolean;
  hostCasterLevelPolicySettled:boolean;spellResistanceAndMitigationSettled:boolean;outcome:"applied"|"resisted"|"immune";};
/** Consume exactly once only with a canonical completed item cast receipt. A
 * resisted/immune spell was still cast. Never call on a refused/blocked attempt.
 * The same host transaction commits the effect, storage update and unblocks hit. */
export function settleSpellStorageDischarge(state:SpellStoragePreview,auth:SpellStorageAuthority,e:InstanceEvidence,op:Operation,cast:SettledItemCast,stillEligible:boolean,antimagicSuppressed:boolean):Transition{
  const plan=planSpellStorageDischarge(state,auth,e,op,cast.hitId,stillEligible,antimagicSuppressed);
  if(!plan.ok)return plan;
  if(cast.runId!==plan.runId||cast.targetId!==plan.targetId||cast.instanceId!==plan.instanceId||cast.castId!==plan.castId||cast.spellId!==plan.spellId||
    cast.attemptedAsItem!==true||cast.actionCost!=="free"||cast.additionalAttackRoll!==false||cast.sourceSlotSpent!==false||cast.hostCasterLevelPolicySettled!==true||cast.spellResistanceAndMitigationSettled!==true||
    !["applied","resisted","immune"].includes(cast.outcome))return reject("invalid-item-cast-receipt");
  return advance(state,{opId:op.opId,kind:"discharge",castId:plan.castId,hitId:plan.hitId},{charge:null,pending:null});
}
/** The weapon reveals the stored spell name to its wielder; no source entry,
 * caster level, hit target/HP or foreign private data are projected. */
export function projectSpellStoragePreviewForOwner(state:SpellStoragePreview,auth:SpellStorageAuthority,e:InstanceEvidence){
  if(!SpellStoragePreviewSchema.safeParse(state).success||!owner(auth,e)||auth.scopeId!==state.scopeId||auth.actorId!==state.actorId||auth.authenticatedUserId!==state.ownerId||
    exactWeapon(e,state.instanceId)?.itemId!==state.canonicalItemId)return undefined;
  return {instanceId:state.instanceId,storedSpellId:state.charge?.spellId??null,storedSpellNamePt:state.charge?"Toque Chocante":null,pendingHitId:state.pending?.hitId??null};
}

/** Custody changes happen outside combat; caller authenticates both parties
 * and the exact unequipped instance under the same campaign/hero/ledger lock. */
export function settleSpellStorageCustody(state:SpellStoragePreview,op:Operation,source:{actorId:string;ownerId:string;instanceId:string;canonicalItemId:string},destination:
 {kind:"transfer";actorId:string;ownerId:string}|{kind:"retire";reason:"sell"|"destroy"|"account-removal"}):Transition{
  if(!SpellStoragePreviewSchema.safeParse(state).success||!state.charge||state.pending||state.revision!==op.expectedRevision||
    !id.safeParse(op.opId).success||state.receipts.some(r=>r.opId===op.opId)||source.actorId!==state.actorId||source.ownerId!==state.ownerId||
    source.instanceId!==state.instanceId||source.canonicalItemId!==state.canonicalItemId)return reject("custody-unavailable");
  const receipt:Receipt=destination.kind==="transfer"?{kind:"transfer",opId:op.opId,castId:state.charge.castId,
    fromActorId:source.actorId,fromOwnerId:source.ownerId,toActorId:destination.actorId,toOwnerId:destination.ownerId}:
    {kind:"retire",opId:op.opId,castId:state.charge.castId,retireReason:destination.reason};
  const next={...state,revision:state.revision+1,receipts:[...state.receipts,receipt],
    ...(destination.kind==="transfer"?{actorId:destination.actorId,ownerId:destination.ownerId}:{charge:null,pending:null})};
  return SpellStoragePreviewSchema.safeParse(next).success?{ok:true,state:next,result:"applied"}:reject("invalid-custody-transition");
}
