import { existsSync } from "node:fs";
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
  AQUEDUCT_CUBE_ENCOUNTER,
  AQUEDUCT_OCHRE_ENCOUNTER,
  CHAPTER09_JOURNEY,
  CHAPTER09_MEDIA_CONTRACT,
} from "./ch09";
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
import { FIRST_CHAPTER_ID, canAccessChapter, getCampaignChapter, isChapterPlayable } from "./valdoria";

const CH2 = "ch02-moinho-abandonado";
const CH3 = "ch03-minas-de-cobre";
const CH4 = "ch04-cripta-sem-descanso";
const CH5 = "ch05-ponte-dos-exilados";
const CH6 = "ch06-floresta-esquecida";
const CH7 = "ch07-desfiladeiro";
const CH8 = "ch08-torre-de-racha-pedra";
const CH9 = "ch09-passagem-inundada";
const CH10 = "ch10-cidade-sitiada";
const ch9 = getCampaignChapter(CH9)!;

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

function unlockedCh9Save(
  party: CharacterBuild[] = defaultPilotParty(),
  difficulty: CampaignDifficulty = "adventurer",
): CampaignSaveV1 {
  const base = createInitialCampaignSave(party);
  const configured = configureCampaign(base, {
    version: 1,
    difficulty,
    startingLevel: party[0]?.level ?? 6,
  });
  return {
    ...configured,
    prologueCompleted: true,
    completedChapterIds: [FIRST_CHAPTER_ID, CH2, CH3, CH4, CH5, CH6, CH7, CH8],
  };
}

describe("Chapter 09 — Passagem Inundada", () => {
  test("preserves IDs, gates unlock strictly after Ch08, and exposes valid fallback media + future contract", () => {
    expect(ch9.id).toBe(CH9);
    expect(ch9.number).toBe(9);
    expect(isChapterPlayable(ch9)).toBe(true);
    expect(canAccessChapter(ch9, [FIRST_CHAPTER_ID, CH2, CH3, CH4, CH5, CH6, CH7])).toBe(false);
    expect(canAccessChapter(ch9, [FIRST_CHAPTER_ID, CH2, CH3, CH4, CH5, CH6, CH7, CH8])).toBe(true);
    expect(canAccessChapter(getCampaignChapter(CH10), [FIRST_CHAPTER_ID, CH2, CH3, CH4, CH5, CH6, CH7, CH8])).toBe(false);

    expect(CHAPTER09_MEDIA_CONTRACT.introVideo).toBe("/campaign/valedoria/ch09-intro.mp4");
    expect(CHAPTER09_MEDIA_CONTRACT.poster).toBe("/campaign/valedoria/scenes/ch09-poster.webp");
    const intro = CHAPTER09_JOURNEY.stages.find((stage) => stage.id === "aqueduct-arrival");
    expect(intro?.videoUrl).toBe(CHAPTER09_MEDIA_CONTRACT.introVideo);
    expect(intro?.posterUrl).toBe(CHAPTER09_MEDIA_CONTRACT.poster);
    expect(existsSync(path.join(process.cwd(), "public", CHAPTER09_MEDIA_CONTRACT.introVideo))).toBe(true);
    expect(CHAPTER09_MEDIA_CONTRACT.cubePoster).toBe("/campaign/valedoria/scenes/ch09-cube-poster.webp");

    const publicDir = path.resolve(process.cwd(), "public");
    expect(ch9.posterUrl).toBeTruthy();
    expect(existsSync(path.join(publicDir, ch9.posterUrl!))).toBe(true);
    for (const stage of CHAPTER09_JOURNEY.stages) {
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

  test("validates both Ch09 aqueduct maps, dry elevated catwalks, shallow spillways (difficult-terrain), Huge 3x3 cube geometry, 3D scenery, and post-combat", () => {
    const encounters = [AQUEDUCT_OCHRE_ENCOUNTER, AQUEDUCT_CUBE_ENCOUNTER];
    for (const enc of encounters) {
      expect(validateEncounterLayout(enc)).toEqual({ valid: true, errors: [] });
      expect(validateTerrainLayout(enc.map)).toEqual([]);
      const preset = campaignBattlePreset(enc.id);
      expect(preset).toBe(enc.id);
      expect(matchesCampaignBattlePreset(enc.map, preset!)).toBe(true);
      expect(CAMPAIGN_GROUND[preset!]).toBeDefined();
      expect(enc.map.terrainLayout?.surfaces.some((s) => s.elevationFeet === 5)).toBe(true);
      expect(enc.map.terrainLayout?.surfaces.some((s) => s.elevationFeet === 10)).toBe(true);
      expect(enc.map.terrainLayout?.transitions.some((t) => t.mode === "ramp")).toBe(true);
      expect(enc.map.terrainLayout?.transitions.some((t) => t.mode === "climb")).toBe(true);
      expect(enc.map.initialZones?.some((z) => z.kind === "difficult-terrain")).toBe(true);

      const post = POST_COMBAT_CATALOG[enc.id];
      expect(post).toBeDefined();
      const built = buildCampaignChapterCombat({
        chapter: ch9,
        party: buildPilotRoster(6).slice(0, 4),
        encounter: enc,
        settings: { version: 1, difficulty: "adventurer", startingLevel: 6 },
      });

      const wetCell = enc.map.initialZones![0]!.cells[0]!;
      const [wx, wy] = wetCell.split(",").map(Number);
      expect(isDifficultTerrainCell(built.combat, { x: wx!, y: wy! })).toBe(true);

      const postParty = buildPilotRoster(6).slice(0, 4);
      const fakeSave: CampaignSaveV1 = {
        ...unlockedCh9Save(postParty),
        activeChapterId: CH9,
        phase: "combat",
        checkpoint: {
          chapterId: CH9,
          stageId: enc.id.replace("valdoria-ch09-", "aqueduct-"),
          encounterId: enc.id,
          partySnapshot: postParty,
          attempt: 1,
          savedAt: "2026-12-26T05:45:00.000Z",
        },
        activeCombat: { ...built.combat, status: "party_won" },
      };
      const withExplore = beginPostCombatExploration(fakeSave);
      expect(withExplore.postCombat?.encounterId).toBe(enc.id);
      expect(buildPostCombatMarkers(withExplore).length).toBeGreaterThanOrEqual(1);
    }
  });

  test("Route A: slime drip signal, catwalk approach, Tavio charcoal markers (0 XP), high catwalk vs Huge 3x3 Cubo do Reservatório, retry/reload & idempotent finish", () => {
    const party = buildPilotRoster(6).slice(0, 4);
    let s = openChapterIntro(unlockedCh9Save(party), CH9);
    expect(s.phase).toBe("chapter_scene");
    expect(journeyStage(s)?.id).toBe("aqueduct-arrival");

    s = emitPerceptionSignal(s, "aqueduct-slime-drip", 10_000);
    const occId = Object.keys(s.exploration?.signals ?? {})[0]!;
    s = reportNoticed(s, { occurrenceId: occId }, 11_000);
    s = confirmPerception(s, { occurrenceId: occId, optionId: "ooze-slide" }, 12_000);
    const arrivalCtx = getExplorationContext(s);
    expect(arrivalCtx.targets.some((t) => t.id === "aqueduct-catwalk-check")).toBe(true);
    expect(arrivalCtx.targets.some((t) => t.id === "aqueduct-drain-marks")).toBe(true);
    s = resolveExplorationCheck(s, {
      targetId: "aqueduct-drain-marks",
      actionId: "spot-aqueduct-catwalk",
      characterId: party[0]!.id,
    });

    s = advanceJourneyScene(s);
    expect(journeyStage(s)?.id).toBe("aqueduct-approach");
    s = chooseJourneyOption(s, "catwalk-dry");
    expect(journeyStage(s)?.id).toBe("aqueduct-ochre");
    expect(journeyProgress(s)?.events).toContain("aqueduct-ochre-catwalk");

    s = startChapterCombat(s);
    expect(s.activeCombat!.combatants.find((c) => c.id === party[0]!.id)!.position).toEqual({ x: 3, y: 1 });
    const ochre0 = s.activeCombat!.combatants.find((c) => c.team === "monsters")!;
    expect(ochre0.templateId).toBe("ochre-jelly");
    expect(ochre0.size).toBe("large");
    expect(ochre0.abilitiesSpec?.some((a) => a.effect.kind === "improved-grab")).toBe(true);
    expect(resolveMonsterToken(ochre0.miniId)?.id).toBe("gelatina-ocre");

    const reloadedMid = reload(s);
    expect(reloadedMid.activeCombat?.map.terrainLayout?.revision).toBe("valdoria-ch09-ochre-v1");

    const seedBefore = s.activeCombat!.seed;
    s = loseCombat(s);
    s = restartChapterFromCheckpoint(s);
    expect(s.activeCombat!.seed).toBe(seedBefore);
    expect(s.activeCombat!.combatants.find((c) => c.id === party[0]!.id)!.position).toEqual({ x: 3, y: 1 });

    s = winCombat(s);
    const xpAfterOchre = s.party[0]!.xp;
    expect(xpAfterOchre).toBeGreaterThan(party[0]!.xp);
    expect(winCombat(s).party[0]!.xp).toBe(xpAfterOchre);
    s = advanceJourneyEncounter(s);
    expect(journeyStage(s)?.id).toBe("aqueduct-choice");

    // Tavio choice: mark passage -> aqueduct-markers (0 XP) -> elevated dry catwalk vs Huge 3x3 Cube
    s = chooseJourneyOption(s, "mark-passage");
    expect(journeyStage(s)?.id).toBe("aqueduct-markers");
    expect(journeyProgress(s)?.events).toContain("aqueduct-path-marked");
    expect(s.party[0]!.xp).toBe(xpAfterOchre);
    s = advanceJourneyScene(s);
    expect(journeyStage(s)?.id).toBe("aqueduct-cube");

    s = startChapterCombat(s);
    expect(s.activeCombat!.combatants.find((c) => c.id === party[0]!.id)!.position).toEqual({ x: 2, y: 1 });
    const cube = s.activeCombat!.combatants.find((c) => c.id === "valdoria-ch09-cube-enemy-1")!;
    expect(cube.name).toBe("Cubo do Reservatório");
    expect(cube.templateId).toBe("gelatinous-cube");
    expect(cube.size).toBe("huge");
    expect(cube.reachFeet).toBe(10);
    expect(cube.abilitiesSpec?.some((a) => a.effect.kind === "engulf")).toBe(true);
    expect(resolveMonsterToken(cube.miniId)?.id).toBe("cubo-gelatinoso");
    expect(footprintCells(cube.position, cube.size)).toHaveLength(9);

    s = winCombat(s);
    expect(journeyProgress(s)?.events).toContain("aqueduct-tuning-slot-found");
    s = advanceJourneyEncounter(s);
    expect(journeyStage(s)?.id).toBe("aqueduct-ending");
    expect(journeyStage(s)?.prose.join(" ")).toContain("doze sulcos");

    s = finishChapterScreen(s);
    expect(s.phase).toBe("chapter_complete");
    expect(s.completedChapterIds).toContain(CH9);
    expect(s.claimedRewards[CH9]).toBeDefined();
    expect(finishChapterScreen(s)).toBe(s);
    expect(openChapterIntro(s, CH10).activeChapterId).toBe(CH10);
    expect(reload(s).completedChapterIds).toContain(CH9);
  });

  test("Route B: lower channel flank and skipping Tavio markers converge cleanly via reservoir floor spawns", () => {
    const party = buildPilotRoster(6).slice(0, 4);
    let s = openChapterIntro(unlockedCh9Save(party), CH9);
    s = advanceJourneyScene(s);
    s = chooseJourneyOption(s, "channel-flank");
    s = startChapterCombat(s);
    expect(s.activeCombat!.combatants.find((c) => c.id === party[0]!.id)!.position).toEqual({ x: 2, y: 5 });
    s = advanceJourneyEncounter(winCombat(s));

    const xpBefore = s.party[0]!.xp;
    s = chooseJourneyOption(s, "press-on");
    expect(s.party[0]!.xp).toBe(xpBefore);
    expect(journeyStage(s)?.id).toBe("aqueduct-cube");
    expect(journeyProgress(s)?.events).toContain("aqueduct-path-unmarked");

    s = startChapterCombat(s);
    expect(s.activeCombat!.combatants.find((c) => c.id === party[0]!.id)!.position).toEqual({ x: 2, y: 6 });
    s = advanceJourneyEncounter(winCombat(s));
    expect(journeyProgress(s)?.events).toContain("aqueduct-tuning-slot-found");
    s = finishChapterScreen(s);
    expect(s.completedChapterIds).toContain(CH9);
  });

  test("scales Solo (1) and Parties (4, 6) across Levels 1, 3, 6, 10, 20 and 4 difficulties with zero 3x3/2x2 overlap and executable ooze AI", () => {
    const encounters = [AQUEDUCT_OCHRE_ENCOUNTER, AQUEDUCT_CUBE_ENCOUNTER];
    const sizes = [1, 4, 6] as const;
    const levels = [1, 3, 6, 10, 20] as const;

    for (const partySize of sizes) {
      for (const level of levels) {
        const party = buildPilotRoster(level).slice(0, partySize);
        for (const diff of DIFFICULTIES) {
          for (const enc of encounters) {
            const { combat, plan } = buildCampaignChapterCombat({
              chapter: ch9,
              party,
              encounter: enc,
              settings: { version: 1, difficulty: diff.id, startingLevel: level },
            });
            expect(isSavedAdaptivePlan(plan)).toBe(true);
            expect(plan.units.length).toBeGreaterThanOrEqual(1);
            expect(plan.units.length).toBeLessThanOrEqual(3);

            const seenCells = new Set<string>(combat.map.walls);
            for (const unit of combat.combatants) {
              expect(footprintSupported(combat.map, unit.position, unit.size)).toBe(true);
              for (const cell of footprintCells(unit.position, unit.size)) {
                const key = `${cell.x},${cell.y}`;
                expect(seenCells.has(key)).toBe(false);
                seenCells.add(key);
              }
            }

            if (enc.id === AQUEDUCT_CUBE_ENCOUNTER.id) {
              const cubeUnit = plan.units[0]!;
              expect(cubeUnit.templateId).toBe("gelatinous-cube");
              expect(cubeUnit.name).toBe("Cubo do Reservatório");
              const cubeDef = adaptiveMonster(cubeUnit);
              expect(cubeDef.size).toBe("huge");
              if (partySize === 1 && level === 1 && (diff.id === "explorer" || diff.id === "adventurer")) {
                expect(plan.units).toHaveLength(1);
                expect(cubeDef.hp).toBeLessThanOrEqual(20);
              }
            }
          }
        }
      }
    }

    for (const enc of encounters) {
      const combat = buildCampaignChapterCombat({
        chapter: ch9,
        party: buildPilotRoster(6).slice(0, 4),
        encounter: enc,
        settings: { version: 1, difficulty: "heroic", startingLevel: 6 },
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

  test("Co-op online two-player flow enters Ch09 with Huge 3x3 cube, restore round-trip, and fog projection", () => {
    const now = "2026-12-26T05:45:00.000Z";
    const heroA = newHero({ userId: "p1", classId: "fighter", hero: null }, 6, "coop-ch09-h1", 701);
    const heroB = newHero({ userId: "p2", classId: "cleric", hero: null }, 6, "coop-ch09-h2", 802);
    const ch1to8 = [FIRST_CHAPTER_ID, CH2, CH3, CH4, CH5, CH6, CH7, CH8];
    let save: CampaignSaveV1 = {
      ...initialSave(heroA, { version: 1, startingLevel: 6, difficulty: "adventurer" }, now),
      party: [heroA, heroB],
      prologueCompleted: true,
      phase: "chapter_complete",
      activeChapterId: CH8,
      completedChapterIds: ch1to8,
      claimedRewards: Object.fromEntries(
        ch1to8.map((id) => [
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

    step({ type: "chapter", chapterId: CH9 });
    expect(save.activeChapterId).toBe(CH9);
    expect(save.phase).toBe("chapter_scene");
    expect(journeyStage(save)?.id).toBe("aqueduct-arrival");

    step({ type: "advance" });
    step({ type: "choice", optionId: "catwalk-dry" });
    step({ type: "start" });
    expect(save.phase).toBe("combat");
    expect(save.activeCombat?.map.terrainLayout?.revision).toBe("valdoria-ch09-ochre-v1");
    expect(save.activeCombat?.combatants.find((c) => c.id === heroA.id)?.position).toEqual({ x: 3, y: 1 });

    const projected = projectCoopStateForPlayer(save, "p2");
    expect(projected.combatVision?.enabled).toBe(true);
    expect(projected.combatVision?.ambientLight).toBe("dim");
  });
});
