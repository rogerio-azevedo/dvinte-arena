import {describe,it,expect,vi} from "vitest";
import {combatantFromBuild} from "@/lib/game/build-character";
import {initialHeroVitals} from "@/lib/game/gm-campaign/engine";
import {createInitialSessionVisionState} from "@/lib/rules/vision";
import {makeCombatant} from "@/lib/rules/combat/factory";
import type {GmEncounterRunData,GmHeroMemberView} from "@/lib/game/gm-campaign/types";
import type {CharacterBuild,CombatState} from "@/lib/rules/types";
import {
 captureSnaMesaOrigins,authorSnaMesaFacts,isSnaMesaPublicBrightFlatScene,prepareSnaMesaStart,prepareSnaMesaCompletion,publicSnaMesaPilotResult,
 projectSnaMesaPilotOffers,SnaMesaStartSchema,SnaMesaCompletionSchema,SnaMesaFactsInputSchema,prepareSnaMesaSystemStep,prepareSnaMesaAuthorizedCombatAction,prepareSnaMesaTerminalRelease,prepareSnaMesaGmAbandonCast,isConfirmedSnaMesaRelease,canEnableSnaMesaPublicPolicy,hasSnaMesaPublicPilotPolicy,permitsSnaMesaPilotCombatAction,type SnaMesaLockedSnapshot,type SnaMesaAuthority,type SnaMesaHost,
} from "./sna-host-pilot";
import {isConfirmedSnaEnginePilotProposal,applyVerifiedSnaEngineHostAction,currentActor} from "@/lib/rules/combat/engine";
import {isConfirmedP3bEngineProposal} from "@/lib/rules/spells/p3b-summoning/p3b-engine-adapter";
import {getSummonHostRow} from "@/lib/rules/spells/p3b-summoning/state-reducer";
import type {SnaCanonicalEngineHost} from "@/lib/rules/combat/engine";
const spell="summon-natures-ally-i",ns="123e4567-e89b-42d3-a456-426614174000";
function fixture(){
 const build:CharacterBuild={id:"hero",ownerId:"owner",name:"QA druid",raceId:"human",classId:"druid",level:2,alignment:"N",deityId:"cause",
  baseScores:{str:10,dex:12,con:14,int:10,wis:18,cha:10},skillRanks:{concentration:4},feats:[],weaponId:"quarterstaff",armorId:null,shieldId:null,
  spells:[spell,spell],xp:1000,grimoire:{revision:1,preparedSpells:{"1":[spell,spell]}},inventoryInstances:[
   {instanceId:"focus-qa",itemId:"holly-and-mistletoe",quantity:1,identified:true,origin:"starting",rulesVersion:"srd-3.5-v1",campaignId:"campaign"},
  ]};
 const hero:GmHeroMemberView={heroId:"hero",userId:"owner",alias:"QA",build,vitals:initialHeroVitals(build,"2026-12-27T00:00:00Z")};
 const actor=combatantFromBuild(build,{x:2,y:2});
 const enemy=makeCombatant({id:"enemy",name:"QA foe",team:"monsters",hp:50,position:{x:4,y:2},abilities:{str:10,dex:10,con:10,int:10,wis:10,cha:10},bab:1,attacks:[]});
 const combat:CombatState={seed:3,rngState:3,round:1,turnIndex:0,initiative:[{id:"hero",total:20,dex:12},{id:"enemy",total:10,dex:10}],combatants:[actor,enemy],map:{width:12,height:12,walls:[]},log:[],actionLog:[],status:"active"};
 const run:GmEncounterRunData={schemaVersion:1,encounterId:"encounter",revisionId:"enc-rev",revisionNumber:1,title:"QA",mapPresetId:"blank:grid",mapRef:{kind:"blank",mode:"grid",width:12,height:12},combat,
  unitControl:{},hiddenUnits:[],creatureSnapshots:{},vision:createInitialSessionVisionState({enabled:false,mode:"off",ambientLight:"bright"})};
 const identity={campaignId:"campaign",sessionId:"session",runId:"run",revision:10};
 const gm:SnaMesaAuthority={role:"gm",userId:"gm",activeMember:true,verifiedCampaignAccess:true,hasActiveDelegatedLease:false,activeDelegation:false};
 const owner:SnaMesaAuthority={...gm,role:"player",userId:"owner",ownerGrantRevision:"member-authority-rev"};
 const captured=captureSnaMesaOrigins(run,[hero],identity)!;
 const snap:SnaMesaLockedSnapshot={identity,run,privateRun:captured,authority:owner,phase:"combat",runActive:true,paused:false,pendingSceneRequests:false,ownHero:hero,commandKey:"cast-command",reservedActorNamespace:ns};
 const host:SnaMesaHost={readLocked:vi.fn(()=>snap)};
 const enable=()=>{snap.privateRun=authorSnaMesaFacts(run,snap.privateRun,identity,gm,{allowWolfPilot:true,terrain:"verified-dry-flat-ground",natureDevotionActorIds:[]})!;};
 const slots=()=>run.combat.combatants[0]!.preparedEntries!.filter(e=>e.spellId===spell);
 const input=()=>({type:"sna_cast_prepared" as const,preparedEntryId:slots()[1]!.entryId});
 const start=()=>prepareSnaMesaStart(input(),host);
 const commit=(d:ReturnType<typeof prepareSnaMesaStart>)=>{
  expect(d.kind).toBe("prepared-mesa-pilot");if(d.kind!=="prepared-mesa-pilot")throw Error(d.reason);
  expect(isConfirmedSnaEnginePilotProposal(d.proposal)).toBe(true);run.combat=JSON.parse(JSON.stringify(d.proposal.state));identity.revision=d.proposal.nextRevision;
  hero.vitals.spentPreparedEntryIds=run.combat.combatants.find(c=>c.id==="hero")?.preparedEntries?.filter(e=>e.spent).map(e=>e.entryId)??[];
 };
 const nextAnchor=()=>{
  // Exercise real C3b engine host action using the persisted owner lease
  // and exact occurrence. Test-only system wrapper, not a GM store command.
  for(let n=0;n<2;n++){
   const ledger=run.combat.temporarySummonsHost!,pilot=ledger.enginePilot!,row=ledger.occurrences[pilot.occurrenceId]!.row;
   const loc={sessionId:identity.sessionId,encounterId:identity.runId,actorId:row.casterActorId,actionId:row.actionId,expectedRevision:identity.revision};
   const cells=Array.from({length:12},(_,y)=>Array.from({length:12},(_,x)=>`${x},${y}`)).flat();
   const sys:SnaCanonicalEngineHost={readLocked:()=>({record:{sessionId:loc.sessionId,encounterId:loc.encounterId,revision:identity.revision,state:run.combat,casterTurn:run.combat.round,
      actorAuthorized:true,systemTransitionAuthorized:true,lease:{id:row.leaseId,actorId:row.casterActorId,controllerId:row.controllerId,active:true},row:getSummonHostRow(run.combat,loc)},
      visibilityPolicy:"host-full-disclosure",authorityValid:true,boundary:"normal-turn",reservedActorNamespace:ns}),
      verifyDruidFocusAndOrigin:()=>({divineFocusVerified:true,divineNoDeity:true}),
      inspectGeometry:()=>({knownCells:cells,drySupportedCells:cells,environmentVerified:true,placementSupported:true,brightLightingVerified:true})};
   const p=applyVerifiedSnaEngineHostAction(run.combat,loc,sys,{type:"end-turn",actorId:currentActor(run.combat).id});
   expect(p).not.toBeNull();run.combat=JSON.parse(JSON.stringify(p!.state));identity.revision=p!.nextRevision;
  }
 };
 return{build,hero,run,identity,gm,owner,captured,snap,host,enable,input,start,slots,commit,nextAnchor};
}
describe("C4A Mesa SNA I authorization preparation — no command ingress",()=>{
 it("strict commands: owner only chooses exact preparation then cell; cannot inject actor/spell/facts/UUID/clock",()=>{
  const q=fixture();expect(SnaMesaStartSchema.safeParse(q.input()).success).toBe(true);
  for(const extra of [{actorId:"other"},{spellId:"fireball"},{count:10},{ownerId:"gm"},{casterLevel:20},{position:{x:3,y:2}},{namespace:ns}])
   expect(SnaMesaStartSchema.safeParse({...q.input(),...extra}).success).toBe(false);
  const cell={type:"sna_complete_wolf",cell:{x:3,y:2}};
  expect(SnaMesaCompletionSchema.safeParse(cell).success).toBe(true);
  expect(SnaMesaCompletionSchema.safeParse({...cell,actorId:"other"}).success).toBe(false);
  expect(SnaMesaCompletionSchema.safeParse({...cell,cell:{x:3,y:2,z:6}}).success).toBe(false);
  expect(SnaMesaCompletionSchema.safeParse({...cell,cell:{x:-1,y:2}}).success).toBe(false);
  expect(SnaMesaFactsInputSchema.safeParse({allowWolfPilot:true,terrain:"verified-dry-flat-ground",natureDevotionActorIds:[],authorized:true}).success).toBe(false);
  expect(SnaMesaFactsInputSchema.safeParse({allowWolfPilot:false,terrain:"verified-dry-flat-ground"}).success).toBe(false);
 });
 it("fresh encounter captures real canonical normal prepared SNA I and identified actual Druid focus; GM opts in; owner exact slot actual engine proposal",()=>{
  const q=fixture();expect(q.captured.origins).toHaveLength(1);expect(q.captured.origins[0]!.entries.map(e=>e.entryId)).toEqual(q.slots().map(e=>e.entryId));
  expect(q.start().kind).toBe("manual");q.enable();expect(q.snap.privateRun?.facts).toMatchObject({allowWolfPilot:true,authoredByGmUserId:"gm"});
  const before=structuredClone(q.run.combat);
  const result=q.start();expect(result.kind).toBe("prepared-mesa-pilot");expect(q.run.combat).toEqual(before);
  q.commit(result);expect(q.slots().map(e=>e.spent)).toEqual([false,true]);expect(q.run.combat.combatants).toHaveLength(2);
  expect(q.start().kind).toBe("manual"); // enclosing gm_command owns receipt replay; no second debit
  q.nextAnchor();expect(q.run.combat.round).toBe(2);
  const unavailable=prepareSnaMesaCompletion({type:"sna_complete_wolf",cell:{x:4,y:2}},q.host);expect(unavailable.kind).toBe("manual");
  const completed=prepareSnaMesaCompletion({type:"sna_complete_wolf",cell:{x:3,y:2}},q.host);q.commit(completed);
  expect(q.run.combat.combatants.find(c=>c.temporarySummon)).toMatchObject({templateId:"wolf",position:{x:3,y:2},temporarySummon:{awardsXP:false,globalCharacter:false,initiativeRoll:false}});
  expect(q.slots().map(e=>e.spent)).toEqual([false,true]);
  expect(JSON.stringify(publicSnaMesaPilotResult(completed))).not.toContain("focus-qa");
 });
 it("third party/GM not owner, revoked member/delegated lease/paused/live pending scene cannot start; source-specific response is neutral",()=>{
  const q=fixture();q.enable();const before=structuredClone(q.run.combat);
  const blocked=publicSnaMesaPilotResult(q.start()); // generic even for successful preparation; proposal is private
  const badAuthorities=[q.gm,{...q.owner,userId:"other"},{...q.owner,activeMember:false},{...q.owner,verifiedCampaignAccess:false},{...q.owner,hasActiveDelegatedLease:true},{...q.owner,activeDelegation:true},{...q.owner,ownerGrantRevision:undefined}];
  for(const authority of badAuthorities){q.snap.authority=authority;const d=q.start();expect(d.kind).toBe("manual");expect(publicSnaMesaPilotResult(d)).toEqual(blocked);}
  q.snap.authority=q.owner;q.snap.paused=true;expect(q.start().kind).toBe("manual");q.snap.paused=false;
  q.snap.pendingSceneRequests=true;expect(q.start().kind).toBe("manual");q.snap.pendingSceneRequests=false;q.snap.phase="scene";expect(q.start().kind).toBe("manual");
  expect(q.run.combat).toEqual(before);
 });
 it("no opt-in retroactive old save, no hidden/fog/dim/stealth/zone/changed map truth; two hidden-state refusals identical",()=>{
  const q=fixture();
  expect(authorSnaMesaFacts(q.run,undefined,q.identity,q.gm,{allowWolfPilot:true,terrain:"verified-dry-flat-ground",natureDevotionActorIds:[]})).toBeNull();
  expect(authorSnaMesaFacts(q.run,q.captured,q.identity,q.owner,{allowWolfPilot:true,terrain:"verified-dry-flat-ground",natureDevotionActorIds:[]})).toBeNull();
  q.enable();
  q.run.vision!.enabled=true;q.run.vision!.mode="individual";expect(isSnaMesaPublicBrightFlatScene(q.run)).toBe(false);
  const a=q.start();q.run.combat.combatants[1]!.activeEffects=[{id:"hidden",effectSpecId:"spell:invisibility",appliedRound:1,remainingRounds:2,conditions:[]}];
  const b=q.start();expect(a.kind).toBe("manual");expect(b.kind).toBe("manual");expect(publicSnaMesaPilotResult(a)).toEqual(publicSnaMesaPilotResult(b));
  q.run.combat.combatants[1]!.activeEffects=[];q.run.vision!.enabled=false;q.run.vision!.mode="off";q.run.vision!.ambientLight="dim";expect(q.start().kind).toBe("manual");
  q.run.vision!.ambientLight="bright";q.run.combat.map.walls.push("5,5");expect(q.start().kind).toBe("manual");
 });
 it("focus not assumed from pouch, legacy bag, unrecognized deity, stale/fake prepared or overbooked Druid circle",()=>{
  const q=fixture();q.enable();q.build.inventoryInstances![0]!.itemId="spell-component-pouch";expect(q.start().kind).toBe("manual");
  q.build.inventoryInstances![0]!.itemId="holly-and-mistletoe";q.build.inventoryInstances![0]!.identified=false;expect(q.start().kind).toBe("manual");
  q.build.inventoryInstances![0]!.identified=true;q.build.deityId="unknown-deity";expect(q.start().kind).toBe("manual");q.build.deityId="cause";
  q.run.combat.combatants[0]!.casterProgressions![0]!.casterLevel=99;expect(q.start().kind).toBe("manual");
  const over=fixture();over.build.grimoire!.preparedSpells!["1"]=Array(20).fill(spell);over.run.combat.combatants[0]=combatantFromBuild(over.build,{x:2,y:2});
  expect(captureSnaMesaOrigins(over.run,[over.hero],over.identity)!.origins).toHaveLength(0);
  const spent=fixture();spent.enable();spent.hero.vitals.spentPreparedEntryIds=[spent.input().preparedEntryId];expect(spent.start().kind).toBe("manual");
  const old=fixture();old.build.inventoryInstances=undefined;old.build.bag=["holly-and-mistletoe"];expect(captureSnaMesaOrigins(old.run,[old.hero],old.identity)!.origins).toHaveLength(0);
 });
 it("authoritative re-read detects vision/revision/owner grant drift before debit; revoke new starts without mutating active cast",()=>{
  const q=fixture();q.enable();const original=q.host.readLocked;let n=0;
  q.host.readLocked=()=>{if(++n===2)q.run.vision!.ambientLight="dim";return original();};
  expect(q.start().kind).toBe("manual");expect(q.slots().every(e=>!e.spent)).toBe(true);
  const t=fixture();t.enable();t.commit(t.start());const before=structuredClone(t.run.combat);
  t.snap.privateRun=authorSnaMesaFacts(t.run,t.snap.privateRun,t.identity,t.gm,{allowWolfPilot:false})!;
  expect(t.snap.privateRun?.facts?.allowWolfPilot).toBe(false);expect(t.run.combat).toEqual(before);
  t.nextAnchor();t.snap.authority={...t.owner,ownerGrantRevision:"changed-authority"};
  expect(prepareSnaMesaCompletion({type:"sna_complete_wolf",cell:{x:3,y:2}},t.host).kind).toBe("manual");
  t.snap.authority=t.owner;const completion=prepareSnaMesaCompletion({type:"sna_complete_wolf",cell:{x:3,y:2}},t.host);
  expect(completion.kind).toBe("prepared-mesa-pilot"); // toggle stops new starts, doesn't erase spent legal cast
 });
});

describe("C4B Mesa system driver and uniform early pilot policy",()=>{
 it("requires GM explicit public scene policy and no deadlines/competing delegation, old saves not retroactive",()=>{
  const q=fixture(),input={run:q.run,privateRun:q.captured,identity:q.identity,authority:q.gm,timerMode:"narrative-no-deadline",aooTimerSeconds:null,pendingSceneRequests:false};
  expect(canEnableSnaMesaPublicPolicy(input)).toBe(true);
  expect(canEnableSnaMesaPublicPolicy({...input,timerMode:"timed-10s"})).toBe(false);
  expect(canEnableSnaMesaPublicPolicy({...input,aooTimerSeconds:2.5})).toBe(false);
  expect(canEnableSnaMesaPublicPolicy({...input,authority:q.owner})).toBe(false);
  expect(canEnableSnaMesaPublicPolicy({...input,authority:{...q.gm,activeDelegation:true}})).toBe(false);
  expect(canEnableSnaMesaPublicPolicy({...input,pendingSceneRequests:true})).toBe(false);
  expect(canEnableSnaMesaPublicPolicy({...input,privateRun:undefined})).toBe(false);
  expect(hasSnaMesaPublicPilotPolicy(q.run,q.snap.privateRun)).toBe(false);q.enable();
  expect(hasSnaMesaPublicPilotPolicy(q.run,q.snap.privateRun)).toBe(true);
  // Same command policy, independent of existence of concealed actors.
  expect(permitsSnaMesaPilotCombatAction({type:"end-turn",actorId:"hero"})).toBe(true);
  expect(permitsSnaMesaPilotCombatAction({type:"cast",actorId:"hero",spellId:"invisibility"})).toBe(false);
 });
 it("true system step cannot complete, select targets, skip owner or waive P3; exact authorization callback required",()=>{
  const q=fixture();q.enable();q.commit(q.start());
  const action={type:"end-turn" as const,actorId:"hero"},auth={authorizeLockedAction:()=>true};
  expect(prepareSnaMesaSystemStep(q.host).kind).toBe("manual");
  q.snap.authority=q.gm;expect(prepareSnaMesaSystemStep(q.host).kind).toBe("manual");q.snap.authority=q.owner;
  expect(prepareSnaMesaAuthorizedCombatAction(action,q.host,{authorizeLockedAction:()=>false}).kind).toBe("manual");
  q.commit(prepareSnaMesaAuthorizedCombatAction(action,q.host,auth));expect(currentActor(q.run.combat).id).toBe("enemy");
  q.snap.authority=q.gm;
  // Actual authorized ordinary enemy action; no player/GM action selector can direct the wolf.
  q.commit(prepareSnaMesaAuthorizedCombatAction({type:"end-turn",actorId:"enemy"},q.host,auth));
  expect(q.run.combat.round).toBe(2);expect(prepareSnaMesaSystemStep(q.host).kind).toBe("manual");
  q.snap.authority=q.owner;q.commit(prepareSnaMesaCompletion({type:"sna_complete_wolf",cell:{x:3,y:2}},q.host));
  q.snap.authority=q.gm;q.commit(prepareSnaMesaSystemStep(q.host));
  expect(currentActor(q.run.combat).temporarySummon).toBeDefined();
  expect(q.run.combat.initiative).toHaveLength(2);
  expect(prepareSnaMesaAuthorizedCombatAction({type:"end-turn",actorId:currentActor(q.run.combat).id},q.host,auth).kind).toBe("manual");
  expect(prepareSnaMesaSystemStep(q.host).kind).toBe("prepared-mesa-pilot"); // existing tactical engine only
  expect(prepareSnaMesaTerminalRelease(q.host)).toBeNull();
 });
 it("terminal release CAS after encounter end keeps tombstone and prevents repeat cast",()=>{
  const q=fixture();q.enable();q.commit(q.start());q.nextAnchor();
  q.commit(prepareSnaMesaCompletion({type:"sna_complete_wolf",cell:{x:3,y:2}},q.host));
  q.snap.authority=q.gm;q.run.combat.status="party_won";
  q.commit(prepareSnaMesaSystemStep(q.host));
  const proposal=prepareSnaMesaTerminalRelease(q.host);expect(proposal).not.toBeNull();
  expect(isConfirmedSnaMesaRelease(proposal!)).toBe(true);expect(isConfirmedSnaMesaRelease(structuredClone(proposal!))).toBe(false);
  expect(proposal!.nextRevision).toBe(q.identity.revision+1);
  q.run.combat=JSON.parse(JSON.stringify(proposal!.state));q.identity.revision=proposal!.nextRevision;
  expect(q.run.combat.combatants.some(c=>c.temporarySummon)).toBe(false);
  expect(q.run.combat.temporarySummonsHost?.enginePilot).toBeUndefined();
  expect(Object.keys(q.run.combat.temporarySummonsHost!.occurrences)).toHaveLength(1);
  expect(hasSnaMesaPublicPilotPolicy(q.run,q.snap.privateRun)).toBe(false);
  expect(prepareSnaMesaTerminalRelease(q.host)).toBeNull();q.snap.authority=q.owner;
  expect(q.start().kind).toBe("manual");expect(q.slots().map(e=>e.spent)).toEqual([false,true]);
 });
});

it("GM explicit abandonment before anchor clears casting through canonical log, retains spent slot and resumes same turn",()=>{
 const q=fixture();q.enable();q.commit(q.start());expect(prepareSnaMesaGmAbandonCast(q.host).kind).toBe("manual");
 q.snap.authority=q.gm;
 const round=q.run.combat.round,index=q.run.combat.turnIndex;
 q.commit(prepareSnaMesaGmAbandonCast(q.host));expect(q.run.combat.combatants[0]!.pendingSpellCast).toBeUndefined();
 expect(q.run.combat.log.at(-1)?.type).toBe("concentration");
 q.commit(prepareSnaMesaSystemStep(q.host));q.commit(prepareSnaMesaSystemStep(q.host));
 const release=prepareSnaMesaTerminalRelease(q.host);expect(release).not.toBeNull();
 expect(release!.state.round).toBe(round);expect(release!.state.turnIndex).toBe(index);
 expect(release!.state.combatants[0]!.preparedEntries?.filter(e=>e.spent)).toHaveLength(1);
 expect(release!.state.temporarySummonsHost?.enginePilot).toBeUndefined();
});

describe("P3B expanded Mesa opt-in for Summon Monster & Summon Nature's Ally",()=>{
 it("requires explicit allowExpandedSummons opt-in; enforces class focuses, ASF=0, alignment opposition, and offers zero private leaks",()=>{
  const clericBuild:CharacterBuild={id:"cleric",ownerId:"owner",name:"Clérigo QA",raceId:"human",classId:"cleric",level:3,alignment:"NB",deityId:"pelor",
   baseScores:{str:12,dex:10,con:14,int:10,wis:18,cha:12},skillRanks:{concentration:6},feats:[],weaponId:"quarterstaff",armorId:null,shieldId:null,
   spells:["summon-monster-i"],xp:3000,grimoire:{revision:1,preparedSpells:{"1":["summon-monster-i"]}},inventoryInstances:[
    {instanceId:"holy-qa",itemId:"holy-symbol-silver",quantity:1,identified:true,origin:"starting",rulesVersion:"srd-3.5-v1",campaignId:"campaign"},
   ]};
  const hero:GmHeroMemberView={heroId:"cleric",userId:"owner",alias:"Cleric",build:clericBuild,vitals:initialHeroVitals(clericBuild,"2026-12-27T00:00:00Z")};
  const actor=combatantFromBuild(clericBuild,{x:2,y:2});
  const enemy=makeCombatant({id:"enemy",name:"QA foe",team:"monsters",hp:50,position:{x:5,y:2},abilities:{str:10,dex:10,con:10,int:10,wis:10,cha:10},bab:1,attacks:[]});
  const combat:CombatState={seed:11,rngState:11,round:1,turnIndex:0,initiative:[{id:"cleric",total:20,dex:10},{id:"enemy",total:10,dex:10}],combatants:[actor,enemy],map:{width:12,height:12,walls:[]},log:[],actionLog:[],status:"active"};
  const run:GmEncounterRunData={schemaVersion:1,encounterId:"encounter",revisionId:"enc-rev",revisionNumber:1,title:"QA",mapPresetId:"blank:grid",mapRef:{kind:"blank",mode:"grid",width:12,height:12},combat,
   unitControl:{},hiddenUnits:[],creatureSnapshots:{},vision:createInitialSessionVisionState({enabled:false,mode:"off",ambientLight:"bright"})};
  const identity={campaignId:"campaign",sessionId:"session",runId:"run",revision:10};
  const gm:SnaMesaAuthority={role:"gm",userId:"gm",activeMember:true,verifiedCampaignAccess:true,hasActiveDelegatedLease:false,activeDelegation:false};
  const owner:SnaMesaAuthority={...gm,role:"player",userId:"owner",ownerGrantRevision:"grant-1"};

  // Without holy symbol (pouch only), cleric SM capture fails closed!
  const pouchHero=structuredClone(hero);pouchHero.build.inventoryInstances![0]!.itemId="spell-component-pouch";
  expect(captureSnaMesaOrigins(run,[pouchHero],identity)!.expandedOrigins).toBeUndefined();

  const captured=captureSnaMesaOrigins(run,[hero],identity)!;
  expect(captured.origins).toHaveLength(0);
  expect(captured.expandedOrigins).toHaveLength(1);
  const entryId=actor.preparedEntries![0]!.entryId;
  const snap:SnaMesaLockedSnapshot={identity,run,privateRun:captured,authority:owner,phase:"combat",runActive:true,paused:false,pendingSceneRequests:false,ownHero:hero,commandKey:"sm1-cmd",reservedActorNamespace:ns};
  const host:SnaMesaHost={readLocked:()=>snap};

  // Enabling wolf pilot WITHOUT allowExpandedSummons refuses SM I!
  snap.privateRun=authorSnaMesaFacts(run,captured,identity,gm,{allowWolfPilot:true,terrain:"verified-dry-flat-ground",natureDevotionActorIds:[]})!;
  expect(prepareSnaMesaStart({type:"sna_cast_prepared",preparedEntryId:entryId,spellId:"summon-monster-i",optionKey:"celestial-dog",optionTier:1},host).kind).toBe("manual");

  // Enabling with allowExpandedSummons: true permits legal Celestial Dog and blocks opposed Fiendish Dire Rat!
  snap.privateRun=authorSnaMesaFacts(run,captured,identity,gm,{allowWolfPilot:true,terrain:"verified-dry-flat-ground",natureDevotionActorIds:[],allowExpandedSummons:true})!;
  const offers=projectSnaMesaPilotOffers(snap,{timerMode:"narrative-no-deadline",aooTimerSeconds:null});
  expect(offers.owner?.expandedEnabled).toBe(true);
  expect(offers.owner?.sources).toHaveLength(1);
  const optKeys=offers.owner!.sources![0]!.options.map(o=>o.optionKey);
  expect(optKeys).toContain("celestial-dog");
  expect(optKeys).not.toContain("fiendish-dire-rat"); // NB Cleric cannot summon evil
  expect(JSON.stringify(offers)).not.toContain("holy-qa");
  expect(JSON.stringify(offers)).not.toContain(captured.expandedOrigins![0]!.buildHash);

  expect(prepareSnaMesaStart({type:"sna_cast_prepared",preparedEntryId:entryId,spellId:"summon-monster-i",optionKey:"fiendish-dire-rat",optionTier:1},host).kind).toBe("manual");
  const started=prepareSnaMesaStart({type:"sna_cast_prepared",preparedEntryId:entryId,spellId:"summon-monster-i",optionKey:"celestial-dog",optionTier:1},host);
  expect(started.kind).toBe("prepared-mesa-pilot");
  if(started.kind!=="prepared-mesa-pilot")throw Error(started.reason);
  expect(isConfirmedP3bEngineProposal(started.proposal)).toBe(true);

  // Sorcerer wearing chainmail (ASF > 0) is rejected during origin capture!
  const sorcArmored:CharacterBuild={id:"sorc",ownerId:"owner",name:"Sorc QA",raceId:"human",classId:"sorcerer",level:4,alignment:"CN",
   baseScores:{str:10,dex:12,con:12,int:10,wis:10,cha:18},skillRanks:{},feats:[],weaponId:"quarterstaff",armorId:"chain-shirt",shieldId:null,
   spells:["summon-monster-i"],xp:6000,inventoryInstances:[{instanceId:"pouch-qa",itemId:"spell-component-pouch",quantity:1,identified:true,origin:"starting",rulesVersion:"srd-3.5-v1",campaignId:"campaign"}]};
  const sorcHero:GmHeroMemberView={heroId:"sorc",userId:"owner",alias:"Sorc",build:sorcArmored,vitals:initialHeroVitals(sorcArmored,"2026-12-27T00:00:00Z")};
  const sorcActor=combatantFromBuild(sorcArmored,{x:2,y:2});
  expect(sorcActor.arcaneSpellFailurePercent).toBeGreaterThan(0);
  const sorcRun={...run,combat:{...combat,combatants:[sorcActor,enemy],initiative:[{id:"sorc",total:20,dex:12},{id:"enemy",total:10,dex:10}]}};
  expect(captureSnaMesaOrigins(sorcRun,[sorcHero],identity)!.expandedOrigins).toBeUndefined();
 });
});
