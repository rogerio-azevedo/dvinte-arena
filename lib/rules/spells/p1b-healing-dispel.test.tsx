import {createInteractiveRollsState} from "../interactive-rolls/core";
import {authorizeRollResolution,projectInteractiveRollsForViewer} from "../interactive-rolls/projection";
// @vitest-environment jsdom
import { render, screen, fireEvent } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";
import { ActionBar } from "@/components/arena/ActionBar";
import { SceneBuffPanel } from "@/components/gm-campaign/SceneBuffPanel";
import { PreparedCircleCard } from "@/components/sheet/grimoire/PreparedCircleCard";
import { projectCampaignCombatForViewer, resolveCampaignActionWithFogBump } from "@/lib/campaign/vision";
import { projectCombatForPlayer } from "@/lib/game/gm-campaign/projection";
import { DEFAULT_GM_CAMPAIGN_SETTINGS } from "@/lib/game/gm-campaign/types";
import { filterLegalActionsByPerception, matchActionAgainstLegal } from "@/lib/game/gm-copilot/delegation";
import { resolveCompendiumEntry } from "@/lib/data/compendium";
import { SPELL_DOMAIN_GM_APPROVAL_ID } from "@/lib/data/compendium/glossary";
import { getSpellShard } from "@/lib/data/compendium/shards";
import { combatantFromBuild } from "@/lib/game/build-character";
import {
  advanceHeroVitalsGameTime,
  applyHeroVitalsToCombatant,
  extractHeroVitals,
  resolveCombatActionWithFogBump,
} from "@/lib/game/gm-campaign/engine";
import { buildGrimoireView } from "@/lib/game/grimoire-view";
import { queryCharacterCatalog } from "@/lib/server/gm-copilot/character-catalog";
import { applyCombatantAbilityDamage, applyCombatantAbilityDrain, effectiveAbilityScoreDetailed } from "../ability-damage";
import {
  anyspellDomainEntryId,
  validateAnyspellPreparation,
} from "../anyspell";
import { effectiveSaveBreakdownDetailed } from "../checks";
import {
  applyAction,
  expirePendingRolls,
  getLegalActions,
  resolvePreparedSceneBuff,
  startCombat,
} from "../combat/engine";
import { makeCombatant } from "../combat/factory";
import { createRng } from "../dice";
import { applyTransformationToCombatant } from "../transformation";
import { projectEffectiveSheetView } from "../effective-sheet";
import { LONG_REST_SECONDS } from "../effect-duration";
import { effectiveAttackProfileBreakdown, effectiveSpeedBreakdown } from "../stat-breakdowns";
import type { CharacterBuild, CombatAction, CombatState, Combatant } from "../types";
import { createInitialSessionVisionState } from "../vision";
import { getSpell, P1B_SPELL_IDS, SPELLS } from "./catalog";
import { resolveClericCureConversion } from "./cleric-cure-conversion";
import {
  ALL_SPELL_COVERAGE_MATRIX,
  P1B_SPELL_COVERAGE_MATRIX,
  getSpellCoverage,
  summarizeAllSpellCoverage,
} from "./coverage-matrix";
import { SPELL_EFFECTS } from "./effects";
import { validateDivineMetamagic, validateDurationMetamagic, validateSceneBuffEntry } from "./metamagic";
import { resolveP1bRestorationEffect } from "./p1b-combat";
import {
  activeNegativeLevels,
  applyNegativeLevels,
  effectiveSpellResistance,
} from "./p1b-rules";
import {
  ALL_AUDITED_SPELL_IDS,
  ALL_RUNTIME_SPELL_IDS,
  canonicalizeSpellId,
  getHonestCatalogSupportForSpell,
  isSpellCastActionExecutable,
  isSpellRuntimeExecutable,
  spellMandatoryResourceBlockReason,
} from "./runtime-contract";

const HERO_SCORES = { str: 16, dex: 14, con: 14, int: 16, wis: 22, cha: 18 };
const OPEN_MAP = { width: 24, height: 24, walls: [] as string[] };

function makeCasterBuild(opts: {
  id: string;
  classId: "cleric" | "druid" | "wizard" | "bard" | "paladin";
  level?: number;
  domains?: string[];
  preparedSpells?: Record<string, string[]>;
  domainPreparedSpells?: Record<string, string>;
  feats?: string[];
  divineMetamagicFeatId?: string;
}): CharacterBuild {
  const level = opts.level ?? 18;
  return {
    id: opts.id,
    name: `Sintético ${opts.id}`,
    raceId: "human",
    classId: opts.classId,
    level,
    alignment: "LB",
    deityId: opts.classId === "cleric" ? "pelor" : undefined,
    domains: opts.domains ?? (opts.classId === "cleric" ? ["domain:healing", "domain:protection"] : undefined),
    baseScores: HERO_SCORES,
    levelScores: { wis: 0 },
    skillRanks: { concentration: level + 3 },
    feats: opts.feats ?? ["toughness", "extend-spell", "persistent-spell", "divine-metamagic"],
    divineMetamagicFeatId: opts.divineMetamagicFeatId ?? "extend-spell",
    weaponId: "mace",
    armorId: null,
    shieldId: null,
    spells: [],
    xp: 153000,
    goldCp: 0,
    grimoire: {
      preparedSpells: opts.preparedSpells ?? {},
      domainPreparedSpells: opts.domainPreparedSpells ?? {},
      revision: 1,
    },
  };
}

function makeAlly(id: string, name: string, pos: { x: number; y: number }, extra?: Partial<Combatant>): Combatant {
  const c = makeCombatant({
    id,
    name,
    team: "party",
    position: pos,
    abilities: HERO_SCORES,
    hp: 120,
    bab: 10,
    attacks: [
      {
        id: "longsword",
        name: "Espada Longa",
        kind: "melee",
        damage: "1d8",
        damageType: "slashing",
        critRange: 19,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 5,
        attackBonus: 1,
        damageBonus: 1,
      },
    ],
  });
  Object.assign(c, extra);
  return c;
}

function makeEnemy(id: string, name: string, pos: { x: number; y: number }, extra?: Partial<Combatant>): Combatant {
  const c = makeCombatant({
    id,
    name,
    team: "monsters",
    position: pos,
    abilities: { str: 14, dex: 12, con: 14, int: 10, wis: 10, cha: 10 },
    hp: 100,
    bab: 8,
    attacks: [
      {
        id: "claw",
        name: "Garra",
        kind: "natural",
        damage: "1d6",
        damageType: "slashing",
        critRange: 20,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 5,
        attackBonus: 2,
        damageBonus: 2,
      },
    ],
  });
  Object.assign(c, extra);
  return c;
}

function forceTurn(state: CombatState, actorId: string): CombatState {
  const idx = state.initiative.findIndex((entry) => entry.id === actorId);
  if (idx < 0) throw new Error(`Actor ${actorId} not in initiative`);
  return { ...state, turnIndex: idx };
}

function advanceUntilActorTurn(state: CombatState, actorId: string): CombatState {
  let next = state;
  for (let i = 0; i < next.initiative.length * 2 + 4; i += 1) {
    const cur = next.initiative[next.turnIndex]!.id;
    next = applyAction(next, { type: "end-turn", actorId: cur });
    if (next.status !== "active") break;
    if (next.initiative[next.turnIndex]!.id === actorId) return next;
  }
  return next;
}

describe("P1B — Contrato, honestidade de badges e fail-closed de recursos obrigatórios", () => {
  test("registra os 14 IDs P1B, preserva badges honestos (doze parciais com prova real) e bloqueia restauração/maior sem gasto", () => {
    expect(P1B_SPELL_IDS).toHaveLength(14);
    expect(SPELLS).toHaveLength(177);
    expect(Object.keys(SPELL_EFFECTS)).toHaveLength(170);
    expect(ALL_RUNTIME_SPELL_IDS).toHaveLength(177);
    expect(ALL_AUDITED_SPELL_IDS).toHaveLength(182);

    const summary = summarizeAllSpellCoverage();
    expect(summary.totalAudited).toBe(182);
    expect(summary.p1aCount).toBe(14);
    expect(summary.p1bCount).toBe(14);
    expect(summary.playableRuntimeCount).toBe(172);
    expect(summary.byCatalogSupport).toEqual({
      automated: 61,
      partial: 64,
      manual: 0,
      reference: 57,
    });

    const shardById = new Map(getSpellShard().map((s) => [s.id, s]));
    for (const id of P1B_SPELL_IDS) {
      const blocked = id === "restoration" || id === "restoration-greater";
      expect(isSpellRuntimeExecutable(id)).toBe(!blocked);
      expect(isSpellCastActionExecutable(id)).toBe(!blocked);
      const expectedSupport = (["spell-resistance", "cure-light-wounds-mass", "cure-moderate-wounds-mass", "cure-serious-wounds-mass", "cure-critical-wounds-mass", "dispel-magic-greater", "restoration-lesser", "remove-paralysis", "remove-disease", "remove-blindness-deafness", "heal-mass", "break-enchantment"] as string[]).includes(id) ? "partial" : "reference";
      expect(getHonestCatalogSupportForSpell(id)).toBe(expectedSupport);
      expect(resolveCompendiumEntry(id, "spell").support).toBe(expectedSupport);
      expect(getSpell(id).support).toBe(expectedSupport);
      expect(shardById.get(id)?.support).toBe(expectedSupport);
      expect(P1B_SPELL_COVERAGE_MATRIX[id]?.limitationsPt).toBeTruthy();
      expect(ALL_SPELL_COVERAGE_MATRIX[id]?.exactPreparedDebit).toBe(!blocked);
      expect(getSpellCoverage(id)?.catalogSupport).toBe(expectedSupport);
    }

    // Aliases canônicos PT/EN
    expect(canonicalizeSpellId("curar-ferimentos-leves-em-massa")).toBe("cure-light-wounds-mass");
    expect(canonicalizeSpellId("cura-completa-em-massa")).toBe("heal-mass");
    expect(canonicalizeSpellId("restauracao-menor")).toBe("restoration-lesser");
    expect(canonicalizeSpellId("restauracao-maior")).toBe("restoration-greater");
    expect(canonicalizeSpellId("dissipar-magia-maior")).toBe("dispel-magic-greater");
    expect(canonicalizeSpellId("resistencia-a-magia")).toBe("spell-resistance");

    // Fail-closed de componentes materiais/XP: motivo visível e zero gasto ou cura gratuita
    expect(spellMandatoryResourceBlockReason("restoration")).toMatch(/100 PO/);
    expect(spellMandatoryResourceBlockReason("restoration-greater")).toMatch(/500 XP/);

    const build = makeCasterBuild({
      id: "p1b-blocked-cleric",
      classId: "cleric",
      level: 16,
      preparedSpells: {
        "cleric:4": ["restoration"],
        "cleric:7": ["restoration-greater"],
      },
    });
    const cleric = combatantFromBuild(build, { x: 4, y: 4 });
    const ally = makeAlly("ally-drained", "Aliado Drenado", { x: 5, y: 4 });
    applyCombatantAbilityDrain(ally, "con", 4);
    applyNegativeLevels(ally, 2);

    const state = forceTurn(
      startCombat({ seed: 101, party: [cleric, ally], monsters: [makeEnemy("orc", "Orc", { x: 18, y: 18 })], map: OPEN_MAP }),
      cleric.id,
    );
    const liveCleric = state.combatants.find((c) => c.id === cleric.id)!;
    const restEntry = liveCleric.preparedEntries!.find((e) => e.spellId === "restoration")!;
    const greaterEntry = liveCleric.preparedEntries!.find((e) => e.spellId === "restoration-greater")!;
    expect(restEntry.executable).toBe(false);
    expect(greaterEntry.executable).toBe(false);

    const legal = getLegalActions(state, cleric.id);
    expect(legal.some((a) => a.spellId === "restoration" || a.spellId === "restoration-greater")).toBe(false);

    expect(() =>
      applyAction(state, {
        type: "cast",
        actorId: cleric.id,
        targetId: ally.id,
        spellId: "restoration",
        preparedEntryId: restEntry.entryId,
      }),
    ).toThrow(/100 PO/);
    expect(() =>
      applyAction(state, {
        type: "cast",
        actorId: cleric.id,
        targetId: ally.id,
        spellId: "restoration-greater",
        preparedEntryId: greaterEntry.entryId,
      }),
    ).toThrow(/500 XP/);

    // Zero gasto de slot e zero cura/restauração gratuita
    expect(liveCleric.preparedEntries!.every((e) => !e.spent)).toBe(true);
    expect(state.combatants.find((c) => c.id === ally.id)!.abilityDrain?.con).toBe(4);
    expect(state.combatants.find((c) => c.id === ally.id)!.negativeLevels).toBe(2);

    // MCP catalog não expõe as bloqueadas como executáveis, e mantém 119 executáveis (99 P0+P1A+P1B + 16 P2 + 4 R2-B; true-seeing bloqueada 250 PO)
    const mcpOverview = queryCharacterCatalog({ category: "overview", onlyExecutable: false, limit: 10 }) as {
      counts?: { spellsExecutable?: number };
    };
    expect(mcpOverview.counts?.spellsExecutable).toBe(167);
    const mcpRest = queryCharacterCatalog({ category: "spells", onlyExecutable: true, search: "restoration", limit: 10 }) as {
      items: Array<{ id: string }>;
    };
    expect(mcpRest.items.some((i) => i.id === "restoration-lesser")).toBe(true);
    expect(mcpRest.items.some((i) => i.id === "restoration")).toBe(false);
    expect(mcpRest.items.some((i) => i.id === "restoration-greater")).toBe(false);
  });
});

describe("P1B — Curar em Massa (4 círculos) e Cura Completa em Massa (multi-alvo, energia positiva, construtos, conversão espontânea)", () => {
  test("multi-alvo explícito cura aliados vivos imediatamente, fere morto-vivo inimigo (RM + Vontade metade) e bloqueia construto/limites", () => {
    const build = makeCasterBuild({
      id: "mass-cleric",
      classId: "cleric",
      level: 18,
      preparedSpells: {
        "cleric:5": ["cure-light-wounds-mass"],
        "cleric:6": ["cure-moderate-wounds-mass"],
        "cleric:7": ["cure-serious-wounds-mass"],
        "cleric:8": ["cure-critical-wounds-mass"],
        "cleric:9": ["heal-mass"],
      },
    });
    const cleric = combatantFromBuild(build, { x: 4, y: 4 });
    const allyA = makeAlly("ally-a", "Aliado A", { x: 6, y: 4 }, { hp: 30, nonlethalDamage: 15 });
    const allyB = makeAlly("ally-b", "Aliado B", { x: 8, y: 4 }, { hp: 25 });
    const allyFar = makeAlly("ally-far", "Aliado Distante", { x: 14, y: 4 }, { hp: 20 }); // 40 pés de ally-a (> 30 pés!)
    const constructAlly = makeAlly("golem", "Golem Aliado", { x: 5, y: 5 }, { hp: 40, construct: true, creatureType: "Construct" });
    const undeadAlly = makeAlly("undead-ally", "Esqueleto Aliado", { x: 5, y: 3 }, { hp: 40, undead: true, creatureType: "Undead" });
    const undeadFoe = makeEnemy("wight", "Inumano Inimigo", { x: 7, y: 5 }, { hp: 80, undead: true, creatureType: "Undead", spellResistance: 15 });
    const livingFoe = makeEnemy("orc", "Orc Inimigo", { x: 7, y: 3 }, { hp: 80 });

    let state = forceTurn(
      startCombat({
        seed: 42,
        party: [cleric, allyA, allyB, allyFar, constructAlly, undeadAlly],
        monsters: [undeadFoe, livingFoe],
        map: OPEN_MAP,
      }),
      cleric.id,
    );
    const liveCleric = state.combatants.find((c) => c.id === cleric.id)!;
    const clwMass = liveCleric.preparedEntries!.find((e) => e.spellId === "cure-light-wounds-mass")!;

    // Negativos antes de gastar slot:
    // 1. Duplicata em targetIds
    expect(() =>
      applyAction(state, {
        type: "cast",
        actorId: cleric.id,
        spellId: "cure-light-wounds-mass",
        preparedEntryId: clwMass.entryId,
        targetId: allyA.id,
        targetIds: [allyA.id, allyA.id],
      }),
    ).toThrow(/duas vezes/i);
    // 2. Dispersão > 30 pés entre dois alvos (ally-a x=6 e ally-far x=14 -> 40 pés)
    expect(() =>
      applyAction(state, {
        type: "cast",
        actorId: cleric.id,
        spellId: "cure-light-wounds-mass",
        preparedEntryId: clwMass.entryId,
        targetId: allyA.id,
        targetIds: [allyA.id, allyFar.id],
      }),
    ).toThrow(/9 m/);
    // 3. Construto aliado rejeitado
    expect(() =>
      applyAction(state, {
        type: "cast",
        actorId: cleric.id,
        spellId: "cure-light-wounds-mass",
        preparedEntryId: clwMass.entryId,
        targetId: constructAlly.id,
        targetIds: [allyA.id, constructAlly.id],
      }),
    ).toThrow(/construto/i);
    // 4. Morto-vivo aliado rejeitado
    expect(() =>
      applyAction(state, {
        type: "cast",
        actorId: cleric.id,
        spellId: "cure-light-wounds-mass",
        preparedEntryId: clwMass.entryId,
        targetId: undeadAlly.id,
        targetIds: [undeadAlly.id],
      }),
    ).toThrow(/mortos-vivos/i);
    // 5. Inimigo vivo rejeitado
    expect(() =>
      applyAction(state, {
        type: "cast",
        actorId: cleric.id,
        spellId: "cure-light-wounds-mass",
        preparedEntryId: clwMass.entryId,
        targetId: livingFoe.id,
        targetIds: [livingFoe.id],
      }),
    ).toThrow(/mortos-vivos/i);

    // Slot ainda NÃO foi gasto após todas as recusas!
    expect(state.combatants.find((c) => c.id === cleric.id)!.preparedEntries!.find((e) => e.entryId === clwMass.entryId)!.spent).toBe(false);

    // Positivo misto: cura allyA + allyB + causa dano positivo em undeadFoe na mesma conjuração!
    state = applyAction(state, {
      type: "cast",
      actorId: cleric.id,
      spellId: "cure-light-wounds-mass",
      preparedEntryId: clwMass.entryId,
      targetId: allyA.id,
      targetIds: [allyA.id, allyB.id, undeadFoe.id],
    });
    expect(state.combatants.find((c) => c.id === cleric.id)!.preparedEntries!.find((e) => e.entryId === clwMass.entryId)!.spent).toBe(true);
    const healedA = state.combatants.find((c) => c.id === allyA.id)!;
    const healedB = state.combatants.find((c) => c.id === allyB.id)!;
    const hitUndead = state.combatants.find((c) => c.id === undeadFoe.id)!;
    expect(healedA.hp).toBeGreaterThanOrEqual(49); // 30 + (1d8 + 18)
    expect(healedA.nonlethalDamage).toBe(0);
    expect(healedB.hp).toBeGreaterThanOrEqual(44); // 25 + (1d8 + 18)
    expect(hitUndead.hp).toBeLessThan(80); // energia positiva feriu morto-vivo inimigo!
    // RM e Vontade foram avaliadas contra o morto-vivo inimigo (sem ataque de toque)
    expect(state.log.some((e) => e.type === "spell-resistance" && e.targetId === undeadFoe.id)).toBe(true);
    expect(state.log.some((e) => e.type === "save" && e.saveType === "will" && e.targetId === undeadFoe.id)).toBe(true);
    expect(state.log.some((e) => e.attackKind === "touch" && e.targetId === undeadFoe.id)).toBe(false);

    // Verifica tetos de dados/bônus de Moderados (2d8+NC máx +30), Graves (3d8+NC máx +35), Críticos (4d8+NC máx +40)
    const capTests: Array<[string, number, number]> = [
      ["cure-moderate-wounds-mass", 2, 30],
      ["cure-serious-wounds-mass", 3, 35],
      ["cure-critical-wounds-mass", 4, 40],
    ];
    for (const [spellId, expectedDice, maxBonus] of capTests) {
      state = advanceUntilActorTurn(state, cleric.id);
      const liveC = state.combatants.find((c) => c.id === cleric.id)!;
      liveC.casterLevel = 45;
      if (liveC.casterProgressions?.[0]) liveC.casterProgressions[0].casterLevel = 45;
      const entry = liveC.preparedEntries!.find((e) => e.spellId === spellId)!;
      const tA = state.combatants.find((c) => c.id === allyA.id)!;
      tA.hp = 10;
      const prevLen = state.log.length;
      state = applyAction(state, {
        type: "cast",
        actorId: cleric.id,
        spellId,
        preparedEntryId: entry.entryId,
        targetId: allyA.id,
        targetIds: [allyA.id],
      });
      const healEv = state.log.slice(prevLen).find((e) => e.type === "heal" && e.targetId === allyA.id)!;
      expect(healEv.dice).toHaveLength(expectedDice);
      expect(healEv.bonus).toBe(maxBonus);
    }
  });

  test("heal-mass cura até 250 PV, limpa condições SRD + dano de atributo (recalcula CON), preserva dreno/níveis negativos e mantém morto-vivo com mín. 1 PV", () => {
    const build = makeCasterBuild({
      id: "heal-mass-cleric",
      classId: "cleric",
      level: 20,
      preparedSpells: { "cleric:9": ["heal-mass"] },
    });
    const cleric = combatantFromBuild(build, { x: 4, y: 4 });
    const ally = makeAlly("ally-sick", "Aliado Afligido", { x: 6, y: 4 }, { hp: 10, maxHp: 300 });
    ally.conditions = ["blinded", "deafened", "diseased", "exhausted", "confused", "stunned"];
    ally.activeEffects = [
      {
        id: "poison:viper",
        effectSpecId: "poison:viper",
        appliedRound: 1,
        conditions: [],
        label: "Veneno",
      },
      {
        id: "disease:filth-fever",
        effectSpecId: "disease:filth-fever",
        appliedRound: 1,
        conditions: ["diseased"],
        isDisease: true,
        label: "Febre do Lodo",
      },
    ];
    applyCombatantAbilityDamage(ally, "con", 4); // reduz maxHp
    applyCombatantAbilityDrain(ally, "str", 2); // NÃO deve ser curado por heal-mass!
    applyNegativeLevels(ally, 1); // NÃO deve ser curado por heal-mass!

    const undeadFoe = makeEnemy("lich-min", "Morto-Vivo Fraco", { x: 7, y: 4 }, { hp: 50, maxHp: 50, undead: true, creatureType: "Undead", spellResistance: 0 });
    undeadFoe.saves.will = -20; // garante falha no TR para testar teto de 1 PV

    let state = forceTurn(
      startCombat({ seed: 77, party: [cleric, ally], monsters: [undeadFoe], map: OPEN_MAP }),
      cleric.id,
    );
    const liveCleric = state.combatants.find((c) => c.id === cleric.id)!;
    // Simula NC 30 para confirmar teto de 250 PV (e não 300 nem 150)
    liveCleric.casterLevel = 30;
    if (liveCleric.casterProgressions?.[0]) liveCleric.casterProgressions[0].casterLevel = 30;
    const entry = liveCleric.preparedEntries![0]!;

    state = applyAction(state, {
      type: "cast",
      actorId: cleric.id,
      spellId: "heal-mass",
      preparedEntryId: entry.entryId,
      targetId: ally.id,
      targetIds: [ally.id, undeadFoe.id],
    });

    const afterAlly = state.combatants.find((c) => c.id === ally.id)!;
    const healEv = state.log.find((e) => e.type === "heal" && e.targetId === ally.id)!;
    expect(healEv.total).toBe(250);
    expect(afterAlly.conditions).toEqual([]);
    expect(afterAlly.activeEffects ?? []).toHaveLength(0);
    expect(afterAlly.abilityDamage).toBeUndefined();
    // SRD 3.5: Heal / Mass Heal NÃO remove dreno permanente nem níveis negativos!
    expect(afterAlly.abilityDrain?.str).toBe(2);
    expect(afterAlly.negativeLevels).toBe(1);

    // Morto-vivo inimigo nunca cai abaixo de 1 PV por Heal, Mass
    const afterUndead = state.combatants.find((c) => c.id === undeadFoe.id)!;
    expect(afterUndead.hp).toBe(1);
  });

  test("respeita limite de 1 alvo/NC em Curar em Massa e conversão espontânea clerical 5º–8º (recusando heal-mass)", () => {
    const build = makeCasterBuild({
      id: "conv-cleric",
      classId: "cleric",
      level: 17,
      preparedSpells: {
        "cleric:5": ["spell-resistance"],
        "cleric:9": ["heal-mass"],
      },
      domainPreparedSpells: { "cleric:5": "cure-light-wounds-mass" },
    });
    const cleric = combatantFromBuild(build, { x: 4, y: 4 });
    cleric.clericCureConversionEnabled = true;
    cleric.turnUndeadMode = "turn";
    const ally1 = makeAlly("a1", "Aliado 1", { x: 6, y: 4 }, { hp: 20 });
    const ally2 = makeAlly("a2", "Aliado 2", { x: 7, y: 4 }, { hp: 20 });

    let state = forceTurn(
      startCombat({ seed: 88, party: [cleric, ally1, ally2], monsters: [makeEnemy("foe", "Orc", { x: 20, y: 20 })], map: OPEN_MAP }),
      cleric.id,
    );
    const liveCleric = state.combatants.find((c) => c.id === cleric.id)!;
    const normal5 = liveCleric.preparedEntries!.find((e) => !e.domainRestricted && e.circle === 5)!;
    const normal9 = liveCleric.preparedEntries!.find((e) => !e.domainRestricted && e.circle === 9)!;
    const dom5 = liveCleric.preparedEntries!.find((e) => e.domainRestricted && e.circle === 5)!;

    // Clérigo pode converter preparo normal 5º em Curar Ferimentos Leves em Massa
    expect(resolveClericCureConversion(liveCleric, "cure-light-wounds-mass", normal5.entryId)).toBeDefined();
    // Domínio NÃO converte; Heal, Mass NÃO é magia "Cure"
    expect(resolveClericCureConversion(liveCleric, "cure-light-wounds-mass", dom5.entryId)).toBeUndefined();
    expect(resolveClericCureConversion(liveCleric, "heal-mass", normal9.entryId)).toBeUndefined();

    // Limite por NC: simulando NC 1 exige <= 1 alvo em cure-light-wounds-mass
    const lowClState = structuredClone(state);
    const lowCl = lowClState.combatants.find((c) => c.id === cleric.id)!;
    lowCl.casterLevel = 1;
    if (lowCl.casterProgressions?.[0]) lowCl.casterProgressions[0].casterLevel = 1;
    expect(() =>
      applyAction(lowClState, {
        type: "cast",
        actorId: cleric.id,
        spellId: "cure-light-wounds-mass",
        preparedEntryId: dom5.entryId,
        targetId: ally1.id,
        targetIds: [ally1.id, ally2.id],
      }),
    ).toThrow(/máximo 1 alvo/);

    // Conversão espontânea de 5º círculo cura ambos aliados a distância Curta!
    state = applyAction(state, {
      type: "convert-cleric-cure",
      actorId: cleric.id,
      spellId: "cure-light-wounds-mass",
      preparedEntryId: normal5.entryId,
      targetId: ally1.id,
      targetIds: [ally1.id, ally2.id],
    });
    expect(state.combatants.find((c) => c.id === cleric.id)!.preparedEntries!.find((e) => e.entryId === normal5.entryId)!.spent).toBe(true);
    expect(state.combatants.find((c) => c.id === ally1.id)!.hp).toBeGreaterThan(20);
    expect(state.combatants.find((c) => c.id === ally2.id)!.hp).toBeGreaterThan(20);
  });
});

describe("P1B — Restauração Menor (3 rodadas exatas), Restauração e Restauração Maior (isoladas)", () => {
  test("restoration-lesser exige 3 rodadas completas consecutivas, cura 1d4 dano OU dissipa penalidade, reduz exaustão→fadiga, preserva dreno/níveis negativos e interrompe se sofrer dano/abandonar", () => {
    const build = makeCasterBuild({
      id: "rest-cleric",
      classId: "cleric",
      level: 10,
      preparedSpells: { "cleric:2": ["restoration-lesser", "restoration-lesser"] },
    });
    const cleric = combatantFromBuild(build, { x: 4, y: 4 });
    const ally = makeAlly("ally-ex", "Aliado Exausto", { x: 5, y: 4 });
    ally.conditions = ["exhausted"];
    applyCombatantAbilityDamage(ally, "str", 4);
    applyCombatantAbilityDrain(ally, "dex", 2); // NÃO deve ser curado por Restauração Menor!
    applyNegativeLevels(ally, 1); // NÃO deve ser curado por Restauração Menor!

    const enemy = makeEnemy("gob", "Goblin Longe", { x: 20, y: 20 });

    let state = forceTurn(
      startCombat({ seed: 303, party: [cleric, ally], monsters: [enemy], map: OPEN_MAP }),
      cleric.id,
    );
    const liveCleric = state.combatants.find((c) => c.id === cleric.id)!;
    const prep1 = liveCleric.preparedEntries![0]!;

    // Negativo: após mover (ação de movimento gasta), NÃO pode iniciar magia de 3 rodadas!
    const movedState = applyAction(state, {
      type: "move",
      actorId: cleric.id,
      path: [{ x: 4, y: 4 }, { x: 4, y: 5 }],
    });
    expect(getLegalActions(movedState, cleric.id).some((a) => a.spellId === "restoration-lesser")).toBe(false);
    expect(() =>
      applyAction(movedState, {
        type: "cast",
        actorId: cleric.id,
        targetId: ally.id,
        spellId: "restoration-lesser",
        preparedEntryId: prep1.entryId,
      }),
    ).toThrow(/ilegal|rodada completa/i);

    // Rodada 1: inicia conjuração (gasta ação completa + 1 único slot; efeito ainda NÃO aplicado!)
    state = applyAction(state, {
      type: "cast",
      actorId: cleric.id,
      targetId: ally.id,
      spellId: "restoration-lesser",
      preparedEntryId: prep1.entryId,
      restorationAbility: "str",
      restorationMode: "cure-damage",
    });
    expect(state.combatants.find((c) => c.id === cleric.id)!.usedFullRound).toBe(true);
    expect(state.combatants.find((c) => c.id === cleric.id)!.preparedEntries!.filter((e) => e.spent)).toHaveLength(1);
    expect(state.combatants.find((c) => c.id === cleric.id)!.pendingSpellCast?.roundsCompleted).toBe(1);
    expect(state.combatants.find((c) => c.id === ally.id)!.conditions).toContain("exhausted"); // ainda não concluiu!

    // Rodada 2: continua sem gastar 2º slot
    state = advanceUntilActorTurn(state, cleric.id);
    const cont2 = getLegalActions(state, cleric.id).find((a) => a.type === "cast" && a.continueCast)!;
    expect(cont2).toBeDefined();
    state = applyAction(state, cont2);
    expect(state.combatants.find((c) => c.id === cleric.id)!.preparedEntries!.filter((e) => e.spent)).toHaveLength(1);
    expect(state.combatants.find((c) => c.id === cleric.id)!.pendingSpellCast?.roundsCompleted).toBe(2);

    // Rodada 3: 3ª rodada completa
    state = advanceUntilActorTurn(state, cleric.id);
    const cont3 = getLegalActions(state, cleric.id).find((a) => a.type === "cast" && a.continueCast)!;
    state = applyAction(state, cont3);
    expect(state.combatants.find((c) => c.id === cleric.id)!.pendingSpellCast?.roundsCompleted).toBe(3);

    // Início da Rodada 4 (just before caster's turn): conclui automaticamente!
    state = advanceUntilActorTurn(state, cleric.id);
    const afterCleric = state.combatants.find((c) => c.id === cleric.id)!;
    const afterAlly = state.combatants.find((c) => c.id === ally.id)!;
    expect(afterCleric.pendingSpellCast).toBeUndefined();
    expect(afterCleric.preparedEntries!.filter((e) => e.spent)).toHaveLength(1);
    expect(afterAlly.conditions).not.toContain("exhausted");
    expect(afterAlly.conditions).toContain("fatigued"); // exaustão → fadiga!
    expect(afterAlly.abilityDamage?.str ?? 0).toBeLessThan(4); // curou 1d4 de FOR
    expect(afterAlly.abilityDrain?.dex).toBe(2); // dreno permanente preservado!
    expect(afterAlly.negativeLevels).toBe(1); // nível negativo preservado!

    // Teste de dispel-penalty em Restauração Menor (dissipa penalidade mágica de atributo, ex. Raio do Enfraquecimento)
    const penaltyAlly = makeAlly("ally-pen", "Aliado Enfraquecido", { x: 4, y: 5 });
    penaltyAlly.activeEffects = [
      {
        id: "roe-1",
        effectSpecId: "spell:ray-of-enfeeblement",
        appliedRound: 1,
        conditions: [],
        abilityBonus: { str: -6 },
        label: "Raio do Enfraquecimento",
      },
    ];
    const penSt = startCombat({ seed: 304, party: [cleric, penaltyAlly], monsters: [enemy], map: OPEN_MAP });
    resolveP1bRestorationEffect({
      state: penSt,
      actor: cleric,
      target: penaltyAlly,
      spell: getSpell("restoration-lesser"),
      action: {
        type: "cast",
        actorId: cleric.id,
        targetId: penaltyAlly.id,
        spellId: "restoration-lesser",
        restorationMode: "dispel-penalty",
        restorationAbility: "str",
      },
      cl: 10,
      rng: createRng(7),
      logFn: () => {},
    });
    expect(penaltyAlly.activeEffects?.some((e) => e.id === "roe-1")).toBe(false);

    // Teste de interrupção por dano (Concentração durante conjuração multi-rodada):
    const fragileBuild = makeCasterBuild({
      id: "fragile-cleric",
      classId: "cleric",
      level: 10,
      preparedSpells: { "cleric:2": ["restoration-lesser"] },
    });
    fragileBuild.skillRanks = {}; // garante falha na CD 10 + dano + 2
    const fragileCleric = combatantFromBuild(fragileBuild, { x: 4, y: 4 });
    const fragileAlly = makeAlly("f-ally", "Aliado Frágil", { x: 5, y: 4 });
    const striker = makeEnemy("striker", "Atacante", { x: 4, y: 5 }, {
      attacks: [
        {
          id: "heavy-club",
          name: "Clava",
          kind: "melee",
          damage: "2d6+15",
          damageType: "bludgeoning",
          critRange: 20,
          critMultiplier: 2,
          rangeIncrement: 0,
          reachFeet: 5,
          attackBonus: 30,
          damageBonus: 15,
        },
      ],
    });
    let dmgState = forceTurn(
      startCombat({ seed: 309, party: [fragileCleric, fragileAlly], monsters: [striker], map: OPEN_MAP }),
      fragileCleric.id,
    );
    const fPrep = dmgState.combatants.find((c) => c.id === fragileCleric.id)!.preparedEntries![0]!;
    dmgState = applyAction(dmgState, {
      type: "cast",
      actorId: fragileCleric.id,
      targetId: fragileAlly.id,
      spellId: "restoration-lesser",
      preparedEntryId: fPrep.entryId,
    });
    expect(dmgState.combatants.find((c) => c.id === fragileCleric.id)!.pendingSpellCast).toBeDefined();
    dmgState = forceTurn(dmgState, striker.id);
    dmgState = applyAction(dmgState, {
      type: "attack",
      actorId: striker.id,
      targetId: fragileCleric.id,
      attackId: "heavy-club",
    });
    expect(dmgState.combatants.find((c) => c.id === fragileCleric.id)!.pendingSpellCast).toBeUndefined();
    expect(dmgState.log.some((e) => e.type === "concentration" && /perde a magia/i.test(e.message))).toBe(true);

    // Teste de interrupção: iniciar 2º preparo e encerrar turno 2 sem continuar cancela a magia
    const prep2 = afterCleric.preparedEntries!.find((e) => !e.spent)!;
    state = applyAction(state, {
      type: "cast",
      actorId: cleric.id,
      targetId: ally.id,
      spellId: "restoration-lesser",
      preparedEntryId: prep2.entryId,
    });
    expect(state.combatants.find((c) => c.id === cleric.id)!.pendingSpellCast).toBeDefined();
    state = advanceUntilActorTurn(state, cleric.id);
    // Encerra turno na rodada 2 sem chamar continueCast -> interrompida!
    state = applyAction(state, { type: "end-turn", actorId: cleric.id });
    expect(state.combatants.find((c) => c.id === cleric.id)!.pendingSpellCast).toBeUndefined();
    expect(state.log.some((e) => e.type === "concentration" && /não manteve/i.test(e.message))).toBe(true);
  });

  test("restoration e restoration-greater (efeito isolado após bloqueio fail-closed): curam dano/dreno/níveis negativos respeitando janela temporal e nunca perdas por morte", () => {
    const cleric = makeAlly("c", "Clérigo", { x: 2, y: 2 });
    const ally = makeAlly("a", "Aliado", { x: 3, y: 2 });
    ally.conditions = ["exhausted", "confused"];
    applyCombatantAbilityDamage(ally, "str", 3);
    applyCombatantAbilityDamage(ally, "con", 2);
    applyCombatantAbilityDrain(ally, "str", 4);
    applyCombatantAbilityDrain(ally, "wis", 3);
    applyNegativeLevels(ally, 2);
    ally.drainedLevels = 2;
    ally.drainedLevelAgeDays = 5;
    ally.deathLostLevels = 1;
    ally.deathLostCon = 2;
    const st = startCombat({ seed: 9, party: [cleric, ally], monsters: [makeEnemy("e", "E", { x: 10, y: 10 })], map: OPEN_MAP });

    // Restauração normal (NC 10): cura todo dano temporário, restaura dreno de 1 atributo (FOR, preserva SAB), limpa níveis negativos, restaura 1 nível drenado (5 <= 10 dias), limpa exaustão, preserva confusão e perdas por morte
    const logs: string[] = [];
    resolveP1bRestorationEffect({
      state: st,
      actor: cleric,
      target: ally,
      spell: getSpell("restoration"),
      action: { type: "cast", actorId: cleric.id, targetId: ally.id, spellId: "restoration", restorationAbility: "str" },
      cl: 10,
      rng: createRng(1),
      logFn: (ev) => logs.push(ev.message),
    });
    expect(ally.abilityDamage).toBeUndefined();
    expect(ally.abilityDrain?.str).toBeUndefined();
    expect(ally.abilityDrain?.wis).toBe(3); // apenas 1 atributo drenado restaurado!
    expect(ally.negativeLevels).toBe(0);
    expect(ally.drainedLevels).toBe(1); // apenas 1 nível drenado restaurado!
    expect(ally.conditions).not.toContain("exhausted");
    expect(ally.conditions).toContain("confused"); // confusão exige Restauração Maior
    expect(ally.deathLostLevels).toBe(1);
    expect(ally.deathLostCon).toBe(2);

    // Restauração Maior (NC 14): restaura TODO dreno restante (SAB), todos níveis drenados dentro de 1 semana/NC (<= 98 dias), remove confusão, nunca restaura perdas por morte
    ally.drainedLevelAgeDays = 40;
    resolveP1bRestorationEffect({
      state: st,
      actor: cleric,
      target: ally,
      spell: getSpell("restoration-greater"),
      action: { type: "cast", actorId: cleric.id, targetId: ally.id, spellId: "restoration-greater" },
      cl: 14,
      rng: createRng(2),
      logFn: (ev) => logs.push(ev.message),
    });
    expect(ally.abilityDrain).toBeUndefined();
    expect(ally.drainedLevels).toBe(0);
    expect(ally.conditions).not.toContain("confused");
    expect(ally.deathLostLevels).toBe(1);
    expect(ally.deathLostCon).toBe(2);
  });
});

describe("P1B — Limpeza de Condições (Remover Paralisia, Remover Cegueira/Surdez, Remover Doença)", () => {
  test("remove-paralysis: 1 alvo anula automaticamente paralisia/Lentidão, 2 alvos +4 resistência (sem somar), 3–4 alvos +2, rejeita 5 alvos e não remove paralisia por FOR/DES = 0", () => {
    const build = makeCasterBuild({
      id: "par-cleric",
      classId: "cleric",
      level: 10,
      preparedSpells: { "cleric:2": ["remove-paralysis", "remove-paralysis", "remove-paralysis"] },
    });
    const cleric = combatantFromBuild(build, { x: 4, y: 4 });
    const a1 = makeAlly("a1", "Paralisado 1", { x: 5, y: 4 });
    const a2 = makeAlly("a2", "Paralisado 2", { x: 6, y: 4 });
    const a3 = makeAlly("a3", "Paralisado 3", { x: 5, y: 5 });
    const a4 = makeAlly("a4", "Paralisado 4", { x: 6, y: 5 });
    const a5 = makeAlly("a5", "Paralisado 5", { x: 4, y: 5 });
    const zeroStrAlly = makeAlly("zero-str", "Sem Força", { x: 3, y: 4 });
    applyCombatantAbilityDamage(zeroStrAlly, "str", 16); // FOR = 0 -> paralisado por atributo 0!
    expect(effectiveAbilityScoreDetailed(zeroStrAlly, "str")).toBe(0);
    expect(zeroStrAlly.conditions).toContain("paralyzed");

    a1.conditions = ["paralyzed"];
    a1.activeEffects = [
      { id: "hold-1", effectSpecId: "spell:hold-person", appliedRound: 1, conditions: ["paralyzed"], dc: 18, saveType: "will", label: "Imobilizar Pessoa" },
      { id: "slow-1", effectSpecId: "spell:slow", appliedRound: 1, conditions: [], slowed: true, dc: 18, saveType: "will", label: "Lentidão" },
    ];
    for (const a of [a2, a3, a4]) {
      a.conditions = ["paralyzed"];
      a.activeEffects = [
        { id: `ghoul-${a.id}`, effectSpecId: "ability:ghoul-paralysis", appliedRound: 1, conditions: ["paralyzed"], dc: 14, saveType: "fort", label: "Paralisia de Carniçal" },
      ];
    }

    let state = forceTurn(
      startCombat({ seed: 55, party: [cleric, a1, a2, a3, a4, a5, zeroStrAlly], monsters: [makeEnemy("g", "Carniçal", { x: 18, y: 18 })], map: OPEN_MAP }),
      cleric.id,
    );
    const liveCleric = state.combatants.find((c) => c.id === cleric.id)!;
    const [p1, p2, p3] = liveCleric.preparedEntries!;

    // Negativo: 5 alvos rejeitado (máximo 4) sem gastar slot
    expect(() =>
      applyAction(state, {
        type: "cast",
        actorId: cleric.id,
        spellId: "remove-paralysis",
        preparedEntryId: p1!.entryId,
        targetId: a1.id,
        targetIds: [a1.id, a2.id, a3.id, a4.id, a5.id],
      }),
    ).toThrow(/máximo 4 alvos/);

    // 1 alvo: anula automaticamente paralisia E Lentidão sem TR!
    state = applyAction(state, {
      type: "cast",
      actorId: cleric.id,
      spellId: "remove-paralysis",
      preparedEntryId: p1!.entryId,
      targetId: a1.id,
      targetIds: [a1.id],
    });
    const afterA1 = state.combatants.find((c) => c.id === a1.id)!;
    expect(afterA1.conditions).not.toContain("paralyzed");
    expect(afterA1.activeEffects?.some((e) => e.slowed)).toBe(false);

    // 1 alvo com FOR = 0: NÃO remove paralisia nem restaura FOR!
    state = advanceUntilActorTurn(state, cleric.id);
    state = applyAction(state, {
      type: "cast",
      actorId: cleric.id,
      spellId: "remove-paralysis",
      preparedEntryId: p2!.entryId,
      targetId: zeroStrAlly.id,
    });
    const afterZero = state.combatants.find((c) => c.id === zeroStrAlly.id)!;
    expect(afterZero.conditions).toContain("paralyzed");
    expect(effectiveAbilityScoreDetailed(afterZero, "str")).toBe(0);

    // 2 alvos: concede novo TR com +4 bônus de resistência (NÃO acumula com Manto de Resistência +2 -> ganho líquido +2)!
    state = advanceUntilActorTurn(state, cleric.id);
    const liveA2 = state.combatants.find((c) => c.id === a2.id)!;
    liveA2.activeEffects = [
      ...(liveA2.activeEffects ?? []),
      {
        id: "cloak-res-2",
        effectSpecId: "item:cloak-of-resistance-2",
        appliedRound: 1,
        conditions: [],
        saveBonus: 2,
        bonusType: "resistance",
        label: "Manto de Resistência +2",
      },
    ];
    const a2FortBefore = effectiveSaveBreakdownDetailed(liveA2, "fort").total;
    const prevLog = state.log.length;
    state = applyAction(state, {
      type: "cast",
      actorId: cleric.id,
      spellId: "remove-paralysis",
      preparedEntryId: p3!.entryId,
      targetId: a2.id,
      targetIds: [a2.id, a3.id],
    });
    const saveEvents = state.log.slice(prevLog).filter((e) => e.type === "save");
    expect(saveEvents).toHaveLength(2);
    expect(saveEvents.every((e) => /\+4 resistência/.test(e.message))).toBe(true);
    const a2SaveEv = saveEvents.find((e) => e.targetId === a2.id)!;
    // a2 já tinha +2 de resistência; o bônus +4 de Remover Paralisia substitui (+2 líquido), não soma (+6)!
    expect(a2SaveEv.bonus).toBe(a2FortBefore + 2);
  });

  test.each([2,4])("Remover Paralisia P3: %i alvos, dados próprios, bonus de resistência não acumula, reload/timeout", count=>{
    const caster=combatantFromBuild({...makeCasterBuild({id:"p3-cleanse",classId:"cleric",level:10,preparedSpells:{"cleric:2":["remove-paralysis","remove-paralysis"]}}),ownerId:"caster-owner"},{x:3,y:3});
    const allies=Array.from({length:count},(_,i)=>makeAlly("p3-ally-"+i,"Aliado QA "+i,{x:4+i%2,y:3+Math.floor(i/2)},{ownerId:"owner-"+i,conditions:["paralyzed","helpless"],activeEffects:[
      {id:"qa-hold-"+i,effectSpecId:"spell:hold-person",appliedRound:1,conditions:["paralyzed","helpless"],saveType:"will",dc:18,label:"Imobilizar Pessoa"},
      {id:"qa-resistance-"+i,effectSpecId:"item:resistance",appliedRound:1,conditions:[],bonusType:"resistance",saveBonus:2,label:"Resistência +2"},
    ]}));
    // A target with an additional bare cause cannot lose that cause when Slow ends.
    const zero=allies[0]!;applyCombatantAbilityDamage(zero,"str",16);
    let state=forceTurn(startCombat({seed:982,party:[caster,...allies],monsters:[makeEnemy("qa-enemy","QA",{x:20,y:20})],map:OPEN_MAP,rulesVersion:"checks-v3"}),caster.id);
    state.interactiveRolls=createInteractiveRollsState({enabled:true,defaultTimeoutMs:10000,nowMs:1000,hideSaveDcFromPlayers:true},"combat");
    const entry=state.combatants.find(h=>h.id===caster.id)!.preparedEntries![0]!;
    const beforeRng=state.rngState;
    state=applyAction(state,{type:"cast",actorId:caster.id,spellId:"remove-paralysis",preparedEntryId:entry.entryId,targetId:allies[0]!.id,targetIds:allies.map(x=>x.id)},{nowMs:2000});
    expect(state.rngState).toBe(beforeRng);
    const requests=state.interactiveRolls!.pending.filter(x=>x.continuation.kind==="remove-paralysis-retry");
    expect(requests).toHaveLength(count);
    for(const req of requests){
      expect(req.dc).toBe(18);
      expect(req.dcVisibility).toBe("gm-only");
      expect(req.modifiers.find(m=>m.label.includes("resistência líquida"))?.value??0).toBe(count===2?2:0);
      expect(authorizeRollResolution({request:req,requesterRole:"player",requesterUserId:"caster-owner"}).ok).toBe(false);
      expect(authorizeRollResolution({request:req,requesterRole:"player",requesterUserId:req.authorizedOwnerUserId}).ok).toBe(true);
    }
    expect(state.combatants.find(x=>x.id===caster.id)!.preparedEntries!.filter(e=>e.spent).map(e=>e.entryId)).toEqual([entry.entryId]);
    const projected=projectInteractiveRollsForViewer(state.interactiveRolls!,{viewerRole:"player",viewerUserId:"owner-0"});
    expect(projected?.pending).toHaveLength(1);expect(projected?.pending[0]?.dc).toBeUndefined();
    expect(JSON.stringify(projected)).not.toContain("qa-hold-");
    const first=requests[0]!;
    state=JSON.parse(JSON.stringify(state));
    state=applyAction(state,{type:"resolve-roll",actorId:first.actorId,rollRequestId:first.id},{nowMs:3000});
    expect(state.interactiveRolls!.recentResolved.some(r=>r.id===first.id&&r.resolutionSource==="manual")).toBe(true);
    expect(state.combatants.find(x=>x.id===zero.id)!.conditions).toContain("paralyzed");
    const timeout=expirePendingRolls(JSON.parse(JSON.stringify(state)),12001).combat;
    expect(timeout.interactiveRolls!.pending.filter(r=>r.continuation.kind==="remove-paralysis-retry")).toHaveLength(0);
    expect(timeout.interactiveRolls!.recentResolved.filter(r=>requests.some(x=>x.id===r.id)&&r.resolutionSource==="timeout")).toHaveLength(count-1);
    expect(expirePendingRolls(timeout,13000).changed).toBe(false);
    expect(timeout.combatants.find(x=>x.id===caster.id)!.preparedEntries!.filter(e=>e.spent)).toHaveLength(1);
    for(const req of requests){
      const receipt=timeout.interactiveRolls!.recentResolved.find(r=>r.id===req.id)!;
      const unit=timeout.combatants.find(x=>x.id===req.actorId)!;
      const effectId=req.continuation.kind==="remove-paralysis-retry"?req.continuation.effectId:"";
      expect(unit.activeEffects?.some(e=>e.id===effectId)??false).toBe(!receipt.result?.passed);
      if(req.actorId!==zero.id)expect(unit.conditions.includes("paralyzed")).toBe(!receipt.result?.passed);
    }
  });

  test("Remover Paralisia P3 recusa CD ausente, cancela efeito já removido sem RNG ou dano adicional",()=>{
    const caster=combatantFromBuild({...makeCasterBuild({id:"p3-cleanse-cancel",classId:"cleric",level:10,preparedSpells:{"cleric:2":["remove-paralysis"]}}),ownerId:"caster-owner"},{x:3,y:3});
    const a=makeAlly("a-unknown","Sem CD",{x:4,y:3},{ownerId:"owner-a",conditions:["paralyzed"],activeEffects:[]});
    const b=makeAlly("b-known","Com CD",{x:4,y:4},{ownerId:"owner-b",conditions:["paralyzed"],activeEffects:[{id:"hold-b",effectSpecId:"spell:hold-person",appliedRound:1,conditions:["paralyzed"],dc:18,saveType:"will"}]});
    let state=forceTurn(startCombat({seed:981,party:[caster,a,b],monsters:[makeEnemy("qa-foe","QA",{x:20,y:20})],map:OPEN_MAP,rulesVersion:"checks-v3"}),caster.id);
    state.interactiveRolls=createInteractiveRollsState({enabled:true,defaultTimeoutMs:10000,nowMs:1000},"combat");
    const entry=state.combatants.find(x=>x.id===caster.id)!.preparedEntries![0]!;
    const rng=state.rngState;
    state=applyAction(state,{type:"cast",actorId:caster.id,spellId:"remove-paralysis",preparedEntryId:entry.entryId,targetId:a.id,targetIds:[a.id,b.id]},{nowMs:2000});
    expect(state.rngState).toBe(rng);expect(state.interactiveRolls!.pending).toHaveLength(1);
    const req=state.interactiveRolls!.pending[0]!;
    expect(req.actorId).toBe(b.id);expect(state.log.some(e=>/Mestre deve arbitrar/.test(e.message))).toBe(true);
    expect(state.combatants.find(x=>x.id===a.id)!.conditions).toContain("paralyzed");
    const liveB=state.combatants.find(x=>x.id===b.id)!;liveB.activeEffects=[];liveB.conditions=[];
    const done=expirePendingRolls(JSON.parse(JSON.stringify(state)),13000).combat;
    expect(done.interactiveRolls!.recentResolved.find(r=>r.id===req.id)?.status).toBe("cancelled");
    expect(done.rngState).toBe(rng);expect(done.combatants.find(x=>x.id===caster.id)!.preparedEntries![0]!.spent).toBe(true);
  });

  test("remove-blindness-deafness cura apenas a escolha selecionada (cegueira OU surdez), e remove-disease cura doenças normais e testa NC em especiais", () => {
    const build = makeCasterBuild({
      id: "cleanse-cleric",
      classId: "cleric",
      level: 10,
      preparedSpells: {
        "cleric:3": ["remove-blindness-deafness", "remove-blindness-deafness", "remove-disease"],
      },
    });
    const cleric = combatantFromBuild(build, { x: 4, y: 4 });
    const ally = makeAlly("ally-bd", "Aliado Cego e Surdo", { x: 5, y: 4 });
    ally.conditions = ["blinded", "deafened", "diseased"];
    ally.activeEffects = [
      { id: "blind-perm", effectSpecId: "spell:blindness-deafness", appliedRound: 1, durationKind: "permanent", remainingRounds: null, conditions: ["blinded"], label: "Cegueira Permanente" },
      { id: "deaf-perm", effectSpecId: "spell:deafness", appliedRound: 1, durationKind: "permanent", remainingRounds: null, conditions: ["deafened"], label: "Surdez Permanente" },
      { id: "dis-normal", effectSpecId: "disease:filth-fever", appliedRound: 1, conditions: ["diseased"], isDisease: true, label: "Febre do Lodo" },
    ];
    applyCombatantAbilityDamage(ally, "con", 2); // doença já causou 2 CON; remove-disease NÃO deve curar esse dano!

    let state = forceTurn(
      startCombat({ seed: 66, party: [cleric, ally], monsters: [makeEnemy("orc", "Orc", { x: 20, y: 20 })], map: OPEN_MAP }),
      cleric.id,
    );
    const liveCleric = state.combatants.find((c) => c.id === cleric.id)!;
    const [rbd1, rbd2] = liveCleric.preparedEntries!.filter((e) => e.spellId === "remove-blindness-deafness");
    const rdis = liveCleric.preparedEntries!.find((e) => e.spellId === "remove-disease")!;

    // 1. Escolhe curar cegueira -> remove cegueira permanente, PRESERVA surdez!
    state = applyAction(state, {
      type: "cast",
      actorId: cleric.id,
      targetId: ally.id,
      spellId: "remove-blindness-deafness",
      preparedEntryId: rbd1!.entryId,
      cleanseChoice: "blinded",
    });
    expect(state.combatants.find((c) => c.id === ally.id)!.conditions).not.toContain("blinded");
    expect(state.combatants.find((c) => c.id === ally.id)!.conditions).toContain("deafened");

    // 2. Escolhe curar surdez -> remove surdez!
    state = advanceUntilActorTurn(state, cleric.id);
    state = applyAction(state, {
      type: "cast",
      actorId: cleric.id,
      targetId: ally.id,
      spellId: "remove-blindness-deafness",
      preparedEntryId: rbd2!.entryId,
      cleanseChoice: "deafened",
    });
    expect(state.combatants.find((c) => c.id === ally.id)!.conditions).not.toContain("deafened");

    // 3. Remover Doença: cura doença ativa, mas preserva dano prévio de CON!
    state = advanceUntilActorTurn(state, cleric.id);
    state = applyAction(state, {
      type: "cast",
      actorId: cleric.id,
      targetId: ally.id,
      spellId: "remove-disease",
      preparedEntryId: rdis.entryId,
    });
    const afterAlly = state.combatants.find((c) => c.id === ally.id)!;
    expect(afterAlly.conditions).not.toContain("diseased");
    expect(afterAlly.activeEffects?.some((e) => e.effectSpecId === "disease:filth-fever")).toBe(false);
    expect(afterAlly.abilityDamage?.con).toBe(2); // dano prévio não é apagado por Remover Doença
  });
});

describe("P1B — Quebrar Encantamento (10 rodadas, +15, escolas/5º círculo, Anyspell Maior) e Dissipar Magia Maior (+20, maldições, direcionada/área)", () => {
  test("break-enchantment canaliza 10 rodadas, quebra encantamento/transmutação/maldição <=5º, ignora >=6º não dissipável e Abjuração, e funciona via Anyspell Maior", () => {
    const build = makeCasterBuild({
      id: "be-wizard",
      classId: "wizard",
      level: 20,
      preparedSpells: { "wizard:5": ["break-enchantment"] },
    });
    const wizard = combatantFromBuild(build, { x: 4, y: 4 });
    const ally = makeAlly("ally-cursed", "Aliado Amaldiçoado", { x: 6, y: 4 });
    ally.conditions = ["paralyzed"];
    ally.activeEffects = [
      { id: "e-ench", effectSpecId: "spell:hold-person", appliedRound: 1, conditions: ["paralyzed"], school: "enchantment", casterLevel: 5, spellLevel: 3, dispellable: true, label: "Imobilizar Pessoa" },
      { id: "e-curse-5", effectSpecId: "spell:bestow-curse", appliedRound: 1, conditions: [], school: "necromancy", casterLevel: 5, spellLevel: 4, dispellable: false, isCurse: true, label: "Rogar Maldição" },
      { id: "e-undisp-6", effectSpecId: "spell:geas", appliedRound: 1, conditions: [], school: "enchantment", casterLevel: 5, spellLevel: 6, dispellable: false, label: "Missão (6º não dissipável)" },
      { id: "e-abj", effectSpecId: "spell:shield-of-faith", appliedRound: 1, conditions: [], school: "abjuration", casterLevel: 5, spellLevel: 1, dispellable: true, deflectionBonus: 2, label: "Escudo da Fé" },
      { id: "e-friendly-trans", effectSpecId: "spell:bulls-strength", sourceActorId: wizard.id, appliedRound: 1, conditions: [], school: "transmutation", casterLevel: 10, spellLevel: 2, dispellable: true, abilityBonus: { str: 4 }, label: "Força do Touro" },
    ];

    let state = forceTurn(
      startCombat({ seed: 999, party: [wizard, ally], monsters: [makeEnemy("far", "Orc Longe", { x: 22, y: 22 })], map: OPEN_MAP }),
      wizard.id,
    );
    const prep = state.combatants.find((c) => c.id === wizard.id)!.preparedEntries![0]!;

    // Rodada 1: inicia canalização de 10 rodadas
    state = applyAction(state, {
      type: "cast",
      actorId: wizard.id,
      spellId: "break-enchantment",
      preparedEntryId: prep.entryId,
      targetId: ally.id,
      targetIds: [ally.id],
    });
    expect(state.combatants.find((c) => c.id === wizard.id)!.pendingSpellCast?.roundsTotal).toBe(10);

    // Rodadas 2..10: continua sem gastar outro espaço
    for (let r = 2; r <= 10; r += 1) {
      state = advanceUntilActorTurn(state, wizard.id);
      const cont = getLegalActions(state, wizard.id).find((a) => a.type === "cast" && a.continueCast)!;
      expect(cont).toBeDefined();
      state = applyAction(state, cont);
    }
    // Início da rodada 11: resolve Quebrar Encantamento!
    state = advanceUntilActorTurn(state, wizard.id);
    const afterAlly = state.combatants.find((c) => c.id === ally.id)!;
    const dispelLogs = state.log.filter((e) => e.type === "dispel" && e.targetId === ally.id);
    // Verifica teto +15 (mesmo sendo NC 20!)
    expect(dispelLogs.length).toBeGreaterThanOrEqual(2);
    expect(dispelLogs.every((e) => e.bonus === 15)).toBe(true);
    // 6º círculo não dissipável, Abjuração e buff benéfico aliado DEVEM permanecer intocados!
    expect(afterAlly.activeEffects?.some((e) => e.id === "e-undisp-6")).toBe(true);
    expect(afterAlly.activeEffects?.some((e) => e.id === "e-abj")).toBe(true);
    expect(afterAlly.activeEffects?.some((e) => e.id === "e-friendly-trans")).toBe(true);
    // Encantamento NC 5 (CD 16) e Maldição 4º NC 5 (CD 16) com bônus +15 (mínimo 16 no d20!) são garantidamente quebrados!
    expect(afterAlly.activeEffects?.some((e) => e.id === "e-ench")).toBe(false);
    expect(afterAlly.activeEffects?.some((e) => e.id === "e-curse-5")).toBe(false);

    // Preservação de Anyspell Maior: break-enchantment (Mago 5º) É preparável via Anyspell Maior (domínio 6º)
    // enquanto dispel-magic-greater (Mago 6º) NÃO é!
    const ramzaLike = makeCasterBuild({
      id: "anyspell-cleric",
      classId: "cleric",
      level: 13,
      domains: ["domain:spell", "domain:sun"],
      domainPreparedSpells: { "cleric:6": "anyspell-greater" },
      feats: ["toughness"],
    });
    ramzaLike.gmApprovedRituals = [SPELL_DOMAIN_GM_APPROVAL_ID];
    ramzaLike.inventoryInstances = [
      {
        instanceId: "scroll-be",
        itemId: "scroll-arcane-break-enchantment-cl9",
        quantity: 1,
        charges: 1,
        identified: true,
        origin: "gm",
        rulesVersion: "srd-3.5-v1",
      },
      {
        instanceId: "scroll-gdm",
        itemId: "scroll-arcane-dispel-magic-greater-cl11",
        quantity: 1,
        charges: 1,
        identified: true,
        origin: "gm",
        rulesVersion: "srd-3.5-v1",
      },
    ];
    const okPrep = validateAnyspellPreparation({
      build: ramzaLike,
      wisdomScore: 20,
      domainSlotCircle: 6,
      targetSpell: {
        id: "break-enchantment",
        namePt: "Quebrar Encantamento",
        school: "abjuration",
        descriptors: [],
        support: "reference",
        levelsByList: { wizard: 5, sorcerer: 5, bard: 4, cleric: 5, "domain:spell": 5 },
        components: { verbal: true, somatic: true, material: false, focus: false, divineFocus: false, xpCost: false },
        castingTimePt: "1 minuto",
        rangeTextPt: "Curto",
        durationTextPt: "Instantânea",
        saveTextPt: "Veja o texto",
        srTextPt: "Não",
        summaryPt: "Quebrar Encantamento",
      },
      arcaneListId: "wizard",
      sourceKind: "scroll",
      sourceInstanceId: "scroll-be",
      nowIso: "2026-12-26T16:00:00Z",
    });
    expect(okPrep.ok).toBe(true);
    if (okPrep.ok) {
      expect(okPrep.executable).toBe(true);
      expect(okPrep.preparation.arcaneListId).toBe("wizard");
      expect(okPrep.preparation.arcaneCircle).toBe(5);
      expect(okPrep.preparation.entryId).toBe(anyspellDomainEntryId("cleric", "anyspell-greater"));
    }

    const rejectedGdm = validateAnyspellPreparation({
      build: ramzaLike,
      wisdomScore: 20,
      domainSlotCircle: 6,
      targetSpell: {
        id: "dispel-magic-greater",
        namePt: "Dissipar Magia Maior",
        school: "abjuration",
        descriptors: [],
        support: "reference",
        levelsByList: { wizard: 6, sorcerer: 6, cleric: 6, druid: 6 },
        components: { verbal: true, somatic: true, material: false, focus: false, divineFocus: false, xpCost: false },
        castingTimePt: "1 ação padrão",
        rangeTextPt: "Médio",
        durationTextPt: "Instantânea",
        saveTextPt: "Nenhum",
        srTextPt: "Não",
        summaryPt: "Dissipar Magia Maior",
      },
      arcaneListId: "wizard",
      sourceKind: "scroll",
      sourceInstanceId: "scroll-gdm",
      nowIso: "2026-12-26T16:00:00Z",
    });
    expect(rejectedGdm.ok).toBe(false);
  });

  test("Dispel Magic normal succeeds at CL20 on proven own spells without a fake die; foreign and unknown sources require actual checks", () => {
    const cleric=combatantFromBuild(makeCasterBuild({id:"qa-dispeller",classId:"cleric",level:20,preparedSpells:{"cleric:3":["dispel-magic"]}}),{x:4,y:4});
    const ally=makeAlly("ally-qa","Aliado QA",{x:6,y:4});
    ally.activeEffects=[
      {id:"our-own",effectSpecId:"spell:shield-of-faith",label:"Escudo próprio",sourceActorId:cleric.id,appliedRound:1,conditions:[],casterLevel:20,dispellable:true,deflectionBonus:5},
      {id:"other",effectSpecId:"spell:bless",label:"Bênção alheia",sourceActorId:"different-caster",appliedRound:1,conditions:[],casterLevel:20,dispellable:true,attackBonus:1},
      {id:"unknown",effectSpecId:"spell:aid",label:"Ajuda origem ausente",appliedRound:1,conditions:[],casterLevel:20,dispellable:true,attackBonus:1},
      {id:"non-dispellable",effectSpecId:"spell:bestow-curse",sourceActorId:cleric.id,appliedRound:1,conditions:[],casterLevel:20,dispellable:false},
    ];
    const enemy=makeEnemy("qa-foe","Inimigo",{x:15,y:15});
    const state=forceTurn(startCombat({seed:123,party:[cleric,ally],monsters:[enemy],map:OPEN_MAP}),cleric.id);
    const actualActor=state.combatants.find(c=>c.id===cleric.id)!;
    const entry=actualActor.preparedEntries!.find(e=>e.spellId==="dispel-magic")!;
    const action=getLegalActions(state,actualActor.id).find(a=>a.type==="cast"&&a.spellId==="dispel-magic"&&a.targetId===ally.id);
    expect(action).toBeDefined();
    if(!action)throw Error("Actual legal Dispel missing");
    const next=applyAction(state,{...action,preparedEntryId:entry.entryId});
    const target=next.combatants.find(c=>c.id===ally.id)!;
    expect(target.activeEffects?.map(e=>e.id).sort()).toEqual(["non-dispellable","other","unknown"]);
    expect(next.combatants.find(c=>c.id===cleric.id)!.preparedEntries?.filter(e=>e.spent).map(e=>e.entryId)).toEqual([entry.entryId]);
    expect(state.combatants.find(c=>c.id===ally.id)?.activeEffects?.some(e=>e.id==="our-own")).toBe(true);
    const events=next.log.filter(e=>e.type==="dispel");
    const auto=events.find(e=>e.message.includes("Escudo próprio"));
    expect(auto).toMatchObject({dc:31,total:31,message:expect.stringContaining("sucesso automático")});
    expect(auto?.dice).toBeUndefined();
    expect(events.filter(e=>e.dice?.length).map(e=>[e.dc,e.bonus])).toEqual([[31,10],[31,10]]);
  });

  test("Dispel Magic normal removes only own proven spell-form automatically; foreign/unknown and supernatural forms do not get this exception",()=>{
    for(const origin of ["own","other","unknown","wild"] as const){
      const caster=combatantFromBuild(makeCasterBuild({id:"qa-caster",classId:"cleric",level:20,preparedSpells:{"cleric:3":["dispel-magic"]}}),{x:4,y:4});
      const ally=combatantFromBuild(makeCasterBuild({id:"qa-shifter",classId:"druid",level:13}),{x:7,y:6});
      const foe=makeEnemy("qa-enemy","Inimigo",{x:18,y:18});
      let state=forceTurn(startCombat({seed:12,party:[caster,ally],monsters:[foe],map:OPEN_MAP}),caster.id);
      const actor=state.combatants.find(c=>c.id===caster.id)!;
      const transformed=state.combatants.find(c=>c.id===ally.id)!;
      const result=origin==="wild"
        ? applyTransformationToCombatant(state,transformed,{sourceKind:"wild-shape",formId:"wolf"})
        : applyTransformationToCombatant(state,transformed,{sourceKind:"polymorph",formId:"troll",casterLevel:20,verifiedSpellSource:true,...(origin==="own"?{casterActorId:actor.id}:origin==="other"?{casterActorId:"qa-foreign-caster"}:{})});
      expect(result.ok).toBe(true);
      if(!result.ok)throw Error(result.error);
      expect(transformed.activeTransformation?.dispellable).toBe(origin!=="wild");
      const entry=actor.preparedEntries!.find(e=>e.spellId==="dispel-magic")!;
      const action=getLegalActions(state,actor.id).find(a=>a.type==="cast"&&a.spellId==="dispel-magic"&&a.targetId===ally.id);
      if(!action)throw Error("Actual legal Dispel missing");
      state=applyAction(state,{...action,preparedEntryId:entry.entryId});
      const after=state.combatants.find(c=>c.id===ally.id)!;
      expect(Boolean(after.activeTransformation)).toBe(origin!=="own");
      const dispel=state.log.filter(e=>e.type==="dispel").at(-1);
      if(origin==="own"){
        expect(dispel).toMatchObject({dc:31,total:31,message:expect.stringContaining("sucesso automático")});
        expect(dispel?.dice).toBeUndefined();
        expect(state.log.some(e=>e.type==="revert-form"&&e.actorId===ally.id)).toBe(true);
      }else if(origin==="wild"){
        expect(dispel).toBeUndefined();
      }else{
        expect(dispel).toMatchObject({dc:31,bonus:10,dice:[expect.objectContaining({sides:20})]});
      }
    }
  });

  test("dispel-magic-greater usa bônus até +20, dissipa maldições não dissipáveis por dispel-magic, ignora RM, tem sucesso automático nas próprias magias e modo área limita 1 efeito de maior NC por criatura", () => {
    const build = makeCasterBuild({
      id: "gdm-cleric",
      classId: "cleric",
      level: 20,
      preparedSpells: {
        "cleric:3": ["dispel-magic"],
        "cleric:6": ["dispel-magic-greater", "dispel-magic-greater"],
      },
    });
    const cleric = combatantFromBuild(build, { x: 4, y: 4 });
    const enemy = makeEnemy("archmage", "Arquimago Inimigo", { x: 10, y: 4 }, { spellResistance: 40 });
    enemy.activeEffects = [
      { id: "e-curse", effectSpecId: "spell:bestow-curse", appliedRound: 1, conditions: [], casterLevel: 10, dispellable: false, isCurse: true, label: "Maldição Persistente" },
      { id: "e-own", effectSpecId: "spell:shield-of-faith", sourceActorId: cleric.id, appliedRound: 1, conditions: [], casterLevel: 20, dispellable: true, deflectionBonus: 5, label: "Escudo da Fé Próprio" },
      { id: "e-amf", effectSpecId: "spell:antimagic-field", appliedRound: 1, conditions: [], casterLevel: 15, dispellable: false, antimagicFieldRadiusFeet: 10, label: "Campo Antimagia" },
    ];
    const enemy2 = makeEnemy("acolyte", "Acólito Próximo", { x: 11, y: 4 });
    enemy2.activeEffects = [
      { id: "e-low", effectSpecId: "spell:mage-armor", appliedRound: 1, conditions: [], casterLevel: 3, dispellable: true, armorBonus: 4, label: "Armadura Arcana (NC 3)" },
      { id: "e-high", effectSpecId: "spell:shield-of-faith", appliedRound: 1, conditions: [], casterLevel: 8, dispellable: true, deflectionBonus: 3, label: "Escudo da Fé (NC 8)" },
    ];

    // 1. Dispel Magic comum NÃO dissipa maldição `dispellable: false` e usa bônus máx. +10
    const state = forceTurn(
      startCombat({ seed: 123, party: [cleric], monsters: [enemy, enemy2], map: OPEN_MAP }),
      cleric.id,
    );
    const dmEntry = state.combatants.find((c) => c.id === cleric.id)!.preparedEntries!.find((e) => e.spellId === "dispel-magic")!;
    const afterDm = applyAction(state, {
      type: "cast",
      actorId: cleric.id,
      targetId: enemy.id,
      spellId: "dispel-magic",
      preparedEntryId: dmEntry.entryId,
    });
    expect(afterDm.combatants.find((c) => c.id === enemy.id)!.activeEffects?.some((e) => e.id === "e-curse")).toBe(true);
    expect(afterDm.log.filter((e) => e.type === "dispel" && e.dice?.length).every((e) => e.bonus === 10)).toBe(true);

    // 2. Dissipar Magia Maior direcionado: ignora RM 40, bônus +20, dissipa maldição (CD 21 <= 1+20!) e sucesso automático na própria magia, preservando Campo Antimagia!
    const gdmEntries = state.combatants.find((c) => c.id === cleric.id)!.preparedEntries!.filter((e) => e.spellId === "dispel-magic-greater");
    const afterGdmTargeted = applyAction(state, {
      type: "cast",
      actorId: cleric.id,
      targetId: enemy.id,
      spellId: "dispel-magic-greater",
      preparedEntryId: gdmEntries[0]!.entryId,
      dispelMode: "targeted",
    });
    expect(afterGdmTargeted.log.some((e) => e.type === "spell-resistance")).toBe(false);
    const enemyAfterTargeted = afterGdmTargeted.combatants.find((c) => c.id === enemy.id)!;
    expect(enemyAfterTargeted.activeEffects?.some((e) => e.id === "e-curse")).toBe(false);
    expect(enemyAfterTargeted.activeEffects?.some((e) => e.id === "e-own")).toBe(false);
    expect(enemyAfterTargeted.activeEffects?.some((e) => e.id === "e-amf")).toBe(true);
    expect(afterGdmTargeted.log.some((e) => e.type === "dispel" && e.bonus === 20)).toBe(true);
    expect(afterGdmTargeted.log.some((e) => e.type === "dispel" && /sucesso automático/i.test(e.message))).toBe(true);

    // 3. Dissipar Magia Maior em ÁREA (explosão 6 m): em enemy2 (que tem 2 buffs NC 8 e NC 3), dissipa o de MAIOR NC primeiro e PARA após 1 efeito!
    const afterGdmArea = applyAction(state, {
      type: "cast",
      actorId: cleric.id,
      targetId: enemy.id,
      spellId: "dispel-magic-greater",
      preparedEntryId: gdmEntries[0]!.entryId,
      dispelMode: "area",
    });
    const enemy2AfterArea = afterGdmArea.combatants.find((c) => c.id === enemy2.id)!;
    expect(enemy2AfterArea.activeEffects?.some((e) => e.id === "e-high")).toBe(false);
    expect(enemy2AfterArea.activeEffects?.some((e) => e.id === "e-low")).toBe(true); // máximo 1 efeito por criatura em área!
  });
});

describe("P1B — Resistência à Magia (RM 12+NC não acumulativa, combate, Ficha Viva, DMM Estender vs Persistente, exploração e Fog/ACL)", () => {
  test("spell-resistance concede RM 12+NC sem acumular, bloqueia magias inimigas com RM, atualiza Ficha Viva, aceita Estender/DMM Estender e recusa Persistente", () => {
    const build = makeCasterBuild({
      id: "sr-cleric",
      classId: "cleric",
      level: 14,
      preparedSpells: { "cleric:5": ["spell-resistance", "spell-resistance"] },
      feats: ["toughness", "extend-spell", "persistent-spell", "divine-metamagic"],
      divineMetamagicFeatId: "extend-spell",
    });
    const cleric = combatantFromBuild(build, { x: 4, y: 4 });
    const ally = makeAlly("ally-sr", "Aliado", { x: 5, y: 4 });
    const innateSrAlly = makeAlly("ally-innate", "Contemplativo RM 28", { x: 4, y: 5 }, { spellResistance: 28 });
    const enemyMage = makeEnemy("mage", "Mago Inimigo", { x: 10, y: 4 }, {
      casterLevel: 5,
      spellcasting: "prepared",
      spells: [{ id: "magic-missile", remaining: 2 }],
    });

    // Metamagia: Estender ✅, Persistente ❌ (alcance Toque)
    expect(validateDurationMetamagic(build.feats, "spell-resistance", "extend-spell")).toBeNull();
    expect(validateDurationMetamagic(build.feats, "spell-resistance", "persistent-spell")).toMatch(/pessoal ou fixo/i);

    let state = forceTurn(
      startCombat({ seed: 202, party: [cleric, ally, innateSrAlly], monsters: [enemyMage], map: OPEN_MAP }),
      cleric.id,
    );
    const liveCleric = state.combatants.find((c) => c.id === cleric.id)!;
    const [sr1, sr2] = liveCleric.preparedEntries!;
    expect(validateDivineMetamagic(liveCleric, sr1, { featId: "extend-spell", paidWithDmm: true })).toBeNull();
    expect(validateSceneBuffEntry(liveCleric, sr1)).toBeNull();

    // 1. Conjura Resistência à Magia com DMM Estender (2 expulsões -> dobra para 28 min = 280 rodadas!)
    const turnBefore = liveCleric.turnUndeadRemaining!;
    state = applyAction(state, {
      type: "cast",
      actorId: cleric.id,
      targetId: ally.id,
      spellId: "spell-resistance",
      preparedEntryId: sr1!.entryId,
      metamagic: { featId: "extend-spell", paidWithDmm: true },
    });
    const afterCleric = state.combatants.find((c) => c.id === cleric.id)!;
    const wardedAlly = state.combatants.find((c) => c.id === ally.id)!;
    expect(afterCleric.turnUndeadRemaining).toBe(turnBefore - 2);
    expect(effectiveSpellResistance(wardedAlly)).toBe(26); // 12 + 14
    expect(wardedAlly.activeEffects?.find((e) => e.effectSpecId === "spell:spell-resistance")?.remainingRounds).toBe(280);

    // Ficha Viva reflete RM 26 imediatamente!
    const sheet = projectEffectiveSheetView({
      combatant: wardedAlly,
      combat: state,
      context: "arena-local",
      viewerRole: "owner",
    });
    expect(sheet.capabilities.spellResistance).toBe(26);

    // 2. Não acumula com RM inata maior (28 > 26 -> permanece 28, nunca 54!)
    state = advanceUntilActorTurn(state, cleric.id);
    state = applyAction(state, {
      type: "cast",
      actorId: cleric.id,
      targetId: innateSrAlly.id,
      spellId: "spell-resistance",
      preparedEntryId: sr2!.entryId,
    });
    expect(effectiveSpellResistance(state.combatants.find((c) => c.id === innateSrAlly.id)!)).toBe(28);

    // 3. Mago inimigo NC 5 lançando Mísseis Mágicos contra RM 26 (máx 20+5=25 < 26) é 100% bloqueado pela RM!
    state = forceTurn(state, enemyMage.id);
    const hpBefore = state.combatants.find((c) => c.id === ally.id)!.hp;
    state = applyAction(state, {
      type: "cast",
      actorId: enemyMage.id,
      targetId: ally.id,
      spellId: "magic-missile",
    });
    expect(state.combatants.find((c) => c.id === ally.id)!.hp).toBe(hpBefore);
    expect(state.log.some((e) => e.type === "spell-resistance" && e.targetId === ally.id && e.dc === 26)).toBe(true);

    // 4. Exploração (`resolvePreparedSceneBuff`) + persistência em HeroVitals + expiração em descanso longo (8h)
    const sceneCleric = combatantFromBuild(build, { x: 2, y: 2 });
    const sceneAlly = makeAlly("scene-ally", "Aliado Cena", { x: 3, y: 2 });
    const sceneRes = resolvePreparedSceneBuff({
      map: OPEN_MAP,
      party: [sceneCleric, sceneAlly],
      actorId: sceneCleric.id,
      targetId: sceneAlly.id,
      preparedEntryId: sceneCleric.preparedEntries![0]!.entryId,
      seed: 12,
      elapsedRounds: 0,
    });
    const buffedSceneAlly = sceneRes.party.find((c) => c.id === sceneAlly.id)!;
    expect(effectiveSpellResistance(buffedSceneAlly)).toBe(26);
    const vitals = extractHeroVitals(buffedSceneAlly, "2026-12-26T16:00:00Z");
    const reloaded = makeAlly("scene-ally", "Aliado Cena", { x: 3, y: 2 });
    applyHeroVitalsToCombatant(reloaded, vitals);
    expect(effectiveSpellResistance(reloaded)).toBe(26);
    // Após descanso longo de 8h (28800 s > 14 min = 840 s), Resistência à Magia expira!
    const afterRestVitals = advanceHeroVitalsGameTime(vitals, LONG_REST_SECONDS, "2026-12-27T00:00:00Z", {
      isLongRest: true,
    });
    const afterRestAlly = makeAlly("scene-ally", "Aliado Cena", { x: 3, y: 2 });
    applyHeroVitalsToCombatant(afterRestAlly, afterRestVitals);
    expect(effectiveSpellResistance(afterRestAlly)).toBe(0);
  });

  test("Fog of War e ACL: rejeita targetIds contendo inimigo oculto sob Cloud of War com erro genérico e sem gastar slot", () => {
    const build = makeCasterBuild({
      id: "fog-cleric",
      classId: "cleric",
      level: 14,
      preparedSpells: { "cleric:5": ["cure-light-wounds-mass"] },
    });
    const cleric = combatantFromBuild(build, { x: 2, y: 2 });
    const ally = makeAlly("fog-ally", "Aliado Visível", { x: 3, y: 2 }, { hp: 30 });
    const hiddenUndead = makeEnemy("hidden-undead", "Esqueleto Furtivo", { x: 5, y: 2 }, {
      undead: true,
      creatureType: "Undead",
    });

    const state = forceTurn(
      startCombat({ seed: 707, party: [cleric, ally], monsters: [hiddenUndead], map: OPEN_MAP }),
      cleric.id,
    );
    const prep = state.combatants.find((c) => c.id === cleric.id)!.preparedEntries![0]!;
    const vision = createInitialSessionVisionState({
      enabled: true,
      mode: "party",
      ambientLight: "darkness",
    });
    vision.stealthedUnits = { [hiddenUndead.id]: { hideTotal: 45, spottedByHeroIds: [] } };

    const forged: CombatAction = {
      type: "cast",
      actorId: cleric.id,
      spellId: "cure-light-wounds-mass",
      preparedEntryId: prep.entryId,
      targetId: ally.id,
      targetIds: [ally.id, hiddenUndead.id],
    };

    expect(() =>
      resolveCampaignActionWithFogBump({ combat: state, action: forged, vision }),
    ).toThrow(/indisponível/i);
    expect(() =>
      resolveCombatActionWithFogBump({ combat: state, action: forged, vision, applyOpts: {} }),
    ).toThrow(/ilegal|visão/i);
    expect(state.combatants.find((c) => c.id === cleric.id)!.preparedEntries![0]!.spent).toBe(false);
  });

  test("RM inata ou concedida resiste a cura inofensiva de outro conjurador, nunca à própria magia", () => {
    const caster = combatantFromBuild(makeCasterBuild({id:"sr-healer",classId:"cleric",level:14,
      preparedSpells:{"cleric:5":["cure-light-wounds-mass"]}}),{x:2,y:2});
    caster.hp=caster.maxHp-15;
    caster.spellResistance=99;
    const ally=makeAlly("sr-ally","Aliado protegido",{x:3,y:2},{hp:10,spellResistance:99});
    const foe=makeEnemy("sr-foe","Inimigo",{x:10,y:10});
    let state=forceTurn(startCombat({seed:812,party:[caster,ally],monsters:[foe],map:OPEN_MAP}),caster.id);
    const prep=state.combatants.find(c=>c.id===caster.id)!.preparedEntries![0]!;
    const selfHp=state.combatants.find(c=>c.id===caster.id)!.hp;
    const allyHp=state.combatants.find(c=>c.id===ally.id)!.hp;
    state=applyAction(state,{type:"cast",actorId:caster.id,spellId:"cure-light-wounds-mass",preparedEntryId:prep.entryId,targetId:caster.id,targetIds:[caster.id,ally.id]});
    expect(state.combatants.find(c=>c.id===caster.id)!.hp).toBeGreaterThan(selfHp);
    expect(state.combatants.find(c=>c.id===ally.id)!.hp).toBe(allyHp);
    expect(state.log.some(e=>e.type==="spell-resistance" && e.targetId===ally.id)).toBe(true);
    expect(state.combatants.find(c=>c.id===caster.id)!.preparedEntries![0]!.spent).toBe(true);
  });

  test("privacidade de conjuração pendente: jogadores e MCP não recebem alvos ocultos ou fonte de outro ator", () => {
    const cleric = combatantFromBuild(makeCasterBuild({
      id: "owner-cleric", classId:"cleric", level:14,
      preparedSpells: {"cleric:5":["break-enchantment"]},
    }), {x:2,y:2});
    const ally = makeAlly("other-hero", "Aliado", {x:3,y:2});
    const enemy = makeEnemy("visible-enemy", "Inimigo", {x:4,y:2});
    const hidden = makeEnemy("hidden-unique-id", "Oculto", {x:5,y:2});
    const state = startCombat({seed:801, party:[cleric,ally],monsters:[enemy,hidden],map:OPEN_MAP});
    const makePending = (targetIds: string[]) => ({
      spellId:"break-enchantment", preparedEntryId:"segredo-preparo", targetIds,
      casterLevel:14, spellAbility:"wis" as const, spellLevel:5,
      startedRound:1,lastChanneledRound:1,roundsTotal:10,roundsCompleted:1,
    });
    const actor = state.combatants.find(c=>c.id===cleric.id)!;
    const other = state.combatants.find(c=>c.id===ally.id)!;
    const visibleEnemy = state.combatants.find(c=>c.id===enemy.id)!;
    actor.pendingSpellCast=makePending([ally.id,hidden.id]);
    other.pendingSpellCast=makePending([ally.id]);
    visibleEnemy.pendingSpellCast=makePending([hidden.id]);

    const vision=createInitialSessionVisionState({enabled:true,mode:"party",ambientLight:"bright"});
    vision.stealthedUnits={[hidden.id]:{hideTotal:99,spottedByHeroIds:[]}};
    const projectedStory=projectCampaignCombatForViewer({combat:state,vision,viewerHeroIds:[cleric.id],stripSecrets:true}).combat;
    expect(projectedStory.combatants.find(c=>c.id===hidden.id)).toBeUndefined();
    expect(projectedStory.combatants.every(c=>!c.pendingSpellCast)).toBe(true);
    const noFog=projectCampaignCombatForViewer({combat:state,vision:null,viewerHeroIds:[cleric.id]}).combat;
    expect(noFog.combatants.find(c=>c.id===cleric.id)?.pendingSpellCast).toBeDefined();
    expect(noFog.combatants.filter(c=>c.id!==cleric.id).every(c=>!c.pendingSpellCast)).toBe(true);

    const projectedGm=projectCombatForPlayer(state,{...DEFAULT_GM_CAMPAIGN_SETTINGS,showEnemyHpToPlayers:true},new Set([hidden.id]),[cleric.id]).combat;
    expect(projectedGm.combatants.every(c=>!c.pendingSpellCast)).toBe(true);
    expect(actor.pendingSpellCast?.targetIds).toContain(hidden.id); // autoridade intacta

    const forged: CombatAction={type:"cast",actorId:cleric.id,spellId:"break-enchantment",targetId:ally.id,targetIds:[ally.id,hidden.id]};
    const valid: CombatAction={...forged,targetIds:[ally.id]};
    const perception={visibilityPolicy:"combatant_perception" as const,perceivedCombatantIds:new Set([cleric.id,ally.id,enemy.id]),combatants:[],asciiBoard:"",boardLegend:[]};
    const allowed=filterLegalActionsByPerception([forged,valid],cleric.id,perception);
    expect(allowed).toEqual([valid]);
    expect(matchActionAgainstLegal(allowed,{action:forged})).toBeNull();
    expect(matchActionAgainstLegal(allowed,{action:valid})?.matched).toEqual(valid);
  });

  test("UI React: ActionBar multi-alvo/seletores/continuação/motivos bloqueados, PreparedCircleCard e SceneBuffPanel exibem bloqueios P1B", () => {
    const build = makeCasterBuild({
      id: "ui-cleric",
      classId: "cleric",
      level: 14,
      preparedSpells: {
        "cleric:3": ["remove-blindness-deafness"],
        "cleric:4": ["restoration"],
        "cleric:5": ["cure-light-wounds-mass", "spell-resistance"],
        "cleric:7": ["restoration-greater"],
      },
    });
    const cleric = combatantFromBuild(build, { x: 4, y: 4 });
    const ally = makeAlly("ally-ui", "Aliado UI", { x: 5, y: 4 }, { hp: 30 });
    const state = forceTurn(
      startCombat({ seed: 11, party: [cleric, ally], monsters: [makeEnemy("orc", "Orc", { x: 18, y: 18 })], map: OPEN_MAP }),
      cleric.id,
    );
    const liveCleric = state.combatants.find((c) => c.id === cleric.id)!;
    const legal = getLegalActions(state, cleric.id);

    // 1. ActionBar com multi-alvo em cure-light-wounds-mass + botão Conjurar (2/14)
    const onAction = vi.fn();
    const onOptions = vi.fn();
    const { rerender } = render(
      <ActionBar
        actor={liveCleric}
        mode="cast"
        spellId="cure-light-wounds-mass"
        legal={legal}
        hint="Escolha alvos"
        disabled={false}
        combatantNames={{ [cleric.id]: cleric.name, [ally.id]: ally.name }}
        spellCastOptions={{ targetIds: [cleric.id, ally.id] }}
        onSpellCastOptions={onOptions}
        onTarget={() => {}}
        onMode={() => {}}
        onSpell={() => {}}
        onAction={onAction}
      />,
    );
    const castMultiBtn = screen.getByRole("button", { name: /Conjurar \(2\/14\)/ });
    fireEvent.click(castMultiBtn);
    expect(onAction).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "cast",
        spellId: "cure-light-wounds-mass",
        targetIds: [cleric.id, ally.id],
      }),
    );

    // 2. ActionBar com remove-blindness-deafness mostra seletor Cegueira/Surdez
    rerender(
      <ActionBar
        actor={liveCleric}
        mode="cast"
        spellId="remove-blindness-deafness"
        legal={legal}
        hint="Escolha alvo"
        disabled={false}
        spellCastOptions={{ cleanseChoice: "blinded" }}
        onSpellCastOptions={onOptions}
        onTarget={() => {}}
        onMode={() => {}}
        onSpell={() => {}}
        onAction={onAction}
      />,
    );
    expect(screen.getByLabelText(/Condição a remover em Remover Cegueira\/Surdez/i)).toBeTruthy();

    // 3. Grimório exibe razão visível para Restauração (100 PO) e Restauração Maior (500 XP)
    const view = buildGrimoireView(build);
    const progression = view.progressions[0]!;
    const circle4 = progression.circles.find((c) => c.circle === 4)!;
    const circle7 = progression.circles.find((c) => c.circle === 7)!;
    render(
      <PreparedCircleCard
        progression={progression}
        circleView={circle4}
        editable={false}
        busy={false}
        combatMode={false}
        expanded={true}
        onOpenCompendium={() => {}}
        onOpenPicker={() => {}}
        onAddCopy={() => {}}
        onRemoveCopy={() => {}}
        onClearCircle={async () => true}
        onForgetKnown={() => {}}
      />,
    );
    expect(screen.getAllByText(/100 PO/).length).toBeGreaterThanOrEqual(1);

    render(
      <PreparedCircleCard
        progression={progression}
        circleView={circle7}
        editable={false}
        busy={false}
        combatMode={false}
        expanded={true}
        onOpenCompendium={() => {}}
        onOpenPicker={() => {}}
        onAddCopy={() => {}}
        onRemoveCopy={() => {}}
        onClearCircle={async () => true}
        onForgetKnown={() => {}}
      />,
    );
    expect(screen.getAllByText(/500 XP/).length).toBeGreaterThanOrEqual(1);

    // 4. SceneBuffPanel oferece Resistência à Magia em exploração e exibe aviso visível das bloqueadas
    const vitals = extractHeroVitals(liveCleric, "2026-12-26T16:00:00Z");
    render(
      <SceneBuffPanel
        build={build}
        vitals={vitals}
        targets={[{ id: build.id, name: build.name }, { id: ally.id, name: ally.name }]}
        busy={false}
        onSend={async () => {}}
      />,
    );
    expect(screen.getByRole("option", { name: /Resistência à Magia/ })).toBeTruthy();
    expect(screen.getAllByText(/500 XP/).length).toBeGreaterThanOrEqual(1);
  });
});

// Garantir que ataques e velocidades sob exaustão / níveis negativos seguem SRD 3.5
describe("P1B — Regressões de condições Exausto, Surdo e Níveis Negativos nos breakdowns canônicos", () => {
  test("Exausto aplica −6 FOR/DES e metade da velocidade; níveis negativos aplicam −1 ataques/TRs/NC e −5 PV efetivos restauráveis", () => {
    const ally = makeAlly("stat-ally", "Aliado Teste", { x: 2, y: 2 });
    const baseAtk = effectiveAttackProfileBreakdown(ally, ally.attacks[0]!).attackBonus;
    const baseFort = effectiveSaveBreakdownDetailed(ally, "fort").total;
    const baseSpeed = effectiveSpeedBreakdown(ally).totalFeet;
    const baseMaxHp = ally.maxHp;

    ally.conditions = ["exhausted"];
    expect(effectiveAbilityScoreDetailed(ally, "str")).toBe(HERO_SCORES.str - 6);
    expect(effectiveAbilityScoreDetailed(ally, "dex")).toBe(HERO_SCORES.dex - 6);
    expect(effectiveSpeedBreakdown(ally).totalFeet).toBe(Math.floor(baseSpeed / 2 / 5) * 5);

    ally.conditions = [];
    applyNegativeLevels(ally, 2);
    expect(activeNegativeLevels(ally)).toBe(2);
    expect(ally.maxHp).toBe(baseMaxHp - 10);
    expect(effectiveAttackProfileBreakdown(ally, ally.attacks[0]!).attackBonus).toBe(baseAtk - 2);
    expect(effectiveSaveBreakdownDetailed(ally, "fort").total).toBe(baseFort - 2);
  });

  test("Rajada Mística de Bruxo respeita RM concedida por spell-resistance; Surdo aplica −4 iniciativa e 20% falha verbal; remove-disease testa doença especial e break-enchantment libera petrificação e item amaldiçoado CD 25", () => {
    // 1. Bruxo vs spell-resistance (RM 28 vs Bruxo NC 5 -> máx 25 < 28, resistido!)
    const clericBuild = makeCasterBuild({
      id: "rm-cleric",
      classId: "cleric",
      level: 16,
      preparedSpells: { "cleric:5": ["spell-resistance"] },
    });
    const warlockBuild: CharacterBuild = {
      id: "eb-warlock",
      name: "Bruxo Teste",
      raceId: "human",
      classId: "warlock",
      level: 5,
      alignment: "CN",
      baseScores: HERO_SCORES,
      levelScores: {},
      skillRanks: {},
      feats: ["toughness"],
      weaponId: "dagger",
      armorId: null,
      shieldId: null,
      spells: [],
      xp: 10000,
      goldCp: 0,
    };
    const cleric = combatantFromBuild(clericBuild, { x: 4, y: 4 });
    const ally = makeAlly("warded", "Alvo Protegido", { x: 5, y: 4 });
    const warlock = combatantFromBuild(warlockBuild, { x: 9, y: 4 });
    warlock.team = "monsters";
    warlock.bab = 20; // garante acerto no toque à distância para testar RM

    let state = forceTurn(
      startCombat({ seed: 414, party: [cleric, ally], monsters: [warlock], map: OPEN_MAP }),
      cleric.id,
    );
    const srPrep = state.combatants.find((c) => c.id === cleric.id)!.preparedEntries![0]!;
    state = applyAction(state, {
      type: "cast",
      actorId: cleric.id,
      targetId: ally.id,
      spellId: "spell-resistance",
      preparedEntryId: srPrep.entryId,
    });
    expect(effectiveSpellResistance(state.combatants.find((c) => c.id === ally.id)!)).toBe(28);
    const allyHpBeforeBlast = state.combatants.find((c) => c.id === ally.id)!.hp;
    state = forceTurn(state, warlock.id);
    state = applyAction(state, {
      type: "eldritch-blast",
      actorId: warlock.id,
      targetId: ally.id,
    });
    expect(state.combatants.find((c) => c.id === ally.id)!.hp).toBe(allyHpBeforeBlast);
    expect(
      state.log.some(
        (e) => e.targetId === ally.id && e.dc === 28 && /RM|Resistência à Magia/i.test(e.message),
      ),
    ).toBe(true);

    // 2. Surdo aplica −4 na iniciativa (Ficha Viva) e causa 20% falha em magias com componente verbal
    const deafClericBuild = makeCasterBuild({
      id: "deaf-cleric",
      classId: "cleric",
      level: 8,
      preparedSpells: { "cleric:1": ["cure-light-wounds"] },
    });
    const normalCleric = combatantFromBuild(deafClericBuild, { x: 4, y: 4 });
    const deafCleric = combatantFromBuild(deafClericBuild, { x: 4, y: 4 });
    deafCleric.conditions = ["deafened"];
    const baseSheet = projectEffectiveSheetView({ combatant: normalCleric, context: "arena-local", viewerRole: "owner" });
    const deafSheet = projectEffectiveSheetView({ combatant: deafCleric, context: "arena-local", viewerRole: "owner" });
    expect(deafSheet.initiative.current).toBe(baseSheet.initiative.current - 4);

    let verbalFailed = false;
    for (let seed = 1; seed <= 40 && !verbalFailed; seed += 1) {
      const target = makeAlly("deaf-tgt", "Alvo", { x: 5, y: 4 }, { hp: 20 });
      const dc = combatantFromBuild(deafClericBuild, { x: 4, y: 4 });
      dc.conditions = ["deafened"];
      const st = forceTurn(
        startCombat({ seed, party: [dc, target], monsters: [makeEnemy("o", "Orc", { x: 18, y: 18 })], map: OPEN_MAP }),
        dc.id,
      );
      const entry = st.combatants.find((c) => c.id === dc.id)!.preparedEntries![0]!;
      const res = applyAction(st, {
        type: "cast",
        actorId: dc.id,
        targetId: target.id,
        spellId: "cure-light-wounds",
        preparedEntryId: entry.entryId,
      });
      if (res.log.some((e) => e.tag === "deafened-spell-failure")) {
        verbalFailed = true;
        expect(res.combatants.find((c) => c.id === target.id)!.hp).toBe(20);
        expect(res.combatants.find((c) => c.id === dc.id)!.preparedEntries![0]!.spent).toBe(true);
      }
    }
    expect(verbalFailed).toBe(true);

    // 3. remove-disease: doença especial com CD de NC (passa com NC 20 vs CD 15) vs doença não curável por magia (preservada!)
    const docBuild = makeCasterBuild({
      id: "doc-cleric",
      classId: "cleric",
      level: 20,
      preparedSpells: { "cleric:3": ["remove-disease"] },
    });
    const doc = combatantFromBuild(docBuild, { x: 4, y: 4 });
    const patient = makeAlly("patient", "Paciente", { x: 5, y: 4 });
    patient.conditions = ["diseased"];
    patient.activeEffects = [
      { id: "mummy-rot", effectSpecId: "disease:mummy-rot", appliedRound: 1, conditions: ["diseased"], isDisease: true, diseaseRemovalCheckDc: 15, label: "Podridão da Múmia" },
      { id: "lycan", effectSpecId: "disease:lycanthropy-old", appliedRound: 1, conditions: ["diseased"], isDisease: true, diseaseUnremovableBySpell: true, label: "Licantropia Antiga" },
    ];
    let docState = forceTurn(
      startCombat({ seed: 10, party: [doc, patient], monsters: [makeEnemy("o", "Orc", { x: 18, y: 18 })], map: OPEN_MAP }),
      doc.id,
    );
    docState = applyAction(docState, {
      type: "cast",
      actorId: doc.id,
      targetId: patient.id,
      spellId: "remove-disease",
      preparedEntryId: docState.combatants.find((c) => c.id === doc.id)!.preparedEntries![0]!.entryId,
    });
    const patientAfter = docState.combatants.find((c) => c.id === patient.id)!;
    expect(patientAfter.activeEffects?.some((e) => e.id === "mummy-rot")).toBe(false);
    expect(patientAfter.activeEffects?.some((e) => e.id === "lycan")).toBe(true);
    expect(patientAfter.conditions).toContain("diseased");

    // 4. break-enchantment: reverte petrificação e testa CD 25 contra item mágico amaldiçoado
    const beBuild = makeCasterBuild({
      id: "be-mage",
      classId: "wizard",
      level: 15,
      preparedSpells: { "wizard:5": ["break-enchantment"] },
    });
    const beMage = combatantFromBuild(beBuild, { x: 4, y: 4 });
    const statue = makeAlly("statue", "Estátua", { x: 5, y: 4 });
    statue.conditions = ["petrified"];
    statue.activeEffects = [
      { id: "petr", effectSpecId: "spell:flesh-to-stone", appliedRound: 1, conditions: ["petrified"], school: "transmutation", casterLevel: 6, spellLevel: 5, dispellable: false, label: "Petrificação" },
      { id: "cursed-ring", effectSpecId: "item:cursed-ring", appliedRound: 1, conditions: [], isCursedItemEffect: true, dispellable: false, label: "Anel Amaldiçoado" },
    ];
    let beState = forceTurn(
      startCombat({ seed: 88, party: [beMage, statue], monsters: [makeEnemy("o", "Orc", { x: 20, y: 20 })], map: OPEN_MAP }),
      beMage.id,
    );
    beState = applyAction(beState, {
      type: "cast",
      actorId: beMage.id,
      targetId: statue.id,
      targetIds: [statue.id],
      spellId: "break-enchantment",
      preparedEntryId: beState.combatants.find((c) => c.id === beMage.id)!.preparedEntries![0]!.entryId,
    });
    for (let r = 2; r <= 10; r += 1) {
      beState = advanceUntilActorTurn(beState, beMage.id);
      const cont = getLegalActions(beState, beMage.id).find((a) => a.type === "cast" && a.continueCast)!;
      beState = applyAction(beState, cont);
    }
    beState = advanceUntilActorTurn(beState, beMage.id);
    const statueAfter = beState.combatants.find((c) => c.id === statue.id)!;
    expect(statueAfter.conditions).not.toContain("petrified");
    expect(beState.log.some((e) => e.type === "dispel" && e.dc === 25 && /Anel Amaldiçoado/.test(e.message))).toBe(true);
  });
});
