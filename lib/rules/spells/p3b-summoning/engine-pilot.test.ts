import {arenaPayload} from "@/lib/server/arena-payload";
import {chooseVerifiedSnaAutomaticAction} from "./engine-pilot-ai";
import {describe,it,expect} from "vitest";
import {makeCombatant} from "@/lib/rules/combat/factory";
import {
 applyAction,applyVerifiedSnaEngineHostAction,currentActor,getLegalActions,isConfirmedSnaEnginePilotProposal,
 prepareVerifiedSnaEngineStart,prepareVerifiedSnaEngineCompletion,prepareVerifiedSnaEngineBoundary,prepareVerifiedSnaEngineSystemTransition,
 type SnaCanonicalEngineHost,
} from "@/lib/rules/combat/engine";
import type {CombatState,CombatAction} from "@/lib/rules/types";
import {isSpellRuntimeExecutable} from "@/lib/rules/spells/runtime-contract";
import {getSummonHostRow} from "./state-reducer";
import {persistentRewardMonsters,stripPrivateSummonFields} from "./state-projection";
import type {SummonHostRecord,SummonHostLocator} from "./host-lifecycle";
import type {LockedSummonCastRecord} from "./cast-transaction";
const cells=Array.from({length:12},(_,y)=>Array.from({length:12},(_,x)=>`${x},${y}`)).flat();
const ns="123e4567-e89b-42d3-a456-426614174000",spell="summon-natures-ally-i",pos={x:3,y:2};
function fixture(){
 const pc=makeCombatant({id:"pc",name:"Druid synthetic",ownerId:"owner",team:"party",kind:"pc",position:{x:2,y:2},abilities:{str:10,dex:12,con:10,int:10,wis:18,cha:10},hp:100,bab:2,attacks:[],casterLevel:2,spellcasting:"prepared",spellAbility:"wis"});
 pc.alignment="N";pc.concentration=0;pc.preparedEntries=["first","second"].map(entryId=>({entryId,spellId:spell,progressionId:"druid",circle:1,spent:false,executable:false,domainRestricted:false}));
 pc.spells=[{id:spell,remaining:2}];pc.casterProgressions=[{listId:"druid",labelPt:"Druida",caster:"divine",casting:"prepared",spellAbility:"wis",casterLevel:2,effectiveTableLevel:2,maxUnlockedCircle:1,baseSlotsPerDay:[4,2]}];
 const enemy=makeCombatant({id:"enemy",name:"Foe synthetic",team:"monsters",position:{x:4,y:2},abilities:{str:10,dex:10,con:10,int:10,wis:10,cha:10},hp:100,bab:30,
  attacks:[{id:"sword",name:"Sword",kind:"melee",damage:"1d6",damageType:"slashing",critRange:20,critMultiplier:2,rangeIncrement:0,reachFeet:5,attackBonus:30,damageBonus:30}]});
 const state:CombatState={seed:73,rngState:73,round:1,turnIndex:0,initiative:[{id:pc.id,total:20,dex:12},{id:enemy.id,total:10,dex:10}],combatants:[pc,enemy],map:{width:12,height:12,walls:[]},log:[],actionLog:[],status:"active"};
 const r:SummonHostRecord={sessionId:"s",encounterId:"e",revision:1,state,casterTurn:1,actorAuthorized:true,systemTransitionAuthorized:true,lease:{id:"lease",actorId:"pc",controllerId:"owner",active:true},row:null};
 let boundary:LockedSummonCastRecord["boundary"]="normal-turn",visibility:LockedSummonCastRecord["visibilityPolicy"]="host-full-disclosure",focus=true,authority=true;
 const host:SnaCanonicalEngineHost={readLocked:()=>({record:r,boundary,visibilityPolicy:visibility,authorityValid:authority,reservedActorNamespace:ns}),
  verifyDruidFocusAndOrigin:()=>focus?{divineFocusVerified:true,divineNoDeity:true}:null,
  inspectGeometry:()=>({knownCells:cells,drySupportedCells:cells,environmentVerified:true,placementSupported:true,brightLightingVerified:true})};
 const loc=():SummonHostLocator=>({sessionId:"s",encounterId:"e",actionId:"cast",actorId:"pc",expectedRevision:r.revision});
 const input=()=>({...loc(),preparedEntryId:"second"});
 const commit=(p:ReturnType<typeof prepareVerifiedSnaEngineStart>)=>{
  expect(p).not.toBeNull();if(!p)throw Error("host proposal missing");
  expect(isConfirmedSnaEnginePilotProposal(p)).toBe(true);expect(p.expectedRevision).toBe(r.revision);
  r.state=JSON.parse(JSON.stringify(p.state));r.revision=p.nextRevision;r.casterTurn=r.state.round;r.row=getSummonHostRow(r.state,loc());
  expect(r.state.initiative.map(e=>e.id)).toEqual(["pc","enemy"]);
  for(const c of r.state.combatants.filter(c=>c.temporarySummon)){
   expect(c.ownerId).toBeUndefined();expect(c.companionMeta).toBeUndefined();
   expect(c.temporarySummon).toMatchObject({initiativeRoll:false,awardsXP:false,dropsLoot:false,globalCharacter:false,persistentInventory:false});
  }
  expect(persistentRewardMonsters(r.state).map(c=>c.id)).toEqual(["enemy"]);
 };
 const action=(a:CombatAction)=>{commit(applyVerifiedSnaEngineHostAction(r.state,loc(),host,a));};
 const end=()=>action({type:"end-turn",actorId:currentActor(r.state).id});
 const setBoundary=(v:typeof boundary)=>{boundary=v;};
 const begin=()=>commit(prepareVerifiedSnaEngineStart(r.state,input(),host));
 const advanceToAnchor=()=>{end();end();boundary="before-anchor";};
 const complete=()=>commit(prepareVerifiedSnaEngineCompletion(r.state,{...loc(),position:pos},host));
 const tickBoundary=()=>commit(prepareVerifiedSnaEngineBoundary(r.state,loc(),host));
 return{r,host,loc,input,begin,complete,advanceToAnchor,tickBoundary,action,end,commit,setBoundary,pc:()=>r.state.combatants.find(c=>c.id==="pc")!,wolf:()=>r.state.combatants.find(c=>c.temporarySummon),
  enemy:()=>r.state.combatants.find(c=>c.id==="enemy")!,setFocus:(v:boolean)=>{focus=v;},setVisibility:(v:typeof visibility)=>{visibility=v;},setAuthority:(v:boolean)=>{authority=v;}};
}
describe("C3b internal canonical SNA I engine pilot (no registry or public ingress)",()=>{
 it("canonical slot/full-round debit, pause before anchor after one round, one wolf real action, own subturn, same initiative and expiry",()=>{
  const q=fixture(),original=structuredClone(q.r.state);expect(isSpellRuntimeExecutable(spell)).toBe(false);
  q.begin();
  expect(q.pc().preparedEntries?.map(e=>e.spent)).toEqual([false,true]);
  expect(q.pc()).toMatchObject({usedStandard:true,usedMove:true,usedFullRound:true,pendingSpellCast:{summonHostPilot:true,startedRound:1,roundsTotal:1}});
  expect(q.r.state.rngState).toBe(original.rngState);
  expect(()=>applyAction(q.r.state,{type:"end-turn",actorId:"pc"})).toThrow("host autorizado");
  expect(q.wolf()).toBeUndefined();
  q.advanceToAnchor();
  expect(q.r.state.round).toBe(2);expect(q.r.state.temporarySummonsHost?.enginePilot?.pendingBoundary).toMatchObject({round:2,turnIndex:0,kind:"pre-turn"});
  expect(q.r.state.log.filter(e=>e.type==="turn"&&e.actorId==="pc")).toHaveLength(0);
  expect(applyVerifiedSnaEngineHostAction(q.r.state,q.loc(),q.host,{type:"end-turn",actorId:"pc"})).toBeNull();
  const completedInput={...q.loc(),position:pos};q.complete();expect(q.wolf()?.templateId).toBe("wolf");expect(q.pc().pendingSpellCast).toBeUndefined();
  expect(q.r.state.initiative).toEqual(original.initiative);
  expect(q.r.state.combatants).toHaveLength(3);
  expect(persistentRewardMonsters(q.r.state).map(c=>c.id)).toEqual(["enemy"]);
  expect(JSON.stringify(stripPrivateSummonFields(q.r.state))).not.toContain("temporarySummonsHost");
  q.tickBoundary();const wolf=q.wolf()!;
  expect(currentActor(q.r.state).id).toBe(wolf.id);expect(q.r.state.turnIndex).toBe(0);expect(wolf.usedStandard).toBe(false);
  expect(prepareVerifiedSnaEngineBoundary(q.r.state,q.loc(),q.host)).toBeNull();
  expect(applyVerifiedSnaEngineHostAction(q.r.state,{...q.loc(),expectedRevision:q.r.revision-1},q.host,{type:"end-turn",actorId:wolf.id})).toBeNull();
  expect(prepareVerifiedSnaEngineCompletion(q.r.state,completedInput,q.host)).toMatchObject({noOpReplay:true,nextRevision:q.r.revision});
  const attack=chooseVerifiedSnaAutomaticAction(q.r.state,q.loc(),q.host);
  expect(attack).toMatchObject({actorId:wolf.id,targetId:"enemy"});q.action(attack!);
  expect(q.r.state.log.some(e=>e.actorId===wolf.id&&["attack","damage","miss"].includes(e.type))).toBe(true);
  expect(q.wolf()?.usedStandard).toBe(true);
  q.end();
  expect(currentActor(q.r.state).id).toBe("pc");expect(q.r.state.round).toBe(2);expect(q.r.state.turnIndex).toBe(0);
  expect(q.r.state.log.filter(e=>e.type==="turn"&&e.actorId==="pc")).toHaveLength(1);
  expect(q.pc().usedStandard).toBe(false);
  expect(q.pc().preparedEntries?.map(e=>e.spent)).toEqual([false,true]);
  q.advanceToAnchor();expect(q.r.state.round).toBe(3);q.tickBoundary();
  expect(currentActor(q.r.state).id).toBe(wolf.id);expect(q.wolf()?.usedStandard).toBe(false);
  q.end();expect(currentActor(q.r.state).id).toBe("pc");
  q.advanceToAnchor();expect(q.r.state.round).toBe(4);
  q.commit(prepareVerifiedSnaEngineSystemTransition(q.r.state,q.loc(),q.host));
  expect(q.wolf()).toBeUndefined();q.tickBoundary();expect(currentActor(q.r.state).id).toBe("pc");
  expect(q.r.state.initiative).toEqual(original.initiative);
  expect(q.pc().preparedEntries?.map(e=>e.spent)).toEqual([false,true]);
  expect(prepareVerifiedSnaEngineBoundary(q.r.state,q.loc(),q.host)).toBeNull();
 });
 it("preflight canonical full-round/action/focus/actual enemy threat, no registry or forged host bypass",()=>{
  const q=fixture(),before=structuredClone(q.r.state);q.setFocus(false);expect(prepareVerifiedSnaEngineStart(q.r.state,q.input(),q.host)).toBeNull();q.setFocus(true);
  q.pc().usedMove=true;expect(prepareVerifiedSnaEngineStart(q.r.state,q.input(),q.host)).toBeNull();q.pc().usedMove=false;
  q.enemy().position={x:3,y:2};expect(prepareVerifiedSnaEngineStart(q.r.state,q.input(),q.host)).toBeNull();q.enemy().position={x:4,y:2};
  q.setVisibility("restricted");expect(prepareVerifiedSnaEngineStart(q.r.state,q.input(),q.host)).toBeNull();q.setVisibility("host-full-disclosure");
  q.setAuthority(false);expect(prepareVerifiedSnaEngineStart(q.r.state,q.input(),q.host)).toBeNull();q.setAuthority(true);
  expect(q.r.state).toEqual(before);
  expect(getLegalActions(q.r.state,"pc").some(a=>a.spellId===spell)).toBe(false);
 });
 it("actual engine attack damage during one-round casting triggers real concentration check, no slot refund or wolf after failure",()=>{
  const q=fixture();q.begin();q.end();expect(currentActor(q.r.state).id).toBe("enemy");
  // Enemy was initially out of threat; now takes one actual move and hit.
  q.action({type:"move",actorId:"enemy",path:[{x:4,y:2},{x:3,y:2}]});
  q.action({type:"attack",actorId:"enemy",attackId:"sword",targetId:"pc"});
  expect(q.r.state.log.some(e=>e.type==="concentration"&&e.actorId==="pc"&&e.dice?.length)).toBe(true);
  expect(q.pc().hp).toBeLessThan(100);expect(q.pc().pendingSpellCast).toBeUndefined();
  q.setBoundary("before-anchor");expect(q.r.state.round).toBe(1);
  expect(prepareVerifiedSnaEngineCompletion(q.r.state,{...q.loc(),position:pos},q.host)).toBeNull();
  q.commit(prepareVerifiedSnaEngineSystemTransition(q.r.state,q.loc(),q.host));
  expect(q.wolf()).toBeUndefined();expect(q.pc().preparedEntries?.map(e=>e.spent)).toEqual([false,true]);
  q.tickBoundary();expect(currentActor(q.r.state).id).toBe("enemy");
  q.end();expect(q.r.state.round).toBe(2);expect(currentActor(q.r.state).id).toBe("pc");
 });
});

describe("C3b host boundary safety",()=>{
 it("dead or absent caster body retains the real initiative slot; wolf acts independently, then canonical skip advances past dead caster",()=>{
  const q=fixture();q.begin();q.advanceToAnchor();q.complete();q.tickBoundary();q.end();
  // Authoritative synthetic casualty state, retaining the original initiative.
  q.pc().hp=-10;q.pc().conditions=["dead"];
  // The real engine's end-turn/skip handles the incapacitated caster after
  // the next anchored automatic summon. Host lease may be inactive.
  q.r.lease.active=false;q.r.actorAuthorized=false;
  q.end();expect(currentActor(q.r.state).id).toBe("enemy");q.end();q.setBoundary("before-anchor");
  expect(q.r.state.round).toBe(3);expect(q.r.state.turnIndex).toBe(0);
  expect(q.r.state.temporarySummonsHost?.enginePilot?.pendingBoundary).toMatchObject({round:3,turnIndex:0});
  q.tickBoundary();expect(currentActor(q.r.state).id).toBe(q.wolf()!.id);
  q.end();expect(currentActor(q.r.state).id).toBe("enemy");expect(q.r.state.turnIndex).toBe(1);
  q.end();q.setBoundary("before-anchor");
  expect(q.r.state.round).toBe(4);q.commit(prepareVerifiedSnaEngineSystemTransition(q.r.state,q.loc(),q.host));
  expect(q.wolf()).toBeUndefined();
 });
 it("missing caster body does not expose a nonexistent actor or skip its retained anchor; expiry leaves no summon",()=>{
  const q=fixture();q.begin();q.advanceToAnchor();q.complete();q.tickBoundary();q.end();q.end();
  expect(currentActor(q.r.state).id).toBe("enemy");
  q.r.state.combatants=q.r.state.combatants.filter(c=>c.id!=="pc");q.r.actorAuthorized=false;q.r.lease.active=false;
  q.end();q.setBoundary("before-anchor");
  expect(q.r.state.round).toBe(3);expect(q.r.state.turnIndex).toBe(0);
  expect(q.r.state.temporarySummonsHost?.enginePilot?.pendingBoundary).toMatchObject({round:3,turnIndex:0});
  q.tickBoundary();expect(currentActor(q.r.state).id).toBe(q.wolf()!.id);
  q.end();expect(currentActor(q.r.state).id).toBe("enemy");expect(q.r.state.turnIndex).toBe(1);
  q.end();q.setBoundary("before-anchor");q.commit(prepareVerifiedSnaEngineSystemTransition(q.r.state,q.loc(),q.host));
  expect(q.wolf()).toBeUndefined();q.tickBoundary();expect(q.r.state.status).toBe("party_lost");
 });
 it("actual automatic selection uses wolf perception, invisible target cannot be attacked; projected visible wolf does not identify hidden caster",()=>{
  const q=fixture();q.begin();q.advanceToAnchor();q.complete();q.tickBoundary();
  const wolf=q.wolf()!;
  q.enemy().activeEffects=[{id:"enemy-invisible",effectSpecId:"spell:invisibility",appliedRound:2,remainingRounds:3,conditions:[]}];
  expect(chooseVerifiedSnaAutomaticAction(q.r.state,q.loc(),q.host)).toMatchObject({type:"end-turn",actorId:wolf.id});
  expect(applyVerifiedSnaEngineHostAction(q.r.state,q.loc(),q.host,{type:"attack",actorId:wolf.id,attackId:wolf.attacks[0]!.id,targetId:"enemy"})).toBeNull();
  q.enemy().activeEffects=[];q.enemy().ownerId="rival";
  q.pc().activeEffects=[{id:"hidden-caster",effectSpecId:"spell:invisibility",appliedRound:2,remainingRounds:3,conditions:[]}];
  const view=arenaPayload({id:"test",title:"Synthetic",mode:"pvp",stage:1,seed:1,combat:q.r.state,settledStage:0,builds:[],version:1,updatedAt:new Date(),trades:[]} as unknown as Parameters<typeof arenaPayload>[0],"rival");
  expect(view.combat.combatants.some(c=>c.id===wolf.id)).toBe(true);
  expect(view.combat.combatants.some(c=>c.id==="pc")).toBe(false);
  expect(JSON.stringify(view.combat)).not.toContain("Druid synthetic");
  expect(JSON.stringify(view.combat)).not.toContain("temporarySummon");
  expect(JSON.stringify(view.combat)).not.toContain('"leaseId"');
 });
 it("actual attack slays temporary wolf mid-turn: host despawns before another action, no corpse or repeated enemy tick",()=>{
  const q=fixture();q.begin();q.advanceToAnchor();q.complete();q.tickBoundary();
  const wolfId=q.wolf()!.id;q.end();q.end();expect(currentActor(q.r.state).id).toBe("enemy");
  q.action({type:"attack",actorId:"enemy",attackId:"sword",targetId:wolfId});
  expect(q.wolf()!.hp).toBeLessThanOrEqual(0);
  expect(q.r.state.temporarySummonsHost?.enginePilot?.pendingBoundary).toMatchObject({kind:"mid-turn"});
  const turns=q.r.state.log.filter(e=>e.type==="turn"&&e.actorId==="enemy").length;
  expect(applyVerifiedSnaEngineHostAction(q.r.state,q.loc(),q.host,{type:"end-turn",actorId:"enemy"})).toBeNull();
  q.setBoundary("before-anchor");q.commit(prepareVerifiedSnaEngineSystemTransition(q.r.state,q.loc(),q.host));
  expect(q.wolf()).toBeUndefined();
  q.tickBoundary();expect(currentActor(q.r.state).id).toBe("enemy");
  expect(q.r.state.log.filter(e=>e.type==="turn"&&e.actorId==="enemy")).toHaveLength(turns);
  expect(q.enemy().usedStandard).toBe(true);
 });
 it("pending resolution also holds victory; canonical end cleanup removes temporary actor without reward or repeat",()=>{
  const q=fixture();q.begin();q.advanceToAnchor();q.complete();
  q.enemy().hp=0;q.enemy().conditions=["dead"];
  q.r.state.pendingAoo={} as CombatState["pendingAoo"];
  expect(prepareVerifiedSnaEngineBoundary(q.r.state,q.loc(),q.host)).toBeNull();expect(q.r.state.status).toBe("active");
  delete q.r.state.pendingAoo;q.tickBoundary();
  expect(q.r.state.status).toBe("party_won");q.setBoundary("encounter-ended");
  q.commit(prepareVerifiedSnaEngineSystemTransition(q.r.state,q.loc(),q.host));
  expect(q.wolf()).toBeUndefined();expect(q.r.state.combatants.map(c=>c.id)).toEqual(["pc","enemy"]);
 });
 it("P3/reaction pending blocks boundary and ordinary action with no tick or extra initiative; forged token rejected",()=>{
  const q=fixture();q.begin();q.advanceToAnchor();q.complete();
  q.r.state.pendingAoo={} as CombatState["pendingAoo"];
  const before=structuredClone(q.r.state);
  expect(prepareVerifiedSnaEngineBoundary(q.r.state,q.loc(),q.host)).toBeNull();
  expect(applyVerifiedSnaEngineHostAction(q.r.state,q.loc(),q.host,{type:"end-turn",actorId:"pc"})).toBeNull();
  expect(()=>applyAction(q.r.state,{type:"end-turn",actorId:"pc"},{snaEnginePilotToken:{revision:q.r.revision}})).toThrow("host autorizado");
  expect(q.r.state).toEqual(before);delete q.r.state.pendingAoo;
  q.tickBoundary();expect(currentActor(q.r.state).id).toBe(q.wolf()!.id);
 });
});

const qaDbUrl=process.env.SNA_PILOT_QA_DATABASE_URL?.trim();
describe.skipIf(!qaDbUrl)("C3b internal pilot persisted in actual arena JSONB (disposable PG, not live ingress)",()=>{
 it("real arena row CAS, reload round/slot/temporary actor, race cannot double-commit and character rows unchanged",async()=>{
  const url=new URL(qaDbUrl!);
  if(!["127.0.0.1","localhost","::1"].includes(url.hostname)||url.pathname!=="/snaqa"||url.username!=="snaqa")throw Error("Use disposable snaqa loopback DB");
  const {Pool}=await import("pg"),db=new Pool({connectionString:qaDbUrl,max:2});
  const q=fixture(),id="synthetic-sna-pilot";
  try{
   const identity=(await db.query("select current_database() db,current_user role")).rows[0];
   expect(identity).toEqual({db:"snaqa",role:"snaqa"});
   const count=(await db.query("select count(*)::int n from character")).rows[0].n;
   await db.query("insert into arena (id,mode,stage,seed,title,combat,action_log,status,version,progression_policy) values ($1,'multiplayer',1,73,'QA pilot',$2::jsonb,'[]'::jsonb,'active',1,'sandbox')",[id,JSON.stringify(q.r.state)]);
   const update=async(p:NonNullable<ReturnType<typeof prepareVerifiedSnaEngineStart>>)=>db.query(
    "update arena set combat=$1::jsonb,version=$2,status=$3,action_log=$4::jsonb where id=$5 and version=$6 returning version",
    [JSON.stringify(p.state),p.nextRevision,p.state.status,JSON.stringify(p.state.actionLog),id,p.expectedRevision]);
   const load=async()=>{
    const row=(await db.query("select combat,version from arena where id=$1",[id])).rows[0];
    q.r.state=row.combat;q.r.revision=row.version;q.r.casterTurn=row.combat.round;q.r.row=getSummonHostRow(q.r.state,q.loc());
   };
   const persist=async(p:ReturnType<typeof prepareVerifiedSnaEngineStart>)=>{
    expect(p).not.toBeNull();if(!p)throw Error("proposal");
    expect((await update(p)).rowCount).toBe(1);q.commit(p);await load();
   };
   const started=prepareVerifiedSnaEngineStart(q.r.state,q.input(),q.host)!;
   const races=await Promise.all([update(started),update(started)]);
   expect(races.map(x=>x.rowCount).sort()).toEqual([0,1]);await load();
   expect(q.pc().preparedEntries?.map(e=>e.spent)).toEqual([false,true]);
   for(let n=0;n<2;n++)await persist(applyVerifiedSnaEngineHostAction(q.r.state,q.loc(),q.host,{type:"end-turn",actorId:currentActor(q.r.state).id}));
   q.setBoundary("before-anchor");expect(q.r.state.round).toBe(2);
   const completionInput={...q.loc(),position:pos};
   await persist(prepareVerifiedSnaEngineCompletion(q.r.state,completionInput,q.host));
   const wolfId=q.wolf()!.id;
   await persist(prepareVerifiedSnaEngineBoundary(q.r.state,q.loc(),q.host));
   expect(currentActor(q.r.state).id).toBe(wolfId);
   expect(prepareVerifiedSnaEngineCompletion(q.r.state,completionInput,q.host)).toMatchObject({noOpReplay:true,nextRevision:q.r.revision});
   const attack=chooseVerifiedSnaAutomaticAction(q.r.state,q.loc(),q.host);expect(attack).toBeDefined();
   await persist(applyVerifiedSnaEngineHostAction(q.r.state,q.loc(),q.host,attack!));
   await persist(applyVerifiedSnaEngineHostAction(q.r.state,q.loc(),q.host,{type:"end-turn",actorId:wolfId}));
   expect(currentActor(q.r.state).id).toBe("pc");expect(q.r.state.initiative.map(e=>e.id)).toEqual(["pc","enemy"]);
   expect(q.r.state.combatants.filter(c=>c.temporarySummon)).toHaveLength(1);
   expect((await db.query("select count(*)::int n from character")).rows[0].n).toBe(count);
  }finally{await db.query("delete from arena where id=$1",[id]);await db.end();}
 });
});
