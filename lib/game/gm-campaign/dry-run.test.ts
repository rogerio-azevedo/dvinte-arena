import { describe, expect, it } from "vitest";
import { generateCharacter } from "@/lib/game/generate-character";
import {
  advanceDryRunAiUntilControlledTurn,
  createDryRunSession,
  executeDryRunAction,
  executeDryRunAiStep,
  getDryRunUnitControl,
  projectDryRunView,
  resetDryRunSession,
  setDryRunControlPreset,
  setDryRunUnitControl,
  setDryRunVisionConfig,
  toggleDryRunHeroLight,
} from "./dry-run";
import {
  buildPublishedRevision,
  initialHeroVitals,
  startEncounterFromRevision,
} from "./engine";
import {
  compileMapDraftToArenaMap,
  createBlankMapDraft,
  projectMapVisualForViewer,
  resolvedMapFromRevision,
  type GmMapDraft,
  type GmMapRevisionData,
} from "./map-draft";
import {
  DEFAULT_GM_CAMPAIGN_SETTINGS,
  type GmCampaignSettings,
  type GmEncounterDraft,
  type GmHeroMemberView,
} from "./types";
import { CELL_VISION_CODE } from "@/lib/rules/vision";

function buildAcceptanceCustomMapDraft(
  ambientLight: "bright" | "dim" | "darkness" = "dim",
): GmMapDraft {
  const draft = createBlankMapDraft({
    title: "Pátio da Caravana (18×12)",
    width: 18,
    height: 12,
    floorStyle: "stone",
    ambientLight,
  });
  draft.walls = ["8,0", "8,1", "8,2", "8,9", "8,10", "8,11"];
  draft.doors = [
    {
      id: "door-public",
      cell: "8,5",
      orientation: "v",
      state: "closed",
      label: "Portão de Madeira",
      visibility: "public",
    },
    {
      id: "door-secret",
      cell: "8,3",
      orientation: "v",
      state: "secret",
      label: "PASSAGEM_SECRETA_GM",
      visibility: "gm-secret",
    },
  ];
  draft.props = [
    {
      id: "prop-wagon",
      kind: "wheelbarrow",
      label: "Carroça",
      cell: "5,5",
      scale: 1,
      rotationDeg: 90,
      blocksMovement: true,
      blocksVision: false,
      visibility: "public",
    },
    {
      id: "prop-crate-1",
      kind: "crate",
      label: "Caixote",
      cell: "5,6",
      scale: 1,
      rotationDeg: 0,
      blocksMovement: true,
      blocksVision: false,
      visibility: "public",
    },
    {
      id: "prop-crates-stack",
      kind: "crates-stack",
      label: "Pilha de caixotes",
      cell: "6,6",
      scale: 1,
      rotationDeg: 0,
      blocksMovement: true,
      blocksVision: true,
      visibility: "public",
    },
    {
      id: "prop-pillar",
      kind: "pillar",
      label: "Pilar de pedra",
      cell: "10,4",
      scale: 1,
      rotationDeg: 0,
      blocksMovement: true,
      blocksVision: true,
      visibility: "public",
    },
    {
      id: "prop-parapet",
      kind: "fence-stone",
      label: "Parapeito de pedra",
      cell: "10,7",
      scale: 1,
      rotationDeg: 0,
      blocksMovement: true,
      blocksVision: false,
      visibility: "public",
    },
    {
      id: "prop-candles",
      kind: "candles",
      label: "Velas (decor)",
      cell: "4,4",
      scale: 1,
      rotationDeg: 0,
      blocksMovement: false,
      blocksVision: false,
      visibility: "public",
    },
    {
      id: "prop-secret-chest",
      kind: "chest",
      label: "BAU_SECRETO_GM",
      cell: "13,2",
      scale: 1,
      rotationDeg: 0,
      blocksMovement: true,
      blocksVision: false,
      visibility: "gm-secret",
      notes: "Chave secreta do capitão",
    },
  ];
  draft.elevations = [
    { cell: "11,6", elevationFeet: 5, kind: "ledge" },
    { cell: "11,5", elevationFeet: 0, kind: "ramp", rampDirection: "s" },
  ];
  draft.spawns = [
    { id: "sp-h1", kind: "party", cell: "2,4", label: "Herói 1" },
    { id: "sp-h2", kind: "party", cell: "2,6", label: "Herói 2" },
    { id: "sp-h3", kind: "party", cell: "3,4", label: "Herói 3" },
    { id: "sp-h4", kind: "party", cell: "3,6", label: "Herói 4" },
    { id: "sp-e1", kind: "enemy", cell: "14,4", label: "Guarda 1" },
    { id: "sp-e2", kind: "enemy", cell: "14,7", label: "Guarda 2" },
  ];
  return draft;
}

function buildDiverseSyntheticParty(userId = "gm-1"): GmHeroMemberView[] {
  const specs: Array<{ id: string; name: string; classId: string; raceId: string; bag?: string[] }> = [
    { id: "sim-human", name: "Aldric (Humano)", classId: "fighter", raceId: "human", bag: ["torch"] },
    { id: "sim-dwarf", name: "Bram (Anão)", classId: "cleric", raceId: "dwarf", bag: [] },
    { id: "sim-elf", name: "Lyra (Elfa)", classId: "rogue", raceId: "elf", bag: [] },
    { id: "sim-orc", name: "Krag (Meio-orc)", classId: "wizard", raceId: "half-orc", bag: [] },
  ];
  return specs.map((spec, idx) => {
    const base = generateCharacter({ classId: spec.classId, level: 3, seed: 700 + idx });
    const build = {
      ...base,
      id: spec.id,
      name: spec.name,
      raceId: spec.raceId,
      ownerId: userId,
      bag: spec.bag ?? [],
    };
    return {
      heroId: spec.id,
      userId,
      alias: "Simulação",
      build,
      vitals: initialHeroVitals(build, "2026-12-23T00:00:00.000Z"),
    };
  });
}

function buildCustomDryRunFixture(options?: {
  ambientLight?: "bright" | "dim" | "darkness";
  fogDefault?: "off" | "party" | "individual";
  enforceConcealment?: boolean;
}) {
  const mapId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const revId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const mapDraft = buildAcceptanceCustomMapDraft(options?.ambientLight ?? "dim");
  const compiled = compileMapDraftToArenaMap(mapDraft);
  expect(compiled.errors).toEqual([]);

  const mapRev: GmMapRevisionData = {
    schemaVersion: 1,
    mapId,
    revisionNumber: 2,
    publishedAt: "2026-12-23T12:00:00.000Z",
    draft: mapDraft,
    compiledMap: compiled.map,
    publicVisual: projectMapVisualForViewer(mapDraft, "player"),
    partySpawns: compiled.partySpawns,
    enemySpawns: compiled.enemySpawns,
  };
  const resolvedCustom = resolvedMapFromRevision(mapId, revId, mapRev);

  const encDraft: GmEncounterDraft = {
    schemaVersion: 1,
    title: "Posto dos 4 Guardas",
    objective: "Superar a barreira da caravana",
    publicDescription: "Uma carroça tombada e caixotes bloqueiam o pátio em penumbra.",
    privateNotes: "SEGREDO_MESTRE_NAO_VAZAR",
    mapRef: { kind: "custom", mapId, revisionId: revId },
    mapPresetId: `custom:${mapId}:${revId}`,
    aiDifficulty: "heroic",
    units: [
      {
        unitId: "orc-near",
        label: "Guarda 1 (Próximo)",
        source: { kind: "srd", templateId: "orc" },
        team: "monsters",
        position: { x: 6, y: 4 },
        control: "auto",
      },
      {
        unitId: "orc-far-1",
        label: "Guarda 2 (Distante)",
        source: { kind: "srd", templateId: "orc" },
        team: "monsters",
        position: { x: 14, y: 4 },
        control: "auto",
      },
      {
        unitId: "orc-far-2",
        label: "Guarda 3 (Distante)",
        source: { kind: "srd", templateId: "orc" },
        team: "monsters",
        position: { x: 14, y: 7 },
        control: "auto",
      },
      {
        unitId: "orc-hidden",
        label: "Guarda 4 (Reforço Oculto)",
        source: { kind: "srd", templateId: "orc" },
        team: "monsters",
        position: { x: 15, y: 5 },
        control: "auto",
        hidden: true,
      },
    ],
  };

  const revision = buildPublishedRevision({
    encounterId: "enc-custom-1",
    revisionNumber: 1,
    draft: encDraft,
    creatures: {},
    publishedAt: "2026-12-23T12:00:00.000Z",
    customResolver: (id) => (id === mapId ? resolvedCustom : null),
  });

  const settings: GmCampaignSettings = {
    ...DEFAULT_GM_CAMPAIGN_SETTINGS,
    fogOfWarDefaultMode: options?.fogDefault ?? "individual",
    enforceIlluminationConcealment: options?.enforceConcealment ?? true,
  };
  const heroes = buildDiverseSyntheticParty();
  const run = startEncounterFromRevision({
    revisionId: "dry-run-enc-custom-1",
    revision,
    heroes,
    seed: 12345,
    settings,
  });

  return {
    settings,
    heroes,
    run,
    session: createDryRunSession({
      simulatedParty: true,
      settings,
      partyBuilds: heroes.map((h) => h.build),
      run,
    }),
  };
}

describe("Ensaio fiel à Mesa 3D — Fatia 1 (mapa próprio, fog, projeção) e Fatia 2 (ensaio jogável)", () => {
  it("preserva customVisual completo, ambientLight do mapa próprio, spawns da campanha e settings de fog", () => {
    const { run, session } = buildCustomDryRunFixture({
      ambientLight: "dim",
      fogDefault: "individual",
      enforceConcealment: true,
    });

    expect(run.combat.map.width).toBe(18);
    expect(run.combat.map.height).toBe(12);
    expect(run.customVisual?.props).toHaveLength(7);
    expect(run.customVisual?.doors).toHaveLength(2);
    expect(run.vision?.enabled).toBe(true);
    expect(run.vision?.mode).toBe("individual");
    expect(run.vision?.ambientLight).toBe("dim");
    expect(run.vision?.enforceConcealment).toBe(true);
    // Sem luzes locais inventadas a partir do prop decorativo candles!
    expect(run.vision?.lightSources).toEqual([]);

    // Heróis posicionados nos partySpawns do mapa próprio
    const human = run.combat.combatants.find((c) => c.id === "sim-human")!;
    expect(human.position).toEqual({ x: 2, y: 4 });

    const gmView = projectDryRunView(session);
    expect(gmView.hasDecorativeLightProps).toBe(true);
    expect(gmView.customVisual?.props).toHaveLength(7);
    expect(gmView.customVisual?.spawns.length).toBeGreaterThan(0);
    expect(gmView.vision?.gmTranslucentOverlay).toBe(true);
    // Visão Mestre vê todos os 3 guardas visíveis (além de hiddenUnits)
    expect(gmView.combat.combatants.filter((c) => c.team === "monsters")).toHaveLength(3);
  });

  it("projeção Como jogador oculta segredos, inimigos fora de visão, diferencia escuridão/darkvision/penumbra/clareza e fog compartilhada vs individual", () => {
    const { session } = buildCustomDryRunFixture({
      ambientLight: "darkness",
      fogDefault: "individual",
    });

    // 1) Humano em escuridão total (sem tocha acesa): não vê guardas distantes nem segredos
    const humanPlayerState = {
      ...session,
      viewRole: "player" as const,
      viewAsHeroId: "sim-human",
    };
    const humanView = projectDryRunView(humanPlayerState);
    expect(humanView.customVisual?.spawns).toEqual([]);
    expect(JSON.stringify(humanView.customVisual)).not.toContain("PASSAGEM_SECRETA_GM");
    expect(JSON.stringify(humanView.customVisual)).not.toContain("BAU_SECRETO_GM");
    expect(humanView.customVisual?.walls).toContain("8,3"); // porta secreta disfarçada de parede
    expect(humanView.combat.combatants.filter((c) => c.team === "monsters")).toHaveLength(0);
    // Célula (6,4) onde está Guarda 1 está inexplorada (0) para o humano no breu
    expect(humanView.vision?.cells[4 * 18 + 6]).toBe(CELL_VISION_CODE.unexplored);

    // 2) Anão (Darkvision 60 pés = 12 quadrados) na mesma escuridão total: enxerga Guarda 1 (distância ~20 pés) em modo monocromático (código 2), mas não vê Guarda 2 atrás da parede/porta fechada em (14,4)
    const dwarfView = projectDryRunView({
      ...humanPlayerState,
      viewAsHeroId: "sim-dwarf",
    });
    expect(dwarfView.vision?.cells[4 * 18 + 6]).toBe(CELL_VISION_CODE["visible-darkvision"]);
    const dwarfSeenEnemies = dwarfView.combat.combatants.filter((c) => c.team === "monsters");
    expect(dwarfSeenEnemies.map((e) => e.id)).toContain("orc-near");
    expect(dwarfSeenEnemies.map((e) => e.id)).not.toContain("orc-far-1");
    expect(dwarfSeenEnemies.map((e) => e.id)).not.toContain("orc-hidden");

    // 3) Fog compartilhada (party): Humano agora compartilha visão do Anão e passa a enxergar Guarda 1!
    const sharedState = setDryRunVisionConfig(humanPlayerState, {
      enabled: true,
      mode: "party",
    });
    const sharedView = projectDryRunView(sharedState);
    expect(sharedView.combat.combatants.map((c) => c.id)).toContain("orc-near");

    // 4) Iluminação clara (bright) sem alterar o banco da campanha: humano vê Guarda 1 em luz clara (código 4)
    const brightIndividual = setDryRunVisionConfig(humanPlayerState, {
      enabled: true,
      mode: "individual",
      ambientLight: "bright",
    });
    const brightView = projectDryRunView(brightIndividual);
    expect(brightView.vision?.cells[4 * 18 + 6]).toBe(CELL_VISION_CODE["visible-bright"]);
    expect(brightView.combat.combatants.map((c) => c.id)).toContain("orc-near");
    // Configuração original da campanha permanece intacta (read-only!)
    expect(brightIndividual.campaignSettings.fogOfWarDefaultMode).toBe("individual");
  });

  it("permite acender tocha somente para herói que realmente carrega tocha na mochila e ativar fog local quando campanha está off", () => {
    const { session } = buildCustomDryRunFixture({
      ambientLight: "darkness",
      fogDefault: "off",
    });
    expect(session.run.vision?.enabled).toBe(false);
    expect(session.campaignSettings.fogOfWarDefaultMode).toBe("off");

    // Liga fog apenas no ensaio
    const withLocalFog = setDryRunVisionConfig(
      { ...session, viewRole: "player", viewAsHeroId: "sim-human" },
      { enabled: true, mode: "individual" },
    );
    expect(withLocalFog.localFogOverridden).toBe(true);
    expect(withLocalFog.campaignSettings.fogOfWarDefaultMode).toBe("off");
    expect(projectDryRunView(withLocalFog).combat.combatants.filter((c) => c.team === "monsters")).toHaveLength(0);

    // Elfa não tem tocha na mochila: não pode inventar luz
    const elfAttempt = toggleDryRunHeroLight(withLocalFog, "sim-elf", "torch", true);
    expect(elfAttempt.run.vision?.lightSources).toHaveLength(0);

    // Humano tem tocha na mochila: acende e ilumina Guarda 1 (20 pés = luz clara)
    const litHuman = toggleDryRunHeroLight(withLocalFog, "sim-human", "torch", true);
    expect(litHuman.run.vision?.lightSources).toHaveLength(1);
    const litView = projectDryRunView(litHuman);
    expect(litView.combat.combatants.map((c) => c.id)).toContain("orc-near");
  });

  it("Fatia 2 — bloqueia ataque contra inimigo invisível sob fog, atualiza memória ao caminhar e dispara bump-reveal ao esbarrar", () => {
    const { session } = buildCustomDryRunFixture({
      ambientLight: "darkness",
      fogDefault: "individual",
    });

    // Coloca sim-human na vez atual e um inimigo bem ao lado em (3,4), mas na escuridão total!
    const customRun = structuredClone(session.run);
    const humanIdx = customRun.combat.initiative.findIndex((i) => i.id === "sim-human");
    customRun.combat.turnIndex = humanIdx;
    const human = customRun.combat.combatants.find((c) => c.id === "sim-human")!;
    human.position = { x: 2, y: 4 };
    const elf = customRun.combat.combatants.find((c) => c.id === "sim-elf")!;
    elf.position = { x: 1, y: 1 };
    const nearOrc = customRun.combat.combatants.find((c) => c.id === "orc-near")!;
    nearOrc.position = { x: 4, y: 4 };

    const playState = {
      ...session,
      run: customRun,
      mode: "play" as const,
      viewRole: "player" as const,
      viewAsHeroId: "sim-human",
      controlledHeroId: "sim-human",
    };

    const viewBefore = projectDryRunView(playState);
    expect(viewBefore.isControlledTurn).toBe(true);
    // Inimigo no escuro NÃO aparece nas ações legais de ataque
    expect(viewBefore.legalActions.some((a) => a.targetId === "orc-near")).toBe(false);
    // Tentativa forçada de atacar inimigo invisível é rejeitada!
    expect(() =>
      executeDryRunAction(playState, {
        type: "attack",
        actorId: "sim-human",
        targetId: "orc-near",
      }),
    ).toThrow(/fora do campo de visão/i);

    // Caminhar passando pela casa (4,4) onde o orc invisível está dispara bump-reveal e atualiza memória
    const walkAction = viewBefore.legalActions.find(
      (a) => a.type === "move" && a.destination?.x === 4 && a.destination?.y === 4,
    );
    expect(walkAction).toBeDefined();
    const afterWalk = executeDryRunAction(playState, walkAction!);
    expect(afterWalk.notice).toMatch(/Esbarrou/i);
    const movedHuman = afterWalk.state.run.combat.combatants.find((c) => c.id === "sim-human")!;
    expect(movedHuman.position).toEqual({ x: 3, y: 4 });
    // Memória explorada foi atualizada após o movimento!
    expect(afterWalk.state.run.vision?.exploredByKey["sim-human"]).toBeTruthy();

    // Reset restaura estado inicial sem resíduos
    const reset = resetDryRunSession(afterWalk.state);
    expect(reset.run.combat.combatants.find((c) => c.id === "sim-human")?.position).toEqual({
      x: 2,
      y: 4,
    });
    expect(reset.localFogOverridden).toBe(false);
  });

  it("Fatia 2 — IA e modo Jogar convivem com turnos, presets legados (valdoria-caravan / camp-night) e quadro vazio", () => {
    const { session } = buildCustomDryRunFixture({
      ambientLight: "bright",
      fogDefault: "party",
    });

    // Simular IA avança turno e mantém memória de fog sincronizada
    const aiResult = executeDryRunAiStep(session, { singleAction: false });
    expect(aiResult.state.run.combat.log.length).toBeGreaterThanOrEqual(
      session.run.combat.log.length,
    );

    // Modo Jogar: avançar IA até chegar à vez do herói controlado (ou parar em AoO)
    const playSession = {
      ...session,
      mode: "play" as const,
      controlledHeroId: "sim-human",
      otherHeroesControl: "ai" as const,
    };
    const advanced = advanceDryRunAiUntilControlledTurn(playSession);
    const view = projectDryRunView(advanced.state);
    expect(view.isControlledTurn || view.canResolvePendingAoo || advanced.state.run.combat.status !== "active").toBe(
      true,
    );

    // Dry-run de preset legado (camp-night) preserva scenePreset e fogueira
    const campRev = buildPublishedRevision({
      encounterId: "enc-camp",
      revisionNumber: 1,
      draft: {
        schemaVersion: 1,
        title: "Emboscada Noturna",
        objective: "Sobreviver",
        publicDescription: "",
        mapRef: { kind: "preset", presetId: "camp-night" },
        mapPresetId: "camp-night",
        aiDifficulty: "heroic",
        units: [
          {
            unitId: "w-1",
            label: "Lobo",
            source: { kind: "srd", templateId: "wolf" },
            team: "monsters",
            position: { x: 12, y: 2 },
            control: "auto",
          },
        ],
      },
      creatures: {},
      publishedAt: "2026-12-23T12:00:00.000Z",
    });
    const campRun = startEncounterFromRevision({
      revisionId: "dry-run-camp",
      revision: campRev,
      heroes: buildDiverseSyntheticParty(),
      seed: 99,
      settings: { ...DEFAULT_GM_CAMPAIGN_SETTINGS, fogOfWarDefaultMode: "party" },
    });
    expect(campRun.scenePreset).toBe("camp-night");
    expect(campRun.vision?.enabled).toBe(true);
    expect(campRun.vision?.lightSources.some((l) => l.kind === "campfire")).toBe(true);

    // Dry-run de quadro tático vazio (blank:grid) segue funcionando
    const blankRev = buildPublishedRevision({
      encounterId: "enc-blank",
      revisionNumber: 1,
      draft: {
        schemaVersion: 1,
        title: "Quadro Vazio",
        objective: "",
        publicDescription: "",
        mapRef: { kind: "blank", mode: "grid", width: 12, height: 10 },
        mapPresetId: "blank:grid:12x10",
        aiDifficulty: "heroic",
        units: [
          {
            unitId: "g-1",
            label: "Goblin",
            source: { kind: "srd", templateId: "goblin" },
            team: "monsters",
            position: { x: 9, y: 5 },
            control: "auto",
          },
        ],
      },
      creatures: {},
      publishedAt: "2026-12-23T12:00:00.000Z",
    });
    const blankRun = startEncounterFromRevision({
      revisionId: "dry-run-blank",
      revision: blankRev,
      heroes: buildDiverseSyntheticParty(),
      seed: 100,
      settings: DEFAULT_GM_CAMPAIGN_SETTINGS,
    });
    expect(blankRun.combat.map.width).toBe(12);
    expect(blankRun.customVisual).toBeUndefined();
    expect(blankRun.scenePreset).toBeUndefined();
  });

  it("Fatia A — Ensaio isolado: SIMULAÇÃO permite escolher controle Manual/IA de todos os heróis e monstros sem mutar fixtures originais", () => {
    const { session, heroes } = buildCustomDryRunFixture({
      ambientLight: "bright",
      fogDefault: "off",
    });
    const heroesBeforeJson = JSON.stringify(heroes);

    expect(session.isSimulation).toBe(true);
    // Party builds na simulação nunca carregam ownerId real
    expect(session.partyBuilds.every((b) => b.ownerId === undefined)).toBe(true);

    // Preset "all_units": Mestre controla manualmente TODOS os heróis e TODOS os monstros
    const allManual = setDryRunControlPreset(session, "all_units");
    expect(allManual.mode).toBe("play");
    expect(getDryRunUnitControl(allManual, "sim-human")).toBe("manual");
    expect(getDryRunUnitControl(allManual, "orc-near")).toBe("manual");

    // Força turno do monstro orc-near e executa uma ação manual do monstro na visão Mestre
    const runMonsterTurn = structuredClone(allManual.run);
    const monsterIdx = runMonsterTurn.combat.initiative.findIndex((i) => i.id === "orc-near");
    runMonsterTurn.combat.turnIndex = monsterIdx;
    const monsterPlayState = { ...allManual, run: runMonsterTurn, viewRole: "gm" as const };
    const monsterView = projectDryRunView(monsterPlayState);
    expect(monsterView.isControlledTurn).toBe(true);
    expect(monsterView.activeActor?.id).toBe("orc-near");
    expect(monsterView.legalActions.length).toBeGreaterThan(0);

    const endTurnAct = monsterView.legalActions.find((a) => a.type === "end-turn");
    expect(endTurnAct).toBeDefined();
    const afterMonsterAct = executeDryRunAction(monsterPlayState, endTurnAct!);
    expect(afterMonsterAct.state.run.combat.turnIndex).not.toBe(monsterIdx);

    // Alternar unidade individual de volta para IA bloqueia ação manual sobre ela
    const backToAi = setDryRunUnitControl(monsterPlayState, "orc-near", "ai");
    expect(getDryRunUnitControl(backToAi, "orc-near")).toBe("ai");
    expect(() =>
      executeDryRunAction(backToAi, { type: "end-turn", actorId: "orc-near" }),
    ).toThrow(/Manual/i);

    // Fixtures de entrada permanecem 100% intactas (hash idêntico)
    expect(JSON.stringify(heroes)).toBe(heroesBeforeJson);
  });
});
