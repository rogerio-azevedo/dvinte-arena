import { describe, expect, test } from "vitest";
import { getMonster } from "@/lib/data/srd";
import { stepMonsterAction } from "@/lib/ai/tactics";
import { applyAction,currentActor,getLegalActions } from "@/lib/rules/combat/engine";
import { canAct } from "@/lib/rules/conditions";
import { miniSpec } from "@/lib/minis/manifest";
import { resolveMonsterToken, kaykitAttackClip } from "@/lib/minis/kaykit";
import { buildPilotRoster } from "./party";
import { adaptiveMonster, DEFAULT_CAMPAIGN_SETTINGS, DIFFICULTIES } from "./adaptive";
import { buildCampaignChapterCombat, isSavedAdaptivePlan, planCampaignEncounter, validateEncounterLayout } from "./encounter";
import { CHAPTER04_JOURNEY } from "./ch04";
import { FIRST_CHAPTER_ID, getCampaignChapter } from "./valdoria";
import { advanceJourneyEncounter, advanceJourneyScene, chooseJourneyOption, journeyProgress, journeyStage } from "./journey";
import { createInitialCampaignSave, configureCampaign, finishChapterScreen, openChapterIntro, parseCampaignSave, restartChapterFromCheckpoint, resumeCampaignProgress, returnToCampaignOverview, startChapterCombat, updateActiveCombat } from "./storage";
import type { CampaignSaveV1 } from "./types";

const CH2="ch02-moinho-abandonado",CH3="ch03-minas-de-cobre",CH4="ch04-cripta-sem-descanso",CH5="ch05-ponte-dos-exilados",CH6="ch06-floresta-esquecida";
const chapter=getCampaignChapter(CH4)!;
const reload=(s:CampaignSaveV1)=>parseCampaignSave(JSON.stringify(s)).save;
function win(s:CampaignSaveV1){return updateActiveCombat(s,{...s.activeCombat!,status:"party_won",combatants:s.activeCombat!.combatants.map(c=>c.team==="monsters"?{...c,hp:0,conditions:["dead"]}:c)});}
function lose(s:CampaignSaveV1){return updateActiveCombat(s,{...s.activeCombat!,status:"party_lost"});}
function priorSave(adaptive=false){
 let s=createInitialCampaignSave();
 if(adaptive)s=configureCampaign(s,{...DEFAULT_CAMPAIGN_SETTINGS,difficulty:"heroic",startingLevel:3});
 s=finishChapterScreen(win(startChapterCombat(s,FIRST_CHAPTER_ID)));
 s=openChapterIntro(s,CH2);
 s=advanceJourneyScene(advanceJourneyEncounter(win(startChapterCombat(advanceJourneyScene(s)))));
 s=chooseJourneyOption(s,"decline");
 s=finishChapterScreen(advanceJourneyEncounter(win(startChapterCombat(s))));
 s=advanceJourneyEncounter(win(startChapterCombat(advanceJourneyScene(openChapterIntro(s,CH3)))));
 s=chooseJourneyOption(s,"truce");
 s=finishChapterScreen(advanceJourneyEncounter(win(startChapterCombat(advanceJourneyScene(s)))));
 return reload(s);
}
function atNames(s:CampaignSaveV1){
 return advanceJourneyScene(advanceJourneyEncounter(win(startChapterCombat(advanceJourneyScene(openChapterIntro(s,CH4))))));
}
function atRiddle(s:CampaignSaveV1,keep:boolean){
 s=chooseJourneyOption(atNames(s),keep?"restore-names":"leave-names");
 if(keep)s=advanceJourneyScene(s);
 return advanceJourneyEncounter(win(startChapterCombat(s)));
}
describe("Cripta sem descanso",()=>{
 test("requires complete chapters 1–3 and preserves actual older V1 saves",()=>{
   const initial=createInitialCampaignSave();
   expect(openChapterIntro(initial,CH4)).toBe(initial);
   const prior=priorSave();
   expect(prior.settings).toBeUndefined();
   expect(prior.completedChapterIds).toEqual([FIRST_CHAPTER_ID,CH2,CH3]);
   const ledger=structuredClone(prior.journeys);
   let s=atNames(prior);
   expect(journeyStage(s)?.id).toBe("crypt-choice");
   const p=structuredClone(s.party), rewards=structuredClone(journeyProgress(s)!.rewards);
   s=reload(chooseJourneyOption(s,"restore-names"));
   expect(journeyProgress(s)?.events).toContain("crypt-names-kept");
   expect(s.party).toEqual(p);expect(journeyProgress(s)?.rewards).toEqual(rewards);
   s=startChapterCombat(advanceJourneyScene(s));expect(s.checkpoint?.plan?.adaptive?.difficulty).toBe("adventurer");
   const cp=structuredClone(s.checkpoint);const priorParty=structuredClone(s.party);
   s=resumeCampaignProgress(reload(returnToCampaignOverview(s)));
   expect(s.checkpoint).toEqual(cp);
   s=restartChapterFromCheckpoint(reload(lose(s)));expect(s.checkpoint?.plan).toEqual(cp?.plan);
   expect(s.party).toEqual(priorParty);
   const w=win(s);expect(updateActiveCombat(w,w.activeCombat!)).toBe(w);
   s=reload(advanceJourneyEncounter(w));expect(journeyStage(s)?.id).toBe("crypt-riddle");
   expect(journeyProgress(s)?.events).toContain("crypt-river-seal-found");
   const party=structuredClone(s.party);
   s=reload(chooseJourneyOption(s,"twelve"));expect(journeyProgress(s)?.events).toContain("crypt-inscription-understood");
   expect(s.party).toEqual(party);expect(chooseJourneyOption(s,"thirteen")).toBe(s);
   s=finishChapterScreen(advanceJourneyScene(s));expect(s.completedChapterIds).toEqual([FIRST_CHAPTER_ID,CH2,CH3,CH4]);
   expect(s.journeys![CH2]).toEqual(ledger![CH2]);expect(s.journeys![CH3]).toEqual(ledger![CH3]);
   expect(Object.keys(journeyProgress(s)!.rewards)).toHaveLength(2);
   expect(finishChapterScreen(s)).toBe(s);expect(openChapterIntro(s,CH6)).toBe(s);
   expect(openChapterIntro(s,CH5).activeChapterId).toBe(CH5);
   expect(resumeCampaignProgress(reload(s)).phase).toBe("chapter_complete");
 });
 test.each(["thirteen","empty","read"])("wrong or bypassed riddle (%s) and declined side quest never dead-end or reward fictitious XP",(option)=>{
   let s=atRiddle(priorSave(true),false);const party=structuredClone(s.party), rewards=structuredClone(journeyProgress(s)!.rewards);
   expect(journeyProgress(s)?.events).toContain("crypt-names-left");
   expect(journeyProgress(s)?.events).not.toContain("crypt-names-kept");
   expect(s.settings?.difficulty).toBe("heroic");
   s=reload(chooseJourneyOption(s,option));expect(journeyStage(s)?.id).toBe("crypt-clarified");
   expect(s.party).toEqual(party);expect(journeyProgress(s)?.rewards).toEqual(rewards);
   s=finishChapterScreen(advanceJourneyScene(s));expect(s.completedChapterIds).toContain(CH4);
   expect(journeyProgress(s)?.events).toContain("crypt-river-seal-found");
   expect(journeyProgress(s)?.events).toContain("crypt-mark-inscription-found");
 });
 test("both required encounters reject missing rewards and use only supported undead family, medium footprint and real tokens",()=>{
   expect(CHAPTER04_JOURNEY.requiredEncounterIds).toEqual(["valdoria-ch04-skeletons","valdoria-ch04-ghouls"]);
   expect(miniSpec("human-warrior-skeleton")?.url).toBeTruthy();
   expect(resolveMonsterToken("ghoul")?.id).toBeTruthy();
   expect(kaykitAttackClip("ghoul","natural","claw")).toBe("Claw_Swipe");
   for(const stage of CHAPTER04_JOURNEY.stages)if(stage.kind==="encounter"){
     expect(validateEncounterLayout(stage.encounter)).toEqual({valid:true,errors:[]});
     for(const level of [1,3,10,20])for(const size of [1,4,6]){
       const party=buildPilotRoster(level).slice(0,size);
       const plans=DIFFICULTIES.map(d=>planCampaignEncounter(chapter,party,1,stage.encounter,{...DEFAULT_CAMPAIGN_SETTINGS,difficulty:d.id,startingLevel:level}));
       expect(plans.map(p=>p.adaptive!.spent)).toEqual(plans.map(p=>p.adaptive!.spent).sort((a,b)=>a-b));
       for(const plan of plans){
         expect(isSavedAdaptivePlan(plan)).toBe(true);
         expect(plan.adaptive!.spent).toBeLessThanOrEqual(plan.adaptive!.budget+1e-8);
         const combat=buildCampaignChapterCombat({chapter,party,encounter:stage.encounter,planOverride:plan}).combat;
         expect(combat.combatants.length).toBe(party.length+plan.units.length);
         expect(new Set(combat.combatants.map(c=>c.position.x+","+c.position.y)).size).toBe(combat.combatants.length);
         expect(combat.combatants.filter(c=>c.team==="monsters").every(c=>c.undead&&c.size==="medium"&&c.damageReduction===0)).toBe(true);
         if(stage.id==="crypt-hunter"){
           expect(plan.units[0]?.templateId).toBe("ghoul");
           const leaderCr=adaptiveMonster(plan.units[0]!).cr;
           expect(plan.units.slice(1).every(u=>adaptiveMonster(u).cr<=leaderCr)).toBe(true);
           if(plan.adaptive!.budget>=1)expect(leaderCr).toBeGreaterThanOrEqual(1);
           expect(plan.units.slice(1).every(u=>u.templateId==="human-warrior-skeleton")).toBe(true);
           expect(combat.combatants.filter(c=>c.team==="monsters")[0]?.attacks[0]?.id).toBe("claw");
         }else expect(plan.units.every(u=>u.templateId==="human-warrior-skeleton")).toBe(true);
       }
     }
   }
 },30000);
 test("rejects malformed saved plans with the wrong crypt family or a missing local variant",()=>{
   const stage=CHAPTER04_JOURNEY.stages.find(s=>s.kind==="encounter"&&s.id==="crypt-hunter")!;
   if(stage.kind!=="encounter")throw new Error("stage");
   const party=buildPilotRoster(3).slice(0,4);
   const plan=planCampaignEncounter(chapter,party,1,stage.encounter);
   const wrong={...plan,units:[{templateId:"goblin-1st-level-warrior",name:"Errado",variantCr:1}]};
   expect(isSavedAdaptivePlan(wrong)).toBe(false);
   expect(()=>buildCampaignChapterCombat({chapter,party,encounter:stage.encounter,planOverride:wrong})).toThrow("Plano de encontro inválido");
   const raw={...plan,units:[{templateId:"ghoul",name:"Sem variante"}]};
   expect(isSavedAdaptivePlan(raw)).toBe(false);
   expect(isSavedAdaptivePlan({...plan,encounterId:"valdoria-ch01-wolves"})).toBe(false);
 });
 test("actual combat AI moves through the crypt and attacks with the Carniçal claws",()=>{
   const stage=CHAPTER04_JOURNEY.stages.find(s=>s.kind==="encounter"&&s.id==="crypt-hunter")!;
   if(stage.kind!=="encounter")throw new Error("stage");
   const party=buildPilotRoster(3).slice(0,4);
   let {combat}=buildCampaignChapterCombat({chapter,party,encounter:stage.encounter,settings:DEFAULT_CAMPAIGN_SETTINGS});
   const leader=combat.combatants.find(c=>c.miniId==="ghoul")!;
   for(let i=0;i<120&&combat.status==="active"&&!combat.log.some(e=>e.actorId===leader.id&&e.message.includes("Garras"));i++){
     if(combat.pendingAoo){combat=applyAction(combat,{type:"decline-aoo",actorId:combat.pendingAoo.reactorId},{aooMode:"prompt"});continue;}
     const actor=currentActor(combat);
     if(actor.team==="monsters"&&canAct(actor)){combat=stepMonsterAction(combat,{aooMode:"prompt"});continue;}
     const action=getLegalActions(combat,actor.id).find(a=>a.type==="end-turn")!;
     combat=applyAction(combat,action,{aooMode:"prompt"});
   }
   expect(combat.log.some(e=>e.actorId===leader.id&&e.message.includes("Garras"))).toBe(true);
   expect(combat.log.some(e=>e.actorId===leader.id&&Array.isArray(e.path)&&e.path.length>0)).toBe(true);
 });
 test("low level local variants remove unsupported DR/paralysis and preserve canonical SRD",()=>{
   const skeleton=adaptiveMonster({templateId:"human-warrior-skeleton",variantCr:.25,name:"Teste"});
   const ghoul=adaptiveMonster({templateId:"ghoul",variantCr:.25,name:"Teste"});
   expect(skeleton.hp).toBe(4);expect(skeleton.damageReduction).toBe(0);expect(skeleton.abilities.con).toBe(getMonster("human-warrior-skeleton").abilities.con);
   expect(ghoul.attacks[0]).toMatchObject({kind:"natural",id:"claw",trip:false});expect(ghoul.specialAttacksText).toBeUndefined();
   expect(getMonster("human-warrior-skeleton").damageReduction).toBe(5);
   expect(getMonster("ghoul").specialAttacksText).toMatch(/paralysis/i);
 });
});
