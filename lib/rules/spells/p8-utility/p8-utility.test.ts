import {expect,test} from "vitest";
import {P8_IDS,P8_SPECS,P8_ADAPTER_MANIFEST,proposeP8,regenerateRecovery,trapSearchInsight,wardGroupBreak,statusLinkActive,poisonDeferredUntil,airWalkHorizontalLimit,type Target} from "./index";
const t=(id:string):Target=>({id,living:true,willing:true,touched:true,size:"medium"});
const cast=(id:typeof P8_IDS[number],targets:Target[],casterLevel=12)=>proposeP8({id,casterId:"caster",casterLevel,targets,sourceVerified:true});
test("ten distinct routes remain reference-only; only scoped Regenerate and Find Traps integrated",()=>{
 expect(new Set(P8_IDS).size).toBe(10);expect(Object.keys(P8_SPECS)).toHaveLength(10);
 expect(P8_ADAPTER_MANIFEST.every(x=>x.runtimeEnabled===(x.id==="regenerate"||x.id==="find-traps")&&x.catalogSupport==="reference"&&x.dependency)).toBe(true);
});
test("targeting and duration without free slots, invented effects or consent",()=>{
 for(const id of P8_IDS){const out=cast(id,[t(id==="find-traps"?"caster":"ally")]);expect(out.kind,id).toBe("proposal");}
 expect(cast("water-breathing",[t("a"),t("b"),t("c")],3)).toMatchObject({durationSeconds:7200});
 expect(cast("status",[t("a"),t("b")],3)).toMatchObject({kind:"manual"});
 expect(cast("status",[t("a")],3)).toMatchObject({durationSeconds:10800});
 expect(cast("find-traps",[t("ally")])).toMatchObject({kind:"manual"});
 expect(cast("water-walk",[t("a"),t("b")],1)).toMatchObject({kind:"manual"});
 expect(cast("regenerate",[{...t("a"),living:false}])).toMatchObject({kind:"manual"});
 expect(cast("air-walk",[{...t("a"),size:"colossal"}])).toMatchObject({kind:"manual"});
 expect(cast("delay-poison",[{...t("a"),willing:false}])).toMatchObject({kind:"manual"});
});
test("actual recovery arithmetic and no hidden status inference",()=>{
 expect(regenerateRecovery(40,[8,8,8,8],true,false,[1,10])).toMatchObject({healing:67,regrowthRounds:11,clearNonlethal:true});
 expect(regenerateRecovery(7,[1,1,1,1],true,true)).toMatchObject({healing:11,regrowthRounds:1});
 expect(regenerateRecovery(7,[1,1,1,1],false,true)).toBeNull();
 expect(trapSearchInsight(30)).toBe(10);expect(trapSearchInsight(7)).toBe(3);
 expect(statusLinkActive(true,undefined)).toBeNull();expect(statusLinkActive(false,true)).toBe(false);
 expect(poisonDeferredUntil(3,10)).toBe(10);expect(poisonDeferredUntil(13,10)).toBe(13);
 expect(wardGroupBreak("hide-from-animals","turn-undead")).toBe(false);
 expect(wardGroupBreak("hide-from-undead","turn-undead")).toBe(true);
 expect(wardGroupBreak("hide-from-animals","attack-any")).toBe(true);
 expect(airWalkHorizontalLimit(30,true)).toBe(15);
});
