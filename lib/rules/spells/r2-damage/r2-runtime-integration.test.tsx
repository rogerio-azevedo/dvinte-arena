// @vitest-environment jsdom
import { describe, expect, test, vi } from "vitest";
import { act, fireEvent, render, renderHook, screen, within } from "@testing-library/react";
import { ActionBar, readySpells, resolveReadyPreparedEntryId, matchesReadyPreparedSlot } from "@/components/arena/ActionBar";
import { useTacticalControls } from "@/components/arena/useTacticalControls";
import { resolveCompendiumEntry } from "@/lib/data/compendium/query";
import { combatantFromBuild } from "@/lib/game/build-character";
import { chooseMonsterAction } from "@/lib/ai/tactics";
import { projectCampaignCombatForViewer } from "@/lib/campaign/vision";
import { resolveCombatActionWithFogBump } from "@/lib/game/gm-campaign/engine";
import { projectCombatForPlayer } from "@/lib/game/gm-campaign/projection";
import { DEFAULT_GM_CAMPAIGN_SETTINGS } from "@/lib/game/gm-campaign/types";
import {
  applyAction,
  areCombatActionsIdempotentMatch,
  expirePendingRolls,
  getLegalActions,
  replayCombat,
  startCombat,
} from "@/lib/rules/combat/engine";
import { settleVictory } from "@/lib/game/arena-session";
import { onlineInput } from "@/lib/server/campaign/input";
import { makeCombatant } from "@/lib/rules/combat/factory";
import {
  authorizeRollResolution,
  createInteractiveRollsState,
  detectTamperedCombatActionPayload,
  findExpiredPendingRollIds,
  hasBlockingPendingRolls,
  projectInteractiveRollsForViewer,
} from "@/lib/rules/interactive-rolls";
import { arenaPayload, computeHiddenEnemyIdsForArenaViewer } from "@/lib/server/arena-payload";
import { createInitialSessionVisionState } from "@/lib/rules/vision";
import type { ArenaMap, CharacterBuild, CombatAction, CombatState, Combatant } from "@/lib/rules/types";
import { getSpell, SPELLS } from "../catalog";
import { getSpellCoverage, R2_INFLICT_MASS_SPELL_COVERAGE_MATRIX } from "../coverage-matrix";
import { SPELL_EFFECTS } from "../effects";
import {
  canonicalizeSpellId,
  getHonestCatalogSupportForSpell,
  getSpellExecutionRoute,
  isSpellCastActionExecutable,
  isSpellRuntimeExecutable,
} from "../runtime-contract";
import { R2_INFLICT_MASS_IDS } from "./types";

const OPEN_MAP: ArenaMap = { width: 24, height: 24, walls: [] };

function forceTurn(state: CombatState, actorId: string): CombatState {
  const idx = state.initiative.findIndex((e) => e.id === actorId);
  if (idx < 0) throw new Error(`Ator ${actorId} ausente da iniciativa`);
  return { ...state, turnIndex: idx };
}

function makeSyntheticCleric13Build(overrides?: Partial<CharacterBuild>): CharacterBuild {
  return {
    id: "syn-cleric-13",
    name: "Clérigo Sintético 13",
    raceId: "human",
    classId: "cleric",
    level: 13,
    alignment: "LB",
    deityId: "pelor",
    domains: ["domain:sun", "domain:healing"],
    baseScores: { str: 14, dex: 12, con: 14, int: 12, wis: 20, cha: 16 },
    levelScores: { wis: 2 },
    skillRanks: { concentration: 16, "knowledge-religion": 10 },
    feats: ["toughness"],
    weaponId: "mace",
    armorId: null,
    shieldId: null,
    spells: [],
    xp: 78_000,
    goldCp: 0,
    ownerId: "user-cleric",
    grimoire: {
      preparedSpells: {
        "cleric:5": ["flame-strike", "inflict-light-wounds-mass"],
        "cleric:6": ["inflict-moderate-wounds-mass"],
        "cleric:7": ["inflict-serious-wounds-mass"],
      },
      domainPreparedSpells: {
        "cleric:5": "flame-strike",
      },
      revision: 1,
    },
    ...overrides,
  };
}

function makeSyntheticDruid8Build(overrides?: Partial<CharacterBuild>): CharacterBuild {
  return {
    id: "syn-druid-8",
    name: "Druida Sintético 8",
    raceId: "human",
    classId: "druid",
    level: 8,
    alignment: "N",
    baseScores: { str: 12, dex: 14, con: 14, int: 12, wis: 18, cha: 10 },
    levelScores: { wis: 2 },
    skillRanks: { concentration: 11 },
    feats: ["toughness"],
    weaponId: "quarterstaff",
    armorId: null,
    shieldId: null,
    spells: [],
    xp: 28_000,
    goldCp: 0,
    ownerId: "user-druid",
    grimoire: {
      preparedSpells: {
        "druid:4": ["flame-strike"],
      },
      domainPreparedSpells: {},
      revision: 1,
    },
    ...overrides,
  };
}

function makeSyntheticRebukeCleric15Build(overrides?: Partial<CharacterBuild>): CharacterBuild {
  return {
    id: "syn-rebuke-15",
    name: "Clérigo Repreensão 15",
    raceId: "human",
    classId: "cleric",
    level: 15,
    alignment: "LM",
    deityId: "nerull",
    domains: ["domain:destruction", "domain:death"],
    baseScores: { str: 12, dex: 12, con: 14, int: 12, wis: 22, cha: 16 },
    levelScores: { wis: 2 },
    skillRanks: { concentration: 18, "knowledge-religion": 10 },
    feats: ["toughness"],
    weaponId: "mace",
    armorId: null,
    shieldId: null,
    spells: [],
    xp: 105_000,
    goldCp: 0,
    ownerId: "user-rebuke",
    grimoire: {
      preparedSpells: {
        "cleric:6": ["spell-heal"],
        "cleric:7": ["flame-strike"],
        "cleric:8": ["inflict-critical-wounds-mass"],
      },
      domainPreparedSpells: {
        "cleric:5": "inflict-light-wounds-mass",
      },
      revision: 1,
    },
    ...overrides,
  };
}

function makeUnit(input: {
  id: string;
  name: string;
  team: "party" | "monsters";
  position: { x: number; y: number };
  hp?: number;
  maxHp?: number;
  kind?: "pc" | "monster";
  ownerId?: string;
  sr?: number;
  ref?: number;
  will?: number;
  undead?: boolean;
  construct?: boolean;
  feats?: string[];
  damageImmunities?: Combatant["damageImmunities"];
  damageResistances?: Combatant["damageResistances"];
  damageVulnerabilities?: Combatant["damageVulnerabilities"];
  elevationFeet?: number;
}): Combatant {
  const base = makeCombatant({
    id: input.id,
    name: input.name,
    team: input.team,
    kind: input.kind ?? (input.team === "party" ? "pc" : "monster"),
    position: input.position,
    abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
    hp: input.maxHp ?? input.hp ?? 200,
    bab: 5,
    undead: input.undead,
    construct: input.construct,
    creatureType: input.undead ? "Undead" : input.construct ? "Construct" : "Humanoid",
    feats: input.feats ?? [],
    attacks: [],
  });
  base.hp = input.hp ?? base.maxHp;
  if (input.ownerId) base.ownerId = input.ownerId;
  if (input.sr) base.spellResistance = input.sr;
  base.saves = {
    fort: 0,
    ref: input.ref ?? 0,
    will: input.will ?? 0,
  };
  if (input.damageImmunities) base.damageImmunities = input.damageImmunities;
  if (input.damageResistances) base.damageResistances = input.damageResistances;
  if (input.damageVulnerabilities) base.damageVulnerabilities = input.damageVulnerabilities;
  if (input.elevationFeet && input.elevationFeet > 0) {
    base.activeEffects = [
      ...(base.activeEffects ?? []),
      {
        id: `eff-fly-${input.id}`,
        effectSpecId: "spell:fly",
        sourceActorId: input.id,
        appliedRound: 1,
        durationRounds: 100,
        remainingRounds: 100,
        conditions: [],
        label: "Voo",
        grantsFlight: {
          sourceKind: "spell",
          sourceId: "spell:fly",
          labelPt: "Voo",
          speedFeet: 60,
          maneuverability: "good",
        },
      },
    ];
    base.flight = {
      schemaVersion: 1,
      mode: "flying",
      elevationFeet: input.elevationFeet,
      headingDeg: 0,
      forwardMovedThisTurnFeet: 0,
      levelFeetSinceDescent: 0,
      straightFeetSinceTurn: 0,
    };
  }
  return base;
}

describe("R2 Contrato e Honestidade — R2-A + R2-B ativos, Shatter permanece Consulta não registrado", () => {
  test("registra os 4 IDs de Infligir em Massa com selo parcial (Arena Online validada) e mantém Shatter fora do runtime", () => {
    expect(canonicalizeSpellId("coluna-de-chamas")).toBe("flame-strike");
    expect(canonicalizeSpellId("infligir-ferimentos-leves-em-massa")).toBe("inflict-light-wounds-mass");
    expect(canonicalizeSpellId("mass-inflict-moderate-wounds")).toBe("inflict-moderate-wounds-mass");
    expect(canonicalizeSpellId("infligir-ferimentos-graves-em-massa")).toBe("inflict-serious-wounds-mass");
    expect(canonicalizeSpellId("mass-inflict-critical-wounds")).toBe("inflict-critical-wounds-mass");

    for (const id of R2_INFLICT_MASS_IDS) {
      expect(isSpellRuntimeExecutable(id)).toBe(true);
      expect(isSpellCastActionExecutable(id)).toBe(true);
      expect(getHonestCatalogSupportForSpell(id)).toBe("partial");
      expect(getSpell(id).support).toBe("partial");
      expect(resolveCompendiumEntry(id, "spell").support).toBe("partial");
      expect(R2_INFLICT_MASS_SPELL_COVERAGE_MATRIX[id]?.limitationsPt).toBeTruthy();
      expect(getSpellCoverage(id)?.catalogSupport).toBe("partial");
      expect(getSpellCoverage(id)?.surfaces.arenaOnline).toBe("automated");
      expect(getSpellCoverage(id)?.surfaces.gmMesaCombat).toBe("partial");
      expect(getSpellCoverage(id)?.surfaces.story).toBe("partial");
      expect(getSpellCoverage(id)?.limitationsPt).toContain("Arena Online validada");
    }

    // Shatter DEVE permanecer estritamente Consulta / não registrado até host de objetos
    expect(getSpellExecutionRoute("shatter")).toBe("reference-only");
    expect(isSpellRuntimeExecutable("shatter")).toBe(false);
    expect(isSpellCastActionExecutable("shatter")).toBe(false);
    expect(getHonestCatalogSupportForSpell("shatter")).toBe("reference");
    expect(SPELLS.some((s) => s.id === "shatter")).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(SPELL_EFFECTS, "shatter")).toBe(false);
  });
});

describe("R2-A — Coluna de Chamas (Flame Strike) runtime SRD 3.5", () => {
  test("1 roll autoritativo, split 50% fogo / 50% divino pós-Reflexos/Evasão, mitigação só no fogo e aliados/self nunca poupados", () => {
    const cleric = combatantFromBuild(makeSyntheticCleric13Build(), { x: 5, y: 5 });
    cleric.saves = { fort: 8, ref: -20, will: 12 }; // falha determinística em Reflexos
    cleric.maxHp = 250;
    cleric.hp = 250;

    // Aliado dentro do cilindro de 10 pés (1 quadrado de distância do foco em (6,5)) — NUNCA poupado!
    const allyInBlast = makeUnit({
      id: "ally-in-blast",
      name: "Aliado no Cilindro",
      team: "party",
      position: { x: 6, y: 6 },
      hp: 200,
      ref: -20,
    });

    // Inimigos com perfis distintos de mitigação de fogo, todos falhando em Reflexos (ref: -20)
    const foePlain = makeUnit({
      id: "foe-plain",
      name: "Inimigo Comum",
      team: "monsters",
      position: { x: 6, y: 5 }, // foco da conjuração (5 ft do conjurador -> conjurador TAMBÉM dentro do raio 10 ft!)
      hp: 200,
      ref: -20,
    });
    const foeFireImmune = makeUnit({
      id: "foe-fire-immune",
      name: "Elemental Imune a Fogo",
      team: "monsters",
      position: { x: 7, y: 5 },
      hp: 200,
      ref: -20,
      damageImmunities: ["fire"],
    });
    const foeFireResist = makeUnit({
      id: "foe-fire-resist",
      name: "Tiefling Resistência Fogo 20",
      team: "monsters",
      position: { x: 7, y: 6 },
      hp: 200,
      ref: -20,
      damageResistances: { fire: 20 },
    });
    const foeFireVuln = makeUnit({
      id: "foe-fire-vuln",
      name: "Golem de Gelo Vulnerável a Fogo",
      team: "monsters",
      position: { x: 6, y: 4 },
      hp: 200,
      ref: -20,
      damageVulnerabilities: ["fire"],
    });
    const foeEvasion = makeUnit({
      id: "foe-evasion",
      name: "Ladino com Evasão",
      team: "monsters",
      position: { x: 5, y: 6 },
      hp: 200,
      ref: 50, // passa em Reflexos (salvo 1 nat)
    });
    foeEvasion.evasion = true;

    const foeImprovedEvasion = makeUnit({
      id: "foe-imp-evasion",
      name: "Monge com Evasão Aprimorada",
      team: "monsters",
      position: { x: 5, y: 4 },
      hp: 200,
      ref: -20, // falha em Reflexos -> Evasão Aprimorada corta pela metade ANTES do split!
    });
    foeImprovedEvasion.evasion = true;
    foeImprovedEvasion.improvedEvasion = true;

    const foeProtFire = makeUnit({
      id: "foe-prot-fire",
      name: "Protegido contra Fogo",
      team: "monsters",
      position: { x: 7, y: 4 },
      hp: 200,
      ref: -20,
    });
    foeProtFire.activeEffects = [
      {
        id: "eff-prot-fire",
        effectSpecId: "spell:protection-from-energy",
        sourceActorId: foeProtFire.id,
        appliedRound: 1,
        durationRounds: 100,
        remainingRounds: 100,
        conditions: [],
        label: "Proteção contra Energia (fogo)",
        energyAbsorption: { type: "fire", remaining: 10, max: 10 },
      },
    ];

    let state = startCombat({
      seed: 20261,
      party: [cleric, allyInBlast],
      monsters: [foePlain, foeFireImmune, foeFireResist, foeFireVuln, foeEvasion, foeImprovedEvasion, foeProtFire],
      map: OPEN_MAP,
      rulesVersion: "checks-v3",
    });
    state = forceTurn(state, cleric.id);

    const normalFlameEntry = state.combatants
      .find((c) => c.id === cleric.id)!
      .preparedEntries!.find((e) => e.spellId === "flame-strike" && !e.domainRestricted)!;
    const domainFlameEntry = state.combatants
      .find((c) => c.id === cleric.id)!
      .preparedEntries!.find((e) => e.spellId === "flame-strike" && e.domainRestricted)!;

    const after = applyAction(state, {
      type: "cast",
      actorId: cleric.id,
      spellId: "flame-strike",
      targetId: foePlain.id,
      preparedEntryId: normalFlameEntry.entryId,
    });

    // Débito exato: gasta apenas a preparação normal escolhida, preservando o slot de domínio intacto
    const clericAfter = after.combatants.find((c) => c.id === cleric.id)!;
    expect(clericAfter.preparedEntries!.find((e) => e.entryId === normalFlameEntry.entryId)!.spent).toBe(true);
    expect(clericAfter.preparedEntries!.find((e) => e.entryId === domainFlameEntry.entryId)!.spent).toBe(false);

    // 1 único roll autoritativo 13d6 compartilhado por TODOS os alvos atingidos
    const dmgLogs = after.log.filter((e) => e.type === "damage" && e.actorId === cleric.id);
    expect(dmgLogs.length).toBeGreaterThanOrEqual(6);
    const plainLog = dmgLogs.find((e) => e.targetId === foePlain.id)!;
    expect(plainLog.dice).toHaveLength(13);
    const baseTotal = plainLog.dice!.reduce((acc, d) => acc + d.value, 0);
    for (const ev of dmgLogs) {
      expect(ev.dice).toEqual(plainLog.dice);
    }

    const expectedDivine = Math.floor(baseTotal / 2);
    const expectedFire = baseTotal - expectedDivine;

    // Inimigo comum sofre total integral
    expect(200 - after.combatants.find((c) => c.id === foePlain.id)!.hp).toBe(baseTotal);

    // Imune a fogo sofre EXATAMENTE a parcela divina (0 fogo)
    expect(200 - after.combatants.find((c) => c.id === foeFireImmune.id)!.hp).toBe(expectedDivine);

    // Resistência a fogo 20 reduz SOMENTE a parcela fogo; parcela divina intacta
    const expectedResistTotal = Math.max(0, expectedFire - 20) + expectedDivine;
    expect(200 - after.combatants.find((c) => c.id === foeFireResist.id)!.hp).toBe(expectedResistTotal);

    // Vulnerabilidade a fogo (+50%) amplifica SOMENTE a parcela fogo; parcela divina intacta
    const expectedVulnTotal = expectedFire + Math.floor(expectedFire / 2) + expectedDivine;
    expect(200 - after.combatants.find((c) => c.id === foeFireVuln.id)!.hp).toBe(expectedVulnTotal);

    // Aliado E o próprio conjurador dentro do cilindro NUNCA são poupados
    expect(200 - after.combatants.find((c) => c.id === allyInBlast.id)!.hp).toBe(baseTotal);
    expect(250 - clericAfter.hp).toBe(baseTotal);

    // Ladino com Evasão que passou em Reflexos sofre 0 de dano
    const evasionSave = after.log.find((e) => e.type === "save" && e.targetId === foeEvasion.id);
    if (evasionSave?.natural !== 1) {
      expect(after.combatants.find((c) => c.id === foeEvasion.id)!.hp).toBe(200);
    }

    // Evasão Aprimorada em falha reduz o total à metade ANTES do split fogo/divino
    const impEvSave = after.log.find((e) => e.type === "save" && e.targetId === foeImprovedEvasion.id);
    if (impEvSave?.natural !== 20) {
      expect(200 - after.combatants.find((c) => c.id === foeImprovedEvasion.id)!.hp).toBe(
        Math.floor(baseTotal / 2),
      );
    }

    // Proteção contra Energia (fogo 10) absorve SOMENTE até 10 da parcela fogo, descarrega e mantém parcela divina 100% intacta
    const expectedProtTotal = Math.max(0, expectedFire - 10) + expectedDivine;
    expect(200 - after.combatants.find((c) => c.id === foeProtFire.id)!.hp).toBe(expectedProtTotal);
    expect(
      after.combatants.find((c) => c.id === foeProtFire.id)!.activeEffects?.some((e) => e.id === "eff-prot-fire"),
    ).toBe(false);
  });

  test("passe único de hurt: Escudo no Outro não faz duplo floor/duplo log e regeneração só é suprimida se fogo final > 0", () => {
    const cleric = combatantFromBuild(makeSyntheticCleric13Build(), { x: 2, y: 2 });
    const shieldCaster = makeUnit({
      id: "shield-caster",
      name: "Protetor",
      team: "monsters",
      position: { x: 10, y: 10 },
      hp: 200,
      ref: -20,
    });
    const wardedEnemy = makeUnit({
      id: "warded-enemy",
      name: "Protegido por Escudo",
      team: "monsters",
      position: { x: 8, y: 8 },
      hp: 200,
      ref: -20,
    });
    wardedEnemy.activeEffects = [
      {
        id: "eff-shield-other",
        effectSpecId: "spell:shield-other",
        sourceActorId: shieldCaster.id,
        appliedRound: 1,
        durationRounds: 600,
        remainingRounds: 600,
        conditions: [],
        label: "Escudo no Outro",
        shieldOtherLink: { casterId: shieldCaster.id, maxRangeFeet: 60 },
      },
    ];

    const trollNormal = makeUnit({
      id: "troll-normal",
      name: "Troll Comum",
      team: "monsters",
      position: { x: 8, y: 9 },
      hp: 200,
      ref: -20,
    });
    trollNormal.abilitiesSpec = [
      {
        id: "regen-troll",
        name: "Regeneração 5",
        trigger: "passive",
        cost: "free-on-hit",
        effect: { kind: "regeneration", healAmount: 5, bypassDamageTypes: ["fire", "acid"] },
      },
    ];

    const trollFireImmune = makeUnit({
      id: "troll-fire-immune",
      name: "Troll Imune a Fogo",
      team: "monsters",
      position: { x: 9, y: 8 },
      hp: 200,
      ref: -20,
      damageImmunities: ["fire"],
    });
    trollFireImmune.abilitiesSpec = [
      {
        id: "regen-troll-immune",
        name: "Regeneração 5",
        trigger: "passive",
        cost: "free-on-hit",
        effect: { kind: "regeneration", healAmount: 5, bypassDamageTypes: ["fire", "acid"] },
      },
    ];

    let state = startCombat({
      seed: 8812,
      party: [cleric],
      monsters: [shieldCaster, wardedEnemy, trollNormal, trollFireImmune],
      map: OPEN_MAP,
      rulesVersion: "checks-v3",
    });
    state = forceTurn(state, cleric.id);

    const entry = state.combatants
      .find((c) => c.id === cleric.id)!
      .preparedEntries!.find((e) => e.spellId === "flame-strike")!;

    const after = applyAction(state, {
      type: "cast",
      actorId: cleric.id,
      spellId: "flame-strike",
      targetId: wardedEnemy.id,
      preparedEntryId: entry.entryId,
    });

    const wardedLog = after.log.find(
      (e) => e.type === "damage" && e.actorId === cleric.id && e.targetId === wardedEnemy.id,
    )!;
    const total = wardedLog.total!;

    // Exatamente UM log de transferência de Escudo no Outro e divisão única sem duplo arredondamento
    const shieldTransferLogs = after.log.filter(
      (e) => e.type === "damage" && e.targetId === shieldCaster.id && /Escudo no Outro/.test(e.message),
    );
    expect(shieldTransferLogs).toHaveLength(1);
    const wardedLoss = 200 - after.combatants.find((c) => c.id === wardedEnemy.id)!.hp;
    const casterLoss = 200 - after.combatants.find((c) => c.id === shieldCaster.id)!.hp;
    expect(wardedLoss).toBe(Math.floor(total / 2));
    expect(casterLoss).toBe(total - Math.floor(total / 2));
    expect(wardedLoss + casterLoss).toBe(total);

    // Troll sem imunidade a fogo tem regeneração suprimida; Troll imune a fogo sofre dano divino SEM suprimir regeneração
    const normalTrollAfter = after.combatants.find((c) => c.id === trollNormal.id)!;
    const immuneTrollAfter = after.combatants.find((c) => c.id === trollFireImmune.id)!;
    expect(normalTrollAfter.regenSuppressedUntilRound).toBeGreaterThan(state.round);
    expect(immuneTrollAfter.hp).toBe(200 - Math.floor(total / 2));
    expect(immuneTrollAfter.regenSuppressedUntilRound ?? 0).toBe(0);
  });

  test("cilindro 3D de 40 pés com recorte de teto, LoE, Druid NC 8 (círculo 4) e Imunidade à Magia", () => {
    const druid = combatantFromBuild(makeSyntheticDruid8Build(), { x: 2, y: 2 });
    const foeAirInside = makeUnit({
      id: "air-inside",
      name: "Voador 35 pés",
      team: "monsters",
      position: { x: 8, y: 8 },
      hp: 150,
      ref: -20,
      elevationFeet: 35,
    });
    const foeAirAbove = makeUnit({
      id: "air-above",
      name: "Voador 45 pés",
      team: "monsters",
      position: { x: 8, y: 9 },
      hp: 150,
      ref: -20,
      elevationFeet: 45,
    });
    const foeBehindWall = makeUnit({
      id: "behind-wall",
      name: "Atrás da Parede",
      team: "monsters",
      position: { x: 10, y: 8 },
      hp: 150,
      ref: -20,
    });
    const foeSpellImmune = makeUnit({
      id: "spell-immune",
      name: "Imune a Coluna de Chamas",
      team: "monsters",
      position: { x: 8, y: 7 },
      hp: 150,
      ref: -20,
    });
    foeSpellImmune.activeEffects = [
      {
        id: "eff-si",
        effectSpecId: "spell:spell-immunity",
        sourceActorId: foeSpellImmune.id,
        appliedRound: 1,
        durationRounds: 100,
        remainingRounds: 100,
        conditions: [],
        label: "Imunidade à Magia",
        spellImmunitySpellIds: ["flame-strike"],
      },
    ];
    const foeAnchor = makeUnit({
      id: "ground-anchor",
      name: "Âncora no Solo",
      team: "monsters",
      position: { x: 8, y: 8 },
      hp: 150,
      ref: -20,
    });

    const walledMap: ArenaMap = {
      width: 16,
      height: 16,
      walls: ["9,7", "9,8", "9,9"],
    };

    let state = startCombat({
      seed: 3344,
      party: [druid],
      monsters: [foeAnchor, foeAirInside, foeAirAbove, foeBehindWall, foeSpellImmune],
      map: walledMap,
      rulesVersion: "checks-v3",
    });
    state = forceTurn(state, druid.id);

    const druidEntry = state.combatants
      .find((c) => c.id === druid.id)!
      .preparedEntries!.find((e) => e.spellId === "flame-strike")!;
    expect(druidEntry.circle).toBe(4);

    const after = applyAction(state, {
      type: "cast",
      actorId: druid.id,
      spellId: "flame-strike",
      targetId: foeAnchor.id,
      preparedEntryId: druidEntry.entryId,
    });

    // Druida NC 8 rola 8d6 e CD = 10 + 4 (círculo Druida) + 5 (SAB 20) = 19
    const saveEv = after.log.find((e) => e.type === "save" && e.targetId === foeAnchor.id)!;
    expect(saveEv.dc).toBe(19);
    const dmgEv = after.log.find((e) => e.type === "damage" && e.targetId === foeAnchor.id)!;
    expect(dmgEv.dice).toHaveLength(8);

    // Voador a 35 pés é atingido; voador a 45 pés, atrás de parede e com Imunidade à Magia saem ilesos
    expect(after.combatants.find((c) => c.id === foeAirInside.id)!.hp).toBeLessThan(150);
    expect(after.combatants.find((c) => c.id === foeAirAbove.id)!.hp).toBe(150);
    expect(after.combatants.find((c) => c.id === foeBehindWall.id)!.hp).toBe(150);
    expect(after.combatants.find((c) => c.id === foeSpellImmune.id)!.hp).toBe(150);

    // Recorte 3D de teto/laje: laje sólida de 20–25 pés acima do 1º andar impede atingir criatura no 2º andar (25 pés), mas atinge voador a 10 pés abaixo da laje
    const twoStoryMap: ArenaMap = {
      width: 16,
      height: 16,
      walls: [],
      terrainLayout: {
        version: 1,
        revision: "rev-ceil-1",
        surfaces: [
          {
            cell: "8,9",
            elevationFeet: 25,
            kind: "ledge",
            support: "walkable",
          },
        ],
        transitions: [],
        solids: [{ cell: "8,9", bottomFeet: 0, topFeet: 25 }],
        ceilings: [{ cell: "8,8", ceilingFeet: 20 }],
      },
    };
    const druid2 = combatantFromBuild(makeSyntheticDruid8Build(), { x: 2, y: 2 });
    const ground2 = makeUnit({ id: "ground-2", name: "Solo 2", team: "monsters", position: { x: 8, y: 8 }, hp: 150, ref: -20 });
    const upperFloorUnit = makeUnit({
      id: "upper-floor-unit",
      name: "No 2º Andar (25 pés)",
      team: "monsters",
      position: { x: 8, y: 9 },
      hp: 150,
      ref: -20,
    });
    let ceilState = startCombat({
      seed: 3345,
      party: [druid2],
      monsters: [ground2, upperFloorUnit],
      map: twoStoryMap,
      rulesVersion: "checks-v3",
    });
    ceilState = forceTurn(ceilState, druid2.id);
    const ceilAfter = applyAction(ceilState, {
      type: "cast",
      actorId: druid2.id,
      spellId: "flame-strike",
      targetId: ground2.id,
    });
    expect(ceilAfter.combatants.find((c) => c.id === ground2.id)!.hp).toBeLessThan(150);
    expect(ceilAfter.combatants.find((c) => c.id === upperFloorUnit.id)!.hp).toBe(150);
  });

  test("P2/P3 interativo: RM manual + save humano + timeout 10s + ACL + replay determinístico sem RNG duplicado", () => {
    const cleric = combatantFromBuild(makeSyntheticCleric13Build(), { x: 2, y: 2 });
    const allyHuman = makeUnit({
      id: "ally-human",
      name: "Aliado Humano",
      team: "party",
      position: { x: 8, y: 9 },
      hp: 200,
      ownerId: "user-ally",
      ref: 0,
      damageResistances: { fire: 15 },
    });
    const enemySr = makeUnit({
      id: "enemy-sr",
      name: "Demônio com RM",
      team: "monsters",
      position: { x: 8, y: 8 },
      hp: 200,
      sr: 18,
      ref: -20,
    });

    const baseState = forceTurn(
      startCombat({
        seed: 7771,
        party: [cleric, allyHuman],
        monsters: [enemySr],
        map: OPEN_MAP,
        rulesVersion: "checks-v3",
      }),
      cleric.id,
    );
    baseState.interactiveRolls = createInteractiveRollsState(
      { enabled: true, defaultTimeoutMs: 10_000, nowMs: 1000, hideSaveDcFromPlayers: true },
      "combat",
    );

    const entry = baseState.combatants
      .find((c) => c.id === cleric.id)!
      .preparedEntries!.find((e) => e.spellId === "flame-strike" && !e.domainRestricted)!;

    // 1) Conjuração pausa na RM manual do conjurador humano (slot debitado 1 vez)
    const afterCast = applyAction(
      baseState,
      {
        type: "cast",
        actorId: cleric.id,
        spellId: "flame-strike",
        targetId: enemySr.id,
        preparedEntryId: entry.entryId,
        actionId: "act-fs-p3-1",
      },
      { nowMs: 1000 },
    );

    expect(
      afterCast.combatants.find((c) => c.id === cleric.id)!.preparedEntries!.find((e) => e.entryId === entry.entryId)!.spent,
    ).toBe(true);
    const srReq = afterCast.interactiveRolls!.pending.find((r) => r.kind === "spell-resistance")!;
    expect(srReq).toBeDefined();
    expect(srReq.actorId).toBe(cleric.id);

    // Projeção do jogador NUNCA expõe pendingSpellSrBatches nem settledSpellSrBatchIds
    const projectedSr = projectInteractiveRollsForViewer(afterCast.interactiveRolls, {
      viewerRole: "player",
      viewerUserId: "user-cleric",
      viewerControlledActorIds: new Set([cleric.id]),
    })!;
    expect(projectedSr.pendingSpellSrBatches).toBeUndefined();
    expect(projectedSr.settledSpellSrBatchIds).toBeUndefined();

    // 2) Conjurador resolve RM -> lote conclui UMA vez, registra no ledger e enfileira Reflexos humano para o aliado
    const afterSr = applyAction(
      afterCast,
      {
        type: "resolve-roll",
        actorId: cleric.id,
        rollRequestId: srReq.id,
        expectedRollVersion: srReq.version,
      },
      { nowMs: 2000, rollResolutionSource: "manual", rollResolvedByUserId: "user-cleric" },
    );
    expect(Object.keys(afterSr.interactiveRolls!.pendingSpellSrBatches ?? {})).toHaveLength(0);
    expect(afterSr.interactiveRolls!.settledSpellSrBatchIds?.length).toBe(1);

    const allySaveReq = afterSr.interactiveRolls!.pending.find(
      (r) => r.kind === "save" && r.actorId === allyHuman.id,
    )!;
    expect(allySaveReq).toBeDefined();
    expect(allySaveReq.continuation.kind).toBe("spell-area-save");
    if (allySaveReq.continuation.kind === "spell-area-save") {
      expect(allySaveReq.continuation.splitFireDivine).toBe(true);
    }

    // ACL: usuário do clérigo NÃO pode rolar o TR de Reflexos do aliado humano
    const forbiddenAuth = authorizeRollResolution({
      request: allySaveReq,
      actorCombatant: afterSr.combatants.find((c) => c.id === allyHuman.id),
      requesterRole: "player",
      requesterUserId: "user-cleric",
    });
    expect(forbiddenAuth.ok).toBe(false);

    // 3) Timeout 10s expira e resolve Reflexos do aliado com split fogo/divino e resistência a fogo 15 só na parcela fogo
    const expiredIds = findExpiredPendingRollIds(afterSr.interactiveRolls, 15_000);
    expect(expiredIds).toContain(allySaveReq.id);

    const afterTimeout = applyAction(
      afterSr,
      {
        type: "resolve-roll",
        actorId: allyHuman.id,
        rollRequestId: allySaveReq.id,
      },
      { nowMs: 15_000, rollResolutionSource: "timeout" },
    );
    expect(hasBlockingPendingRolls(afterTimeout)).toBe(false);

    const allyAfter = afterTimeout.combatants.find((c) => c.id === allyHuman.id)!;
    expect(allyAfter.hp).toBeLessThan(200);
    const allyDmgLog = afterTimeout.log.find(
      (e) => e.type === "damage" && e.targetId === allyHuman.id,
    )!;
    expect(allyDmgLog.message).toMatch(/fogo \d+ \+ divino \d+/);

    // 4) Replay determinístico produz estado final idêntico
    const replayed1 = applyAction(
      baseState,
      {
        type: "cast",
        actorId: cleric.id,
        spellId: "flame-strike",
        targetId: enemySr.id,
        preparedEntryId: entry.entryId,
        actionId: "act-fs-p3-1",
      },
      { nowMs: 1000 },
    );
    const replayed2 = applyAction(
      replayed1,
      { type: "resolve-roll", actorId: cleric.id, rollRequestId: srReq.id, expectedRollVersion: srReq.version },
      { nowMs: 2000, rollResolutionSource: "manual", rollResolvedByUserId: "user-cleric" },
    );
    const replayed3 = applyAction(
      replayed2,
      { type: "resolve-roll", actorId: allyHuman.id, rollRequestId: allySaveReq.id },
      { nowMs: 15_000, rollResolutionSource: "timeout" },
    );
    expect(replayed3.rngState).toBe(afterTimeout.rngState);
    expect(replayed3.combatants.map((c) => c.hp)).toEqual(afterTimeout.combatants.map((c) => c.hp));
  });

  test("oculto no cilindro de Coluna de Chamas resolve privadamente no host sem espera observável nem vazamento em DTO", () => {
    const cleric = combatantFromBuild(makeSyntheticCleric13Build(), { x: 2, y: 2 });
    const hiddenHumanFoe = makeUnit({
      id: "hidden-foe-sr",
      name: "Assassino Invisível Secreto",
      team: "monsters",
      kind: "pc",
      ownerId: "user-pvp-enemy",
      position: { x: 8, y: 8 },
      hp: 200,
      sr: 18,
      ref: -20,
    });
    hiddenHumanFoe.activeEffects = [
      {
        id: "eff-inv-hidden",
        effectSpecId: "spell:invisibility",
        sourceActorId: hiddenHumanFoe.id,
        appliedRound: 1,
        durationRounds: 10,
        remainingRounds: 10,
        conditions: [],
        label: "Invisibilidade",
      },
    ];

    const state = forceTurn(
      startCombat({
        seed: 5511,
        party: [cleric],
        monsters: [hiddenHumanFoe],
        map: OPEN_MAP,
        rulesVersion: "checks-v3",
      }),
      cleric.id,
    );
    state.interactiveRolls = createInteractiveRollsState(
      { enabled: true, defaultTimeoutMs: 10_000, nowMs: 5000 },
      "combat",
    );

    const entry = state.combatants
      .find((c) => c.id === cleric.id)!
      .preparedEntries!.find((e) => e.spellId === "flame-strike" && !e.domainRestricted)!;

    // Conjurador lança Coluna de Chamas no ponto (8,8) sem perceber o inimigo invisível com RM 18
    const hiddenIdsBefore = computeHiddenEnemyIdsForArenaViewer(state, "user-cleric");
    expect(hiddenIdsBefore.has(hiddenHumanFoe.id)).toBe(true);

    const after = applyAction(
      state,
      {
        type: "cast",
        actorId: cleric.id,
        spellId: "flame-strike",
        destination: { x: 8, y: 8 },
        preparedEntryId: entry.entryId,
      },
      {
        nowMs: 5000,
        isTargetDetectable: (_attacker, target) => !hiddenIdsBefore.has(target.id),
      },
    );

    // ZERO espera/pausa observável para o conjurador (nenhum prompt de RM ou save bloqueante para alvo oculto!)
    expect(hasBlockingPendingRolls(after)).toBe(false);
    expect(after.interactiveRolls!.pending).toHaveLength(0);
    expect(Object.keys(after.interactiveRolls!.pendingSpellSrBatches ?? {})).toHaveLength(0);

    // O alvo oculto foi realmente resolvido no host (testou RM e sofreu dano ou resistiu)
    expect(
      after.log.some((e) => e.targetId === hiddenHumanFoe.id && (e.type === "damage" || e.type === "spell-resistance")),
    ).toBe(true);

    // Projeção de jogador (Campanha e Arena PvP) NÃO vaza ID, nome, dano, RM nem espera do alvo oculto
    const vision = createInitialSessionVisionState({ enabled: true, mode: "party" });
    const projectedStory = projectCampaignCombatForViewer({
      combat: after,
      vision,
      viewerHeroIds: [cleric.id],
      viewerUserId: "user-cleric",
      stripSecrets: true,
    });
    const serializedStory = JSON.stringify(projectedStory.combat);
    expect(serializedStory).not.toContain(hiddenHumanFoe.id);
    expect(serializedStory).not.toContain(hiddenHumanFoe.name);

    const projectedArena = arenaPayload(
      {
        id: "arena-hidden-qa",
        mode: "pvp",
        status: "active",
        version: 1,
        ownerId: "user-cleric",
        opponentId: "user-pvp-enemy",
        builds: [],
        trades: [],
        party: [],
        monsters: [],
        combat: after,
        log: [],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      } as unknown as Parameters<typeof arenaPayload>[0],
      "user-cleric",
    );
    const serializedArena = JSON.stringify(projectedArena.combat);
    expect(serializedArena).not.toContain(hiddenHumanFoe.id);
    expect(serializedArena).not.toContain(hiddenHumanFoe.name);

    // Caso 2: Visível com RM + Oculto com RM no mesmo cilindro -> apenas 1 prompt de RM visível; ao concluir, oculto resolve privadamente sem vazar
    const clericMix = combatantFromBuild(makeSyntheticCleric13Build(), { x: 2, y: 2 });
    const visSr = makeUnit({ id: "vis-sr", name: "Guardião Visível RM", team: "monsters", position: { x: 8, y: 8 }, hp: 200, sr: 18, ref: -20 });
    const hidSr = makeUnit({
      id: "hid-sr",
      name: "Espião Oculto RM",
      team: "monsters",
      kind: "pc",
      ownerId: "user-pvp-enemy",
      position: { x: 8, y: 9 },
      hp: 200,
      sr: 16,
      ref: -20,
    });
    hidSr.activeEffects = [
      {
        id: "eff-inv-mix",
        effectSpecId: "spell:invisibility",
        sourceActorId: hidSr.id,
        appliedRound: 1,
        durationRounds: 10,
        remainingRounds: 10,
        conditions: [],
        label: "Invisibilidade",
      },
    ];
    const mixState = forceTurn(
      startCombat({ seed: 5522, party: [clericMix], monsters: [visSr, hidSr], map: OPEN_MAP, rulesVersion: "checks-v3" }),
      clericMix.id,
    );
    mixState.interactiveRolls = createInteractiveRollsState({ enabled: true, defaultTimeoutMs: 10_000, nowMs: 6000 }, "combat");
    const mixHidden = computeHiddenEnemyIdsForArenaViewer(mixState, "user-cleric");
    expect(mixHidden.has(hidSr.id)).toBe(true);
    const mixAfterCast = applyAction(
      mixState,
      { type: "cast", actorId: clericMix.id, spellId: "flame-strike", targetId: visSr.id },
      { nowMs: 6000, isTargetDetectable: (_a, t) => !mixHidden.has(t.id) },
    );
    // Apenas 1 prompt de RM (para vis-sr), nunca para hid-sr!
    expect(mixAfterCast.interactiveRolls!.pending).toHaveLength(1);
    expect(mixAfterCast.interactiveRolls!.pending[0]!.sourceActorId).toBe(visSr.id);
    const mixAfterSr = applyAction(
      mixAfterCast,
      { type: "resolve-roll", actorId: clericMix.id, rollRequestId: mixAfterCast.interactiveRolls!.pending[0]!.id },
      { nowMs: 7000, rollResolutionSource: "manual", rollResolvedByUserId: "user-cleric" },
    );
    // Oculto resolveu privadamente no host sem gerar espera bloqueante
    expect(hasBlockingPendingRolls(mixAfterSr)).toBe(false);
    expect(mixAfterSr.log.some((e) => e.targetId === hidSr.id)).toBe(true);
  });
});

describe("R2-B — Infligir Ferimentos em Massa (4 IDs) e Conversão Espontânea de Repreensão", () => {
  test("multi-alvo P1B (dispersão 30 pés, alcance Curto, 1 roll compartilhado): fere vivos, cura morto-vivo sem overheal, ignora construto/Death Ward/AMF", () => {
    const cleric = combatantFromBuild(makeSyntheticCleric13Build(), { x: 4, y: 4 });
    const living1 = makeUnit({ id: "living-1", name: "Cultista 1", team: "monsters", position: { x: 6, y: 4 }, hp: 150, will: -20 });
    const living2 = makeUnit({ id: "living-2", name: "Cultista 2", team: "monsters", position: { x: 7, y: 4 }, hp: 150, will: 40 });
    const undeadAlly = makeUnit({
      id: "undead-ally",
      name: "Cavaleiro Esqueleto Aliado",
      team: "party",
      position: { x: 6, y: 5 },
      hp: 90,
      maxHp: 100,
      undead: true,
    });
    const constructFoe = makeUnit({
      id: "construct-foe",
      name: "Golem de Ferro",
      team: "monsters",
      position: { x: 7, y: 5 },
      hp: 150,
      construct: true,
    });
    const deathWardFoe = makeUnit({
      id: "deathward-foe",
      name: "Paladino Protegido",
      team: "monsters",
      position: { x: 5, y: 5 },
      hp: 150,
      will: -20,
    });
    deathWardFoe.activeEffects = [
      {
        id: "eff-dw",
        effectSpecId: "spell:death-ward",
        sourceActorId: deathWardFoe.id,
        appliedRound: 1,
        durationRounds: 10,
        remainingRounds: 10,
        conditions: [],
        label: "Proteção contra a Morte",
        grantsDeathWard: true,
      },
    ];
    const amfFoe = makeUnit({
      id: "amf-foe",
      name: "Mago em Campo Antimagia",
      team: "monsters",
      position: { x: 6, y: 6 },
      hp: 150,
      will: -20,
    });
    amfFoe.activeEffects = [
      {
        id: "eff-amf",
        effectSpecId: "spell:antimagic-field",
        sourceActorId: amfFoe.id,
        appliedRound: 1,
        durationRounds: 100,
        remainingRounds: 100,
        conditions: [],
        label: "Campo Antimagia",
        antimagicFieldRadiusFeet: 10,
        dispellable: false,
      },
    ];
    // Alvo distante (> 30 pés de living-1) para provar rejeição fail-closed sem gastar slot
    const farFoe = makeUnit({ id: "far-foe", name: "Arqueiro Distante", team: "monsters", position: { x: 14, y: 4 }, hp: 150 });
    // Nota: colocamos amfFoe em (8,8) para que sua emanação de 10 pés NÃO alcance os demais alvos
    amfFoe.position = { x: 8, y: 8 };

    let state = startCombat({
      seed: 9123,
      party: [cleric, undeadAlly],
      monsters: [living1, living2, constructFoe, deathWardFoe, amfFoe, farFoe],
      map: OPEN_MAP,
      rulesVersion: "checks-v3",
    });
    state = forceTurn(state, cleric.id);

    const seriousEntry = state.combatants
      .find((c) => c.id === cleric.id)!
      .preparedEntries!.find((e) => e.spellId === "inflict-serious-wounds-mass")!;

    // Dispersão > 30 pés entre living-1 (6,4) e far-foe (14,4) = 40 pés -> rejeita SEM gastar slot
    expect(() =>
      applyAction(state, {
        type: "cast",
        actorId: cleric.id,
        spellId: "inflict-serious-wounds-mass",
        targetId: living1.id,
        targetIds: [living1.id, farFoe.id],
        preparedEntryId: seriousEntry.entryId,
      }),
    ).toThrow(/9 m|alcance/i);
    expect(
      state.combatants.find((c) => c.id === cleric.id)!.preparedEntries!.find((e) => e.entryId === seriousEntry.entryId)!.spent,
    ).toBe(false);

    // Conjuração legal multi-alvo com os 6 perfis (todos dentro de Curto 55 pés no NC 13 e <= 30 pés entre si)
    const after = applyAction(state, {
      type: "cast",
      actorId: cleric.id,
      spellId: "inflict-serious-wounds-mass",
      targetId: living1.id,
      targetIds: [living1.id, living2.id, undeadAlly.id, constructFoe.id, deathWardFoe.id, amfFoe.id],
      preparedEntryId: seriousEntry.entryId,
    });

    // Slot exato 7º círculo debitado
    expect(
      after.combatants.find((c) => c.id === cleric.id)!.preparedEntries!.find((e) => e.entryId === seriousEntry.entryId)!.spent,
    ).toBe(true);

    // 1 único roll autoritativo 3d8 + 13 compartilhado entre vivos e morto-vivo
    const l1Log = after.log.find((e) => e.type === "damage" && e.targetId === living1.id)!;
    const l2Log = after.log.find((e) => e.type === "damage" && e.targetId === living2.id)!;
    const uHealLog = after.log.find((e) => e.type === "heal" && e.targetId === undeadAlly.id)!;
    expect(l1Log.dice).toHaveLength(3);
    expect(l2Log.dice).toEqual(l1Log.dice);
    expect(uHealLog.dice).toEqual(l1Log.dice);
    const sharedTotal = l1Log.total!;
    expect(sharedTotal).toBe(l1Log.dice!.reduce((a, d) => a + d.value, 0) + 13);

    // Living 1 falha -> dano total; Living 2 passa -> metade; Morto-vivo aliado cura limitado a maxHp 100 (hpHealed === 10)
    expect(150 - after.combatants.find((c) => c.id === living1.id)!.hp).toBe(sharedTotal);
    const l2Save = after.log.find((e) => e.type === "save" && e.targetId === living2.id)!;
    if (l2Save.natural !== 1) {
      expect(150 - after.combatants.find((c) => c.id === living2.id)!.hp).toBe(Math.floor(sharedTotal / 2));
    }
    expect(after.combatants.find((c) => c.id === undeadAlly.id)!.hp).toBe(100);
    expect(uHealLog.hpHealed).toBe(10);

    // Construto, Death Ward e Campo Antimagia sofrem 0 dano
    expect(after.combatants.find((c) => c.id === constructFoe.id)!.hp).toBe(150);
    expect(after.combatants.find((c) => c.id === deathWardFoe.id)!.hp).toBe(150);
    expect(after.combatants.find((c) => c.id === amfFoe.id)!.hp).toBe(150);
  });

  test("P3 RM manual + P2 Vontade humana em Infligir Ferimentos Graves em Massa preserva 1 roll único sem duplicação", () => {
    const cleric = combatantFromBuild(makeSyntheticCleric13Build(), { x: 3, y: 3 });
    const humanFoeSr = makeUnit({
      id: "foe-human-sr",
      name: "Oponente Humano RM",
      team: "monsters",
      kind: "pc",
      ownerId: "user-pvp-b",
      position: { x: 5, y: 3 },
      hp: 150,
      sr: 15,
      will: 0,
    });
    const humanFoePlain = makeUnit({
      id: "foe-human-plain",
      name: "Oponente Humano Comum",
      team: "monsters",
      kind: "pc",
      ownerId: "user-pvp-b",
      position: { x: 6, y: 3 },
      hp: 150,
      will: 0,
    });

    const state = forceTurn(
      startCombat({
        seed: 4242,
        party: [cleric],
        monsters: [humanFoeSr, humanFoePlain],
        map: OPEN_MAP,
        rulesVersion: "checks-v3",
      }),
      cleric.id,
    );
    state.interactiveRolls = createInteractiveRollsState(
      { enabled: true, defaultTimeoutMs: 10_000, nowMs: 1000 },
      "combat",
    );

    const seriousEntry = state.combatants
      .find((c) => c.id === cleric.id)!
      .preparedEntries!.find((e) => e.spellId === "inflict-serious-wounds-mass")!;

    const afterCast = applyAction(
      state,
      {
        type: "cast",
        actorId: cleric.id,
        spellId: "inflict-serious-wounds-mass",
        targetId: humanFoeSr.id,
        targetIds: [humanFoeSr.id, humanFoePlain.id],
        preparedEntryId: seriousEntry.entryId,
      },
      { nowMs: 1000 },
    );

    const srReq = afterCast.interactiveRolls!.pending.find((r) => r.kind === "spell-resistance")!;
    expect(srReq).toBeDefined();

    const afterSr = applyAction(
      afterCast,
      { type: "resolve-roll", actorId: cleric.id, rollRequestId: srReq.id, expectedRollVersion: srReq.version },
      { nowMs: 2000, rollResolutionSource: "manual", rollResolvedByUserId: "user-cleric" },
    );

    const saveReqs = afterSr.interactiveRolls!.pending.filter((r) => r.kind === "save");
    expect(saveReqs.length).toBeGreaterThanOrEqual(1);
    const firstBase =
      saveReqs[0]!.continuation.kind === "spell-damage-save" ? saveReqs[0]!.continuation.baseDamage : -1;
    expect(firstBase).toBeGreaterThanOrEqual(16); // min 3d8 (3) + 13
    for (const req of saveReqs) {
      if (req.continuation.kind === "spell-damage-save") {
        expect(req.continuation.baseDamage).toBe(firstBase);
      }
    }

    let cur = afterSr;
    for (const req of saveReqs) {
      cur = applyAction(
        cur,
        { type: "resolve-roll", actorId: req.actorId, rollRequestId: req.id },
        { nowMs: 3000, rollResolutionSource: "manual", rollResolvedByUserId: "user-pvp-b" },
      );
    }
    expect(hasBlockingPendingRolls(cur)).toBe(false);
    expect(cur.combatants.find((c) => c.id === humanFoePlain.id)!.hp).toBeLessThan(150);
  });

  test("conversão espontânea de infligir funciona APENAS para Clérigo de Repreensão (nunca Clérigo de Expulsão, Druida, domínio ou círculo inferior)", () => {
    // 1) Clérigo de Expulsão (Ramza-like): bloqueado
    const turnCleric = combatantFromBuild(makeSyntheticCleric13Build(), { x: 4, y: 4 });
    expect(turnCleric.turnUndeadMode).toBe("turn");
    expect(turnCleric.clericInflictConversionEnabled).toBe(false);

    const livingFoe1 = makeUnit({ id: "foe-1", name: "Guarda 1", team: "monsters", position: { x: 6, y: 4 }, hp: 150, will: -20 });
    const livingFoe2 = makeUnit({ id: "foe-2", name: "Guarda 2", team: "monsters", position: { x: 7, y: 4 }, hp: 150, will: -20 });
    const livingAlly = makeUnit({ id: "ally-living", name: "Aliado Vivo", team: "party", position: { x: 5, y: 4 }, hp: 80, maxHp: 120 });

    const turnState = forceTurn(
      startCombat({ seed: 101, party: [turnCleric], monsters: [livingFoe1], map: OPEN_MAP }),
      turnCleric.id,
    );
    expect(getLegalActions(turnState, turnCleric.id).some((a) => a.type === "convert-cleric-inflict")).toBe(false);
    const turnEntry7 = turnState.combatants
      .find((c) => c.id === turnCleric.id)!
      .preparedEntries!.find((e) => e.circle === 7)!;
    expect(() =>
      applyAction(turnState, {
        type: "convert-cleric-inflict",
        actorId: turnCleric.id,
        spellId: "inflict-serious-wounds-mass",
        preparedEntryId: turnEntry7.entryId,
        targetId: livingFoe1.id,
      }),
    ).toThrow();

    // 2) Clérigo de Repreensão (LM): converte preparo normal 7º círculo em Inflict Serious Mass multi-alvo,
    // mas rejeita domínio, círculo 6º para magia de 7º e alvo aliado vivo!
    const rebukeCleric = combatantFromBuild(makeSyntheticRebukeCleric15Build(), { x: 4, y: 4 });
    expect(rebukeCleric.turnUndeadMode).toBe("rebuke");
    expect(rebukeCleric.clericInflictConversionEnabled).toBe(true);

    const rebukeState = forceTurn(
      startCombat({
        seed: 202,
        party: [rebukeCleric, livingAlly],
        monsters: [livingFoe1, livingFoe2],
        map: OPEN_MAP,
        rulesVersion: "checks-v3",
      }),
      rebukeCleric.id,
    );
    const liveRebuke = rebukeState.combatants.find((c) => c.id === rebukeCleric.id)!;
    const normal7Entry = liveRebuke.preparedEntries!.find((e) => e.circle === 7 && !e.domainRestricted)!;
    const normal6Entry = liveRebuke.preparedEntries!.find((e) => e.circle === 6 && !e.domainRestricted)!;
    const domain5Entry = liveRebuke.preparedEntries!.find((e) => e.circle === 5 && e.domainRestricted)!;

    // Rejeita domínio
    expect(() =>
      applyAction(rebukeState, {
        type: "convert-cleric-inflict",
        actorId: rebukeCleric.id,
        spellId: "inflict-light-wounds-mass",
        preparedEntryId: domain5Entry.entryId,
        targetId: livingFoe1.id,
      }),
    ).toThrow();

    // Rejeita slot de círculo inferior (6º -> 7º)
    expect(() =>
      applyAction(rebukeState, {
        type: "convert-cleric-inflict",
        actorId: rebukeCleric.id,
        spellId: "inflict-serious-wounds-mass",
        preparedEntryId: normal6Entry.entryId,
        targetId: livingFoe1.id,
      }),
    ).toThrow();

    // Rejeita aliado vivo (sem cura arbitrária)
    expect(() =>
      applyAction(rebukeState, {
        type: "convert-cleric-inflict",
        actorId: rebukeCleric.id,
        spellId: "inflict-serious-wounds-mass",
        preparedEntryId: normal7Entry.entryId,
        targetId: livingAlly.id,
      }),
    ).toThrow();

    // Conversão legítima multi-alvo gasta exatamente normal7Entry e fere os dois inimigos vivos
    const afterConvert = applyAction(rebukeState, {
      type: "convert-cleric-inflict",
      actorId: rebukeCleric.id,
      spellId: "inflict-serious-wounds-mass",
      preparedEntryId: normal7Entry.entryId,
      targetId: livingFoe1.id,
      targetIds: [livingFoe1.id, livingFoe2.id],
    });
    expect(
      afterConvert.combatants.find((c) => c.id === rebukeCleric.id)!.preparedEntries!.find((e) => e.entryId === normal7Entry.entryId)!.spent,
    ).toBe(true);
    expect(afterConvert.combatants.find((c) => c.id === livingFoe1.id)!.hp).toBeLessThan(150);
    expect(afterConvert.combatants.find((c) => c.id === livingFoe2.id)!.hp).toBeLessThan(150);
  });

  test("todos os 4 IDs de Infligir Ferimentos em Massa (Leves/Moderados/Graves/Críticos) executam com dados e tetos SRD exatos", () => {
    const expectedDice: Record<(typeof R2_INFLICT_MASS_IDS)[number], { count: number; cap: number; circle: number }> = {
      "inflict-light-wounds-mass": { count: 1, cap: 25, circle: 5 },
      "inflict-moderate-wounds-mass": { count: 2, cap: 30, circle: 6 },
      "inflict-serious-wounds-mass": { count: 3, cap: 35, circle: 7 },
      "inflict-critical-wounds-mass": { count: 4, cap: 40, circle: 8 },
    };
    for (const id of R2_INFLICT_MASS_IDS) {
      const cfg = expectedDice[id];
      const cleric = combatantFromBuild(
        makeSyntheticCleric13Build({
          id: `cleric-20-${id}`,
          level: 20,
          grimoire: { preparedSpells: { [`cleric:${cfg.circle}`]: [id] }, domainPreparedSpells: {}, revision: 1 },
        }),
        { x: 4, y: 4 },
      );
      const foe = makeUnit({ id: `foe-${id}`, name: "Alvo Vivo", team: "monsters", position: { x: 6, y: 4 }, hp: 200, will: -20 });
      const state = forceTurn(
        startCombat({ seed: 300 + cfg.circle, party: [cleric], monsters: [foe], map: OPEN_MAP, rulesVersion: "checks-v3" }),
        cleric.id,
      );
      const entry = state.combatants.find((c) => c.id === cleric.id)!.preparedEntries![0]!;
      const legal = getLegalActions(state, cleric.id);
      expect(legal.some((a) => a.type === "cast" && a.spellId === id && a.targetId === foe.id)).toBe(true);
      const after = applyAction(state, {
        type: "cast",
        actorId: cleric.id,
        spellId: id,
        targetId: foe.id,
        preparedEntryId: entry.entryId,
      });
      const dmg = after.log.find((e) => e.type === "damage" && e.targetId === foe.id)!;
      expect(dmg.dice).toHaveLength(cfg.count);
      expect(dmg.bonus).toBe(20); // CL 20 <= cap (25/30/35/40)
      expect(after.combatants.find((c) => c.id === cleric.id)!.preparedEntries![0]!.spent).toBe(true);
    }
  });
});

describe("R2 Segurança, Idempotência, IA e ActionBar UI", () => {
  test("bloqueia payloads forjados de cliente (hostOrigin/perception/outcome/rolls) e impede aplicação dupla por actionId", () => {
    expect(detectTamperedCombatActionPayload({ type: "cast", actorId: "a", hostOrigin: { cl: 20 } })).toMatch(/hostOrigin/);
    expect(detectTamperedCombatActionPayload({ type: "cast", actorId: "a", perception: { perceivedCombatantIds: [] } })).toMatch(/perception/);
    expect(detectTamperedCombatActionPayload({ type: "cast", actorId: "a", outcome: { dealt: 99 } })).toMatch(/outcome/);
    expect(detectTamperedCombatActionPayload({ type: "cast", actorId: "a", srPreResolvedOutcomes: { b: "passed" } })).toMatch(/srPreResolvedOutcomes/);

    const cleric = combatantFromBuild(makeSyntheticCleric13Build(), { x: 2, y: 2 });
    const foe = makeUnit({ id: "foe-dup", name: "Alvo", team: "monsters", position: { x: 8, y: 8 }, hp: 200 });
    const state = forceTurn(
      startCombat({ seed: 616, party: [cleric], monsters: [foe], map: OPEN_MAP }),
      cleric.id,
    );
    const entry = state.combatants
      .find((c) => c.id === cleric.id)!
      .preparedEntries!.find((e) => e.spellId === "flame-strike" && !e.domainRestricted)!;

    // Payload adulterado falha antes de gastar slot
    expect(() =>
      applyAction(state, {
        type: "cast",
        actorId: cleric.id,
        spellId: "flame-strike",
        targetId: foe.id,
        preparedEntryId: entry.entryId,
        ...({ hostOrigin: { effectiveCasterLevel: 20 } } as Record<string, unknown>),
      } as CombatAction),
    ).toThrow(/proibido/i);

    // Mesma actionId aplicada uma vez funciona; segunda tentativa (replay/duplicata) é rejeitada
    const afterFirst = applyAction(state, {
      type: "cast",
      actorId: cleric.id,
      spellId: "flame-strike",
      targetId: foe.id,
      preparedEntryId: entry.entryId,
      actionId: "r2-idemp-1",
    });
    expect(() =>
      applyAction(afterFirst, {
        type: "end-turn",
        actorId: cleric.id,
        actionId: "r2-idemp-1",
      }),
    ).toThrow(/duplicada/i);

    // Replay canônico limpo
    const replayed = replayCombat({
      seed: 616,
      party: [cleric],
      monsters: [foe],
      map: OPEN_MAP,
      actions: [
        {
          type: "cast",
          actorId: cleric.id,
          spellId: "flame-strike",
          targetId: foe.id,
          preparedEntryId: entry.entryId,
          actionId: "r2-idemp-1",
        },
      ],
    });
    expect(replayed.combatants.find((c) => c.id === foe.id)!.hp).toBe(
      afterFirst.combatants.find((c) => c.id === foe.id)!.hp,
    );
  });

  test("IA respeita fogo amigo em Coluna de Chamas e escolhe alvos válidos em Infligir em Massa", () => {
    const npcCaster = combatantFromBuild(
      makeSyntheticCleric13Build({ id: "npc-cleric", name: "Clérigo NPC", ownerId: undefined }),
      { x: 5, y: 5 },
    );
    npcCaster.team = "monsters";
    npcCaster.kind = "monster";
    const npcAllyNearHero = makeUnit({ id: "npc-ally", name: "Orc Aliado", team: "monsters", position: { x: 6, y: 5 }, hp: 100 });
    const heroNearAlly = makeUnit({ id: "hero-near", name: "Herói A", team: "party", position: { x: 6, y: 6 }, hp: 120 });
    const heroIsolated = makeUnit({ id: "hero-iso", name: "Herói B", team: "party", position: { x: 12, y: 12 }, hp: 120 });

    const state = forceTurn(
      startCombat({
        seed: 909,
        party: [heroNearAlly, heroIsolated],
        monsters: [npcCaster, npcAllyNearHero],
        map: OPEN_MAP,
        rulesVersion: "checks-v3",
      }),
      npcCaster.id,
    );

    const chosen = chooseMonsterAction(state, { difficulty: "heroic" });
    // Se a IA escolher Coluna de Chamas, jamais mira em heroNearAlly (onde fritaria a si mesma e o aliado)
    if (chosen.type === "cast" && chosen.spellId === "flame-strike") {
      expect(chosen.targetId).toBe(heroIsolated.id);
    }
  });

  test("seleção de ocorrência preparada preserva normal, duplicata, domínio, stale e ações especiais no controle tático", () => {
    const spellId = "inflict-light-wounds-mass";
    const caster = combatantFromBuild(makeSyntheticCleric13Build({
      level: 15, alignment: "LM", deityId: "hextor", domains: ["domain:destruction", "domain:war"],
      grimoire: { preparedSpells: { "cleric:5": [spellId, spellId] }, domainPreparedSpells: { "cleric:5": spellId }, revision: 1 },
    }), { x: 4, y: 4 });
    const foe = makeUnit({ id: "slot-foe", name: "Alvo QA", team: "monsters", position: { x: 6, y: 4 }, hp: 150 });
    const st = forceTurn(startCombat({ seed: 71, party: [caster], monsters: [foe], map: OPEN_MAP }), caster.id);
    const actor = st.combatants.find((c) => c.id === caster.id)!;
    const entries = actor.preparedEntries!.filter((e) => e.spellId === spellId && e.executable);
    const normals = entries.filter((e) => !e.domainRestricted);
    const domain = entries.find((e) => e.domainRestricted)!;
    expect(normals).toHaveLength(2);
    expect(domain.circle).toBe(5);
    expect(readySpells(actor).find((e) => e.id === spellId)?.remaining).toBe(3);
    expect(resolveReadyPreparedEntryId(actor, spellId, null)).toBe(normals[0]!.entryId);
    expect(resolveReadyPreparedEntryId(actor, spellId, normals[1]!.entryId)).toBe(normals[1]!.entryId);
    expect(resolveReadyPreparedEntryId(actor, spellId, domain.entryId)).toBe(domain.entryId);
    const singleton = { ...actor, preparedEntries: [normals[1]!] };
    expect(resolveReadyPreparedEntryId(singleton, spellId, null)).toBe(normals[1]!.entryId);
    const legal = getLegalActions(st, actor.id);
    const genericCast = legal.find((a) => a.type === "cast" && a.spellId === spellId && a.targetId === foe.id && !a.preparedEntryId)!;
    expect(matchesReadyPreparedSlot(actor, domain.entryId, genericCast)).toBe(true);
    const onAction = vi.fn();
    const hook = renderHook(({ live, combat }) => useTacticalControls({
      actor: live, combat, legal, ownTurn: true, canActNow: true, busy: false, presenting: false,
      phone: false, hasPendingAoo: false, canReactAoo: false, onAction,
    }), { initialProps: { live: actor, combat: st } });
    act(() => { hook.result.current.setMode("cast"); hook.result.current.handleSpellSelect(spellId); });
    expect(hook.result.current.effectiveSpellEntryId).toBe(normals[0]!.entryId);
    act(() => hook.result.current.handleSpellSelect(spellId, normals[1]!.entryId));
    expect(hook.result.current.effectiveSpellEntryId).toBe(normals[1]!.entryId);
    expect(hook.result.current.targets.map((t) => t.id)).toContain(foe.id);
    act(() => hook.result.current.handleSpellSelect(spellId, domain.entryId));
    expect(hook.result.current.effectiveSpellEntryId).toBe(domain.entryId);
    act(() => { hook.result.current.handleToken(foe.id); });
    expect(onAction).not.toHaveBeenCalled();
    expect(hook.result.current.massCastSelection?.action).toEqual(expect.objectContaining({type:"cast",spellId,preparedEntryId:domain.entryId,targetId:foe.id,targetIds:[foe.id]}));
    const stale = { ...actor, preparedEntries: actor.preparedEntries!.map((e) => e.entryId === domain.entryId ? { ...e, spent: true } : e) };
    hook.rerender({ live: stale, combat: { ...st, combatants: st.combatants.map((c) => c.id === actor.id ? stale : c) } });
    expect(hook.result.current.effectiveSpellId).toBeNull();
    expect(hook.result.current.effectiveSpellEntryId).toBeNull();
    expect(hook.result.current.targets).toEqual([]);
    hook.unmount();
    const special = { ...actor, preparedEntries: [
      ...actor.preparedEntries!,
      { ...normals[0]!, entryId: "meta-bless", spellId: "bless", circle: 2, preparedMetamagic: { spellId: "bless", featId: "extend-spell" as const, nativeCircle: 1 } },
      { ...domain, entryId: "any-fireball", spellId: "fireball", circle: 6, viaAnyspell: {
        entryId: "any-fireball", progressionId: "cleric", anyspellSpellId: "anyspell-greater" as const, domainSlotCircle: 6 as const, arcaneSpellId: "fireball", arcaneSpellNamePt: "Bola de Fogo", arcaneListId: "wizard" as const, arcaneCircle: 3, school: "evocation", casterLevel: 15, spellAbility: "wis" as const, hasSomaticComponent: true, componentsLabelPt: "V,G,M", sourceKind: "gm-granted" as const, sourceLabel: "synthetic", preparationMinutes: 15 as const, preparedAt: "2026-12-27T00:00:00Z", isArcane: true as const, dmmEligible: false as const, requiresManualAdjudication: false,
      } },
    ] };
    expect(resolveReadyPreparedEntryId(special, "bless", "meta-bless")).toBe("meta-bless");
    expect(resolveReadyPreparedEntryId(special, "fireball", "any-fireball")).toBe("any-fireball");
    for (const [id, selected] of [["bless", "meta-bless"], ["fireball", "any-fireball"]] as const) {
      const generic = { type: "cast" as const, actorId: actor.id, spellId: id };
      expect(matchesReadyPreparedSlot(special, selected, generic)).toBe(false);
      expect(matchesReadyPreparedSlot(special, selected, { ...generic, preparedEntryId: selected })).toBe(true);
    }
    expect(resolveReadyPreparedEntryId({ ...actor, spellcasting: "spontaneous" }, spellId, null)).toBeNull();
  });

  test("Mass Inflict mobile uses a separately labelled, bounded multi-target picker and visible cast button", () => {
    const cleric = combatantFromBuild(makeSyntheticCleric13Build(), { x: 4, y: 4 });
    const foes = [makeUnit({ id: "mob-a", name: "Inimigo A", team: "monsters", position: { x: 6, y: 4 }, hp: 100 }), makeUnit({ id: "mob-b", name: "Inimigo B", team: "monsters", position: { x: 7, y: 4 }, hp: 100 })];
    const state = forceTurn(startCombat({ seed: 7, party: [cleric], monsters: foes, map: OPEN_MAP }), cleric.id);
    const actor = state.combatants.find((c) => c.id === cleric.id)!;
    const spellId = "inflict-serious-wounds-mass";
    const entryId = resolveReadyPreparedEntryId(actor, spellId, null)!;
    const onAction = vi.fn();
    const view = render(<ActionBar phone actor={actor} mode="cast" spellId={spellId} spellEntryId={entryId}
      legal={getLegalActions(state, actor.id)} hint="" disabled={false} targets={foes.map((c) => ({ id: c.id, name: c.name }))}
      onMode={() => {}} onSpell={() => {}} onAction={onAction} spellCastOptions={{ targetIds: foes.map((c) => c.id) }} onSpellCastOptions={() => {}} />);
    const group = screen.getByRole("group", { name: "Alvos múltiplos da magia" });
    expect(group.closest('[aria-label="Conjuração em massa"]')).toBeTruthy();
    expect(within(group).getAllByRole("button", { pressed: true })).toHaveLength(2);
    fireEvent.click(within(group).getByRole("button", { name: /Conjurar \(2\/13/i }));
    expect(onAction).toHaveBeenCalledWith(expect.objectContaining({ spellId, preparedEntryId: entryId, targetIds: foes.map((c) => c.id) }));
    view.unmount();
  });

  test("ActionBar: Druida exibe Nv 4, Flame Strike mostra aviso de fogo amigo sem toggle de exclusão, Infligir em Massa envia targetIds + slot exato e conversão só aparece para Repreensão", () => {
    // 1) Summit-like Druida 8: Coluna de Chamas aparece no Nv 4 (círculo Druida)
    const druid = combatantFromBuild(makeSyntheticDruid8Build(), { x: 4, y: 4 });
    const druidReady = readySpells(druid);
    expect(druidReady.find((s) => s.id === "flame-strike")?.level).toBe(4);

    // 2) Ramza-like Clérigo 13: Flame Strike mostra aviso de fogo amigo (sem botão/checkbox de poupar aliados) e seletor de slot exato (Normal vs Domínio)
    const cleric = combatantFromBuild(makeSyntheticCleric13Build(), { x: 4, y: 4 });
    const foe1 = makeUnit({ id: "ui-foe-1", name: "Goblin 1", team: "monsters", position: { x: 6, y: 4 }, hp: 100 });
    const foe2 = makeUnit({ id: "ui-foe-2", name: "Goblin 2", team: "monsters", position: { x: 7, y: 4 }, hp: 100 });
    const state = forceTurn(
      startCombat({ seed: 505, party: [cleric], monsters: [foe1, foe2], map: OPEN_MAP }),
      cleric.id,
    );
    const liveCleric = state.combatants.find((c) => c.id === cleric.id)!;
    const legal = getLegalActions(state, liveCleric.id);
    const onAction = vi.fn();
    const onSpell = vi.fn();
    const onSpellCastOptions = vi.fn();

    const fsView = render(
      <ActionBar
        actor={liveCleric}
        mode="cast"
        spellId="flame-strike"
        spellEntryId={liveCleric.preparedEntries!.find((e) => e.spellId === "flame-strike" && e.domainRestricted)!.entryId}
        legal={legal}
        hint=""
        disabled={false}
        targets={[
          { id: foe1.id, name: foe1.name },
          { id: foe2.id, name: foe2.name },
        ]}
        onMode={() => {}}
        onSpell={onSpell}
        onAction={onAction}
        spellCastOptions={{}}
        onSpellCastOptions={onSpellCastOptions}
        flameStrikePreviewNote="Aliado próximo no raio"
      />,
    );

    expect(screen.getByRole("status").textContent).toMatch(/Afeta TODOS na área \(incl\. aliados e você\)/);
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.getByLabelText("Espaço preparado da magia")).toBeTruthy();
    fsView.unmount();

    // 3) Ramza-like Clérigo 13: Inflict Serious Mass usa seletor multi-alvo P1B e envia preparedEntryId exato + targetIds
    const seriousEntry = liveCleric.preparedEntries!.find((e) => e.spellId === "inflict-serious-wounds-mass")!;
    const inflictView = render(
      <ActionBar
        actor={liveCleric}
        mode="cast"
        spellId="inflict-serious-wounds-mass"
        spellEntryId={seriousEntry.entryId}
        legal={legal}
        hint=""
        disabled={false}
        targets={[
          { id: foe1.id, name: foe1.name },
          { id: foe2.id, name: foe2.name },
        ]}
        onMode={() => {}}
        onSpell={onSpell}
        onAction={onAction}
        spellCastOptions={{ targetIds: [foe1.id, foe2.id] }}
        onSpellCastOptions={onSpellCastOptions}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /Conjurar \(2\/13/i }));
    expect(onAction).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "cast",
        spellId: "inflict-serious-wounds-mass",
        preparedEntryId: seriousEntry.entryId,
        targetId: foe1.id,
        targetIds: [foe1.id, foe2.id],
      }),
    );
    // Ramza (Turn Cleric) nunca vê painel de conversão espontânea de infligir
    expect(screen.queryByText(/Conversão espontânea de infligir/i)).toBeNull();
    inflictView.unmount();

    // 4) Rebuke Cleric: abre gaveta de magias, vê painel de conversão espontânea de infligir e converte preparo normal 7º em Inflict Serious Mass multi-alvo
    const rebuke = combatantFromBuild(makeSyntheticRebukeCleric15Build(), { x: 4, y: 4 });
    const rebukeState = forceTurn(
      startCombat({ seed: 606, party: [rebuke], monsters: [foe1, foe2], map: OPEN_MAP }),
      rebuke.id,
    );
    const liveRebuke = rebukeState.combatants.find((c) => c.id === rebuke.id)!;
    const rebukeLegal = getLegalActions(rebukeState, liveRebuke.id);
    const rebukeNormal7 = liveRebuke.preparedEntries!.find((e) => e.circle === 7 && !e.domainRestricted)!;
    const onRebukeAction = vi.fn();

    render(
      <ActionBar
        actor={liveRebuke}
        mode="move"
        spellId={null}
        legal={rebukeLegal}
        hint=""
        disabled={false}
        targets={[
          { id: foe1.id, name: foe1.name },
          { id: foe2.id, name: foe2.name },
        ]}
        onMode={() => {}}
        onSpell={() => {}}
        onAction={onRebukeAction}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /^Magia/i }));
    expect(screen.getByText(/Conversão espontânea de infligir/i)).toBeTruthy();

    fireEvent.change(screen.getByLabelText("Preparação a perder (Infligir)"), {
      target: { value: rebukeNormal7.entryId },
    });
    fireEvent.change(screen.getByLabelText("Infligir a conjurar"), {
      target: { value: "inflict-serious-wounds-mass" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Goblin 1/i }));
    fireEvent.click(screen.getByRole("button", { name: /Goblin 2/i }));
    fireEvent.click(screen.getByRole("button", { name: /Converter em Inflict Serious Wounds, Mass \(2\/15/i }));

    expect(onRebukeAction).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "convert-cleric-inflict",
        actorId: liveRebuke.id,
        spellId: "inflict-serious-wounds-mass",
        preparedEntryId: rebukeNormal7.entryId,
        targetId: foe1.id,
        targetIds: [foe1.id, foe2.id],
      }),
    );
  });

  test("ingress estrito (campaign onlineInput + GM Mesa Fog Bump + projeção GM): aceita convert-cleric-inflict, rejeita campos de host e oculta vítimas invisíveis", () => {
    const validConvert = onlineInput.safeParse({
      key: "11111111-1111-4111-8111-111111111111",
      expectedRevision: 3,
      sessionId: null,
      command: {
        type: "act",
        action: {
          type: "convert-cleric-inflict",
          actorId: "syn-rebuke-15",
          actionId: "act-convert-1",
          spellId: "inflict-serious-wounds-mass",
          preparedEntryId: "prep:syn-rebuke-15:7:0",
          targetId: "foe-1",
          targetIds: ["foe-1", "foe-2"],
        },
      },
    });
    expect(validConvert.success).toBe(true);

    // Qualquer campo de host/percepção/outcome no payload do cliente é rejeitado pelo schema estrito
    const forgedHost = onlineInput.safeParse({
      key: "11111111-1111-4111-8111-111111111111",
      expectedRevision: 3,
      sessionId: null,
      command: {
        type: "act",
        action: {
          type: "cast",
          actorId: "syn-cleric-13",
          spellId: "flame-strike",
          targetId: "foe-1",
          hostOrigin: { verifiedByHost: true },
        },
      },
    });
    expect(forgedHost.success).toBe(false);

    // GM Mesa Fog Bump: alvo invisível em Infligir em Massa falha antes de gastar slot; Flame Strike em ponto resolve oculto privadamente sem vazar na projeção GM->player
    const cleric = combatantFromBuild(makeSyntheticCleric13Build(), { x: 2, y: 2 });
    const hiddenFoe = makeUnit({
      id: "gm-hidden-foe",
      name: "Assassino das Sombras",
      team: "monsters",
      position: { x: 8, y: 8 },
      hp: 150,
      sr: 16,
      ref: -20,
    });
    hiddenFoe.activeEffects = [
      {
        id: "eff-gm-inv",
        effectSpecId: "spell:invisibility",
        sourceActorId: hiddenFoe.id,
        appliedRound: 1,
        durationRounds: 10,
        remainingRounds: 10,
        conditions: [],
        label: "Invisibilidade",
      },
    ];
    const gmState = forceTurn(
      startCombat({ seed: 7171, party: [cleric], monsters: [hiddenFoe], map: OPEN_MAP, rulesVersion: "checks-v3" }),
      cleric.id,
    );
    gmState.interactiveRolls = createInteractiveRollsState({ enabled: true, defaultTimeoutMs: 10_000, nowMs: 1000 }, "combat");
    const vision = createInitialSessionVisionState({ enabled: true, mode: "party" });
    const seriousEntry = gmState.combatants
      .find((c) => c.id === cleric.id)!
      .preparedEntries!.find((e) => e.spellId === "inflict-serious-wounds-mass")!;
    const flameEntry = gmState.combatants
      .find((c) => c.id === cleric.id)!
      .preparedEntries!.find((e) => e.spellId === "flame-strike" && !e.domainRestricted)!;

    // 1) Tentar mirar alvo invisível com Infligir em Massa falha com erro genérico e ZERO gasto de slot
    expect(() =>
      resolveCombatActionWithFogBump({
        combat: gmState,
        action: {
          type: "cast",
          actorId: cleric.id,
          spellId: "inflict-serious-wounds-mass",
          targetId: hiddenFoe.id,
          targetIds: [hiddenFoe.id],
          preparedEntryId: seriousEntry.entryId,
        },
        vision,
        enforcePerceptionValidation: true,
        applyOpts: { nowMs: 1000 },
      }),
    ).toThrow(/ilegal|visão/i);
    expect(
      gmState.combatants.find((c) => c.id === cleric.id)!.preparedEntries!.find((e) => e.entryId === seriousEntry.entryId)!.spent,
    ).toBe(false);

    // 2) Flame Strike no ponto (8,8) resolve o inimigo invisível com RM privadamente sem espera e sem vazamento na projeção de jogador da Mesa GM
    const appliedFs = resolveCombatActionWithFogBump({
      combat: gmState,
      action: {
        type: "cast",
        actorId: cleric.id,
        spellId: "flame-strike",
        destination: { x: 8, y: 8 },
        preparedEntryId: flameEntry.entryId,
      },
      vision,
      enforcePerceptionValidation: true,
      applyOpts: { nowMs: 1000 },
    });
    expect(hasBlockingPendingRolls(appliedFs.combat)).toBe(false);
    const gmProj = projectCombatForPlayer(
      appliedFs.combat,
      DEFAULT_GM_CAMPAIGN_SETTINGS,
      new Set([hiddenFoe.id]),
      [cleric.id],
      "user-cleric",
    );
    const serialized = JSON.stringify(gmProj.combat);
    expect(serialized).not.toContain(hiddenFoe.id);
    expect(serialized).not.toContain(hiddenFoe.name);
    // Verifica redação de clericInflictConversionEnabled para inimigos na projeção da Mesa GM
    const visibleEnemyRebuke = combatantFromBuild(makeSyntheticRebukeCleric15Build({ id: "vis-rebuke-foe", ownerId: undefined }), { x: 4, y: 4 });
    visibleEnemyRebuke.team = "monsters";
    const gmStateWithVisibleRebuke = startCombat({
      seed: 7172,
      party: [cleric],
      monsters: [visibleEnemyRebuke],
      map: OPEN_MAP,
    });
    const gmProjVisible = projectCombatForPlayer(
      gmStateWithVisibleRebuke,
      { ...DEFAULT_GM_CAMPAIGN_SETTINGS, showEnemyHpToPlayers: true },
      new Set(),
      [cleric.id],
      "user-cleric",
    );
    expect(
      gmProjVisible.combat.combatants.find((c) => c.id === visibleEnemyRebuke.id)?.clericInflictConversionEnabled,
    ).toBeUndefined();
  });

  // =========================================================================
  // Regressão NO-GO #1 — Metadados canônicos preservados no lote de RM (P3)
  // =========================================================================
  test("NO-GO #1: Druida 8 SAB 20 Flame Strike C4 preserva CD 19 e spellLevel 4 com e sem RM, e Clérigo normal/domínio preserva C5 + redação host-only", () => {
    const t0 = 1_700_000_000_000;
    const runDruid = (sr: number) => {
      const druid = combatantFromBuild(
        makeSyntheticDruid8Build({
          id: "syn-druid-wis20",
          baseScores: { str: 10, dex: 14, con: 14, int: 10, wis: 20, cha: 10 },
          levelScores: {},
        }),
        { x: 2, y: 2 },
      );
      const ally = makeUnit({
        id: "ally-human-save",
        name: "Aliado Humano",
        team: "party",
        kind: "pc",
        ownerId: "user-ally",
        position: { x: 8, y: 2 },
        hp: 100,
        ref: 0,
      });
      const foe = makeUnit({
        id: "foe-sr",
        name: "Alvo RM",
        team: "monsters",
        position: { x: 8, y: 3 },
        hp: 100,
        sr,
        ref: 0,
      });
      let st = forceTurn(
        startCombat({
          seed: 4242,
          party: [druid, ally],
          monsters: [foe],
          map: OPEN_MAP,
          rulesVersion: "checks-v3",
        }),
        druid.id,
      );
      st.interactiveRolls = createInteractiveRollsState(
        { enabled: true, defaultTimeoutMs: 10_000, nowMs: t0 },
        "combat",
      );
      const entry = st.combatants
        .find((c) => c.id === druid.id)!
        .preparedEntries!.find((e) => e.spellId === "flame-strike")!;
      expect(entry.circle).toBe(4);

      st = applyAction(
        st,
        {
          type: "cast",
          actorId: druid.id,
          spellId: "flame-strike",
          targetId: foe.id,
          preparedEntryId: entry.entryId,
          actionId: `druid-fs-sr-${sr}`,
        },
        { nowMs: t0 + 100 },
      );

      let playerProjectionDuringSr: ReturnType<typeof projectInteractiveRollsForViewer> | undefined;
      if (sr > 0) {
        const srReq = st.interactiveRolls!.pending.find((r) => r.kind === "spell-resistance")!;
        expect(srReq).toBeDefined();
        const batch = Object.values(st.interactiveRolls!.pendingSpellSrBatches ?? {})[0]!;
        expect(batch.effectiveSpellLevel).toBe(4);
        expect(batch.originListId).toBe("druid");
        expect(batch.originKind).toBe("prepared-normal");
        expect(batch.spellAbilityOverride).toBe("wis");
        expect(batch.preparedEntryId).toBe(entry.entryId);
        expect(batch.actionId).toBe(`druid-fs-sr-${sr}`);

        // Projeção de jogador NUNCA vaza batch server-only nem continuation detalhada
        playerProjectionDuringSr = projectInteractiveRollsForViewer(st.interactiveRolls, {
          viewerRole: "player",
          viewerUserId: druid.ownerId,
          viewerControlledActorIds: new Set([druid.id]),
        });
        expect(playerProjectionDuringSr?.pendingSpellSrBatches).toBeUndefined();
        expect(playerProjectionDuringSr?.settledSpellSrBatchIds).toBeUndefined();
        expect(playerProjectionDuringSr?.pending[0]?.continuation).toEqual({
          kind: "spell-resistance-check",
        });
        const serializedProj = JSON.stringify(playerProjectionDuringSr);
        expect(serializedProj).not.toContain("effectiveSpellLevel");
        expect(serializedProj).not.toContain("originProgressionId");
        expect(serializedProj).not.toContain("preparedEntryId");

        st = applyAction(
          st,
          { type: "resolve-roll", actorId: druid.id, rollRequestId: srReq.id },
          { nowMs: t0 + 200 },
        );
      }

      const saveReq = st.interactiveRolls!.pending.find(
        (r) => r.kind === "save" && r.actorId === ally.id,
      )!;
      expect(saveReq).toBeDefined();
      expect(saveReq.dc).toBe(19);
      expect(
        saveReq.continuation.kind === "spell-area-save" ? saveReq.continuation.spellLevel : null,
      ).toBe(4);
      const spentCount = st.combatants
        .find((c) => c.id === druid.id)!
        .preparedEntries!.filter((e) => e.spellId === "flame-strike" && e.spent).length;
      expect(spentCount).toBe(1);
      return { st, saveReq };
    };

    const withoutSr = runDruid(0);
    const withSr = runDruid(1);
    expect(withSr.saveReq.dc).toBe(withoutSr.saveReq.dc);

    // Clérigo 13 SAB 22 (normal C5 e domínio C5) mantém CD 21 e spellLevel 5 pós-RM
    for (const domainSlot of [false, true]) {
      const cleric = combatantFromBuild(makeSyntheticCleric13Build(), { x: 2, y: 2 });
      const ally = makeUnit({
        id: "ally-c5",
        name: "Aliado Clérigo",
        team: "party",
        kind: "pc",
        ownerId: "user-ally",
        position: { x: 8, y: 2 },
        hp: 100,
        ref: 0,
      });
      const foe = makeUnit({
        id: "foe-c5",
        name: "Alvo C5",
        team: "monsters",
        position: { x: 8, y: 3 },
        hp: 100,
        sr: 1,
        ref: 0,
      });
      let st = forceTurn(
        startCombat({ seed: 4243, party: [cleric, ally], monsters: [foe], map: OPEN_MAP, rulesVersion: "checks-v3" }),
        cleric.id,
      );
      st.interactiveRolls = createInteractiveRollsState(
        { enabled: true, defaultTimeoutMs: 10_000, nowMs: t0 },
        "combat",
      );
      const slot = st.combatants
        .find((c) => c.id === cleric.id)!
        .preparedEntries!.find(
          (e) => e.spellId === "flame-strike" && Boolean(e.domainRestricted) === domainSlot,
        )!;
      st = applyAction(
        st,
        { type: "cast", actorId: cleric.id, spellId: "flame-strike", targetId: foe.id, preparedEntryId: slot.entryId },
        { nowMs: t0 + 100 },
      );
      const batch = Object.values(st.interactiveRolls!.pendingSpellSrBatches ?? {})[0]!;
      expect(batch.effectiveSpellLevel).toBe(5);
      expect(batch.originKind).toBe(domainSlot ? "prepared-domain" : "prepared-normal");
      expect(Boolean(batch.domainRestricted)).toBe(domainSlot);
      const srReq = st.interactiveRolls!.pending.find((r) => r.kind === "spell-resistance")!;
      st = applyAction(
        st,
        { type: "resolve-roll", actorId: cleric.id, rollRequestId: srReq.id },
        { nowMs: t0 + 200 },
      );
      const saveReq = st.interactiveRolls!.pending.find((r) => r.kind === "save" && r.actorId === ally.id)!;
      expect(saveReq.dc).toBe(21); // 10 + 5 + 6 (SAB 22)
      expect(saveReq.continuation.kind === "spell-area-save" ? saveReq.continuation.spellLevel : null).toBe(5);
    }
  });

  test("NO-GO #1: Anyspell, conversão de Clérigo (Infligir em Massa), toque pós-acerto (Cure vs morto-vivo) e compatibilidade com snapshot legado sem effectiveSpellLevel", () => {
    const t0 = 1_700_000_050_000;

    // 1) Anyspell Maior (slot de domínio 6º círculo preparando Bola de Fogo arcana 3º círculo -> CD usa arcaneCircle=3 + SAB, jamais círculo 6!)
    {
      const cleric = combatantFromBuild(makeSyntheticCleric13Build(), { x: 2, y: 2 });
      cleric.preparedEntries = [
        ...(cleric.preparedEntries ?? []),
        {
          entryId: "prep:anyspell:fireball:1",
          progressionId: "cleric",
          circle: 6,
          domainRestricted: true,
          spellId: "fireball",
          executable: true,
          spent: false,
          viaAnyspell: {
            entryId: "prep:anyspell:fireball:1",
            progressionId: "cleric",
            anyspellSpellId: "anyspell-greater",
            domainSlotCircle: 6,
            arcaneSpellId: "fireball",
            arcaneSpellNamePt: "Bola de Fogo",
            arcaneListId: "wizard",
            arcaneCircle: 3,
            school: "evocation",
            casterLevel: 13,
            spellAbility: "wis",
            hasSomaticComponent: true,
            componentsLabelPt: "V, G, M",
            sourceKind: "gm-granted",
            sourceLabel: "Grimório sintético",
            preparationMinutes: 15,
            preparedAt: "2026-12-26T00:00:00.000Z",
            isArcane: true,
            dmmEligible: false,
            requiresManualAdjudication: false,
          },
        },
      ];
      const ally = makeUnit({ id: "ally-any", name: "Aliado Any", team: "party", kind: "pc", ownerId: "u-ally", position: { x: 8, y: 2 }, hp: 100 });
      const foe = makeUnit({ id: "foe-any", name: "Alvo Any", team: "monsters", kind: "pc", ownerId: "u-foe", position: { x: 8, y: 3 }, hp: 100, sr: 1 });
      let st = forceTurn(
        startCombat({ seed: 5151, party: [cleric, ally], monsters: [foe], map: OPEN_MAP, rulesVersion: "checks-v3" }),
        cleric.id,
      );
      st.interactiveRolls = createInteractiveRollsState({ enabled: true, defaultTimeoutMs: 10_000, nowMs: t0 }, "combat");
      st = applyAction(
        st,
        { type: "cast", actorId: cleric.id, spellId: "fireball", targetId: foe.id, preparedEntryId: "prep:anyspell:fireball:1" },
        { nowMs: t0 + 100 },
      );
      const batch = Object.values(st.interactiveRolls!.pendingSpellSrBatches ?? {})[0]!;
      expect(batch.originKind).toBe("anyspell");
      expect(batch.effectiveSpellLevel).toBe(3);
      expect(batch.slotCircle).toBe(6);
      expect(batch.spellAbilityOverride).toBe("wis");
      expect(batch.effectiveCl).toBe(13);
      const srReq = st.interactiveRolls!.pending.find((r) => r.kind === "spell-resistance")!;
      st = applyAction(st, { type: "resolve-roll", actorId: cleric.id, rollRequestId: srReq.id }, { nowMs: t0 + 200 });
      const saveReq = st.interactiveRolls!.pending.find((r) => r.kind === "save" && r.actorId === foe.id)!;
      expect(saveReq.dc).toBe(19); // 10 + 3 (arcaneCircle) + 6 (SAB 22), jamais 22 do slot de domínio 6!
      expect(saveReq.continuation.kind === "spell-area-save" ? saveReq.continuation.spellLevel : null).toBe(3);
    }

    // 2) Conversão espontânea de Clérigo (sacrificando slot 7º círculo -> Infligir Leves em Massa C5 com RM -> spellLevel 5, não 7!)
    {
      const rebuke = combatantFromBuild(makeSyntheticRebukeCleric15Build(), { x: 2, y: 2 });
      const foe = makeUnit({
        id: "foe-conv-sr",
        name: "Inimigo Humano RM",
        team: "monsters",
        kind: "pc",
        ownerId: "u-foe",
        position: { x: 5, y: 2 },
        hp: 120,
        sr: 1,
      });
      let st = forceTurn(
        startCombat({ seed: 5152, party: [rebuke], monsters: [foe], map: OPEN_MAP, rulesVersion: "checks-v3" }),
        rebuke.id,
      );
      st.interactiveRolls = createInteractiveRollsState({ enabled: true, defaultTimeoutMs: 10_000, nowMs: t0 }, "combat");
      const slot7 = st.combatants
        .find((c) => c.id === rebuke.id)!
        .preparedEntries!.find((e) => !e.domainRestricted && e.circle === 7)!;
      st = applyAction(
        st,
        {
          type: "convert-cleric-inflict",
          actorId: rebuke.id,
          spellId: "inflict-light-wounds-mass",
          preparedEntryId: slot7.entryId,
          targetId: foe.id,
          targetIds: [foe.id],
        },
        { nowMs: t0 + 100 },
      );
      const batch = Object.values(st.interactiveRolls!.pendingSpellSrBatches ?? {})[0]!;
      expect(batch.originKind).toBe("cleric-inflict-conversion");
      expect(batch.effectiveSpellLevel).toBe(5);
      expect(batch.slotCircle).toBe(7);
      const srReq = st.interactiveRolls!.pending.find((r) => r.kind === "spell-resistance")!;
      st = applyAction(st, { type: "resolve-roll", actorId: rebuke.id, rollRequestId: srReq.id }, { nowMs: t0 + 200 });
      const saveReq = st.interactiveRolls!.pending.find((r) => r.kind === "save" && r.actorId === foe.id)!;
      // Clérigo 15 SAB 24 (+7) + círculo nativo 5 = CD 22 (jamais CD 24 do slot 7 sacrificado)
      expect(saveReq.dc).toBe(22);
      expect(saveReq.continuation.kind === "spell-damage-save" ? saveReq.continuation.spellLevel : null).toBe(5);
    }

    // 3) Toque + RM pós-acerto (Curar Ferimentos Leves de Druida C1 vs morto-vivo com RM)
    {
      const druid = combatantFromBuild(
        makeSyntheticDruid8Build({
          id: "syn-druid-touch-sr",
          baseScores: { str: 20, dex: 14, con: 14, int: 10, wis: 20, cha: 10 },
          levelScores: {},
          grimoire: {
            preparedSpells: { "druid:1": ["cure-light-wounds"] },
            revision: 1,
          },
        }),
        { x: 2, y: 2 },
      );
      const undeadFoe = makeUnit({
        id: "undead-touch-sr",
        name: "Esqueleto RM",
        team: "monsters",
        position: { x: 3, y: 2 },
        hp: 80,
        sr: 1,
        undead: true,
      });
      undeadFoe.creatureType = "undead";
      undeadFoe.abilities.dex = 2;
      let st = forceTurn(
        startCombat({ seed: 5153, party: [druid], monsters: [undeadFoe], map: OPEN_MAP, rulesVersion: "checks-v3" }),
        druid.id,
      );
      st.interactiveRolls = createInteractiveRollsState({ enabled: true, defaultTimeoutMs: 10_000, nowMs: t0 }, "combat");
      const cureEntry = st.combatants.find((c) => c.id === druid.id)!.preparedEntries!.find((e) => e.spellId === "cure-light-wounds")!;
      st = applyAction(
        st,
        { type: "cast", actorId: druid.id, spellId: "cure-light-wounds", targetId: undeadFoe.id, preparedEntryId: cureEntry.entryId },
        { nowMs: t0 + 100 },
      );
      const srReq = st.interactiveRolls!.pending.find((r) => r.kind === "spell-resistance");
      expect(srReq).toBeDefined();
      const batch = Object.values(st.interactiveRolls!.pendingSpellSrBatches ?? {})[0]!;
      expect(batch.touchAlreadyHit).toBe(true);
      expect(batch.effectiveSpellLevel).toBe(1);
      expect(batch.originListId).toBe("druid");
      const hitLogsBefore = st.log.filter((e) => e.type === "hit").length;
      st = applyAction(st, { type: "resolve-roll", actorId: druid.id, rollRequestId: srReq!.id }, { nowMs: t0 + 200 });
      // Não repete ataque de toque nem gasta espaço novamente
      expect(st.log.filter((e) => e.type === "hit").length).toBe(hitLogsBefore);
      expect(st.combatants.find((c) => c.id === druid.id)!.preparedEntries!.filter((e) => e.spent).length).toBe(1);
      const willLog = st.log.find((e) => e.type === "save" && e.targetId === undeadFoe.id);
      expect(willLog?.dc).toBe(16); // 10 + 1 + 5 (SAB 20)
    }

    // 4) Compatibilidade com snapshot legado (batch e continuação SEM effectiveSpellLevel/originKind -> reconstrói C4/CD 19 sem gasto duplo)
    {
      const druid = combatantFromBuild(
        makeSyntheticDruid8Build({
          id: "syn-druid-legacy",
          baseScores: { str: 10, dex: 14, con: 14, int: 10, wis: 20, cha: 10 },
          levelScores: {},
        }),
        { x: 2, y: 2 },
      );
      const ally = makeUnit({ id: "ally-legacy", name: "Aliado Legado", team: "party", kind: "pc", ownerId: "u-ally", position: { x: 8, y: 2 }, hp: 100 });
      const foe = makeUnit({ id: "foe-legacy", name: "Inimigo Legado", team: "monsters", position: { x: 8, y: 3 }, hp: 100, sr: 1 });
      let st = forceTurn(
        startCombat({ seed: 5154, party: [druid, ally], monsters: [foe], map: OPEN_MAP, rulesVersion: "checks-v3" }),
        druid.id,
      );
      st.interactiveRolls = createInteractiveRollsState({ enabled: true, defaultTimeoutMs: 10_000, nowMs: t0 }, "combat");
      st = applyAction(
        st,
        { type: "cast", actorId: druid.id, spellId: "flame-strike", targetId: foe.id },
        { nowMs: t0 + 100 },
      );

      // Simula snapshot antigo (commit 33aff1ce): remove todos os novos campos do batch E da continuation
      const legacySnap = JSON.parse(JSON.stringify(st)) as CombatState;
      for (const batch of Object.values(legacySnap.interactiveRolls!.pendingSpellSrBatches ?? {})) {
        delete batch.effectiveSpellLevel;
        delete batch.spellSchool;
        delete batch.originKind;
        delete batch.originListId;
        delete batch.originProgressionId;
        delete batch.preparedEntryId;
        delete batch.slotCircle;
      }
      const srReqLegacy = legacySnap.interactiveRolls!.pending.find((r) => r.kind === "spell-resistance")!;
      if (srReqLegacy.continuation.kind === "spell-resistance-check") {
        delete srReqLegacy.continuation.effectiveSpellLevel;
        delete srReqLegacy.continuation.spellSchool;
        delete srReqLegacy.continuation.originKind;
        delete srReqLegacy.continuation.originListId;
        delete srReqLegacy.continuation.originProgressionId;
        delete srReqLegacy.continuation.preparedEntryId;
        delete srReqLegacy.continuation.slotCircle;
      }

      const spentBefore = legacySnap.combatants.find((c) => c.id === druid.id)!.preparedEntries!.filter((e) => e.spent).length;
      const resumed = applyAction(
        legacySnap,
        { type: "resolve-roll", actorId: druid.id, rollRequestId: srReqLegacy.id },
        { nowMs: t0 + 200 },
      );
      const saveReq = resumed.interactiveRolls!.pending.find((r) => r.kind === "save" && r.actorId === ally.id)!;
      expect(saveReq.dc).toBe(19);
      expect(saveReq.continuation.kind === "spell-area-save" ? saveReq.continuation.spellLevel : null).toBe(4);
      expect(resumed.combatants.find((c) => c.id === druid.id)!.preparedEntries!.filter((e) => e.spent).length).toBe(spentBefore);

      // Cliente nunca pode forjar metadados canônicos server-only no payload da ação
      expect(
        detectTamperedCombatActionPayload({
          type: "cast",
          actorId: druid.id,
          spellId: "flame-strike",
          effectiveSpellLevel: 9,
        }),
      ).toMatch(/Campo proibido/i);
      expect(
        detectTamperedCombatActionPayload({
          type: "cast",
          actorId: druid.id,
          spellId: "flame-strike",
          originKind: "anyspell",
        }),
      ).toMatch(/Campo proibido/i);
    }
  });

  // =========================================================================
  // Regressão NO-GO #2 — Combate aguarda continuações pendentes antes de encerrar
  // =========================================================================
  test("NO-GO #2: último inimigo morre com save pendente de aliado humano — permite clique/timeout, bloqueia ações extras, finaliza 1 única vez e não ressuscita", () => {
    const t0 = 1_700_000_100_000;
    const druidBuild = makeSyntheticDruid8Build({
      id: "druid-repro2",
      baseScores: { str: 10, dex: 14, con: 14, int: 10, wis: 20, cha: 10 },
      levelScores: {},
    });
    const druid = combatantFromBuild(druidBuild, { x: 2, y: 2 });
    const ally = makeUnit({
      id: "ally-repro2",
      name: "Aliado QA",
      team: "party",
      kind: "pc",
      ownerId: "user-ally",
      position: { x: 8, y: 2 },
      hp: 100,
      ref: -20,
    });
    const lastEnemy = makeUnit({
      id: "foe-last-1hp",
      name: "Último Goblin",
      team: "monsters",
      position: { x: 8, y: 3 },
      hp: 1,
      ref: -20,
    });

    const base = forceTurn(
      startCombat({
        seed: 7777,
        party: [druid, ally],
        monsters: [lastEnemy],
        map: OPEN_MAP,
        rulesVersion: "checks-v3",
      }),
      druid.id,
    );
    base.interactiveRolls = createInteractiveRollsState(
      { enabled: true, defaultTimeoutMs: 10_000, nowMs: t0 },
      "combat",
    );

    const afterCast = applyAction(
      base,
      { type: "cast", actorId: druid.id, spellId: "flame-strike", targetId: lastEnemy.id },
      { nowMs: t0 + 100 },
    );

    // Último inimigo morreu, mas combate DEVE permanecer ativo até o Reflexos do aliado resolver!
    expect(afterCast.combatants.find((c) => c.id === lastEnemy.id)!.hp).toBeLessThanOrEqual(-10);
    expect(afterCast.status).toBe("active");
    expect(afterCast.log.filter((e) => e.type === "end")).toHaveLength(0);
    expect(hasBlockingPendingRolls(afterCast)).toBe(true);
    const pendingSave = afterCast.interactiveRolls!.pending.find(
      (r) => r.kind === "save" && r.actorId === ally.id,
    )!;
    expect(pendingSave).toBeDefined();

    // ZERO recompensa/XP prematura e ZERO turno extra ou ação comum enquanto o save está pendente
    expect(settleVictory([druidBuild], afterCast)[0]!.xp).toBe(druidBuild.xp);
    expect(() =>
      applyAction(afterCast, { type: "end-turn", actorId: druid.id }, { nowMs: t0 + 150 }),
    ).toThrow(/rolagem pendente/i);

    // Caminho 1 (clique manual pós-reload JSON): aplica fogo amigo e encerra EXATAMENTE UMA VEZ sem turno extra
    const reloaded = JSON.parse(JSON.stringify(afterCast)) as CombatState;
    const afterClick = applyAction(
      reloaded,
      { type: "resolve-roll", actorId: ally.id, rollRequestId: pendingSave.id },
      { rollResolutionSource: "manual", nowMs: t0 + 500 },
    );
    expect(afterClick.status).toBe("party_won");
    expect(afterClick.combatants.find((c) => c.id === ally.id)!.hp).toBeLessThan(100);
    expect(afterClick.log.filter((e) => e.type === "end")).toHaveLength(1);
    expect(afterClick.round).toBe(afterCast.round);
    expect(afterClick.turnIndex).toBe(afterCast.turnIndex);

    // Determinismo de replay/reload
    const afterClickDirect = applyAction(
      afterCast,
      { type: "resolve-roll", actorId: ally.id, rollRequestId: pendingSave.id },
      { rollResolutionSource: "manual", nowMs: t0 + 500 },
    );
    expect(afterClickDirect.combatants.find((c) => c.id === ally.id)!.hp).toBe(
      afterClick.combatants.find((c) => c.id === ally.id)!.hp,
    );
    expect(afterClickDirect.rngState).toBe(afterClick.rngState);

    // Nunca ressuscita combate já encerrado nem aceita segunda resolução após o fim
    expect(() =>
      applyAction(
        afterClick,
        { type: "resolve-roll", actorId: ally.id, rollRequestId: pendingSave.id },
        { nowMs: t0 + 600 },
      ),
    ).toThrow(/já terminou/i);
    expect(() =>
      applyAction(afterClick, { type: "end-turn", actorId: druid.id }, { nowMs: t0 + 600 }),
    ).toThrow(/já terminou/i);

    // Caminho 2 (timeout 10s): resolve automaticamente fogo amigo e encerra 1 única vez
    const expired = expirePendingRolls(afterCast, t0 + 10_500);
    expect(expired.changed).toBe(true);
    expect(expired.resolvedIds).toEqual([pendingSave.id]);
    expect(expired.combat.status).toBe("party_won");
    expect(expired.combat.combatants.find((c) => c.id === ally.id)!.hp).toBeLessThan(100);
    expect(expired.combat.log.filter((e) => e.type === "end")).toHaveLength(1);
    // Segunda chamada de expirePendingRolls em combate já encerrado é no-op
    const expiredAgain = expirePendingRolls(expired.combat, t0 + 25_000);
    expect(expiredAgain.changed).toBe(false);
    expect(expiredAgain.combat.log.filter((e) => e.type === "end")).toHaveLength(1);
  });

  test("NO-GO #2: múltiplos humanos pendentes, conjurador atingido (sobrevivência vs queda simultânea -> party_lost) e política manual-gm preservada", () => {
    const t0 = 1_700_000_200_000;

    // 1) Múltiplos aliados humanos pendentes: só encerra após o ÚLTIMO resolver (zero segundo end event)
    {
      const druid = combatantFromBuild(makeSyntheticDruid8Build({ id: "druid-multi" }), { x: 2, y: 2 });
      const allyA = makeUnit({ id: "ally-a", name: "Aliado A", team: "party", kind: "pc", ownerId: "u-a", position: { x: 8, y: 2 }, hp: 100, ref: -20 });
      const allyB = makeUnit({ id: "ally-b", name: "Aliado B", team: "party", kind: "pc", ownerId: "u-b", position: { x: 8, y: 4 }, hp: 100, ref: -20 });
      const lastFoe = makeUnit({ id: "foe-multi-1", name: "Goblin Final", team: "monsters", position: { x: 8, y: 3 }, hp: 1, ref: -20 });
      let st = forceTurn(
        startCombat({ seed: 8181, party: [druid, allyA, allyB], monsters: [lastFoe], map: OPEN_MAP, rulesVersion: "checks-v3" }),
        druid.id,
      );
      st.interactiveRolls = createInteractiveRollsState({ enabled: true, defaultTimeoutMs: 10_000, nowMs: t0 }, "combat");
      st = applyAction(st, { type: "cast", actorId: druid.id, spellId: "flame-strike", targetId: lastFoe.id }, { nowMs: t0 + 100 });
      expect(st.status).toBe("active");
      const reqA = st.interactiveRolls!.pending.find((r) => r.actorId === allyA.id)!;
      const reqB = st.interactiveRolls!.pending.find((r) => r.actorId === allyB.id)!;
      expect(reqA).toBeDefined();
      expect(reqB).toBeDefined();

      // Resolve só o primeiro aliado -> combate AINDA permanece ativo aguardando o segundo!
      st = applyAction(st, { type: "resolve-roll", actorId: allyA.id, rollRequestId: reqA.id }, { nowMs: t0 + 200 });
      expect(st.status).toBe("active");
      expect(st.combatants.find((c) => c.id === allyA.id)!.hp).toBeLessThan(100);
      expect(st.log.filter((e) => e.type === "end")).toHaveLength(0);

      // Resolve o segundo aliado -> finaliza exatamente uma vez!
      st = applyAction(st, { type: "resolve-roll", actorId: allyB.id, rollRequestId: reqB.id }, { nowMs: t0 + 300 });
      expect(st.status).toBe("party_won");
      expect(st.combatants.find((c) => c.id === allyB.id)!.hp).toBeLessThan(100);
      expect(st.log.filter((e) => e.type === "end")).toHaveLength(1);
    }

    // 2) Conjurador solo atingido pelo próprio Flame Strike junto ao último inimigo:
    //    (a) se sobrevive -> party_won; (b) se cai simultaneamente -> party_lost (sem XP de vitória!)
    for (const selfSurvives of [true, false]) {
      const druidBuild = makeSyntheticDruid8Build({ id: `druid-self-${selfSurvives ? "ok" : "ko"}` });
      const druid = combatantFromBuild(druidBuild, { x: 8, y: 2 });
      druid.hp = selfSurvives ? 120 : 1;
      druid.maxHp = 120;
      druid.saves.ref = -20;
      const lastFoe = makeUnit({ id: "foe-self-1", name: "Último Foe", team: "monsters", position: { x: 8, y: 3 }, hp: 1, ref: -20 });
      let st = forceTurn(
        startCombat({ seed: 8182, party: [druid], monsters: [lastFoe], map: OPEN_MAP, rulesVersion: "checks-v3" }),
        druid.id,
      );
      st.interactiveRolls = createInteractiveRollsState({ enabled: true, defaultTimeoutMs: 10_000, nowMs: t0 }, "combat");
      st = applyAction(st, { type: "cast", actorId: druid.id, spellId: "flame-strike", targetId: lastFoe.id }, { nowMs: t0 + 100 });
      expect(st.status).toBe("active");
      const selfReq = st.interactiveRolls!.pending.find((r) => r.actorId === druid.id)!;
      expect(selfReq).toBeDefined();

      st = applyAction(st, { type: "resolve-roll", actorId: druid.id, rollRequestId: selfReq.id }, { nowMs: t0 + 200 });
      expect(st.status).toBe(selfSurvives ? "party_won" : "party_lost");
      expect(st.log.filter((e) => e.type === "end")).toHaveLength(1);
      if (!selfSurvives) {
        // Queda simultânea não concede XP de vitória
        expect(settleVictory([druidBuild], st)[0]!.xp).toBe(druidBuild.xp);
      }
    }

    // 3) Política manual-gm preservada: zero end-advisory prematuro enquanto save pende; advisory após resolver, mantendo active
    {
      const druid = combatantFromBuild(makeSyntheticDruid8Build({ id: "druid-mgm" }), { x: 2, y: 2 });
      const ally = makeUnit({ id: "ally-mgm", name: "Aliado GM", team: "party", kind: "pc", ownerId: "u-gm-ally", position: { x: 8, y: 2 }, hp: 100, ref: -20 });
      const lastFoe = makeUnit({ id: "foe-mgm", name: "Foe GM", team: "monsters", position: { x: 8, y: 3 }, hp: 1, ref: -20 });
      let st = forceTurn(
        startCombat({
          seed: 8183,
          party: [druid, ally],
          monsters: [lastFoe],
          map: OPEN_MAP,
          rulesVersion: "checks-v3",
          endPolicy: "manual-gm",
        }),
        druid.id,
      );
      st.interactiveRolls = createInteractiveRollsState({ enabled: true, defaultTimeoutMs: 10_000, nowMs: t0 }, "combat");
      st = applyAction(st, { type: "cast", actorId: druid.id, spellId: "flame-strike", targetId: lastFoe.id }, { nowMs: t0 + 100 });
      expect(st.status).toBe("active");
      expect(st.log.some((e) => e.type === "end-advisory")).toBe(false);
      const reqAlly = st.interactiveRolls!.pending.find((r) => r.actorId === ally.id)!;
      st = applyAction(st, { type: "resolve-roll", actorId: ally.id, rollRequestId: reqAlly.id }, { nowMs: t0 + 200 });
      expect(st.status).toBe("active");
      expect(st.log.filter((e) => e.type === "end-advisory")).toHaveLength(1);
      expect(st.log.filter((e) => e.type === "end")).toHaveLength(0);
    }
  });

  // =========================================================================
  // Auditoria complementar — PvE hidden-target no-signal, idempotência e UI mobile
  // =========================================================================
  test("PvE arenaPayload oculta inimigo invisível atingido por Flame Strike sem sinal observável, e ActionBar mobile exibe alvo único em Infligir em Massa", () => {
    const t0 = 1_700_000_300_000;
    const druid = combatantFromBuild(makeSyntheticDruid8Build({ id: "druid-pve-hidden" }), { x: 2, y: 2 });
    const visibleFoe = makeUnit({ id: "pve-vis-foe", name: "Orc Visível", team: "monsters", position: { x: 18, y: 18 }, hp: 90 });
    const hiddenFoe = makeUnit({ id: "pve-inv-foe", name: "Espreitador Oculto", team: "monsters", position: { x: 8, y: 2 }, hp: 140, sr: 15, ref: -20 });
    hiddenFoe.activeEffects = [
      {
        id: "eff-pve-inv",
        effectSpecId: "spell:invisibility",
        sourceActorId: hiddenFoe.id,
        appliedRound: 1,
        durationRounds: 10,
        remainingRounds: 10,
        conditions: [],
        label: "Invisibilidade",
      },
    ];

    const stHidden = forceTurn(
      startCombat({ seed: 9091, party: [druid], monsters: [visibleFoe, hiddenFoe], map: OPEN_MAP, rulesVersion: "checks-v3" }),
      druid.id,
    );
    stHidden.interactiveRolls = createInteractiveRollsState({ enabled: true, defaultTimeoutMs: 10_000, nowMs: t0 }, "combat");
    const hiddenIds = computeHiddenEnemyIdsForArenaViewer(stHidden, druid.ownerId!);
    expect(hiddenIds.has(hiddenFoe.id)).toBe(true);
    expect(hiddenIds.has(visibleFoe.id)).toBe(false);

    const afterHiddenCast = applyAction(
      stHidden,
      { type: "cast", actorId: druid.id, spellId: "flame-strike", destination: { x: 8, y: 2 } },
      { nowMs: t0 + 100, isTargetDetectable: (_a, t) => !hiddenIds.has(t.id) },
    );
    expect(afterHiddenCast.interactiveRolls!.pending).toHaveLength(0);
    const pveDto = arenaPayload(
      {
        id: "arena-pve-hidden",
        title: "PvE Oculto",
        mode: "multiplayer",
        stage: 1,
        seed: 9091,
        builds: [],
        combat: afterHiddenCast,
        log: [],
        version: 2,
        settledStage: null,
        reward: null,
        damageHistory: { [druid.id]: 30, [hiddenFoe.id]: 28 },
        trades: [],
        updatedAt: new Date(t0),
      },
      druid.ownerId!,
    );
    const serialized = JSON.stringify(pveDto);
    expect(serialized).not.toContain(hiddenFoe.id);
    expect(serialized).not.toContain(hiddenFoe.name);
    expect(pveDto.combat.interactiveRolls?.pending).toHaveLength(0);

    // Idempotência canônica de CombatAction: mesma chave+ator+payload casa; divergência falha
    const baseAct: CombatAction = {
      type: "cast",
      actorId: druid.id,
      actionId: "k-match-1",
      spellId: "flame-strike",
      targetId: visibleFoe.id,
    };
    expect(areCombatActionsIdempotentMatch(baseAct, { ...baseAct })).toBe(true);
    expect(areCombatActionsIdempotentMatch(baseAct, { ...baseAct, targetId: hiddenFoe.id })).toBe(false);
    expect(areCombatActionsIdempotentMatch(baseAct, { ...baseAct, actorId: "outro" })).toBe(false);
    expect(areCombatActionsIdempotentMatch(baseAct, { type: "end-turn", actorId: druid.id, actionId: "k-match-1" })).toBe(false);

    // UI mobile (phone=true) com 1 único alvo elegível em Infligir Ferimentos Graves em Massa exibe botão de alvo clicável
    const cleric = combatantFromBuild(makeSyntheticCleric13Build(), { x: 2, y: 2 });
    const soloFoe = makeUnit({ id: "solo-mob-foe", name: "Goblin Solitário", team: "monsters", position: { x: 4, y: 2 }, hp: 50 });
    const mobileState = forceTurn(
      startCombat({ seed: 9092, party: [cleric], monsters: [soloFoe], map: OPEN_MAP }),
      cleric.id,
    );
    const liveCleric = mobileState.combatants.find((c) => c.id === cleric.id)!;
    const onTarget = vi.fn();
    const onSpellCastOptions = vi.fn();
    render(
      <ActionBar
        actor={liveCleric}
        combatantNames={{ [liveCleric.id]: liveCleric.name, [soloFoe.id]: soloFoe.name }}
        mode="cast"
        spellId="inflict-serious-wounds-mass"
        spellCastOptions={{ targetIds: [] }}
        onSpellCastOptions={onSpellCastOptions}
        legal={getLegalActions(mobileState, liveCleric.id)}
        hint=""
        disabled={false}
        phone
        targets={[{ id: soloFoe.id, name: soloFoe.name }]}
        onMode={() => {}}
        onSpell={() => {}}
        onTarget={onTarget}
        onAction={() => {}}
      />,
    );
    const targetBtn = within(screen.getByRole("group",{name:"Alvos múltiplos da magia"})).getByRole("button", { name: /Goblin Solitário/i });
    fireEvent.click(targetBtn);
    expect(onTarget).not.toHaveBeenCalled();
    expect(onSpellCastOptions).toHaveBeenCalledWith({targetIds:[soloFoe.id]});
  });
});
