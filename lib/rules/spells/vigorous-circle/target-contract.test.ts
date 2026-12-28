import {expect,test} from "vitest";
import {assessRecoveryCircle,type RecoveryCircleRecipient,type RecoveryCircleRules} from "./target-contract";
// Synthetic parameters: intentionally NOT claimed as any published spell stat block.
const rules:RecoveryCircleRules={baseRounds:2,roundsPerLevel:2,maxRounds:16,targetsDivisor:3,rangeFeet:25,pairSpreadFeet:15,fastHealingPerRound:2};
const target=(id:string,distance=10):RecoveryCircleRecipient=>({id,eligibleLiving:true,willing:true,withinLineOfEffect:true,casterDistanceFeet:distance});
test("synthetic limits, duration cap, explicit target order",()=>{
  expect(assessRecoveryCircle(rules,6,[target("a"),target("b")],()=>15)).toEqual({allowed:true,targetIds:["a","b"],rounds:14,fastHealingPerRound:2});
  expect(assessRecoveryCircle(rules,100,[target("a")],()=>0)).toMatchObject({allowed:true,rounds:16});
  expect(assessRecoveryCircle(rules,2,[target("a")],()=>0)).toMatchObject({allowed:false,reason:"invalid-count"});
  expect(assessRecoveryCircle(rules,6,[target("a"),target("a")],()=>0)).toMatchObject({allowed:false,reason:"invalid-count"});
});
test("all pairs, caster range and line of effect, no fallback target",()=>{
  expect(assessRecoveryCircle(rules,9,[target("a"),target("b"),target("c")],(a,b)=>a==="b"&&b==="c"?16:10)).toMatchObject({allowed:false,reason:"invalid-distance"});
  expect(assessRecoveryCircle(rules,6,[target("a",26)],()=>0)).toMatchObject({allowed:false,reason:"invalid-distance"});
  expect(assessRecoveryCircle(rules,6,[target("a"),target("b")],()=>undefined)).toMatchObject({allowed:false,reason:"invalid-distance"});
  for(const key of ["eligibleLiving","willing","withinLineOfEffect"] as const)
    expect(assessRecoveryCircle(rules,6,[{...target("a"),[key]:false}],()=>0)).toMatchObject({allowed:false,reason:"invalid-target"});
  expect(assessRecoveryCircle(rules,6,[],()=>0)).toMatchObject({allowed:false,reason:"invalid-count"});
});
test("reject malformed rules, effective caster level and distances",()=>{
  expect(assessRecoveryCircle({...rules,maxRounds:1},6,[target("a")],()=>0)).toMatchObject({allowed:false,reason:"invalid-rules"});
  expect(assessRecoveryCircle(rules,2.5,[target("a")],()=>0)).toMatchObject({allowed:false,reason:"invalid-level"});
  expect(assessRecoveryCircle(rules,6,[target("a",-2)],()=>0)).toMatchObject({allowed:false,reason:"invalid-distance"});
});
