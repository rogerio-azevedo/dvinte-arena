import {expect,test} from "vitest";
import {generateCharacter} from "@/lib/game/generate-character";
import {combatantFromBuild} from "@/lib/game/build-character";
import {makeCombatant} from "../../combat/factory";
import {startCombat,getLegalActions,applyAction} from "../../combat/engine";
import {createInteractiveRollsState} from "../../interactive-rolls/core";
import {effectiveAbilityScoreFast} from "../../ability-breakdown";
import {restoreRng,rollD20} from "../../dice";
import {syncIdiocySuppression,idiocyCastAbilityAllowed} from "./touch-idiocy-host";
import {advanceConditionClocks} from "../../condition-clock";
import {extractHeroVitals,advanceHeroVitalsGameTime} from "@/lib/game/gm-campaign/engine";
import {projectInteractiveRollsForViewer} from "../../interactive-rolls/projection";
import {getHonestCatalogSupportForSpell} from "../runtime-contract";
function fixture(extend=false,mesa=true,sr=4){
 const id="touch-of-idiocy";
 const caster=combatantFromBuild({...generateCharacter({classId:"wizard",level:9,seed:701}),id:"caster",ownerId:"caster-owner",baseScores:{str:18,dex:18,con:12,int:24,wis:10,cha:8},feats:["extend-spell"],grimoire:{preparedSpells:{"wizard:2":[id,id],...(extend?{"wizard:3":[id]}:{})},...(extend?{preparedMetamagic:{"wizard:3":[{spellId:id,featId:"extend-spell" as const,nativeCircle:2}]}}:{}),revision:1}},{x:2,y:2});
 const target=makeCombatant({id:"target",name:"Synthetic target",team:"monsters",kind:"monster",position:{x:3,y:2},hp:100,armorBonus:20,abilities:{str:10,dex:10,con:10,int:16,wis:3,cha:1},bab:1,attacks:[],speed:30,creatureType:"Humanoid"});
 target.spellResistance=sr;
 const state=startCombat({seed:701,party:[caster],monsters:[target],map:{width:12,height:10,walls:[]},rulesVersion:"checks-v3",endPolicy:mesa?"manual-gm":"auto"});
 state.turnIndex=state.initiative.findIndex(i=>i.id===caster.id);
 state.interactiveRolls=createInteractiveRollsState({enabled:true,defaultTimeoutMs:10_000,nowMs:1000},"combat");
 for(let seed=1;seed<10000;seed++){const r=restoreRng(seed);if(rollD20(r)>=15){state.rngState=seed;break;}}
 const entry=state.combatants.find(c=>c.id===caster.id)!.preparedEntries!.find(e=>e.spellId===id&&e.circle===(extend?3:2))!;
 return {state,entry,action:{type:"cast" as const,actorId:caster.id,targetId:target.id,spellId:id,preparedEntryId:entry.entryId}};
}
const target=(s:ReturnType<typeof fixture>["state"])=>s.combatants.find(c=>c.id==="target")!;
test("Mesa real: C2 exato toque sem dano e RM P3, único d6, piso e replay; outros hosts negados",()=>{
 const f=fixture();expect(getLegalActions(f.state,"caster")).toContainEqual(f.action);
 const before=structuredClone(f.state);const pending=applyAction(f.state,f.action,{nowMs:1000});
 expect(f.state).toEqual(before);expect(target(pending).hp).toBe(100);
 const sr=pending.interactiveRolls?.pending.find(r=>r.continuation.kind==="p7-touch-idiocy");
 if(!sr)throw Error(JSON.stringify(pending.log.slice(-8)));
 expect(sr.actorId).toBe("caster");expect(sr.result).toBeUndefined();
 const projected=projectInteractiveRollsForViewer(pending.interactiveRolls!,{viewerRole:"player",viewerUserId:"caster-owner",viewerControlledActorIds:new Set(["caster"])});
 expect(JSON.stringify(projected)).not.toContain(f.entry.entryId);
 expect(JSON.stringify(projected)).not.toContain("template");
 const settled=applyAction(JSON.parse(JSON.stringify(pending)),{type:"resolve-roll",actorId:"caster",rollRequestId:sr.id},{nowMs:2000});
 const t=target(settled),eff=t.activeEffects?.find(e=>e.effectSpecId==="spell:touch-of-idiocy");
 expect(eff?.durationSeconds).toBe(5400);expect(eff?.conditionClock).toBeDefined();expect(t.hp).toBe(100);
 expect(eff?.abilityBonus?.int).toBe(eff?.abilityBonus?.wis);expect(eff?.abilityBonus?.int).toBe(eff?.abilityBonus?.cha);
 expect(effectiveAbilityScoreFast(t,"wis")).toBeGreaterThanOrEqual(1);
 expect(t.abilityDamage).toBeUndefined();
 const retry=applyAction(settled,{type:"resolve-roll",actorId:"caster",rollRequestId:sr.id},{nowMs:3000});
 expect(retry.rngState).toBe(settled.rngState);
 expect(target(retry).activeEffects).toEqual(t.activeEffects);
 const vitals=extractHeroVitals(t,"2026-12-28T00:00:00Z");
 const detached=vitals.activeEffects?.find(e=>e.effectSpecId==="spell:touch-of-idiocy");
 expect(detached?.conditionClock?.mode).toBe("game-time");
 const expired=advanceHeroVitalsGameTime(vitals,5400,"2026-12-28T01:30:00Z");
 expect(expired.activeEffects?.some(e=>e.effectSpecId==="spell:touch-of-idiocy")).toBe(false);
 expect(getHonestCatalogSupportForSpell("touch-of-idiocy")).toBe("reference");
 const arena=fixture(false,false);expect(getLegalActions(arena.state,"caster").some(a=>a.spellId==="touch-of-idiocy")).toBe(false);
 expect(()=>applyAction(arena.state,arena.action,{nowMs:1000})).toThrow();
});
test("Estender e expiração por iniciativa; NPC owner não pode ser alvo, AMF/piso e progressão",()=>{
 const f=fixture(true,true,0);const settled=applyAction(f.state,f.action,{nowMs:1000});
 const t=target(settled),eff=t.activeEffects?.find(e=>e.effectSpecId==="spell:touch-of-idiocy");
 expect(eff?.durationSeconds).toBe(10800);
 const strong={...eff!,id:"strong",abilityBonus:{int:-6,wis:-6,cha:-6}};
 t.activeEffects=[eff!,strong];
 expect(effectiveAbilityScoreFast(t,"int")).toBe(10);expect(effectiveAbilityScoreFast(t,"wis")).toBe(1);
 t.abilityDamage={wis:3};expect(effectiveAbilityScoreFast(t,"wis")).toBe(0);
 t.spellAbility="int";expect(idiocyCastAbilityAllowed(t,undefined,1)).toBe(false);
 t.activeEffects.push({id:"amf",effectSpecId:"spell:antimagic-field",appliedRound:1,conditions:[],antimagicFieldRadiusFeet:10});
 syncIdiocySuppression(settled);expect(effectiveAbilityScoreFast(t,"int")).toBe(16);
 t.activeEffects=t.activeEffects.filter(e=>e.id!=="amf");syncIdiocySuppression(settled);
 expect(effectiveAbilityScoreFast(t,"int")).toBe(10);
 t.activeEffects=[{...strong,durationSeconds:6,durationRounds:1,remainingSeconds:6,remainingRounds:1},eff!];
 settled.round+=1;settled.turnIndex=settled.initiative.findIndex(i=>i.id==="caster");
 advanceConditionClocks(settled);expect(t.activeEffects.some(e=>e.id==="strong")).toBe(false);
 const pc=fixture();target(pc.state).ownerId="player";expect(getLegalActions(pc.state,"caster").some(a=>a.spellId==="touch-of-idiocy")).toBe(false);
});

test("Mesa NPC wizard after idiocy: high circle blocked in legal actions and forged payload, ordinary slot untouched",()=>{
 const mage=combatantFromBuild({...generateCharacter({classId:"wizard",level:9,seed:702}),id:"victim-mage",baseScores:{str:10,dex:10,con:14,int:16,wis:10,cha:10},grimoire:{preparedSpells:{"wizard:1":["mage-armor"],"wizard:3":["haste"]},revision:1}},{x:3,y:2});
 mage.team="monsters";mage.kind="monster";mage.ownerId=undefined;
 const caster=fixture().state.combatants.find(c=>c.id==="caster")!;
 const state=startCombat({seed:702,party:[caster],monsters:[mage],map:{width:12,height:10,walls:[]},rulesVersion:"checks-v3",endPolicy:"manual-gm"});
 state.interactiveRolls=createInteractiveRollsState({enabled:true,defaultTimeoutMs:10_000,nowMs:1000},"combat");
 const actor=state.combatants.find(c=>c.id===mage.id)!;
 actor.activeEffects=[{id:"idiocy:active",effectSpecId:"spell:touch-of-idiocy",sourceActorId:"caster",appliedRound:1,conditions:[],durationKind:"minutes",durationSeconds:5400,remainingSeconds:5400,durationRounds:900,remainingRounds:900,spellLevel:2,abilityBonus:{int:-6,wis:-6,cha:-6},conditionClock:{version:"condition-clock-v1",mode:"encounter-round",casterActorId:"caster",castActionId:"cast",lastBoundaryRound:1}}];
 state.turnIndex=state.initiative.findIndex(i=>i.id===actor.id);
 expect(effectiveAbilityScoreFast(actor,"int")).toBe(12);
 const legal=getLegalActions(state,actor.id);
 expect(legal.some(a=>a.spellId==="haste"&&a.type==="cast")).toBe(false);
 expect(legal.some(a=>a.spellId==="mage-armor"&&a.type==="cast")).toBe(true);
 const entry=actor.preparedEntries!.find(e=>e.spellId==="haste")!;
 const before=structuredClone(state);
 expect(()=>applyAction(state,{type:"cast",actorId:actor.id,spellId:"haste",targetId:actor.id,preparedEntryId:entry.entryId},{nowMs:1000})).toThrow();
 expect(state).toEqual(before);expect(entry.spent).toBe(false);
});

test("Concentração defensiva P3 antes de gastar; sucesso prossegue ao toque/RM sem dupla ação",()=>{
 const f=fixture();
 const caster=f.state.combatants.find(c=>c.id==="caster")!;
 caster.concentration=16; // legitimate fixture bonus: 12 ranks + Con/talent
 const enemy=target(f.state);
 enemy.attacks=[{id:"bite",name:"Bite",kind:"melee",damage:"1d6",damageType:"piercing",critRange:20,critMultiplier:2,rangeIncrement:0,reachFeet:5,attackBonus:0,damageBonus:0}];
 for(let seed=1;seed<10000;seed++){const r=restoreRng(seed);if(rollD20(r)>=2&&rollD20(r)>=15){f.state.rngState=seed;break;}}
 const action={...f.action,defensive:true as const};
 expect(getLegalActions(f.state,"caster")).toContainEqual(action);
 const pending=applyAction(f.state,action,{nowMs:1000});
 const check=pending.interactiveRolls?.pending.find(r=>r.kind==="concentration");
 if(!check)throw Error("missing concentration");
 expect(check.result).toBeUndefined();
 expect(pending.combatants.find(c=>c.id==="caster")?.preparedEntries?.find(e=>e.entryId===f.entry.entryId)?.spent).toBe(false);
 const after=applyAction(pending,{type:"resolve-roll",actorId:"caster",rollRequestId:check.id},{nowMs:2000});
 expect(after.combatants.find(c=>c.id==="caster")?.preparedEntries?.filter(e=>e.spellId==="touch-of-idiocy"&&e.spent).map(e=>e.entryId)).toEqual([f.entry.entryId]);
 const sr=after.interactiveRolls?.pending.find(r=>r.continuation.kind==="p7-touch-idiocy");
 if(!sr)throw Error(JSON.stringify(after.log.slice(-6)));
 const done=applyAction(after,{type:"resolve-roll",actorId:"caster",rollRequestId:sr.id},{nowMs:3000});
 expect(target(done).activeEffects?.some(e=>e.effectSpecId==="spell:touch-of-idiocy")).toBe(true);
 expect(target(done).hp).toBe(100);
});

test("Toque permanece preciso e NPC-only: invisibilidade e ocorrência ausente não gastam nem criam pedido",()=>{
 const {state,entry,action}=fixture();
 target(state).activeEffects=[{id:"qa-invis",effectSpecId:"spell:invisibility",appliedRound:1,conditions:[],remainingRounds:30}];
 const before=structuredClone(state);
 expect(getLegalActions(state,"caster").some(a=>a.spellId==="touch-of-idiocy")).toBe(false);
 expect(()=>applyAction(state,action,{nowMs:1000})).toThrow();
 expect(state).toEqual(before);
 expect(entry.spent).toBe(false);
 const other=fixture();
 expect(()=>applyAction(other.state,{...other.action,preparedEntryId:undefined},{nowMs:1000})).toThrow();
 expect(other.entry.spent).toBe(false);
});
