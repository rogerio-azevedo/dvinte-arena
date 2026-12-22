import {describe,expect,test} from "vitest";
import {adaptiveMonster,DEFAULT_CAMPAIGN_SETTINGS,DIFFICULTIES} from "./adaptive";
import {buildPilotRoster} from "./party";
import {buildCampaignChapterCombat,isSavedAdaptivePlan,planCampaignEncounter} from "./encounter";
import {FIRST_CHAPTER_ID,getCampaignChapter} from "./valdoria";
import {configureCampaign,createInitialCampaignSave,parseCampaignSave,restartChapterFromCheckpoint,startChapterCombat,updateActiveCombat} from "./storage";
const chapter=getCampaignChapter(FIRST_CHAPTER_ID)!;
const plan=(level:number,count:number,difficulty:typeof DIFFICULTIES[number]["id"])=>planCampaignEncounter(chapter,buildPilotRoster(level).slice(0,count),1,undefined,{...DEFAULT_CAMPAIGN_SETTINGS,difficulty,startingLevel:level});
describe("Matilha adaptativa e Alfa da Estrada",()=>{
 test("four level-four heroes fight one alpha and at least three helpers, across the four difficulties",()=>{
   const plans=DIFFICULTIES.map(d=>plan(4,4,d.id));
   expect(plans.map(p=>p.units.length)).toEqual([4,4,5,6]);
   expect(plans.map(p=>p.units.map(u=>adaptiveMonster(u).cr))).toEqual([[2,1,.5,.5],[3,2,1,1],[3,2,2,2,2],[4,3,3,2,2,2]]);
   expect(plans.every(p=>p.units[0]!.miniId==="lobo-alfa")).toBe(true);
 });
 test("solo level 1 default remains a normal wolf, affordable lower budget does not force an alpha",()=>{
   for(const difficulty of ["explorer","adventurer"] as const){const p=plan(1,1,difficulty);expect(p.units).toHaveLength(1);expect(p.units[0]?.miniId).toBeUndefined();}
 });
 test("four difficulties preserve nondecreasing budget spend and density, with stable valid checkpoints and medium footprints",()=>{
   for(const level of [1,4,10,20])for(const count of [1,2,4,6]){
     const party=buildPilotRoster(level).slice(0,count);
     const plans=DIFFICULTIES.map(d=>plan(level,count,d.id));
     expect(plans.map(p=>p.units.length)).toEqual(plans.map(p=>p.units.length).sort((a,b)=>a-b));
     expect(plans.map(p=>p.adaptive!.spent)).toEqual(plans.map(p=>p.adaptive!.spent).sort((a,b)=>a-b));
     for(const [index,p] of plans.entries()){
       expect(p).toEqual(plan(level,count,DIFFICULTIES[index]!.id));
       expect(p.adaptive!.spent).toBeLessThanOrEqual(p.adaptive!.budget+1e-8);
       expect(p.units.length).toBeLessThanOrEqual(Math.min(count*2,6,chapter.encounter!.enemySpawns.length));
       expect(isSavedAdaptivePlan(p)).toBe(true);
       const leaders=p.units.filter(u=>u.miniId==="lobo-alfa");expect(leaders.length).toBeLessThanOrEqual(1);
       if(leaders.length){expect(leaders[0]).toBe(p.units[0]);expect(p.units.slice(1).every(u=>adaptiveMonster(u).cr<adaptiveMonster(p.units[0]!).cr)).toBe(true);}
       const combat=buildCampaignChapterCombat({chapter,party,planOverride:p}).combat;
       expect(combat.combatants.filter(c=>c.team==="monsters").every(c=>c.size==="medium")).toBe(true);
       expect(new Set(combat.combatants.map(c=>`${c.position.x},${c.position.y}`)).size).toBe(combat.combatants.length);
       if(leaders.length)expect(combat.combatants.find(c=>c.team==="monsters")?.miniId).toBe("lobo-alfa");
     }
   }
 },30000);
 test("older adaptive plan and seed survive reload and retry without adding a leader or more wolves",()=>{
   let save=configureCampaign(createInitialCampaignSave(buildPilotRoster(4).slice(0,4)),{...DEFAULT_CAMPAIGN_SETTINGS,startingLevel:4});
   save=startChapterCombat(save);
   const before=save.checkpoint!.plan!;
   const old={...before,units:[{templateId:"wolf",name:"Lobo de Elite 1",variantCr:2},{templateId:"wolf",name:"Lobo de Elite 2",variantCr:2},{templateId:"wolf",name:"Lobo de Elite 3",variantCr:4}],adaptive:{...before.adaptive!,spent:5.656854249492381}};
   const oldCombat=buildCampaignChapterCombat({chapter,party:save.party,planOverride:old}).combat;
   save={...save,checkpoint:{...save.checkpoint!,plan:old},activeCombat:oldCombat};
   save=updateActiveCombat(save,{...oldCombat,status:"party_lost"});
   save=restartChapterFromCheckpoint(parseCampaignSave(JSON.stringify(save)).save);
   expect(save.checkpoint!.plan).toEqual(old);expect(save.activeCombat!.seed).toBe(old.seed);
   expect(save.activeCombat!.combatants.filter(c=>c.team==="monsters").map(c=>c.miniId)).toEqual(["wolf","wolf","wolf"]);
 });
 test("variant is scoped to the caravan and no duplicate alphas can enter saved plans",()=>{
   const p=plan(4,4,"adventurer");
   expect(isSavedAdaptivePlan({...p,encounterId:"valdoria-ch04-ghouls"})).toBe(false);
   expect(isSavedAdaptivePlan({...p,units:[p.units[0],p.units[0]]})).toBe(false);
 });
});
