import {describe,it,expect} from "vitest";
import {combatantFromBuild} from "@/lib/game/build-character";
import {makeCombatant} from "@/lib/rules/combat/factory";
import {createInteractiveRollsState} from "@/lib/rules/interactive-rolls/core";
import {hasCondition,isHelpless} from "@/lib/rules/conditions";
import {applyAction} from "@/lib/rules/combat/engine";
import type {CharacterBuild,CombatState} from "@/lib/rules/types";
import type {GmEncounterRunData,GmHeroMemberView} from "@/lib/game/gm-campaign/types";
import type {R4GmFactsInput} from "@/lib/rules/spells/r4-scene-facts";
import {authorR4HostFacts,captureR4Origins,resolveR4PersistedFacts} from "./r4-host-facts";
import {
 R4FamilyCastCommandSchema,
 buildR4GmPilotView,
 buildR4PlayerPilotView,
 getR4AllowedPilotWords,
 hasR4PublicPilotPolicy,
 offerR4OwnerAttempt,
 preflightR4PilotFromRun,
 startR4PilotFromRun,
} from "./r4-host-runtime-store";

const intrinsicImmunities={
 immuneToSonic:false,immuneToDeafness:false,immuneToSlow:false,immuneToBlindness:false,
 immuneToDaze:false,immuneToWeakened:false,immuneToStun:false,immuneToParalysis:false,
 immuneToMindAffecting:false,immuneToConfusion:false,immuneToBanishment:false,immuneToInstantKill:false,
 hasStrengthScore:true,mindless:false,sightless:false,
};

function makeFixture(opts?:{
 casterAlignment?:CharacterBuild["alignment"];
 domains?:string[];
 prepared?:string[];
 domain7?:string;
 targetAlignment?:CharacterBuild["alignment"];
 targetHd?:number;
 targetSr?:number;
}){
 const casterBuild:CharacterBuild={
  id:"hero-1",ownerId:"user-owner",name:"QA Clérigo",raceId:"human",classId:"cleric",level:15,
  alignment:opts?.casterAlignment??"N",deityId:"cause",domains:opts?.domains??["domain:strength","domain:healing"],
  baseScores:{str:10,dex:10,con:12,int:10,wis:20,cha:12},skillRanks:{concentration:15},feats:["spell-penetration"],
  weaponId:"mace",armorId:null,shieldId:null,spells:[],xp:105000,
  grimoire:{
   preparedSpells:{"7":opts?.prepared??["dictum","holy-word","blasphemy","word-of-chaos"]},
   ...(opts?.domain7?{domainPreparedSpells:{"7":opts.domain7}}:{}),
   revision:1,
  },
 };
 const caster=combatantFromBuild(casterBuild,{x:2,y:2});
 caster.ownerId="user-owner";
 caster.spellResistance=40;
 const target=makeCombatant({id:"foe-1",name:"Alvo",team:"monsters",kind:"monster",position:{x:5,y:2},hp:50,hitDiceCount:opts?.targetHd??15,abilities:{str:12,dex:12,con:12,int:10,wis:10,cha:10},bab:0,attacks:[],creatureType:"Humanoid",spellResistance:opts?.targetSr??0});
 target.alignment=opts?.targetAlignment??"CM";
 const combat:CombatState={
  seed:2026,rngState:2026,round:1,turnIndex:0,
  initiative:[{id:caster.id,total:20,dex:10},{id:target.id,total:10,dex:10}],
  combatants:[caster,target],map:{width:20,height:20,walls:[]},log:[],actionLog:[],status:"active",
  interactiveRolls:createInteractiveRollsState({enabled:true,sessionId:"sess-1",encounterId:"run-1"},"combat"),
 };
 const hero:GmHeroMemberView={heroId:"hero-1",userId:"user-owner",alias:"Owner",build:casterBuild,vitals:{currentHp:caster.hp,maxHpSnapshot:caster.maxHp,nonlethalDamage:0,conditions:[],activeEffects:[],updatedAt:"2026-12-27T00:00:00Z"}};
 const identity={campaignId:"camp-1",sessionId:"sess-1",runId:"run-1",revision:5};
 const run:GmEncounterRunData={
  schemaVersion:1,encounterId:"enc-1",revisionId:"rev-1",revisionNumber:1,title:"QA",mapPresetId:"blank:grid",mapRef:{kind:"blank",mode:"grid",width:20,height:20},
  combat,unitControl:{},creatureSnapshots:{},hiddenUnits:[],vision:{schemaVersion:1,enabled:false,mode:"off",ambientLight:"bright",lightSources:[],exploredByKey:{},gmOverride:{forcedVisible:[],forcedHidden:[]}},
 };
 run.r4CapturedOrigins=[...captureR4Origins(run,[hero],{...identity,revision:1})];
 const baseFacts:R4GmFactsInput={
  currentPlaneId:"qa-material",currentPlaneIsTransitive:false,allowWordPilot:true,publicPilotEligibilityConsent:true,
  actors:combat.combatants.map(c=>({
   actorId:c.id,creatureType:"humanoid",intrinsicImmunities,alignment:c.alignment??"N",hitDiceCount:c.hitDiceCount??15,
   homePlaneId:"qa-material",isExtraplanar:false,canHearNaturally:true,canSpeakNaturally:true,subtypes:[],
  })),
 };
 return {run,hero,identity,baseFacts,caster,target};
}

describe("R4 isolated family runtime-store helpers and private projections",()=>{
 it("validates strict family command schema and enforces conservative Dictum default + explicit per-word opt-in",()=>{
  for(const spellId of ["dictum","holy-word","blasphemy","word-of-chaos"]){
   expect(R4FamilyCastCommandSchema.safeParse({type:"r4_cast_prepared",actorId:"a",preparedEntryId:"e",spellId}).success).toBe(true);
  }
  expect(R4FamilyCastCommandSchema.safeParse({type:"r4_cast_prepared",actorId:"a",preparedEntryId:"e",spellId:"fireball"}).success).toBe(false);
  expect(R4FamilyCastCommandSchema.safeParse({type:"r4_cast_prepared",actorId:"a",preparedEntryId:"e",spellId:"dictum",extra:true}).success).toBe(false);

  const f=makeFixture();
  // Omitting allowedWordIds preserves Dictum-only default.
  const dictumDefault=authorR4HostFacts(f.run,f.identity,"gm-1",f.baseFacts);
  expect(dictumDefault).not.toBeNull();
  f.run.r4HostFacts=dictumDefault!;
  expect(getR4AllowedPilotWords(f.run)).toEqual(["dictum"]);
  expect(hasR4PublicPilotPolicy(f.run)).toBe(true);
  expect(hasR4PublicPilotPolicy(f.run,"dictum")).toBe(true);
  expect(hasR4PublicPilotPolicy(f.run,"holy-word")).toBe(false);

  // Explicit per-word opt-in rejects words not opted in, refuses opt-in without consent, and rejects tampered JSONB.
  expect(authorR4HostFacts(f.run,f.identity,"gm-1",{...f.baseFacts,publicPilotEligibilityConsent:false,allowedWordIds:["holy-word"]})).toBeNull();
  expect(authorR4HostFacts(f.run,f.identity,"gm-1",{...f.baseFacts,allowedWordIds:[]})).toBeNull();
  expect(authorR4HostFacts(f.run,f.identity,"gm-1",{...f.baseFacts,allowedWordIds:["holy-word","holy-word"]})).toBeNull();

  const holyOnly=authorR4HostFacts(f.run,f.identity,"gm-1",{...f.baseFacts,allowedWordIds:["holy-word"]});
  expect(holyOnly).not.toBeNull();
  f.run.r4HostFacts=holyOnly!;
  expect(getR4AllowedPilotWords(f.run)).toEqual(["holy-word"]);
  expect(hasR4PublicPilotPolicy(f.run,"holy-word")).toBe(true);
  expect(hasR4PublicPilotPolicy(f.run,"dictum")).toBe(false);
  expect(hasR4PublicPilotPolicy(f.run,"blasphemy")).toBe(false);
  expect(hasR4PublicPilotPolicy(f.run,"word-of-chaos")).toBe(false);

  // Tampering allowedWordIds invalidates SHA-256 factsHash.
  const tampered=structuredClone(f.run);
  tampered.r4HostFacts!.allowedWordIds=["holy-word","dictum"];
  expect(resolveR4PersistedFacts(tampered,f.identity,"hero-1")).toMatchObject({kind:"manual",reason:"private-host-facts-digest-mismatch"});
 });

 it("projects GM and owner views with strict ACL, differential privacy and zero leakage across all 4 words",()=>{
  const f=makeFixture({casterAlignment:"LB",domains:["domain:good","domain:law"],prepared:["dictum","holy-word"],domain7:"holy-word",targetAlignment:"CM",targetHd:10});
  const allowed=["dictum","holy-word"] as const;
  f.run.r4HostFacts=authorR4HostFacts(f.run,f.identity,"gm-1",{...f.baseFacts,allowedWordIds:[...allowed]})!;

  const gmView=buildR4GmPilotView({run:f.run,...f.identity,viewerRole:"gm",effectivePlayerView:false});
  expect(gmView).toMatchObject({status:"confirmed",publicScene:true,preparedWordIds:["dictum","holy-word"],allowedWordIds:["dictum","holy-word"]});
  // GM view-as-player must NEVER see the GM pilot panel.
  expect(buildR4GmPilotView({run:f.run,...f.identity,viewerRole:"gm",effectivePlayerView:true})).toBeUndefined();
  expect(buildR4GmPilotView({run:f.run,...f.identity,viewerRole:"player",effectivePlayerView:false})).toBeUndefined();

  const ownerView=buildR4PlayerPilotView({run:f.run,...f.identity,viewerRole:"player",userId:"user-owner",hero:f.hero,hasPendingCheckRequests:false,hasActivePcLease:false,delegationActive:false,nowMs:1000});
  expect(ownerView?.pending).toBe(false);
  expect(ownerView?.entries.map(e=>[e.spellId,e.domainRestricted])).toEqual([["holy-word",true],["dictum",false],["holy-word",false]]);
  expect(JSON.stringify(ownerView)).not.toContain("qa-material");
  expect(JSON.stringify(ownerView)).not.toContain("intrinsicImmunities");

  // Third-party player and delegated/leased states never get attempt entries.
  expect(buildR4PlayerPilotView({run:f.run,...f.identity,viewerRole:"player",userId:"other-user",hero:f.hero,hasPendingCheckRequests:false,hasActivePcLease:false,delegationActive:false,nowMs:1000})).toBeUndefined();
  expect(buildR4PlayerPilotView({run:f.run,...f.identity,viewerRole:"player",userId:"user-owner",hero:f.hero,hasPendingCheckRequests:false,hasActivePcLease:true,delegationActive:false,nowMs:1000})).toEqual({entries:[],pending:false});
  expect(buildR4PlayerPilotView({run:f.run,...f.identity,viewerRole:"player",userId:"user-owner",hero:f.hero,hasPendingCheckRequests:false,hasActivePcLease:false,delegationActive:true,nowMs:1000})).toEqual({entries:[],pending:false});

  // Differential privacy: changing private target planar fact to trigger unsupported banishment must produce the EXACT same owner view!
  const banishRun=structuredClone(f.run);
  banishRun.r4HostFacts=authorR4HostFacts(banishRun,f.identity,"gm-1",{
   ...f.baseFacts,allowedWordIds:[...allowed],
   actors:f.baseFacts.actors.map(a=>a.actorId==="foe-1"?{...a,homePlaneId:"qa-secret-abyss",isExtraplanar:true}:a),
  })!;
  const banishOwnerView=buildR4PlayerPilotView({run:banishRun,...f.identity,viewerRole:"player",userId:"user-owner",hero:f.hero,hasPendingCheckRequests:false,hasActivePcLease:false,delegationActive:false,nowMs:1000});
  expect(banishOwnerView).toEqual(ownerView);
  const hwEntry=f.caster.preparedEntries!.find(e=>e.spellId==="holy-word"&&!e.domainRestricted)!;
  expect(preflightR4PilotFromRun({run:banishRun,campaignId:"camp-1",context:{sessionId:"sess-1",runId:"run-1",currentRevision:5,nextRevision:6},hero:f.hero,actorId:"hero-1",requesterUserId:"user-owner",preparedEntryId:hwEntry.entryId,spellId:"holy-word",actionId:"act-banish",nowMs:1000})).toBeNull();
 });

 it("executes Holy Word, Blasphemy and Word of Chaos via startR4PilotFromRun with exact opt-in and condition clocks",()=>{
  // 1. Holy Word (domain:good +1 CL -> CL 16, target 10 HD <= CL-5 -> paralyzed + blinded + deafened)
  const hw=makeFixture({casterAlignment:"LB",domains:["domain:good","domain:strength"],prepared:["holy-word"],targetAlignment:"CM",targetHd:10,targetSr:1});
  hw.run.r4HostFacts=authorR4HostFacts(hw.run,hw.identity,"gm-1",{...hw.baseFacts,allowedWordIds:["holy-word"]})!;
  const hwEntry=hw.caster.preparedEntries!.find(e=>e.spellId==="holy-word")!;
  let hwCombat=startR4PilotFromRun({run:hw.run,campaignId:"camp-1",context:{sessionId:"sess-1",runId:"run-1",currentRevision:5,nextRevision:6},hero:hw.hero,actorId:"hero-1",requesterUserId:"user-owner",preparedEntryId:hwEntry.entryId,spellId:"holy-word",actionId:"act-hw",nowMs:1000})!;
  expect(hwCombat).not.toBeNull();
  const srReq=hwCombat.interactiveRolls!.pending[0]!;
  hwCombat=applyAction(hwCombat,{type:"resolve-roll",actorId:"hero-1",rollRequestId:srReq.id},{r4HostContext:{sessionId:"sess-1",runId:"run-1",currentRevision:6,nextRevision:7},nowMs:1000});
  const hwTarget=hwCombat.combatants.find(c=>c.id==="foe-1")!;
  expect(hasCondition(hwTarget,"paralyzed")).toBe(true);
  expect(hasCondition(hwTarget,"blinded")).toBe(true);
  expect(hasCondition(hwTarget,"deafened")).toBe(true);
  expect(isHelpless(hwTarget)).toBe(true);

  // 2. Blasphemy (domain:evil +1 CL -> CL 16, target 16 HD = CL -> dazed 1 round)
  const bl=makeFixture({casterAlignment:"LM",domains:["domain:evil","domain:destruction"],prepared:["blasphemy"],targetAlignment:"NB",targetHd:16,targetSr:0});
  bl.run.r4HostFacts=authorR4HostFacts(bl.run,bl.identity,"gm-1",{...bl.baseFacts,allowedWordIds:["blasphemy"]})!;
  const blEntry=bl.caster.preparedEntries!.find(e=>e.spellId==="blasphemy")!;
  // Attempting Blasphemy without opt-in fails cleanly.
  const notOptedIn=structuredClone(bl.run);
  notOptedIn.r4HostFacts=authorR4HostFacts(notOptedIn,bl.identity,"gm-1",{...bl.baseFacts,allowedWordIds:["dictum"]})!;
  expect(offerR4OwnerAttempt({run:notOptedIn,campaignId:"camp-1",context:{sessionId:"sess-1",runId:"run-1",currentRevision:5,nextRevision:6},hero:bl.hero,actorId:"hero-1",requesterUserId:"user-owner",preparedEntryId:blEntry.entryId,spellId:"blasphemy",actionId:"act-bl-no",nowMs:1000})).toBeNull();
  const blCombat=startR4PilotFromRun({run:bl.run,campaignId:"camp-1",context:{sessionId:"sess-1",runId:"run-1",currentRevision:5,nextRevision:6},hero:bl.hero,actorId:"hero-1",requesterUserId:"user-owner",preparedEntryId:blEntry.entryId,spellId:"blasphemy",actionId:"act-bl",nowMs:1000})!;
  expect(blCombat).not.toBeNull();
  expect(hasCondition(blCombat.combatants.find(c=>c.id==="foe-1")!,"dazed")).toBe(true);

  // 3. Word of Chaos (domain:chaos +1 CL -> CL 16, target 15 HD <= CL-1 -> stunned 1r + deafened 1d4r)
  const wc=makeFixture({casterAlignment:"CB",domains:["domain:chaos","domain:luck"],prepared:["word-of-chaos"],targetAlignment:"LN",targetHd:15,targetSr:0});
  wc.run.r4HostFacts=authorR4HostFacts(wc.run,wc.identity,"gm-1",{...wc.baseFacts,allowedWordIds:["word-of-chaos"]})!;
  const wcEntry=wc.caster.preparedEntries!.find(e=>e.spellId==="word-of-chaos")!;
  const wcCombat=startR4PilotFromRun({run:wc.run,campaignId:"camp-1",context:{sessionId:"sess-1",runId:"run-1",currentRevision:5,nextRevision:6},hero:wc.hero,actorId:"hero-1",requesterUserId:"user-owner",preparedEntryId:wcEntry.entryId,spellId:"word-of-chaos",actionId:"act-wc",nowMs:1000})!;
  expect(wcCombat).not.toBeNull();
  expect(hasCondition(wcCombat.combatants.find(c=>c.id==="foe-1")!,"stunned")).toBe(true);
  expect(hasCondition(wcCombat.combatants.find(c=>c.id==="foe-1")!,"deafened")).toBe(true);
 });
});
