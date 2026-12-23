import { describe, expect, it } from "vitest";
import { generateCharacter } from "@/lib/game/generate-character";
import { hasCondition } from "@/lib/rules/conditions";
import { fireSceneCue } from "@/lib/tabletop/scene";
import { evaluateEncounterDifficulty } from "./difficulty";
import {
  applyGmIntervention,
  buildPublishedRevision,
  buildSessionSceneState,
  initialHeroVitals,
  resolveAdHocCheck,
  startEncounterFromRevision,
  validateEncounterDraft,
} from "./engine";
import { getGmMapPreset } from "./presets";
import { projectSessionSnapshot } from "./projection";
import {
  DEFAULT_GM_CAMPAIGN_SETTINGS,
  type GmCreatureSpec,
  type GmEncounterDraft,
  type GmEventEntry,
  type GmHeroMemberView,
} from "./types";

function makeParty(level = 5): GmHeroMemberView[] {
  const now = "2026-12-23T12:00:00.000Z";
  const fighter = { ...generateCharacter({ classId: "fighter", level, seed: 11 }), name: "Alden" };
  const rogue = { ...generateCharacter({ classId: "rogue", level, seed: 22 }), name: "Lyra" };
  return [
    {
      heroId: "hero-a",
      userId: "user-a",
      alias: "Alice",
      build: fighter,
      vitals: { ...initialHeroVitals(fighter, now), currentHp: 18 }, // ferido carregado entre cenas!
    },
    {
      heroId: "hero-b",
      userId: "user-b",
      alias: "Bruno",
      build: rogue,
      vitals: initialHeroVitals(rogue, now),
    },
  ];
}

function makeCreatures(): Record<string, GmCreatureSpec> {
  const now = "2026-12-23T12:00:00.000Z";
  const bossBuild = { ...generateCharacter({ classId: "fighter", level: 6, seed: 99 }), name: "Capitão Vane" };
  return {
    "cr-boss": {
      id: "cr-boss",
      name: "Capitão Vane",
      kind: "npc-class",
      teamDefault: "monsters",
      build: bossBuild,
      privateNotes: "SEGREDO: Ele tem a chave do portão norte.",
      createdAt: now,
      updatedAt: now,
    },
    "cr-guard": {
      id: "cr-guard",
      name: "Guarda de Pedra Alta",
      kind: "monster-override",
      teamDefault: "monsters",
      monsterOverride: {
        baseTemplateId: "hobgoblin-1st-level-warrior",
        hp: 26,
        cr: 2,
        attackBonusDelta: 2,
        tacticalProfile: "soldier",
      },
      privateNotes: "SEGREDO: Recua se o Capitão cair.",
      createdAt: now,
      updatedAt: now,
    },
  };
}

describe("Domínio puro · Campanha com Mestre", () => {
  it("monta encontro com vilão de classe, monstro customizado, verticalidade e calcula NE advisory", () => {
    const heroes = makeParty(5);
    const creatures = makeCreatures();
    const draft: GmEncounterDraft = {
      schemaVersion: 1,
      title: "Cerco de Pedra Alta",
      objective: "Tomar o patamar dos arqueiros",
      publicDescription: "Sentinelas observam do alto do patamar.",
      privateNotes: "NOTA_PRIVADA_GM_123",
      mapPresetId: "vertical-arena",
      aiDifficulty: "heroic",
      units: [
        {
          unitId: "u-boss",
          label: "Capitão Vane",
          source: { kind: "creature", creatureId: "cr-boss" },
          team: "monsters",
          position: { x: 9, y: 2 }, // patamar 5 pés
          control: "manual",
        },
        {
          unitId: "u-guard",
          label: "Guarda 1",
          source: { kind: "creature", creatureId: "cr-guard" },
          team: "monsters",
          position: { x: 8, y: 6 },
          control: "auto",
        },
        {
          unitId: "u-reinforcement",
          label: "Emboscador Oculto",
          source: { kind: "srd", templateId: "wolf" },
          team: "monsters",
          position: { x: 10, y: 8 }, // torre 10 pés
          control: "auto",
          hidden: true,
          wave: 2,
          privateNotes: "SEGREDO_REFORCO_999",
        },
      ],
    };

    expect(validateEncounterDraft(draft, creatures)).toEqual([]);

    const preset = getGmMapPreset("vertical-arena");
    const assessment = evaluateEncounterDifficulty(
      draft,
      heroes.map((h) => h.build),
      creatures,
      preset.map,
    );
    expect(assessment.visibleEnemyCount).toBe(2);
    expect(assessment.hiddenEnemyCount).toBe(1);
    expect(assessment.visibleEl).not.toBeNull();
    expect(assessment.warnings.some((w) => w.code === "verticality")).toBe(true);
    expect(assessment.warnings.some((w) => w.code === "reinforcements")).toBe(true);
  });

  it("transiciona cena de acampamento para combate preservando HeroVitals, facing, prone de quem dorme e ocultando reforços", () => {
    const heroes = makeParty(5);
    const creatures = makeCreatures();
    const scene = buildSessionSceneState("camp-night", heroes, 7701);

    const draft: GmEncounterDraft = {
      schemaVersion: 1,
      title: "Emboscada no Acampamento",
      objective: "Sobreviver à noite",
      publicDescription: "Sombras surgem da mata.",
      privateNotes: "SEGREDO_MESTRE",
      mapPresetId: "camp-night",
      aiDifficulty: "adventurer",
      units: [
        {
          unitId: "u-boss",
          label: "Capitão Vane",
          source: { kind: "creature", creatureId: "cr-boss" },
          team: "monsters",
          position: { x: 5, y: 0 },
          control: "manual",
        },
        {
          unitId: "u-hidden",
          label: "Lobo Secreto",
          source: { kind: "srd", templateId: "wolf" },
          team: "monsters",
          position: { x: 9, y: 0 },
          control: "auto",
          hidden: true,
        },
      ],
    };

    const rev = buildPublishedRevision({
      encounterId: "enc-1",
      revisionNumber: 1,
      draft,
      creatures,
      publishedAt: "2026-12-23T12:00:00.000Z",
    });

    const run = startEncounterFromRevision({
      revisionId: "rev-1",
      revision: rev,
      heroes,
      seed: 4444,
      currentScene: scene,
      fromCurrentScene: true,
    });

    expect(run.combat.endPolicy).toBe("manual-gm");
    expect(run.combat.rulesVersion).toBe("checks-v3");
    // Hero A tinha 18 PV em HeroVitals -> carregado para o combate!
    const combatantA = run.combat.combatants.find((c) => c.id === "hero-a")!;
    expect(combatantA.hp).toBe(18);
    // Quem estava dormindo no acampamento começa Caído (prone)
    const sleepingHeroId = Object.values(scene.sceneState.placements).find(
      (p) => p.stance === "sleeping",
    )?.heroId;
    expect(sleepingHeroId).toBeDefined();
    const sleepingCombatant = run.combat.combatants.find((c) => c.id === sleepingHeroId)!;
    expect(hasCondition(sleepingCombatant, "prone")).toBe(true);
    // Reforço oculto NÃO entra em combat.combatants ainda
    expect(run.combat.combatants.some((c) => c.id === "u-hidden")).toBe(false);
    expect(run.hiddenUnits).toHaveLength(1);
    expect(run.unitControl["u-boss"]).toBe("manual");
  });

  it("executa Intervenção do Mestre (PV, condição, movimento e revelar reforço) e testes ad-hoc checks-v3", () => {
    const heroes = makeParty(5);
    const creatures = makeCreatures();
    const draft: GmEncounterDraft = {
      schemaVersion: 1,
      title: "Pátio",
      objective: "",
      publicDescription: "",
      mapPresetId: "vertical-arena",
      aiDifficulty: "adventurer",
      units: [
        {
          unitId: "u-guard",
          label: "Guarda",
          source: { kind: "creature", creatureId: "cr-guard" },
          team: "monsters",
          position: { x: 8, y: 6 },
          control: "auto",
        },
        {
          unitId: "u-hidden",
          label: "Reforço Lobo",
          source: { kind: "srd", templateId: "wolf" },
          team: "monsters",
          position: { x: 10, y: 6 },
          control: "auto",
          hidden: true,
        },
      ],
    };
    const rev = buildPublishedRevision({
      encounterId: "enc-1",
      revisionNumber: 1,
      draft,
      creatures,
      publishedAt: "2026-12-23T12:00:00.000Z",
    });
    let run = startEncounterFromRevision({
      revisionId: "rev-1",
      revision: rev,
      heroes,
      seed: 9001,
    });

    // Ajustar PV
    const hpRes = applyGmIntervention(
      run,
      { kind: "adjust_hp", combatantId: "u-guard", delta: -10, reason: "Óleo flamejante" },
      "2026-12-23T12:05:00.000Z",
    );
    run = hpRes.run;
    expect(run.combat.combatants.find((c) => c.id === "u-guard")!.hp).toBe(16);

    // Revelar reforço oculto
    const revRes = applyGmIntervention(
      run,
      { kind: "reveal_unit", unitId: "u-hidden", reason: "Segunda onda" },
      "2026-12-23T12:06:00.000Z",
    );
    run = revRes.run;
    expect(run.hiddenUnits).toHaveLength(0);
    expect(run.combat.combatants.some((c) => c.id === "u-hidden")).toBe(true);
    expect(run.combat.initiative.some((i) => i.id === "u-hidden")).toBe(true);

    // Teste ad-hoc de resistência via checks-v3
    const saveRes = resolveAdHocCheck({
      check: {
        mode: "save",
        targetId: "hero-a",
        saveType: "ref",
        dc: 14,
        sourceLabel: "Explosão de barril",
        visibility: "public",
        failDamage: 6,
      },
      seed: 1234,
      combat: run.combat,
      heroes,
    });
    expect(saveRes.outcome.kind).toBe("save");
    expect(saveRes.outcome.saveType).toBe("ref");
    expect(saveRes.outcome.rulesVersion).toBe("checks-v3");
  });

  it("projeção do jogador bloqueia rigorosamente segredos, notas, reforços, seed, PV exato e cues de quem dorme", () => {
    const heroes = makeParty(5);
    const creatures = makeCreatures();
    const scene = buildSessionSceneState("camp-night", heroes, 7701);
    const fired = fireSceneCue(scene.sceneState, "camp-twig-snap", 10_000);
    scene.sceneState = fired.state;

    const sleepingHeroId = Object.values(scene.sceneState.placements).find(
      (p) => p.stance === "sleeping",
    )!.heroId;
    const sleepingUserId = heroes.find((h) => h.heroId === sleepingHeroId)!.userId;

    const draft: GmEncounterDraft = {
      schemaVersion: 1,
      title: "Emboscada",
      objective: "",
      publicDescription: "Público",
      privateNotes: "TOP_SECRET_GM_NOTE",
      mapPresetId: "camp-night",
      aiDifficulty: "adventurer",
      units: [
        {
          unitId: "u-guard",
          label: "Guarda de Pedra Alta",
          source: { kind: "creature", creatureId: "cr-guard" },
          team: "monsters",
          position: { x: 5, y: 0 },
          control: "auto",
        },
        {
          unitId: "u-secret-assassin",
          label: "ASSASSINO_OCULTO_XYZ",
          source: { kind: "srd", templateId: "wolf" },
          team: "monsters",
          position: { x: 9, y: 0 },
          control: "manual",
          hidden: true,
        },
      ],
    };
    const rev = buildPublishedRevision({
      encounterId: "enc-1",
      revisionNumber: 1,
      draft,
      creatures,
      publishedAt: "2026-12-23T12:00:00.000Z",
    });
    const run = startEncounterFromRevision({
      revisionId: "rev-1",
      revision: rev,
      heroes,
      seed: 887766,
      currentScene: scene,
      fromCurrentScene: true,
    });

    const events: GmEventEntry[] = [
      { id: "e1", seq: 1, visibility: "public", kind: "system", summary: "Sessão aberta", createdAt: "2026-12-23T12:00:00Z" },
      { id: "e2", seq: 2, visibility: "gm-secret", kind: "check", summary: "ROLAGEM_SECRETA_MESTRE", createdAt: "2026-12-23T12:01:00Z" },
      { id: "e3", seq: 3, visibility: "public", kind: "combat", summary: "Iniciativa rolada", createdAt: "2026-12-23T12:02:00Z" },
    ];

    const playerSnap = projectSessionSnapshot({
      campaignId: "camp-1",
      campaignTitle: "Cerco de Pedra Alta",
      privateNotes: "TOP_SECRET_GM_NOTE",
      sessionId: "sess-1",
      phase: "combat",
      revision: 3,
      viewerRole: "player",
      viewerUserId: sleepingUserId,
      settings: DEFAULT_GM_CAMPAIGN_SETTINGS,
      members: heroes.map((h) => ({
        userId: h.userId,
        role: "player" as const,
        alias: h.alias,
        heroId: h.heroId,
        heroName: h.build.name,
        heroLevel: h.build.level,
        vitals: h.vitals,
        online: true,
      })),
      scene,
      run,
      publishedEncounters: [],
      events,
      nowMs: 12_000,
    });

    const serialized = JSON.stringify(playerSnap);
    expect(serialized).not.toContain("TOP_SECRET_GM_NOTE");
    expect(serialized).not.toContain("ASSASSINO_OCULTO_XYZ");
    expect(serialized).not.toContain("u-secret-assassin");
    expect(serialized).not.toContain("ROLAGEM_SECRETA_MESTRE");
    expect(serialized).not.toContain("887766");
    // Jogador dormindo NÃO recebe o cue filtrado para vigia
    expect(playerSnap.scene.liveCue).toBeNull();
    // Eventos públicos vêm sem buraco de sequência (1, 2 em vez de 1, 3)
    expect(playerSnap.events.map((e) => e.seq)).toEqual([1, 2]);
    // PV real (26) do guarda NÃO vaza para o jogador
    const guardView = playerSnap.encounter!.combat.combatants.find((c) => c.id === "u-guard")!;
    expect(guardView.hp).toBe(100);
    expect(guardView.maxHp).toBe(100);
    expect(playerSnap.viewerRole).toBe("player");
    if (playerSnap.viewerRole === "player") {
      expect(playerSnap.encounter!.enemyVitality["u-guard"]?.band).toBe("unhurt");
    }
  });
});
