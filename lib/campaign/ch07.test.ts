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
  CHAPTER07_JOURNEY,
  CHAPTER07_MEDIA_CONTRACT,
  GORGE_BATS_ENCOUNTER,
  GORGE_GARGOYLES_ENCOUNTER,
} from "./ch07";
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
const ch7 = getCampaignChapter(CH7)!;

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

function unlockedCh7Save(
  party: CharacterBuild[] = defaultPilotParty(),
  difficulty: CampaignDifficulty = "adventurer",
): CampaignSaveV1 {
  const base = createInitialCampaignSave(party);
  const configured = configureCampaign(base, {
    version: 1,
    difficulty,
    startingLevel: party[0]?.level ?? 5,
  });
  return {
    ...configured,
    prologueCompleted: true,
    completedChapterIds: [FIRST_CHAPTER_ID, CH2, CH3, CH4, CH5, CH6],
  };
}

describe("Chapter 07 — Desfiladeiro", () => {
  test("preserves IDs, gates unlock strictly after Ch06, and exposes valid fallback media + future contract", () => {
    expect(ch7.id).toBe(CH7);
    expect(ch7.number).toBe(7);
    expect(isChapterPlayable(ch7)).toBe(true);
    expect(canAccessChapter(ch7, [FIRST_CHAPTER_ID, CH2, CH3, CH4, CH5])).toBe(false);
    expect(canAccessChapter(ch7, [FIRST_CHAPTER_ID, CH2, CH3, CH4, CH5, CH6])).toBe(true);
    expect(canAccessChapter(getCampaignChapter(CH8), [FIRST_CHAPTER_ID, CH2, CH3, CH4, CH5, CH6])).toBe(false);

    expect(CHAPTER07_MEDIA_CONTRACT.introVideo).toBe("/campaign/valedoria/ch07-intro.mp4");
    expect(CHAPTER07_MEDIA_CONTRACT.poster).toBe("/campaign/valedoria/scenes/ch07-poster.webp");
    const intro = CHAPTER07_JOURNEY.stages.find((stage) => stage.id === "gorge-arrival");
    expect(intro?.videoUrl).toBe(CHAPTER07_MEDIA_CONTRACT.introVideo);
    expect(intro?.posterUrl).toBe(CHAPTER07_MEDIA_CONTRACT.poster);
    expect(existsSync(path.join(process.cwd(), "public", CHAPTER07_MEDIA_CONTRACT.introVideo))).toBe(true);
    expect(CHAPTER07_MEDIA_CONTRACT.sentinelPoster).toBe("/campaign/valedoria/scenes/ch07-sentinel-poster.webp");

    // Every active posterUrl / imageUrl on Chapter 07 stages points to a real file in public/ (zero 404s)
    const publicDir = path.resolve(process.cwd(), "public");
    expect(ch7.posterUrl).toBeTruthy();
    expect(existsSync(path.join(publicDir, ch7.posterUrl!))).toBe(true);
    for (const stage of CHAPTER07_JOURNEY.stages) {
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

  test("validates both Ch07 aerial/vertical maps, low stone arch ceilings (20 ft), 10 ft climbable perches, scree difficult-terrain, 3D scenery, and post-combat", () => {
    const encounters = [GORGE_BATS_ENCOUNTER, GORGE_GARGOYLES_ENCOUNTER];
    for (const enc of encounters) {
      expect(validateEncounterLayout(enc)).toEqual({ valid: true, errors: [] });
      expect(validateTerrainLayout(enc.map)).toEqual([]);
      const preset = campaignBattlePreset(enc.id);
      expect(preset).toBe(enc.id);
      expect(matchesCampaignBattlePreset(enc.map, preset!)).toBe(true);
      expect(CAMPAIGN_GROUND[preset!]).toBeDefined();
      expect(enc.map.ceilingFeet).toBeGreaterThanOrEqual(80);
      expect(enc.map.terrainLayout?.surfaces.some((s) => s.elevationFeet === 5)).toBe(true);
      expect(enc.map.terrainLayout?.surfaces.some((s) => s.elevationFeet === 10)).toBe(true);
      expect(enc.map.terrainLayout?.transitions.some((t) => t.mode === "ramp")).toBe(true);
      expect(enc.map.terrainLayout?.transitions.some((t) => t.mode === "climb")).toBe(true);
      expect(enc.map.terrainLayout?.ceilings?.some((c) => c.ceilingFeet === 20)).toBe(true);
      expect(enc.map.initialZones?.some((z) => z.kind === "difficult-terrain")).toBe(true);

      const post = POST_COMBAT_CATALOG[enc.id];
      expect(post).toBeDefined();
      const built = buildCampaignChapterCombat({
        chapter: ch7,
        party: buildPilotRoster(5).slice(0, 4),
        encounter: enc,
        settings: { version: 1, difficulty: "adventurer", startingLevel: 5 },
      });

      // Low ceiling arch enforces 20 ft ceiling while open sky allows >= 80 ft
      const archCell = enc.map.terrainLayout!.ceilings![0]!.cell;
      const [ax, ay] = archCell.split(",").map(Number);
      expect(ceilingAt(built.combat.map, { x: ax!, y: ay! })).toBe(20);
      expect(ceilingAt(built.combat.map, { x: 2, y: 2 })).toBe(enc.map.ceilingFeet);

      // Scree zones are active difficult terrain
      const screeCell = enc.map.initialZones![0]!.cells[0]!;
      const [sx, sy] = screeCell.split(",").map(Number);
      expect(isDifficultTerrainCell(built.combat, { x: sx!, y: sy! })).toBe(true);

      // Airborne enemies initialize with valid flight state above ground and below ceiling
      const monsters = built.combat.combatants.filter((c) => c.team === "monsters");
      expect(monsters.length).toBeGreaterThanOrEqual(1);
      for (const m of monsters) {
        expect(m.flight?.mode).toBe("flying");
        expect(m.flight?.elevationFeet ?? 0).toBeGreaterThanOrEqual(10);
        expect(m.flight?.elevationFeet ?? 999).toBeLessThan(enc.map.ceilingFeet!);
      }

      // Post-combat exploration initializes cleanly with markers
      const postParty = buildPilotRoster(5).slice(0, 4);
      const fakeSave: CampaignSaveV1 = {
        ...unlockedCh7Save(postParty),
        activeChapterId: CH7,
        phase: "combat",
        checkpoint: {
          chapterId: CH7,
          stageId: enc.id.replace("valdoria-ch07-", "gorge-"),
          encounterId: enc.id,
          partySnapshot: postParty,
          attempt: 1,
          savedAt: "2026-12-26T05:00:00.000Z",
        },
        activeCombat: { ...built.combat, status: "party_won" },
      };
      const withExplore = beginPostCombatExploration(fakeSave);
      expect(withExplore.postCombat?.encounterId).toBe(enc.id);
      expect(buildPostCombatMarkers(withExplore).length).toBeGreaterThanOrEqual(1);
    }
  });

  test("Route A: wing echo signal, north high-shelf approach, Eron rune copying (0 XP), mason terrace vs Sentinela da Garganta, retry/reload & idempotent finish", () => {
    const party = buildPilotRoster(5).slice(0, 4);
    let s = openChapterIntro(unlockedCh7Save(party), CH7);
    expect(s.phase).toBe("chapter_scene");
    expect(journeyStage(s)?.id).toBe("gorge-arrival");

    // Emit & confirm wing echo signal before the bat pass
    s = emitPerceptionSignal(s, "gorge-wing-echo", 10_000);
    const occId = Object.keys(s.exploration?.signals ?? {})[0]!;
    s = reportNoticed(s, { occurrenceId: occId }, 11_000);
    s = confirmPerception(s, { occurrenceId: occId, optionId: "wing-arch-echo" }, 12_000);
    const arrivalCtx = getExplorationContext(s);
    expect(arrivalCtx.targets.some((t) => t.id === "gorge-arch-scouting")).toBe(true);
    expect(arrivalCtx.targets.some((t) => t.id === "gorge-resonance-stone")).toBe(true);
    s = resolveExplorationCheck(s, {
      targetId: "gorge-resonance-stone",
      actionId: "listen-gorge-echo",
      characterId: party[0]!.id,
    });

    // Choose north high shelf approach before bats
    s = advanceJourneyScene(s);
    expect(journeyStage(s)?.id).toBe("gorge-approach");
    s = chooseJourneyOption(s, "approach-high-shelf");
    expect(journeyStage(s)?.id).toBe("gorge-bats");
    expect(journeyProgress(s)?.events).toContain("gorge-bats-high-shelf");

    // Start bats encounter: heroes spawn near north ramps, Dire Bats are airborne Large 2x2
    s = startChapterCombat(s);
    expect(s.activeCombat!.combatants.find((c) => c.id === party[0]!.id)!.position).toEqual({ x: 3, y: 1 });
    const bat0 = s.activeCombat!.combatants.find((c) => c.team === "monsters")!;
    expect(bat0.templateId).toBe("dire-bat");
    expect(bat0.size).toBe("large");
    expect(bat0.flight?.mode).toBe("flying");
    expect(resolveMonsterToken(bat0.miniId)?.id).toBe("morcego-atroz");

    // Reload mid-combat preserves flight state, ceilings, and terrainLayout
    const reloadedMid = reload(s);
    expect(reloadedMid.activeCombat?.map.ceilingFeet).toBe(80);
    expect(reloadedMid.activeCombat?.combatants.find((c) => c.id === bat0.id)?.flight?.mode).toBe("flying");

    // Defeat + retry preserves exact formation and seed
    const seedBefore = s.activeCombat!.seed;
    s = loseCombat(s);
    s = restartChapterFromCheckpoint(s);
    expect(s.activeCombat!.seed).toBe(seedBefore);
    expect(s.activeCombat!.combatants.find((c) => c.id === party[0]!.id)!.position).toEqual({ x: 3, y: 1 });

    // Win bats without duplicating XP
    s = winCombat(s);
    const xpAfterBats = s.party[0]!.xp;
    expect(xpAfterBats).toBeGreaterThan(party[0]!.xp);
    expect(winCombat(s).party[0]!.xp).toBe(xpAfterBats);
    s = advanceJourneyEncounter(s);
    expect(journeyStage(s)?.id).toBe("gorge-choice");

    // Eron's choice: copy runes -> gorge-runes scene (zero extra XP) -> mason terrace approach
    s = chooseJourneyOption(s, "copy-runes");
    expect(journeyStage(s)?.id).toBe("gorge-runes");
    expect(journeyProgress(s)?.events).toContain("gorge-runes-copied");
    expect(s.party[0]!.xp).toBe(xpAfterBats);
    s = advanceJourneyScene(s);
    expect(journeyStage(s)?.id).toBe("gorge-gargoyles");

    // Boss battle: Sentinela da Garganta airborne + mason terrace party spawns
    s = startChapterCombat(s);
    expect(s.activeCombat!.combatants.find((c) => c.id === party[0]!.id)!.position).toEqual({ x: 2, y: 1 });
    const boss = s.activeCombat!.combatants.find((c) => c.id === "valdoria-ch07-gargoyles-enemy-1")!;
    expect(boss.name).toBe("Sentinela da Garganta");
    expect(boss.templateId).toBe("gargoyle");
    expect(boss.flight?.mode).toBe("flying");
    expect(resolveMonsterToken(boss.miniId)?.id).toBe("gargula");

    // Win boss -> ending -> idempotent chapter completion
    s = winCombat(s);
    expect(journeyProgress(s)?.events).toContain("gorge-key-purpose-found");
    s = advanceJourneyEncounter(s);
    expect(journeyStage(s)?.id).toBe("gorge-ending");
    expect(journeyStage(s)?.prose.join(" ")).toContain("concordância");

    s = finishChapterScreen(s);
    expect(s.phase).toBe("chapter_complete");
    expect(s.completedChapterIds).toContain(CH7);
    expect(s.claimedRewards[CH7]).toBeDefined();
    expect(finishChapterScreen(s)).toBe(s);
    expect(openChapterIntro(s, CH8).activeChapterId).toBe(CH8);
    expect(reload(s).completedChapterIds).toContain(CH7);
  });

  test("Route B: south stone arch approach and skipping Eron runes converge cleanly via covered gallery spawns", () => {
    const party = buildPilotRoster(5).slice(0, 4);
    let s = openChapterIntro(unlockedCh7Save(party), CH7);
    s = advanceJourneyScene(s);
    s = chooseJourneyOption(s, "approach-stone-arch");
    s = startChapterCombat(s);
    expect(s.activeCombat!.combatants.find((c) => c.id === party[0]!.id)!.position).toEqual({ x: 2, y: 9 });
    s = advanceJourneyEncounter(winCombat(s));

    const xpBeforeChoice = s.party[0]!.xp;
    s = chooseJourneyOption(s, "advance-gorge");
    expect(s.party[0]!.xp).toBe(xpBeforeChoice);
    expect(journeyStage(s)?.id).toBe("gorge-gargoyles");
    expect(journeyProgress(s)?.events).toContain("gorge-runes-skipped");

    s = startChapterCombat(s);
    expect(s.activeCombat!.combatants.find((c) => c.id === party[0]!.id)!.position).toEqual({ x: 2, y: 7 });
    s = advanceJourneyEncounter(winCombat(s));
    expect(journeyProgress(s)?.events).toContain("gorge-key-purpose-found");
    s = finishChapterScreen(s);
    expect(s.completedChapterIds).toContain(CH7);
  });

  test("scales Solo (1) and Parties (4, 6) across Levels 1, 3, 5, 10, 20 and 4 difficulties with fair DR, zero 2x2 overlap, and executable aerial AI", () => {
    const encounters = [GORGE_BATS_ENCOUNTER, GORGE_GARGOYLES_ENCOUNTER];
    const sizes = [1, 4, 6] as const;
    const levels = [1, 3, 5, 10, 20] as const;

    for (const partySize of sizes) {
      for (const level of levels) {
        const party = buildPilotRoster(level).slice(0, partySize);
        for (const diff of DIFFICULTIES) {
          for (const enc of encounters) {
            const { combat, plan } = buildCampaignChapterCombat({
              chapter: ch7,
              party,
              encounter: enc,
              settings: { version: 1, difficulty: diff.id, startingLevel: level },
            });
            expect(isSavedAdaptivePlan(plan)).toBe(true);
            expect(plan.units.length).toBeGreaterThanOrEqual(1);
            expect(plan.units.length).toBeLessThanOrEqual(4);

            // Zero footprint overlap & every combatant inside valid supported cells
            const seenCells = new Set<string>(combat.map.walls);
            for (const unit of combat.combatants) {
              expect(footprintSupported(combat.map, unit.position, unit.size)).toBe(true);
              for (const cell of footprintCells(unit.position, unit.size)) {
                const key = `${cell.x},${cell.y}`;
                expect(seenCells.has(key)).toBe(false);
                seenCells.add(key);
              }
            }

            if (enc.id === GORGE_GARGOYLES_ENCOUNTER.id) {
              const sentinel = plan.units[0]!;
              expect(sentinel.templateId).toBe("gargoyle");
              expect(sentinel.name).toBe("Sentinela da Garganta");
              const sentinelDef = adaptiveMonster(sentinel);
              expect(sentinelDef.flySpeed).toBeGreaterThan(0);
              // Low-level solo parties without magic weapons are never soft-locked by DR 10/magic
              if (partySize === 1 && level === 1) {
                expect(sentinelDef.damageReduction ?? 0).toBe(0);
              }
              if (partySize >= 4 && level >= 5) {
                expect(plan.units.length).toBeGreaterThanOrEqual(2);
              }
            }
          }
        }
      }
    }

    // Smoke-test real aerial AI on Sentinela da Garganta and airborne Dire Bats
    for (const enc of encounters) {
      const combat = buildCampaignChapterCombat({
        chapter: ch7,
        party: buildPilotRoster(5).slice(0, 4),
        encounter: enc,
        settings: { version: 1, difficulty: "heroic", startingLevel: 5 },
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

  test("Co-op online two-player flow enters Ch07 with aerial flight, ceilings, restore round-trip, and fog projection", () => {
    const now = "2026-12-26T05:00:00.000Z";
    const heroA = newHero({ userId: "p1", classId: "fighter", hero: null }, 5, "coop-ch07-h1", 301);
    const heroB = newHero({ userId: "p2", classId: "cleric", hero: null }, 5, "coop-ch07-h2", 402);
    const ch1to6 = [FIRST_CHAPTER_ID, CH2, CH3, CH4, CH5, CH6];
    let save: CampaignSaveV1 = {
      ...initialSave(heroA, { version: 1, startingLevel: 5, difficulty: "adventurer" }, now),
      party: [heroA, heroB],
      prologueCompleted: true,
      phase: "chapter_complete",
      activeChapterId: CH6,
      completedChapterIds: ch1to6,
      claimedRewards: Object.fromEntries(
        ch1to6.map((id) => [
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

    step({ type: "chapter", chapterId: CH7 });
    expect(save.activeChapterId).toBe(CH7);
    expect(save.phase).toBe("chapter_scene");
    expect(journeyStage(save)?.id).toBe("gorge-arrival");

    step({ type: "advance" });
    step({ type: "choice", optionId: "approach-high-shelf" });
    step({ type: "start" });
    expect(save.phase).toBe("combat");
    expect(save.activeCombat?.map.ceilingFeet).toBe(80);
    expect(save.activeCombat?.combatants.find((c) => c.team === "monsters")?.flight?.mode).toBe("flying");
    expect(save.activeCombat?.combatants.find((c) => c.id === heroA.id)?.position).toEqual({ x: 3, y: 1 });

    const projected = projectCoopStateForPlayer(save, "p2");
    expect(projected.combatVision?.enabled).toBe(true);
    expect(projected.combatVision?.ambientLight).toBe("dim");
    expect(projected.progress.activeCombat?.map.ceilingFeet).toBe(80);
  });
});
