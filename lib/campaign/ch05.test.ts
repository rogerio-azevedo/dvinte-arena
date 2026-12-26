import { describe, expect, test } from "vitest";
import { getMonster } from "@/lib/data/srd";
import { chooseMonsterAction, resolveAiVisibleEnemyIds, stepMonsterAction } from "@/lib/ai/tactics";
import { applyAction, currentActor, getLegalActions } from "@/lib/rules/combat/engine";
import { canAct } from "@/lib/rules/conditions";
import { CELL_VISION_CODE } from "@/lib/rules/vision";
import { miniSpec } from "@/lib/minis/manifest";
import { resolveMonsterToken, kaykitAttackClip } from "@/lib/minis/kaykit";
import { buildPilotRoster } from "./party";
import { adaptiveMonster, DEFAULT_CAMPAIGN_SETTINGS, DIFFICULTIES } from "./adaptive";
import {
  buildCampaignChapterCombat,
  isSavedAdaptivePlan,
  planCampaignEncounter,
  validateEncounterLayout,
} from "./encounter";
import {
  BRIDGE_BLOCKADE_ENCOUNTER,
  BRIDGE_CAMP_ENCOUNTER,
  BRIDGE_CAPTAIN_ENCOUNTER,
  BRIDGE_GALLERY_ENCOUNTER,
  CHAPTER05_JOURNEY,
} from "./ch05";
import { startCampNightWatch } from "./camp";
import { FIRST_CHAPTER_ID, getCampaignChapter, canAccessChapter } from "./valdoria";
import {
  advanceJourneyEncounter,
  advanceJourneyScene,
  chooseJourneyOption,
  journeyProgress,
  journeyStage,
  skipOptionalEncounter,
} from "./journey";
import {
  configureCampaign,
  createInitialCampaignSave,
  finishChapterScreen,
  openChapterIntro,
  parseCampaignSave,
  restartChapterFromCheckpoint,
  resumeCampaignProgress,
  returnToCampaignOverview,
  startChapterCombat,
  toggleActiveCombatHeroLight,
  updateActiveCombat,
} from "./storage";
import {
  createCampaignEncounterVision,
  projectCampaignCombatForViewer,
  resolveCampaignActionWithFogBump,
  syncCampaignCombatVision,
} from "./vision";
import type { CampaignSaveV1 } from "./types";

const CH2 = "ch02-moinho-abandonado";
const CH3 = "ch03-minas-de-cobre";
const CH4 = "ch04-cripta-sem-descanso";
const CH5 = "ch05-ponte-dos-exilados";
const CH6 = "ch06-floresta-esquecida";
const chapter = getCampaignChapter(CH5)!;

const reload = (s: CampaignSaveV1) => parseCampaignSave(JSON.stringify(s)).save;
function win(s: CampaignSaveV1) {
  return updateActiveCombat(s, {
    ...s.activeCombat!,
    status: "party_won",
    combatants: s.activeCombat!.combatants.map((c) =>
      c.team === "monsters" ? { ...c, hp: 0, conditions: ["dead"] } : c,
    ),
  });
}
function lose(s: CampaignSaveV1) {
  return updateActiveCombat(s, { ...s.activeCombat!, status: "party_lost" });
}

function completedCh1to4Save(adaptive = false): CampaignSaveV1 {
  let s = createInitialCampaignSave();
  if (adaptive) {
    s = configureCampaign(s, { ...DEFAULT_CAMPAIGN_SETTINGS, difficulty: "heroic", startingLevel: 4 });
  }
  s = finishChapterScreen(win(startChapterCombat(s, FIRST_CHAPTER_ID)));
  s = openChapterIntro(s, CH2);
  s = advanceJourneyScene(advanceJourneyEncounter(win(startChapterCombat(advanceJourneyScene(s)))));
  s = chooseJourneyOption(s, "decline");
  s = finishChapterScreen(advanceJourneyEncounter(win(startChapterCombat(s))));
  s = advanceJourneyEncounter(win(startChapterCombat(advanceJourneyScene(openChapterIntro(s, CH3)))));
  s = chooseJourneyOption(s, "truce");
  s = finishChapterScreen(advanceJourneyEncounter(win(startChapterCombat(advanceJourneyScene(s)))));
  s = advanceJourneyScene(advanceJourneyEncounter(win(startChapterCombat(advanceJourneyScene(openChapterIntro(s, CH4))))));
  s = chooseJourneyOption(s, "leave-names");
  s = advanceJourneyEncounter(win(startChapterCombat(s)));
  s = chooseJourneyOption(s, "twelve");
  s = finishChapterScreen(advanceJourneyScene(s));
  return reload(s);
}

function enterBridgeArrival(prior: CampaignSaveV1): CampaignSaveV1 {
  const opened = openChapterIntro(prior, CH5);
  return {
    ...opened,
    activeCamp: null,
    journeys: {
      ...opened.journeys,
      [CH5]: {
        ...opened.journeys![CH5]!,
        stageId: "bridge-arrival",
        completedStageIds: ["bridge-camp"],
      },
    },
  };
}

describe("Valdória — Capítulo 5: Ponte dos Exilados", () => {
  test("unlocks after Ch1–4 in legacy V1 save, preserves previous chapters, and keeps Ch6 locked", () => {
    const initial = createInitialCampaignSave();
    expect(openChapterIntro(initial, CH5)).toBe(initial);

    const prior = completedCh1to4Save(false);
    expect(prior.settings).toBeUndefined();
    expect(prior.completedChapterIds).toEqual([FIRST_CHAPTER_ID, CH2, CH3, CH4]);
    expect(canAccessChapter(chapter, prior.completedChapterIds)).toBe(true);
    expect(canAccessChapter(getCampaignChapter(CH6), prior.completedChapterIds)).toBe(false);

    const priorJourneys = structuredClone(prior.journeys);
    let s = openChapterIntro(prior, CH5);
    expect(journeyStage(s)?.id).toBe("bridge-camp");
    expect(s.activeCamp?.phase).toBe("setup");

    // Passar pelo acampamento antes da ponte (sem vigia -> emboscada -> vitória -> Chegada ao anoitecer)
    s = startCampNightWatch(s);
    expect(s.activeCamp?.phase).toBe("ambush_ready");
    s = reload(advanceJourneyEncounter(win(startChapterCombat(s))));
    expect(journeyStage(s)?.id).toBe("bridge-arrival");
    expect(journeyProgress(s)?.events).toContain("bridge-camp-cleared");

    // Chegada ao anoitecer -> Escolha de rota
    s = reload(advanceJourneyScene(s));
    expect(journeyStage(s)?.id).toBe("bridge-approach");

    // Rota A: Galeria das Correntes (grupo sem luz recebe tocha emprestada de Brena)
    expect(s.party.every((h) => !(h.bag ?? []).includes("torch"))).toBe(true);
    s = reload(chooseJourneyOption(s, "route-gallery"));
    expect(journeyStage(s)?.id).toBe("bridge-gallery");
    expect(journeyProgress(s)?.choices["bridge-approach"]).toBe("route-gallery");
    expect(journeyProgress(s)?.events).toContain("bridge-route-gallery");
    expect(journeyProgress(s)?.events).toContain("bridge-brena-torch-lent");
    expect(s.party[0]?.bag).toContain("torch");

    // Iniciar Galeria -> Cloud of War ativo (party mode, darkness), reload e retorno ao mapa preservam visão
    s = startChapterCombat(s);
    expect(s.activeCombatVision?.enabled).toBe(true);
    expect(s.activeCombatVision?.mode).toBe("party");
    expect(s.activeCombatVision?.ambientLight).toBe("darkness");
    const cp = structuredClone(s.checkpoint);
    const priorParty = structuredClone(s.party);

    // Acender tocha, salvar/recarregar, depois derrota + retry restaura visão limpa do checkpoint
    s = reload(toggleActiveCombatHeroLight(s, s.party[0]!.id, "torch", true));
    expect(s.activeCombatVision?.lightSources.some((l) => l.id === `hero-light:${s.party[0]!.id}:torch`)).toBe(true);
    s = resumeCampaignProgress(reload(returnToCampaignOverview(s)));
    expect(s.checkpoint).toEqual(cp);
    expect(s.activeCombatVision?.lightSources.some((l) => l.id === `hero-light:${s.party[0]!.id}:torch`)).toBe(true);

    s = restartChapterFromCheckpoint(reload(lose(s)));
    expect(s.checkpoint?.plan).toEqual(cp?.plan);
    expect(s.party).toEqual(priorParty);
    // Retry restaura iluminação inicial da galeria (tocha apagada novamente)
    expect(s.activeCombatVision?.lightSources.some((l) => l.id === `hero-light:${s.party[0]!.id}:torch`)).toBe(false);

    // Vitória idempotente na galeria
    const wonGallery = win(s);
    expect(updateActiveCombat(wonGallery, wonGallery.activeCombat!)).toBe(wonGallery);
    expect(wonGallery.lastEncounterSummary?.rewardNewlyGranted).toBe(true);
    s = reload(advanceJourneyEncounter(wonGallery));
    expect(s.activeCombatVision).toBeUndefined();
    expect(journeyStage(s)?.id).toBe("bridge-parley");
    expect(journeyProgress(s)?.events).toContain("bridge-gallery-cleared");

    // Escolha narrativa: Brena e os refugiados (sem XP/loot fictício)
    const partyBeforeParley = structuredClone(s.party);
    const rewardsBeforeParley = structuredClone(journeyProgress(s)!.rewards);
    s = reload(chooseJourneyOption(s, "escort-refugees"));
    expect(journeyStage(s)?.id).toBe("bridge-refugees");
    expect(journeyProgress(s)?.events).toContain("bridge-refugees-helped");
    expect(s.party).toEqual(partyBeforeParley);
    expect(journeyProgress(s)!.rewards).toEqual(rewardsBeforeParley);

    // Encontro obrigatório: Arquivo do Capitão
    s = advanceJourneyScene(s);
    expect(journeyStage(s)?.id).toBe("bridge-captain");
    s = startChapterCombat(s);
    expect(s.activeCombatVision?.enabled).toBe(true);
    expect(s.activeCombatVision?.ambientLight).toBe("darkness");
    expect(s.activeCombat?.combatants.some((c) => c.miniId === "capitao-orc")).toBe(true);

    s = reload(advanceJourneyEncounter(win(s)));
    expect(journeyStage(s)?.id).toBe("bridge-ending");
    expect(journeyProgress(s)?.events).toContain("bridge-forest-route-found");

    // Concluir Cap 5 -> salva conclusão, preserva Ch2–Ch4, desbloqueia Cap 6 (e mantém Cap 7 bloqueado)
    s = finishChapterScreen(s);
    expect(s.completedChapterIds).toEqual([FIRST_CHAPTER_ID, CH2, CH3, CH4, CH5]);
    expect(s.journeys![CH2]).toEqual(priorJourneys![CH2]);
    expect(s.journeys![CH3]).toEqual(priorJourneys![CH3]);
    expect(s.journeys![CH4]).toEqual(priorJourneys![CH4]);
    expect(Object.keys(journeyProgress(s)!.rewards)).toHaveLength(3);
    expect(finishChapterScreen(s)).toBe(s);
    expect(canAccessChapter(getCampaignChapter(CH6), s.completedChapterIds)).toBe(true);
    expect(openChapterIntro(s, "ch07-desfiladeiro")).toBe(s);
    expect(resumeCampaignProgress(reload(s)).phase).toBe("chapter_complete");
  });

  test("direct blockade route and gallery retreat preserve choices without fake rewards", () => {
    // 1. Direct route (Posto da Ponte) + decline refugees
    let direct = completedCh1to4Save(true);
    direct = advanceJourneyScene(enterBridgeArrival(direct));
    direct = reload(chooseJourneyOption(direct, "route-blockade"));
    expect(journeyStage(direct)?.id).toBe("bridge-blockade");
    expect(journeyProgress(direct)?.choices["bridge-approach"]).toBe("route-blockade");
    expect(journeyProgress(direct)?.events).toContain("bridge-route-blockade");
    expect(journeyProgress(direct)?.events).not.toContain("bridge-brena-torch-lent");

    direct = startChapterCombat(direct);
    expect(direct.activeCombatVision?.enabled).toBe(true);
    expect(direct.activeCombatVision?.ambientLight).toBe("dim");
    direct = reload(advanceJourneyEncounter(win(direct)));
    expect(journeyStage(direct)?.id).toBe("bridge-parley");
    expect(journeyProgress(direct)?.events).toContain("bridge-blockade-cleared");

    const partySnap = structuredClone(direct.party);
    const rewardSnap = structuredClone(journeyProgress(direct)!.rewards);
    direct = reload(chooseJourneyOption(direct, "prioritize-trail"));
    expect(journeyStage(direct)?.id).toBe("bridge-captain");
    expect(journeyProgress(direct)?.events).toContain("bridge-trail-prioritized");
    expect(direct.party).toEqual(partySnap);
    expect(journeyProgress(direct)!.rewards).toEqual(rewardSnap);

    direct = finishChapterScreen(advanceJourneyEncounter(win(startChapterCombat(direct))));
    expect(direct.completedChapterIds).toContain(CH5);
    expect(journeyProgress(direct)?.events).toContain("bridge-forest-route-found");

    // 2. Gallery retreat grants ZERO reward and routes cleanly to Posto da Ponte
    let retreat = completedCh1to4Save(true);
    retreat = chooseJourneyOption(advanceJourneyScene(enterBridgeArrival(retreat)), "route-gallery");
    retreat = lose(startChapterCombat(retreat));
    const partyAfterLoss = structuredClone(retreat.party);
    retreat = reload(skipOptionalEncounter(retreat));
    expect(journeyStage(retreat)?.id).toBe("bridge-blockade");
    expect(journeyProgress(retreat)?.events).toContain("bridge-gallery-retreated");
    expect(journeyProgress(retreat)?.rewards[BRIDGE_GALLERY_ENCOUNTER.id]).toBeUndefined();
    expect(retreat.party).toEqual(partyAfterLoss);
  });

  test("does not duplicate Brena torch if party already carries a real light item", () => {
    let s = completedCh1to4Save(true);
    s = {
      ...s,
      party: s.party.map((h, i) => (i === 0 ? { ...h, bag: [...(h.bag ?? []), "lantern-hooded"] } : h)),
    };
    s = chooseJourneyOption(advanceJourneyScene(enterBridgeArrival(s)), "route-gallery");
    expect(journeyProgress(s)?.events).not.toContain("bridge-brena-torch-lent");
    expect(s.party[0]?.bag).not.toContain("torch");
  });

  test("scales 1–6 heroes, levels 1–20 and 4 difficulties with real orc tokens and melee captain axe", () => {
    expect(CHAPTER05_JOURNEY.requiredEncounterIds).toEqual([BRIDGE_CAPTAIN_ENCOUNTER.id]);
    expect(miniSpec("orc-1st-level-warrior")?.url).toBe("/minis/tokens/monsters/orc-guerreiro.glb");
    expect(resolveMonsterToken("capitao-orc")?.id).toBe("capitao-orc");
    expect(kaykitAttackClip("capitao-orc", "melee", "battleaxe")).toBe("Attack");
    expect(kaykitAttackClip("orc-1st-level-warrior", "melee", "falchion")).toBe("Axe_Heavy_Chop");

    for (const enc of [BRIDGE_CAMP_ENCOUNTER, BRIDGE_GALLERY_ENCOUNTER, BRIDGE_BLOCKADE_ENCOUNTER, BRIDGE_CAPTAIN_ENCOUNTER]) {
      expect(validateEncounterLayout(enc)).toEqual({ valid: true, errors: [] });
      for (const level of [1, 4, 10, 20]) {
        for (const size of [1, 4, 6]) {
          const party = buildPilotRoster(level).slice(0, size);
          const plans = DIFFICULTIES.map((d) =>
            planCampaignEncounter(chapter, party, 1, enc, {
              ...DEFAULT_CAMPAIGN_SETTINGS,
              difficulty: d.id,
              startingLevel: level,
            }),
          );
          const spents = plans.map((p) => p.adaptive!.spent);
          expect(spents).toEqual([...spents].sort((a, b) => a - b));
          for (const plan of plans) {
            expect(isSavedAdaptivePlan(plan)).toBe(true);
            expect(plan.adaptive!.spent).toBeLessThanOrEqual(plan.adaptive!.budget + 1e-8);
            const { combat } = buildCampaignChapterCombat({
              chapter,
              party,
              encounter: enc,
              planOverride: plan,
            });
            expect(combat.combatants.length).toBe(party.length + plan.units.length);
            expect(new Set(combat.combatants.map((c) => `${c.position.x},${c.position.y}`)).size).toBe(
              combat.combatants.length,
            );
            const monsters = combat.combatants.filter((c) => c.team === "monsters");
            expect(monsters.every((m) => m.templateId === "orc-1st-level-warrior" && m.size === "medium")).toBe(true);
            expect(monsters.every((m) => m.attacks.every((a) => a.kind === "melee"))).toBe(true);
            if (enc.id === BRIDGE_CAPTAIN_ENCOUNTER.id) {
              expect(plan.units[0]?.miniId).toBe("capitao-orc");
              expect(monsters[0]?.miniId).toBe("capitao-orc");
              expect(monsters[0]?.attacks[0]?.id).toBe("battleaxe");
              expect(monsters[0]?.attacks[0]?.name).toBe("Machado de Batalha");
              const leaderCr = adaptiveMonster(plan.units[0]!).cr;
              expect(plan.units.slice(1).every((u) => adaptiveMonster(u).cr <= leaderCr)).toBe(true);
              expect(plan.units.slice(1).every((u) => u.miniId === undefined)).toBe(true);
            } else {
              expect(plan.units.every((u) => u.miniId === undefined)).toBe(true);
            }
          }
        }
      }
    }
    // Preserva ficha SRD original sem mutação
    expect(getMonster("orc-1st-level-warrior").hp).toBe(5);
  }, 30000);

  test("rejects malformed saved plans for bridge encounters and blocks ch05 orc family in ch01–04", () => {
    const party = buildPilotRoster(4).slice(0, 4);
    const plan = planCampaignEncounter(chapter, party, 1, BRIDGE_CAPTAIN_ENCOUNTER);
    expect(isSavedAdaptivePlan(plan)).toBe(true);
    expect(isSavedAdaptivePlan({ ...plan, encounterId: "valdoria-ch01-wolves" })).toBe(false);
    expect(isSavedAdaptivePlan({ ...plan, units: [{ templateId: "orc-1st-level-warrior", name: "Sem CR" }] })).toBe(false);
    expect(
      isSavedAdaptivePlan({
        ...plan,
        units: [{ templateId: "orc-1st-level-warrior", variantCr: 2, name: "Sem Capitão" }],
      }),
    ).toBe(false);
  });

  test("vision rules: human without light, human+torch, elf low-light x2, dwarf darkvision 18m, opaque walls vs low obstacles, and real spells", () => {
    const baseHero = buildPilotRoster(4)[0]!;
    const humanNoLight = { ...baseHero, id: "h-human", name: "Aldric", raceId: "human", bag: ["torch"] };
    const elfHero = { ...baseHero, id: "h-elf", name: "Lirael", raceId: "elf", bag: ["torch"] };
    const dwarfHero = { ...baseHero, id: "h-dwarf", name: "Durin", raceId: "dwarf", bag: [] };

    // 1. Humano no breu da câmara central (longe da tocha estática) sem fonte: vê apenas a própria célula
    const gHuman = buildCampaignChapterCombat({
      chapter,
      party: [humanNoLight],
      encounter: BRIDGE_GALLERY_ENCOUNTER,
      settings: DEFAULT_CAMPAIGN_SETTINGS,
    }).combat;
    gHuman.combatants.find((c) => c.id === "h-human")!.position = { x: 10, y: 6 };
    const darkVision = createCampaignEncounterVision(BRIDGE_GALLERY_ENCOUNTER, gHuman)!;
    // Apaga as duas fontes fixas para testar breu absoluto em isolamento
    darkVision.lightSources.forEach((s) => (s.active = false));
    darkVision.exploredByKey = {};
    const humanDarkProj = projectCampaignCombatForViewer({ combat: gHuman, vision: darkVision }).vision!;
    const humanDarkVisible = humanDarkProj.cells.filter((c) => c >= CELL_VISION_CODE["visible-darkvision"]).length;
    expect(humanDarkVisible).toBe(1);
    expect(humanDarkProj.cells[6 * 20 + 10]).toBe(CELL_VISION_CODE["visible-dim"]);

    // 2. Elfo no breu absoluto também não vê além da própria célula, mas com tocha duplica alcance (x2)
    const gElf = buildCampaignChapterCombat({
      chapter,
      party: [elfHero],
      encounter: BRIDGE_GALLERY_ENCOUNTER,
      settings: DEFAULT_CAMPAIGN_SETTINGS,
    }).combat;
    gElf.combatants.find((c) => c.id === "h-elf")!.position = { x: 10, y: 6 };
    const elfDarkProj = projectCampaignCombatForViewer({ combat: gElf, vision: darkVision }).vision!;
    expect(elfDarkProj.cells.filter((c) => c >= CELL_VISION_CODE["visible-darkvision"]).length).toBe(1);

    // Compara alcance com tocha acesa: Elfo vê mais células que Humano no mesmo ponto
    const withHumanTorch = {
      ...structuredClone(darkVision),
      lightSources: [
        {
          id: "hero-light:h-human:torch",
          label: "Tocha",
          kind: "torch" as const,
          anchor: { kind: "actor" as const, actorId: "h-human" },
          brightFeet: 20,
          dimFeet: 40,
          active: true,
        },
      ],
    };
    const withElfTorch = {
      ...structuredClone(darkVision),
      lightSources: [
        {
          id: "hero-light:h-elf:torch",
          label: "Tocha",
          kind: "torch" as const,
          anchor: { kind: "actor" as const, actorId: "h-elf" },
          brightFeet: 20,
          dimFeet: 40,
          active: true,
        },
      ],
    };
    const humanLitProj = projectCampaignCombatForViewer({ combat: gHuman, vision: withHumanTorch }).vision!;
    const elfLitProj = projectCampaignCombatForViewer({ combat: gElf, vision: withElfTorch }).vision!;
    const humanLitCount = humanLitProj.cells.filter((c) => c >= CELL_VISION_CODE["visible-darkvision"]).length;
    const elfLitCount = elfLitProj.cells.filter((c) => c >= CELL_VISION_CODE["visible-darkvision"]).length;
    expect(humanLitCount).toBeGreaterThan(15);
    expect(elfLitCount).toBeGreaterThan(humanLitCount);

    // Parede opaca (x=8) bloqueia luz e visão para o corredor oeste (7,6), mas obstáculo baixo (12,6) NÃO bloqueia (13,6)!
    expect(humanLitProj.cells[6 * 20 + 7]).toBe(CELL_VISION_CODE.unexplored);
    expect(humanLitProj.cells[6 * 20 + 13]).toBeGreaterThanOrEqual(CELL_VISION_CODE["visible-dim"]);

    // 3. Anão no breu absoluto: visão no escuro 18 m monocromática (code 2), ainda bloqueada por parede opaca em x=8
    const gDwarf = buildCampaignChapterCombat({
      chapter,
      party: [dwarfHero],
      encounter: BRIDGE_GALLERY_ENCOUNTER,
      settings: DEFAULT_CAMPAIGN_SETTINGS,
    }).combat;
    gDwarf.combatants.find((c) => c.id === "h-dwarf")!.position = { x: 10, y: 6 };
    const dwarfProj = projectCampaignCombatForViewer({ combat: gDwarf, vision: darkVision }).vision!;
    expect(dwarfProj.cells[6 * 20 + 13]).toBe(CELL_VISION_CODE["visible-darkvision"]);
    expect(dwarfProj.cells[6 * 20 + 7]).toBe(CELL_VISION_CODE.unexplored);

    // 4. Magia real 'light' lançada por Helena (clériga) ilumina o entorno imediatamente
    const cleric = buildPilotRoster(4).find((h) => h.classId === "cleric")!;
    expect(cleric.spells).toContain("light");
    const gSpell = buildCampaignChapterCombat({
      chapter,
      party: [cleric],
      encounter: BRIDGE_GALLERY_ENCOUNTER,
      settings: DEFAULT_CAMPAIGN_SETTINGS,
    }).combat;
    const clericUnit = gSpell.combatants.find((c) => c.id === cleric.id)!;
    clericUnit.position = { x: 10, y: 6 };
    // Garante que é a vez da clériga
    gSpell.turnIndex = gSpell.initiative.findIndex((i) => i.id === cleric.id);
    const afterCast = applyAction(gSpell, {
      type: "cast",
      actorId: cleric.id,
      spellId: "light",
      targetId: cleric.id,
    });
    const spellProj = projectCampaignCombatForViewer({ combat: afterCast, vision: darkVision }).vision!;
    expect(spellProj.visibleLightSources.some((l) => l.kind === "spell-light")).toBe(true);
    expect(spellProj.cells[6 * 20 + 11]).toBe(CELL_VISION_CODE["visible-bright"]);
  });

  test("anti-leak projection, explored memory, fog bump-reveal, and non-omniscient enemy AI", () => {
    const party = buildPilotRoster(4).slice(0, 4);
    const { combat } = buildCampaignChapterCombat({
      chapter,
      party,
      encounter: BRIDGE_GALLERY_ENCOUNTER,
      settings: DEFAULT_CAMPAIGN_SETTINGS,
    });
    let vision = createCampaignEncounterVision(BRIDGE_GALLERY_ENCOUNTER, combat)!;

    // Rodada 1: TODOS os orcs atrás das curvas em L estão ocultos em combatants, initiative, log, lastMove e actionLog
    const projR1 = projectCampaignCombatForViewer({ combat, vision, stripSecrets: true });
    const realMonsters = combat.combatants.filter((c) => c.team === "monsters");
    expect(projR1.hiddenEnemyIds.length).toBe(realMonsters.length);
    expect(projR1.combat.combatants.filter((c) => c.team === "monsters")).toHaveLength(0);
    expect(projR1.combat.initiative.every((i) => !projR1.hiddenEnemyIds.includes(i.id))).toBe(true);
    expect(projR1.combat.actionLog).toEqual([]);
    expect(projR1.combat.seed).toBe(0);

    // IA inimiga NÃO tem onisciência: orc atrás do paredão x=8 não enxerga nenhum herói e encerra o turno no lugar
    const hiddenOrc = realMonsters[0]!;
    const startPos = { ...hiddenOrc.position };
    combat.turnIndex = combat.initiative.findIndex((i) => i.id === hiddenOrc.id);
    expect(resolveAiVisibleEnemyIds(combat, hiddenOrc, vision)!.size).toBe(0);
    const chosen = chooseMonsterAction(combat, { vision });
    expect(chosen).toEqual({ type: "end-turn", actorId: hiddenOrc.id });
    const afterOrcTurn = stepMonsterAction(combat, { aooMode: "prompt", vision });
    expect(afterOrcTurn.combatants.find((c) => c.id === hiddenOrc.id)!.position).toEqual(startPos);

    // Herói avança e depois recua: células visitadas permanecem em memória explorada (code 1), nunca mostram inimigo fora da visão
    const hero = combat.combatants.find((c) => c.team === "party")!;
    const origHeroPos = { ...hero.position };
    hero.position = { x: 7, y: 3 };
    vision = syncCampaignCombatVision(vision, combat)!;
    const seenAtTurn = projectCampaignCombatForViewer({ combat, vision }).vision!;
    expect(seenAtTurn.cells[3 * 20 + 7]).toBeGreaterThanOrEqual(CELL_VISION_CODE["visible-darkvision"]);

    hero.position = origHeroPos;
    const afterRetreat = projectCampaignCombatForViewer({ combat, vision });
    expect(afterRetreat.vision!.cells[3 * 20 + 7]).toBe(CELL_VISION_CODE.explored);

    // Fog bump-reveal: andar para cima de inimigo oculto para na célula anterior e registra esbarrão
    const bumpCombat = structuredClone(combat);
    const bHero = bumpCombat.combatants.find((c) => c.team === "party")!;
    const bEnemy = bumpCombat.combatants.find((c) => c.team === "monsters")!;
    bHero.position = { x: 9, y: 6 };
    bEnemy.position = { x: 11, y: 6 };
    bumpCombat.turnIndex = bumpCombat.initiative.findIndex((i) => i.id === bHero.id);
    const bumpResult = resolveCampaignActionWithFogBump({
      combat: bumpCombat,
      action: {
        type: "move",
        actorId: bHero.id,
        path: [
          { x: 9, y: 6 },
          { x: 10, y: 6 },
          { x: 11, y: 6 },
        ],
        destination: { x: 11, y: 6 },
      },
      vision,
    });
    expect(bumpResult.bumped).toBe(true);
    expect(bumpResult.combat.combatants.find((c) => c.id === bHero.id)!.position).toEqual({ x: 10, y: 6 });
    expect(bumpResult.combat.log.some((e) => e.message.includes("esbarra subitamente"))).toBe(true);

    // Em linha de visão (dentro dos 18 m de visão no escuro do orc), a IA inimiga volta a enxergar e agir normalmente
    const visibleIds = resolveAiVisibleEnemyIds(bumpResult.combat, bEnemy, vision)!;
    expect(visibleIds.has(bHero.id)).toBe(true);
    bumpResult.combat.turnIndex = bumpResult.combat.initiative.findIndex((i) => i.id === bEnemy.id);
    const aiAttack = chooseMonsterAction(bumpResult.combat, { vision });
    expect(aiAttack.type).not.toBe("end-turn");

    // Rejeita toggle falso de tocha para herói que não possui o item
    let saveWithCombat = completedCh1to4Save(true);
    saveWithCombat = chooseJourneyOption(advanceJourneyScene(enterBridgeArrival(saveWithCombat)), "route-blockade");
    saveWithCombat = startChapterCombat(saveWithCombat);
    expect(() =>
      toggleActiveCombatHeroLight(saveWithCombat, saveWithCombat.party[0]!.id, "torch", true),
    ).toThrow(/não possui/i);
  });

  test("Capitão Orc AI moves and attacks with Machado de Batalha once heroes enter sight", () => {
    const party = buildPilotRoster(4).slice(0, 4);
    let { combat } = buildCampaignChapterCombat({
      chapter,
      party,
      encounter: BRIDGE_CAPTAIN_ENCOUNTER,
      settings: DEFAULT_CAMPAIGN_SETTINGS,
    });
    // Posiciona heróis já entrando na sala do arquivo para testar o ataque real do Capitão
    combat.combatants
      .filter((c) => c.team === "party")
      .forEach((h, i) => {
        h.position = { x: 11, y: i % 2 === 0 ? 5 : 6 };
      });
    const vision = createCampaignEncounterVision(BRIDGE_CAPTAIN_ENCOUNTER, combat)!;
    const captain = combat.combatants.find((c) => c.miniId === "capitao-orc")!;
    for (
      let i = 0;
      i < 80 &&
      combat.status === "active" &&
      !combat.log.some((e) => e.actorId === captain.id && e.message.includes("Machado de Batalha"));
      i++
    ) {
      if (combat.pendingAoo) {
        combat = applyAction(combat, { type: "decline-aoo", actorId: combat.pendingAoo.reactorId }, { aooMode: "prompt" });
        continue;
      }
      const actor = currentActor(combat);
      if (actor.team === "monsters" && canAct(actor)) {
        combat = stepMonsterAction(combat, { aooMode: "prompt", vision });
        continue;
      }
      const end = getLegalActions(combat, actor.id).find((a) => a.type === "end-turn")!;
      combat = applyAction(combat, end, { aooMode: "prompt" });
    }
    expect(combat.log.some((e) => e.actorId === captain.id && e.message.includes("Machado de Batalha"))).toBe(true);
  });

  test("chapters 1–4 keep Cloud of War disabled by default", () => {
    let s = createInitialCampaignSave();
    s = startChapterCombat(s, FIRST_CHAPTER_ID);
    expect(s.activeCombatVision).toBeUndefined();
    const ch4 = completedCh1to4Save(true);
    const ch4Fight = startChapterCombat(
      advanceJourneyScene(openChapterIntro({ ...ch4, completedChapterIds: [FIRST_CHAPTER_ID, CH2, CH3], journeys: { [CH2]: ch4.journeys![CH2]!, [CH3]: ch4.journeys![CH3]! } }, CH4)),
    );
    expect(ch4Fight.activeCombatVision).toBeNull();
  });
});
