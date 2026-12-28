import { describe, expect, it } from "vitest";
import { admitTemplateSmite, resolveTemplateSmiteAttempt, type ResolvedSmiteAttempt } from "./template-smite";
const admit=(template:"celestial"|"fiendish"="celestial",hitDice=1)=>admitTemplateSmite({occurrenceId:"summon-1",actorId:"dog-1",template,verifiedTemplate:true,hitDice})!;
const attempt:ResolvedSmiteAttempt={occurrenceId:"summon-1",actorId:"dog-1",attemptId:"atk-1",declaration:"template-smite",actionKind:"normal-melee",resolution:"hit",targetAlignment:"LM",authorized:true};
describe("private template Smite contract",()=>{
 it("requires verified admission and positive integer HD",()=>{
  for(const hitDice of [0,-1,1.5,NaN]) expect(admitTemplateSmite({occurrenceId:"x",actorId:"y",template:"celestial",verifiedTemplate:true,hitDice})).toBeNull();
  expect(admitTemplateSmite({occurrenceId:"x",actorId:"y",template:"celestial",verifiedTemplate:false,hitDice:1})).toBeNull();
 });
 it("adds exact HD, max20, and never CAR/attack bonus",()=>{
  for(const [hd,damage] of [[1,1],[6,6],[20,20],[25,20]]) expect(resolveTemplateSmiteAttempt(admit("celestial",hd),attempt)).toMatchObject({kind:"spent",attackBonus:0,extraDamage:damage,next:{remaining:0}});
 });
 it("requires canonical opposite alignment, independent of creature type",()=>{
  for(const alignment of ["LB","NB","CB","LN","N","CN","evil","NE",undefined,null]) expect(resolveTemplateSmiteAttempt(admit(),{...attempt,targetAlignment:alignment})).toMatchObject({kind:"denied",next:{remaining:1},extraDamage:0});
  for(const targetAlignment of ["LM","NM","CM"]) expect(resolveTemplateSmiteAttempt(admit(),{...attempt,targetAlignment}).kind).toBe("spent");
  for(const targetAlignment of ["LB","NB","CB"]) expect(resolveTemplateSmiteAttempt(admit("fiendish"),{...attempt,targetAlignment}).kind).toBe("spent");
 });
 it("rejects invalid host action, unresolved attempts, other summon and third actor",()=>{
  for(const delta of [{authorized:false},{resolution:"unresolved"},{actionKind:"other"},{actorId:"other"},{occurrenceId:"other"},{attemptId:""}] as Partial<ResolvedSmiteAttempt>[]) expect(resolveTemplateSmiteAttempt(admit(),{...attempt,...delta})).toMatchObject({kind:"denied",next:{remaining:1},extraDamage:0});
 });
 it("spends on valid resolved miss; never spends or damages twice even after reload",()=>{
  const original=admit();const miss=resolveTemplateSmiteAttempt(original,{...attempt,resolution:"miss"});
  expect(miss).toMatchObject({kind:"spent",extraDamage:0,next:{remaining:0,spentAttemptId:"atk-1"}});
  expect(original.remaining).toBe(1);
  const persisted=JSON.parse(JSON.stringify(miss.next));
  expect(resolveTemplateSmiteAttempt(persisted,attempt)).toMatchObject({kind:"replayed",extraDamage:0});
  expect(resolveTemplateSmiteAttempt(persisted,{...attempt,attemptId:"atk-2"})).toMatchObject({kind:"denied",extraDamage:0});
  expect(resolveTemplateSmiteAttempt(admit(),attempt).kind).toBe("spent");
 });
});
