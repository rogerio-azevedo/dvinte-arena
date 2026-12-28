import {describe,expect,test} from "vitest";
import {generateCharacter} from "@/lib/game/generate-character";
import {combatantFromBuild} from "@/lib/game/build-character";
import {resolveCompendiumEntry} from "@/lib/data/compendium";
import {makeCombatant} from "../../combat/factory";
import {startCombat} from "../../combat/engine";
import {createInteractiveRollsState} from "../../interactive-rolls/core";
import {isSpellRuntimeExecutable} from "../runtime-contract";
import type {CharacterBuild,Combatant} from "../../types";
import {prepareEnlargePerson,settleEnlargePerson,resolveEnlargePersonShrinkAnchor} from "./contract";
function fixture(){
 const sourceBuild:CharacterBuild={...generateCharacter({classId:"cleric",level:13,seed:802,raceId:"human"}),id:"caster",ownerId:"owner",name:"Caster QA",alignment:"NB",
   deityId:"cause",domains:["domain:strength","domain:healing"],baseScores:{str:14,dex:10,con:14,int:10,wis:20,cha:14},grimoire:{preparedSpells:{},domainPreparedSpells:{"cleric:1":"enlarge-person"},revision:1}};
 const caster=combatantFromBuild(sourceBuild,{x:2,y:2});
 const ally=makeCombatant({id:"target",name:"Target QA",kind:"pc",team:"party",position:{x:6,y:3},ownerId:"other-owner",creatureType:"Humanoid",hp:75,bab:8,
   attacks:[],abilities:{str:16,dex:12,con:10,int:10,wis:10,cha:10}});
 const enemy=makeCombatant({id:"enemy",name:"Enemy QA",kind:"monster",team:"monsters",position:{x:11,y:6},hp:90,bab:5,attacks:[],abilities:{str:10,dex:10,con:10,int:10,wis:10,cha:10}});
 const state=startCombat({seed:13,party:[caster,ally],monsters:[enemy],map:{width:14,height:10,walls:[]},endPolicy:"manual-gm"});
 state.turnIndex=state.initiative.findIndex(i=>i.id===caster.id);
 state.interactiveRolls=createInteractiveRollsState({enabled:true,defaultTimeoutMs:10000,nowMs:1000},"combat");
 const entry=state.combatants.find(c=>c.id===caster.id)!.preparedEntries!.find(e=>e.spellId==="enlarge-person")!;
 const req={casterId:caster.id,targetId:ally.id,preparedEntryId:entry.entryId,sourceBuild,targetWillingVerifiedByHost:true};
 return {state,req};
}
const proof={completedUninterruptedFullRound:true,resistanceSatisfiedByHost:true,fortitudeSatisfiedByHost:true};
function target(f:ReturnType<typeof fixture>){return f.state.combatants.find(c=>c.id===f.req.targetId)!;}
function paid(f:ReturnType<typeof fixture>){f.state.combatants.find(c=>c.id===f.req.casterId)!.preparedEntries!.find(e=>e.entryId===f.req.preparedEntryId)!.spent=true;f.state.round+=1;}
describe("Enlarge Person — pure Strength-domain pilot contract (no runtime)",()=>{
 test("fonte SRD: D1 Força, C1 arcano, Curto, 1 rodada, Fortitude, RM, duração; não promove rota",()=>{
   const x=resolveCompendiumEntry("enlarge-person","spell");
   expect(x).toMatchObject({kind:"spell",levelsByList:{wizard:1,sorcerer:1,"domain:strength":1},castingTimePt:"1 rodada completa",
     range:{kind:"close",baseFeet:25,perLevelFeet:5,stepLevels:2},duration:{kind:"minutes",perLevel:true,dismissible:true},
     savingThrow:{save:"fort",effect:"negates"},spellResistance:{applies:true}});
   expect(isSpellRuntimeExecutable("enlarge-person")).toBe(false);
 });
 test("C1 domínio de Força exato, uma rodada, efeito +2/-2 sem bônus PV, geometria e relógio; nenhum estado mutado",()=>{
   const f=fixture();const before=structuredClone(f.state);
   const p=prepareEnlargePerson(f.state,f.req);expect(p.ok).toBe(true);expect(f.state).toEqual(before);
   if(!p.ok)throw Error(p.reason);
   expect(p.value).toMatchObject({preparedCircle:1,casterLevel:13,startedRound:1});
   expect(settleEnlargePerson(f.state,f.req,p.value,proof)).toEqual({ok:false,reason:"continuation"});
   paid(f);const beforePaid=structuredClone(f.state);
   const s=settleEnlargePerson(f.state,f.req,p.value,proof);
   expect(s).toMatchObject({ok:true,value:{previousSize:"medium",newSize:"large",previousReachFeet:5,newReachFeet:10,applyAt:{x:6,y:3},
     abilitySizeModifiers:{str:2,dex:-2},durationRounds:130,durationSeconds:780,bonusHpGranted:0}});
   expect(f.state).toEqual(beforePaid);
 });
 test("Fortitude/RM/interrupção/slot gasto não são inventados; rejeita origem/consentimento e alterados",()=>{
   const f=fixture();
   expect(prepareEnlargePerson(f.state,{...f.req,targetWillingVerifiedByHost:false})).toEqual({ok:false,reason:"consent"});
   expect(prepareEnlargePerson(f.state,{...f.req,sourceBuild:{...f.req.sourceBuild,domains:["domain:healing","domain:sun"]}})).toEqual({ok:false,reason:"source"});
   const p=prepareEnlargePerson(f.state,f.req);if(!p.ok)throw Error(p.reason);
   paid(f);
   for(const bad of [{...proof,completedUninterruptedFullRound:false},{...proof,resistanceSatisfiedByHost:false},{...proof,fortitudeSatisfiedByHost:false}])
      expect(settleEnlargePerson(f.state,f.req,p.value,bad)).toEqual({ok:false,reason:"continuation"});
   expect(settleEnlargePerson(f.state,{...f.req,preparedEntryId:"other-slot"},p.value,proof)).toEqual({ok:false,reason:"continuation"});
 });
 test("encolher após deslocamento nunca volta à posição da conjuração; piso/footprint atuais",()=>{
   const f=fixture();const unit=target(f);
   unit.size="large";unit.position={x:8,y:7};unit.reachFeet=10;
   const before=structuredClone(f.state);
   expect(resolveEnlargePersonShrinkAnchor(f.state,unit.id,"medium")).toEqual({x:8,y:7});
   expect(f.state).toEqual(before);
   expect(resolveEnlargePersonShrinkAnchor(f.state,unit.id,"small")).toBeNull();
 });
 test("recusa tipo desconhecido/monstrous humanoid, crescimento mágico, AMF, alcance, espaço e alvo hostil",()=>{
   const variants:Array<[Partial<Combatant>,string]>=[
     [{creatureType:undefined},"target"],[{creatureType:"Monstrous Humanoid"},"target"],[{team:"monsters"},"target"],
     [{activeEffects:[{id:"growth",effectSpecId:"spell:righteous-might",appliedRound:1,conditions:[],sizeGrowthSnapshot:{previousSize:"medium",newSize:"large",previousReachFeet:5,newReachFeet:10,previousPosition:{x:6,y:3},constrainedSpace:false}}]},"other-growth"],
     [{activeEffects:[{id:"amf",effectSpecId:"spell:antimagic-field",appliedRound:1,conditions:[],antimagicFieldRadiusFeet:10}]},"magic"],
     [{position:{x:13,y:9}},"range"],
   ];
   for(const [patch,reason] of variants){const f=fixture();Object.assign(target(f),patch);expect(prepareEnlargePerson(f.state,f.req)).toEqual({ok:false,reason});}
   const f=fixture();f.state.combatants.find(c=>c.id===f.req.casterId)!.position={x:2,y:3};
   f.state.map.walls=["5,2","7,2","5,4","7,4"];
   expect(prepareEnlargePerson(f.state,f.req)).toEqual({ok:false,reason:"space"});
 });
});
