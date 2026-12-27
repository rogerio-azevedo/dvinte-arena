import {describe,it,expect} from "vitest";
import type {CharacterBuild,CombatState} from "../types";
import {combatantFromBuild} from "@/lib/game/build-character";
import {makeCombatant} from "../combat/factory";
import {confirmR4EncounterBuildProof,deriveR4CanonicalSource} from "./r4-canonical-source";
function fixture(domain=false){
 const build:CharacterBuild={id:"fixture",name:"Fixture",raceId:"human",classId:"cleric",level:15,alignment:"LN",deityId:"cause",domains:["domain:law","domain:strength"],baseScores:{str:10,dex:10,con:12,int:10,wis:20,cha:12},skillRanks:{},feats:["spell-focus","spell-penetration"],spellFocusSchool:"evocation",weaponId:"mace",armorId:null,shieldId:null,spells:[],xp:0,
  grimoire:domain?{domainPreparedSpells:{"7":"dictum"}}:{preparedSpells:{"7":["dictum"]}}};
 const actor=combatantFromBuild(build,{x:1,y:1});
 const foe=makeCombatant({id:"foe",name:"Foe",team:"monsters",kind:"monster",position:{x:10,y:10},hp:50,abilities:{str:10,dex:10,con:10,int:10,wis:10,cha:10},attacks:[],bab:0});
 const state:CombatState={seed:1,rngState:1,status:"active",round:1,turnIndex:0,initiative:[{id:actor.id,total:20,dex:10}],combatants:[actor,foe],map:{width:20,height:20,walls:[]},log:[],actionLog:[]};
 const entry=actor.preparedEntries!.find(e=>e.spellId==="dictum")!;
 const proof=()=>confirmR4EncounterBuildProof({combatantId:actor.id,encounterId:"e",revision:4,build,grantsVerifiedByHost:true,casterLevelModifiersComplete:true});
 const invoke=()=>deriveR4CanonicalSource(state,"e",4,actor.id,entry.entryId,"dictum",proof());
 return {build,actor,foe,state,entry,proof,invoke};
}
describe("R4 B3 source-only canonical extraction",()=>{
 it("actual build preparation, same progression slot, effective WIS/DC/focus/penetration and alignment domain +1 CL even in ordinary slot",()=>{
  const f=fixture();
  expect(f.entry).toMatchObject({circle:7,executable:false,domainRestricted:false});
  expect(f.invoke()).toMatchObject({kind:"source",executable:false,facts:{effectiveCasterLevel:16,casterLevelBeforeNegativeLevels:16,spellSaveDc:23,srPenetrationBonus:2,source:{kind:"cleric-list"}}});
  f.actor.negativeLevels=2;
  expect(f.invoke()).toMatchObject({kind:"source",facts:{effectiveCasterLevel:14}});
  f.actor.spellAbility="int";
  expect(f.invoke()).toMatchObject({kind:"source",facts:{spellSaveDc:23}});
  f.actor.abilities.wis=16;
  expect(f.invoke()).toMatchObject({kind:"manual",reason:"insufficient-wisdom"});
 });
 it("exact explicit domain slot, source grant derived from confirmed build and never promote reference",()=>{
  const f=fixture(true);
  expect(f.entry).toMatchObject({circle:7,domainRestricted:true,executable:false});
  expect(f.invoke()).toMatchObject({kind:"source",facts:{source:{kind:"cleric-domain",listOrDomainId:"domain:law",authorizedDomains:["domain:law","domain:strength"]}}});
  f.build.domains=["domain:strength"];
  expect(f.invoke()).toMatchObject({kind:"manual"});
 });
 it("rejects stale proof, wrong build, spent slot, malformed progression and foreign occurrence, hidden threat requires canonical AoO path",()=>{
  const f=fixture();
  expect(deriveR4CanonicalSource(f.state,"e",5,f.actor.id,f.entry.entryId,"dictum",f.proof())).toMatchObject({kind:"manual"});
  expect(deriveR4CanonicalSource(f.state,"e",4,f.actor.id,f.entry.entryId,"dictum",structuredClone(f.proof()))).toMatchObject({kind:"manual"});
  f.entry.spent=true;expect(f.invoke()).toMatchObject({kind:"manual"});f.entry.spent=false;
  f.actor.casterProgressions![0]!.casterLevel+=1;expect(f.invoke()).toMatchObject({kind:"manual"});f.actor.casterProgressions![0]!.casterLevel-=1;
  f.foe.position={x:2,y:1};expect(f.invoke()).toMatchObject({kind:"manual",reason:"aoo-or-antimagic-requires-canonical-ingress"});
 });
});
