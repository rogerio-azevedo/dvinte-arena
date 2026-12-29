import {describe,expect,it} from "vitest";
import {applyEconomyCommand,previewComposedPurchase} from "@/lib/server/economy";
import {equipItemByInstance} from "@/lib/game/inventory";
import {combatantFromBuild} from "@/lib/game/build-character";
import {getEquipmentAbilityShard} from "@/lib/data/compendium/shards";
import type {CharacterBuild} from "../types";
import {DANCING_ID,DancingLedgerSchema,beginDancing,planDancingRound,settleDancingRound,retrieveDancing,retrievedCooldownAllowsNewLaunch,type DancingLedger} from "./dancing-contract";
const authority={scopeId:"qa-local",runId:"qa-run",actorId:"fighter-qa",ownerId:"owner",authorizedHost:true,isolatedPractice:true};
function fixture(properties=[DANCING_ID]){
 const build:CharacterBuild={id:authority.actorId,ownerId:authority.ownerId,name:"Fighter QA",classId:"fighter",level:13,raceId:"human",alignment:"LN",baseScores:{str:18,dex:12,con:14,int:10,wis:10,cha:8},levelScores:{},skillRanks:{},feats:["weapon-focus","weapon-specialization"],weaponId:"mace",armorId:null,shieldId:null,spells:[],gear:{},xp:78000,goldCp:50_000_000};
 const bought=applyEconomyCommand(build,{action:"compose-buy",baseId:"club",masterwork:true,enhancement:1,specialAbilityIds:properties});
 if(!bought.ok||!bought.ledgerEntry?.instanceId)throw Error("purchase");
 const equipped=equipItemByInstance(bought.build,{instanceId:bought.ledgerEntry.instanceId,slot:"weapon"});
 if(!equipped.ok)throw Error(equipped.error);
 const actor=combatantFromBuild(equipped.build,{x:2,y:2}),after=structuredClone(actor);
 // Detached prospective custody proof only (NOT a reducer/host action):
 // the test checks the source, removal and action debit contract.
 after.attacks=[];after.weaponItemId="unarmed-strike";after.usedStandard=true;
 const ctx={actor,items:equipped.build.inventoryInstances!,round:3,ownerTurn:true,antimagic:false,opId:"launch"};
 return {ctx,after,instanceId:bought.ledgerEntry.instanceId};
}
const unwrap=(r:ReturnType<typeof beginDancing>)=>{if(!r.ok)throw Error(r.reason);return r.ledger;};
function launch(){const f=fixture(),ledger=unwrap(beginDancing(authority,f.ctx,f.instanceId,f.after,true));return {...f,ledger};}
const proofTarget=(targetId:string)=>({targetId,preciselyPerceived:true,edgeDistanceFeet:5,lineOfEffect:true,hostileCreature:true});
const targets=[proofTarget("orc"),proofTarget("ogre"),proofTarget("orc")];
function tick(f:ReturnType<typeof launch>,ledger:DancingLedger,r:number,id:string,target=targets,drop=false){
 const ctx={...f.ctx,actor:{...f.after,position:{x:r,y:2}},round:r,opId:id};
 const plan=planDancingRound(authority,ctx,ledger,ledger.revision,target,!target.length);
 if(!plan.ok)throw Error(plan.reason);
 const proof={runId:plan.runId,instanceId:plan.instanceId,round:r,attempts:target.map((t,i)=>({targetId:t.targetId,attackBonus:plan.attackBonuses[i]!})),source:"dancing-weapon" as const,noOwnerSpend:true,noAoo:true,canonicalExecuted:true,
  ...(drop?{droppedAtOwnerPosition:ctx.actor.position}:{})};
 return {ctx,plan,proof,settled:settleDancingRound(authority,ctx,ledger,ledger.revision,target,!target.length,proof)};
}
describe("Dancing lifecycle — private pre-runtime contract",()=>{
 it("real composed primary weapon costs +4 as property, no range/automatic badge",()=>{
  expect(getEquipmentAbilityShard().find(e=>e.id===DANCING_ID)).toMatchObject({support:"reference",pricing:{kind:"bonus-equivalent",bonusEquivalent:4}});
  expect(previewComposedPurchase({mode:"equipment",baseId:"longbow",masterwork:true,enhancement:1,specialAbilityIds:[DANCING_ID]}).ok).toBe(false);
  const f=launch();expect(f.ledger.weapon.bab).toBe(13);expect(f.ledger.weapon.enhancement).toBe(1);
  expect(f.ledger.phase).toBe("dancing");expect(f.ledger.roundsCompleted).toBe(0);
  const source=fixture();source.ctx.actor.attacks[0]!.critRange=19;source.ctx.actor.attacks[0]!.attackBonus=100;
  const detached=unwrap(beginDancing(authority,source.ctx,source.instanceId,source.after,true));expect(detached.weapon.critRange).toBe(20);expect(detached.weapon.bab).toBe(13);
 });
 it("only authority, exact instance and removed hand/standard action permit launch",()=>{
  const f=fixture();
  for(const auth of [{...authority,ownerId:"intruder"},{...authority,authorizedHost:false},{...authority,isolatedPractice:false}])
   expect(beginDancing(auth,f.ctx,f.instanceId,f.after,true).ok).toBe(false);
  expect(beginDancing(authority,f.ctx,f.instanceId,f.after,false).ok).toBe(false);
  expect(beginDancing(authority,f.ctx,"fake",f.after,true).ok).toBe(false);
  expect(beginDancing(authority,f.ctx,f.instanceId,{...f.after,usedStandard:false},true).ok).toBe(false);
  expect(beginDancing(authority,f.ctx,f.instanceId,{...f.after,attacks:f.ctx.actor.attacks},true).ok).toBe(false);
  expect(beginDancing(authority,{...f.ctx,antimagic:true},f.instanceId,f.after,true).ok).toBe(false);
  const normal=fixture(["ability-weap-flaming"]);expect(beginDancing(authority,normal.ctx,normal.instanceId,normal.after,true).ok).toBe(false);
 });
 it("plans one iterative sequence per owner round, not an attack by the owner, no AoO; follows current position",()=>{
  const f=launch();const one=tick(f,f.ledger,3,"round-1");
  expect(one.plan.attackBonuses).toEqual([14,9,4]);expect(one.plan.source).toBe("dancing-weapon");expect(one.plan.allowsOpportunityAttack).toBe(false);
  expect(one.plan.cost).toBe("independent");expect(one.plan.position).toEqual({x:3,y:2});
  let ledger=unwrap(one.settled);
  const two=tick(f,ledger,4,"round-2",[]);ledger=unwrap(two.settled);
  expect(two.plan.targets).toHaveLength(0);expect(ledger.roundsCompleted).toBe(2);
  ledger=unwrap(tick(f,ledger,5,"round-3").settled);
  expect(tick(f,ledger,6,"round-4").settled.ok).toBe(false);
  ledger=unwrap(tick(f,ledger,6,"round-4",targets,true).settled);
  expect(ledger.roundsCompleted).toBe(4);expect(ledger.phase).toBe("dropped");
  expect(ledger.position).toEqual({x:6,y:2});expect(ledger.receipts.filter(r=>r.kind==="drop")).toHaveLength(1);
  expect(planDancingRound(authority,{...two.ctx,round:7,opId:"new"},ledger,ledger.revision,targets,false).ok).toBe(false);
 });
 it("wrong round, replay, hidden/remote target, bad proof, stale revision and idle without proof are rejected",()=>{
  const f=launch(),r=tick(f,f.ledger,3,"round-1"),ctx=r.ctx;
  expect(planDancingRound(authority,{...ctx,round:4},f.ledger,1,targets,false).ok).toBe(false);
  expect(planDancingRound(authority,ctx,f.ledger,0,targets,false).ok).toBe(false);
  expect(planDancingRound(authority,ctx,f.ledger,1,[],false).ok).toBe(false);
  expect(planDancingRound(authority,ctx,f.ledger,1,[{...targets[0]!,preciselyPerceived:false},...targets.slice(1)],false).ok).toBe(false);
  expect(planDancingRound(authority,ctx,f.ledger,1,[{...targets[0]!,edgeDistanceFeet:10},...targets.slice(1)],false).ok).toBe(false);
  expect(settleDancingRound(authority,ctx,f.ledger,1,targets,false,{...r.proof,noAoo:false}).ok).toBe(false);
  expect(settleDancingRound(authority,ctx,f.ledger,1,targets,false,{...r.proof,noOwnerSpend:false}).ok).toBe(false);
  expect(settleDancingRound(authority,ctx,f.ledger,1,targets,false,{...r.proof,attempts:[...r.proof.attempts,{targetId:"extra",attackBonus:4}]}).ok).toBe(false);
  const ledger=unwrap(r.settled);expect(planDancingRound(authority,ctx,ledger,ledger.revision,targets,false).ok).toBe(false);
  const restored=JSON.parse(JSON.stringify(ledger));expect(DancingLedgerSchema.safeParse(restored).success).toBe(true);
  expect(DancingLedgerSchema.safeParse({...restored,roundsCompleted:0,lastRound:undefined}).success).toBe(false);
 });
 it("retrieval requires exact restored item, free hand/action, no duplicate and enforces four-round cooldown",()=>{
  const f=launch(),one=tick(f,f.ledger,3,"round-1"),ledger=unwrap(one.settled);
  const c={...one.ctx,round:4,opId:"retrieve"},after={...c,actor:{...f.ctx.actor,usedStandard:c.actor.usedStandard,usedMove:c.actor.usedMove,usedFullRound:c.actor.usedFullRound}};
  expect(retrieveDancing(authority,c,ledger,ledger.revision,after,{freeHand:false,freeAction:true,noDuplicate:true}).ok).toBe(false);
  expect(retrieveDancing(authority,c,ledger,ledger.revision,after,{freeHand:true,freeAction:true,noDuplicate:false}).ok).toBe(false);
  const restored=unwrap(retrieveDancing(authority,c,ledger,ledger.revision,after,{freeHand:true,freeAction:true,noDuplicate:true}));
  expect(restored.cooldownUntilRound).toBe(8);expect(retrievedCooldownAllowsNewLaunch(restored,7)).toBe(false);expect(retrievedCooldownAllowsNewLaunch(restored,8)).toBe(true);
  expect(retrieveDancing(authority,c,restored,restored.revision,after,{freeHand:true,freeAction:true,noDuplicate:true}).ok).toBe(false);
 });
});
