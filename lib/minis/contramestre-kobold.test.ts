import { describe, expect, it } from "vitest";
import { adaptiveMonster, DEFAULT_CAMPAIGN_SETTINGS, DIFFICULTIES } from "@/lib/campaign/adaptive";
import { CHAPTER03_JOURNEY } from "@/lib/campaign/ch03";
import { buildCampaignChapterCombat, planCampaignEncounter } from "@/lib/campaign/encounter";
import { buildPilotRoster } from "@/lib/campaign/party";
import { getCampaignChapter } from "@/lib/campaign/valdoria";
import { resolveMonsterToken, kaykitAttackClip } from "./kaykit";
import { combatantVisualMiniId, CONTRAMESTRE_KOBOLD_TOKEN, GUARDIAO_KOBOLD_TOKEN, KOBOLD_ELITE_TOKEN, KOBOLD_TOKEN } from "./monster-tokens";

describe("visual do Contramestre Kobold",()=>{
 it("preserva ficha, plano/snapshot, guardas e o Guardião em todas as dificuldades",()=>{
  const chapter=getCampaignChapter("ch03-minas-de-cobre")!;
  const step=CHAPTER03_JOURNEY.stages.find(s=>s.id==="copper-ronda"&&s.kind==="encounter");
  if(!step||step.kind!=="encounter")throw Error("Ronda ausente");
  const encounter=step.encounter;
  for(const level of [1,3,10,20])for(const size of [1,4,6]) {
   const party=buildPilotRoster(level).slice(0,size);
   for(const settings of [undefined,...DIFFICULTIES.map(d=>({...DEFAULT_CAMPAIGN_SETTINGS,startingLevel:level,difficulty:d.id}))]){
    const plan=planCampaignEncounter(chapter,party,1,encounter,settings);
    const {combat}=buildCampaignChapterCombat({chapter,party,encounter,planOverride:plan});
    const enemies=combat.combatants.filter(c=>c.team==="monsters");
    const leader=enemies.find(c=>c.id==="valdoria-ch03-ronda-enemy-1")!;
    expect(leader.miniId).toBe("kobold-1st-level-warrior");
    const original=adaptiveMonster(plan.units.find(u=>u.name===leader.name)!);
    expect(leader.attacks).toEqual(original.attacks);
    expect(leader.size).toBe("small");
    expect(leader.reachFeet).toBe(original.reachFeet);
    expect(leader.saves).toEqual(original.saves);
    const serialized=JSON.stringify({combat,plan});
    const visual=combatantVisualMiniId(leader);
    expect(resolveMonsterToken(visual)).toBe(CONTRAMESTRE_KOBOLD_TOKEN);
    expect(kaykitAttackClip(visual,"melee","spear")).toBe("Attack");
    expect(CONTRAMESTRE_KOBOLD_TOKEN.impactCueMs).toBe(640);
    expect(resolveMonsterToken(combatantVisualMiniId({...leader,id:"other-enemy-1"}))).toBe(KOBOLD_TOKEN);
    for(const guard of enemies.filter(c=>c.id!==leader.id)){
      const elite=/^Kobold (de Elite|Veterano|Ancestral)/.test(guard.name);
      expect(resolveMonsterToken(combatantVisualMiniId(guard))).toBe(elite?KOBOLD_ELITE_TOKEN:KOBOLD_TOKEN);
    }
    expect(JSON.stringify({combat,plan})).toBe(serialized);
   }
  }
  expect(resolveMonsterToken("guardiao-kobold")).toBe(GUARDIAO_KOBOLD_TOKEN);
  expect(resolveMonsterToken("kobold-1st-level-warrior")).toBe(KOBOLD_TOKEN);
 });
});
