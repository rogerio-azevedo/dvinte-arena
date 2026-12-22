import { describe, expect, test } from "vitest";
import { resolveMonsterToken } from "@/lib/minis/kaykit";
import { partyXpGain } from "@/lib/game/progression";
import { createInitialCampaignSave, finishChapterScreen, openChapterIntro, parseCampaignSave, restartChapterFromCheckpoint, resumeCampaignProgress, setCampaignParty, startChapterCombat, updateActiveCombat } from "./storage";
import { advanceJourneyEncounter, advanceJourneyScene, changeJourneyToken, chooseJourneyOption, journeyProgress, journeyStage, skipOptionalEncounter } from "./journey";
import { validateEncounterLayout } from "./encounter";
import { CHAPTER02_JOURNEY } from "./ch02";
import { FIRST_CHAPTER_ID } from "./valdoria";
import type { CampaignSaveV1 } from "./types";

const ID = "ch02-moinho-abandonado";
function oldSave() {
  let save = startChapterCombat(createInitialCampaignSave(), FIRST_CHAPTER_ID);
  save = updateActiveCombat(save, { ...save.activeCombat!, status: "party_won" });
  return finishChapterScreen(save);
}
const reload = (save: CampaignSaveV1) => parseCampaignSave(JSON.stringify(save)).save;
function win(save: CampaignSaveV1) {
  return updateActiveCombat(save, { ...save.activeCombat!, status: "party_won", combatants: save.activeCombat!.combatants.map(c => c.team === "monsters" ? { ...c, hp: 0, conditions: ["dead"] } : c) });
}
function lose(save: CampaignSaveV1) {
  return updateActiveCombat(save, { ...save.activeCombat!, status: "party_lost" });
}
function startAmbush() {
  let save = reload(oldSave());
  expect(save.journeys).toBeUndefined();
  save = openChapterIntro(save, ID);
  expect(journeyStage(save)?.id).toBe("mill-arrival");
  return startChapterCombat(advanceJourneyScene(save));
}
function choice(save: CampaignSaveV1) {
  return advanceJourneyScene(advanceJourneyEncounter(win(save)));
}

describe("Chapter 2 sequential encounters and local rewards", () => {
  test("all map spawns are valid and all three encounters use real animated monster tokens", () => {
    for (const stage of CHAPTER02_JOURNEY.stages) if (stage.kind === "encounter") expect(validateEncounterLayout(stage.encounter)).toEqual({ valid: true, errors: [] });
    let save = startAmbush();
    expect(save.activeCombat!.combatants.filter(c => c.team === "monsters").every(c => !!resolveMonsterToken(c.miniId))).toBe(true);
    save = startChapterCombat(chooseJourneyOption(choice(save), "accept"));
    expect(save.activeCombat!.combatants.filter(c => c.team === "monsters").every(c => !!resolveMonsterToken(c.miniId))).toBe(true);
    save = startChapterCombat(advanceJourneyScene(advanceJourneyEncounter(win(save))));
    expect(save.activeCombat!.combatants.filter(c => c.team === "monsters").every(c => !!resolveMonsterToken(c.miniId))).toBe(true);
  });
  test("V1 legacy victory, ambush defeat/retry, accepted side quest, resume, boss, idempotent completion", () => {
    let save = startAmbush();
    const initialParty = structuredClone(save.party);
    const legacyReward = structuredClone(save.claimedRewards[FIRST_CHAPTER_ID]);
    const originalSeed = save.activeCombat!.seed;
    save = reload(lose(save));
    expect(journeyProgress(save)?.rewards).toEqual({});
    save = restartChapterFromCheckpoint(save);
    expect(save.activeCombat?.seed).not.toBe(originalSeed);
    expect(save.party).toEqual(initialParty);
    const xp = partyXpGain(save.party.map(h => h.level), save.activeCombat!.combatants.filter(c => c.team === "monsters").map(c => c.cr));
    const victory = win(save);
    expect(victory.party[0]!.xp).toBe(initialParty[0]!.xp + xp);
    expect(updateActiveCombat(victory, victory.activeCombat!)).toBe(victory);
    expect(journeyProgress(reload(victory))?.rewards).toEqual(journeyProgress(victory)?.rewards);
    save = advanceJourneyScene(advanceJourneyEncounter(reload(victory)));
    expect(journeyStage(save)?.id).toBe("mara-choice");
    save = reload(chooseJourneyOption(save, "accept"));
    expect(journeyProgress(save)?.choices).toEqual({ "mara-choice": "accept" });
    expect(journeyProgress(save)?.events).toContain("mara-accepted");
    expect(setCampaignParty(save, initialParty.slice(0, 1))).toBe(save);
    save = startChapterCombat(save);
    const beforeRescue = structuredClone(save.party);
    save = reload(lose(save));
    save = restartChapterFromCheckpoint(save);
    expect(save.party).toEqual(beforeRescue);
    save = reload(win(save));
    expect(journeyProgress(save)?.events).toContain("tome-rescued");
    save = advanceJourneyScene(advanceJourneyEncounter(save));
    expect(journeyStage(save)?.id).toBe("mill-boss");
    save = startChapterCombat(save);
    save = reload(win(save));
    save = advanceJourneyEncounter(save);
    expect(journeyStage(save)?.id).toBe("mill-ending");
    save = finishChapterScreen(save);
    expect(save.completedChapterIds).toEqual([FIRST_CHAPTER_ID, ID]);
    expect(save.claimedRewards[FIRST_CHAPTER_ID]).toEqual(legacyReward);
    expect(Object.keys(journeyProgress(save)!.rewards)).toHaveLength(3);
    expect(finishChapterScreen(save)).toBe(save);
    expect(resumeCampaignProgress(reload(save)).phase).toBe("chapter_complete");
    expect(reload(save).party).toEqual(save.party);
  });
  test("declining side quest never blocks main path; no optional reward", () => {
    let save = reload(chooseJourneyOption(choice(startAmbush()), "decline"));
    expect(journeyStage(save)?.id).toBe("mill-boss");
    expect(journeyProgress(save)?.events).toContain("mara-declined");
    save = finishChapterScreen(advanceJourneyEncounter(win(startChapterCombat(save))));
    expect(save.completedChapterIds).toContain(ID);
    expect(Object.keys(journeyProgress(save)!.rewards)).toHaveLength(2);
    expect(journeyProgress(save)?.events).not.toContain("tome-rescued");
  });
  test("optional defeat can be abandoned with prior winnings preserved", () => {
    let save = startChapterCombat(chooseJourneyOption(choice(startAmbush()), "accept"));
    const before = save.party;
    save = reload(skipOptionalEncounter(lose(save)));
    expect(save.party).toEqual(before);
    expect(journeyStage(save)?.id).toBe("mill-boss");
    expect(journeyProgress(save)?.events).toContain("mara-abandoned");
    expect(Object.keys(journeyProgress(save)!.rewards)).toHaveLength(1);
  });
  test("changes hero token between encounters, persists reload, applies to next combat, and blocks during combat", () => {
    const save = openChapterIntro(reload(oldSave()), ID);
    const heroId = save.party[0]!.id;
    const updated = reload(changeJourneyToken(save, heroId, "solar-fighter-f"));
    expect(updated.party[0]!.tokenId).toBe("solar-fighter-f");
    expect(changeJourneyToken(updated, heroId, "solar-fighter-f")).toBe(updated);
    expect(() => changeJourneyToken(updated, heroId, "dragao-vermelho")).toThrow(/token válido/i);

    const combatSave = startChapterCombat(advanceJourneyScene(updated));
    expect(combatSave.activeCombat!.combatants.find((c) => c.id === heroId)?.miniId).toBe("solar-fighter-f");
    expect(() => changeJourneyToken(combatSave, heroId, "knight")).toThrow(/entre os encontros/i);
  });
});
