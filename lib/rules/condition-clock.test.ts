import {describe,it,expect} from "vitest";
import {applyAction,startCombat,currentActor} from "./combat/engine";
import {makeCombatant} from "./combat/factory";
import {addCondition,applyActiveEffect,hasCondition,tickActiveEffects} from "./conditions";
import {makeCasterAnchoredConditionEffect,advanceConditionClocks,detachConditionClocks,activateCarriedConditionClocks} from "./condition-clock";
import type {ActiveEffect,CharacterBuild,Combatant,CombatState,Condition} from "./types";
import {tickActiveEffectsGameTime} from "./effect-duration";
import {createInteractiveRollsState} from "./interactive-rolls/core";
import {combatantFromBuild} from "@/lib/game/build-character";
import {sanitizeActiveEffectsForViewer} from "./effective-sheet";
import {extractHeroVitals,applyHeroVitalsToCombatant} from "@/lib/game/gm-campaign/engine";
const unit=(id:string,team:Combatant["team"],x:number)=>makeCombatant({id,name:id,kind:team==="party"?"pc":"monster",team,position:{x,y:1},hp:50,bab:2,abilities:{str:12,dex:12,con:12,int:10,wis:18,cha:10},attacks:[]});
function fixture(order=["caster","target","ally","enemy"]){
 const caster=unit("caster","party",1),target=unit("target","monsters",3),ally=unit("ally","party",5),enemy=unit("enemy","monsters",9);
 const state=startCombat({seed:120,party:[caster,ally],monsters:[target,enemy],map:{width:12,height:8,walls:[]},endPolicy:"manual-gm"});
 state.initiative=order.map((id,i)=>({id,total:20-i*2,dex:12}));
 state.turnIndex=order.indexOf("caster");state.round=1;state.log=[];
 return state;
}
const u=(s:CombatState,id="target")=>s.combatants.find(c=>c.id===id)!;
function conditionEffect(s:CombatState,condition:Condition="dazed",rounds=1,id="anchor",dispellable=false):ActiveEffect{
 return {id,effectSpecId:"spell:r4-test:"+condition,sourceActorId:"caster",appliedRound:s.round,conditions:[condition],durationKind:"rounds",durationRounds:rounds,remainingRounds:rounds,durationSeconds:rounds*6,remainingSeconds:rounds*6,casterLevel:15,dispellable,school:"evocation"};
}
function attach(s:CombatState,condition:Condition="dazed",rounds=1,id="anchor",target="target",dispellable=false){
 const effect=makeCasterAnchoredConditionEffect(s,target,conditionEffect(s,condition,rounds,id,dispellable),id);
 if(!effect)throw Error("invalid anchor");
 applyActiveEffect(u(s,target),effect);
 return effect;
}
const end=(s:CombatState)=>applyAction(s,{type:"end-turn",actorId:currentActor(s).id});
describe("Caster-anchored duration C2",()=>{
 it("one-round daze after caster loses exactly one target turn, expires before caster's next turn, no duplicate target ticks",()=>{
  let s=fixture();attach(s);
  s=end(s);
  expect(currentActor(s).id).toBe("ally");expect(hasCondition(u(s),"dazed")).toBe(true);
  expect(s.log.filter(e=>e.type==="daze")).toHaveLength(1);
  expect(u(s).activeEffects?.[0]?.remainingSeconds).toBe(6);
  s=end(s);s=end(s);
  expect(currentActor(s).id).toBe("caster");expect(s.round).toBe(2);expect(hasCondition(u(s),"dazed")).toBe(false);
  expect(s.log.filter(e=>e.type==="condition-end")).toHaveLength(1);
  s=end(s);expect(currentActor(s).id).toBe("target");expect(s.log.filter(e=>e.type==="daze")).toHaveLength(1);
 });
 it("target earlier in initiative remains dazed on its next turn, then expires before caster; exact saved JSON replay",()=>{
  let s=fixture(["target","caster","ally","enemy"]);attach(s);
  s=end(s);s=end(s);
  const loaded:CombatState=JSON.parse(JSON.stringify(s));
  expect(end(loaded)).toEqual(end(s));s=end(loaded);
  expect(s.round).toBe(2);expect(currentActor(s).id).toBe("caster");
  expect(s.log.filter(e=>e.type==="daze"&&e.actorId==="target")).toHaveLength(1);
  expect(hasCondition(u(s),"dazed")).toBe(false);
 });
 it("multi-round stun, same-id replay, another overlapping timed condition and ordinary tick independent",()=>{
  let s=fixture();const first=attach(s,"stunned",1,"a");applyActiveEffect(u(s),first);
  attach(s,"stunned",2,"b");
  const ordinary={...conditionEffect(s,"stunned",3,"ordinary"),effectSpecId:"spell:ordinary",sourceActorId:"ally"};
  applyActiveEffect(u(s),ordinary);
  expect(u(s).activeEffects).toHaveLength(3);
  s=end(s);expect(u(s).activeEffects?.find(e=>e.id==="a")?.remainingRounds).toBe(1);
  expect(u(s).activeEffects?.find(e=>e.id==="ordinary")?.remainingRounds).toBe(2);
  s=end(s);s=end(s);expect(s.round).toBe(2);
  expect(u(s).activeEffects?.find(e=>e.id==="a")).toBeUndefined();
  expect(u(s).activeEffects?.find(e=>e.id==="b")?.remainingRounds).toBe(1);
  expect(hasCondition(u(s),"stunned")).toBe(true);
  s=end(s);s=end(s);s=end(s);
  expect(s.round).toBe(3);expect(u(s).activeEffects?.find(e=>e.id==="b")).toBeUndefined();expect(hasCondition(u(s),"stunned")).toBe(true);
  s=end(s);expect(hasCondition(u(s),"stunned")).toBe(false);
 });
 it("caster skipped/dead/stunned or absent: clock crosses original slot without caster click",()=>{
  for(const mode of ["dead","stunned","absent","missing-slot"] as const){
   let s=fixture();attach(s,"deafened");
   s=end(s);expect(currentActor(s).id).toBe("target");
   if(mode==="dead"){u(s,"caster").hp=-10;u(s,"caster").conditions=["dead"];}
   if(mode==="stunned")addCondition(u(s,"caster"),"stunned");
   if(mode==="absent"){s.combatants=s.combatants.filter(c=>c.id!=="caster");s.initiative=s.initiative.filter(i=>i.id!=="caster");s.turnIndex=s.initiative.findIndex(i=>i.id==="target");}
   if(mode==="missing-slot")s.combatants=s.combatants.filter(c=>c.id!=="caster");
   s=end(s);s=end(s);s=end(s);
   expect(s.round).toBe(2);expect(hasCondition(u(s),"deafened")).toBe(false);
  }
 });
 it("historical tied order and deterministic idempotent boundary, raw independent overlap survives",()=>{
  const s=fixture(["target","caster","ally","enemy"]);
  s.initiative[0]!.total=s.initiative[1]!.total;s.initiative[2]!.total=s.initiative[1]!.total;
  attach(s,"blinded");addCondition(u(s),"blinded");
  s.round=2;s.turnIndex=0;expect(advanceConditionClocks(s)).toHaveLength(0);
  s.combatants=s.combatants.filter(c=>c.id!=="caster");s.initiative=s.initiative.filter(i=>i.id!=="caster");s.turnIndex=1;
  expect(advanceConditionClocks(s)).toHaveLength(1);expect(advanceConditionClocks(s)).toHaveLength(0);
  expect(hasCondition(u(s),"blinded")).toBe(true);
 });
 it("old ordinary effects unaffected; invalid/missing anchors do not invent timer, exact OOC seconds and carryover round wrap",()=>{
  let s=fixture();attach(s,"deafened",3,"a");
  const original=u(s).activeEffects![0]!;
  const vitals=extractHeroVitals(u(s),"2026-12-27T05:00:00Z");
  expect(vitals.activeEffects?.[0]?.conditionClock?.mode).toBe("game-time");
  expect(original.conditionClock?.mode).toBe("caster-initiative");
  expect(tickActiveEffectsGameTime([original],3600).next[0]?.remainingSeconds).toBe(18);
  const elapsed=tickActiveEffectsGameTime(vitals.activeEffects,7);
  expect(elapsed.next[0]?.remainingSeconds).toBe(11);
  const restored=unit("target","monsters",3);
  applyHeroVitalsToCombatant(restored,{...vitals,activeEffects:elapsed.next});
  expect(hasCondition(restored,"deafened")).toBe(true);
  s=startCombat({party:[unit("caster","party",1)],monsters:[restored],seed:1,map:{width:12,height:8,walls:[]},endPolicy:"manual-gm"});
  expect(u(s).activeEffects?.[0]?.conditionClock?.mode).toBe("encounter-round");
  s.round=2;advanceConditionClocks(s);expect(u(s).activeEffects?.[0]?.remainingSeconds).toBe(5);
  s.round=3;advanceConditionClocks(s);expect(hasCondition(u(s),"deafened")).toBe(false);
  const stale=unit("stale","party",1);stale.activeEffects=[structuredClone(original)];activateCarriedConditionClocks([stale]);
  expect(stale.activeEffects[0]?.conditionClock?.mode).toBe("manual");
  expect(tickActiveEffects(stale)).toHaveLength(0);
  expect(makeCasterAnchoredConditionEffect(fixture(),"target",{...conditionEffect(fixture()),attackBonus:2},"bad")).toBeNull();
  const legacy=unit("legacy","party",1);applyActiveEffect(legacy,{...conditionEffect(fixture(),"deafened",1),sourceActorId:"ally"});
  expect(tickActiveEffects(legacy)).toHaveLength(1);expect(hasCondition(legacy,"deafened")).toBe(false);
  expect(tickActiveEffectsGameTime(detachConditionClocks([original]),8*3600,{isLongRest:true}).expired).toHaveLength(1);
 });
 it("actual dispel and remove-paralysis reconcile anchored sources; nondispellable word survives dispel",()=>{
  let s=fixture();
  const build:CharacterBuild={id:"caster",name:"QA caster",raceId:"human",classId:"cleric",level:15,alignment:"LN",deityId:"cause",domains:["domain:law","domain:strength"],baseScores:{str:12,dex:12,con:12,int:10,wis:20,cha:12},skillRanks:{},feats:[],weaponId:"mace",armorId:null,shieldId:null,spells:[],xp:0,grimoire:{preparedSpells:{"2":["remove-paralysis"],"6":["dispel-magic-greater"]}}};
  s.combatants=s.combatants.map(c=>c.id==="caster"?combatantFromBuild(build,c.position):c);
  const word=attach(s,"paralyzed",3,"word","ally",false);
  attach(s,"paralyzed",3,"dispellable","ally",true);
  const dispel=u(s,"caster").preparedEntries!.find(p=>p.spellId==="dispel-magic-greater")!;
  s=applyAction(s,{type:"cast",actorId:"caster",targetId:"ally",spellId:"dispel-magic-greater",preparedEntryId:dispel.entryId,dispelMode:"targeted",dispelEffectId:"dispellable"});
  expect(u(s,"ally").activeEffects?.some(e=>e.id===word.id)).toBe(true);
  expect(u(s,"ally").activeEffects?.some(e=>e.id==="dispellable")).toBe(false);
  expect(hasCondition(u(s,"ally"),"paralyzed")).toBe(true);
  for(let i=0;i<8;i++){s=end(s);if(currentActor(s).id==="caster")break;}
  const remove=u(s,"caster").preparedEntries!.find(p=>p.spellId==="remove-paralysis")!;
  s=applyAction(s,{type:"cast",actorId:"caster",targetId:"ally",targetIds:["ally"],spellId:"remove-paralysis",preparedEntryId:remove.entryId});
  expect(u(s,"ally").activeEffects?.some(e=>e.id===word.id)).toBe(false);
  expect(hasCondition(u(s,"ally"),"paralyzed")).toBe(false);
 });
 it("private anchor source/tie roster never leaks in player effect projections",()=>{
  const s=fixture();const effect=attach(s,"blinded",3);
  const safe=sanitizeActiveEffectsForViewer([effect],{viewerRole:"player",isOwner:true,hiddenActorIds:new Set(["caster"])});
  expect(safe[0]?.conditionClock).toBeUndefined();
  expect(safe[0]?.sourceActorId).toBeUndefined();
  expect(safe[0]?.remainingSeconds).toBe(18);
 });
 it("mandatory pending batch cannot finish turn or progress the anchor",()=>{
  const s=fixture();attach(s,"deafened");
  s.interactiveRolls=createInteractiveRollsState({enabled:true},"combat");
  s.interactiveRolls.pendingSpellSrBatches={g:{groupId:"g",casterId:"caster",spellId:"flame-strike",spellName:"QA",effectiveCl:15,hostileCast:true,action:{type:"cast",actorId:"caster",spellId:"flame-strike"},srOutcomes:{},pendingTargetIds:["target"]}};
  expect(()=>end(s)).toThrow(/pendente/);
  expect(s.round).toBe(1);expect(u(s).activeEffects?.[0]?.remainingSeconds).toBe(6);
  s.round=2;expect(advanceConditionClocks(s)).toHaveLength(0);expect(u(s).activeEffects?.[0]?.remainingSeconds).toBe(6);
  expect(makeCasterAnchoredConditionEffect(s,"target",conditionEffect(s,"blinded"),"blocked")).toBeNull();
 });
});
