import {describe,it,expect} from "vitest";
import {applyEconomyCommand} from "@/lib/server/economy";
import {equipItemByInstance} from "./inventory";
import {combatantFromBuild} from "./build-character";
import {applyPlayerAction} from "./arena-session";
import {applyAction,getLegalActions,startCombat} from "../rules/combat/engine";
import {makeCombatant} from "../rules/combat/factory";
import type {CharacterBuild,CombatState} from "../rules/types";
import {DANCING_ID} from "../rules/equipment-property-runtime/dancing-contract";
import {commitLocalDancingPractice,dispatchLocalDancingPractice,getLocalDancingPracticeActions,LOCAL_DANCING_JOURNAL,restoreLocalDancingPractice,startLocalDancingPractice} from "./local-dancing-practice";
const ownerId="owner-qa",actorId="fighter-qa";
function fixture(seed=13,second=false){
 const base:CharacterBuild={id:actorId,ownerId,name:"Fighter QA",classId:"fighter",level:13,raceId:"human",alignment:"LN",
  baseScores:{str:18,dex:12,con:14,int:10,wis:10,cha:8},levelScores:{},skillRanks:{},feats:[],weaponId:"mace",armorId:null,shieldId:null,spells:[],gear:{},xp:78000,goldCp:50_000_000};
 const bought=applyEconomyCommand(base,{action:"compose-buy",baseId:"club",enhancement:1,masterwork:true,specialAbilityIds:[DANCING_ID]});
 if(!bought.ok||!bought.ledgerEntry?.instanceId)throw Error("buy");
 const equipped=equipItemByInstance(bought.build,{slot:"weapon",instanceId:bought.ledgerEntry.instanceId});
 if(!equipped.ok)throw Error(equipped.error);
 const build=equipped.build,actor=combatantFromBuild(build,{x:2,y:2});
 const target=makeCombatant({id:"a-target",name:"Humanoide QA",team:"monsters",position:{x:3,y:2},abilities:{str:10,dex:10,con:10,int:10,wis:10,cha:10},
  creatureType:"Humanoid",hp:second?1:1000,bab:1,attacks:[]});
 const other=makeCombatant({id:"b-target",name:"Humanoide QA 2",team:"monsters",position:{x:2,y:3},abilities:{str:10,dex:10,con:10,int:10,wis:10,cha:10},
  creatureType:"Humanoid",hp:1000,bab:1,attacks:[]});
 const combat=startCombat({seed,party:[actor],monsters:second?[target,other]:[target],map:{width:10,height:10,walls:[]},rulesVersion:"checks-v3"});
 combat.weaponThrowingPractice=true;combat.turnIndex=combat.initiative.findIndex(r=>r.id===actorId);
 const memory=new Map<string,string>(),storage={getItem:(key:string)=>memory.get(key)??null,setItem:(key:string,value:string)=>{memory.set(key,value);},removeItem:(key:string)=>{memory.delete(key);}};
 return {combat,build,storage,memory,instanceId:bought.ledgerEntry.instanceId,runId:"local-run-qa"};
}
const actor=(s:CombatState)=>s.combatants.find(c=>c.id===actorId)!;
const custody=(s:CombatState)=>s.localDancingPractice?.custody;
function host(){
 const f=fixture();return {...f,state:startLocalDancingPractice(f.combat,[f.build],f.storage,f.runId,true)};
}
function launch(f:ReturnType<typeof host>,state=f.state){
 const action=getLocalDancingPracticeActions(state,actorId).find(a=>a.type==="dancing-practice-launch")!;
 if(!action)throw Error("no launch");
 const draft=dispatchLocalDancingPractice(state,action);
 return {draft,state:commitLocalDancingPractice(state,draft,f.storage)};
}
function advanceOwner(f:ReturnType<typeof host>,s:CombatState){
 for(let guard=0;guard<10;guard++){
  const current=s.initiative[s.turnIndex]!.id;
  const progressed=applyPlayerAction(s,{type:"end-turn",actorId:current},{autoMonsters:false});
  const before=s;
  s=commitLocalDancingPractice(before,progressed,f.storage);
  expect(commitLocalDancingPractice(before,progressed,f.storage)).toEqual(s);
  if(s.initiative[s.turnIndex]?.id===actorId)return s;
 }
 throw Error("no owner turn");
}
describe("Local Dancing host dispatcher and write-ahead owner-turn scheduler",()=>{
 it("from bought instance, launch once, auto tick real turns, reload/retry does not repeat, drop and real ground pickup",()=>{
  const f=host(),initial=f.state;expect(initial.localDancingPractice).toBeDefined();
  expect(getLegalActions(initial,actorId).some(a=>a.type.startsWith("dancing-practice"))).toBe(false); // global engine has no ingress
  const started=launch(f),draft=started.draft;let s=started.state;
  expect(custody(s)?.ledger.roundsCompleted).toBe(1);expect(actor(s).usedStandard).toBe(true);expect(actor(s).weaponDancingEmptyHand).toBe(true);
  expect(actor(s).attacks[0]?.id).toBe("unarmed-strike");
  expect(commitLocalDancingPractice(initial,draft,f.storage)).toEqual(s); // duplicate exact write
  s=restoreLocalDancingPractice(JSON.parse(JSON.stringify(s)),f.storage,true);
  expect(custody(s)?.ledger.roundsCompleted).toBe(1);
  expect(()=>restoreLocalDancingPractice(initial,f.storage,true)).toThrow(); // stale snapshot can't refresh weapon
  for(let i=2;i<=4;i++){
   const before=s;
   s=advanceOwner(f,s);
   expect(custody(s)?.ledger.roundsCompleted).toBe(i);
   expect(actor(s).usedStandard).toBe(false); // new turn, weapon independent
   expect(s.log.slice(before.log.length).filter(e=>e.type==="hit"||e.type==="miss").map(e=>e.bonus)).toEqual([14,9,4]);
  }
  expect(custody(s)?.ledger.phase).toBe("dropped");
  expect(actor(s).droppedWeapons?.filter(w=>w.attack.equipmentPhysicalInstanceId===f.instanceId)).toHaveLength(1);
  expect(getLocalDancingPracticeActions(s,actorId)).toHaveLength(0);
  const pickup=getLegalActions(s,actorId).find(a=>a.type==="swap-weapon"&&a.itemId===f.build.weaponId)!;expect(pickup).toBeDefined();
  const picked=commitLocalDancingPractice(s,applyAction(s,pickup),f.storage);
  expect(actor(picked).attacks[0]?.equipmentPhysicalInstanceId).toBe(f.instanceId);expect(actor(picked).weaponDancingEmptyHand).toBeUndefined();
  expect(actor(picked).droppedWeapons).toHaveLength(0);expect(actor(picked).spareWeapons).toEqual(actor(initial).spareWeapons);
  expect(actor(picked).usedMove).toBe(true);expect(actor(picked).usedStandard).toBe(false);
  const second=launch(f,picked).state;
  expect(second.localDancingPractice?.history).toHaveLength(1);
  expect(custody(second)?.ledger.roundsCompleted).toBe(1);
 });
 it("free retrieval then exactly four rounds cooldown; history prevents old cycle or duplicate instance reload",()=>{
  const f=host();let s=launch(f).state;
  const action=getLocalDancingPracticeActions(s,actorId).find(a=>a.type==="dancing-practice-retrieve")!;
  s=commitLocalDancingPractice(s,dispatchLocalDancingPractice(s,action),f.storage);
  expect(custody(s)?.ledger.phase).toBe("retrieved");expect(actor(s).usedStandard).toBe(true);
  expect(actor(s).attacks[0]?.equipmentPhysicalInstanceId).toBe(f.instanceId);
  expect(actor(s).weaponDancingEmptyHand).toBeUndefined();
  const cooldown=custody(s)!.ledger.cooldownUntilRound!;
  for(let i=0;i<3;i++){s=advanceOwner(f,s);expect(getLocalDancingPracticeActions(s,actorId)).toHaveLength(0);}
  s=advanceOwner(f,s);expect(s.round).toBe(cooldown);
  const second=launch(f,s).state;
  expect(second.localDancingPractice?.history).toHaveLength(1);
  expect(custody(second)?.ledger.phase).toBe("dancing");
  expect(custody(second)?.ledger.runId).not.toBe(second.localDancingPractice?.history[0]?.runId);
 });
 it("owner may draw a real spare without reclaiming the dancing weapon",()=>{
  const f=host();let s=launch(f).state;
  const swap=getLegalActions(s,actorId).find(a=>a.type==="swap-weapon"&&a.itemId==="mace"&&!a.drop)!;
  expect(swap).toBeDefined();s=commitLocalDancingPractice(s,applyAction(s,swap),f.storage);
  expect(actor(s).weaponItemId).toBe("mace");expect(actor(s).weaponDancingEmptyHand).toBeUndefined();
  expect(custody(s)?.ledger.phase).toBe("dancing");expect(getLocalDancingPracticeActions(s,actorId)).toHaveLength(0);
  s=advanceOwner(f,s);expect(custody(s)?.ledger.roundsCompleted).toBe(2);expect(actor(s).weaponItemId).toBe("mace");
  expect(actor(s).usedStandard).toBe(false);
 });
 it("retargets only the other eligible creature when first target falls",()=>{
  for(let seed=1;seed<40;seed++){
   const f=fixture(seed,true),state=startLocalDancingPractice(f.combat,[f.build],f.storage,f.runId,true);
   const next=launch({...f,state}).state;
   if(next.combatants.find(c=>c.id==="a-target")!.hp<=0){
    expect(next.log.some(e=>e.targetId==="b-target"&&(e.type==="hit"||e.type==="miss"))).toBe(true);
    expect(custody(next)?.ledger.roundsCompleted).toBe(1);return;
   }
  }
  throw Error("expected a defeated first target");
 });
 it("no ordinary/PvP/Mesa ingress; rejected stale journal, opaque foreign action, and unsupported boundary cancels exactly once",()=>{
  const f=host(),s=launch(f).state;
  expect(startLocalDancingPractice({...f.combat,endPolicy:"manual-gm"},[f.build],f.storage,"fake",true).localDancingPractice).toBeUndefined();
  expect(startLocalDancingPractice({...f.combat,weaponThrowingPractice:undefined},[f.build],f.storage,"fake",false).localDancingPractice).toBeUndefined();
  expect(()=>dispatchLocalDancingPractice(s,{type:"dancing-practice-retrieve",actorId:"other",itemId:f.instanceId})).toThrow();
  expect(()=>applyAction(s,{type:"dancing-practice-retrieve",actorId,itemId:f.instanceId})).toThrow();
  const unsupported=structuredClone(s);
  unsupported.round++;
  actor(unsupported).activeEffects=[{id:"unsupported",effectSpecId:"test",appliedRound:unsupported.round,remainingRounds:5,conditions:[]}];
  actor(unsupported).usedStandard=false;
  const cancelled=commitLocalDancingPractice(s,unsupported,f.storage);
  expect(custody(cancelled)?.ledger.phase).toBe("cancelled");
  expect(actor(cancelled).droppedWeapons?.filter(w=>w.attack.equipmentPhysicalInstanceId===f.instanceId)).toHaveLength(1);
  expect(commitLocalDancingPractice(cancelled,cancelled,f.storage)).toEqual(cancelled);
  f.storage.removeItem(LOCAL_DANCING_JOURNAL);
  expect(()=>restoreLocalDancingPractice(cancelled,f.storage,true)).toThrow();
 });
});
