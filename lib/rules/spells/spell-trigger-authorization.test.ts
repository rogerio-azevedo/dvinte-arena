import { describe,expect,it } from "vitest";
import type { CombatConsumable } from "../types";
import {adjudicateSpellTrigger,exactCombatConsumable,preflightHellfireEnlarge,preflightSpellTrigger,type SpellTriggerHostWitness,type SpellTriggerRequest} from "./spell-trigger-authorization";

const wand:CombatConsumable={instanceId:"wand-a",itemId:"wand-magic-missile-5th",kind:"wand",namePt:"Varinha",spellId:"magic-missile",casterLevel:5,charges:3,maxCharges:50};
const other={...wand,instanceId:"wand-b"};
const request:SpellTriggerRequest={runId:"training-run",actorId:"pc",ownerId:"owner",instanceId:"wand-a",itemId:wand.itemId};
const witness:SpellTriggerHostWitness={runId:request.runId,actorId:request.actorId,ownerId:request.ownerId,heldInstanceId:request.instanceId,identified:true,verifiedCatalogItemId:wand.itemId,verifiedSpellId:wand.spellId!,verifiedCasterLevel:5,spellListKeys:[],warlockClassLevel:4,umdRanks:1,umdModifier:10,gameSeconds:100,unavailableUntilByInstance:{}};
const pre=(overrides:Partial<SpellTriggerHostWitness>={},method:Parameters<typeof preflightSpellTrigger>[3]="umd-roll")=>preflightSpellTrigger([wand,other],{...witness,...overrides},request,method);
describe("private spell-trigger preflight",()=>{
 it("exact identity never falls back to another identical catalog item; rejects duplicates, zero and mismatches",()=>{
  expect(exactCombatConsumable([wand,other],"wand-a",wand.itemId)).toBe(wand);
  expect(exactCombatConsumable([other],"wand-a",wand.itemId)).toBeNull();
  expect(exactCombatConsumable([{...wand,charges:0},other],"wand-a",wand.itemId)).toBeNull();
  expect(exactCombatConsumable([wand,{...wand}],"wand-a",wand.itemId)).toBeNull();
  expect(exactCombatConsumable([wand],"wand-a","wand-other")).toBeNull();
 });
 it.each([{ownerId:"another"},{actorId:"another"},{runId:"another"},{heldInstanceId:"wand-b"},{identified:false},{verifiedCatalogItemId:"wrong"},{verifiedSpellId:"wrong"},{verifiedCasterLevel:4}])("fails closed on unverified witness %j",overrides=>expect(pre(overrides)).toBeNull());
 it("allows spell-list trigger independently from UMD or preparation; never assumes warlock invocations count as spell list",()=>{
  expect(pre({umdRanks:0,spellListKeys:["wizard"]},"spell-list")).not.toBeNull();
  expect(adjudicateSpellTrigger(pre({spellListKeys:["wizard"]},"spell-list")!)).toEqual({authorized:true});
  expect(pre({spellListKeys:["warlock"]},"spell-list")).toBeNull();
  expect(pre({umdRanks:0})).toBeNull();
 });
 it("UMD DC20: dice canonical, not natural auto-failure/success; failed natural 1 lock applies only exact instance",()=>{
  expect(adjudicateSpellTrigger(pre()!,9)).toEqual({authorized:false});
  expect(adjudicateSpellTrigger(pre()!,10)).toEqual({authorized:true});
  expect(adjudicateSpellTrigger(pre()!,1)).toEqual({authorized:false,lockUntil:86500});
  expect(adjudicateSpellTrigger(pre({umdModifier:19})!,1)).toEqual({authorized:true});
  expect(adjudicateSpellTrigger(pre({umdModifier:-1})!,20)).toEqual({authorized:false});
  expect(adjudicateSpellTrigger(pre()!,0)).toBeNull();
  expect(adjudicateSpellTrigger(pre()!,21)).toBeNull();
  expect(pre({unavailableUntilByInstance:{"wand-a":86500}})).toBeNull();
  expect(pre({unavailableUntilByInstance:{"wand-b":86500}})).not.toBeNull();
  expect(pre({gameSeconds:86500,unavailableUntilByInstance:{"wand-a":86500}})).not.toBeNull();
 });
 it("Take 10 requires native Warlock 4, voluntary mode and sufficient trained modifier",()=>{
  expect(pre({warlockClassLevel:3},"umd-take10")).toBeNull();
  expect(pre({umdRanks:0},"umd-take10")).toBeNull();
  expect(adjudicateSpellTrigger(pre({},"umd-take10")!)).toEqual({authorized:true});
  expect(adjudicateSpellTrigger(pre({umdModifier:9},"umd-take10")!)).toEqual({authorized:false});
  expect(adjudicateSpellTrigger(pre({},"umd-take10")!,20)).toBeNull();
 });
 it("Enlarge preflight uses actual CL and doubles legal variable range; never debits charges/swift/daily use",()=>{
  const e=pre()!; const state={realHellfireLevel:2,remaining:1,swiftAvailable:true,antimagic:false};
  const before=JSON.stringify({wand,other,state,witness});
  const result=preflightHellfireEnlarge(e,state);
  expect(result).not.toBeNull();expect(result!.enlargedRangeFeet).toBe(result!.normalRangeFeet*2);expect(result!.normalRangeFeet).toBe(150);
  expect(preflightHellfireEnlarge(e,{...state,realHellfireLevel:1})).toBeNull();
  expect(preflightHellfireEnlarge(e,{...state,remaining:0})).toBeNull();
  expect(preflightHellfireEnlarge(e,{...state,swiftAvailable:false})).toBeNull();
  expect(preflightHellfireEnlarge(e,{...state,antimagic:true})).toBeNull();
  expect(preflightHellfireEnlarge({...e,item:{...e.item,spellId:"cure-light-wounds"}},state)).toBeNull();
  expect(JSON.stringify({wand,other,state,witness})).toEqual(before);
 });
});
