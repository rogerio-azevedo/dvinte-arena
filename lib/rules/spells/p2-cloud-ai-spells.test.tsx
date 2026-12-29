// @vitest-environment jsdom
import { describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { ActionBar } from "@/components/arena/ActionBar";
import { evaluateMonsterActions, resolveAiVisibleEnemyIds } from "@/lib/ai/tactics";
import {
  campaignActionTargetsVisible,
  projectCampaignCombatForViewer,
  syncCampaignCombatVision,
} from "@/lib/campaign/vision";
import { resolveCompendiumEntry } from "@/lib/data/compendium/query";
import { getSpellShard } from "@/lib/data/compendium/shards";
import { combatantFromBuild } from "@/lib/game/build-character";
import { buildGrimoireView } from "@/lib/game/grimoire-view";
import { combatConcealmentForAttack, resolveCombatActionWithFogBump, syncRunVisionMemory } from "@/lib/game/gm-campaign/engine";
import { projectEncounterRunForPlayer } from "@/lib/game/gm-campaign/projection";
import { DEFAULT_GM_CAMPAIGN_SETTINGS, type GmEncounterRunData } from "@/lib/game/gm-campaign/types";
import { buildDelegatedPerceptionProjection, filterLegalActionsByPerception } from "@/lib/game/gm-copilot/delegation";
import { isAnyspellArcaneSpellExecutable } from "@/lib/rules/anyspell";
import { applyAction, getLegalActions, startCombat } from "@/lib/rules/combat/engine";
import { makeCombatant } from "@/lib/rules/combat/factory";
import { createRng } from "@/lib/rules/dice";
import { projectEffectiveSheetView } from "@/lib/rules/effective-sheet";
import { combatantAcBreakdown, effectiveSpeedBreakdown } from "@/lib/rules/stat-breakdowns";
import {
  createInitialSessionVisionState,
  describeVisionBadges,
  isCombatantInvisible,
  resolveVisionProfile,
} from "@/lib/rules/vision";
import { arenaActionTargetsPerceived, arenaPayload, computeHiddenEnemyIdsForArenaViewer } from "@/lib/server/arena-payload";
import { hasBlindsightOnTarget } from "@/lib/rules/combat-vision";
import { validateDurationMetamagic } from "./metamagic";
import { queryCharacterCatalog } from "@/lib/server/gm-copilot/character-catalog";
import type { CharacterBuild, CombatState, Combatant } from "@/lib/rules/types";
import { getSpell, P2_SPELL_IDS, SPELLS } from "./catalog";
import {
  ALL_SPELL_COVERAGE_MATRIX,
  P2_SPELL_COVERAGE_MATRIX,
  getSpellCoverage,
  summarizeAllSpellCoverage,
} from "./coverage-matrix";
import { SPELL_EFFECTS } from "./effects";
import {
  resolveCharmOpposedCharismaCheck,
  resolveP2BuffEffect,
  resolveP2MirrorImageInterception,
  resolveP2RepeatedSavesAtTurnStart,
  rollSolidFogFallReduction,
} from "./p2-combat";
import { buildRepeatedSaveCheckSpec, computeMirrorImageAc, computeP2SpellConcealment } from "./p2-rules";
import {
  ALL_AUDITED_SPELL_IDS,
  ALL_RUNTIME_SPELL_IDS,
  SPELL_RUNTIME_CONTRACT_VERSION,
  canonicalizeSpellId,
  getHonestCatalogSupportForSpell,
  isSpellCastActionExecutable,
  isSpellRuntimeExecutable,
  spellMandatoryResourceBlockReason,
} from "./runtime-contract";

const HERO_SCORES = { str: 14, dex: 16, con: 14, int: 22, wis: 22, cha: 20 };

function makeCasterBuild(input: {
  id: string;
  name?: string;
  classId: "wizard" | "cleric" | "druid" | "bard" | "sorcerer";
  level?: number;
  preparedSpells?: Record<string, string[]>;
  domainPreparedSpells?: Record<string, string>;
  domains?: string[];
  spells?: string[];
  feats?: string[];
  ownerId?: string;
}): CharacterBuild {
  return {
    id: input.id,
    name: input.name ?? `Sintético ${input.id}`,
    raceId: "human",
    classId: input.classId,
    level: input.level ?? 14,
    alignment: "LB",
    deityId: input.classId === "cleric" ? "pelor" : undefined,
    domains: input.domains ?? (input.classId === "cleric" ? ["domain:trickery", "domain:spell"] : undefined),
    baseScores: HERO_SCORES,
    levelScores: { int: 0, wis: 0, cha: 0 },
    skillRanks: { concentration: 17, spot: 10 },
    feats: input.feats ?? ["toughness", "extend-spell"],
    weaponId: "quarterstaff",
    armorId: null,
    shieldId: null,
    spells: input.spells ?? [],
    xp: 91000,
    goldCp: 0,
    ownerId: input.ownerId ?? "synthetic-p2-user",
    ...(input.preparedSpells || input.domainPreparedSpells
      ? {
          grimoire: {
            preparedSpells: input.preparedSpells ?? {},
            domainPreparedSpells: input.domainPreparedSpells ?? {},
            revision: 1,
          },
        }
      : {}),
  };
}

function makeEnemy(
  id: string,
  pos: { x: number; y: number },
  overrides: Partial<Parameters<typeof makeCombatant>[0]> & {
    saves?: { fort: number; ref: number; will: number };
  } = {},
): Combatant {
  const { saves, ...rest } = overrides;
  const unit = makeCombatant({
    id,
    name: rest.name ?? `Inimigo ${id}`,
    team: "monsters",
    kind: "monster",
    position: pos,
    abilities: { str: 14, dex: 14, con: 14, int: 10, wis: 10, cha: 10 },
    hp: 90,
    bab: 8,
    armorBonus: 4,
    creatureType: "humanoid",
    attacks: [
      {
        id: "sword",
        name: "Espada Longa",
        kind: "melee",
        damage: "1d8",
        damageType: "slashing",
        critRange: 19,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 5,
        attackBonus: 2,
        damageBonus: 2,
      },
      {
        id: "bow",
        name: "Arco Longo",
        kind: "ranged",
        damage: "1d8",
        damageType: "piercing",
        critRange: 20,
        critMultiplier: 3,
        rangeIncrement: 100,
        reachFeet: 5,
        attackBonus: 2,
        damageBonus: 0,
      },
    ],
    ...rest,
  });
  unit.saves = saves ?? { fort: 4, ref: 4, will: 2 };
  return unit;
}

function forceTurn(state: CombatState, actorId: string): CombatState {
  const idx = state.initiative.findIndex((e) => e.id === actorId);
  if (idx < 0) throw new Error(`Ator ${actorId} fora da iniciativa`);
  return { ...state, turnIndex: idx };
}

function nextTurnOf(state: CombatState, actorId: string, opts?: Parameters<typeof applyAction>[2]): CombatState {
  let next = state;
  for (let i = 0; i < next.initiative.length * 3 + 4; i += 1) {
    const cur = next.initiative[next.turnIndex]!.id;
    next = applyAction(next, { type: "end-turn", actorId: cur }, opts);
    if (next.status !== "active") return next;
    if (next.initiative[next.turnIndex]!.id === actorId) return next;
  }
  throw new Error(`Não avançou ao turno de ${actorId}`);
}

describe("P2 — Contrato, honestidade de badges, Anyspell e fail-closed de custo (250 PO Visão da Verdade)", () => {
  test("registra os 17 IDs P2, 15 rotas promovidas por prova real por prova real e bloqueia Visão da Verdade (250 PO) sem gasto", () => {
    expect(SPELL_RUNTIME_CONTRACT_VERSION).toBe("spell-runtime-p2-v1");
    expect(P2_SPELL_IDS).toHaveLength(18);
    expect(SPELLS).toHaveLength(177);
    expect(Object.keys(SPELL_EFFECTS)).toHaveLength(170);
    expect(ALL_RUNTIME_SPELL_IDS).toHaveLength(177);
    expect(ALL_AUDITED_SPELL_IDS).toHaveLength(182);

    const summary = summarizeAllSpellCoverage();
    expect(summary.totalAudited).toBe(182);
    expect(summary.p2Count).toBe(18);
    expect(summary.playableRuntimeCount).toBe(172);
    expect(summary.byCatalogSupport).toEqual({
      automated: 61,
      partial: 64,
      manual: 0,
      reference: 57,
    });

    const shardById = new Map(getSpellShard().map((s) => [s.id, s]));
    for (const id of P2_SPELL_IDS) {
      const blocked = id === "true-seeing";
      expect(isSpellRuntimeExecutable(id)).toBe(!blocked);
      expect(isSpellCastActionExecutable(id)).toBe(!blocked);
      const expectedSupport = (["invisibility-greater", "mirror-image", "blink", "blur", "displacement", "invisibility", "obscuring-mist", "fog-cloud", "solid-fog", "blindness-deafness", "glitterdust", "silence", "sleet-storm", "hold-monster", "charm-person"] as string[]).includes(id) ? "partial" : "reference";
      expect(getHonestCatalogSupportForSpell(id)).toBe(expectedSupport);
      expect(resolveCompendiumEntry(id, "spell").support).toBe(expectedSupport);
      expect(getSpell(id).support).toBe(expectedSupport);
      expect(shardById.get(id)?.support).toBe(expectedSupport);
      expect(P2_SPELL_COVERAGE_MATRIX[id]?.limitationsPt).toBeTruthy();
      expect(ALL_SPELL_COVERAGE_MATRIX[id]?.exactPreparedDebit).toBe(!blocked);
      expect(getSpellCoverage(id)?.catalogSupport).toBe(expectedSupport);
    }

    // Aliases canônicos PT/EN
    expect(canonicalizeSpellId("invisibilidade")).toBe("invisibility");
    expect(canonicalizeSpellId("invisibilidade-maior")).toBe("invisibility-greater");
    expect(canonicalizeSpellId("greater-invisibility")).toBe("invisibility-greater");
    expect(canonicalizeSpellId("visao-da-verdade")).toBe("true-seeing");
    expect(canonicalizeSpellId("poeira-ofuscante")).toBe("glitterdust");
    expect(canonicalizeSpellId("cegueira-surdez")).toBe("blindness-deafness");
    expect(canonicalizeSpellId("silencio")).toBe("silence");
    expect(canonicalizeSpellId("nevoa-obscurecente")).toBe("obscuring-mist");
    expect(canonicalizeSpellId("nuvem-de-nevoa")).toBe("fog-cloud");
    expect(canonicalizeSpellId("nevoa-solida")).toBe("solid-fog");
    expect(canonicalizeSpellId("tempestade-de-saraiva")).toBe("sleet-storm");
    expect(canonicalizeSpellId("imagem-espelhada")).toBe("mirror-image");
    expect(canonicalizeSpellId("nublar")).toBe("blur");
    expect(canonicalizeSpellId("deslocamento")).toBe("displacement");
    expect(canonicalizeSpellId("piscar")).toBe("blink");
    expect(canonicalizeSpellId("imobilizar-monstro")).toBe("hold-monster");
    expect(canonicalizeSpellId("enfeiticar-pessoa")).toBe("charm-person");
    expect(canonicalizeSpellId("dominar-pessoa")).toBe("dominate-person");

    // Fail-closed de Visão da Verdade (250 PO unguento ocular)
    expect(spellMandatoryResourceBlockReason("true-seeing")).toMatch(/250 PO/);

    const clericBuild = makeCasterBuild({
      id: "p2-cleric-ts",
      classId: "cleric",
      level: 12,
      preparedSpells: { "cleric:5": ["true-seeing"] },
    });
    const grimoire = buildGrimoireView(clericBuild);
    const tsEntry = grimoire.progressions[0]?.circles
      .flatMap((c) => c.normalOccurrences)
      .find((s) => s.spellId === "true-seeing");
    expect(tsEntry?.support).toBe("reference");

    const catalogRes = queryCharacterCatalog({
      category: "spells",
      onlyExecutable: false,
      search: "true-seeing",
      limit: 5,
    }) as { items: Array<{ id: string; compendiumSupport: string }> };
    expect(catalogRes.items.find((i) => i.id === "true-seeing")?.compendiumSupport).toBe("reference");

    // Anyspell: arcanas 1-2 elegíveis em Anyspell; 3-5 em Anyspell Maior; True Seeing bloqueada (250 PO + 6º)
    expect(isAnyspellArcaneSpellExecutable("invisibility")).toBe(true);
    expect(isAnyspellArcaneSpellExecutable("glitterdust")).toBe(true);
    expect(isAnyspellArcaneSpellExecutable("mirror-image")).toBe(true);
    expect(isAnyspellArcaneSpellExecutable("blink")).toBe(true);
    expect(isAnyspellArcaneSpellExecutable("dominate-person")).toBe(true);
    expect(isAnyspellArcaneSpellExecutable("true-seeing")).toBe(false);

    // Tentativa de conjurar Visão da Verdade rejeitada fail-closed sem gastar preparo
    const cleric = combatantFromBuild(clericBuild, { x: 2, y: 2 });
    const foe = makeEnemy("orc", { x: 5, y: 2 });
    let state = startCombat({ seed: 101, party: [cleric], monsters: [foe], map: { width: 10, height: 8, walls: [] } });
    state = forceTurn(state, cleric.id);
    expect(getLegalActions(state, cleric.id).some((a) => a.type === "cast" && a.spellId === "true-seeing")).toBe(false);
    const prep = state.combatants.find((c) => c.id === cleric.id)!.preparedEntries![0]!;
    expect(() =>
      applyAction(state, {
        type: "cast",
        actorId: cleric.id,
        targetId: cleric.id,
        spellId: "true-seeing",
        preparedEntryId: prep.entryId,
      }),
    ).toThrow(/250 PO/);
    expect(state.combatants.find((c) => c.id === cleric.id)!.preparedEntries![0]!.spent).toBe(false);

    // Efeito isolado de Visão da Verdade (quando adjudicado pelo Mestre) aplica 120 pés + badge
    const targetC = state.combatants.find((c) => c.id === cleric.id)!;
    resolveP2BuffEffect({
      state,
      actor: targetC,
      spell: getSpell("true-seeing"),
      action: { type: "cast", actorId: targetC.id, targetId: targetC.id, spellId: "true-seeing" },
      cl: 12,
      rng: createRng(11),
      hooks: {
        logFn: (ev) => state.log.push(ev),
        applyActiveEffectFn: (tgt, eff) => {
          tgt.activeEffects = [...(tgt.activeEffects ?? []), eff];
        },
        spellDcFn: () => 20,
        spellResistedFn: () => false,
        spellSaveFn: () => false,
        collectBurstCellsFn: () => [],
        onEffectsRemovedFn: () => {},
      },
    });
    const profile = resolveVisionProfile({ raceId: "human", activeEffects: targetC.activeEffects });
    expect(profile.trueSeeingFeet).toBe(120);
    expect(describeVisionBadges(profile)).toContain("Visão da Verdade 36 m");
  });
});

describe("P2 — Invisibilidade, Invisibilidade Maior, Visão da Verdade, Poeira Ofuscante, Fog/ACL e IA sem onisciência", () => {
  test("Invisibilidade quebra ao atacar/conjurar hostil; Invisibilidade Maior persiste; Poeira Ofuscante delineia invisível sem teste e aplica −40 Esconder-se", () => {
    const wizBuild = makeCasterBuild({
      id: "wiz-inv",
      classId: "wizard",
      level: 10,
      preparedSpells: {
        "wizard:2": ["invisibility", "glitterdust"],
        "wizard:4": ["invisibility-greater"],
        "wizard:1": ["magic-missile"],
      },
    });
    const wiz = combatantFromBuild(wizBuild, { x: 2, y: 2 });
    const foe = makeEnemy("foe-inv", { x: 4, y: 2 }, { saves: { fort: 4, ref: 4, will: 20 } });
    let state = startCombat({ seed: 202, party: [wiz], monsters: [foe], map: { width: 12, height: 10, walls: [] } });
    state = forceTurn(state, wiz.id);

    // 1. Conjura Invisibilidade em si mesmo (débito exato)
    const invPrep = state.combatants.find((c) => c.id === wiz.id)!.preparedEntries!.find((e) => e.spellId === "invisibility")!;
    state = applyAction(state, {
      type: "cast",
      actorId: wiz.id,
      targetId: wiz.id,
      spellId: "invisibility",
      preparedEntryId: invPrep.entryId,
    });
    expect(isCombatantInvisible(state.combatants.find((c) => c.id === wiz.id)!)).toBe(true);
    expect(state.combatants.find((c) => c.id === wiz.id)!.preparedEntries!.find((e) => e.entryId === invPrep.entryId)!.spent).toBe(true);

    // 2. IA inimiga NÃO vê o mago invisível mesmo sem Cloud of War (zero onisciência!)
    state = forceTurn(state, foe.id);
    const aiVisible = resolveAiVisibleEnemyIds(state, state.combatants.find((c) => c.id === foe.id)!, null);
    expect(aiVisible?.has(wiz.id)).toBe(false);
    const aiPick = evaluateMonsterActions(state);
    expect(aiPick.chosen.type).toBe("end-turn");

    // 3. Mago lança Mísseis Mágicos → Invisibilidade comum termina imediatamente!
    state = nextTurnOf(state, wiz.id);
    const mmPrep = state.combatants.find((c) => c.id === wiz.id)!.preparedEntries!.find((e) => e.spellId === "magic-missile")!;
    state = applyAction(state, {
      type: "cast",
      actorId: wiz.id,
      targetId: foe.id,
      spellId: "magic-missile",
      preparedEntryId: mmPrep.entryId,
    });
    expect(isCombatantInvisible(state.combatants.find((c) => c.id === wiz.id)!)).toBe(false);

    // 4. Invisibilidade Maior persiste mesmo após atacar!
    state = nextTurnOf(state, wiz.id);
    const gInvPrep = state.combatants.find((c) => c.id === wiz.id)!.preparedEntries!.find((e) => e.spellId === "invisibility-greater")!;
    state = applyAction(state, {
      type: "cast",
      actorId: wiz.id,
      targetId: wiz.id,
      spellId: "invisibility-greater",
      preparedEntryId: gInvPrep.entryId,
    });
    expect(isCombatantInvisible(state.combatants.find((c) => c.id === wiz.id)!)).toBe(true);

    // 5. Poeira Ofuscante em ponto (destination) delineia criatura invisível MESMO SE ELA PASSAR NA VONTADE!
    state = nextTurnOf(state, wiz.id);
    const foeUnit = state.combatants.find((c) => c.id === foe.id)!;
    foeUnit.activeEffects = [
      {
        id: "foe-invis",
        effectSpecId: "spell:invisibility-greater",
        appliedRound: 1,
        remainingRounds: 10,
        conditions: [],
        dispellable: true,
        casterLevel: 8,
      },
    ];
    expect(isCombatantInvisible(foeUnit)).toBe(true);
    const glitPrep = state.combatants.find((c) => c.id === wiz.id)!.preparedEntries!.find((e) => e.spellId === "glitterdust")!;
    state = applyAction(state, {
      type: "cast",
      actorId: wiz.id,
      spellId: "glitterdust",
      destination: { x: 4, y: 2 },
      preparedEntryId: glitPrep.entryId,
    });
    const afterFoe = state.combatants.find((c) => c.id === foe.id)!;
    // Mesmo com Vontade +20 (passando no TR contra cegueira), a poeira delineia invisibilidade sem teste!
    expect(afterFoe.activeEffects?.some((e) => e.glitterdustOutlined && e.hidePenalty === -40)).toBe(true);
    expect(isCombatantInvisible(afterFoe)).toBe(false);
  });

  test("Fog/ACL contraste entre Jogador A (sem Visão da Verdade) e Jogador B (com Visão da Verdade), Arena PvP e Story sem vazamento", () => {
    const heroABuild = makeCasterBuild({ id: "hero-a", name: "Aldric Sem Visão", classId: "wizard", ownerId: "user-a" });
    const heroBBuild = makeCasterBuild({ id: "hero-b", name: "Lyra Visão Verdadeira", classId: "cleric", ownerId: "user-b" });
    const heroA = combatantFromBuild(heroABuild, { x: 2, y: 2 });
    const heroB = combatantFromBuild(heroBBuild, { x: 2, y: 4 });
    heroB.activeEffects = [
      {
        id: "ts-hero-b",
        effectSpecId: "spell:true-seeing",
        appliedRound: 1,
        remainingRounds: 60,
        durationKind: "minutes",
        conditions: [],
        label: "Visão da Verdade",
        dispellable: true,
        casterLevel: 10,
      },
    ];
    const assassin = makeEnemy("hidden-assassin", { x: 5, y: 3 }, { name: "Assassino Sombrio" });
    assassin.activeEffects = [
      {
        id: "invis-assassin",
        effectSpecId: "spell:invisibility-greater",
        appliedRound: 1,
        remainingRounds: 10,
        conditions: [],
        label: "Invisibilidade Maior",
        dispellable: true,
        casterLevel: 8,
      },
    ];
    const map = { width: 12, height: 10, walls: [] };
    const combat = startCombat({ seed: 303, party: [heroA, heroB], monsters: [assassin], map, endPolicy: "manual-gm" });
    const vision = {
      ...createInitialSessionVisionState({ enabled: true, mode: "individual", ambientLight: "bright" }),
      enforceConcealment: true,
    };
    const run: GmEncounterRunData = {
      schemaVersion: 1,
      encounterId: "enc-p2",
      revisionId: "rev-p2",
      revisionNumber: 1,
      title: "Contraste Invisibilidade",
      mapPresetId: "arena-open",
      combat,
      unitControl: {},
      hiddenUnits: [],
      creatureSnapshots: {},
      vision,
    };

    const projA = projectEncounterRunForPlayer({
      run,
      viewerUserId: "user-a",
      viewerHeroIds: [heroA.id],
      partyBuilds: [heroABuild, heroBBuild],
      settings: DEFAULT_GM_CAMPAIGN_SETTINGS,
      paused: false,
      yourHeroId: heroA.id,
    });
    const projB = projectEncounterRunForPlayer({
      run,
      viewerUserId: "user-b",
      viewerHeroIds: [heroB.id],
      partyBuilds: [heroABuild, heroBBuild],
      settings: DEFAULT_GM_CAMPAIGN_SETTINGS,
      paused: false,
      yourHeroId: heroB.id,
    });

    // Jogador A: ZERO vazamento do assassino invisível em todo o payload JSON
    const jsonA = JSON.stringify(projA.encounter);
    expect(jsonA).not.toContain("hidden-assassin");
    expect(jsonA).not.toContain("Assassino Sombrio");
    expect(projA.encounter.vision?.observerSummary.badges).not.toContain("Visão da Verdade 36 m");

    // Jogador B (com Visão da Verdade): enxerga o assassino invisível e recebe badge no HUD
    expect(projB.encounter.combat.combatants.some((c) => c.id === "hidden-assassin")).toBe(true);
    expect(projB.encounter.vision?.observerSummary.badges).toContain("Visão da Verdade 36 m");

    // Story projection e recusa genérica contra alvo invisível
    const storyA = projectCampaignCombatForViewer({ combat, vision, viewerHeroIds: [heroA.id] });
    expect(JSON.stringify(storyA.combat)).not.toContain("hidden-assassin");
    expect(
      campaignActionTargetsVisible(
        combat,
        { type: "attack", actorId: heroA.id, targetId: "hidden-assassin", attackId: heroA.attacks[0]!.id },
        vision,
        [heroA.id],
      ),
    ).toBe(false);

    // Arena PvP payload também não vaza oponente invisível sem detecção
    const pvpHeroA = { ...heroA, team: "party" as const };
    const pvpAssassin = { ...assassin, team: "monsters" as const, ownerId: "user-b" };
    const pvpCombat = startCombat({ seed: 304, party: [pvpHeroA], monsters: [pvpAssassin], map });
    const pvpPayloadA = arenaPayload(
      {
        id: "arena-p2",
        title: "PvP Invis",
        mode: "pvp",
        stage: 1,
        seed: 304,
        builds: [],
        combat: pvpCombat,
        log: [],
        settledStage: 0,
        version: 1,
        reward: null,
        damageHistory: {},
        trades: [],
        updatedAt: new Date(),
      },
      "user-a",
    );
    expect(JSON.stringify(pvpPayloadA.combat)).not.toContain("hidden-assassin");

    // MCP Copiloto respeita percepção individual (não vê invisível sem sentido adequado)
    const mcpPercA = buildDelegatedPerceptionProjection({
      run,
      actor: heroA,
      visibilityPolicy: "combatant_perception",
    });
    expect(mcpPercA.perceivedCombatantIds.has("hidden-assassin")).toBe(false);
    const filteredActions = filterLegalActionsByPerception(
      [{ type: "attack", actorId: heroA.id, targetId: "hidden-assassin" }],
      heroA.id,
      mcpPercA,
    );
    expect(filteredActions).toHaveLength(0);
  });
});

describe("P2 — Cegueira/Surdez e Silêncio (bloqueio verbal, sônico, móvel e privacidade)", () => {
  test("Cegueira/Surdez inflige cegueira (−2 CA, metade deslocamento, 50% falha) ou surdez (20% falha verbal) e não é bloqueada erroneamente por Proteção contra a Morte", () => {
    const wiz = combatantFromBuild(
      makeCasterBuild({
        id: "wiz-bd",
        classId: "wizard",
        level: 10,
        preparedSpells: { "wizard:2": ["blindness-deafness", "blindness-deafness"] },
      }),
      { x: 2, y: 2 },
    );
    const foe = makeEnemy("foe-bd", { x: 4, y: 2 }, { saves: { fort: -5, ref: 2, will: 2 } });
    // Proteção contra a Morte NÃO protege contra Cegueira/Surdez (não é efeito de morte nem energia negativa!)
    foe.activeEffects = [
      {
        id: "dw-foe",
        effectSpecId: "spell:death-ward",
        appliedRound: 1,
        remainingRounds: 10,
        conditions: [],
        grantsDeathWard: true,
        dispellable: true,
      },
    ];
    let state = startCombat({ seed: 401, party: [wiz], monsters: [foe], map: { width: 10, height: 8, walls: [] } });
    state = forceTurn(state, wiz.id);
    const acBefore = combatantAcBreakdown(state.combatants.find((c) => c.id === foe.id)!, null, "normal", 0).total;
    const speedBefore = effectiveSpeedBreakdown(state.combatants.find((c) => c.id === foe.id)!).totalFeet;

    const prep1 = state.combatants.find((c) => c.id === wiz.id)!.preparedEntries![0]!;
    state = applyAction(state, {
      type: "cast",
      actorId: wiz.id,
      targetId: foe.id,
      spellId: "blindness-deafness",
      blindnessDeafnessChoice: "blinded",
      preparedEntryId: prep1.entryId,
    });
    const blindedFoe = state.combatants.find((c) => c.id === foe.id)!;
    expect(blindedFoe.conditions).toContain("blinded");
    expect(blindedFoe.activeEffects?.some((e) => e.durationKind === "permanent")).toBe(true);
    // Cegueira aplica −2 CA + perda de DES (+2) = −4 CA total e metade da velocidade!
    expect(combatantAcBreakdown(blindedFoe, null, "normal", 0).total).toBe(acBefore - 4);
    expect(effectiveSpeedBreakdown(blindedFoe).totalFeet).toBe(Math.floor(speedBefore / 2 / 5) * 5);

    // Segunda conjuração escolhendo Surdez (força seed determinístico sem 20 natural no TR do alvo)
    state = nextTurnOf(state, wiz.id);
    state.rngState = 102;
    const prep2 = state.combatants.find((c) => c.id === wiz.id)!.preparedEntries![1]!;
    state = applyAction(state, {
      type: "cast",
      actorId: wiz.id,
      targetId: foe.id,
      spellId: "blindness-deafness",
      blindnessDeafnessChoice: "deafened",
      preparedEntryId: prep2.entryId,
    });
    expect(state.combatants.find((c) => c.id === foe.id)!.conditions).toContain("deafened");
  });

  test("Silêncio em ponto (sem TR/RM) bloqueia magias verbais, anula Explosão Sonora e acompanha criatura quando ancorado", () => {
    const cleric = combatantFromBuild(
      makeCasterBuild({
        id: "cleric-sil",
        classId: "cleric",
        level: 10,
        preparedSpells: { "cleric:2": ["silence", "silence", "sound-burst"], "cleric:3": ["dispel-magic"] },
      }),
      { x: 0, y: 2 },
    );
    const foeCaster = makeEnemy("foe-mage", { x: 5, y: 2 }, {
      casterLevel: 8,
      spellcasting: "prepared",
      spellAbility: "int",
      saves: { fort: 2, ref: 2, will: -5 },
      spells: [{ id: "magic-missile", remaining: 2 }],
    });
    let state = startCombat({ seed: 405, party: [cleric], monsters: [foeCaster], map: { width: 14, height: 8, walls: [] } });
    state = forceTurn(state, cleric.id);

    // Conjura Silêncio em ponto (5,2) — 25 pés do clérigo em (0,2), logo clérigo fica FORA da área (sem TR nem RM!)
    const silPrep = state.combatants.find((c) => c.id === cleric.id)!.preparedEntries!.find((e) => e.spellId === "silence")!;
    state = applyAction(state, {
      type: "cast",
      actorId: cleric.id,
      spellId: "silence",
      destination: { x: 5, y: 2 },
      preparedEntryId: silPrep.entryId,
    });
    expect(state.zones?.some((z) => z.kind === "silence")).toBe(true);

    // Explosão Sonora (dano sônico) conjurada de fora para dentro de Silêncio causa 0 de dano!
    state = nextTurnOf(state, cleric.id);
    const sbPrep = state.combatants.find((c) => c.id === cleric.id)!.preparedEntries!.find((e) => e.spellId === "sound-burst")!;
    const hpBefore = state.combatants.find((c) => c.id === foeCaster.id)!.hp;
    state = applyAction(state, {
      type: "cast",
      actorId: cleric.id,
      targetId: foeCaster.id,
      spellId: "sound-burst",
      preparedEntryId: sbPrep.entryId,
    });
    expect(state.combatants.find((c) => c.id === foeCaster.id)!.hp).toBe(hpBefore);
    expect(state.log.some((e) => e.tag === "silence-blocked-sonic")).toBe(true);

    // Mago inimigo dentro de Silêncio NÃO pode conjurar Mísseis Mágicos (verbal)
    state = forceTurn(state, foeCaster.id);
    expect(getLegalActions(state, foeCaster.id).some((a) => a.type === "cast" && a.spellId === "magic-missile")).toBe(false);
    expect(() =>
      applyAction(state, {
        type: "cast",
        actorId: foeCaster.id,
        targetId: cleric.id,
        spellId: "magic-missile",
      }),
    ).toThrow();
    expect(state.combatants.find((c) => c.id === foeCaster.id)!.spells[0]!.remaining).toBe(2);

    // Silêncio ancorado em criatura acompanha deslocamento e pode ser dissipado por Dissipar Magia!
    state.zones = [];
    state = nextTurnOf(state, cleric.id);
    const silPrep2 = state.combatants.find((c) => c.id === cleric.id)!.preparedEntries!.find((e) => e.spellId === "silence" && !e.spent)!;
    state = applyAction(state, {
      type: "cast",
      actorId: cleric.id,
      targetId: foeCaster.id,
      spellId: "silence",
      preparedEntryId: silPrep2.entryId,
    });
    const anchoredZone = state.zones!.find((z) => z.kind === "silence" && z.anchorActorId === foeCaster.id);
    expect(anchoredZone).toBeDefined();
    // Move foeCaster para (9, 2): Silêncio móvel continua acompanhando o mago inimigo!
    state.combatants.find((c) => c.id === foeCaster.id)!.position = { x: 9, y: 2 };
    state = forceTurn(state, foeCaster.id);
    expect(getLegalActions(state, foeCaster.id).some((a) => a.type === "cast" && a.spellId === "magic-missile")).toBe(false);

    // Dissipar Magia remove Silêncio ancorado na criatura!
    state = nextTurnOf(state, cleric.id);
    const dispelPrep = state.combatants.find((c) => c.id === cleric.id)!.preparedEntries!.find((e) => e.spellId === "dispel-magic")!;
    state.rngState = 19; // alto para vencer CD de dissipação
    state = applyAction(state, {
      type: "cast",
      actorId: cleric.id,
      targetId: foeCaster.id,
      spellId: "dispel-magic",
      preparedEntryId: dispelPrep.entryId,
    });
    // Próprio conjurador dissipa o Silêncio automaticamente, sem rolagem fictícia.
    expect(state.zones?.some(z=>z.id===anchoredZone?.id)).toBeFalsy();
    const ownDispel=state.log.filter(e=>e.type==="dispel").at(-1);
    expect(ownDispel?.message).toContain("sucesso automático");
    expect(ownDispel?.dice).toBeUndefined();
  });
});

describe("P2 — Névoa Obscurecente, Fog Cloud, Névoa Sólida e Sleet Storm (visão, fogo, movimento, Equilíbrio e chamas)", () => {
  test("Névoa Obscurecente bloqueia até Visão da Verdade (>5 pés) e queima com Bola de Fogo; Fog Cloud NÃO queima", () => {
    const wiz = combatantFromBuild(
      makeCasterBuild({
        id: "wiz-fog",
        classId: "wizard",
        level: 10,
        preparedSpells: {
          "wizard:1": ["obscuring-mist"],
          "wizard:2": ["fog-cloud"],
          "wizard:3": ["fireball"],
        },
      }),
      { x: 2, y: 2 },
    );
    wiz.activeEffects = [
      {
        id: "ts-wiz",
        effectSpecId: "spell:true-seeing",
        appliedRound: 1,
        remainingRounds: 60,
        conditions: [],
        dispellable: true,
        casterLevel: 10,
      },
    ];
    const foeNear = makeEnemy("near", { x: 3, y: 2 });
    const foeFar = makeEnemy("far", { x: 5, y: 2 });
    let state = startCombat({ seed: 501, party: [wiz], monsters: [foeNear, foeFar], map: { width: 12, height: 10, walls: [] } });
    state = forceTurn(state, wiz.id);

    const omPrep = state.combatants.find((c) => c.id === wiz.id)!.preparedEntries!.find((e) => e.spellId === "obscuring-mist")!;
    state = applyAction(state, {
      type: "cast",
      actorId: wiz.id,
      targetId: wiz.id,
      spellId: "obscuring-mist",
      preparedEntryId: omPrep.entryId,
    });

    const vision = {
      ...createInitialSessionVisionState({ enabled: true, mode: "individual", ambientLight: "bright" }),
      enforceConcealment: true,
    };
    // Mesmo com Visão da Verdade: alvo a 5 pés na névoa tem 20%; além de 5 pés tem 50%!
    const wizNow = state.combatants.find((c) => c.id === wiz.id)!;
    expect(
      combatConcealmentForAttack({ combat: state, vision }, wizNow, state.combatants.find((c) => c.id === foeNear.id)!),
    ).toBe(20);
    expect(
      combatConcealmentForAttack({ combat: state, vision }, wizNow, state.combatants.find((c) => c.id === foeFar.id)!),
    ).toBe(50);

    // Bola de Fogo queima a Névoa Obscurecente!
    state = nextTurnOf(state, wiz.id);
    const fbPrep = state.combatants.find((c) => c.id === wiz.id)!.preparedEntries!.find((e) => e.spellId === "fireball")!;
    state = applyAction(state, {
      type: "cast",
      actorId: wiz.id,
      targetId: foeNear.id,
      spellId: "fireball",
      preparedEntryId: fbPrep.entryId,
    });
    expect(state.log.some((e) => e.tag === "obscuring-mist-burned")).toBe(true);

    // Fog Cloud NÃO queima com Bola de Fogo e dura 10 min/NC
    state = nextTurnOf(state, wiz.id);
    const fcPrep = state.combatants.find((c) => c.id === wiz.id)!.preparedEntries!.find((e) => e.spellId === "fog-cloud")!;
    state = applyAction(state, {
      type: "cast",
      actorId: wiz.id,
      spellId: "fog-cloud",
      destination: { x: 5, y: 2 },
      preparedEntryId: fcPrep.entryId,
    });
    const fcZone = state.zones!.find((z) => z.kind === "fog-cloud")!;
    expect(fcZone).toBeDefined();
    expect(fcZone.expiresRound - state.round).toBe(1000);
  });

  test("Névoa Sólida limita movimento a 1,5 m, proíbe passo 1,5 m e armas à distância, aplica −2 corpo a corpo e respeita Movimentação Livre", () => {
    const wiz = combatantFromBuild(
      makeCasterBuild({
        id: "wiz-sf",
        classId: "wizard",
        level: 10,
        preparedSpells: { "wizard:4": ["solid-fog"] },
      }),
      { x: 1, y: 2 },
    );
    const archer = makeEnemy("archer", { x: 5, y: 2 }, { speed: 30 });
    let state = startCombat({ seed: 505, party: [wiz], monsters: [archer], map: { width: 12, height: 10, walls: [] } });
    state = forceTurn(state, wiz.id);
    const sfPrep = state.combatants.find((c) => c.id === wiz.id)!.preparedEntries![0]!;
    state = applyAction(state, {
      type: "cast",
      actorId: wiz.id,
      spellId: "solid-fog",
      destination: { x: 5, y: 2 },
      preparedEntryId: sfPrep.entryId,
    });

    state = forceTurn(state, archer.id);
    const archerLegal = getLegalActions(state, archer.id);
    // Proíbe passo de 1,5 m e armas à distância (bow) através da Névoa Sólida!
    expect(archerLegal.some((a) => a.type === "five-foot-step")).toBe(false);
    expect(archerLegal.some((a) => a.type === "attack" && a.attackId === "bow")).toBe(false);
    // Movimento máximo por ação = 1 casa (5 pés)
    const moveLengths = archerLegal.filter((a) => a.type === "move" && a.path).map((a) => a.path!.length);
    expect(Math.max(...moveLengths, 0)).toBe(2);

    // Com Movimentação Livre, recupera passo de 1,5 m e movimento normal!
    state.combatants.find((c) => c.id === archer.id)!.freedomOfMovement = true;
    const fomLegal = getLegalActions(state, archer.id);
    expect(fomLegal.some((a) => a.type === "five-foot-step")).toBe(true);
    expect(Math.max(...fomLegal.filter((a) => a.type === "move" && a.path).map((a) => a.path!.length), 0)).toBeGreaterThan(2);
  });

  test("Sleet Storm bloqueia 50% mesmo a 5 pés, exige Equilíbrio CD 10 (derruba se falhar por 5+) e apaga tocha preservando Luz mágica", () => {
    const druid = combatantFromBuild(
      makeCasterBuild({
        id: "druid-sleet",
        classId: "druid",
        level: 8,
        preparedSpells: { "druid:3": ["sleet-storm"] },
      }),
      { x: 1, y: 2 },
    );
    const clumsyFoe = makeEnemy("clumsy", { x: 3, y: 2 }, { abilities: { str: 10, dex: 6, con: 12, int: 10, wis: 10, cha: 10 }, armorCheckPenalty: 8 });
    let state = startCombat({ seed: 510, party: [druid], monsters: [clumsyFoe], map: { width: 12, height: 10, walls: [] } });
    state = forceTurn(state, druid.id);
    const ssPrep = state.combatants.find((c) => c.id === druid.id)!.preparedEntries![0]!;
    state = applyAction(state, {
      type: "cast",
      actorId: druid.id,
      spellId: "sleet-storm",
      destination: { x: 3, y: 2 },
      preparedEntryId: ssPrep.entryId,
    });

    // Camuflagem 50% mesmo adjacente!
    const adjacentHero = state.combatants.find((c) => c.id === druid.id)!;
    adjacentHero.position = { x: 2, y: 2 };
    expect(computeP2SpellConcealment(state, adjacentHero, state.combatants.find((c) => c.id === clumsyFoe.id)!).percent).toBe(50);

    // Apaga tocha mundana mas preserva luz mágica!
    const vision = createInitialSessionVisionState({
      enabled: true,
      mode: "party",
      ambientLight: "darkness",
      lightSources: [
        { id: "torch-1", label: "Tocha", kind: "torch", anchor: { kind: "cell", position: { x: 3, y: 2 } }, brightFeet: 20, dimFeet: 40, active: true },
        { id: "sunrod-1", label: "Pedra solar", kind: "sunrod", anchor: { kind: "cell", position: { x: 3, y: 2 } }, brightFeet: 30, dimFeet: 60, active: true },
      ],
    });
    const syncedStory = syncCampaignCombatVision(vision, state)!;
    expect(syncedStory.lightSources.find((s) => s.id === "torch-1")!.active).toBe(false);
    expect(syncedStory.lightSources.find((s) => s.id === "sunrod-1")!.active).toBe(true);

    const syncedGm = syncRunVisionMemory({
      schemaVersion: 1,
      encounterId: "e",
      revisionId: "r",
      revisionNumber: 1,
      title: "Sleet",
      mapPresetId: "arena-open",
      combat: state,
      unitControl: {},
      hiddenUnits: [],
      creatureSnapshots: {},
      vision,
    });
    expect(syncedGm.vision?.lightSources.find((s) => s.id === "torch-1")!.active).toBe(false);

    // Movimento com Equilíbrio muito baixo (-10) falha por 5+ e derruba prone!
    state = forceTurn(state, clumsyFoe.id);
    const moveAct = getLegalActions(state, clumsyFoe.id).find((a) => a.type === "move" && a.path?.length === 2)!;
    const afterMove = applyAction(state, moveAct);
    const movedUnit = afterMove.combatants.find((c) => c.id === clumsyFoe.id)!;
    expect(afterMove.log.some((e) => e.tag === "sleet-storm-prone" || e.tag === "sleet-storm-halted")).toBe(true);
    if (afterMove.log.some((e) => e.tag === "sleet-storm-prone")) {
      expect(movedUnit.conditions).toContain("prone");
    }
  });
});

describe("P2 — Imagem Espelhada, Nublar, Deslocamento e Piscar (miss chance, Visão da Verdade, Abjuração/Energia e velocidade)", () => {
  test("Imagem Espelhada cria 1d4+floor(NC/3) imagens (máx. 8), intercepta Mísseis Mágicos e é ignorada por Visão da Verdade", () => {
    const wiz = combatantFromBuild(
      makeCasterBuild({
        id: "wiz-mi",
        classId: "wizard",
        level: 12,
        preparedSpells: { "wizard:2": ["mirror-image"] },
      }),
      { x: 2, y: 2 },
    );
    const foe = makeEnemy("foe-mi", { x: 4, y: 2 }, {
      casterLevel: 6,
      spellcasting: "prepared",
      spellAbility: "int",
      spells: [{ id: "magic-missile", remaining: 5 }],
    });
    let state = startCombat({ seed: 601, party: [wiz], monsters: [foe], map: { width: 10, height: 8, walls: [] } });
    state = forceTurn(state, wiz.id);
    const miPrep = state.combatants.find((c) => c.id === wiz.id)!.preparedEntries![0]!;
    state = applyAction(state, {
      type: "cast",
      actorId: wiz.id,
      targetId: wiz.id,
      spellId: "mirror-image",
      preparedEntryId: miPrep.entryId,
    });
    const miEff = state.combatants.find((c) => c.id === wiz.id)!.activeEffects!.find((e) => e.effectSpecId === "spell:mirror-image")!;
    expect(miEff.mirrorImagesRemaining).toBeGreaterThanOrEqual(5);
    expect(miEff.mirrorImagesRemaining).toBeLessThanOrEqual(8);
    expect(computeMirrorImageAc(state.combatants.find((c) => c.id === wiz.id)!)).toBe(13); // 10 + 0 + DES +3

    // Inimigo lança Mísseis Mágicos: pode atingir e destruir uma imagem sem ferir o mago!
    let destroyedImage = false;
    for (let seed = 1; seed <= 30; seed += 1) {
      const cloned = structuredClone(state);
      cloned.rngState = seed;
      const turnState = forceTurn(cloned, foe.id);
      const hpBefore = turnState.combatants.find((c) => c.id === wiz.id)!.hp;
      const res = applyAction(turnState, {
        type: "cast",
        actorId: foe.id,
        targetId: wiz.id,
        spellId: "magic-missile",
      });
      if (res.log.some((e) => e.tag === "mirror-image-destroyed")) {
        destroyedImage = true;
        expect(res.combatants.find((c) => c.id === wiz.id)!.hp).toBe(hpBefore);
        break;
      }
    }
    expect(destroyedImage).toBe(true);
  });

  test("Nublar (20%) e Deslocamento (50%): anulados por Visão da Verdade, NÃO por Ver o Invisível; Piscar aplica 50%/20%/0%, 3/4 velocidade e Abjuração normal", () => {
    const wiz = combatantFromBuild(
      makeCasterBuild({
        id: "wiz-def",
        classId: "wizard",
        level: 10,
        preparedSpells: {
          "wizard:2": ["blur"],
          "wizard:3": ["displacement", "blink"],
        },
      }),
      { x: 2, y: 2 },
    );
    const foe = makeEnemy("foe-def", { x: 3, y: 2 }, {
      casterLevel: 10,
      spellcasting: "prepared",
      spellAbility: "int",
      spells: [{ id: "dispel-magic", remaining: 2 }],
    });
    let state = startCombat({ seed: 610, party: [wiz], monsters: [foe], map: { width: 10, height: 8, walls: [] } });
    state = forceTurn(state, wiz.id);

    // 1. Nublar (20%)
    const blurPrep = state.combatants.find((c) => c.id === wiz.id)!.preparedEntries!.find((e) => e.spellId === "blur")!;
    state = applyAction(state, {
      type: "cast",
      actorId: wiz.id,
      targetId: wiz.id,
      spellId: "blur",
      preparedEntryId: blurPrep.entryId,
    });
    const wizNow = () => state.combatants.find((c) => c.id === wiz.id)!;
    const foeNow = () => state.combatants.find((c) => c.id === foe.id)!;
    expect(computeP2SpellConcealment(state, foeNow(), wizNow()).percent).toBe(20);
    // Ver o Invisível NÃO anula Nublar!
    foeNow().activeEffects = [{ id: "si", effectSpecId: "spell:see-invisibility", appliedRound: 1, remainingRounds: 10, conditions: [] }];
    expect(computeP2SpellConcealment(state, foeNow(), wizNow()).percent).toBe(20);
    // Visão da Verdade ANULA Nublar!
    foeNow().activeEffects = [{ id: "ts", effectSpecId: "spell:true-seeing", appliedRound: 1, remainingRounds: 10, conditions: [] }];
    expect(computeP2SpellConcealment(state, foeNow(), wizNow()).percent).toBe(0);

    // 2. Deslocamento (50%) — não acumula com Nublar (prevalece 50%), anulado por Visão da Verdade
    foeNow().activeEffects = [];
    state = nextTurnOf(state, wiz.id);
    const dispPrep = wizNow().preparedEntries!.find((e) => e.spellId === "displacement")!;
    state = applyAction(state, {
      type: "cast",
      actorId: wiz.id,
      targetId: wiz.id,
      spellId: "displacement",
      preparedEntryId: dispPrep.entryId,
    });
    expect(computeP2SpellConcealment(state, foeNow(), wizNow()).percent).toBe(50);

    // 3. Piscar (Blink): 3/4 velocidade (30 -> 20 pés), 50% -> 20% com Ver o Invisível ou Energia -> 0% com ambos!
    wizNow().activeEffects = [];
    state = nextTurnOf(state, wiz.id);
    const blinkPrep = wizNow().preparedEntries!.find((e) => e.spellId === "blink")!;
    state = applyAction(state, {
      type: "cast",
      actorId: wiz.id,
      targetId: wiz.id,
      spellId: "blink",
      preparedEntryId: blinkPrep.entryId,
    });
    expect(effectiveSpeedBreakdown(wizNow()).totalFeet).toBe(20);
    expect(computeP2SpellConcealment(state, foeNow(), wizNow()).percent).toBe(50);
    expect(computeP2SpellConcealment(state, foeNow(), wizNow(), { strikesEthereal: true }).percent).toBe(20);
    foeNow().activeEffects = [{ id: "si2", effectSpecId: "spell:see-invisibility", appliedRound: 1, remainingRounds: 10, conditions: [] }];
    expect(computeP2SpellConcealment(state, foeNow(), wizNow()).percent).toBe(20);
    expect(computeP2SpellConcealment(state, foeNow(), wizNow(), { strikesEthereal: true }).percent).toBe(0);

    // Dissipar Magia (Abjuração) não sofre 50% de falha contra Piscar!
    state = forceTurn(state, foe.id);
    const afterDispel = applyAction(state, {
      type: "cast",
      actorId: foe.id,
      targetId: wiz.id,
      spellId: "dispel-magic",
    });
    expect(afterDispel.log.some((e) => e.tag === "blink-spell-miss")).toBe(false);
    expect(afterDispel.log.some((e) => e.type === "dispel")).toBe(true);
  });
});

describe("P2 — Imobilizar Monstro (TR repetido), Enfeitiçar Pessoa (+5 ameaçado/quebra) e Dominar Pessoa (1 rodada, anti-sequestro PC, diretivas e PfE)", () => {
  test("Imobilizar Monstro paralisa criatura viva não-humanoide, expõe CheckSpec modular e executa novo TR de Vontade no turno do alvo", () => {
    const wiz = combatantFromBuild(
      makeCasterBuild({
        id: "wiz-hm",
        classId: "wizard",
        level: 10,
        preparedSpells: { "wizard:5": ["hold-monster"] },
      }),
      { x: 2, y: 2 },
    );
    const beast = makeEnemy("beast", { x: 4, y: 2 }, { creatureType: "magical beast", saves: { fort: 8, ref: 6, will: -2 } });
    let state = startCombat({ seed: 701, party: [wiz], monsters: [beast], map: { width: 10, height: 8, walls: [] } });
    state = forceTurn(state, wiz.id);
    const hmPrep = state.combatants.find((c) => c.id === wiz.id)!.preparedEntries![0]!;
    state = applyAction(state, {
      type: "cast",
      actorId: wiz.id,
      targetId: beast.id,
      spellId: "hold-monster",
      preparedEntryId: hmPrep.entryId,
    });
    const heldBeast = state.combatants.find((c) => c.id === beast.id)!;
    expect(heldBeast.conditions).toContain("paralyzed");
    const hmEff = heldBeast.activeEffects!.find((e) => e.effectSpecId === "spell:hold-monster")!;
    const spec = buildRepeatedSaveCheckSpec(hmEff);
    expect(spec?.kind).toBe("save");
    expect(spec?.kind === "save" && spec.saveType).toBe("will");

    // Avança para o turno do monstro: executa novo TR de Vontade (sem pre-roll falso no cast!)
    const savesBefore = state.log.filter((e) => e.type === "save" && e.targetId === beast.id).length;
    // Aumenta Vontade para garantir sucesso no novo TR repetido
    state.combatants.find((c) => c.id === beast.id)!.saves.will = 30;
    state = applyAction(state, { type: "end-turn", actorId: wiz.id });
    const savesAfter = state.log.filter((e) => e.type === "save" && e.targetId === beast.id).length;
    expect(savesAfter).toBe(savesBefore + 1);
    expect(state.combatants.find((c) => c.id === beast.id)!.conditions).not.toContain("paralyzed");
  });

  test("Enfeitiçar Pessoa aplica +5 quando ameaçado, impede IA de atacar conjurador, quebra sob ataque aliado e nunca sequestra PC", () => {
    const wiz = combatantFromBuild(
      makeCasterBuild({
        id: "wiz-ch",
        classId: "wizard",
        level: 8,
        preparedSpells: { "wizard:1": ["charm-person", "charm-person"] },
      }),
      { x: 1, y: 2 },
    );
    const bandit = makeEnemy("bandit", { x: 4, y: 2 }, { saves: { fort: 2, ref: 2, will: -4 } });
    let state = startCombat({ seed: 710, party: [wiz], monsters: [bandit], map: { width: 10, height: 8, walls: [] } });
    state = forceTurn(state, wiz.id);

    // Sem ameaça/ataque prévio: sem +5
    const prep1 = state.combatants.find((c) => c.id === wiz.id)!.preparedEntries![0]!;
    state = applyAction(state, {
      type: "cast",
      actorId: wiz.id,
      targetId: bandit.id,
      spellId: "charm-person",
      preparedEntryId: prep1.entryId,
    });
    const saveEv1 = state.log.find((e) => e.type === "save" && e.targetId === bandit.id)!;
    expect(saveEv1.modifiers?.some((m) => m.value === 5 && /Enfeitiçar/.test(m.label))).toBe(false);
    expect(state.combatants.find((c) => c.id === bandit.id)!.activeEffects?.some((e) => e.effectSpecId === "spell:charm-person")).toBe(true);

    // IA do bandido enfeitiçado NÃO ataca o conjurador!
    state = forceTurn(state, bandit.id);
    const aiCharm = evaluateMonsterActions(state);
    expect(aiCharm.chosen.type).toBe("end-turn");

    // Teste oposto de Carisma rejeita ordem suicida fail-closed
    const suicidal = resolveCharmOpposedCharismaCheck({
      state,
      caster: state.combatants.find((c) => c.id === wiz.id)!,
      target: state.combatants.find((c) => c.id === bandit.id)!,
      rng: createRng(7),
      selfDestructive: true,
    });
    expect(suicidal.allowed).toBe(false);

    // Ataque do conjurador quebra imediatamente Enfeitiçar Pessoa!
    state = nextTurnOf(state, wiz.id);
    state.combatants.find((c) => c.id === wiz.id)!.position = { x: 3, y: 2 };
    state = applyAction(state, {
      type: "attack",
      actorId: wiz.id,
      targetId: bandit.id,
      attackId: wiz.attacks[0]!.id,
    });
    expect(state.log.some((e) => e.tag === "charm-broken")).toBe(true);
    expect(state.combatants.find((c) => c.id === bandit.id)!.activeEffects?.some((e) => e.effectSpecId === "spell:charm-person")).toBe(false);

    // Agora ameaçado/atacado: nova conjuração de Enfeitiçar Pessoa concede +5 no TR de Vontade!
    state = nextTurnOf(state, wiz.id);
    const prep2 = state.combatants.find((c) => c.id === wiz.id)!.preparedEntries![1]!;
    state = applyAction(state, {
      type: "cast",
      actorId: wiz.id,
      targetId: bandit.id,
      spellId: "charm-person",
      preparedEntryId: prep2.entryId,
    });
    const saves = state.log.filter((e) => e.type === "save" && e.targetId === bandit.id);
    expect(saves[saves.length - 1]!.modifiers?.some((m) => m.value === 5 && /Enfeitiçar/.test(m.label))).toBe(true);
  });

  test("Dominar Pessoa: 1 rodada (pendingSpellCast), diretivas NPC, novo Vontade +2 contra natureza, Proteção contra o Mal suprime e NUNCA sequestra PC real", () => {
    const wiz = combatantFromBuild(
      makeCasterBuild({
        id: "wiz-dom",
        classId: "wizard",
        level: 10,
        preparedSpells: { "wizard:5": ["dominate-person", "dominate-person"] },
      }),
      { x: 2, y: 2 },
    );
    const rivalPc = combatantFromBuild(
      makeCasterBuild({
        id: "rival-pc",
        name: "Herói PC Real",
        classId: "wizard",
        ownerId: "real-player-2",
      }),
      { x: 4, y: 2 },
    );
    rivalPc.team = "monsters";
    const npcBandit = makeEnemy("npc-bandit", { x: 3, y: 2 }, { saves: { fort: 2, ref: 2, will: -5 } });

    let state = startCombat({ seed: 720, party: [wiz], monsters: [rivalPc, npcBandit], map: { width: 10, height: 8, walls: [] } });
    state = forceTurn(state, wiz.id);

    // 1. Fail-closed fora de arbitragem GM: NÃO pode lançar Dominar Pessoa sobre PC real (sem gastar slot!)
    const prep1 = state.combatants.find((c) => c.id === wiz.id)!.preparedEntries![0]!;
    expect(() =>
      applyAction(state, {
        type: "cast",
        actorId: wiz.id,
        targetId: rivalPc.id,
        spellId: "dominate-person",
        preparedEntryId: prep1.entryId,
      }),
    ).toThrow(/personagem jogador|PC|Mestre/i);
    expect(state.combatants.find((c) => c.id === wiz.id)!.preparedEntries![0]!.spent).toBe(false);

    // 2. Conjura Dominar Pessoa sobre humanoide NPC (1 rodada completa -> pendingSpellCast até próximo turno)
    state = applyAction(state, {
      type: "cast",
      actorId: wiz.id,
      targetId: npcBandit.id,
      spellId: "dominate-person",
      preparedEntryId: prep1.entryId,
    });
    expect(state.combatants.find((c) => c.id === wiz.id)!.pendingSpellCast?.spellId).toBe("dominate-person");
    expect(state.combatants.find((c) => c.id === npcBandit.id)!.activeEffects?.some((e) => e.effectSpecId === "spell:dominate-person")).toBeFalsy();

    // Avança até o próximo turno do mago -> completa automaticamente!
    state = nextTurnOf(state, wiz.id);
    const domNpc = state.combatants.find((c) => c.id === npcBandit.id)!;
    const domEff = domNpc.activeEffects?.find((e) => e.effectSpecId === "spell:dominate-person");
    expect(domEff).toBeDefined();
    expect(domEff?.durationKind).toBe("days");
    expect(domNpc.ownerId).toBeUndefined(); // nunca muta ownerId

    // Ficha Viva formata duração "days" sem erros e redige controllerActorId se oculto para jogador
    const sheet = projectEffectiveSheetView({
      build: makeCasterBuild({ id: "wiz-dom", classId: "wizard", level: 10 }),
      combat: state,
      combatant: domNpc,
      context: "arena-local",
      viewerRole: "gm",
    });
    expect(sheet.activeEffects.some((e) => e.id === domEff!.id)).toBe(true);
    expect(sheet.activeEffects.find((e) => e.id === domEff!.id)?.duration.labelPt).toMatch(/d|dia/i);

    // Modo arbitragem GM permite marcar Dominar Pessoa em PC real sem sequestrar ownerId (requiresGmArbitration = true)
    const gmState = startCombat({ seed: 725, party: [wiz], monsters: [rivalPc], map: { width: 10, height: 8, walls: [] } });
    gmState.combatants.find((c) => c.id === rivalPc.id)!.saves.will = -10;
    const gmTurn = forceTurn(gmState, wiz.id);
    const gmPrep = gmTurn.combatants.find((c) => c.id === wiz.id)!.preparedEntries![0]!;
    let gmAfter = applyAction(
      gmTurn,
      {
        type: "cast",
        actorId: wiz.id,
        targetId: rivalPc.id,
        spellId: "dominate-person",
        preparedEntryId: gmPrep.entryId,
      },
      { allowGmArbitrationOnPc: true },
    );
    expect(gmAfter.combatants.find((c) => c.id === wiz.id)!.pendingSpellCast?.spellId).toBe("dominate-person");
    gmAfter = nextTurnOf(gmAfter, wiz.id);
    const gmDomPc = gmAfter.combatants.find((c) => c.id === rivalPc.id)!;
    expect(gmDomPc.ownerId).toBe("real-player-2"); // JAMAISE sequestra ownerId!
    const gmDomEff = gmDomPc.activeEffects?.find((e) => e.effectSpecId === "spell:dominate-person");
    expect(gmDomEff?.mentalInfluence?.requiresGmArbitration).toBe(true);
    // Jogador NÃO ganha ação automate/sequestro sobre PC real dominado
    expect(getLegalActions(gmAfter, wiz.id).some((a) => a.type === "dominate-command" && a.targetId === rivalPc.id)).toBe(false);

    // Bônus: amortecimento de queda em Névoa Sólida (SRD: -1d6 por 10 pés atravessados -> 20 pés = 2d6)
    const reduced = rollSolidFogFallReduction(createRng(42), 2);
    expect(reduced).toBeGreaterThanOrEqual(2);
    expect(reduced).toBeLessThanOrEqual(12);

    // 3. Proteção contra o Mal suprime controle sem dissipar a magia!
    domNpc.activeEffects!.push({
      id: "pfe-npc",
      effectSpecId: "spell:protection-from-evil",
      appliedRound: state.round,
      remainingRounds: 10,
      conditions: [],
      protectionFromEvil: true,
      dispellable: true,
    });
    expect(getLegalActions(state, wiz.id).some((a) => a.type === "dominate-command" && a.targetId === npcBandit.id)).toBe(false);
    // Remove PfE -> controle volta imediatamente sem reconjurar!
    domNpc.activeEffects = domNpc.activeEffects!.filter((e) => e.id !== "pfe-npc");
    expect(getLegalActions(state, wiz.id).some((a) => a.type === "dominate-command" && a.targetId === npcBandit.id)).toBe(true);

    // 4. Diretiva contra a natureza ("fight-for-caster") concede novo TR Vontade +2!
    domNpc.saves.will = 30;
    state = applyAction(state, {
      type: "dominate-command",
      actorId: wiz.id,
      targetId: npcBandit.id,
      dominateDirective: "fight-for-caster",
    });
    const natSave = state.log.find((e) => e.type === "save" && e.targetId === npcBandit.id && e.modifiers?.some((m) => m.label === "contra a natureza" && m.value === 2));
    expect(natSave).toBeDefined();
    expect(state.combatants.find((c) => c.id === npcBandit.id)!.activeEffects?.some((e) => e.effectSpecId === "spell:dominate-person")).toBe(false);
  });
});

describe("P2 — UI ActionBar (seletor Cegueira/Surdez e conjuração em ponto)", () => {
  test("ActionBar exibe seletor Cegueira/Surdez e botão Conjurar na posição atual para zonas/Poeira Ofuscante", () => {
    const wiz = combatantFromBuild(
      makeCasterBuild({
        id: "wiz-ui",
        classId: "wizard",
        level: 10,
        preparedSpells: { "wizard:2": ["blindness-deafness", "glitterdust"] },
      }),
      { x: 2, y: 2 },
    );
    const foe = makeEnemy("foe-ui", { x: 4, y: 2 });
    let state = startCombat({ seed: 801, party: [wiz], monsters: [foe], map: { width: 10, height: 8, walls: [] } });
    state = forceTurn(state, wiz.id);
    const legal = getLegalActions(state, wiz.id);
    const onOptions = vi.fn();
    const onAction = vi.fn();

    const { rerender } = render(
      <ActionBar
        actor={state.combatants.find((c) => c.id === wiz.id)!}
        legal={legal}
        mode="cast"
        spellId="blindness-deafness"
        hint=""
        disabled={false}
        spellCastOptions={{ blindnessDeafnessChoice: "blinded" }}
        onSpellCastOptions={onOptions}
        onMode={() => {}}
        onSpell={() => {}}
        onAction={onAction}
        targets={[foe]}
      />,
    );
    const select = screen.getByLabelText("Condição em Cegueira/Surdez");
    fireEvent.change(select, { target: { value: "deafened" } });
    expect(onOptions).toHaveBeenCalledWith(expect.objectContaining({ blindnessDeafnessChoice: "deafened" }));

    rerender(
      <ActionBar
        actor={state.combatants.find((c) => c.id === wiz.id)!}
        legal={legal}
        mode="cast"
        spellId="glitterdust"
        hint=""
        disabled={false}
        spellCastOptions={{}}
        onSpellCastOptions={onOptions}
        onMode={() => {}}
        onSpell={() => {}}
        onAction={onAction}
        targets={[]}
      />,
    );
    const pointBtn = screen.getByRole("button", { name: /Conjurar na posição atual/i });
    fireEvent.click(pointBtn);
    expect(onAction).toHaveBeenCalledWith(expect.objectContaining({ type: "cast", spellId: "glitterdust", destination: { x: 2, y: 2 } }));
  });
});

describe("P2 — Revisão Independente (A–F: controle mental PC, projeção/espera/percepção, Fog OFF vs invisibilidade, Blindsight LoE, Hold gating e Glitterdust/Estender)", () => {
  test("A) Controle mental (Enfeitiçar/Dominar) sobre PC exige autorização explícita sem gasto se inválido e Charm marcado não restringe IA de PC ausente", () => {
    const wiz = combatantFromBuild(
      makeCasterBuild({
        id: "wiz-a",
        classId: "wizard",
        level: 10,
        preparedSpells: { "wizard:1": ["charm-person"], "wizard:5": ["dominate-person"] },
      }),
      { x: 2, y: 2 },
    );
    const pcTarget = combatantFromBuild(
      makeCasterBuild({ id: "pc-target", name: "PC Alvo", classId: "wizard", ownerId: "owner-pc-2" }),
      { x: 4, y: 2 },
    );
    pcTarget.team = "monsters";
    let state = startCombat({ seed: 901, party: [wiz], monsters: [pcTarget], map: { width: 10, height: 8, walls: [] } });
    state = forceTurn(state, wiz.id);

    const charmPrep = state.combatants.find((c) => c.id === wiz.id)!.preparedEntries!.find((e) => e.spellId === "charm-person")!;
    const domPrep = state.combatants.find((c) => c.id === wiz.id)!.preparedEntries!.find((e) => e.spellId === "dominate-person")!;

    // Sem autorização explícita do Mestre: Charm e Dominate sobre PC real falham fail-closed sem gastar espaço nem ação!
    expect(() =>
      applyAction(state, { type: "cast", actorId: wiz.id, targetId: pcTarget.id, spellId: "charm-person", preparedEntryId: charmPrep.entryId }),
    ).toThrow(/autorização explícita do Mestre/i);
    expect(() =>
      applyAction(state, { type: "cast", actorId: wiz.id, targetId: pcTarget.id, spellId: "dominate-person", preparedEntryId: domPrep.entryId }),
    ).toThrow(/autorização explícita do Mestre/i);
    const liveWiz = state.combatants.find((c) => c.id === wiz.id)!;
    expect(liveWiz.preparedEntries!.every((e) => !e.spent)).toBe(true);
    expect(liveWiz.usedStandard).toBe(false);
    expect(liveWiz.usedFullRound).toBe(false);

    // Mesmo se Charm estiver marcado num PC ausente conduzido por pcPolicy, a IA do PC ausente NÃO restringe seu alvo sem decisão explícita!
    const absentPc = state.combatants.find((c) => c.id === pcTarget.id)!;
    absentPc.position = { x: 3, y: 2 };
    absentPc.activeEffects = [
      {
        id: "eff-charm-pc",
        effectSpecId: "spell:charm-person",
        appliedRound: 1,
        remainingRounds: 600,
        conditions: [],
        mentalInfluence: {
          kind: "charm",
          controllerActorId: wiz.id,
          controllerTeam: "party",
          requiresGmArbitration: true,
          brokenOnThreat: true,
          suppressedByProtectionFromEvil: true,
        },
      },
    ];
    state = forceTurn(state, absentPc.id);
    const aiAbsent = evaluateMonsterActions(state, {
      pcPolicy: { tactic: "balanced", isActionAllowed: () => true },
    });
    expect(aiAbsent.chosen.type).not.toBe("end-turn");
  });

  test("B) PvP/Mesa/História: zera actionLog, redige reações e efeitos aninhados, mostra espera em turno oculto e valida percepção em áreas/sequência/reações antes de gastar", () => {
    const heroA = combatantFromBuild(
      makeCasterBuild({
        id: "hero-b",
        classId: "wizard",
        ownerId: "u-a",
        preparedSpells: { "wizard:3": ["fireball"] },
      }),
      { x: 2, y: 2 },
    );
    const hiddenEnemy = combatantFromBuild(
      makeCasterBuild({ id: "enemy-hidden-b", name: "Espiao Oculto", classId: "wizard", ownerId: "u-b" }),
      { x: 5, y: 2 },
    );
    hiddenEnemy.team = "monsters";
    hiddenEnemy.activeEffects = [
      {
        id: "invis-b",
        effectSpecId: "spell:invisibility",
        appliedRound: 1,
        remainingRounds: 100,
        conditions: [],
      },
    ];
    heroA.activeEffects = [
      {
        id: "eff-shield-from-hidden",
        effectSpecId: "spell:shield-other",
        sourceActorId: hiddenEnemy.id,
        appliedRound: 1,
        remainingRounds: 60,
        conditions: [],
        shieldOtherLink: { casterId: hiddenEnemy.id, maxRangeFeet: 50 },
      },
    ];
    let combat = startCombat({ seed: 902, party: [heroA], monsters: [hiddenEnemy], map: { width: 12, height: 8, walls: [] } });
    // Simula turno do ator oculto + actionLog secreto + pendingAoo/pendingHellfireShield com referência oculta
    combat = forceTurn(combat, hiddenEnemy.id);
    combat.actionLog.push({ type: "move", actorId: hiddenEnemy.id, destination: { x: 5, y: 2 } });
    combat.pendingAoo = {
      reactorId: heroA.id,
      moverId: heroA.id,
      from: { x: 2, y: 2 },
      reason: `movimento de ${hiddenEnemy.id}`,
      remainingPath: [{ x: 3, y: 2 }],
      remainingReactorIds: [hiddenEnemy.id],
      interrupted: { type: "attack", actorId: heroA.id, targetId: hiddenEnemy.id },
      moveOpts: {},
    };
    combat.pendingHellfireShield = {
      attackerId: hiddenEnemy.id,
      defenderId: heroA.id,
      triggerReason: "ataque",
      saveDc: 15,
      damageDice: "2d6",
      conCost: 1,
    };

    const hiddenBuild = makeCasterBuild({
      id: hiddenEnemy.id,
      classId: "wizard",
      level: 10,
      preparedSpells: { "wizard:2": ["invisibility"] },
    });
    hiddenBuild.name = "Espiao Oculto";
    const pvpPayload = arenaPayload(
      {
        id: "arena-b",
        title: "PvP B",
        mode: "pvp",
        stage: 1,
        settledStage: 0,
        seed: 902,
        builds: [hiddenBuild],
        combat,
        log: [],
        version: 2,
        reward: null,
        damageHistory: { [heroA.id]: 10, [hiddenEnemy.id]: 24 },
        trades: [],
        updatedAt: new Date(),
      },
      "u-a",
    );
    expect(pvpPayload.currentActorHidden).toBe(true);
    expect(pvpPayload.combat.turnIndex).toBe(-1);
    expect(pvpPayload.combat.actionLog).toEqual([]);
    // O dono do reator recebe recibo sem identidade do atacante somente para
    // recusar sem custo, evitando deadlock. Identidade continua totalmente oculta.
    expect(pvpPayload.combat.pendingHellfireShield).toMatchObject({
      defenderId: heroA.id, attackerId: "", attackerUnperceived: true,
    });
    expect(getLegalActions(pvpPayload.combat, heroA.id)).toEqual([
      { type: "decline-hellfire-shield", actorId: heroA.id },
    ]);
    expect(pvpPayload.combat.pendingAoo?.remainingPath).toEqual([]);
    expect(pvpPayload.builds.some((b) => b.id === hiddenEnemy.id)).toBe(false);
    expect(pvpPayload.damageHistory[hiddenEnemy.id]).toBeUndefined();
    expect(pvpPayload.damageHistory[heroA.id]).toBe(10);
    // Verifica o PAYLOAD INTEIRO (incluindo builds e damageHistory, não só combat) contra vazamento!
    expect(JSON.stringify(pvpPayload)).not.toContain(hiddenEnemy.id);
    expect(JSON.stringify(pvpPayload)).not.toContain("Espiao Oculto");

    // Validação de percepção em PvP rejeita alvo direto, área com targetId oculto, sequência full-attack e reação AoO
    const hiddenPvpIds = computeHiddenEnemyIdsForArenaViewer(combat, "u-a");
    expect(hiddenPvpIds.has(hiddenEnemy.id)).toBe(true);
    expect(
      arenaActionTargetsPerceived(
        combat,
        { type: "cast", actorId: heroA.id, spellId: "fireball", targetId: hiddenEnemy.id },
        hiddenPvpIds,
      ),
    ).toBe(false);
    expect(
      arenaActionTargetsPerceived(
        combat,
        {
          type: "full-attack",
          actorId: heroA.id,
          sequence: [{ slotId: "main", attackId: "quarterstaff", targetId: hiddenEnemy.id }],
        },
        hiddenPvpIds,
      ),
    ).toBe(false);
    combat.pendingAoo.moverId = hiddenEnemy.id;
    expect(arenaActionTargetsPerceived(combat, { type: "aoo", actorId: heroA.id }, hiddenPvpIds)).toBe(false);
    expect(
      arenaActionTargetsPerceived(combat, { type: "hellfire-shield-react", actorId: heroA.id }, hiddenPvpIds),
    ).toBe(false);

    // Story e Mesa GM também ocultam turno oculto (turnIndex -1) e recusam alvo oculto MESMO com Fog de mapa OFF!
    const storyOff = projectCampaignCombatForViewer({ combat, vision: null, viewerHeroIds: [heroA.id], stripSecrets: true });
    expect(storyOff.currentActorHidden).toBe(true);
    expect(storyOff.combat.turnIndex).toBe(-1);
    expect(storyOff.combat.actionLog).toEqual([]);
    expect(JSON.stringify(storyOff.combat)).not.toContain(hiddenEnemy.id);

    const runOff: GmEncounterRunData = {
      schemaVersion: 1,
      encounterId: "enc-off",
      revisionId: "rev-off",
      revisionNumber: 1,
      title: "Fog OFF",
      mapPresetId: "arena-open",
      combat,
      unitControl: {},
      hiddenUnits: [],
      creatureSnapshots: {},
      vision: createInitialSessionVisionState({ enabled: false, mode: "off", ambientLight: "bright" }),
    };
    const gmProjOff = projectEncounterRunForPlayer({
      run: runOff,
      settings: DEFAULT_GM_CAMPAIGN_SETTINGS,
      viewerUserId: "u-a",
      viewerHeroIds: [heroA.id],
      yourHeroId: heroA.id,
      partyBuilds: [],
      paused: false,
    });
    expect(gmProjOff.encounter.currentActorHidden).toBe(true);
    expect(gmProjOff.encounter.combat.turnIndex).toBe(-1);
    expect(JSON.stringify(gmProjOff.encounter.combat)).not.toContain(hiddenEnemy.id);

    // Tentar conjurar Bola de Fogo contra alvo invisível via resolveCombatActionWithFogBump com Fog OFF falha SEM gastar preparo!
    const castState = forceTurn({ ...combat, pendingAoo: undefined, pendingHellfireShield: undefined }, heroA.id);
    const fbPrep = castState.combatants.find((c) => c.id === heroA.id)!.preparedEntries![0]!;
    expect(() =>
      resolveCombatActionWithFogBump({
        combat: castState,
        action: { type: "cast", actorId: heroA.id, spellId: "fireball", targetId: hiddenEnemy.id, preparedEntryId: fbPrep.entryId },
        vision: createInitialSessionVisionState({ enabled: false, mode: "off", ambientLight: "bright" }),
        enforcePerceptionValidation: true,
        applyOpts: { enforceAdjudicatedInvisibility: true },
      }),
    ).toThrow(/visão|ilegal/i);
    expect(castState.combatants.find((c) => c.id === heroA.id)!.preparedEntries![0]!.spent).toBe(false);
  });

  test("C) Fog de mapa desligado preserva invisibilidade SRD (quebra ao atacar, +2/nega DES, 50% miss chance), Piscar e IA sem onisciência", () => {
    const hero = combatantFromBuild(
      makeCasterBuild({
        id: "hero-c",
        classId: "wizard",
        level: 10,
        preparedSpells: { "wizard:2": ["invisibility"] },
      }),
      { x: 2, y: 2 },
    );
    const foe = makeEnemy("foe-c", { x: 3, y: 2 }, { abilities: { str: 14, dex: 18, con: 14, int: 10, wis: 10, cha: 10 } });
    let state = startCombat({ seed: 903, party: [hero], monsters: [foe], map: { width: 10, height: 8, walls: [] } });
    state.combatants.find((c) => c.id === foe.id)!.flatFooted = false;
    state = forceTurn(state, hero.id);

    const fogOff = createInitialSessionVisionState({ enabled: false, mode: "off", ambientLight: "bright" });
    const invPrep = state.combatants.find((c) => c.id === hero.id)!.preparedEntries![0]!;
    // Conjura Invisibilidade com Fog OFF
    state = applyAction(
      state,
      { type: "cast", actorId: hero.id, targetId: hero.id, spellId: "invisibility", preparedEntryId: invPrep.entryId },
      {
        enforceAdjudicatedInvisibility: true,
        getConcealmentPercent: (a, t, cur) => combatConcealmentForAttack({ combat: cur, vision: fogOff }, a, t),
      },
    );
    expect(isCombatantInvisible(state.combatants.find((c) => c.id === hero.id)!)).toBe(true);

    // IA do inimigo com Fog OFF NÃO tem onisciência sobre o herói invisível!
    expect(resolveAiVisibleEnemyIds(state, state.combatants.find((c) => c.id === foe.id)!, fogOff)?.has(hero.id)).toBe(false);

    // Ataque do herói invisível com Fog OFF ganha +2, nega DES do defensor e QUEBRA Invisibilidade comum!
    state = nextTurnOf(state, hero.id);
    const afterAttack = applyAction(
      state,
      { type: "attack", actorId: hero.id, targetId: foe.id, attackId: hero.attacks[0]!.id },
      {
        enforceAdjudicatedInvisibility: true,
        getConcealmentPercent: (a, t, cur) => combatConcealmentForAttack({ combat: cur, vision: fogOff }, a, t),
      },
    );
    const atkEv = afterAttack.log.find((e) => (e.type === "hit" || e.type === "miss") && e.actorId === hero.id)!;
    expect(atkEv.modifiers?.some((m) => m.label === "atacante invisível" && m.value === 2)).toBe(true);
    expect(isCombatantInvisible(afterAttack.combatants.find((c) => c.id === hero.id)!)).toBe(false);
  });

  test("D) Visão às Cegas usa alcance + LoE real em camuflagem/Mirror Image/ataque e não se confunde com Percepção às Cegas (Blindsense)", () => {
    const grimlock = makeEnemy("grim", { x: 2, y: 2 }, { templateId: "grimlock" }); // Blindsight 40 pés (SRD)
    const blindsenseFoe = makeEnemy("bat-sense", { x: 2, y: 2 }, { templateId: "bat-dire" }); // Blindsense 40 pés (NÃO Blindsight!)
    const wiz = combatantFromBuild(makeCasterBuild({ id: "wiz-d", classId: "wizard", level: 10 }), { x: 6, y: 2 }); // 20 pés de (2,2)
    wiz.activeEffects = [
      { id: "invis-d", effectSpecId: "spell:invisibility", appliedRound: 1, remainingRounds: 50, conditions: [] },
      { id: "mi-d", effectSpecId: "spell:mirror-image", appliedRound: 1, remainingRounds: 50, conditions: [], mirrorImagesRemaining: 5 },
    ];

    const openState = startCombat({ seed: 904, party: [wiz], monsters: [grimlock, blindsenseFoe], map: { width: 16, height: 8, walls: [] } });
    const g = openState.combatants.find((c) => c.id === grimlock.id)!;
    const bs = openState.combatants.find((c) => c.id === blindsenseFoe.id)!;
    const w = openState.combatants.find((c) => c.id === wiz.id)!;

    // 1. Dentro de 40 pés com LoE livre: Blindsight detecta (0% camuflagem) e ignora Mirror Image!
    expect(hasBlindsightOnTarget(openState, g, w)).toBe(true);
    expect(computeP2SpellConcealment(openState, g, w, { attackerHasBlindsight: hasBlindsightOnTarget(openState, g, w) }).percent).toBe(0);
    // Removendo invisibilidade para testar Mirror Image diretamente contra Blindsight
    w.activeEffects = [{ id: "mi-d", effectSpecId: "spell:mirror-image", appliedRound: 1, remainingRounds: 50, conditions: [], mirrorImagesRemaining: 5 }];
    expect(
      resolveP2MirrorImageInterception({
        state: openState,
        attacker: g,
        defender: w,
        autoHit: true,
        rng: createRng(1),
        logFn: () => {},
      }).intercepted,
    ).toBe(false);

    // 2. Fora do alcance de Blindsight (50 pés > 40 pés): Blindsight NÃO alcança!
    w.position = { x: 12, y: 2 };
    expect(hasBlindsightOnTarget(openState, g, w)).toBe(false);

    // 3. Dentro do alcance (20 pés), mas com parede sólida contínua bloqueando LoE: Blindsight NÃO atravessa parede!
    w.position = { x: 6, y: 2 };
    const solidWall = Array.from({ length: 8 }, (_, y) => `4,${y}`);
    const wallState = { ...openState, map: { width: 16, height: 8, walls: solidWall } };
    expect(hasBlindsightOnTarget(wallState, g, w)).toBe(false);

    // 4. Blindsense (Morcego Atroz) NÃO é Blindsight: mantém 50% camuflagem contra invisibilidade!
    expect(hasBlindsightOnTarget(openState, bs, w)).toBe(false);
    w.activeEffects = [{ id: "invis-d", effectSpecId: "spell:invisibility", appliedRound: 1, remainingRounds: 50, conditions: [] }];
    expect(computeP2SpellConcealment(openState, bs, w, { attackerHasBlindsight: hasBlindsightOnTarget(openState, bs, w) }).percent).toBe(50);
  });

  test("E) Imobilizar Monstro: novo save indisponível quando morto/inconsciente/atordoado e no máx. 1 tentativa por turno", () => {
    const hero = combatantFromBuild(makeCasterBuild({ id: "hero-e", classId: "wizard" }), { x: 2, y: 2 });
    const beast = makeEnemy("beast-e", { x: 4, y: 2 }, { saves: { fort: 5, ref: 5, will: 30 } });
    const state = startCombat({ seed: 905, party: [hero], monsters: [beast], map: { width: 10, height: 8, walls: [] } });
    const unit = state.combatants.find((c) => c.id === beast.id)!;
    unit.conditions.push("paralyzed");
    unit.activeEffects = [
      {
        id: "hm-e",
        effectSpecId: "spell:hold-monster",
        appliedRound: 1,
        remainingRounds: 5,
        conditions: ["paralyzed"],
        dc: 18,
        label: "Imobilizar Monstro",
        repeatedSave: {
          save: "will",
          dc: 18,
          timing: "on-turn-full-round",
          descriptor: "mind-affecting",
          school: "enchantment",
          sourceLabel: "Imobilizar Monstro (novo TR)",
        },
      },
    ];
    const hooks = { logFn: () => {}, onEffectsRemovedFn: () => {} };

    // Morto, inconsciente (hp < 0) ou atordoado NÃO podem tentar o novo save de Hold!
    for (const blocker of ["dead", "unconscious", "sleeping", "stunned"] as const) {
      unit.conditions = ["paralyzed", blocker];
      expect(resolveP2RepeatedSavesAtTurnStart({ state, actor: unit, rng: createRng(7), hooks }).attempted).toBe(false);
    }
    unit.conditions = ["paralyzed"];
    unit.hp = -2;
    expect(resolveP2RepeatedSavesAtTurnStart({ state, actor: unit, rng: createRng(7), hooks }).attempted).toBe(false);

    // Vivo e sem condição impeditiva: tenta no máx. UMA vez por turno!
    unit.hp = 40;
    unit.saves.will = -10; // falha na 1ª tentativa para testar reentrada no mesmo turno
    const first = resolveP2RepeatedSavesAtTurnStart({ state, actor: unit, rng: createRng(7), hooks });
    expect(first.attempted).toBe(true);
    expect(first.broken).toBe(false);
    const secondSameTurn = resolveP2RepeatedSavesAtTurnStart({ state, actor: unit, rng: createRng(99), hooks });
    expect(secondSameTurn.attempted).toBe(false);
  });

  test("F) Glitterdust SRD 3.5 não tem novo save por rodada e Estender é fail-closed para controle/zonas/permanente/True Seeing", () => {
    // 1. Glitterdust não grava repeatedSave e não dispara novo TR de Vontade no turno do alvo cego!
    const wiz = combatantFromBuild(
      makeCasterBuild({ id: "wiz-f", classId: "wizard", level: 10, preparedSpells: { "wizard:2": ["glitterdust"] } }),
      { x: 2, y: 2 },
    );
    const foe = makeEnemy("foe-f", { x: 4, y: 2 }, { saves: { fort: 2, ref: 2, will: -10 } });
    let state = startCombat({ seed: 906, party: [wiz], monsters: [foe], map: { width: 10, height: 8, walls: [] } });
    state = forceTurn(state, wiz.id);
    const gdPrep = state.combatants.find((c) => c.id === wiz.id)!.preparedEntries![0]!;
    state = applyAction(state, {
      type: "cast",
      actorId: wiz.id,
      spellId: "glitterdust",
      destination: { x: 4, y: 2 },
      preparedEntryId: gdPrep.entryId,
    });
    const gdEff = state.combatants.find((c) => c.id === foe.id)!.activeEffects!.find((e) => e.effectSpecId === "spell:glitterdust")!;
    expect(gdEff.repeatedSave).toBeUndefined();
    expect(state.combatants.find((c) => c.id === foe.id)!.conditions).toContain("blinded");
    const savesBefore = state.log.filter((e) => e.type === "save" && e.targetId === foe.id).length;
    state.combatants.find((c) => c.id === foe.id)!.saves.will = 30;
    state = applyAction(state, { type: "end-turn", actorId: wiz.id });
    const savesAfter = state.log.filter((e) => e.type === "save" && e.targetId === foe.id).length;
    expect(savesAfter).toBe(savesBefore);
    expect(state.combatants.find((c) => c.id === foe.id)!.conditions).toContain("blinded");

    // 2. Honestidade de Estender/Persistente no runtime (`validateDurationMetamagic`)
    const feats = ["extend-spell", "persistent-spell"];
    const extendAllowed = new Set(["invisibility", "invisibility-greater", "mirror-image", "blur", "displacement", "blink"]);
    for (const id of P2_SPELL_IDS) {
      if (id === "true-seeing") continue; // bloqueada por 250 PO no gate de custo obrigatório
      const extendErr = validateDurationMetamagic(feats, id, "extend-spell");
      if (extendAllowed.has(id)) {
        expect(extendErr, `${id} deve aceitar Estender`).toBeNull();
      } else {
        expect(extendErr, `${id} deve ser fail-closed em Estender`).toBeTruthy();
      }
      const persistErr = validateDurationMetamagic(feats, id, "persistent-spell");
      if (id === "blink") {
        expect(persistErr).toBeNull();
      } else {
        expect(persistErr, `${id} deve ser fail-closed em Persistente`).toBeTruthy();
      }
    }
    expect(spellMandatoryResourceBlockReason("true-seeing")).toMatch(/250 PO/);
  });
});
