import fs from "node:fs";
import path from "node:path";
import { describe, expect, test, vi } from "vitest";
import { makeCombatant } from "../../combat/factory";
import type { ArenaMap, CombatState, Combatant, Position } from "../../types";
import { SPELL_EFFECTS } from "../effects";
import {
  ALL_RUNTIME_SPELL_IDS,
  P6_DAMAGE_RUNTIME_SPELL_IDS,
  getHonestCatalogSupportForSpell,
  getSpellExecutionRoute,
} from "../runtime-contract";
import {
  P6_ALL_AUDITED_SPELL_IDS,
  P6_BLOCKED_SPECIAL_SPECS,
  P6_BLOCKED_SPECIAL_SPELL_IDS,
  P6_DAMAGE_CATALOG_SPELL_DEFS,
  P6_DAMAGE_SPECS,
  P6_EXECUTABLE_DAMAGE_SPELL_IDS,
  P6_GENERIC_UNPERCEIVED_TARGET_ERROR,
  P6_INTEGRATOR_SHARED_FILE_DELTA,
  P6_INTEGRATOR_WIRING_BLUEPRINTS,
  canonicalizeP6DamageSpellId,
  computeBlightDiceCount,
  computeDelayedBlastFireballDiceCount,
  computeFreezingSphereDiceCount,
  computeHarmAmount,
  computeHorridWiltingDiceCount,
  computePolarRayDiceCount,
  computeSearingLightDiceSpec,
  computeShoutDiceCount,
  computeShoutGreaterDiceCount,
  computeSunburstUndeadDiceCount,
  dispatchP6DamageSpell,
  getP6BlockedSpecialReason,
  hasOnlyHiddenPendingP6Rolls,
  projectP6ResolutionForViewer,
  resolveBlockedP6DamageSpell,
  resolveDelayedBlastFireballPlan,
  resolveFreezingSpherePlan,
  resolveHarmPlan,
  resolveHorridWiltingPlan,
  resolveInflictMinorWoundsPlan,
  resolveMeteorSwarmPlan,
  resolvePolarRayPlan,
  resolveSearingLightPlan,
  resolveShoutGreaterPlan,
  resolveShoutPlan,
  resolveSunburstPlan,
  resolveBlightPlan,
  type P6ActionExecutionContext,
  type P6AuthoritativePerceptionContext,
  type P6HostVerifiedOriginContext,
} from "./index";

// ============================================================================
// FIXTURES 100% SINTÉTICAS (SEM FICHAS REAIS, ZERO Math.random)
// ============================================================================

const OPEN_MAP: ArenaMap = {
  width: 80,
  height: 80,
  walls: [],
};

function makeArcaneCaster(
  cl: number,
  preparedSpells: Array<{ entryId: string; spellId: string; circle: number; listId?: string; domainRestricted?: boolean }>,
  overrides: Partial<Combatant> = {},
): Combatant {
  const base = makeCombatant({
    id: "syn-wizard",
    name: `Arcano Sintético NC${cl}`,
    team: "party",
    kind: "pc",
    position: { x: 10, y: 10 },
    abilities: { str: 10, dex: 16, con: 14, int: 24, wis: 14, cha: 22 },
    hp: 100,
    bab: Math.floor(cl / 2),
    creatureType: "Humanoid",
    attacks: [],
  });
  return {
    ...base,
    level: cl,
    casterLevel: cl,
    classId: "wizard",
    spellcasting: "prepared",
    spellAbility: "int",
    saves: { fort: 8, ref: 9, will: 12 },
    casterProgressions: [
      {
        listId: "wizard",
        labelPt: `Mago NC${cl}`,
        caster: "arcane",
        casting: "prepared",
        spellAbility: "int",
        casterLevel: cl,
        effectiveTableLevel: cl,
        maxUnlockedCircle: 9,
        baseSlotsPerDay: [4, 4, 4, 4, 4, 4, 4, 4, 4, 4],
      },
      {
        listId: "sorcerer",
        labelPt: `Feiticeiro NC${cl}`,
        caster: "arcane",
        casting: "spontaneous",
        spellAbility: "cha",
        casterLevel: cl,
        effectiveTableLevel: cl,
        maxUnlockedCircle: 9,
        baseSlotsPerDay: [6, 6, 6, 6, 6, 6, 6, 6, 6, 6],
      },
      {
        listId: "bard",
        labelPt: `Bardo NC${cl}`,
        caster: "arcane",
        casting: "spontaneous",
        spellAbility: "cha",
        casterLevel: cl,
        effectiveTableLevel: cl,
        maxUnlockedCircle: 6,
        baseSlotsPerDay: [4, 4, 4, 4, 4, 4, 4],
      },
    ],
    preparedEntries: preparedSpells.map((s) => ({
      entryId: s.entryId,
      spellId: s.spellId,
      progressionId: s.listId ?? "wizard",
      circle: s.circle,
      domainRestricted: Boolean(s.domainRestricted),
      spent: false,
      executable: true,
    })),
    ...overrides,
  };
}

function makeDivineCaster(
  cl: number,
  preparedSpells: Array<{
    entryId: string;
    spellId: string;
    circle: number;
    listId: "cleric" | "druid";
    domainRestricted?: boolean;
    nativeDomainCircle?: number;
  }>,
  overrides: Partial<Combatant> = {},
): Combatant {
  const base = makeCombatant({
    id: "syn-divine",
    name: `Divino Sintético NC${cl}`,
    team: "party",
    kind: "pc",
    position: { x: 10, y: 10 },
    abilities: { str: 16, dex: 14, con: 14, int: 12, wis: 24, cha: 16 },
    hp: 120,
    bab: Math.floor((cl * 3) / 4),
    creatureType: "Humanoid",
    attacks: [],
  });
  return {
    ...base,
    level: cl,
    casterLevel: cl,
    classId: "cleric",
    spellcasting: "prepared",
    spellAbility: "wis",
    saves: { fort: 12, ref: 8, will: 16 },
    casterProgressions: [
      {
        listId: "cleric",
        labelPt: `Clérigo NC${cl}`,
        caster: "divine",
        casting: "prepared",
        spellAbility: "wis",
        casterLevel: cl,
        effectiveTableLevel: cl,
        maxUnlockedCircle: 9,
        baseSlotsPerDay: [6, 5, 5, 5, 5, 4, 4, 4, 4, 4],
      },
      {
        listId: "druid",
        labelPt: `Druida NC${cl}`,
        caster: "divine",
        casting: "prepared",
        spellAbility: "wis",
        casterLevel: cl,
        effectiveTableLevel: cl,
        maxUnlockedCircle: 9,
        baseSlotsPerDay: [6, 5, 5, 5, 5, 4, 4, 4, 4, 4],
      },
    ],
    preparedEntries: preparedSpells.map((s) => ({
      entryId: s.entryId,
      spellId: s.spellId,
      progressionId: s.listId,
      circle: s.circle,
      domainRestricted: Boolean(s.domainRestricted),
      ...(s.nativeDomainCircle !== undefined ? { nativeDomainCircle: s.nativeDomainCircle } : {}),
      spent: false,
      executable: true,
    })),
    ...overrides,
  };
}

function makeUnit(
  id: string,
  name: string,
  team: "party" | "monsters",
  position: Position,
  overrides: Partial<Combatant> = {},
): Combatant {
  const base = makeCombatant({
    id,
    name,
    team,
    kind: team === "party" ? "pc" : "monster",
    position,
    abilities: { str: 14, dex: 12, con: 14, int: 10, wis: 12, cha: 10 },
    hp: 120,
    bab: 8,
    creatureType: "Humanoid",
    attacks: [],
  });
  return {
    ...base,
    saves: { fort: 6, ref: 6, will: 6 },
    ...overrides,
  };
}

function makeState(combatants: Combatant[], overrides: Partial<CombatState> = {}): CombatState {
  return {
    rulesVersion: "checks-v3",
    seed: 12345,
    rngState: 12345,
    round: 1,
    turnIndex: 0,
    initiative: combatants.map((c, idx) => ({ id: c.id, total: 20 - idx, dex: c.abilities.dex })),
    combatants,
    map: OPEN_MAP,
    status: "active",
    log: [],
    actionLog: [],
    zones: [],
    ...overrides,
  };
}

function makeExec(
  actionId: string,
  overrides: Partial<P6ActionExecutionContext> = {},
): P6ActionExecutionContext {
  return {
    actionId,
    stateRevision: "rev-1",
    ...overrides,
  };
}

function makePerception(
  actorId: string,
  perceivedIds: readonly string[],
): P6AuthoritativePerceptionContext {
  return {
    verifiedByHost: true,
    viewerActorId: actorId,
    visionRevision: "vis-1",
    perceivedCombatantIds: perceivedIds,
  };
}

// ============================================================================
// 1. AUDITORIA DE INVENTÁRIO, SRD LOCAL, EXCLUSÃO DE LOTES E HONESTIDADE DE SELOS
// ============================================================================

describe("P6-DANO — auditoria de inventário, fonte SRD local e fronteiras", () => {
  test("todos os 17 IDs (12 executáveis + 5 bloqueados) existem no shard SRD local, são inéditos, sem conflito com runtime/R1/R2/R4/P3/P3B/P4/P5 e mantêm selo Consulta", () => {
    const spellsJsonPath = path.resolve(
      process.cwd(),
      "lib/data/compendium/generated/spells.json",
    );
    const shard = JSON.parse(fs.readFileSync(spellsJsonPath, "utf8")) as Array<{
      id: string;
      namePt: string;
      nameEn: string;
      school: string;
      levelsByList: Record<string, number>;
      support: string;
      source: { file: string; anchor: string; commit: string };
    }>;
    const byId = new Map(shard.map((s) => [s.id, s]));

    const csvPath = path.resolve(
      process.cwd(),
      "docs/plans/automacao-integral-magias-srd35-inventario.csv",
    );
    const csvLines = fs.readFileSync(csvPath, "utf8").split("\n").filter(Boolean);
    const header = csvLines[0]!.split(";");
    const idIdx = header.indexOf("id");
    const waveIdx = header.indexOf("lote_sugerido");
    const waveById = new Map<string, string>();
    for (let i = 1; i < csvLines.length; i++) {
      const cols = csvLines[i]!.split(";");
      waveById.set(cols[idIdx]!, cols[waveIdx]!);
    }

    const p6DamageRuntimeSet = new Set<string>(P6_DAMAGE_RUNTIME_SPELL_IDS);
    const activeReservedIds = new Set<string>([
      ...ALL_RUNTIME_SPELL_IDS.filter((id) => !p6DamageRuntimeSet.has(id)),
      ...Object.keys(SPELL_EFFECTS).filter((id) => !p6DamageRuntimeSet.has(id)),
      // R1
      "detect-magic",
      "read-magic",
      "purify-food-and-drink",
      "detect-poison",
      "create-water",
      // R2
      "shatter",
      "flame-strike",
      "inflict-light-wounds-mass",
      "inflict-moderate-wounds-mass",
      "inflict-serious-wounds-mass",
      "inflict-critical-wounds-mass",
      // R4
      "dictum",
      "holy-word",
      "blasphemy",
      "word-of-chaos",
      // P3-A
      "enlarge-person",
      "reduce-person",
    ]);

    expect(P6_EXECUTABLE_DAMAGE_SPELL_IDS).toHaveLength(12);
    expect(P6_DAMAGE_RUNTIME_SPELL_IDS).toHaveLength(11);
    expect(P6_BLOCKED_SPECIAL_SPELL_IDS).toHaveLength(5);
    expect(new Set(P6_ALL_AUDITED_SPELL_IDS).size).toBe(17);

    for (const id of P6_ALL_AUDITED_SPELL_IDS) {
      const entry = byId.get(id);
      expect(entry, `ID ${id} deve existir em spells.json`).toBeDefined();
      expect(entry!.support).toBe("reference");
      expect(entry!.source.commit).toBe("c7f30a0ce11a579f75456746f278a4c75f67b4c1");
      expect(waveById.get(id)).toBe("P6-triagem-por-familia");
      expect(activeReservedIds.has(id)).toBe(false);
      // 11 IDs compatíveis com o motor atual integrados via `spell-effects`; `meteor-swarm` e 5 especiais permanecem `reference-only`
      expect(getSpellExecutionRoute(id)).toBe(
        p6DamageRuntimeSet.has(id) ? "spell-effects" : "reference-only",
      );
      expect(getHonestCatalogSupportForSpell(id)).toBe("reference");
    }

    // Conferência campo a campo das 12 specs executáveis contra spells.json
    for (const id of P6_EXECUTABLE_DAMAGE_SPELL_IDS) {
      const spec = P6_DAMAGE_SPECS[id];
      const entry = byId.get(id)!;
      expect(spec.namePt).toBe(entry.namePt);
      expect(spec.nameEn).toBe(entry.nameEn);
      expect(spec.school).toBe(entry.school);
      expect(spec.levelsByList).toEqual(entry.levelsByList);
      expect(spec.srdSource.file).toBe(entry.source.file);
      expect(spec.srdSource.anchor).toBe(entry.source.anchor);
      expect(spec.honestCatalogSupport).toBe("reference");
    }

    // Conferência das 5 bloqueadas
    for (const id of P6_BLOCKED_SPECIAL_SPELL_IDS) {
      const bSpec = P6_BLOCKED_SPECIAL_SPECS[id];
      const entry = byId.get(id)!;
      expect(bSpec.namePt).toBe(entry.namePt);
      expect(bSpec.levelsByList).toEqual(entry.levelsByList);
      expect(bSpec.honestCatalogSupport).toBe("reference");
      expect(bSpec.missingPrimitives.length).toBeGreaterThan(0);
    }

    // Blueprint do integrador mantém 12 defs com support "reference" e exclui bloqueadas
    expect(P6_DAMAGE_CATALOG_SPELL_DEFS).toHaveLength(12);
    expect(P6_DAMAGE_CATALOG_SPELL_DEFS.every((d) => d.support === "reference")).toBe(true);
    expect(P6_INTEGRATOR_WIRING_BLUEPRINTS).toHaveLength(12);
    expect(P6_INTEGRATOR_SHARED_FILE_DELTA.length).toBeGreaterThanOrEqual(6);
    expect(canonicalizeP6DamageSpellId("Raio Polar")).toBe("polar-ray");
    expect(canonicalizeP6DamageSpellId("Explosão Solar")).toBe("sunburst");
  });
});

// ============================================================================
// 2. RAIOS DIRETOS: POLAR RAY & SEARING LIGHT (TOQUE À DISTÂNCIA, CRÍTICO, RM, IMUNIDADES)
// ============================================================================

describe("P6-DANO — polar-ray e searing-light (ataque de toque, crítico 20/×2 e imunidades)", () => {
  test("polar-ray escala 1d6/NC até teto 25d6, usa CA de toque, confirma crítico 20/×2 com mitigação única de frio e bloqueia crítico em alvo imune", () => {
    const randSpy = vi.spyOn(Math, "random");
    expect(computePolarRayDiceCount(15)).toBe(15);
    expect(computePolarRayDiceCount(28)).toBe(25);

    const wiz = makeArcaneCaster(28, [
      { entryId: "prep:wiz:8:polar-ray", spellId: "polar-ray", circle: 8 },
    ]);
    // Alvo com armadura pesada (+8), mas CA de toque = 10 + 1 (DES) = 11 (não surpreendido)!
    const knight = makeUnit("enemy-knight", "Cavaleiro Blindado", "monsters", { x: 14, y: 10 }, {
      flatFooted: false,
      conditions: [],
      armorBonus: 8,
      naturalArmor: 4,
      damageResistances: { cold: 10 },
      spellResistance: 30,
    });
    const state = makeState([wiz, knight]);
    const perception = makePerception(wiz.id, [knight.id]);

    // Passo 1: pede RM (total 15 + 28 = 43 >= 30)
    const step1 = resolvePolarRayPlan({
      state,
      actor: wiz,
      targetId: knight.id,
      origin: { castMode: "prepared", preparedEntryId: "prep:wiz:8:polar-ray" },
      execution: makeExec("act-polar-1"),
      perception,
    });
    expect(step1.ok && step1.status === "needs-rolls").toBe(true);
    if (!step1.ok || step1.status !== "needs-rolls") throw new Error("expected needs-rolls");
    expect(step1.requiredRolls[0]?.kind).toBe("spell-resistance");

    // Passo 2: RM com 1 natural ainda PASSA porque 1 + 28 = 29 < 30 falha; 2 + 28 = 30 PASSA!
    const srNat20FailTarget = makeUnit("enemy-sr50", "Golem RM50", "monsters", { x: 14, y: 10 }, { spellResistance: 50 });
    const sr20Check = resolvePolarRayPlan({
      state: makeState([wiz, srNat20FailTarget]),
      actor: wiz,
      targetId: srNat20FailTarget.id,
      origin: { castMode: "prepared", preparedEntryId: "prep:wiz:8:polar-ray" },
      execution: makeExec("act-polar-sr20"),
      perception: makePerception(wiz.id, [srNat20FailTarget.id]),
      rolls: {
        srChecks: [{ rollSourceId: "sr-nat20", targetId: srNat20FailTarget.id, naturalRoll: 20 }],
      },
    });
    expect(sr20Check.ok && sr20Check.status === "resolved").toBe(true);
    if (sr20Check.ok && sr20Check.status === "resolved") {
      // 20 + 28 = 48 < 50: 20 natural NÃO passa RM automaticamente!
      expect(sr20Check.targetOutcomes[0]?.status).toBe("resisted");
    }

    // Passo 3: Crítico 20 natural + confirmação contra CA de toque 11 + 25d6 base + 25d6 crítico − resistência frio 10 UMA VEZ
    const dice25 = Array.from({ length: 25 }, () => 4); // 100
    const crit25 = Array.from({ length: 25 }, () => 3); // 75
    const resolved = resolvePolarRayPlan({
      state,
      actor: wiz,
      targetId: knight.id,
      origin: { castMode: "prepared", preparedEntryId: "prep:wiz:8:polar-ray" },
      execution: makeExec("act-polar-1", { frozenPlan: step1.frozenPlan }),
      perception,
      rolls: {
        srChecks: [{ rollSourceId: "sr-1", rollKey: "sr:polar-ray:enemy-knight", targetId: knight.id, naturalRoll: 5 }],
        touchAttacks: [{ rollSourceId: "atk-1", rollKey: "touch:polar-ray:enemy-knight", targetId: knight.id, naturalRoll: 20 }],
        critConfirms: [{ rollSourceId: "crit-1", rollKey: "crit:polar-ray:enemy-knight", targetId: knight.id, naturalRoll: 5 }],
        damageRolls: [
          { rollSourceId: "dmg-base", rollKey: "damage:polar-ray:enemy-knight", dieSides: 6, rolls: dice25 },
          { rollSourceId: "dmg-crit", rollKey: "damage:polar-ray:crit:enemy-knight", dieSides: 6, rolls: crit25 },
        ],
      },
    });
    expect(resolved.ok && resolved.status === "resolved").toBe(true);
    if (resolved.ok && resolved.status === "resolved") {
      const out = resolved.targetOutcomes[0]!;
      expect(out.touchAttack?.touchAc).toBe(11);
      expect(out.touchAttack?.critConfirmed).toBe(true);
      expect(out.rawDamage).toBe(175);
      // Resistência a frio 10 aplicada UMA vez: 175 - 10 = 165
      expect(out.finalDamage).toBe(165);
    }

    // Passo 4: Fortificação 100% anula crítico; morto-vivo é imune a crítico sem nem pedir confirmação
    const undead = makeUnit("enemy-lich", "Morto-Vivo", "monsters", { x: 14, y: 10 }, {
      undead: true,
      creatureType: "Undead",
      damageVulnerabilities: ["cold"],
    });
    const resUndead = resolvePolarRayPlan({
      state: makeState([wiz, undead]),
      actor: wiz,
      targetId: undead.id,
      origin: { castMode: "prepared", preparedEntryId: "prep:wiz:8:polar-ray" },
      execution: makeExec("act-polar-undead"),
      perception: makePerception(wiz.id, [undead.id]),
      rolls: {
        touchAttacks: [{ rollSourceId: "atk-u", targetId: undead.id, naturalRoll: 20 }],
        damageRolls: [{ rollSourceId: "dmg-u", dieSides: 6, rolls: dice25 }],
      },
    });
    expect(resUndead.ok && resUndead.status === "resolved").toBe(true);
    if (resUndead.ok && resUndead.status === "resolved") {
      expect(resUndead.targetOutcomes[0]?.touchAttack?.critConfirmed).toBe(false);
      expect(resUndead.targetOutcomes[0]?.touchAttack?.critImmuneReasonPt).toBe("morto-vivo");
      // 100 + 50% vulnerabilidade a frio = 150
      expect(resUndead.targetOutcomes[0]?.finalDamage).toBe(150);
    }

    // Passo 5: Fortificação 100% anula crítico confirmado em alvo vivo; 1 natural erra sempre; Blink 50% pode errar
    const fortified = makeUnit("enemy-fort", "Alvo Fortificado", "monsters", { x: 14, y: 10 }, {
      conditions: [],
      fortificationPercent: 100,
    });
    const resFort = resolvePolarRayPlan({
      state: makeState([wiz, fortified]),
      actor: wiz,
      targetId: fortified.id,
      origin: { castMode: "prepared", preparedEntryId: "prep:wiz:8:polar-ray" },
      execution: makeExec("act-polar-fort"),
      perception: makePerception(wiz.id, [fortified.id]),
      rolls: {
        touchAttacks: [{ rollSourceId: "atk-f", targetId: fortified.id, naturalRoll: 20 }],
        critConfirms: [{ rollSourceId: "crit-f", targetId: fortified.id, naturalRoll: 15 }],
        fortificationChecks: [{ rollSourceId: "fort-f", targetId: fortified.id, percentile: 50 }],
        damageRolls: [{ rollSourceId: "dmg-f", dieSides: 6, rolls: dice25 }],
      },
    });
    expect(resFort.ok && resFort.status === "resolved").toBe(true);
    if (resFort.ok && resFort.status === "resolved") {
      expect(resFort.targetOutcomes[0]?.touchAttack?.critConfirmed).toBe(false);
      expect(resFort.targetOutcomes[0]?.touchAttack?.critNegatedByFortification).toBe(true);
      expect(resFort.targetOutcomes[0]?.finalDamage).toBe(100);
    }

    const resNat1 = resolvePolarRayPlan({
      state: makeState([wiz, fortified]),
      actor: wiz,
      targetId: fortified.id,
      origin: { castMode: "prepared", preparedEntryId: "prep:wiz:8:polar-ray" },
      execution: makeExec("act-polar-nat1"),
      perception: makePerception(wiz.id, [fortified.id]),
      rolls: {
        touchAttacks: [{ rollSourceId: "atk-n1", targetId: fortified.id, naturalRoll: 1 }],
      },
    });
    expect(resNat1.ok && resNat1.status === "resolved").toBe(true);
    if (resNat1.ok && resNat1.status === "resolved") {
      expect(resNat1.targetOutcomes[0]?.status).toBe("missed");
      expect(resNat1.targetOutcomes[0]?.touchAttack?.autoMiss).toBe(true);
    }

    // Passo 6: Blink 50% faz o raio errar sem pedir rolagem de ataque
    const blinking = makeUnit("enemy-blink", "Mago Piscando", "monsters", { x: 14, y: 10 }, {
      activeEffects: [
        {
          id: "eff-blink",
          effectSpecId: "spell:blink",
          sourceActorId: "enemy-blink",
          appliedRound: 1,
          durationKind: "rounds",
          durationRounds: 10,
          remainingRounds: 10,
          conditions: [],
          label: "Piscar",
          dispellable: true,
        },
      ],
    });
    const resBlink = dispatchP6DamageSpell({
      spellId: "polar-ray",
      state: makeState([wiz, blinking]),
      actor: wiz,
      targetId: blinking.id,
      origin: { castMode: "prepared", preparedEntryId: "prep:wiz:8:polar-ray" },
      execution: makeExec("act-polar-blink"),
      perception: makePerception(wiz.id, [blinking.id]),
      rolls: {
        blinkMissChecks: [{ rollSourceId: "blk-1", targetId: blinking.id, percentile: 25 }],
      },
    });
    expect(resBlink.ok && resBlink.status === "resolved").toBe(true);
    if (resBlink.ok && resBlink.status === "resolved") {
      expect(resBlink.targetOutcomes[0]?.status).toBe("missed");
      expect(resBlink.targetOutcomes[0]?.touchAttack?.blinkMissed).toBe(true);
    }

    expect(randSpy).not.toHaveBeenCalled();
    randSpy.mockRestore();
  });

  test("searing-light diferencia vivo (5d8 + crítico), morto-vivo (10d6 sem crítico), morto-vivo vulnerável à luz (10d8), constructo (5d6), ignora resistência a fogo e respeita domínio Sol / Spell Immunity", () => {
    const cleric = makeDivineCaster(12, [
      {
        entryId: "prep:clr:3:dom:searing",
        spellId: "searing-light",
        circle: 3,
        listId: "cleric",
        domainRestricted: true,
        nativeDomainCircle: 3,
      },
    ]);
    const hostOrigin: P6HostVerifiedOriginContext = {
      verifiedByHost: true,
      grantedDomainIds: ["domain:sun"],
    };

    const livingFireRes = makeUnit("living", "Orc Resistente a Fogo", "monsters", { x: 15, y: 10 }, {
      damageResistances: { fire: 30 },
    });
    const vamp = makeUnit("vamp", "Vampiro Sintético", "monsters", { x: 15, y: 10 }, {
      undead: true,
      creatureType: "Undead",
    });
    const golem = makeUnit("golem", "Constructo", "monsters", { x: 15, y: 10 }, {
      construct: true,
      creatureType: "Construct",
    });
    const immuneTarget = makeUnit("imm", "Alvo Imune", "monsters", { x: 15, y: 10 }, {
      activeEffects: [
        {
          id: "eff-si",
          effectSpecId: "spell:spell-immunity",
          sourceActorId: "imm",
          appliedRound: 1,
          durationKind: "minutes",
          durationRounds: 100,
          remainingRounds: 100,
          conditions: [],
          label: "Imunidade à Magia",
          dispellable: true,
          spellImmunitySpellIds: ["searing-light"],
        },
      ],
    });

    expect(computeSearingLightDiceSpec(12, livingFireRes)).toMatchObject({ diceCount: 5, dieSides: 8 });
    expect(computeSearingLightDiceSpec(12, vamp)).toMatchObject({ diceCount: 10, dieSides: 6 });
    expect(computeSearingLightDiceSpec(12, vamp, { brightLightVulnerable: true })).toMatchObject({
      diceCount: 10,
      dieSides: 8,
    });
    expect(computeSearingLightDiceSpec(12, golem)).toMatchObject({ diceCount: 5, dieSides: 6 });

    // Vivo com resistência a fogo 30: sofre 100% do dano (não é fogo!) + crítico 20/×2
    const rLiving = resolveSearingLightPlan({
      state: makeState([cleric, livingFireRes]),
      actor: cleric,
      targetId: livingFireRes.id,
      origin: { castMode: "prepared", preparedEntryId: "prep:clr:3:dom:searing" },
      hostOrigin,
      execution: makeExec("act-sl-living"),
      perception: makePerception(cleric.id, [livingFireRes.id]),
      rolls: {
        touchAttacks: [{ rollSourceId: "t-1", targetId: livingFireRes.id, naturalRoll: 20 }],
        critConfirms: [{ rollSourceId: "c-1", targetId: livingFireRes.id, naturalRoll: 15 }],
        damageRolls: [
          { rollSourceId: "d-1", rollKey: "damage:searing-light:living", dieSides: 8, rolls: [5, 5, 5, 5, 5] },
          { rollSourceId: "d-2", rollKey: "damage:searing-light:crit:living", dieSides: 8, rolls: [4, 4, 4, 4, 4] },
        ],
      },
    });
    expect(rLiving.ok && rLiving.status === "resolved").toBe(true);
    if (rLiving.ok && rLiving.status === "resolved") {
      expect(rLiving.origin.listId).toBe("domain:sun");
      expect(rLiving.targetOutcomes[0]?.finalDamage).toBe(45);
      expect(rLiving.targetOutcomes[0]?.damageType).toBe("magic");
    }

    // Vampiro vulnerável à luz intensa: 10d8 e imune a crítico
    const rVamp = resolveSearingLightPlan({
      state: makeState([cleric, vamp]),
      actor: cleric,
      targetId: vamp.id,
      origin: { castMode: "prepared", preparedEntryId: "prep:clr:3:dom:searing" },
      hostOrigin,
      targetTraitsById: { vamp: { brightLightVulnerable: true } },
      execution: makeExec("act-sl-vamp"),
      perception: makePerception(cleric.id, [vamp.id]),
      rolls: {
        touchAttacks: [{ rollSourceId: "t-v", targetId: vamp.id, naturalRoll: 20 }],
        damageRolls: [{ rollSourceId: "d-v", dieSides: 8, rolls: [6, 6, 6, 6, 6, 6, 6, 6, 6, 6] }],
      },
    });
    expect(rVamp.ok && rVamp.status === "resolved").toBe(true);
    if (rVamp.ok && rVamp.status === "resolved") {
      expect(rVamp.targetOutcomes[0]?.finalDamage).toBe(60);
      expect(rVamp.targetOutcomes[0]?.touchAttack?.critConfirmed).toBe(false);
    }

    // Spell Immunity bloqueia Searing Light (3º círculo <= 4º)
    const rImm = resolveSearingLightPlan({
      state: makeState([cleric, immuneTarget]),
      actor: cleric,
      targetId: immuneTarget.id,
      origin: { castMode: "prepared", preparedEntryId: "prep:clr:3:dom:searing" },
      hostOrigin,
      execution: makeExec("act-sl-imm"),
      perception: makePerception(cleric.id, [immuneTarget.id]),
    });
    expect(rImm.ok && rImm.status === "resolved").toBe(true);
    if (rImm.ok && rImm.status === "resolved") {
      expect(rImm.targetOutcomes[0]?.status).toBe("resisted");
      expect(rImm.targetOutcomes[0]?.sr?.immuneBySpellImmunity).toBe(true);
    }
  });
});

// ============================================================================
// 3. CONES SÔNICOS: SHOUT & SHOUT, GREATER (SILÊNCIO, ALIADOS, OBJETOS/MORTO-VIVO, STUN)
// ============================================================================

describe("P6-DANO — shout e shout-greater (cone, Silêncio, aliados, mortos-vivos, cristalinos)", () => {
  test("shout atinge aliado e morto-vivo (affectsObjects:true), usa 1d6/NC máx 15d6 em cristalino, Fort anula surdez e bloqueia por Silêncio na conjuração e no trajeto", () => {
    expect(computeShoutDiceCount(18, false)).toBe(5);
    expect(computeShoutDiceCount(18, true)).toBe(15);

    const bard = makeArcaneCaster(16, []);
    const ally = makeUnit("ally-1", "Aliado no Cone", "party", { x: 12, y: 10 }, { evasion: true });
    const skeleton = makeUnit("undead-1", "Esqueleto", "monsters", { x: 13, y: 10 }, {
      undead: true,
      creatureType: "Undead",
    });
    const crystal = makeUnit("cry-1", "Criatura Cristalina", "monsters", { x: 14, y: 10 });
    const behindSilence = makeUnit("behind-sil", "Atrás do Silêncio", "monsters", { x: 15, y: 10 });

    const state = makeState([bard, ally, skeleton, crystal, behindSilence], {
      zones: [
        {
          id: "zone-sil-mid",
          kind: "silence",
          cells: ["14,11", "15,10"], // cobre o alvo `behind-sil` (e testaremos barreira intermediária a seguir)
          expiresRound: 10,
          sourceActorId: "other",
          label: "Silêncio",
        },
      ],
    });
    const perception = makePerception(bard.id, [ally.id, skeleton.id, crystal.id, behindSilence.id]);

    const res = resolveShoutPlan({
      state,
      actor: bard,
      towardPosition: { x: 15, y: 10 },
      origin: { castMode: "spontaneous", listId: "bard", slotCircle: 4 },
      targetTraitsById: { "cry-1": { crystalline: true } },
      execution: makeExec("act-shout-1"),
      perception,
      rolls: {
        saves: [
          { rollSourceId: "sv-ally", rollKey: "save:shout:ally-1", targetId: ally.id, saveType: "fort", naturalRoll: 20 },
          { rollSourceId: "sv-sk", rollKey: "save:shout:undead-1", targetId: skeleton.id, saveType: "fort", naturalRoll: 2 },
          { rollSourceId: "sv-cry", rollKey: "save:shout:cry-1", targetId: crystal.id, saveType: "fort", naturalRoll: 2 },
        ],
        damageRolls: [
          { rollSourceId: "d-std", rollKey: "damage:shout:standard", dieSides: 6, rolls: [4, 4, 4, 4, 4] }, // 20
          { rollSourceId: "d-cry", rollKey: "damage:shout:crystalline", dieSides: 6, rolls: Array(15).fill(3) }, // 45
        ],
        durationRolls: [
          { rollSourceId: "dur-sk", rollKey: "duration:shout:deafened:undead-1", dieSides: 6, rolls: [4, 3] }, // 7
          { rollSourceId: "dur-cry", rollKey: "duration:shout:deafened:cry-1", dieSides: 6, rolls: [5, 5] }, // 10
        ],
      },
    });
    expect(res.ok && res.status === "resolved").toBe(true);
    if (res.ok && res.status === "resolved") {
      // Aliado com Evasão que passou Fortitude ainda sofre METADE (Evasão NÃO se aplica a Fortitude!) e não fica surdo
      const allyOut = res.targetOutcomes.find((o) => o.targetId === ally.id)!;
      expect(allyOut.isAlly).toBe(true);
      expect(allyOut.finalDamage).toBe(10);
      expect(allyOut.conditionsApplied).toHaveLength(0);

      // Morto-vivo NÃO é imune ao Fortitude de Shout (funciona em objetos!)
      const skOut = res.targetOutcomes.find((o) => o.targetId === skeleton.id)!;
      expect(skOut.status).toBe("damaged");
      expect(skOut.finalDamage).toBe(20);
      expect(skOut.conditionsApplied[0]).toMatchObject({ condition: "deafened", durationRounds: 7, applied: true });

      // Criatura cristalina sofre 15d6 (45)
      const cryOut = res.targetOutcomes.find((o) => o.targetId === crystal.id)!;
      expect(cryOut.finalDamage).toBe(45);

      // Alvo em Silêncio é bloqueado
      const silOut = res.targetOutcomes.find((o) => o.targetId === behindSilence.id)!;
      expect(silOut.status).toBe("blocked-silence");
      expect(silOut.finalDamage).toBe(0);
    }

    // Barreira de Silêncio NO MEIO DO TRAJETO bloqueia alvo fora da zona!
    const targetBeyondWall = makeUnit("beyond", "Além da Barreira", "monsters", { x: 15, y: 10 });
    const stateBarrier = makeState([bard, targetBeyondWall], {
      zones: [
        {
          id: "zone-sil-barrier",
          kind: "silence",
          cells: ["12,10"], // entre (10,10) e (15,10)
          expiresRound: 10,
          sourceActorId: "other",
          label: "Silêncio",
        },
      ],
    });
    const barrierRes = resolveShoutPlan({
      state: stateBarrier,
      actor: bard,
      towardPosition: { x: 15, y: 10 },
      origin: { castMode: "spontaneous", listId: "bard", slotCircle: 4 },
      execution: makeExec("act-shout-barrier"),
      perception: makePerception(bard.id, [targetBeyondWall.id]),
    });
    expect(barrierRes.ok && barrierRes.status === "resolved").toBe(true);
    if (barrierRes.ok && barrierRes.status === "resolved") {
      expect(barrierRes.targetOutcomes[0]?.status).toBe("blocked-silence");
    }

    // Conjurador dentro de Silêncio não pode conjurar (componente Verbal)
    const stateCasterSilenced = makeState([bard, ally], {
      zones: [
        {
          id: "zone-sil-caster",
          kind: "silence",
          cells: ["10,10"],
          expiresRound: 10,
          sourceActorId: "other",
          label: "Silêncio",
        },
      ],
    });
    const silencedCast = resolveShoutPlan({
      state: stateCasterSilenced,
      actor: bard,
      towardPosition: { x: 12, y: 10 },
      origin: { castMode: "spontaneous", listId: "bard", slotCircle: 4 },
      execution: makeExec("act-shout-sil-caster"),
      perception: makePerception(bard.id, [ally.id]),
    });
    expect(silencedCast.ok).toBe(false);
    if (!silencedCast.ok) {
      expect(silencedCast.code).toBe("CASTER_SILENCED");
      expect(silencedCast.shouldSpendSlot).toBe(false);
    }
  });

  test("shout-greater: sucesso em Fortitude anula atordoamento mas REDUZ PELA METADE dano E duração da surdez (4d6); isImmuneToStun bloqueia stun em morto-vivo", () => {
    expect(computeShoutGreaterDiceCount(22, true)).toBe(20);
    const wiz = makeArcaneCaster(16, [
      { entryId: "prep:wiz:8:gshout", spellId: "shout-greater", circle: 8 },
    ]);
    const fighter = makeUnit("f1", "Guerreiro", "monsters", { x: 14, y: 10 });
    const undead = makeUnit("u1", "Esqueleto", "monsters", { x: 16, y: 10 }, {
      undead: true,
      creatureType: "Undead",
    });
    const state = makeState([wiz, fighter, undead]);

    const res = resolveShoutGreaterPlan({
      state,
      actor: wiz,
      towardPosition: { x: 20, y: 10 },
      origin: { castMode: "prepared", preparedEntryId: "prep:wiz:8:gshout" },
      execution: makeExec("act-gshout-1"),
      perception: makePerception(wiz.id, [fighter.id, undead.id]),
      rolls: {
        saves: [
          { rollSourceId: "sv-f1", rollKey: "save:shout-greater:f1", targetId: fighter.id, saveType: "fort", naturalRoll: 20 },
          { rollSourceId: "sv-u1", rollKey: "save:shout-greater:u1", targetId: undead.id, saveType: "fort", naturalRoll: 1 },
        ],
        damageRolls: [
          { rollSourceId: "dmg-gs", rollKey: "damage:shout-greater:standard", dieSides: 6, rolls: Array(10).fill(5) }, // 50
        ],
        durationRolls: [
          { rollSourceId: "dur-f1", rollKey: "duration:shout-greater:deafened:f1", dieSides: 6, rolls: [4, 4, 4, 3] }, // 15 -> metade 7!
          { rollSourceId: "dur-u1", rollKey: "duration:shout-greater:deafened:u1", dieSides: 6, rolls: [5, 5, 4, 4] }, // 18
        ],
      },
    });
    expect(res.ok && res.status === "resolved").toBe(true);
    if (res.ok && res.status === "resolved") {
      // Guerreiro passou Fortitude: 25 de dano, SEM atordoamento, mas SURDO por floor(15/2) = 7 rodadas!
      const fOut = res.targetOutcomes.find((o) => o.targetId === fighter.id)!;
      expect(fOut.finalDamage).toBe(25);
      expect(fOut.conditionsApplied.some((c) => c.condition === "stunned")).toBe(false);
      expect(fOut.conditionsApplied.find((c) => c.condition === "deafened")).toMatchObject({
        durationRounds: 7,
        applied: true,
      });

      // Morto-vivo falhou Fortitude: 50 dano sônico, imune a stun (`applied: false`), surdo 18 rodadas
      const uOut = res.targetOutcomes.find((o) => o.targetId === undead.id)!;
      expect(uOut.finalDamage).toBe(50);
      expect(uOut.conditionsApplied.find((c) => c.condition === "stunned")).toMatchObject({
        applied: false,
        immuneReasonPt: "morto-vivo",
      });
      expect(uOut.conditionsApplied.find((c) => c.condition === "deafened")).toMatchObject({
        durationRounds: 18,
        applied: true,
      });
    }
  });
});

// ============================================================================
// 4. EXPLOSÕES / DISPERSÕES: SUNBURST, DELAYED BLAST FIREBALL, FREEZING SPHERE, METEOR SWARM
// ============================================================================

describe("P6-DANO — sunburst, delayed-blast-fireball, freezing-sphere e meteor-swarm", () => {
  test("sunburst atinge aliados e self, aplica cegueira permanente não dissipável, dobra dano em sensível ao sol, aplica 25d6 em limo, destrói vampiro em falha de Reflexos e dissipa Escuridão < 9º", () => {
    expect(computeSunburstUndeadDiceCount(30)).toBe(25);

    const druid = makeDivineCaster(25, [
      { entryId: "prep:drd:8:sunburst", spellId: "sunburst", circle: 8, listId: "druid" },
    ], { position: { x: 12, y: 10 } });
    const allyRogue = makeUnit("ally-rogue", "Ladino Aliado", "party", { x: 14, y: 10 }, {
      evasion: true,
      activeEffects: [
        {
          id: "eff-darkness-2",
          effectSpecId: "spell:darkness",
          sourceActorId: "other",
          appliedRound: 1,
          durationKind: "minutes",
          durationRounds: 100,
          remainingRounds: 100,
          conditions: [],
          label: "Escuridão",
          spellLevel: 2,
          dispellable: true,
        },
      ],
    });
    const drowish = makeUnit("sun-harm", "Criatura Noturna", "monsters", { x: 15, y: 10 });
    const ooze = makeUnit("ooze-1", "Cubo Gelatinoso", "monsters", { x: 16, y: 10 }, {
      creatureType: "Ooze",
    });
    const vamp = makeUnit("vamp-1", "Vampiro", "monsters", { x: 17, y: 10 }, {
      undead: true,
      creatureType: "Undead",
    });

    const state = makeState([druid, allyRogue, drowish, ooze, vamp]);
    const res = resolveSunburstPlan({
      state,
      actor: druid,
      originPosition: { x: 15, y: 10 },
      origin: { castMode: "prepared", preparedEntryId: "prep:drd:8:sunburst" },
      targetTraitsById: {
        "sun-harm": { sunlightHarmfulOrUnnatural: true },
        "vamp-1": { destroyedByBrightLight: true },
      },
      execution: makeExec("act-sunburst-1"),
      perception: makePerception(druid.id, [allyRogue.id, drowish.id, ooze.id, vamp.id]),
      rolls: {
        saves: [
          { rollSourceId: "sv-self", rollKey: "save:sunburst:syn-divine", targetId: druid.id, saveType: "ref", naturalRoll: 20 },
          { rollSourceId: "sv-rog", rollKey: "save:sunburst:ally-rogue", targetId: allyRogue.id, saveType: "ref", naturalRoll: 20 },
          { rollSourceId: "sv-sun", rollKey: "save:sunburst:sun-harm", targetId: drowish.id, saveType: "ref", naturalRoll: 1 },
          { rollSourceId: "sv-ooze", rollKey: "save:sunburst:ooze-1", targetId: ooze.id, saveType: "ref", naturalRoll: 1 },
          { rollSourceId: "sv-vamp", rollKey: "save:sunburst:vamp-1", targetId: vamp.id, saveType: "ref", naturalRoll: 1 },
        ],
        damageRolls: [
          { rollSourceId: "dmg-std", rollKey: "damage:sunburst:standard", dieSides: 6, rolls: [4, 4, 4, 4, 4, 4] }, // 24
          { rollSourceId: "dmg-und", rollKey: "damage:sunburst:undead-or-ooze", dieSides: 6, rolls: Array(25).fill(4) }, // 100
        ],
      },
    });
    expect(res.ok && res.status === "resolved").toBe(true);
    if (res.ok && res.status === "resolved") {
      // Próprio conjurador dentro de 80 pés é atingido (passou Reflexos -> metade = 12, não cego)
      const selfOut = res.targetOutcomes.find((o) => o.isSelf)!;
      expect(selfOut.finalDamage).toBe(12);
      expect(selfOut.conditionsApplied).toHaveLength(0);

      // Aliado com Evasão que passou Reflexos -> 0 de dano (`evaded`) e não cego
      const rogOut = res.targetOutcomes.find((o) => o.targetId === allyRogue.id)!;
      expect(rogOut.status).toBe("evaded");
      expect(rogOut.finalDamage).toBe(0);

      // Criatura prejudicada pela luz solar: 24 × 2 = 48 + cegueira permanente não dissipável
      const sunOut = res.targetOutcomes.find((o) => o.targetId === drowish.id)!;
      expect(sunOut.finalDamage).toBe(48);
      expect(sunOut.conditionsApplied[0]).toMatchObject({
        condition: "blinded",
        durationKind: "permanent",
        durationRounds: null,
        dispellable: false,
      });

      // Limo tratado como morto-vivo pela luz UV: 25d6 = 100
      const oozeOut = res.targetOutcomes.find((o) => o.targetId === ooze.id)!;
      expect(oozeOut.finalDamage).toBe(100);

      // Vampiro vulnerável à luz intensa falhou Reflexos -> DESTRUÍDO
      const vampOut = res.targetOutcomes.find((o) => o.targetId === vamp.id)!;
      expect(vampOut.status).toBe("destroyed");
      expect(vampOut.destroyedByBrightLight).toBe(true);

      // Dissipou Escuridão (2º < 9º)
      expect(res.dispelledDarknessEffects?.some((d) => d.sourceId === "eff-darkness-2")).toBe(true);
    }
  });

  test("delayed-blast-fireball executa em delayRounds=0 (teto 20d6, queima Névoa Obscurecente, atinge aliado/self) e bloqueia delayRounds=1..5 fail-closed", () => {
    expect(computeDelayedBlastFireballDiceCount(25)).toBe(20);
    const wiz = makeArcaneCaster(22, [
      { entryId: "prep:wiz:7:dbf", spellId: "delayed-blast-fireball", circle: 7 },
    ]);
    const ally = makeUnit("ally-dbf", "Aliado", "party", { x: 14, y: 10 });
    const foe = makeUnit("foe-dbf", "Inimigo", "monsters", { x: 15, y: 10 }, {
      improvedEvasion: true,
    });
    const state = makeState([wiz, ally, foe], {
      zones: [
        {
          id: "zone-mist",
          kind: "obscuring-mist",
          cells: ["15,10", "16,10"],
          expiresRound: 10,
          sourceActorId: "foe-dbf",
          label: "Névoa Obscurecente",
        },
      ],
    });

    // delayRounds = 3 -> bloqueado sem gastar espaço
    const delayed = resolveDelayedBlastFireballPlan({
      state,
      actor: wiz,
      originPosition: { x: 15, y: 10 },
      delayRounds: 3,
      origin: { castMode: "prepared", preparedEntryId: "prep:wiz:7:dbf" },
      execution: makeExec("act-dbf-delay"),
      perception: makePerception(wiz.id, [ally.id, foe.id]),
    });
    expect(delayed.ok).toBe(false);
    if (!delayed.ok) {
      expect(delayed.code).toBe("DELAYED_BEAD_RUNTIME_PENDING");
      expect(delayed.shouldSpendSlot).toBe(false);
    }

    // delayRounds = 0 -> executa 20d6 fogo, Evasão Aprimorada em falha toma metade
    const immediate = resolveDelayedBlastFireballPlan({
      state,
      actor: wiz,
      originPosition: { x: 15, y: 10 },
      delayRounds: 0,
      origin: { castMode: "prepared", preparedEntryId: "prep:wiz:7:dbf" },
      execution: makeExec("act-dbf-0"),
      perception: makePerception(wiz.id, [ally.id, foe.id]),
      rolls: {
        saves: [
          { rollSourceId: "sv-a", rollKey: "save:delayed-blast-fireball:ally-dbf", targetId: ally.id, saveType: "ref", naturalRoll: 1 },
          { rollSourceId: "sv-f", rollKey: "save:delayed-blast-fireball:foe-dbf", targetId: foe.id, saveType: "ref", naturalRoll: 1 },
        ],
        damageRolls: [
          { rollSourceId: "d-dbf", dieSides: 6, rolls: Array(20).fill(4) }, // 80
        ],
      },
    });
    expect(immediate.ok && immediate.status === "resolved").toBe(true);
    if (immediate.ok && immediate.status === "resolved") {
      expect(immediate.targetOutcomes.find((o) => o.targetId === ally.id)?.finalDamage).toBe(80);
      // Improved Evasion em falha: metade = 40
      expect(immediate.targetOutcomes.find((o) => o.targetId === foe.id)?.finalDamage).toBe(40);
      expect(immediate.burnedObscuringMistCells).toContain("15,10");
    }
  });

  test("freezing-sphere (immediate-burst) escala 15d6 padrão e 15d8 contra Elemental da Água, e bloqueia modos freeze-water/hold-charge", () => {
    expect(computeFreezingSphereDiceCount(18)).toBe(15);
    const wiz = makeArcaneCaster(16, [
      { entryId: "prep:wiz:6:fs", spellId: "freezing-sphere", circle: 6 },
    ]);
    const waterElem = makeUnit("we-1", "Elemental da Água", "monsters", { x: 15, y: 10 }, {
      creatureType: "Elemental (Water)",
    });
    const goblin = makeUnit("g-1", "Goblin", "monsters", { x: 16, y: 10 });
    const state = makeState([wiz, waterElem, goblin]);

    const blocked = resolveFreezingSpherePlan({
      state,
      actor: wiz,
      originPosition: { x: 15, y: 10 },
      freezingSphereMode: "hold-charge",
      origin: { castMode: "prepared", preparedEntryId: "prep:wiz:6:fs" },
      execution: makeExec("act-fs-hold"),
      perception: makePerception(wiz.id, [waterElem.id, goblin.id]),
    });
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) expect(blocked.code).toBe("FREEZING_SPHERE_MODE_UNSUPPORTED");

    const res = resolveFreezingSpherePlan({
      state,
      actor: wiz,
      originPosition: { x: 15, y: 10 },
      freezingSphereMode: "immediate-burst",
      origin: { castMode: "prepared", preparedEntryId: "prep:wiz:6:fs" },
      execution: makeExec("act-fs-1"),
      perception: makePerception(wiz.id, [waterElem.id, goblin.id]),
      rolls: {
        saves: [
          { rollSourceId: "sv-we", rollKey: "save:freezing-sphere:we-1", targetId: waterElem.id, saveType: "ref", naturalRoll: 1 },
          { rollSourceId: "sv-g", rollKey: "save:freezing-sphere:g-1", targetId: goblin.id, saveType: "ref", naturalRoll: 20 },
        ],
        damageRolls: [
          { rollSourceId: "d-std", rollKey: "damage:freezing-sphere:standard", dieSides: 6, rolls: Array(15).fill(4) }, // 60
          { rollSourceId: "d-we", rollKey: "damage:freezing-sphere:water-elemental", dieSides: 8, rolls: Array(15).fill(5) }, // 75
        ],
      },
    });
    expect(res.ok && res.status === "resolved").toBe(true);
    if (res.ok && res.status === "resolved") {
      expect(res.targetOutcomes.find((o) => o.targetId === waterElem.id)?.finalDamage).toBe(75);
      expect(res.targetOutcomes.find((o) => o.targetId === goblin.id)?.finalDamage).toBe(30);
    }
  });

  test("meteor-swarm: 1 RM único, acerto direto 2d6 contusão + crítico 20/×2 remove Reflexos daquela esfera, erro dá Reflexos, resistência a fogo aplica-se POR ESFERA e Proteção contra Energia drena CUMULATIVAMENTE", () => {
    const wiz = makeArcaneCaster(18, [
      { entryId: "prep:wiz:9:ms", spellId: "meteor-swarm", circle: 9 },
    ]);
    // Chefe com Resistência a Fogo 10 + Proteção contra Energia (fogo) reserva 30 + RM 25
    const boss = makeUnit("boss", "Dragão Sintético", "monsters", { x: 20, y: 10 }, {
      spellResistance: 25,
      damageResistances: { fire: 10 },
      activeEffects: [
        {
          id: "eff-pfe-fire",
          effectSpecId: "spell:protection-from-energy",
          sourceActorId: "boss",
          appliedRound: 1,
          durationKind: "minutes",
          durationRounds: 100,
          remainingRounds: 100,
          conditions: [],
          label: "Proteção contra Energia (Fogo)",
          dispellable: true,
          energyAbsorption: { type: "fire", remaining: 30, max: 30 },
        },
      ],
    });
    const state = makeState([wiz, boss]);

    const res = resolveMeteorSwarmPlan({
      state,
      actor: wiz,
      origin: { castMode: "prepared", preparedEntryId: "prep:wiz:9:ms" },
      execution: makeExec("act-ms-1"),
      perception: makePerception(wiz.id, [boss.id]),
      spheres: [
        { sphereIndex: 0, directTargetId: boss.id }, // acerta crítico 20/×2 -> 2d6+2d6 contusão + 6d6 fogo SEM Reflexos!
        { sphereIndex: 1, directTargetId: boss.id }, // ERRA toque (1 nat) -> explode no canto, chefe faz Reflexos!
        { sphereIndex: 2, destination: { x: 20, y: 10 } }, // ponto sobreposto -> Reflexos!
        { sphereIndex: 3, destination: { x: 40, y: 40 } }, // longe do chefe
      ],
      rolls: {
        // Exatamente 1 RM para toda a Chuva de Meteoros (10 + 18 = 28 >= 25)
        srChecks: [{ rollSourceId: "sr-boss", rollKey: "sr:meteor-swarm:boss", targetId: boss.id, naturalRoll: 10 }],
        touchAttacks: [
          { rollSourceId: "t-s0", rollKey: "touch:meteor-swarm:s0:boss", targetId: boss.id, naturalRoll: 20 },
          { rollSourceId: "t-s1", rollKey: "touch:meteor-swarm:s1:boss", targetId: boss.id, naturalRoll: 1 },
        ],
        critConfirms: [
          { rollSourceId: "c-s0", rollKey: "crit:meteor-swarm:s0:boss", targetId: boss.id, naturalRoll: 15 },
        ],
        saves: [
          // Sem save para s0 (acerto direto!), save para s1 (passa -> metade) e s2 (falha -> cheio)
          { rollSourceId: "sv-s1", rollKey: "save:meteor-swarm:s1:boss", targetId: boss.id, saveType: "ref", naturalRoll: 20 },
          { rollSourceId: "sv-s2", rollKey: "save:meteor-swarm:s2:boss", targetId: boss.id, saveType: "ref", naturalRoll: 1 },
        ],
        damageRolls: [
          { rollSourceId: "b-s0", rollKey: "damage:meteor-swarm:s0:bludgeoning", dieSides: 6, rolls: [5, 5] }, // 10
          { rollSourceId: "bc-s0", rollKey: "damage:meteor-swarm:s0:bludgeoning-crit", dieSides: 6, rolls: [4, 4] }, // +8 = 18 contusão
          { rollSourceId: "f-s0", rollKey: "damage:meteor-swarm:s0:fire", dieSides: 6, rolls: [4, 4, 4, 4, 4, 4] }, // 24 fogo (sem TR): Proteção 30 absorve 24 (restam 6) -> 0 fogo
          { rollSourceId: "f-s1", rollKey: "damage:meteor-swarm:s1:fire", dieSides: 6, rolls: [6, 6, 6, 6, 6, 6] }, // 36 -> Ref metade 18 -> Proteção absorve últimos 6 (resta 0) -> 12 -> Resistência 10 reduz 10 -> 2 fogo!
          { rollSourceId: "f-s2", rollKey: "damage:meteor-swarm:s2:fire", dieSides: 6, rolls: [5, 5, 5, 5, 5, 5] }, // 30 -> Ref falha 30 -> Proteção 0 -> Resistência 10 aplicada de novo! -> 20 fogo!
        ],
      },
    });
    expect(res.ok && res.status === "resolved").toBe(true);
    if (res.ok && res.status === "resolved") {
      const out = res.targetOutcomes[0]!;
      expect(out.sphereBreakdowns).toHaveLength(3); // esferas 0, 1 e 2 atingiram o chefe
      const [s0, s1, s2] = out.sphereBreakdowns!;
      expect(s0!.directHit).toBe(true);
      expect(s0!.bludgeoningFinal).toBe(18);
      expect(s0!.fireSave?.status).toBe("skipped");
      expect(s0!.fireFinal).toBe(0);
      expect(s0!.fireMitigation?.absorbedByProtection).toBe(24);

      expect(s1!.directHit).toBe(false);
      expect(s1!.fireSave?.status).toBe("passed");
      expect(s1!.fireMitigation?.absorbedByProtection).toBe(6);
      expect(s1!.fireMitigation?.reducedByResistance).toBe(10);
      expect(s1!.fireFinal).toBe(2);

      expect(s2!.fireSave?.status).toBe("failed");
      expect(s2!.fireMitigation?.absorbedByProtection).toBe(0);
      expect(s2!.fireMitigation?.reducedByResistance).toBe(10);
      expect(s2!.fireFinal).toBe(20);

      // Total = 18 contusão + 0 + 2 + 20 fogo = 40
      expect(out.finalDamage).toBe(40);
    }

    // RM única bloqueando o alvo impede TODAS as 4 esferas sem pedir ataques de toque ou Reflexos
    const resSrBlocked = resolveMeteorSwarmPlan({
      state,
      actor: wiz,
      origin: { castMode: "prepared", preparedEntryId: "prep:wiz:9:ms" },
      execution: makeExec("act-ms-sr-fail"),
      perception: makePerception(wiz.id, [boss.id]),
      spheres: [
        { sphereIndex: 0, directTargetId: boss.id },
        { sphereIndex: 1, directTargetId: boss.id },
        { sphereIndex: 2, destination: { x: 20, y: 10 } },
        { sphereIndex: 3, destination: { x: 20, y: 10 } },
      ],
      rolls: {
        srChecks: [{ rollSourceId: "sr-boss-fail", rollKey: "sr:meteor-swarm:boss", targetId: boss.id, naturalRoll: 2 }], // 2 + 18 = 20 < 25
      },
    });
    expect(resSrBlocked.ok && resSrBlocked.status === "resolved").toBe(true);
    if (resSrBlocked.ok && resSrBlocked.status === "resolved") {
      expect(resSrBlocked.targetOutcomes[0]?.status).toBe("resisted");
      expect(resSrBlocked.targetOutcomes[0]?.finalDamage).toBe(0);
    }
  });
});

// ============================================================================
// 5. NECROMANCIA / TOQUE / MULTI-ALVO: HORRID WILTING, HARM, INFLICT MINOR, BLIGHT
// ============================================================================

describe("P6-DANO — horrid-wilting, harm, inflict-minor-wounds e blight", () => {
  test("horrid-wilting valida dispersão 60 pés, poupa aliado não selecionado, aplica 20d8 em Planta/Elemental da Água, ignora Death Ward e é imune para mortos-vivos/constructos", () => {
    expect(computeHorridWiltingDiceCount(25)).toBe(20);
    const wiz = makeArcaneCaster(20, [
      { entryId: "prep:wiz:8:hw", spellId: "horrid-wilting", circle: 8 },
    ]);
    const livingWithDeathWard = makeUnit("liv-dw", "Clérigo Inimigo", "monsters", { x: 20, y: 10 }, {
      deathAndNegativeEnergyImmune: true, // Death Ward NÃO deve bloquear Horrid Wilting!
    });
    const treant = makeUnit("plant-1", "Ente", "monsters", { x: 24, y: 10 }, {
      creatureType: "Plant",
    });
    const skeleton = makeUnit("und-1", "Esqueleto", "monsters", { x: 22, y: 10 }, {
      undead: true,
      creatureType: "Undead",
    });
    const allyNextToThem = makeUnit("ally-safe", "Aliado Poupado", "party", { x: 21, y: 10 });
    const farTarget = makeUnit("far-1", "Distante", "monsters", { x: 40, y: 10 }); // > 60 pés de (20,10)!

    const state = makeState([wiz, livingWithDeathWard, treant, skeleton, allyNextToThem, farTarget]);

    // Dispersão > 60 pés rejeitada
    const badSpread = resolveHorridWiltingPlan({
      state,
      actor: wiz,
      targetIds: [livingWithDeathWard.id, farTarget.id],
      origin: { castMode: "prepared", preparedEntryId: "prep:wiz:8:hw" },
      execution: makeExec("act-hw-spread"),
      perception: makePerception(wiz.id, [livingWithDeathWard.id, farTarget.id]),
    });
    expect(badSpread.ok).toBe(false);
    if (!badSpread.ok) expect(badSpread.code).toBe("SPREAD_EXCEEDED");

    // Execução válida omitindo o aliado adjacente
    const res = resolveHorridWiltingPlan({
      state,
      actor: wiz,
      targetIds: [livingWithDeathWard.id, treant.id, skeleton.id],
      origin: { castMode: "prepared", preparedEntryId: "prep:wiz:8:hw" },
      execution: makeExec("act-hw-1"),
      perception: makePerception(wiz.id, [livingWithDeathWard.id, treant.id, skeleton.id, allyNextToThem.id]),
      rolls: {
        saves: [
          { rollSourceId: "sv-dw", rollKey: "save:horrid-wilting:liv-dw", targetId: livingWithDeathWard.id, saveType: "fort", naturalRoll: 1 },
          { rollSourceId: "sv-pl", rollKey: "save:horrid-wilting:plant-1", targetId: treant.id, saveType: "fort", naturalRoll: 20 },
        ],
        damageRolls: [
          { rollSourceId: "d-hw6", rollKey: "damage:horrid-wilting:standard", dieSides: 6, rolls: Array(20).fill(3) }, // 60
          { rollSourceId: "d-hw8", rollKey: "damage:horrid-wilting:water-or-plant", dieSides: 8, rolls: Array(20).fill(5) }, // 100 -> metade 50
        ],
      },
    });
    expect(res.ok && res.status === "resolved").toBe(true);
    if (res.ok && res.status === "resolved") {
      // Aliado não selecionado está ausente
      expect(res.targetOutcomes.some((o) => o.targetId === allyNextToThem.id)).toBe(false);
      // Death Ward NÃO bloqueou Horrid Wilting!
      expect(res.targetOutcomes.find((o) => o.targetId === livingWithDeathWard.id)?.finalDamage).toBe(60);
      // Planta tomou d8 (metade por Fort = 50)
      expect(res.targetOutcomes.find((o) => o.targetId === treant.id)?.finalDamage).toBe(50);
      // Morto-vivo imune
      expect(res.targetOutcomes.find((o) => o.targetId === skeleton.id)?.status).toBe("immune");
    }
  });

  test("harm aplica teto 150 com piso mínimo de 1 PV em vivo, cura morto-vivo aliado como Cura Completa e respeita Death Ward/Constructo; inflict-minor-wounds aplica 1 dano / Vontade anula / cura morto-vivo", () => {
    expect(computeHarmAmount(18)).toBe(150);
    const cleric = makeDivineCaster(16, [
      { entryId: "prep:clr:6:harm", spellId: "harm", circle: 6, listId: "cleric" },
      { entryId: "prep:clr:0:imw", spellId: "inflict-minor-wounds", circle: 0, listId: "cleric" },
    ]);
    const livingLowHp = makeUnit("liv-low", "Guerreiro Ferido", "monsters", { x: 11, y: 10 }, { hp: 40, maxHp: 120 });
    const undeadAlly = makeUnit("und-ally", "Zumbi Aliado", "party", { x: 11, y: 10 }, {
      undead: true,
      creatureType: "Undead",
      hp: 30,
      maxHp: 120,
      spellResistance: 30,
    });
    const livingDeathWard = makeUnit("liv-dw", "Paladino Protegido", "monsters", { x: 11, y: 10 }, {
      deathAndNegativeEnergyImmune: true,
    });

    // 1. Harm em vivo com 40 PV (falha Vontade): 150 limitado a 39 de dano (piso 1 PV!)
    const rHarmFloor = resolveHarmPlan({
      state: makeState([cleric, livingLowHp]),
      actor: cleric,
      targetId: livingLowHp.id,
      origin: { castMode: "prepared", preparedEntryId: "prep:clr:6:harm" },
      execution: makeExec("act-harm-floor"),
      perception: makePerception(cleric.id, [livingLowHp.id]),
      rolls: {
        touchAttacks: [{ rollSourceId: "t-h1", targetId: livingLowHp.id, naturalRoll: 15 }],
        saves: [{ rollSourceId: "sv-h1", targetId: livingLowHp.id, saveType: "will", naturalRoll: 1 }],
      },
    });
    expect(rHarmFloor.ok && rHarmFloor.status === "resolved").toBe(true);
    if (rHarmFloor.ok && rHarmFloor.status === "resolved") {
      expect(rHarmFloor.targetOutcomes[0]?.finalDamage).toBe(39);
      expect(rHarmFloor.targetOutcomes[0]?.clampedToMinOneHp).toBe(true);
      expect(rHarmFloor.targetOutcomes[0]?.hpFloorApplied).toBe(1);
    }

    // 1B. Harm em alvo já com 1 PV aplica 0 de dano (nunca cai abaixo de 1 PV)
    const living1Hp = makeUnit("liv-1hp", "Quase Caído", "monsters", { x: 11, y: 10 }, { hp: 1, maxHp: 120 });
    const rHarmAtOne = dispatchP6DamageSpell({
      spellId: "harm",
      state: makeState([cleric, living1Hp]),
      actor: cleric,
      targetId: living1Hp.id,
      origin: { castMode: "prepared", preparedEntryId: "prep:clr:6:harm" },
      execution: makeExec("act-harm-at-1"),
      perception: makePerception(cleric.id, [living1Hp.id]),
      rolls: {
        touchAttacks: [{ rollSourceId: "t-h1b", targetId: living1Hp.id, naturalRoll: 15 }],
        saves: [{ rollSourceId: "sv-h1b", targetId: living1Hp.id, saveType: "will", naturalRoll: 1 }],
      },
    });
    expect(rHarmAtOne.ok && rHarmAtOne.status === "resolved").toBe(true);
    if (rHarmAtOne.ok && rHarmAtOne.status === "resolved") {
      expect(rHarmAtOne.targetOutcomes[0]?.finalDamage).toBe(0);
      expect(rHarmAtOne.targetOutcomes[0]?.clampedToMinOneHp).toBe(true);
    }

    // 2. Harm em morto-vivo aliado voluntário: cura +90 (30 -> 120 maxHp), limpa condições & dano de atributo, sem toque/TR/RM!
    const rHarmUndead = resolveHarmPlan({
      state: makeState([cleric, undeadAlly]),
      actor: cleric,
      targetId: undeadAlly.id,
      origin: { castMode: "prepared", preparedEntryId: "prep:clr:6:harm" },
      execution: makeExec("act-harm-undead"),
      perception: makePerception(cleric.id, [undeadAlly.id]),
    });
    expect(rHarmUndead.ok && rHarmUndead.status === "resolved").toBe(true);
    if (rHarmUndead.ok && rHarmUndead.status === "resolved") {
      expect(rHarmUndead.targetOutcomes[0]?.status).toBe("healed");
      expect(rHarmUndead.targetOutcomes[0]?.healedAmount).toBe(90);
      expect(rHarmUndead.targetOutcomes[0]?.clearsAbilityDamage).toBe(true);
      expect(rHarmUndead.targetOutcomes[0]?.clearsConditions?.includes("blinded")).toBe(true);
    }

    // 3. Death Ward bloqueia Harm
    const rHarmDw = resolveHarmPlan({
      state: makeState([cleric, livingDeathWard]),
      actor: cleric,
      targetId: livingDeathWard.id,
      origin: { castMode: "prepared", preparedEntryId: "prep:clr:6:harm" },
      execution: makeExec("act-harm-dw"),
      perception: makePerception(cleric.id, [livingDeathWard.id]),
    });
    expect(rHarmDw.ok && rHarmDw.status === "resolved").toBe(true);
    if (rHarmDw.ok && rHarmDw.status === "resolved") {
      expect(rHarmDw.targetOutcomes[0]?.status).toBe("immune");
    }

    // 4. Inflict Minor Wounds: Vontade anula em vivo; cura +1 em morto-vivo aliado
    const rImwNeg = resolveInflictMinorWoundsPlan({
      state: makeState([cleric, livingLowHp]),
      actor: cleric,
      targetId: livingLowHp.id,
      origin: { castMode: "prepared", preparedEntryId: "prep:clr:0:imw" },
      execution: makeExec("act-imw-neg"),
      perception: makePerception(cleric.id, [livingLowHp.id]),
      rolls: {
        touchAttacks: [{ rollSourceId: "t-imw", targetId: livingLowHp.id, naturalRoll: 15 }],
        saves: [{ rollSourceId: "sv-imw", targetId: livingLowHp.id, saveType: "will", naturalRoll: 20 }],
      },
    });
    expect(rImwNeg.ok && rImwNeg.status === "resolved").toBe(true);
    if (rImwNeg.ok && rImwNeg.status === "resolved") {
      expect(rImwNeg.targetOutcomes[0]?.finalDamage).toBe(0);
    }

    const rImwHeal = resolveInflictMinorWoundsPlan({
      state: makeState([cleric, undeadAlly]),
      actor: cleric,
      targetId: undeadAlly.id,
      origin: { castMode: "prepared", preparedEntryId: "prep:clr:0:imw" },
      execution: makeExec("act-imw-heal"),
      perception: makePerception(cleric.id, [undeadAlly.id]),
    });
    expect(rImwHeal.ok && rImwHeal.status === "resolved").toBe(true);
    if (rImwHeal.ok && rImwHeal.status === "resolved") {
      expect(rImwHeal.targetOutcomes[0]?.status).toBe("healed");
      expect(rImwHeal.targetOutcomes[0]?.healedAmount).toBe(1);
    }
  });

  test("blight rejeita criatura não-planta sem gastar espaço e aplica até 15d6 (Fort metade, sem crítico) em Planta tocada", () => {
    expect(computeBlightDiceCount(20)).toBe(15);
    const druid = makeDivineCaster(16, [
      { entryId: "prep:drd:4:blight", spellId: "blight", circle: 4, listId: "druid" },
    ]);
    const human = makeUnit("hum-1", "Bandido", "monsters", { x: 11, y: 10 });
    const shambler = makeUnit("pl-1", "Monte Deslizante", "monsters", { x: 11, y: 10 }, {
      creatureType: "Plant",
    });

    const bad = resolveBlightPlan({
      state: makeState([druid, human]),
      actor: druid,
      targetId: human.id,
      origin: { castMode: "prepared", preparedEntryId: "prep:drd:4:blight" },
      execution: makeExec("act-blight-bad"),
      perception: makePerception(druid.id, [human.id]),
    });
    expect(bad.ok).toBe(false);
    if (!bad.ok) {
      expect(bad.code).toBe("TARGET_INVALID_TYPE");
      expect(bad.shouldSpendSlot).toBe(false);
    }

    const ok = resolveBlightPlan({
      state: makeState([druid, shambler]),
      actor: druid,
      targetId: shambler.id,
      origin: { castMode: "prepared", preparedEntryId: "prep:drd:4:blight" },
      execution: makeExec("act-blight-ok"),
      perception: makePerception(druid.id, [shambler.id]),
      rolls: {
        touchAttacks: [{ rollSourceId: "t-bl", targetId: shambler.id, naturalRoll: 20 }],
        saves: [{ rollSourceId: "sv-bl", targetId: shambler.id, saveType: "fort", naturalRoll: 1 }],
        damageRolls: [{ rollSourceId: "d-bl", dieSides: 6, rolls: Array(15).fill(4) }], // 60
      },
    });
    expect(ok.ok && ok.status === "resolved").toBe(true);
    if (ok.ok && ok.status === "resolved") {
      expect(ok.targetOutcomes[0]?.finalDamage).toBe(60);
      expect(ok.targetOutcomes[0]?.touchAttack?.critConfirmed).toBe(false);
    }
  });
});

// ============================================================================
// 6. BLOQUEADAS/ESPECIAIS, SEGURANÇA, CAS/PLANO CONGELADO E PROJEÇÃO FOG OF WAR
// ============================================================================

describe("P6-DANO — bloqueadas explícitas, segurança CAS/replay e projeção sem vazamento", () => {
  test("as 5 candidatas especiais (flame-blade, produce-flame, fire-storm, sunbeam, prismatic-spray) falham fechado via dispatchP6DamageSpell sem gastar espaço", () => {
    for (const id of P6_BLOCKED_SPECIAL_SPELL_IDS) {
      const viaDispatch = dispatchP6DamageSpell({ spellId: id });
      const viaDirect = resolveBlockedP6DamageSpell(id);
      const diag = getP6BlockedSpecialReason(id);

      expect(viaDispatch.ok).toBe(false);
      expect(viaDirect.ok).toBe(false);
      expect(diag?.spellId).toBe(id);
      if (!viaDispatch.ok) {
        expect(viaDispatch.status).toBe("blocked");
        expect(viaDispatch.code).toBe("SPELL_BLOCKED_MISSING_PRIMITIVES");
        expect(viaDispatch.shouldSpendSlot).toBe(false);
        expect(viaDispatch.shouldSpendAction).toBe(false);
        expect(viaDispatch.missingPrimitives?.length).toBeGreaterThan(0);
      }
    }
  });

  test("alvo oculto falha fechado na seleção direta sem vazamento; alvo oculto em área é redigido para jogador (incluindo pending-host)", () => {
    const wiz = makeArcaneCaster(16, [
      { entryId: "prep:wiz:8:polar", spellId: "polar-ray", circle: 8 },
      { entryId: "prep:wiz:7:dbf", spellId: "delayed-blast-fireball", circle: 7 },
    ]);
    const hiddenRogue = makeUnit("hidden-1", "Assassino Invisível", "monsters", { x: 15, y: 10 });
    const state = makeState([wiz, hiddenRogue]);
    const perception = makePerception(wiz.id, []); // jogador NÃO percebe `hidden-1`

    // Seleção direta -> erro genérico sem revelar nome/existência
    const directFail = resolvePolarRayPlan({
      state,
      actor: wiz,
      targetId: hiddenRogue.id,
      origin: { castMode: "prepared", preparedEntryId: "prep:wiz:8:polar" },
      execution: makeExec("act-hide-1"),
      perception,
    });
    expect(directFail.ok).toBe(false);
    if (!directFail.ok) {
      expect(directFail.code).toBe("TARGET_NOT_PERCEIVED");
      expect(directFail.error).toBe(P6_GENERIC_UNPERCEIVED_TARGET_ERROR);
      expect(directFail.error).not.toContain("Assassino");
      expect(directFail.error).not.toContain("hidden-1");
    }

    // Em área (DBF delay=0): host detecta alvo oculto, mas projeção para jogador marca `pending-host` com 0 rolls visíveis
    const areaNeeds = resolveDelayedBlastFireballPlan({
      state,
      actor: wiz,
      originPosition: { x: 15, y: 10 },
      delayRounds: 0,
      origin: { castMode: "prepared", preparedEntryId: "prep:wiz:7:dbf" },
      execution: makeExec("act-hide-area"),
      perception,
      rolls: {
        damageRolls: [{ rollSourceId: "d-hide", dieSides: 6, rolls: Array(16).fill(3) }],
      },
    });
    expect(areaNeeds.ok && areaNeeds.status === "needs-rolls").toBe(true);
    const playerPolicy = {
      viewerRole: "player" as const,
      viewerActorId: wiz.id,
      viewerPerceivedCombatantIds: [] as string[],
      hideDcFromPlayers: true,
    };
    expect(hasOnlyHiddenPendingP6Rolls(areaNeeds, playerPolicy)).toBe(true);
    const playerPendingDto = projectP6ResolutionForViewer(areaNeeds, playerPolicy);
    expect(playerPendingDto.ok && playerPendingDto.status === "pending-host").toBe(true);
    if (playerPendingDto.ok && playerPendingDto.status === "pending-host") {
      expect(playerPendingDto.requiredRolls).toHaveLength(0);
    }

    // Após o host resolver o save privadamente: jogador vê 0 outcomes/0 eventos do oculto; GM vê 1!
    const areaResolved = resolveDelayedBlastFireballPlan({
      state,
      actor: wiz,
      originPosition: { x: 15, y: 10 },
      delayRounds: 0,
      origin: { castMode: "prepared", preparedEntryId: "prep:wiz:7:dbf" },
      execution: makeExec("act-hide-area"),
      perception,
      rolls: {
        damageRolls: [{ rollSourceId: "d-hide", dieSides: 6, rolls: Array(16).fill(3) }],
        saves: [{ rollSourceId: "sv-hide", targetId: hiddenRogue.id, saveType: "ref", naturalRoll: 5 }],
      },
    });
    const playerResolvedDto = projectP6ResolutionForViewer(areaResolved, playerPolicy);
    const gmResolvedDto = projectP6ResolutionForViewer(areaResolved, { viewerRole: "gm" });
    expect(playerResolvedDto.ok && playerResolvedDto.status === "resolved").toBe(true);
    if (playerResolvedDto.ok && playerResolvedDto.status === "resolved") {
      expect(playerResolvedDto.targetOutcomes).toHaveLength(0);
      expect(playerResolvedDto.events).toHaveLength(0);
      expect(playerResolvedDto.gmHiddenOutcomeCount).toBeUndefined();
    }
    expect(gmResolvedDto.ok && gmResolvedDto.status === "resolved").toBe(true);
    if (gmResolvedDto.ok && gmResolvedDto.status === "resolved") {
      expect(gmResolvedDto.targetOutcomes).toHaveLength(1);
      expect(gmResolvedDto.gmHiddenOutcomeCount).toBe(1);
    }
  });

  test("bloqueia ação duplicada, deriva de revisão/plano congelado e reuso de rollSourceId", () => {
    const wiz = makeArcaneCaster(16, [
      { entryId: "prep:wiz:8:polar", spellId: "polar-ray", circle: 8 },
    ]);
    const foe = makeUnit("foe-cas", "Alvo CAS", "monsters", { x: 14, y: 10 });
    const state = makeState([wiz, foe]);
    const perception = makePerception(wiz.id, [foe.id]);

    // Ação duplicada
    const dup = resolvePolarRayPlan({
      state,
      actor: wiz,
      targetId: foe.id,
      origin: { castMode: "prepared", preparedEntryId: "prep:wiz:8:polar" },
      execution: makeExec("act-dup", { appliedActionIds: ["act-dup"] }),
      perception,
    });
    expect(!dup.ok && dup.code === "DUPLICATE_ACTION").toBe(true);

    // Plano congelado com revisão divergente
    const step1 = resolvePolarRayPlan({
      state,
      actor: wiz,
      targetId: foe.id,
      origin: { castMode: "prepared", preparedEntryId: "prep:wiz:8:polar" },
      execution: makeExec("act-cas", { stateRevision: "rev-1" }),
      perception,
    });
    if (!step1.ok || step1.status !== "needs-rolls") throw new Error("expected needs-rolls");

    const revMismatch = resolvePolarRayPlan({
      state,
      actor: wiz,
      targetId: foe.id,
      origin: { castMode: "prepared", preparedEntryId: "prep:wiz:8:polar" },
      execution: makeExec("act-cas", { stateRevision: "rev-2", frozenPlan: step1.frozenPlan }),
      perception,
      rolls: {
        touchAttacks: [{ rollSourceId: "t-cas", targetId: foe.id, naturalRoll: 15 }],
        damageRolls: [{ rollSourceId: "d-cas", dieSides: 6, rolls: Array(16).fill(3) }],
      },
    });
    expect(!revMismatch.ok && revMismatch.code === "PLAN_REVISION_MISMATCH").toBe(true);

    // rollSourceId duplicado na mesma ação
    const dupSource = resolvePolarRayPlan({
      state,
      actor: wiz,
      targetId: foe.id,
      origin: { castMode: "prepared", preparedEntryId: "prep:wiz:8:polar" },
      execution: makeExec("act-cas-2"),
      perception,
      rolls: {
        touchAttacks: [{ rollSourceId: "same-src", targetId: foe.id, naturalRoll: 15 }],
        damageRolls: [{ rollSourceId: "same-src", dieSides: 6, rolls: Array(16).fill(3) }],
      },
    });
    expect(!dupSource.ok && dupSource.code === "DUPLICATE_ROLL_SOURCE").toBe(true);

    // rollSourceId já consumido em ação anterior
    const consumedSource = resolvePolarRayPlan({
      state,
      actor: wiz,
      targetId: foe.id,
      origin: { castMode: "prepared", preparedEntryId: "prep:wiz:8:polar" },
      execution: makeExec("act-cas-3", { consumedRollSourceIds: ["old-src"] }),
      perception,
      rolls: {
        touchAttacks: [{ rollSourceId: "old-src", targetId: foe.id, naturalRoll: 15 }],
        damageRolls: [{ rollSourceId: "fresh-src", dieSides: 6, rolls: Array(16).fill(3) }],
      },
    });
    expect(!consumedSource.ok && consumedSource.code === "ROLL_SOURCE_ALREADY_CONSUMED").toBe(true);
  });
});
