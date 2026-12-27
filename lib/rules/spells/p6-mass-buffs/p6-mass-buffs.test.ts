import fs from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { effectiveAbilityBreakdown } from "../../ability-breakdown";
import { effectiveSaveBreakdownDetailed } from "../../checks";
import { makeCombatant } from "../../combat/factory";
import { hasCondition } from "../../conditions";
import { combatantAcBreakdown, effectiveAttackProfileBreakdown } from "../../stat-breakdowns";
import { absorbTemporaryHp, grantTemporaryHp } from "../../temporary-hp";
import type {
  ArenaMap,
  CombatCasterProgressionSnapshot,
  CombatPreparedSpellEntry,
  CombatState,
  Combatant,
} from "../../types";
import { SPELLS } from "../catalog";
import { SPELL_EFFECTS } from "../effects";
import {
  ALL_RUNTIME_SPELL_IDS,
  P1A_SPELL_IDS,
  P1B_SPELL_IDS,
  P2_SPELL_IDS,
  P6_BUFFS_RUNTIME_SPELL_IDS,
  R2_INFLICT_MASS_IDS,
  getHonestCatalogSupportForSpell,
  getSpellExecutionRoute,
} from "../runtime-contract";
import {
  P6_CATALOG_SPELL_DEFS,
  P6_EXCLUDED_ALREADY_FUNCTIONAL_IDS,
  P6_GENERIC_UNPERCEIVED_TARGET_ERROR,
  P6_MASS_ABILITY_BUFF_IDS,
  P6_MASS_BUFFS_INTEGRATION_STATUS,
  P6_MASS_BUFF_SPECS,
  P6_MASS_BUFF_SPELL_IDS,
  P6_SERIAL_INTEGRATION_MANIFEST,
  P6_SRD_PINNED_COMMIT,
  advanceP6CombatantGameTime,
  applyP6ResolutionToCombatState,
  canonicalizeP6MassBuffSpellId,
  createP6MassBuffsAdapter,
  dismissP6RageEffect,
  endP6RageConcentration,
  evaluateP6EffectiveSheetSupplement,
  hasP6FearImmunity,
  isActionAllowedDuringP6Rage,
  isSkillAllowedDuringP6Rage,
  planP6MassBuffCast,
  preflightP6MassBuffCast,
  projectP6LiveSheetBridge,
  resolveP6MassBuffCast,
  sustainP6RageConcentration,
  tickP6CombatantRound,
  validateP6Metamagic,
  type P6AuthoritativeRollOutcome,
} from "./index";

const OPEN_MAP: ArenaMap = { width: 30, height: 30, walls: [] };

function makeState(combatants: Combatant[], map: ArenaMap = OPEN_MAP): CombatState {
  return {
    seed: 327,
    rngState: 327,
    status: "active",
    round: 1,
    turnIndex: 0,
    map,
    combatants,
    initiative: combatants.map((c, idx) => ({ id: c.id, total: 20 - idx, dex: c.abilities.dex })),
    log: [],
    actionLog: [],
    rulesVersion: "checks-v3",
  };
}

function makePreparedCaster(opts: {
  id: string;
  name: string;
  listId: "cleric" | "druid" | "wizard" | "paladin";
  caster: "arcane" | "divine";
  spellAbility: "wis" | "int";
  casterLevel: number;
  maxCircle: number;
  entries: CombatPreparedSpellEntry[];
  position?: { x: number; y: number };
  abilities?: Combatant["abilities"];
  feats?: string[];
  turnUndeadRemaining?: number;
  divineMetamagicFeatId?: "extend-spell" | "persistent-spell";
}): Combatant {
  const c = makeCombatant({
    id: opts.id,
    name: opts.name,
    team: "party",
    kind: "pc",
    position: opts.position ?? { x: 5, y: 5 },
    abilities: opts.abilities ?? { str: 12, dex: 12, con: 14, int: 20, wis: 20, cha: 16 },
    hp: 90,
    bab: 8,
    attacks: [],
    level: opts.casterLevel,
    casterLevel: opts.casterLevel,
    spellcasting: "prepared",
    spellAbility: opts.spellAbility,
    feats: opts.feats ?? [],
  });
  const prog: CombatCasterProgressionSnapshot = {
    listId: opts.listId,
    labelPt: opts.listId,
    caster: opts.caster,
    casting: "prepared",
    spellAbility: opts.spellAbility,
    casterLevel: opts.casterLevel,
    effectiveTableLevel: opts.casterLevel,
    maxUnlockedCircle: opts.maxCircle,
    baseSlotsPerDay: [4, 4, 4, 4, 4, 4, 4, 4, 4, 4],
  };
  c.casterProgressions = [prog];
  c.preparedEntries = opts.entries;
  if (opts.turnUndeadRemaining !== undefined) {
    c.turnUndeadMax = 7;
    c.turnUndeadRemaining = opts.turnUndeadRemaining;
    c.turnUndeadSpent = 7 - opts.turnUndeadRemaining;
  }
  if (opts.divineMetamagicFeatId) {
    c.divineMetamagicFeatId = opts.divineMetamagicFeatId;
  }
  return c;
}

function makeSpontaneousCaster(opts: {
  id: string;
  name: string;
  listId: "bard" | "sorcerer";
  casterLevel: number;
  maxCircle: number;
  knownSpellIds: string[];
  slotsByCircle: Record<number, number>;
  position?: { x: number; y: number };
  abilities?: Combatant["abilities"];
  feats?: string[];
}): Combatant {
  const c = makeCombatant({
    id: opts.id,
    name: opts.name,
    team: "party",
    kind: "pc",
    position: opts.position ?? { x: 5, y: 5 },
    abilities: opts.abilities ?? { str: 10, dex: 14, con: 14, int: 12, wis: 12, cha: 20 },
    hp: 80,
    bab: 6,
    attacks: [],
    level: opts.casterLevel,
    casterLevel: opts.casterLevel,
    spellcasting: "spontaneous",
    spellAbility: "cha",
    feats: opts.feats ?? [],
  });
  c.casterProgressions = [
    {
      listId: opts.listId,
      labelPt: opts.listId,
      caster: "arcane",
      casting: "spontaneous",
      spellAbility: "cha",
      casterLevel: opts.casterLevel,
      effectiveTableLevel: opts.casterLevel,
      maxUnlockedCircle: opts.maxCircle,
      baseSlotsPerDay: [4, 4, 4, 4, 4, 4, 4],
    },
  ];
  c.spells = opts.knownSpellIds.map((id) => ({ id, remaining: 99 }));
  c.spellSlots = Object.entries(opts.slotsByCircle).map(([lvl, rem]) => ({
    level: Number(lvl),
    max: Math.max(rem, 4),
    remaining: rem,
  }));
  return c;
}

function makeAlly(
  id: string,
  x: number,
  y: number,
  overrides: Partial<Parameters<typeof makeCombatant>[0]> & { saves?: Combatant["saves"] } = {},
): Combatant {
  const { saves, ...factoryOverrides } = overrides;
  const c = makeCombatant({
    id,
    name: factoryOverrides.name ?? `Aliado ${id}`,
    team: "party",
    kind: "pc",
    position: { x, y },
    abilities: factoryOverrides.abilities ?? { str: 14, dex: 14, con: 14, int: 12, wis: 12, cha: 12 },
    hp: factoryOverrides.hp ?? 80,
    level: factoryOverrides.level ?? 10,
    bab: factoryOverrides.bab ?? 8,
    attacks: factoryOverrides.attacks ?? [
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
      {
        id: "longbow",
        name: "Arco longo",
        kind: "ranged",
        damage: "1d8",
        damageType: "piercing",
        critRange: 20,
        critMultiplier: 3,
        rangeIncrement: 100,
        reachFeet: 0,
        attackBonus: 0,
        damageBonus: 0,
      },
    ],
    ...factoryOverrides,
  });
  c.saves = saves ?? { fort: 7, ref: 5, will: 4 };
  return c;
}

function makeEnemy(
  id: string,
  x: number,
  y: number,
  overrides: Partial<Parameters<typeof makeCombatant>[0]> & { saves?: Combatant["saves"] } = {},
): Combatant {
  const { saves, ...factoryOverrides } = overrides;
  const e = makeCombatant({
    id,
    name: factoryOverrides.name ?? `Inimigo ${id}`,
    team: "monsters",
    kind: "monster",
    position: { x, y },
    abilities: factoryOverrides.abilities ?? { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10 },
    hp: factoryOverrides.hp ?? 90,
    level: factoryOverrides.level ?? 8,
    bab: factoryOverrides.bab ?? 7,
    attacks: factoryOverrides.attacks ?? [],
    creatureType: factoryOverrides.creatureType ?? "Humanoid",
    ...factoryOverrides,
  });
  e.saves = saves ?? { fort: 6, ref: 4, will: 3 };
  return e;
}

function entry(
  entryId: string,
  spellId: string,
  progressionId: "cleric" | "druid" | "wizard" | "paladin",
  circle: number,
  extra: Partial<CombatPreparedSpellEntry> = {},
): CombatPreparedSpellEntry {
  return {
    entryId,
    spellId,
    progressionId,
    circle,
    domainRestricted: false,
    spent: false,
    executable: false, // P6-BUFFS permanece reference até integração serial
    ...extra,
  };
}

// ============================================================================
// 1. Auditoria SRD local, inventário inédito e governança (badge intacto)
// ============================================================================
describe("P6-BUFFS — auditoria SRD 3.5 local, ineditismo e governança", () => {
  const srdSpellsPath = path.resolve(
    process.cwd(),
    "lib/data/compendium/generated/spells.json",
  );
  const srdSpells = JSON.parse(fs.readFileSync(srdSpellsPath, "utf-8")) as Array<{
    id: string;
    support: string;
    school: string;
    descriptors: string[];
    levelsByList: Record<string, number>;
    source: { commit: string; file: string; anchor: string };
    range: { kind: string; baseFeet?: number };
  }>;
  const srdById = new Map(srdSpells.map((s) => [s.id, s]));

  test("entrega exatamente 11 IDs inéditos, exclui `aid` (já funcional) e não colide com P0/P1A/P1B/P2/R2", () => {
    expect(P6_MASS_BUFF_SPELL_IDS).toHaveLength(11);
    expect(new Set(P6_MASS_BUFF_SPELL_IDS).size).toBe(11);
    expect(P6_EXCLUDED_ALREADY_FUNCTIONAL_IDS).toEqual(["aid"]);

    // Confirma que `aid` já está ativa no motor compartilhado
    expect(SPELL_EFFECTS["aid"]).toBeDefined();
    expect(SPELLS.some((s) => s.id === "aid")).toBe(true);

    const p6BuffsRuntimeSet = new Set<string>(P6_BUFFS_RUNTIME_SPELL_IDS);
    const existingRuntimeSet = new Set<string>([
      ...ALL_RUNTIME_SPELL_IDS.filter((id) => !p6BuffsRuntimeSet.has(id)),
      ...Object.keys(SPELL_EFFECTS).filter((id) => !p6BuffsRuntimeSet.has(id)),
      ...SPELLS.map((s) => s.id).filter((id) => !p6BuffsRuntimeSet.has(id)),
      ...P1A_SPELL_IDS,
      ...P1B_SPELL_IDS,
      ...P2_SPELL_IDS,
      ...R2_INFLICT_MASS_IDS,
    ]);

    expect(P6_BUFFS_RUNTIME_SPELL_IDS).toHaveLength(10);
    for (const id of P6_MASS_BUFF_SPELL_IDS) {
      expect(existingRuntimeSet.has(id)).toBe(false);
      expect(getSpellExecutionRoute(id)).toBe(
        p6BuffsRuntimeSet.has(id) ? "spell-effects" : "reference-only",
      );
      expect(getHonestCatalogSupportForSpell(id)).toBe("reference");
    }
  });

  test("todos os 11 IDs conferem campo a campo com `spells.json` local (commit fixado) e mantêm selo `reference`", () => {
    expect(P6_MASS_BUFFS_INTEGRATION_STATUS.runtimeRegistered).toBe(false);
    expect(P6_MASS_BUFFS_INTEGRATION_STATUS.catalogPromoted).toBe(false);
    expect(P6_MASS_BUFFS_INTEGRATION_STATUS.honestCatalogSupport).toBe("reference");
    expect(P6_CATALOG_SPELL_DEFS).toHaveLength(11);
    expect(P6_SERIAL_INTEGRATION_MANIFEST.sharedFilesToWireSerially.length).toBeGreaterThanOrEqual(7);

    for (const id of P6_MASS_BUFF_SPELL_IDS) {
      const spec = P6_MASS_BUFF_SPECS[id];
      const srd = srdById.get(id);
      expect(srd, `SRD entry missing for ${id}`).toBeDefined();
      expect(srd!.support).toBe("reference");
      expect(srd!.source.commit).toBe(P6_SRD_PINNED_COMMIT);
      expect(spec.srdSource.commit).toBe(P6_SRD_PINNED_COMMIT);
      expect(spec.srdSource.file).toBe(srd!.source.file);
      expect(spec.srdSource.anchor).toBe(srd!.source.anchor);
      expect(spec.school).toBe(srd!.school);
      expect([...spec.descriptors]).toEqual(srd!.descriptors);
      expect(spec.levelsByList).toEqual(srd!.levelsByList);
      expect(spec.rangeSpec.kind).toBe(srd!.range.kind);
      expect(spec.honestCatalogSupport).toBe("reference");

      const draft = P6_CATALOG_SPELL_DEFS.find((d) => d.id === id)!;
      expect(draft.support).toBe("reference");
    }

    // Discrepância do parser em `bears-endurance-mass` explicitamente documentada e corrigida
    const bearsMass = P6_MASS_BUFF_SPECS["bears-endurance-mass"];
    expect(bearsMass.parserDiscrepancy?.srdInheritedFrom).toBe("bears-endurance");
    expect(bearsMass.duration.kind).toBe("minutes-per-cl");
    expect(bearsMass.save).toEqual({
      type: "will",
      effect: "harmless",
      textPt: "Vontade anula (inofensivo)",
    });
    expect(bearsMass.spellResistance.applies).toBe(true);
    expect(bearsMass.components.divineFocus).toBe(true);
  });

  test("preflight rejeita `aid` explicitamente com EXCLUDED_ALREADY_FUNCTIONAL e suporta aliases locais", () => {
    const cleric = makePreparedCaster({
      id: "cleric-1",
      name: "Clérigo",
      listId: "cleric",
      caster: "divine",
      spellAbility: "wis",
      casterLevel: 12,
      maxCircle: 6,
      entries: [entry("e1", "aid", "cleric", 2)],
    });
    const state = makeState([cleric]);
    const res = preflightP6MassBuffCast(state, {
      actionId: "act-aid",
      stateRevision: 1,
      actorId: cleric.id,
      spellId: "aid",
      origin: { preparedEntryId: "e1" },
      targeting: { targetId: cleric.id },
    });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.code).toBe("EXCLUDED_ALREADY_FUNCTIONAL");

    expect(canonicalizeP6MassBuffSpellId("mass-bulls-strength")).toBe("bulls-strength-mass");
    expect(canonicalizeP6MassBuffSpellId("greater-heroism")).toBe("heroism-greater");
    expect(canonicalizeP6MassBuffSpellId("desespero-esmagador")).toBe("crushing-despair");
    expect(canonicalizeP6MassBuffSpellId("virtude")).toBe("virtue");
  });
});

// ============================================================================
// 2. Família A — 6 buffs de atributo em massa (+4 melhoria, Curto, <= 30 pés)
// ============================================================================
describe("P6-BUFFS — Família A: 6 buffs de atributo em massa", () => {
  test("alcance Curto por NC, limite 1/NC, dispersão 3D par-a-par <= 30 pés e listas exatas por classe", () => {
    const wizard = makePreparedCaster({
      id: "wiz",
      name: "Mago",
      listId: "wizard",
      caster: "arcane",
      spellAbility: "int",
      casterLevel: 12, // Curto = 25 + 5*6 = 55 pés
      maxCircle: 6,
      position: { x: 2, y: 5 },
      entries: P6_MASS_ABILITY_BUFF_IDS.map((id, i) => entry(`w-${i}`, id, "wizard", 6)),
    });
    const a1 = makeAlly("a1", 4, 5); // 10 pés do mago
    const a2 = makeAlly("a2", 9, 5); // 35 pés do mago, 25 pés de a1
    const a3 = makeAlly("a3", 13, 5); // 55 pés do mago (no limite Curto!), 20 pés de a2, MAS 45 pés de a1!
    const aFar = makeAlly("a-far", 14, 5); // 60 pés > 55 pés (fora do alcance Curto!)

    const state = makeState([wizard, a1, a2, a3, aFar]);

    // 1. Par válido (a1 e a2 a 25 pés entre si)
    const okPlan = planP6MassBuffCast(state, {
      actionId: "mass-str-ok",
      stateRevision: 1,
      actorId: wizard.id,
      spellId: "bulls-strength-mass",
      origin: { preparedEntryId: "w-1" },
      targeting: { targetIds: [a1.id, a2.id] },
    });
    expect(okPlan.ok).toBe(true);
    if (okPlan.ok) {
      expect(okPlan.plan.rangeFeet).toBe(55);
      expect(okPlan.plan.maxTargets).toBe(12);
      expect(okPlan.plan.duration.durationRounds).toBe(120);
      expect(okPlan.plan.duration.durationSeconds).toBe(720);
    }

    // 2. Cadeia transitiva onde a1-a2<=30 e a2-a3<=30, mas a1-a3 = 45 pés > 30 pés -> REJEITADO!
    const spreadBad = preflightP6MassBuffCast(state, {
      actionId: "mass-str-spread",
      stateRevision: 1,
      actorId: wizard.id,
      spellId: "bulls-strength-mass",
      origin: { preparedEntryId: "w-1" },
      targeting: { targetIds: [a1.id, a2.id, a3.id] },
    });
    expect(spreadBad.ok).toBe(false);
    if (!spreadBad.ok) expect(spreadBad.code).toBe("SPREAD_EXCEEDED");

    // 3. Alvo fora do alcance Curto (60 > 55 pés) -> REJEITADO!
    const outRange = preflightP6MassBuffCast(state, {
      actionId: "mass-str-range",
      stateRevision: 1,
      actorId: wizard.id,
      spellId: "bulls-strength-mass",
      origin: { preparedEntryId: "w-1" },
      targeting: { targetIds: [aFar.id] },
    });
    expect(outRange.ok).toBe(false);
    if (!outRange.ok) expect(outRange.code).toBe("OUT_OF_RANGE");

    // 4. Clérigo NÃO pode conjurar `cats-grace-mass` nem `foxs-cunning-mass` (listas SRD exatas)
    const cleric = makePreparedCaster({
      id: "clr",
      name: "Clérigo",
      listId: "cleric",
      caster: "divine",
      spellAbility: "wis",
      casterLevel: 12,
      maxCircle: 6,
      entries: [
        entry("c-cats", "cats-grace-mass", "cleric", 6),
        entry("c-foxs", "foxs-cunning-mass", "cleric", 6),
      ],
    });
    const clrState = makeState([cleric, a1]);
    for (const [eid, sid] of [
      ["c-cats", "cats-grace-mass"],
      ["c-foxs", "foxs-cunning-mass"],
    ] as const) {
      const badList = preflightP6MassBuffCast(clrState, {
        actionId: `clr-bad-${sid}`,
        stateRevision: 1,
        actorId: cleric.id,
        spellId: sid,
        origin: { preparedEntryId: eid },
        targeting: { targetIds: [a1.id] },
      });
      expect(badList.ok).toBe(false);
      if (!badList.ok) expect(badList.code).toBe("CLASS_LIST_INELIGIBLE");
    }

    // 5. Druida NÃO pode conjurar `eagles-splendor-mass` nem `foxs-cunning-mass`
    const druid = makePreparedCaster({
      id: "drd",
      name: "Druida",
      listId: "druid",
      caster: "divine",
      spellAbility: "wis",
      casterLevel: 12,
      maxCircle: 6,
      entries: [entry("d-eagle", "eagles-splendor-mass", "druid", 6)],
    });
    const drdRes = preflightP6MassBuffCast(makeState([druid, a1]), {
      actionId: "drd-bad-eagle",
      stateRevision: 1,
      actorId: druid.id,
      spellId: "eagles-splendor-mass",
      origin: { preparedEntryId: "d-eagle" },
      targeting: { targetIds: [a1.id] },
    });
    expect(drdRes.ok).toBe(false);
    if (!drdRes.ok) expect(drdRes.code).toBe("CLASS_LIST_INELIGIBLE");
  });

  test("bears-endurance-mass: PV reais reversíveis por CON (não PV temporários), não empilha com equipamento e sem efeito em morto-vivo/construto", () => {
    const cleric = makePreparedCaster({
      id: "clr",
      name: "Clérigo",
      listId: "cleric",
      caster: "divine",
      spellAbility: "wis",
      casterLevel: 12,
      maxCircle: 6,
      entries: [entry("e-bear", "bears-endurance-mass", "cleric", 6)],
    });

    // Aliado 1: CON 14 (sem item), 10 DV -> +4 CON => mod +2->+4 (+2) => +20 PV reais
    const allyPlain = makeAlly("plain", 6, 5, {
      abilities: { str: 14, dex: 12, con: 14, int: 10, wis: 10, cha: 10 },
      hp: 80,
      level: 10,
    });
    // Aliado 2: CON 16 (base 14 + Amuleto +2 CON), 10 DV -> +4 melhoria sobre +2 item = +2 líquido => mod +3->+4 (+1) => +10 PV reais
    const allyWithItem = makeAlly("item", 7, 5, {
      abilities: { str: 14, dex: 12, con: 16, int: 10, wis: 10, cha: 10 },
      hp: 90,
      level: 10,
    });
    allyWithItem.equipmentAbilityBonuses = { con: 2 };
    // Aliado 3: Constructo (sem valor de CON) -> sem benefício (0 CON, 0 PV)
    const constructAlly = makeAlly("golem", 8, 5, {
      construct: true,
      hasNoConScore: true,
      creatureType: "Construct",
      hp: 60,
      level: 8,
    });

    const state = makeState([cleric, allyPlain, allyWithItem, constructAlly]);
    const planned = planP6MassBuffCast(state, {
      actionId: "cast-bear-mass",
      stateRevision: 1,
      actorId: cleric.id,
      spellId: "bears-endurance-mass",
      origin: { preparedEntryId: "e-bear" },
      targeting: { targetIds: [allyPlain.id, allyWithItem.id, constructAlly.id] },
    });
    expect(planned.ok).toBe(true);
    if (!planned.ok) return;

    const resolved = resolveP6MassBuffCast(state, planned.plan);
    expect(resolved.status).toBe("resolved");
    expect(resolved.conHpAdjustments).toHaveLength(2);
    expect(resolved.conHpAdjustments.find((a) => a.targetId === "plain")?.hpDelta).toBe(20);
    expect(resolved.conHpAdjustments.find((a) => a.targetId === "item")?.hpDelta).toBe(10);
    expect(resolved.conHpAdjustments.every((a) => a.isTemporaryHp === false)).toBe(true);
    expect(resolved.targetOutcomes.find((o) => o.targetId === "golem")?.outcome).toBe("no-effect");

    const next = applyP6ResolutionToCombatState(state, resolved);
    const nextPlain = next.combatants.find((c) => c.id === "plain")!;
    const nextItem = next.combatants.find((c) => c.id === "item")!;
    const nextGolem = next.combatants.find((c) => c.id === "golem")!;

    expect(effectiveAbilityBreakdown(nextPlain, "con").score).toBe(18);
    expect(nextPlain.maxHp).toBe(100);
    expect(nextPlain.hp).toBe(100);
    expect(nextPlain.tempHp ?? 0).toBe(0); // NÃO é PV temporário!
    // Fortitude sobe +2 automaticamente via `effectiveSaveBreakdownDetailed`
    expect(effectiveSaveBreakdownDetailed(nextPlain, "fort").total).toBe(
      effectiveSaveBreakdownDetailed(allyPlain, "fort").total + 2,
    );

    expect(effectiveAbilityBreakdown(nextItem, "con").score).toBe(18);
    expect(nextItem.maxHp).toBe(100);
    expect(nextItem.hp).toBe(100);

    expect(effectiveAbilityBreakdown(nextGolem, "con").score).toBeNull();
    expect(nextGolem.maxHp).toBe(60);

    // Simula dano severo (restam 15 PV) e expiração do buff: perder os +20 PV de CON derruba para −5 PV (morrendo!)
    nextPlain.hp = 15;
    const expired = advanceP6CombatantGameTime(nextPlain, 12 * 60, {
      conAdjustments: resolved.conHpAdjustments,
    });
    expect(expired.expired.some((e) => e.effectSpecId === "spell:bears-endurance-mass")).toBe(true);
    expect(expired.revertedConAdjustments).toHaveLength(1);
    expect(nextPlain.maxHp).toBe(80);
    expect(nextPlain.hp).toBe(-5);
    expect(hasCondition(nextPlain, "dying")).toBe(true);
  });

  test("cats/eagles/foxs/owls-mass: CA respeita maxDex; INT/WIS/CHA elevam CD na Ficha Viva sem conceder espaços bônus", () => {
    const wiz = makePreparedCaster({
      id: "wiz",
      name: "Mago",
      listId: "wizard",
      caster: "arcane",
      spellAbility: "int",
      casterLevel: 12,
      maxCircle: 6,
      abilities: { str: 10, dex: 14, con: 14, int: 18, wis: 12, cha: 14 },
      entries: [
        entry("e-cats", "cats-grace-mass", "wizard", 6),
        entry("e-foxs", "foxs-cunning-mass", "wizard", 6),
        entry("e-owls", "owls-wisdom-mass", "wizard", 6),
        entry("e-eagles", "eagles-splendor-mass", "wizard", 6),
      ],
    });
    const knight = makeAlly("knight", 6, 5, {
      abilities: { str: 16, dex: 12, con: 14, int: 10, wis: 12, cha: 12 },
      armorBonus: 8,
      maxDex: 1, // Armadura pesada limita bônus de DES na CA a +1
    });
    knight.flatFooted = false;

    let st = makeState([wiz, knight]);
    const beforeSheet = projectP6LiveSheetBridge({
      combatant: wiz,
      combat: st,
      context: "arena-local",
      viewerRole: "owner",
    });
    const baseCircle6Dc = beforeSheet.nativeSheet.spellcasting[0]!.dcByCircle.find(
      (d) => d.circle === 6,
    )!.currentDc;
    expect(baseCircle6Dc).toBe(20); // 10 + 6 + 4 (INT 18)

    // Conjura Cat's Grace Mass no cavaleiro e no mago
    const pCats = planP6MassBuffCast(st, {
      actionId: "cast-cats",
      stateRevision: 1,
      actorId: wiz.id,
      spellId: "cats-grace-mass",
      origin: { preparedEntryId: "e-cats" },
      targeting: { targetIds: [wiz.id, knight.id] },
    });
    expect(pCats.ok).toBe(true);
    if (!pCats.ok) return;
    st = applyP6ResolutionToCombatState(st, resolveP6MassBuffCast(st, pCats.plan));

    const knightAfter = st.combatants.find((c) => c.id === knight.id)!;
    expect(effectiveAbilityBreakdown(knightAfter, "dex").score).toBe(16); // 12 + 4
    // CA normal respeita maxDex=1 (não soma +3 de DES 16), mas Reflexos sobe +2!
    expect(combatantAcBreakdown(knightAfter, null, "normal").total).toBe(19); // 10 + 8 armor + 1 maxDex
    expect(effectiveSaveBreakdownDetailed(knightAfter, "ref").total).toBe(
      effectiveSaveBreakdownDetailed(knight, "ref").total + 2,
    );

    // Conjura Fox's Cunning Mass no mago (reseta ação para segundo teste)
    st.combatants.find((c) => c.id === wiz.id)!.usedStandard = false;
    const pFoxs = planP6MassBuffCast(st, {
      actionId: "cast-foxs",
      stateRevision: 2,
      actorId: wiz.id,
      spellId: "foxs-cunning-mass",
      origin: { preparedEntryId: "e-foxs" },
      targeting: { targetIds: [wiz.id] },
    });
    expect(pFoxs.ok).toBe(true);
    if (!pFoxs.ok) return;
    st = applyP6ResolutionToCombatState(st, resolveP6MassBuffCast(st, pFoxs.plan));

    const wizAfter = st.combatants.find((c) => c.id === wiz.id)!;
    const afterSheet = projectP6LiveSheetBridge({
      combatant: wizAfter,
      combat: st,
      context: "arena-local",
      viewerRole: "owner",
    });
    expect(afterSheet.nativeSheet.abilities.int.currentScore).toBe(22);
    expect(
      afterSheet.nativeSheet.spellcasting[0]!.dcByCircle.find((d) => d.circle === 6)!.currentDc,
    ).toBe(22); // +2 na CD!
    // Jamais concede slots extras!
    expect(wizAfter.preparedEntries).toHaveLength(4);
    expect(P6_MASS_BUFF_SPECS["foxs-cunning-mass"].numericEffect.abilityBonus?.neverGrantsBonusSpellSlots).toBe(true);
    expect(P6_MASS_BUFF_SPECS["foxs-cunning-mass"].numericEffect.abilityBonus?.neverGrantsExtraSkillPoints).toBe(true);

    // Conjura Owl's Wisdom Mass e Eagle's Splendor Mass no cavaleiro -> Vontade +2 e CAR +4
    st.combatants.find((c) => c.id === wiz.id)!.usedStandard = false;
    const pOwls = planP6MassBuffCast(st, {
      actionId: "cast-owls",
      stateRevision: 3,
      actorId: wiz.id,
      spellId: "owls-wisdom-mass",
      origin: { preparedEntryId: "e-owls" },
      targeting: { targetIds: [knight.id] },
    });
    expect(pOwls.ok).toBe(true);
    if (!pOwls.ok) return;
    st = applyP6ResolutionToCombatState(st, resolveP6MassBuffCast(st, pOwls.plan));

    st.combatants.find((c) => c.id === wiz.id)!.usedStandard = false;
    const pEagles = planP6MassBuffCast(st, {
      actionId: "cast-eagles",
      stateRevision: 4,
      actorId: wiz.id,
      spellId: "eagles-splendor-mass",
      origin: { preparedEntryId: "e-eagles" },
      targeting: { targetIds: [knight.id] },
    });
    expect(pEagles.ok).toBe(true);
    if (!pEagles.ok) return;
    st = applyP6ResolutionToCombatState(st, resolveP6MassBuffCast(st, pEagles.plan));

    const knightFinal = st.combatants.find((c) => c.id === knight.id)!;
    expect(effectiveAbilityBreakdown(knightFinal, "wis").score).toBe(16);
    expect(effectiveAbilityBreakdown(knightFinal, "cha").score).toBe(16);
    expect(effectiveSaveBreakdownDetailed(knightFinal, "will").total).toBe(
      effectiveSaveBreakdownDetailed(knight, "will").total + 2,
    );
  });
});

// ============================================================================
// 3. Família B — `good-hope` & `crushing-despair` (moral, cone, contra-dissipar)
// ============================================================================
describe("P6-BUFFS — Família B: good-hope & crushing-despair", () => {
  test("good-hope: exclusiva de Bardo 3, alcance Médio, vivas apenas, +2 moral nos 5 eixos (armas sim, magia não)", () => {
    const bard = makeSpontaneousCaster({
      id: "bard",
      name: "Bardo",
      listId: "bard",
      casterLevel: 8, // Médio = 180 pés
      maxCircle: 3,
      knownSpellIds: ["good-hope"],
      slotsByCircle: { 3: 2 },
    });
    const ally = makeAlly("ally", 10, 5); // 25 pés
    const undeadAlly = makeAlly("undead-ally", 11, 5, { undead: true, creatureType: "Undead" });
    const state = makeState([bard, ally, undeadAlly]);

    // Morto-vivo é rejeitado em seleção direta (`livingOnly: true`)
    const badUndead = preflightP6MassBuffCast(state, {
      actionId: "gh-undead",
      stateRevision: 1,
      actorId: bard.id,
      spellId: "good-hope",
      origin: { spontaneousListId: "bard" },
      targeting: { targetIds: [ally.id, undeadAlly.id] },
    });
    expect(badUndead.ok).toBe(false);
    if (!badUndead.ok) expect(badUndead.code).toBe("INELIGIBLE_TARGET");

    // Válido sobre Bardo + Aliado vivo
    const planned = planP6MassBuffCast(state, {
      actionId: "gh-ok",
      stateRevision: 1,
      actorId: bard.id,
      spellId: "good-hope",
      origin: { spontaneousListId: "bard" },
      targeting: { targetIds: [bard.id, ally.id] },
    });
    expect(planned.ok).toBe(true);
    if (!planned.ok) return;
    expect(planned.plan.rangeFeet).toBe(180);
    expect(planned.plan.duration.durationRounds).toBe(80);

    const next = applyP6ResolutionToCombatState(state, resolveP6MassBuffCast(state, planned.plan));
    const nextBard = next.combatants.find((c) => c.id === bard.id)!;
    const nextAlly = next.combatants.find((c) => c.id === ally.id)!;
    expect(nextBard.spellSlots.find((s) => s.level === 3)?.remaining).toBe(1);

    // Verifica ataque e dano em arma corpo a corpo E arco longo via motor compartilhado
    const meleeBefore = effectiveAttackProfileBreakdown(ally, ally.attacks[0]!);
    const meleeAfter = effectiveAttackProfileBreakdown(nextAlly, nextAlly.attacks[0]!);
    const rangedBefore = effectiveAttackProfileBreakdown(ally, ally.attacks[1]!);
    const rangedAfter = effectiveAttackProfileBreakdown(nextAlly, nextAlly.attacks[1]!);
    expect(meleeAfter.attackBonus - meleeBefore.attackBonus).toBe(2);
    expect(meleeAfter.damageBonus - meleeBefore.damageBonus).toBe(2);
    expect(rangedAfter.attackBonus - rangedBefore.attackBonus).toBe(2);
    expect(rangedAfter.damageBonus - rangedBefore.damageBonus).toBe(2);

    // Verifica todos os 3 TRs + suplemento P6 (perícias +2 e testes de atributo +2)
    for (const sv of ["fort", "ref", "will"] as const) {
      expect(effectiveSaveBreakdownDetailed(nextAlly, sv).total).toBe(
        effectiveSaveBreakdownDetailed(ally, sv).total + 2,
      );
    }
    const sup = evaluateP6EffectiveSheetSupplement(nextAlly, next);
    expect(sup.attackBonus.total).toBe(2);
    expect(sup.weaponDamageBonus.total).toBe(2);
    expect(sup.skillChecks.total).toBe(2);
    expect(sup.abilityChecks.total).toBe(2);
  });

  test("crushing-despair: cone 30 pés atinge aliados e inimigos, respeita imunidade mental, não empilha consigo mesma (cross-caster) e empilha com bane", () => {
    const wiz = makePreparedCaster({
      id: "wiz1",
      name: "Mago 1",
      listId: "wizard",
      caster: "arcane",
      spellAbility: "int",
      casterLevel: 10,
      maxCircle: 5,
      position: { x: 5, y: 5 },
      entries: [entry("e-cd-1", "crushing-despair", "wizard", 4)],
    });
    const bard2 = makeSpontaneousCaster({
      id: "bard2",
      name: "Bardo 2",
      listId: "bard",
      casterLevel: 12,
      maxCircle: 4,
      position: { x: 5, y: 5 },
      knownSpellIds: ["crushing-despair"],
      slotsByCircle: { 3: 2 },
    });
    const allyInCone = makeAlly("ally-cone", 7, 5); // 10 pés à frente — no cone!
    const foeLiving = makeEnemy("foe-living", 8, 5); // 15 pés à frente — no cone!
    const foeUndead = makeEnemy("foe-undead", 9, 5, { undead: true, creatureType: "Undead" }); // imune mental!
    const foeBehind = makeEnemy("foe-behind", 3, 5); // atrás — fora do cone!

    // Pré-aplica `bane` (-1 ataque) em foeLiving para provar empilhamento com penalidade distinta
    foeLiving.activeEffects = [
      {
        id: "eff-bane-1",
        effectSpecId: "spell:bane",
        appliedRound: 1,
        remainingRounds: 50,
        durationRounds: 50,
        durationKind: "minutes",
        conditions: [],
        attackBonus: -1,
        fearSaveBonus: -1,
        label: "Perdição",
      },
    ];

    const state = makeState([wiz, bard2, allyInCone, foeLiving, foeUndead, foeBehind]);
    const planned = planP6MassBuffCast(state, {
      actionId: "cd-1",
      stateRevision: 1,
      actorId: wiz.id,
      spellId: "crushing-despair",
      origin: { preparedEntryId: "e-cd-1" },
      targeting: { focusPosition: { x: 10, y: 5 } },
    });
    expect(planned.ok).toBe(true);
    if (!planned.ok) return;

    // Cone inclui aliado + inimigo vivo + morto-vivo (mas NUNCA o conjurador nem o inimigo atrás!)
    const targetIds = planned.plan.targets.map((t) => t.targetId);
    expect(targetIds).toContain("ally-cone");
    expect(targetIds).toContain("foe-living");
    expect(targetIds).toContain("foe-undead");
    expect(targetIds).not.toContain("wiz1");
    expect(targetIds).not.toContain("foe-behind");
    expect(planned.plan.targets.find((t) => t.targetId === "foe-undead")?.status).toBe(
      "immune-mind-affecting",
    );

    // Ambos falham Vontade
    const outcomes: P6AuthoritativeRollOutcome[] = [
      { rollId: "save:cd-1:ally-cone", rollSourceId: "src-1", naturalRoll: 5, total: 9, passed: false },
      { rollId: "save:cd-1:foe-living", rollSourceId: "src-2", naturalRoll: 4, total: 7, passed: false },
    ];
    let next = applyP6ResolutionToCombatState(state, resolveP6MassBuffCast(state, planned.plan, outcomes));

    const foeAfter1 = next.combatants.find((c) => c.id === "foe-living")!;
    const sup1 = evaluateP6EffectiveSheetSupplement(foeAfter1, next);
    // Empilha com Perdição (-1) => -3 ataque; -2 dano, -2 TRs, -2 perícias, -2 atributo
    expect(sup1.attackBonus.total).toBe(-3);
    expect(sup1.weaponDamageBonus.total).toBe(-2);
    expect(sup1.saves.will.total).toBe(-2);
    expect(sup1.skillChecks.total).toBe(-2);
    expect(sup1.abilityChecks.total).toBe(-2);

    // Segundo conjurador diferente (Bardo NC 12) lança `crushing-despair` no mesmo alvo:
    // NÃO pode somar para -4! Mantém -2 (e estende duração restante de 100 para 120 rodadas).
    next.turnIndex = 1; // turno do bard2
    const planned2 = planP6MassBuffCast(next, {
      actionId: "cd-2",
      stateRevision: 2,
      actorId: bard2.id,
      spellId: "crushing-despair",
      origin: { spontaneousListId: "bard" },
      targeting: { focusPosition: { x: 10, y: 5 } },
    });
    expect(planned2.ok).toBe(true);
    if (!planned2.ok) return;
    const outcomes2: P6AuthoritativeRollOutcome[] = [
      { rollId: "save:cd-2:ally-cone", rollSourceId: "src-3", naturalRoll: 3, total: 7, passed: false },
      { rollId: "save:cd-2:foe-living", rollSourceId: "src-4", naturalRoll: 2, total: 5, passed: false },
    ];
    next = applyP6ResolutionToCombatState(next, resolveP6MassBuffCast(next, planned2.plan, outcomes2));

    const foeAfter2 = next.combatants.find((c) => c.id === "foe-living")!;
    const cdEffects = (foeAfter2.activeEffects ?? []).filter(
      (e) => e.effectSpecId === "spell:crushing-despair",
    );
    expect(cdEffects).toHaveLength(1);
    expect(cdEffects[0]!.remainingRounds).toBe(120);
    expect(evaluateP6EffectiveSheetSupplement(foeAfter2, next).attackBonus.total).toBe(-3); // -2 cd + -1 bane (JAMAIS -5!)
  });

  test("contramágica e dissipação bidirecional SRD 3.5: good-hope <-> crushing-despair", () => {
    const bard = makeSpontaneousCaster({
      id: "bard",
      name: "Bardo",
      listId: "bard",
      casterLevel: 8,
      maxCircle: 3,
      knownSpellIds: ["good-hope", "crushing-despair"],
      slotsByCircle: { 3: 4 },
    });
    const allyA = makeAlly("ally-a", 7, 5);
    const allyB = makeAlly("ally-b", 8, 5);
    // Ally A já está sob Desespero Esmagador; Ally B está limpo
    allyA.activeEffects = [
      {
        id: "old-cd-a",
        effectSpecId: "spell:crushing-despair",
        appliedRound: 1,
        remainingRounds: 60,
        durationRounds: 60,
        durationKind: "minutes",
        conditions: [],
        attackBonus: -2,
        weaponDamageBonus: -2,
        saveBonus: -2,
        label: "Desespero Esmagador",
      },
    ];

    const state = makeState([bard, allyA, allyB]);
    const pGh = planP6MassBuffCast(state, {
      actionId: "gh-counter",
      stateRevision: 1,
      actorId: bard.id,
      spellId: "good-hope",
      origin: { spontaneousListId: "bard" },
      targeting: { targetIds: [allyA.id, allyB.id] },
    });
    expect(pGh.ok).toBe(true);
    if (!pGh.ok) return;

    const rGh = resolveP6MassBuffCast(state, pGh.plan);
    expect(rGh.targetOutcomes.find((o) => o.targetId === "ally-a")?.outcome).toBe("counter-dispelled");
    expect(rGh.targetOutcomes.find((o) => o.targetId === "ally-b")?.outcome).toBe("applied");

    const st1 = applyP6ResolutionToCombatState(state, rGh);
    // Ally A: cancelamento mútuo (nem Desespero nem Esperança ativos!)
    expect(st1.combatants.find((c) => c.id === "ally-a")!.activeEffects ?? []).toHaveLength(0);
    // Ally B: recebe Esperança Renovada normalmente!
    expect(
      st1.combatants.find((c) => c.id === "ally-b")!.activeEffects?.map((e) => e.effectSpecId),
    ).toEqual(["spell:good-hope"]);

    // Inverso: inimigo com `good-hope` atingido por `crushing-despair`
    const foeSaveFail = makeEnemy("foe-fail", 7, 5);
    const foeSavePass = makeEnemy("foe-pass", 8, 5);
    for (const f of [foeSaveFail, foeSavePass]) {
      f.activeEffects = [
        {
          id: `gh-${f.id}`,
          effectSpecId: "spell:good-hope",
          appliedRound: 1,
          remainingRounds: 60,
          durationRounds: 60,
          durationKind: "minutes",
          conditions: [],
          bonusType: "morale",
          attackBonus: 2,
          weaponDamageBonus: 2,
          saveBonus: 2,
          label: "Esperança Renovada",
        },
      ];
    }
    const st2 = makeState([bard, foeSaveFail, foeSavePass]);
    const pCd = planP6MassBuffCast(st2, {
      actionId: "cd-counter",
      stateRevision: 2,
      actorId: bard.id,
      spellId: "crushing-despair",
      origin: { spontaneousListId: "bard" },
      targeting: { focusPosition: { x: 10, y: 5 } },
    });
    expect(pCd.ok).toBe(true);
    if (!pCd.ok) return;

    const rCd = resolveP6MassBuffCast(st2, pCd.plan, [
      { rollId: "save:cd-counter:foe-fail", rollSourceId: "s-fail", naturalRoll: 3, total: 6, passed: false },
      { rollId: "save:cd-counter:foe-pass", rollSourceId: "s-pass", naturalRoll: 19, total: 22, passed: true },
    ]);
    const st3 = applyP6ResolutionToCombatState(st2, rCd);
    // Falhou Vontade -> Good Hope dissipada e cancelada mutuamente!
    expect(st3.combatants.find((c) => c.id === "foe-fail")!.activeEffects ?? []).toHaveLength(0);
    // Passou Vontade -> Good Hope permanece intacta!
    expect(
      st3.combatants.find((c) => c.id === "foe-pass")!.activeEffects?.map((e) => e.effectSpecId),
    ).toEqual(["spell:good-hope"]);
  });
});

// ============================================================================
// 4. Família C — `heroism-greater` & `virtue` (moral +4, medo, PV temp, stack)
// ============================================================================
describe("P6-BUFFS — Família C: heroism-greater & virtue", () => {
  test("heroism-greater: 1 min/NC, +4 moral (não soma dano/atributo), compõe com good-hope/prayer, imunidade a medo e PV temp = min(20, NC)", () => {
    const wiz25 = makePreparedCaster({
      id: "wiz25",
      name: "Arquimago",
      listId: "wizard",
      caster: "arcane",
      spellAbility: "int",
      casterLevel: 25, // testa teto estrito de 20 PV temporários!
      maxCircle: 9,
      entries: [entry("e-hg", "heroism-greater", "wizard", 6)],
    });
    const ally = makeAlly("ally", 6, 5); // 5 pés = Toque
    // Aliado já tem Esperança Renovada (+2 moral nos 5 eixos), Oração (+1 sorte), Ajuda (10 PV temp) e está Abalado (medo)
    ally.conditions = ["shaken"];
    ally.activeEffects = [
      {
        id: "gh-1",
        effectSpecId: "spell:good-hope",
        appliedRound: 1,
        remainingRounds: 50,
        durationRounds: 50,
        durationKind: "minutes",
        conditions: [],
        bonusType: "morale",
        attackBonus: 2,
        weaponDamageBonus: 2,
        saveBonus: 2,
        label: "Esperança Renovada",
      },
      {
        id: "pr-1",
        effectSpecId: "spell:prayer",
        appliedRound: 1,
        remainingRounds: 10,
        durationRounds: 10,
        durationKind: "rounds",
        conditions: [],
        bonusType: "luck",
        attackBonus: 1,
        saveBonus: 1,
        label: "Oração",
      },
      {
        id: "aid-1",
        effectSpecId: "spell:aid",
        appliedRound: 1,
        remainingRounds: 50,
        durationRounds: 50,
        durationKind: "minutes",
        conditions: [],
        bonusType: "morale",
        attackBonus: 1,
        fearSaveBonus: 1,
        label: "Ajuda",
      },
    ];
    grantTemporaryHp(ally, "spell:aid", 10, "aid-1");

    const state = makeState([wiz25, ally]);
    const planned = planP6MassBuffCast(state, {
      actionId: "hg-1",
      stateRevision: 1,
      actorId: wiz25.id,
      spellId: "heroism-greater",
      origin: { preparedEntryId: "e-hg" },
      targeting: { targetId: ally.id },
    });
    expect(planned.ok).toBe(true);
    if (!planned.ok) return;
    expect(planned.plan.rangeFeet).toBe(5);
    expect(planned.plan.duration.durationRounds).toBe(250); // 1 min/NC = 10*25 (NÃO 10 min/NC!)

    const res = resolveP6MassBuffCast(state, planned.plan);
    expect(res.tempHpGrants).toHaveLength(1);
    expect(res.tempHpGrants[0]!.amount).toBe(20); // teto SRD 20 mesmo em NC 25!

    const next = applyP6ResolutionToCombatState(state, res);
    const nextAlly = next.combatants.find((c) => c.id === ally.id)!;

    // PV temporários empilham cronologicamente com `spell:aid` (10 + 20 = 30), absorvendo Ajuda primeiro
    expect(nextAlly.tempHp).toBe(30);
    expect(nextAlly.tempHpSources?.map((p) => [p.sourceId, p.remaining])).toEqual([
      ["spell:aid", 10],
      ["spell:heroism-greater", 20],
    ]);
    absorbTemporaryHp(nextAlly, 14);
    expect(nextAlly.tempHp).toBe(16);
    expect(nextAlly.tempHpSources?.map((p) => [p.sourceId, p.remaining])).toEqual([
      ["spell:heroism-greater", 16],
    ]);

    // Composição SRD exata:
    // Ataque: +4 moral (Heroísmo Maior suprime +2 Good Hope e +1 Ajuda) + +1 sorte (Oração) = +5
    // Dano de arma: +2 moral (de Good Hope; Heroísmo Maior NÃO dá dano!)
    // TRs: +4 moral + +1 sorte = +5 (medo suprimido por imunidade a medo!)
    // Perícias: +4 moral + +1 sorte = +5
    // Testes de atributo: +2 moral (de Good Hope; Heroísmo Maior NÃO dá teste de atributo!)
    const sup = evaluateP6EffectiveSheetSupplement(nextAlly, next);
    expect(sup.attackBonus.total).toBe(5);
    expect(sup.weaponDamageBonus.total).toBe(2);
    expect(sup.saves.fort.total).toBe(5);
    expect(sup.saves.ref.total).toBe(5);
    expect(sup.saves.will.total).toBe(5);
    expect(sup.skillChecks.total).toBe(5);
    expect(sup.abilityChecks.total).toBe(2);
    expect(sup.fearImmunity.active).toBe(true);
    expect(sup.fearImmunity.suppressedFearConditions).toEqual(["shaken"]);

    // Dentro de Campo Antimagia, imunidade a medo é suprimida!
    const amfCaster = makeAlly("amf", 6, 5);
    amfCaster.activeEffects = [
      {
        id: "amf-1",
        effectSpecId: "spell:antimagic-field",
        appliedRound: 1,
        remainingRounds: 100,
        durationKind: "minutes",
        conditions: [],
        antimagicFieldRadiusFeet: 10,
      },
    ];
    const amfState = makeState([amfCaster, nextAlly]);
    expect(hasP6FearImmunity(nextAlly, amfState).active).toBe(false);

    // Expiração limpa a reserva de PV temporários de `spell:heroism-greater`
    advanceP6CombatantGameTime(nextAlly, 25 * 60);
    expect(nextAlly.tempHp).toBe(0);
    expect(nextAlly.tempHpSources).toEqual([]);
  });

  test("virtue: Clérigo/Druida 0 ou Paladino 1, 1 min fixo (não escala com NC), 1 PV temp não empilha consigo mesma mas empilha com aid", () => {
    const paladin = makePreparedCaster({
      id: "pal",
      name: "Paladino",
      listId: "paladin",
      caster: "divine",
      spellAbility: "wis",
      casterLevel: 10,
      maxCircle: 3,
      entries: [
        entry("p-v1", "virtue", "paladin", 1),
        entry("p-v2", "virtue", "paladin", 1),
      ],
    });
    const ally = makeAlly("ally", 6, 5);
    ally.activeEffects = [
      {
        id: "aid-1",
        effectSpecId: "spell:aid",
        appliedRound: 1,
        remainingRounds: 100,
        durationRounds: 100,
        durationKind: "minutes",
        conditions: [],
        bonusType: "morale",
        attackBonus: 1,
        label: "Ajuda",
      },
    ];
    grantTemporaryHp(ally, "spell:aid", 8, "aid-1");

    let st = makeState([paladin, ally]);
    const p1 = planP6MassBuffCast(st, {
      actionId: "virt-1",
      stateRevision: 1,
      actorId: paladin.id,
      spellId: "virtue",
      origin: { preparedEntryId: "p-v1" },
      targeting: { targetId: ally.id },
    });
    expect(p1.ok).toBe(true);
    if (!p1.ok) return;
    // Duração fixa 1 min = 10 rodadas (NÃO 100 rodadas em NC 10!)
    expect(p1.plan.duration.durationRounds).toBe(10);
    expect(p1.plan.duration.durationSeconds).toBe(60);

    st = applyP6ResolutionToCombatState(st, resolveP6MassBuffCast(st, p1.plan));
    expect(st.combatants.find((c) => c.id === ally.id)!.tempHp).toBe(9); // 8 (aid) + 1 (virtue)

    // Reaplicar Virtude NÃO soma 2 PV temporários!
    st.combatants.find((c) => c.id === paladin.id)!.usedStandard = false;
    const p2 = planP6MassBuffCast(st, {
      actionId: "virt-2",
      stateRevision: 2,
      actorId: paladin.id,
      spellId: "virtue",
      origin: { preparedEntryId: "p-v2" },
      targeting: { targetId: ally.id },
    });
    expect(p2.ok).toBe(true);
    if (!p2.ok) return;
    st = applyP6ResolutionToCombatState(st, resolveP6MassBuffCast(st, p2.plan));
    const allyAfter2 = st.combatants.find((c) => c.id === ally.id)!;
    expect(allyAfter2.tempHp).toBe(9); // continua 8 + 1!

    // Após 60s, apenas Virtude expira; Ajuda (100 rodadas) sobrevive com seus 8 PV temp intactos!
    advanceP6CombatantGameTime(allyAfter2, 60);
    expect(allyAfter2.tempHp).toBe(8);
    expect(allyAfter2.tempHpSources?.map((p) => p.sourceId)).toEqual(["spell:aid"]);
  });
});

// ============================================================================
// 5. Família D — `rage` (magia: 1/3 NC voluntários, moral FOR/CON/Vont, -2 CA, Concentração + 1 rod/NC, SEM fadiga)
// ============================================================================
describe("P6-BUFFS — Família D: rage (magia)", () => {
  test("1 criatura viva voluntária / 3 NC, empilha com melhoria e tamanho, +1 moral SÓ em Vontade, −2 CA, restrições de fúria e ZERO fadiga no fim", () => {
    const bard = makeSpontaneousCaster({
      id: "bard6",
      name: "Bardo 6",
      listId: "bard",
      casterLevel: 6, // floor(6/3) = 2 alvos máx.
      maxCircle: 2,
      knownSpellIds: ["rage"],
      slotsByCircle: { 2: 3 },
    });
    const fighter = makeAlly("ftr", 6, 5, {
      abilities: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10 },
      hp: 90,
      level: 8,
    });
    // Guerreiro já tem Força do Touro em Massa (+4 melhoria FOR) e Força dos Justos (+4 tamanho FOR)
    fighter.activeEffects = [
      {
        id: "bsm-1",
        effectSpecId: "spell:bulls-strength-mass",
        appliedRound: 1,
        remainingRounds: 60,
        durationKind: "minutes",
        conditions: [],
        bonusType: "enhancement",
        abilityBonus: { str: 4 },
        label: "Força do Touro em Massa",
      },
      {
        id: "rm-1",
        effectSpecId: "spell:righteous-might",
        appliedRound: 1,
        remainingRounds: 10,
        durationKind: "rounds",
        conditions: [],
        abilitySizeBonus: { str: 4 },
        label: "Força dos Justos",
      },
    ];
    const rogue = makeAlly("rog", 7, 5);
    const clericAlly = makeAlly("clr-ally", 8, 5);
    const enemy = makeEnemy("orc", 9, 5);

    const state = makeState([bard, fighter, rogue, clericAlly, enemy]);

    // 1. Exceder limite floor(6/3)=2 alvos -> REJEITADO
    const tooMany = preflightP6MassBuffCast(state, {
      actionId: "rage-too-many",
      stateRevision: 1,
      actorId: bard.id,
      spellId: "rage",
      origin: { spontaneousListId: "bard" },
      targeting: { targetIds: [fighter.id, rogue.id, clericAlly.id] },
    });
    expect(tooMany.ok).toBe(false);
    if (!tooMany.ok) expect(tooMany.code).toBe("TOO_MANY_TARGETS");

    // 2. Alvo involuntário (inimigo) -> REJEITADO
    const unwilling = preflightP6MassBuffCast(state, {
      actionId: "rage-unwilling",
      stateRevision: 1,
      actorId: bard.id,
      spellId: "rage",
      origin: { spontaneousListId: "bard" },
      targeting: { targetIds: [enemy.id] },
    });
    expect(unwilling.ok).toBe(false);
    if (!unwilling.ok) expect(unwilling.code).toBe("INELIGIBLE_TARGET");

    // 3. Lançamento válido sobre 2 aliados voluntários (fighter + rogue)
    const planned = planP6MassBuffCast(state, {
      actionId: "rage-ok",
      stateRevision: 1,
      actorId: bard.id,
      spellId: "rage",
      origin: { spontaneousListId: "bard" },
      targeting: { targetIds: [fighter.id, rogue.id] },
    });
    expect(planned.ok).toBe(true);
    if (!planned.ok) return;
    expect(planned.plan.maxTargets).toBe(2);
    expect(planned.plan.duration.isConcentration).toBe(true);
    expect(planned.plan.duration.lingeringRoundsOnConcentrationEnd).toBe(6);

    const resolved = resolveP6MassBuffCast(state, planned.plan);
    expect(resolved.status).toBe("resolved");
    expect(resolved.rageConcentrationState?.phase).toBe("concentrating");
    expect(resolved.conHpAdjustments.find((a) => a.targetId === "ftr")?.hpDelta).toBe(8); // +1 CON mod * 8 DV

    const st1 = applyP6ResolutionToCombatState(state, resolved);
    const ftr1 = st1.combatants.find((c) => c.id === "ftr")!;

    // Jamais injeta condição bruta "raging" do Bárbaro!
    expect(hasCondition(ftr1, "raging")).toBe(false);
    // CA sofre −2 em Normal, Toque e Surpreso
    expect(combatantAcBreakdown(ftr1, null, "normal").total).toBe(
      combatantAcBreakdown(fighter, null, "normal").total - 2,
    );
    expect(combatantAcBreakdown(ftr1, null, "touch").total).toBe(
      combatantAcBreakdown(fighter, null, "touch").total - 2,
    );
    expect(combatantAcBreakdown(ftr1, null, "flat").total).toBe(
      combatantAcBreakdown(fighter, null, "flat").total - 2,
    );

    // Empilhamento completo SRD 3.5:
    // FOR = 16 base + 4 melhoria + 4 tamanho + 2 moral = 26!
    // CON = 14 base + 2 moral = 16!
    // TRs: Vontade +1 moral SOMENTE; Fort/Ref 0 de moral!
    const sup = evaluateP6EffectiveSheetSupplement(ftr1, st1);
    expect(sup.abilities.str.p6CompleteScore).toBe(26);
    expect(sup.abilities.con.p6CompleteScore).toBe(16);
    expect(sup.saves.will.total).toBe(1);
    expect(sup.saves.fort.total).toBe(0);
    expect(sup.saves.ref.total).toBe(0);
    expect(sup.acPenaltyFromP6).toBe(-2);
    expect(sup.rageRestrictions.active).toBe(true);
    expect(sup.rageRestrictions.blocksSpellcasting).toBe(true);
    expect(sup.rageRestrictions.fatiguedOnEnd).toBe(false);

    // Restrições de perícias e ações da magia Fúria (SRD 3.5)
    expect(isSkillAllowedDuringP6Rage("concentration", "con").allowed).toBe(false);
    expect(isSkillAllowedDuringP6Rage("diplomacy", "cha").allowed).toBe(false);
    expect(isSkillAllowedDuringP6Rage("search", "int").allowed).toBe(false);
    expect(isSkillAllowedDuringP6Rage("tumble", "dex").allowed).toBe(false);
    expect(isSkillAllowedDuringP6Rage("balance", "dex").allowed).toBe(true);
    expect(isSkillAllowedDuringP6Rage("escape-artist", "dex").allowed).toBe(true);
    expect(isSkillAllowedDuringP6Rage("intimidate", "cha").allowed).toBe(true);
    expect(isSkillAllowedDuringP6Rage("ride", "dex").allowed).toBe(true);
    expect(isSkillAllowedDuringP6Rage("climb", "str").allowed).toBe(true);
    expect(isActionAllowedDuringP6Rage("cast-spell").allowed).toBe(false);
    expect(isActionAllowedDuringP6Rage("combat-expertise").allowed).toBe(false);
    expect(isActionAllowedDuringP6Rage("activate-wand-or-scroll").allowed).toBe(false);
    expect(isActionAllowedDuringP6Rage("melee-attack").allowed).toBe(true);

    // Ciclo de vida em 2 fases: Concentração -> sustenta -> cessa -> 6 rodadas remanescentes -> expira SEM fadiga!
    const conc = sustainP6RageConcentration(resolved.rageConcentrationState!, 2);
    expect(conc.phase).toBe("concentrating");
    expect(conc.lastSustainedRound).toBe(2);

    const endedConc = endP6RageConcentration(conc, [ftr1]);
    expect(endedConc.nextState.phase).toBe("lingering");
    const ftrLingering = endedConc.updatedTargets[0]!;
    const rageEff = ftrLingering.activeEffects!.find((e) => e.effectSpecId === "spell:rage")!;
    expect(rageEff.durationKind).toBe("rounds");
    expect(rageEff.remainingRounds).toBe(6);

    // Passam 5 rodadas -> ainda ativa com 1 rodada
    for (let r = 0; r < 5; r += 1) {
      tickP6CombatantRound(ftrLingering, resolved.conHpAdjustments);
    }
    expect(ftrLingering.activeEffects!.some((e) => e.effectSpecId === "spell:rage")).toBe(true);

    // 6ª rodada -> expira, reverte +8 PV de CON e NÃO aplica fadiga!
    const lastTick = tickP6CombatantRound(ftrLingering, resolved.conHpAdjustments);
    expect(lastTick.expired.some((e) => e.effectSpecId === "spell:rage")).toBe(true);
    expect(ftrLingering.maxHp).toBe(90);
    expect(hasCondition(ftrLingering, "fatigued")).toBe(false);

    // Dispensa voluntária `(D)` encerra imediatamente SEM fadiga
    const dismissed = dismissP6RageEffect(
      resolved.rageConcentrationState!,
      [ftr1],
      { ftr: resolved.conHpAdjustments.find((a) => a.targetId === "ftr")! },
    );
    expect(dismissed.nextState.phase).toBe("ended");
    expect(dismissed.nextState.endedReason).toBe("dismissed");
    expect(dismissed.updatedTargets[0]!.activeEffects!.some((e) => e.effectSpecId === "spell:rage")).toBe(false);
    expect(dismissed.updatedTargets[0]!.maxHp).toBe(90);
    expect(hasCondition(dismissed.updatedTargets[0]!, "fatigued")).toBe(false);
  });

  test("sobreposição de magia `rage` com Fúria Bárbara: não duplica −2 CA e moral maior (+4/+4/+2) prevalece", () => {
    const bard = makeSpontaneousCaster({
      id: "bard6",
      name: "Bardo",
      listId: "bard",
      casterLevel: 6,
      maxCircle: 2,
      knownSpellIds: ["rage"],
      slotsByCircle: { 2: 2 },
    });
    const barb = makeAlly("barb", 6, 5, {
      abilities: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10 },
      hp: 100,
      level: 8,
    });
    barb.conditions = ["raging"];

    const state = makeState([bard, barb]);
    const planned = planP6MassBuffCast(state, {
      actionId: "rage-on-barb",
      stateRevision: 1,
      actorId: bard.id,
      spellId: "rage",
      origin: { spontaneousListId: "bard" },
      targeting: { targetIds: [barb.id] },
    });
    expect(planned.ok).toBe(true);
    if (!planned.ok) return;

    const res = resolveP6MassBuffCast(state, planned.plan);
    // Sem PV extra de CON porque Bárbaro já tem +4 moral CON (> +2 moral da magia)
    expect(res.conHpAdjustments).toHaveLength(0);

    const next = applyP6ResolutionToCombatState(state, res);
    const barbAfter = next.combatants.find((c) => c.id === "barb")!;
    // CA não sofre −4 duplo (continua −2 da Fúria Bárbara apenas!)
    expect(combatantAcBreakdown(barbAfter, null, "normal").total).toBe(
      combatantAcBreakdown(barb, null, "normal").total,
    );
    const sup = evaluateP6EffectiveSheetSupplement(barbAfter, next);
    expect(sup.abilities.str.p6CompleteScore).toBe(20); // 16 + 4 Bárbaro (não 22!)
    expect(sup.saves.will.total).toBe(2); // +2 moral Bárbaro suprime +1 moral da magia!
    expect(sup.acPenaltyFromP6).toBe(0);
  });
});

// ============================================================================
// 6. Slot exato, Anyspell, Metamagia/DMM, Impedimentos, Privacidade e Determinismo
// ============================================================================
describe("P6-BUFFS — slot exato, Anyspell, metamagia/DMM, impedimentos e privacidade", () => {
  test("débito exato de duplicata preparada (gasta 2ª cópia e preserva 1ª) e zero fallback para actor.spells legado", () => {
    const cleric = makePreparedCaster({
      id: "clr",
      name: "Clérigo",
      listId: "cleric",
      caster: "divine",
      spellAbility: "wis",
      casterLevel: 12,
      maxCircle: 6,
      entries: [
        entry("prep:cleric:6:0", "bulls-strength-mass", "cleric", 6),
        entry("prep:cleric:6:1", "bulls-strength-mass", "cleric", 6),
      ],
    });
    const ally = makeAlly("ally", 6, 5);
    const state = makeState([cleric, ally]);

    const planned = planP6MassBuffCast(state, {
      actionId: "debit-second",
      stateRevision: 1,
      actorId: cleric.id,
      spellId: "bulls-strength-mass",
      origin: { preparedEntryId: "prep:cleric:6:1" },
      targeting: { targetIds: [ally.id] },
    });
    expect(planned.ok).toBe(true);
    if (!planned.ok) return;

    const next = applyP6ResolutionToCombatState(state, resolveP6MassBuffCast(state, planned.plan));
    const entries = next.combatants.find((c) => c.id === cleric.id)!.preparedEntries!;
    expect(entries[0]!.spent).toBe(false);
    expect(entries[1]!.spent).toBe(true);

    // Reutilizar o mesmo slot já gasto -> SLOT_ALREADY_SPENT
    next.combatants.find((c) => c.id === cleric.id)!.usedStandard = false;
    const retrySpent = preflightP6MassBuffCast(next, {
      actionId: "debit-second-again",
      stateRevision: 2,
      actorId: cleric.id,
      spellId: "bulls-strength-mass",
      origin: { preparedEntryId: "prep:cleric:6:1" },
      targeting: { targetIds: [ally.id] },
    });
    expect(retrySpent.ok).toBe(false);
    if (!retrySpent.ok) expect(retrySpent.code).toBe("SLOT_ALREADY_SPENT");

    // Preparador sem preparedEntries (mesmo tendo actor.spells legado) -> INVALID_SLOT_ORIGIN
    const legacyCleric = makePreparedCaster({
      id: "clr-leg",
      name: "Clérigo Legado",
      listId: "cleric",
      caster: "divine",
      spellAbility: "wis",
      casterLevel: 12,
      maxCircle: 6,
      entries: [],
    });
    legacyCleric.spells = [{ id: "bulls-strength-mass", remaining: 2 }];
    const noFallback = preflightP6MassBuffCast(makeState([legacyCleric, ally]), {
      actionId: "no-fallback",
      stateRevision: 1,
      actorId: legacyCleric.id,
      spellId: "bulls-strength-mass",
      origin: { preparedEntryId: "prep:cleric:6:0" },
      targeting: { targetIds: [ally.id] },
    });
    expect(noFallback.ok).toBe(false);
    if (!noFallback.ok) expect(noFallback.code).toBe("INVALID_SLOT_ORIGIN");
  });

  test("Anyspell Maior: Clérigo prepara crushing-despair (Mago 4 <= 5) no domínio 6º; bloqueia 6º círculo e bloqueia DMM", () => {
    const cleric = makePreparedCaster({
      id: "ramza-sim",
      name: "Clérigo Domínio Magia",
      listId: "cleric",
      caster: "divine",
      spellAbility: "wis",
      casterLevel: 13,
      maxCircle: 7,
      feats: ["extend-spell", "divine-metamagic"],
      turnUndeadRemaining: 7,
      divineMetamagicFeatId: "extend-spell",
      entries: [
        entry("dom-6-cd", "crushing-despair", "cleric", 6, {
          domainRestricted: true,
          viaAnyspell: {
            entryId: "dom-6-cd",
            progressionId: "cleric",
            anyspellSpellId: "anyspell-greater",
            domainSlotCircle: 6,
            arcaneSpellId: "crushing-despair",
            arcaneSpellNamePt: "Desespero Esmagador",
            arcaneListId: "wizard",
            arcaneCircle: 4,
            school: "enchantment",
            casterLevel: 13,
            spellAbility: "wis",
            hasSomaticComponent: true,
            componentsLabelPt: "V, G, M",
            sourceKind: "scroll",
            sourceLabel: "Pergaminho de Desespero Esmagador",
            preparationMinutes: 15,
            preparedAt: "2026-12-27T14:00:00.000Z",
            isArcane: true,
            dmmEligible: false,
            requiresManualAdjudication: false,
          },
        }),
        entry("dom-6-bsm", "bulls-strength-mass", "cleric", 6, {
          domainRestricted: true,
          viaAnyspell: {
            entryId: "dom-6-bsm",
            progressionId: "cleric",
            anyspellSpellId: "anyspell-greater",
            domainSlotCircle: 6,
            arcaneSpellId: "bulls-strength-mass",
            arcaneSpellNamePt: "Força do Touro em Massa",
            arcaneListId: "wizard",
            arcaneCircle: 6,
            school: "transmutation",
            casterLevel: 13,
            spellAbility: "wis",
            hasSomaticComponent: true,
            componentsLabelPt: "V, G, M/FD",
            sourceKind: "scroll",
            sourceLabel: "Pergaminho de Força do Touro em Massa",
            preparationMinutes: 15,
            preparedAt: "2026-12-27T14:00:00.000Z",
            isArcane: true,
            dmmEligible: false,
            requiresManualAdjudication: false,
          },
        }),
      ],
    });
    const foe = makeEnemy("foe", 7, 5);
    const state = makeState([cleric, foe]);

    // Válido: Desespero Esmagador (4º círculo arcano <= 5º) com CD de 4º círculo + SAB 20 (+5) = 19
    const okAny = preflightP6MassBuffCast(state, {
      actionId: "any-cd-ok",
      stateRevision: 1,
      actorId: cleric.id,
      spellId: "crushing-despair",
      origin: { preparedEntryId: "dom-6-cd" },
      targeting: { focusPosition: { x: 10, y: 5 } },
    });
    expect(okAny.ok).toBe(true);
    if (okAny.ok) {
      expect(okAny.origin.viaAnyspell).toBe(true);
      expect(okAny.origin.effectiveSpellLevelForDc).toBe(4);
      expect(okAny.origin.spellSaveDc).toBe(19);
    }

    // DMM sobre Anyspell -> BLOQUEADO
    const dmmOnAny = preflightP6MassBuffCast(state, {
      actionId: "any-cd-dmm",
      stateRevision: 1,
      actorId: cleric.id,
      spellId: "crushing-despair",
      origin: { preparedEntryId: "dom-6-cd", metamagic: { featId: "extend-spell", paidWithDmm: true } },
      targeting: { focusPosition: { x: 10, y: 5 } },
    });
    expect(dmmOnAny.ok).toBe(false);
    if (!dmmOnAny.ok) expect(dmmOnAny.code).toBe("METAMAGIC_INELIGIBLE");

    // 6º círculo arcano em Anyspell Maior (máx. 5º) -> BLOQUEADO
    const tooHighAny = preflightP6MassBuffCast(state, {
      actionId: "any-bsm-bad",
      stateRevision: 1,
      actorId: cleric.id,
      spellId: "bulls-strength-mass",
      origin: { preparedEntryId: "dom-6-bsm" },
      targeting: { targetIds: [cleric.id] },
    });
    expect(tooHighAny.ok).toBe(false);
    if (!tooHighAny.ok) expect(tooHighAny.code).toBe("INVALID_SLOT_ORIGIN");
  });

  test("metamagia: Extend dobra duração em 10/11 (bloqueia rage), Persistent falha fechado nas 11, DMM Extend custa 2 TU apenas em divinas e espontânea vira rodada completa", () => {
    // 1. Matriz de elegibilidade across all 11
    for (const id of P6_MASS_BUFF_SPELL_IDS) {
      const spec = P6_MASS_BUFF_SPECS[id];
      const ext = validateP6Metamagic(["extend-spell", "persistent-spell"], spec, "extend-spell");
      const per = validateP6Metamagic(["extend-spell", "persistent-spell"], spec, "persistent-spell");
      expect(ext.ok).toBe(id !== "rage");
      expect(per.ok).toBe(false);
    }

    // 2. DMM Estender em Clérigo com `virtue`: dobra 10 -> 20 rodadas, ainda 1 PV temp, gasta 2 Expulsar
    const cleric = makePreparedCaster({
      id: "clr-dmm",
      name: "Clérigo DMM",
      listId: "cleric",
      caster: "divine",
      spellAbility: "wis",
      casterLevel: 12,
      maxCircle: 6,
      feats: ["extend-spell", "divine-metamagic"],
      turnUndeadRemaining: 5,
      divineMetamagicFeatId: "extend-spell",
      entries: [entry("e-v", "virtue", "cleric", 0)],
    });
    const stClr = makeState([cleric]);
    const pDmm = planP6MassBuffCast(stClr, {
      actionId: "dmm-virt",
      stateRevision: 1,
      actorId: cleric.id,
      spellId: "virtue",
      origin: {
        preparedEntryId: "e-v",
        metamagic: { featId: "extend-spell", paidWithDmm: true },
      },
      targeting: { targetId: cleric.id },
    });
    expect(pDmm.ok).toBe(true);
    if (!pDmm.ok) return;
    expect(pDmm.plan.duration.durationRounds).toBe(20);
    expect(pDmm.plan.origin.turnUndeadCost).toBe(2);

    const rDmm = resolveP6MassBuffCast(stClr, pDmm.plan);
    expect(rDmm.tempHpGrants[0]!.amount).toBe(1); // Estender JAMAIS dobra PV temp!
    const nextClr = applyP6ResolutionToCombatState(stClr, rDmm);
    expect(nextClr.combatants[0]!.turnUndeadRemaining).toBe(3);

    // 3. Bardo aplicando Estender Magia espontaneamente em `good-hope`: exige espaço 4º círculo e ação de rodada completa!
    const bard = makeSpontaneousCaster({
      id: "bard-ext",
      name: "Bardo Estender",
      listId: "bard",
      casterLevel: 10,
      maxCircle: 4,
      knownSpellIds: ["good-hope", "rage"],
      slotsByCircle: { 2: 2, 3: 2, 4: 1 },
      feats: ["extend-spell"],
    });
    const stBard = makeState([bard]);
    const pSpont = planP6MassBuffCast(stBard, {
      actionId: "spont-ext-gh",
      stateRevision: 1,
      actorId: bard.id,
      spellId: "good-hope",
      origin: {
        spontaneousListId: "bard",
        metamagic: { featId: "extend-spell", paidWithDmm: false },
      },
      targeting: { targetIds: [bard.id] },
    });
    expect(pSpont.ok).toBe(true);
    if (!pSpont.ok) return;
    expect(pSpont.plan.origin.slotCircle).toBe(4);
    expect(pSpont.plan.origin.effectiveSpellLevelForDc).toBe(3); // CD permanece no círculo nativo!
    expect(pSpont.plan.origin.castingTimeKind).toBe("full-round");
    expect(pSpont.plan.duration.durationRounds).toBe(200); // 2 * 100

    // Se Bardo já usou movimento no turno, rodada completa espontânea é bloqueada!
    bard.usedMove = true;
    const blockedFull = preflightP6MassBuffCast(stBard, {
      actionId: "spont-ext-gh-moved",
      stateRevision: 1,
      actorId: bard.id,
      spellId: "good-hope",
      origin: {
        spontaneousListId: "bard",
        metamagic: { featId: "extend-spell", paidWithDmm: false },
      },
      targeting: { targetIds: [bard.id] },
    });
    expect(blockedFull.ok).toBe(false);
    if (!blockedFull.ok) expect(blockedFull.code).toBe("ILLEGAL_ACTION_STATE");
  });

  test("impedimentos (Silêncio, Campo Antimagia, Fúria, Surdez 20% sem pré-rolagem) e privacidade de percepção no cone", () => {
    const adapter = createP6MassBuffsAdapter();
    const wiz = makePreparedCaster({
      id: "wiz",
      name: "Mago",
      listId: "wizard",
      caster: "arcane",
      spellAbility: "int",
      casterLevel: 10,
      maxCircle: 6,
      position: { x: 5, y: 5 },
      entries: [
        entry("e-cd", "crushing-despair", "wizard", 4),
        entry("e-hg", "heroism-greater", "wizard", 6),
      ],
    });
    const hiddenFoe = makeEnemy("hidden-foe", 7, 5);
    const state = makeState([wiz, hiddenFoe]);

    // 1. Alvo direto não percebido retorna erro genérico idêntico a alvo inexistente (zero oráculo!)
    const unperceivedDirect = adapter.preflight(state, {
      actionId: "unperc-1",
      stateRevision: 1,
      actorId: wiz.id,
      spellId: "heroism-greater",
      origin: { preparedEntryId: "e-hg" },
      targeting: {
        targetId: hiddenFoe.id,
        perception: {
          verifiedByHost: true,
          viewerActorId: wiz.id,
          perceivedCombatantIds: [wiz.id],
        },
      },
    });
    const nonexistentDirect = adapter.preflight(state, {
      actionId: "nonexist-1",
      stateRevision: 1,
      actorId: wiz.id,
      spellId: "heroism-greater",
      origin: { preparedEntryId: "e-hg" },
      targeting: {
        targetId: "does-not-exist",
        perception: {
          verifiedByHost: true,
          viewerActorId: wiz.id,
          perceivedCombatantIds: [wiz.id],
        },
      },
    });
    expect(unperceivedDirect.ok).toBe(false);
    expect(nonexistentDirect.ok).toBe(false);
    if (!unperceivedDirect.ok && !nonexistentDirect.ok) {
      expect(unperceivedDirect.errorPt).toBe(P6_GENERIC_UNPERCEIVED_TARGET_ERROR);
      expect(nonexistentDirect.errorPt).toBe(P6_GENERIC_UNPERCEIVED_TARGET_ERROR);
    }

    // 2. Cone `crushing-despair` sobre inimigo invisível: projeção de jogador não vaza alvo, rolagem nem evento!
    const conePlan = adapter.plan(state, {
      actionId: "cone-hidden",
      stateRevision: 1,
      actorId: wiz.id,
      spellId: "crushing-despair",
      origin: { preparedEntryId: "e-cd" },
      targeting: {
        focusPosition: { x: 10, y: 5 },
        perception: {
          verifiedByHost: true,
          viewerActorId: wiz.id,
          perceivedCombatantIds: [wiz.id],
        },
      },
    });
    expect(conePlan.ok).toBe(true);
    if (!conePlan.ok) return;

    const playerPlan = adapter.projectPlan(conePlan.plan, "player");
    const gmPlan = adapter.projectPlan(conePlan.plan, "gm");
    expect(playerPlan.visibleTargets).toHaveLength(0);
    expect(playerPlan.requiredRolls).toHaveLength(0);
    expect(playerPlan.hasOnlyHiddenPendingRolls).toBe(true);
    expect(gmPlan.visibleTargets).toHaveLength(1);
    expect(gmPlan.hiddenTargetCount).toBe(1);

    // Falha fechada sem outcome da rolagem obrigatória (jamais gasta slot!)
    const missingRoll = adapter.resolve(state, conePlan.plan, []);
    expect(missingRoll.status).toBe("rejected");
    expect(missingRoll.errorCode).toBe("MISSING_ROLL_OUTCOME");
    expect(missingRoll.shouldSpendSlot).toBe(false);

    // Resolvido no host com outcome autoritativo -> jogador não vê o alvo oculto; GM vê tudo!
    const resolvedHidden = adapter.resolve(state, conePlan.plan, [
      {
        rollId: "save:cone-hidden:hidden-foe",
        rollSourceId: "host-roll-1",
        naturalRoll: 4,
        total: 7,
        passed: false,
      },
    ]);
    const playerRes = adapter.projectResolution(resolvedHidden, "player");
    const gmRes = adapter.projectResolution(resolvedHidden, "gm");
    expect(playerRes.visibleTargetOutcomes).toHaveLength(0);
    expect(playerRes.events.some((e) => e.targetId === "hidden-foe")).toBe(false);
    expect(gmRes.visibleTargetOutcomes).toHaveLength(1);
    expect(gmRes.hiddenOutcomeCount).toBe(1);

    // 3. Surdez gera gate d100 (20% falha): rolagem 15 falha e CONSOME slot sem aplicar efeitos!
    const deafState = structuredClone(state);
    deafState.combatants[0]!.conditions = ["deafened"];
    const deafPlan = adapter.plan(deafState, {
      actionId: "deaf-cast",
      stateRevision: 2,
      actorId: wiz.id,
      spellId: "heroism-greater",
      origin: { preparedEntryId: "e-hg" },
      targeting: { targetId: wiz.id },
    });
    expect(deafPlan.ok).toBe(true);
    if (!deafPlan.ok) return;
    expect(deafPlan.plan.requiredRolls[0]!.kind).toBe("verbal-deafness");

    const deafFailed = adapter.resolve(deafState, deafPlan.plan, [
      {
        rollId: `deaf:deaf-cast:${wiz.id}`,
        rollSourceId: "deaf-r1",
        naturalRoll: 15,
        total: 15,
        passed: false,
      },
    ]);
    expect(deafFailed.status).toBe("spell-failed-deafness");
    expect(deafFailed.shouldSpendSlot).toBe(true);
    expect(deafFailed.activeEffectsToApply).toHaveLength(0);

    // 4. Conjurador sob magia `rage` é bloqueado de conjurar (`BLOCKED_BY_RAGE`)
    const ragingWizState = structuredClone(state);
    ragingWizState.combatants[0]!.activeEffects = [
      {
        id: "r1",
        effectSpecId: "spell:rage",
        appliedRound: 1,
        remainingRounds: null,
        durationKind: "concentration",
        conditions: [],
        acBonus: -2,
      },
    ];
    const blockedByRage = adapter.preflight(ragingWizState, {
      actionId: "rage-cast-block",
      stateRevision: 3,
      actorId: wiz.id,
      spellId: "heroism-greater",
      origin: { preparedEntryId: "e-hg" },
      targeting: { targetId: wiz.id },
    });
    expect(blockedByRage.ok).toBe(false);
    if (!blockedByRage.ok) expect(blockedByRage.code).toBe("BLOCKED_BY_RAGE");

    // 5. Determinismo de fingerprint e bloqueio de ação duplicada
    const fpA = adapter.plan(state, {
      actionId: "det-1",
      stateRevision: 9,
      actorId: wiz.id,
      spellId: "heroism-greater",
      origin: { preparedEntryId: "e-hg" },
      targeting: { targetId: wiz.id },
    });
    const fpB = adapter.plan(state, {
      actionId: "det-1",
      stateRevision: 9,
      actorId: wiz.id,
      spellId: "heroism-greater",
      origin: { preparedEntryId: "e-hg" },
      targeting: { targetId: wiz.id },
    });
    expect(fpA.ok && fpB.ok && fpA.plan.replayFingerprint === fpB.plan.replayFingerprint).toBe(true);

    const dup = adapter.preflight(state, {
      actionId: "det-1",
      stateRevision: 9,
      actorId: wiz.id,
      spellId: "heroism-greater",
      origin: { preparedEntryId: "e-hg" },
      targeting: { targetId: wiz.id },
      appliedActionIds: ["det-1"],
    });
    expect(dup.ok).toBe(false);
    if (!dup.ok) expect(dup.code).toBe("DUPLICATE_ACTION");
  });

  test("Silêncio, Campo Antimagia no conjurador, atributo insuficiente, parede/LoE, RM, Imunidade à Magia e descanso longo em concentração", () => {
    const wiz = makePreparedCaster({
      id: "wiz-imp",
      name: "Mago",
      listId: "wizard",
      caster: "arcane",
      spellAbility: "int",
      casterLevel: 12,
      maxCircle: 6,
      position: { x: 5, y: 5 },
      entries: [
        entry("e-cd", "crushing-despair", "wizard", 4),
        entry("e-bsm", "bulls-strength-mass", "wizard", 6),
        entry("e-rage", "rage", "wizard", 3),
      ],
    });
    const foeSr = makeEnemy("foe-sr", 7, 5);
    foeSr.spellResistance = 22;
    const foeImmune = makeEnemy("foe-imm", 8, 5);
    foeImmune.activeEffects = [
      {
        id: "si-1",
        effectSpecId: "spell:spell-immunity",
        appliedRound: 1,
        remainingRounds: 100,
        durationKind: "minutes",
        conditions: [],
        spellImmunitySpellIds: ["crushing-despair"],
      },
    ];
    const allyWall = makeAlly("ally-wall", 8, 5);

    // 1. Silêncio bloqueia todas as 11 (todas têm componente Verbal)
    const silencedState = makeState([wiz, foeSr]);
    silencedState.zones = [
      {
        id: "z-silence",
        kind: "silence",
        cells: ["5,5"],
        origin: { x: 5, y: 5 },
        radiusFeet: 20,
        expiresRound: 11,
        sourceActorId: "enemy-caster",
      },
    ];
    const silRes = preflightP6MassBuffCast(silencedState, {
      actionId: "imp-sil",
      stateRevision: 1,
      actorId: wiz.id,
      spellId: "bulls-strength-mass",
      origin: { preparedEntryId: "e-bsm" },
      targeting: { targetIds: [wiz.id] },
    });
    expect(silRes.ok).toBe(false);
    if (!silRes.ok) expect(silRes.code).toBe("BLOCKED_BY_SILENCE");

    // 2. Campo Antimagia sobre o conjurador bloqueia conjuração
    const amfWiz = structuredClone(wiz);
    amfWiz.activeEffects = [
      {
        id: "amf-self",
        effectSpecId: "spell:antimagic-field",
        appliedRound: 1,
        remainingRounds: 100,
        durationKind: "minutes",
        conditions: [],
        antimagicFieldRadiusFeet: 10,
      },
    ];
    const amfState = makeState([amfWiz, foeSr]);
    const amfRes = preflightP6MassBuffCast(amfState, {
      actionId: "imp-amf",
      stateRevision: 1,
      actorId: wiz.id,
      spellId: "bulls-strength-mass",
      origin: { preparedEntryId: "e-bsm" },
      targeting: { targetIds: [wiz.id] },
    });
    expect(amfRes.ok).toBe(false);
    if (!amfRes.ok) expect(amfRes.code).toBe("BLOCKED_BY_ANTIMAGIC");

    // 3. Atributo de conjuração insuficiente (INT 15 < 16 para 6º círculo)
    const lowIntWiz = structuredClone(wiz);
    lowIntWiz.abilities.int = 15;
    const lowIntState = makeState([lowIntWiz, foeSr]);
    const lowIntRes = preflightP6MassBuffCast(lowIntState, {
      actionId: "imp-lowint",
      stateRevision: 1,
      actorId: wiz.id,
      spellId: "bulls-strength-mass",
      origin: { preparedEntryId: "e-bsm" },
      targeting: { targetIds: [wiz.id] },
    });
    expect(lowIntRes.ok).toBe(false);
    if (!lowIntRes.ok) expect(lowIntRes.code).toBe("ABILITY_SCORE_TOO_LOW");

    // 4. Parede bloqueando LoS/LoE rejeita alvo atrás do muro
    const walledMap: ArenaMap = { width: 20, height: 20, walls: ["6,5", "6,4", "6,6"] };
    const walledRes = preflightP6MassBuffCast(makeState([wiz, allyWall], walledMap), {
      actionId: "imp-wall",
      stateRevision: 1,
      actorId: wiz.id,
      spellId: "bulls-strength-mass",
      origin: { preparedEntryId: "e-bsm" },
      targeting: { targetIds: [allyWall.id] },
    });
    expect(walledRes.ok).toBe(false);
    if (!walledRes.ok) expect(walledRes.code).toBe("NO_LINE_OF_SIGHT_OR_EFFECT");

    // 5. RM e Imunidade à Magia no cone `crushing-despair`
    const srState = makeState([wiz, foeSr, foeImmune]);
    const srPlan = planP6MassBuffCast(srState, {
      actionId: "imp-sr",
      stateRevision: 1,
      actorId: wiz.id,
      spellId: "crushing-despair",
      origin: { preparedEntryId: "e-cd" },
      targeting: { focusPosition: { x: 10, y: 5 } },
    });
    expect(srPlan.ok).toBe(true);
    if (!srPlan.ok) return;
    expect(srPlan.plan.targets.find((t) => t.targetId === "foe-imm")?.status).toBe(
      "immune-spell-immunity",
    );
    expect(srPlan.plan.requiredRolls.some((r) => r.kind === "spell-resistance" && r.targetId === "foe-sr")).toBe(true);

    // RM bloqueia foe-sr (total 18 < 22) -> nem sequer precisa de TR e não aplica efeito!
    const srBlocked = resolveP6MassBuffCast(srState, srPlan.plan, [
      { rollId: "sr:imp-sr:foe-sr", rollSourceId: "sr-fail-1", naturalRoll: 6, total: 18, passed: false },
    ]);
    expect(srBlocked.targetOutcomes.find((o) => o.targetId === "foe-sr")?.outcome).toBe("resisted-sr");
    expect(srBlocked.targetOutcomes.find((o) => o.targetId === "foe-imm")?.outcome).toBe("immune");
    expect(srBlocked.activeEffectsToApply).toHaveLength(0);

    // 6. Descanso longo encerra concentração de `rage` sem aplicar fadiga
    const rageAlly = makeAlly("rage-ally", 6, 5);
    const rageSt = makeState([wiz, rageAlly]);
    const pRage = planP6MassBuffCast(rageSt, {
      actionId: "imp-rage-lr",
      stateRevision: 1,
      actorId: wiz.id,
      spellId: "rage",
      origin: { preparedEntryId: "e-rage" },
      targeting: { targetIds: [rageAlly.id] },
    });
    expect(pRage.ok).toBe(true);
    if (!pRage.ok) return;
    const rRage = resolveP6MassBuffCast(rageSt, pRage.plan);
    const afterRage = applyP6ResolutionToCombatState(rageSt, rRage);
    const targetAfter = afterRage.combatants.find((c) => c.id === rageAlly.id)!;
    const lr = advanceP6CombatantGameTime(targetAfter, 8 * 3600, {
      isLongRest: true,
      conAdjustments: rRage.conHpAdjustments,
    });
    expect(lr.expired.some((e) => e.effectSpecId === "spell:rage")).toBe(true);
    expect(targetAfter.maxHp).toBe(rageAlly.maxHp);
    expect(hasCondition(targetAfter, "fatigued")).toBe(false);
  });
});
