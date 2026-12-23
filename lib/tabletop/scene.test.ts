import { describe, expect, test } from "vitest";
import { defaultPilotParty } from "@/lib/campaign/party";
import { summarizeBuild } from "@/lib/game/build-character";
import {
  CAMPFIRE_CELL,
  NEUTRAL_NO_PERCEPTION_MESSAGE,
  alertCampParty,
  buildPerceptionQuizChoices,
  buildSceneCombatPreview,
  buildSoundCueSpec,
  createCampSceneState,
  declarePerceived,
  fireSceneCue,
  moveSceneHero,
  projectCueForViewer,
  resolveScenePerceptionCheck,
  setHeroStance,
  transitionSceneToCombat,
} from "./scene";

describe("Tabletop camp scene formation and live perception cues", () => {
  test("initializes camp around campfire with one watch hero and others sleeping", () => {
    const party = defaultPilotParty();
    const scene = createCampSceneState(party, 1234);

    const stances = Object.values(scene.placements).map((p) => p.stance);
    expect(stances.filter((s) => s === "watch")).toHaveLength(1);
    expect(stances.filter((s) => s === "sleeping")).toHaveLength(party.length - 1);

    // No hero spawns on the campfire cell
    for (const placement of Object.values(scene.placements)) {
      expect(placement.position).not.toEqual(CAMPFIRE_CELL);
    }

    // Preview combat state contains zero hidden monsters
    const preview = buildSceneCombatPreview(scene);
    expect(preview.combatants.every((c) => c.team === "party")).toBe(true);
  });

  test("clicking Percebi algo without active cue rolls zero dice and returns neutral message", () => {
    const scene = createCampSceneState(defaultPilotParty(), 1234);
    const result = declarePerceived(scene, {}, 5_000);

    expect(result.matched).toBe(false);
    expect(result.message).toBe(NEUTRAL_NO_PERCEPTION_MESSAGE);
    expect(result.state.checks).toHaveLength(0);
    expect(result.state.declarations).toHaveLength(0);
  });

  test("watch_only twig snap or low-opacity shadow is projected ONLY to watch hero, never sleeping heroes", () => {
    const scene = createCampSceneState(defaultPilotParty(), 1234);
    const watchHero = Object.values(scene.placements).find((p) => p.stance === "watch")!;
    const sleepingHero = Object.values(scene.placements).find((p) => p.stance === "sleeping")!;

    const { state: afterShadow, record } = fireSceneCue(scene, "camp-shadow-pass", 10_000);
    expect(record).not.toBeNull();
    expect(record!.eligibleHeroIds).toEqual([watchHero.heroId]);

    // Watch player receives low-opacity visual cue (no ambient caption by default!)
    const forWatch = projectCueForViewer(record, [watchHero.heroId]);
    expect(forWatch).not.toBeNull();
    expect(forWatch!.visual?.effect).toBe("silhouette_pass");
    expect(forWatch!.visual?.opacity).toBeLessThanOrEqual(0.25);
    expect(forWatch!.accessibleAmbientText).toBeUndefined();

    // Opt-in ambient captions attach description only for that viewer
    const forWatchOptIn = projectCueForViewer(record, [watchHero.heroId], {
      includeAmbientCaptions: true,
    });
    expect(forWatchOptIn?.accessibleAmbientText).toBeTruthy();

    // Sleeping player receives NOTHING (not even the silhouette cue)
    const forSleeper = projectCueForViewer(record, [sleepingHero.heroId]);
    expect(forSleeper).toBeNull();

    // No catch-up replay after TTL expires (F5 / reconnect)
    const afterReload = projectCueForViewer(record, [watchHero.heroId], {
      nowMs: 18_000,
      maxReplayAgeMs: 5_000,
    });
    expect(afterReload).toBeNull();

    // If player never speaks or clicks -> zero checks exist
    expect(afterShadow.checks).toHaveLength(0);
  });

  test("declaring perception within window lets watch hero roll real skill bonus; sleeping hero gets -10 Listen and cannot Spot", () => {
    const party = defaultPilotParty();
    const base = createCampSceneState(party, 4242);
    const watchHero = Object.values(base.placements).find((p) => p.stance === "watch")!;
    const sleepingHero = Object.values(base.placements).find((p) => p.stance === "sleeping")!;

    // Fire twig snap for all so we can test sleeping -10 Listen vs watch Listen
    const { state: fired } = fireSceneCue(base, "camp-twig-snap", 1_000, {
      audience: { kind: "all" },
    });
    const declared = declarePerceived(fired, { heroId: watchHero.heroId }, 4_000);
    expect(declared.matched).toBe(true);
    expect(declared.declaration?.elapsedMs).toBe(3_000);

    // Watch hero rolls Listen with real sheet bonus and 0 stance penalty
    const watchBuild = party.find((h) => h.id === watchHero.heroId)!;
    const expectedListen = summarizeBuild(watchBuild).skills.find((s) => s.id === "listen")!.total;
    const watchCheck = resolveScenePerceptionCheck(
      declared.state,
      { heroId: watchHero.heroId, skillId: "listen" },
      4_500,
    );
    expect(watchCheck.check).not.toBeNull();
    expect(watchCheck.check!.sheetBonus).toBe(expectedListen);
    expect(watchCheck.check!.stancePenalty).toBe(0);
    expect(watchCheck.check!.total).toBe(watchCheck.check!.d20 + expectedListen);

    // Sleeping hero trying Spot is rejected
    const sleepSpot = resolveScenePerceptionCheck(
      watchCheck.state,
      { heroId: sleepingHero.heroId, skillId: "spot" },
      4_600,
    );
    expect(sleepSpot.check).toBeNull();
    expect(sleepSpot.error).toMatch(/dormindo/i);

    // Sleeping hero rolling Listen takes SRD 3.5 -10 penalty
    const sleepListen = resolveScenePerceptionCheck(
      watchCheck.state,
      { heroId: sleepingHero.heroId, skillId: "listen" },
      4_700,
    );
    expect(sleepListen.check).not.toBeNull();
    expect(sleepListen.check!.stancePenalty).toBe(-10);
  });

  test("moving heroes and transitioning into combat preserves exact formation and applies prone only to sleeping heroes", () => {
    const party = defaultPilotParty();
    let scene = createCampSceneState(party, 999);
    const watchHero = Object.values(scene.placements).find((p) => p.stance === "watch")!;
    const sleepingHero = Object.values(scene.placements).find((p) => p.stance === "sleeping")!;

    // Move watch hero to a custom patrol cell (6, 2)
    scene = moveSceneHero(scene, watchHero.heroId, { x: 6, y: 2 });
    expect(scene.placements[watchHero.heroId]?.position).toEqual({ x: 6, y: 2 });

    // Cannot move onto campfire cell (7, 5)
    const blocked = moveSceneHero(scene, watchHero.heroId, CAMPFIRE_CELL);
    expect(blocked.placements[watchHero.heroId]?.position).toEqual({ x: 6, y: 2 });

    // Ambush while sleepers are still asleep -> sleepers start prone at exact camp cells
    const combatSurprised = transitionSceneToCombat(scene, { seed: 555 });
    const watchCombatant = combatSurprised.combatants.find((c) => c.id === watchHero.heroId)!;
    const sleepCombatant = combatSurprised.combatants.find((c) => c.id === sleepingHero.heroId)!;
    expect(watchCombatant.position).toEqual({ x: 6, y: 2 });
    expect(watchCombatant.conditions).not.toContain("prone");
    expect(sleepCombatant.position).toEqual(scene.placements[sleepingHero.heroId]!.position);
    expect(sleepCombatant.conditions).toContain("prone");

    // Alerting camp wakes everyone -> zero prone heroes on combat start
    const alerted = alertCampParty(scene);
    expect(alerted.partyAlerted).toBe(true);
    expect(Object.values(alerted.placements).every((p) => p.stance !== "sleeping")).toBe(true);

    const combatReady = transitionSceneToCombat(alerted, { seed: 555 });
    for (const c of combatReady.combatants.filter((item) => item.team === "party")) {
      expect(c.conditions).not.toContain("prone");
    }

    // Can manually switch stance back to watch
    const switched = setHeroStance(alerted, sleepingHero.heroId, "watch");
    expect(switched.placements[sleepingHero.heroId]?.stance).toBe("watch");
  });

  test("any sound from the 48-sound catalog can be fired as a tabletop perception cue with 4 deterministic quiz choices", () => {
    const base = createCampSceneState(defaultPilotParty(), 2026);
    const chainsSpec = buildSoundCueSpec("chains-drag", {
      origin: { x: 1, y: 2 },
      audience: { kind: "watch_only" },
    });
    expect(chainsSpec).not.toBeNull();
    expect(chainsSpec!.baseDc).toBe(11);

    const { record } = fireSceneCue(base, chainsSpec!, 5000);
    expect(record).not.toBeNull();

    const choicesA = buildPerceptionQuizChoices(record!, base.seed);
    const choicesB = buildPerceptionQuizChoices(record!, base.seed);
    expect(choicesA).toHaveLength(4);
    expect(choicesA).toEqual(choicesB);
    expect(choicesA.filter((c) => c.isCorrect)).toHaveLength(1);
    expect(choicesA.find((c) => c.isCorrect)?.label).toMatch(/corrente/i);
  });
});
