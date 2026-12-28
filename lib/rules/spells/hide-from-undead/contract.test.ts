import {expect,test} from "vitest";
import {generateCharacter} from "@/lib/game/generate-character";
import {combatantFromBuild} from "@/lib/game/build-character";
import {resolveCompendiumEntry} from "@/lib/data/compendium";
import {makeCombatant} from "../../combat/factory";
import {startCombat} from "../../combat/engine";
import {createInteractiveRollsState} from "../../interactive-rolls/core";
import {isSpellRuntimeExecutable} from "../runtime-contract";
import {prepareHideWard,settleHideWard,evaluateHideWard,recordHideWardWill,afterHideWardAttempt} from "./contract";
function fixture(){
 const build={...generateCharacter({classId:"cleric",level:13,seed:802,raceId:"human"}),id:"cleric",ownerId:"owner",baseScores:{str:14,dex:10,con:14,int:10,wis:20,cha:14},
 grimoire:{preparedSpells:{"cleric:1":["hide-from-undead","hide-from-undead"]},domainPreparedSpells:{},revision:1}};
 const caster=combatantFromBuild(build,{x:2,y:2});
 const ally=makeCombatant({id:"ally",name:"Ally",team:"party",kind:"pc",ownerId:"other",position:{x:3,y:2},hp:50,bab:5,attacks:[],abilities:{str:10,dex:10,con:10,int:10,wis:10,cha:10}});
 const enemy=makeCombatant({id:"foe",name:"Foe",team:"monsters",kind:"monster",position:{x:7,y:3},hp:50,bab:5,attacks:[],abilities:{str:10,dex:10,con:10,int:10,wis:10,cha:10}});
 const state=startCombat({seed:13,party:[caster,ally],monsters:[enemy],map:{width:14,height:10,walls:[]},endPolicy:"manual-gm"});
 state.turnIndex=state.initiative.findIndex(i=>i.id===caster.id);
 state.interactiveRolls=createInteractiveRollsState({enabled:true,defaultTimeoutMs:10000,nowMs:1000},"combat");
 const entries=state.combatants.find(c=>c.id===caster.id)?.preparedEntries?.filter(e=>e.spellId==="hide-from-undead")??[];
 if(entries.length!==2)throw Error("fixture precisa duas ocorrências");
 return {state,entries,request:{casterId:caster.id,entryId:entries[1].entryId,castId:"cast-a",authorizedSourceAndAction:true,targets:[{id:caster.id,willingVerified:true},{id:ally.id,willingVerified:true}]}};
}
function installed(){
 const f=fixture();const plan=prepareHideWard(f.state,f.request);
 if(!plan)throw Error("preflight");
 const proof={castId:plan.castId,entryId:plan.entryId,paidOnce:true,completed:true,recipients:plan.recipientIds.map(id=>({id,harmlessWillSatisfied:true,srSatisfied:true}))};
 const ward=settleHideWard(plan,100,proof);
 if(!ward)throw Error("settlement");
 return {f,plan,proof,ward};
}
const mindless={id:"skeleton",species:"mindless-undead" as const,hasIndependentReasonToSearch:false};
const intelligent={id:"lich",species:"intelligent-undead" as const,hasIndependentReasonToSearch:false};
test("SRD C1 Clérigo, toque, V/S/FD, Vontade e RM; preserva Consulta",()=>{
 expect(resolveCompendiumEntry("hide-from-undead","spell")).toMatchObject({support:"reference",levelsByList:{cleric:1},range:{kind:"touch"},castingTimePt:"1 ação padrão",components:{verbal:true,somatic:true,divineFocus:true},savingThrow:{save:"will"},spellResistance:{applies:true},duration:{kind:"minutes",perLevel:true,dismissible:true}});
 expect(isSpellRuntimeExecutable("hide-from-undead")).toBe(false);
});
test("preflight slot exato, 2 alvos e 7800s, não muta nem consome",()=>{
 const f=fixture();const before=structuredClone(f.state);
 expect(prepareHideWard(f.state,f.request)).toMatchObject({entryId:f.entries[1].entryId,casterLevel:13,recipientIds:["cleric","ally"],durationSeconds:7800});
 expect(f.state).toEqual(before);
 expect(prepareHideWard(f.state,{...f.request,entryId:"wrong"})).toBeNull();
 f.entries[1].spent=true;expect(prepareHideWard(f.state,f.request)).toBeNull();
});
test("consentimento, alvo duplo, alcance e fonte; fail closed",()=>{
 const f=fixture();
 expect(prepareHideWard(f.state,{...f.request,authorizedSourceAndAction:false})).toBeNull();
 expect(prepareHideWard(f.state,{...f.request,targets:[{id:"ally",willingVerified:false}]})).toBeNull();
 expect(prepareHideWard(f.state,{...f.request,targets:[{id:"ally",willingVerified:true},{id:"ally",willingVerified:true}]})).toBeNull();
 f.state.combatants.find(c=>c.id==="ally")!.position={x:10,y:9};
 expect(prepareHideWard(f.state,f.request)).toBeNull();
});
test("harmless RM/Vontade do alvo, debit exact e todos receipts",()=>{
 const {proof,plan}=installed();
 expect(settleHideWard(plan,100,{...proof,paidOnce:false})).toBeNull();
 expect(settleHideWard(plan,100,{...proof,entryId:"other"})).toBeNull();
 expect(settleHideWard(plan,100,{...proof,recipients:[]})).toBeNull();
 expect(settleHideWard(plan,100,{...proof,recipients:proof.recipients.map(p=>({...p,srSatisfied:p.id==="ally"}))})?.plan.recipientIds).toEqual(["ally"]);
});
test("irracional não detecta; inteligente tem Vontade única por grupo, sem reroll",()=>{
 const {ward}=installed();
 expect(evaluateHideWard(ward,mindless,"cleric",100,false)).toBe("warded-unlocatable");
 expect(evaluateHideWard(ward,intelligent,"cleric",100,false)).toBe("needs-sealed-will");
 expect(evaluateHideWard(ward,{...mindless,species:"not-undead"},"cleric",100,false)).toBe("ordinary-perception");
 expect(evaluateHideWard(ward,{...mindless,species:"unknown"},"cleric",100,false)).toBe("manual");
 const proof={castId:"cast-a",observerId:"lich",result:"fail" as const,resolvedByHost:true};
 const failed=recordHideWardWill(ward,intelligent,proof,100);
 if(!failed)throw Error("will");
 expect(evaluateHideWard(failed,intelligent,"ally",100,false)).toBe("warded-unlocatable");
 expect(evaluateHideWard(failed,{...intelligent,hasIndependentReasonToSearch:true},"ally",100,false)).toBe("warded-guess-only");
 expect(recordHideWardWill(failed,intelligent,{...proof,result:"pass"},100)).toBeNull();
 expect(recordHideWardWill(failed,intelligent,proof,100)).toBe(failed);
 const passed=recordHideWardWill(ward,intelligent,{...proof,result:"pass"},100);
 expect(passed&&evaluateHideWard(passed,intelligent,"ally",100,false)).toBe("ordinary-perception");
 expect(recordHideWardWill(ward,mindless,{...proof,observerId:mindless.id},100)).toBeNull();
});
test("ataque tentado, toque undead e expulsão/comando de qualquer protegido quebram grupo; AMF só suprime",()=>{
 const {ward}=installed();
 for(const reason of ["attack-any","touch-undead","turn-undead","command-undead"] as const)expect(afterHideWardAttempt(ward,"ally",reason)).toBeNull();
 expect(afterHideWardAttempt(ward,"foe","attack-any")).toBe(ward);
 expect(afterHideWardAttempt(ward,"ally","touch-animal")).toBe(ward);
 expect(evaluateHideWard(ward,mindless,"ally",100,true)).toBe("ordinary-perception");
 expect(evaluateHideWard(ward,mindless,"ally",101,false)).toBe("warded-unlocatable");
 expect(evaluateHideWard(ward,mindless,"ally",7900,false)).toBe("ordinary-perception");
});
