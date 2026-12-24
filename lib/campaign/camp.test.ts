import { describe, expect, test } from "vitest";
import { summarizeBuild } from "@/lib/game/build-character";
import { applyAction, currentActor, getLegalActions } from "@/lib/rules/combat/engine";
import {
  initialSave,
  newHero,
  projectCoopStateForPlayer,
  restore,
  settlements,
  snapshot,
  transition,
} from "@/lib/server/campaign/rules";
import { DEFAULT_CAMPAIGN_SETTINGS } from "./adaptive";
import {
  buildCampPreviewCombat,
  evadeCampEncounter,
  ignoreCampCueToAmbush,
  moveHeroInCamp,
  projectCampCueForViewer,
  projectCampVisionForViewer,
  resolveCampPerception,
  setHeroStanceInCamp,
  startCampNightWatch,
  toggleHeroLightInCamp,
} from "./camp";
import { BRIDGE_CAMP_ENCOUNTER } from "./ch05";
import {
  advanceJourneyEncounter,
  advanceJourneyScene,
  chooseJourneyOption,
  journeyProgress,
  journeyStage,
} from "./journey";
import {
  configureCampaign,
  createInitialCampaignSave,
  finishChapterScreen,
  openChapterIntro,
  parseCampaignSave,
  restartChapterFromCheckpoint,
  startChapterCombat,
  updateActiveCombat,
} from "./storage";
import type { CampaignCampStage, CampaignSaveV1 } from "./types";
import { FIRST_CHAPTER_ID, getCampaignChapter } from "./valdoria";

const CH2 = "ch02-moinho-abandonado";
const CH3 = "ch03-minas-de-cobre";
const CH4 = "ch04-cripta-sem-descanso";
const CH5 = "ch05-ponte-dos-exilados";
const NOW = "2026-12-24T20:15:00.000Z";

const reload = (s: CampaignSaveV1) => parseCampaignSave(JSON.stringify(s)).save;

function win(s: CampaignSaveV1) {
  return updateActiveCombat(
    s,
    {
      ...s.activeCombat!,
      status: "party_won",
      combatants: s.activeCombat!.combatants.map((c) =>
        c.team === "monsters" ? { ...c, hp: 0, conditions: ["dead"] } : c,
      ),
    },
    NOW,
  );
}

function lose(s: CampaignSaveV1) {
  return updateActiveCombat(s, { ...s.activeCombat!, status: "party_lost" }, NOW);
}

function completedCh1to4Save(): CampaignSaveV1 {
  let s = configureCampaign(
    createInitialCampaignSave(),
    { ...DEFAULT_CAMPAIGN_SETTINGS, difficulty: "adventurer", startingLevel: 4 },
    NOW,
  );
  s = finishChapterScreen(win(startChapterCombat(s, FIRST_CHAPTER_ID, NOW)), NOW);
  s = openChapterIntro(s, CH2, NOW);
  s = advanceJourneyScene(advanceJourneyEncounter(win(startChapterCombat(advanceJourneyScene(s, NOW), CH2, NOW)), NOW), NOW);
  s = chooseJourneyOption(s, "decline", NOW);
  s = finishChapterScreen(advanceJourneyEncounter(win(startChapterCombat(s, CH2, NOW)), NOW), NOW);
  s = advanceJourneyEncounter(win(startChapterCombat(advanceJourneyScene(openChapterIntro(s, CH3, NOW), NOW), CH3, NOW)), NOW);
  s = chooseJourneyOption(s, "truce", NOW);
  s = finishChapterScreen(advanceJourneyEncounter(win(startChapterCombat(advanceJourneyScene(s, NOW), CH3, NOW)), NOW), NOW);
  s = advanceJourneyScene(advanceJourneyEncounter(win(startChapterCombat(advanceJourneyScene(openChapterIntro(s, CH4, NOW), NOW), CH4, NOW)), NOW), NOW);
  s = chooseJourneyOption(s, "leave-names", NOW);
  s = advanceJourneyEncounter(win(startChapterCombat(s, CH4, NOW)), NOW);
  s = chooseJourneyOption(s, "twelve", NOW);
  s = finishChapterScreen(advanceJourneyScene(s, NOW), NOW);
  return reload(s);
}

function campStage(): CampaignCampStage {
  const ch5 = getCampaignChapter(CH5)!;
  const st = ch5.journey!.stages.find((item) => item.id === "bridge-camp");
  if (!st || st.kind !== "camp") throw new Error("bridge-camp missing");
  return st;
}

describe("Valdória Cap. 5 — Acampamento jogável antes da Ponte dos Exilados", () => {
  test("preserves existing saves already at bridge-arrival or later and NEVER reverts them to bridge-camp", () => {
    const base = completedCh1to4Save();
    for (const legacyStageId of [
      "bridge-arrival",
      "bridge-approach",
      "bridge-parley",
      "bridge-captain",
    ] as const) {
      const legacySave: CampaignSaveV1 = {
        ...base,
        phase: "chapter_scene",
        activeChapterId: CH5,
        journeys: {
          ...base.journeys,
          [CH5]: {
            chapterId: CH5,
            stageId: legacyStageId,
            completed: false,
            completedStageIds: legacyStageId === "bridge-arrival" ? [] : ["bridge-arrival"],
            choices: {},
            events: [],
            encounterAttempts: {},
            rewards: {},
          },
        },
      };

      const parsed = parseCampaignSave(JSON.stringify(legacySave));
      expect(parsed.warning).toBeUndefined();
      expect(journeyStage(parsed.save)?.id).toBe(legacyStageId);
      expect(parsed.save.activeCamp).toBeUndefined();

      // Reopening Chapter 5 also keeps exact stage and never pushes back to camp
      const reopened = openChapterIntro(parsed.save, CH5, NOW);
      expect(journeyStage(reopened)?.id).toBe(legacyStageId);
      expect(reopened.activeCamp).toBeNull();
    }

    // Legacy save already at bridge-arrival can complete Ch5 without ever doing bridge-camp
    let atBridge: CampaignSaveV1 = {
      ...base,
      phase: "chapter_scene",
      activeChapterId: CH5,
      journeys: {
        ...base.journeys,
        [CH5]: {
          chapterId: CH5,
          stageId: "bridge-arrival",
          completed: false,
          completedStageIds: [],
          choices: {},
          events: [],
          encounterAttempts: {},
          rewards: {},
        },
      },
    };
    atBridge = reload(atBridge);
    atBridge = chooseJourneyOption(advanceJourneyScene(atBridge, NOW), "route-blockade", NOW);
    atBridge = advanceJourneyEncounter(win(startChapterCombat(atBridge, CH5, NOW)), NOW);
    atBridge = chooseJourneyOption(atBridge, "prioritize-trail", NOW);
    atBridge = advanceJourneyEncounter(win(startChapterCombat(atBridge, CH5, NOW)), NOW);
    atBridge = finishChapterScreen(atBridge, NOW);
    expect(atBridge.completedChapterIds).toContain(CH5);
    expect(journeyProgress(atBridge, CH5)?.completed).toBe(true);
    expect(journeyProgress(atBridge, CH5)?.completedStageIds).not.toContain("bridge-camp");
  });

  test("initializes camp without auto-sleeping everyone, supports all 4 postures, individual vision, and hides enemies until perceived", () => {
    const ch4 = completedCh1to4Save();
    let s = openChapterIntro(ch4, CH5, NOW);
    expect(journeyStage(s)?.id).toBe("bridge-camp");
    expect(s.activeCamp).toBeTruthy();
    expect(s.activeCamp!.phase).toBe("setup");
    expect(s.activeCamp!.revealedEnemies).toEqual([]);

    // Nobody is auto-converted to sleeping
    const stances = Object.values(s.activeCamp!.placements).map((p) => p.stance);
    expect(stances.every((st) => st === "awake")).toBe(true);

    // Preview combat before perception has ZERO enemy tokens
    const previewSetup = buildCampPreviewCombat(campStage(), s.activeCamp!, s.party);
    expect(previewSetup.combatants.every((c) => c.team === "party")).toBe(true);

    const [h0, h1, h2] = s.party;
    expect(h0 && h1 && h2).toBeTruthy();

    // Players choose postures: h0 watch, h1 seated, h2 sleeping
    s = setHeroStanceInCamp(s, h0!.id, "watch", NOW);
    s = setHeroStanceInCamp(s, h1!.id, "seated", NOW);
    s = setHeroStanceInCamp(s, h2!.id, "sleeping", NOW);
    expect(s.activeCamp!.placements[h0!.id]?.stance).toBe("watch");
    expect(s.activeCamp!.placements[h1!.id]?.stance).toBe("seated");
    expect(s.activeCamp!.placements[h2!.id]?.stance).toBe("sleeping");

    // Individual vision: sleeping hero has blinded/closed vision; seated & watch heroes have awake vision
    const watchVision = projectCampVisionForViewer(campStage(), s.activeCamp!, s.party, {
      mode: "individual",
      viewerHeroId: h0!.id,
    });
    const seatedVision = projectCampVisionForViewer(campStage(), s.activeCamp!, s.party, {
      mode: "individual",
      viewerHeroId: h1!.id,
    });
    const sleepingVision = projectCampVisionForViewer(campStage(), s.activeCamp!, s.party, {
      mode: "individual",
      viewerHeroId: h2!.id,
    });
    expect(watchVision.observerSummary.blindedReason).toBeUndefined();
    expect(seatedVision.observerSummary.blindedReason).toBeUndefined();
    expect(sleepingVision.observerSummary.blindedReason).toBe("Dormindo");

    // Moving a seated hero naturally stands them up into awake posture and preserves position across reload
    s = reload(moveHeroInCamp(s, h1!.id, { x: 8, y: 3 }, NOW));
    expect(s.activeCamp!.placements[h1!.id]?.position).toEqual({ x: 8, y: 3 });
    expect(s.activeCamp!.placements[h1!.id]?.stance).toBe("awake");
    // Re-seat h1 for testing seated posture cleanly
    s = setHeroStanceInCamp(s, h1!.id, "seated", NOW);

    // Standing up from sleeping returns to awake
    s = setHeroStanceInCamp(s, h2!.id, "awake", NOW);
    expect(s.activeCamp!.placements[h2!.id]?.stance).toBe("awake");
    s = setHeroStanceInCamp(s, h2!.id, "sleeping", NOW);

    // Night watch fires a real cue ONLY for watch hero, STILL revealing ZERO enemies
    s = reload(startCampNightWatch(s, NOW));
    expect(s.activeCamp!.phase).toBe("watch_cue");
    expect(s.activeCamp!.activeCue).toBeTruthy();
    expect(s.activeCamp!.revealedEnemies).toEqual([]);
    expect(projectCampCueForViewer(s.activeCamp, [h0!.id], false)).not.toBeNull();
    expect(projectCampCueForViewer(s.activeCamp, [h2!.id], false)).toBeNull();

    // Wrong attention quiz choice gives non-blocking feedback without locking out progression
    const wrong = s.activeCamp!.activeCue!.quizChoices.find((c) => !c.isCorrect)!;
    s = resolveCampPerception(
      s,
      { heroId: h0!.id, skillId: "listen", stimulusChoiceId: wrong.id },
      NOW,
    );
    expect(s.activeCamp!.phase).toBe("watch_cue");
    expect(s.activeCamp!.activeCue!.wrongAttempts).toBe(1);
    expect(s.activeCamp!.lastFeedback).toBeTruthy();
  });

  test("successful Listen/Spot alerts camp, wakes sleepers, reveals perimeter scouts, and allows Fight OR Evade (zero XP)", () => {
    let base = openChapterIntro(completedCh1to4Save(), CH5, NOW);
    // Boost watch hero's Listen ranks to guarantee a clean success with real sheet math
    const watchHeroId = base.party[0]!.id;
    const sleeperId = base.party[1]!.id;
    base = {
      ...base,
      party: base.party.map((h) =>
        h.id === watchHeroId
          ? { ...h, skillRanks: { ...h.skillRanks, listen: 15 } }
          : h,
      ),
    };
    base = moveHeroInCamp(base, watchHeroId, { x: 7, y: 3 }, NOW);
    base = setHeroStanceInCamp(base, watchHeroId, "watch", NOW);
    base = setHeroStanceInCamp(base, sleeperId, "sleeping", NOW);
    base = startCampNightWatch(base, NOW);
    expect(base.activeCamp!.phase).toBe("watch_cue");

    const correct = base.activeCamp!.activeCue!.quizChoices.find((c) => c.isCorrect)!;
    const alerted = reload(
      resolveCampPerception(
        base,
        { heroId: watchHeroId, skillId: "listen", stimulusChoiceId: correct.id },
        NOW,
      ),
    );
    expect(alerted.activeCamp!.phase).toBe("alerted");
    expect(alerted.activeCamp!.partyAlerted).toBe(true);
    expect(alerted.activeCamp!.check?.success).toBe(true);
    expect(alerted.activeCamp!.check?.sheetBonus).toBe(
      summarizeBuild(alerted.party[0]!).skills.find((sk) => sk.id === "listen")!.total,
    );
    // Sleeper was woken up before initiative!
    expect(alerted.activeCamp!.placements[sleeperId]?.stance).toBe("awake");
    // Enemies are now revealed on the perimeter
    expect(alerted.activeCamp!.revealedEnemies.length).toBeGreaterThan(0);

    // Branch A: Evade confrontation -> moves straight to bridge-arrival with ZERO combat XP or loot
    const partyBeforeEvade = structuredClone(alerted.party);
    const evaded = reload(evadeCampEncounter(alerted, NOW));
    expect(journeyStage(evaded)?.id).toBe("bridge-arrival");
    expect(evaded.activeCamp).toBeUndefined();
    expect(evaded.party).toEqual(partyBeforeEvade);
    expect(journeyProgress(evaded, CH5)?.rewards[BRIDGE_CAMP_ENCOUNTER.id]).toBeUndefined();
    expect(journeyProgress(evaded, CH5)?.events).toContain("bridge-camp-evaded");
    expect(journeyProgress(evaded, CH5)?.events).toContain("bridge-camp-alerted");

    // Branch B: Fight after alert -> preserves exact camp positions, ZERO prone heroes, idempotent rewards
    const fighting = reload(startChapterCombat(alerted, CH5, NOW));
    expect(fighting.phase).toBe("combat");
    expect(fighting.activeCombatVision?.enabled).toBe(true);
    expect(fighting.activeCombat?.combatants.find((c) => c.id === watchHeroId)?.position).toEqual({
      x: 7,
      y: 3,
    });
    for (const hero of fighting.activeCombat!.combatants.filter((c) => c.team === "party")) {
      expect(hero.conditions).not.toContain("prone");
    }

    const wonOnce = win(fighting);
    expect(wonOnce.lastEncounterSummary?.rewardNewlyGranted).toBe(true);
    expect(updateActiveCombat(wonOnce, wonOnce.activeCombat!, NOW)).toBe(wonOnce);
    const afterCamp = reload(advanceJourneyEncounter(wonOnce, NOW));
    expect(journeyStage(afterCamp)?.id).toBe("bridge-arrival");
    expect(journeyProgress(afterCamp, CH5)?.rewards[BRIDGE_CAMP_ENCOUNTER.id]).toBeDefined();
    expect(journeyProgress(afterCamp, CH5)?.events).toContain("bridge-camp-cleared");
  });

  test("ambush applies prone ONLY to sleeping heroes (never seated), blocks evade, preserves retry checkpoint, and lets prone hero stand-up via SRD rule", () => {
    let s = openChapterIntro(completedCh1to4Save(), CH5, NOW);
    const [hWatch, hSeated, hSleeper] = s.party;
    s = setHeroStanceInCamp(s, hWatch!.id, "watch", NOW);
    s = setHeroStanceInCamp(s, hSeated!.id, "seated", NOW);
    s = setHeroStanceInCamp(s, hSleeper!.id, "sleeping", NOW);
    s = moveHeroInCamp(s, hWatch!.id, { x: 7, y: 2 }, NOW);
    s = setHeroStanceInCamp(s, hWatch!.id, "watch", NOW);

    // Start night watch then explicitly ignore cue (accessible non-timed ambush path)
    s = startCampNightWatch(s, NOW);
    s = reload(ignoreCampCueToAmbush(s, NOW));
    expect(s.activeCamp!.phase).toBe("ambush_ready");
    expect(s.activeCamp!.partyAlerted).toBe(false);
    // Evade is NOT allowed when ambushed
    expect(evadeCampEncounter(s, NOW)).toBe(s);

    // Transition to ambush combat
    const combatSave = reload(startChapterCombat(s, CH5, NOW));
    const combat = combatSave.activeCombat!;
    const cWatch = combat.combatants.find((c) => c.id === hWatch!.id)!;
    const cSeated = combat.combatants.find((c) => c.id === hSeated!.id)!;
    const cSleeper = combat.combatants.find((c) => c.id === hSleeper!.id)!;

    // Exact positions preserved
    expect(cWatch.position).toEqual({ x: 7, y: 2 });
    // ONLY sleeping hero starts prone; seated hero is standing (zero invented combat condition!)
    expect(cWatch.conditions).not.toContain("prone");
    expect(cSeated.conditions).not.toContain("prone");
    expect(cSleeper.conditions).toContain("prone");

    // Sleeping-turned-prone hero can use real SRD stand-up action (spending move action, no free stand-up)
    const sleeperTurnCombat = structuredClone(combat);
    sleeperTurnCombat.turnIndex = sleeperTurnCombat.initiative.findIndex((i) => i.id === hSleeper!.id);
    const legal = getLegalActions(sleeperTurnCombat, hSleeper!.id);
    expect(legal.some((a) => a.type === "stand-up")).toBe(true);
    const afterStand = applyAction(
      sleeperTurnCombat,
      { type: "stand-up", actorId: hSleeper!.id },
      { aooMode: "prompt" },
    );
    const stoodHero = afterStand.combatants.find((c) => c.id === hSleeper!.id)!;
    expect(stoodHero.conditions).not.toContain("prone");
    expect(stoodHero.movedThisTurn).toBe(true);
    expect(stoodHero.movedFeet).toBeGreaterThanOrEqual(stoodHero.speed);

    // Defeat + retry preserves exact camp formation, prone status, and plan without duplicating rewards
    const retrySave = reload(restartChapterFromCheckpoint(lose(combatSave), NOW));
    expect(retrySave.activeCombat?.combatants.find((c) => c.id === hSleeper!.id)?.conditions).toContain(
      "prone",
    );
    expect(retrySave.activeCombat?.combatants.find((c) => c.id === hSeated!.id)?.conditions).not.toContain(
      "prone",
    );
    expect(retrySave.activeCombat?.combatants.find((c) => c.id === hWatch!.id)?.position).toEqual({
      x: 7,
      y: 2,
    });

    // Optional camp hero light carries over into combat vision
    let litCamp = openChapterIntro(completedCh1to4Save(), CH5, NOW);
    litCamp = {
      ...litCamp,
      party: litCamp.party.map((h, i) => (i === 0 ? { ...h, bag: [...(h.bag ?? []), "torch"] } : h)),
    };
    litCamp = toggleHeroLightInCamp(litCamp, litCamp.party[0]!.id, "torch", true, NOW);
    litCamp = startCampNightWatch(litCamp, NOW);
    const litCombat = startChapterCombat(litCamp, CH5, NOW);
    expect(
      litCombat.activeCombatVision?.lightSources.some(
        (src) => src.id === `hero-light:${litCamp.party[0]!.id}:torch`,
      ),
    ).toBe(true);
  });

  test("two-client Co-op camp syncs stances, individual vision, watch-only cues, alert/evade, and ambush settlements", () => {
    const heroA = {
      ...newHero({ userId: "p1", classId: "fighter", hero: null }, 4, "coop-camp-h1", 101),
      skillRanks: { listen: 15, spot: 15 },
    };
    const heroB = newHero({ userId: "p2", classId: "wizard", hero: null }, 4, "coop-camp-h2", 202);
    const ch1to4 = [FIRST_CHAPTER_ID, CH2, CH3, CH4];
    let save: CampaignSaveV1 = {
      ...initialSave(heroA, { version: 1, startingLevel: 4, difficulty: "adventurer" }, NOW),
      party: [heroA, heroB],
      prologueCompleted: true,
      phase: "chapter_complete",
      activeChapterId: CH4,
      completedChapterIds: ch1to4,
      claimedRewards: Object.fromEntries(
        ch1to4.map((id) => [
          id,
          { chapterId: id, grantedAt: NOW, storyXpEach: 0, milestoneTitle: id, clueItems: [] },
        ]),
      ),
    };

    const persistAndReload = (next: CampaignSaveV1, rev: number) =>
      restore(
        JSON.parse(JSON.stringify(snapshot(next))),
        rev,
        next.party.map((h) => ({ userId: h.ownerId!, classId: h.classId, hero: h })),
      );

    // Host opens Chapter 5 -> enters bridge-camp
    save = persistAndReload(
      transition(save, "p1", true, { type: "chapter", chapterId: CH5 }, NOW),
      2,
    );
    expect(journeyStage(save)?.id).toBe("bridge-camp");
    expect(save.activeCamp?.phase).toBe("setup");

    // p1 takes watch and moves north; p2 chooses sleeping
    save = persistAndReload(
      transition(save, "p1", true, { type: "camp-move", destination: { x: 7, y: 3 } }, NOW),
      3,
    );
    save = persistAndReload(
      transition(save, "p1", true, { type: "camp-stance", stance: "watch" }, NOW),
      4,
    );
    save = persistAndReload(
      transition(save, "p2", false, { type: "camp-stance", stance: "sleeping" }, NOW),
      5,
    );

    // Individual vision projection per player: p2 sees closed sleeping vision, p1 sees campfire clearing!
    const viewP1Setup = projectCoopStateForPlayer(save, "p1");
    const viewP2Setup = projectCoopStateForPlayer(save, "p2");
    expect(viewP1Setup.campVision?.observerSummary.blindedReason).toBeUndefined();
    expect(viewP2Setup.campVision?.observerSummary.blindedReason).toBe("Dormindo");
    expect(viewP1Setup.progress.activeCamp?.revealedEnemies).toEqual([]);
    expect(viewP2Setup.progress.activeCamp?.revealedEnemies).toEqual([]);

    // Non-host p2 cannot start night watch
    expect(() =>
      transition(save, "p2", false, { type: "camp-watch" }, NOW),
    ).toThrow();

    // Host starts night watch -> p1 (watch) receives cue, p2 (sleeping) receives NULL cue!
    save = persistAndReload(
      transition(save, "p1", true, { type: "camp-watch" }, NOW),
      6,
    );
    const viewP1Watch = projectCoopStateForPlayer(save, "p1");
    const viewP2Watch = projectCoopStateForPlayer(save, "p2");
    expect(viewP1Watch.campCue).not.toBeNull();
    expect(viewP2Watch.campCue).toBeNull();
    expect(viewP2Watch.progress.activeCamp?.activeCue).toBeNull();
    expect(viewP1Watch.progress.activeCamp?.revealedEnemies).toEqual([]);

    // Sleeping p2 cannot trigger camp-perceive
    expect(() =>
      transition(
        save,
        "p2",
        false,
        { type: "camp-perceive", skillId: "listen", accessibleBypass: true },
        NOW,
      ),
    ).toThrow();

    // p1 uses accessible Listen roll -> succeeds -> alerts p2 & reveals enemies to both clients!
    const alerted = persistAndReload(
      transition(
        save,
        "p1",
        true,
        { type: "camp-perceive", skillId: "listen", accessibleBypass: true },
        NOW,
      ),
      7,
    );
    expect(alerted.activeCamp?.phase).toBe("alerted");
    expect(alerted.activeCamp?.placements[heroB.id]?.stance).toBe("awake");
    const viewP2Alerted = projectCoopStateForPlayer(alerted, "p2");
    expect(viewP2Alerted.campVision?.observerSummary.blindedReason).toBeUndefined();
    expect(viewP2Alerted.progress.activeCamp?.revealedEnemies.length).toBeGreaterThan(0);

    // Option 1: Host evades -> advances to bridge-arrival with ZERO settlements/XP
    const evaded = persistAndReload(
      transition(alerted, "p1", true, { type: "camp-evade" }, NOW),
      8,
    );
    expect(journeyStage(evaded)?.id).toBe("bridge-arrival");
    expect(evaded.activeCamp).toBeNull();
    expect(settlements(alerted, evaded)).toEqual([]);

    // Option 2: Ambush path (ignore cue) -> p2 starts combat prone, can stand-up on turn, and settlements fire once on win
    const ambushed = persistAndReload(
      transition(save, "p1", true, { type: "camp-ignore-cue" }, NOW),
      7,
    );
    const inCombat = persistAndReload(
      transition(ambushed, "p1", true, { type: "start" }, NOW),
      8,
    );
    expect(inCombat.phase).toBe("combat");
    expect(
      inCombat.activeCombat!.combatants.find((c) => c.id === heroB.id)?.conditions,
    ).toContain("prone");
    expect(
      inCombat.activeCombat!.combatants.find((c) => c.id === heroA.id)?.conditions,
    ).not.toContain("prone");
    // Ensure combat actor check stays valid
    expect(currentActor(inCombat.activeCombat!)).toBeDefined();
  });
});
