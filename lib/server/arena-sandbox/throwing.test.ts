import {describe,it,expect} from "vitest";
import {generateCharacter} from "@/lib/game/generate-character";
import {applyEconomyCommand} from "@/lib/server/economy";
import {equipItemByInstance} from "@/lib/game/inventory";
import {combatantFromBuild} from "@/lib/game/build-character";
import {makeCombatant} from "@/lib/rules/combat/factory";
import {applyAction,getLegalActions,startCombat} from "@/lib/rules/combat/engine";
import {THROWING_ID,RETURNING_ID} from "@/lib/data/compendium/throwing-property";
import {startArenaThrowingScope,validateArenaThrowingCustody,settleArenaThrowingVictory,arenaThrowingScopeMatches} from "./throwing";
import {arenaPayload} from "../arena-payload";
import type {ArenaRecord} from "../models";
const scope={id:"arena_test",mode:"multiplayer" as const,progressionPolicy:"sandbox" as const,stage:1};
const own=(s:ReturnType<typeof startCombat>)=>s.combatants.find(a=>a.id==="pc_throw")!;
function fixture(returning=true){
 const b={...generateCharacter({classId:"fighter",level:5,seed:112,raceId:"human"}),id:"pc_throw",ownerId:"owner",goldCp:20_000_000,feats:[],weaponId:"longsword",secondaryWeaponId:null,gear:{},shieldId:null};
 const bought=applyEconomyCommand(b,{action:"compose-buy",masterwork:true,baseId:"longsword",enhancement:1,specialAbilityIds:returning?[THROWING_ID,RETURNING_ID]:[THROWING_ID]});
 if(!bought.ok||!bought.ledgerEntry?.instanceId)throw Error("fixture buy");
 const equipped=equipItemByInstance(bought.build,{instanceId:bought.ledgerEntry.instanceId,slot:"weapon"});
 if(!equipped.ok)throw Error("fixture equip");
 const build=equipped.build,actor=combatantFromBuild(build,{x:2,y:2}),foe=makeCombatant({id:"orc",name:"Orc QA",team:"monsters",position:{x:7,y:2},hp:8000,bab:1,abilities:{str:10,dex:10,con:10,int:10,wis:10,cha:10},attacks:[]});
 const state=startCombat({seed:7,party:[actor],monsters:[foe],map:{width:16,height:12,walls:[]}});state.turnIndex=state.initiative.findIndex(x=>x.id===actor.id);
 return {build,state:startArenaThrowingScope(scope,state),legacy:state,instance:bought.ledgerEntry.instanceId};
}
function launch(f:ReturnType<typeof fixture>){
 const action=getLegalActions(f.state,f.build.id).find(x=>x.type==="throw-weapon")!;
 expect(action).toBeDefined();return applyAction(f.state,action);
}
describe("Arena online V12 custody",()=>{
 it("valid scope only for fresh PvE Sandbox, not local flag, legacy, PvP or old stage",()=>{
  const f=fixture();expect(f.state.weaponThrowingPractice).toBeUndefined();
  expect(arenaThrowingScopeMatches(scope,f.state)).toBe(true);
  expect(getLegalActions(f.legacy,f.build.id).some(x=>x.type==="throw-weapon")).toBe(false);
  expect(startArenaThrowingScope({...scope,mode:"pvp"},f.legacy).weaponThrowingArena).toBeUndefined();
  expect(startArenaThrowingScope({...scope,progressionPolicy:"legacy-persistent"},f.legacy).weaponThrowingArena).toBeUndefined();
  expect(startArenaThrowingScope({...scope,stage:2},f.legacy,f.legacy).weaponThrowingArena).toBeUndefined();
  expect(startArenaThrowingScope({...scope,stage:2},f.legacy,f.state).weaponThrowingArena?.stage).toBe(2);
  expect(validateArenaThrowingCustody({...scope,stage:2},f.state,[f.build])).toBe(false);
 });
 it("returns exact instance after reload; disallows forged or duplicate receipts",()=>{
  const f=fixture();let s=launch(f);expect(own(s).weaponInFlight?.instanceId).toBe(f.instance);
  expect(validateArenaThrowingCustody(scope,s,[f.build])).toBe(true);
  const bad=structuredClone(s);own(bad).weaponInFlight!.instanceId="forged";expect(validateArenaThrowingCustody(scope,bad,[f.build])).toBe(false);
  const dupe=structuredClone(s);own(dupe).attacks.push(own(dupe).weaponInFlight!.attack);expect(validateArenaThrowingCustody(scope,dupe,[f.build])).toBe(false);
  const missing=structuredClone(s);delete own(missing).weaponInFlight;expect(validateArenaThrowingCustody(scope,missing,[f.build])).toBe(false);
  s=JSON.parse(JSON.stringify(s));s=applyAction(s,{type:"end-turn",actorId:f.build.id});const cur=s.initiative[s.turnIndex]?.id;
  if(cur!==f.build.id)s=applyAction(s,{type:"end-turn",actorId:cur!});
  expect(own(s).weaponInFlight).toBeUndefined();expect(own(s).attacks[0]?.equipmentWeaponV12?.instanceId).toBe(f.instance);
  expect(validateArenaThrowingCustody(scope,s,[f.build])).toBe(true);
 });
 it("only victory settles exact thrown weapon once; ordinary dropped item and defeat are not auto-recovered",()=>{
  const f=fixture(false),s=launch(f);expect(own(s).droppedWeapons?.[0]?.throwingInstanceId).toBe(f.instance);
  expect(settleArenaThrowingVictory(scope,s,[f.build])).toBe(s);
  expect(settleArenaThrowingVictory(scope,{...s,status:"party_lost"},[f.build]).combatants).toEqual(s.combatants);
  const won=settleArenaThrowingVictory(scope,{...s,status:"party_won"},[f.build]);
  expect(own(won).droppedWeapons).toEqual([]);expect(own(won).attacks[0]?.equipmentWeaponV12?.instanceId).toBe(f.instance);
  expect(won.log.filter(x=>x.tag==="arena-throwing-victory-recovery")).toHaveLength(1);
  expect(settleArenaThrowingVictory(scope,won,[f.build])).toBe(won);
  expect(f.build.inventoryInstances?.filter(i=>i.instanceId===f.instance)).toHaveLength(1);
  const plain=structuredClone(s);delete own(plain).droppedWeapons![0]!.throwingInstanceId;delete own(plain).weaponThrownEmptyHand;
  expect(settleArenaThrowingVictory(scope,{...plain,status:"party_won"},[f.build]).combatants).toEqual(plain.combatants);
 });
 it("projects in-flight receipt only to authenticated owner; no private local marker",()=>{
  const f=fixture(),s=launch(f),record={...scope,seed:1,title:"QA",builds:[f.build],combat:s,participants:[],log:[],version:2,trades:[],damageHistory:{},updatedAt:new Date()} as unknown as ArenaRecord;
  expect(own(arenaPayload(record,"owner").combat).weaponInFlight?.instanceId).toBe(f.instance);
  expect(own(arenaPayload(record,"ally").combat).weaponInFlight).toBeUndefined();
 });
});
