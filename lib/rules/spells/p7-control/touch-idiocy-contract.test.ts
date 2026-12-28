import {expect,test} from "vitest";
import {generateCharacter} from "@/lib/game/generate-character";
import {combatantFromBuild} from "@/lib/game/build-character";
import {resolveCompendiumEntry} from "@/lib/data/compendium";
import {makeCombatant} from "../../combat/factory";
import {getLegalActions,startCombat} from "../../combat/engine";
import {createInteractiveRollsState} from "../../interactive-rolls/core";
import {isSpellRuntimeExecutable} from "../runtime-contract";
import {prepareIdiocyContinuation,advanceIdiocyContinuation,evaluateIdiocyMentalScores,appendIdiocyOccurrence,advanceIdiocyOccurrenceClock,removeIdiocyOccurrence,idiocyAllowsSpellCircle,type IdiocyOccurrence} from "./touch-idiocy-contract";

function fixture(extended=false,sr=15){
 const id="touch-of-idiocy";
 const caster=combatantFromBuild({...generateCharacter({classId:"wizard",level:9,seed:701}),id:"caster",ownerId:"caster-owner",baseScores:{str:10,dex:18,con:12,int:24,wis:10,cha:8},feats:["extend-spell"],grimoire:{preparedSpells:{"wizard:2":[id,id],...(extended?{"wizard:3":[id]}:{})},...(extended?{preparedMetamagic:{"wizard:3":[{spellId:id,featId:"extend-spell" as const,nativeCircle:2}]}}:{}),revision:1}},{x:2,y:2});
 const target=makeCombatant({id:"target",name:"Synthetic target",team:"monsters",kind:"pc",position:{x:3,y:2},hp:100,armorBonus:20,abilities:{str:10,dex:10,con:10,int:16,wis:3,cha:1},bab:1,attacks:[],speed:30,creatureType:"Humanoid"});
 target.ownerId="target-owner";target.spellResistance=sr;
 const state=startCombat({seed:701,party:[caster],monsters:[target],map:{width:12,height:10,walls:[]},rulesVersion:"checks-v3",endPolicy:"manual-gm"});
 state.turnIndex=state.initiative.findIndex(i=>i.id===caster.id);
 state.interactiveRolls=createInteractiveRollsState({enabled:true,defaultTimeoutMs:10_000,nowMs:1000},"combat");
 const entries=state.combatants.find(c=>c.id===caster.id)?.preparedEntries?.filter(e=>e.spellId===id)??[];
 const entry=entries.find(e=>e.circle===(extended?3:2));if(!entry)throw Error("occurrence fixture");
 return {state,entry,target:state.combatants.find(c=>c.id==="target")!,caster:state.combatants.find(c=>c.id==="caster")!,
 request:{casterId:"caster",targetId:"target",castActionId:"cast-a",occurrenceId:entry.entryId,sourceAndActionVerifiedByHost:true,targetPerceivedByHost:true,targetPcConsentOrGmVerified:true,sourceHiddenFromTarget:false}};
}
function prepare(f:ReturnType<typeof fixture>){
 const p=prepareIdiocyContinuation(f.state,f.request);if(!p)throw Error("preflight");return p;
}
const proof={castActionId:"cast-a",sourceVerified:true};
function occurrence(extended=false):IdiocyOccurrence{
 const p=prepare(fixture(extended,0));
 const hit=advanceIdiocyContinuation(p,{...proof,kind:"touch",attackKind:"melee-touch",damageApplied:0,criticalApplied:false,rollId:"touch",passed:true});
 if(!hit)throw Error("touch");
 const end=advanceIdiocyContinuation(hit.continuation,{...proof,kind:"penalty",rollId:"penalty",face:6});
 if(!end||!("occurrence" in end)||!end.occurrence)throw Error("penalty");
 return end.occurrence;
}
test("SRD C2 wizard/sorcerer, melee touch, no save, SR, remains consultation/no CTA",()=>{
 expect(resolveCompendiumEntry("touch-of-idiocy","spell")).toMatchObject({support:"reference",levelsByList:{wizard:2,sorcerer:2},range:{kind:"touch"},duration:{kind:"minutes",perLevel:true},spellResistance:{applies:true}});
 const f=fixture();
 expect(isSpellRuntimeExecutable("touch-of-idiocy")).toBe(false);
 expect(getLegalActions(f.state,"caster").some(a=>a.spellId==="touch-of-idiocy")).toBe(false);
});
test("exact C2/C3 and verified source/consent/geometry; no slot or RNG mutation",()=>{
 for(const ext of [false,true]){
  const f=fixture(ext);const before=structuredClone(f.state);
  expect(prepare(f).cast).toMatchObject({slotCircle:ext?3:2,nativeCircle:2,cl:9,occurrenceId:f.entry.entryId,needsSr:true});
  expect(f.state).toEqual(before);
  expect(prepareIdiocyContinuation(f.state,{...f.request,occurrenceId:"wrong"})).toBeNull();
  expect(prepareIdiocyContinuation(f.state,{...f.request,targetPerceivedByHost:false})).toBeNull();
  expect(prepareIdiocyContinuation(f.state,{...f.request,targetPcConsentOrGmVerified:false})).toBeNull();
  f.target.position={x:8,y:2};expect(prepareIdiocyContinuation(f.state,f.request)).toBeNull();
 }
});
test("touch miss/immunity/SR failure terminal; only success permits one shared d6, no save",()=>{
 const f=fixture();const p=prepare(f);
 const miss=advanceIdiocyContinuation(p,{...proof,kind:"touch",attackKind:"melee-touch",damageApplied:0,criticalApplied:false,rollId:"touch",passed:false});
 expect(miss).toMatchObject({outcome:"miss",continuation:{stage:"settled"}});
 expect(advanceIdiocyContinuation(miss!.continuation,{...proof,kind:"penalty",rollId:"pen",face:6})).toBeNull();
 const hit=advanceIdiocyContinuation(p,{...proof,kind:"touch",attackKind:"melee-touch",damageApplied:0,criticalApplied:false,rollId:"touch",passed:true});
 expect(hit).toMatchObject({continuation:{stage:"sr"}});
 expect(advanceIdiocyContinuation(hit!.continuation,{...proof,kind:"sr",rollId:"sr",passed:false})).toMatchObject({outcome:"resisted"});
 const sr=advanceIdiocyContinuation(hit!.continuation,{...proof,kind:"sr",rollId:"sr",passed:true});
 expect(sr).toMatchObject({continuation:{stage:"penalty"}});
 expect(advanceIdiocyContinuation(sr!.continuation,{...proof,kind:"penalty",rollId:"sr",face:6})).toBeNull();
 expect(advanceIdiocyContinuation(sr!.continuation,{...proof,kind:"penalty",rollId:"pen",face:7})).toBeNull();
 const ok=advanceIdiocyContinuation(sr!.continuation,{...proof,kind:"penalty",rollId:"pen",face:6});
 expect(ok).toMatchObject({outcome:"affected",occurrence:{magnitude:6,durationSeconds:5400,remainingSeconds:5400},continuation:{stage:"settled"}});
 expect(advanceIdiocyContinuation(ok!.continuation,{...proof,kind:"penalty",rollId:"other",face:1})).toBeNull();
 expect(f.target.hp).toBe(100);expect(f.target.abilityDamage).toBeUndefined();
 f.target.activeEffects=[{id:"mindblank",effectSpecId:"spell:mind-blank",appliedRound:1,conditions:[],grantsMindBlank:true,remainingRounds:20}];
 const immune=prepare(f);
 expect(advanceIdiocyContinuation(immune,{...proof,kind:"touch",attackKind:"melee-touch",damageApplied:0,criticalApplied:false,rollId:"touch",passed:true})).toMatchObject({outcome:"immune",continuation:{stage:"settled"}});
 expect(occurrence(true).durationSeconds).toBe(10800);
});
test("same spell greatest only, own clocks, lesser resumes after stronger expires/dispel; AMF no clock reset",()=>{
 const f=fixture();const strong=occurrence();const weak={...strong,id:"cast-b",sourceActorId:"second",magnitude:3,remainingSeconds:8000,durationSeconds:8000};
 const ledger=appendIdiocyOccurrence([strong],weak)!;
 expect(appendIdiocyOccurrence(ledger,strong)).toBe(ledger);
 expect(appendIdiocyOccurrence(ledger,{...strong,magnitude:2})).toBeNull();
 expect(appendIdiocyOccurrence([],strong,[strong.id])).toBeNull();
 expect(evaluateIdiocyMentalScores(f.target,ledger,false)).toMatchObject({magnitude:6,winnerId:strong.id,scores:{int:{before:16,value:10,applied:6},wis:{before:3,value:1,applied:2},cha:{before:1,value:1,applied:0}}});
 expect(evaluateIdiocyMentalScores(f.target,ledger,true)?.scores.int.value).toBe(16);
 const after=advanceIdiocyOccurrenceClock(ledger,{[strong.id]:5400,[weak.id]:1000})!;
 expect(after).toMatchObject([{id:"cast-b",remainingSeconds:7000}]);
 expect(evaluateIdiocyMentalScores(f.target,after,false)?.scores.int.value).toBe(13);
 expect(evaluateIdiocyMentalScores(f.target,removeIdiocyOccurrence(ledger,strong.id,true)!,false)?.scores.int.value).toBe(13);
 expect(removeIdiocyOccurrence(ledger,strong.id,false)).toBeNull();
 expect(ledger[0].remainingSeconds).toBe(5400);
});
test("real damage/drain not restored or changed; exact circle gate uses effective level, not prepared slot",()=>{
 const f=fixture();const occ=occurrence();
 f.target.abilityDamage={int:7,wis:3};f.target.abilityDrain={cha:1};
 const penalty=evaluateIdiocyMentalScores(f.target,[occ],false);
 expect(penalty?.scores).toMatchObject({int:{before:9,value:3},wis:{before:0,value:0},cha:{before:0,value:0}});
 expect(f.target.abilityDamage).toEqual({int:7,wis:3});expect(f.target.abilityDrain).toEqual({cha:1});
 expect(idiocyAllowsSpellCircle(11,2)).toBe(false);
 expect(idiocyAllowsSpellCircle(12,2)).toBe(true);
 expect(idiocyAllowsSpellCircle(12,3)).toBe(false);
 expect(idiocyAllowsSpellCircle(9,0)).toBe(false);
});
