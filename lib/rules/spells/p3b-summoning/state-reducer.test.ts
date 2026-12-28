import {prepareSummonSubturn,currentSummonSubturnActorId,isConfirmedSummonSchedulerDecision,publicSummonSchedulerResult,type SummonSchedulerHost} from "./subturn-scheduler";
import {arenaPayload} from "@/lib/server/arena-payload";
import {projectCampaignCombatForViewer,buildPartyCombatVisionObservers} from "@/lib/campaign/vision";
import {projectEncounterRunForGm,projectEncounterRunForPlayer} from "@/lib/game/gm-campaign/projection";
import {buildCombatVisionObservers} from "@/lib/game/gm-campaign/engine";
import {DEFAULT_GM_CAMPAIGN_SETTINGS,type GmEncounterRunData} from "@/lib/game/gm-campaign/types";
import {settleVictory} from "@/lib/game/arena-session";
import {persistentRewardMonsters,persistentRewardRecipients,isTemporarySummonIdentity} from "./state-projection";
import type {CharacterBuild} from "@/lib/rules/types";
import {describe,it,expect,vi} from "vitest";
import {makeCombatant} from "@/lib/rules/combat/factory";
import type {Combatant,CombatState} from "@/lib/rules/types";
import {prepareSummonHostStart,prepareSummonHostCompletion,prepareSummonHostTransition,type SummonHostRecord,type SummonHostDependencies,type SummonStartIntent,type SummonHostLocator,type SummonPreparedHostDelta} from "./host-lifecycle";
import {prepareTemporarySummonStateCommit,getSummonHostRow,permitsPersistentRewardOrProgression,projectVisibleSummonMetadata,stripPrivateSummonFields,projectSummonStateProposal,type TemporarySummonStateCommitDependencies,type TemporarySummonStateProposal} from "./state-reducer";
const cells=Array.from({length:20},(_,y)=>Array.from({length:20},(_,x)=>x+","+y)).flat();
function fixture(){
 const caster=makeCombatant({id:"pc",name:"Summit QA",team:"party",kind:"pc",ownerId:"owner",position:{x:2,y:2},abilities:{str:12,dex:12,con:12,int:10,wis:18,cha:10},hp:50,bab:4,attacks:[],casterLevel:5,spellcasting:"prepared",spellAbility:"wis"});
 caster.alignment="N";caster.preparedEntries=[{entryId:"druid-slot",spellId:"summon-natures-ally-iii",progressionId:"druid",circle:3,spent:false,executable:false,domainRestricted:false},{entryId:"other-slot",spellId:"summon-natures-ally-iii",progressionId:"druid",circle:3,spent:false,executable:false,domainRestricted:false}];
 caster.spells=[{id:"summon-natures-ally-iii",remaining:2}];
 caster.casterProgressions=[{listId:"druid",labelPt:"Druida",caster:"divine",casting:"prepared",spellAbility:"wis",casterLevel:5,effectiveTableLevel:5,maxUnlockedCircle:3,baseSlotsPerDay:[5,3,2,2]}];
 const enemy=makeCombatant({id:"enemy",name:"Hidden foe",team:"monsters",position:{x:5,y:5},abilities:{str:10,dex:10,con:10,int:10,wis:10,cha:10},hp:10,bab:1,attacks:[]});
 const state:CombatState={seed:1,rngState:1,round:1,turnIndex:0,initiative:[{id:"pc",total:20,dex:12},{id:"enemy",total:10,dex:10}],combatants:[caster,enemy],map:{width:20,height:20,walls:[]},log:[],actionLog:[],status:"active"};
 const record:SummonHostRecord={sessionId:"s",encounterId:"e",revision:3,state,casterTurn:4,actorAuthorized:true,lease:{id:"lease",actorId:"pc",controllerId:"owner",active:true},row:null};
 const intent:SummonStartIntent={sessionId:"s",encounterId:"e",actionId:"a",actorId:"pc",expectedRevision:3,preparedEntryId:"druid-slot",spellId:"summon-natures-ally-iii",optionKey:"wolf",optionTier:1,count:"d4+1"};
 const loc=():SummonHostLocator=>({...intent,expectedRevision:record.revision});
 const host:SummonHostDependencies={readCurrent:()=>record,deriveStartFacts:()=>({actionAndSlotAuthorized:true,componentsAvailable:true,canConcentrate:true,startEnvironmentVerified:true,actorIdNamespace:"123e4567-e89b-42d3-a456-426614174000",casterLevelBeforeNegativeLevels:5,effectiveCasterLevel:5,divineNoDeity:true}),deriveCompletionFacts:()=>({uninterrupted:true,concentrationSucceeded:true,canonicalCountDie:1,countLedgerVerified:true,knownCells:cells,aquaticCells:[],environmentVerified:true,placementSupported:true}),deriveTransitionFacts:()=>({kind:"expire",verified:true})};
 // Fixture implementation only. C will use canonical engine resource/action
 // helpers; B2 validates exact allowed change and rejects side effects.
 const commit:TemporarySummonStateCommitDependencies={readCurrent:()=>record,prepareCanonicalDebit:(actor,d)=>{
   const c=structuredClone(actor) as Combatant;
   if("entryId" in d){const e=c.preparedEntries!.find(e=>e.entryId===d.entryId)!;e.spent=true;c.spells.find(s=>s.id===e.spellId)!.remaining--;c.usedStandard=true;c.usedMove=true;c.usedFullRound=true;}
   else{c.usedStandard=true;}
   return c;
 }};
 const persist=(p:TemporarySummonStateProposal)=>{record.state=JSON.parse(JSON.stringify(p.state));record.revision=p.nextRevision;record.row=getSummonHostRow(record.state,loc());};
 const pc=()=>record.state.combatants.find(c=>c.id==="pc")!;
 return{record,intent,loc,host,commit,persist,pc};
}
function dvalue(d:ReturnType<typeof prepareSummonHostStart>):SummonPreparedHostDelta{expect(d.kind).toBe("prepared-host-delta");if(d.kind!=="prepared-host-delta")throw Error(d.reason);return d;}
function svalue(s:ReturnType<typeof prepareTemporarySummonStateCommit>):TemporarySummonStateProposal{expect(s.kind).toBe("prepared-state");if(s.kind!=="prepared-state")throw Error(s.reason);return s;}
const positions=[{x:3,y:2},{x:4,y:2}];
function started(f=fixture()){
 const d=dvalue(prepareSummonHostStart(f.intent,f.host));
 const s=svalue(prepareTemporarySummonStateCommit(f.loc(),d,f.commit));
 f.persist(s);f.record.casterTurn=5;f.record.state.round=2;f.record.revision+=2;
 f.pc().usedMove=false;f.pc().usedStandard=false;f.pc().usedFullRound=false;
 return f;
}
function completed(f=started()){
 const d=dvalue(prepareSummonHostCompletion(f.loc(),positions,f.host));
 const s=svalue(prepareTemporarySummonStateCommit(f.loc(),d,f.commit));
 f.persist(s);return{f,d,s};
}
describe("P3B B2 persisted temporary actor state reducer (not engine execution)",()=>{
 it("legacy state unchanged, no marker or accidental persistence eligibility changes",()=>{
  const f=fixture();
  expect(stripPrivateSummonFields(f.record.state)).toBe(f.record.state);
  expect(getSummonHostRow(f.record.state,f.loc())).toBeNull();
  expect(f.record.state.combatants.every(permitsPersistentRewardOrProgression)).toBe(true);
  expect(projectVisibleSummonMetadata(f.record.state,"owner",new Set(["pc"]))).toEqual([]);
 });
 it("start proposes atomic exact slot/round debit and ledger, clone only; other slot, current actor, RNG, turn and initiative unchanged",()=>{
  const f=fixture(),before=structuredClone(f.record),d=dvalue(prepareSummonHostStart(f.intent,f.host)),spy=vi.spyOn(Math,"random");
  const s=svalue(prepareTemporarySummonStateCommit(f.loc(),d,f.commit));
  expect(s).toMatchObject({executable:false,expectedRevision:3,nextRevision:4,noOpReplay:false});
  expect(f.record).toEqual(before);expect(spy).not.toHaveBeenCalled();spy.mockRestore();
  const pc=s.state.combatants[0]!;
  expect(pc.preparedEntries!.map(e=>e.spent)).toEqual([true,false]);expect(pc.spells[0]!.remaining).toBe(1);
  expect(pc).toMatchObject({usedStandard:true,usedMove:true,usedFullRound:true});
  expect(s.state).toMatchObject({rngState:before.state.rngState,round:before.state.round,turnIndex:before.state.turnIndex,initiative:before.state.initiative});
  expect(getSummonHostRow(s.state,f.loc())?.preparedEntryId).toBe("druid-slot");
 });
 it("rejects serialized/unsealed delta, stale state at same revision, forged debit side effects and host row drift",()=>{
  const f=fixture(),d=dvalue(prepareSummonHostStart(f.intent,f.host));
  expect(prepareTemporarySummonStateCommit(f.loc(),structuredClone(d),f.commit).kind).toBe("manual");
  f.pc().hp-=1;expect(prepareTemporarySummonStateCommit(f.loc(),d,f.commit).kind).toBe("manual");f.pc().hp+=1;
  const debit=f.commit.prepareCanonicalDebit;f.commit.prepareCanonicalDebit=(c,i)=>{const x=debit(c,i)!;x.hp+=10;return x;};
  expect(prepareTemporarySummonStateCommit(f.loc(),d,f.commit)).toMatchObject({kind:"manual",reason:"canonical-debit-not-verified"});
  f.commit.prepareCanonicalDebit=debit;
  f.record.revision+=1;expect(prepareTemporarySummonStateCommit(f.loc(),d,f.commit).kind).toBe("manual");
 });
 it("persist/reload canonical summons, independent ids/actions and real wolf stats, no additional initiative or rewards",()=>{
  const f=started(),before=structuredClone(f.record.state),{d,s}=completed(f);
  const created=s.state.combatants.filter(c=>c.temporarySummon);
  expect(created.map(c=>c.id)).toEqual(d.actorsToCreate.map(a=>a.combatant.id));expect(created).toHaveLength(2);
  expect(created.every(c=>!c.ownerId&&!c.companionMeta&&!permitsPersistentRewardOrProgression(c)&&c.temporarySummon?.turnAnchorActorId==="pc")).toBe(true);
  expect(s.state.initiative).toEqual(before.initiative);expect(s.state.turnIndex).toBe(before.turnIndex);expect(s.state.rngState).toBe(before.rngState);
  expect(s.state.combatants.find(c=>c.id==="pc")!.preparedEntries).toEqual(before.combatants[0]!.preparedEntries);
  const again=dvalue(prepareSummonHostCompletion(f.loc(),positions,f.host));
  const replay=svalue(prepareTemporarySummonStateCommit(f.loc(),again,f.commit));
  expect(replay).toMatchObject({noOpReplay:true,nextRevision:f.record.revision});expect(replay.state).toEqual(f.record.state);
 });
 it("does not allow a completion delta after controller lease revoked, or ledger identity mismatch",()=>{
  const f=started(),d=dvalue(prepareSummonHostCompletion(f.loc(),positions,f.host));f.record.actorAuthorized=false;f.record.systemTransitionAuthorized=true;f.record.lease.active=false;
  expect(prepareTemporarySummonStateCommit(f.loc(),d,f.commit).kind).toBe("manual");
  f.record.actorAuthorized=true;f.record.lease.active=true;
  f.record.row!.preparedEntryId="intruder";expect(prepareTemporarySummonStateCommit(f.loc(),d,f.commit).kind).toBe("manual");
 });
 it("HP 0 removal individual, canonical grapple release, natural consequences survive and tombstone prevents reappearance",()=>{
  const {f,d}=completed(),id=d.actorsToCreate[0]!.combatant.id,other=d.actorsToCreate[1]!.combatant.id;
  const c=f.record.state.combatants.find(c=>c.id===id)!;c.hp=0;
  const target=f.record.state.combatants.find(c=>c.id==="enemy")!;target.conditions.push("grappled");
  f.record.state.holds=[{id:"h",grapplerId:id,targetId:"enemy",mode:"normal",sourceAbilityId:"fixture-grab",initiatingAttackId:"bite",anchor:{x:5,y:5},roundStarted:2}];
  target.activeEffects=[{id:"natural-poison",effectSpecId:"natural:poison",sourceActorId:id,appliedRound:2,conditions:[],remainingRounds:2}];
  f.host.deriveTransitionFacts=()=>({kind:"despawn",despawnReason:"slain",temporaryActorId:id,verified:true});
  const transition=dvalue(prepareSummonHostTransition(f.loc(),f.host)),s=svalue(prepareTemporarySummonStateCommit(f.loc(),transition,f.commit));
  expect(s.state.combatants.some(c=>c.id===id)).toBe(false);expect(s.state.combatants.some(c=>c.id===other)).toBe(true);
  const e=s.state.combatants.find(c=>c.id==="enemy")!;expect(e.conditions).not.toContain("grappled");expect(e.activeEffects?.[0]?.id).toBe("natural-poison");expect(s.state.holds).toEqual([]);
  const occ=Object.values(s.state.temporarySummonsHost!.occurrences)[0]!;
  expect(occ.removedActorIds).toEqual([id]);expect(occ.activeActorIds).toEqual([other]);
  f.persist(s);const retry=dvalue(prepareSummonHostTransition(f.loc(),f.host));expect(svalue(prepareTemporarySummonStateCommit(f.loc(),retry,f.commit)).noOpReplay).toBe(true);
 });
 it("owner absent/lease revoked system expiry removes all without touching other actors or turn, terminal replay remains no-op",()=>{
  const {f,d}=completed();f.record.actorAuthorized=false;f.record.systemTransitionAuthorized=true;f.record.lease.active=false;f.record.casterTurn=10;
  // Owner could be incapacitated, with normal initiative slot still present.
  f.pc().hp=0;f.pc().conditions.push("unconscious");
  const initiative=structuredClone(f.record.state.initiative),turn=f.record.state.turnIndex;
  const transition=dvalue(prepareSummonHostTransition(f.loc(),f.host)),s=svalue(prepareTemporarySummonStateCommit(f.loc(),transition,f.commit));
  expect(s.state.combatants.map(c=>c.id)).toEqual(["pc","enemy"]);expect(s.state.initiative).toEqual(initiative);expect(s.state.turnIndex).toBe(turn);
  expect(Object.values(s.state.temporarySummonsHost!.occurrences)[0]!.removedActorIds).toEqual(d.actorsToCreate.map(a=>a.combatant.id));
  f.persist(s);const again=dvalue(prepareSummonHostTransition(f.loc(),f.host));expect(svalue(prepareTemporarySummonStateCommit(f.loc(),again,f.commit)).noOpReplay).toBe(true);
 });
 it("encounter ended can release only temporary group, no rewards; refuses dangling spell/zone dependency rather than deleting unsupported effects",()=>{
  const {f,d}=completed(),id=d.actorsToCreate[0]!.combatant.id;
  f.record.state.status="party_won";f.host.deriveTransitionFacts=()=>({kind:"despawn",despawnReason:"encounter-ended",verified:true});
  const e=f.record.state.combatants.find(c=>c.id==="enemy")!;
  e.activeEffects=[{id:"foreign-spell",effectSpecId:"spell:aid",sourceActorId:id,appliedRound:2,conditions:[],remainingRounds:10}];
  let transition=dvalue(prepareSummonHostTransition(f.loc(),f.host));expect(prepareTemporarySummonStateCommit(f.loc(),transition,f.commit)).toMatchObject({kind:"manual",reason:"unmodeled-dependent-effect"});
  e.activeEffects=[];transition=dvalue(prepareSummonHostTransition(f.loc(),f.host));
  const s=svalue(prepareTemporarySummonStateCommit(f.loc(),transition,f.commit));expect(s.state.status).toBe("party_won");expect(s.state.combatants.map(c=>c.id)).toEqual(["pc","enemy"]);expect(s.state.combatants.every(permitsPersistentRewardOrProgression)).toBe(true);
 });
 it("dismissal uses validated standard-action debit and never resets prepared slots",()=>{
  const {f}=completed();f.host.deriveTransitionFacts=()=>({kind:"despawn",despawnReason:"dismissed",dismissalAccessVerified:true,verified:true});
  const before=structuredClone(f.pc().preparedEntries),transition=dvalue(prepareSummonHostTransition(f.loc(),f.host));
  const s=svalue(prepareTemporarySummonStateCommit(f.loc(),transition,f.commit));expect(s.state.combatants[0]!.usedStandard).toBe(true);expect(s.state.combatants[0]!.preparedEntries).toEqual(before);expect(s.state.combatants).toHaveLength(2);
 });
 it("projection provides only authorized visible actor metadata and strips private ledger; no secret hidden ID in metadata/neutral result",()=>{
  const {f,d,s}=completed();const [visible,hidden]=d.actorsToCreate.map(a=>a.combatant.id);
  const view=projectVisibleSummonMetadata(f.record.state,"owner",new Set([visible!]));
  expect(view).toEqual([{actorId:visible,temporary:true,controllerIsViewer:true}]);
  expect(projectVisibleSummonMetadata(f.record.state,"other",new Set([visible!]))).toEqual([{actorId:visible,temporary:true,controllerIsViewer:false}]);
  expect(JSON.stringify(view)).not.toContain(hidden!);expect(JSON.stringify(view)).not.toContain("lease");
  expect(view[0]!.actorId).toMatch(/^summon:[0-9a-f-]{36}:0$/);expect(view[0]!.actorId).not.toMatch(/pc|owner|:e:/);
  const withoutCaster=structuredClone(f.record.state);withoutCaster.combatants=withoutCaster.combatants.filter(c=>c.id!=="pc");
  expect(projectVisibleSummonMetadata(withoutCaster,"other",new Set([visible!]))).toEqual(projectVisibleSummonMetadata(f.record.state,"other",new Set([visible!])));
  const stripped=stripPrivateSummonFields(f.record.state);
  expect(stripped.temporarySummonsHost).toBeUndefined();expect(stripped.combatants.every(c=>c.temporarySummon===undefined)).toBe(true);
  expect(f.record.state.temporarySummonsHost).toBeDefined();
  expect(projectSummonStateProposal(s)).toEqual(projectSummonStateProposal({kind:"manual",reason:"hidden target",public:s.public}));
 });
 it("refuses a second occurrence reusing the reserved opaque namespace before any debit",()=>{
  const f=started();
  const nextIntent={...f.intent,actionId:"b",preparedEntryId:"other-slot",expectedRevision:f.record.revision};
  // Real host lookup for a new occurrence gives no previous row, while state
  // retains all prior namespaces and tombstones authoritatively.
  f.record.row=null;
  const d=dvalue(prepareSummonHostStart(nextIntent,f.host));
  expect(prepareTemporarySummonStateCommit(nextIntent,d,f.commit)).toMatchObject({kind:"manual",reason:"duplicate-opaque-namespace"});
  expect(f.pc().preparedEntries![1]!.spent).toBe(false);
 });
});

describe("P3B C1 real DTO and reward entry points",()=>{
 function viewFixture(){
  const {f,d}=completed();
  const state=structuredClone(f.record.state),[visible,hidden]=d.actorsToCreate.map(a=>a.combatant.id);
  const h=state.combatants.find(c=>c.id===hidden)!;
  h.activeEffects=[{id:"invisibility-test",effectSpecId:"spell:invisibility",appliedRound:2,remainingRounds:10,conditions:[]}];
  state.log=[{type:"damage",message:"Evento privado "+hidden,actorId:hidden,targetId:"enemy"}];
  const run:GmEncounterRunData={schemaVersion:1,encounterId:"e",revisionId:"rev",revisionNumber:1,title:"Synthetic",mapPresetId:"blank",combat:state,unitControl:{},hiddenUnits:[],creatureSnapshots:{}};
  return {state,visible:visible!,hidden:hidden!,run};
 }
 function assertViewer(c:CombatState,visible:string,hidden:string){
  expect(c.combatants.find(x=>x.id===visible)).toMatchObject({hp:expect.any(Number),attacks:expect.any(Array),miniId:expect.any(String)});
  expect(c.combatants.some(x=>x.id===hidden)).toBe(false);
  const serialized=JSON.stringify(c);
  expect(serialized).not.toContain(hidden);
  expect(serialized).not.toContain("temporarySummon");
  expect(serialized).not.toContain('"leaseId"');
 }
 it("Arena PvE and PvP, Story solo and Coop, Mesa player: visible stat/token survives, hidden actor and host ledger never leave",()=>{
  const {state,visible,hidden,run}=viewFixture(), before=structuredClone(state);
  for(const mode of ["pvp","multiplayer"] as const){
   const payload=arenaPayload({id:"id",title:"Synthetic",mode,stage:1,seed:1,combat:state,settledStage:0,builds:[],version:1,updatedAt:new Date(),trades:[],damageHistory:{[hidden]:100}} as unknown as Parameters<typeof arenaPayload>[0],"owner");
   assertViewer(payload.combat,visible,hidden);
   expect(JSON.stringify(payload)).not.toContain(hidden);
  }
  assertViewer(projectCampaignCombatForViewer({combat:state,vision:null}).combat,visible,hidden);
  assertViewer(projectCampaignCombatForViewer({combat:state,vision:null,viewerHeroIds:["pc"],viewerUserId:"owner",stripSecrets:true}).combat,visible,hidden);
  const gmPlayer=projectEncounterRunForPlayer({run,viewerUserId:"owner",viewerHeroIds:["pc"],partyBuilds:[],settings:DEFAULT_GM_CAMPAIGN_SETTINGS,paused:true,yourHeroId:"pc"});
  assertViewer(gmPlayer.encounter.combat,visible,hidden);
  expect(JSON.stringify(gmPlayer.encounter)).not.toContain(hidden);
  const gm=projectEncounterRunForGm({run,viewerUserId:"gm",paused:true});
  expect(gm.combat.combatants.some(c=>c.id===hidden)).toBe(true);
  expect(JSON.stringify(gm.combat)).not.toContain("temporarySummon");
  expect(buildPartyCombatVisionObservers(state).map(o=>o.id)).toEqual(["pc"]);
  expect(buildCombatVisionObservers(state).map(o=>o.id)).toEqual(["pc"]);
  expect(state).toEqual(before);
 });
 it("Arena PvE hides secondary references to an invisible temporary actor without changing host effect state",()=>{
  const {state,visible,hidden}=viewFixture();
  const pc=state.combatants.find(c=>c.id==="pc")!;
  pc.activeEffects=[{id:"poison:"+hidden,effectSpecId:"poison",sourceActorId:hidden,appliedRound:2,remainingRounds:3,conditions:[],label:"Veneno"}];
  pc.aooMovementFrom=[hidden];
  const payload=arenaPayload({id:"id",title:"Synthetic",mode:"multiplayer",stage:1,seed:1,combat:state,settledStage:0,builds:[],version:1,updatedAt:new Date(),trades:[]} as unknown as Parameters<typeof arenaPayload>[0],"owner");
  assertViewer(payload.combat,visible,hidden);
  expect(payload.combat.combatants.find(c=>c.id==="pc")!.activeEffects?.[0]?.remainingRounds).toBe(3);
  expect(pc.activeEffects[0]!.sourceActorId).toBe(hidden);
 });
 it("XP calculation and actual local settlement ignore summoned recipients and defeated summons, including tombstoned identity",()=>{
  const {state,visible,hidden}=viewFixture(), before=structuredClone(state);
  const build:CharacterBuild={id:"pc",name:"QA",raceId:"elf",classId:"wizard",level:1,alignment:"N",baseScores:{str:8,dex:14,con:13,int:15,wis:12,cha:10},skillRanks:{},feats:["combat-casting"],weaponId:"quarterstaff",armorId:null,shieldId:null,spells:["magic-missile"],xp:0};
  state.status="party_won";
  for(const c of state.combatants)if(c.temporarySummon){c.team="monsters";c.cr=20;c.conditions=["dead"];c.usedItems=["torch"];}
  expect(persistentRewardMonsters(state).map(c=>c.id)).toEqual(["enemy"]);
  expect(persistentRewardRecipients(state,[build,{...build,id:visible},{...build,id:hidden}])).toEqual([build]);
  const reference={...state,combatants:state.combatants.filter(c=>!c.temporarySummon)};
  expect(settleVictory([build,{...build,id:hidden}],state)).toEqual(settleVictory([build],reference));
  const tombstone=Object.values(state.temporarySummonsHost!.occurrences)[0]!;
  const removed={...state,combatants:state.combatants.filter(c=>c.id!==hidden),temporarySummonsHost:{...state.temporarySummonsHost!,occurrences:{[tombstone.occurrenceId]:{...tombstone,activeActorIds:[],removedActorIds:[hidden]}}}};
  expect(isTemporarySummonIdentity(removed,hidden)).toBe(true);
  expect(before.combatants.find(c=>c.id===hidden)?.temporarySummon).toBeDefined();
 });
});

describe("P3B C2 pure caster-anchored subturn scheduler (not runtime)",()=>{
 function one(){
  const f=fixture();
  f.record.casterTurn=1;
  f.intent.spellId="summon-natures-ally-i";f.intent.count="one";f.intent.optionTier=1;
  for(const p of f.pc().preparedEntries!){p.spellId=f.intent.spellId;p.circle=1;}
  f.pc().spells=[{id:f.intent.spellId,remaining:2}];
  f.host.deriveCompletionFacts=()=>({uninterrupted:true,concentrationSucceeded:true,countLedgerVerified:true,knownCells:cells,aquaticCells:[],environmentVerified:true,placementSupported:true});
  const start=dvalue(prepareSummonHostStart(f.intent,f.host));f.persist(svalue(prepareTemporarySummonStateCommit(f.loc(),start,f.commit)));
  let boundary:NonNullable<ReturnType<SummonSchedulerHost["readCurrent"]>>["boundary"]="before-anchor";
  const scheduler:SummonSchedulerHost={readCurrent:()=>({state:f.record.state,revision:f.record.revision,boundary})};
  const run=(r=f.record.revision)=>prepareSummonSubturn(r,scheduler);
  const setBoundary=(v:typeof boundary)=>{boundary=v;};
  const nextRound=()=>{f.record.state.round++;f.record.casterTurn=f.record.state.round;f.record.revision++;f.record.state.turnIndex=0;f.pc().usedStandard=false;f.pc().usedMove=false;f.pc().usedFullRound=false;};
  const complete=()=>{
    expect(run()).toMatchObject({kind:"lifecycle",operation:"complete",casterTurn:f.record.state.round});
    const d=dvalue(prepareSummonHostCompletion(f.loc(),[positions[0]!],f.host));f.persist(svalue(prepareTemporarySummonStateCommit(f.loc(),d,f.commit)));
    return d.actorsToCreate[0]!.combatant.id;
  };
  const cursorCommit=(d:ReturnType<typeof run>)=>{expect(d.kind).toBe("cursor");if(d.kind!=="cursor")throw Error("cursor expected");expect(isConfirmedSummonSchedulerDecision(d)).toBe(true);expect(d.expectedRevision).toBe(f.record.revision);f.record.state=JSON.parse(JSON.stringify(d.state));f.record.revision=d.nextRevision;f.record.row=getSummonHostRow(f.record.state,f.loc());};
  return{f,run,setBoundary,nextRound,complete,cursorCommit};
 }
 it("one full round, begin one subturn and preserve exact caster initiative, RNG, actions, slot; reload resumes without reset and finish is idempotent",()=>{
  const q=one();expect(q.run()).toMatchObject({kind:"anchor-ready"});
  q.nextRound();const actorId=q.complete();const previous=structuredClone(q.f.record.state),start=q.run();
  expect(start).toMatchObject({kind:"cursor",operation:"begin",initializeCanonicalTurn:true,autoOnly:true,actorId,anchorActorId:"pc",executable:false});
  q.cursorCommit(start);
  expect(q.f.record.state.initiative).toEqual(previous.initiative);expect(q.f.record.state.turnIndex).toBe(previous.turnIndex);
  expect(q.f.record.state.rngState).toBe(previous.rngState);expect(q.f.record.state.combatants).toEqual(previous.combatants);
  expect(currentSummonSubturnActorId(q.f.record.state)).toBe(actorId);expect(q.run(start.kind==="cursor"?start.expectedRevision:0)).toMatchObject({kind:"blocked",reason:"stale-host-revision"});
  q.f.record.state.combatants.find(c=>c.id===actorId)!.usedStandard=true;
  q.setBoundary("within-subturn");expect(q.run()).toMatchObject({kind:"resume-subturn",actorId});
  expect(q.f.record.state.combatants.find(c=>c.id===actorId)!.usedStandard).toBe(true);
  q.setBoundary("after-subturn-finalized");const end=q.run();expect(end).toMatchObject({kind:"cursor",operation:"finish",initializeCanonicalTurn:false});
  q.cursorCommit(end);expect(currentSummonSubturnActorId(q.f.record.state)).toBeUndefined();expect(q.run()).toMatchObject({kind:"anchor-ready"});
  q.nextRound();q.setBoundary("before-anchor");expect(q.run()).toMatchObject({kind:"cursor",operation:"begin",actorId});
  expect(q.f.pc().preparedEntries?.filter(e=>e.spent)).toHaveLength(1);
  expect(JSON.stringify(publicSummonSchedulerResult(start))).not.toContain(actorId);
  expect(JSON.stringify(stripPrivateSummonFields(q.f.record.state))).not.toContain("scheduler");
 });
 it("cast interruption on absent or incapacitated caster, no spontaneous refund or RNG, pending reaction blocks boundary",()=>{
  const q=one();q.nextRound();q.f.pc().conditions.push("unconscious");
  expect(q.run()).toMatchObject({kind:"lifecycle",operation:"interrupt"});
  expect(q.f.pc().preparedEntries?.[0]?.spent).toBe(true);
  q.f.pc().conditions=[];q.f.record.state.pendingAoo={} as CombatState["pendingAoo"];
  expect(q.run()).toMatchObject({kind:"blocked",reason:"pending-canonical-resolution"});
  delete q.f.record.state.pendingAoo;
  q.f.record.state.interactiveRolls={enabled:true,phase:"combat",pending:[],pendingSpellSrBatches:{batch:{}}} as unknown as CombatState["interactiveRolls"];
  expect(q.run()).toMatchObject({kind:"blocked",reason:"pending-canonical-resolution"});
  delete q.f.record.state.interactiveRolls;
  q.f.record.state.turnIndex=1;expect(q.run()).toMatchObject({kind:"lifecycle",operation:"interrupt"});q.f.record.state.turnIndex=0;
  q.f.record.state.combatants=q.f.record.state.combatants.filter(c=>c.id!=="pc");
  expect(q.run()).toMatchObject({kind:"lifecycle",operation:"interrupt"});
 });
 it("active summon continues automatic subturn with dead/absent caster body, expires exactly before retained initiative boundary, never additional roll",()=>{
  const q=one();q.nextRound();const actorId=q.complete();
  q.f.pc().hp=-10;q.f.pc().conditions=["dead"];expect(q.run()).toMatchObject({kind:"cursor",operation:"begin",autoOnly:true});
  q.f.record.state.combatants=q.f.record.state.combatants.filter(c=>c.id!=="pc");
  expect(q.run()).toMatchObject({kind:"cursor",operation:"begin",actorId});
  q.f.record.state.round=7;q.f.record.casterTurn=7;
  expect(q.run()).toMatchObject({kind:"lifecycle",operation:"expire",casterTurn:7});
  q.f.record.state.round=8;q.f.record.state.initiative=q.f.record.state.initiative.filter(i=>i.id!=="pc");
  expect(q.run()).toMatchObject({kind:"lifecycle",operation:"expire",casterTurn:8});
 });
 it("slain temporary actor despawns before turn and terminal cursor never resurrects actor; P3 pending wins over any scheduler request",()=>{
  const q=one();q.nextRound();const actorId=q.complete();q.cursorCommit(q.run());
  q.f.record.state.combatants.find(c=>c.id===actorId)!.hp=0;
  q.f.record.state.pendingHellfireShield={} as CombatState["pendingHellfireShield"];expect(q.run()).toMatchObject({kind:"blocked",reason:"pending-canonical-resolution"});delete q.f.record.state.pendingHellfireShield;
  expect(q.run()).toMatchObject({kind:"lifecycle",operation:"slain",temporaryActorId:actorId});
  q.f.host.deriveTransitionFacts=()=>({kind:"despawn",despawnReason:"slain",temporaryActorId:actorId,verified:true});
  q.f.record.systemTransitionAuthorized=true;
  const delta=dvalue(prepareSummonHostTransition(q.f.loc(),q.f.host));
  q.f.persist(svalue(prepareTemporarySummonStateCommit(q.f.loc(),delta,q.f.commit)));
  expect(currentSummonSubturnActorId(q.f.record.state)).toBeUndefined();expect(q.run()).toMatchObject({kind:"cursor",operation:"finish"});
  q.cursorCommit(q.run());expect(q.run()).toMatchObject({kind:"anchor-ready"});
  expect(q.f.record.state.combatants.some(c=>c.id===actorId)).toBe(false);
 });
 it("refuses unsupported count, corrupt persisted row and absent canonical anchor while effect active; legacy remains unchanged",()=>{
  const f=fixture();expect(prepareSummonSubturn(f.record.revision,{readCurrent:()=>({state:f.record.state,revision:f.record.revision,boundary:"before-anchor"})})).toMatchObject({kind:"legacy"});
  const multi=completed();multi.f.record.state.round=5;expect(prepareSummonSubturn(multi.f.record.revision,{readCurrent:()=>({state:multi.f.record.state,revision:multi.f.record.revision,boundary:"before-anchor"})})).toMatchObject({kind:"blocked",reason:"unsupported-multiple-summons"});
  const q=one();q.nextRound();q.complete();
  q.f.record.state.initiative=q.f.record.state.initiative.filter(i=>i.id!=="pc");
  expect(q.run()).toMatchObject({kind:"blocked",reason:"missing-caster-anchor"});
  Object.values(q.f.record.state.temporarySummonsHost!.occurrences)[0]!.row.lifecycleFingerprint="tampered";
  expect(q.run()).toMatchObject({kind:"blocked",reason:"unverified-lifecycle"});
 });
});
