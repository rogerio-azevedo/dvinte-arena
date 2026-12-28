import {expect,test} from "vitest";
import {generateCharacter} from "@/lib/game/generate-character";
import {initialHeroVitals} from "@/lib/game/gm-campaign/engine";
import type {ActiveEffect,CharacterBuild} from "@/lib/rules/types";
import {planSanctifiedClock,settleSanctifiedClock,type ClockMember} from "./contract";
const timestamp="2026-12-27T20:00:00Z";
const scope={scopeId:"synthetic-story",revision:12,elapsedSeconds:120,commandId:"advance-12"};
function fixture(){
 const caster:CharacterBuild={...generateCharacter({classId:"cleric",level:13,seed:802,raceId:"human"}),id:"caster",baseScores:{str:10,dex:10,con:14,int:10,wis:20,cha:14},grimoire:{preparedSpells:{"cleric:4":["luminous-armor-greater"]},revision:1}};
 const target:CharacterBuild={...generateCharacter({classId:"fighter",level:13,seed:803,raceId:"human"}),id:"target"};
 const casterVitals=initialHeroVitals(caster,timestamp);casterVitals.currentHp=19;casterVitals.abilityDamage={str:1};casterVitals.spentPreparedEntryIds=["exact-spent"];
 const targetVitals=initialHeroVitals(target,timestamp);targetVitals.currentHp=17;
 const effect:ActiveEffect={id:"cast-luminous",sourceActorId:caster.id,effectSpecId:"spell:luminous-armor-greater",appliedRound:1,conditions:[],durationKind:"hours",remainingSeconds:60,durationSeconds:46800,armorBonus:8,meleeAttackerPenalty:-4,sacrificeOnEnd:{ability:"str",dice:"1d3"}};
 targetVitals.activeEffects=[effect];
 const members:ClockMember[]=[{build:caster,vitals:casterVitals},{build:target,vitals:targetVitals}];
 return {members,effect,casterVitals,targetVitals};
}
const base={currentRevision:12,settledCommandIds:[],timestamp,effectiveMaxHpSnapshot:false};
function planned(members:ClockMember[]){
 const result=planSanctifiedClock(scope,members);
 if(!result.ok)throw Error(result.reason);
 return result.due;
}
test("authority plan detects exact expiry on ally, damages actual caster, no HP/slot/drain mutation",()=>{
 const f=fixture();const original=structuredClone(f.members);const due=planned(f.members);
 expect(due).toHaveLength(1);expect(due[0]).toMatchObject({targetId:"target",casterId:"caster",dueAfterSeconds:60,dice:"1d3"});
 const outcome=settleSanctifiedClock(scope,f.members,{...base,receipts:[{receiptId:due[0].receiptId,face:3,authority:"resolved-host-roll"}]});
 if(!outcome||outcome==="already-settled")throw Error("settlement");
 expect(outcome.vitals.caster.abilityDamage).toEqual({str:4});
 expect(outcome.vitals.caster.currentHp).toBe(19);expect(outcome.vitals.target.currentHp).toBe(17);
 expect(outcome.vitals.caster.spentPreparedEntryIds).toEqual(["exact-spent"]);
 expect(outcome.vitals.target.activeEffects).toEqual([]);
 expect(outcome.vitals.target.abilityDamage?.str??0).toBe(0);
 expect(outcome.events).toMatchObject([{receiptId:due[0].receiptId,rolled:3,applied:3,casterId:"caster",targetId:"target"}]);
 expect(f.members).toEqual(original);
 const next=f.members.map(m=>({...m,vitals:outcome.vitals[m.build.id]}));
 expect(settleSanctifiedClock(scope,next,{...base,settledCommandIds:[scope.commandId],receipts:[]})).toBe("already-settled");
 expect(planned(next)).toEqual([]);
});
test("reject stale/missing/duplicate receipt, missing source, and no expiry before clock boundary",()=>{
 const f=fixture();const due=planned(f.members);
 const receipt={receiptId:due[0].receiptId,face:2 as const,authority:"resolved-host-roll" as const};
 expect(settleSanctifiedClock(scope,f.members,{...base,currentRevision:13,receipts:[receipt]})).toBeNull();
 expect(settleSanctifiedClock(scope,f.members,{...base,receipts:[]})).toBeNull();
 expect(settleSanctifiedClock(scope,f.members,{...base,receipts:[receipt,receipt]})).toBeNull();
 expect(planSanctifiedClock({...scope,elapsedSeconds:59},f.members)).toEqual({ok:true,due:[]});
 expect(planSanctifiedClock(scope,[f.members[1]])).toEqual({ok:false,reason:"legacy"});
});
test("self expiry and STR zero uses canonical paralysis/helpless; dead caster no charge",()=>{
 const f=fixture();f.targetVitals.activeEffects=[];f.casterVitals.activeEffects=[{...f.effect}];
 f.casterVitals.abilityDamage={str:9};
 const due=planned(f.members);const result=settleSanctifiedClock(scope,f.members,{...base,effectiveMaxHpSnapshot:true,receipts:[{receiptId:due[0].receiptId,face:3,authority:"resolved-host-roll"}]});
 if(!result||result==="already-settled")throw Error("settlement");
 expect(result.vitals.caster.conditions).toEqual(expect.arrayContaining(["paralyzed","helpless"]));
 expect(result.vitals.caster.currentHp).toBe(19);
 f.casterVitals.currentHp=-10;f.casterVitals.conditions=["dead"];
 const dead=settleSanctifiedClock(scope,f.members,{...base,receipts:[]});
 if(!dead||dead==="already-settled")throw Error("dead settlement");
 expect(dead.events).toEqual([]);
 expect(dead.vitals.caster.abilityDamage).toEqual({str:9});
});

test("Story shared advanceJourneyGameTime persists real deterministic d3, clock and receipt together, replay/reload keeps once", async()=>{
 const {advanceJourneyGameTime}=await import("../journey-resources");
 const {createInitialCampaignSave,parseCampaignSave}=await import("../storage");
 const f=fixture();
 const party=f.members.map(m=>({...generateCharacter({classId:m.build.classId,level:13,seed:m.build.id==="caster"?1302:1301}),id:m.build.id}));
 const save={...createInitialCampaignSave(party,timestamp),partyVitals:Object.fromEntries(f.members.map(m=>[m.build.id,m.vitals]))};
 const before=structuredClone(save);
 const input={ledgerKey:"travel:luminous",summaryPt:"Marcha"};
 const first=advanceJourneyGameTime(save,120,timestamp,input);
 expect(first.journeyClock?.elapsedSeconds).toBe(120);
 const damage=first.partyVitals?.caster?.abilityDamage?.str??0;
 expect(damage).toBeGreaterThanOrEqual(2);expect(damage).toBeLessThanOrEqual(4);
 expect(first.partyVitals?.target?.activeEffects).toEqual([]);
 expect(first.partyVitals?.target?.currentHp).toBe(17);
 expect(first.partyVitals?.caster?.spentPreparedEntryIds).toEqual(["exact-spent"]);
 const logs=first.journeyResources?.ledger.filter(e=>e.key.startsWith("sanctified:"))??[];
 expect(logs).toHaveLength(1);expect(logs[0]).toMatchObject({atSeconds:60});
 expect(logs[0].summaryPt).toContain(`1d3 = ${damage-1}`);
 expect(advanceJourneyGameTime(save,120,"2026-12-28T10:00:00Z",input).partyVitals?.caster?.abilityDamage?.str).toBe(damage);
 const reloaded=parseCampaignSave(JSON.stringify(first)).save;
 expect(reloaded.partyVitals?.caster?.abilityDamage?.str).toBe(damage);
 expect(advanceJourneyGameTime(reloaded,120,timestamp,input)).toBe(reloaded);
 expect(save).toEqual(before);
 // Hidden authority metadata must not be logged through public Story ledger.
 f.effect.sourceHiddenFromPlayers=true;
 expect(()=>advanceJourneyGameTime(save,120,timestamp,input)).toThrow(/revisão do Mestre/);
});

test("Story clock preserves whole-hour nonlethal recovery even splitting at spell expiry",async()=>{
 const {advanceJourneyGameTime}=await import("../journey-resources");
 const {createInitialCampaignSave}=await import("../storage");
 const f=fixture();f.casterVitals.nonlethalDamage=20;
 const party=f.members.map(m=>({...generateCharacter({classId:m.build.classId,level:13,seed:m.build.id==="caster"?1302:1301}),id:m.build.id}));
 const save={...createInitialCampaignSave(party,timestamp),partyVitals:Object.fromEntries(f.members.map(m=>[m.build.id,m.vitals]))};
 const result=advanceJourneyGameTime(save,3600,timestamp,{ledgerKey:"travel:hour"});
 expect(result.partyVitals?.caster?.nonlethalDamage).toBe(7);
 expect(result.partyVitals?.caster?.currentHp).toBe(19);
});

test("interrupted rest resolves exact sacrifice once, no rest healing/recharge; complete rest refuses unverified chronology",async()=>{
 const {createInitialCampaignSave,parseCampaignSave}=await import("../storage");
 const {applyInterruptedRestElapsedTime,applyCompletedJourneyRest,previewJourneyRest}=await import("../rest");
 const f=fixture();const party=f.members.map(m=>({...generateCharacter({classId:m.build.classId,level:13,seed:m.build.id==="caster"?1302:1301}),id:m.build.id}));
 const save={...createInitialCampaignSave(party,timestamp),partyVitals:Object.fromEntries(f.members.map(m=>[m.build.id,m.vitals]))};
 const plan={mode:"night-8h" as const,ledgerKey:"rest:night",includeSpellPreparation:false};
 const before=structuredClone(save);
 expect(previewJourneyRest(save,plan).warnings.join(" ")).toMatch(/sacrifício de FOR/i);
 expect(()=>applyCompletedJourneyRest(save,{...plan,watchShiftCount:2},timestamp)).toThrow(/recursos preservados/);
 const rested=applyCompletedJourneyRest(save,plan,timestamp).save;
 const restDamage=rested.partyVitals?.caster?.abilityDamage?.str??0;
 expect(restDamage).toBeGreaterThanOrEqual(1);expect(restDamage).toBeLessThanOrEqual(3);
 expect(rested.partyVitals?.target?.activeEffects).toEqual([]);
 const restLog=rested.journeyResources?.ledger.filter(e=>e.key.startsWith("sanctified:"))??[];
 expect(restLog).toHaveLength(1);
 // Exactly the newly accrued damage remains; the one preexisting point heals.
 expect(restLog[0].summaryPt).toContain(`1d3 = ${restDamage}`);
 expect(applyCompletedJourneyRest(parseCampaignSave(JSON.stringify(rested)).save,plan,timestamp).save.partyVitals?.caster?.abilityDamage?.str).toBe(restDamage);
 expect(save).toEqual(before);
 const after=applyInterruptedRestElapsedTime(save,1,"rest:interrupt",timestamp);
 expect(after.journeyClock?.elapsedSeconds).toBe(60);
 expect(after.partyVitals?.caster?.currentHp).toBe(19);
 expect(after.partyVitals?.caster?.spentPreparedEntryIds).toEqual(["exact-spent"]);
 expect(after.partyVitals?.caster?.abilityDamage?.str).toBeGreaterThan(1);
 expect(after.partyVitals?.target?.activeEffects).toEqual([]);
 const restored=parseCampaignSave(JSON.stringify(after)).save;
 expect(applyInterruptedRestElapsedTime(restored,1,"rest:interrupt",timestamp)).toBe(restored);
 const full=applyCompletedJourneyRest(restored,plan,timestamp).save;
 // This is a *subsequent* verified full night; normal pre-existing damage recovery remains.
 expect(full.partyVitals?.caster?.abilityDamage?.str??0).toBe((restored.partyVitals?.caster?.abilityDamage?.str??0)-1);
});
