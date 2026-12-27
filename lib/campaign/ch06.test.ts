import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { chooseMonsterAction } from "@/lib/ai/tactics";
import { campaignBattlePreset, matchesCampaignBattlePreset } from "@/lib/minis/campaign-battle-presets";
import { CAMPAIGN_GROUND } from "@/lib/minis/campaign-ground";
import { resolveMonsterToken } from "@/lib/minis/kaykit";
import { isDifficultTerrainCell } from "@/lib/rules/combat/monster-specials";
import { currentActor, getLegalActions } from "@/lib/rules/combat/engine";
import { footprintCells, footprintSupported, validateTerrainLayout } from "@/lib/rules/terrain";
import { initialSave, newHero, projectCoopStateForPlayer, restore, snapshot, transition } from "@/lib/server/campaign/rules";
import type { CharacterBuild } from "@/lib/rules/types";
import { DIFFICULTIES, adaptiveMonster } from "./adaptive";
import {
  CHAPTER06_DECISION_MEDIA,
  CHAPTER06_JOURNEY,
  CHAPTER06_MEDIA_CONTRACT,
  FOREST_PREDATOR_ENCOUNTER,
  FOREST_RESCUE_ENCOUNTER,
  FOREST_SCOUTS_ENCOUNTER,
} from "./ch06";
import { buildCampaignChapterCombat, isSavedAdaptivePlan, validateEncounterLayout } from "./encounter";
import {
  confirmPerception,
  emitPerceptionSignal,
  getExplorationContext,
  reportNoticed,
  resolveExplorationCheck,
} from "./exploration/resolve";
import {
  advanceJourneyEncounter,
  advanceJourneyScene,
  chooseJourneyOption,
  journeyProgress,
  journeyStage,
  skipOptionalEncounter,
} from "./journey";
import { buildPilotRoster, defaultPilotParty } from "./party";
import { POST_COMBAT_CATALOG, beginPostCombatExploration, buildPostCombatMarkers } from "./post-combat";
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
import type { CampaignDifficulty, CampaignSaveV1 } from "./types";
import { FIRST_CHAPTER_ID, canAccessChapter, getCampaignChapter, isChapterPlayable } from "./valdoria";

const CH2 = "ch02-moinho-abandonado";
const CH3 = "ch03-minas-de-cobre";
const CH4 = "ch04-cripta-sem-descanso";
const CH5 = "ch05-ponte-dos-exilados";
const CH6 = "ch06-floresta-esquecida";
const CH7 = "ch07-desfiladeiro";
const ch6 = getCampaignChapter(CH6)!;

function readRealWebpInfo(publicRelativeUrl: string) {
  const filePath = path.join(process.cwd(), "public", publicRelativeUrl);
  const buf = readFileSync(filePath);
  if (buf.length < 30 || buf.toString("ascii", 0, 4) !== "RIFF" || buf.toString("ascii", 8, 12) !== "WEBP") {
    throw new Error(`Invalid WebP header for ${publicRelativeUrl}`);
  }
  const chunk = buf.toString("ascii", 12, 16);
  let width = 0;
  let height = 0;
  if (chunk === "VP8 ") {
    // Lossy VP8 bitstream frame tag + 0x9d 0x01 0x2a start code
    if (buf[23] !== 0x9d || buf[24] !== 0x01 || buf[25] !== 0x2a) {
      throw new Error(`Invalid VP8 keyframe signature for ${publicRelativeUrl}`);
    }
    width = buf.readUInt16LE(26) & 0x3fff;
    height = buf.readUInt16LE(28) & 0x3fff;
  } else if (chunk === "VP8L") {
    if (buf[20] !== 0x2f) {
      throw new Error(`Invalid VP8L signature for ${publicRelativeUrl}`);
    }
    const bits = buf.readUInt32LE(21);
    width = (bits & 0x3fff) + 1;
    height = ((bits >> 14) & 0x3fff) + 1;
  } else if (chunk === "VP8X") {
    width = 1 + (buf[24]! | (buf[25]! << 8) | (buf[26]! << 16));
    height = 1 + (buf[27]! | (buf[28]! << 8) | (buf[29]! << 16));
  } else {
    throw new Error(`Unsupported WebP chunk "${chunk}" for ${publicRelativeUrl}`);
  }
  return {
    width,
    height,
    bytes: buf.length,
    sha256: createHash("sha256").update(buf).digest("hex"),
  };
}

const reload = (s: CampaignSaveV1) => parseCampaignSave(JSON.stringify(s)).save;

function winCombat(s: CampaignSaveV1): CampaignSaveV1 {
  return updateActiveCombat(s, {
    ...s.activeCombat!,
    status: "party_won",
    combatants: s.activeCombat!.combatants.map((c) =>
      c.team === "monsters" ? { ...c, hp: 0, conditions: ["dead"] } : c,
    ),
  });
}

function loseCombat(s: CampaignSaveV1): CampaignSaveV1 {
  return updateActiveCombat(s, {
    ...s.activeCombat!,
    status: "party_lost",
  });
}

function unlockedCh6Save(party: CharacterBuild[] = defaultPilotParty(), difficulty: CampaignDifficulty = "adventurer"): CampaignSaveV1 {
  const base = createInitialCampaignSave(party);
  const configured = configureCampaign(base, {
    version: 1,
    difficulty,
    startingLevel: party[0]?.level ?? 4,
  });
  return {
    ...configured,
    prologueCompleted: true,
    completedChapterIds: [FIRST_CHAPTER_ID, CH2, CH3, CH4, CH5],
  };
}

describe("Chapter 06 — Floresta Esquecida", () => {
  test("preserves IDs, gates unlock strictly after Ch05, and exposes valid fallback media + future contract", () => {
    expect(ch6.id).toBe(CH6);
    expect(ch6.number).toBe(6);
    expect(isChapterPlayable(ch6)).toBe(true);
    expect(canAccessChapter(ch6, [FIRST_CHAPTER_ID, CH2, CH3, CH4])).toBe(false);
    expect(canAccessChapter(ch6, [FIRST_CHAPTER_ID, CH2, CH3, CH4, CH5])).toBe(true);
    expect(canAccessChapter(getCampaignChapter(CH7), [FIRST_CHAPTER_ID, CH2, CH3, CH4, CH5])).toBe(false);

    expect(CHAPTER06_MEDIA_CONTRACT.introVideo).toBe("/campaign/valedoria/ch06-intro.mp4");
    expect(CHAPTER06_MEDIA_CONTRACT.poster).toBe("/campaign/valedoria/scenes/ch06-poster.webp");
    const intro = CHAPTER06_JOURNEY.stages.find((stage) => stage.id === "forest-arrival");
    expect(intro?.videoUrl).toBe(CHAPTER06_MEDIA_CONTRACT.introVideo);
    expect(intro?.posterUrl).toBe(CHAPTER06_MEDIA_CONTRACT.poster);
    expect(existsSync(path.join(process.cwd(), "public", CHAPTER06_MEDIA_CONTRACT.introVideo))).toBe(true);
    expect(CHAPTER06_MEDIA_CONTRACT.tecelaPoster).toBe("/campaign/valedoria/scenes/ch06-tecela-poster.webp");

    // Every active posterUrl / imageUrl on Chapter 06 stages points to a real file in public/ (zero 404s)
    const publicDir = path.resolve(process.cwd(), "public");
    expect(ch6.posterUrl).toBeTruthy();
    expect(existsSync(path.join(publicDir, ch6.posterUrl!))).toBe(true);
    for (const stage of CHAPTER06_JOURNEY.stages) {
      if (stage.posterUrl) {
        expect(existsSync(path.join(publicDir, stage.posterUrl))).toBe(true);
      }
      if (stage.kind === "choice") {
        for (const opt of stage.options) {
          if (opt.imageUrl) {
            expect(existsSync(path.join(publicDir, opt.imageUrl))).toBe(true);
          }
        }
      }
    }
  });

  test("verifies all 9 Chapter 06 decision illustrations are real 16:9 WebP assets, distinct per choice, and never use ground/map fallbacks or generic intro poster", () => {
    const expectedChoices = [
      {
        stageId: "forest-approach",
        posterUrl: CHAPTER06_DECISION_MEDIA.approachRoots,
        options: [
          { id: "flank-roots", imageUrl: CHAPTER06_DECISION_MEDIA.routeNorthRidge, nextStageId: "forest-scouts", event: "forest-scouts-flank" },
          { id: "safe-trail", imageUrl: CHAPTER06_DECISION_MEDIA.routeWestTrail, nextStageId: "forest-scouts", event: "forest-scouts-safe" },
        ],
      },
      {
        stageId: "forest-choice",
        posterUrl: CHAPTER06_DECISION_MEDIA.daraCrossroads,
        options: [
          { id: "rescue-healer", imageUrl: CHAPTER06_DECISION_MEDIA.routeNiloShelter, nextStageId: "forest-rescue", event: "forest-rescue-accepted" },
          { id: "follow-trail", imageUrl: CHAPTER06_DECISION_MEDIA.routeStoneGorge, nextStageId: "forest-nest-clue", event: "forest-rescue-declined" },
        ],
      },
      {
        stageId: "forest-nest-clue",
        posterUrl: CHAPTER06_DECISION_MEDIA.nestClue,
        options: [
          { id: "approach-high-roots", imageUrl: CHAPTER06_DECISION_MEDIA.routeNestRidge, nextStageId: "forest-predator", event: "forest-boss-approach-ridge" },
          { id: "approach-firm-flank", imageUrl: CHAPTER06_DECISION_MEDIA.routeNestCorridor, nextStageId: "forest-predator", event: "forest-boss-approach-flank" },
        ],
      },
    ] as const;

    const introPosterInfo = readRealWebpInfo(CHAPTER06_MEDIA_CONTRACT.poster);
    expect(introPosterInfo.width).toBe(1280);
    expect(introPosterInfo.height).toBe(720);

    const allUrls = new Set<string>();
    const allHashes = new Set<string>();

    const choiceStages = CHAPTER06_JOURNEY.stages.filter((stage) => stage.kind === "choice");
    expect(choiceStages.map((s) => s.id)).toEqual(expectedChoices.map((e) => e.stageId));

    for (const spec of expectedChoices) {
      const stage = choiceStages.find((s) => s.id === spec.stageId);
      expect(stage).toBeDefined();
      if (!stage || stage.kind !== "choice") continue;

      expect(stage.posterUrl).toBe(spec.posterUrl);
      expect(stage.posterUrl).toMatch(/^\/campaign\/valedoria\/scenes\/ch06-[a-z0-9-]+\.webp$/);
      expect(stage.posterUrl).not.toBe(CHAPTER06_MEDIA_CONTRACT.poster);
      expect(stage.posterUrl).not.toContain("/ground/");
      expect(stage.posterUrl).not.toContain("/maps/");

      const bannerInfo = readRealWebpInfo(stage.posterUrl!);
      expect(bannerInfo.width).toBe(1280);
      expect(bannerInfo.height).toBe(720);
      expect(bannerInfo.bytes).toBeGreaterThan(30_000);
      expect(bannerInfo.sha256).not.toBe(introPosterInfo.sha256);

      const stageUrls = new Set<string>([stage.posterUrl!]);
      const stageHashes = new Set<string>([bannerInfo.sha256]);
      allUrls.add(stage.posterUrl!);
      allHashes.add(bannerInfo.sha256);

      expect(stage.options).toHaveLength(2);
      for (const expectedOpt of spec.options) {
        const opt = stage.options.find((entry) => entry.id === expectedOpt.id);
        expect(opt).toBeDefined();
        expect(opt?.imageUrl).toBe(expectedOpt.imageUrl);
        expect(opt?.nextStageId).toBe(expectedOpt.nextStageId);
        expect(opt?.event).toBe(expectedOpt.event);
        expect(opt?.imageUrl).toMatch(/^\/campaign\/valedoria\/scenes\/ch06-[a-z0-9-]+\.webp$/);
        expect(opt?.imageUrl).not.toBe(CHAPTER06_MEDIA_CONTRACT.poster);
        expect(opt?.imageUrl).not.toContain("/ground/");
        expect(opt?.imageUrl).not.toContain("/maps/");

        const cardInfo = readRealWebpInfo(opt!.imageUrl!);
        expect(cardInfo.width).toBe(960);
        expect(cardInfo.height).toBe(540);
        expect(cardInfo.bytes).toBeGreaterThan(30_000);
        expect(cardInfo.sha256).not.toBe(introPosterInfo.sha256);

        stageUrls.add(opt!.imageUrl!);
        stageHashes.add(cardInfo.sha256);
        allUrls.add(opt!.imageUrl!);
        allHashes.add(cardInfo.sha256);
      }

      // 3 distinct images (banner + 2 options) per narrative decision
      expect(stageUrls.size).toBe(3);
      expect(stageHashes.size).toBe(3);
    }

    // All 9 Chapter 06 decision illustrations are unique files with unique binary content
    expect(allUrls.size).toBe(9);
    expect(allHashes.size).toBe(9);
  });

  test("maps all Chapter 06 encounter, scene, and ending banners to real 16:9 WebP narrative scenes (no ground/map textures) while preserving battle maps", () => {
    const expectedStagePosters: Record<string, { url: string; width: number; height: number }> = {
      "forest-arrival": { url: CHAPTER06_MEDIA_CONTRACT.poster, width: 1280, height: 720 },
      "forest-approach": { url: CHAPTER06_DECISION_MEDIA.approachRoots, width: 1280, height: 720 },
      "forest-scouts": { url: CHAPTER06_DECISION_MEDIA.approachRoots, width: 1280, height: 720 },
      "forest-choice": { url: CHAPTER06_DECISION_MEDIA.daraCrossroads, width: 1280, height: 720 },
      "forest-rescue": { url: CHAPTER06_DECISION_MEDIA.routeNiloShelter, width: 960, height: 540 },
      "forest-healer": { url: CHAPTER06_DECISION_MEDIA.routeNiloShelter, width: 960, height: 540 },
      "forest-nest-clue": { url: CHAPTER06_DECISION_MEDIA.nestClue, width: 1280, height: 720 },
      "forest-predator": { url: CHAPTER06_DECISION_MEDIA.nestClue, width: 1280, height: 720 },
      "forest-ending": { url: CHAPTER06_DECISION_MEDIA.routeStoneGorge, width: 960, height: 540 },
    };

    expect(CHAPTER06_JOURNEY.stages.map((s) => s.id)).toEqual(Object.keys(expectedStagePosters));

    for (const stage of CHAPTER06_JOURNEY.stages) {
      const expected = expectedStagePosters[stage.id];
      expect(expected).toBeDefined();
      expect(stage.posterUrl).toBe(expected!.url);
      expect(stage.posterUrl).toMatch(/^\/campaign\/valedoria\/scenes\/ch06-[a-z0-9-]+\.webp$/);
      expect(stage.posterUrl).not.toContain("/ground/");
      expect(stage.posterUrl).not.toContain("/maps/");

      const info = readRealWebpInfo(stage.posterUrl!);
      expect(info.width).toBe(expected!.width);
      expect(info.height).toBe(expected!.height);
      expect(info.bytes).toBeGreaterThan(30_000);
    }

    // Battle map backgrounds and 3D ground textures stay intact
    expect(FOREST_SCOUTS_ENCOUNTER.map.background).toBe("/maps/clareira.jpg");
    expect(FOREST_RESCUE_ENCOUNTER.map.background).toBe("/maps/clareira.jpg");
    expect(FOREST_PREDATOR_ENCOUNTER.map.background).toBe("/maps/pantano.jpg");
    expect(CAMPAIGN_GROUND[campaignBattlePreset(FOREST_SCOUTS_ENCOUNTER.id)!].asset).toBe("forest-moss-trail.webp");
    expect(CAMPAIGN_GROUND[campaignBattlePreset(FOREST_RESCUE_ENCOUNTER.id)!].asset).toBe("forest-moss-trail.webp");
    expect(CAMPAIGN_GROUND[campaignBattlePreset(FOREST_PREDATOR_ENCOUNTER.id)!].asset).toBe("forest-root-nest.webp");
  });

  test("validates all 3 Ch06 maps, vertical terrain layouts, web difficult-terrain zones, 3D scenery presets, and post-combat clues", () => {
    const encounters = [FOREST_SCOUTS_ENCOUNTER, FOREST_RESCUE_ENCOUNTER, FOREST_PREDATOR_ENCOUNTER];
    for (const enc of encounters) {
      expect(validateEncounterLayout(enc)).toEqual({ valid: true, errors: [] });
      expect(validateTerrainLayout(enc.map)).toEqual([]);
      const preset = campaignBattlePreset(enc.id);
      expect(preset).toBe(enc.id);
      expect(matchesCampaignBattlePreset(enc.map, preset!)).toBe(true);
      expect(CAMPAIGN_GROUND[preset!]).toBeDefined();
      expect(enc.map.terrainLayout?.surfaces.some((s) => s.elevationFeet === 5)).toBe(true);
      expect(enc.map.terrainLayout?.transitions.some((t) => t.mode === "ramp")).toBe(true);
      expect(enc.map.initialZones?.some((z) => z.kind === "web" && z.cells.length >= 4)).toBe(true);

      const post = POST_COMBAT_CATALOG[enc.id];
      expect(post).toBeDefined();
      const built = buildCampaignChapterCombat({
        chapter: ch6,
        party: buildPilotRoster(4).slice(0, 4),
        encounter: enc,
        settings: { version: 1, difficulty: "adventurer", startingLevel: 4 },
      });
      // Initial web zones are active difficult terrain inside the real combat state
      const webCell = enc.map.initialZones![0]!.cells[0]!;
      const [wx, wy] = webCell.split(",").map(Number);
      expect(isDifficultTerrainCell(built.combat, { x: wx!, y: wy! })).toBe(true);

      // Post-combat interactables resolve cleanly on walkable cells
      const postParty = buildPilotRoster(4).slice(0, 4);
      const fakeSave: CampaignSaveV1 = {
        ...unlockedCh6Save(postParty),
        activeChapterId: CH6,
        phase: "combat",
        checkpoint: {
          chapterId: CH6,
          stageId: enc.id.replace("valdoria-ch06-", "forest-"),
          encounterId: enc.id,
          partySnapshot: postParty,
          attempt: 1,
          savedAt: "2026-12-26T04:00:00.000Z",
        },
        activeCombat: { ...built.combat, status: "party_won" },
      };
      const withExplore = beginPostCombatExploration(fakeSave);
      expect(withExplore.postCombat?.encounterId).toBe(enc.id);
      expect(buildPostCombatMarkers(withExplore).length).toBeGreaterThanOrEqual(1);
    }
  });

  test("Route A: signal perception, flank approach, rescue Nilo, pre-boss clue, ridge approach vs A Tecelã das Raízes, retry/reload & idempotent finish", () => {
    const party = buildPilotRoster(4).slice(0, 4);
    let s = openChapterIntro(unlockedCh6Save(party), CH6);
    expect(s.phase).toBe("chapter_scene");
    expect(journeyStage(s)?.id).toBe("forest-arrival");

    // Audible/visual ambush signal before entering the trail
    s = emitPerceptionSignal(s, "forest-web-vibration", 10_000);
    const occId = Object.keys(s.exploration?.signals ?? {})[0]!;
    s = reportNoticed(s, { occurrenceId: occId }, 11_000);
    s = confirmPerception(s, { occurrenceId: occId, optionId: "web-snap" }, 12_000);
    const arrivalCtx = getExplorationContext(s);
    expect(arrivalCtx.targets.some((t) => t.id === "forest-ambush-roots")).toBe(true);
    expect(arrivalCtx.targets.some((t) => t.id === "forest-satchel-clues")).toBe(true);
    s = resolveExplorationCheck(s, {
      targetId: "forest-satchel-clues",
      actionId: "spot-forest-decoy-web",
      characterId: party[0]!.id,
    });

    // Choose northern root-ridge flank approach
    s = advanceJourneyScene(s);
    expect(journeyStage(s)?.id).toBe("forest-approach");
    s = chooseJourneyOption(s, "flank-roots");
    expect(journeyStage(s)?.id).toBe("forest-scouts");
    expect(journeyProgress(s)?.events).toContain("forest-scouts-flank");

    // Start encounter and confirm flank formation spawns near the north-west ramp
    s = startChapterCombat(s);
    const hero0 = s.activeCombat!.combatants.find((c) => c.id === party[0]!.id)!;
    expect(hero0.position).toEqual({ x: 5, y: 1 });
    expect(s.activeCombat!.zones?.some((z) => z.kind === "web")).toBe(true);

    // Reload mid-combat preserves terrainLayout, zones, and checkpoint
    const reloadedMid = reload(s);
    expect(reloadedMid.phase).toBe("combat");
    expect(reloadedMid.activeCombat?.map.terrainLayout?.revision).toBe("valdoria-ch06-scouts-v1");
    expect(reloadedMid.activeCombat?.zones?.length).toBeGreaterThanOrEqual(1);

    // Defeat + retry preserves exact flank formation & plan seed
    const seedBefore = s.activeCombat!.seed;
    s = loseCombat(s);
    s = restartChapterFromCheckpoint(s);
    expect(s.activeCombat!.seed).toBe(seedBefore);
    expect(s.activeCombat!.combatants.find((c) => c.id === party[0]!.id)!.position).toEqual({ x: 5, y: 1 });

    // Win scouts; double update does not duplicate XP/loot
    s = winCombat(s);
    const xpAfterScouts = s.party[0]!.xp;
    expect(xpAfterScouts).toBeGreaterThan(party[0]!.xp);
    expect(winCombat(s).party[0]!.xp).toBe(xpAfterScouts);
    s = advanceJourneyEncounter(s);
    expect(journeyStage(s)?.id).toBe("forest-choice");

    // Dara's choice: rescue Nilo (optional)
    s = chooseJourneyOption(s, "rescue-healer");
    expect(journeyStage(s)?.id).toBe("forest-rescue");
    expect(journeyProgress(s)?.events).toContain("forest-rescue-accepted");
    s = startChapterCombat(s);
    s = winCombat(s);
    expect(journeyProgress(s)?.events).toContain("forest-healer-rescued");
    s = advanceJourneyEncounter(s);
    expect(journeyStage(s)?.id).toBe("forest-healer");
    expect(journeyStage(s)?.prose.join(" ")).toContain("Racha-Pedra");

    // Pre-boss clue stage: emit weaver hiss signal & pick north ridge approach
    s = advanceJourneyScene(s);
    expect(journeyStage(s)?.id).toBe("forest-nest-clue");
    s = emitPerceptionSignal(s, "forest-weaver-hiss", 20_000);
    const bossOccId = Object.keys(s.exploration?.signals ?? {}).find((k) => k.includes("forest-weaver-hiss"))!;
    s = reportNoticed(s, { occurrenceId: bossOccId }, 21_000);
    s = confirmPerception(s, { occurrenceId: bossOccId, optionId: "weaver-split" }, 22_000);
    expect(getExplorationContext(s).targets.some((t) => t.id === "forest-nest-survey")).toBe(true);

    s = chooseJourneyOption(s, "approach-high-roots");
    expect(journeyStage(s)?.id).toBe("forest-predator");
    expect(journeyProgress(s)?.events).toContain("forest-boss-approach-ridge");

    // Boss battle: A Tecelã das Raízes (Large 2x2, 10 ft reach, poison + web)
    s = startChapterCombat(s);
    expect(s.activeCombat!.combatants.find((c) => c.id === party[0]!.id)!.position).toEqual({ x: 3, y: 2 });
    const boss = s.activeCombat!.combatants.find((c) => c.id === "valdoria-ch06-predator-enemy-1")!;
    expect(boss.name).toBe("A Tecelã das Raízes");
    expect(boss.templateId).toBe("monstrous-spider-large");
    expect(boss.size).toBe("large");
    expect(boss.reachFeet).toBe(10);
    expect(boss.abilitiesSpec?.some((a) => a.effect.kind === "poison")).toBe(true);
    expect(boss.abilitiesSpec?.some((a) => a.effect.kind === "web")).toBe(true);
    expect(resolveMonsterToken(boss.miniId)?.id).toBe("predadora-da-floresta");

    // Win boss -> ending -> idempotent chapter completion
    s = winCombat(s);
    expect(journeyProgress(s)?.events).toContain("forest-gorge-route-found");
    s = advanceJourneyEncounter(s);
    expect(journeyStage(s)?.id).toBe("forest-ending");

    s = finishChapterScreen(s);
    expect(s.phase).toBe("chapter_complete");
    expect(s.completedChapterIds).toContain(CH6);
    expect(s.claimedRewards[CH6]).toBeDefined();
    expect(finishChapterScreen(s)).toBe(s);
    expect(openChapterIntro(s, CH7).activeChapterId).toBe(CH7);
    expect(reload(s).completedChapterIds).toContain(CH6);
  });

  test("Route B & Route C: safe trail, declining or abandoning Nilo grants zero XP/loot and converges cleanly to A Tecelã das Raízes", () => {
    const party = buildPilotRoster(4).slice(0, 4);

    // Route B: safe trail + decline rescue + south corridor boss approach
    let s = openChapterIntro(unlockedCh6Save(party), CH6);
    s = advanceJourneyScene(s);
    s = chooseJourneyOption(s, "safe-trail");
    s = startChapterCombat(s);
    expect(s.activeCombat!.combatants.find((c) => c.id === party[0]!.id)!.position).toEqual({ x: 2, y: 5 });
    s = advanceJourneyEncounter(winCombat(s));
    const xpBeforeChoice = s.party[0]!.xp;
    s = chooseJourneyOption(s, "follow-trail");
    expect(s.party[0]!.xp).toBe(xpBeforeChoice);
    expect(journeyStage(s)?.id).toBe("forest-nest-clue");
    expect(journeyProgress(s)?.events).toContain("forest-rescue-declined");
    s = chooseJourneyOption(s, "approach-firm-flank");
    s = startChapterCombat(s);
    expect(s.activeCombat!.combatants.find((c) => c.id === party[0]!.id)!.position).toEqual({ x: 3, y: 10 });
    s = advanceJourneyEncounter(winCombat(s));
    s = finishChapterScreen(s);
    expect(s.completedChapterIds).toContain(CH6);

    // Route C: accept rescue -> abandon optional fight -> zero reward -> still finishes Ch06
    let c = openChapterIntro(unlockedCh6Save(party), CH6);
    c = advanceJourneyScene(c);
    c = chooseJourneyOption(c, "safe-trail");
    c = advanceJourneyEncounter(winCombat(startChapterCombat(c)));
    const xpBeforeRescue = c.party[0]!.xp;
    c = chooseJourneyOption(c, "rescue-healer");
    c = skipOptionalEncounter(c);
    expect(c.party[0]!.xp).toBe(xpBeforeRescue);
    expect(journeyStage(c)?.id).toBe("forest-nest-clue");
    expect(journeyProgress(c)?.events).toContain("forest-rescue-abandoned");
    expect(journeyProgress(c)?.events).not.toContain("forest-healer-rescued");
    c = chooseJourneyOption(c, "approach-high-roots");
    c = advanceJourneyEncounter(winCombat(startChapterCombat(c)));
    c = finishChapterScreen(c);
    expect(c.completedChapterIds).toContain(CH6);
  });

  test("scales Solo (1) and Parties (4, 6) across Levels 1, 3, 4, 10, 20 and all 4 difficulties with zero footprint overlap and executable AI", () => {
    const encounters = [FOREST_SCOUTS_ENCOUNTER, FOREST_RESCUE_ENCOUNTER, FOREST_PREDATOR_ENCOUNTER];
    const sizes = [1, 4, 6] as const;
    const levels = [1, 3, 4, 10, 20] as const;

    for (const partySize of sizes) {
      for (const level of levels) {
        const party = buildPilotRoster(level).slice(0, partySize);
        for (const diff of DIFFICULTIES) {
          for (const enc of encounters) {
            const { combat, plan } = buildCampaignChapterCombat({
              chapter: ch6,
              party,
              encounter: enc,
              settings: { version: 1, difficulty: diff.id, startingLevel: level },
            });
            expect(isSavedAdaptivePlan(plan)).toBe(true);
            expect(plan.units.length).toBeGreaterThanOrEqual(1);
            expect(plan.units.length).toBeLessThanOrEqual(5);

            // Check every combatant footprint is inside bounds, supported, and non-overlapping
            const seenCells = new Set<string>(combat.map.walls);
            for (const unit of combat.combatants) {
              expect(footprintSupported(combat.map, unit.position, unit.size)).toBe(true);
              for (const cell of footprintCells(unit.position, unit.size)) {
                const key = `${cell.x},${cell.y}`;
                expect(seenCells.has(key)).toBe(false);
                seenCells.add(key);
              }
            }

            if (enc.id === FOREST_PREDATOR_ENCOUNTER.id) {
              const weaverUnit = plan.units[0]!;
              expect(weaverUnit.templateId).toBe("monstrous-spider-large");
              expect(weaverUnit.name).toBe("A Tecelã das Raízes");
              const weaverDef = adaptiveMonster(weaverUnit);
              expect(weaverDef.size).toBe("large");
              expect(weaverDef.reachFeet).toBe(10);
              if (partySize === 1 && level === 1 && (diff.id === "explorer" || diff.id === "adventurer")) {
                expect(weaverDef.cr).toBeLessThanOrEqual(1);
                expect(weaverDef.hp).toBeLessThanOrEqual(16);
              }
              if (partySize >= 4 && level >= 4) {
                expect(plan.units.length).toBeGreaterThanOrEqual(2);
              }
            }
          }
        }
      }
    }

    // Smoke-test real AI decision on A Tecelã das Raízes and helpers in the 20x14 vertical webbed nest
    const bossCombat = buildCampaignChapterCombat({
      chapter: ch6,
      party: buildPilotRoster(4).slice(0, 4),
      encounter: FOREST_PREDATOR_ENCOUNTER,
      settings: { version: 1, difficulty: "heroic", startingLevel: 4 },
      activeEvents: ["forest-boss-approach-ridge"],
    }).combat;
    for (const monster of bossCombat.combatants.filter((c) => c.team === "monsters")) {
      const turnState = {
        ...bossCombat,
        turnIndex: bossCombat.initiative.findIndex((i) => i.id === monster.id),
      };
      expect(currentActor(turnState).id).toBe(monster.id);
      const actions = getLegalActions(turnState);
      expect(actions.length).toBeGreaterThan(0);
      const picked = chooseMonsterAction(turnState, { difficulty: "heroic" });
      expect(picked).toBeDefined();
    }
  });

  test("Co-op online two-player flow enters Ch06 with zones, vertical terrain, restore round-trip, and fog projection", () => {
    const now = "2026-12-26T04:00:00.000Z";
    const heroA = newHero({ userId: "p1", classId: "fighter", hero: null }, 4, "coop-ch06-h1", 101);
    const heroB = newHero({ userId: "p2", classId: "cleric", hero: null }, 4, "coop-ch06-h2", 202);
    const ch1to5 = [FIRST_CHAPTER_ID, CH2, CH3, CH4, CH5];
    let save: CampaignSaveV1 = {
      ...initialSave(heroA, { version: 1, startingLevel: 4, difficulty: "adventurer" }, now),
      party: [heroA, heroB],
      prologueCompleted: true,
      phase: "chapter_complete",
      activeChapterId: CH5,
      completedChapterIds: ch1to5,
      claimedRewards: Object.fromEntries(
        ch1to5.map((id) => [
          id,
          { chapterId: id, grantedAt: now, storyXpEach: 0, milestoneTitle: id, clueItems: [] },
        ]),
      ),
    };
    const members = [
      { userId: "p1", hero: heroA, classId: "fighter" },
      { userId: "p2", hero: heroB, classId: "cleric" },
    ];
    const step = (cmd: Parameters<typeof transition>[3]) => {
      const next = transition(save, "p1", true, cmd, now);
      save = restore(JSON.parse(JSON.stringify(snapshot(next))), next.revision, members);
      return save;
    };

    step({ type: "chapter", chapterId: CH6 });
    expect(save.activeChapterId).toBe(CH6);
    expect(save.phase).toBe("chapter_scene");
    expect(journeyStage(save)?.id).toBe("forest-arrival");

    step({ type: "advance" });
    step({ type: "choice", optionId: "flank-roots" });
    step({ type: "start" });
    expect(save.phase).toBe("combat");
    expect(save.activeCombat?.map.terrainLayout?.revision).toBe("valdoria-ch06-scouts-v1");
    expect(save.activeCombat?.zones?.some((z) => z.kind === "web")).toBe(true);
    expect(save.activeCombat?.combatants.find((c) => c.id === heroA.id)?.position).toEqual({ x: 5, y: 1 });

    const projected = projectCoopStateForPlayer(save, "p2");
    expect(projected.combatVision?.enabled).toBe(true);
    expect(projected.combatVision?.ambientLight).toBe("dim");
    expect(projected.progress.activeCombat?.zones?.some((z) => z.kind === "web")).toBe(true);
  });
});
