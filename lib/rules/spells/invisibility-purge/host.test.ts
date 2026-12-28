import {expect,test} from "vitest";
import {generateCharacter} from "@/lib/game/generate-character";
import {combatantFromBuild} from "@/lib/game/build-character";
import {beginVerifiedInvisibilityPurgeSelfCast,applyAction,getLegalActions,startCombat} from "../../combat/engine";
import {makeCombatant} from "../../combat/factory";
import {createInteractiveRollsState} from "../../interactive-rolls/core";
import {resolveInvisibilityTruth} from "./runtime";
import type {CharacterBuild, CombatState} from "../../types";
const id="invisibility-purge",casterId="cleric",targetId="wolf";
const get=(s:CombatState,id:string)=>s.combatants.find(c=>c.id===id)!;
function fixture(){
 const build: CharacterBuild = {...generateCharacter({classId:"cleric",level:8,seed:802,raceId:"human"}),id:casterId,name:"QA Clérigo",ownerId:"qa-owner",alignment:"NB",deityId:"pelor",domains:["domain:sun","domain:protection"],baseScores:{str:12,dex:12,con:14,int:12,wis:22,cha:14},spells:[],grimoire:{revision:1,preparedSpells:{"cleric:3":[id,id,"dispel-magic"]},domainPreparedSpells:{}}};
 const caster=combatantFromBuild(build,{x:2,y:2});const target=makeCombatant({id:targetId,name:"QA Lobo",team:"monsters",kind:"monster",creatureType:"Animal",position:{x:6,y:2},hp:40,bab:3,abilities:{str:14,dex:12,con:12,int:2,wis:10,cha:6},attacks:[]});
 target.activeEffects=[{id:"invis",effectSpecId:"spell:invisibility-greater",appliedRound:1,remainingRounds:50,conditions:[],dispellable:true}];
 const state=startCombat({seed:802,party:[caster],monsters:[target],map:{width:18,height:12,walls:[]},rulesVersion:"checks-v3",endPolicy:"manual-gm"});state.turnIndex=state.initiative.findIndex(i=>i.id===casterId);state.interactiveRolls=createInteractiveRollsState({enabled:true,nowMs:1000},"combat");
 const entries=get(state,casterId).preparedEntries!.filter(e=>e.spellId===id);expect(entries).toHaveLength(2);return {state,entries,request:{actorId:casterId,entryId:entries[1]!.entryId,castId:"qa-cast",authorizedHost:true}};
}
test("private authorized Mesa C3 exact slot, one standard action/no RNG, effect follows owner without mutating hidden actors",()=>{
 const f=fixture(),frozen=structuredClone(f.state);expect(getLegalActions(f.state,casterId).some(a=>a.spellId===id)).toBe(false);
 expect(()=>applyAction(f.state,{type:"cast",actorId:casterId,targetId:casterId,spellId:id,preparedEntryId:f.request.entryId})).toThrow();
 const next=beginVerifiedInvisibilityPurgeSelfCast(f.state,f.request),actor=get(next,casterId),wolf=get(next,targetId);
 expect(f.state).toEqual(frozen);expect(next.rngState).toBe(f.state.rngState);expect(wolf).toEqual(get(f.state,targetId));expect(actor.usedStandard).toBe(true);expect(actor.preparedEntries!.filter(e=>e.spellId===id&&e.spent).map(e=>e.entryId)).toEqual([f.request.entryId]);
 const aura=actor.activeEffects!.find(e=>e.effectSpecId===`spell:${id}`)!;expect(aura).toMatchObject({sourceActorId:casterId,casterLevel:8,remainingRounds:80,remainingSeconds:480,dispellable:true});expect(resolveInvisibilityTruth(next,wolf)).toMatchObject({raw:true,purge:true,effective:false});
 const reloaded:CombatState=JSON.parse(JSON.stringify(next));expect(resolveInvisibilityTruth(reloaded,get(reloaded,targetId))).toMatchObject({raw:true,purge:true,effective:false});expect(()=>beginVerifiedInvisibilityPurgeSelfCast(reloaded,f.request)).toThrow();
 // Expiry/dispelling simulation only: engine clock and dispel used in later host QA.
 actor.activeEffects=actor.activeEffects!.filter(e=>e.id!==aura.id);expect(resolveInvisibilityTruth(next,wolf)).toMatchObject({raw:true,purge:false,effective:true});
});
test.each(["no authorization","wrong turn","wrong slot","already spent","wrong circle","anyspell","domain","standard spent","threatened","AMF","silence","deaf","arena"])("private ingress fails closed: %s",reason=>{
 const f=fixture(),a=get(f.state,casterId),e=a.preparedEntries!.find(e=>e.entryId===f.request.entryId)!;
 if(reason==="no authorization")f.request.authorizedHost=false;
 if(reason==="wrong turn")f.state.turnIndex=f.state.initiative.findIndex(i=>i.id===targetId);
 if(reason==="wrong slot")f.request.entryId="missing";
 if(reason==="already spent")e.spent=true;
 if(reason==="wrong circle")e.circle=4;
 if(reason==="anyspell")e.viaAnyspell={entryId:e.entryId,progressionId:"cleric",anyspellSpellId:"anyspell",domainSlotCircle:3,arcaneSpellId:"shield",arcaneSpellNamePt:"Escudo",arcaneListId:"wizard",arcaneCircle:1,school:"abjuration",casterLevel:8,spellAbility:"wis",hasSomaticComponent:true,componentsLabelPt:"V/G",sourceKind:"gm-granted",sourceLabel:"QA",gmAuditNote:"Fixture",preparationMinutes:15,preparedAt:"2026-12-28T00:00:00Z",isArcane:true,dmmEligible:false,requiresManualAdjudication:false};
 if(reason==="domain")e.domainRestricted=true;
 if(reason==="standard spent")a.usedStandard=true;
 if(reason==="threatened"){const wolf=get(f.state,targetId);wolf.position={x:3,y:2};wolf.attacks=[{id:"bite",name:"Mordida",kind:"natural",damage:"1d6",damageType:"piercing",critRange:20,critMultiplier:2,rangeIncrement:0,reachFeet:5,attackBonus:0,damageBonus:0}];wolf.activeEffects=[];}
 if(reason==="AMF")a.activeEffects=[{id:"amf",effectSpecId:"spell:antimagic-field",appliedRound:1,remainingRounds:1,conditions:[],antimagicFieldRadiusFeet:10}];
 if(reason==="silence")f.state.zones=[{id:"silence",kind:"silence",cells:["2,2"],expiresRound:f.state.round+1,sourceActorId:targetId}];
 if(reason==="deaf")a.conditions.push("deafened");
 if(reason==="arena")f.state.endPolicy="auto";
 const frozen=structuredClone(f.state);expect(()=>beginVerifiedInvisibilityPurgeSelfCast(f.state,f.request)).toThrow();expect(f.state).toEqual(frozen);
});

test("real ordinary clock and own Dispel Magic remove active Purga without consuming hidden invisibility",()=>{
 const f=fixture();let next=beginVerifiedInvisibilityPurgeSelfCast(f.state,f.request);
 // Synthetic time setup only in this independent engine test, to exercise actual
 // eventual expiry without replaying 80 rounds. Both host effects retain clocks.
 const expiring=structuredClone(next),ea=get(expiring,casterId).activeEffects!.find(e=>e.effectSpecId===`spell:${id}`)!;ea.remainingRounds=1;ea.remainingSeconds=6;
 function advance(state:CombatState){for(let i=0;i<4;i++){const active=state.initiative[state.turnIndex].id;state=applyAction(state,{type:"end-turn",actorId:active},{nowMs:1200});if(state.initiative[state.turnIndex].id===casterId)return state;}throw Error("QA next turn unavailable");}
 next=advance(next);const a=get(next,casterId),entry=a.preparedEntries!.find(e=>e.spellId==="dispel-magic"&&!e.spent)!;
 const offered=getLegalActions(next,casterId).find(x=>x.type==="cast"&&x.spellId==="dispel-magic"&&x.targetId===casterId);expect(offered).toBeTruthy();
 const dispelled=applyAction(next,{...offered!,preparedEntryId:entry.entryId},{nowMs:1400});expect(get(dispelled,casterId).activeEffects?.some(e=>e.effectSpecId===`spell:${id}`)).toBeFalsy();expect(resolveInvisibilityTruth(dispelled,get(dispelled,targetId))).toMatchObject({raw:true,purge:false,effective:true});expect(get(dispelled,casterId).preparedEntries!.find(e=>e.entryId===entry.entryId)?.spent).toBe(true);
 const expired=advance(expiring);expect(get(expired,casterId).activeEffects?.some(e=>e.effectSpecId===`spell:${id}`)).toBeFalsy();expect(resolveInvisibilityTruth(expired,get(expired,targetId))).toMatchObject({raw:true,purge:false,effective:true});
});
