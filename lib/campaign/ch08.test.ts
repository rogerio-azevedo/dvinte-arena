import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { chooseMonsterAction } from "@/lib/ai/tactics";
import { campaignBattlePreset, matchesCampaignBattlePreset } from "@/lib/minis/campaign-battle-presets";
import { CAMPAIGN_GROUND } from "@/lib/minis/campaign-ground";
import { resolveMonsterToken } from "@/lib/minis/kaykit";
import { isDifficultTerrainCell } from "@/lib/rules/combat/monster-specials";
import { currentActor, getLegalActions } from "@/lib/rules/combat/engine";
import { elevationAt, footprintCells, footprintSupported, validateTerrainLayout } from "@/lib/rules/terrain";
import { initialSave, newHero, projectCoopStateForPlayer, restore, snapshot, transition } from "@/lib/server/campaign/rules";
import type { CharacterBuild } from "@/lib/rules/types";
import { DIFFICULTIES, adaptiveMonster } from "./adaptive";
import {
  CHAPTER08_JOURNEY,
  CHAPTER08_MEDIA_CONTRACT,
  TOWER_OGRE_ENCOUNTER,
  TOWER_ORCS_ENCOUNTER,
} from "./ch08";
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
const ch8 = getCampaignChapter(CH8)!;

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

function unlockedCh8Save(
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
    completedChapterIds: [FIRST_CHAPTER_ID, CH2, CH3, CH4, CH5, CH6, CH7],
  };
}

describe("Chapter 08 — Torre de Racha-Pedra", () => {
  test("preserves IDs, gates unlock strictly after Ch07, and exposes valid fallback media + future contract", () => {
    expect(ch8.id).toBe(CH8);
    expect(ch8.number).toBe(8);
    expect(isChapterPlayable(ch8)).toBe(true);
    expect(canAccessChapter(ch8, [FIRST_CHAPTER_ID, CH2, CH3, CH4, CH5, CH6])).toBe(false);
    expect(canAccessChapter(ch8, [FIRST_CHAPTER_ID, CH2, CH3, CH4, CH5, CH6, CH7])).toBe(true);
    expect(canAccessChapter(getCampaignChapter(CH9), [FIRST_CHAPTER_ID, CH2, CH3, CH4, CH5, CH6, CH7])).toBe(false);

    expect(CHAPTER08_MEDIA_CONTRACT.introVideo).toBe("/campaign/valedoria/ch08-intro.mp4");
    expect(CHAPTER08_MEDIA_CONTRACT.poster).toBe("/campaign/valedoria/scenes/ch08-poster.webp");
    const intro = CHAPTER08_JOURNEY.stages.find((stage) => stage.id === "tower-arrival");
    expect(intro?.videoUrl).toBe(CHAPTER08_MEDIA_CONTRACT.introVideo);
    expect(intro?.posterUrl).toBe(CHAPTER08_MEDIA_CONTRACT.poster);
    expect(existsSync(path.join(process.cwd(), "public", CHAPTER08_MEDIA_CONTRACT.introVideo))).toBe(true);
    expect(CHAPTER08_MEDIA_CONTRACT.rachaPedraPoster).toBe("/campaign/valedoria/scenes/ch08-ogre-poster.webp");

    const publicDir = path.resolve(process.cwd(), "public");
    expect(ch8.posterUrl).toBeTruthy();
    expect(existsSync(path.join(publicDir, ch8.posterUrl!))).toBe(true);
    for (const stage of CHAPTER08_JOURNEY.stages) {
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

  test("validates both Ch08 fortress maps, elevated battlements/galleries, difficult-terrain rubble, 3D scenery, and post-combat", () => {
    const encounters = [TOWER_ORCS_ENCOUNTER, TOWER_OGRE_ENCOUNTER];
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
        chapter: ch8,
        party: buildPilotRoster(6).slice(0, 4),
        encounter: enc,
        settings: { version: 1, difficulty: "adventurer", startingLevel: 6 },
      });

      const rubbleCell = enc.map.initialZones![0]!.cells[0]!;
      const [rx, ry] = rubbleCell.split(",").map(Number);
      expect(isDifficultTerrainCell(built.combat, { x: rx!, y: ry! })).toBe(true);

      // Orc Archer spawns on the 5-ft battlement / north gallery overlooking the floor!
      const archer = built.combat.combatants.find((c) => c.miniId === "orc-arqueiro");
      expect(archer).toBeDefined();
      expect(elevationAt(built.combat.map, archer!.position)).toBe(5);
      expect(archer!.attacks.some((a) => a.kind === "ranged")).toBe(true);
      expect(resolveMonsterToken(archer!.miniId)?.id).toBe("orc-arqueiro");

      const postParty = buildPilotRoster(6).slice(0, 4);
      const fakeSave: CampaignSaveV1 = {
        ...unlockedCh8Save(postParty),
        activeChapterId: CH8,
        phase: "combat",
        checkpoint: {
          chapterId: CH8,
          stageId: enc.id.replace("valdoria-ch08-", "tower-"),
          encounterId: enc.id,
          partySnapshot: postParty,
          attempt: 1,
          savedAt: "2026-12-26T05:15:00.000Z",
        },
        activeCombat: { ...built.combat, status: "party_won" },
      };
      const withExplore = beginPostCombatExploration(fakeSave);
      expect(withExplore.postCombat?.encounterId).toBe(enc.id);
      expect(buildPostCombatMarkers(withExplore).length).toBeGreaterThanOrEqual(1);
    }
  });

  test("Route A: bowstring signal, rampart breach, Silva manifest (0 XP, bell seal), north gallery vs Racha-Pedra 2x2, retry/reload & contrachave recovery", () => {
    const party = buildPilotRoster(6).slice(0, 4);
    let s = openChapterIntro(unlockedCh8Save(party), CH8);
    expect(s.phase).toBe("chapter_scene");
    expect(journeyStage(s)?.id).toBe("tower-arrival");

    s = emitPerceptionSignal(s, "tower-bowstring-creak", 10_000);
    const occId = Object.keys(s.exploration?.signals ?? {})[0]!;
    s = reportNoticed(s, { occurrenceId: occId }, 11_000);
    s = confirmPerception(s, { occurrenceId: occId, optionId: "bowstrings-north" }, 12_000);
    const arrivalCtx = getExplorationContext(s);
    expect(arrivalCtx.targets.some((t) => t.id === "tower-battlement-watch")).toBe(true);
    expect(arrivalCtx.targets.some((t) => t.id === "tower-courtyard-crates")).toBe(true);
    s = resolveExplorationCheck(s, {
      targetId: "tower-courtyard-crates",
      actionId: "search-tower-crates",
      characterId: party[0]!.id,
    });

    // Choose north rampart breach
    s = advanceJourneyScene(s);
    expect(journeyStage(s)?.id).toBe("tower-approach");
    s = chooseJourneyOption(s, "breach-rampart");
    expect(journeyStage(s)?.id).toBe("tower-orcs");
    expect(journeyProgress(s)?.events).toContain("tower-orcs-rampart");

    s = startChapterCombat(s);
    expect(s.activeCombat!.combatants.find((c) => c.id === party[0]!.id)!.position).toEqual({ x: 3, y: 1 });
    expect(s.activeCombat!.combatants.some((c) => c.miniId === "orc-arqueiro")).toBe(true);

    // Reload mid-combat preserves terrainLayout and archer miniId
    const reloadedMid = reload(s);
    expect(reloadedMid.activeCombat?.map.terrainLayout?.revision).toBe("valdoria-ch08-orcs-v1");
    expect(reloadedMid.activeCombat?.combatants.some((c) => c.miniId === "orc-arqueiro")).toBe(true);

    // Defeat + retry preserves exact formation & seed
    const seedBefore = s.activeCombat!.seed;
    s = loseCombat(s);
    s = restartChapterFromCheckpoint(s);
    expect(s.activeCombat!.seed).toBe(seedBefore);
    expect(s.activeCombat!.combatants.find((c) => c.id === party[0]!.id)!.position).toEqual({ x: 3, y: 1 });

    // Win courtyard without duplicating XP
    s = winCombat(s);
    const xpAfterOrcs = s.party[0]!.xp;
    expect(xpAfterOrcs).toBeGreaterThan(party[0]!.xp);
    expect(winCombat(s).party[0]!.xp).toBe(xpAfterOrcs);
    s = advanceJourneyEncounter(s);
    expect(journeyStage(s)?.id).toBe("tower-choice");

    // Silva choice: take manifest -> tower-manifest (0 XP, bell seal clue without naming Odran)
    s = chooseJourneyOption(s, "take-manifest");
    expect(journeyStage(s)?.id).toBe("tower-manifest");
    expect(journeyProgress(s)?.events).toContain("tower-manifest-kept");
    expect(s.party[0]!.xp).toBe(xpAfterOrcs);
    const manifestText = journeyStage(s)!.prose.join(" ");
    expect(manifestText).toContain("campanário");
    expect(manifestText).not.toContain("Odran");
    s = advanceJourneyScene(s);
    expect(journeyStage(s)?.id).toBe("tower-ogre");

    // Boss battle: Racha-Pedra (Large 2x2, 10 ft reach, ogro-racha-pedra.glb) + gallery spawns
    s = startChapterCombat(s);
    expect(s.activeCombat!.combatants.find((c) => c.id === party[0]!.id)!.position).toEqual({ x: 2, y: 1 });
    const boss = s.activeCombat!.combatants.find((c) => c.id === "valdoria-ch08-ogre-enemy-1")!;
    expect(boss.name).toBe("Racha-Pedra");
    expect(boss.templateId).toBe("ogre");
    expect(boss.size).toBe("large");
    expect(boss.reachFeet).toBe(10);
    expect(resolveMonsterToken(boss.miniId)?.id).toBe("ogro-racha-pedra");

    // Win boss -> contrachave recovered -> ending -> idempotent finish
    s = winCombat(s);
    expect(journeyProgress(s)?.events).toContain("tower-stone-recovered");
    s = advanceJourneyEncounter(s);
    expect(journeyStage(s)?.id).toBe("tower-ending");
    expect(journeyStage(s)?.prose.join(" ")).toContain("contrachave");
    expect(journeyStage(s)?.prose.join(" ")).toContain("Aquedutos");

    s = finishChapterScreen(s);
    expect(s.phase).toBe("chapter_complete");
    expect(s.completedChapterIds).toContain(CH8);
    expect(s.claimedRewards[CH8]).toBeDefined();
    expect(finishChapterScreen(s)).toBe(s);
    expect(openChapterIntro(s, CH9).activeChapterId).toBe(CH9);
    expect(reload(s).completedChapterIds).toContain(CH8);
  });

  test("Route B: main gate charge and leaving Silva manifest still recover contrachave via main doors", () => {
    const party = buildPilotRoster(6).slice(0, 4);
    let s = openChapterIntro(unlockedCh8Save(party), CH8);
    s = advanceJourneyScene(s);
    s = chooseJourneyOption(s, "charge-gate");
    s = startChapterCombat(s);
    expect(s.activeCombat!.combatants.find((c) => c.id === party[0]!.id)!.position).toEqual({ x: 2, y: 5 });
    s = advanceJourneyEncounter(winCombat(s));

    const xpBefore = s.party[0]!.xp;
    s = chooseJourneyOption(s, "leave-manifest");
    expect(s.party[0]!.xp).toBe(xpBefore);
    expect(journeyStage(s)?.id).toBe("tower-ogre");
    expect(journeyProgress(s)?.events).toContain("tower-manifest-left");

    s = startChapterCombat(s);
    expect(s.activeCombat!.combatants.find((c) => c.id === party[0]!.id)!.position).toEqual({ x: 2, y: 6 });
    s = advanceJourneyEncounter(winCombat(s));
    expect(journeyProgress(s)?.events).toContain("tower-stone-recovered");
    s = finishChapterScreen(s);
    expect(s.completedChapterIds).toContain(CH8);
  });

  test("scales Solo (1) and Parties (4, 6) across Levels 1, 3, 6, 10, 20 and 4 difficulties keeping Racha-Pedra 2x2 calibrated + executable ranged/melee AI", () => {
    const encounters = [TOWER_ORCS_ENCOUNTER, TOWER_OGRE_ENCOUNTER];
    const sizes = [1, 4, 6] as const;
    const levels = [1, 3, 6, 10, 20] as const;

    for (const partySize of sizes) {
      for (const level of levels) {
        const party = buildPilotRoster(level).slice(0, partySize);
        for (const diff of DIFFICULTIES) {
          for (const enc of encounters) {
            const { combat, plan } = buildCampaignChapterCombat({
              chapter: ch8,
              party,
              encounter: enc,
              settings: { version: 1, difficulty: diff.id, startingLevel: level },
            });
            expect(isSavedAdaptivePlan(plan)).toBe(true);
            expect(plan.units.length).toBeGreaterThanOrEqual(1);
            expect(plan.units.length).toBeLessThanOrEqual(5);

            const seenCells = new Set<string>(combat.map.walls);
            for (const unit of combat.combatants) {
              expect(footprintSupported(combat.map, unit.position, unit.size)).toBe(true);
              for (const cell of footprintCells(unit.position, unit.size)) {
                const key = `${cell.x},${cell.y}`;
                expect(seenCells.has(key)).toBe(false);
                seenCells.add(key);
              }
            }

            if (enc.id === TOWER_OGRE_ENCOUNTER.id) {
              const ogreUnit = plan.units[0]!;
              expect(ogreUnit.templateId).toBe("ogre");
              expect(ogreUnit.name).toBe("Racha-Pedra");
              const ogreDef = adaptiveMonster(ogreUnit);
              expect(ogreDef.size).toBe("large");
              expect(ogreDef.reachFeet).toBe(10);
              if (partySize === 1 && level === 1 && (diff.id === "explorer" || diff.id === "adventurer")) {
                expect(ogreDef.cr).toBeLessThanOrEqual(1);
                expect(ogreDef.hp).toBeLessThanOrEqual(16);
              }
              if (partySize >= 4 && level >= 6) {
                expect(plan.units.length).toBeGreaterThanOrEqual(2);
              }
            }
          }
        }
      }
    }

    // Smoke-test real AI on Racha-Pedra (2x2 melee reach 10ft) and elevated Orc Archers
    for (const enc of encounters) {
      const combat = buildCampaignChapterCombat({
        chapter: ch8,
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

  test("Co-op online two-player flow enters Ch08 with elevated archers, restore round-trip, and fog projection", () => {
    const now = "2026-12-26T05:15:00.000Z";
    const heroA = newHero({ userId: "p1", classId: "fighter", hero: null }, 6, "coop-ch08-h1", 501);
    const heroB = newHero({ userId: "p2", classId: "cleric", hero: null }, 6, "coop-ch08-h2", 602);
    const ch1to7 = [FIRST_CHAPTER_ID, CH2, CH3, CH4, CH5, CH6, CH7];
    let save: CampaignSaveV1 = {
      ...initialSave(heroA, { version: 1, startingLevel: 6, difficulty: "adventurer" }, now),
      party: [heroA, heroB],
      prologueCompleted: true,
      phase: "chapter_complete",
      activeChapterId: CH7,
      completedChapterIds: ch1to7,
      claimedRewards: Object.fromEntries(
        ch1to7.map((id) => [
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

    step({ type: "chapter", chapterId: CH8 });
    expect(save.activeChapterId).toBe(CH8);
    expect(save.phase).toBe("chapter_scene");
    expect(journeyStage(save)?.id).toBe("tower-arrival");

    step({ type: "advance" });
    step({ type: "choice", optionId: "breach-rampart" });
    step({ type: "start" });
    expect(save.phase).toBe("combat");
    expect(save.activeCombat?.map.terrainLayout?.revision).toBe("valdoria-ch08-orcs-v1");
    expect(save.activeCombat?.combatants.some((c) => c.miniId === "orc-arqueiro")).toBe(true);
    expect(save.activeCombat?.combatants.find((c) => c.id === heroA.id)?.position).toEqual({ x: 3, y: 1 });

    const projected = projectCoopStateForPlayer(save, "p2");
    expect(projected.combatVision?.enabled).toBe(true);
    expect(projected.combatVision?.ambientLight).toBe("dim");
  });
});
