import { describe, expect, test } from "vitest";
import { resolveMonsterToken } from "@/lib/minis/kaykit";
import { buildPilotRoster } from "./party";
import { adaptiveMonster, DEFAULT_CAMPAIGN_SETTINGS, DIFFICULTIES } from "./adaptive";
import { buildCampaignChapterCombat, planCampaignEncounter, validateEncounterLayout } from "./encounter";
import { CHAPTER03_JOURNEY } from "./ch03";
import { FIRST_CHAPTER_ID, getCampaignChapter } from "./valdoria";
import { advanceJourneyEncounter, advanceJourneyScene, chooseJourneyOption, journeyProgress, journeyStage, skipOptionalEncounter } from "./journey";
import { createInitialCampaignSave, configureCampaign, finishChapterScreen, openChapterIntro, parseCampaignSave, restartChapterFromCheckpoint, resumeCampaignProgress, returnToCampaignOverview, startChapterCombat, updateActiveCombat } from "./storage";
import type { CampaignSaveV1 } from "./types";

const CH2="ch02-moinho-abandonado", CH3="ch03-minas-de-cobre";
const ch3=getCampaignChapter(CH3)!;
const reload=(s:CampaignSaveV1)=>parseCampaignSave(JSON.stringify(s)).save;
function win(s:CampaignSaveV1) {
 return updateActiveCombat(s,{...s.activeCombat!,status:"party_won",combatants:s.activeCombat!.combatants.map(c=>c.team==="monsters"?{...c,hp:0,conditions:["dead"]}:c)});
}
function lose(s:CampaignSaveV1){return updateActiveCombat(s,{...s.activeCombat!,status:"party_lost"});}
function priorSave(adaptive=false){
 let s=createInitialCampaignSave();
 if(adaptive) s=configureCampaign(s,{...DEFAULT_CAMPAIGN_SETTINGS,difficulty:"heroic",startingLevel:3});
 s=finishChapterScreen(win(startChapterCombat(s,FIRST_CHAPTER_ID)));
 s=openChapterIntro(s,CH2);
 s=advanceJourneyScene(advanceJourneyEncounter(win(startChapterCombat(advanceJourneyScene(s)))));
 s=chooseJourneyOption(s,"decline");
 return finishChapterScreen(advanceJourneyEncounter(win(startChapterCombat(s))));
}
function choice(s:CampaignSaveV1){
 return advanceJourneyEncounter(win(startChapterCombat(advanceJourneyScene(openChapterIntro(s,CH3)))));
}
describe("Chapter 3 copper mines",()=>{
 test("initial lock, prior V1 save unlock, truce avoids encounter and produces no fictitious XP",()=>{
   const fresh=createInitialCampaignSave();
   expect(openChapterIntro(fresh,CH3)).toBe(fresh);
   const old=reload(priorSave());
   expect(old.completedChapterIds).toEqual([FIRST_CHAPTER_ID,CH2]);
   expect(old.settings).toBeUndefined();
   let s=choice(old);
   const priorLedger=structuredClone(s.journeys![CH2]);
   const party=structuredClone(s.party);
   expect(journeyStage(s)?.id).toBe("copper-parley");
   s=reload(chooseJourneyOption(s,"truce"));
   expect(journeyStage(s)?.id).toBe("copper-safe-passage");
   expect(journeyProgress(s)?.events).toContain("copper-truce");
   expect(s.party).toEqual(party);
   expect(Object.keys(journeyProgress(s)!.rewards)).toEqual(["valdoria-ch03-patrol"]);
   s=startChapterCombat(advanceJourneyScene(s));
   expect(s.checkpoint?.plan?.adaptive?.difficulty).toBe("adventurer");
   expect(s.activeCombat?.combatants.some(c=>c.miniId==="guardiao-kobold")).toBe(true);
   const cp=structuredClone(s.checkpoint);
   const overview=returnToCampaignOverview(s);
   expect(openChapterIntro(overview,CH2)).toBe(overview);
   s=resumeCampaignProgress(reload(overview));
   expect(s.checkpoint).toEqual(cp);
   const won=win(s);
   expect(updateActiveCombat(won,won.activeCombat!)).toBe(won);
   s=finishChapterScreen(advanceJourneyEncounter(reload(won)));
   expect(s.completedChapterIds).toEqual([FIRST_CHAPTER_ID,CH2,CH3]);
   expect(s.journeys![CH2]).toEqual(priorLedger);
   expect(Object.keys(journeyProgress(s)!.rewards)).toHaveLength(2);
   expect(finishChapterScreen(s)).toBe(s);
   expect(resumeCampaignProgress(reload(s)).phase).toBe("chapter_complete");
 });
 test("confrontation retry freezes plan, grants unique reward, then completes three encounters",()=>{
   let s=startChapterCombat(chooseJourneyOption(choice(priorSave(true)),"force"));
   expect(journeyStage(s)?.id).toBe("copper-ronda");
   const plan=structuredClone(s.checkpoint!.plan);
   const previous=structuredClone(s.party);
   s=restartChapterFromCheckpoint(reload(lose(s)));
   expect(s.checkpoint?.plan).toEqual(plan);
   expect(s.party).toEqual(previous);
   s=reload(win(s));
   expect(journeyProgress(s)?.events).toContain("copper-ronda-won");
   expect(Object.keys(journeyProgress(s)!.rewards)).toHaveLength(2);
   expect(skipOptionalEncounter(s)).toBe(s);
   s=startChapterCombat(advanceJourneyEncounter(s));
   expect(s.checkpoint!.plan!.adaptive!.difficulty).toBe("heroic");
   s=restartChapterFromCheckpoint(reload(lose(s)));
   s=finishChapterScreen(advanceJourneyEncounter(win(s)));
   expect(s.completedChapterIds).toContain(CH3);
   expect(Object.keys(journeyProgress(s)!.rewards)).toHaveLength(3);
 });
 test("defeat then retreat converges without optional reward or loss of previous loot",()=>{
   let s=startChapterCombat(chooseJourneyOption(choice(priorSave()),"force"));
   const party=structuredClone(s.party);
   s=reload(skipOptionalEncounter(lose(s)));
   expect(journeyStage(s)?.id).toBe("copper-retreat");
   expect(journeyProgress(s)?.events).toContain("copper-ronda-retreated");
   expect(s.party).toEqual(party);
   expect(Object.keys(journeyProgress(s)!.rewards)).toHaveLength(1);
   s=finishChapterScreen(advanceJourneyEncounter(win(startChapterCombat(advanceJourneyScene(s)))));
   expect(s.completedChapterIds).toContain(CH3);
   expect(Object.keys(journeyProgress(s)!.rewards)).toHaveLength(2);
 });
 test("all difficulties 1/3/10/20 × 1/4/6 preserve kobold identity, maps and guard art",()=>{
   for(const stage of CHAPTER03_JOURNEY.stages) if(stage.kind==="encounter"){
     expect(validateEncounterLayout(stage.encounter)).toEqual({valid:true,errors:[]});
     for(const level of [1,3,10,20]) for(const size of [1,4,6]){
       const party=buildPilotRoster(level).slice(0,size);
       const plans=DIFFICULTIES.map(d=>planCampaignEncounter(ch3,party,1,stage.encounter,{...DEFAULT_CAMPAIGN_SETTINGS,difficulty:d.id,startingLevel:level}));
       const spent=plans.map(p=>p.adaptive!.spent);
       expect(spent).toEqual([...spent].sort((a,b)=>a-b));
       for(const plan of plans){
         expect(plan.units.every(u=>u.templateId==="kobold-1st-level-warrior" && !!resolveMonsterToken(u.miniId??u.templateId))).toBe(true);
         const combat=buildCampaignChapterCombat({chapter:ch3,party,encounter:stage.encounter,planOverride:plan}).combat;
         if(stage.id==="copper-guardian"){
           const guardian=combat.combatants.find(c=>c.miniId==="guardiao-kobold")!;
           expect(guardian.cr).toBeGreaterThanOrEqual(1);
           expect(guardian.attacks.length).toBeGreaterThan(0);
           expect(guardian.attacks.every(a=>a.kind==="melee")).toBe(true);
         }
         expect(combat.combatants.length).toBe(party.length+plan.units.length);
       }
     }
   }
 },20000);
});