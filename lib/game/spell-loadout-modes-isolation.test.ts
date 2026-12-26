import { describe, expect, test } from "vitest";
import { readySpells } from "@/components/arena/ActionBar";
import { buildCampaignChapterCombat } from "@/lib/campaign/encounter";
import { cloneCharacterForCampaign, isValidCampaignHero } from "@/lib/campaign/party";
import { createInitialCampaignSave, startChapterCombat } from "@/lib/campaign/storage";
import { FIRST_CHAPTER_ID, getCampaignChapter } from "@/lib/campaign/valdoria";
import { DEFAULT_CAMPAIGN_SETTINGS } from "@/lib/campaign/adaptive";
import type { CampaignSaveV1 } from "@/lib/campaign/types";
import { SPELL_DOMAIN_GM_APPROVAL_ID } from "@/lib/data/compendium/glossary";
import { startArenaCombat, startTacticalScenarioCombat } from "@/lib/game/arena-session";
import {
  buildPreparedSpellEntries,
  combatantFromBuild,
  hasExplicitPreparedGrimoire,
  hasExplicitSpontaneousGrimoire,
  validateBuild,
} from "@/lib/game/build-character";
import { generateCharacter } from "@/lib/game/generate-character";
import {
  buildPublishedRevision,
  extractHeroVitals,
  initialHeroVitals,
  startEncounterFromRevision,
} from "@/lib/game/gm-campaign/engine";
import { DEFAULT_BLANK_GRID_MAP_REF } from "@/lib/game/gm-campaign/map-ref";
import {
  DEFAULT_GM_CAMPAIGN_SETTINGS,
  type GmEncounterDraft,
  type GmHeroMemberView,
} from "@/lib/game/gm-campaign/types";
import { mergeProgress } from "@/lib/game/progression";
import { startPvpCombatWithCompanions } from "@/lib/game/pvp";
import { anyspellDomainEntryId } from "@/lib/rules/anyspell";
import { applyAction, getLegalActions, startCombat } from "@/lib/rules/combat/engine";
import { makeCombatant } from "@/lib/rules/combat/factory";
import type { CharacterBuild, CombatState, Combatant } from "@/lib/rules/types";
import {
  buildContainsSandboxArtifacts,
  buildSandboxSnapshot,
  sanitizeOfficialPlayableBuild,
} from "@/lib/server/arena-sandbox/snapshot";
import { cloneHeroForCoop, initialSave, transition } from "@/lib/server/campaign/rules";
import { applyGrimoireCommand } from "@/lib/server/grimoire";
import { prepareAnyspellOnBuild } from "@/lib/server/anyspell";

function charges(unit: Combatant): Array<[string, number]> {
  return unit.spells.map(({ id, remaining }) => [id, remaining] as [string, number]).sort();
}

function forceTurn(state: CombatState, actorId: string): CombatState {
  const idx = state.initiative.findIndex((i) => i.id === actorId);
  if (idx < 0) throw new Error(`Ator ${actorId} fora da iniciativa.`);
  return { ...state, turnIndex: idx };
}

function makeGlobalCleric(overrides: Partial<CharacterBuild> = {}): CharacterBuild {
  const generated = generateCharacter({
    classId: "cleric",
    raceId: "human",
    level: 13,
    seed: 1301,
    name: "Clérigo Global QA",
  });
  return {
    ...generated,
    id: "qa-global-cleric",
    ownerId: "qa-owner-1",
    alignment: "NB",
    deityId: "pelor",
    domains: ["domain:healing", "domain:sun"],
    armorId: null,
    shieldId: null,
    // Saldo legado propositalmente diferente e parcial para detectar qualquer vazamento
    spells: ["bless", "divine-favor"],
    grimoire: {
      preparedSpells: { "2": ["aid", "aid"] },
      domainPreparedSpells: { "1": "cure-light-wounds" },
      revision: 2,
    },
    ...overrides,
  };
}

function makeCampaignGmClericWithAnyspell(): CharacterBuild {
  const base: CharacterBuild = {
    ...makeGlobalCleric(),
    id: "qa-gm-hero-cleric",
    name: "Clérigo Campanha GM QA",
    domains: ["domain:sun", "domain:spell"],
    gmApprovedRituals: [SPELL_DOMAIN_GM_APPROVAL_ID],
    bag: ["scroll-arcane-scorching-ray-cl3"],
    inventoryInstances: [
      {
        instanceId: "inst-scroll-scorching-ray",
        itemId: "scroll-arcane-scorching-ray-cl3",
        quantity: 1,
        charges: 1,
        maxCharges: 1,
        identified: true,
        origin: "loot",
        rulesVersion: "srd-3.5-v1",
      },
    ],
    spells: ["bless"],
    grimoire: {
      preparedSpells: { "1": ["divine-favor", "shield-of-faith"] },
      domainPreparedSpells: { "3": "anyspell" },
      revision: 7,
    },
  };
  const prep = prepareAnyspellOnBuild(
    base,
    {
      domainSlotCircle: 3,
      spellId: "scorching-ray",
      sourceKind: "scroll",
      sourceInstanceId: "inst-scroll-scorching-ray",
    },
    { allowGmGrantedSource: false, inCombat: false, nowIso: "2026-12-26T15:00:00.000Z" },
  );
  if (!prep.ok) throw new Error(`Falha ao preparar Anyspell de fixture: ${prep.error}`);
  return prep.build;
}

function makeGlobalSorcerer(overrides: Partial<CharacterBuild> = {}): CharacterBuild {
  const generated = generateCharacter({
    classId: "sorcerer",
    raceId: "human",
    level: 6,
    seed: 1602,
    name: "Feiticeiro Global QA",
  });
  return {
    ...generated,
    id: "qa-global-sorcerer",
    ownerId: "qa-owner-2",
    alignment: "NB",
    armorId: null,
    shieldId: null,
    spells: ["magic-missile"],
    grimoire: {
      knownSpells: ["ray-of-frost"],
      revision: 1,
    },
    ...overrides,
  };
}

describe("contrato de grimório explícito, vazio, Anyspell, espontâneos e fallback legado (contrato P0)", () => {
  test("preserva preparações explícitas vazias em todas as variações e após comandos reais de grimório", () => {
    const variants: Array<CharacterBuild["grimoire"]> = [
      { preparedSpells: {}, domainPreparedSpells: {}, revision: 3 },
      { preparedSpells: { "1": [], "2": [] }, revision: 2 },
      { preparedSpells: {}, revision: 1 },
      { domainPreparedSpells: {}, revision: 1 },
    ];
    for (const grimoire of variants) {
      const build = makeGlobalCleric({ grimoire });
      expect(hasExplicitPreparedGrimoire(build)).toBe(true);
      expect(buildPreparedSpellEntries(build)).toEqual([]);
      const unit = combatantFromBuild(build, { x: 2, y: 2 });
      expect(charges(unit)).toEqual([]);
      expect(unit.preparedEntries).toEqual([]);
      expect(readySpells(unit)).toEqual([]);

      // Mesmo com adulteração artificial de `unit.spells`, `preparedEntries: []` autoritativo bloqueia fallback legado
      const enemy = makeCombatant({
        id: "dummy-foe",
        name: "Boneco",
        team: "monsters",
        kind: "monster",
        position: { x: 4, y: 2 },
        abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
        hp: 40,
        bab: 1,
        attacks: [],
      });
      const combat = forceTurn(
        startCombat({
          seed: 91,
          party: [{ ...unit, spells: [{ id: "bless", remaining: 3 }] }],
          monsters: [enemy],
          map: { width: 8, height: 6, walls: [] },
        }),
        unit.id,
      );
      expect(getLegalActions(combat, unit.id).some((a) => a.type === "cast")).toBe(false);
    }

    // Ciclo real do servidor de grimório: preparar -> rest(clearPrepared: true) -> zero magias
    const clearedRes = applyGrimoireCommand(makeGlobalCleric(), {
      action: "rest",
      clearPrepared: true,
    });
    expect(clearedRes.ok).toBe(true);
    if (clearedRes.ok) {
      expect(buildPreparedSpellEntries(clearedRes.build)).toEqual([]);
      expect(charges(combatantFromBuild(clearedRes.build, { x: 1, y: 1 }))).toEqual([]);
    }
  });

  test("preserva domínio isolado (sem preparações normais) e Anyspell não preparado sem vazar sugestões", () => {
    const domainOnly = makeGlobalCleric({
      grimoire: {
        preparedSpells: {},
        domainPreparedSpells: { "1": "cure-light-wounds" },
        revision: 4,
      },
    });
    const domainUnit = combatantFromBuild(domainOnly, { x: 1, y: 1 });
    expect(charges(domainUnit)).toEqual([["cure-light-wounds", 1]]);
    expect(domainUnit.preparedEntries).toHaveLength(1);
    expect(domainUnit.preparedEntries![0]!.domainRestricted).toBe(true);

    const unpreparedAnyspell = makeGlobalCleric({
      domains: ["domain:sun", "domain:spell"],
      gmApprovedRituals: [SPELL_DOMAIN_GM_APPROVAL_ID],
      grimoire: {
        preparedSpells: {},
        domainPreparedSpells: { "3": "anyspell" },
        revision: 5,
      },
    });
    const anyspellUnit = combatantFromBuild(unpreparedAnyspell, { x: 1, y: 1 });
    expect(anyspellUnit.preparedEntries).toHaveLength(1);
    expect(anyspellUnit.preparedEntries![0]).toMatchObject({
      entryId: anyspellDomainEntryId("cleric", "anyspell"),
      spellId: "anyspell",
      domainRestricted: true,
      executable: false,
    });
    expect(charges(anyspellUnit)).toEqual([]);
    expect(readySpells(anyspellUnit)).toEqual([]);
  });

  test("repertório espontâneo usa contrato canônico P0, respeita lista vazia e ignora magias só de consulta", () => {
    const aliasAndRef = makeGlobalSorcerer({
      grimoire: { knownSpells: ["bola-de-fogo", "invisibility"], revision: 2 },
    });
    expect(hasExplicitSpontaneousGrimoire(aliasAndRef)).toBe(true);
    const unit = combatantFromBuild(aliasAndRef, { x: 1, y: 1 });
    expect(charges(unit)).toEqual([["fireball", 1]]);
    expect(readySpells(unit).map((s) => s.id)).toEqual(["fireball"]);

    const referenceOnly = makeGlobalSorcerer({
      grimoire: { knownSpells: ["invisibility"], revision: 3 },
    });
    expect(charges(combatantFromBuild(referenceOnly, { x: 1, y: 1 }))).toEqual([]);

    const emptyKnown = makeGlobalSorcerer({
      grimoire: { knownSpells: [], revision: 4 },
    });
    expect(charges(combatantFromBuild(emptyKnown, { x: 1, y: 1 }))).toEqual([]);
    expect(readySpells(combatantFromBuild(emptyKnown, { x: 1, y: 1 }))).toEqual([]);
  });

  test("fichas legadas sem grimório: nunca completa slots editados; só faz fallback quando realmente sem configuração", () => {
    // Legado com seleção parcial editada pelo jogador (sem `grimoire`)
    const partialLegacyCleric = makeGlobalCleric({
      grimoire: undefined,
      spells: ["bless", "bless", "divine-favor"],
    });
    const partialUnit = combatantFromBuild(partialLegacyCleric, { x: 1, y: 1 });
    expect(charges(partialUnit)).toEqual([
      ["bless", 2],
      ["divine-favor", 1],
    ]);

    const partialLegacySorcerer = makeGlobalSorcerer({
      grimoire: undefined,
      spells: ["magic-missile"],
    });
    expect(charges(combatantFromBuild(partialLegacySorcerer, { x: 1, y: 1 }))).toEqual([
      ["magic-missile", 1],
    ]);

    // Legado realmente sem configuração (`grimoire` ausente e `spells: []`) -> fallback de classe
    const bareLegacyCleric = makeGlobalCleric({
      level: 1,
      xp: 0,
      grimoire: undefined,
      spells: [],
    });
    const bareUnit = combatantFromBuild(bareLegacyCleric, { x: 1, y: 1 });
    expect(bareUnit.spells.length).toBeGreaterThan(0);

    // Criação continua sugerindo magias iniciais normalmente
    const createdWizard = generateCharacter({ classId: "wizard", level: 1, seed: 42 });
    expect(createdWizard.spells.length).toBeGreaterThan(0);
  });

  test("duplicatas preparadas debitam exatamente 1 por conjuração e rejeitam uso extra", () => {
    const build = makeGlobalCleric();
    const hero = combatantFromBuild(build, { x: 2, y: 2 });
    const foe = makeCombatant({
      id: "foe-dup",
      name: "Alvo",
      team: "monsters",
      kind: "monster",
      position: { x: 6, y: 2 },
      abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
      hp: 80,
      bab: 1,
      attacks: [],
    });
    let state = forceTurn(
      startCombat({
        seed: 77,
        party: [hero],
        monsters: [foe],
        map: { width: 10, height: 6, walls: [] },
      }),
      hero.id,
    );
    const aidEntries = hero.preparedEntries!.filter((e) => e.spellId === "aid");
    expect(aidEntries).toHaveLength(2);

    state = applyAction(state, {
      type: "cast",
      actorId: hero.id,
      spellId: "aid",
      targetId: hero.id,
      preparedEntryId: aidEntries[0]!.entryId,
    });
    let updated = state.combatants.find((c) => c.id === hero.id)!;
    expect(charges(updated)).toEqual([
      ["aid", 1],
      ["cure-light-wounds", 1],
    ]);

    // Avança para o próximo turno do herói e gasta a 2ª cópia
    state = applyAction(state, { type: "end-turn", actorId: hero.id });
    state = forceTurn(
      {
        ...state,
        round: state.round + 1,
        combatants: state.combatants.map((c) =>
          c.id === hero.id ? { ...c, usedStandard: false, usedMove: false, usedFullRound: false } : c,
        ),
      },
      hero.id,
    );
    state = applyAction(state, {
      type: "cast",
      actorId: hero.id,
      spellId: "aid",
      targetId: hero.id,
      preparedEntryId: aidEntries[1]!.entryId,
    });
    updated = state.combatants.find((c) => c.id === hero.id)!;
    expect(charges(updated)).toEqual([
      ["aid", 0],
      ["cure-light-wounds", 1],
    ]);
    expect(
      getLegalActions(state, hero.id).some((a) => a.type === "cast" && a.spellId === "aid"),
    ).toBe(false);
  });

  test("multiclasse preparado (Clérigo/Mago) preserva preparações distintas sem vazar sugestões", () => {
    const clericWizard = makeGlobalCleric({
      level: 6,
      xp: 15000,
      classes: [
        { classId: "cleric", level: 3 },
        { classId: "wizard", level: 3 },
      ],
      baseScores: { str: 10, dex: 12, con: 12, int: 16, wis: 16, cha: 10 },
      levelScores: { wis: 1 },
      grimoire: {
        spellbook: ["magic-missile"],
        preparedSpells: {
          "cleric:1": ["shield-of-faith"],
          "wizard:1": ["magic-missile"],
        },
        domainPreparedSpells: { "cleric:1": "cure-light-wounds" },
        revision: 1,
      },
    });
    const unit = combatantFromBuild(clericWizard, { x: 1, y: 1 });
    expect(charges(unit)).toEqual([
      ["cure-light-wounds", 1],
      ["magic-missile", 1],
      ["shield-of-faith", 1],
    ]);
  });
});

describe("isolamento completo entre modos: Arena Local, Arena Online, Arena Sandbox, História Solo/Co-op e Campanha GM", () => {
  test("todas as 6 superfícies usam exatamente sua fonte de verdade, sem contaminar fichas ou outras sessões", () => {
    const globalCleric = makeGlobalCleric();
    const globalSorcerer = makeGlobalSorcerer();
    const gmHeroCleric = makeCampaignGmClericWithAnyspell();

    const beforeGlobalCleric = structuredClone(globalCleric);
    const beforeGlobalSorcerer = structuredClone(globalSorcerer);
    const beforeGmHero = structuredClone(gmHeroCleric);

    // Fichas globais com grimório editado (mesmo com `spells` legado parcial ou grimório vazio) são válidas para História/Co-op
    expect(validateBuild(globalCleric)).toEqual([]);
    expect(validateBuild(globalSorcerer)).toEqual([]);
    expect(isValidCampaignHero(globalCleric)).toBe(true);
    expect(isValidCampaignHero(globalSorcerer)).toBe(true);
    expect(
      isValidCampaignHero(
        makeGlobalCleric({ grimoire: { preparedSpells: {}, domainPreparedSpells: {}, revision: 9 } }),
      ),
    ).toBe(true);

    // 1) Arena Local (2 sessões simultâneas a partir da ficha global + treino tático)
    const localA = startArenaCombat({
      builds: [structuredClone(globalCleric), structuredClone(globalSorcerer)],
      stage: 1,
      seed: 1001,
      autoMonsters: false,
    });
    const localB = startArenaCombat({
      builds: [structuredClone(globalCleric)],
      stage: 1,
      seed: 1002,
      autoMonsters: false,
    });
    const localClericA = localA.combat.combatants.find((c) => c.id === globalCleric.id)!;
    const localSorcererA = localA.combat.combatants.find((c) => c.id === globalSorcerer.id)!;
    expect(charges(localClericA)).toEqual([
      ["aid", 2],
      ["cure-light-wounds", 1],
    ]);
    expect(charges(localSorcererA)).toEqual([["ray-of-frost", 1]]);

    // Gasta `aid` na sessão Local A e prova que Local B não sofre alteração
    const afterCastLocalA = applyAction(forceTurn(localA.combat, localClericA.id), {
      type: "cast",
      actorId: localClericA.id,
      spellId: "aid",
      targetId: localClericA.id,
    });
    expect(charges(afterCastLocalA.combatants.find((c) => c.id === globalCleric.id)!)).toEqual([
      ["aid", 1],
      ["cure-light-wounds", 1],
    ]);
    expect(charges(localB.combat.combatants.find((c) => c.id === globalCleric.id)!)).toEqual([
      ["aid", 2],
      ["cure-light-wounds", 1],
    ]);

    const tactical = startTacticalScenarioCombat({
      scenarioId: "wolf-pack",
      builds: [structuredClone(globalCleric)],
      seed: 1003,
      autoMonsters: false,
    });
    expect(charges(tactical.combat.combatants.find((c) => c.id === globalCleric.id)!)).toEqual([
      ["aid", 2],
      ["cure-light-wounds", 1],
    ]);

    // 2) Arena Online (legacy-persistent PvP/PvE usando sanitizeOfficialPlayableBuild)
    const onlineHero1 = sanitizeOfficialPlayableBuild(globalCleric, globalCleric.ownerId!, "Jogador 1");
    const onlineHero2 = sanitizeOfficialPlayableBuild(globalSorcerer, globalSorcerer.ownerId!, "Jogador 2");
    const pvp = startPvpCombatWithCompanions(
      [onlineHero1, onlineHero2],
      { [globalCleric.ownerId!]: "azul", [globalSorcerer.ownerId!]: "vermelho" },
      2002,
    );
    expect(charges(pvp.combat.combatants.find((c) => c.id === globalCleric.id)!)).toEqual([
      ["aid", 2],
      ["cure-light-wounds", 1],
    ]);
    expect(charges(pvp.combat.combatants.find((c) => c.id === globalSorcerer.id)!)).toEqual([
      ["ray-of-frost", 1],
    ]);
    // Mutar snapshot online nunca altera a ficha global
    onlineHero1.grimoire!.preparedSpells!["2"]!.push("bulls-strength");
    expect(globalCleric.grimoire!.preparedSpells!["2"]).toEqual(["aid", "aid"]);

    // 3) Arena Sandbox (origem `gm_hero` + origem `character` mista, ambos isolados em `sbx_*`)
    const sandboxFromGm = buildSandboxSnapshot({
      sourceBuild: gmHeroCleric,
      ownerId: gmHeroCleric.ownerId!,
    });
    const sandboxFromAccount = buildSandboxSnapshot({
      sourceBuild: globalCleric,
      ownerId: globalCleric.ownerId!,
    });
    expect(sandboxFromGm.id).not.toBe(gmHeroCleric.id);
    expect(sandboxFromAccount.id).not.toBe(globalCleric.id);
    expect(buildContainsSandboxArtifacts(sandboxFromGm)).toBe(true);
    expect(buildContainsSandboxArtifacts(sandboxFromAccount)).toBe(true);

    const sandboxCombat = startArenaCombat({
      builds: [sandboxFromGm, sandboxFromAccount],
      stage: 1,
      seed: 3003,
      autoMonsters: false,
    });
    const sandboxGmUnit = sandboxCombat.combat.combatants.find((c) => c.id === sandboxFromGm.id)!;
    const sandboxAccUnit = sandboxCombat.combat.combatants.find((c) => c.id === sandboxFromAccount.id)!;
    expect(charges(sandboxGmUnit)).toEqual([
      ["divine-favor", 1],
      ["scorching-ray", 1],
      ["shield-of-faith", 1],
    ]);
    expect(sandboxGmUnit.preparedEntries?.some((e) => e.spellId === "scorching-ray" && Boolean(e.viaAnyspell))).toBe(true);
    expect(charges(sandboxAccUnit)).toEqual([
      ["aid", 2],
      ["cure-light-wounds", 1],
    ]);
    sandboxFromGm.grimoire!.preparedSpells!["1"]!.push("bless");
    expect(gmHeroCleric.grimoire!.preparedSpells!["1"]).toEqual(["divine-favor", "shield-of-faith"]);

    // 4) História Solo (clonagem profunda da ficha global + dois saves independentes)
    const storyCloneA = cloneCharacterForCampaign(globalCleric);
    const storyCloneB = cloneCharacterForCampaign(globalCleric);
    expect(storyCloneA.id).not.toBe(globalCleric.id);
    storyCloneA.grimoire!.preparedSpells!["2"]!.push("bulls-strength");
    expect(globalCleric.grimoire!.preparedSpells!["2"]).toEqual(["aid", "aid"]);
    expect(storyCloneB.grimoire!.preparedSpells!["2"]).toEqual(["aid", "aid"]);

    const saveB = startChapterCombat(
      createInitialCampaignSave([storyCloneB], "2026-12-26T15:00:00.000Z"),
      FIRST_CHAPTER_ID,
      "2026-12-26T15:01:00.000Z",
    );
    const storyUnitB = saveB.activeCombat!.combatants.find((c) => c.id === storyCloneB.id)!;
    expect(charges(storyUnitB)).toEqual([
      ["aid", 2],
      ["cure-light-wounds", 1],
    ]);

    const directStory = buildCampaignChapterCombat({
      chapter: getCampaignChapter(FIRST_CHAPTER_ID)!,
      party: [cloneCharacterForCampaign(globalSorcerer)],
    });
    expect(
      charges(directStory.combat.combatants.find((c) => c.team === "party")!),
    ).toEqual([["ray-of-frost", 1]]);

    // 5) História Cooperativa (clonagem profunda com novo ID + combate isolado)
    const coopHero1 = cloneHeroForCoop(globalCleric, globalCleric.ownerId!, "coop-hero-1");
    const coopHero2 = cloneHeroForCoop(globalCleric, globalCleric.ownerId!, "coop-hero-2");
    coopHero1.grimoire!.preparedSpells!["2"] = [];
    expect(globalCleric.grimoire!.preparedSpells!["2"]).toEqual(["aid", "aid"]);
    expect(coopHero2.grimoire!.preparedSpells!["2"]).toEqual(["aid", "aid"]);

    let coopSave: CampaignSaveV1 = initialSave(coopHero2, DEFAULT_CAMPAIGN_SETTINGS, "2026-12-26T15:00:00.000Z", {
      allowAnyLevel: true,
    });
    coopSave = transition(coopSave, globalCleric.ownerId!, true, { type: "advance" }, "2026-12-26T15:01:00.000Z");
    coopSave = transition(coopSave, globalCleric.ownerId!, true, { type: "advance" }, "2026-12-26T15:02:00.000Z");
    coopSave = transition(coopSave, globalCleric.ownerId!, true, { type: "start" }, "2026-12-26T15:03:00.000Z");
    const coopUnit = coopSave.activeCombat!.combatants.find((c) => c.id === "coop-hero-2")!;
    expect(charges(coopUnit)).toEqual([
      ["aid", 2],
      ["cure-light-wounds", 1],
    ]);

    // 6) Campanha GM (usa exclusivamente `gm_hero` da campanha, respeitando vitals + Anyspell)
    const nowIso = "2026-12-26T15:10:00.000Z";
    const gmMemberView: GmHeroMemberView = {
      heroId: gmHeroCleric.id,
      userId: gmHeroCleric.ownerId!,
      alias: "Jogador GM",
      build: gmHeroCleric,
      vitals: initialHeroVitals(gmHeroCleric, nowIso),
    };
    const draft: GmEncounterDraft = {
      schemaVersion: 1,
      title: "Encontro GM Isolamento",
      objective: "",
      publicDescription: "",
      mapPresetId: "blank:grid",
      mapRef: DEFAULT_BLANK_GRID_MAP_REF,
      aiDifficulty: "adventurer",
      partySpawns: [{ x: 2, y: 2 }],
      units: [
        {
          unitId: "gm-wolf-1",
          label: "Lobo GM",
          source: { kind: "srd", templateId: "wolf" },
          team: "monsters",
          position: { x: 6, y: 2 },
          control: "auto",
        },
      ],
    };
    const rev = buildPublishedRevision({
      encounterId: "enc-iso",
      revisionNumber: 1,
      draft,
      creatures: {},
      publishedAt: nowIso,
    });
    const gmRun = startEncounterFromRevision({
      revisionId: "rev-iso",
      revision: rev,
      heroes: [gmMemberView],
      seed: 4004,
      settings: DEFAULT_GM_CAMPAIGN_SETTINGS,
    });
    const gmUnit = gmRun.combat.combatants.find((c) => c.id === gmHeroCleric.id)!;
    // Exclusivamente o grimório do `gm_hero` (não o `aid` / `cure-light-wounds` da ficha global!)
    expect(charges(gmUnit)).toEqual([
      ["divine-favor", 1],
      ["scorching-ray", 1],
      ["shield-of-faith", 1],
    ]);

    // Gasta `divine-favor` na Campanha GM e propaga via HeroVitals para o próximo encontro da campanha
    const afterGmCast = applyAction(forceTurn(gmRun.combat, gmUnit.id), {
      type: "cast",
      actorId: gmUnit.id,
      spellId: "divine-favor",
      targetId: gmUnit.id,
    });
    const nextVitals = extractHeroVitals(
      afterGmCast.combatants.find((c) => c.id === gmHeroCleric.id)!,
      "2026-12-26T15:11:00.000Z",
      gmMemberView.vitals,
    );
    const gmRun2 = startEncounterFromRevision({
      revisionId: "rev-iso-2",
      revision: rev,
      heroes: [{ ...gmMemberView, vitals: nextVitals }],
      seed: 4005,
      settings: DEFAULT_GM_CAMPAIGN_SETTINGS,
    });
    expect(charges(gmRun2.combat.combatants.find((c) => c.id === gmHeroCleric.id)!)).toEqual([
      ["divine-favor", 0],
      ["scorching-ray", 1],
      ["shield-of-faith", 1],
    ]);

    // Invariante final: nenhuma ficha original (global ou GM) foi mutada por nenhum dos 6 modos
    expect(globalCleric).toEqual(beforeGlobalCleric);
    expect(globalSorcerer).toEqual(beforeGlobalSorcerer);
    expect(gmHeroCleric).toEqual(beforeGmHero);
  });

  test("progressão de nível via mergeProgress não sobrescreve grimório explícito com sugestões", () => {
    const clericLv1 = makeGlobalCleric({
      level: 1,
      xp: 0,
      levelScores: undefined,
      skillRanks: { concentration: 4 },
      feats: ["toughness", "dodge"],
      spells: ["bless"],
      grimoire: {
        preparedSpells: { "1": ["divine-favor"] },
        domainPreparedSpells: {},
        revision: 2,
      },
    });
    const leveled = mergeProgress(clericLv1, 1200, []);
    expect(leveled.level).toBe(2);
    // Mesmo com `leveled.spells` legado atualizado na progressão, o grimório explícito permanece autoritativo
    expect(charges(combatantFromBuild(leveled, { x: 1, y: 1 }))).toEqual([["divine-favor", 1]]);
  });
});
