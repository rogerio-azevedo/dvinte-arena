import {expect,test} from "vitest";
import {generateCharacter} from "@/lib/game/generate-character";
import {combatantFromBuild} from "@/lib/game/build-character";
import {makeCombatant} from "../../combat/factory";
import {startCombat,getLegalActions,applyAction} from "../../combat/engine";
import {createInteractiveRollsState} from "../../interactive-rolls/core";
import {restoreRng,rollD20} from "../../dice";
import {projectInteractiveRollsForViewer} from "../../interactive-rolls/projection";
import {resolveP1bRestorationEffect} from "../p1b-combat";
import {getSpell} from "../catalog";
import {getHonestCatalogSupportForSpell} from "../runtime-contract";
import {advanceConditionClocks} from "../../condition-clock";
import {settleExpiredEnervation} from "./enervation-host";
function fixture(sr=5,hd=20){
 const id="enervation";
 const caster=combatantFromBuild({...generateCharacter({classId:"wizard",level:9,seed:703}),id:"caster",baseScores:{str:10,dex:18,con:12,int:24,wis:10,cha:8},grimoire:{preparedSpells:{"wizard:4":[id,id]},revision:1}},{x:2,y:2});
 caster.kind="monster";caster.ownerId=undefined;
 const target=makeCombatant({id:"target",name:"Synthetic target",team:"monsters",kind:"monster",position:{x:5,y:2},hp:100,armorBonus:20,abilities:{str:10,dex:10,con:10,int:10,wis:10,cha:10},bab:1,attacks:[],speed:30,creatureType:"Humanoid"});
 target.spellResistance=sr;target.hitDiceCount=hd;
 const state=startCombat({seed:703,party:[caster],monsters:[target],map:{width:12,height:10,walls:[]},rulesVersion:"checks-v3",endPolicy:"manual-gm"});
 state.turnIndex=state.initiative.findIndex(i=>i.id===caster.id);
 state.interactiveRolls=createInteractiveRollsState({enabled:true,defaultTimeoutMs:10_000,nowMs:1000},"combat");
 state.interactiveRolls.gmUnitControl={caster:"gm"};
 const a=state.combatants.find(c=>c.id==="caster")!;
 const entry=a.preparedEntries!.find(e=>e.spellId===id&&e.circle===4)!;
 const action={type:"cast" as const,actorId:"caster",targetId:"target",spellId:id,preparedEntryId:entry.entryId};
 for(let seed=1;seed<10000;seed++){const r=restoreRng(seed);if(rollD20(r)===20&&rollD20(r)>=10){state.rngState=seed;break;}}
 return {state,action,entry};
}
const target=(s:ReturnType<typeof fixture>["state"])=>s.combatants.find(c=>c.id==="target")!;
test("piloto GM exato: raio crítico, RM manual privada, efeito instantâneo não dissipável, relógio e replay",()=>{
 const f=fixture();
 expect(getLegalActions(f.state,"caster")).toContainEqual(f.action);
 const pending=applyAction(f.state,f.action,{nowMs:1000});
 const sr=pending.interactiveRolls?.pending.find(r=>r.continuation.kind==="p7-enervation");
 if(!sr)throw new Error(JSON.stringify(pending.log.slice(-8)));
 expect(sr.visibility).toBe("gm-only");
 expect(target(pending).hp).toBe(100);
 expect(projectInteractiveRollsForViewer(pending.interactiveRolls!,{viewerRole:"player",viewerUserId:"other"})?.pending.some(r=>r.id===sr.id)).toBe(false);
 const settled=applyAction(JSON.parse(JSON.stringify(pending)),{type:"resolve-roll",actorId:"caster",rollRequestId:sr.id},{nowMs:2000});
 const t=target(settled),e=t.activeEffects?.find(e=>e.effectSpecId==="spell:enervation");
 expect(e?.enervationLevelCount).toBeGreaterThan(0);
 expect(e?.durationSeconds).toBe(9*3600);
 expect(e?.dispellable).toBe(false);
 expect(t.hp).toBe(100-5*t.negativeLevels!);
 expect(t.maxHp).toBe(t.hp);
 expect(settled.log.some(e=>e.type==="damage")).toBe(false);
 expect(settled.combatants.find(c=>c.id==="caster")?.preparedEntries?.filter(e=>e.spellId==="enervation"&&e.spent).map(e=>e.entryId)).toEqual([f.entry.entryId]);
 const retry=applyAction(settled,{type:"resolve-roll",actorId:"caster",rollRequestId:sr.id},{nowMs:3000});
 expect(retry.rngState).toBe(settled.rngState);expect(target(retry)).toEqual(t);
 settled.round+=5400;settled.turnIndex=settled.initiative.findIndex(i=>i.id==="caster");
 const expired=advanceConditionClocks(settled);
 expect(expired.find(e=>e.targetId==="target")).toBeDefined();
 for(const event of expired)if(event.targetId==="target")settleExpiredEnervation(t,event.effect);
 expect(t.negativeLevels).toBe(0);expect(t.hp).toBe(100);expect(t.maxHp).toBe(100);
 expect(getHonestCatalogSupportForSpell("enervation")).toBe("reference");
});
test("não revela alvos de conjurador PC e não entra Arena nem contra alvo PC/caster ou DV desconhecido",()=>{
 for(const gate of ["pc","owner","arena","unknown","caster","undead"]){
  const f=fixture();
  if(gate==="pc")f.state.combatants.find(c=>c.id==="caster")!.ownerId="owner";
  if(gate==="owner")target(f.state).ownerId="owner";
  if(gate==="arena")f.state.endPolicy="auto";
  if(gate==="unknown")target(f.state).hitDiceCount=undefined;
  if(gate==="caster")target(f.state).casterProgressions=f.state.combatants.find(c=>c.id==="caster")!.casterProgressions;
  if(gate==="undead")target(f.state).undead=true;
  expect(getLegalActions(f.state,"caster").some(a=>a.spellId==="enervation")).toBe(false);
  expect(()=>applyAction(f.state,f.action,{nowMs:1000})).toThrow();
 }
});
test("falha de RM, Proteção contra a Morte e morte real por DV",()=>{
 const blocked=fixture(999);
 const pending=applyAction(blocked.state,blocked.action,{nowMs:1000});
 const req=pending.interactiveRolls!.pending.find(r=>r.continuation.kind==="p7-enervation")!;
 const resolved=applyAction(pending,{type:"resolve-roll",actorId:"caster",rollRequestId:req.id},{nowMs:2000});
 expect(target(resolved).negativeLevels??0).toBe(0);expect(target(resolved).hp).toBe(100);
 const ward=fixture(0);target(ward.state).deathAndNegativeEnergyImmune=true;
 const protectedTarget=applyAction(ward.state,ward.action,{nowMs:1000});
 expect(target(protectedTarget).negativeLevels??0).toBe(0);expect(target(protectedTarget).hp).toBe(100);
 const doomed=fixture(0,1),dead=applyAction(doomed.state,doomed.action,{nowMs:1000});
 expect(target(dead).conditions).toContain("dead");
 expect(target(dead).negativeLevels).toBeGreaterThanOrEqual(1);
 expect(target(dead).hp).toBeLessThanOrEqual(-10);
});
test("atributo insuficiente bloqueia legal actions e payload exato sem débito",()=>{
 const f=fixture();f.state.combatants.find(c=>c.id==="caster")!.abilities.int=11;
 expect(getLegalActions(f.state,"caster").some(a=>a.spellId==="enervation")).toBe(false);
 const frozen=structuredClone(f.state);
 expect(()=>applyAction(f.state,f.action,{nowMs:1000})).toThrow();expect(f.state).toEqual(frozen);
});
test("relógio real no fim do turno retira somente a ocorrência sem ressuscitar ou reencher slot",()=>{
 const f=fixture(0);
 const result=applyAction(f.state,f.action,{nowMs:1000}),t=target(result);
 const e=t.activeEffects!.find(e=>e.effectSpecId==="spell:enervation")!;
 expect(e).toBeDefined();
 // One separately acquired negative level remains after this cast's time limit.
 t.negativeLevels=(t.negativeLevels??0)+1;t.maxHp-=5;t.hp-=5;t.negativeLevelHpDeltaApplied=(t.negativeLevelHpDeltaApplied??0)-5;
 e.remainingSeconds=6;e.remainingRounds=1;
 result.turnIndex=result.initiative.findIndex(i=>i.id==="target");
 const clock=e.conditionClock!;
 if(clock.mode!=="caster-initiative")throw Error("clock");
 clock.lastBoundaryRound=result.round-1;
 const next=applyAction(result,{type:"end-turn",actorId:"target"},{nowMs:5000});
 expect(target(next).activeEffects?.some(e=>e.effectSpecId==="spell:enervation")).toBe(false);
 expect(target(next).negativeLevels).toBe(1);
 expect(target(next).maxHp).toBe(95);expect(target(next).hp).toBe(95);
 expect(next.combatants.find(c=>c.id==="caster")?.preparedEntries?.find(e=>e.entryId===f.entry.entryId)?.spent).toBe(true);
});

test("settlement autorizado de Restauração remove âncora junto do scalar, sem débito de slots fictício",()=>{
 const f=fixture(0);
 const state=applyAction(f.state,f.action,{nowMs:1000}),t=target(state);
 expect(t.negativeLevels).toBeGreaterThan(0);
 const healer=makeCombatant({id:"healer",name:"Healer",team:t.team,position:{x:4,y:2},hp:40,abilities:{str:10,dex:10,con:10,int:10,wis:18,cha:10},bab:4,attacks:[],speed:30});
 // Test of canonical settlement only; the real cast remains resource blocked.
 resolveP1bRestorationEffect({state,actor:healer,target:t,spell:getSpell("restoration"),action:{type:"cast",actorId:healer.id,targetId:t.id,spellId:"restoration"},cl:9,rng:restoreRng(10),logFn:()=>{}});
 expect(t.negativeLevels).toBe(0);expect(t.activeEffects?.some(e=>e.effectSpecId==="spell:enervation")).toBe(false);
 expect(t.hp).toBe(100);expect(t.maxHp).toBe(100);
 expect(state.combatants.find(c=>c.id==="caster")?.preparedEntries?.find(e=>e.entryId===f.entry.entryId)?.spent).toBe(true);
});
