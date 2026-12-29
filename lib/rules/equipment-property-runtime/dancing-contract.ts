/** Private Dancing SRD 3.5 lifecycle contract only. Not a legal action, public
 * schema, persisted inventory writer or attack engine. Source: pinned
 * c7f30a0c, ability-weap-dancing. Reasons for limited scope in plan. */
import {z} from "zod";
import {parseLegacyComposedId} from "@/lib/data/compendium/aliases";
import {getWeaponShard} from "@/lib/data/compendium/shards";
import type {AttackProfile,Combatant,Position} from "../types";
import type {InventoryItemInstance} from "@/lib/data/compendium/schema";
import {getCombatantEquipmentProfile} from "../wild-shape-equipment";
export const DANCING_ID="ability-weap-dancing";
const id=z.string().min(1).max(256);
const round=z.number().int().positive();
const position=z.object({x:z.number().int().nonnegative(),y:z.number().int().nonnegative()}).strict();
const receipt=z.object({operationId:id,kind:z.enum(["launch","strike","idle","retrieve","drop","cancel"]),round,instanceId:id}).strict();
const strikeData=z.object({attackId:id,baseId:id,bab:z.number().int().min(0).max(20),enhancement:z.number().int().min(1).max(5),damageDice:z.string().regex(/^\d+d\d+$/),damageType:z.enum(["slashing","piercing","bludgeoning"]),critRange:z.number().int().min(1).max(20),critMultiplier:z.number().int().min(2).max(4),reachFeet:z.literal(5)}).strict();
export const DancingLedgerSchema=z.object({
 version:z.literal("dancing-preview-v1"),scopeId:id,runId:id,ownerId:id,actorId:id,instanceId:id,canonicalItemId:id,revision:z.number().int().nonnegative(),
 phase:z.enum(["dancing","retrieved","dropped","cancelled"]),launchRound:round,lastRound:round.optional(),roundsCompleted:z.number().int().min(0).max(4),cooldownUntilRound:round.optional(),position:position,
 weapon:strikeData,receipts:z.array(receipt)
}).strict().superRefine((s,ctx)=>{
 const fail=(message:string)=>ctx.addIssue({code:"custom",message});
 if(s.revision!==s.receipts.length||s.receipts[0]?.kind!=="launch"||s.receipts[0]?.round!==s.launchRound||new Set(s.receipts.map(r=>r.operationId)).size!==s.receipts.length||s.receipts.some(r=>r.instanceId!==s.instanceId))return fail("invalid receipt history");
 let phase:"dancing"|"retrieved"|"dropped"|"cancelled"="dancing",completed=0,last:number|undefined,cooldown:number|undefined,needDrop=false;
 for(const r of s.receipts.slice(1)){
  if(phase!=="dancing")return fail("no transition after custody finalization");
  if(r.kind==="strike"||r.kind==="idle"){
   if(needDrop||r.round!==s.launchRound+completed)return fail("duplicate/skipped round");
   completed++;last=r.round;needDrop=completed===4;
  }else if(r.kind==="drop"){
   if(!needDrop||r.round!==last)return fail("drop not paired with fourth round");phase="dropped";
  }else if(r.kind==="cancel"){
   if(needDrop||r.round<(last??s.launchRound))return fail("invalid cancelled boundary");phase="cancelled";
  }else if(r.kind==="retrieve"){
   if(needDrop||r.round<(last??s.launchRound)||r.round>s.launchRound+completed)return fail("retrieval outside held turn");
   phase="retrieved";cooldown=r.round+4;
  }else return fail("duplicate launch");
 }
 if(needDrop&&phase==="dancing")return fail("fourth round must atomically drop");
 if(s.phase!==phase||s.roundsCompleted!==completed||s.lastRound!==last||s.cooldownUntilRound!==cooldown)return fail("current custody does not match receipts");
});
export type DancingLedger=z.infer<typeof DancingLedgerSchema>;
type Authority={ownerId:string;actorId:string;scopeId:string;runId:string;authorizedHost:boolean;isolatedPractice:boolean};
type Context={actor:Combatant;items:readonly InventoryItemInstance[];round:number;ownerTurn:boolean;antimagic:boolean;opId:string};
type Reject={ok:false;reason:string};
type Success={ok:true;ledger:DancingLedger};
const refuse=(reason:string):Reject=>({ok:false,reason});
const safe=(s:DancingLedger):Success|Reject=>DancingLedgerSchema.safeParse(s).success?{ok:true,ledger:s}:refuse("invalid-ledger-transition");
function authorized(auth:Authority,c:Context){
 return auth.authorizedHost===true&&auth.isolatedPractice===true&&c.ownerTurn===true&&c.antimagic===false&&c.actor.kind==="pc"&&c.actor.ownerId===auth.ownerId&&c.actor.id===auth.actorId&&Number.isSafeInteger(c.round)&&c.round>0&&!!c.opId;
}
function exactWeapon(c:Context,instanceId:string):{item:InventoryItemInstance;attack:AttackProfile}|undefined{
 const equipped=c.items.filter(i=>i.boundSlot==="weapon"),item=equipped[0],co=item?.composition,parsed=item&&parseLegacyComposedId(item.itemId);
 if(equipped.length!==1||item.instanceId!==instanceId||item.quantity!==1||!item.identified||item.campaignArtifact||!co||!parsed||!["medium","small"].includes(c.actor.size)||
  c.items.filter(i=>i.instanceId===instanceId).length!==1||co.specialAbilityIds.length!==1||co.specialAbilityIds[0]!==DANCING_ID||parsed.specialAbilityIds.length!==1||parsed.specialAbilityIds[0]!==DANCING_ID||
  parsed.baseId!==co.baseId||parsed.enhancement!==co.enhancement||!Number.isInteger(co.enhancement)||co.enhancement<1||co.enhancement>5||
  item.resolved?.weaponStats?.kind!=="melee"||c.actor.weaponItemId!==item.itemId&&c.actor.weaponItemId!==item.instanceId||c.actor.activeTransformation||c.actor.meldedEquipment)return;
 const base=getWeaponShard().find(w=>w.id===co.baseId);
 if(!base||base.attackKind!=="melee"||base.handedness==="unarmed"||base.handedness==="ammunition"||item.resolved.twoHanded)return;
 const attacks=c.actor.attacks.filter(a=>a.id===c.actor.weaponItemId),attack=attacks[0],profile=getCombatantEquipmentProfile(c.actor)?.items.filter(i=>i.slot==="weapon"&&i.instanceId===instanceId&&i.itemId===attack?.id);
 const proof=profile?.[0]?.weaponV2Evidence;
 if(attacks.length!==1||!attack||attack.kind!=="melee"||attack.unarmed||attack.twoHanded||attack.reachFeet!==5||attack.equipmentPhysicalInstanceId!==instanceId||
  profile?.length!==1||!proof||proof.canonicalItemId!==item.itemId||proof.baseId!==co.baseId||proof.enhancement!==co.enhancement||proof.propertyIds.length!==1||proof.propertyIds[0]!==DANCING_ID)return;
 return {item,attack};
}
/** Verify host removed the canonical item from all held inventories/profiles
 * while it dances. Physical inventory custody remains a future host writer,
 * not a property of this detached reducer. */
export function dancingHandDoesNotHold(c:Combatant,s:Pick<DancingLedger,"instanceId"|"canonicalItemId"|"weapon">){
 const matches=(a:AttackProfile)=>a.id===s.weapon.attackId||a.equipmentPhysicalInstanceId===s.instanceId;
 return c.weaponItemId!==s.weapon.attackId&&c.weaponItemId!==s.canonicalItemId&&c.weaponItemId!==s.instanceId&&
  !c.attacks.some(matches)&&!c.spareWeapons?.some(w=>matches(w.attack))&&!c.droppedWeapons?.some(w=>matches(w.attack));
}
export function beginDancing(auth:Authority,before:Context,instanceId:string,after:Combatant,recordAbsentUnderLock:boolean):Success|Reject{
 if(recordAbsentUnderLock!==true||!authorized(auth,before)||before.actor.usedStandard||before.actor.usedFullRound||before.actor.attackSequence||
  !Number.isSafeInteger(before.actor.bab)||before.actor.bab<0||before.actor.bab>20||after.id!==before.actor.id||after.ownerId!==before.actor.ownerId||!after.usedStandard||after.usedFullRound)return refuse("activation-or-host-required");
 const exact=exactWeapon(before,instanceId);if(!exact)return refuse("weapon-instance-required");
 const {item,attack}=exact;
 if(!["slashing","piercing","bludgeoning"].includes(attack.damageType))return refuse("unsupported-damage");
 const stats=item.resolved!.weaponStats!,damageDice=before.actor.size==="small"?stats.damageSmall:stats.damageMedium;
 if(attack.damage!==damageDice||stats.damageType!==attack.damageType)return refuse("unverified-weapon-size-or-damage");
 const weapon={attackId:attack.id,baseId:item.composition!.baseId,bab:before.actor.bab,enhancement:item.composition!.enhancement,damageDice,damageType:attack.damageType as "slashing"|"piercing"|"bludgeoning",
  critRange:stats.critRange,critMultiplier:stats.critMultiplier,reachFeet:5 as const};
 const ledger:DancingLedger={version:"dancing-preview-v1",scopeId:auth.scopeId,runId:auth.runId,ownerId:auth.ownerId,actorId:auth.actorId,instanceId,canonicalItemId:item.itemId,revision:1,phase:"dancing",launchRound:before.round,roundsCompleted:0,position:{...before.actor.position},weapon,
  receipts:[{operationId:before.opId,kind:"launch",round:before.round,instanceId}]};
 if(!dancingHandDoesNotHold(after,ledger))return refuse("weapon-still-held");
 return safe(ledger);
}
function ready(auth:Authority,c:Context,s:DancingLedger,revision:number):Reject|undefined{
 if(!DancingLedgerSchema.safeParse(s).success||s.revision!==revision||s.phase!=="dancing"||!authorized(auth,c)||s.scopeId!==auth.scopeId||s.runId!==auth.runId||s.ownerId!==auth.ownerId||s.actorId!==auth.actorId||s.receipts.some(r=>r.operationId===c.opId)||!dancingHandDoesNotHold(c.actor,s))return refuse("stale-or-ineligible");
}
type TargetEvidence={targetId:string;preciselyPerceived:boolean;edgeDistanceFeet:number;lineOfEffect:boolean;hostileCreature:boolean};
/** The owner is not an armed combatant in this weapon's name: the scheduler
 * plans only the weapon's own attacks using base attack bonus and its own
 * enchantment, NEVER owner feats, strength, offhand, actions or AoO. The
 * first recorte excludes Reach, elevation, AMF and other weapon riders.
 * A future engine must settle targets/attack/confirmation/DR canonically. */
export function planDancingRound(auth:Authority,c:Context,s:DancingLedger,revision:number,targets:readonly TargetEvidence[],noEligibleTargetUnderLock:boolean,shortenedCanonicalTail=false){
 const err=ready(auth,c,s,revision);if(err)return err;
 if(c.round!==s.launchRound+s.roundsCompleted||s.roundsCompleted>=4)return refuse("wrong-round");
 const bonuses=Array.from({length:Math.max(1,Math.ceil(s.weapon.bab/5))},(_,index)=>s.weapon.bab+s.weapon.enhancement-index*5);
 if(!targets.length){
  if(noEligibleTargetUnderLock!==true)return refuse("no-target-proof");
 }else if(noEligibleTargetUnderLock||targets.length>bonuses.length||(!shortenedCanonicalTail&&targets.length!==bonuses.length)||targets.some(t=>!t.targetId||t.targetId===s.actorId||!t.preciselyPerceived||!t.lineOfEffect||!t.hostileCreature||t.edgeDistanceFeet!==5))return refuse("invalid-target-or-sequence");
 return {ok:true as const,runId:s.runId,instanceId:s.instanceId,round:c.round,
  // Position follows the activator, including movement before later rounds.
  position:{...c.actor.position},attackBonuses:bonuses,targets:targets.map(t=>t.targetId),weapon:{...s.weapon},source:"dancing-weapon" as const,cost:"independent" as const,allowsOpportunityAttack:false as const};
}
type Attempt={targetId:string;attackBonus:number};
export function settleDancingRound(auth:Authority,c:Context,s:DancingLedger,revision:number,targets:readonly TargetEvidence[],noEligibleTargetUnderLock:boolean,proof:{runId:string;instanceId:string;round:number;attempts:Attempt[];source:"dancing-weapon";noOwnerSpend:boolean;noAoo:boolean;canonicalExecuted:boolean;droppedAtOwnerPosition?:Position;shortenedCanonicalTail?:boolean}):Success|Reject{
 const plan=planDancingRound(auth,c,s,revision,targets,noEligibleTargetUnderLock,proof.shortenedCanonicalTail===true);if(!plan.ok)return plan;
 if(proof.runId!==plan.runId||proof.instanceId!==plan.instanceId||proof.round!==plan.round||proof.source!==plan.source||!proof.noOwnerSpend||!proof.noAoo||!proof.canonicalExecuted||
  proof.attempts.length!==plan.targets.length||proof.attempts.some((r,i)=>r.targetId!==plan.targets[i]||r.attackBonus!==plan.attackBonuses[i]))return refuse("canonical-round-proof-required");
 const completed=s.roundsCompleted+1;
 const entries=[...s.receipts,{operationId:c.opId,kind:plan.targets.length?"strike" as const:"idle" as const,round:c.round,instanceId:s.instanceId}];
 if(completed===4){
  if(!proof.droppedAtOwnerPosition||proof.droppedAtOwnerPosition.x!==c.actor.position.x||proof.droppedAtOwnerPosition.y!==c.actor.position.y)return refuse("atomic-drop-proof-required");
  entries.push({operationId:c.opId+":drop",kind:"drop",round:c.round,instanceId:s.instanceId});
 }else if(proof.droppedAtOwnerPosition)return refuse("premature-drop");
 return safe({...s,position:plan.position,phase:completed===4?"dropped":"dancing",lastRound:c.round,roundsCompleted:completed,revision:entries.length,receipts:entries});
}
/** Retrieve only a truly unoccupied hand in the activator's current turn;
 * host must prove exact item was restored with a free action, no clone. */
export function retrieveDancing(auth:Authority,c:Context,s:DancingLedger,revision:number,after:Context,proof:{freeHand:boolean;freeAction:boolean;noDuplicate:boolean}):Success|Reject{
 const err=ready(auth,c,s,revision);if(err)return err;
 if(!proof.freeHand||!proof.freeAction||!proof.noDuplicate||c.round<(s.lastRound??s.launchRound)||c.round>s.launchRound+s.roundsCompleted||!authorized(auth,after)||c.round!==after.round||
  c.actor.usedStandard!==after.actor.usedStandard||c.actor.usedMove!==after.actor.usedMove||c.actor.usedFullRound!==after.actor.usedFullRound||
  exactWeapon(after,s.instanceId)?.item.itemId!==s.canonicalItemId)return refuse("retrieval-proof-required");
 const entries=[...s.receipts,{operationId:c.opId,kind:"retrieve" as const,round:c.round,instanceId:s.instanceId}];
 return safe({...s,phase:"retrieved",position:{...c.actor.position},cooldownUntilRound:c.round+4,receipts:entries,revision:entries.length});
}
export function retrievedCooldownAllowsNewLaunch(s:DancingLedger,currentRound:number){
 return DancingLedgerSchema.safeParse(s).success&&s.phase==="retrieved"&&Number.isSafeInteger(currentRound)&&currentRound>=s.cooldownUntilRound!;
}

/** The isolated host must abandon unsupported transitions without pretending
 * to adjudicate death, transformation or AMF at the real table. Cancellation
 * ends this private pilot cycle, drops the exact still-unheld weapon and
 * never authorizes relaunch. This is not the general SRD rule. */
export function cancelDancingPractice(auth:Authority,s:DancingLedger,actor:Combatant,currentRound:number,opId:string):Success|Reject{
 if(!DancingLedgerSchema.safeParse(s).success||s.phase!=="dancing"||auth.authorizedHost!==true||auth.isolatedPractice!==true||auth.scopeId!==s.scopeId||auth.runId!==s.runId||auth.actorId!==s.actorId||auth.ownerId!==s.ownerId||actor.id!==s.actorId||actor.ownerId!==s.ownerId||!dancingHandDoesNotHold(actor,s)||!Number.isSafeInteger(currentRound)||currentRound<(s.lastRound??s.launchRound)||s.receipts.some(r=>r.operationId===opId))return refuse("cancellation-proof-required");
 const entries=[...s.receipts,{operationId:opId,kind:"cancel" as const,round:currentRound,instanceId:s.instanceId}];
 return safe({...s,phase:"cancelled",position:{...actor.position},receipts:entries,revision:entries.length});
}
export function hasExactDancingSource(actor:Combatant,items:readonly InventoryItemInstance[],instanceId:string):boolean{
 return Boolean(exactWeapon({actor,items,round:1,ownerTurn:true,antimagic:false,opId:"source"},instanceId));
}
