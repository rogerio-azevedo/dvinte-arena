import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { chooseMonsterAction } from "@/lib/ai/tactics";
import { MAX_STAGE } from "@/lib/game/progression";
import { campaignBattlePreset, matchesCampaignBattlePreset } from "@/lib/minis/campaign-battle-presets";
import { CAMPAIGN_GROUND } from "@/lib/minis/campaign-ground";
import { resolveMonsterToken } from "@/lib/minis/kaykit";
import { isDifficultTerrainCell } from "@/lib/rules/combat/monster-specials";
import { currentActor, getLegalActions } from "@/lib/rules/combat/engine";
import { ceilingAt, footprintCells, footprintSupported, validateTerrainLayout } from "@/lib/rules/terrain";
import { initialSave, newHero, projectCoopStateForPlayer, restore, snapshot, transition } from "@/lib/server/campaign/rules";
import type { CharacterBuild } from "@/lib/rules/types";
import { DIFFICULTIES, adaptiveMonster } from "./adaptive";
import {
  ABYSS_GUARDIAN_ENCOUNTER,
  ABYSS_SHADES_ENCOUNTER,
  CHAPTER12_JOURNEY,
  CHAPTER12_MEDIA_CONTRACT,
  buildCampaignEpilogueVignettes,
} from "./ch12";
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
import {
  FIRST_CHAPTER_ID,
  canAccessChapter,
  getCampaignChapter,
  getNextChapter,
  isChapterPlayable,
} from "./valdoria";

const CH2 = "ch02-moinho-abandonado";
const CH3 = "ch03-minas-de-cobre";
const CH4 = "ch04-cripta-sem-descanso";
const CH5 = "ch05-ponte-dos-exilados";
const CH6 = "ch06-floresta-esquecida";
const CH7 = "ch07-desfiladeiro";
const CH8 = "ch08-torre-de-racha-pedra";
const CH9 = "ch09-passagem-inundada";
const CH10 = "ch10-cidade-sitiada";
const CH11 = "ch11-ultimo-sineiro";
const CH12 = "ch12-coracao-do-abismo";
const ch12 = getCampaignChapter(CH12)!;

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

function unlockedCh12Save(
  party: CharacterBuild[] = defaultPilotParty(),
  difficulty: CampaignDifficulty = "adventurer",
): CampaignSaveV1 {
  const base = createInitialCampaignSave(party);
  const configured = configureCampaign(base, {
    version: 1,
    difficulty,
    startingLevel: party[0]?.level ?? 9,
  });
  return {
    ...configured,
    prologueCompleted: true,
    completedChapterIds: [FIRST_CHAPTER_ID, CH2, CH3, CH4, CH5, CH6, CH7, CH8, CH9, CH10, CH11],
  };
}

describe("Chapter 12 — Coração do Abismo (Campaign Finale)", () => {
  test("preserves IDs, MAX_STAGE = 8, strict unlock after Ch11, no next chapter, and valid fallback media", () => {
    expect(MAX_STAGE).toBe(8);
    expect(ch12.id).toBe(CH12);
    expect(ch12.number).toBe(12);
    expect(isChapterPlayable(ch12)).toBe(true);
    expect(canAccessChapter(ch12, [FIRST_CHAPTER_ID, CH2, CH3, CH4, CH5, CH6, CH7, CH8, CH9, CH10])).toBe(false);
    expect(canAccessChapter(ch12, [FIRST_CHAPTER_ID, CH2, CH3, CH4, CH5, CH6, CH7, CH8, CH9, CH10, CH11])).toBe(true);
    expect(getNextChapter(CH12)).toBeUndefined();

    for (const stage of CHAPTER12_JOURNEY.stages) {
      if (stage.kind === "encounter") {
        expect(stage.lootStage).toBeLessThanOrEqual(MAX_STAGE);
      }
    }

    expect(CHAPTER12_MEDIA_CONTRACT.introVideo).toBe("/campaign/valedoria/ch12-intro.mp4");
    expect(CHAPTER12_MEDIA_CONTRACT.epilogueVideo).toBe("/campaign/valedoria/ch12-epilogue.mp4");
    expect(CHAPTER12_MEDIA_CONTRACT.poster).toBe("/campaign/valedoria/scenes/ch12-poster.webp");
    const intro = CHAPTER12_JOURNEY.stages.find((stage) => stage.id === "abyss-arrival");
    expect(intro?.videoUrl).toBe(CHAPTER12_MEDIA_CONTRACT.introVideo);
    expect(intro?.posterUrl).toBe(CHAPTER12_MEDIA_CONTRACT.poster);
    expect(existsSync(path.join(process.cwd(), "public", CHAPTER12_MEDIA_CONTRACT.introVideo))).toBe(true);

    const publicDir = path.resolve(process.cwd(), "public");
    expect(ch12.posterUrl).toBeTruthy();
    expect(existsSync(path.join(publicDir, ch12.posterUrl!))).toBe(true);
    for (const stage of CHAPTER12_JOURNEY.stages) {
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

  test("validates both Ch12 maps, South Ancient Arch ceiling (20 ft), Huge 3×3 Boss cavern geometry, difficult fissures, 3D scenery, and post-combat", () => {
    const encounters = [ABYSS_SHADES_ENCOUNTER, ABYSS_GUARDIAN_ENCOUNTER];
    for (const enc of encounters) {
      expect(validateEncounterLayout(enc)).toEqual({ valid: true, errors: [] });
      expect(validateTerrainLayout(enc.map)).toEqual([]);
      const preset = campaignBattlePreset(enc.id);
      expect(preset).toBe(enc.id);
      expect(matchesCampaignBattlePreset(enc.map, preset!)).toBe(true);
      expect(CAMPAIGN_GROUND[preset!]).toBeDefined();
      expect(enc.map.terrainLayout?.surfaces.some((s) => s.elevationFeet === 5)).toBe(true);
      expect(enc.map.terrainLayout?.surfaces.some((s) => s.elevationFeet === 10)).toBe(true);
      expect(enc.map.initialZones?.some((z) => z.kind === "difficult-terrain")).toBe(true);

      const post = POST_COMBAT_CATALOG[enc.id];
      expect(post).toBeDefined();
      const built = buildCampaignChapterCombat({
        chapter: ch12,
        party: buildPilotRoster(9).slice(0, 4),
        encounter: enc,
        settings: { version: 1, difficulty: "adventurer", startingLevel: 9 },
      });

      const fissureCell = enc.map.initialZones![0]!.cells[0]!;
      const [fx, fy] = fissureCell.split(",").map(Number);
      expect(isDifficultTerrainCell(built.combat, { x: fx!, y: fy! })).toBe(true);

      if (enc.id === ABYSS_SHADES_ENCOUNTER.id) {
        expect(ceilingAt(built.combat.map, { x: 8, y: 10 })).toBe(20);
        expect(ceilingAt(built.combat.map, { x: 2, y: 2 })).toBe(90);
        const shade = built.combat.combatants.find((c) => c.id === "valdoria-ch12-shades-enemy-1")!;
        expect(shade.flight?.mode).toBe("flying");
        expect(shade.incorporeal).toBe(true);
      } else {
        const boss = built.combat.combatants.find((c) => c.id === "valdoria-ch12-guardian-enemy-1")!;
        expect(boss.size).toBe("huge");
        expect(boss.construct).toBe(true);
        expect(boss.critImmune).toBe(true);
        expect(boss.reachFeet).toBe(10);
        expect(boss.abilitiesSpec).toBeUndefined();
        expect(resolveMonsterToken(boss.miniId)?.id).toBe("guardiao-do-abismo");
        expect(footprintCells(boss.position, boss.size)).toHaveLength(9);
        expect(footprintSupported(built.combat.map, boss.position, boss.size)).toBe(true);
        // Huge 3×3 Guardian cannot climb onto the narrow 2-row North Bronze Ring terrace
        expect(footprintSupported(built.combat.map, { x: 6, y: 1 }, "huge")).toBe(false);
      }

      const postParty = buildPilotRoster(9).slice(0, 4);
      const fakeSave: CampaignSaveV1 = {
        ...unlockedCh12Save(postParty),
        activeChapterId: CH12,
        phase: "combat",
        checkpoint: {
          chapterId: CH12,
          stageId: enc.id.replace("valdoria-ch12-", "abyss-"),
          encounterId: enc.id,
          partySnapshot: postParty,
          attempt: 1,
          savedAt: "2026-12-26T06:35:00.000Z",
        },
        activeCombat: { ...built.combat, status: "party_won" },
      };
      const withExplore = beginPostCombatExploration(fakeSave);
      expect(withExplore.postCombat?.encounterId).toBe(enc.id);
      expect(buildPostCombatMarkers(withExplore).length).toBeGreaterThanOrEqual(1);
    }
  });

  test("Ending A (record-truth): rift signal, north ridge, Huge 3×3 Boss, narrative seal (abyss-sealed), conditional epilogue omits unrecorded events & idempotent finish", () => {
    const party = buildPilotRoster(9).slice(0, 4);
    const seedSave: CampaignSaveV1 = {
      ...unlockedCh12Save(party),
      journeys: {
        [CH6]: {
          chapterId: CH6,
          stageId: "forest-ending",
          completed: true,
          completedStageIds: ["forest-ending"],
          choices: {},
          events: ["forest-healer-rescued"],
          encounterAttempts: {},
          rewards: {},
        },
        [CH11]: {
          chapterId: CH11,
          stageId: "bell-ending",
          completed: true,
          completedStageIds: ["bell-ending"],
          choices: {},
          events: ["bell-odran-heard"],
          encounterAttempts: {},
          rewards: {},
        },
      },
    };
    let s = openChapterIntro(seedSave, CH12);
    expect(s.phase).toBe("chapter_scene");
    expect(journeyStage(s)?.id).toBe("abyss-arrival");

    s = emitPerceptionSignal(s, "abyss-rift-hum", 10_000);
    const occId = Object.keys(s.exploration?.signals ?? {})[0]!;
    s = reportNoticed(s, { occurrenceId: occId }, 11_000);
    s = confirmPerception(s, { occurrenceId: occId, optionId: "rift-shades" }, 12_000);
    const arrivalCtx = getExplorationContext(s);
    expect(arrivalCtx.targets.some((t) => t.id === "abyss-twelve-marks")).toBe(true);
    expect(arrivalCtx.targets.some((t) => t.id === "abyss-fissure-scouting")).toBe(true);
    s = resolveExplorationCheck(s, {
      targetId: "abyss-twelve-marks",
      actionId: "search-abyss-slot",
      characterId: party[0]!.id,
    });

    s = advanceJourneyScene(s);
    expect(journeyStage(s)?.id).toBe("abyss-approach");
    s = chooseJourneyOption(s, "ridge-foundation");
    expect(journeyStage(s)?.id).toBe("abyss-shades");
    expect(journeyProgress(s)?.events).toContain("abyss-shades-ridge");

    s = startChapterCombat(s);
    expect(s.activeCombat!.combatants.find((c) => c.id === party[0]!.id)!.position).toEqual({ x: 3, y: 1 });
    const reloadedMid = reload(s);
    expect(reloadedMid.activeCombat?.map.terrainLayout?.revision).toBe("valdoria-ch12-shades-v1");

    const seedBefore = s.activeCombat!.seed;
    s = loseCombat(s);
    s = restartChapterFromCheckpoint(s);
    expect(s.activeCombat!.seed).toBe(seedBefore);
    expect(s.activeCombat!.combatants.find((c) => c.id === party[0]!.id)!.position).toEqual({ x: 3, y: 1 });

    s = winCombat(s);
    const xpAfterShades = s.party[0]!.xp;
    expect(xpAfterShades).toBeGreaterThan(party[0]!.xp);
    expect(winCombat(s).party[0]!.xp).toBe(xpAfterShades);
    s = advanceJourneyEncounter(s);
    expect(journeyStage(s)?.id).toBe("abyss-guardian");

    s = startChapterCombat(s);
    expect(s.activeCombat!.combatants.find((c) => c.id === party[0]!.id)!.position).toEqual({ x: 2, y: 1 });
    const boss = s.activeCombat!.combatants.find((c) => c.id === "valdoria-ch12-guardian-enemy-1")!;
    expect(boss.name).toBe("Guardião do Abismo");
    expect(boss.size).toBe("huge");
    expect(resolveMonsterToken(boss.miniId)?.id).toBe("guardiao-do-abismo");

    s = winCombat(s);
    const xpAfterBoss = s.party[0]!.xp;
    expect(xpAfterBoss).toBeGreaterThan(xpAfterShades);
    s = advanceJourneyEncounter(s);
    expect(journeyStage(s)?.id).toBe("abyss-seal");

    // Narrative alignment of twelve marks emits abyss-sealed without any class/item requirement
    s = advanceJourneyScene(s);
    expect(journeyStage(s)?.id).toBe("abyss-choice");
    expect(journeyProgress(s)?.events).toContain("abyss-sealed");
    expect(s.party[0]!.xp).toBe(xpAfterBoss);

    // Memorial choice A: record-truth -> abyss-ending-truth
    s = chooseJourneyOption(s, "record-truth");
    expect(journeyStage(s)?.id).toBe("abyss-ending-truth");
    expect(journeyProgress(s)?.events).toContain("abyss-truth-recorded");
    expect(s.party[0]!.xp).toBe(xpAfterBoss);

    s = finishChapterScreen(s);
    expect(s.phase).toBe("chapter_complete");
    expect(s.completedChapterIds).toContain(CH12);
    expect(s.completedChapterIds).toHaveLength(12);
    expect(s.claimedRewards[CH12]).toBeDefined();
    expect(finishChapterScreen(s)).toBe(s);

    const reloadedFinal = reload(s);
    expect(reloadedFinal.completedChapterIds).toContain(CH12);
    expect(journeyProgress(reloadedFinal, CH12)?.events).toContain("abyss-sealed");
    expect(journeyProgress(reloadedFinal, CH12)?.events).toContain("abyss-truth-recorded");

    // Conditional epilogue includes ONLY recorded events, NEVER unrecorded ones
    const vignettes = buildCampaignEpilogueVignettes(reloadedFinal);
    const ids = vignettes.map((v) => v.id);
    expect(ids).toContain("forest-healer-rescued");
    expect(ids).toContain("bell-odran-heard");
    expect(ids).toContain("abyss-truth-recorded");
    expect(ids).not.toContain("tome-rescued");
    expect(ids).not.toContain("aqueduct-path-marked");
    expect(ids).not.toContain("city-refuge-warned");
    expect(ids).not.toContain("abyss-vigil-recorded");
  });

  test("Ending B (preserve-vigil): south arch approach, main cavern entry, and discreet vigil memorial close campaign cleanly", () => {
    const party = buildPilotRoster(9).slice(0, 4);
    let s = openChapterIntro(unlockedCh12Save(party), CH12);
    s = advanceJourneyScene(s);
    s = chooseJourneyOption(s, "fissure-direct");
    s = startChapterCombat(s);
    expect(s.activeCombat!.combatants.find((c) => c.id === party[0]!.id)!.position).toEqual({ x: 2, y: 9 });
    s = advanceJourneyEncounter(winCombat(s));

    s = startChapterCombat(s);
    expect(s.activeCombat!.combatants.find((c) => c.id === party[0]!.id)!.position).toEqual({ x: 2, y: 5 });
    s = advanceJourneyEncounter(winCombat(s));
    s = advanceJourneyScene(s); // abyss-seal -> abyss-choice

    const xpBefore = s.party[0]!.xp;
    s = chooseJourneyOption(s, "preserve-vigil");
    expect(s.party[0]!.xp).toBe(xpBefore);
    expect(journeyStage(s)?.id).toBe("abyss-ending-vigil");
    expect(journeyProgress(s)?.events).toContain("abyss-vigil-recorded");

    s = finishChapterScreen(s);
    expect(s.phase).toBe("chapter_complete");
    expect(s.completedChapterIds).toContain(CH12);
    const vignettes = buildCampaignEpilogueVignettes(s);
    expect(vignettes.map((v) => v.id)).toEqual(["abyss-vigil-recorded"]);
  });

  test("scales Solo (1) and Parties (4, 6) across Levels 1, 3, 9, 12, 20 and 4 difficulties with Solo boss isolated (no helpers) and executable Huge 3×3 AI", () => {
    const encounters = [ABYSS_SHADES_ENCOUNTER, ABYSS_GUARDIAN_ENCOUNTER];
    const sizes = [1, 4, 6] as const;
    const levels = [1, 3, 9, 12, 20] as const;

    for (const partySize of sizes) {
      for (const level of levels) {
        const party = buildPilotRoster(level).slice(0, partySize);
        for (const diff of DIFFICULTIES) {
          for (const enc of encounters) {
            const { combat, plan } = buildCampaignChapterCombat({
              chapter: ch12,
              party,
              encounter: enc,
              settings: { version: 1, difficulty: diff.id, startingLevel: level },
            });
            expect(isSavedAdaptivePlan(plan)).toBe(true);
            expect(plan.units.length).toBeGreaterThanOrEqual(1);
            expect(plan.units.length).toBeLessThanOrEqual(4);

            const seenCells = new Set<string>(combat.map.walls);
            for (const unit of combat.combatants) {
              expect(footprintSupported(combat.map, unit.position, unit.size)).toBe(true);
              for (const cell of footprintCells(unit.position, unit.size)) {
                const key = `${cell.x},${cell.y}`;
                expect(seenCells.has(key)).toBe(false);
                seenCells.add(key);
              }
            }

            if (enc.id === ABYSS_GUARDIAN_ENCOUNTER.id) {
              const bossUnit = plan.units[0]!;
              expect(bossUnit.templateId).toBe("gelatinous-cube");
              expect(bossUnit.miniId).toBe("guardiao-do-abismo");
              expect(bossUnit.name).toBe("Guardião do Abismo");
              // Small/Solo party faces the Guardian WITHOUT extra helpers
              if (partySize <= 3) {
                expect(plan.units).toHaveLength(1);
              }
              const bossDef = adaptiveMonster(bossUnit);
              expect(bossDef.size).toBe("huge");
              expect(bossDef.construct).toBe(true);
              expect(bossDef.abilitiesSpec).toBeUndefined();
              expect(bossDef.attacks[0]?.kind).toBe("melee");
              if (partySize === 1 && level === 1 && (diff.id === "explorer" || diff.id === "adventurer")) {
                expect(bossDef.damageReduction).toBe(0);
                expect(bossDef.hp).toBeLessThanOrEqual(20);
              }
            }
          }
        }
      }
    }

    for (const enc of encounters) {
      const combat = buildCampaignChapterCombat({
        chapter: ch12,
        party: buildPilotRoster(9).slice(0, 4),
        encounter: enc,
        settings: { version: 1, difficulty: "heroic", startingLevel: 9 },
      }).combat;
      for (const monster of combat.combatants.filter((c) => c.team === "monsters")) {
        const turnState = {
          ...combat,
          turnIndex: combat.initiative.findIndex((i) => i.id === monster.id),
        };
        expect(currentActor(turnState).id).toBe(monster.id);
        const actions = getLegalActions(turnState);
        expect(actions.length).toBeGreaterThan(0);
        const picked = chooseMonsterAction(turnState, { difficulty: "heroic" });
        expect(picked).toBeDefined();
      }
    }
  });

  test("Co-op online two-player flow enters Ch12 with airborne Shades, South Arch ceiling, restore round-trip, and fog projection", () => {
    const now = "2026-12-26T06:35:00.000Z";
    const heroA = newHero({ userId: "p1", classId: "fighter", hero: null }, 9, "coop-ch12-h1", 1201);
    const heroB = newHero({ userId: "p2", classId: "cleric", hero: null }, 9, "coop-ch12-h2", 1202);
    const ch1to11 = [FIRST_CHAPTER_ID, CH2, CH3, CH4, CH5, CH6, CH7, CH8, CH9, CH10, CH11];
    let save: CampaignSaveV1 = {
      ...initialSave(heroA, { version: 1, startingLevel: 9, difficulty: "adventurer" }, now),
      party: [heroA, heroB],
      prologueCompleted: true,
      phase: "chapter_complete",
      activeChapterId: CH11,
      completedChapterIds: ch1to11,
      claimedRewards: Object.fromEntries(
        ch1to11.map((id) => [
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

    step({ type: "chapter", chapterId: CH12 });
    expect(save.activeChapterId).toBe(CH12);
    expect(save.phase).toBe("chapter_scene");
    expect(journeyStage(save)?.id).toBe("abyss-arrival");

    step({ type: "advance" });
    step({ type: "choice", optionId: "ridge-foundation" });
    step({ type: "start" });
    expect(save.phase).toBe("combat");
    expect(save.activeCombat?.map.terrainLayout?.revision).toBe("valdoria-ch12-shades-v1");
    expect(save.activeCombat?.combatants.find((c) => c.id === heroA.id)?.position).toEqual({ x: 3, y: 1 });

    const projected = projectCoopStateForPlayer(save, "p2");
    expect(projected.combatVision?.enabled).toBe(true);
    expect(projected.combatVision?.ambientLight).toBe("dim");
  });
});
