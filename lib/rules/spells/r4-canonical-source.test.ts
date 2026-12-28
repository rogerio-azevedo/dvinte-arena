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
 it("derives exact normal/domain provenance and alignment-domain +1 CL across all 4 divine words, deity race and domain ambiguity",()=>{
  const cases=[
   {spellId:"dictum" as const,alignment:"LN" as const,matchingDomain:"domain:law",otherDomain:"domain:strength"},
   {spellId:"holy-word" as const,alignment:"NB" as const,matchingDomain:"domain:good",otherDomain:"domain:healing"},
   {spellId:"blasphemy" as const,alignment:"NM" as const,matchingDomain:"domain:evil",otherDomain:"domain:destruction"},
   {spellId:"word-of-chaos" as const,alignment:"CN" as const,matchingDomain:"domain:chaos",otherDomain:"domain:luck"},
  ];
  for(const c of cases){
   for(const domainSlot of [false,true]){
    const build:CharacterBuild={id:"cleric-"+c.spellId,name:"Fixture",raceId:"human",classId:"cleric",level:15,alignment:c.alignment,deityId:"cause",domains:[c.matchingDomain,c.otherDomain],baseScores:{str:10,dex:10,con:12,int:10,wis:20,cha:12},skillRanks:{},feats:["spell-penetration"],weaponId:"mace",armorId:null,shieldId:null,spells:[],xp:0,
     grimoire:domainSlot?{domainPreparedSpells:{"7":c.spellId}}:{preparedSpells:{"7":[c.spellId]}}};
    const actor=combatantFromBuild(build,{x:1,y:1});
    const state:CombatState={seed:1,rngState:1,status:"active",round:1,turnIndex:0,initiative:[{id:actor.id,total:20,dex:10}],combatants:[actor],map:{width:20,height:20,walls:[]},log:[],actionLog:[]};
    const entry=actor.preparedEntries!.find(e=>e.spellId===c.spellId)!;
    const proof=confirmR4EncounterBuildProof({combatantId:actor.id,encounterId:"e",revision:4,build,grantsVerifiedByHost:true,casterLevelModifiersComplete:true});
    const res=deriveR4CanonicalSource(state,"e",4,actor.id,entry.entryId,c.spellId,proof);
    expect(res).toMatchObject({kind:"source",executable:false,facts:{effectiveCasterLevel:16,casterLevelBeforeNegativeLevels:16,srPenetrationBonus:2,source:domainSlot?{kind:"cleric-domain",listOrDomainId:c.matchingDomain}:{kind:"cleric-list",listOrDomainId:"cleric"}}});
   }
  }
  // Non-matching alignment domain (domain:law) must NOT add +1 CL to holy-word.
  const noBonusBuild:CharacterBuild={id:"cleric-hw-nobonus",name:"Fixture",raceId:"human",classId:"cleric",level:15,alignment:"LN",deityId:"cause",domains:["domain:law","domain:strength"],baseScores:{str:10,dex:10,con:12,int:10,wis:20,cha:12},skillRanks:{},feats:[],weaponId:"mace",armorId:null,shieldId:null,spells:[],xp:0,grimoire:{preparedSpells:{"7":["holy-word"]}}};
  const noBonusActor=combatantFromBuild(noBonusBuild,{x:1,y:1});
  const noBonusState:CombatState={seed:1,rngState:1,status:"active",round:1,turnIndex:0,initiative:[{id:noBonusActor.id,total:20,dex:10}],combatants:[noBonusActor],map:{width:20,height:20,walls:[]},log:[],actionLog:[]};
  const noBonusEntry=noBonusActor.preparedEntries!.find(e=>e.spellId==="holy-word")!;
  const noBonusProof=confirmR4EncounterBuildProof({combatantId:noBonusActor.id,encounterId:"e",revision:4,build:noBonusBuild,grantsVerifiedByHost:true,casterLevelModifiersComplete:true});
  expect(deriveR4CanonicalSource(noBonusState,"e",4,noBonusActor.id,noBonusEntry.entryId,"holy-word",noBonusProof)).toMatchObject({kind:"source",facts:{effectiveCasterLevel:15,casterLevelBeforeNegativeLevels:15}});

  // Deity race restriction (Moradin requires dwarf).
  const badDeityRace:CharacterBuild={...noBonusBuild,id:"bad-race",alignment:"LB",deityId:"moradin",domains:["domain:good","domain:law"],grimoire:{preparedSpells:{"7":["holy-word"]}}};
  const badRaceActor=combatantFromBuild(badDeityRace,{x:1,y:1});
  const badRaceState:CombatState={...noBonusState,initiative:[{id:badRaceActor.id,total:20,dex:10}],combatants:[badRaceActor]};
  const badRaceEntry=badRaceActor.preparedEntries!.find(e=>e.spellId==="holy-word")!;
  expect(deriveR4CanonicalSource(badRaceState,"e",4,badRaceActor.id,badRaceEntry.entryId,"holy-word",confirmR4EncounterBuildProof({combatantId:badRaceActor.id,encounterId:"e",revision:4,build:badDeityRace,grantsVerifiedByHost:true,casterLevelModifiersComplete:true}))).toMatchObject({kind:"manual",reason:"unverified-deity"});

  // Ambiguous domain slot (domain:law + domain:inquisition both grant dictum 7): requires exactDomainId.
  const ambigBuild:CharacterBuild={...noBonusBuild,id:"ambig",alignment:"LN",deityId:"cause",domains:["domain:law","domain:inquisition"],grimoire:{domainPreparedSpells:{"7":"dictum"}}};
  const ambigActor=combatantFromBuild(ambigBuild,{x:1,y:1});
  const ambigState:CombatState={...noBonusState,initiative:[{id:ambigActor.id,total:20,dex:10}],combatants:[ambigActor]};
  const ambigEntry=ambigActor.preparedEntries!.find(e=>e.spellId==="dictum")!;
  expect(deriveR4CanonicalSource(ambigState,"e",4,ambigActor.id,ambigEntry.entryId,"dictum",confirmR4EncounterBuildProof({combatantId:ambigActor.id,encounterId:"e",revision:4,build:ambigBuild,grantsVerifiedByHost:true,casterLevelModifiersComplete:true}))).toMatchObject({kind:"manual",reason:"ambiguous-domain-source"});
  expect(deriveR4CanonicalSource(ambigState,"e",4,ambigActor.id,ambigEntry.entryId,"dictum",confirmR4EncounterBuildProof({combatantId:ambigActor.id,encounterId:"e",revision:4,build:ambigBuild,grantsVerifiedByHost:true,casterLevelModifiersComplete:true,exactDomainId:"domain:inquisition"}))).toMatchObject({kind:"source",facts:{source:{kind:"cleric-domain",listOrDomainId:"domain:inquisition"}}});
 });
});
