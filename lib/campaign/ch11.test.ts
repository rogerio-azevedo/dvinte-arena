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
  BELL_BRONZE_ENCOUNTER,
  BELL_SINEIRO_ENCOUNTER,
  CHAPTER11_JOURNEY,
  CHAPTER11_MEDIA_CONTRACT,
} from "./ch11";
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
const CH11 = "ch11-ultimo-sineiro";
const CH12 = "ch12-coracao-do-abismo";
const ch11 = getCampaignChapter(CH11)!;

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

function unlockedCh11Save(
  party: CharacterBuild[] = defaultPilotParty(),
  difficulty: CampaignDifficulty = "adventurer",
): CampaignSaveV1 {
  const base = createInitialCampaignSave(party);
  const configured = configureCampaign(base, {
    version: 1,
    difficulty,
    startingLevel: party[0]?.level ?? 8,
  });
  return {
    ...configured,
    prologueCompleted: true,
    completedChapterIds: [FIRST_CHAPTER_ID, CH2, CH3, CH4, CH5, CH6, CH7, CH8, CH9, CH10],
  };
}

describe("Chapter 11 — Último Sineiro", () => {
  test("preserves IDs, gates unlock strictly after Ch10, chains into playable Ch12, and exposes valid fallback media", () => {
    expect(ch11.id).toBe(CH11);
    expect(ch11.number).toBe(11);
    expect(isChapterPlayable(ch11)).toBe(true);
    expect(canAccessChapter(ch11, [FIRST_CHAPTER_ID, CH2, CH3, CH4, CH5, CH6, CH7, CH8, CH9])).toBe(false);
    expect(canAccessChapter(ch11, [FIRST_CHAPTER_ID, CH2, CH3, CH4, CH5, CH6, CH7, CH8, CH9, CH10])).toBe(true);
    expect(isChapterPlayable(getCampaignChapter(CH12))).toBe(true);

    expect(CHAPTER11_MEDIA_CONTRACT.introVideo).toBe("/campaign/valedoria/ch11-intro.mp4");
    expect(CHAPTER11_MEDIA_CONTRACT.poster).toBe("/campaign/valedoria/scenes/ch11-poster.webp");
    const intro = CHAPTER11_JOURNEY.stages.find((stage) => stage.id === "bell-arrival");
    expect(intro?.videoUrl).toBe(CHAPTER11_MEDIA_CONTRACT.introVideo);
    expect(intro?.posterUrl).toBe(CHAPTER11_MEDIA_CONTRACT.poster);
    expect(existsSync(path.join(process.cwd(), "public", CHAPTER11_MEDIA_CONTRACT.introVideo))).toBe(true);
    expect(CHAPTER11_MEDIA_CONTRACT.odranPoster).toBe("/campaign/valedoria/scenes/ch11-odran-poster.webp");

    const publicDir = path.resolve(process.cwd(), "public");
    expect(ch11.posterUrl).toBeTruthy();
    expect(existsSync(path.join(publicDir, ch11.posterUrl!))).toBe(true);
    for (const stage of CHAPTER11_JOURNEY.stages) {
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

  test("validates both Ch11 belfry maps, 5-ft/10-ft gallery & choir elevation, difficult terrain shards, 3D scenery, and post-combat", () => {
    const encounters = [BELL_BRONZE_ENCOUNTER, BELL_SINEIRO_ENCOUNTER];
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
        chapter: ch11,
        party: buildPilotRoster(8).slice(0, 4),
        encounter: enc,
        settings: { version: 1, difficulty: "adventurer", startingLevel: 8 },
      });

      const shardCell = enc.map.initialZones![0]!.cells[0]!;
      const [sx, sy] = shardCell.split(",").map(Number);
      expect(isDifficultTerrainCell(built.combat, { x: sx!, y: sy! })).toBe(true);

      const postParty = buildPilotRoster(8).slice(0, 4);
      const fakeSave: CampaignSaveV1 = {
        ...unlockedCh11Save(postParty),
        activeChapterId: CH11,
        phase: "combat",
        checkpoint: {
          chapterId: CH11,
          stageId: enc.id.replace("valdoria-ch11-", "bell-"),
          encounterId: enc.id,
          partySnapshot: postParty,
          attempt: 1,
          savedAt: "2026-12-26T06:20:00.000Z",
        },
        activeCombat: { ...built.combat, status: "party_won" },
      };
      const withExplore = beginPostCombatExploration(fakeSave);
      expect(withExplore.postCombat?.encounterId).toBe(enc.id);
      expect(buildPostCombatMarkers(withExplore).length).toBeGreaterThanOrEqual(1);
    }
  });

  test("Route A: bronze vibration signal, rope gallery flanking, Odran ranged-touch boss, hear-odran testimony (0 XP) & idempotent finish", () => {
    const party = buildPilotRoster(8).slice(0, 4);
    let s = openChapterIntro(unlockedCh11Save(party), CH11);
    expect(s.phase).toBe("chapter_scene");
    expect(journeyStage(s)?.id).toBe("bell-arrival");

    s = emitPerceptionSignal(s, "bell-bronze-vibration", 10_000);
    const occId = Object.keys(s.exploration?.signals ?? {})[0]!;
    s = reportNoticed(s, { occurrenceId: occId }, 11_000);
    s = confirmPerception(s, { occurrenceId: occId, optionId: "bronze-steps" }, 12_000);
    const arrivalCtx = getExplorationContext(s);
    expect(arrivalCtx.targets.some((t) => t.id === "bell-spiral-arches")).toBe(true);
    expect(arrivalCtx.targets.some((t) => t.id === "bell-balcony-scouting")).toBe(true);
    s = resolveExplorationCheck(s, {
      targetId: "bell-spiral-arches",
      actionId: "spellcraft-bell-arches",
      characterId: party[0]!.id,
    });

    s = advanceJourneyScene(s);
    expect(journeyStage(s)?.id).toBe("bell-approach");
    s = chooseJourneyOption(s, "balcony-ropes");
    expect(journeyStage(s)?.id).toBe("bell-bronze");
    expect(journeyProgress(s)?.events).toContain("bell-bronze-balcony");

    s = startChapterCombat(s);
    expect(s.activeCombat!.combatants.find((c) => c.id === party[0]!.id)!.position).toEqual({ x: 3, y: 1 });
    const automatons = s.activeCombat!.combatants.filter((c) => c.team === "monsters");
    expect(automatons.length).toBeGreaterThanOrEqual(1);
    for (const auto of automatons) {
      expect(auto.size).toBe("large");
      expect(auto.construct).toBe(true);
      expect(auto.critImmune).toBe(true);
      expect(auto.reachFeet).toBe(10);
      expect(resolveMonsterToken(auto.miniId)?.id).toBe("guardiao-de-bronze");
    }

    const reloadedMid = reload(s);
    expect(reloadedMid.activeCombat?.map.terrainLayout?.revision).toBe("valdoria-ch11-bronze-v1");

    const seedBefore = s.activeCombat!.seed;
    s = loseCombat(s);
    s = restartChapterFromCheckpoint(s);
    expect(s.activeCombat!.seed).toBe(seedBefore);
    expect(s.activeCombat!.combatants.find((c) => c.id === party[0]!.id)!.position).toEqual({ x: 3, y: 1 });

    s = winCombat(s);
    const xpAfterBronze = s.party[0]!.xp;
    expect(xpAfterBronze).toBeGreaterThan(party[0]!.xp);
    expect(winCombat(s).party[0]!.xp).toBe(xpAfterBronze);
    s = advanceJourneyEncounter(s);
    expect(journeyStage(s)?.id).toBe("bell-confession");

    s = advanceJourneyScene(s);
    expect(journeyStage(s)?.id).toBe("bell-sineiro");

    s = startChapterCombat(s);
    expect(s.activeCombat!.combatants.find((c) => c.id === party[0]!.id)!.position).toEqual({ x: 2, y: 1 });
    const odran = s.activeCombat!.combatants.find((c) => c.id === "valdoria-ch11-sineiro-enemy-1")!;
    expect(odran.name).toBe("Odran, o Último Sineiro");
    expect(odran.templateId).toBe("human-warrior");
    expect(resolveMonsterToken(odran.miniId)?.id).toBe("sineiro-corrompido");
    expect(odran.attacks[0]?.kind).toBe("ranged-touch");
    expect(odran.attacks[0]?.name).toBe("Pulso de Bronze");

    s = winCombat(s);
    const xpAfterOdran = s.party[0]!.xp;
    expect(xpAfterOdran).toBeGreaterThan(xpAfterBronze);
    s = advanceJourneyEncounter(s);
    expect(journeyStage(s)?.id).toBe("bell-choice");

    // Choice A: hear Odran -> bell-confession-heard (0 XP) -> bell-ending
    s = chooseJourneyOption(s, "hear-odran");
    expect(journeyStage(s)?.id).toBe("bell-confession-heard");
    expect(journeyProgress(s)?.events).toContain("bell-odran-heard");
    expect(s.party[0]!.xp).toBe(xpAfterOdran);
    s = advanceJourneyScene(s);
    expect(journeyStage(s)?.id).toBe("bell-ending");

    s = finishChapterScreen(s);
    expect(s.phase).toBe("chapter_complete");
    expect(s.completedChapterIds).toContain(CH11);
    expect(s.claimedRewards[CH11]).toBeDefined();
    expect(finishChapterScreen(s)).toBe(s);
    expect(openChapterIntro(s, CH12).activeChapterId).toBe(CH12);
    expect(reload(s).completedChapterIds).toContain(CH11);
  });

  test("Route B: main hall direct approach and immediate custody of Odran still unlock the rift ending cleanly", () => {
    const party = buildPilotRoster(8).slice(0, 4);
    let s = openChapterIntro(unlockedCh11Save(party), CH11);
    s = advanceJourneyScene(s);
    s = chooseJourneyOption(s, "hall-direct");
    s = startChapterCombat(s);
    expect(s.activeCombat!.combatants.find((c) => c.id === party[0]!.id)!.position).toEqual({ x: 2, y: 5 });
    s = advanceJourneyEncounter(winCombat(s));
    s = advanceJourneyScene(s);

    s = startChapterCombat(s);
    expect(s.activeCombat!.combatants.find((c) => c.id === party[0]!.id)!.position).toEqual({ x: 2, y: 6 });
    s = advanceJourneyEncounter(winCombat(s));

    const xpBefore = s.party[0]!.xp;
    s = chooseJourneyOption(s, "secure-odran");
    expect(s.party[0]!.xp).toBe(xpBefore);
    expect(journeyStage(s)?.id).toBe("bell-ending");
    expect(journeyProgress(s)?.events).toContain("bell-odran-secured");

    s = finishChapterScreen(s);
    expect(s.completedChapterIds).toContain(CH11);
  });

  test("scales Solo (1) and Parties (4, 6) across Levels 1, 3, 8, 10, 20 and 4 difficulties with fair Odran HP and executable ranged-touch AI", () => {
    const encounters = [BELL_BRONZE_ENCOUNTER, BELL_SINEIRO_ENCOUNTER];
    const sizes = [1, 4, 6] as const;
    const levels = [1, 3, 8, 10, 20] as const;

    for (const partySize of sizes) {
      for (const level of levels) {
        const party = buildPilotRoster(level).slice(0, partySize);
        for (const diff of DIFFICULTIES) {
          for (const enc of encounters) {
            const { combat, plan } = buildCampaignChapterCombat({
              chapter: ch11,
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

            if (enc.id === BELL_SINEIRO_ENCOUNTER.id) {
              const odranUnit = plan.units[0]!;
              expect(odranUnit.templateId).toBe("human-warrior");
              expect(odranUnit.miniId).toBe("sineiro-corrompido");
              expect(odranUnit.name).toBe("Odran, o Último Sineiro");
              const odranDef = adaptiveMonster(odranUnit);
              expect(odranDef.attacks[0]?.kind).toBe("ranged-touch");
              if (partySize === 1 && level === 1 && (diff.id === "explorer" || diff.id === "adventurer")) {
                expect(odranDef.hp).toBeLessThanOrEqual(16);
              }
            } else {
              const firstAuto = adaptiveMonster(plan.units[0]!);
              expect(firstAuto.construct).toBe(true);
              expect(firstAuto.size).toBe("large");
              if (partySize === 1 && level === 1 && (diff.id === "explorer" || diff.id === "adventurer")) {
                expect(firstAuto.damageReduction).toBe(0);
                expect(firstAuto.hp).toBeLessThanOrEqual(18);
              }
            }
          }
        }
      }
    }

    for (const enc of encounters) {
      const combat = buildCampaignChapterCombat({
        chapter: ch11,
        party: buildPilotRoster(8).slice(0, 4),
        encounter: enc,
        settings: { version: 1, difficulty: "heroic", startingLevel: 8 },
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

  test("Co-op online two-player flow enters Ch11 with Bronze Guardians, Odran chamber, restore round-trip, and fog projection", () => {
    const now = "2026-12-26T06:20:00.000Z";
    const heroA = newHero({ userId: "p1", classId: "fighter", hero: null }, 8, "coop-ch11-h1", 1101);
    const heroB = newHero({ userId: "p2", classId: "cleric", hero: null }, 8, "coop-ch11-h2", 1102);
    const ch1to10 = [FIRST_CHAPTER_ID, CH2, CH3, CH4, CH5, CH6, CH7, CH8, CH9, CH10];
    let save: CampaignSaveV1 = {
      ...initialSave(heroA, { version: 1, startingLevel: 8, difficulty: "adventurer" }, now),
      party: [heroA, heroB],
      prologueCompleted: true,
      phase: "chapter_complete",
      activeChapterId: CH10,
      completedChapterIds: ch1to10,
      claimedRewards: Object.fromEntries(
        ch1to10.map((id) => [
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

    step({ type: "chapter", chapterId: CH11 });
    expect(save.activeChapterId).toBe(CH11);
    expect(save.phase).toBe("chapter_scene");
    expect(journeyStage(save)?.id).toBe("bell-arrival");

    step({ type: "advance" });
    step({ type: "choice", optionId: "balcony-ropes" });
    step({ type: "start" });
    expect(save.phase).toBe("combat");
    expect(save.activeCombat?.map.terrainLayout?.revision).toBe("valdoria-ch11-bronze-v1");
    expect(save.activeCombat?.combatants.find((c) => c.id === heroA.id)?.position).toEqual({ x: 3, y: 1 });

    const projected = projectCoopStateForPlayer(save, "p2");
    expect(projected.combatVision?.enabled).toBe(true);
    expect(projected.combatVision?.ambientLight).toBe("dim");
  });
});
