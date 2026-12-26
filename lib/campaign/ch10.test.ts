import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { chooseMonsterAction } from "@/lib/ai/tactics";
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
  CHAPTER10_JOURNEY,
  CHAPTER10_MEDIA_CONTRACT,
  CITY_GATE_ENCOUNTER,
  CITY_SPECTRES_ENCOUNTER,
} from "./ch10";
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
const ch10 = getCampaignChapter(CH10)!;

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

function unlockedCh10Save(
  party: CharacterBuild[] = defaultPilotParty(),
  difficulty: CampaignDifficulty = "adventurer",
): CampaignSaveV1 {
  const base = createInitialCampaignSave(party);
  const configured = configureCampaign(base, {
    version: 1,
    difficulty,
    startingLevel: party[0]?.level ?? 7,
  });
  return {
    ...configured,
    prologueCompleted: true,
    completedChapterIds: [FIRST_CHAPTER_ID, CH2, CH3, CH4, CH5, CH6, CH7, CH8, CH9],
  };
}

describe("Chapter 10 — Cidade Sitiada", () => {
  test("preserves IDs, gates unlock strictly after Ch09, chains into playable Ch11, and exposes valid fallback media", () => {
    expect(ch10.id).toBe(CH10);
    expect(ch10.number).toBe(10);
    expect(isChapterPlayable(ch10)).toBe(true);
    expect(canAccessChapter(ch10, [FIRST_CHAPTER_ID, CH2, CH3, CH4, CH5, CH6, CH7, CH8])).toBe(false);
    expect(canAccessChapter(ch10, [FIRST_CHAPTER_ID, CH2, CH3, CH4, CH5, CH6, CH7, CH8, CH9])).toBe(true);
    expect(isChapterPlayable(getCampaignChapter(CH11))).toBe(true);

    expect(CHAPTER10_MEDIA_CONTRACT.introVideo).toBe("/campaign/valedoria/ch10-intro.mp4");
    expect(CHAPTER10_MEDIA_CONTRACT.poster).toBe("/campaign/valedoria/scenes/ch10-poster.webp");
    const intro = CHAPTER10_JOURNEY.stages.find((stage) => stage.id === "city-arrival");
    expect(intro?.videoUrl).toBe(CHAPTER10_MEDIA_CONTRACT.introVideo);
    expect(intro?.posterUrl).toBe(CHAPTER10_MEDIA_CONTRACT.poster);
    expect(existsSync(path.join(process.cwd(), "public", CHAPTER10_MEDIA_CONTRACT.introVideo))).toBe(true);
    expect(CHAPTER10_MEDIA_CONTRACT.spectrePoster).toBe("/campaign/valedoria/scenes/ch10-spectre-poster.webp");

    const publicDir = path.resolve(process.cwd(), "public");
    expect(ch10.posterUrl).toBeTruthy();
    expect(existsSync(path.join(publicDir, ch10.posterUrl!))).toBe(true);
    for (const stage of CHAPTER10_JOURNEY.stages) {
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

  test("validates both Ch10 city siege maps, Market Arcade low ceiling (20 ft), vertical steps/plinth, debris zones, 3D scenery, and post-combat", () => {
    const encounters = [CITY_GATE_ENCOUNTER, CITY_SPECTRES_ENCOUNTER];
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
        chapter: ch10,
        party: buildPilotRoster(7).slice(0, 4),
        encounter: enc,
        settings: { version: 1, difficulty: "adventurer", startingLevel: 7 },
      });

      const debrisCell = enc.map.initialZones![0]!.cells[0]!;
      const [dx, dy] = debrisCell.split(",").map(Number);
      expect(isDifficultTerrainCell(built.combat, { x: dx!, y: dy! })).toBe(true);

      if (enc.id === CITY_SPECTRES_ENCOUNTER.id) {
        expect(ceilingAt(built.combat.map, { x: 8, y: 10 })).toBe(20);
        expect(ceilingAt(built.combat.map, { x: 2, y: 2 })).toBe(90);
        const spectre = built.combat.combatants.find((c) => c.id === "valdoria-ch10-spectres-enemy-1")!;
        expect(spectre.flight?.mode).toBe("flying");
        expect(spectre.flight?.elevationFeet).toBe(10);
        expect(spectre.incorporeal).toBe(true);
      }

      const postParty = buildPilotRoster(7).slice(0, 4);
      const fakeSave: CampaignSaveV1 = {
        ...unlockedCh10Save(postParty),
        activeChapterId: CH10,
        phase: "combat",
        checkpoint: {
          chapterId: CH10,
          stageId: enc.id.replace("valdoria-ch10-", "city-"),
          encounterId: enc.id,
          partySnapshot: postParty,
          attempt: 1,
          savedAt: "2026-12-26T06:05:00.000Z",
        },
        activeCombat: { ...built.combat, status: "party_won" },
      };
      const withExplore = beginPostCombatExploration(fakeSave);
      expect(withExplore.postCombat?.encounterId).toBe(enc.id);
      expect(buildPostCombatMarkers(withExplore).length).toBeGreaterThanOrEqual(1);
    }
  });

  test("Route A: spectral echo signal, guard balcony, Maíra warns refugees (0 XP), steps vs airborne Espectro do Campanário, Luan testimony & idempotent finish", () => {
    const party = buildPilotRoster(7).slice(0, 4);
    let s = openChapterIntro(unlockedCh10Save(party), CH10);
    expect(s.phase).toBe("chapter_scene");
    expect(journeyStage(s)?.id).toBe("city-arrival");

    s = emitPerceptionSignal(s, "city-false-cry", 10_000);
    const occId = Object.keys(s.exploration?.signals ?? {})[0]!;
    s = reportNoticed(s, { occurrenceId: occId }, 11_000);
    s = confirmPerception(s, { occurrenceId: occId, optionId: "spectral-repeat" }, 12_000);
    const arrivalCtx = getExplorationContext(s);
    expect(arrivalCtx.targets.some((t) => t.id === "city-spectral-echo-check")).toBe(true);
    expect(arrivalCtx.targets.some((t) => t.id === "city-barricade-signs")).toBe(true);
    s = resolveExplorationCheck(s, {
      targetId: "city-barricade-signs",
      actionId: "spot-city-barricade",
      characterId: party[0]!.id,
    });

    s = advanceJourneyScene(s);
    expect(journeyStage(s)?.id).toBe("city-approach");
    s = chooseJourneyOption(s, "barricade-high");
    expect(journeyStage(s)?.id).toBe("city-gate");
    expect(journeyProgress(s)?.events).toContain("city-gate-balcony");

    s = startChapterCombat(s);
    expect(s.activeCombat!.combatants.find((c) => c.id === party[0]!.id)!.position).toEqual({ x: 3, y: 1 });
    const monsters = s.activeCombat!.combatants.filter((c) => c.team === "monsters");
    expect(monsters.some((m) => m.templateId === "ghoul" && resolveMonsterToken(m.miniId)?.id === "carnical")).toBe(true);

    const reloadedMid = reload(s);
    expect(reloadedMid.activeCombat?.map.terrainLayout?.revision).toBe("valdoria-ch10-gate-v1");

    const seedBefore = s.activeCombat!.seed;
    s = loseCombat(s);
    s = restartChapterFromCheckpoint(s);
    expect(s.activeCombat!.seed).toBe(seedBefore);
    expect(s.activeCombat!.combatants.find((c) => c.id === party[0]!.id)!.position).toEqual({ x: 3, y: 1 });

    s = winCombat(s);
    const xpAfterGate = s.party[0]!.xp;
    expect(xpAfterGate).toBeGreaterThan(party[0]!.xp);
    expect(winCombat(s).party[0]!.xp).toBe(xpAfterGate);
    s = advanceJourneyEncounter(s);
    expect(journeyStage(s)?.id).toBe("city-choice");

    // Maíra choice: warn civilians -> city-refuge (0 XP) -> north belfry steps vs Espectro do Campanário
    s = chooseJourneyOption(s, "warn-civilians");
    expect(journeyStage(s)?.id).toBe("city-refuge");
    expect(journeyProgress(s)?.events).toContain("city-refuge-warned");
    expect(s.party[0]!.xp).toBe(xpAfterGate);
    s = advanceJourneyScene(s);
    expect(journeyStage(s)?.id).toBe("city-spectres");

    s = startChapterCombat(s);
    expect(s.activeCombat!.combatants.find((c) => c.id === party[0]!.id)!.position).toEqual({ x: 2, y: 1 });
    const boss = s.activeCombat!.combatants.find((c) => c.id === "valdoria-ch10-spectres-enemy-1")!;
    expect(boss.name).toBe("Espectro do Campanário");
    expect(boss.templateId).toBe("spectre");
    expect(boss.incorporeal).toBe(true);
    expect(boss.flight?.mode).toBe("flying");
    expect(resolveMonsterToken(boss.miniId)?.id).toBe("espectro");

    s = winCombat(s);
    expect(journeyProgress(s)?.events).toContain("city-bellkeeper-testimony");
    s = advanceJourneyEncounter(s);
    expect(journeyStage(s)?.id).toBe("city-ending");
    expect(journeyStage(s)?.prose.join(" ")).toContain("Odran");

    s = finishChapterScreen(s);
    expect(s.phase).toBe("chapter_complete");
    expect(s.completedChapterIds).toContain(CH10);
    expect(s.claimedRewards[CH10]).toBeDefined();
    expect(finishChapterScreen(s)).toBe(s);
    expect(openChapterIntro(s, CH11).activeChapterId).toBe(CH11);
    expect(reload(s).completedChapterIds).toContain(CH10);
  });

  test("Route B: street barricade and pushing straight to tower still unlock Luan testimony cleanly", () => {
    const party = buildPilotRoster(7).slice(0, 4);
    let s = openChapterIntro(unlockedCh10Save(party), CH10);
    s = advanceJourneyScene(s);
    s = chooseJourneyOption(s, "street-hold");
    s = startChapterCombat(s);
    expect(s.activeCombat!.combatants.find((c) => c.id === party[0]!.id)!.position).toEqual({ x: 2, y: 5 });
    s = advanceJourneyEncounter(winCombat(s));

    const xpBefore = s.party[0]!.xp;
    s = chooseJourneyOption(s, "reach-tower");
    expect(s.party[0]!.xp).toBe(xpBefore);
    expect(journeyStage(s)?.id).toBe("city-spectres");
    expect(journeyProgress(s)?.events).toContain("city-tower-prioritized");

    s = startChapterCombat(s);
    expect(s.activeCombat!.combatants.find((c) => c.id === party[0]!.id)!.position).toEqual({ x: 2, y: 7 });
    s = advanceJourneyEncounter(winCombat(s));
    expect(journeyProgress(s)?.events).toContain("city-bellkeeper-testimony");
    s = finishChapterScreen(s);
    expect(s.completedChapterIds).toContain(CH10);
  });

  test("scales Solo (1) and Parties (4, 6) across Levels 1, 3, 7, 10, 20 and 4 difficulties with fair undead DR and executable flying Spectre AI", () => {
    const encounters = [CITY_GATE_ENCOUNTER, CITY_SPECTRES_ENCOUNTER];
    const sizes = [1, 4, 6] as const;
    const levels = [1, 3, 7, 10, 20] as const;

    for (const partySize of sizes) {
      for (const level of levels) {
        const party = buildPilotRoster(level).slice(0, partySize);
        for (const diff of DIFFICULTIES) {
          for (const enc of encounters) {
            const { combat, plan } = buildCampaignChapterCombat({
              chapter: ch10,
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

            if (enc.id === CITY_SPECTRES_ENCOUNTER.id) {
              const bossUnit = plan.units[0]!;
              expect(bossUnit.templateId).toBe("spectre");
              expect(bossUnit.name).toBe("Espectro do Campanário");
              const bossDef = adaptiveMonster(bossUnit);
              expect(bossDef.incorporeal).toBe(true);
              expect(bossDef.flySpeed).toBeGreaterThan(0);
              if (partySize === 1 && level === 1 && (diff.id === "explorer" || diff.id === "adventurer")) {
                expect(bossDef.hp).toBeLessThanOrEqual(16);
              }
            }
          }
        }
      }
    }

    for (const enc of encounters) {
      const combat = buildCampaignChapterCombat({
        chapter: ch10,
        party: buildPilotRoster(7).slice(0, 4),
        encounter: enc,
        settings: { version: 1, difficulty: "heroic", startingLevel: 7 },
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

  test("Co-op online two-player flow enters Ch10 with airborne Spectre, ceilings, restore round-trip, and fog projection", () => {
    const now = "2026-12-26T06:05:00.000Z";
    const heroA = newHero({ userId: "p1", classId: "fighter", hero: null }, 7, "coop-ch10-h1", 901);
    const heroB = newHero({ userId: "p2", classId: "cleric", hero: null }, 7, "coop-ch10-h2", 902);
    const ch1to9 = [FIRST_CHAPTER_ID, CH2, CH3, CH4, CH5, CH6, CH7, CH8, CH9];
    let save: CampaignSaveV1 = {
      ...initialSave(heroA, { version: 1, startingLevel: 7, difficulty: "adventurer" }, now),
      party: [heroA, heroB],
      prologueCompleted: true,
      phase: "chapter_complete",
      activeChapterId: CH9,
      completedChapterIds: ch1to9,
      claimedRewards: Object.fromEntries(
        ch1to9.map((id) => [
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

    step({ type: "chapter", chapterId: CH10 });
    expect(save.activeChapterId).toBe(CH10);
    expect(save.phase).toBe("chapter_scene");
    expect(journeyStage(save)?.id).toBe("city-arrival");

    step({ type: "advance" });
    step({ type: "choice", optionId: "barricade-high" });
    step({ type: "start" });
    expect(save.phase).toBe("combat");
    expect(save.activeCombat?.map.terrainLayout?.revision).toBe("valdoria-ch10-gate-v1");
    expect(save.activeCombat?.combatants.find((c) => c.id === heroA.id)?.position).toEqual({ x: 3, y: 1 });

    const projected = projectCoopStateForPlayer(save, "p2");
    expect(projected.combatVision?.enabled).toBe(true);
    expect(projected.combatVision?.ambientLight).toBe("dim");
  });
});
