import {describe,it,expect} from "vitest";
import {makeCombatant} from "../combat/factory";
import type {CombatState} from "../types";
import {resolveR4SceneFacts,r4CasterAnchoredExpiry,R4GmFactsInputSchema,normalizeR4AllowedWordIds,type R4SceneFactsRecord,type R4SceneFactAuthority} from "./r4-scene-facts";
function fixture(){
 const actor=makeCombatant({id:"pc",name:"pc",team:"party",kind:"pc",position:{x:1,y:1},hp:50,hitDiceCount:15,abilities:{str:10,dex:10,con:10,int:10,wis:18,cha:10},bab:0,attacks:[]});actor.alignment="LN";
 const state:CombatState={seed:1,rngState:1,round:1,turnIndex:0,initiative:[{id:"pc",total:20,dex:10}],combatants:[actor],map:{width:10,height:10,walls:[]},log:[],actionLog:[],status:"active"};
 const intrinsicImmunities={immuneToSonic:false,immuneToDeafness:false,immuneToSlow:false,immuneToBlindness:false,
 immuneToDaze:false,immuneToWeakened:false,immuneToStun:false,immuneToParalysis:false,immuneToMindAffecting:false,
 immuneToConfusion:false,immuneToBanishment:false,immuneToInstantKill:false,hasStrengthScore:true,mindless:false,sightless:false};
 const provenance={kind:"gm-adjudicated" as const,reference:"synthetic-only",revision:"1"};
 const raw:R4SceneFactsRecord={version:"r4-scene-facts-v1",encounterId:"e",sceneSourceKey:"scene-synthetic",currentRevision:4,currentPlaneId:"material",currentPlaneIsTransitive:false,planeProvenance:provenance,actors:[{actorId:"pc",binding:{kind:"encounter-build",buildId:"pc"},provenance,creatureType:"humanoid",intrinsicImmunities,alignment:"LN",hitDiceCount:15,homePlaneId:"material",isExtraplanar:false,canHearNaturally:true,canSpeakNaturally:true,subtypeEvidence:{kind:"explicit-source",subtypes:[]}}]};
 const authority:R4SceneFactAuthority={encounterId:"e",sceneSourceKey:"scene-synthetic",currentRevision:4,verifySceneProvenance:()=>true,verifyActorProvenance:()=>true};
 return {state,raw,authority,actor};
}
describe("R4 B4 future optional source-keyed facts record",()=>{
 it("no fallback for old saves, missing or stale metadata, or unverified provenance",()=>{
  const f=fixture();
  expect(resolveR4SceneFacts(undefined,f.state,"pc",f.authority)).toMatchObject({kind:"manual"});
  expect(resolveR4SceneFacts(f.raw,f.state,"pc",{...f.authority,currentRevision:5})).toMatchObject({kind:"manual"});
  expect(resolveR4SceneFacts(f.raw,f.state,"pc",{...f.authority,verifyActorProvenance:()=>false})).toMatchObject({kind:"manual"});
  expect(resolveR4SceneFacts({...f.raw,currentPlaneId:undefined},f.state,"pc",f.authority)).toMatchObject({kind:"manual"});
  expect(resolveR4SceneFacts(f.raw,f.state,"pc",f.authority)).toMatchObject({kind:"verified",executable:false,plane:{currentPlaneId:"material",casterHomePlaneId:"material"},creatureFacts:{pc:{canHearNaturally:true,canSpeakNaturally:true,subtypes:[]}}});
 });
 it("no template/build substitution, no invented extraplanar on transitive plane, no unknown HD or omitted hearing",()=>{
  const f=fixture();
  f.raw.actors[0]!.binding={kind:"encounter-build",buildId:"other"};
  expect(resolveR4SceneFacts(f.raw,f.state,"pc",f.authority)).toMatchObject({kind:"manual"});
  f.raw.actors[0]!.binding={kind:"encounter-build",buildId:"pc"};
  f.raw.actors[0]!.isExtraplanar=true;
  expect(resolveR4SceneFacts(f.raw,f.state,"pc",f.authority)).toMatchObject({kind:"manual"});
  f.raw.currentPlaneIsTransitive=true;expect(resolveR4SceneFacts(f.raw,f.state,"pc",f.authority)).toMatchObject({kind:"manual"});
  f.raw.actors[0]!.isExtraplanar=false;f.actor.hitDiceCount=16;
  expect(resolveR4SceneFacts(f.raw,f.state,"pc",f.authority)).toMatchObject({kind:"manual"});
  f.actor.hitDiceCount=undefined;
  expect(resolveR4SceneFacts(f.raw,f.state,"pc",f.authority)).toMatchObject({kind:"verified",creatureFacts:{pc:{hitDice:15}}});
 });
 it("current SRD import has no explicit subtype parentheses; never infer outsider alignment or hearing from name",()=>{
  const f=fixture();
  const monster=makeCombatant({id:"fiend",name:"Fiend",team:"monsters",kind:"monster",templateId:"dretch",creatureType:"Outsider",position:{x:3,y:1},hp:10,hitDiceCount:2,abilities:{str:10,dex:10,con:10,int:10,wis:10,cha:10},bab:0,attacks:[]});monster.alignment="CM";
  f.state.combatants.push(monster);
  f.raw.actors.push({...f.raw.actors[0]!,actorId:"fiend",creatureType:"outsider",alignment:"CM",hitDiceCount:2,binding:{kind:"srd-template",templateId:"dretch"},homePlaneId:"abyss",isExtraplanar:true,subtypeEvidence:{kind:"canonical-srd-type"}});
  expect(resolveR4SceneFacts(f.raw,f.state,"pc",f.authority)).toMatchObject({kind:"manual"});
  f.raw.actors[1]!.subtypeEvidence={kind:"explicit-source",subtypes:["chaotic","evil"]};
  expect(resolveR4SceneFacts(f.raw,f.state,"pc",f.authority)).toMatchObject({kind:"verified",creatureFacts:{fiend:{subtypes:["chaotic","evil","extraplanar"]}}});
 });
 it("duration anchor is caster-turn based only, not target-turn tick or auto-resume",()=>{
  expect(r4CasterAnchoredExpiry(8,1)).toBe(9);
  expect(r4CasterAnchoredExpiry(8,100)).toBe(108);
  expect(r4CasterAnchoredExpiry(8,0)).toBeNull();
  expect(r4CasterAnchoredExpiry(8,1.5)).toBeNull();
 });
 it("validates explicit per-word opt-in schema and canonical normalization without accepting bogus IDs",()=>{
  const f=fixture();
  const baseActor={actorId:"pc",creatureType:"humanoid" as const,intrinsicImmunities:f.raw.actors[0]!.intrinsicImmunities,alignment:"LN" as const,hitDiceCount:15,homePlaneId:"material",isExtraplanar:false,canHearNaturally:true,canSpeakNaturally:true,subtypes:[]};
  expect(R4GmFactsInputSchema.safeParse({currentPlaneId:"material",currentPlaneIsTransitive:false,allowWordPilot:true,publicPilotEligibilityConsent:true,allowedWordIds:["word-of-chaos","holy-word"],actors:[baseActor]}).success).toBe(true);
  expect(R4GmFactsInputSchema.safeParse({currentPlaneId:"material",currentPlaneIsTransitive:false,allowWordPilot:true,publicPilotEligibilityConsent:true,allowedWordIds:["fireball"],actors:[baseActor]}).success).toBe(false);
  expect(normalizeR4AllowedWordIds(["word-of-chaos","dictum"])).toEqual(["dictum","word-of-chaos"]);
  expect(normalizeR4AllowedWordIds([])).toBeNull();
  expect(normalizeR4AllowedWordIds(["dictum","dictum"])).toBeNull();
  expect(normalizeR4AllowedWordIds(["bogus"])).toBeNull();
 });
});
