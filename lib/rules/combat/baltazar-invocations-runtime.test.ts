import { describe, expect, test } from "vitest";
import { buildBaltazarCandidateExecutableBlueprint } from "@/lib/game/baltazar-legacy";
import { compileAndValidateCharacterBlueprint } from "@/lib/server/gm-copilot/character-build";
import { combatantFromBuild } from "@/lib/game/build-character";
import { generateCharacter } from "@/lib/game/generate-character";
import { startArenaCombat } from "@/lib/game/arena-session";
import { startPvpCombatWithCompanions } from "@/lib/game/pvp";
import { createInitialCampaignSave, startChapterCombat, parseCampaignSave } from "@/lib/campaign/storage";
import { buildPublishedRevision, startEncounterFromRevision, initialHeroVitals, extractHeroVitals, applyHeroVitalsToCombatant, advanceHeroVitalsGameTime } from "@/lib/game/gm-campaign/engine";
import { DEFAULT_GM_CAMPAIGN_SETTINGS, type GmEncounterDraft } from "@/lib/game/gm-campaign/types";
import { projectCombatForPlayer } from "@/lib/game/gm-campaign/projection";
import { arenaPayload } from "@/lib/server/arena-payload";
import type { ArenaRecord } from "@/lib/server/models";
import { makeCombatant } from "./factory";
import { startCombat, getLegalActions, applyAction } from "./engine";
import { projectInteractiveRollsForViewer } from "../interactive-rolls/projection";
import { createInteractiveRollsState } from "../interactive-rolls/core";
import { effectiveAbilityBreakdown } from "../ability-breakdown";
import { addCondition } from "../conditions";
import { evaluateMonsterActions } from "@/lib/ai/tactics";
import { resolveVisionProfile } from "../vision";
import { computeHiddenEnemyIdsForTeam } from "../combat-vision";
import { hasActiveSeeInvisibility } from "../spells/p2-rules";
import { getBestFlightCapability } from "../flight";
import type { CombatState } from "../types";
import { hellfireWarlockUnlockedFeatures } from "../warlock";
import { extractCanonicalStoryHeroVitals, applyStoryHeroVitalsToCombatant, advanceJourneyGameTime } from "@/lib/campaign/journey-resources";

const invocations = ["eldritch-glaive","eldritch-spear","see-the-unseen","brimstone-blast","hellrime-blast","fell-flight","vitriolic-blast"];
const now = "2026-12-29T12:00:00.000Z";
function build(bindNaberius=false) {
  const result = compileAndValidateCharacterBlueprint(
    buildBaltazarCandidateExecutableBlueprint({ bindNaberius, ectoplasmicSkinAsfAppliesToWarlock:true }),
    {seed:2701,allowLegacyImport:true,legacyImportActor:{userId:"synthetic-gm",campaignId:"synthetic-camp"}}
  );
  expect(result.valid).toBe(true);
  return {...result.build!, id:"synthetic-warlock", ownerId:"synthetic-owner", name:"Bruxo sintético"};
}
function fixture(asf=0, bindNaberius=false) {
  const b=build(bindNaberius);
  const actor=combatantFromBuild(b,{x:2,y:2});
  actor.warlockInvocationAsfPercent=asf;
  const enemy=makeCombatant({id:"synthetic-enemy",name:"Alvo sintético",team:"monsters",kind:"monster",position:{x:4,y:2},
    hp:100,bab:3,abilities:{str:10,dex:10,con:10,int:10,wis:10,cha:10},attacks:[]});
  const combat=startCombat({party:[actor],monsters:[enemy],map:{width:12,height:10,walls:[]},seed:7});
  setTurn(combat,actor.id);
  return {b,combat,actorId:actor.id,enemyId:enemy.id};
}
function setTurn(c:CombatState,id:string) {
 c.turnIndex=c.initiative.findIndex(i=>i.id===id);
}
function unit(c:CombatState,id:string){return c.combatants.find(a=>a.id===id)!;}
function castUtility(c:CombatState,id:string,spell:string){
 const a=getLegalActions(c,id).find(a=>a.type==="warlock-invocation"&&a.abilityId===spell&&!a.defensive);
 expect(a).toBeTruthy();
 return applyAction(c,a!);
}
describe("Baltazar 29/12: known invocations across public paths and utility runtime",()=>{
 test("all seven are preserved by Arena PvE, PvP projection, Story and Mesa owned combatants",()=>{
  const b=build();
  const arena=startArenaCombat({builds:[b],stage:1,seed:7,autoMonsters:false}).combat;
  expect(unit(arena,b.id).warlockInvocations).toEqual(invocations);
  const ally={...generateCharacter({classId:"fighter",level:13,seed:99}),id:"synthetic-other",ownerId:"other-owner"};
  const pvp=startPvpCombatWithCompanions([b,ally],{[b.ownerId]:"azul",[ally.ownerId]:"vermelho"},7).combat;
  const projected=arenaPayload({id:"synthetic",mode:"pvp",combat:pvp,builds:[b,ally],log:[],version:1,trades:[],updatedAt:new Date(now)} as unknown as ArenaRecord,b.ownerId);
  expect(unit(projected.combat,b.id).warlockInvocations).toEqual(invocations);
  const story=startChapterCombat(createInitialCampaignSave([b],now));
  expect(unit(story.activeCombat!,b.id).warlockInvocations).toEqual(invocations);
  const draft:GmEncounterDraft={schemaVersion:1,title:"Teste",objective:"",publicDescription:"",mapPresetId:"blank:grid",
    aiDifficulty:"adventurer",partySpawns:[{x:2,y:2}],units:[{unitId:"foe",label:"Alvo",source:{kind:"srd",templateId:"wolf"},
    team:"monsters",position:{x:4,y:2},control:"auto"}]};
  const rev=buildPublishedRevision({encounterId:"synthetic-enc",revisionNumber:1,draft,creatures:{},publishedAt:now});
  const mesa=startEncounterFromRevision({revisionId:"synthetic-rev",revision:rev,heroes:[{
    heroId:"hero-synthetic",userId:b.ownerId,alias:b.name,build:b,vitals:initialHeroVitals(b,now)
  }],seed:7,settings:DEFAULT_GM_CAMPAIGN_SETTINGS});
  const own=projectCombatForPlayer(mesa.combat,DEFAULT_GM_CAMPAIGN_SETTINGS,new Set(),["hero-synthetic"],b.ownerId);
  expect(unit(own.combat,"hero-synthetic").warlockInvocations).toEqual(invocations);
  expect(unit(own.combat,"hero-synthetic").boundVestiges??[]).toEqual([]);
 });

 test("Glaive/essences are legitimate actions in reach, not a spell slot, and move gates Glaive",()=>{
  const {combat,actorId,enemyId}=fixture();
  const action=getLegalActions(combat,actorId);
  expect(action.some(a=>a.type==="eldritch-glaive"&&a.targetId===enemyId&&a.hellfire&&a.essenceId==="vitriolic-blast")).toBe(true);
  unit(combat,enemyId).position={x:8,y:2};
  expect(getLegalActions(combat,actorId).some(a=>a.type==="eldritch-glaive")).toBe(false);
  expect(getLegalActions(combat,actorId).some(a=>a.type==="eldritch-blast"&&a.shapeId==="eldritch-spear")).toBe(true);
  unit(combat,enemyId).position={x:4,y:2};
  unit(combat,actorId).usedMove=true;
  expect(getLegalActions(combat,actorId).some(a=>a.type==="eldritch-glaive")).toBe(false);
 });

 test("All three known essences execute with the long-range spear, real damage and correct continuing effects",()=>{
  const cases=[
    {id:"brimstone-blast",spec:"invocation:brimstone-burn",extra:{dotDamageDice:"2d6",dotDamageType:"fire",remainingRounds:2}},
    {id:"hellrime-blast",spec:"invocation:hellrime-dex-penalty",extra:{abilityBonus:{dex:-4},remainingRounds:100}},
    {id:"vitriolic-blast",spec:"invocation:vitriolic-acid",extra:{dotDamageDice:"2d6",dotDamageType:"acid",remainingRounds:2}},
  ] as const;
  for(const item of cases){
    const {combat,actorId,enemyId}=fixture();
    combat.map.width=70;
    const foe=unit(combat,enemyId);foe.position={x:40,y:2};foe.hp=foe.maxHp=1000;
    expect(getLegalActions(combat,actorId).some(a=>a.type==="eldritch-blast"&&a.targetId===enemyId&&!a.shapeId)).toBe(false);
    const action=getLegalActions(combat,actorId).find(a=>a.type==="eldritch-blast"&&a.targetId===enemyId&&a.shapeId==="eldritch-spear"&&a.essenceId===item.id&&!a.hellfire&&!a.defensive)!;
    expect(action).toBeDefined();
    let result:CombatState|undefined;
    for(let i=1;i<300;i++){
      combat.rngState=i*9973;
      const attempt=applyAction(combat,action);
      if(unit(attempt,enemyId).activeEffects?.some(e=>e.effectSpecId===item.spec)){result=attempt;break;}
    }
    expect(result).toBeDefined();
    const victim=unit(result!,enemyId);
    expect(victim.hp).toBeLessThan(1000);
    expect(victim.activeEffects?.find(e=>e.effectSpecId===item.spec)).toMatchObject(item.extra);
    expect(unit(result!,actorId).usedStandard).toBe(true);
    expect(unit(result!,actorId).abilityDamage?.con??0).toBe(0);
  }
 });

 test("See the Unseen is one self-only dispensable 24h effect, no slot or CON, detection is real",()=>{
  const {combat,actorId,enemyId}=fixture();
  const before=unit(combat,actorId);
  const result=castUtility(combat,actorId,"see-the-unseen");
  const a=unit(result,actorId);
  const e=a.activeEffects!.find(e=>e.effectSpecId==="invocation:see-the-unseen")!;
  expect(e).toMatchObject({remainingSeconds:86400,remainingRounds:14400,dispellable:true,casterLevel:12});
  expect(a.usedStandard).toBe(true);
  expect(a.spellSlots).toEqual(before.spellSlots);
  expect(a.abilityDamage).toEqual(before.abilityDamage);
  expect(getLegalActions(result,actorId).some(a=>a.type==="warlock-invocation")).toBe(false);
  expect(resolveVisionProfile({raceId:"human",activeEffects:a.activeEffects})).toMatchObject({darkvisionFeet:60,seeInvisibility:true});
  expect(hasActiveSeeInvisibility(result,a,unit(result,enemyId))).toBe(true);
  expect(()=>applyAction(combat,{type:"warlock-invocation",actorId,targetId:enemyId,abilityId:"see-the-unseen"})).toThrow(/ilegal/i);
  expect(()=>applyAction(combat,{type:"warlock-invocation",actorId,targetId:actorId,abilityId:"devils-sight"})).toThrow(/ilegal/i);
 });

 test("See the Unseen reveals a genuinely invisible enemy in open sight without exposing it before activation",()=>{
  const {combat,actorId,enemyId}=fixture();
  const actor=unit(combat,actorId);
  unit(combat,enemyId).activeEffects=[{id:"synthetic-invisible",effectSpecId:"spell:invisibility",appliedRound:1,remainingRounds:30,conditions:[]}];
  expect(computeHiddenEnemyIdsForTeam(combat,actor.team).has(enemyId)).toBe(true);
  expect(getLegalActions(combat,actorId).some(a=>a.type==="eldritch-glaive"&&a.targetId===enemyId)).toBe(false);
  const revealed=castUtility(combat,actorId,"see-the-unseen");
  expect(computeHiddenEnemyIdsForTeam(revealed,actor.team).has(enemyId)).toBe(false);
 });

 test("Fell Flight enables canonical good movement, AMF suppresses without deleting, persists and expires",()=>{
  const {b,combat,actorId}=fixture();
  const result=castUtility(combat,actorId,"fell-flight");
  const a=unit(result,actorId);
  const eff=a.activeEffects!.find(e=>e.effectSpecId==="invocation:fell-flight")!;
  expect(eff.grantsFlight).toMatchObject({sourceKind:"ability",sourceId:"invocation:fell-flight",maneuverability:"good",suppressedByAntimagic:true});
  expect(getBestFlightCapability(a)).toMatchObject({effectiveSpeedFeet:a.speed,maneuverability:"good",gentleDescentOnEnd:false});
  expect(getBestFlightCapability(a,{inAntimagic:true})).toBeNull();
  const vitals=extractHeroVitals(a,now);
  const rebuilt=combatantFromBuild(b,{x:2,y:2});
  applyHeroVitalsToCombatant(rebuilt,vitals);
  expect(getBestFlightCapability(rebuilt)?.effectiveSpeedFeet).toBe(rebuilt.speed);
  const expired={...rebuilt,activeEffects:[{...eff,remainingRounds:0,remainingSeconds:0}]};
  expect(getBestFlightCapability(expired)).toBeNull();
  expect(vitals.activeEffects?.some(e=>e.effectSpecId==="invocation:fell-flight")).toBe(true);
  expect(advanceHeroVitalsGameTime(vitals,86400,now).activeEffects?.some(e=>e.effectSpecId==="invocation:fell-flight")??false).toBe(false);
 });

 test("Utility provokes a manual AoO before resolution, and declining resumes the exact invocation",()=>{
  const {combat,actorId,enemyId}=fixture();
  const foe=unit(combat,enemyId);
  foe.position={x:3,y:2};
  foe.attacks=[{id:"bite",name:"Mordida",kind:"melee",damage:"1d6",damageType:"piercing",critRange:20,critMultiplier:2,rangeIncrement:0,reachFeet:5,attackBonus:2,damageBonus:2}];
  foe.aooRemaining=1;
  foe.flatFooted=false;
  foe.conditions=foe.conditions.filter(c=>c!=="flat-footed");
  const normal=getLegalActions(combat,actorId).find(a=>a.type==="warlock-invocation"&&a.abilityId==="see-the-unseen"&&!a.defensive)!;
  expect(getLegalActions(combat,actorId).some(a=>a.type==="warlock-invocation"&&a.abilityId==="see-the-unseen"&&a.defensive)).toBe(true);
  const paused=applyAction(combat,normal,{aooMode:"prompt",shouldPromptAoo:()=>true});
  expect(paused.pendingAoo?.reactorId).toBe(enemyId);
  expect(unit(paused,actorId).activeEffects?.some(e=>e.effectSpecId==="invocation:see-the-unseen")).toBeFalsy();
  const resumed=applyAction(paused,{type:"decline-aoo",actorId:enemyId});
  expect(resumed.pendingAoo).toBeFalsy();
  expect(unit(resumed,actorId).usedStandard).toBe(true);
  expect(unit(resumed,actorId).activeEffects?.filter(e=>e.effectSpecId==="invocation:see-the-unseen")).toHaveLength(1);
 });

 test("Hidden attacker pending Hellfire Shield projects a cost-free decline to the owner only; no hidden identity",()=>{
  const {b,combat,actorId,enemyId}=fixture();
  unit(combat,enemyId).name="Hidden QA unique";
  unit(combat,enemyId).activeEffects=[{id:"qa-hidden",effectSpecId:"spell:invisibility",appliedRound:1,remainingRounds:5,conditions:[]}];
  combat.pendingHellfireShield={defenderId:actorId,attackerId:enemyId,triggerReason:"Hidden QA unique",saveDc:20,damageDice:"12d6",conCost:1};
  const player=projectCombatForPlayer(combat,DEFAULT_GM_CAMPAIGN_SETTINGS,new Set([enemyId]),[actorId],b.ownerId).combat;
  expect(player.pendingHellfireShield).toMatchObject({defenderId:actorId,attackerId:"",attackerUnperceived:true});
  expect(JSON.stringify(player.pendingHellfireShield)).not.toContain("Hidden QA unique");
  expect(getLegalActions(player,actorId)).toEqual([{type:"decline-hellfire-shield",actorId}]);
  const observer=projectCombatForPlayer(combat,DEFAULT_GM_CAMPAIGN_SETTINGS,new Set([enemyId]),[],"spectator").combat;
  expect(observer.pendingHellfireShield).toBeUndefined();
  const arena=arenaPayload({id:"synthetic",mode:"pvp",combat,builds:[b],log:[],version:1,trades:[],updatedAt:new Date(now)} as unknown as ArenaRecord,b.ownerId).combat;
  expect(arena.pendingHellfireShield).toMatchObject({defenderId:actorId,attackerId:"",attackerUnperceived:true});
  const declined=applyAction(combat,{type:"decline-hellfire-shield",actorId});
  expect(declined.pendingHellfireShield).toBeFalsy();
  expect(unit(declined,actorId).abilityDamage).toEqual(unit(combat,actorId).abilityDamage);
 });

 test("Infusion remains manual until charged-item metamagic exists: forged action cannot burn daily use",()=>{
  const {combat,actorId}=fixture();
  const before=unit(combat,actorId);
  expect(before.hellfireInfusionRemaining).toBeGreaterThan(0);
  expect(getLegalActions(combat,actorId).some(a=>a.type==="hellfire-infusion")).toBe(false);
  expect(()=>applyAction(combat,{type:"hellfire-infusion",actorId,infusionMetamagic:"empower"})).toThrow(/ilegal/i);
  expect(unit(combat,actorId).hellfireInfusionRemaining).toEqual(before.hellfireInfusionRemaining);
  expect(hellfireWarlockUnlockedFeatures(3,before.abilities.cha,13).find(f=>f.id==="hellfire-infusion")?.status).toBe("manual");
 });

 test("All selected effects and the one daily resilience use survive Story canonical save/reload and game clock",()=>{
  const {b,combat,actorId}=fixture();
  const a=unit(combat,actorId);
  a.hp-=10;
  let c=applyAction(combat,{type:"fiendish-resilience",actorId});
  expect(unit(c,actorId).fiendishResilienceRemaining).toBe(0);
  expect(unit(c,actorId).activeEffects?.find(e=>e.effectSpecId==="ability:fiendish-resilience")).toMatchObject({remainingRounds:20,remainingSeconds:120,fastHealing:1,dispellable:false});
  c=castUtility(c,actorId,"see-the-unseen");
  c=applyAction(c,{type:"end-turn",actorId});
  c=applyAction(c,{type:"end-turn",actorId:c.initiative[c.turnIndex]!.id});
  expect(unit(c,actorId).hp).toBe(a.hp+1);
  c=castUtility(c,actorId,"fell-flight");
  const final=unit(c,actorId);
  const save=createInitialCampaignSave([b],now);
  save.partyVitals={[b.id]:extractCanonicalStoryHeroVitals(final,b,now)};
  const parsed=parseCampaignSave(JSON.stringify(save)).save!;
  expect(parsed.partyVitals?.[b.id]?.dailyClassResources?.fiendishResilienceRemaining).toBe(0);
  const elapsed=advanceJourneyGameTime(parsed,120,now);
  const fresh=combatantFromBuild(b,{x:2,y:2});
  applyStoryHeroVitalsToCombatant(fresh,elapsed.partyVitals![b.id]!,{journeyResourcesVersion:elapsed.journeyResourcesVersion});
  expect(fresh.fiendishResilienceRemaining).toBe(0);
  expect(fresh.activeEffects?.some(e=>e.effectSpecId==="ability:fiendish-resilience")).toBe(false);
  expect(fresh.activeEffects?.find(e=>e.effectSpecId==="invocation:see-the-unseen")?.remainingSeconds).toBeGreaterThan(85000);
  expect(getBestFlightCapability(fresh)?.maneuverability).toBe("good");
 });

 test("A legitimately active synthetic Naberius restores 1 CON per personal turn; unbound candidate never heals automatically",()=>{
  for(const bound of [false,true]){
    const {combat,actorId,enemyId}=fixture(0,bound);
    unit(combat,enemyId).hp=unit(combat,enemyId).maxHp=1000;
    const unitBefore=unit(combat,actorId);
    expect(unitBefore.boundVestiges?.some(v=>v.vestigeId==="naberius")??false).toBe(bound);
    const action=getLegalActions(combat,actorId).find(a=>a.type==="eldritch-glaive"&&a.targetId===enemyId&&a.hellfire&&a.essenceId==="vitriolic-blast"&&!a.defensive)!;
    let c=applyAction(combat,action);
    expect(unit(c,actorId).abilityDamage?.con).toBe(1);
    c=applyAction(c,{type:"end-turn",actorId});
    c=applyAction(c,{type:"end-turn",actorId:c.initiative[c.turnIndex]!.id});
    expect(unit(c,actorId).abilityDamage?.con??0).toBe(bound?0:1);
  }
 });

 test("ASF can lose invocation, spends standard but no effect; AMF blocks offer",()=>{
  const {combat,actorId}=fixture(100);
  const failed=castUtility(combat,actorId,"see-the-unseen");
  const a=unit(failed,actorId);
  expect(a.usedStandard).toBe(true);
  expect(a.activeEffects?.some(e=>e.effectSpecId==="invocation:see-the-unseen")).toBeFalsy();
  expect(failed.log.some(e=>e.tag==="asf")).toBe(true);
  const before=unit(combat,actorId);
  before.activeEffects=[{id:"amf",effectSpecId:"spell:antimagic-field",appliedRound:1,conditions:[],remainingRounds:3,antimagicFieldRadiusFeet:10}];
  expect(getLegalActions(combat,actorId).some(a=>a.type==="warlock-invocation")).toBe(false);
 });
});

describe("Baltazar P3: manual essence resistance and Glaive continuation", () => {
  const setup = (id: "brimstone-blast" | "hellrime-blast", glaive = false, hellfire = false) => {
    const {combat, actorId, enemyId} = fixture();
    const foe = unit(combat, enemyId);
    foe.kind = "pc";
    foe.ownerId = "synthetic-opponent";
    foe.hp = foe.maxHp = 1000;
    foe.saves = {fort: -20, ref: -20, will: -20};
    combat.interactiveRolls = createInteractiveRollsState({enabled: true}, "combat");
    const action = getLegalActions(combat, actorId).find(a =>
      a.type === (glaive ? "eldritch-glaive" : "eldritch-blast") &&
      a.targetId === enemyId && a.essenceId === id && Boolean(a.hellfire) === hellfire && !a.defensive
    )!;
    expect(action).toBeTruthy();
    for (let i=1; i<300; i++) {
      combat.rngState = i*9973;
      const result = applyAction(combat, action);
      if (result.interactiveRolls?.pending.some(r => r.continuation.kind === "warlock-essence-save")) return {result,actorId,enemyId};
    }
    throw Error("No essence hit");
  };
  test.each([
    ["brimstone-blast", "ref", "invocation:brimstone-burn"],
    ["hellrime-blast", "fort", "invocation:hellrime-dex-penalty"],
  ] as const)("manual %s save is owner-bound, blocks progression and no damage reroll on retry", (id, saveType, spec) => {
    const {result, actorId, enemyId} = setup(id);
    const req = result.interactiveRolls!.pending.find(r=>r.continuation.kind === "warlock-essence-save")!;
    expect(req).toMatchObject({actorId: enemyId, authorizedController:"player", authorizedOwnerUserId:"synthetic-opponent",saveType,blocksTurnProgression:true});
    const other = projectInteractiveRollsForViewer(result.interactiveRolls,{viewerRole:"player",viewerUserId:"spectator"});
    expect(other?.pending[0]?.continuation).toEqual({kind:"warlock-essence-save"});
    const owner = projectInteractiveRollsForViewer(result.interactiveRolls,{viewerRole:"player",viewerUserId:"synthetic-opponent",hiddenCombatantIds:new Set([actorId])});
    expect(owner?.pending[0]).toMatchObject({actorId:enemyId,sourceActorName:"Origem oculta"});
    expect(owner?.pending[0]?.sourceActorId).toBeUndefined();
    expect(owner?.pending[0]?.continuation).toEqual({kind:"warlock-essence-save"});
    expect(unit(result, enemyId).hp).toBeLessThan(1000);
    expect(unit(result, enemyId).activeEffects?.some(e=>e.effectSpecId===spec)??false).toBe(false);
    expect(unit(result,actorId).usedStandard).toBe(true);
    expect(()=>applyAction(result,{type:"end-turn",actorId})).toThrow(/rolagem pendente/i);
    expect(()=>applyAction(result,{type:"resolve-roll",actorId, rollRequestId:req.id})).toThrow();
    const saved = JSON.parse(JSON.stringify(result)) as CombatState;
    const clicked = {type:"resolve-roll",actorId:enemyId,rollRequestId:req.id} as const;
    const resolved = applyAction(saved, clicked, {nowMs:req.availableAtMs,rollResolvedByUserId:"synthetic-opponent"});
    expect(resolved.interactiveRolls!.recentResolved.some(r=>r.id===req.id)).toBe(true);
    expect(unit(resolved,enemyId).hp).toBe(unit(saved,enemyId).hp);
    const log = resolved.log.find(e=>e.rollRequestId === req.id)!;
    expect(log).toMatchObject({type:"save",resolutionSource:"manual",saveType});
    expect(unit(resolved,enemyId).activeEffects?.some(e=>e.effectSpecId===spec)??false).toBe(log.natural!==20);
    const retry = applyAction(resolved, clicked, {nowMs:req.availableAtMs});
    expect(unit(retry,enemyId).activeEffects).toEqual(unit(resolved,enemyId).activeEffects);
    expect(retry.rngState).toBe(resolved.rngState);
  });
  test("full-round hellfire Glaive pauses before next iteration, continues once after manual and timeout", () => {
    const {result, actorId, enemyId} = setup("hellrime-blast",true,true);
    const r = result.interactiveRolls!.pending.find(x=>x.continuation.kind==="warlock-essence-save")!;
    expect(r.continuation.kind).toBe("warlock-essence-save");
    if(r.continuation.kind !== "warlock-essence-save") throw Error("unexpected");
    expect(r.continuation.glaive?.penalties).toHaveLength(1);
    expect(result.log.filter(e=>e.tag==="hellfire-glaive"&&e.attackKind==="touch")).toHaveLength(1);
    expect(unit(result,actorId).abilityDamage?.con).toBe(1);
    expect(unit(result,actorId).usedFullRound).toBe(true);
    let resolved = applyAction(result,{type:"resolve-roll",actorId:enemyId,rollRequestId:r.id},{nowMs:r.availableAtMs});
    expect(resolved.log.filter(e=>e.tag==="hellfire-glaive"&&e.attackKind==="touch")).toHaveLength(2);
    expect(unit(resolved,actorId).abilityDamage?.con).toBe(1);
    const second = resolved.interactiveRolls!.pending.find(x=>x.continuation.kind==="warlock-essence-save");
    if (second) resolved = applyAction(resolved,{type:"resolve-roll",actorId:enemyId,rollRequestId:second.id},{nowMs:second.deadlineAtMs!});
    expect(resolved.interactiveRolls!.pending.filter(x=>x.continuation.kind==="warlock-essence-save")).toHaveLength(0);
    expect(resolved.log.filter(e=>e.tag==="hellfire-glaive"&&e.attackKind==="touch")).toHaveLength(2);
    expect(unit(resolved,actorId).abilityDamage?.con).toBe(1);
  });
});

describe("Brimstone distinct source effects and self-extinguish", () => {
  test("two sources burn one 2d6 packet; full-round extinguish removes all fire but not Vitriolic",() => {
    const {combat, actorId, enemyId} = fixture();
    const foe = unit(combat,enemyId);
    foe.hp=foe.maxHp=1000;
    foe.kind="pc";
    const flame = {id:"one-flame",effectSpecId:"invocation:brimstone-burn",appliedRound:combat.round,
      remainingRounds:2,durationRounds:2,conditions:[],dotDamageDice:"2d6",dotDamageType:"fire" as const,label:"Chamas de Enxofre",sourceActorId:actorId};
    foe.activeEffects=[flame,{...flame,id:"other-flame",sourceActorId:"other",remainingRounds:3},
      {...flame,id:"acid",effectSpecId:"invocation:vitriolic-acid",dotDamageType:"acid",label:"Ácido Vitriólico"}];
    const after = applyAction(combat,{type:"end-turn",actorId});
    expect(after.initiative[after.turnIndex]?.id).toBe(enemyId);
    const entries = after.log.filter(e=>e.type==="damage"&&e.targetId===enemyId&&e.message.includes("chamas de enxofre"));
    expect(entries).toHaveLength(1);
    expect(entries[0]!.dice).toHaveLength(2);
    const extinguish = getLegalActions(after,enemyId).find(a=>a.type==="extinguish-brimstone")!;
    expect(extinguish).toEqual({type:"extinguish-brimstone",actorId:enemyId});
    const armor = unit(after,enemyId);
    const forged = structuredClone(after); unit(forged,enemyId).usedMove=true;
    expect(getLegalActions(forged,enemyId).some(a=>a.type==="extinguish-brimstone")).toBe(false);
    expect(()=>applyAction(forged,extinguish)).toThrow();
    const quenched = applyAction(after,extinguish);
    expect(unit(quenched,enemyId).activeEffects?.map(e=>e.effectSpecId)).toContain("invocation:vitriolic-acid");
    expect(unit(quenched,enemyId).activeEffects?.some(e=>e.effectSpecId===flame.effectSpecId)).toBe(false);
    expect(unit(quenched,enemyId)).toMatchObject({usedFullRound:true,usedStandard:true,usedMove:true,hp:armor.hp});
    expect(getLegalActions(quenched,enemyId).some(a=>a.type==="extinguish-brimstone")).toBe(false);
  });
});

describe("Glaive of Opportunity P3 on interruptible movement", () => {
  test.each(["prompt","auto"] as const)("movement remains at origin until owner resolves, then continues once (%s)", mode=>{
    const {combat,actorId,enemyId}=fixture();
    const foe=unit(combat,enemyId);
    foe.kind="pc"; foe.ownerId="synthetic-opponent";
    foe.hp=foe.maxHp=1000;
    foe.saves={ref:-20,fort:-20,will:-20};
    const warlock=unit(combat,actorId);
    warlock.eldritchGlaiveActive={reachFeet:10,essenceId:"brimstone-blast",hellfireOnAoo:false};
    warlock.flatFooted=false; warlock.aooRemaining=1;
    combat.interactiveRolls=createInteractiveRollsState({enabled:true},"combat");
    setTurn(combat, enemyId);
    const move=getLegalActions(combat,enemyId).find(a=>a.type==="move"&&a.destination?.x===5&&a.destination.y===2)!;
    expect(move).toBeTruthy();
    let paused:CombatState|undefined;
    for(let i=1;i<300;i++){
      combat.rngState=i*9973;
      let result=applyAction(combat,move,{aooMode:mode,nowMs:2000});
      if(mode==="prompt"){
        expect(result.pendingAoo).toMatchObject({reactorId:actorId,moverId:enemyId});
        result=applyAction(result,{type:"aoo",actorId,targetId:enemyId},{aooMode:"prompt",nowMs:2100});
      }
      if(result.interactiveRolls?.pending.some(r=>r.continuation.kind==="warlock-essence-save")){paused=result;break;}
    }
    expect(paused).toBeDefined();
    const state=paused!;
    expect(unit(state,enemyId).position).toEqual({x:4,y:2});
    expect(unit(state,actorId).aooRemaining).toBe(0);
    expect(state.pendingAoo).toBeUndefined();
    const req=state.interactiveRolls!.pending[0]!;
    expect(req.continuation).toMatchObject({kind:"warlock-essence-save",aooResume:{mode,pending:{moverId:enemyId,reactorId:actorId}}});
    const action={type:"resolve-roll",actorId:enemyId,rollRequestId:req.id} as const;
    const resumed=applyAction(JSON.parse(JSON.stringify(state)),action,{aooMode:mode,nowMs:req.availableAtMs});
    expect(unit(resumed,enemyId).position).toEqual({x:5,y:2});
    expect(unit(resumed,enemyId).hp).toBe(unit(state,enemyId).hp);
    expect(unit(resumed,actorId).aooRemaining).toBe(0);
    expect(resumed.pendingAoo).toBeUndefined();
    expect(resumed.log.filter(e=>e.type==="aoo")).toHaveLength(1);
    const retry=applyAction(resumed,action,{nowMs:req.availableAtMs});
    expect(unit(retry,enemyId).position).toEqual({x:5,y:2});
    expect(unit(retry,enemyId).hp).toBe(unit(resumed,enemyId).hp);
    expect(retry.rngState).toBe(resumed.rngState);
  });
});

describe("Invocation rider stacking matches Complete Arcane",()=>{
  test("Hellrime penalties from different sources never exceed -4, independent receipts expire",()=>{
    const {combat,enemyId,actorId}=fixture();const foe=unit(combat,enemyId);
    foe.abilities.dex=18;
    const penalty={id:"cold-1",effectSpecId:"invocation:hellrime-dex-penalty",sourceActorId:actorId,appliedRound:1,
      remainingRounds:99,conditions:[],abilityBonus:{dex:-4}};
    foe.activeEffects=[penalty,{...penalty,id:"cold-2",sourceActorId:"other",remainingRounds:100}];
    expect(effectiveAbilityBreakdown(foe,"dex").score).toBe(14);
    expect(effectiveAbilityBreakdown(foe,"dex").contributions.find(c=>c.sourceEffectId==="cold-2"))
      .toMatchObject({status:"suppressed",effectiveValue:0});
    foe.activeEffects=[foe.activeEffects[1]!];
    expect(effectiveAbilityBreakdown(foe,"dex").score).toBe(14);
  });
  test("Frightful blast already shaken target receives damage, not a new save or duration",()=>{
    const {combat,actorId,enemyId}=fixture();const foe=unit(combat,enemyId);const actor=unit(combat,actorId);
    actor.warlockInvocations=[...(actor.warlockInvocations??[]),"frightful-blast"];
    foe.kind="pc";foe.ownerId="synthetic-opponent";foe.hp=foe.maxHp=1000;
    addCondition(foe,"shaken");
    combat.interactiveRolls=createInteractiveRollsState({enabled:true},"combat");
    const action=getLegalActions(combat,actorId).find(a=>a.type==="eldritch-blast"&&a.targetId===enemyId&&a.essenceId==="frightful-blast"&&!a.hellfire&&!a.defensive)!;
    let result:CombatState|undefined;
    for(let i=1;i<100;i++){combat.rngState=i*9973;const attempt=applyAction(combat,action);if(unit(attempt,enemyId).hp<1000){result=attempt;break;}}
    expect(result).toBeDefined();
    expect(result?.interactiveRolls?.pending).toHaveLength(0);
    expect(unit(result!,enemyId).activeEffects?.some(e=>e.effectSpecId==="invocation:frightful-shaken")??false).toBe(false);
  });
  test("an intelligent, low-HP enemy facing continuing fire prioritizes extinguishing over idle",()=>{
    const {combat,actorId,enemyId}=fixture();const foe=unit(combat,enemyId);
    setTurn(combat,enemyId);foe.hp=5;foe.abilities.int=16;
    foe.activeEffects=[{id:"flame",effectSpecId:"invocation:brimstone-burn",sourceActorId:actorId,appliedRound:1,
      remainingRounds:3,conditions:[],dotDamageDice:"2d6",dotDamageType:"fire"}];
    const result=evaluateMonsterActions(combat,{difficulty:"heroic"});
    expect(result.chosen.type).toBe("extinguish-brimstone");
  });
});

describe("Glaive opportunity P3 at top-level non-movement action boundaries",()=>{
 function setup(kind:"ranged"|"stand"|"invocation"="ranged"){
  const {combat,actorId,enemyId}=fixture();const reactor=unit(combat,actorId),mover=unit(combat,enemyId);
  mover.kind="pc";mover.ownerId="synthetic-opponent";mover.hp=mover.maxHp=1000;mover.bab=8;mover.speed=30;mover.saves={ref:-20,fort:-20,will:-20};
  reactor.eldritchGlaiveActive={reachFeet:10,essenceId:"hellrime-blast",hellfireOnAoo:false};reactor.flatFooted=false;reactor.aooRemaining=1;
  mover.attacks=[{id:"bow",name:"Arco sintético",kind:"ranged",damage:"1d6",damageType:"piercing",critRange:20,critMultiplier:3,rangeIncrement:100,reachFeet:0,attackBonus:100,damageBonus:0}];
  if(kind==="stand")addCondition(mover,"prone");
  if(kind==="invocation"){
   mover.warlockClassLevel=reactor.warlockClassLevel;mover.effectiveInvokingLevel=reactor.effectiveInvokingLevel;mover.invocationCasterLevel=reactor.invocationCasterLevel;mover.hellfireWarlockLevel=reactor.hellfireWarlockLevel;mover.warlockInvocations=["see-the-unseen","eldritch-glaive"];mover.eldritchBlastDice=reactor.eldritchBlastDice;mover.concentration=100;
  }
  combat.interactiveRolls=createInteractiveRollsState({enabled:true},"combat");setTurn(combat,enemyId);
  return {combat,actorId,enemyId,mover,reactor};
 }
 test.each(["attack","full-attack"] as const)("a ranged %s waits for human essence save and only then attacks once",type=>{
  const {combat,actorId,enemyId}=setup();const act=getLegalActions(combat,enemyId).find(a=>a.type===type&&a.targetId===actorId)!;expect(act).toBeTruthy();
  const paused=applyAction(combat,act,{aooMode:"auto",nowMs:2000});
  const req=paused.interactiveRolls!.pending[0]!;expect(req.continuation).toMatchObject({kind:"warlock-essence-save",aooResume:{pending:{warlockEssencePauseAllowed:true,interrupted:{type}}}});
  expect(req.actorId).toBe(enemyId);
  const projected=projectInteractiveRollsForViewer(paused.interactiveRolls,{viewerRole:"player",viewerUserId:"synthetic-opponent",hiddenCombatantIds:new Set([actorId])});
  expect(projected?.pending[0]?.continuation).toEqual({kind:"warlock-essence-save"});expect(projected?.pending[0]?.sourceActorId).toBeUndefined();
  expect(()=>applyAction(paused,{type:"resolve-roll",actorId,rollRequestId:req.id},{rollResolvedByUserId:"synthetic-owner"})).toThrow();
  expect(paused.log.filter(e=>e.actorId===enemyId&&(e.type==="hit"||e.type==="miss"))).toHaveLength(0);expect(unit(paused,enemyId).usedStandard).toBe(false);expect(unit(paused,actorId).aooRemaining).toBe(0);
  expect(()=>applyAction(paused,{type:"end-turn",actorId:enemyId})).toThrow();
  const action={type:"resolve-roll",actorId:enemyId,rollRequestId:req.id} as const;
  const finished=applyAction(JSON.parse(JSON.stringify(paused)),action,{nowMs:req.availableAtMs});
  expect(finished.log.filter(e=>e.actorId===enemyId&&(e.type==="hit"||e.type==="miss")).length).toBe(type==="attack"?1:2);expect(unit(finished,enemyId).usedStandard).toBe(true);expect(finished.log.filter(e=>e.type==="aoo")).toHaveLength(1);
  expect(finished.interactiveRolls?.pending.some(r=>r.id===req.id)).toBe(false);
  const repeat=applyAction(finished,action,{nowMs:req.availableAtMs});expect(repeat.rngState).toBe(finished.rngState);expect(repeat.log).toEqual(finished.log);
 });
 test("stand-up stays prone through save; two automatic glaive reactors each pause before one move debit",()=>{
  const {combat,actorId,enemyId,reactor}=setup("stand");
  const second=structuredClone(reactor);second.id="synthetic-second-warlock";second.ownerId="another-synthetic-owner";second.position={x:4,y:3};combat.combatants.push(second);
  const stand=getLegalActions(combat,enemyId).find(a=>a.type==="stand-up")!;expect(stand).toBeTruthy();
  const first=applyAction(combat,stand,{aooMode:"auto",nowMs:2000});const a=first.interactiveRolls!.pending[0]!;
  expect(unit(first,enemyId).conditions).toContain("prone");expect(unit(first,enemyId).usedMove).toBe(false);expect(unit(first,actorId).aooRemaining).toBe(0);expect(unit(first,second.id).aooRemaining).toBe(1);
  const pausedAgain=applyAction(first,{type:"resolve-roll",actorId:enemyId,rollRequestId:a.id},{nowMs:a.availableAtMs});const b=pausedAgain.interactiveRolls!.pending[0]!;
  expect(b.id).not.toBe(a.id);expect(b.continuation).toMatchObject({kind:"warlock-essence-save",actorId:second.id,aooResume:{pending:{warlockEssencePauseAllowed:true,interrupted:{type:"stand-up"}}}});
  expect(unit(pausedAgain,enemyId).conditions).toContain("prone");expect(unit(pausedAgain,enemyId).usedMove).toBe(false);expect(unit(pausedAgain,second.id).aooRemaining).toBe(0);
  const finished=applyAction(pausedAgain,{type:"resolve-roll",actorId:enemyId,rollRequestId:b.id},{nowMs:b.deadlineAtMs!,rollResolutionSource:"timeout"});
  expect(finished.interactiveRolls!.recentResolved.find(r=>r.id===b.id)?.resolutionSource).toBe("timeout");
  expect(unit(finished,enemyId).conditions).not.toContain("prone");expect(unit(finished,enemyId).movedFeet).toBe(30);expect(unit(finished,enemyId).movedThisTurn).toBe(true);expect(finished.log.filter(e=>e.type==="stand-up")).toHaveLength(1);expect(finished.log.filter(e=>e.type==="aoo")).toHaveLength(2);
 });
 test("invocation damage concentration occurs only after manual essence save and action spends once",()=>{
  const {combat,actorId,enemyId}=setup("invocation");const act=getLegalActions(combat,enemyId).find(a=>a.type==="warlock-invocation"&&a.abilityId==="see-the-unseen"&&!a.defensive)!;expect(act).toBeTruthy();
  const paused=applyAction(combat,act,{aooMode:"auto",nowMs:2000});const req=paused.interactiveRolls!.pending[0]!;expect(req.continuation).toMatchObject({kind:"warlock-essence-save",aooResume:{pending:{interrupted:{type:"warlock-invocation"},initiatorHpBefore:1000}}});
  expect(paused.log.some(e=>e.type==="concentration"&&e.actorId===enemyId)).toBe(false);expect(unit(paused,enemyId).usedStandard).toBe(false);
  const awaiting=applyAction(paused,{type:"resolve-roll",actorId:enemyId,rollRequestId:req.id},{nowMs:req.availableAtMs});
  const conc=awaiting.interactiveRolls!.pending.find(r=>r.kind==="concentration")!;expect(conc.continuation).toMatchObject({kind:"combat-action-check",checkType:"post-aoo-warlock-concentration"});expect(conc.dc).toBe(10+1000-unit(paused,enemyId).hp+2);expect(unit(awaiting,enemyId).usedStandard).toBe(false);expect(awaiting.log.some(e=>e.type==="concentration"&&e.actorId===enemyId)).toBe(false);
  expect(()=>applyAction(awaiting,{type:"resolve-roll",actorId,rollRequestId:conc.id})).toThrow();
  const clicked={type:"resolve-roll",actorId:enemyId,rollRequestId:conc.id} as const;
  const finished=applyAction(JSON.parse(JSON.stringify(awaiting)),clicked,{nowMs:conc.availableAtMs});
  expect(finished.log.filter(e=>e.type==="concentration"&&e.actorId===enemyId)).toHaveLength(1);expect(hasActiveSeeInvisibility(finished,unit(finished,enemyId),unit(finished,actorId))).toBe(true);expect(applyAction(finished,clicked,{nowMs:conc.availableAtMs}).rngState).toBe(finished.rngState);expect(unit(finished,enemyId).usedStandard).toBe(true);expect(unit(finished,actorId).aooRemaining).toBe(0);
 });

 test("item use pauses before consuming a potion and resumes exactly one charge",()=>{
  const {combat,actorId,enemyId,mover}=setup();mover.hp=900;mover.consumableInstances=[{instanceId:"potion",itemId:"potion-cure-light",kind:"potion",namePt:"Poção",spellId:"cure-light-wounds",casterLevel:1,charges:2,maxCharges:2}];
  const action=getLegalActions(combat,enemyId).find(a=>a.type==="use-item"&&a.consumableInstanceId==="potion")!;expect(action).toBeTruthy();const paused=applyAction(combat,action,{aooMode:"auto",nowMs:2000}),req=paused.interactiveRolls!.pending[0]!;
  expect(req.continuation).toMatchObject({kind:"warlock-essence-save",aooResume:{pending:{interrupted:{type:"use-item",consumableInstanceId:"potion"}}}});expect(unit(paused,enemyId).consumableInstances![0]!.charges).toBe(2);
  const next=applyAction(paused,{type:"resolve-roll",actorId:enemyId,rollRequestId:req.id},{nowMs:req.availableAtMs});expect(unit(next,enemyId).consumableInstances![0]!.charges).toBe(1);expect(unit(next,enemyId).usedItemInstances![0]).toEqual({instanceId:"potion",itemId:"potion-cure-light",chargesSpent:1});expect(unit(next,enemyId).usedStandard).toBe(true);expect(unit(next,actorId).aooRemaining).toBe(0);
 });
 test.each(["eldritch-blast","eldritch-glaive"] as const)("%s after automatic opportunity waits before concentration and resource commitment",kind=>{
  const {combat,actorId,enemyId}=setup("invocation");const action=getLegalActions(combat,enemyId).find(a=>a.type===kind&&a.targetId===actorId&&!a.defensive&&!a.hellfire&&!a.essenceId)!;expect(action).toBeTruthy();
  const paused=applyAction(combat,action,{aooMode:"auto",nowMs:2000}),req=paused.interactiveRolls!.pending[0]!;expect(req.continuation).toMatchObject({kind:"warlock-essence-save",aooResume:{pending:{interrupted:{type:kind},initiatorHpBefore:1000}}});expect(unit(paused,enemyId).usedStandard).toBe(false);
  const awaiting=applyAction(paused,{type:"resolve-roll",actorId:enemyId,rollRequestId:req.id},{nowMs:req.availableAtMs});const c=awaiting.interactiveRolls!.pending.find(r=>r.kind==="concentration")!;expect(c.continuation).toMatchObject({kind:"combat-action-check",checkType:"post-aoo-warlock-concentration"});expect(unit(awaiting,enemyId).usedStandard).toBe(false);
  const next=applyAction(awaiting,{type:"resolve-roll",actorId:enemyId,rollRequestId:c.id},{nowMs:c.availableAtMs});expect(next.log.filter(e=>e.type==="concentration"&&e.actorId===enemyId)).toHaveLength(1);expect(unit(next,enemyId).usedStandard).toBe(true);expect(unit(next,enemyId).usedFullRound).toBe(kind==="eldritch-glaive");expect(unit(next,actorId).aooRemaining).toBe(0);
 });
 test("failed manual Hellfire concentration after ordinary Glaive AoO consumes only the attempted action, no CON or second attack",()=>{
  const {combat,actorId,enemyId,mover,reactor}=setup("invocation");reactor.eldritchGlaiveActive!.essenceId=undefined;mover.concentration=-100;
  const action=getLegalActions(combat,enemyId).find(a=>a.type==="eldritch-glaive"&&a.targetId===actorId&&a.hellfire&&!a.defensive&&!a.essenceId)!;expect(action).toBeTruthy();const paused=applyAction(combat,action,{aooMode:"auto",nowMs:2000});const req=paused.interactiveRolls!.pending.find(r=>r.kind==="concentration")!;
  expect(req.continuation).toMatchObject({kind:"combat-action-check",checkType:"post-aoo-warlock-concentration"});expect(unit(paused,enemyId).abilityDamage?.con).toBeUndefined();expect(unit(paused,enemyId).usedFullRound).toBe(false);
  const next=applyAction(paused,{type:"resolve-roll",actorId:enemyId,rollRequestId:req.id},{nowMs:req.deadlineAtMs!,rollResolutionSource:"timeout"});expect(next.interactiveRolls!.recentResolved.find(r=>r.id===req.id)?.resolutionSource).toBe("timeout");expect(unit(next,enemyId).usedFullRound).toBe(true);expect(unit(next,enemyId).abilityDamage?.con).toBeUndefined();expect(next.log.filter(e=>e.actorId===enemyId&&e.type==="hit")).toHaveLength(0);expect(next.log.filter(e=>e.actorId===enemyId&&e.type==="concentration")).toHaveLength(1);
 });
});
