import {applyAction,startCombat,beginVerifiedSpellStorageLoad,beginVerifiedSpellStorageStrike,decideVerifiedSpellStorageStrike,resolveVerifiedSpellStorageSr} from "../combat/engine";
import {makeCombatant} from "../combat/factory";
import type {CombatState} from "../types";
import {describe,it,expect} from "vitest";
import {applyEconomyCommand,previewComposedPurchase} from "@/lib/server/economy";
import {equipItemByInstance} from "@/lib/game/inventory";
import {combatantFromBuild} from "@/lib/game/build-character";
import {getEquipmentAbilityShard} from "@/lib/data/compendium/shards";
import type {CharacterBuild,Combatant} from "../types";
import {
  SPELL_STORING_ID,SpellStoragePreviewSchema,openEmptySpellStoragePreview,settleSpellStorageLoad,offerSpellStorageDischarge,
  planSpellStorageDischarge,settleSpellStorageDischarge,declineSpellStorageDischarge,projectSpellStoragePreviewForOwner,settleSpellStorageCustody,
  type SpellStoragePreview,type SpellStorageAuthority,type SettledLoadCast,type SettledWeaponHit,type SettledItemCast,
} from "./spell-storing-contract";
const base:CharacterBuild={id:"spell-storage-mage",name:"Mago sintético",raceId:"human",classId:"wizard",level:13,alignment:"NB",baseScores:{str:10,dex:14,con:14,int:18,wis:10,cha:8},levelScores:{},skillRanks:{},feats:[],weaponId:"club",armorId:"none",shieldId:null,spells:[],gear:{},xp:78000,goldCp:50_000_000};
const auth:SpellStorageAuthority={scopeId:"mesa-pilot-test",actorId:base.id,authenticatedUserId:"owner",gmPilotEnabled:true,isolatedMesaPreview:true};
function fixture(properties=[SPELL_STORING_ID],level=13){
  const buy=applyEconomyCommand({...base,level},{action:"compose-buy",baseId:"club",enhancement:1,masterwork:true,specialAbilityIds:properties});
  if(!buy.ok||!buy.ledgerEntry?.instanceId)throw Error("synthetic purchase failed");
  const instanceId=buy.ledgerEntry.instanceId;
  const equipped=equipItemByInstance(buy.build,{instanceId,slot:"weapon"});
  if(!equipped.ok)throw Error(equipped.error);
  const actor:Combatant=combatantFromBuild(equipped.build,{x:3,y:3});
  actor.ownerId="owner";actor.usedStandard=false;actor.usedFullRound=false;
  actor.casterProgressions=[{listId:"wizard",labelPt:"Mago",casting:"prepared",caster:"arcane",spellAbility:"int",casterLevel:level,effectiveTableLevel:level,maxUnlockedCircle:Math.ceil(level/2),baseSlotsPerDay:[]}];
  actor.preparedEntries=[{entryId:"exact-1",spellId:"shocking-grasp",circle:1,progressionId:"wizard",domainRestricted:false,executable:true,spent:false},
    {entryId:"exact-2",spellId:"shocking-grasp",circle:1,progressionId:"wizard",domainRestricted:false,executable:true,spent:false},
    {entryId:"other",spellId:"magic-missile",circle:1,progressionId:"wizard",domainRestricted:false,executable:true,spent:false}];
  actor.spells=[{id:"shocking-grasp",remaining:2},{id:"magic-missile",remaining:1}];actor.spellSlots=[{level:1,remaining:3,max:3}];
  const e={actor,items:equipped.build.inventoryInstances!};
  const loadedActor=structuredClone(actor);loadedActor.preparedEntries![0]!.spent=true;loadedActor.spells[0]!.remaining--;loadedActor.usedStandard=true;
  const cast:SettledLoadCast={castId:"cast-1",entryId:"exact-1",spellId:"shocking-grasp",circle:1,time:"standard",targetInstanceId:instanceId,completedSuccessfully:true,componentsAndRestrictionsSettled:true,antimagicSuppressed:false,afterActor:loadedActor};
  const hit:SettledWeaponHit={hitId:"hit-1",runId:"run-1",actorId:actor.id,targetId:"target-1",weaponInstanceId:instanceId,attackProfileId:actor.weaponItemId!,landed:true,damageAfterMitigation:5,actualCreature:true,targetEligibleAfterHit:true,antimagicSuppressed:false,continuationHeld:true};
  return {e,instanceId,cast,hit};
}
function unwrap(r:ReturnType<typeof openEmptySpellStoragePreview>):SpellStoragePreview {if(!r.ok)throw Error(r.reason);return r.state;}
function op(s:SpellStoragePreview,opId:string){return {opId,expectedRevision:s.revision};}
function start(){const f=fixture();return {...f,empty:unwrap(openEmptySpellStoragePreview(auth,f.e,f.instanceId,true))};}
function charged(){const f=start();const state=unwrap(settleSpellStorageLoad(f.empty,auth,f.e,op(f.empty,"load"),f.cast));return {...f,state};}
function pending(){const f=charged();const state=unwrap(offerSpellStorageDischarge(f.state,auth,f.e,op(f.state,"offer"),f.hit));
 const itemCast:SettledItemCast={hitId:f.hit.hitId,runId:f.hit.runId,targetId:f.hit.targetId,instanceId:f.instanceId,castId:f.cast.castId,spellId:"shocking-grasp",attemptedAsItem:true,actionCost:"free",additionalAttackRoll:false,sourceSlotSpent:false,hostCasterLevelPolicySettled:true,spellResistanceAndMitigationSettled:true,outcome:"applied"};return {...f,state,itemCast};}

describe("Spell storing private preview contract (no live cast ingress)",()=>{
 it("uses the existing canonical +1 forged physical weapon, never promotes the badge",()=>{
  const property=getEquipmentAbilityShard().find(x=>x.id===SPELL_STORING_ID);
  expect(property?.support).toBe("reference");expect(property?.pricing).toEqual({kind:"bonus-equivalent",bonusEquivalent:1});
  expect(previewComposedPurchase({mode:"equipment",baseId:"longbow",enhancement:1,masterwork:true,specialAbilityIds:[SPELL_STORING_ID]}).ok).toBe(false);
  const f=start();expect(f.empty.charge).toBeNull();expect(f.empty.instanceId).toBe(f.instanceId);
 });
 it("rejects other owner, no GM consent, no isolated preview, wrong/no physical instance",()=>{
  const f=fixture();
  expect(openEmptySpellStoragePreview(auth,f.e,f.instanceId,false)).toMatchObject({ok:false,reason:"existing-or-unknown-ledger"});
  for(const a of [{...auth,authenticatedUserId:"intruder"},{...auth,gmPilotEnabled:false},{...auth,isolatedMesaPreview:false}])expect(openEmptySpellStoragePreview(a,f.e,f.instanceId,true).ok).toBe(false);
  expect(openEmptySpellStoragePreview(auth,f.e,"different",true).ok).toBe(false);
  expect(openEmptySpellStoragePreview(auth,{...f.e,items:[]},f.instanceId,true).ok).toBe(false);
  expect(openEmptySpellStoragePreview(auth,{...f.e,items:[...f.e.items,...f.e.items]},f.instanceId,true).ok).toBe(false);
  expect(openEmptySpellStoragePreview(auth,{...f.e,actor:{...f.e.actor,meldedEquipment:true}},f.instanceId,true).ok).toBe(false);
  const normal=fixture(["ability-weap-flaming"]);expect(openEmptySpellStoragePreview(auth,normal.e,normal.instanceId,true).ok).toBe(false);
 });
 it("charges one exact prepared C1 use, mirrors once, no extra upkeep or source mutation",()=>{
  const f=start(),before=JSON.stringify(f.e.actor);
  const loaded=unwrap(settleSpellStorageLoad(f.empty,auth,f.e,op(f.empty,"load"),f.cast));
  expect(loaded.charge).toMatchObject({spellId:"shocking-grasp",entryId:"exact-1",loadCasterLevel:13});expect(loaded.revision).toBe(1);
  expect(JSON.stringify(f.e.actor)).toBe(before);expect(f.cast.afterActor.preparedEntries!.filter(x=>x.spent).map(x=>x.entryId)).toEqual(["exact-1"]);
  // No slot spent in the contract: host atomically commits the already resolved afterActor and ledger.
  expect(settleSpellStorageLoad(loaded,auth,f.e,op(loaded,"new-load"),f.cast)).toMatchObject({ok:false,reason:"already-charged"});
  expect(settleSpellStorageLoad(f.empty,auth,f.e,{expectedRevision:1,opId:"load"},f.cast)).toMatchObject({ok:false,reason:"stale-revision"});
 });
 it.each(["fireball","scorching-ray","shield","dispel-magic","polymorph"])("does not admit unverified spell %s (including area/effect/self/other slots)",(spell)=>{
  const f=start();expect(settleSpellStorageLoad(f.empty,auth,f.e,op(f.empty,"load"),{...f.cast,spellId:spell}).ok).toBe(false);
 });
 it("denies wrong cast context, failed cast, AMF or unsettled components",()=>{
  const f=start();for(const cast of [{...f.cast,circle:4},{...f.cast,completedSuccessfully:false},{...f.cast,componentsAndRestrictionsSettled:false},{...f.cast,antimagicSuppressed:true},{...f.cast,targetInstanceId:"another"}])
    expect(settleSpellStorageLoad(f.empty,auth,f.e,op(f.empty,"load"),cast).ok).toBe(false);
 });
 it("requires canonical debit: wrong occurrence, double debit, no debit, extra slot, no standard spent are rejected",()=>{
  const f=start();const orig=f.cast.afterActor;
  for(const bad of [structuredClone(f.e.actor),{...orig,usedStandard:false},{...orig,preparedEntries:orig.preparedEntries!.map(e=>({...e,spent:true}))},{...orig,spells:orig.spells.map(e=>({...e,remaining:0}))},{...orig,spellSlots:[{level:1,remaining:2,max:3}]}])
    expect(settleSpellStorageLoad(f.empty,auth,f.e,op(f.empty,"load"),{...f.cast,afterActor:bad}).ok).toBe(false);
  expect(settleSpellStorageLoad(f.empty,auth,f.e,op(f.empty,"load"),{...f.cast,entryId:"exact-2"}).ok).toBe(false);
 });
 it("allows no duplicate IDs or special origins and records effective source CL after negative levels",()=>{
  const f=start();for(const entryPatch of [{domainRestricted:true},{executable:false},{spent:true},{circle:2},{progressionId:"cleric"}]){
    const e=structuredClone(f.e);Object.assign(e.actor.preparedEntries![0]!,entryPatch);
    expect(settleSpellStorageLoad(f.empty,auth,e,op(f.empty,"load"),f.cast).ok).toBe(false);
  }
  const dup=structuredClone(f.e);dup.actor.preparedEntries!.push(dup.actor.preparedEntries![0]!);
  expect(settleSpellStorageLoad(f.empty,auth,dup,op(f.empty,"load"),f.cast).ok).toBe(false);
  const drained=structuredClone(f.e);drained.actor.negativeLevels=2;
  const r=unwrap(settleSpellStorageLoad(f.empty,auth,drained,op(f.empty,"load"),f.cast));expect(r.charge?.loadCasterLevel).toBe(11);
 });
 it("only offers on exact damaging physical hit, not miss/no damage/AMF/object/pending continuation",()=>{
  const f=charged();for(const patch of [{landed:false},{damageAfterMitigation:0},{damageAfterMitigation:-1},{damageAfterMitigation:NaN},{actualCreature:false},{targetEligibleAfterHit:false},{antimagicSuppressed:true},{continuationHeld:false},{weaponInstanceId:"wrong"},{attackProfileId:"wrong"},{actorId:"wrong"},{targetId:f.e.actor.id}])
    expect(offerSpellStorageDischarge(f.state,auth,f.e,op(f.state,"offer"),{...f.hit,...patch}).ok).toBe(false);
  expect(f.state.charge?.spellId).toBe("shocking-grasp");expect(f.state.pending).toBeNull();
 });
 it("decline preserves charge; same hit cannot prompt again; next hit can",()=>{
  const f=pending();const copy=JSON.parse(JSON.stringify(f.state)) as SpellStoragePreview;
  const declined=unwrap(declineSpellStorageDischarge(copy,auth,f.e,op(copy,"decline"),f.hit.hitId));
  expect(declined.pending).toBeNull();expect(declined.charge).toEqual(f.state.charge);
  expect(offerSpellStorageDischarge(declined,auth,f.e,op(declined,"repeat"),f.hit).ok).toBe(false);
  expect(offerSpellStorageDischarge(declined,auth,f.e,op(declined,"next"),{...f.hit,hitId:"hit-2"}).ok).toBe(true);
 });
 it("owner-only projection contains stored name and opaque decision, no source, target, CL or data leak",()=>{
  const f=pending();
  expect(projectSpellStoragePreviewForOwner(f.state,auth,f.e)).toEqual({instanceId:f.instanceId,storedSpellId:"shocking-grasp",storedSpellNamePt:"Toque Chocante",pendingHitId:"hit-1"});
  expect(projectSpellStoragePreviewForOwner(f.state,{...auth,authenticatedUserId:"intruder"},f.e)).toBeUndefined();
  expect(projectSpellStoragePreviewForOwner(f.state,{...auth,scopeId:"other"},f.e)).toBeUndefined();
  expect(declineSpellStorageDischarge(f.state,{...auth,authenticatedUserId:"intruder"},f.e,op(f.state,"decline"),f.hit.hitId).ok).toBe(false);
 });
 it("plan fixes struck target, item/free action, RM, mitigation, no second attack or source spend",()=>{
  const f=pending();const before=JSON.stringify(f.state);
  expect(planSpellStorageDischarge(f.state,auth,f.e,op(f.state,"cast"),f.hit.hitId,true,false)).toMatchObject({ok:true,source:"item",targetId:f.hit.targetId,actionCost:"free",requiresSpellResistance:true,requiresEnergyMitigation:true,requiresAdditionalAttackRoll:false,spendSourceSlot:false});
  expect(planSpellStorageDischarge(f.state,auth,f.e,op(f.state,"cast"),f.hit.hitId,true,true).ok).toBe(false);
  expect(planSpellStorageDischarge(f.state,auth,f.e,op(f.state,"cast"),"wrong",true,false).ok).toBe(false);
  expect(JSON.stringify(f.state)).toBe(before);
 });
 it.each(["applied","resisted","immune"] as const)("consumes exactly once on completed item cast: %s",outcome=>{
  const f=pending();const after=unwrap(settleSpellStorageDischarge(f.state,auth,f.e,op(f.state,"release"),{...f.itemCast,outcome},true,false));
  const reload=JSON.parse(JSON.stringify(after)) as SpellStoragePreview;
  expect(reload.charge).toBeNull();expect(reload.pending).toBeNull();expect(reload.revision).toBe(3);
  expect(settleSpellStorageDischarge(reload,auth,f.e,op(reload,"release"),f.itemCast,true,false).ok).toBe(false);
  expect(settleSpellStorageLoad(reload,auth,f.e,op(reload,"old-cast"),f.cast).ok).toBe(false);
 });
 it("custody transfers the original charge without rewriting caster and retires only exact instance",()=>{
  const f=charged(),source={actorId:f.state.actorId,ownerId:f.state.ownerId,instanceId:f.instanceId,canonicalItemId:f.state.canonicalItemId};
  const transferred=unwrap(settleSpellStorageCustody(f.state,op(f.state,"transfer"),source,{kind:"transfer",actorId:"recipient",ownerId:"recipient-owner"}));
  expect(transferred.charge).toEqual(f.state.charge);expect(transferred.actorId).toBe("recipient");expect(transferred.ownerId).toBe("recipient-owner");
  expect(settleSpellStorageCustody(transferred,op(transferred,"bad"),source,{kind:"retire",reason:"sell"}).ok).toBe(false);
  const nextSource={...source,actorId:"recipient",ownerId:"recipient-owner"};
  const retired=unwrap(settleSpellStorageCustody(transferred,op(transferred,"sell"),nextSource,{kind:"retire",reason:"sell"}));
  expect(retired.charge).toBeNull();expect(retired.receipts.at(-1)).toMatchObject({kind:"retire",retireReason:"sell"});
  expect(settleSpellStorageCustody(retired,op(retired,"again"),nextSource,{kind:"retire",reason:"destroy"}).ok).toBe(false);
  expect(SpellStoragePreviewSchema.safeParse({...transferred,charge:{...transferred.charge,sourceActorId:"recipient"}}).success).toBe(false);
 });
 it("reload after discharge allows a new exact occurrence, never refreshes the same one",()=>{
  const f=pending();const empty=unwrap(settleSpellStorageDischarge(f.state,auth,f.e,op(f.state,"release"),f.itemCast,true,false));
  const before=structuredClone(f.cast.afterActor);before.usedStandard=false;
  const after=structuredClone(before);after.preparedEntries![1]!.spent=true;after.usedStandard=true;after.spells[0]!.remaining--;
  const cast={...f.cast,castId:"cast-2",entryId:"exact-2",afterActor:after};
  const reloaded=JSON.parse(JSON.stringify(empty)) as SpellStoragePreview;
  const result=unwrap(settleSpellStorageLoad(reloaded,auth,{...f.e,actor:before},op(reloaded,"load-2"),cast));
  expect(result.charge?.castId).toBe("cast-2");expect(result.revision).toBe(4);expect(after.spells[0]!.remaining).toBe(0);
 });
 it("charge is bound to exact real instance, not a different weapon with the same composed ID",()=>{
  const f=charged();const other=fixture();
  expect(other.instanceId).not.toBe(f.instanceId);
  expect(projectSpellStoragePreviewForOwner(f.state,auth,other.e)).toBeUndefined();
  expect(offerSpellStorageDischarge(f.state,auth,other.e,op(f.state,"offer"),f.hit).ok).toBe(false);
 });
 it("failed, forged, extra-roll/debit or unsettled item cast does not consume charge",()=>{
  const f=pending();for(const patch of [{targetId:"wrong"},{runId:"wrong"},{instanceId:"wrong"},{castId:"wrong"},{spellId:"other"},{attemptedAsItem:false},{sourceSlotSpent:true},{additionalAttackRoll:true},{spellResistanceAndMitigationSettled:false},{hostCasterLevelPolicySettled:false}])
    expect(settleSpellStorageDischarge(f.state,auth,f.e,op(f.state,"release"),{...f.itemCast,...patch},true,false).ok).toBe(false);
  expect(f.state.charge).not.toBeNull();expect(f.state.pending).not.toBeNull();
 });
 it("legacy or corrupt/imported ledgers fail closed instead of refreshing the charge",()=>{
  const f=pending();for(const state of [{...f.state,version:"legacy"},{...f.state,revision:0},{...f.state,receipts:[]},{...f.state,charge:null},{...f.state,pending:{...f.state.pending,castId:"not-loaded"}}])
    expect(SpellStoragePreviewSchema.safeParse(state).success).toBe(false);
 });
});


describe("Spell Storing private detached real strike and discharge bridge",()=>{
 const uid=base.id;
 const findActor=(s:CombatState)=>s.combatants.find(c=>c.id===uid)!;
 const findTarget=(s:CombatState)=>s.combatants.find(c=>c.id==="target-1")!;
 function setup(seed:number,targetPatch:Partial<Combatant>={},cl=5){
  const f=fixture([SPELL_STORING_ID],cl);
  const target=makeCombatant({id:"target-1",name:"Alvo sintético",team:"monsters",position:{x:8,y:3},creatureType:"Humanoid",hp:200,bab:1,abilities:{str:10,dex:10,con:10,int:10,wis:10,cha:10},attacks:[]});
  Object.assign(target,targetPatch);
  let s=startCombat({seed,party:[f.e.actor],monsters:[target],map:{width:12,height:12,walls:[]},rulesVersion:"checks-v3",endPolicy:"manual-gm",
   interactiveRolls:{enabled:true,defaultTimeoutMs:10000,nowMs:1000}});
  while(s.interactiveRolls?.phase==="initiative"){
   const req=s.interactiveRolls.pending.find(r=>r.status==="pending")!;
   s=applyAction(s,{type:"resolve-roll",actorId:req.actorId,rollRequestId:req.id},{nowMs:2000,rollResolutionSource:"manual"});
  }
  s.turnIndex=s.initiative.findIndex(i=>i.id===uid);
  const before=findActor(s),source={actor:before,items:f.e.items};
  const empty=unwrap(openEmptySpellStoragePreview(auth,source,f.instanceId,true));
  const loaded=beginVerifiedSpellStorageLoad(s,{actorId:uid,instanceId:f.instanceId,entryId:"exact-1",authorizedHost:true});
  const ledger=unwrap(settleSpellStorageLoad(empty,auth,source,op(empty,"load"),{...f.cast,afterActor:findActor(loaded)}));
  // Fixture setup for next round; only location/time/action budget set. All
  // hit, damage, slot debit, item charge and discharge are real reducer outputs.
  s=loaded;s.round++;findActor(s).usedStandard=false;findActor(s).usedMove=cl>=12;findTarget(s).position={x:4,y:3};
  return {...f,s,ledger};
 }
 function attempt(f:ReturnType<typeof setup>,hitId="strike-1"){
  return beginVerifiedSpellStorageStrike(f.s,auth,f.ledger,f.e.items,{runId:"bridge-run",hitId,targetId:"target-1",nowMs:3000});
 }
 function witness(targetPatch:Partial<Combatant>={},cl=5){
  for(let seed=1;seed<80;seed++){const f=setup(seed,targetPatch,cl),strike=attempt(f);if(strike.ledger.pending)return {f,strike};}
  throw Error("Expected real physical hit");
 }
 it("loads exactly once, actual strike offers, owner accept does independent capped dice and canonical mitigation without new hit/slot",()=>{
  const {f,strike}=witness(),state=JSON.parse(JSON.stringify(strike.combat)) as CombatState;
  const ledger=SpellStoragePreviewSchema.parse(JSON.parse(JSON.stringify(strike.ledger)));
  const before=JSON.stringify(state),hp=findTarget(state).hp,hitCount=state.log.filter(e=>e.type==="hit").length;
  const discharged=decideVerifiedSpellStorageStrike(state,auth,ledger,f.e.items,{runId:"bridge-run",hitId:"strike-1",opId:"decide",approve:true});
  expect(JSON.stringify(state)).toBe(before);expect(discharged.ledger.charge).toBeNull();expect(discharged.ledger.pending).toBeNull();
  const event=discharged.combat.log.find(e=>e.tag==="equipment-spell-storage-discharge")!;
  expect(event.dice).toHaveLength(5);expect(event.dice?.every(x=>x.sides===6)).toBe(true);expect(findTarget(discharged.combat).hp).toBe(hp-event.dealt!);
  expect(discharged.combat.log.filter(e=>e.type==="hit")).toHaveLength(hitCount);
  expect(findActor(discharged.combat).preparedEntries).toEqual(findActor(state).preparedEntries);
  expect(findActor(discharged.combat).usedStandard).toBe(true);expect(findActor(discharged.combat).spellSlots).toEqual(findActor(state).spellSlots);
  expect(()=>decideVerifiedSpellStorageStrike(discharged.combat,auth,discharged.ledger,f.e.items,{runId:"bridge-run",hitId:"strike-1",opId:"retry",approve:true})).toThrow();
 });
 it("refusal preserves the exact charge and does not generate a damage roll",()=>{
  const {f,strike}=witness();const declined=decideVerifiedSpellStorageStrike(strike.combat,auth,strike.ledger,f.e.items,{runId:"bridge-run",hitId:"strike-1",opId:"decline",approve:false});
  expect(declined.combat).toEqual({...strike.combat,privateSpellStorageDrainMarker:undefined});expect(declined.ledger.charge).toEqual(f.ledger.charge);expect(declined.ledger.pending).toBeNull();
 });
 it("real missed strikes never offer and do not consume charge",()=>{
  for(let seed=1;seed<80;seed++){
   const f=setup(seed,{naturalArmor:100});const strike=attempt(f);
   if(strike.combat.log.some(e=>e.type==="miss"&&e.actorId===uid)){
    expect(strike.ledger).toEqual(f.ledger);return;
   }
  }
  throw Error("Expected actual miss");
 });
 it("electrical immunity consumes cast once but not HP; wrong actor/run/target or changed action fails closed",()=>{
  const {f,strike}=witness({damageImmunities:["electricity"]});
  const input={runId:"bridge-run",hitId:"strike-1",opId:"decide",approve:true};
  expect(()=>decideVerifiedSpellStorageStrike(strike.combat,{...auth,authenticatedUserId:"intruder"},strike.ledger,f.e.items,input)).toThrow();
  expect(()=>decideVerifiedSpellStorageStrike(strike.combat,auth,strike.ledger,f.e.items,{...input,runId:"other"})).toThrow();
  expect(()=>decideVerifiedSpellStorageStrike(strike.combat,auth,strike.ledger,f.e.items,{...input,hitId:"other"})).toThrow();
  const hp=findTarget(strike.combat).hp,discharged=decideVerifiedSpellStorageStrike(strike.combat,auth,strike.ledger,f.e.items,input);
  expect(discharged.ledger.charge).toBeNull();expect(findTarget(discharged.combat).hp).toBe(hp);
 });
 it.each([1,99])("exact CL12 item/wizard manual P3 RM %s settles once, no caster feats or second slot",sr=>{
  const {f,strike}=witness({spellResistance:sr},12);
  const offered=decideVerifiedSpellStorageStrike(strike.combat,auth,strike.ledger,f.e.items,{runId:"bridge-run",hitId:"strike-1",opId:"accept",approve:true,nowMs:4000});
  expect(offered.ledger).toEqual(strike.ledger);expect(offered.combat.rngState).toEqual(strike.combat.rngState);
  const req=offered.combat.interactiveRolls!.pending[0]!;
  expect(req.kind).toBe("spell-resistance");expect(req.authorizedOwnerUserId).toBe("owner");expect(req.bonus).toBe(12);
  expect(()=>applyAction(offered.combat,{type:"resolve-roll",actorId:uid,rollRequestId:req.id},{rollResolutionSource:"manual",rollResolvedByUserId:"owner",nowMs:5000})).toThrow();
  const input={runId:"bridge-run",hitId:"strike-1",opId:"roll-sr",rollId:req.id,nowMs:5000};
  const hp=findTarget(offered.combat).hp;
  expect(()=>resolveVerifiedSpellStorageSr(offered.combat,{...auth,authenticatedUserId:"intruder"},offered.ledger,f.e.items,input)).toThrow();
  expect(()=>decideVerifiedSpellStorageStrike(offered.combat,auth,offered.ledger,f.e.items,{...input,approve:false})).toThrow();
  const resolved=resolveVerifiedSpellStorageSr(JSON.parse(JSON.stringify(offered.combat)),auth,offered.ledger,f.e.items,input);
  expect(resolved.ledger.charge).toBeNull();expect(resolved.ledger.pending).toBeNull();
  expect(resolved.combat.interactiveRolls!.recentResolved.find(r=>r.id===req.id)?.result?.passed).toBe(sr===1);
  expect(findTarget(resolved.combat).hp<hp).toBe(sr===1);
  expect(findActor(resolved.combat).preparedEntries).toEqual(findActor(offered.combat).preparedEntries);
  expect(()=>resolveVerifiedSpellStorageSr(resolved.combat,auth,resolved.ledger,f.e.items,input)).toThrow();
 });
 it("blocks SR until the manual item caster-level check is homologated",()=>{
  const f=setup(3,{spellResistance:20});expect(()=>attempt(f)).toThrow();
 });
});
