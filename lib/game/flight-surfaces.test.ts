import { describe, expect, it } from "vitest";
import { AERIAL_ARENA_MAP } from "@/lib/game/arena-aerial-map";
import { stepMonsterAction } from "@/lib/ai/tactics";
import {
  defaultAerialDemoParty,
  startTacticalScenarioCombat,
} from "@/lib/game/arena-session";
import { generateCharacter } from "@/lib/game/generate-character";
import { combatantFromBuild } from "@/lib/game/build-character";
import { createDryRunSession, executeDryRunAction } from "@/lib/game/gm-campaign/dry-run";
import {
  applyGmIntervention,
  initialHeroVitals,
  startEncounterFromRevision,
  validateEncounterDraft,
} from "@/lib/game/gm-campaign/engine";
import { compileMapDraftToArenaMap, mapDraftSchema } from "@/lib/game/gm-campaign/map-draft";
import { findGmMapPreset } from "@/lib/game/gm-campaign/presets";
import { projectEncounterRunForPlayer } from "@/lib/game/gm-campaign/projection";
import { encounterDraftSchema } from "@/lib/game/gm-campaign/schemas";
import type { GmEncounterRevisionData, GmHeroMemberView } from "@/lib/game/gm-campaign/types";
import {
  buildDelegatedPerceptionProjection,
  delegatedCombatActionSchema,
} from "@/lib/game/gm-copilot/delegation";
import {
  createInitialCampaignSave,
  parseCampaignSave,
  startChapterCombat,
} from "@/lib/campaign/storage";
import { validateCombatantFlightState } from "@/lib/rules/flight";
import { arenaPayload } from "@/lib/server/arena-payload";
import { onlineInput } from "@/lib/server/campaign/input";
import { applyAction, currentActor, getLegalActions, startCombat } from "@/lib/rules/combat/engine";
import { makeCombatant } from "@/lib/rules/combat/factory";
import { combatantElevationFeet, isCombatantAirborne } from "@/lib/rules/terrain";
import { createInitialSessionVisionState } from "@/lib/rules/vision";
import type { AnimalCompanionRecord } from "@/lib/rules/companions";
import type { CharacterBuild, CombatState } from "@/lib/rules/types";

function makeHeroMember(
  userId: string,
  heroId: string,
  name: string,
  classId: string,
  level = 6,
): GmHeroMemberView {
  const base = generateCharacter({ level, classId, raceId: "human", seed: 700 + level });
  const build: CharacterBuild = {
    ...base,
    id: heroId,
    name,
    ownerId: userId,
    spells:
      classId === "wizard"
        ? Array.from(new Set(["fly", "magic-missile", "feather-fall", ...base.spells]))
        : base.spells,
  };
  return {
    heroId,
    userId,
    alias: name,
    build,
    vitals: initialHeroVitals(build, "2026-12-25T00:00:00Z"),
  };
}

describe("Slice D — Multiplayer, PvP, Co-op, GM Mesa, Dry-Run, Story & MCP integration", () => {
  it("preserves airborne flight state in PvP payloads while masking enemy HP and validates Co-op 3D Zod inputs", () => {
    const p1Build = generateCharacter({ level: 6, classId: "wizard", seed: 101 });
    p1Build.id = "pc-1";
    p1Build.ownerId = "user-1";
    p1Build.spells = ["fly", "magic-missile"];
    const p2Build = generateCharacter({ level: 6, classId: "fighter", seed: 202 });
    p2Build.id = "pc-2";
    p2Build.ownerId = "user-2";

    const c1 = combatantFromBuild(p1Build, { x: 4, y: 5 });
    c1.ownerId = "user-1";
    c1.team = "party";
    c1.flySpeed = 60;
    c1.flyManeuverability = "good";
    c1.flight = {
      schemaVersion: 1,
      mode: "flying",
      elevationFeet: 30,
      headingDeg: 90,
      sourceKind: "spell",
      sourceId: "spell:fly",
      forwardMovedThisTurnFeet: 0,
      levelFeetSinceDescent: 0,
      straightFeetSinceTurn: 10,
    };
    const c2 = combatantFromBuild(p2Build, { x: 8, y: 5 });
    c2.ownerId = "user-2";
    c2.team = "monsters";

    const combat = startCombat({
      seed: 1001,
      party: [c1],
      monsters: [c2],
      map: structuredClone(AERIAL_ARENA_MAP),
      rulesVersion: "checks-v3",
    });

    // PvP projection para user-2 (vê pc-1 como inimigo): preserva altitude 30 pés, mascara PV real!
    const payload = arenaPayload(
      {
        id: "arena-pvp-1",
        mode: "pvp",
        progressionPolicy: "sandbox",
        stage: 1,
        seed: 1001,
        builds: [p1Build, p2Build],
        combat,
        title: "Duelo Aéreo",
        log: [],
        version: 1,
        settledStage: 0,
        reward: null,
        damageHistory: {},
        trades: [],
        updatedAt: new Date("2026-12-25T00:00:00Z"),
      },
      "user-2",
    );
    const seenEnemy = payload.combat.combatants.find((c) => c.id === "pc-1")!;
    expect(seenEnemy.flight?.elevationFeet).toBe(30);
    expect(seenEnemy.maxHp).toBe(1); // PV mascarado em PvP!
    expect(payload.sandbox).toBe(true);

    // Co-op Zod schema aceita ação "fly" válida e rejeita altitude negativa ou campo forjado
    const validCoop = onlineInput.safeParse({
      key: "11111111-1111-4111-8111-111111111111",
      expectedRevision: 1,
      sessionId: null,
      command: {
        type: "act",
        action: {
          type: "fly",
          actorId: "pc-1",
          destination: { x: 5, y: 5 },
          destinationElevationFeet: 35,
          flightIntent: "fly",
          flightPath: [
            { x: 4, y: 5, elevationFeet: 30 },
            { x: 5, y: 5, elevationFeet: 35 },
          ],
        },
      },
    });
    expect(validCoop.success).toBe(true);

    const invalidCoop = onlineInput.safeParse({
      key: "22222222-2222-4222-8222-222222222222",
      expectedRevision: 1,
      sessionId: null,
      command: {
        type: "act",
        action: {
          type: "fly",
          actorId: "pc-1",
          destinationElevationFeet: -10,
        },
      },
    });
    expect(invalidCoop.success).toBe(false);

    // Compatibilidade com saves legados (sem flight / sem ceiling) e rejeição de estado corrompido via parseCampaignSave
    const legacyFlat = startCombat({
      seed: 1002,
      party: [makeCombatant({ id: "h1", name: "H1", team: "party", position: { x: 2, y: 2 }, abilities: { str: 14, dex: 12, con: 12, int: 10, wis: 10, cha: 10 }, hp: 20, bab: 1, attacks: [] })],
      monsters: [makeCombatant({ id: "m1", name: "M1", team: "monsters", position: { x: 6, y: 2 }, abilities: { str: 14, dex: 12, con: 12, int: 10, wis: 10, cha: 10 }, hp: 12, bab: 1, attacks: [] })],
      map: { width: 10, height: 8, walls: [] },
    });
    expect(validateCombatantFlightState(legacyFlat)).toEqual([]);
    const saveBase = createInitialCampaignSave();
    const withRealCombat = startChapterCombat(saveBase, saveBase.activeChapterId);
    const validParsed = parseCampaignSave(withRealCombat);
    expect(validParsed.source).toBe("restored");
    expect(validParsed.save.activeCombat?.combatants.length).toBeGreaterThan(0);

    const corrupted: CombatState = structuredClone(combat);
    corrupted.combatants.find((c) => c.id === "pc-1")!.flight!.elevationFeet = 500; // acima do teto 120 pés!
    expect(validateCombatantFlightState(corrupted).length).toBeGreaterThan(0);
    const corruptedSave = structuredClone(withRealCombat);
    corruptedSave.activeCombat = corrupted;
    const corruptedParsed = parseCampaignSave(corruptedSave);
    expect(corruptedParsed.save.activeCombat).toBeNull();
  });

  it("supports GM aerial map preset, custom map ceiling, validated initialElevationFeet, audited move_token override, and Fog of War privacy", () => {
    const preset = findGmMapPreset("aerial-dragon");
    expect(preset).not.toBeNull();
    expect(preset!.map.ceilingFeet).toBe(120);

    // Mapa customizado com teto explícito
    const parsedMapDraft = mapDraftSchema.parse({
      title: "Salão do Dragão",
      width: 14,
      height: 10,
      ceilingFeet: 45,
      elevations: [{ cell: "6,4", elevationFeet: 10, kind: "ledge" }],
    });
    const compiled = compileMapDraftToArenaMap(parsedMapDraft);
    expect(compiled.errors).toEqual([]);
    expect(compiled.map.ceilingFeet).toBe(45);
    expect(compiled.map.terrainLayout?.defaultCeilingFeet).toBe(45);

    // Encontro GM: Dragão Vermelho Jovem a 40 pés diretamente acima de um Orc no solo em (8,5)!
    const validDraft = encounterDraftSchema.parse({
      title: "Emboscada Aérea",
      mapRef: { kind: "preset", presetId: "aerial-dragon" },
      aiDifficulty: "heroic",
      units: [
        {
          unitId: "u-orc",
          label: "Orc Guarda",
          source: { kind: "srd", templateId: "orc-1st-level-warrior" },
          team: "monsters",
          position: { x: 8, y: 5 },
          control: "auto",
        },
        {
          unitId: "u-dragon",
          label: "Dragão Aéreo",
          source: { kind: "srd", templateId: "red-dragon-young" },
          team: "monsters",
          position: { x: 8, y: 5 },
          initialElevationFeet: 40,
          control: "auto",
        },
      ],
    });
    expect(validateEncounterDraft(validDraft, {})).toEqual([]);

    // Lobo terrestre sem voo NÃO pode iniciar a 30 pés sem override auditado do Mestre!
    const invalidWolfDraft = encounterDraftSchema.parse({
      title: "Lobo Ilegal",
      mapRef: { kind: "preset", presetId: "aerial-dragon" },
      aiDifficulty: "adventurer",
      units: [
        {
          unitId: "u-wolf",
          label: "Lobo Flutuante",
          source: { kind: "srd", templateId: "wolf" },
          team: "monsters",
          position: { x: 8, y: 5 },
          initialElevationFeet: 30,
          control: "auto",
        },
      ],
    });
    expect(validateEncounterDraft(invalidWolfDraft, {}).length).toBeGreaterThan(0);

    // Inicia encontro publicado com heróis + companheiro animal preservado
    const wizardMember = makeHeroMember("u-p1", "hero-wiz", "Valandil", "wizard", 6);
    const fighterMember = makeHeroMember("u-p2", "hero-fgt", "Aldric", "fighter", 6);
    const druidBase = generateCharacter({ level: 6, classId: "druid", raceId: "human", seed: 799 });
    druidBase.id = "hero-druid";
    druidBase.name = "Sylva";
    druidBase.ownerId = "u-p3";
    const druidMember: GmHeroMemberView = {
      heroId: "hero-druid",
      userId: "u-p3",
      alias: "Sylva",
      build: druidBase,
      vitals: initialHeroVitals(druidBase, "2026-12-25T00:00:00Z"),
    };
    const eagleCompanion: AnimalCompanionRecord = {
      id: "comp-eagle-1",
      ownerContext: "gm_hero",
      ownerEntityId: "hero-druid",
      ownerUserId: "u-p3",
      kind: "animal-companion",
      speciesId: "eagle",
      miniId: "eagle",
      name: "Ventania",
      status: "active",
      bonusTricks: ["attack", "defend"],
      knownTricks: ["attack", "defend"],
      feats: [],
      skillRanks: {},
      vitals: {
        currentHp: 18,
        maxHp: 18,
        nonlethalDamage: 0,
        conditions: [],
        updatedAt: "2026-12-25T00:00:00Z",
      },
      revision: 1,
      createdAt: "2026-12-25T00:00:00Z",
      updatedAt: "2026-12-25T00:00:00Z",
    };

    const revision: GmEncounterRevisionData = {
      schemaVersion: 1,
      encounterId: "enc-aerial-1",
      revisionNumber: 1,
      publishedAt: "2026-12-25T00:00:00Z",
      draft: validDraft,
      mapRef: validDraft.mapRef,
      map: structuredClone(preset!.map),
      creatureSnapshots: {},
    };

    const run = startEncounterFromRevision({
      revisionId: "rev-1",
      revision,
      heroes: [wizardMember, fighterMember, druidMember],
      companions: [eagleCompanion],
      seed: 2026,
    });

    const spawnedDragon = run.combat.combatants.find((c) => c.id === "u-dragon")!;
    const spawnedOrc = run.combat.combatants.find((c) => c.id === "u-orc")!;
    expect(combatantElevationFeet(run.combat.map, spawnedDragon)).toBe(40);
    expect(combatantElevationFeet(run.combat.map, spawnedOrc)).toBe(0);
    expect(spawnedDragon.position).toEqual({ x: 8, y: 5 });
    expect(spawnedOrc.position).toEqual({ x: 8, y: 5 });

    // Companheiro animal aéreo (Águia) é independente, recebe flySpeed 80 pés e não duplica!
    const compBefore = run.combat.combatants.filter((c) => c.companionMeta?.companionId === "comp-eagle-1");
    expect(compBefore).toHaveLength(1);
    expect(compBefore[0]!.flySpeed).toBe(80);
    expect(compBefore[0]!.flyManeuverability).toBe("average");

    // Intervenção auditada do Mestre movendo o Orc para 20 pés com gmManualOverride: true (e rejeitando sem flag!)
    expect(() =>
      applyGmIntervention(
        run,
        {
          kind: "move_token",
          combatantId: "u-orc",
          position: { x: 9, y: 5 },
          elevationFeet: 20,
          reason: "Teste sem override",
        },
        "2026-12-25T00:05:00Z",
      ),
    ).toThrow();

    const movedAir = applyGmIntervention(
      run,
      {
        kind: "move_token",
        combatantId: "u-orc",
        position: { x: 9, y: 5 },
        elevationFeet: 20,
        gmManualOverride: true,
        reason: "Elevado por telecinese narrativa",
      },
      "2026-12-25T00:05:00Z",
    );
    const orcAir = movedAir.run.combat.combatants.find((c) => c.id === "u-orc")!;
    expect(orcAir.flight?.elevationFeet).toBe(20);
    expect(orcAir.flight?.gmManualOverride).toBe(true);
    expect(movedAir.after.elevationFeet).toBe(20);

    // Projeção de jogador preserva privacidade Fog of War e oculta inimigos fora do campo de visão
    const darkRun = structuredClone(run);
    darkRun.vision = createInitialSessionVisionState({
      enabled: true,
      mode: "party",
      ambientLight: "darkness",
    });
    const projectedPlayer = projectEncounterRunForPlayer({
      run: darkRun,
      settings: {
        version: 1,
        showEnemyHpToPlayers: false,
        allowPlayerFreeRoll: true,
        defaultAiDifficulty: "heroic",
      },
      viewerUserId: "u-p1",
      viewerHeroIds: ["hero-wiz"],
      yourHeroId: "hero-wiz",
      partyBuilds: [wizardMember.build, fighterMember.build, druidMember.build],
      paused: false,
    });
    // No breu total sem tocha, Dragão a > 5 pés fica oculto para humanos sem Visão no Escuro!
    expect(projectedPlayer.hiddenIds.has("u-dragon")).toBe(true);

    // Dry-run / Sandbox isolamento: voar na simulação NUNCA altera o `run` original nem os `CharacterBuild`!
    const originalBuildSnapshot = structuredClone(wizardMember.build);
    const dry = createDryRunSession({
      isSimulation: true,
      simulatedParty: false,
      partyBuilds: [wizardMember.build, fighterMember.build, druidMember.build],
      run,
    });
    // Força modo "play" e turno do mago na simulação, lança Voo e decola
    dry.mode = "play";
    dry.controlledHeroId = "hero-wiz";
    const wizIdx = dry.run.combat.initiative.findIndex((i) => i.id === "hero-wiz");
    dry.run.combat.turnIndex = wizIdx;
    const afterCast = executeDryRunAction(dry, {
      type: "cast",
      actorId: "hero-wiz",
      spellId: "fly",
      targetId: "hero-wiz",
    });
    const afterFly = executeDryRunAction(afterCast.state, {
      type: "fly",
      actorId: "hero-wiz",
      destination: afterCast.state.run.combat.combatants.find((c) => c.id === "hero-wiz")!.position,
      destinationElevationFeet: 15,
    });
    expect(
      combatantElevationFeet(
        afterFly.state.run.combat.map,
        afterFly.state.run.combat.combatants.find((c) => c.id === "hero-wiz")!,
      ),
    ).toBe(15);
    // Original não sofreu writeback!
    expect(isCombatantAirborne(run.combat.map, run.combat.combatants.find((c) => c.id === "hero-wiz")!)).toBe(false);
    expect(wizardMember.build).toEqual(originalBuildSnapshot);

    // Reload / Reconnect round-trip JSON preserva altitude, orientação, contadores, RNG e orçamento
    const persistedJson = JSON.stringify(afterFly.state.run.combat);
    const reloaded = JSON.parse(persistedJson) as CombatState;
    expect(validateCombatantFlightState(reloaded)).toEqual([]);
    expect(reloaded.rngState).toBe(afterFly.state.run.combat.rngState);
    const reloadedWiz = reloaded.combatants.find((c) => c.id === "hero-wiz")!;
    expect(reloadedWiz.flight).toEqual(
      afterFly.state.run.combat.combatants.find((c) => c.id === "hero-wiz")!.flight,
    );
    expect(reloadedWiz.movedFeet).toBe(
      afterFly.state.run.combat.combatants.find((c) => c.id === "hero-wiz")!.movedFeet,
    );
  });

  it("enforces MCP Copilot delegatedCombatActionSchema 3D validation and 3D perception projection", () => {
    const okFly = delegatedCombatActionSchema.safeParse({
      type: "fly",
      actorId: "u-dragon",
      destination: { x: 6, y: 5 },
      destinationElevationFeet: 35,
      flightIntent: "fly",
      flightPath: [
        { x: 8, y: 5, elevationFeet: 40 },
        { x: 7, y: 5, elevationFeet: 35 },
        { x: 6, y: 5, elevationFeet: 35 },
      ],
    });
    expect(okFly.success).toBe(true);

    // Rejeita campos fabricados (strict)
    const badFly = delegatedCombatActionSchema.safeParse({
      type: "fly",
      actorId: "u-dragon",
      destinationElevationFeet: 35,
      teleportCheat: true,
    });
    expect(badFly.success).toBe(false);

    // Projeção de percepção delegada calcula distância 3D real (40 pés) e inMeleeReach=false para dragão acima!
    const preset = findGmMapPreset("aerial-dragon")!;
    const hero = makeHeroMember("u-1", "hero-1", "Aldric", "fighter", 6);
    const draft = encounterDraftSchema.parse({
      title: "Percepção 3D MCP",
      mapRef: { kind: "preset", presetId: "aerial-dragon" },
      aiDifficulty: "heroic",
      partySpawns: [{ x: 8, y: 5 }],
      units: [
        {
          unitId: "u-dragon",
          label: "Dragão",
          source: { kind: "srd", templateId: "red-dragon-young" },
          team: "monsters",
          position: { x: 8, y: 5 },
          initialElevationFeet: 40,
          control: "auto",
        },
      ],
    });
    const run = startEncounterFromRevision({
      revisionId: "rev-mcp",
      revision: {
        schemaVersion: 1,
        encounterId: "enc-mcp",
        revisionNumber: 1,
        publishedAt: "2026-12-25T00:00:00Z",
        draft,
        mapRef: draft.mapRef,
        map: structuredClone(preset.map),
        creatureSnapshots: {},
      },
      heroes: [hero],
      seed: 3030,
    });

    const dragon = run.combat.combatants.find((c) => c.id === "u-dragon")!;
    const perception = buildDelegatedPerceptionProjection({
      run,
      actor: dragon,
      visibilityPolicy: "gm_tactical",
    });
    const seenHero = perception.combatants.find((c) => c.id === "hero-1")!;
    expect(seenHero.distanceFeet).toBe(40);
    expect(seenHero.inMeleeReach).toBe(false);
    expect(seenHero.airborne).toBe(false);
    expect(seenHero.elevationFeet).toBe(0);
  });

  it("launches Arena Aérea default demo party (Aldric, Theren, Valandil) cleanly with valid SRD equipment and Fly prepared", () => {
    const demoParty = defaultAerialDemoParty();
    expect(demoParty.map((h) => h.name)).toEqual(["Aldric", "Theren", "Valandil"]);
    const started = startTacticalScenarioCombat({
      scenarioId: "aerial-dragon",
      builds: demoParty,
      seed: 4218,
      difficulty: "heroic",
      autoMonsters: false,
    });
    const dragon = started.combat.combatants.find((c) => c.team === "monsters")!;
    const aldric = started.combat.combatants.find((c) => c.name === "Aldric")!;
    const theren = started.combat.combatants.find((c) => c.name === "Theren")!;
    const valandil = started.combat.combatants.find((c) => c.name === "Valandil")!;

    expect(dragon).toBeDefined();
    expect(combatantElevationFeet(started.combat.map, dragon)).toBe(40);
    expect(isCombatantAirborne(started.combat.map, dragon)).toBe(true);
    expect(aldric.attacks.some((a) => a.kind === "melee")).toBe(true);
    expect(theren.attacks.some((a) => a.kind === "ranged")).toBe(true);
    expect(valandil.spells.some((s) => s.id === "fly" && s.remaining >= 1)).toBe(true);
    expect(valandil.spells.some((s) => s.id === "magic-missile" && s.remaining >= 1)).toBe(true);
    expect(valandil.spells.some((s) => s.id === "feather-fall" && s.remaining >= 1)).toBe(true);

    // Critério jogável completo no turno 1: dragão executa circuito aéreo legal (manobrabilidade Ruim)
    // permanecendo no ar; arqueiro (Theren) atinge em 3D; guerreiro terrestre (Aldric) não tem alcance corpo a corpo.
    let sim = started.combat;
    while (currentActor(sim).team === "party") {
      sim = applyAction(sim, { type: "end-turn", actorId: currentActor(sim).id });
    }
    let guard = 0;
    while (currentActor(sim).team === "monsters" && guard < 12) {
      sim = stepMonsterAction(sim, { aooMode: "prompt" });
      guard += 1;
    }
    const dragonAfter = sim.combatants.find((c) => c.team === "monsters")!;
    expect(isCombatantAirborne(sim.map, dragonAfter)).toBe(true);
    expect(combatantElevationFeet(sim.map, dragonAfter)).toBeGreaterThanOrEqual(25);

    const seenHeroes = new Set<string>();
    while (seenHeroes.size < 2 && currentActor(sim).team === "party") {
      const hero = currentActor(sim);
      seenHeroes.add(hero.name);
      const attacks = getLegalActions(sim).filter((a) => a.type === "attack");
      if (hero.name === "Theren") {
        expect(attacks.length).toBeGreaterThanOrEqual(1);
      } else if (hero.name === "Aldric") {
        expect(attacks.length).toBe(0);
      }
      sim = applyAction(sim, { type: "end-turn", actorId: hero.id });
    }
    expect(seenHeroes.has("Theren")).toBe(true);
    expect(seenHeroes.has("Aldric")).toBe(true);
  });
});
