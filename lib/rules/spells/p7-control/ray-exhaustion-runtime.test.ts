import {describe,expect,it} from "vitest";
import { generateCharacter } from "@/lib/game/generate-character";
import { combatantFromBuild } from "@/lib/game/build-character";
import { makeCombatant } from "../../combat/factory";
import { applyAction,getLegalActions,startCombat } from "../../combat/engine";
import { createInteractiveRollsState } from "../../interactive-rolls/core";
import { projectInteractiveRollsForViewer } from "../../interactive-rolls/projection";
import { restoreRng,rollD20 } from "../../dice";
import type { Combatant } from "../../types";
import { extractHeroVitals,advanceHeroVitalsGameTime } from "@/lib/game/gm-campaign/engine";
import { projectCombatForPlayer } from "@/lib/game/gm-campaign/projection";
import { DEFAULT_GM_CAMPAIGN_SETTINGS } from "@/lib/game/gm-campaign/types";
import { addCondition } from "../../conditions";
import { syncRayExhaustionSuppression } from "./ray-exhaustion-host";
import { advanceConditionClocks } from "../../condition-clock";
import { getSpell } from "../catalog";
import { resolveP1bRestorationEffect } from "../p1b-combat";
import { sanitizeActiveEffectsForViewer } from "../../effective-sheet";
import { queryCharacterCatalog } from "@/lib/server/gm-copilot/character-catalog";
import { getHonestCatalogSupportForSpell } from "../runtime-contract";

function fixture(sr:number,fort:number,extend=false,mesa=true) {
  const id="ray-of-exhaustion";
  const caster=combatantFromBuild({...generateCharacter({classId:"wizard",level:9,seed:701}),id:"caster-qa",ownerId:"caster-user",name:"Mago QA",spells:[],baseScores:{str:10,dex:18,con:12,int:24,wis:10,cha:8},feats:["extend-spell"],grimoire:{preparedSpells:{"wizard:3":[id,id,"dispel-magic"],...(extend?{"wizard:4":[id]}:{})},...(extend?{preparedMetamagic:{"wizard:4":[{spellId:id,featId:"extend-spell" as const,nativeCircle:3}]}}:{}),revision:1}}, {x:2,y:2});
  const target=makeCombatant({id:"target-qa",name:"Alvo QA",team:"monsters",kind:"pc",position:{x:5,y:2},hp:100,armorBonus:20,abilities:{str:10,dex:10,con:10,int:10,wis:10,cha:10},bab:1,attacks:[],speed:30,creatureType:"Humanoid"});
  Object.assign(target,{ownerId:"target-user",spellResistance:sr,saves:{fort,ref:0,will:0}} satisfies Partial<Combatant>);
  const state=startCombat({seed:701,party:[caster],monsters:[target],map:{width:12,height:10,walls:[]},rulesVersion:"checks-v3",endPolicy:mesa?"manual-gm":"auto"});
  state.turnIndex=state.initiative.findIndex(x=>x.id===caster.id);state.interactiveRolls=createInteractiveRollsState({enabled:true,defaultTimeoutMs:10_000,nowMs:1000},"combat");
  // Exactly known high attack roll then non-natural SR/Fort, without mutating a real session.
  for(let seed=1;seed<10000;seed++){const r=restoreRng(seed);if(rollD20(r)>=15&&rollD20(r)>1&&rollD20(r)<20){state.rngState=seed;break;}}
  const entries=state.combatants.find(c=>c.id===caster.id)!.preparedEntries!.filter(e=>e.spellId===id);
  const entry=entries.find(e=>e.circle===(extend?4:3))!;
  return {state,entry,action:{type:"cast" as const,actorId:caster.id,targetId:target.id,spellId:id,preparedEntryId:entry.entryId}};
}
const target=(s:ReturnType<typeof fixture>["state"])=>s.combatants.find(c=>c.id==="target-qa")!;
const opts={nowMs:1000};
describe("P7 piloto Mesa GM — Raio da Exaustão",()=>{
  it("MCP de catálogo não promove piloto de Mesa a magia global executável",()=>{
    const response=queryCharacterCatalog({category:"spells",search:"ray of exhaustion",limit:20,onlyExecutable:false}) as {items:Array<{id:string;supportStatus:string;inCombatList:boolean;compendiumSupport:string;executionScopePt?:string}>};
    const ray=response.items.find(item=>item.id==="ray-of-exhaustion");
    expect(ray).toMatchObject({supportStatus:"sheet-only",inCombatList:false,compendiumSupport:"reference"});
    expect(ray?.executionScopePt).toContain("Mesa GM");
    const playable=queryCharacterCatalog({category:"spells",search:"ray of exhaustion",limit:20,onlyExecutable:true}) as {items:Array<{id:string}>};
    expect(playable.items.some(item=>item.id==="ray-of-exhaustion")).toBe(false);
  });
  it("ocorrência C3 exata, toque sem dano, RM do conjurador e Fortitude da vítima; replay/JSON/projeção",()=>{
    const {state,entry,action}=fixture(5,100);const before=structuredClone(state);
    expect(getHonestCatalogSupportForSpell(action.spellId)).toBe("reference");
    expect(getLegalActions(state,action.actorId)).toContainEqual(action);
    const pending=applyAction(state,action,opts);
    expect(state).toEqual(before);expect(target(pending).hp).toBe(100);
    const sr=pending.interactiveRolls!.pending.find(r=>r.kind==="spell-resistance")!;
    expect(sr.actorId).toBe(action.actorId);expect(sr.result).toBeUndefined();
    const attackOnly=restoreRng(state.rngState);rollD20(attackOnly);expect(pending.rngState).toBe(attackOnly.state());
    expect(pending.interactiveRolls!.pending.some(r=>r.kind==="save")).toBe(false);
    expect(pending.combatants.find(c=>c.id===action.actorId)!.preparedEntries!.filter(e=>e.spellId===action.spellId&&e.spent).map(e=>e.entryId)).toEqual([entry.entryId]);
    const view=projectInteractiveRollsForViewer(pending.interactiveRolls,{viewerRole:"player",viewerUserId:"caster-user",viewerControlledActorIds:new Set([action.actorId])})!;
    expect(JSON.stringify(view)).not.toContain(entry.entryId);expect(JSON.stringify(view)).not.toContain("failureEffect");
    const loaded=JSON.parse(JSON.stringify(pending));
    const fort=applyAction(loaded,{type:"resolve-roll",actorId:action.actorId,rollRequestId:sr.id},{nowMs:2000});
    const req=fort.interactiveRolls!.pending.find(r=>r.kind==="save")!;
    expect(req.actorId).toBe(action.targetId);expect(req.dc).toBe(21);expect(req.result).toBeUndefined();
    const settled=applyAction(fort,{type:"resolve-roll",actorId:action.targetId,rollRequestId:req.id},{nowMs:3000});
    expect(target(settled).conditions).toContain("fatigued");expect(target(settled).hp).toBe(100);
    expect(target(settled).activeEffects?.find(e=>e.effectSpecId==="spell:ray-of-exhaustion")?.durationRounds).toBe(90);
    const retry=applyAction(settled,{type:"resolve-roll",actorId:action.targetId,rollRequestId:req.id},{nowMs:3100});
    expect(retry.rngState).toBe(settled.rngState);expect(target(retry).activeEffects).toEqual(target(settled).activeEffects);
  });
  it("RM falha sem Fortitude nem dano; fora da Mesa falha sem gasto",()=>{
    const {state,action}=fixture(100,0);const pending=applyAction(state,action,opts);
    const sr=pending.interactiveRolls!.pending.find(r=>r.kind==="spell-resistance")!;
    const result=applyAction(pending,{type:"resolve-roll",actorId:action.actorId,rollRequestId:sr.id},{nowMs:2000});
    expect(result.interactiveRolls!.pending.some(r=>r.kind==="save")).toBe(false);expect(target(result).conditions).not.toContain("exhausted");expect(target(result).hp).toBe(100);
    const other=fixture(0,0,false,false);expect(getLegalActions(other.state,other.action.actorId).some(a=>a.spellId===other.action.spellId)).toBe(false);
    expect(()=>applyAction(other.state,other.action,opts)).toThrow();expect(other.state.combatants[0]!.preparedEntries?.find(e=>e.entryId===other.entry.entryId)?.spent).toBe(false);
  });
  it("mortos-vivos, construtos, ausência de CON, Imunidade à Magia e alvo já exausto não recebem TR/condição nova",()=>{
    const variants:Partial<Combatant>[]=[
      {undead:true,creatureType:"Undead"}, {construct:true,creatureType:"Construct"},
      {hasNoConScore:true},
      {activeEffects:[{id:"imm",effectSpecId:"spell:spell-immunity",appliedRound:1,conditions:[],spellImmunitySpellIds:["ray-of-exhaustion"],remainingRounds:20}]},
      {conditions:["exhausted"]},
    ];
    for(const variant of variants){
      const {state,entry,action}=fixture(10,100);
      Object.assign(target(state),variant);
      const prior=structuredClone(target(state).conditions);
      const next=applyAction(state,action,opts);
      expect(next.interactiveRolls!.pending.some(r=>r.kind==="save"||r.kind==="spell-resistance")).toBe(false);
      expect(target(next).hp).toBe(100);
      expect(target(next).conditions).toEqual(prior);
      expect(target(next).activeEffects?.some(e=>e.effectSpecId==="spell:ray-of-exhaustion")).toBeFalsy();
      expect(next.combatants.find(c=>c.id===action.actorId)!.preparedEntries!.filter(e=>e.spent).map(e=>e.entryId)).toEqual([entry.entryId]);
    }
  });
  it("alvo oculto e ocorrência ausente forjados não consomem recursos; ação pendente bloqueia nova conjuração",()=>{
    const {state,action}=fixture(5,0);const frozen=structuredClone(state);
    expect(()=>applyAction(state,action,{...opts,isTargetDetectable:()=>false})).toThrow();
    expect(()=>applyAction(state,{...action,preparedEntryId:undefined},opts)).toThrow();
    expect(state).toEqual(frozen);
    const pending=applyAction(state,action,opts);
    expect(()=>applyAction(pending,action,{nowMs:1500})).toThrow();
    const sr=pending.interactiveRolls!.pending.find(r=>r.kind==="spell-resistance")!;
    const other=projectInteractiveRollsForViewer(pending.interactiveRolls,{viewerRole:"player",viewerUserId:"other-user",hiddenCombatantIds:new Set([action.targetId])})!;
    expect(other.pending).toHaveLength(0);
    expect(()=>applyAction(pending,{type:"resolve-roll",actorId:action.targetId,rollRequestId:sr.id},{nowMs:2000})).toThrow();
  });
  it("origem oculta para alvo não é revelada pelo pedido P3 nem pelo efeito",()=>{
    const {state,action}=fixture(0,100);
    // NPC caster against a player-controlled PC, so the normal Mesa
    // owner projection includes the affected hero, but not the caster.
    state.combatants.find(c=>c.id===action.actorId)!.team="monsters";
    target(state).team="party";
    const playerView=(s:typeof state)=>projectCombatForPlayer(s,DEFAULT_GM_CAMPAIGN_SETTINGS,new Set([action.actorId]),[action.targetId],"target-user").combat;
    const pending=applyAction(state,action,{...opts,isTargetDetectable:(actor)=>actor.id===action.actorId});
    expect(JSON.stringify(playerView(pending))).not.toContain(action.actorId);
    const req=pending.interactiveRolls!.pending.find(r=>r.kind==="save")!;
    expect(req.sourceHiddenFromPlayers).toBe(true);
    const view=projectInteractiveRollsForViewer(pending.interactiveRolls,{viewerRole:"player",viewerUserId:"target-user",viewerControlledActorIds:new Set([action.targetId]),hiddenCombatantIds:new Set([action.actorId])})!;
    expect(view.pending).toHaveLength(1);expect(JSON.stringify(view.pending)).not.toContain(action.actorId);
    const result=applyAction(pending,{type:"resolve-roll",actorId:action.targetId,rollRequestId:req.id},{nowMs:2000});
    const visible=sanitizeActiveEffectsForViewer(target(result).activeEffects,{viewerRole:"player",isOwner:true,hiddenActorIds:new Set([action.actorId])});
    expect(JSON.stringify(visible)).not.toContain(action.actorId);
    expect(visible.find(e=>e.effectSpecId==="spell:ray-of-exhaustion")?.sourceHiddenFromPlayers).toBe(true);
    const projected=playerView(result);
    expect(projected.combatants.find(c=>c.id===action.targetId)?.conditions).toContain("fatigued");
    expect(JSON.stringify(projected)).not.toContain(action.actorId);
    expect(JSON.stringify(projected)).not.toContain("Mago QA");

  });
  it("persistência de Mesa, expiração no relógio de jogo e dissipação canônica preservam outra fonte",()=>{
    const {state,action}=fixture(0,100);
    const pending=applyAction(state,action,opts);
    const req=pending.interactiveRolls!.pending.find(r=>r.kind==="save")!;
    const settled=applyAction(pending,{type:"resolve-roll",actorId:action.targetId,rollRequestId:req.id},{nowMs:2000});
    expect(target(settled).conditions).toContain("fatigued");
    addCondition(target(settled),"fatigued"); // novo efeito independente (por exemplo, Fúria)
    const vitals=extractHeroVitals(target(settled),"2026-12-27T00:00:00Z");
    expect(vitals.activeEffects?.find(e=>e.effectSpecId==="spell:ray-of-exhaustion")?.conditionClock?.mode).toBe("game-time");
    const expired=advanceHeroVitalsGameTime(vitals,540,"2026-12-27T00:09:00Z");
    expect(expired.conditions).toContain("fatigued");expect(expired.activeEffects?.some(e=>e.effectSpecId==="spell:ray-of-exhaustion")).toBe(false);
    const rested=advanceHeroVitalsGameTime(expired,8*3600,"2026-12-27T08:09:00Z",{isLongRest:true});
    expect(rested.conditions).not.toContain("fatigued");
    let next=settled;
    for(let i=0;i<4;i++){
      const active=next.initiative[next.turnIndex]!.id;
      next=applyAction(next,{type:"end-turn",actorId:active},{nowMs:3000+i*100});
      if(next.initiative[next.turnIndex]!.id===action.actorId)break;
    }
    const dispel=next.combatants.find(c=>c.id===action.actorId)!.preparedEntries!.find(e=>e.spellId==="dispel-magic")!;
    const effect=target(next).activeEffects!.find(e=>e.effectSpecId==="spell:ray-of-exhaustion")!;
    // Ordinary dispel currently rolls even on a self-origin effect; fix the synthetic roll, not the preexisting resolver.
    for(let seed=1;seed<1000;seed++)if(rollD20(restoreRng(seed))>=15){next.rngState=seed;break;}
    const dissipated=applyAction(next,{type:"cast",actorId:action.actorId,targetId:action.targetId,spellId:"dispel-magic",preparedEntryId:dispel.entryId,dispelMode:"targeted",dispelEffectId:effect.id},{nowMs:5000});
    expect(target(dissipated).activeEffects?.some(e=>e.id===effect.id)).toBe(false);
    expect(target(dissipated).conditions).toContain("fatigued");
  });
  it("AMF suprime apenas o Raio durante movimento e restaura a condição ao sair, sem renovar o relógio",()=>{
    const {state,action}=fixture(0,100);
    const pending=applyAction(state,action,opts);
    const req=pending.interactiveRolls!.pending.find(r=>r.kind==="save")!;
    const settled=applyAction(pending,{type:"resolve-roll",actorId:action.targetId,rollRequestId:req.id},{nowMs:2000});
    const victim=target(settled);
    const ray=victim.activeEffects!.find(e=>e.effectSpecId==="spell:ray-of-exhaustion")!;
    expect(victim.conditions).toContain("fatigued");
    const field=makeCombatant({id:"amf-fixture",name:"Campo QA",team:"party",kind:"pc",position:{x:8,y:2},hp:100,bab:1,attacks:[],abilities:{str:10,dex:10,con:10,int:10,wis:10,cha:10}});
    field.activeEffects=[{id:"amf",effectSpecId:"spell:antimagic-field",appliedRound:settled.round,conditions:[],antimagicFieldRadiusFeet:10,durationRounds:90,remainingRounds:90}];
    settled.combatants.push(field);settled.turnIndex=settled.initiative.findIndex(x=>x.id===victim.id);
    syncRayExhaustionSuppression(settled);expect(victim.conditions).toContain("fatigued");
    const move=getLegalActions(settled,victim.id).find(a=>a.type==="move"&&a.destination?.x===6&&a.destination.y===2)!;
    expect(move).toBeTruthy();
    const inside=applyAction(settled,move,{nowMs:2100});
    expect(target(inside).conditions).not.toContain("fatigued");
    expect(target(inside).activeEffects!.find(e=>e.id===ray.id)).toEqual(ray);
    // An ordinary subsequent standard-as-move can leave the emanation.
    const leave=getLegalActions(inside,victim.id).find(a=>a.type==="move"&&a.destination?.x===5&&a.destination.y===2)!;
    expect(leave).toBeTruthy();
    const outside=applyAction(inside,leave,{nowMs:2200});
    expect(target(outside).conditions).toContain("fatigued");
    expect(target(outside).activeEffects!.find(e=>e.id===ray.id)).toEqual(ray);
  });
  it("fadiga adquirida durante supressão é uma fonte independente; expiração não a apaga nem ressuscita o Raio",()=>{
    const {state,action}=fixture(0,100);
    const pending=applyAction(state,action,opts);
    const req=pending.interactiveRolls!.pending.find(r=>r.kind==="save")!;
    const settled=applyAction(pending,{type:"resolve-roll",actorId:action.targetId,rollRequestId:req.id},{nowMs:2000});
    const victim=target(settled);
    const caster=settled.combatants.find(c=>c.id===action.actorId)!;
    caster.position={x:6,y:2};
    caster.activeEffects=[{id:"amf",effectSpecId:"spell:antimagic-field",appliedRound:settled.round,conditions:[],antimagicFieldRadiusFeet:10,durationRounds:90,remainingRounds:90}];
    syncRayExhaustionSuppression(settled);expect(victim.conditions).not.toContain("fatigued");
    addCondition(victim,"fatigued");
    expect(victim.activeEffects!.find(e=>e.effectSpecId==="spell:ray-of-exhaustion")?.untrackedConditionClaims).toContain("fatigued");
    syncRayExhaustionSuppression(settled);expect(victim.conditions).toContain("fatigued");
    settled.round+=91;advanceConditionClocks(settled);syncRayExhaustionSuppression(settled);
    expect(victim.activeEffects!.some(e=>e.effectSpecId==="spell:ray-of-exhaustion")).toBe(false);
    expect(victim.conditions).toContain("fatigued");
    caster.activeEffects=[];syncRayExhaustionSuppression(settled);
    expect(victim.conditions).toContain("fatigued");
  });
  it("Restauração Menor rebaixa o Raio para fadiga pelo tempo restante; segunda restauração remove a âncora",()=>{
    for (const independent of [false,true]) {
      const {state,action}=fixture(0,0);
      const pending=applyAction(state,action,opts);
      const req=pending.interactiveRolls!.pending.find(r=>r.kind==="save")!;
      const settled=applyAction(pending,{type:"resolve-roll",actorId:action.targetId,rollRequestId:req.id},{nowMs:2000});
      const victim=target(settled);
      expect(victim.conditions).toContain("exhausted");
      if(independent)addCondition(victim,"exhausted");
      const old=victim.activeEffects!.find(e=>e.effectSpecId==="spell:ray-of-exhaustion")!;
      const healer=makeCombatant({id:"healer-qa",name:"Curador QA",team:victim.team,kind:"pc",position:{x:4,y:2},hp:100,bab:1,attacks:[],abilities:{str:10,dex:10,con:10,int:10,wis:18,cha:10}});
      const cure=()=>resolveP1bRestorationEffect({state:settled,actor:healer,target:victim,spell:getSpell("restoration-lesser"),
        action:{type:"cast",actorId:healer.id,targetId:victim.id,spellId:"restoration-lesser"},cl:9,rng:restoreRng(101),logFn:()=>{}});
      // Canonical settlement reducer: the separate P1B suite verifies all three
      // full-round casting steps, slot debit, and interruption before this point.
      cure();
      expect(victim.conditions).not.toContain("exhausted");expect(victim.conditions).toContain("fatigued");
      const downgraded=victim.activeEffects!.find(e=>e.id===old.id)!;
      expect(downgraded).toMatchObject({conditions:["fatigued"],remainingSeconds:old.remainingSeconds,conditionClock:old.conditionClock});
      expect(downgraded.untrackedConditionClaims?.includes("fatigued")??false).toBe(independent);
      const vitals=extractHeroVitals(victim,"2026-12-27T00:00:00Z");
      const expired=advanceHeroVitalsGameTime(vitals,540,"2026-12-27T00:09:00Z");
      expect(expired.conditions.includes("fatigued")).toBe(independent);
      expect(expired.activeEffects?.some(e=>e.effectSpecId==="spell:ray-of-exhaustion")).toBe(false);
      cure();
      expect(victim.conditions).not.toContain("fatigued");
      expect(victim.activeEffects?.some(e=>e.effectSpecId==="spell:ray-of-exhaustion")).toBe(false);
      syncRayExhaustionSuppression(settled);expect(victim.conditions).not.toContain("fatigued");
    }
  });
  it("reconcilia pedido obsoleto sem nova rolagem se alvo ou ocorrência deixar de ser válida",()=>{
    const {state,action}=fixture(5,0);const pending=applyAction(state,action,opts);
    const sr=pending.interactiveRolls!.pending.find(r=>r.kind==="spell-resistance")!;
    target(pending).conditions.push("exhausted");
    const result=applyAction(pending,{type:"resolve-roll",actorId:action.actorId,rollRequestId:sr.id},{nowMs:2000});
    expect(result.rngState).toBe(pending.rngState);expect(result.interactiveRolls!.pending.length).toBe(0);
    expect(result.interactiveRolls!.recentResolved.find(r=>r.id===sr.id)?.status).toBe("cancelled");
    expect(target(result).activeEffects?.some(e=>e.effectSpecId==="spell:ray-of-exhaustion")).toBeFalsy();
  });
  it("Estender C4 preserva C3, DC nativa e fadiga anterior; timeout sem duplo resultado",()=>{
    const {state,entry,action}=fixture(0,100,true);target(state).conditions=["fatigued"];
    const pending=applyAction(state,action,opts);
    const req=pending.interactiveRolls!.pending.find(r=>r.kind==="save")!;
    expect(req.dc).toBe(21);
    const result=applyAction(pending,{type:"resolve-roll",actorId:action.targetId,rollRequestId:req.id},{nowMs:12000});
    expect(result.interactiveRolls!.recentResolved.find(r=>r.id===req.id)?.status).toBe("expired");
    expect(target(result).conditions).toContain("exhausted");expect(target(result).conditions).toContain("fatigued");
    expect(target(result).activeEffects?.find(e=>e.effectSpecId==="spell:ray-of-exhaustion")?.durationRounds).toBe(180);
    expect(target(result).activeEffects?.find(e=>e.effectSpecId==="spell:ray-of-exhaustion")?.metamagic?.featId).toBe("extend-spell");
    expect(result.combatants.find(c=>c.id===action.actorId)!.preparedEntries!.filter(e=>e.spellId===action.spellId&&e.spent).map(e=>e.entryId)).toEqual([entry.entryId]);
  });
});

it("Concentração defensiva legítima continua o Raio por RM/Fortitude sem perder a magia nem duplicar gasto",()=>{
  const {state,entry,action}=fixture(5,100);
  const caster=state.combatants.find(c=>c.id===action.actorId)!;
  caster.concentration=26;
  const enemy=target(state);enemy.position={x:3,y:2};
  enemy.attacks=[{id:"bite",name:"Bite",kind:"melee",damage:"1d6",damageType:"piercing",critRange:20,critMultiplier:2,rangeIncrement:0,reachFeet:5,attackBonus:0,damageBonus:0}];
  for(let seed=1;seed<10000;seed++){const r=restoreRng(seed);rollD20(r);if(rollD20(r)>=15&&rollD20(r)>1&&rollD20(r)>1){state.rngState=seed;break;}}
  const defensive={...action,defensive:true as const};
  expect(getLegalActions(state,action.actorId)).toContainEqual(defensive);
  const pending=applyAction(state,defensive,opts);
  const check=pending.interactiveRolls!.pending.find(r=>r.kind==="concentration")!;
  expect(check).toBeDefined();
  expect(pending.combatants.find(c=>c.id===action.actorId)!.preparedEntries!.find(e=>e.entryId===entry.entryId)?.spent).toBe(false);
  const after=applyAction(pending,{type:"resolve-roll",actorId:action.actorId,rollRequestId:check.id},{nowMs:2000});
  expect(after.combatants.find(c=>c.id===action.actorId)!.preparedEntries!.filter(e=>e.spent).map(e=>e.entryId)).toEqual([entry.entryId]);
  const sr=after.interactiveRolls!.pending.find(r=>r.kind==="spell-resistance")!;
  expect(sr).toBeDefined();
  const fort=applyAction(after,{type:"resolve-roll",actorId:action.actorId,rollRequestId:sr.id},{nowMs:3000});
  const save=fort.interactiveRolls!.pending.find(r=>r.kind==="save")!;
  expect(save).toBeDefined();
  const done=applyAction(fort,{type:"resolve-roll",actorId:action.targetId,rollRequestId:save.id},{nowMs:4000});
  expect(target(done).conditions).toContain("fatigued");
  expect(target(done).hp).toBe(100);
  const retry=applyAction(done,{type:"resolve-roll",actorId:action.targetId,rollRequestId:save.id},{nowMs:4100});
  expect(retry.rngState).toBe(done.rngState);
  expect(target(retry).activeEffects).toEqual(target(done).activeEffects);
});
