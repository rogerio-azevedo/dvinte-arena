import { describe, expect, test } from "vitest";
import { inBounds } from "@/lib/rules/grid";
import { CAMPAIGN_VALDORIA } from "./valdoria";
import {
  createInitialCampaignSave,
  parseCampaignSave,
  startChapterCombat,
  toggleActiveCombatHeroLight,
  updateActiveCombat,
} from "./storage";
import {
  POST_COMBAT_CATALOG,
  beginPostCombatExploration,
  getMatchingActiveCue,
  getPostCombatQuizForViewer,
  hasPostCombatExplorationSpec,
  orderPostCombatQuizChoices,
  getPostCombatSpec,
  interactInPostCombat,
  moveHeroInPostCombat,
  reactToPostCombatSense,
  searchAreaInPostCombat,
} from "./post-combat";
import { projectCoopStateForPlayer, settlements, transition } from "@/lib/server/campaign/rules";
import { openChapterIntro, resumeCampaignProgress, returnToCampaignOverview } from "./storage";
import { startCampNightWatch } from "./camp";
import { chooseJourneyOption, advanceJourneyScene } from "./journey";
import { defaultPilotParty } from "./party";

function wonCh1Save() {
  const base = startChapterCombat(createInitialCampaignSave(defaultPilotParty(), "2026-12-24T00:00:00.000Z"));
  const combat = structuredClone(base.activeCombat!);
  for (const unit of combat.combatants) {
    if (unit.team === "monsters") {
      unit.hp = -10;
      unit.conditions = ["dead"];
    }
  }
  combat.status = "party_won";
  return updateActiveCombat(base, combat, "2026-12-24T00:01:00.000Z");
}

describe("post-combat free dungeon exploration", () => {
  test("all 27 cues shuffle four canonical IDs without answer metadata or first-position bias", () => {
    const cues=Object.values(POST_COMBAT_CATALOG).flatMap(spec=>spec.cues);
    expect(cues).toHaveLength(27);
    for(const cue of cues){
      const original=structuredClone(cue.options);
      const positions=[0,0,0,0];
      expect(cue.options).toHaveLength(4);
      for(let n=0;n<128;n++){
        const occurrenceId=`${cue.id}:${n+1}:${1766700000000+n*1000}`;
        const ordered=orderPostCombatQuizChoices(cue.options,occurrenceId);
        expect(ordered.map(o=>o.id).sort()).toEqual(original.map(o=>o.id).sort());
        expect(ordered.map(o=>Object.keys(o).sort())).toEqual([['id','label'],['id','label'],['id','label'],['id','label']]);
        expect(orderPostCombatQuizChoices(cue.options,occurrenceId)).toEqual(ordered);
        const pos=ordered.findIndex(o=>o.id===cue.correctOptionId);positions[pos]!++;
        expect(ordered.find(o=>o.id===cue.correctOptionId)?.label).toBe(original.find(o=>o.id===cue.correctOptionId)?.label);
      }
      expect(positions.every(n=>n>=12 && n<=52),`${cue.id}: ${positions.join(',')}`).toBe(true);
      expect(cue.options).toEqual(original);
    }
    expect(orderPostCombatQuizChoices([{id:'x',label:'X',isCorrect:true} as {id:string;label:string}],"fixture")).toEqual([{id:'x',label:'X'}]);
  });

  test("quiz order survives reload and Coop projection with redacted seed; authority uses ID, not array position",()=>{
    const now=1766700000000;
    let save=beginPostCombatExploration(wonCh1Save());
    save={...save,party:save.party.map((h,i)=>({...h,ownerId:`quiz-user-${i}`,skillRanks:{...h.skillRanks,listen:20,search:20}}))};
    const heroId=save.party[0]!.id;
    save=moveHeroInPostCombat(save,heroId,{x:10,y:3},now);
    const spec=getMatchingActiveCue(save,"listen",now)!.spec;
    const cue=save.postCombat!.activeCue!;
    // Explicitly choose a stable occurrence where the correct choice isn't first.
    let i=0;while(orderPostCombatQuizChoices(spec.options,cue.occurrenceId)[0]?.id===spec.correctOptionId){cue.occurrenceId=`${spec.id}:fixture:${i++}`;}
    const quiz=getPostCombatQuizForViewer(save,"listen",now)!;
    expect(quiz.choices[0]?.id).not.toBe(spec.correctOptionId);
    expect(quiz).not.toHaveProperty("correctOptionId");
    const restored=parseCampaignSave(JSON.stringify(save),save.party).save;
    expect(getPostCombatQuizForViewer(restored,"listen",now)).toEqual(quiz);
    Object.assign(save.postCombat!,{correctOptionId:'PRIVATE_KEY'});
    Object.assign(cue,{correctOptionId:'PRIVATE_KEY',isCorrect:true});
    const projected=projectCoopStateForPlayer(save,"quiz-user-0");
    expect(JSON.stringify(projected.progress.postCombat)).not.toMatch(/correctOptionId|isCorrect|PRIVATE_KEY/);
    const viewerSave={...projected.progress,mode:"local-pilot" as const,revision:save.revision,party:save.party};
    expect(getPostCombatQuizForViewer(viewerSave,"listen",now)).toEqual(quiz);
    // Wrong first position misses; the canonical correct ID reveals the clue regardless of its slot.
    const miss=reactToPostCombatSense(save,heroId,"listen",quiz.choices[0]!.id,now);
    expect(miss.postCombat?.revealedInteractableIds).not.toContain(spec.revealsInteractableId);
    const correct=reactToPostCombatSense(save,heroId,"listen",quiz.choices.find(o=>o.id===spec.correctOptionId)!.id,now);
    expect(correct.postCombat?.revealedInteractableIds).toContain(spec.revealsInteractableId);
    expect(correct.postCombat?.activeCue).toBeNull();
  });

  test("every curated encounter POI and cue coordinate is inside bounds and not on a wall", () => {
    const encounters: Array<{ id: string; width: number; height: number; walls: string[] }> = [];
    for (const ch of CAMPAIGN_VALDORIA.chapters) {
      if (ch.encounter) {
        encounters.push({ id: ch.encounter.id, ...ch.encounter.map });
      }
      for (const st of ch.journey?.stages ?? []) {
        if (st.kind === "encounter") {
          encounters.push({ id: st.encounter.id, ...st.encounter.map });
        }
      }
    }

    expect(encounters.length).toBeGreaterThanOrEqual(11);
    for (const enc of encounters) {
      const spec = POST_COMBAT_CATALOG[enc.id];
      expect(spec, `Missing curated postCombat spec for ${enc.id}`).toBeDefined();
      const wallSet = new Set(enc.walls);
      for (const poi of spec!.interactables) {
        expect(inBounds(poi.position, enc), `${enc.id} POI ${poi.id} out of bounds`).toBe(true);
        expect(
          wallSet.has(`${poi.position.x},${poi.position.y}`),
          `${enc.id} POI ${poi.id} placed inside wall ${poi.position.x},${poi.position.y}`,
        ).toBe(false);
      }
      for (const cue of spec!.cues) {
        expect(inBounds(cue.position, enc), `${enc.id} cue ${cue.id} out of bounds`).toBe(true);
      }
    }
  });

  test("free movement triggers proximity cue, neutral Ouvi/Vi rolls zero dice outside window, and confirmed cue + loot are idempotent", () => {
    const won = wonCh1Save();
    const heroId = won.party[0]!.id;
    let save = beginPostCombatExploration(won, "2026-12-24T00:02:00.000Z");
    expect(save.postCombat?.active).toBe(true);
    expect(save.postCombat?.revealedInteractableIds).toContain("ch01-wagon-chest");
    expect(save.postCombat?.revealedInteractableIds).not.toContain("ch01-boot-tracks");

    // Clicking "Ouvi algo!" before approaching any cue produces neutral feedback and zero combat log rolls
    const logCountBefore = save.activeCombat!.log.length;
    save = reactToPostCombatSense(save, heroId, "listen", undefined, 10_000);
    expect(save.activeCombat!.log.length).toBe(logCountBefore);
    expect(save.postCombat?.entries.at(-1)?.text).toMatch(/eco silencioso/i);

    // Move hero freely toward the northern bushes (10,3) -> within triggerRadius of ch01-bush-rustle (11,3)
    save = moveHeroInPostCombat(save, heroId, { x: 10, y: 3 }, 20_000);
    expect(save.activeCombat!.combatants.find((c) => c.id === heroId)?.position).toEqual({
      x: 10,
      y: 3,
    });
    const matched = getMatchingActiveCue(save, "listen", 25_000);
    expect(matched?.spec.id).toBe("ch01-bush-rustle");

    // Boost hero's listen/search so check succeeds deterministically
    save = {
      ...save,
      party: save.party.map((h) =>
        h.id === heroId
          ? { ...h, skillRanks: { ...h.skillRanks, listen: 20, search: 20 } }
          : h,
      ),
    };

    // Confirm perception with the right option -> rolls d20 in combat log and reveals hidden clue
    save = reactToPostCombatSense(save, heroId, "listen", "cloth-rustle", 25_000);
    expect(save.activeCombat!.log.length).toBeGreaterThan(logCountBefore);
    expect(save.postCombat?.revealedInteractableIds).toContain("ch01-boot-tracks");

    // Loot the newly revealed clue once -> adds 6 gp (600 cp) and marks looted
    const moneyBefore = save.party.find((h) => h.id === heroId)?.goldCp ?? 0;
    save = interactInPostCombat(save, heroId, "ch01-boot-tracks");
    expect(save.party.find((h) => h.id === heroId)?.goldCp).toBe(moneyBefore + 600);
    expect(save.postCombat?.lootedInteractableIds).toContain("ch01-boot-tracks");

    // Interacting a second time is strictly idempotent (no duplicate gold)
    const afterSecond = interactInPostCombat(save, heroId, "ch01-boot-tracks");
    expect(afterSecond).toBe(save);

    // Reloading via parseCampaignSave preserves active postCombat state
    const restored = parseCampaignSave(JSON.stringify(save), save.party);
    expect(restored.save.postCombat?.active).toBe(true);
    expect(restored.save.postCombat?.lootedInteractableIds).toContain("ch01-boot-tracks");
  });

  test("active Procurar discovers nearby hidden POI and search cannot be spammed endlessly on the same spot", () => {
    const won = wonCh1Save();
    const heroId = won.party[0]!.id;
    let save = beginPostCombatExploration(won);
    save = {
      ...save,
      party: save.party.map((h) =>
        h.id === heroId ? { ...h, skillRanks: { ...h.skillRanks, search: 20 } } : h,
      ),
    };
    // Move near hidden ch01-boot-tracks at (11,3)
    save = moveHeroInPostCombat(save, heroId, { x: 10, y: 4 }, 10_000);
    save = searchAreaInPostCombat(save, heroId);
    expect(save.postCombat?.revealedInteractableIds).toContain("ch01-boot-tracks");

    // Repeated search on same area warns without rolling again
    const logBefore = save.activeCombat!.log.length;
    save = searchAreaInPostCombat(save, heroId);
    expect(save.activeCombat!.log.length).toBe(logBefore);
    expect(save.postCombat?.entries.at(-1)?.text).toMatch(/já vasculhou/i);
  });

  test("co-op server transition supports explore-start, explore-move, light toggle during exploration, and explore-interact", () => {
    const baseParty = defaultPilotParty().slice(0, 2).map((h, i) => ({
      ...h,
      ownerId: `user-${i + 1}`,
      bag: i === 0 ? [...(h.bag ?? []), "torch"] : [...(h.bag ?? [])],
    }));
    let save = createInitialCampaignSave(baseParty, "2026-12-24T00:00:00.000Z");
    save = {
      ...save,
      prologueCompleted: true,
      completedChapterIds: [
        "ch01-caravana-perdida",
        "ch02-moinho-abandonado",
        "ch03-minas-de-cobre",
        "ch04-cripta-sem-descanso",
      ],
    };
    save = openChapterIntro(save, "ch05-ponte-dos-exilados", "2026-12-24T00:00:00.000Z");
    save = {
      ...save,
      activeCamp: null,
      journeys: {
        ...save.journeys,
        "ch05-ponte-dos-exilados": {
          ...save.journeys!["ch05-ponte-dos-exilados"]!,
          stageId: "bridge-arrival",
          completedStageIds: ["bridge-camp"],
        },
      },
    };
    save = advanceJourneyScene(save, "2026-12-24T00:00:01.000Z");
    save = chooseJourneyOption(save, "route-gallery", "2026-12-24T00:00:02.000Z");
    save = startChapterCombat(save, "ch05-ponte-dos-exilados", "2026-12-24T00:00:03.000Z");

    // Mark monsters dead and party_won
    const wonCombat = structuredClone(save.activeCombat!);
    for (const c of wonCombat.combatants) {
      if (c.team === "monsters") {
        c.hp = -10;
        c.conditions = ["dead"];
      }
    }
    wonCombat.status = "party_won";
    save = updateActiveCombat(save, wonCombat, "2026-12-24T00:01:00.000Z");

    // Host starts exploration
    save = transition(save, "user-1", true, { type: "explore-start" }, "2026-12-24T00:01:10.000Z");
    expect(save.postCombat?.active).toBe(true);

    // Player 1 can still toggle torch during post-combat exploration!
    save = toggleActiveCombatHeroLight(save, baseParty[0]!.id, "torch", true, "2026-12-24T00:01:12.000Z");
    expect(save.activeCombatVision?.lightSources.some((s) => s.id.includes("torch"))).toBe(true);

    // Player 2 moves freely to the gallery chest (12,5) and loots it!
    const spec = getPostCombatSpec("valdoria-ch05-gallery", save.activeCombat!.map);
    const visiblePoi = spec.interactables.find((i) => i.visibility === "visible")!;
    save = transition(
      save,
      "user-2",
      false,
      { type: "explore-move", destination: visiblePoi.position },
      "2026-12-24T00:01:15.000Z",
    );
    save = transition(
      save,
      "user-2",
      false,
      { type: "explore-interact", targetId: visiblePoi.id },
      "2026-12-24T00:01:20.000Z",
    );
    expect(save.postCombat?.lootedInteractableIds).toContain(visiblePoi.id);
  });

  test("Fatia 0: canonical victory automatically enters valid post-combat exploration without looting, healing, camping or advancing", () => {
    const base = startChapterCombat(
      createInitialCampaignSave(defaultPilotParty(), "2026-12-26T00:00:00.000Z"),
    );
    const heroId = base.party[0]!.id;
    const combat = structuredClone(base.activeCombat!);
    const heroUnit = combat.combatants.find((c) => c.id === heroId)!;
    heroUnit.hp = Math.max(1, heroUnit.hp - 4);
    heroUnit.position = { x: 6, y: 5 };
    for (const unit of combat.combatants) {
      if (unit.team === "monsters") {
        unit.hp = -10;
        unit.conditions = ["dead"];
      }
    }
    combat.status = "party_won";

    const won = updateActiveCombat(base, combat, "2026-12-26T00:01:00.000Z");
    expect(won.phase).toBe("combat");
    expect(won.postCombat?.active).toBe(true);
    expect(won.postCombat?.encounterId).toBe("valdoria-ch01-wolves");
    expect(won.postCombat?.revealedInteractableIds).toEqual(["ch01-wagon-chest"]);
    expect(won.postCombat?.lootedInteractableIds).toEqual([]);
    expect(won.dynamicCamp).toBeUndefined();
    expect(won.activeCombat!.combatants.find((c) => c.id === heroId)?.position).toEqual({
      x: 6,
      y: 5,
    });
    expect(won.partyVitals?.[heroId]?.currentHp).toBe(heroUnit.hp);

    // Idempotent beginPostCombatExploration + reload + return to overview & resume preserve active exploration without resetting looted items
    expect(beginPostCombatExploration(won, "2026-12-26T00:01:05.000Z")).toBe(won);
    const moved = moveHeroInPostCombat(won, heroId, { x: 8, y: 5 }, 10_000);
    const overview = returnToCampaignOverview(moved, "2026-12-26T00:01:10.000Z");
    const resumed = resumeCampaignProgress(
      parseCampaignSave(JSON.stringify(overview), overview.party).save,
      "2026-12-26T00:01:15.000Z",
    );
    expect(resumed.phase).toBe("combat");
    expect(resumed.postCombat?.active).toBe(true);
    expect(resumed.postCombat?.lootedInteractableIds).toEqual([]);
    expect(resumed.activeCombat!.combatants.find((c) => c.id === heroId)?.position).toEqual({
      x: 8,
      y: 5,
    });
  });

  test("Fatia 0: defeat and encounters without legitimate exploration spec (valdoria-ch05-camp) never auto-explore", () => {
    const ch1 = startChapterCombat(createInitialCampaignSave(defaultPilotParty(), "2026-12-26T00:00:00.000Z"));
    const lost = updateActiveCombat(ch1, { ...ch1.activeCombat!, status: "party_lost" });
    expect(lost.postCombat ?? null).toBeNull();
    expect(() => beginPostCombatExploration(lost)).toThrow(/após vencer/i);

    expect(hasPostCombatExplorationSpec("valdoria-ch05-camp")).toBe(false);
    const ch1to4 = [
      "ch01-caravana-perdida",
      "ch02-moinho-abandonado",
      "ch03-minas-de-cobre",
      "ch04-cripta-sem-descanso",
    ];
    let campSave: typeof ch1 = {
      ...createInitialCampaignSave(defaultPilotParty(), "2026-12-26T00:00:00.000Z"),
      prologueCompleted: true,
      completedChapterIds: ch1to4,
    };
    campSave = openChapterIntro(campSave, "ch05-ponte-dos-exilados", "2026-12-26T00:00:01.000Z");
    campSave = startCampNightWatch(campSave, "2026-12-26T00:00:02.000Z");
    campSave = startChapterCombat(campSave, "ch05-ponte-dos-exilados", "2026-12-26T00:00:03.000Z");
    const wonCampCombat = structuredClone(campSave.activeCombat!);
    for (const c of wonCampCombat.combatants) {
      if (c.team === "monsters") {
        c.hp = -10;
        c.conditions = ["dead"];
      }
    }
    wonCampCombat.status = "party_won";
    const wonCamp = updateActiveCombat(campSave, wonCampCombat, "2026-12-26T00:00:10.000Z");
    expect(wonCamp.activeCombat?.status).toBe("party_won");
    expect(wonCamp.postCombat ?? null).toBeNull();
    expect(() => beginPostCombatExploration(wonCamp)).toThrow(/não possui exploração/i);
  });

  test("Fatia 0: legacy won save without postCombat activates exploration without retcon or duplicate rewards, and Co-op explore-start is idempotent", () => {
    const party = defaultPilotParty().slice(0, 2).map((h, i) => ({
      ...h,
      ownerId: `p${i + 1}`,
    }));
    const base = startChapterCombat(
      {
        ...createInitialCampaignSave(party, "2026-12-26T00:00:00.000Z"),
        settings: { version: 1, difficulty: "adventurer", startingLevel: 1 },
      },
      "ch01-caravana-perdida",
      "2026-12-26T00:00:01.000Z",
    );
    const wonCombat = structuredClone(base.activeCombat!);
    for (const c of wonCombat.combatants) {
      if (c.team === "monsters") {
        c.hp = -10;
        c.conditions = ["dead"];
      }
    }
    wonCombat.status = "party_won";
    const autoWon = updateActiveCombat(base, wonCombat, "2026-12-26T00:00:10.000Z");
    expect(autoWon.postCombat?.active).toBe(true);
    expect(settlements(base, autoWon)).toHaveLength(2);

    // Duplicate explore-start on already-exploring Co-op state is strictly idempotent and yields zero extra settlements
    const afterDup = transition(autoWon, "p1", true, { type: "explore-start" }, "2026-12-26T00:00:11.000Z");
    expect(afterDup).toBe(autoWon);
    expect(settlements(autoWon, afterDup)).toEqual([]);
    // Non-host still cannot invoke explore-start
    expect(() =>
      transition(autoWon, "p2", false, { type: "explore-start" }, "2026-12-26T00:00:12.000Z"),
    ).toThrow("denied");

    // Legacy save already won BEFORE Fatia 0 (postCombat omitted)
    const legacyWon = { ...autoWon, postCombat: null };
    const restoredLegacy = parseCampaignSave(JSON.stringify(legacyWon), legacyWon.party).save;
    expect(restoredLegacy.postCombat).toBeUndefined();
    const entered = transition(
      restoredLegacy,
      "p1",
      true,
      { type: "explore-start" },
      "2026-12-26T00:00:15.000Z",
    );
    expect(entered.postCombat?.active).toBe(true);
    expect(entered.claimedRewards).toEqual(legacyWon.claimedRewards);
    expect(entered.party).toEqual(legacyWon.party);
    expect(settlements(restoredLegacy, entered)).toEqual([]);
  });
});
