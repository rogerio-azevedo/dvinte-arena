import {describe,expect,it} from "vitest";
import {generateCharacter} from "@/lib/game/generate-character";
import {combatantFromBuild} from "@/lib/game/build-character";
import {makeCombatant} from "../../combat/factory";
import {applyAction,beginVerifiedArcaneEnlargeSelfCast,getLegalActions,startCombat,currentActor} from "../../combat/engine";
import {createInteractiveRollsState} from "../../interactive-rolls/core";
import {getSpellExecutionRoute} from "../runtime-contract";
import type {AttackProfile,CharacterBuild} from "../../types";
import {projectInteractiveRollsForViewer} from "../../interactive-rolls/projection";
import {createInitialSessionVisionState} from "../../vision";
import {captureArcaneEnlargeSelfOrigins,startArcaneEnlargeSelfFromRun} from "@/lib/server/gm-campaign/enlarge-self-host-store";
import type {GmEncounterRunData,GmHeroMemberView} from "@/lib/game/gm-campaign/types";
import type {ArcaneEnlargeSelfHostIntent} from "./arcane-self";

const arrow:AttackProfile={id:"arrow",name:"Arco sintético",kind:"ranged",damage:"1d4",damageType:"piercing",
  critRange:20,critMultiplier:2,rangeIncrement:60,reachFeet:0,attackBonus:50,damageBonus:0};
function fixture(listId:"wizard"|"sorcerer"|"cleric"="wizard",seed=7002){
  const build:CharacterBuild={...generateCharacter({classId:listId,level:8,seed:802,raceId:"human"}),id:"caster",ownerId:"owner",name:"Arcano sintético",
    baseScores:{str:14,dex:12,con:14,int:20,wis:10,cha:20},feats:[],skillRanks:{concentration:11},
    armorId:null,shieldId:null,gear:{},bag:["spell-component-pouch"],inventoryInstances:undefined,
    ...(listId==="cleric"?{level:13,classes:[{classId:"cleric",level:3},{classId:"church-inquisitor",level:3},{classId:"radiant-servant-of-pelor",level:6},{classId:"contemplative",level:1}],deityId:"cause",domains:["domain:strength","domain:healing"],baseScores:{str:14,dex:12,con:14,int:10,wis:20,cha:10}}:{}),
    grimoire:listId==="cleric"?{preparedSpells:{},domainPreparedSpells:{"cleric:1":"enlarge-person"},revision:1}:listId==="wizard"?{spellbook:["enlarge-person"],preparedSpells:{"wizard:1":["enlarge-person","enlarge-person"]}}:
      {knownSpells:["enlarge-person"]}};
  const caster=combatantFromBuild(build,{x:2,y:2});caster.creatureType="Humanoid (human)";
  const enemy=makeCombatant({id:"enemy",name:"Hidden source fixture",team:"monsters",position:{x:7,y:2},hp:1000,bab:1,
    attacks:[arrow],abilities:{str:10,dex:16,con:10,int:10,wis:10,cha:10}});
  const state=startCombat({seed,party:[caster],monsters:[enemy],map:{width:16,height:12,walls:[]},endPolicy:"manual-gm",rulesVersion:"tactics-v2"});
  state.turnIndex=state.initiative.findIndex(i=>i.id===caster.id);
  state.interactiveRolls=createInteractiveRollsState({enabled:true,defaultTimeoutMs:10000,nowMs:1000,sessionId:"qa-session"},"combat");
  const actor=state.combatants.find(c=>c.id===caster.id)!;
  const entry=actor.preparedEntries?.find(e=>e.spellId==="enlarge-person");
  const intent:ArcaneEnlargeSelfHostIntent={actionId:"cast-1",actorId:actor.id,ownerUserId:"owner",sessionId:"qa-session",
    expectedRevision:3,sourceBuild:build,selfConsent:true,...(listId!=="sorcerer"?{preparedEntryId:entry!.entryId}:{slotCircle:1})};
  return {state,actor,intent,ctx:{sessionId:"qa-session",currentRevision:3,nextRevision:4,nowMs:1000}};
}
const self=(state:ReturnType<typeof fixture>["state"])=>state.combatants.find(c=>c.id==="caster")!;
function end(state:ReturnType<typeof fixture>["state"]){
  return applyAction(state,{type:"end-turn",actorId:currentActor(state).id},{nowMs:1001});
}
function start(f:ReturnType<typeof fixture>){return beginVerifiedArcaneEnlargeSelfCast(f.state,f.intent,f.ctx);}
function attackDuringCast(f:ReturnType<typeof fixture>,concentration:number){
  let state=start(f);
  self(state).concentration=concentration;
  state=end(state);
  expect(currentActor(state).id).toBe("enemy");
  const attack=getLegalActions(state,"enemy").find(a=>a.type==="attack"&&a.targetId==="caster")!;
  expect(attack).toBeTruthy();
  state=applyAction(state,attack,{nowMs:1010});
  return state;
}
describe("private host arcane self Enlarge Person",()=>{
  it("Wizard exact C1 prep, no effect initially, whole round, own voluntary settlement and no public route",()=>{
    const f=fixture();
    expect(getSpellExecutionRoute("enlarge-person")).toBe("reference-only");
    expect(getLegalActions(f.state,f.actor.id).some(a=>a.spellId==="enlarge-person")).toBe(false);
    const snapshot=structuredClone(f.state);
    expect(()=>beginVerifiedArcaneEnlargeSelfCast(f.state,{...f.intent,ownerUserId:"other"},f.ctx)).toThrow();
    expect(()=>beginVerifiedArcaneEnlargeSelfCast(f.state,{...f.intent,expectedRevision:2},f.ctx)).toThrow();
    expect(()=>beginVerifiedArcaneEnlargeSelfCast(f.state,{...f.intent,sourceBuild:{...f.intent.sourceBuild,bag:[]}},f.ctx)).toThrow();
    let state=start(f);
    expect(f.state).toEqual(snapshot);
    expect(self(state).size).toBe("medium");
    expect(self(state).usedMove&&self(state).usedStandard&&self(state).usedFullRound).toBe(true);
    expect(self(state).preparedEntries?.filter(e=>e.spent)).toHaveLength(1);
    expect(self(state).pendingSpellCast?.arcaneEnlargeSelf?.actionId).toBe("cast-1");
    expect(()=>beginVerifiedArcaneEnlargeSelfCast(state,f.intent,f.ctx)).toThrow();
    state=end(state);expect(self(state).size).toBe("medium");
    state=end(state);expect(self(state).size).toBe("large");
    expect(self(state).pendingSpellCast).toBeUndefined();
    expect(self(state).activeEffects?.find(e=>e.effectSpecId==="spell:enlarge-person")?.remainingRounds).toBe(80);
    expect(self(state).preparedEntries?.filter(e=>e.spent)).toHaveLength(1);
  });
  it("Strength domain exact C1 self cast, only that entry spent, no effect until next turn",()=>{
    const f=fixture("cleric");
    expect(f.intent.preparedEntryId).toBe("prep:cleric:1:dom:enlarge-person");
    expect(()=>beginVerifiedArcaneEnlargeSelfCast(f.state,{...f.intent,preparedEntryId:"prep:cleric:1:0:enlarge-person"},f.ctx)).toThrow();
    expect(()=>beginVerifiedArcaneEnlargeSelfCast(f.state,{...f.intent,sourceBuild:{...f.intent.sourceBuild,domains:["domain:healing","domain:sun"]}},f.ctx)).toThrow();
    let state=start(f);
    expect(self(state).size).toBe("medium");
    expect(self(state).preparedEntries?.filter(e=>e.spent).map(e=>e.entryId)).toEqual([f.intent.preparedEntryId]);
    expect(self(state).spellSlots).toEqual(f.actor.spellSlots);
    state=end(state);state=end(state);
    expect(self(state).size).toBe("large");
    expect(self(state).reachFeet).toBe(10);
    expect(self(state).activeEffects?.find(e=>e.effectSpecId==="spell:enlarge-person")?.remainingRounds).toBe(130);
    expect(self(state).preparedEntries?.filter(e=>e.spent).map(e=>e.entryId)).toEqual([f.intent.preparedEntryId]);
  });
  it("Sorcerer uses exact C1 spontaneous pool, no other circles or fallback, retains spend",()=>{
    const f=fixture("sorcerer");
    const slots=structuredClone(f.actor.spellSlots);
    let state=start(f);
    expect(self(state).spellSlots.find(s=>s.level===1)?.remaining).toBe(slots.find(s=>s.level===1)!.remaining-1);
    expect(self(state).spellSlots.filter(s=>s.level!==1)).toEqual(slots.filter(s=>s.level!==1));
    state=end(state);state=end(state);
    expect(self(state).size).toBe("large");
    expect(self(state).spellSlots.find(s=>s.level===1)?.remaining).toBe(slots.find(s=>s.level===1)!.remaining-1);
  });
  it("real damage queues owner P3 concentration without enemy identity, pauses and passes, reload/retry safe",()=>{
    const f=fixture();
    let state=attackDuringCast(f,100);
    const req=state.interactiveRolls!.pending.find(r=>r.continuation.kind==="enlarge-self-concentration")!;
    expect(req).toMatchObject({kind:"concentration",authorizedOwnerUserId:"owner",visibility:"owner-and-gm"});
    expect(req.narrative).not.toContain("Hidden source");
    expect(projectInteractiveRollsForViewer(state.interactiveRolls,{viewerRole:"player",viewerUserId:"other"})?.pending).toEqual([]);
    const ownerView=projectInteractiveRollsForViewer(state.interactiveRolls,{viewerRole:"player",viewerUserId:"owner"});
    expect(ownerView?.pending[0]?.continuation).toEqual({kind:"enlarge-self-concentration"});
    expect(JSON.stringify(ownerView)).not.toContain("Hidden source");
    expect(self(state).size).toBe("medium");
    expect(()=>end(state)).toThrow(/rolagem pendente/i);
    state=JSON.parse(JSON.stringify(state));
    const action={type:"resolve-roll" as const,actorId:"caster",rollRequestId:req.id};
    expect(()=>applyAction(state,action,{nowMs:1011,rollResolutionSource:"manual",rollResolvedByUserId:"other"})).toThrow(/concentração pertence/i);
    expect(()=>applyAction(state,action,{nowMs:1011,rollResolutionSource:"delegated",rollResolvedByUserId:"owner"})).toThrow(/concentração pertence/i);
    state=applyAction(state,action,{nowMs:1011,rollResolutionSource:"manual",rollResolvedByUserId:"owner"});
    expect(self(state).pendingSpellCast?.pendingDamageChecks).toHaveLength(0);
    state=applyAction(state,action,{nowMs:1012,rollResolutionSource:"manual",rollResolvedByUserId:"owner"});
    expect(state.interactiveRolls?.recentResolved.filter(r=>r.id===req.id)).toHaveLength(1);
    state=end(state);
    expect(self(state).size).toBe("large");
    expect(self(state).preparedEntries?.filter(e=>e.spent)).toHaveLength(1);
  });
  it("timeout follows same P3 receipt, no duplicate roll or refund",()=>{
    const f=fixture();let state=attackDuringCast(f,-100);
    const req=state.interactiveRolls!.pending.find(r=>r.continuation.kind==="enlarge-self-concentration")!;
    const action={type:"resolve-roll" as const,actorId:"caster",rollRequestId:req.id};
    state=applyAction(state,action,{nowMs:req.deadlineAtMs!+1,rollResolutionSource:"timeout"});
    expect(state.interactiveRolls?.recentResolved.find(r=>r.id===req.id)).toMatchObject({resolutionSource:"timeout",result:{passed:false}});
    expect(self(state).pendingSpellCast).toBeUndefined();
    expect(self(state).preparedEntries?.filter(e=>e.spent)).toHaveLength(1);
  });
  it("private actual Mesa adapter verifies captured source and public scene, rejects edited sheet or other owner",()=>{
    const f=fixture();
    const run:GmEncounterRunData={schemaVersion:1,encounterId:"enc",revisionId:"enc-rev",revisionNumber:1,
      title:"QA",mapPresetId:"qa",combat:f.state,unitControl:{caster:"manual"},hiddenUnits:[],creatureSnapshots:{},
      vision:createInitialSessionVisionState({enabled:false,mode:"off"})};
    const hero:GmHeroMemberView={heroId:f.actor.id,userId:"owner",alias:"QA",build:f.intent.sourceBuild,
      vitals:{currentHp:f.actor.hp,conditions:[],updatedAt:"fixture"}};
    const captured=captureArcaneEnlargeSelfOrigins(run,[hero],{campaignId:"camp",sessionId:"qa-session",runId:"run",revision:3});
    expect(captured).toHaveLength(1);
    const request={run,captured,campaignId:"camp",runId:"run",context:f.ctx,hero,actorId:f.actor.id,requesterUserId:"owner",
      actionId:"cast-adapter",preparedEntryId:f.intent.preparedEntryId,selfConsent:true as const,
      hostOwnerAuthorizationVerified:true as const,hostOptIn:true as const};
    expect(startArcaneEnlargeSelfFromRun({...request,requesterUserId:"other"})).toBeNull();
    expect(startArcaneEnlargeSelfFromRun({...request,hero:{...hero,build:{...hero.build,name:"edited"}}})).toBeNull();
    expect(startArcaneEnlargeSelfFromRun({...request,run:{...run,vision:createInitialSessionVisionState({enabled:true})}})).toBeNull();
    const result=startArcaneEnlargeSelfFromRun(request);
    expect(result?.combatants.find(c=>c.id===f.actor.id)?.pendingSpellCast?.arcaneEnlargeSelf?.actionId).toBe("cast-adapter");
    expect(run.combat.combatants.find(c=>c.id===f.actor.id)?.preparedEntries?.some(e=>e.spent)).toBe(false);
  });
  it("failed concentration genuinely interrupts without refund; AMF start blocked",()=>{
    const f=fixture();let state=attackDuringCast(f,-100);
    const req=state.interactiveRolls!.pending.find(r=>r.continuation.kind==="enlarge-self-concentration")!;
    expect(req).toBeTruthy();
    state=applyAction(state,{type:"resolve-roll",actorId:"caster",rollRequestId:req.id},{nowMs:1011,rollResolutionSource:"manual",rollResolvedByUserId:"owner"});
    expect(self(state).pendingSpellCast).toBeUndefined();
    state=end(state);expect(self(state).size).toBe("medium");
    expect(self(state).preparedEntries?.filter(e=>e.spent)).toHaveLength(1);
    const blocked=fixture();blocked.actor.activeEffects=[{id:"amf",effectSpecId:"spell:antimagic-field",appliedRound:1,conditions:[],antimagicFieldRadiusFeet:10}];
    expect(()=>start(blocked)).toThrow();
    expect(blocked.actor.preparedEntries?.some(e=>e.spent)).toBe(false);
    let mid=start(fixture());
    const emitter=mid.combatants.find(c=>c.id==="enemy")!;
    emitter.activeEffects=[{id:"amf-mid",effectSpecId:"spell:antimagic-field",appliedRound:1,conditions:[],antimagicFieldRadiusFeet:30}];
    mid=end(mid);
    expect(self(mid).pendingSpellCast).toBeUndefined();
    expect(self(mid).preparedEntries?.filter(e=>e.spent)).toHaveLength(1);
    mid=end(mid);expect(self(mid).size).toBe("medium");
  });
});
