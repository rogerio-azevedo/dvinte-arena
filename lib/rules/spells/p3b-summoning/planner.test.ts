import {describe,it,expect,vi} from "vitest";
import {isArenaMonsterId} from "@/lib/data/srd/monsters";
import {SUMMON_OPTIONS,SUMMON_SPELL_IDS,spellTier} from "./catalog";
import {confirmSummonStart,confirmSummonCompletion,confirmSummonDespawn,despawnSummon,planSummonStart,completeSummon,expireSummon,interruptSummon,summonPublicPendingStatus,type CastingPlan} from "./planner";
const start=(overrides:Partial<Parameters<typeof confirmSummonStart>[0]>={})=>confirmSummonStart({actionId:"a",encounterId:"e",actorId:"pc",controllerId:"owner",expectedRevision:3,spellId:"summon-natures-ally-iii",optionKey:"wolf",optionTier:1,count:"d4+1",casterLevel:5,casterTurn:4,spellSource:"druid",casterAlignment:"N",divineNoDeity:true,sourceAuthorized:true,componentsAvailable:true,canConcentrate:true,...overrides});
const cells=Array.from({length:20},(_,y)=>Array.from({length:20},(_,x)=>`${x},${y}`)).flat();
const done=(overrides:Partial<Parameters<typeof confirmSummonCompletion>[0]>={})=>confirmSummonCompletion({actionId:"a",encounterId:"e",actorId:"pc",expectedRevision:7,casterTurn:5,uninterrupted:true,concentrationSucceeded:true,casterPosition:{x:0,y:0},width:20,height:20,knownCells:cells,blockedCells:[],occupiedCells:["0,0"],lineOfEffectCells:cells,aquaticCells:[],environmentVerified:true,flatGeometryVerified:true,positions:[{x:1,y:1},{x:2,y:1}],countDie:1,...overrides});
function casting(ctx=start()):CastingPlan{const p=planSummonStart(ctx);expect(p.kind).toBe("casting");if(p.kind!=="casting")throw Error("not casting");return p;}
describe("P3B summon I–III pure selection and lifecycle",()=>{
 it("all source-backed options map to a real base ID or explicit missing variant, all 18 spell IDs, no fabricated substitutes",()=>{
  expect(new Set(SUMMON_SPELL_IDS).size).toBe(18);
  expect(SUMMON_OPTIONS).toHaveLength(253);
  expect(new Set(SUMMON_OPTIONS.map(o=>`${o.family}:${o.tier}:${o.key}`)).size).toBe(253);
  expect(spellTier("summon-monster-vii")).toEqual({family:"monster",tier:7});
  expect(spellTier("summon-monster-x")).toBeNull();
  expect(spellTier("summon-monster-iii")).toEqual({family:"monster",tier:3});
  const counts=SUMMON_OPTIONS.reduce<Record<string,number>>((a,o)=>{a[o.family+o.tier]=(a[o.family+o.tier]??0)+1;return a;},{});
  expect(counts).toEqual({monster1:14,monster2:12,monster3:19,monster4:22,monster5:20,monster6:17,monster7:15,monster8:15,monster9:14,nature1:8,nature2:13,nature3:11,nature4:19,nature5:16,nature6:13,nature7:14,nature8:4,nature9:7});
  const unknown=SUMMON_OPTIONS.filter(o=>o.baseMonsterId&&!isArenaMonsterId(o.baseMonsterId)).map(o=>o.baseMonsterId);
  expect(unknown).toEqual([]);
  expect(planSummonStart(start({spellId:"summon-monster-i",spellSource:"cleric",optionKey:"celestial-dog",optionTier:1,count:"one"}))).toMatchObject({kind:"manual",reason:"exact-monster-variant-not-implemented"});
  expect(planSummonStart(start({spellId:"summon-monster-ii",spellSource:"cleric",optionKey:"lemure",optionTier:2,count:"one"}))).toMatchObject({kind:"manual"});
  expect(planSummonStart(start({optionKey:"satyr",optionTier:3,count:"one"}))).toMatchObject({kind:"manual"});
 });
 it("strict family/tiers/modes, exact one and d3 vs d4+1",()=>{
  expect(planSummonStart(start({count:"d3"}))).toMatchObject({kind:"blocked",reason:"quantity-not-legal"});
  expect(planSummonStart(start({spellId:"summon-natures-ally-i",optionTier:2,optionKey:"bear-black",count:"one"}))).toMatchObject({kind:"blocked",reason:"quantity-not-legal"});
  expect(planSummonStart(start({spellId:"summon-monster-i",optionKey:"wolf",count:"one"}))).toMatchObject({kind:"blocked"});
  const first=casting(start({spellId:"summon-natures-ally-i",count:"one"}));
  expect(completeSummon(first,done({countDie:undefined,positions:[{x:1,y:1}]}))).toMatchObject({kind:"completed",actors:[{sourceMonsterId:"wolf"}]});
  const second=casting(start({spellId:"summon-natures-ally-ii",count:"d3"}));
  expect(completeSummon(second,done({countDie:2}))).toMatchObject({kind:"completed",actors:[{},{}]});
  expect(completeSummon(second,done({countDie:4}))).toMatchObject({kind:"blocked"});
 });
 it("IV–IX lower-list count, class caps and exact alignment domains",()=>{
  // SRD lower-level list permits any preceding list below previous, not just two tiers lower.
  const high=casting(start({spellId:"summon-monster-vii",optionKey:"air-elemental-small",optionTier:3,count:"d4+1",spellSource:"cleric",casterLevel:13}));
  expect(high.option.tier).toBe(3);
  expect(completeSummon(high,done({countDie:1}))).toMatchObject({kind:"completed",actors:[{sourceMonsterId:"air-elemental-small"},{sourceMonsterId:"air-elemental-small"}]});
  expect(planSummonStart(start({spellId:"summon-monster-vii",optionKey:"air-elemental-small",optionTier:3,count:"d3",spellSource:"cleric"}))).toMatchObject({kind:"blocked",reason:"quantity-not-legal"});
  expect(planSummonStart(start({spellId:"summon-monster-vii",optionKey:"air-elemental-small",optionTier:3,count:"d4+1",spellSource:"bard"}))).toMatchObject({kind:"blocked",reason:"not-on-list"});
  expect(planSummonStart(start({spellId:"summon-natures-ally-v",optionKey:"wolf",optionTier:1,count:"d4+1",spellSource:"ranger"}))).toMatchObject({kind:"blocked",reason:"not-on-list"});
  expect(casting(start({spellId:"summon-natures-ally-iv",optionKey:"wolf",optionTier:1,count:"d4+1",spellSource:"domain:animal"})).spellId).toBe("summon-natures-ally-iv");
  expect(planSummonStart(start({spellId:"summon-natures-ally-ix",optionKey:"wolf",optionTier:1,count:"d4+1",spellSource:"domain:animal"}))).toMatchObject({kind:"blocked",reason:"not-on-list"});
  const dom={spellId:"summon-monster-ix" as const,optionKey:"air-elemental-elder",optionTier:9 as const,count:"one" as const,spellSource:"domain:law" as const,casterLevel:17};
  expect(planSummonStart(start(dom))).toMatchObject({kind:"blocked",reason:"alignment-domain-mismatch"});
  expect(casting(start({...dom,casterAlignment:"LB"})).option.descriptors).toEqual(["air"]);
  expect(planSummonStart(start({spellId:"summon-natures-ally-vii",optionKey:"pixie-sleep-arrows",optionTier:7,count:"one"}))).toMatchObject({kind:"manual"});
  expect(planSummonStart(start({spellId:"summon-natures-ally-vii",optionKey:"pixie-sleep-memory-arrows",optionTier:7,count:"one"}))).toMatchObject({kind:"blocked"});
  expect(planSummonStart(start({spellId:"summon-monster-viii",optionKey:"celestial-triceratops",optionTier:8,count:"one",spellSource:"cleric"}))).toMatchObject({kind:"manual"});
  expect(planSummonStart(start({spellId:"summon-natures-ally-ix",optionKey:"celestial-charger-7th-level-cleric",optionTier:9,count:"one"}))).toMatchObject({kind:"manual"});
 });
 it("elemental and template descriptors are source-backed, no guessed wind/fire from attack names",()=>{
  const descriptors=(family:string,tier:number,key:string)=>SUMMON_OPTIONS.find(o=>o.family===family&&o.tier===tier&&o.key===key)?.descriptors;
  expect(descriptors("monster",4,"ice-mephit")).toEqual(["air"]);
  expect(descriptors("monster",4,"steam-mephit")).toEqual(["fire"]);
  expect(descriptors("monster",6,"bralani")).toEqual(["chaos","good"]);
  expect(descriptors("monster",8,"hellcat")).toEqual(["law","evil"]);
  expect(descriptors("nature",4,"flamebrother-salamander")).toEqual(["evil","fire"]);
  expect(descriptors("nature",4,"juvenile-tojanida")).toEqual(["water"]);
  expect(descriptors("nature",7,"djinni")).toEqual(["good","air"]);
 });
 it("divine alignment, deity and progression source fail closed; no celestial substitution",()=>{
  const opposite=start({spellId:"summon-monster-i",spellSource:"cleric",casterAlignment:"CB",optionKey:"fiendish-dire-rat",count:"one"});
  expect(planSummonStart(opposite)).toMatchObject({kind:"blocked",reason:"opposed-descriptor"});
  const deity=start({spellId:"summon-monster-i",spellSource:"cleric",casterAlignment:"N",deityAlignment:"CB",divineNoDeity:false,optionKey:"fiendish-dire-rat",count:"one"});
  expect(planSummonStart(deity)).toMatchObject({kind:"blocked",reason:"opposed-descriptor"});
  expect(planSummonStart(start({divineNoDeity:false}))).toMatchObject({kind:"manual"});
  expect(planSummonStart(start({spellSource:"wizard"}))).toMatchObject({kind:"blocked",reason:"not-on-list"});
  expect(planSummonStart(start({sourceAuthorized:false}))).toMatchObject({kind:"blocked"});
 });
 it("cannot forge unsealed outcomes, no RNG, source/turn/identity stable, exact count",()=>{
  const raw=structuredClone(start());expect(planSummonStart(raw)).toMatchObject({kind:"blocked"});
  const p=casting();expect(Object.isFrozen(p)).toBe(true);
  expect(p).toMatchObject({completionCasterTurn:5,rangeFeet:35,executable:false});
  expect(completeSummon(structuredClone(p),done())).toMatchObject({kind:"blocked",reason:"unconfirmed-casting-plan"});
  expect(completeSummon(p,structuredClone(done()))).toMatchObject({kind:"blocked",reason:"unconfirmed-host-outcome"});
  expect(completeSummon(p,done({actorId:"intruder"}))).toMatchObject({kind:"blocked",reason:"wrong-occurrence"});
  expect(completeSummon(p,done({casterTurn:4}))).toMatchObject({kind:"blocked",reason:"not-completion-boundary"});
  expect(completeSummon(p,done({countDie:0}))).toMatchObject({kind:"blocked"});
  const spy=vi.spyOn(Math,"random");
  const result=completeSummon(p,done());
  expect(result.kind).toBe("completed");
  if(result.kind!=="completed")throw Error("failed");
  expect(spy).not.toHaveBeenCalled();spy.mockRestore();
  expect(result.actors).toHaveLength(2);
  expect(result.actors[0]).toMatchObject({sourceMonsterId:"wolf",temporary:true,companion:false,ownerActorId:"pc",controllerId:"owner",initiativePolicy:"act-on-caster-turn-not-extra-roll",cannotSummon:true,cannotTeleportOrPlanarTravel:true,awardsXP:false,dropsLoot:false,persistentInventory:false});
  expect(result.actors[0]!.id).not.toBe(result.actors[1]!.id);
  expect(result.expiresBeforeCasterTurn).toBe(10);
  expect(completeSummon(result,done())).toBe(result);
  const reloaded=JSON.parse(JSON.stringify(result));
  expect(completeSummon(reloaded,done())).toBe(reloaded);
  expect(expireSummon(result,9)).toBe(result);
  const expired=expireSummon(result,10);expect(expired.kind).toBe("expired");
  expect(completeSummon(expired,done())).toBe(expired);
 });
 it("slain temporary creature despawns alone, no XP/loot or independent global item, repeated death no-op",()=>{
  const plan=completeSummon(casting(),done());if(plan.kind!=="completed")throw Error("not completed");
  const fact=confirmSummonDespawn({actionId:"a",encounterId:"e",ownerActorId:"pc",reason:"banished",temporaryActorId:plan.actors[0]!.id,hostAuthorized:true});
  const next=despawnSummon(plan,fact);if(next.kind!=="completed")throw Error("not remaining");
  expect(next.actors).toHaveLength(1);expect(next.despawnedActorIds).toEqual([plan.actors[0]!.id]);
  expect(despawnSummon(next,fact)).toBe(next);
  const dismissed=despawnSummon(next,confirmSummonDespawn({actionId:"a",encounterId:"e",ownerActorId:"pc",reason:"dismissed",hostAuthorized:true}));
  expect(dismissed).toMatchObject({kind:"expired",despawnedActorIds:plan.actors.map(a=>a.id)});
 });
 it("interruption/failed concentration grants no occurrence; no reset or fake roll",()=>{
  const p=casting(), interrupted=completeSummon(p,done({concentrationSucceeded:false}));
  expect(interrupted.kind).toBe("interrupted");
  if(interrupted.kind!=="interrupted")throw Error("not interrupted");
  expect(completeSummon(interrupted,done())).toBe(interrupted);
  expect(interruptSummon(interrupted)).toBe(interrupted);
 });
 it("host placement verifies range, visibility, line of effect, occupancy, separation, size and environment",()=>{
  const p=casting();
  expect(completeSummon(p,done({knownCells:[]}))).toMatchObject({kind:"blocked"});
  expect(completeSummon(p,done({lineOfEffectCells:[]}))).toMatchObject({kind:"blocked"});
  expect(completeSummon(p,done({occupiedCells:["1,1"]}))).toMatchObject({kind:"blocked"});
  expect(completeSummon(p,done({positions:[{x:1,y:1},{x:1,y:1}]}))).toMatchObject({kind:"blocked"});
  expect(completeSummon(p,done({casterPosition:{x:5,y:5},positions:[{x:0,y:5},{x:10,y:5}]}))).toMatchObject({kind:"blocked",reason:"summons-too-far-apart"});
  expect(completeSummon(p,done({positions:[{x:1,y:1},{x:15,y:15}]}))).toMatchObject({kind:"blocked",reason:"invalid-range"});
  expect(completeSummon(p,done({flatGeometryVerified:false}))).toMatchObject({kind:"manual"});
  const aquatic=casting(start({optionKey:"porpoise",spellId:"summon-natures-ally-i",count:"one"}));
  expect(completeSummon(aquatic,done({positions:[{x:1,y:1}],countDie:undefined}))).toMatchObject({kind:"blocked",reason:"unsupported-habitat"});
  expect(completeSummon(aquatic,done({positions:[{x:1,y:1}],countDie:undefined,aquaticCells:cells}))).toMatchObject({kind:"completed"});
  expect(summonPublicPendingStatus(p)).toEqual(summonPublicPendingStatus(completeSummon(p,done({blockedCells:["1,1"]}))));
 });
});
