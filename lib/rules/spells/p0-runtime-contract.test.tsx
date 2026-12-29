// @vitest-environment jsdom
import {getCombatantEquipmentProfile,setCombatantEquipmentProfile} from "../wild-shape-equipment";
import { describe, expect, test } from "vitest";
import { render, screen } from "@testing-library/react";
import { ActionBar } from "@/components/arena/ActionBar";
import { resolveCompendiumEntry } from "@/lib/data/compendium/query";
import { getSpellShard } from "@/lib/data/compendium/shards";
import { combatantFromBuild } from "@/lib/game/build-character";
import { buildGrimoireView } from "@/lib/game/grimoire-view";
import { startTacticalScenarioCombat } from "@/lib/game/arena-session";
import { resolveCampaignActionWithFogBump } from "@/lib/campaign/vision";
import {
  applyAction,
  getLegalActions,
  getSpellOverlay,
  resolvePreparedSceneBuff,
  startCombat,
} from "@/lib/rules/combat/engine";
import { makeCombatant } from "@/lib/rules/combat/factory";
import { spellInfoFromEngineCatalog } from "@/lib/rules/combat/artifact-substitution";
import { isAnyspellArcaneSpellExecutable } from "@/lib/rules/anyspell";
import {
  collectCombatSpellLightSources,
  createInitialSessionVisionState,
  resolveVisionProfile,
} from "@/lib/rules/vision";
import { visionMagicSuppressedAt } from "@/lib/rules/vision-magic";
import { queryCharacterCatalog } from "@/lib/server/gm-copilot/character-catalog";
import type { CharacterBuild, CombatAction, CombatState } from "@/lib/rules/types";
import { effectiveSpellRangeFeet, getSpell, SPELLS } from "./catalog";
import {
  P0_SPELL_COVERAGE_MATRIX,
  getSpellCoverage,
  summarizeP0SpellCoverage,
} from "./coverage-matrix";
import { SPELL_EFFECTS } from "./effects";
import {
  ANYSPELL_PREPARATION_SPELL_IDS,
  NON_PLAYABLE_SPELL_GLOSSARY_IDS,
  P0_ALL_AUDITED_SPELL_IDS,
  P0_ALL_RUNTIME_SPELL_IDS,
  RUNTIME_UNPROMOTED_REFERENCE_SPELL_IDS,
  canonicalizeSpellId,
  getHonestCatalogSupportForSpell,
  isSpellCastActionExecutable,
  isSpellRuntimeExecutable,
} from "./runtime-contract";

const HERO_SCORES = { str: 14, dex: 14, con: 14, int: 20, wis: 20, cha: 20 };

const PREFERRED_TEST_CLASSES = ["wizard", "cleric", "druid", "sorcerer", "bard", "paladin", "ranger"] as const;

function pickCanonicalClassAndCircle(levelsByList: Record<string, number>): {
  classId: string;
  circle: number;
  domain?: string;
} {
  for (const cls of PREFERRED_TEST_CLASSES) {
    if (levelsByList[cls] !== undefined && cls !== "sorcerer" && cls !== "bard") {
      return { classId: cls, circle: levelsByList[cls]! };
    }
  }
  const domEntry = Object.entries(levelsByList).find(([k]) => k.startsWith("domain:"));
  if (domEntry) {
    return { classId: "cleric", circle: domEntry[1], domain: domEntry[0] };
  }
  return { classId: "wizard", circle: 1 };
}

function makeSyntheticPreparedCasterBuild(input: {
  id: string;
  classId: string;
  level?: number;
  preparedSpells?: Record<string, string[]>;
  domainPreparedSpells?: Record<string, string>;
  domains?: string[];
  weaponId?: string;
  alignment?: CharacterBuild["alignment"];
  feats?: string[];
  divineMetamagicFeatId?: string;
}): CharacterBuild {
  return {
    id: input.id,
    name: `Sintético ${input.id}`,
    raceId: "human",
    classId: input.classId,
    level: input.level ?? 20,
    alignment: input.alignment ?? "LB",
    deityId: input.classId === "cleric" ? "pelor" : undefined,
    domains: input.domains ?? (input.classId === "cleric" ? ["domain:sun", "domain:healing"] : undefined),
    baseScores: HERO_SCORES,
    levelScores: { int: 0, wis: 0 },
    skillRanks: { concentration: 20 },
    feats: input.feats ?? ["toughness"],
    ...(input.divineMetamagicFeatId ? { divineMetamagicFeatId: input.divineMetamagicFeatId } : {}),
    weaponId: input.weaponId ?? "quarterstaff",
    armorId: null,
    shieldId: null,
    spells: [],
    xp: 190000,
    goldCp: 0,
    ownerId: "synthetic-qa",
    grimoire: {
      preparedSpells: input.preparedSpells ?? {},
      domainPreparedSpells: input.domainPreparedSpells ?? {},
      revision: 1,
    },
  };
}

function forceTurn(state: CombatState, actorId: string): CombatState {
  const idx = state.initiative.findIndex((entry) => entry.id === actorId);
  if (idx < 0) throw new Error(`Ator ${actorId} fora da iniciativa`);
  return { ...state, turnIndex: idx };
}

function nextTurnOf(state: CombatState, actorId: string): CombatState {
  let next = state;
  for (let i = 0; i < next.initiative.length * 2 + 2; i += 1) {
    const cur = next.initiative[next.turnIndex]!.id;
    next = applyAction(next, { type: "end-turn", actorId: cur });
    const after = next.initiative[next.turnIndex]!.id;
    if (after === actorId && !next.combatants.find((c) => c.id === actorId)?.usedStandard) {
      return next;
    }
  }
  throw new Error(`Não foi possível avançar até novo turno de ${actorId}`);
}

describe("P0 — Contrato único de execução, identidade canônica e cobertura honesta", () => {
  test("reconcilia exatamente os 80 registros P0 sem drift e sem promover badges por mero handler", () => {
    expect(P0_ALL_RUNTIME_SPELL_IDS).toHaveLength(75);
    expect(P0_ALL_AUDITED_SPELL_IDS).toHaveLength(80);
    expect(new Set(P0_ALL_AUDITED_SPELL_IDS).size).toBe(80);
    expect(SPELLS).toHaveLength(177);
    expect(Object.keys(SPELL_EFFECTS)).toHaveLength(170);

    const summary = summarizeP0SpellCoverage();
    expect(summary.totalAuditedP0).toBe(80);
    expect(summary.playableRuntimeCount).toBe(75);
    expect(summary.anyspellPreparationCount).toBe(2);
    expect(summary.nonPlayableGlossaryCount).toBe(3);
    expect(summary.exactPreparedDebitCount).toBe(75);
    expect(summary.variableRangeScalingCount).toBe(23);
    expect(summary.byCatalogSupport).toEqual({
      automated: 61,
      partial: 13,
      manual: 0,
      reference: 6, // 1 runtime não promovido + 2 Anyspell + 3 verbetes
    });
    expect(summary.byRoute).toEqual({
      "spell-effects": 69,
      vision: 5,
      transform: 1,
      "anyspell-preparation": 2,
      "glossary-entry": 3,
      "reference-only": 0,
    });

    const shardById = new Map(getSpellShard().map((s) => [s.id, s]));
    for (const id of P0_ALL_AUDITED_SPELL_IDS) {
      const comp = shardById.get(id);
      expect(comp, `ID ${id} ausente em spells.json`).toBeDefined();
      const matrixEntry = P0_SPELL_COVERAGE_MATRIX[id];
      expect(matrixEntry, `ID ${id} ausente na matriz P0`).toBeDefined();
      expect(matrixEntry!.catalogSupport).toBe(comp!.support);
    }

    // Os registros runtime rotulados Consulta JAMAIS são promovidos por mero handler
    for (const id of RUNTIME_UNPROMOTED_REFERENCE_SPELL_IDS) {
      expect(isSpellRuntimeExecutable(id)).toBe(
        id !== "stoneskin" &&
          id !== "shield-other" &&
          id !== "restoration" &&
          id !== "restoration-greater" &&
          id !== "true-seeing",
      );
      expect(getHonestCatalogSupportForSpell(id)).toBe("reference");
      expect(resolveCompendiumEntry(id, "spell").support).toBe("reference");
      expect(getSpell(id).support).toBe("reference");
      expect(spellInfoFromEngineCatalog(id)?.support).toBe("reference");
      expect(getSpellCoverage(id)?.limitationsPt).toBeTruthy();
    }

    // Anyspell e os 3 verbetes não jogáveis nunca são executáveis como ação genérica de combate
    for (const id of [...ANYSPELL_PREPARATION_SPELL_IDS, ...NON_PLAYABLE_SPELL_GLOSSARY_IDS]) {
      expect(isSpellRuntimeExecutable(id)).toBe(false);
      expect(isSpellCastActionExecutable(id)).toBe(false);
      expect(isAnyspellArcaneSpellExecutable(id)).toBe(false);
    }

    // Verificação de ausência de promoção falsa no Grimório (sem spellSnapshots)
    const build = makeSyntheticPreparedCasterBuild({
      id: "badge-honesty",
      classId: "wizard",
      preparedSpells: {
        "wizard:0": ["light"],
        "wizard:2": ["darkvision", "see-invisibility"],
        "wizard:3": ["fireball", "fly"],
        "wizard:4": ["polymorph"],
      },
    });
    const view = buildGrimoireView(build);
    const byId = new Map(
      view.progressions[0]!.circles.flatMap((c) => c.normalOccurrences).map((o) => [o.spellId, o]),
    );
    expect(byId.get("light")?.support).toBe("partial");
    expect(byId.get("darkvision")?.support).toBe("partial");
    expect(byId.get("see-invisibility")?.support).toBe("partial");
    expect(byId.get("fly")?.support).toBe("partial");
    expect(byId.get("polymorph")?.support).toBe("partial");
    expect(byId.get("fireball")?.support).toBe("partial");

    // Catálogo MCP vê 119 executáveis (75 P0 + 12 P1A + 12 P1B + 16 P2 + 4 R2-B; 5 bloqueadas fail-closed) e mantém compendiumSupport honesto
    const mcpOverview = queryCharacterCatalog({
      category: "overview",
      onlyExecutable: false,
      limit: 20,
    }) as {
      counts?: { spellsExecutable?: number };
    };
    expect(mcpOverview.counts?.spellsExecutable).toBe(167);
    const mcpSpells = queryCharacterCatalog({
      category: "spells",
      onlyExecutable: true,
      search: "darkvision",
      limit: 20,
    }) as {
      items: Array<{ id: string; supportStatus: string; compendiumSupport: string }>;
    };
    const darkvisionItem = mcpSpells.items.find((item) => item.id === "darkvision");
    expect(darkvisionItem).toMatchObject({
      id: "darkvision",
      supportStatus: "executable",
      compendiumSupport: "partial",
    });
  });

  test("preserva namespaces (perícia heal vs magia spell-heal) e resolve aliases sem duplicar slots", () => {
    expect(resolveCompendiumEntry("heal").kind).toBe("skill");
    expect(resolveCompendiumEntry("heal", "spell").id).toBe("spell-heal");
    expect(canonicalizeSpellId("heal")).toBe("spell-heal");
    expect(canonicalizeSpellId("bola-de-fogo")).toBe("fireball");
    expect(canonicalizeSpellId("estacas")).toBe("spikes");
    expect(canonicalizeSpellId("visao-no-escuro")).toBe("darkvision");
    expect(getSpell("heal").id).toBe("spell-heal");
    expect(getSpell("bola-de-fogo").id).toBe("fireball");

    const build = makeSyntheticPreparedCasterBuild({
      id: "alias-no-dup",
      classId: "cleric",
      preparedSpells: { "cleric:6": ["heal"] },
    });
    const cleric = combatantFromBuild(build, { x: 2, y: 2 });
    expect(cleric.preparedEntries).toHaveLength(1);
    expect(cleric.preparedEntries![0]).toMatchObject({
      spellId: "spell-heal",
      executable: true,
      spent: false,
    });
    expect(cleric.spells).toEqual([{ id: "spell-heal", remaining: 1 }]);
  });
});

describe("P0 — Sondagem sintética integral dos 75 registros com débito exato (zero saldo legado)", () => {
  const shardById = new Map(getSpellShard().map((s) => [s.id, s]));

  test("todos os 75 registros executam a partir de 1 ocorrência preparada exata e rejeitam reuso/fallback legado", () => {
    for (const spellId of P0_ALL_RUNTIME_SPELL_IDS) {
      const comp = shardById.get(spellId)!;
      const { classId, circle, domain } = pickCanonicalClassAndCircle(comp.levelsByList);
      const build = makeSyntheticPreparedCasterBuild({
        id: `smoke-${spellId}`,
        classId,
        level: 20,
        domains: domain ? [domain, "domain:sun"] : undefined,
        preparedSpells: domain ? {} : { [`${classId}:${circle}`]: [spellId] },
        domainPreparedSpells: domain ? { [`${classId}:${circle}`]: spellId } : {},
      });
      const caster = combatantFromBuild(build, { x: 4, y: 4 });

      // Invariante P0: com grimório explícito, nenhum default de normalizeSpells vaza para actor.spells
      expect(caster.preparedEntries, `${spellId}: preparedEntries`).toHaveLength(1);
      const prep = caster.preparedEntries![0]!;
      expect(prep.spellId, `${spellId}: canonical spellId`).toBe(spellId);
      expect(prep.executable, `${spellId}: executable`).toBe(true);
      expect(prep.spent, `${spellId}: initial spent`).toBe(false);
      expect(caster.spells, `${spellId}: exact actor.spells sync`).toEqual([
        { id: spellId, remaining: 1 },
      ]);

      const woundedAlly = makeCombatant({
        id: "ally",
        name: "Aliado Ferido",
        team: "party",
        position: { x: 5, y: 4 },
        abilities: HERO_SCORES,
        hp: 50,
        bab: 5,
        attacks: [
          {
            id: "quarterstaff",
            name: "Bordão",
            kind: "melee",
            damage: "1d6",
            damageType: "bludgeoning",
            critRange: 20,
            critMultiplier: 2,
            rangeIncrement: 0,
            reachFeet: 5,
            attackBonus: 0,
            damageBonus: 0,
            woodenWeapon: true,
          },
        ],
      });
      const certified=combatantFromBuild({id:"wood-proof",name:"QA",raceId:"human",classId:"fighter",level:1,alignment:"NB",baseScores:HERO_SCORES,feats:[],skillRanks:{},weaponId:"quarterstaff",armorId:null,shieldId:null,spells:[],xp:0,inventoryInstances:[{instanceId:"wood-one",itemId:"quarterstaff",quantity:1,identified:true,origin:"starting",rulesVersion:"1",boundSlot:"weapon"}]},{x:5,y:4});
      woundedAlly.weaponItemId=certified.weaponItemId;
      woundedAlly.attacks=certified.attacks;
      setCombatantEquipmentProfile(woundedAlly,getCombatantEquipmentProfile(certified));
      woundedAlly.alignment = "LB";
      woundedAlly.hp = 20;
      woundedAlly.conditions = ["shaken"];
      woundedAlly.activeEffects = [
        {
          id: "poison:test",
          effectSpecId: "poison:test",
          sourceActorId: "enemy",
          appliedRound: 1,
          durationRounds: 5,
          remainingRounds: 5,
          conditions: [],
          label: "Veneno de teste",
        },
      ];

      const enemy = makeCombatant({
        id: "enemy",
        name: spellId === "disrupt-undead" ? "Esqueleto Teste" : "Bandido Teste",
        team: "monsters",
        kind: "monster",
        position: { x: 4, y: 5 }, // adjacente (5 pés) para toque/curto/médio/longo, sem ameaça (attacks=[])
        abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
        hp: 400,
        bab: 1,
        creatureType: spellId === "disrupt-undead" ? "Undead" : "Humanoid",
        undead: spellId === "disrupt-undead",
        attacks: [],
      });
      const anchorEnemy = makeCombatant({
        id: "anchor-enemy",
        name: "Âncora de Combate",
        team: "monsters",
        kind: "monster",
        position: { x: 11, y: 11 },
        abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
        hp: 500,
        bab: 1,
        creatureType: "Construct",
        construct: true,
        attacks: [],
      });
      if (spellId === "dispel-magic") {
        enemy.activeEffects = [
          {
            id: "eff-enemy-shield",
            effectSpecId: "spell:shield",
            sourceActorId: "enemy",
            appliedRound: 1,
            durationRounds: 10,
            remainingRounds: 10,
            conditions: [],
            casterLevel: 1,
            dispellable: true,
            shieldBonus: 4,
            label: "Escudo Arcano",
          },
        ];
      }

      let state = startCombat({
        seed: 327,
        party: [caster, woundedAlly],
        monsters: [enemy, anchorEnemy],
        map: { width: 12, height: 12, walls: [] },
      });
      state = forceTurn(state, caster.id);

      const legal = getLegalActions(state, caster.id);
      let chosen: CombatAction | undefined;
      if (spellId === "polymorph") {
        chosen = legal.find(
          (a) =>
            a.type === "transform" &&
            a.transformationSource === "polymorph" &&
            a.preparedEntryId === prep.entryId,
        );
      } else {
        const rawCast = legal.find(
          (a) =>
            a.type === "cast" &&
            a.spellId === spellId &&
            !a.defensive &&
            (a.targetId === enemy.id || a.targetId === woundedAlly.id || a.targetId === caster.id),
        );
        chosen = rawCast ? { ...rawCast, preparedEntryId: prep.entryId } : undefined;
      }

      expect(chosen, `${spellId}: ação legal ausente na fixture P0`).toBeDefined();

      const after = applyAction(state, chosen!);
      const updatedCaster = after.combatants.find((c) => c.id === caster.id)!;
      expect(
        updatedCaster.preparedEntries!.find((e) => e.entryId === prep.entryId)?.spent,
        `${spellId}: ocorrência exata não debitada`,
      ).toBe(true);
      expect(
        updatedCaster.spells.find((s) => s.id === spellId)?.remaining ?? 0,
        `${spellId}: contador sincronizado deve zerar`,
      ).toBe(0);

      // Próximo turno: mesmo se alguém injetar carga legada fantasma em actor.spells,
      // `preparedEntries` autoritativo bloqueia fallback legado!
      const nextRound = nextTurnOf(after, caster.id);
      const tampered = structuredClone(nextRound);
      const tamperedCaster = tampered.combatants.find((c) => c.id === caster.id)!;
      tamperedCaster.spells = [{ id: spellId, remaining: 5 }];

      const legalAfter = getLegalActions(tampered, caster.id);
      expect(
        legalAfter.some((a) =>
          spellId === "polymorph"
            ? a.type === "transform" && a.transformationSource === "polymorph"
            : a.type === "cast" && a.spellId === spellId,
        ),
        `${spellId}: fallback legado indevido após gasto`,
      ).toBe(false);

      expect(
        () => applyAction(tampered, { ...chosen!, preparedEntryId: undefined }),
        `${spellId}: applyAction não deve aceitar saldo legado`,
      ).toThrow();
    }
  });

  test("efeitos de visão/iluminação (Light, Darkness, Daylight, Darkvision, See Invisibility) integram com visão e Campo Antimagia", () => {
    const build = makeSyntheticPreparedCasterBuild({
      id: "vision-wiz",
      classId: "wizard",
      level: 12,
      preparedSpells: {
        "wizard:0": ["light"],
        "wizard:2": ["darkvision", "darkness", "see-invisibility"],
        "wizard:3": ["daylight"],
        "wizard:6": ["antimagic-field"],
      },
    });
    const wiz = combatantFromBuild(build, { x: 3, y: 4 });
    const ally = makeCombatant({
      id: "ally",
      name: "Batedor Humano",
      team: "party",
      raceId: "human",
      position: { x: 4, y: 4 },
      abilities: HERO_SCORES,
      hp: 40,
      bab: 5,
      attacks: [],
    });
    const foe = makeCombatant({
      id: "foe",
      name: "Espreitador",
      team: "monsters",
      kind: "monster",
      position: { x: 10, y: 4 },
      abilities: HERO_SCORES,
      hp: 40,
      bab: 5,
      attacks: [],
    });

    let state = startCombat({
      seed: 410,
      party: [wiz, ally],
      monsters: [foe],
      map: { width: 14, height: 10, walls: [] },
    });
    state = forceTurn(state, wiz.id);

    // 1) Darkvision em aliado humano -> ganha 60 ft darkvision
    const darkvisionEntry = wiz.preparedEntries!.find((e) => e.spellId === "darkvision")!;
    state = applyAction(state, {
      type: "cast",
      actorId: wiz.id,
      spellId: "darkvision",
      targetId: ally.id,
      preparedEntryId: darkvisionEntry.entryId,
    });
    const allyAfterDv = state.combatants.find((c) => c.id === ally.id)!;
    expect(
      resolveVisionProfile({ raceId: allyAfterDv.raceId, activeEffects: allyAfterDv.activeEffects }).darkvisionFeet,
    ).toBe(60);

    // 2) See Invisibility em si mesmo
    state = nextTurnOf(state, wiz.id);
    const seeInvEntry = wiz.preparedEntries!.find((e) => e.spellId === "see-invisibility")!;
    state = applyAction(state, {
      type: "cast",
      actorId: wiz.id,
      spellId: "see-invisibility",
      targetId: wiz.id,
      preparedEntryId: seeInvEntry.entryId,
    });
    const wizAfterSee = state.combatants.find((c) => c.id === wiz.id)!;
    expect(
      resolveVisionProfile({ raceId: wizAfterSee.raceId, activeEffects: wizAfterSee.activeEffects }).seeInvisibility,
    ).toBe(true);

    // 3) Light + Daylight + Darkness geram fontes reais em collectCombatSpellLightSources
    state = nextTurnOf(state, wiz.id);
    state = applyAction(state, {
      type: "cast",
      actorId: wiz.id,
      spellId: "light",
      targetId: ally.id,
      preparedEntryId: wiz.preparedEntries!.find((e) => e.spellId === "light")!.entryId,
    });
    expect(collectCombatSpellLightSources(state).some((s) => s.kind === "spell-light")).toBe(true);

    state = nextTurnOf(state, wiz.id);
    state = applyAction(state, {
      type: "cast",
      actorId: wiz.id,
      spellId: "darkness",
      targetId: ally.id,
      preparedEntryId: wiz.preparedEntries!.find((e) => e.spellId === "darkness")!.entryId,
    });
    expect(collectCombatSpellLightSources(state).some((s) => s.polarity === "darkness")).toBe(true);

    state = nextTurnOf(state, wiz.id);
    state = applyAction(state, {
      type: "cast",
      actorId: wiz.id,
      spellId: "daylight",
      targetId: ally.id,
      preparedEntryId: wiz.preparedEntries!.find((e) => e.spellId === "daylight")!.entryId,
    });
    expect(collectCombatSpellLightSources(state).some((s) => s.kind === "spell-daylight")).toBe(true);

    // 4) Antimagic Field suprime fontes mágicas de luz no aliado adjacente (5 ft <= 10 ft)
    state = nextTurnOf(state, wiz.id);
    state = applyAction(state, {
      type: "cast",
      actorId: wiz.id,
      spellId: "antimagic-field",
      targetId: wiz.id,
      preparedEntryId: wiz.preparedEntries!.find((e) => e.spellId === "antimagic-field")!.entryId,
    });
    expect(visionMagicSuppressedAt(state, state.combatants.find((c) => c.id === ally.id)!)).toBe(true);
    expect(collectCombatSpellLightSources(state)).toHaveLength(0);
  });
});

describe("P0 — Pré-validação de Spikes, casos de cura/energia negativa e alcance variável por NC", () => {
  test("Spikes só aparece em getLegalActions para alvos com arma corpo a corpo de madeira e nunca gasta slot em alvo inválido", () => {
    const build = makeSyntheticPreparedCasterBuild({
      id: "cleric-spikes",
      classId: "cleric",
      level: 10,
      weaponId: "mace", // maça de metal (NÃO madeira)
      preparedSpells: { "cleric:3": ["spikes"] },
    });
    const cleric = combatantFromBuild(build, { x: 4, y: 4 });
    const metalAlly = makeCombatant({
      id: "metal-ally",
      name: "Espadachim",
      team: "party",
      position: { x: 5, y: 4 },
      abilities: HERO_SCORES,
      hp: 40,
      bab: 5,
      attacks: [
        {
          id: "longsword",
          name: "Espada longa",
          kind: "melee",
          damage: "1d8",
          damageType: "slashing",
          critRange: 19,
          critMultiplier: 2,
          rangeIncrement: 0,
          reachFeet: 5,
          attackBonus: 0,
          damageBonus: 0,
        },
      ],
    });
    const woodAlly = makeCombatant({
      id: "wood-ally",
      name: "Guardião do Bordão",
      team: "party",
      position: { x: 4, y: 5 },
      abilities: HERO_SCORES,
      hp: 40,
      bab: 5,
      attacks: [
        {
          id: "quarterstaff",
          name: "Bordão",
          kind: "melee",
          damage: "1d6",
          damageType: "bludgeoning",
          critRange: 20,
          critMultiplier: 2,
          rangeIncrement: 0,
          reachFeet: 5,
          attackBonus: 0,
          damageBonus: 0,
          woodenWeapon: true,
        },
      ],
    });
    const certified=combatantFromBuild({id:"wood-proof",name:"QA",raceId:"human",classId:"fighter",level:1,alignment:"NB",baseScores:HERO_SCORES,feats:[],skillRanks:{},weaponId:"quarterstaff",armorId:null,shieldId:null,spells:[],xp:0,inventoryInstances:[{instanceId:"wood-one",itemId:"quarterstaff",quantity:1,identified:true,origin:"starting",rulesVersion:"1",boundSlot:"weapon"}]},{x:4,y:5});
    woodAlly.weaponItemId=certified.weaponItemId;
    woodAlly.attacks=certified.attacks;
    setCombatantEquipmentProfile(woodAlly,getCombatantEquipmentProfile(certified));
    const foe = makeCombatant({
      id: "foe",
      name: "Alvo",
      team: "monsters",
      kind: "monster",
      position: { x: 10, y: 10 },
      abilities: HERO_SCORES,
      hp: 40,
      bab: 1,
      attacks: [],
    });

    let state = startCombat({
      seed: 501,
      party: [cleric, metalAlly, woodAlly],
      monsters: [foe],
      map: { width: 12, height: 12, walls: [] },
    });
    state = forceTurn(state, cleric.id);

    const spikesTargets = getLegalActions(state, cleric.id)
      .filter((a) => a.type === "cast" && a.spellId === "spikes")
      .map((a) => a.targetId);
    expect(spikesTargets).toEqual(["wood-ally"]);

    // Tentativa forjada no aliado metálico falha com mensagem clara e NÃO consome preparo
    expect(() =>
      applyAction(state, {
        type: "cast",
        actorId: cleric.id,
        spellId: "spikes",
        targetId: "metal-ally",
      }),
    ).toThrow(/madeira/i);
    expect(state.combatants.find((c) => c.id === cleric.id)!.preparedEntries![0]!.spent).toBe(false);

    // Conjuração válida no aliado com bordão gasta exatamente o preparo
    const after = applyAction(state, {
      type: "cast",
      actorId: cleric.id,
      spellId: "spikes",
      targetId: "wood-ally",
      preparedEntryId: cleric.preparedEntries![0]!.entryId,
    });
    expect(after.combatants.find((c) => c.id === cleric.id)!.preparedEntries![0]!.spent).toBe(true);
    expect(
      after.combatants.find((c) => c.id === "wood-ally")!.activeEffects?.some((e) => e.effectSpecId === "spell:spikes"),
    ).toBe(true);
  });

  test("Curas rejeitam aliado morto-vivo/construto, ferem morto-vivo inimigo (Cura Completa mantém mín. 1 PV) e Infligir respeita construto/morto-vivo", () => {
    const build = makeSyntheticPreparedCasterBuild({
      id: "cleric-energy",
      classId: "cleric",
      level: 15,
      preparedSpells: {
        "cleric:1": ["cure-light-wounds", "inflict-light-wounds"],
        "cleric:6": ["spell-heal"],
      },
    });
    const cleric = combatantFromBuild(build, { x: 4, y: 4 });
    const livingAlly = makeCombatant({
      id: "living-ally",
      name: "Aliado Vivo",
      team: "party",
      position: { x: 3, y: 4 },
      abilities: HERO_SCORES,
      hp: 60,
      bab: 5,
      attacks: [],
    });
    livingAlly.hp = 20;
    const undeadAlly = makeCombatant({
      id: "undead-ally",
      name: "Esqueleto Aliado",
      team: "party",
      position: { x: 5, y: 4 },
      abilities: HERO_SCORES,
      hp: 40,
      bab: 5,
      undead: true,
      creatureType: "Undead",
      attacks: [],
    });
    undeadAlly.hp = 15;
    const constructAlly = makeCombatant({
      id: "construct-ally",
      name: "Golem Aliado",
      team: "party",
      position: { x: 4, y: 3 },
      abilities: HERO_SCORES,
      hp: 80,
      bab: 5,
      construct: true,
      creatureType: "Construct",
      attacks: [],
    });
    constructAlly.hp = 40;
    const undeadEnemy = makeCombatant({
      id: "undead-enemy",
      name: "Múmia Inimiga",
      team: "monsters",
      kind: "monster",
      position: { x: 4, y: 5 },
      abilities: { str: 10, dex: 1, con: 10, int: 10, wis: 1, cha: 10 },
      hp: 60,
      bab: 1,
      undead: true,
      creatureType: "Undead",
      attacks: [],
    });
    const constructEnemy = makeCombatant({
      id: "construct-enemy",
      name: "Construto Inimigo",
      team: "monsters",
      kind: "monster",
      position: { x: 3, y: 5 },
      abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
      hp: 60,
      bab: 1,
      construct: true,
      creatureType: "Construct",
      attacks: [],
    });

    let state = startCombat({
      seed: 707,
      party: [cleric, livingAlly, undeadAlly, constructAlly],
      monsters: [undeadEnemy, constructEnemy],
      map: { width: 12, height: 12, walls: [] },
    });
    state = forceTurn(state, cleric.id);

    const legal = getLegalActions(state, cleric.id);
    const clwTargets = legal
      .filter((a) => a.type === "cast" && a.spellId === "cure-light-wounds")
      .map((a) => a.targetId);
    expect(clwTargets).toContain(cleric.id);
    expect(clwTargets).toContain("living-ally");
    expect(clwTargets).toContain("undead-enemy");
    expect(clwTargets).not.toContain("undead-ally");
    expect(clwTargets).not.toContain("construct-ally");
    expect(clwTargets).not.toContain("construct-enemy");

    // Rejeições diretas sem gastar slot
    expect(() =>
      applyAction(state, {
        type: "cast",
        actorId: cleric.id,
        spellId: "cure-light-wounds",
        targetId: "construct-ally",
      }),
    ).toThrow(/construto/i);
    expect(() =>
      applyAction(state, {
        type: "cast",
        actorId: cleric.id,
        spellId: "cure-light-wounds",
        targetId: "undead-ally",
      }),
    ).toThrow(/mortos-vivos/i);

    // Cura Completa (150 PV de energia positiva em NC 15) contra morto-vivo inimigo de 60 PV:
    // SRD 3.5: não pode reduzir PV do morto-vivo abaixo de 1!
    let hitState: CombatState | null = null;
    for (let seed = 1; seed <= 30; seed += 1) {
      const attemptState = structuredClone(state);
      attemptState.seed = seed;
      const res = applyAction(attemptState, {
        type: "cast",
        actorId: cleric.id,
        spellId: "spell-heal",
        targetId: "undead-enemy",
      });
      if (res.log.some((e) => e.type === "hit" && e.targetId === "undead-enemy")) {
        hitState = res;
        break;
      }
    }
    expect(hitState).not.toBeNull();
    const mummyAfter = hitState!.combatants.find((c) => c.id === "undead-enemy")!;
    expect(mummyAfter.hp).toBeGreaterThanOrEqual(1);
    expect(mummyAfter.hp).toBeLessThan(60);

    // Infligir Ferimentos Leves em construto inimigo: 0 de dano (imune à energia negativa)
    const afterInflictConstruct = applyAction(state, {
      type: "cast",
      actorId: cleric.id,
      spellId: "inflict-light-wounds",
      targetId: "construct-enemy",
    });
    expect(afterInflictConstruct.combatants.find((c) => c.id === "construct-enemy")!.hp).toBe(60);

    // Infligir Ferimentos Leves em morto-vivo aliado: cura em vez de ferir (SRD 3.5)
    const afterInflictUndead = applyAction(state, {
      type: "cast",
      actorId: cleric.id,
      spellId: "inflict-light-wounds",
      targetId: "undead-ally",
    });
    expect(afterInflictUndead.combatants.find((c) => c.id === "undead-ally")!.hp).toBeGreaterThan(15);
  });

  test("alcance variável por NC (Curto, Médio, Longo) escala corretamente em getLegalActions, getSpellOverlay e applyAction", () => {
    // Fórmulas SRD 3.5 puras
    expect(effectiveSpellRangeFeet(getSpell("scorching-ray"), 1)).toBe(25);
    expect(effectiveSpellRangeFeet(getSpell("scorching-ray"), 4)).toBe(35);
    expect(effectiveSpellRangeFeet(getSpell("scorching-ray"), 10)).toBe(50);
    expect(effectiveSpellRangeFeet(getSpell("feather-fall"), 6)).toBe(40);
    expect(effectiveSpellRangeFeet(getSpell("magic-missile"), 1)).toBe(110);
    expect(effectiveSpellRangeFeet(getSpell("magic-missile"), 10)).toBe(200);
    expect(effectiveSpellRangeFeet(getSpell("fireball"), 1)).toBe(440);
    expect(effectiveSpellRangeFeet(getSpell("fireball"), 10)).toBe(800);
    // Cones/linhas permanecem fixos
    expect(effectiveSpellRangeFeet(getSpell("burning-hands"), 20)).toBe(15);
    expect(effectiveSpellRangeFeet(getSpell("lightning-bolt"), 20)).toBe(120);

    const makeRangeFixture = (cl: number, enemyX: number) => {
      const wizBuild = makeSyntheticPreparedCasterBuild({
        id: `wiz-cl-${cl}`,
        classId: "wizard",
        level: cl,
        preparedSpells: { "wizard:2": ["scorching-ray"] },
      });
      const wiz = combatantFromBuild(wizBuild, { x: 1, y: 2 });
      const foe = makeCombatant({
        id: "foe",
        name: "Alvo Distante",
        team: "monsters",
        kind: "monster",
        position: { x: enemyX, y: 2 },
        abilities: HERO_SCORES,
        hp: 40,
        bab: 1,
        attacks: [],
      });
      const st = startCombat({
        seed: 808,
        party: [wiz],
        monsters: [foe],
        map: { width: 20, height: 6, walls: [] },
      });
      return { state: forceTurn(st, wiz.id), wizId: wiz.id };
    };

    // Distância = (8 - 1) * 5 = 35 pés:
    // - NC 3 (Curto = 30 pés): fora do alcance!
    const low = makeRangeFixture(3, 8);
    expect(getLegalActions(low.state, low.wizId).some((a) => a.spellId === "scorching-ray")).toBe(false);
    expect(getSpellOverlay(low.state, low.wizId, "scorching-ray").some((p) => p.x === 8 && p.y === 2)).toBe(false);

    // - NC 4 (Curto = 35 pés): dentro do alcance!
    const mid = makeRangeFixture(4, 8);
    expect(getLegalActions(mid.state, mid.wizId).some((a) => a.spellId === "scorching-ray")).toBe(true);
    expect(getSpellOverlay(mid.state, mid.wizId, "scorching-ray").some((p) => p.x === 8 && p.y === 2)).toBe(true);
    const castRes = applyAction(mid.state, {
      type: "cast",
      actorId: mid.wizId,
      spellId: "scorching-ray",
      targetId: "foe",
    });
    expect(castRes.combatants.find((c) => c.id === mid.wizId)!.preparedEntries![0]!.spent).toBe(true);
  });

  test("preserva whitelist estrita de scene_cast_buff, Fog of War negativo e ActionBar UI (Polymorph normal + Spikes)", () => {
    // 1) scene_cast_buff continua bloqueando magias não homologadas em exploração (light, spikes, fly)
    const clericBuild = makeSyntheticPreparedCasterBuild({
      id: "scene-cleric",
      classId: "cleric",
      level: 10,
      preparedSpells: { "cleric:0": ["light"], "cleric:1": ["divine-favor"], "cleric:3": ["spikes"] },
    });
    const cleric = combatantFromBuild(clericBuild, { x: 2, y: 2 });
    const lightEntry = cleric.preparedEntries!.find((e) => e.spellId === "light")!;
    const spikesEntry = cleric.preparedEntries!.find((e) => e.spellId === "spikes")!;
    const favorEntry = cleric.preparedEntries!.find((e) => e.spellId === "divine-favor")!;
    expect(() =>
      resolvePreparedSceneBuff({
        map: { width: 10, height: 10, walls: [] },
        party: [cleric],
        actorId: cleric.id,
        targetId: cleric.id,
        preparedEntryId: lightEntry.entryId,
        seed: 91,
        elapsedRounds: 0,
      }),
    ).toThrow(/pré-buff/i);
    expect(() =>
      resolvePreparedSceneBuff({
        map: { width: 10, height: 10, walls: [] },
        party: [cleric],
        actorId: cleric.id,
        targetId: cleric.id,
        preparedEntryId: spikesEntry.entryId,
        seed: 91,
        elapsedRounds: 0,
      }),
    ).toThrow(/pré-buff/i);
    const okScene = resolvePreparedSceneBuff({
      map: { width: 10, height: 10, walls: [] },
      party: [cleric],
      actorId: cleric.id,
      targetId: cleric.id,
      preparedEntryId: favorEntry.entryId,
      seed: 91,
      elapsedRounds: 0,
    });
    expect(okScene.party[0]!.preparedEntries!.find((e) => e.entryId === favorEntry.entryId)?.spent).toBe(true);

    // 2) Fog of War / História: inimigo atrás de parede opaca não recebe magia mesmo dentro do alcance escalado
    const wizBuild = makeSyntheticPreparedCasterBuild({
      id: "fog-wiz",
      classId: "wizard",
      level: 10,
      preparedSpells: { "wizard:1": ["magic-missile"], "wizard:4": ["polymorph"] },
    });
    const wiz = combatantFromBuild(wizBuild, { x: 1, y: 2 });
    const hiddenFoe = makeCombatant({
      id: "hidden-foe",
      name: "Oculto",
      team: "monsters",
      kind: "monster",
      position: { x: 5, y: 2 },
      abilities: HERO_SCORES,
      hp: 30,
      bab: 1,
      attacks: [],
    });
    const fogCombat = forceTurn(
      startCombat({
        seed: 909,
        party: [wiz],
        monsters: [hiddenFoe],
        map: { width: 12, height: 6, walls: ["3,1", "3,2", "3,3"] },
      }),
      wiz.id,
    );
    expect(() =>
      resolveCampaignActionWithFogBump({
        combat: fogCombat,
        action: { type: "cast", actorId: wiz.id, spellId: "magic-missile", targetId: "hidden-foe" },
        vision: {
          ...createInitialSessionVisionState({
            enabled: true,
            mode: "individual",
            ambientLight: "darkness",
          }),
          enforceConcealment: true,
        },
        viewerHeroIds: [wiz.id],
      }),
    ).toThrow("Ação indisponível para o estado atual.");

    // 3) Arena Local (startTacticalScenarioCombat) com magias de visão/voo/polymorph
    const arenaSession = startTacticalScenarioCombat({
      scenarioId: "wolf-pack",
      builds: [wizBuild],
      seed: 99,
      autoMonsters: false,
    });
    const arenaWiz = arenaSession.combat.combatants.find((c) => c.id === wizBuild.id)!;
    expect(arenaWiz.preparedEntries?.every((e) => e.executable)).toBe(true);

    // 4) ActionBar reconhece Metamorfose preparada normal (com preparedEntryId exato) como disponível!
    const wizActor = fogCombat.combatants.find((c) => c.id === wiz.id)!;
    const legalActions = getLegalActions(fogCombat, wiz.id);
    expect(
      legalActions.some(
        (a) =>
          a.type === "transform" &&
          a.transformationSource === "polymorph" &&
          a.preparedEntryId === wizActor.preparedEntries!.find((e) => e.spellId === "polymorph")!.entryId,
      ),
    ).toBe(true);
    const { container } = render(
      <ActionBar
        actor={wizActor}
        legal={legalActions}
        hint="Selecione uma ação"
        mode="move"
        spellId={null}
        onMode={() => {}}
        onSpell={() => {}}
        onAction={() => {}}
        disabled={false}
      />,
    );
    expect(screen.getByRole("button", { name: /Magia/i })).toBeTruthy();
    expect(container).toBeTruthy();
  });
});
