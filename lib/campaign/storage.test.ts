import { describe, expect, test } from "vitest";
import {
  beginPrologue,
  completePrologue,
  createInitialCampaignSave,
  finishChapterScreen,
  loadCampaignSaveFromStorage,
  openChapterIntro,
  parseCampaignSave,
  persistCampaignSaveToStorage,
  recordChapterVictory,
  restartChapterFromCheckpoint,
  resumeCampaignProgress,
  setCampaignParty,
  startChapterCombat,
  updateActiveCombat,
} from "./storage";
import { CAMPAIGN_SAVE_VERSION, CAMPAIGN_STORAGE_KEY } from "./types";
import { buildPilotRoster, defaultPilotParty } from "./party";
import { FIRST_CHAPTER_ID } from "./valdoria";

class MemoryStorage implements Storage {
  private map = new Map<string, string>();
  get length() {
    return this.map.size;
  }
  clear() {
    this.map.clear();
  }
  getItem(key: string) {
    return this.map.get(key) ?? null;
  }
  key(index: number) {
    return [...this.map.keys()][index] ?? null;
  }
  removeItem(key: string) {
    this.map.delete(key);
  }
  setItem(key: string, value: string) {
    this.map.set(key, value);
  }
}

describe("Campaign local persistence, checkpoints, and reward idempotency", () => {
  test("persists and restores versioned save without touching global character storage", () => {
    const storage = new MemoryStorage();
    const globalSentinel = JSON.stringify([{ id: "global-1", name: "Global Hero", xp: 999 }]);
    storage.setItem("dvinte.characters", globalSentinel);

    let save = createInitialCampaignSave(defaultPilotParty(), "2026-12-22T10:00:00.000Z");
    save = beginPrologue(save, "2026-12-22T10:01:00.000Z");
    save = completePrologue(save, "2026-12-22T10:02:00.000Z");
    save = startChapterCombat(save, FIRST_CHAPTER_ID, "2026-12-22T10:03:00.000Z");

    expect(persistCampaignSaveToStorage(storage, save)).toBe(true);
    expect(storage.getItem("dvinte.characters")).toBe(globalSentinel);
    expect(storage.getItem(CAMPAIGN_STORAGE_KEY)).toBeTruthy();

    const loaded = loadCampaignSaveFromStorage(storage);
    expect(loaded.source).toBe("restored");
    expect(loaded.save.schemaVersion).toBe(CAMPAIGN_SAVE_VERSION);
    expect(loaded.save.phase).toBe("combat");
    expect(loaded.save.prologueCompleted).toBe(true);
    expect(loaded.save.checkpoint?.chapterId).toBe(FIRST_CHAPTER_ID);
    expect(loaded.save.activeCombat?.round).toBe(1);
    expect(loaded.save.revision).toBe(4);
  });

  test("recovers gracefully from corrupted JSON, wrong schema version, or missing combat", () => {
    const badJson = parseCampaignSave("{not-valid-json");
    expect(badJson.source).toBe("recovered");
    expect(badJson.warning).toBeTruthy();
    expect(badJson.save.phase).toBe("overview");

    const wrongVersion = parseCampaignSave(
      JSON.stringify({ schemaVersion: 99, campaignId: "valdoria", mode: "local-pilot" }),
    );
    expect(wrongVersion.source).toBe("recovered");
    expect(wrongVersion.save.schemaVersion).toBe(CAMPAIGN_SAVE_VERSION);

    const missingCombat = parseCampaignSave(
      JSON.stringify({
        ...createInitialCampaignSave(),
        phase: "combat",
        activeCombat: null,
      }),
    );
    expect(missingCombat.source).toBe("recovered");
    expect(missingCombat.save.phase).toBe("chapter_intro");
  });

  test("victory grants chapter milestone once and replay/reload never duplicates rewards", () => {
    let save = createInitialCampaignSave(defaultPilotParty());
    save = startChapterCombat(save, FIRST_CHAPTER_ID, "2026-12-22T10:00:00.000Z");
    const wonCombat = { ...save.activeCombat!, status: "party_won" as const };

    // Primeira vitória
    save = updateActiveCombat(save, wonCombat, "2026-12-22T10:05:00.000Z");
    expect(save.completedChapterIds).toEqual([FIRST_CHAPTER_ID]);
    expect(Object.keys(save.claimedRewards)).toEqual([FIRST_CHAPTER_ID]);
    expect(save.claimedRewards[FIRST_CHAPTER_ID]?.storyXpEach).toBe(300);
    expect(save.lastEncounterSummary?.rewardNewlyGranted).toBe(true);
    const firstGrantedAt = save.claimedRewards[FIRST_CHAPTER_ID]?.grantedAt;

    // Chamada redundante no mesmo combate vencido não altera nem duplica
    const sameAgain = updateActiveCombat(save, wonCombat, "2026-12-22T10:06:00.000Z");
    expect(sameAgain).toBe(save);

    // Transição para tela de capítulo concluído
    save = finishChapterScreen(save, "2026-12-22T10:07:00.000Z");
    expect(save.phase).toBe("chapter_complete");

    // Rejogar o Capítulo 1 a partir do checkpoint e vencer novamente
    save = restartChapterFromCheckpoint(save, "2026-12-22T10:08:00.000Z");
    expect(save.phase).toBe("combat");
    expect(save.chapterAttempts[FIRST_CHAPTER_ID]).toBe(2);
    const replayWon = { ...save.activeCombat!, status: "party_won" as const };
    save = recordChapterVictory(save, FIRST_CHAPTER_ID, replayWon, "2026-12-22T10:09:00.000Z");

    expect(save.completedChapterIds).toEqual([FIRST_CHAPTER_ID]);
    expect(Object.keys(save.claimedRewards)).toEqual([FIRST_CHAPTER_ID]);
    expect(save.claimedRewards[FIRST_CHAPTER_ID]?.grantedAt).toBe(firstGrantedAt);
    expect(save.lastEncounterSummary?.rewardNewlyGranted).toBe(false);
  });

  test("defeat grants no rewards and checkpoint restart restores party snapshot cleanly", () => {
    const roster = buildPilotRoster();
    const initialParty = roster.slice(0, 3);
    let save = createInitialCampaignSave(initialParty);
    save = startChapterCombat(save, FIRST_CHAPTER_ID, "2026-12-22T10:00:00.000Z");
    const lostCombat = { ...save.activeCombat!, status: "party_lost" as const };

    save = updateActiveCombat(save, lostCombat, "2026-12-22T10:05:00.000Z");
    expect(save.completedChapterIds).toEqual([]);
    expect(save.claimedRewards).toEqual({});
    expect(save.lastEncounterSummary?.status).toBe("party_lost");
    expect(save.lastEncounterSummary?.rewardNewlyGranted).toBe(false);

    // Mesmo que a party ativa mude fora do checkpoint, reiniciar restaura o snapshot do checkpoint
    save = setCampaignParty(save, roster.slice(0, 1));
    const restarted = restartChapterFromCheckpoint(save, "2026-12-22T10:06:00.000Z");
    expect(restarted.phase).toBe("combat");
    expect(restarted.activeCombat?.status).toBe("active");
    expect(restarted.party.map((h) => h.id)).toEqual(initialParty.map((h) => h.id));
    expect(restarted.chapterAttempts[FIRST_CHAPTER_ID]).toBe(2);
    expect(restarted.claimedRewards).toEqual({});
    expect(restarted.completedChapterIds).toEqual([]);
  });

  test("prevents opening or starting locked chapters and resumes state accurately", () => {
    const initial = createInitialCampaignSave();
    expect(openChapterIntro(initial, "ch02-moinho-abandonado")).toBe(initial);
    expect(() => startChapterCombat(initial, "ch02-moinho-abandonado")).toThrow(/bloqueado/i);

    const resumedFresh = resumeCampaignProgress(initial);
    expect(resumedFresh.phase).toBe("prologue");

    const afterPrologue = completePrologue(resumedFresh);
    const inCombat = startChapterCombat(afterPrologue, FIRST_CHAPTER_ID);
    const backToOverview = { ...inCombat, phase: "overview" as const };
    const resumedCombat = resumeCampaignProgress(backToOverview);
    expect(resumedCombat.phase).toBe("combat");
  });
});
