import { stepMonsterAction } from "@/lib/ai/tactics";
import { applyAction, currentActor, getLegalActions } from "@/lib/rules/combat/engine";
import { canAct } from "@/lib/rules/conditions";
import { describe, expect, test } from "vitest";
import { resolveMonsterToken } from "@/lib/minis/kaykit";
import { validateBuild } from "@/lib/game/build-character";
import { crPower } from "@/lib/data/srd";
import { partyXpGain } from "@/lib/game/progression";
import { adaptiveMonster, DEFAULT_CAMPAIGN_SETTINGS, DIFFICULTIES } from "./adaptive";
import { buildCampaignChapterCombat, planCampaignEncounter } from "./encounter";
import { buildPilotRoster, defaultPilotParty, cloneCharacterForCampaign } from "./party";
import { CHAPTER02_JOURNEY } from "./ch02";
import { FIRST_CHAPTER_ID, getCampaignChapter } from "./valdoria";
import { advanceJourneyScene } from "./journey";
import { campaignSetupLocked, configureCampaign, createInitialCampaignSave, startChapterCombat, updateActiveCombat, restartChapterFromCheckpoint, parseCampaignSave, setCampaignParty, finishChapterScreen, openChapterIntro, beginPrologue, returnToCampaignOverview, resumeCampaignProgress } from "./storage";
const ch1 = getCampaignChapter(FIRST_CHAPTER_ID)!;
const ch2 = getCampaignChapter("ch02-moinho-abandonado")!;

describe("adaptive campaign pilot",()=>{
  test("generator creates valid supported level 1–20 presets",()=>{
    for(let level=1;level<=20;level++) for(const h of buildPilotRoster(level)) {
      expect(h.level).toBe(level);
      expect(validateBuild(h),h.name+" nv"+level).toEqual([]);
    }
  });
  test("normal level one preserves current roster and four modes are monotonic",()=>{
    const party=defaultPilotParty();
    expect(planCampaignEncounter(ch1,party,1,undefined,DEFAULT_CAMPAIGN_SETTINGS).units).toEqual(planCampaignEncounter(ch1,party).units);
    const encounters=[{chapter:ch1,spec:ch1.encounter!},...CHAPTER02_JOURNEY.stages.flatMap(stage=>stage.kind==="encounter"?[{chapter:ch2,spec:stage.encounter}]:[])];
    for(const level of [1,3,10,20]) for(const size of [1,4,6]) for(const {chapter,spec} of encounters) {
      const party=buildPilotRoster(level).slice(0,size);
      const plans=DIFFICULTIES.map(d=>planCampaignEncounter(chapter,party,1,spec,{...DEFAULT_CAMPAIGN_SETTINGS,difficulty:d.id,startingLevel:level}));
      const spent=plans.map(p=>p.adaptive!.spent);
      expect(spent,JSON.stringify({level,size,encounter:spec.id})).toEqual([...spent].sort((a,b)=>a-b));
      for(const p of plans) {
        expect(p.units.length).toBeGreaterThanOrEqual(1);
        expect(p.units.length).toBeLessThanOrEqual(spec.enemySpawns.length);
        expect(p.units.every(u=>!!resolveMonsterToken(u.templateId))).toBe(true);
        expect(p.adaptive!.spent).toBeCloseTo(p.units.reduce((sum,u)=>sum+crPower(adaptiveMonster(u).cr),0));
        expect(p.units.every(u=>adaptiveMonster(u).hp>0)).toBe(true);
        if(level===10) expect(p.units.some(u=>adaptiveMonster(u).cr>=3), JSON.stringify({size,spec:spec.id,mode:p.adaptive,units:p.units})).toBe(true);
        expect(buildCampaignChapterCombat({chapter,party,encounter:spec,planOverride:p}).combat.combatants.length).toBe(p.units.length+size);
      }
    }
  },20000);
  test("level 10 nightmare runs through real actions and monster AI",()=>{
    const party=buildPilotRoster(10).slice(0,4);
    const {combat:initial,plan}=buildCampaignChapterCombat({chapter:ch1,party,settings:{...DEFAULT_CAMPAIGN_SETTINGS,difficulty:"nightmare",startingLevel:10}});
    let combat=initial;
    let actions=0;
    while(combat.status==="active" && actions<140){
      actions++;
      if(combat.pendingAoo){
        combat=applyAction(combat,{type:"decline-aoo",actorId:combat.pendingAoo.reactorId},{aooMode:"prompt"});continue;
      }
      const actor=currentActor(combat);
      if(actor.team==="monsters" && canAct(actor)){combat=stepMonsterAction(combat,{aooMode:"prompt"});continue;}
      const legal=getLegalActions(combat,actor.id);
      const action=legal.find(a=>a.type==="full-attack"||a.type==="attack"||a.type==="charge")??legal.find(a=>a.type==="move")??legal.find(a=>a.type==="end-turn")!;
      combat=applyAction(combat,action,{aooMode:"prompt"});
    }
    expect(combat.log.length).toBeGreaterThan(initial.log.length);
    expect(combat.round).toBeGreaterThanOrEqual(1);
    expect(plan.adaptive!.el).toBeGreaterThan(5);
  });
  test("mixed-level real heroes preserve copied build, settings locked on start, high-level plan and seed frozen across reload/retry",()=>{
    const copy=cloneCharacterForCampaign({...buildPilotRoster(3)[0]!,id:"external"});
    let save=createInitialCampaignSave([...defaultPilotParty().slice(0,3),copy]);
    save=configureCampaign(save,{...DEFAULT_CAMPAIGN_SETTINGS,difficulty:"nightmare",startingLevel:10});
    expect(save.party.map(h=>h.level)).toEqual([10,10,10,3]);
    expect(save.party[3]).toEqual(copy);
    save=beginPrologue(save);
    expect(campaignSetupLocked(save)).toBe(true);
    expect(campaignSetupLocked(parseCampaignSave(JSON.stringify(returnToCampaignOverview(save))).save)).toBe(true);
    expect(configureCampaign(save,{...DEFAULT_CAMPAIGN_SETTINGS, startingLevel:1})).toBe(save);
    expect(setCampaignParty(save,save.party.slice(0,1))).toBe(save);
    save=startChapterCombat(save);
    const p=structuredClone(save.checkpoint!.plan!);
    const original=save.party;
    save=updateActiveCombat(save,{...save.activeCombat!,status:"party_lost"});
    save=parseCampaignSave(JSON.stringify(save)).save;
    save=resumeCampaignProgress(returnToCampaignOverview(save));
    expect(save.activeCombat?.status).toBe("party_lost");
    expect(save.checkpoint?.plan).toEqual(p);
    save=restartChapterFromCheckpoint(save);
    expect(save.checkpoint!.plan).toEqual(p);
    expect(save.activeCombat!.seed).toBe(p.seed);
    expect(save.party).toEqual(original);
    const actualXp=partyXpGain(original.map(h=>h.level),save.activeCombat!.combatants.filter(c=>c.team==="monsters").map(c=>c.cr));
    const won=updateActiveCombat(save,{...save.activeCombat!,status:"party_won"});
    expect(won.party[0]!.xp).toBe(original[0]!.xp+actualXp);
    expect(won.claimedRewards[FIRST_CHAPTER_ID]!.appliedXpEach).toBe(actualXp);
    expect(updateActiveCombat(won,won.activeCombat!)).toBe(won);
    save=finishChapterScreen(won);
    expect(restartChapterFromCheckpoint(save)).toBe(save);
    save=startChapterCombat(advanceJourneyScene(openChapterIntro(save,ch2.id)));
    expect(save.checkpoint!.plan!.adaptive!.difficulty).toBe("nightmare");
    expect(save.party.map(h=>h.xp)).toEqual(won.party.map(h=>h.xp));
  });
  test("old V1 saves and chapter 1 reward ledger keep legacy behavior",()=>{
    let old=startChapterCombat(createInitialCampaignSave());
    const oldPlan=old.checkpoint;
    old=parseCampaignSave(JSON.stringify(old)).save;
    expect(old.settings).toBeUndefined();
    expect(old.checkpoint).toEqual(oldPlan);
    const won=updateActiveCombat(old,{...old.activeCombat!,status:"party_won"});
    expect(won.claimedRewards[FIRST_CHAPTER_ID]!.storyXpEach).toBe(300);
    expect(won.claimedRewards[FIRST_CHAPTER_ID]!.appliedXpEach).toBeUndefined();
    expect(won.party).toEqual(old.party);
  });
});