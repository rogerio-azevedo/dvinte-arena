import {describe,it,expect,vi} from "vitest";
import {makeCombatant} from "@/lib/rules/combat/factory";
import {applyAction,currentActor} from "@/lib/rules/combat/engine";
import type {Combatant,CombatState} from "@/lib/rules/types";
import {getMonster} from "@/lib/data/srd/monsters";
import {getHonestCatalogSupportForSpell,isSpellRuntimeExecutable} from "@/lib/rules/spells/runtime-contract";
import {getSummonHostRow} from "./state-reducer";
import type {SummonHostRecord,SummonHostLocator} from "./host-lifecycle";
import {
  C3A_SPELL_ID,prepareSnaOneWolfStart,prepareSnaOneWolfCompletion,prepareSnaOneWolfSystemTransition,
  publicSummonCastResult,isConfirmedSummonCastTransaction,
  type SummonCastHost,type SummonCastCanonicalBridge,type LockedSummonCastRecord,
} from "./cast-transaction";

const namespace="123e4567-e89b-42d3-a456-426614174000";
const cells=Array.from({length:12},(_,y)=>Array.from({length:12},(_,x)=>`${x},${y}`)).flat();
function fixture(){
 const caster=makeCombatant({id:"pc",name:"Druid synthetic",kind:"pc",ownerId:"owner",team:"party",hp:30,position:{x:2,y:2},abilities:{str:10,dex:12,con:12,int:10,wis:18,cha:10},bab:3,attacks:[],casterLevel:5,spellcasting:"prepared",spellAbility:"wis"});
 caster.alignment="N";
 // Reference spell stays non-executable in this branch. A fixture-only bridge
 // simulates the future exact debit; there is no user route for it.
 caster.preparedEntries=["first","second"].map(entryId=>({entryId,spellId:C3A_SPELL_ID,progressionId:"druid",circle:1,domainRestricted:false,spent:false,executable:false}));
 caster.spells=[{id:C3A_SPELL_ID,remaining:2}];
 caster.casterProgressions=[{listId:"druid",labelPt:"Druida",caster:"divine",casting:"prepared",spellAbility:"wis",casterLevel:5,effectiveTableLevel:5,maxUnlockedCircle:3,baseSlotsPerDay:[5,3,2,1]}];
 const enemy=makeCombatant({id:"enemy",name:"Synthetic opponent",team:"monsters",hp:20,position:{x:8,y:8},abilities:{str:10,dex:10,con:10,int:10,wis:10,cha:10},bab:1,attacks:[]});
 const state:CombatState={seed:1,rngState:1,round:1,turnIndex:0,initiative:[{id:caster.id,total:20,dex:12},{id:enemy.id,total:10,dex:10}],combatants:[caster,enemy],map:{width:12,height:12,walls:[]},log:[],actionLog:[],status:"active"};
 const r:SummonHostRecord={sessionId:"s",encounterId:"e",revision:1,state,casterTurn:1,actorAuthorized:true,systemTransitionAuthorized:true,lease:{id:"lease",actorId:"pc",controllerId:"owner",active:true},row:null};
 let boundary:LockedSummonCastRecord["boundary"]="normal-turn",visibility:LockedSummonCastRecord["visibilityPolicy"]="host-full-disclosure",authority=true;
 const loc=():SummonHostLocator=>({sessionId:"s",encounterId:"e",actionId:"cast",actorId:"pc",expectedRevision:r.revision});
 const input=()=>({...loc(),preparedEntryId:"second"});
 const inspectStart:SummonCastCanonicalBridge["inspectStart"]=()=>({facts:{actionAndSlotAuthorized:true,componentsAvailable:true,canConcentrate:true,startEnvironmentVerified:true,actorIdNamespace:namespace,casterLevelBeforeNegativeLevels:5,effectiveCasterLevel:5,divineNoDeity:true},threat:"clear",exactSlotAuthorized:true,fullRoundAvailable:true,divineFocusVerified:true});
 const bridge:SummonCastCanonicalBridge={inspectStart:vi.fn(inspectStart),inspectGeometry:vi.fn(()=>({knownCells:cells,drySupportedCells:cells,environmentVerified:true as const,placementSupported:true as const})),inspectCompletion:vi.fn(()=>({uninterrupted:true,concentrationSucceeded:true,countLedgerVerified:true})),prepareCanonicalDebit:vi.fn((a,d)=>{
  // Test-double of the future private canonical slot/full-round helpers,
  // intentionally not part of any executable runtime implementation.
  const c=structuredClone(a) as Combatant;
  if(!("entryId" in d))return null;
  const slot=c.preparedEntries!.find(e=>e.entryId===d.entryId);if(!slot)return null;slot.spent=true;
  c.spells.find(s=>s.id===slot.spellId)!.remaining--;c.usedStandard=true;c.usedMove=true;c.usedFullRound=true;return c;
 })};
 const host:SummonCastHost={readLocked:()=>({record:r,boundary,visibilityPolicy:visibility,authorityValid:authority,reservedActorNamespace:namespace}),canonical:bridge};
 const commit=(p:ReturnType<typeof prepareSnaOneWolfStart>)=>{
  expect(p.kind).toBe("prepared-transaction");if(p.kind!=="prepared-transaction")throw Error(p.reason);
  expect(isConfirmedSummonCastTransaction(p)).toBe(true);expect(p.expectedRevision).toBe(r.revision);
  r.state=JSON.parse(JSON.stringify(p.state));r.revision=p.nextRevision;r.casterTurn=r.state.round;r.row=getSummonHostRow(r.state,loc());
 };
 const advance=()=>{
  // Real pre-existing engine advances the caster and opponent one turn each;
  // C3b will install actual pending-cast/subturn hooks into this entry point.
  for(let n=0;n<2;n++){
   r.state=applyAction(r.state,{type:"end-turn",actorId:currentActor(r.state).id});
   r.revision++;r.casterTurn=r.state.round;r.row=getSummonHostRow(r.state,loc());
  }
  boundary="before-anchor";
 };
 return{r,host,bridge,input,loc,commit,advance,caster:()=>r.state.combatants.find(c=>c.id==="pc")!,
  setBoundary:(v:typeof boundary)=>{boundary=v;},setVisibility:(v:typeof visibility)=>{visibility=v;},setAuthority:(v:boolean)=>{authority=v;},inspectStart};
}
const pos={x:3,y:2};
describe("P3B C3a canonical transaction preparation (no runtime or public ingress)",()=>{
 it("real compendium reference, exact selected second slot, full-round flags; real engine advances one round, then one canonical wolf only",()=>{
  const q=fixture(),before=structuredClone(q.r),original=q.input(),random=vi.spyOn(Math,"random");
  expect(isSpellRuntimeExecutable(C3A_SPELL_ID)).toBe(false);expect(getHonestCatalogSupportForSpell(C3A_SPELL_ID)).not.toBe("automated");
  const start=prepareSnaOneWolfStart(original,q.host);
  expect(start).toMatchObject({kind:"prepared-transaction",operation:"start",executable:false,nextRevision:2,noOpReplay:false});
  expect(q.r).toEqual(before);q.commit(start);
  expect(q.caster().preparedEntries!.map(e=>e.spent)).toEqual([false,true]);
  expect(q.caster()).toMatchObject({usedStandard:true,usedMove:true,usedFullRound:true,spells:[{id:C3A_SPELL_ID,remaining:1}]});
  expect(q.r.state.combatants).toHaveLength(2);
  expect(prepareSnaOneWolfStart(original,q.host)).toMatchObject({kind:"prepared-transaction",noOpReplay:true,nextRevision:2});
  expect(prepareSnaOneWolfStart({...original,preparedEntryId:"first"},q.host)).toMatchObject({kind:"manual"});
  expect(q.bridge.prepareCanonicalDebit).toHaveBeenCalledTimes(1);
  expect(prepareSnaOneWolfCompletion({...q.loc(),position:pos},q.host)).toMatchObject({kind:"manual"});
  q.advance();expect(q.r.state.round).toBe(2);expect(currentActor(q.r.state).id).toBe("pc");
  const afterTurns=structuredClone(q.r.state),completionInput={...q.loc(),position:pos};
  const completion=prepareSnaOneWolfCompletion(completionInput,q.host);expect(completion).toMatchObject({kind:"prepared-transaction",operation:"complete",noOpReplay:false});
  expect(q.r.state).toEqual(afterTurns);q.commit(completion);
  expect(q.r.state.initiative).toEqual(afterTurns.initiative);expect(q.r.state.rngState).toBe(afterTurns.rngState);expect(q.r.state.round).toBe(2);
  const summoned=q.r.state.combatants.find(c=>c.temporarySummon)!;expect(summoned).toMatchObject({id:`summon:${namespace}:0`,templateId:"wolf",team:"party",position:pos,hp:getMonster("wolf").hp,temporarySummon:{awardsXP:false,dropsLoot:false,persistentInventory:false,companion:false,globalCharacter:false,expiresBeforeCasterTurn:7}});
  expect(summoned.attacks.length).toBeGreaterThan(0);expect(summoned.ownerId).toBeUndefined();expect(summoned.companionMeta).toBeUndefined();
  expect(prepareSnaOneWolfCompletion(completionInput,q.host)).toMatchObject({kind:"prepared-transaction",noOpReplay:true,nextRevision:q.r.revision});
  expect(prepareSnaOneWolfCompletion({...completionInput,position:{x:4,y:2}},q.host)).toMatchObject({kind:"manual"});
  expect(q.bridge.prepareCanonicalDebit).toHaveBeenCalledTimes(1);expect(random).not.toHaveBeenCalled();random.mockRestore();
 });
 it("restricted visibility is identically blocked regardless hidden actor or occupied point; bridge never consulted",()=>{
  const a=fixture(),b=fixture();a.setVisibility("restricted");b.setVisibility("restricted");
  b.r.state.combatants[1]!.position=pos;b.r.state.combatants[1]!.activeEffects=[{id:"invis",effectSpecId:"spell:invisibility",appliedRound:1,remainingRounds:10,conditions:[]}];
  expect(publicSummonCastResult(prepareSnaOneWolfStart(a.input(),a.host))).toEqual(publicSummonCastResult(prepareSnaOneWolfStart(b.input(),b.host)));
  expect(prepareSnaOneWolfStart(a.input(),a.host)).toMatchObject({kind:"manual"});expect(prepareSnaOneWolfStart(b.input(),b.host)).toMatchObject({kind:"manual"});
  expect(a.bridge.inspectStart).not.toHaveBeenCalled();expect(b.bridge.inspectStart).not.toHaveBeenCalled();
 });
 it("pre-debit guard: stale, denied, absent bridge, missing focus/threat/slot support, moved, wrong CL or duplicate entry",()=>{
  const q=fixture(),before=structuredClone(q.r);
  expect(prepareSnaOneWolfStart({...q.input(),expectedRevision:0},q.host).kind).toBe("manual");
  q.setAuthority(false);expect(prepareSnaOneWolfStart(q.input(),q.host).kind).toBe("manual");q.setAuthority(true);
  q.r.casterTurn=2;expect(prepareSnaOneWolfStart(q.input(),q.host).kind).toBe("manual");q.r.casterTurn=1;
  expect(prepareSnaOneWolfStart(q.input(),{...q.host,canonical:undefined}).kind).toBe("manual");
  const good=q.inspectStart(q.r,q.caster(),"second")!;
  for(const bad of [{...good,threat:"threatened" as const},{...good,facts:{...good.facts,componentsAvailable:false}},{...good,facts:{...good.facts,casterLevelBeforeNegativeLevels:99,effectiveCasterLevel:99}}]){
   q.bridge.inspectStart=()=>bad;expect(prepareSnaOneWolfStart(q.input(),q.host).kind).toBe("manual");
  }
  q.bridge.inspectStart=q.inspectStart;q.caster().usedMove=true;expect(prepareSnaOneWolfStart(q.input(),q.host).kind).toBe("manual");q.caster().usedMove=false;
  q.caster().preparedEntries![1]!.domainRestricted=true;expect(prepareSnaOneWolfStart(q.input(),q.host).kind).toBe("manual");q.caster().preparedEntries![1]!.domainRestricted=false;
  q.caster().preparedEntries!.push({...q.caster().preparedEntries![1]!});expect(prepareSnaOneWolfStart(q.input(),q.host).kind).toBe("manual");q.caster().preparedEntries!.pop();
  q.bridge.inspectGeometry=()=>({knownCells:["2,2"],drySupportedCells:["2,2"],environmentVerified:true,placementSupported:true});
  expect(prepareSnaOneWolfStart(q.input(),q.host).kind).toBe("manual");expect(q.bridge.prepareCanonicalDebit).not.toHaveBeenCalled();expect(q.r).toEqual(before);
 });
 it("rechecks exact host locked snapshot and debit callback cannot change another slot or resources",()=>{
  const q=fixture(),old=q.host.readLocked;
  let calls=0;q.host.readLocked=l=>{if(++calls===2)q.r.revision++;return old(l);};
  expect(prepareSnaOneWolfStart(q.input(),q.host)).toMatchObject({kind:"manual",reason:"host-context-changed"});
  expect(q.bridge.prepareCanonicalDebit).not.toHaveBeenCalled();
  const t=fixture();t.bridge.prepareCanonicalDebit=(a)=>{const c=structuredClone(a) as Combatant;c.preparedEntries![0]!.spent=true;c.hp=1;return c;};
  expect(prepareSnaOneWolfStart(t.input(),t.host)).toMatchObject({kind:"manual",reason:"canonical-debit-not-verified"});
  expect(t.caster().hp).toBe(30);expect(t.caster().preparedEntries!.every(e=>!e.spent)).toBe(true);
 });
 it("completion validates current geometry and canonical concentration; failed concentration loses exact slot, no wolf",()=>{
  const q=fixture();q.commit(prepareSnaOneWolfStart(q.input(),q.host));q.advance();
  // Occupied, wall, out of range, non-supporting habitat stay manual; no
  // further debit. Still an active cast until canonical resolution.
  expect(prepareSnaOneWolfCompletion({...q.loc(),position:{x:2,y:2}},q.host).kind).toBe("manual");
  q.r.state.map.walls.push("3,2");expect(prepareSnaOneWolfCompletion({...q.loc(),position:pos},q.host).kind).toBe("manual");q.r.state.map.walls=[];
  expect(prepareSnaOneWolfCompletion({...q.loc(),position:{x:11,y:11}},q.host).kind).toBe("manual");
  q.bridge.inspectCompletion=()=>null;expect(prepareSnaOneWolfCompletion({...q.loc(),position:pos},q.host).kind).toBe("manual");
  q.bridge.inspectCompletion=()=>({uninterrupted:false,concentrationSucceeded:false,countLedgerVerified:true});
  const failed=prepareSnaOneWolfCompletion({...q.loc(),position:pos},q.host);q.commit(failed);
  expect(q.r.state.combatants).toHaveLength(2);expect(q.caster().preparedEntries!.map(e=>e.spent)).toEqual([false,true]);
  expect(q.bridge.prepareCanonicalDebit).toHaveBeenCalledTimes(1);
 });
 it("system interruption follows real scheduler authority; human cannot choose reason and expired/cancelled receipt cannot respawn",()=>{
  const q=fixture();q.commit(prepareSnaOneWolfStart(q.input(),q.host));q.advance();
  q.caster().conditions=["unconscious"];q.r.actorAuthorized=false;q.r.lease.active=false;q.setVisibility("restricted");
  const input=q.loc(),transition=prepareSnaOneWolfSystemTransition(input,q.host);q.commit(transition);
  expect(q.r.state.combatants).toHaveLength(2);expect(q.r.state.temporarySummonsHost).toBeDefined();
  expect(q.caster().preparedEntries![1]!.spent).toBe(true);
  expect(prepareSnaOneWolfSystemTransition(input,q.host)).toMatchObject({kind:"prepared-transaction",noOpReplay:true});
  expect(prepareSnaOneWolfCompletion({...q.loc(),position:pos},q.host).kind).toBe("manual");
 });
});
