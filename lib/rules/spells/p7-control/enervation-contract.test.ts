import {expect,test} from "vitest";
import {generateCharacter} from "@/lib/game/generate-character";
import {combatantFromBuild} from "@/lib/game/build-character";
import {resolveCompendiumEntry} from "@/lib/data/compendium";
import {makeCombatant} from "../../combat/factory";
import {getLegalActions,startCombat} from "../../combat/engine";
import {createInteractiveRollsState} from "../../interactive-rolls/core";
import {isSpellRuntimeExecutable} from "../runtime-contract";
import {prepareEnervation,advanceEnervation,appendEnervationLevels,advanceEnervationClock,removeEnervationLevels,summarizeEnervationLevels,chooseNegativeLevelSlot,nextPreparationSlotReductions,type TemporaryNegativeLevel,type SlotCandidate,type NegativeLevelSlotLoss} from "./enervation-contract";
function fixture(undead=false,sr=0){
 const id="enervation";
 const caster=combatantFromBuild({...generateCharacter({classId:"wizard",level:16,seed:710}),id:"caster",ownerId:"caster-owner",baseScores:{str:10,dex:18,con:12,int:24,wis:10,cha:8},grimoire:{preparedSpells:{"wizard:4":[id,id]},revision:1}},{x:2,y:2});
 const target=makeCombatant({id:"target",name:"Synthetic target",team:"monsters",kind:"monster",position:{x:6,y:2},hp:100,armorBonus:20,abilities:{str:10,dex:10,con:10,int:16,wis:3,cha:1},bab:1,attacks:[],speed:30,creatureType:undead?"Undead":"Humanoid",hitDiceCount:9});
 Object.assign(target,{spellResistance:sr,undead});
 const state=startCombat({seed:710,party:[caster],monsters:[target],map:{width:12,height:10,walls:[]},rulesVersion:"checks-v3",endPolicy:"manual-gm"});
 state.turnIndex=state.initiative.findIndex(i=>i.id===caster.id);
 state.interactiveRolls=createInteractiveRollsState({enabled:true,defaultTimeoutMs:10_000,nowMs:1000},"combat");
 const entries=state.combatants.find(c=>c.id===caster.id)?.preparedEntries?.filter(e=>e.spellId===id)??[];
 if(entries.length!==2)throw Error("fixture occurrence");
 return {state,entry:entries[1],target:state.combatants.find(c=>c.id==="target")!,request:{casterId:"caster",targetId:"target",entryId:entries[1].entryId,castActionId:"cast-a",sourceActionVerified:true,targetPerceived:true,sourceHiddenFromTarget:false}};
}
const base={castActionId:"cast-a",verifiedByHost:true};
const ray={...base,kind:"ray" as const,rollId:"ray",passed:true,attackKind:"ranged-touch" as const,hpDamage:0 as const,critConfirmed:true};
function prepare(f:ReturnType<typeof fixture>){
 const c=prepareEnervation(f.state,f.request);if(!c)throw Error("preflight");return c;
}
function levels():TemporaryNegativeLevel[]{
 const p=prepare(fixture());
 const hit=advanceEnervation(p,ray);
 if(!hit)throw Error("hit");
 const end=advanceEnervation(hit.continuation,{...base,kind:"amount",rollId:"die",face:4});
 if(!end||!("levels" in end)||!end.levels)throw Error("amount");
 return end.levels;
}
test("SRD C4 wizard/sorc, instant, close ray, RM no TR, Consulta and no legal CTA",()=>{
 expect(resolveCompendiumEntry("enervation","spell")).toMatchObject({support:"reference",levelsByList:{wizard:4,sorcerer:4},range:{kind:"close"},duration:{kind:"instantaneous"},savingThrow:{save:"none"},spellResistance:{applies:true}});
 expect(isSpellRuntimeExecutable("enervation")).toBe(true); // private GM pilot only; generic owner CTA denied
 const f=fixture();expect(getLegalActions(f.state,"caster").some(a=>a.spellId==="enervation")).toBe(false);
 const before=structuredClone(f.state);
 expect(prepare(f).cast).toMatchObject({slotCircle:4,nativeCircle:4,entryId:f.entry.entryId,cl:16,hitDiceCount:9});
 expect(f.state).toEqual(before);
 expect(prepareEnervation(f.state,{...f.request,entryId:"wrong"})).toBeNull();
 expect(prepareEnervation(f.state,{...f.request,targetPerceived:false})).toBeNull();
 f.target.hitDiceCount=undefined;expect(prepareEnervation(f.state,f.request)).toBeNull();
});
test("ray miss, spell resistance failed, Death Ward/construct/ST immunity terminal; no d4 or damage",()=>{
 const f=fixture(false,20);const p=prepare(f);
 expect(advanceEnervation(p,{...ray,passed:false,critConfirmed:false})).toMatchObject({outcome:"miss",continuation:{stage:"settled"}});
 const hit=advanceEnervation(p,ray);
 if(!hit)throw Error("hit");
 expect(hit.continuation.stage).toBe("sr");
 expect(advanceEnervation(hit.continuation,{...base,kind:"sr",rollId:"sr",passed:false})).toMatchObject({outcome:"resisted",continuation:{stage:"settled"}});
 f.target.activeEffects=[{id:"ward",effectSpecId:"spell:death-ward",appliedRound:1,conditions:[],grantsDeathWard:true,remainingRounds:20}];
 expect(advanceEnervation(prepare(f),ray)).toMatchObject({outcome:"immune",continuation:{stage:"settled"}});
 f.target.activeEffects=[];f.target.construct=true;
 expect(advanceEnervation(prepare(f),ray)).toMatchObject({outcome:"immune"});
 expect(f.target.hp).toBe(100);
});
test("confirmed ray critical doubles living levels (not HP damage); 15h cap and undead temp HP 1h not doubled",()=>{
 const source=levels();expect(source).toHaveLength(8);
 expect(source[0]).toMatchObject({durationSeconds:54000,remainingSeconds:54000,permanentDrain:false,dispellable:false});
 expect(new Set(source.map(e=>e.id)).size).toBe(8);
 const hit=advanceEnervation(prepare(fixture(true)),ray);
 if(!hit)throw Error("hit");
 const result=advanceEnervation(hit.continuation,{...base,kind:"amount",rollId:"die",face:4});
 expect(result).toMatchObject({outcome:"undead-temp-hp",tempHp:{amount:20,durationSeconds:3600},continuation:{stage:"settled"}});
 expect(advanceEnervation(result!.continuation,{...base,kind:"amount",rollId:"again",face:1})).toBeNull();
});
test("ledger stacks independent occurrences, total exact by true HD, -5hp/-1 rolls/CL, never permanent drain, no resurrection",()=>{
 const f=fixture();const first=levels(),second=first.slice(0,2).map((e,i)=>({...e,id:"cast-b-"+i,castActionId:"cast-b",durationSeconds:30000,remainingSeconds:30000}));
 expect(appendEnervationLevels([],first,["cast-a"])).toBeNull();
 const ledger=appendEnervationLevels(first,second,["cast-a"])!;
 expect(summarizeEnervationLevels(f.target,ledger,1)).toMatchObject({enervationCount:10,total:11,attackPenalty:-11,savePenalty:-11,skillPenalty:-11,abilityCheckPenalty:-11,effectiveLevelDelta:-11,hpDelta:-55,dies:true,permanentDrain:false,requiresFortitudeOnExpiry:false});
 expect(summarizeEnervationLevels({...f.target,hitDiceCount:undefined},ledger,0)).toBeNull();
 const remaining=advanceEnervationClock(ledger,Object.fromEntries(first.map(e=>[e.id,54000])))!;
 expect(remaining.map(e=>e.id)).toEqual(second.map(e=>e.id));
 expect(removeEnervationLevels(remaining,[second[0].id],true)).toEqual([second[1]]);
 expect(removeEnervationLevels(remaining,[second[0].id],false)).toBeNull();
 expect(f.target.hp).toBe(100);expect(f.target.negativeLevels??0).toBe(0);
});
test("loss exact highest currently available, owner tie choice; ledger independent of expired levels and rest epoch",()=>{
 const slots:SlotCandidate[]=[
  {id:"prep-1",progressionId:"wizard",circle:4,kind:"prepared",count:1},
  {id:"prep-2",progressionId:"wizard",circle:4,kind:"prepared",count:1},
  {id:"sorc-3",progressionId:"sorcerer",circle:3,kind:"spontaneous",count:2},
 ];
 expect(chooseNegativeLevelSlot(slots,[],"level-a",1)).toEqual({kind:"owner-choice",ids:["prep-1","prep-2"],circle:4});
 expect(chooseNegativeLevelSlot(slots,[],"level-a",1,"sorc-3")).toBeNull();
 const a=chooseNegativeLevelSlot(slots,[],"level-a",1,"prep-2");
 if(!a||a.kind!=="loss")throw Error("owner choice");
 const loss:NegativeLevelSlotLoss[]=[a.loss];
 expect(chooseNegativeLevelSlot(slots,loss,"level-a",1)).toBeNull();
 const b=chooseNegativeLevelSlot(slots,loss,"level-b",1);
 if(!b||b.kind!=="loss")throw Error("second");
 expect(b.loss.candidateId).toBe("prep-1");loss.push(b.loss);
 expect(chooseNegativeLevelSlot(slots,loss,"level-c",1)).toMatchObject({kind:"loss",loss:{candidateId:"sorc-3",circle:3}});
 // Expiry/recovery doesn't change the daily ledger or replenish the spent choice.
 expect(chooseNegativeLevelSlot(slots,loss,"level-d",1)).toMatchObject({kind:"loss",loss:{candidateId:"sorc-3"}});
 expect(chooseNegativeLevelSlot(slots,loss,"fresh-level",2)).toMatchObject({kind:"owner-choice",circle:4});
 expect(nextPreparationSlotReductions(2)).toBe(2);expect(nextPreparationSlotReductions(0)).toBe(0);
});
