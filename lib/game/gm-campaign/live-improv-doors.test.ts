import { describe, expect, it } from "vitest";
import { generateCharacter } from "@/lib/game/generate-character";
import { CELL_VISION_CODE } from "@/lib/rules/vision";
import {
  buildPublishedRevision,
  buildSessionSceneState,
  initialHeroVitals,
  spawnImprovisedNpcsInScene,
  spawnImprovisedUnitsInCombat,
  startEncounterFromRevision,
  syncSceneVisionMemory,
  toggleDoorOnMapAndVisual,
} from "./engine";
import {
  compileMapDraftToArenaMap,
  createBlankMapDraft,
  projectMapVisualForViewer,
  resolvedMapFromRevision,
  type GmMapRevisionData,
} from "./map-draft";
import { projectSceneForViewer, projectSessionSnapshot } from "./projection";
import { DEFAULT_GM_CAMPAIGN_SETTINGS, type GmHeroMemberView } from "./types";

function makeHero(id: string, name: string): GmHeroMemberView {
  const build = generateCharacter({ classId: "fighter", level: 3, seed: 42 });
  build.id = id;
  build.name = name;
  return {
    heroId: id,
    userId: `user-${id}`,
    alias: name,
    build,
    vitals: initialHeroVitals(build, "2026-12-23T20:00:00.000Z"),
  };
}

describe("Ondas D2 & E · Mapa customizado ao vivo, portas com Cloud of War, improviso e anti-vazamento", () => {
  it("abre porta secreta/fechada atualizando walls, visionWalls e liberando visão no Cloud of War", () => {
    const draft = createBlankMapDraft({
      title: "Corredor da Cripta",
      width: 10,
      height: 6,
      ambientLight: "bright",
    });
    // Parede vertical em x=4 dividindo a sala esquerda da direita, com porta fechada em (4,2) e secreta em (4,4)
    draft.walls = ["4,0", "4,1", "4,3", "4,5"];
    draft.doors = [
      { id: "d1", cell: "4,2", orientation: "v", state: "closed", label: "Porta de Ferro", visibility: "public" },
      { id: "d2", cell: "4,4", orientation: "v", state: "secret", label: "PASSAGEM_SECRETA_GM", visibility: "gm-secret" },
    ];
    draft.spawns = [{ id: "sp1", kind: "party", cell: "2,2" }];

    const compiled = compileMapDraftToArenaMap(draft);
    expect(compiled.errors).toEqual([]);

    const revData: GmMapRevisionData = {
      schemaVersion: 1,
      mapId: "map-1",
      revisionNumber: 1,
      publishedAt: "2026-12-23T20:00:00.000Z",
      draft,
      compiledMap: compiled.map,
      publicVisual: projectMapVisualForViewer(draft, "player"),
      partySpawns: compiled.partySpawns,
      enemySpawns: compiled.enemySpawns,
    };
    const resolved = resolvedMapFromRevision("map-1", "rev-1", revData);
    const hero = makeHero("h1", "Theron");

    let scene = buildSessionSceneState(
      { kind: "custom", mapId: "map-1", revisionId: "rev-1" },
      [hero],
      101,
      {
        customResolver: () => resolved,
        settings: { ...DEFAULT_GM_CAMPAIGN_SETTINGS, fogOfWarDefaultMode: "party" },
      },
    );

    // Antes de abrir: (4,2) bloqueia parede e visão; jogador NÃO enxerga (6,2) nem a porta secreta!
    expect(scene.sceneState.map.walls).toContain("4,2");
    expect(scene.sceneState.map.visionWalls).toContain("4,2");
    const playerBefore = projectSceneForViewer(scene, "player", ["h1"], Date.now());
    expect(JSON.stringify(playerBefore.customVisual)).not.toContain("PASSAGEM_SECRETA_GM");
    expect(playerBefore.customVisual?.walls).toContain("4,4"); // porta secreta disfarçada de parede!
    // Célula (6,2) atrás da porta fechada deve estar oculta (unexplored)
    expect(playerBefore.vision?.cells[2 * 10 + 6]).toBe(CELL_VISION_CODE.unexplored);

    // Mestre abre a porta em (4,2) ao vivo!
    const toggled = toggleDoorOnMapAndVisual({
      map: scene.sceneState.map,
      customVisual: scene.customVisual,
      cell: "4,2",
      targetState: "open",
    });
    scene.sceneState.map = toggled.map;
    scene.customVisual = toggled.customVisual;
    scene = syncSceneVisionMemory(scene);

    expect(scene.sceneState.map.walls).not.toContain("4,2");
    expect(scene.sceneState.map.visionWalls).not.toContain("4,2");

    // Agora o jogador enxerga (6,2) em luz plena através da porta aberta!
    const playerAfter = projectSceneForViewer(scene, "player", ["h1"], Date.now());
    expect(playerAfter.vision?.cells[2 * 10 + 6]).toBe(CELL_VISION_CODE["visible-bright"]);
  });

  it("insere NPCs/monstros de improviso na cena e no combate (ocultos não vazam ao jogador)", () => {
    const hero = makeHero("h1", "Lyra");
    const scene = buildSessionSceneState(
      { kind: "blank", mode: "grid", width: 12, height: 10 },
      [hero],
      7,
    );
    scene.gmSceneNotes = "SEGREDO_CENA_GM";
    scene.sceneTraps = [
      {
        id: "t1",
        name: "ARMADILHA_SECRETA",
        cell: "5,5",
        trigger: "Pisar",
        detectionDc: 16,
        saveOrSkill: "Reflexos CD 14",
        damageOrEffect: "2d6",
        hidden: true,
        triggered: false,
      },
    ];

    const spawnedScene = spawnImprovisedNpcsInScene({
      scene,
      label: "Lobo Oculto",
      source: { kind: "srd", templateId: "wolf" },
      team: "monsters",
      position: { x: 8, y: 4 },
      hidden: true,
      quantity: 2,
      notes: "EMBOSCADA_SECRETA",
      creatures: {},
    });
    expect(spawnedScene.scene.sceneNpcs).toHaveLength(2);

    // Jogador não vê NPCs ocultos, armadilhas ocultas nem gmSceneNotes
    const playerView = projectSceneForViewer(spawnedScene.scene, "player", ["h1"], Date.now());
    const raw = JSON.stringify(playerView);
    expect(raw).not.toContain("SEGREDO_CENA_GM");
    expect(raw).not.toContain("ARMADILHA_SECRETA");
    expect(raw).not.toContain("EMBOSCADA_SECRETA");
    expect(playerView.sceneNpcs).toHaveLength(0);

    // Improviso dentro de combate ativo (visível entra com iniciativa; oculto vai para hiddenUnits)
    const rev = buildPublishedRevision({
      encounterId: "enc-1",
      revisionNumber: 1,
      publishedAt: "2026-12-23T20:00:00.000Z",
      creatures: {},
      draft: {
        schemaVersion: 1,
        title: "Teste Improviso",
        objective: "",
        publicDescription: "",
        mapPresetId: "blank:grid",
        mapRef: { kind: "blank", mode: "grid", width: 12, height: 10 },
        aiDifficulty: "heroic",
        units: [
          {
            unitId: "u1",
            label: "Goblin 1",
            source: { kind: "srd", templateId: "goblin" },
            team: "monsters",
            position: { x: 9, y: 5 },
            control: "auto",
          },
        ],
      },
    });
    const run = startEncounterFromRevision({
      revisionId: "rev-1",
      revision: rev,
      heroes: [hero],
      seed: 99,
    });
    const beforeCount = run.combat.combatants.length;

    const withVisible = spawnImprovisedUnitsInCombat({
      run,
      label: "Lobo Reforço",
      source: { kind: "srd", templateId: "wolf" },
      team: "monsters",
      position: { x: 8, y: 2 },
      control: "manual",
      hidden: false,
      quantity: 2,
      creatures: {},
    });
    expect(withVisible.run.combat.combatants.length).toBe(beforeCount + 2);
    expect(withVisible.run.combat.initiative.length).toBe(beforeCount + 2);

    const withHidden = spawnImprovisedUnitsInCombat({
      run: withVisible.run,
      label: "Assassino Oculto",
      source: { kind: "srd", templateId: "goblin" },
      team: "monsters",
      position: { x: 10, y: 8 },
      control: "manual",
      hidden: true,
      quantity: 1,
      creatures: {},
    });
    expect(withHidden.run.combat.combatants.length).toBe(beforeCount + 2);
    expect(withHidden.run.hiddenUnits).toHaveLength(1);

    // Critério 6 (Onda F): snapshot de jogador nunca vaza segredos, notas, reforços ocultos nem catálogos GM
    const playerSnap = projectSessionSnapshot({
      campaignId: "camp-a",
      campaignTitle: "As Cinzas do Primeiro Deus (fixture)",
      privateNotes: "SEGREDO_CAMPANHA_GM",
      sessionId: "sess-1",
      phase: "combat",
      revision: 5,
      viewerRole: "player",
      viewerUserId: hero.userId,
      settings: DEFAULT_GM_CAMPAIGN_SETTINGS,
      members: [
        {
          userId: hero.userId,
          role: "player",
          alias: "Jogador",
          heroId: hero.heroId,
          heroName: hero.build.name,
          heroLevel: hero.build.level,
          vitals: hero.vitals,
          online: true,
        },
      ],
      scene: spawnedScene.scene,
      run: withHidden.run,
      publishedEncounters: [
        {
          encounterId: "enc-1",
          revisionId: "rev-1",
          revisionNumber: 1,
          title: "ENCONTRO_SECRETO_LISTA_GM",
          mapPresetId: "blank:grid",
          mapRef: { kind: "blank", mode: "grid", width: 12, height: 10 },
          unitCount: 2,
        },
      ],
      customMaps: [
        {
          id: "map-secret",
          title: "MAPA_SECRETO_GM",
          width: 16,
          height: 12,
          latestRevisionId: "rev-m1",
          latestRevisionNumber: 1,
        },
      ],
      campaignScenes: [
        {
          id: "sc-secret",
          title: "CENA_SECRETA_GM",
          kind: "combat",
          status: "ready",
          chapterId: null,
        },
      ],
      planSnapshot: {
        planId: "plan-1",
        title: "PLANO_SECRETO_GM",
        playerRecap: "Recap",
        proposedRewards: { xpEach: 500, goldGpEach: 100, items: ["ITEM_SECRETO"] },
        sceneIds: ["sc-secret"],
      },
      events: [
        {
          id: "ev-1",
          seq: 1,
          visibility: "gm-secret",
          kind: "system",
          summary: "EVENTO_SECRETO_GM",
          createdAt: "2026-12-23T20:00:00.000Z",
        },
        {
          id: "ev-2",
          seq: 2,
          visibility: "public",
          kind: "combat",
          summary: "Combate iniciado.",
          createdAt: "2026-12-23T20:00:01.000Z",
        },
      ],
      nowMs: Date.now(),
    });

    const serializedSnap = JSON.stringify(playerSnap);
    expect(serializedSnap).not.toContain("SEGREDO_CAMPANHA_GM");
    expect(serializedSnap).not.toContain("SEGREDO_CENA_GM");
    expect(serializedSnap).not.toContain("ARMADILHA_SECRETA");
    expect(serializedSnap).not.toContain("Assassino Oculto");
    expect(serializedSnap).not.toContain("ENCONTRO_SECRETO_LISTA_GM");
    expect(serializedSnap).not.toContain("MAPA_SECRETO_GM");
    expect(serializedSnap).not.toContain("CENA_SECRETA_GM");
    expect(serializedSnap).not.toContain("PLANO_SECRETO_GM");
    expect(serializedSnap).not.toContain("EVENTO_SECRETO_GM");
    expect(playerSnap.events).toHaveLength(1);
    expect(playerSnap.events[0]!.seq).toBe(1);
  });
});
