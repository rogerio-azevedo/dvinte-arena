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
