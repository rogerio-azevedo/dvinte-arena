// @vitest-environment jsdom
import { describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { ActionBar } from "@/components/arena/ActionBar";
import { SceneBuffPanel } from "@/components/gm-campaign/SceneBuffPanel";
import { resolveCompendiumEntry } from "@/lib/data/compendium/query";
import { combatantFromBuild } from "@/lib/game/build-character";
import { effectiveSaveBreakdownDetailed, immunityReasonForSave } from "@/lib/rules/checks";
import { applyDamage } from "@/lib/rules/conditions";
import {
  applyAction,
  getLegalActions,
  resolvePreparedSceneBuff,
  startCombat,
} from "@/lib/rules/combat/engine";
import { makeCombatant } from "@/lib/rules/combat/factory";
import { projectEffectiveSheetView } from "@/lib/rules/effective-sheet";
import { magicCircleEvilBonus } from "@/lib/rules/combat/monster-specials";
import { combatantAcFast } from "@/lib/rules/stat-breakdowns";
import type {
  Alignment,
  ArenaMap,
  CharacterBuild,
  CombatState,
  Combatant,
  HeroVitals,
} from "@/lib/rules/types";
import { getSpell } from "../catalog";
import { P6_DEFENSE_SPELL_COVERAGE_MATRIX, getSpellCoverage } from "../coverage-matrix";
import { validateDurationMetamagic, validateSceneBuffEntry } from "../metamagic";
import { hasSpellImmunityAgainst } from "../p1a-rules";
import {
  computeP2SpellConcealment,
  hasProtectionFromEvilMentalSuppression,
  isImmuneToMindAffecting,
} from "../p2-rules";
import {
  P6_DEFENSE_RUNTIME_SPELL_IDS,
  canonicalizeSpellId,
  getHonestCatalogSupportForSpell,
  isSpellCastActionExecutable,
  isSpellRuntimeExecutable,
} from "../runtime-contract";

const OPEN_MAP: ArenaMap = { width: 24, height: 16, walls: [] };
const HIGH_STATS = { str: 14, dex: 14, con: 14, int: 24, wis: 24, cha: 22 };
const BASE_UNIT_ABILITIES = { str: 14, dex: 14, con: 14, int: 10, wis: 10, cha: 10 };

function makeUnit(input: {
  id: string;
  name: string;
  team: "party" | "monsters";
  position: { x: number; y: number };
  hp: number;
  level?: number;
  alignment?: Alignment;
  saves?: { fort: number; ref: number; will: number };
  attacks?: Combatant["attacks"];
  deflectionAc?: number;
  resistanceSave?: number;
  spellResistance?: number;
  activeEffects?: Combatant["activeEffects"];
  ownerId?: string;
}): Combatant {
  const unit = makeCombatant({
    id: input.id,
    name: input.name,
    team: input.team,
    position: input.position,
    hp: input.hp,
    abilities: BASE_UNIT_ABILITIES,
    bab: input.level ?? 12,
    attacks: input.attacks ?? [],
    speed: 30,
    level: input.level ?? 12,
    hitDiceCount: input.level ?? 12,
    ...(input.deflectionAc !== undefined ? { deflection: input.deflectionAc } : {}),
    ...(input.spellResistance !== undefined ? { spellResistance: input.spellResistance } : {}),
    ...(input.ownerId ? { ownerId: input.ownerId } : {}),
  });
  if (input.saves) unit.saves = { ...input.saves };
  if (input.alignment) unit.alignment = input.alignment;
  if (input.resistanceSave !== undefined) {
    unit.activeEffects = [
      ...(unit.activeEffects ?? []),
      {
        id: `eff-cloak-res-${unit.id}`,
        effectSpecId: "item:cloak-of-resistance",
        sourceActorId: unit.id,
        appliedRound: 1,
        remainingRounds: 999,
        durationRounds: 999,
        sourceLabel: "Item",
        conditions: [],
        label: `Capa de Resistência +${input.resistanceSave}`,
        saveBonus: input.resistanceSave,
        bonusType: "resistance",
      },
    ];
  }
  if (input.activeEffects) unit.activeEffects = [...(unit.activeEffects ?? []), ...input.activeEffects];
  return unit;
}

function makeCasterBuild(input: {
  id: string;
  name: string;
  classId: string;
  level?: number;
  alignment?: Alignment;
  deityId?: string;
  domains?: string[];
  preparedSpells?: Record<string, string[]>;
  domainPreparedSpells?: Record<string, string>;
  feats?: string[];
  divineMetamagicFeatId?: string;
  ownerId?: string;
}): CharacterBuild {
  return {
    id: input.id,
    name: input.name,
    raceId: "human",
    classId: input.classId,
    level: input.level ?? 16,
    alignment: input.alignment ?? "LB",
    deityId:
      input.deityId !== undefined
        ? input.deityId
        : input.classId === "cleric"
          ? "pelor"
          : undefined,
    domains:
      input.domains !== undefined
        ? input.domains
        : input.classId === "cleric"
          ? ["domain:sun", "domain:protection"]
          : undefined,
    baseScores: HIGH_STATS,
    levelScores: { wis: 0, int: 0 },
    skillRanks: { concentration: 18 },
    feats: input.feats ?? ["toughness", "extend-spell"],
    ...(input.divineMetamagicFeatId ? { divineMetamagicFeatId: input.divineMetamagicFeatId } : {}),
    weaponId: "longsword",
    armorId: null,
    shieldId: null,
    spells: [],
    xp: 120000,
    goldCp: 0,
    ownerId: input.ownerId ?? "p6-defense-tester",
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
  const combatants = state.combatants.map((c) =>
    c.id === actorId
      ? {
          ...c,
          usedStandard: false,
          usedMove: false,
          usedFullRound: false,
          swiftUsed: false,
          fiveFootStepUsed: false,
          movedThisTurn: false,
          moveLockedAfterStandard: false,
          standardSpentByMove: false,
        }
      : c,
  );
  return { ...state, combatants, turnIndex: idx };
}

describe("P6-DEFESA — Contrato runtime, aliases, honestidade de badges e exclusões", () => {
  test("registra exatamente os 10 IDs P6-DEFESA em runtime, mantém selo honesto `reference` e exclui Globes/custo/exploração", () => {
    expect(P6_DEFENSE_RUNTIME_SPELL_IDS).toHaveLength(10);
    expect(Object.keys(P6_DEFENSE_SPELL_COVERAGE_MATRIX)).toHaveLength(10);

    for (const id of P6_DEFENSE_RUNTIME_SPELL_IDS) {
      expect(isSpellRuntimeExecutable(id)).toBe(true);
      expect(isSpellCastActionExecutable(id)).toBe(true);
      expect(getHonestCatalogSupportForSpell(id)).toBe("reference");
      const def = getSpell(id);
      const comp = resolveCompendiumEntry(id, "spell");
      expect(comp.kind).toBe("spell");
      expect(def.name).toBe(comp.namePt);
      expect(comp.support).toBe("reference");
      expect(getSpellCoverage(id)?.route).toBe("spell-effects");
    }

    // Aliases PT/EN canônicos
    expect(canonicalizeSpellId("protecao-contra-flechas")).toBe("protection-from-arrows");
    expect(canonicalizeSpellId("escudo-entropico")).toBe("entropic-shield");
    expect(canonicalizeSpellId("protecao-contra-o-caos")).toBe("protection-from-chaos");
    expect(canonicalizeSpellId("protecao-contra-o-bem")).toBe("protection-from-good");
    expect(canonicalizeSpellId("protecao-contra-a-ordem")).toBe("protection-from-law");
    expect(canonicalizeSpellId("circulo-magico-contra-o-caos")).toBe("magic-circle-against-chaos");
    expect(canonicalizeSpellId("circulo-magico-contra-o-bem")).toBe("magic-circle-against-good");
    expect(canonicalizeSpellId("circulo-magico-contra-a-lei")).toBe("magic-circle-against-law");
    expect(canonicalizeSpellId("greater-spell-immunity")).toBe("spell-immunity-greater");
    expect(canonicalizeSpellId("imunidade-a-magia-maior")).toBe("spell-immunity-greater");
    expect(canonicalizeSpellId("mente-em-branco")).toBe("mind-blank");

    // 2 Globes mantidos em reference (sem ledger castSequence/Heighten), + excluídos
    for (const excluded of [
      "globe-of-invulnerability-lesser",
      "globe-of-invulnerability",
      "protection-from-spells",
      "endure-elements",
    ]) {
      expect(isSpellRuntimeExecutable(excluded)).toBe(false);
      expect(isSpellCastActionExecutable(excluded)).toBe(false);
    }
    // `spell-immunity` permanece P1A (`partial`)
    expect(getHonestCatalogSupportForSpell("spell-immunity")).toBe("partial");

    // Persistent Spell: apenas `entropic-shield` (alcance Pessoal, não-descarregável)
    const metaFeats = ["extend-spell", "persistent-spell"] as const;
    expect(validateDurationMetamagic(metaFeats, "entropic-shield", "persistent-spell")).toBeNull();
    expect(validateDurationMetamagic(metaFeats, "mind-blank", "persistent-spell")).toBeTruthy();
    expect(validateDurationMetamagic(metaFeats, "protection-from-arrows", "persistent-spell")).toBeTruthy();
    expect(validateDurationMetamagic(metaFeats, "protection-from-chaos", "persistent-spell")).toBeTruthy();
  });
});

describe("P6-DEFESA — Protection From Arrows (RD 10/mágico apenas armas à distância não-mágicas)", () => {
  test("aplica RD 10/mágico exclusivamente a armas à distância não-mágicas, limita reserva a 100 PV, respeita RD inata >= 10 e descarrega ao zerar", () => {
    const wizardBuild = makeCasterBuild({
      id: "wiz-pfa",
      name: "Elminster",
      classId: "wizard",
      level: 12,
      preparedSpells: { "wizard:2": ["protection-from-arrows"] },
    });
    const wizard = combatantFromBuild(wizardBuild, { x: 2, y: 2 });
    const ally = makeUnit({
      id: "ally-pfa",
      name: "Batedor",
      team: "party",
      position: { x: 3, y: 2 },
      hp: 120,
    });
    const foe = makeUnit({
      id: "foe-pfa",
      name: "Arqueiro",
      team: "monsters",
      position: { x: 8, y: 2 },
      hp: 80,
    });

    let state = startCombat({ map: OPEN_MAP, party: [wizard, ally], monsters: [foe], seed: 101 });
    state = forceTurn(state, wizard.id);

    const pfaEntry = state.combatants
      .find((c) => c.id === wizard.id)!
      .preparedEntries!.find((e) => e.spellId === "protection-from-arrows")!;
    state = applyAction(state, {
      type: "cast",
      actorId: wizard.id,
      targetId: ally.id,
      spellId: "protection-from-arrows",
      preparedEntryId: pfaEntry.entryId,
    });

    // Slot exato gasto
    const wizAfter = state.combatants.find((c) => c.id === wizard.id)!;
    expect(wizAfter.preparedEntries!.find((e) => e.entryId === pfaEntry.entryId)!.spent).toBe(true);

    // Reserva capada em 100 PV (NC 12 × 10 = 120 -> teto 100)
    const allyAfter = state.combatants.find((c) => c.id === ally.id)!;
    const pfaEff = allyAfter.activeEffects!.find((e) => e.effectSpecId === "spell:protection-from-arrows")!;
    expect(pfaEff).toBeDefined();
    expect(pfaEff.damageReductionEffect).toEqual({
      amount: 10,
      bypass: "magic",
      remainingAbsorption: 100,
      maxAbsorption: 100,
      scope: "ranged-weapons-only",
    });

    // Live Sheet exibe escopo restrito
    const sheet = projectEffectiveSheetView({
      build: makeCasterBuild({ id: ally.id, name: ally.name, classId: "fighter", level: 10 }),
      combatant: allyAfter,
      combat: state,
      context: "arena-local",
      viewerRole: "owner",
    });
    expect(
      sheet.activeEffects.some((ef) => ef.descriptionPt.includes("apenas armas à distância não-mágicas")),
    ).toBe(true);

    // 1) Flecha não-mágica (ranged, magical: false) de 14 dano -> reduz 10 (sofre 4), reserva 100 -> 90
    const dealtArrow = applyDamage(allyAfter, 14, {
      damageType: "piercing",
      attackKind: "ranged",
      magical: false,
    });
    expect(dealtArrow).toBe(4);
    expect(
      allyAfter.activeEffects!.find((e) => e.effectSpecId === "spell:protection-from-arrows")!
        .damageReductionEffect!.remainingAbsorption,
    ).toBe(90);

    // 2) Espada corpo a corpo não-mágica (melee) -> NÃO aplica RD e NÃO drena reserva
    const dealtMelee = applyDamage(allyAfter, 14, {
      damageType: "slashing",
      attackKind: "melee",
      magical: false,
    });
    expect(dealtMelee).toBe(14);
    expect(
      allyAfter.activeEffects!.find((e) => e.effectSpecId === "spell:protection-from-arrows")!
        .damageReductionEffect!.remainingAbsorption,
    ).toBe(90);

    // 3) Flecha mágica (+1) -> supera RD/mágico, NÃO reduz e NÃO drena reserva
    const dealtMagicArrow = applyDamage(allyAfter, 14, {
      damageType: "piercing",
      attackKind: "ranged",
      magical: true,
    });
    expect(dealtMagicArrow).toBe(14);
    expect(
      allyAfter.activeEffects!.find((e) => e.effectSpecId === "spell:protection-from-arrows")!
        .damageReductionEffect!.remainingAbsorption,
    ).toBe(90);

    // 4) Raio mágico (ranged-touch, cold) -> NÃO é arma à distância, NÃO aplica RD e NÃO drena reserva
    const dealtRay = applyDamage(allyAfter, 14, {
      damageType: "cold",
      attackKind: "ranged-touch",
      magical: true,
    });
    expect(dealtRay).toBe(14);
    expect(
      allyAfter.activeEffects!.find((e) => e.effectSpecId === "spell:protection-from-arrows")!
        .damageReductionEffect!.remainingAbsorption,
    ).toBe(90);

    // 5) RD inata >= 10 (ex.: RD 10/adamante) vence empate SEM drenar a reserva finita da magia
    allyAfter.damageReduction = 10;
    allyAfter.damageReductionBypass = "adamantine";
    const dealtTie = applyDamage(allyAfter, 15, {
      damageType: "piercing",
      attackKind: "ranged",
      magical: false,
    });
    expect(dealtTie).toBe(5);
    expect(
      allyAfter.activeEffects!.find((e) => e.effectSpecId === "spell:protection-from-arrows")!
        .damageReductionEffect!.remainingAbsorption,
    ).toBe(90);
    allyAfter.damageReduction = 0;
    allyAfter.damageReductionBypass = undefined;

    // 6) Drenar os 90 PV restantes descarrega o efeito imediatamente
    for (let i = 0; i < 9; i += 1) {
      applyDamage(allyAfter, 12, { damageType: "piercing", attackKind: "ranged", magical: false });
    }
    expect(
      allyAfter.activeEffects!.some((e) => e.effectSpecId === "spell:protection-from-arrows"),
    ).toBe(false);
  });
});

describe("P6-DEFESA — Entropic Shield (20% abjuração em ataques à distância com jogada de ataque)", () => {
  test("aplica 20% em ataques à distância/raios mesmo sob Visão da Verdade/Blindsight, ignora corpo a corpo/Mísseis Mágicos e funciona em pré-buff Persistente", () => {
    const clericBuild = makeCasterBuild({
      id: "clr-entropic",
      name: "Clérigo Entrópico",
      classId: "cleric",
      level: 10,
      preparedSpells: { "cleric:1": ["entropic-shield"] },
      feats: ["extend-spell", "persistent-spell", "divine-metamagic"],
      divineMetamagicFeatId: "persistent-spell",
    });
    const cleric = combatantFromBuild(clericBuild, { x: 2, y: 2 });
    const archer = makeUnit({
      id: "foe-archer",
      name: "Atirador",
      team: "monsters",
      position: { x: 8, y: 2 },
      hp: 80,
      attacks: [
        {
          id: "longbow",
          name: "Arco Longo",
          kind: "ranged",
          damage: "1d8",
          damageType: "piercing",
          critRange: 20,
          critMultiplier: 3,
          rangeIncrement: 100,
          reachFeet: 100,
          attackBonus: 25,
          damageBonus: 2,
        },
      ],
      activeEffects: [
        {
          id: "eff-ts",
          effectSpecId: "spell:true-seeing",
          sourceActorId: "foe-archer",
          appliedRound: 1,
          remainingRounds: 10,
          durationRounds: 10,
          sourceLabel: "Magia",
          conditions: [],
          label: "Visão da Verdade",
        },
      ],
    });

    let state = startCombat({ map: OPEN_MAP, party: [cleric], monsters: [archer], seed: 202 });
    state = forceTurn(state, cleric.id);

    // Pessoal apenas: outro alvo não é legal
    const legal = getLegalActions(state, cleric.id).filter(
      (a) => a.type === "cast" && a.spellId === "entropic-shield",
    );
    expect(legal.every((a) => a.targetId === cleric.id)).toBe(true);

    const entry = state.combatants
      .find((c) => c.id === cleric.id)!
      .preparedEntries!.find((e) => e.spellId === "entropic-shield")!;
    state = applyAction(state, {
      type: "cast",
      actorId: cleric.id,
      targetId: cleric.id,
      spellId: "entropic-shield",
      preparedEntryId: entry.entryId,
    });

    const clrAfter = state.combatants.find((c) => c.id === cleric.id)!;
    const foeNow = state.combatants.find((c) => c.id === archer.id)!;

    // 20% por abjuração mesmo com Visão da Verdade + Blindsight no atacante!
    const rangedRes = computeP2SpellConcealment(state, foeNow, clrAfter, {
      attackerHasBlindsight: true,
      isRangedAttackRoll: true,
    });
    expect(rangedRes.percent).toBe(20);
    expect(rangedRes.fromAbjuration).toBe(true);

    // Corpo a corpo: 0%
    const meleeRes = computeP2SpellConcealment(state, foeNow, clrAfter, {
      isRangedAttackRoll: false,
    });
    expect(meleeRes.percent).toBe(0);

    // Sobreposição sem somar com Deslocamento (50%, não 70%)
    const clrWithDisp: Combatant = {
      ...clrAfter,
      activeEffects: [
        ...(clrAfter.activeEffects ?? []),
        {
          id: "eff-disp",
          effectSpecId: "spell:displacement",
          sourceActorId: cleric.id,
          appliedRound: 1,
          remainingRounds: 5,
          durationRounds: 5,
          sourceLabel: "Magia",
          conditions: [],
          label: "Deslocamento",
          concealmentPercent: 50,
        },
      ],
    };
    const overlapRes = computeP2SpellConcealment(state, { ...foeNow, activeEffects: [] }, clrWithDisp, {
      isRangedAttackRoll: true,
    });
    expect(overlapRes.percent).toBe(50);

    // Ataque à distância real no motor rola d% contra Escudo Entrópico (testa seeds até observar erro por abjuração 20%)
    let sawEntropicMiss = false;
    let sawEntropicCheck = false;
    let sampleMessages: string[] = [];
    for (let seed = 1; seed <= 80 && !sawEntropicMiss; seed += 1) {
      let s2 = startCombat({
        map: OPEN_MAP,
        party: [structuredClone(clrAfter)],
        monsters: [structuredClone(foeNow)],
        seed,
      });
      s2 = forceTurn(s2, archer.id);
      s2 = applyAction(s2, {
        type: "attack",
        actorId: archer.id,
        targetId: cleric.id,
        attackId: "longbow",
      });
      if (seed === 1) sampleMessages = s2.log.map((e) => `${e.type}:${e.message}`);
      if (s2.log.some((e) => e.message.includes("Escudo Entrópico"))) sawEntropicCheck = true;
      if (s2.log.some((e) => e.type === "miss" && e.message.includes("Escudo Entrópico"))) {
        sawEntropicMiss = true;
      }
    }
    expect(sawEntropicCheck, `sample log: ${sampleMessages.join(" | ")}`).toBe(true);
    expect(sawEntropicMiss, `sample log: ${sampleMessages.join(" | ")}`).toBe(true);

    // Exploração: `resolvePreparedSceneBuff` com Metamagia Divina Persistente (24 h = 14400 rodadas)
    const sceneCleric = combatantFromBuild(clericBuild, { x: 1, y: 1 });
    const sceneEntry = sceneCleric.preparedEntries!.find((e) => e.spellId === "entropic-shield")!;
    expect(validateSceneBuffEntry(sceneCleric, sceneEntry)).toBeNull();
    const res = resolvePreparedSceneBuff({
      party: [sceneCleric],
      map: OPEN_MAP,
      seed: 1,
      elapsedRounds: 0,
      actorId: sceneCleric.id,
      targetId: sceneCleric.id,
      preparedEntryId: sceneEntry.entryId,
      metamagic: { featId: "persistent-spell", paidWithDmm: true },
    });
    const persisted = res.party[0]!.activeEffects!.find(
      (e) => e.effectSpecId === "spell:entropic-shield",
    )!;
    expect(persisted.durationRounds).toBe(14400);
  });
});

describe("P6-DEFESA — Proteções e Círculos Mágicos de Tendência (Caos, Bem, Ordem)", () => {
  test("bloqueia Clérigo/divindade de tendência oposta antes de gastar slot, permite Mago LB, aplica +2 CA/TR contextual sem acúmulo e suprime controle mental", () => {
    // 1) Clérigo Caótico (CN) tentando Proteção contra o Caos [lawful] -> bloqueado sem gastar slot
    const chaoticCleric = combatantFromBuild(
      makeCasterBuild({
        id: "clr-cn",
        name: "Clérigo Caótico",
        classId: "cleric",
        level: 10,
        alignment: "CN",
        deityId: "oliddammara",
        domains: ["domain:chaos", "domain:luck"],
        preparedSpells: { "cleric:1": ["protection-from-chaos"] },
      }),
      { x: 2, y: 2 },
    );
    const ally = makeUnit({
      id: "ally-w",
      name: "Aliado",
      team: "party",
      position: { x: 3, y: 2 },
      hp: 80,
      alignment: "N",
    });
    const chaoticFoe = makeUnit({
      id: "foe-cn",
      name: "Inimigo Caótico",
      team: "monsters",
      position: { x: 6, y: 2 },
      hp: 80,
      alignment: "CM",
    });
    const lawfulFoe = makeUnit({
      id: "foe-lm",
      name: "Inimigo Ordeiro",
      team: "monsters",
      position: { x: 6, y: 4 },
      hp: 80,
      alignment: "LM",
    });

    let stBlocked = startCombat({
      map: OPEN_MAP,
      party: [chaoticCleric, ally],
      monsters: [chaoticFoe],
      seed: 303,
    });
    stBlocked = forceTurn(stBlocked, chaoticCleric.id);
    const blockedEntry = stBlocked.combatants
      .find((c) => c.id === chaoticCleric.id)!
      .preparedEntries!.find((e) => e.spellId === "protection-from-chaos")!;
    expect(() =>
      applyAction(stBlocked, {
        type: "cast",
        actorId: chaoticCleric.id,
        targetId: ally.id,
        spellId: "protection-from-chaos",
        preparedEntryId: blockedEntry.entryId,
      }),
    ).toThrow(/descritor|tendência/i);
    expect(
      stBlocked.combatants
        .find((c) => c.id === chaoticCleric.id)!
        .preparedEntries!.find((e) => e.entryId === blockedEntry.entryId)!.spent,
    ).toBe(false);

    // 2) Clérigo Neutro de Pelor (NB) tentando Círculo Mágico contra o Bem [evil] -> bloqueado pela divindade
    const neutralPelorCleric = combatantFromBuild(
      makeCasterBuild({
        id: "clr-pelor",
        name: "Clérigo de Pelor",
        classId: "cleric",
        level: 10,
        alignment: "N",
        deityId: "pelor",
        domains: ["domain:sun", "domain:healing"],
        preparedSpells: { "cleric:3": ["magic-circle-against-good"] },
      }),
      { x: 2, y: 2 },
    );
    let stDeity = startCombat({
      map: OPEN_MAP,
      party: [neutralPelorCleric, ally],
      monsters: [chaoticFoe],
      seed: 304,
    });
    stDeity = forceTurn(stDeity, neutralPelorCleric.id);
    const deityEntry = stDeity.combatants
      .find((c) => c.id === neutralPelorCleric.id)!
      .preparedEntries!.find((e) => e.spellId === "magic-circle-against-good")!;
    expect(() =>
      applyAction(stDeity, {
        type: "cast",
        actorId: neutralPelorCleric.id,
        targetId: ally.id,
        spellId: "magic-circle-against-good",
        preparedEntryId: deityEntry.entryId,
      }),
    ).toThrow(/divindade|Pelor|evil/i);

    // 3) Mago LB conjura Proteção contra o Caos (em si) e Círculo Mágico contra a Ordem (em aliado âncora)
    const wizard = combatantFromBuild(
      makeCasterBuild({
        id: "wiz-ward",
        name: "Mago Abjurador",
        classId: "wizard",
        level: 10,
        alignment: "LB",
        preparedSpells: {
          "wizard:1": ["protection-from-chaos", "protection-from-good"],
          "wizard:3": ["magic-circle-against-law"],
        },
      }),
      { x: 2, y: 2 },
    );
    const allyRing = makeUnit({
      id: "ally-ring",
      name: "Paladino com Anel",
      team: "party",
      position: { x: 3, y: 2 },
      hp: 90,
      alignment: "LB",
      deflectionAc: 2,
      resistanceSave: 2,
    });
    const allyFar = makeUnit({
      id: "ally-far",
      name: "Batedor Distante",
      team: "party",
      position: { x: 10, y: 2 },
      hp: 90,
      alignment: "N",
    });

    let st = startCombat({
      map: OPEN_MAP,
      party: [wizard, allyRing, allyFar],
      monsters: [chaoticFoe, lawfulFoe],
      seed: 305,
    });
    st = forceTurn(st, wizard.id);

    // Mago LB PODE conjurar `protection-from-good` (restrição de descritor aplica-se apenas a Clérigos)
    const legalGood = getLegalActions(st, wizard.id).filter(
      (a) => a.type === "cast" && a.spellId === "protection-from-good",
    );
    expect(legalGood.length).toBeGreaterThan(0);

    // Conjura `protection-from-chaos` no próprio Mago
    const pfcEntry = st.combatants
      .find((c) => c.id === wizard.id)!
      .preparedEntries!.find((e) => e.spellId === "protection-from-chaos")!;
    st = applyAction(st, {
      type: "cast",
      actorId: wizard.id,
      targetId: wizard.id,
      spellId: "protection-from-chaos",
      preparedEntryId: pfcEntry.entryId,
    });

    const wizNow = st.combatants.find((c) => c.id === wizard.id)!;
    const cFoeNow = st.combatants.find((c) => c.id === chaoticFoe.id)!;
    const lFoeNow = st.combatants.find((c) => c.id === lawfulFoe.id)!;

    // +2 deflexão CA e +2 resistência TR vs Caótico; 0 vs Ordeiro
    expect(magicCircleEvilBonus(st, wizNow, cFoeNow)).toBe(2);
    expect(magicCircleEvilBonus(st, wizNow, lFoeNow)).toBe(0);
    const acVsChaotic = combatantAcFast(wizNow, cFoeNow, "normal", 0, { state: st });
    const acVsLawful = combatantAcFast(wizNow, lFoeNow, "normal", 0, { state: st });
    expect(acVsChaotic - acVsLawful).toBe(2);

    // Supressão de controle mental contínuo ativa
    expect(hasProtectionFromEvilMentalSuppression(st, wizNow)).toBe(true);

    // Avança para turno do Mago e conjura Círculo Mágico contra a Ordem sobre `allyRing` (adjacente 5 pés do Mago)
    st = forceTurn(st, wizard.id);
    const mclEntry = st.combatants
      .find((c) => c.id === wizard.id)!
      .preparedEntries!.find((e) => e.spellId === "magic-circle-against-law")!;
    st = applyAction(st, {
      type: "cast",
      actorId: wizard.id,
      targetId: allyRing.id,
      spellId: "magic-circle-against-law",
      preparedEntryId: mclEntry.entryId,
    });

    const wizAura = st.combatants.find((c) => c.id === wizard.id)!;
    const ringAura = st.combatants.find((c) => c.id === allyRing.id)!;
    const farAura = st.combatants.find((c) => c.id === allyFar.id)!;
    const lFoeAura = st.combatants.find((c) => c.id === lawfulFoe.id)!;

    // Mago a 5 pés (<= 10 pés) recebe aura do Círculo contra a Ordem (+2 vs Ordeiro)
    expect(magicCircleEvilBonus(st, wizAura, lFoeAura)).toBe(2);
    // Aliado a 35 pés (> 10 pés) NÃO recebe aura
    expect(magicCircleEvilBonus(st, farAura, lFoeAura)).toBe(0);
    // Paladino que já tem Anel de Proteção +2 (deflexão) e Capa de Resistência +2 NÃO acumula +2 de deflexão nem resistência!
    const acRingVsLawful = combatantAcFast(ringAura, lFoeAura, "normal", 0, { state: st });
    const acRingVsChaotic = combatantAcFast(ringAura, cFoeNow, "normal", 0, { state: st });
    expect(acRingVsLawful).toBe(acRingVsChaotic);
    const saveVsLawful = effectiveSaveBreakdownDetailed(ringAura, "will", {
      source: "spell",
      magicCircleEvilBonus: magicCircleEvilBonus(st, ringAura, lFoeAura),
    });
    const saveBase = effectiveSaveBreakdownDetailed(ringAura, "will", { source: "spell" });
    expect(saveVsLawful.total).toBe(saveBase.total);
  });

  test("Círculo Mágico contra o Caos respeita LoE de AMF na conjuração, degrada em sujeito Colossal, não empilha com Círculo contra o Mal e exibe contextual na Ficha Viva", () => {
    const cleric = combatantFromBuild(
      makeCasterBuild({
        id: "clr-chaos-qa",
        name: "Clérigo da Ordem",
        classId: "cleric",
        level: 13,
        alignment: "LB",
        deityId: "heironeous",
        domains: ["domain:law", "domain:good"],
        preparedSpells: {
          "cleric:3": [
            "magic-circle-against-chaos",
            "magic-circle-against-chaos",
            "magic-circle-against-evil",
          ],
        },
      }),
      { x: 2, y: 2 },
    );
    const ally = makeUnit({
      id: "ally-chaos",
      name: "Escudeiro",
      team: "party",
      position: { x: 4, y: 2 },
      hp: 90,
      alignment: "LB",
    });
    const colossalAlly = makeUnit({
      id: "colossal-ally",
      name: "Titã Aliado",
      team: "party",
      position: { x: 2, y: 3 },
      hp: 200,
      alignment: "N",
    });
    colossalAlly.size = "colossal";
    const amfSource = makeUnit({
      id: "amf-source",
      name: "Portador AMF",
      team: "monsters",
      position: { x: 2, y: 0 },
      hp: 80,
      alignment: "CM",
      activeEffects: [
        {
          id: "amf-blocked-by-wall",
          effectSpecId: "spell:antimagic-field",
          sourceActorId: "amf-source",
          appliedRound: 1,
          remainingRounds: 10,
          durationRounds: 10,
          sourceLabel: "Magia",
          conditions: [],
          label: "Campo Antimagia",
          antimagicFieldRadiusFeet: 10,
        },
      ],
    });
    const chaoticEvilAttacker = makeUnit({
      id: "cm-foe",
      name: "Orc Caótico Maligno",
      team: "monsters",
      position: { x: 8, y: 2 },
      hp: 80,
      alignment: "CM",
      attacks: [
        {
          id: "greataxe",
          name: "Machado Grande",
          kind: "melee",
          damage: "1d12",
          damageType: "slashing",
          critRange: 20,
          critMultiplier: 3,
          rangeIncrement: 0,
          reachFeet: 5,
          attackBonus: 12,
          damageBonus: 4,
        },
      ],
    });

    // Parede em 2,1 bloqueia LoE do AMF (2,0) até o Clérigo (2,2): conjuração de Círculo contra o Caos deve aplicar!
    let state = startCombat({
      map: { ...OPEN_MAP, walls: ["2,1"] },
      party: [cleric, ally, colossalAlly],
      monsters: [amfSource, chaoticEvilAttacker],
      seed: 612,
    });
    state = forceTurn(state, cleric.id);
    const chaosEntries = state.combatants
      .find((c) => c.id === cleric.id)!
      .preparedEntries!.filter((e) => e.spellId === "magic-circle-against-chaos");
    expect(chaosEntries).toHaveLength(2);
    state = applyAction(state, {
      type: "cast",
      actorId: cleric.id,
      targetId: cleric.id,
      spellId: "magic-circle-against-chaos",
      preparedEntryId: chaosEntries[0]!.entryId,
    });
    const clrAfter = state.combatants.find((c) => c.id === cleric.id)!;
    const chaosEff = clrAfter.activeEffects!.find((e) => e.effectSpecId === "spell:magic-circle-against-chaos")!;
    expect(chaosEff).toBeDefined();
    expect(chaosEff.alignmentWard).toEqual({ pole: "chaos", radiusFeet: 10 });

    // Live Sheet do aliado dentro da aura (10 pés) mostra bônus contextual de CA sem inflar CA geral
    const allyNow = state.combatants.find((c) => c.id === ally.id)!;
    const sheetAlly = projectEffectiveSheetView({
      build: makeCasterBuild({ id: ally.id, name: ally.name, classId: "fighter", level: 12 }),
      combatant: allyNow,
      combat: state,
      context: "arena-local",
      viewerRole: "owner",
    });
    expect(sheetAlly.ac.normal.delta).toBe(0);
    expect(
      sheetAlly.ac.normal.contextual.some(
        (c) => c.sourceEffectId === chaosEff.id && /Caos/i.test(c.label) && c.value === 2,
      ),
    ).toBe(true);

    // Conjura também Círculo contra o Mal: bônus contra atacante CM permanece +2 (NÃO acumula para +4)
    state = forceTurn(state, cleric.id);
    const evilEntry = state.combatants
      .find((c) => c.id === cleric.id)!
      .preparedEntries!.find((e) => e.spellId === "magic-circle-against-evil")!;
    state = applyAction(state, {
      type: "cast",
      actorId: cleric.id,
      targetId: cleric.id,
      spellId: "magic-circle-against-evil",
      preparedEntryId: evilEntry.entryId,
    });
    const allyBoth = state.combatants.find((c) => c.id === ally.id)!;
    const cmNow = state.combatants.find((c) => c.id === chaoticEvilAttacker.id)!;
    expect(magicCircleEvilBonus(state, allyBoth, cmNow)).toBe(2);

    // Conjurar Círculo contra o Caos no aliado Colossal (30 pés > 20 pés) degrada radiusFeet para 0 (proteção individual)
    state = forceTurn(state, cleric.id);
    state = applyAction(state, {
      type: "cast",
      actorId: cleric.id,
      targetId: colossalAlly.id,
      spellId: "magic-circle-against-chaos",
      preparedEntryId: chaosEntries[1]!.entryId,
    });
    const colEff = state.combatants
      .find((c) => c.id === colossalAlly.id)!
      .activeEffects!.find((e) => e.effectSpecId === "spell:magic-circle-against-chaos")!;
    expect(colEff.alignmentWard).toEqual({ pole: "chaos", radiusFeet: 0 });
  });
});

describe("P6-DEFESA — Imunidade à Magia Maior (<= 8º círculo, RM: Sim, exclusão mútua e UI)", () => {
  test("bloqueia magias de 5º–8º círculo com RM imbatível, rejeita 9º/RM:Não antes do slot, substitui Imunidade à Magia e expõe seletores de UI", () => {
    const clericBuild = makeCasterBuild({
      id: "clr-gsi",
      name: "Sumo Sacerdote",
      classId: "cleric",
      level: 16,
      preparedSpells: {
        "cleric:4": ["spell-immunity"],
        "cleric:8": ["spell-immunity-greater"],
      },
    });
    const cleric = combatantFromBuild(clericBuild, { x: 2, y: 2 });
    const enemyWiz = combatantFromBuild(
      makeCasterBuild({
        id: "foe-wiz",
        name: "Arquimago Rival",
        classId: "wizard",
        level: 16,
        alignment: "CM",
        preparedSpells: { "wizard:8": ["polar-ray", "horrid-wilting"] },
      }),
      { x: 6, y: 2 },
    );
    enemyWiz.team = "monsters";

    let state = startCombat({ map: OPEN_MAP, party: [cleric], monsters: [enemyWiz], seed: 404 });
    state = forceTurn(state, cleric.id);

    const gsiEntry = state.combatants
      .find((c) => c.id === cleric.id)!
      .preparedEntries!.find((e) => e.spellId === "spell-immunity-greater")!;

    // Rejeita magia de RM: Não (`fog-cloud`) ANTES de gastar slot
    expect(() =>
      applyAction(state, {
        type: "cast",
        actorId: cleric.id,
        targetId: cleric.id,
        spellId: "spell-immunity-greater",
        preparedEntryId: gsiEntry.entryId,
        spellImmunityIds: ["fog-cloud"],
      }),
    ).toThrow(/Resistência à Magia/i);
    expect(
      state.combatants
        .find((c) => c.id === cleric.id)!
        .preparedEntries!.find((e) => e.entryId === gsiEntry.entryId)!.spent,
    ).toBe(false);

    // Rejeita magia de 9º círculo (`meteor-swarm`) ANTES de gastar slot
    expect(() =>
      applyAction(state, {
        type: "cast",
        actorId: cleric.id,
        targetId: cleric.id,
        spellId: "spell-immunity-greater",
        preparedEntryId: gsiEntry.entryId,
        spellImmunityIds: ["meteor-swarm"],
      }),
    ).toThrow(/8º círculo/i);

    // Conjura Imunidade à Magia Maior contra 4 magias (NC 16 / 4 = 4) até 8º círculo
    state = applyAction(state, {
      type: "cast",
      actorId: cleric.id,
      targetId: cleric.id,
      spellId: "spell-immunity-greater",
      preparedEntryId: gsiEntry.entryId,
      spellImmunityIds: ["polar-ray", "horrid-wilting", "harm", "flame-strike"],
    });

    const clrWarded = state.combatants.find((c) => c.id === cleric.id)!;
    expect(hasSpellImmunityAgainst(clrWarded, "polar-ray")).toBe(true);
    expect(hasSpellImmunityAgainst(clrWarded, "horrid-wilting")).toBe(true);
    expect(hasSpellImmunityAgainst(clrWarded, "harm")).toBe(true);
    expect(hasSpellImmunityAgainst(clrWarded, "fireball")).toBe(false);

    // Arquimago inimigo conjura `horrid-wilting` (8º círculo, RM: Sim) -> bloqueado com 0 dano por RM imbatível!
    const hpBefore = clrWarded.hp;
    state = forceTurn(state, enemyWiz.id);
    const hwEntry = state.combatants
      .find((c) => c.id === enemyWiz.id)!
      .preparedEntries!.find((e) => e.spellId === "horrid-wilting")!;
    state = applyAction(state, {
      type: "cast",
      actorId: enemyWiz.id,
      targetId: cleric.id,
      targetIds: [cleric.id],
      spellId: "horrid-wilting",
      preparedEntryId: hwEntry.entryId,
    });
    expect(state.combatants.find((c) => c.id === cleric.id)!.hp).toBe(hpBefore);

    // Exclusão mútua estrita: conjurar `spell-immunity` (4º) substitui `spell-immunity-greater`
    state = forceTurn(state, cleric.id);
    const siEntry = state.combatants
      .find((c) => c.id === cleric.id)!
      .preparedEntries!.find((e) => e.spellId === "spell-immunity")!;
    state = applyAction(state, {
      type: "cast",
      actorId: cleric.id,
      targetId: cleric.id,
      spellId: "spell-immunity",
      preparedEntryId: siEntry.entryId,
      spellImmunityIds: ["fireball"],
    });
    const clrReplaced = state.combatants.find((c) => c.id === cleric.id)!;
    expect(hasSpellImmunityAgainst(clrReplaced, "fireball")).toBe(true);
    expect(hasSpellImmunityAgainst(clrReplaced, "horrid-wilting")).toBe(false);
    expect(
      clrReplaced.activeEffects!.filter((e) => Boolean(e.spellImmunitySpellIds?.length)),
    ).toHaveLength(1);

    // UI: ActionBar exibe seletor de até 8º círculo para `spell-immunity-greater`
    const onSpellCastOptions = vi.fn();
    const uiCleric = combatantFromBuild(clericBuild, { x: 2, y: 2 });
    const uiState = forceTurn(
      startCombat({ map: OPEN_MAP, party: [uiCleric], monsters: [structuredClone(enemyWiz)], seed: 405 }),
      uiCleric.id,
    );
    render(
      <ActionBar
        actor={uiState.combatants.find((c) => c.id === uiCleric.id) ?? null}
        legal={getLegalActions(uiState, uiCleric.id)}
        mode="cast"
        spellId="spell-immunity-greater"
        hint="Escolha um alvo"
        spellCastOptions={{ spellImmunityIds: ["horrid-wilting"] }}
        onSpellCastOptions={onSpellCastOptions}
        onMode={() => {}}
        onSpell={() => {}}
        onAction={() => {}}
        disabled={false}
      />,
    );
    const select = screen.getByLabelText("Magia protegida em Imunidade à Magia Maior");
    fireEvent.change(select, { target: { value: "polar-ray" } });
    expect(onSpellCastOptions).toHaveBeenCalledWith(
      expect.objectContaining({ spellImmunityIds: ["polar-ray"] }),
    );

    // UI: SceneBuffPanel exibe opções <= 8º círculo para pré-buff em exploração
    const vitals: HeroVitals = {
      currentHp: 100,
      maxHpSnapshot: 100,
      tempHp: 0,
      nonlethalDamage: 0,
      conditions: [],
      activeEffects: [],
      spentPreparedEntryIds: [],
      updatedAt: "2026-12-27T00:00:00Z",
    };
    render(
      <SceneBuffPanel
        build={makeCasterBuild({
          id: "clr-scene-gsi",
          name: "Clérigo Exploração",
          classId: "cleric",
          level: 16,
          preparedSpells: { "cleric:8": ["spell-immunity-greater"] },
        })}
        vitals={vitals}
        targets={[{ id: "clr-scene-gsi", name: "Clérigo Exploração" }]}
        busy={false}
        onSend={async () => {}}
      />,
    );
    expect(screen.getByText(/≤ 8º círculo, RM: Sim/i)).toBeTruthy();
    expect(screen.getByRole("button", { name: /Murchar Horrendo \(8º\)/i })).toBeTruthy();
  });
});

describe("P6-DEFESA — Mente em Branco (imunidade real a [mind-affecting], medo e sono, 24 h e Live Sheet)", () => {
  test("bloqueia Dominar Pessoa, Imobilizar Monstro, Desespero Esmagador e Sono sem depender de RM, reflete no Live Sheet e funciona em exploração", () => {
    const wizardBuild = makeCasterBuild({
      id: "wiz-mb",
      name: "Abjurador",
      classId: "wizard",
      level: 15,
      preparedSpells: { "wizard:8": ["mind-blank"] },
    });
    const wizard = combatantFromBuild(wizardBuild, { x: 1, y: 2 });
    // Aliado a 55 pés (11 casas; alcance Curto NC 15 = 25 + 5*7 = 60 pés)
    const ally = makeUnit({
      id: "ally-mb",
      name: "Guerreiro Protegido",
      team: "party",
      position: { x: 12, y: 2 },
      hp: 100,
      saves: { fort: 2, ref: 2, will: 0 },
      spellResistance: 0,
    });
    const enemyEnchanter = combatantFromBuild(
      makeCasterBuild({
        id: "foe-ench",
        name: "Encantador Inimigo",
        classId: "wizard",
        level: 15,
        alignment: "CM",
        preparedSpells: {
          "wizard:4": ["crushing-despair"],
          "wizard:5": ["hold-monster", "dominate-person"],
        },
      }),
      { x: 14, y: 2 },
    );
    enemyEnchanter.team = "monsters";

    let state = startCombat({
      map: OPEN_MAP,
      party: [wizard, ally],
      monsters: [enemyEnchanter],
      seed: 505,
    });
    state = forceTurn(state, wizard.id);

    const mbEntry = state.combatants
      .find((c) => c.id === wizard.id)!
      .preparedEntries!.find((e) => e.spellId === "mind-blank")!;
    state = applyAction(state, {
      type: "cast",
      actorId: wizard.id,
      targetId: ally.id,
      spellId: "mind-blank",
      preparedEntryId: mbEntry.entryId,
    });

    const allyProtected = state.combatants.find((c) => c.id === ally.id)!;
    const mbEff = allyProtected.activeEffects!.find((e) => e.effectSpecId === "spell:mind-blank")!;
    expect(mbEff).toBeDefined();
    expect(mbEff.durationRounds).toBe(14400);
    expect(mbEff.grantsMindBlank).toBe(true);

    // Imunidade real a mind-affecting, medo e sono
    expect(isImmuneToMindAffecting(allyProtected)).toMatch(/Mente em Branco/i);
    expect(
      immunityReasonForSave(allyProtected, { source: "spell", descriptor: "mind-affecting" }),
    ).toMatch(/Mente em Branco/i);
    expect(
      immunityReasonForSave(allyProtected, { source: "spell", descriptor: "fear" }),
    ).toMatch(/Mente em Branco/i);
    expect(
      immunityReasonForSave(allyProtected, { source: "spell", descriptor: "sleep" }),
    ).toMatch(/Mente em Branco/i);

    // Encantador tenta `dominate-person` -> bloqueado sem aplicar condição nem exigir RM
    state = forceTurn(state, enemyEnchanter.id);
    const domEntry = state.combatants
      .find((c) => c.id === enemyEnchanter.id)!
      .preparedEntries!.find((e) => e.spellId === "dominate-person")!;
    state = applyAction(
      state,
      {
        type: "cast",
        actorId: enemyEnchanter.id,
        targetId: ally.id,
        spellId: "dominate-person",
        preparedEntryId: domEntry.entryId,
      },
      { allowGmArbitrationOnPc: true },
    );
    expect(
      state.combatants
        .find((c) => c.id === ally.id)!
        .activeEffects!.some((e) => e.effectSpecId === "spell:dominate-person"),
    ).toBe(false);

    // Encantador tenta `hold-monster` -> bloqueado (não fica paralisado)
    state = forceTurn(state, enemyEnchanter.id);
    const hmEntry = state.combatants
      .find((c) => c.id === enemyEnchanter.id)!
      .preparedEntries!.find((e) => e.spellId === "hold-monster")!;
    state = applyAction(state, {
      type: "cast",
      actorId: enemyEnchanter.id,
      targetId: ally.id,
      spellId: "hold-monster",
      preparedEntryId: hmEntry.entryId,
    });
    expect(state.combatants.find((c) => c.id === ally.id)!.conditions).not.toContain("paralyzed");

    // Encantador tenta `crushing-despair` (cone 30 pés, P6-BUFFS) -> bloqueado!
    state = forceTurn(state, enemyEnchanter.id);
    const cdEntry = state.combatants
      .find((c) => c.id === enemyEnchanter.id)!
      .preparedEntries!.find((e) => e.spellId === "crushing-despair")!;
    state = applyAction(state, {
      type: "cast",
      actorId: enemyEnchanter.id,
      targetId: ally.id,
      spellId: "crushing-despair",
      preparedEntryId: cdEntry.entryId,
    });
    expect(
      state.combatants
        .find((c) => c.id === ally.id)!
        .activeEffects!.some((e) => e.effectSpecId === "spell:crushing-despair"),
    ).toBe(false);

    // Live Sheet reflete "Mente em Branco" nas imunidades e nos efeitos ativos
    const allyNow = state.combatants.find((c) => c.id === ally.id)!;
    const sheet = projectEffectiveSheetView({
      build: makeCasterBuild({ id: ally.id, name: ally.name, classId: "fighter", level: 12 }),
      combatant: allyNow,
      combat: state,
      context: "arena-local",
      viewerRole: "owner",
    });
    expect(sheet.capabilities.immunitiesPt.some((s) => /Mente em Branco/i.test(s))).toBe(true);
    expect(sheet.activeEffects.some((e) => /Mente em Branco/i.test(e.descriptionPt))).toBe(true);

    // Exploração: Clérigo de Domínio Proteção conjura `mind-blank` via `resolvePreparedSceneBuff`
    const protCleric = combatantFromBuild(
      makeCasterBuild({
        id: "clr-prot",
        name: "Clérigo da Proteção",
        classId: "cleric",
        level: 16,
        domains: ["domain:protection", "domain:sun"],
        domainPreparedSpells: { "cleric:8": "mind-blank" },
      }),
      { x: 1, y: 1 },
    );
    const mbSceneEntry = protCleric.preparedEntries!.find((e) => e.spellId === "mind-blank")!;
    expect(validateSceneBuffEntry(protCleric, mbSceneEntry)).toBeNull();
    const sceneOut = resolvePreparedSceneBuff({
      party: [protCleric],
      map: OPEN_MAP,
      seed: 2,
      elapsedRounds: 0,
      actorId: protCleric.id,
      targetId: protCleric.id,
      preparedEntryId: mbSceneEntry.entryId,
    });
    expect(
      sceneOut.party[0]!.activeEffects!.some(
        (e) => e.effectSpecId === "spell:mind-blank" && e.grantsMindBlank,
      ),
    ).toBe(true);
  });
});
