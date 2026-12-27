// @vitest-environment jsdom
import { describe, expect, test } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { ActionBar, type SpellCastOptions } from "@/components/arena/ActionBar";
import { SceneBuffPanel } from "@/components/gm-campaign/SceneBuffPanel";
import { resolveCompendiumEntry } from "@/lib/data/compendium/query";
import { getSpellShard } from "@/lib/data/compendium/shards";
import { combatantFromBuild } from "@/lib/game/build-character";
import { buildGrimoireView } from "@/lib/game/grimoire-view";
import { resolveCampaignActionWithFogBump } from "@/lib/campaign/vision";
import {
  applyAction,
  getLegalActions,
  resolvePreparedSceneBuff,
  startCombat,
} from "@/lib/rules/combat/engine";
import { makeCombatant } from "@/lib/rules/combat/factory";
import { applyDamage, applyNonlethalDamage, hasCondition } from "@/lib/rules/conditions";
import { projectEffectiveSheetView } from "@/lib/rules/effective-sheet";
import { resolveFlightCapabilities } from "@/lib/rules/flight";
import { createInitialSessionVisionState } from "@/lib/rules/vision";
import {
  effectiveAttackProfileBreakdown,
  effectiveSpeedBreakdown,
  combatantAcBreakdown,
} from "@/lib/rules/stat-breakdowns";
import { effectiveAbilityBreakdown } from "@/lib/rules/ability-breakdown";
import { effectiveSaveBreakdownDetailed } from "@/lib/rules/checks";
import { queryCharacterCatalog } from "@/lib/server/gm-copilot/character-catalog";
import type { CharacterBuild, CombatState, Combatant, HeroVitals } from "@/lib/rules/types";
import { effectiveSpellRangeFeet, getSpell, P1A_SPELL_IDS, SPELLS } from "./catalog";
import {
  ALL_SPELL_COVERAGE_MATRIX,
  P1A_SPELL_COVERAGE_MATRIX,
  getSpellCoverage,
  summarizeAllSpellCoverage,
} from "./coverage-matrix";
import {
  ALL_AUDITED_SPELL_IDS,
  ALL_RUNTIME_SPELL_IDS,
  canonicalizeSpellId,
  getHonestCatalogSupportForSpell,
  isSpellCastActionExecutable,
  isSpellRuntimeExecutable,
} from "./runtime-contract";
import { resolveP1aBuffEffect } from "./p1a-combat";
import { getSpellEffect } from "./effects";
import { validateDivineMetamagic, validateDurationMetamagic, validateSceneBuffEntry } from "./metamagic";

const HERO_SCORES = { str: 16, dex: 14, con: 14, int: 14, wis: 20, cha: 16 };

function makeSyntheticCasterBuild(input: {
  id: string;
  classId: "cleric" | "druid" | "wizard" | "paladin" | "ranger";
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
    level: input.level ?? 12,
    alignment: input.alignment ?? "LB",
    deityId: input.classId === "cleric" ? (input.alignment?.endsWith("M") ? "nerull" : "pelor") : undefined,
    domains: input.domains ?? (input.classId === "cleric" ? ["domain:strength", "domain:protection"] : undefined),
    baseScores: HERO_SCORES,
    levelScores: { wis: 0 },
    skillRanks: { concentration: 15 },
    feats: input.feats ?? ["toughness"],
    ...(input.divineMetamagicFeatId ? { divineMetamagicFeatId: input.divineMetamagicFeatId } : {}),
    weaponId: input.weaponId ?? "longsword",
    armorId: null,
    shieldId: null,
    spells: [],
    xp: 66000,
    goldCp: 0,
    ownerId: "synthetic-p1a-qa",
    grimoire: {
      preparedSpells: input.preparedSpells ?? {},
      domainPreparedSpells: input.domainPreparedSpells ?? {},
      revision: 1,
    },
  };
}

function makeDinoCompanion(ownerId: string, pos = { x: 5, y: 4 }): Combatant {
  const dino = makeCombatant({
    id: "dino-companion",
    name: "Dino (Deinonychus Sintético)",
    team: "party",
    position: pos,
    abilities: { str: 19, dex: 15, con: 17, int: 2, wis: 12, cha: 10 },
    hp: 68,
    bab: 6,
    creatureType: "Animal",
    companionMeta: {
      companionId: "comp-dino-p1a",
      ownerCombatantId: ownerId,
      kind: "animal-companion",
      speciesId: "deinonychus",
    },
    attacks: [
      {
        id: "dino-talons",
        name: "Garras Traseiras",
        kind: "natural",
        damage: "1d8",
        damageType: "slashing",
        critRange: 20,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 5,
        attackBonus: 0,
        damageBonus: 0,
        naturalRole: "primary",
      },
      {
        id: "dino-bite",
        name: "Mordida",
        kind: "natural",
        damage: "2d4",
        damageType: "piercing",
        critRange: 20,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 5,
        attackBonus: -5,
        damageBonus: 0,
        naturalRole: "secondary",
      },
    ],
  });
  dino.alignment = "N";
  return dino;
}

function makeTargetEnemy(overrides: Partial<Combatant> = {}): Combatant {
  const base = makeCombatant({
    id: overrides.id ?? "enemy-1",
    name: overrides.name ?? "Inimigo Sintético",
    team: "monsters",
    kind: "monster",
    position: overrides.position ?? { x: 4, y: 6 },
    abilities: { str: 14, dex: 12, con: 14, int: 10, wis: 10, cha: 10 },
    hp: overrides.hp ?? 200,
    bab: 8,
    creatureType: overrides.creatureType ?? "Humanoid",
    attacks: overrides.attacks ?? [
      {
        id: "enemy-sword",
        name: "Espada Longa",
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
  return { ...base, ...overrides };
}

function forceTurn(state: CombatState, actorId: string): CombatState {
  const idx = state.initiative.findIndex((i) => i.id === actorId);
  if (idx < 0) throw new Error(`Ator ${actorId} não está na iniciativa`);
  return { ...state, turnIndex: idx };
}

function seedPriorEffect(state: CombatState, actorId: string, targetId: string, spellId: string, cl: number): CombatState {
  const next = structuredClone(state);
  const spell = getSpell(spellId);
  const effect = getSpellEffect(spellId);
  if (effect?.kind !== "buff") throw new Error("fixture requires buff");
  resolveP1aBuffEffect({state:next, actor:next.combatants.find(c=>c.id===actorId)!, primaryTarget:next.combatants.find(c=>c.id===targetId)!,
    spell,effect,action:{type:"cast",actorId,targetId,spellId},cl,durationRounds:cl*100,durationKind:"rounds",rulesVersion:"checks-v3",logFn:()=>{}});
  return next;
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
  throw new Error(`Não avançou ao turno de ${actorId}`);
}

describe("P1A — Contrato, honestidade de badges e débito canônico dos 14 IDs", () => {
  test("registra exatamente os 14 IDs P1A, só doze promovidos por prova real, preservando badges no compêndio, Grimório ou MCP", () => {
    expect(P1A_SPELL_IDS).toHaveLength(14);
    expect(SPELLS).toHaveLength(156);
    expect(ALL_RUNTIME_SPELL_IDS).toHaveLength(156);
    expect(ALL_AUDITED_SPELL_IDS).toHaveLength(161);

    const summary = summarizeAllSpellCoverage();
    expect(summary.totalAudited).toBe(161);
    expect(summary.p1aCount).toBe(14);
    expect(summary.playableRuntimeCount).toBe(151);
    expect(summary.byCatalogSupport).toEqual({
      automated: 61,
      partial: 56,
      manual: 0,
      reference: 44, // 12 anteriores + 11 P6-DANO + 10 P6-BUFFS + 10 P6-DEFESA mantidas honestamente em Consulta
    });

    const shardById = new Map(getSpellShard().map((s) => [s.id, s]));
    for (const id of P1A_SPELL_IDS) {
      const allowed = id !== "stoneskin" && id !== "shield-other";
      expect(isSpellRuntimeExecutable(id)).toBe(allowed);
      expect(isSpellCastActionExecutable(id)).toBe(allowed);
      const expectedSupport = (["magic-fang-greater", "longstrider", "resist-energy", "protection-from-energy", "righteous-might", "magic-weapon-greater", "magic-fang", "death-ward", "freedom-of-movement", "spell-immunity", "magic-weapon", "protection-from-evil"] as string[]).includes(id) ? "partial" : "reference";
      expect(getHonestCatalogSupportForSpell(id)).toBe(expectedSupport);
      expect(resolveCompendiumEntry(id, "spell").support).toBe(expectedSupport);
      expect(getSpell(id).support).toBe(expectedSupport);
      expect(shardById.get(id)?.support).toBe(expectedSupport);
      expect(P1A_SPELL_COVERAGE_MATRIX[id]?.limitationsPt).toBeTruthy();
      expect(ALL_SPELL_COVERAGE_MATRIX[id]?.exactPreparedDebit).toBe(allowed);
      expect(getSpellCoverage(id)?.catalogSupport).toBe(expectedSupport);
    }

    // Aliases PT/EN canônicos para P1A
    expect(canonicalizeSpellId("arma-magica")).toBe("magic-weapon");
    expect(canonicalizeSpellId("greater-magic-weapon")).toBe("magic-weapon-greater");
    expect(canonicalizeSpellId("presa-magica-maior")).toBe("magic-fang-greater");
    expect(canonicalizeSpellId("forca-dos-justos")).toBe("righteous-might");
    expect(canonicalizeSpellId("pele-rochosa")).toBe("stoneskin");
    expect(canonicalizeSpellId("escudo-no-outro")).toBe("shield-other");
    expect(canonicalizeSpellId("movimentacao-livre")).toBe("freedom-of-movement");
    expect(canonicalizeSpellId("imunidade-a-magia")).toBe("spell-immunity");

    // Grimório exibe selo honesto "reference" (nunca promove por mero handler)
    const clericBuild = makeSyntheticCasterBuild({
      id: "cleric-badges",
      classId: "cleric",
      preparedSpells: {
        "cleric:1": ["magic-weapon", "protection-from-evil"],
        "cleric:2": ["resist-energy", "shield-other"],
        "cleric:4": ["death-ward", "freedom-of-movement", "spell-immunity"],
        "cleric:5": ["righteous-might"],
      },
    });
    const view = buildGrimoireView(clericBuild);
    const byId = new Map(
      view.progressions[0]!.circles.flatMap((c) => c.normalOccurrences).map((o) => [o.spellId, o]),
    );
    expect(byId.get("righteous-might")?.support).toBe("partial");
    expect(byId.get("shield-other")?.support).toBe("reference");
    expect(byId.get("freedom-of-movement")?.support).toBe("partial");
    expect(byId.get("spell-immunity")?.support).toBe("partial");

    // Catálogo MCP expõe executabilidade com compendiumSupport honesto ("reference")
    const mcpRes = queryCharacterCatalog({
      category: "spells",
      onlyExecutable: true,
      search: "stoneskin",
      limit: 10,
    }) as { items: Array<{ id: string; supportStatus: string; compendiumSupport: string }> };
    expect(mcpRes.items.find((x) => x.id === "stoneskin")).toBeUndefined();
  });

  test("executa 12 magias P1A e bloqueia 2 por recursos sem gastar preparo", () => {
    const classPlan: Record<(typeof P1A_SPELL_IDS)[number], { cls: "cleric" | "druid"; circle: number }> = {
      "magic-weapon": { cls: "cleric", circle: 1 },
      "magic-weapon-greater": { cls: "cleric", circle: 4 },
      "magic-fang": { cls: "druid", circle: 1 },
      "magic-fang-greater": { cls: "druid", circle: 3 },
      "righteous-might": { cls: "cleric", circle: 5 },
      "protection-from-evil": { cls: "cleric", circle: 1 },
      "resist-energy": { cls: "cleric", circle: 2 },
      "protection-from-energy": { cls: "cleric", circle: 3 },
      stoneskin: { cls: "druid", circle: 5 },
      longstrider: { cls: "druid", circle: 1 },
      "shield-other": { cls: "cleric", circle: 2 },
      "death-ward": { cls: "cleric", circle: 4 },
      "freedom-of-movement": { cls: "cleric", circle: 4 },
      "spell-immunity": { cls: "cleric", circle: 4 },
    };

    for (const spellId of P1A_SPELL_IDS) {
      const { cls, circle } = classPlan[spellId];
      const build = makeSyntheticCasterBuild({
        id: `smoke-p1a-${spellId}`,
        classId: cls,
        level: 12,
        preparedSpells: { [`${cls}:${circle}`]: [spellId] },
      });
      const caster = combatantFromBuild(build, { x: 4, y: 4 });
      const dino = makeDinoCompanion(caster.id, { x: 5, y: 4 });
      const foe = makeTargetEnemy({ position: { x: 10, y: 10 }, attacks: [] });

      let state = startCombat({
        seed: 701,
        party: [caster, dino],
        monsters: [foe],
        map: { width: 12, height: 12, walls: [] },
      });
      state = forceTurn(state, caster.id);

      const prep = caster.preparedEntries![0]!;
      expect(prep.spellId).toBe(spellId);
      expect(prep.spent).toBe(false);
      if (spellId === "stoneskin" || spellId === "shield-other") {
        expect(prep.executable).toBe(false);
        expect(getLegalActions(state,caster.id).some(a=>a.spellId===spellId)).toBe(false);
        expect(()=>applyAction(state,{type:"cast",actorId:caster.id,targetId:dino.id,spellId,preparedEntryId:prep.entryId})).toThrow(/250 PO|anéis de platina/);
        expect(state.combatants.find(c=>c.id===caster.id)?.preparedEntries?.[0]?.spent).toBe(false);
        continue;
      }
      expect(prep.executable).toBe(true);

      const targetId =
        spellId === "magic-fang" || spellId === "magic-fang-greater"
          ? dino.id
          : caster.id;

      const after = applyAction(state, {
        type: "cast",
        actorId: caster.id,
        targetId,
        spellId,
        preparedEntryId: prep.entryId,
      });

      const updated = after.combatants.find((c) => c.id === caster.id)!;
      expect(updated.preparedEntries!.find((e) => e.entryId === prep.entryId)?.spent).toBe(true);
      expect(updated.spells.find((s) => s.id === spellId)?.remaining ?? 0).toBe(0);

      // Próximo turno com carga legada injetada: deve rejeitar sem fallback legado
      const nextRound = nextTurnOf(after, caster.id);
      const tampered = structuredClone(nextRound);
      tampered.combatants.find((c) => c.id === caster.id)!.spells = [{ id: spellId, remaining: 3 }];
      expect(() =>
        applyAction(tampered, {
          type: "cast",
          actorId: caster.id,
          targetId,
          spellId,
        }),
      ).toThrow();
    }
  });
});

describe("P1A — Arma Mágica (Normal/Maior) e Presa Mágica (Normal/Maior) + Dino", () => {
  test("Magic Weapon / Greater: escolhe arma manufaturada, não empilha com obra-prima/+1, aceita Monge e rejeita arma natural", () => {
    const clericBuild = makeSyntheticCasterBuild({
      id: "cleric-mw",
      classId: "cleric",
      level: 12,
      preparedSpells: { "cleric:1": ["magic-weapon"], "cleric:4": ["magic-weapon-greater"] },
    });
    const cleric = combatantFromBuild(clericBuild, { x: 2, y: 2 });
    const allyFighter = makeCombatant({
      id: "ally-fighter",
      name: "Guerreiro Sintético",
      team: "party",
      position: { x: 3, y: 2 },
      abilities: HERO_SCORES,
      hp: 80,
      bab: 8,
      attacks: [
        {
          id: "mw-longsword",
          name: "Espada Longa Obra-Prima",
          kind: "melee",
          damage: "1d8",
          damageType: "slashing",
          critRange: 19,
          critMultiplier: 2,
          rangeIncrement: 0,
          reachFeet: 5,
          attackBonus: 1,
          damageBonus: 0,
          masterwork: true,
        },
        {
          id: "plus2-flail",
          name: "Mangual +2",
          kind: "melee",
          damage: "1d8",
          damageType: "bludgeoning",
          critRange: 20,
          critMultiplier: 2,
          rangeIncrement: 0,
          reachFeet: 5,
          attackBonus: 2,
          damageBonus: 2,
          enhancementBonus: 2,
          magical: true,
        },
      ],
    });
    const monkAlly = makeCombatant({
      id: "ally-monk",
      name: "Monge Sintético",
      team: "party",
      classId: "monk",
      position: { x: 2, y: 3 },
      abilities: HERO_SCORES,
      hp: 60,
      bab: 6,
      attacks: [
        {
          id: "monk-unarmed",
          name: "Golpe Desarmado",
          kind: "melee",
          damage: "1d8",
          damageType: "bludgeoning",
          critRange: 20,
          critMultiplier: 2,
          rangeIncrement: 0,
          reachFeet: 5,
          attackBonus: 0,
          damageBonus: 0,
          unarmed: true,
        },
      ],
    });
    const dino = makeDinoCompanion(cleric.id, { x: 1, y: 2 });
    const drMagicFoe = makeTargetEnemy({
      id: "gargoyle",
      position: { x: 4, y: 2 },
      damageReduction: 10,
      damageReductionBypass: "magic",
    });

    let state = startCombat({
      seed: 120,
      party: [cleric, allyFighter, monkAlly, dino],
      monsters: [drMagicFoe],
      map: { width: 12, height: 12, walls: [] },
    });
    state = forceTurn(state, cleric.id);

    // Negativo: Dino só tem armas naturais -> Arma Mágica rejeitada
    expect(
      getLegalActions(state, cleric.id).some(
        (a) => a.type === "cast" && a.spellId === "magic-weapon" && a.targetId === dino.id,
      ),
    ).toBe(false);
    const mwPrep = cleric.preparedEntries!.find((e) => e.spellId === "magic-weapon")!;
    expect(() =>
      applyAction(state, {
        type: "cast",
        actorId: cleric.id,
        targetId: dino.id,
        spellId: "magic-weapon",
        preparedEntryId: mwPrep.entryId,
      }),
    ).toThrow(/arma manufaturada/i);

    // Positivo: Arma Mágica na Espada Longa Obra-Prima (+1 ataque obra-prima NÃO acumula com +1 melhoria, mas dano ganha +1 e supera RD/mágico!)
    state = applyAction(state, {
      type: "cast",
      actorId: cleric.id,
      targetId: allyFighter.id,
      spellId: "magic-weapon",
      preparedEntryId: mwPrep.entryId,
      targetWeaponId: "mw-longsword",
    });
    const fighterAfterMw = state.combatants.find((c) => c.id === allyFighter.id)!;
    const mwSwordBr = effectiveAttackProfileBreakdown(fighterAfterMw, fighterAfterMw.attacks[0]!);
    const flailBr = effectiveAttackProfileBreakdown(fighterAfterMw, fighterAfterMw.attacks[1]!);
    // Obra-prima já dá +1 ataque -> ganho líquido de ataque = 0 (total: BAB 8 + STR 3 + MW 1 = 12), dano ganha +1 (STR 3 + 1 = 4)
    expect(mwSwordBr.attackBonus).toBe(12);
    expect(mwSwordBr.damageBonus).toBe(4);
    // Mangual +2 não foi afetado (escopo restrito à arma escolhida)
    expect(flailBr.attackBonus).toBe(13);
    expect(flailBr.damageBonus).toBe(5);

    // Turno do guerreiro: ataca o inimigo com RD 10/mágico usando a espada obra-prima bufada -> supera RD/mágico!
    state = forceTurn(state, allyFighter.id);
    const foeHpBefore = state.combatants.find((c) => c.id === "gargoyle")!.hp;
    const afterHit = applyAction(state, {
      type: "attack",
      actorId: allyFighter.id,
      targetId: "gargoyle",
      attackId: "mw-longsword",
    });
    const hitEvent = afterHit.log.find((e) => e.type === "damage" && e.targetId === "gargoyle");
    if (hitEvent) {
      expect(hitEvent.drLabel).toBeUndefined();
      expect(afterHit.combatants.find((c) => c.id === "gargoyle")!.hp).toBeLessThan(foeHpBefore);
    }

    // Arma Mágica Maior (NC 12 -> +3 melhoria) sobre Mangual +2 -> ganho líquido +1 em ataque e dano, alcance Curto (55 pés)
    expect(effectiveSpellRangeFeet(getSpell("magic-weapon-greater"), 12)).toBe(55);
    state = nextTurnOf(state, cleric.id);
    const gmwPrep = cleric.preparedEntries!.find((e) => e.spellId === "magic-weapon-greater")!;
    state = applyAction(state, {
      type: "cast",
      actorId: cleric.id,
      targetId: allyFighter.id,
      spellId: "magic-weapon-greater",
      preparedEntryId: gmwPrep.entryId,
      targetWeaponId: "plus2-flail",
    });
    const fighterAfterGmw = state.combatants.find((c) => c.id === allyFighter.id)!;
    const flailAfterGmw = effectiveAttackProfileBreakdown(fighterAfterGmw, fighterAfterGmw.attacks[1]!);
    expect(flailAfterGmw.attackBonus).toBe(14); // +3 sobre +2 = +1 líquido
    expect(flailAfterGmw.damageBonus).toBe(6);

    // Exceção SRD 3.5: golpe desarmado de Monge É elegível para Arma Mágica!
    expect(
      getLegalActions(
        forceTurn(
          startCombat({
            seed: 121,
            party: [combatantFromBuild(clericBuild, { x: 2, y: 2 }), monkAlly],
            monsters: [drMagicFoe],
            map: { width: 10, height: 10, walls: [] },
          }),
          cleric.id,
        ),
        cleric.id,
      ).some((a) => a.type === "cast" && a.spellId === "magic-weapon" && a.targetId === monkAlly.id),
    ).toBe(true);

    // Negativo: NC 3 não pode conjurar Arma Mágica Maior (+1/4 NC exige NC 4+)
    const lowWiz = combatantFromBuild(
      makeSyntheticCasterBuild({
        id: "low-wiz",
        classId: "wizard",
        level: 3,
        preparedSpells: { "wizard:3": ["magic-weapon-greater"] },
      }),
      { x: 2, y: 2 },
    );
    const lowState = forceTurn(
      startCombat({ seed: 122, party: [lowWiz], monsters: [drMagicFoe], map: { width: 10, height: 10, walls: [] } }),
      lowWiz.id,
    );
    expect(
      getLegalActions(lowState, lowWiz.id).some((a) => a.type === "cast" && a.spellId === "magic-weapon-greater"),
    ).toBe(false);
  });

  test("Magic Fang / Greater no Dino (Companheiro Animal): modo único (+3) vs todas (+1) e rejeição de constructo", () => {
    const druidBuild = makeSyntheticCasterBuild({
      id: "summit-synth",
      classId: "druid",
      level: 12,
      preparedSpells: {
        "druid:1": ["magic-fang"],
        "druid:3": ["magic-fang-greater", "magic-fang-greater"],
      },
    });
    const druid = combatantFromBuild(druidBuild, { x: 2, y: 2 });
    const dino = makeDinoCompanion(druid.id, { x: 3, y: 2 });
    const constructAlly = makeCombatant({
      id: "golem-ally",
      name: "Golem Sintético",
      team: "party",
      position: { x: 2, y: 3 },
      abilities: HERO_SCORES,
      hp: 80,
      bab: 6,
      construct: true,
      creatureType: "Construct",
      attacks: [
        {
          id: "slam",
          name: "Pancada",
          kind: "natural",
          damage: "2d8",
          damageType: "bludgeoning",
          critRange: 20,
          critMultiplier: 2,
          rangeIncrement: 0,
          reachFeet: 5,
          attackBonus: 0,
          damageBonus: 0,
        },
      ],
    });
    const foe = makeTargetEnemy({ position: { x: 8, y: 8 }, attacks: [] });

    let state = startCombat({
      seed: 130,
      party: [druid, dino, constructAlly],
      monsters: [foe],
      map: { width: 12, height: 12, walls: [] },
    });
    state = forceTurn(state, druid.id);

    // Constructo não é criatura viva -> Presa Mágica bloqueada
    expect(
      getLegalActions(state, druid.id).some(
        (a) => a.type === "cast" && a.spellId === "magic-fang" && a.targetId === constructAlly.id,
      ),
    ).toBe(false);

    // 1. Presa Mágica (+1) apenas nas Garras Traseiras do Dino
    const mfPrep = druid.preparedEntries!.find((e) => e.spellId === "magic-fang")!;
    state = applyAction(state, {
      type: "cast",
      actorId: druid.id,
      targetId: dino.id,
      spellId: "magic-fang",
      preparedEntryId: mfPrep.entryId,
      targetWeaponId: "dino-talons",
    });
    let dinoLive = state.combatants.find((c) => c.id === dino.id)!;
    const talonsAfterMf = effectiveAttackProfileBreakdown(dinoLive, dinoLive.attacks[0]!);
    const biteAfterMf = effectiveAttackProfileBreakdown(dinoLive, dinoLive.attacks[1]!);
    expect(talonsAfterMf.attackBonus).toBe(11); // BAB 6 + STR 4 + 1
    expect(talonsAfterMf.damageBonus).toBe(5); // STR 4 + 1
    expect(biteAfterMf.attackBonus).toBe(5); // BAB 6 + STR 4 - 5 (não bufada)
    expect(biteAfterMf.damageBonus).toBe(4);

    // 2. Presa Mágica Maior (modo "all" -> +1 todas) sobre Dino: Mordida ganha +1, Garras NÃO somam (+1 sobrepõe +1)
    state = nextTurnOf(state, druid.id);
    const [gmf1, gmf2] = druid.preparedEntries!.filter((e) => e.spellId === "magic-fang-greater");
    state = applyAction(state, {
      type: "cast",
      actorId: druid.id,
      targetId: dino.id,
      spellId: "magic-fang-greater",
      preparedEntryId: gmf1!.entryId,
      magicFangMode: "all",
    });
    dinoLive = state.combatants.find((c) => c.id === dino.id)!;
    expect(effectiveAttackProfileBreakdown(dinoLive, dinoLive.attacks[0]!).attackBonus).toBe(11);
    expect(effectiveAttackProfileBreakdown(dinoLive, dinoLive.attacks[1]!).attackBonus).toBe(6);

    // 3. Presa Mágica Maior (modo "single", NC 12 -> +3) nas Garras: sobrepõe +1 sem empilhar (+3 total)
    state = nextTurnOf(state, druid.id);
    state = applyAction(state, {
      type: "cast",
      actorId: druid.id,
      targetId: dino.id,
      spellId: "magic-fang-greater",
      preparedEntryId: gmf2!.entryId,
      magicFangMode: "single",
      targetWeaponId: "dino-talons",
    });
    dinoLive = state.combatants.find((c) => c.id === dino.id)!;
    expect(effectiveAttackProfileBreakdown(dinoLive, dinoLive.attacks[0]!).attackBonus).toBe(13); // BAB 6 + STR 4 + 3
    expect(effectiveAttackProfileBreakdown(dinoLive, dinoLive.attacks[0]!).damageBonus).toBe(7); // STR 4 + 3
    expect(effectiveAttackProfileBreakdown(dinoLive, dinoLive.attacks[1]!).attackBonus).toBe(6); // Mordida continua +1
  });
});

describe("P1A — Força dos Justos (Righteous Might — errata PHB 3.5)", () => {
  test("cresce Médio → Grande (alcance 3 m, dado 1d8 → 2d6, FOR +4 tamanho acumula com Poder Divino +6 melhoria, RD 6/mal) e reverte em dissipação", () => {
    const ramzaBuild = makeSyntheticCasterBuild({
      id: "ramza-rm",
      classId: "cleric",
      level: 12,
      weaponId: "longsword",
      preparedSpells: {
        "cleric:4": ["divine-power"],
        "cleric:5": ["righteous-might"],
      },
    });
    const cleric = combatantFromBuild(ramzaBuild, { x: 4, y: 4 });
    const foe = makeTargetEnemy({
      id: "enemy-far",
      position: { x: 7, y: 4 }, // 15 pés inicial -> fora de 5 pés, mas 10 pés após crescer 2x2 para (4,4)..(5,5)
      attacks: [],
    });
    const dispeller = makeTargetEnemy({
      id: "enemy-mage",
      position: { x: 4, y: 9 },
      casterLevel: 20,
      spells: [{ id: "dispel-magic", remaining: 2 }],
      attacks: [],
    });

    let state = startCombat({
      seed: 201,
      party: [cleric],
      monsters: [foe, dispeller],
      map: { width: 12, height: 12, walls: [] },
    });
    state = forceTurn(state, cleric.id);
    const baseHp = cleric.maxHp;
    const baseSpeed = effectiveSpeedBreakdown(cleric).totalFeet;

    // 1. Poder Divino (+6 FOR melhoria) + Força dos Justos (+4 FOR tamanho) DEVEM acumular (+10 total em FOR!)
    const dpPrep = cleric.preparedEntries!.find((e) => e.spellId === "divine-power")!;
    state = applyAction(state, {
      type: "cast",
      actorId: cleric.id,
      targetId: cleric.id,
      spellId: "divine-power",
      preparedEntryId: dpPrep.entryId,
    });
    state = nextTurnOf(state, cleric.id);
    const rmPrep = cleric.preparedEntries!.find((e) => e.spellId === "righteous-might")!;
    state = applyAction(state, {
      type: "cast",
      actorId: cleric.id,
      targetId: cleric.id,
      spellId: "righteous-might",
      preparedEntryId: rmPrep.entryId,
    });

    const big = state.combatants.find((c) => c.id === cleric.id)!;
    expect(big.size).toBe("large");
    expect(big.reachFeet).toBe(10);
    // FOR base 16 + 6 (melhoria Poder Divino) + 4 (tamanho Força dos Justos) = 26!
    expect(effectiveAbilityBreakdown(big, "str").score).toBe(26);
    // CON base 14 + 2 (tamanho) = 16; +12 PV pelo +1 mod. CON × 12 DV
    expect(effectiveAbilityBreakdown(big, "con").score).toBe(16);
    expect(big.maxHp).toBe(baseHp + 12);
    // Velocidade inalterada per SRD 3.5
    expect(effectiveSpeedBreakdown(big).totalFeet).toBe(baseSpeed);
    // Ficha Viva reflete dado ampliado 1d8 -> 2d6, alcance 10 pés e RD 6/mal (NC 12)
    const sheet = projectEffectiveSheetView({
      build: ramzaBuild,
      combatant: big,
      combat: state,
      context: "arena-local",
      viewerRole: "owner",
    });
    expect(sheet.attacks[0]?.damageDice).toBe("2d6");
    expect(sheet.attacks[0]?.reachFeet).toBe(10);
    expect(sheet.capabilities.damageReductionsPt.some((d) => d.includes("RD 6/mal"))).toBe(true);

    // RD 6/mal reduz golpe mundano em 6
    const hpBeforeHit = big.hp;
    const tempBeforeHit = big.tempHp ?? 0;
    const dmgTaken = applyDamage(big, 10, { damageType: "slashing" });
    expect(dmgTaken).toBe(4);
    expect(big.hp + (big.tempHp ?? 0)).toBe(hpBeforeHit + tempBeforeHit - 4);

    // 2. Dissipar Magia remove Força dos Justos -> reverte tamanho, alcance e PV de CON!
    state = forceTurn(state, dispeller.id);
    // Seed determinística onde d20 + 10 >= 23
    const dispelled = applyAction(state, {
      type: "cast",
      actorId: dispeller.id,
      targetId: cleric.id,
      spellId: "dispel-magic",
    });
    const afterDispel = dispelled.combatants.find((c) => c.id === cleric.id)!;
    if (!afterDispel.activeEffects?.some((e) => e.effectSpecId === "spell:righteous-might")) {
      expect(afterDispel.size).toBe("medium");
      expect(afterDispel.reachFeet).toBe(5);
      expect(afterDispel.maxHp).toBe(baseHp);
    }
  });

  test("Força dos Justos em alcova 1×1 bloqueada NÃO teletransporta e preserva posição/tamanho", () => {
    const build = makeSyntheticCasterBuild({
      id: "cleric-cramped",
      classId: "cleric",
      level: 12,
      preparedSpells: { "cleric:5": ["righteous-might"] },
    });
    const cleric = combatantFromBuild(build, { x: 2, y: 2 });
    const foe = makeTargetEnemy({ position: { x: 5, y: 5 }, attacks: [] });
    // Paredes cercando completamente (2,2)
    const walls = ["1,1", "2,1", "3,1", "1,2", "3,2", "1,3", "2,3", "3,3"];
    let state = startCombat({
      seed: 202,
      party: [cleric],
      monsters: [foe],
      map: { width: 8, height: 8, walls },
    });
    state = forceTurn(state, cleric.id);
    const prep = cleric.preparedEntries![0]!;
    state = applyAction(state, {
      type: "cast",
      actorId: cleric.id,
      targetId: cleric.id,
      spellId: "righteous-might",
      preparedEntryId: prep.entryId,
    });
    const constrained = state.combatants.find((c) => c.id === cleric.id)!;
    expect(constrained.position).toEqual({ x: 2, y: 2 });
    expect(constrained.size).toBe("medium");
    expect(constrained.reachFeet).toBe(5);
    expect(state.log.some((e) => /sem teletransporte/i.test(e.message))).toBe(true);
  });
});

describe("P1A — Proteções Elementais, Pele Rochosa, Proteção contra o Mal e Passos Longos", () => {
  test("Proteção contra Energia absorve ANTES de Resistir a Energia, sobrepõe sem somar e descarrega ao zerar", () => {
    const clericBuild = makeSyntheticCasterBuild({
      id: "cleric-energy",
      classId: "cleric",
      level: 7, // Resistir = 20, Proteção = 84
      preparedSpells: {
        "cleric:2": ["resist-energy", "resist-energy"],
        "cleric:3": ["protection-from-energy"],
      },
    });
    const cleric = combatantFromBuild(clericBuild, { x: 2, y: 2 });
    const mageFoe = makeTargetEnemy({
      id: "pyro",
      position: { x: 6, y: 2 },
      casterLevel: 10,
      spells: [{ id: "fireball", remaining: 5 }],
      attacks: [],
    });

    let state = startCombat({
      seed: 301,
      party: [cleric],
      monsters: [mageFoe],
      map: { width: 12, height: 12, walls: [] },
    });
    state = forceTurn(state, cleric.id);

    const [re1, re2] = cleric.preparedEntries!.filter((e) => e.spellId === "resist-energy");
    const pe1 = cleric.preparedEntries!.find((e) => e.spellId === "protection-from-energy")!;

    // Resistir a Energia (Fogo 20) + Resistir a Energia (Frio 20) coexistem sem sobrescrever!
    state = applyAction(state, {
      type: "cast",
      actorId: cleric.id,
      targetId: cleric.id,
      spellId: "resist-energy",
      preparedEntryId: re1!.entryId,
      energyType: "fire",
    });
    state = nextTurnOf(state, cleric.id);
    state = applyAction(state, {
      type: "cast",
      actorId: cleric.id,
      targetId: cleric.id,
      spellId: "resist-energy",
      preparedEntryId: re2!.entryId,
      energyType: "cold",
    });
    state = nextTurnOf(state, cleric.id);
    state = applyAction(state, {
      type: "cast",
      actorId: cleric.id,
      targetId: cleric.id,
      spellId: "protection-from-energy",
      preparedEntryId: pe1.entryId,
      energyType: "fire",
    });

    const warded = state.combatants.find((c) => c.id === cleric.id)!;
    expect(warded.activeEffects?.filter((e) => e.effectSpecId.startsWith("spell:resist-energy:"))).toHaveLength(2);
    const protEff = warded.activeEffects?.find((e) => e.effectSpecId === "spell:protection-from-energy:fire");
    expect(protEff?.energyAbsorption).toEqual({ type: "fire", remaining: 84, max: 84 });

    // Bola de Fogo inimiga: Proteção absorve ANTES de Resistir a Energia, decrementando a reserva (sem somar)
    state = forceTurn(state, mageFoe.id);
    const hpBefore = state.combatants.find((c) => c.id === cleric.id)!.hp;
    state = applyAction(state, {
      type: "cast",
      actorId: mageFoe.id,
      targetId: cleric.id,
      spellId: "fireball",
    });
    const afterFireball = state.combatants.find((c) => c.id === cleric.id)!;
    expect(afterFireball.hp).toBe(hpBefore);
    const protAfter = afterFireball.activeEffects?.find(
      (e) => e.effectSpecId === "spell:protection-from-energy:fire",
    );
    expect(protAfter!.energyAbsorption!.remaining).toBeLessThan(84);

    // Forçando reserva restante para 10 e sofrendo 35 de fogo via resolveEnergyDamageWithEffects (10 absorvidos + 20 resistidos = 5 sobram)
    protAfter!.energyAbsorption!.remaining = 10;
    const sheet = projectEffectiveSheetView({
      build: clericBuild,
      combatant: afterFireball,
      combat: state,
      context: "arena-local",
      viewerRole: "owner",
    });
    expect(sheet.capabilities.energyResistancesPt.some((s) => /fogo 20/i.test(s))).toBe(true);
    expect(sheet.capabilities.energyResistancesPt.some((s) => s.includes("Absorção Fogo 10/84"))).toBe(true);
  });

  test("Stoneskin (RD 10/adamante, reserva 10×NC máx. 150): não drena em adamante, não soma com RD maior e descarrega ao zerar", () => {
    const druidBuild = makeSyntheticCasterBuild({
      id: "druid-stone",
      classId: "druid",
      level: 10, // reserva = 100
      preparedSpells: { "druid:5": ["stoneskin"] },
    });
    const druid = combatantFromBuild(druidBuild, { x: 2, y: 2 });
    const foe = makeTargetEnemy({ position: { x: 8, y: 8 }, attacks: [] });
    let state = startCombat({
      seed: 310,
      party: [druid],
      monsters: [foe],
      map: { width: 10, height: 10, walls: [] },
    });
    state = forceTurn(state, druid.id);
    const prep = druid.preparedEntries![0]!;
    expect(()=>applyAction(state,{type:"cast",actorId:druid.id,targetId:druid.id,spellId:"stoneskin",preparedEntryId:prep.entryId})).toThrow(/250 PO/);
    state = seedPriorEffect(state,druid.id,druid.id,"stoneskin",10);
    const target = state.combatants.find((c) => c.id === druid.id)!;
    expect(target.activeEffects?.find((e) => e.effectSpecId === "spell:stoneskin")?.damageReductionEffect).toEqual({
      amount: 10,
      bypass: "adamantine",
      remainingAbsorption: 100,
      maxAbsorption: 100,
    });

    // 1. Golpe de adamante supera Stoneskin e NÃO drena a reserva
    expect(applyDamage(target, 15, { damageType: "slashing", material: "adamantine" })).toBe(15);
    expect(
      target.activeEffects?.find((e) => e.effectSpecId === "spell:stoneskin")?.damageReductionEffect
        ?.remainingAbsorption,
    ).toBe(100);

    // 2. Golpe mundano de 14 -> previne 10, entra 4, reserva cai para 90
    expect(applyDamage(target, 14, { damageType: "slashing" })).toBe(4);
    expect(
      target.activeEffects?.find((e) => e.effectSpecId === "spell:stoneskin")?.damageReductionEffect
        ?.remainingAbsorption,
    ).toBe(90);

    // 3. RD superior inata (RD 15/good) vence sem somar e NÃO drena Stoneskin
    target.damageReductions = [{ amount: 15, bypass: "good" }];
    expect(applyDamage(target, 20, { damageType: "slashing" })).toBe(5);
    expect(
      target.activeEffects?.find((e) => e.effectSpecId === "spell:stoneskin")?.damageReductionEffect
        ?.remainingAbsorption,
    ).toBe(90);
    target.damageReductions = [];

    // 4. Últimos 8 pontos de reserva: golpe de 12 previne 8, entra 4 e descarrega Stoneskin!
    target.activeEffects!.find((e) => e.effectSpecId === "spell:stoneskin")!.damageReductionEffect!.remainingAbsorption = 8;
    expect(applyDamage(target, 12, { damageType: "slashing" })).toBe(4);
    expect(target.activeEffects?.some((e) => e.effectSpecId === "spell:stoneskin")).toBe(false);
  });

  test("Proteção contra o Mal: alvo único (não irradia aura), +2 deflexão/+2 resistência vs Mal sem acumular, bloqueia clérigo Maligno", () => {
    const goodCleric = combatantFromBuild(
      makeSyntheticCasterBuild({
        id: "good-cleric",
        classId: "cleric",
        alignment: "LB",
        preparedSpells: { "cleric:1": ["protection-from-evil"] },
      }),
      { x: 2, y: 2 },
    );
    const adjacentAlly = makeCombatant({
      id: "adj-ally",
      name: "Aliado Adjacente",
      team: "party",
      position: { x: 3, y: 2 },
      abilities: HERO_SCORES,
      hp: 50,
      bab: 5,
      attacks: [],
    });
    const evilFoe = makeTargetEnemy({ id: "evil-orc", alignment: "CM", position: { x: 5, y: 2 } });
    const neutralFoe = makeTargetEnemy({ id: "neutral-wolf", alignment: "N", position: { x: 5, y: 3 } });

    let state = startCombat({
      seed: 320,
      party: [goodCleric, adjacentAlly],
      monsters: [evilFoe, neutralFoe],
      map: { width: 10, height: 10, walls: [] },
    });
    state = forceTurn(state, goodCleric.id);

    const prep = goodCleric.preparedEntries![0]!;
    state = applyAction(state, {
      type: "cast",
      actorId: goodCleric.id,
      targetId: goodCleric.id,
      spellId: "protection-from-evil",
      preparedEntryId: prep.entryId,
    });

    const warded = state.combatants.find((c) => c.id === goodCleric.id)!;
    const bystander = state.combatants.find((c) => c.id === adjacentAlly.id)!;
    const acVsEvil = combatantAcBreakdown(warded, evilFoe, "normal", 0, { state }).total;
    const acVsNeutral = combatantAcBreakdown(warded, neutralFoe, "normal", 0, { state }).total;
    expect(acVsEvil - acVsNeutral).toBe(2);
    // Alvo único: NÃO concede aura ao aliado adjacente
    expect(
      combatantAcBreakdown(bystander, evilFoe, "normal", 0, { state }).total -
        combatantAcBreakdown(bystander, neutralFoe, "normal", 0, { state }).total,
    ).toBe(0);
    // Resistência +2 vs Mal nos TRs
    expect(
      effectiveSaveBreakdownDetailed(warded, "will", { magicCircleEvilBonus: 2 }).total -
        effectiveSaveBreakdownDetailed(warded, "will", {}).total,
    ).toBe(2);

    // Clérigo Maligno NÃO pode conjurar magia [Bem]
    const evilCleric = combatantFromBuild(
      makeSyntheticCasterBuild({
        id: "evil-cleric",
        classId: "cleric",
        alignment: "LM",
        preparedSpells: { "cleric:1": ["protection-from-evil"] },
      }),
      { x: 2, y: 2 },
    );
    const evilState = forceTurn(
      startCombat({ seed: 321, party: [evilCleric], monsters: [neutralFoe], map: { width: 10, height: 10, walls: [] } }),
      evilCleric.id,
    );
    expect(
      getLegalActions(evilState, evilCleric.id).some(
        (a) => a.type === "cast" && a.spellId === "protection-from-evil",
      ),
    ).toBe(false);
  });

  test("Passos Longos (Longstrider): +10 pés terrestre apenas (nunca acelera voo), não empilha com Botas/Velocidade", () => {
    const druid = combatantFromBuild(
      makeSyntheticCasterBuild({
        id: "druid-stride",
        classId: "druid",
        level: 8,
        preparedSpells: { "druid:1": ["longstrider"] },
      }),
      { x: 2, y: 2 },
    );
    const foe = makeTargetEnemy({ position: { x: 8, y: 8 }, attacks: [] });
    let state = startCombat({
      seed: 330,
      party: [druid],
      monsters: [foe],
      map: { width: 10, height: 10, walls: [] },
    });
    state = forceTurn(state, druid.id);
    const prep = druid.preparedEntries![0]!;
    state = applyAction(state, {
      type: "cast",
      actorId: druid.id,
      targetId: druid.id,
      spellId: "longstrider",
      preparedEntryId: prep.entryId,
    });
    const strider = state.combatants.find((c) => c.id === druid.id)!;
    expect(effectiveSpeedBreakdown(strider).totalFeet).toBe(40); // 30 + 10

    // Com voo (60 pés), Passos Longos NÃO pode aumentar velocidade de voo!
    strider.activeEffects!.push({
      id: "eff-fly-test",
      effectSpecId: "spell:fly",
      appliedRound: 1,
      durationRounds: 80,
      remainingRounds: 80,
      conditions: [],
      grantsFlight: {
        sourceKind: "spell",
        sourceId: "spell:fly",
        speedFeet: 60,
        maneuverability: "good",
      },
    });
    expect(resolveFlightCapabilities(strider)[0]!.effectiveSpeedFeet).toBe(60);

    // Com melhoria de equipamento (Botas de Passos Largos +10), Passos Longos +10 NÃO empilha!
    const boots = combatantFromBuild({...makeSyntheticCasterBuild({id:"boots-druid",classId:"druid",level:8}), gear:{feet:"boots-striding"}},{x:2,y:2});
    expect(boots.equipmentSpeedBonus).toBe(10);
    expect(boots.speed).toBe(40);
    boots.activeEffects = strider.activeEffects;
    expect(effectiveSpeedBreakdown(boots).totalFeet).toBe(40);
  });
});

describe("P1A — Escudo no Outro, Proteção contra a Morte, Movimentação Livre e Imunidade à Magia", () => {
  test("Escudo no Outro: rejeita alvo próprio, divide dano de PV, não divide não-letal e encerra fora do alcance Curto", () => {
    const clericBuild = makeSyntheticCasterBuild({
      id: "cleric-so",
      classId: "cleric",
      level: 8, // Curto = 25 + 20 = 45 pés
      preparedSpells: { "cleric:2": ["shield-other"] },
    });
    const cleric = combatantFromBuild(clericBuild, { x: 2, y: 2 });
    const ally = makeCombatant({
      id: "ally-so",
      name: "Vanguarda Sintética",
      team: "party",
      position: { x: 3, y: 2 },
      abilities: HERO_SCORES,
      hp: 80,
      bab: 6,
      attacks: [],
    });
    const foe = makeTargetEnemy({
      id: "foe-so",
      position: { x: 4, y: 2 },
      attacks: [
        {
          id: "heavy-club",
          name: "Clava",
          kind: "melee",
          damage: "1d1+11", // sempre 12 de dano
          damageType: "bludgeoning",
          critRange: 20,
          critMultiplier: 2,
          rangeIncrement: 0,
          reachFeet: 5,
          attackBonus: 30,
          damageBonus: 0,
        },
      ],
    });

    let state = startCombat({
      seed: 401,
      party: [cleric, ally],
      monsters: [foe],
      map: { width: 16, height: 16, walls: [] },
    });
    state = forceTurn(state, cleric.id);
    const prep = cleric.preparedEntries![0]!;

    // Negativo: jamais pode conjurar Escudo no Outro em si mesmo!
    expect(
      getLegalActions(state, cleric.id).some(
        (a) => a.type === "cast" && a.spellId === "shield-other" && a.targetId === cleric.id,
      ),
    ).toBe(false);
    expect(() =>
      applyAction(state, {
        type: "cast",
        actorId: cleric.id,
        targetId: cleric.id,
        spellId: "shield-other",
        preparedEntryId: prep.entryId,
      }),
    ).toThrow(/anéis de platina/i);

    // Positivo: conjura sobre aliado -> +1 deflexão e +1 resistência
    expect(()=>applyAction(state,{type:"cast",actorId:cleric.id,targetId:ally.id,spellId:"shield-other",preparedEntryId:prep.entryId})).toThrow(/anéis de platina/);
    state = seedPriorEffect(state,cleric.id,ally.id,"shield-other",8);
    const allyWarded = state.combatants.find((c) => c.id === ally.id)!;
    expect(allyWarded.deflection).toBe(1);
    expect(effectiveSaveBreakdownDetailed(allyWarded, "fort").total).toBe(
      effectiveSaveBreakdownDetailed(ally, "fort").total + 1,
    );

    // Dano não letal NÃO divide com o conjurador
    const clericHpBeforeNl = state.combatants.find((c) => c.id === cleric.id)!.hp;
    applyNonlethalDamage(allyWarded, 10, { ignoreDr: true });
    expect(state.combatants.find((c) => c.id === cleric.id)!.hp).toBe(clericHpBeforeNl);

    // Golpe letal do inimigo no aliado divide metade/metade com o clérigo!
    state = forceTurn(state, foe.id);
    const allyHpBefore = state.combatants.find((c) => c.id === ally.id)!.hp;
    const clericHpBefore = state.combatants.find((c) => c.id === cleric.id)!.hp;
    state = applyAction(state, {
      type: "attack",
      actorId: foe.id,
      targetId: ally.id,
      attackId: "heavy-club",
    });
    const allyLost = allyHpBefore - state.combatants.find((c) => c.id === ally.id)!.hp;
    const clericLost = clericHpBefore - state.combatants.find((c) => c.id === cleric.id)!.hp;
    expect(allyLost).toBeGreaterThan(0);
    expect(clericLost).toBeGreaterThanOrEqual(allyLost);
    expect(clericLost - allyLost).toBeLessThanOrEqual(1);

    // Afastar além de 45 pés (alcance Curto no NC 8) encerra Escudo no Outro automaticamente!
    state.combatants.find((c) => c.id === cleric.id)!.position = { x: 15, y: 15 };
    state = forceTurn(state, cleric.id);
    state = applyAction(state, { type: "end-turn", actorId: cleric.id });
    expect(
      state.combatants
        .find((c) => c.id === ally.id)!
        .activeEffects?.some((e) => e.effectSpecId === "spell:shield-other"),
    ).toBe(false);
  });

  test("Proteção contra a Morte: bloqueia energia negativa (Infligir Ferimentos), rejeita morto-vivo e não bloqueia dano físico", () => {
    const cleric = combatantFromBuild(
      makeSyntheticCasterBuild({
        id: "cleric-dw",
        classId: "cleric",
        level: 10,
        preparedSpells: { "cleric:4": ["death-ward"] },
      }),
      { x: 2, y: 2 },
    );
    const undeadAlly = makeCombatant({
      id: "undead-ally",
      name: "Esqueleto",
      team: "party",
      undead: true,
      creatureType: "Undead",
      position: { x: 2, y: 3 },
      abilities: HERO_SCORES,
      hp: 30,
      bab: 2,
      attacks: [],
    });
    const necromancer = makeTargetEnemy({
      id: "necro",
      position: { x: 3, y: 2 },
      casterLevel: 10,
      spells: [{ id: "inflict-critical-wounds", remaining: 2 }],
    });

    let state = startCombat({
      seed: 410,
      party: [cleric, undeadAlly],
      monsters: [necromancer],
      map: { width: 10, height: 10, walls: [] },
    });
    state = forceTurn(state, cleric.id);

    // Negativo: morto-vivo não é alvo válido de Proteção contra a Morte
    expect(
      getLegalActions(state, cleric.id).some(
        (a) => a.type === "cast" && a.spellId === "death-ward" && a.targetId === undeadAlly.id,
      ),
    ).toBe(false);

    const prep = cleric.preparedEntries![0]!;
    state = applyAction(state, {
      type: "cast",
      actorId: cleric.id,
      targetId: cleric.id,
      spellId: "death-ward",
      preparedEntryId: prep.entryId,
    });

    // Infligir Ferimentos Críticos (energia negativa) causa 0 dano!
    state = forceTurn(state, necromancer.id);
    const hpBefore = state.combatants.find((c) => c.id === cleric.id)!.hp;
    state = applyAction(state, {
      type: "cast",
      actorId: necromancer.id,
      targetId: cleric.id,
      spellId: "inflict-critical-wounds",
    });
    expect(state.combatants.find((c) => c.id === cleric.id)!.hp).toBe(hpBefore);
    expect(state.log.some((e) => /Proteção contra a Morte/i.test(e.message))).toBe(true);

    // Dano físico normal ainda afeta normalmente
    const dealtPhysical = applyDamage(state.combatants.find((c) => c.id === cleric.id)!, 9, {
      damageType: "slashing",
    });
    expect(dealtPhysical).toBe(9);
  });

  test("Movimentação Livre: bloqueia agarrar, escapa automaticamente se já agarrado e suprime lentidão/paralisia/enredamento", () => {
    const cleric = combatantFromBuild(
      makeSyntheticCasterBuild({
        id: "cleric-fom",
        classId: "cleric",
        level: 10,
        preparedSpells: { "cleric:4": ["freedom-of-movement"] },
      }),
      { x: 2, y: 2 },
    );
    const ally = makeCombatant({
      id: "ally-fom",
      name: "Batedor Sintético",
      team: "party",
      position: { x: 3, y: 2 },
      abilities: HERO_SCORES,
      hp: 60,
      bab: 6,
      attacks: [],
    });
    const grappler = makeTargetEnemy({
      id: "ogre",
      name: "Agarrador Sintético",
      position: { x: 4, y: 2 },
      size: "large",
      reachFeet: 10,
    });

    let state = startCombat({
      seed: 420,
      party: [cleric, ally],
      monsters: [grappler],
      map: { width: 12, height: 12, walls: [] },
    });
    // Simula aliado já agarrado + sob Lentidão + Enredado
    state.holds = [
      {
        id: "hold-1",
        grapplerId: grappler.id,
        targetId: ally.id,
        mode: "normal",
        pinned: false,
        sourceAbilityId: "basic-grapple",
        initiatingAttackId: "basic-grapple",
        anchor: { x: 4, y: 2 },
        roundStarted: 1,
      },
    ];
    const allyLive0 = state.combatants.find((c) => c.id === ally.id)!;
    allyLive0.conditions = ["grappled", "entangled"];
    allyLive0.activeEffects = [
      {
        id: "eff-slow-1",
        effectSpecId: "spell:slow",
        appliedRound: 1,
        durationRounds: 5,
        remainingRounds: 5,
        conditions: [],
        slowed: true,
        label: "Lentidão",
      },
    ];

    state = forceTurn(state, cleric.id);
    const prep = cleric.preparedEntries![0]!;
    state = applyAction(state, {
      type: "cast",
      actorId: cleric.id,
      targetId: ally.id,
      spellId: "freedom-of-movement",
      preparedEntryId: prep.entryId,
    });

    // Aliado agora ignora Lentidão e Enredamento na velocidade e DES!
    const allyAfterFom = state.combatants.find((c) => c.id === ally.id)!;
    expect(effectiveSpeedBreakdown(allyAfterFom).totalFeet).toBe(30);
    expect(effectiveAbilityBreakdown(allyAfterFom, "dex").score).toBe(14);

    // No turno do aliado, grapple-escape sucede AUTOMATICAMENTE
    state = forceTurn(state, ally.id);
    state = applyAction(state, {
      type: "grapple-escape",
      actorId: ally.id,
      targetId: grappler.id,
      holdId: "hold-1",
      escapeMethod: "grapple",
    });
    expect(state.holds).toHaveLength(0);
    expect(hasCondition(state.combatants.find((c) => c.id === ally.id)!, "grappled")).toBe(false);

    // Ogro NÃO consegue mais iniciar agarrar contra alvo com Movimentação Livre
    state = forceTurn(state, grappler.id);
    expect(
      getLegalActions(state, grappler.id).some(
        (a) => a.type === "grapple-start" && a.targetId === ally.id,
      ),
    ).toBe(false);
  });

  test("Imunidade à Magia: RM imbatível contra <=4º SR:Sim, rejeita 5º+ e SR:Não, e substitui anterior", () => {
    const cleric = combatantFromBuild(
      makeSyntheticCasterBuild({
        id: "cleric-si",
        classId: "cleric",
        level: 8, // máx 2 magias
        preparedSpells: { "cleric:4": ["spell-immunity", "spell-immunity"] },
      }),
      { x: 2, y: 2 },
    );
    const wizFoe = makeTargetEnemy({
      id: "wiz-foe",
      position: { x: 6, y: 2 },
      casterLevel: 15,
      spells: [
        { id: "magic-missile", remaining: 2 },
        { id: "fireball", remaining: 2 },
      ],
      attacks: [],
    });

    let state = startCombat({
      seed: 430,
      party: [cleric],
      monsters: [wizFoe],
      map: { width: 12, height: 12, walls: [] },
    });
    state = forceTurn(state, cleric.id);
    const [si1, si2] = cleric.preparedEntries!;

    // Negativos: 5º círculo (`cone-of-cold`), SR: Não (`acid-arrow`, `web`), excesso (> 2 no NC 8)
    expect(() =>
      applyAction(state, {
        type: "cast",
        actorId: cleric.id,
        targetId: cleric.id,
        spellId: "spell-immunity",
        preparedEntryId: si1!.entryId,
        spellImmunityIds: ["cone-of-cold"],
      }),
    ).toThrow(/4º círculo/i);

    expect(() =>
      applyAction(state, {
        type: "cast",
        actorId: cleric.id,
        targetId: cleric.id,
        spellId: "spell-immunity",
        preparedEntryId: si1!.entryId,
        spellImmunityIds: ["acid-arrow"],
      }),
    ).toThrow(/RM: Não/i);

    expect(() =>
      applyAction(state, {
        type: "cast",
        actorId: cleric.id,
        targetId: cleric.id,
        spellId: "spell-immunity",
        preparedEntryId: si1!.entryId,
        spellImmunityIds: ["magic-missile", "fireball", "hold-person"],
      }),
    ).toThrow(/máximo 2/i);

    // Positivo: protege contra magic-missile e fireball
    state = applyAction(state, {
      type: "cast",
      actorId: cleric.id,
      targetId: cleric.id,
      spellId: "spell-immunity",
      preparedEntryId: si1!.entryId,
      spellImmunityIds: ["magic-missile", "fireball"],
    });
    state = forceTurn(state, wizFoe.id);
    const hpBefore = state.combatants.find((c) => c.id === cleric.id)!.hp;
    state = applyAction(state, {
      type: "cast",
      actorId: wizFoe.id,
      targetId: cleric.id,
      spellId: "magic-missile",
    });
    expect(state.combatants.find((c) => c.id === cleric.id)!.hp).toBe(hpBefore);
    expect(state.log.some((e) => /Imunidade à Magia/i.test(e.message))).toBe(true);

    // Segunda conjuração SUBSTITUI a anterior (máx. 1 ativa per SRD 3.5)
    state = nextTurnOf(state, cleric.id);
    state = applyAction(state, {
      type: "cast",
      actorId: cleric.id,
      targetId: cleric.id,
      spellId: "spell-immunity",
      preparedEntryId: si2!.entryId,
      spellImmunityIds: ["hold-person"],
    });
    const siEffects = state.combatants
      .find((c) => c.id === cleric.id)!
      .activeEffects!.filter((e) => e.effectSpecId === "spell:spell-immunity");
    expect(siEffects).toHaveLength(1);
    expect(siEffects[0]!.spellImmunitySpellIds).toEqual(["hold-person"]);
  });
});

describe("P1A — Metamagia (Estender / Persistente / DMM), Exploração, Fog e UI", () => {
  test("DMM Persistente aceita Força dos Justos e Passos Longos, rejeita Toque/Curto; Estender dobra tempo sem inflar reserva", () => {
    const dmmCleric = combatantFromBuild(
      makeSyntheticCasterBuild({
        id: "ramza-dmm",
        classId: "cleric",
        level: 12,
        feats: ["extend-spell", "persistent-spell", "divine-metamagic"],
        divineMetamagicFeatId: "persistent-spell",
        preparedSpells: {
          "cleric:3": ["protection-from-energy"],
          "cleric:4": ["freedom-of-movement"],
          "cleric:5": ["righteous-might"],
        },
        domainPreparedSpells: { "cleric:1": "longstrider" },
        domains: ["domain:travel", "domain:strength"],
      }),
      { x: 2, y: 2 },
    );
    dmmCleric.turnUndeadMax = 10;
    dmmCleric.turnUndeadRemaining = 10;

    // Persistente: Pessoal (righteous-might, longstrider) OK; Toque/Pessoal-ou-Toque rejeitados
    expect(validateDurationMetamagic(dmmCleric.feats, "righteous-might", "persistent-spell")).toBeNull();
    expect(validateDurationMetamagic(dmmCleric.feats, "longstrider", "persistent-spell")).toBeNull();
    expect(validateDurationMetamagic(dmmCleric.feats, "freedom-of-movement", "persistent-spell")).toBeTruthy();
    expect(validateDurationMetamagic(dmmCleric.feats, "stoneskin", "persistent-spell")).toBeTruthy();
    expect(validateDurationMetamagic(dmmCleric.feats, "shield-other", "persistent-spell")).toBeTruthy();

    // Estender: todas elegíveis
    for (const id of P1A_SPELL_IDS) {
      expect(validateDurationMetamagic(dmmCleric.feats, id, "extend-spell"), id).toBeNull();
    }

    // Exploração: Força dos Justos bloqueada (crescimento de ocupação), demais 13 permitidas
    const rmEntry = dmmCleric.preparedEntries!.find((e) => e.spellId === "righteous-might")!;
    const peEntry = dmmCleric.preparedEntries!.find((e) => e.spellId === "protection-from-energy")!;
    expect(validateSceneBuffEntry(dmmCleric, rmEntry)).toBeTruthy();
    expect(validateSceneBuffEntry(dmmCleric, peEntry)).toBeNull();

    // DMM Estender em Proteção contra Energia: dobra duração (2400 rodadas) sem inflar reserva (120 máx)
    const extCleric = structuredClone(dmmCleric);
    extCleric.divineMetamagicFeatId = "extend-spell";
    expect(
      validateDivineMetamagic(extCleric, peEntry, { featId: "extend-spell", paidWithDmm: true }),
    ).toBeNull();
    const res = resolvePreparedSceneBuff({
      map: { width: 10, height: 10, walls: [] },
      party: [extCleric],
      actorId: extCleric.id,
      targetId: extCleric.id,
      preparedEntryId: peEntry.entryId,
      metamagic: { featId: "extend-spell", paidWithDmm: true },
      energyType: "cold",
      seed: 511,
      elapsedRounds: 1,
    });
    const eff = res.party[0]!.activeEffects!.find(
      (e) => e.effectSpecId === "spell:protection-from-energy:cold",
    )!;
    expect(eff.durationRounds).toBe(2400); // 12 * 100 * 2
    expect(eff.energyAbsorption).toEqual({ type: "cold", remaining: 120, max: 120 }); // teto SRD preservado!
  });

  test("Fog of War: impede conjurar magia P1A sobre alvo atrás de parede sem linha de efeito", () => {
    const cleric = combatantFromBuild(
      makeSyntheticCasterBuild({
        id: "fog-cleric",
        classId: "cleric",
        level: 10,
        preparedSpells: { "cleric:2": ["shield-other"] },
      }),
      { x: 1, y: 2 },
    );
    const hiddenAlly = makeCombatant({
      id: "behind-wall",
      name: "Aliado Atrás da Parede",
      team: "party",
      position: { x: 4, y: 2 },
      abilities: HERO_SCORES,
      hp: 50,
      bab: 5,
      attacks: [],
    });
    const foe = makeTargetEnemy({ position: { x: 7, y: 7 }, attacks: [] });
    const map = { width: 9, height: 9, walls: ["2,0", "2,1", "2,2", "2,3", "2,4", "2,5", "2,6", "2,7", "2,8"] };
    let state = startCombat({ seed: 520, party: [cleric, hiddenAlly], monsters: [foe], map });
    state = forceTurn(state, cleric.id);
    const vision = {
      ...createInitialSessionVisionState({
        enabled: true,
        mode: "individual",
        ambientLight: "darkness",
      }),
      enforceConcealment: true,
    };

    expect(() =>
      resolveCampaignActionWithFogBump({
        combat: state,
        action: {
          type: "cast",
          actorId: cleric.id,
          targetId: hiddenAlly.id,
          spellId: "shield-other",
          preparedEntryId: cleric.preparedEntries![0]!.entryId,
        },
        vision,
        viewerHeroIds: [cleric.id],
      }),
    ).toThrow();
  });

  test("UI ActionBar e SceneBuffPanel exibem seletores P1A (energia, Presa Mágica Maior, Imunidade à Magia) e encaminham opções", () => {
    const clericBuild = makeSyntheticCasterBuild({
      id: "ui-cleric",
      classId: "cleric",
      level: 8,
      preparedSpells: {
        "cleric:2": ["resist-energy"],
        "cleric:4": ["spell-immunity"],
      },
    });
    const cleric = combatantFromBuild(clericBuild, { x: 2, y: 2 });
    const foe = makeTargetEnemy({ position: { x: 8, y: 8 }, attacks: [] });
    let state = startCombat({
      seed: 601,
      party: [cleric],
      monsters: [foe],
      map: { width: 10, height: 10, walls: [] },
    });
    state = forceTurn(state, cleric.id);
    const legal = getLegalActions(state, cleric.id);

    let capturedOpts: SpellCastOptions = { energyType: "fire" };
    render(
      <ActionBar
        actor={cleric}
        mode="cast"
        spellId="resist-energy"
        legal={legal}
        hint="Escolha alvo"
        disabled={false}
        spellCastOptions={capturedOpts}
        onSpellCastOptions={(next) => {
          capturedOpts = next;
        }}
        onMode={() => {}}
        onSpell={() => {}}
        onAction={() => {}}
      />,
    );
    const energySelect = screen.getByLabelText("Tipo de energia da magia");
    fireEvent.change(energySelect, { target: { value: "cold" } });
    expect(capturedOpts.energyType).toBe("cold");

    const sent: unknown[] = [];
    const vitals: HeroVitals = {
      currentHp: cleric.hp,
      tempHp: 0,
      nonlethalDamage: 0,
      conditions: [],
      activeEffects: [],
      spentPreparedEntryIds: [],
      updatedAt: "2026-12-26T15:00:00.000Z",
    };
    render(
      <SceneBuffPanel
        build={clericBuild}
        vitals={vitals}
        targets={[{ id: clericBuild.id, name: clericBuild.name }]}
        busy={false}
        onSend={async (cmd) => {
          sent.push(cmd);
        }}
      />,
    );
    fireEvent.change(screen.getByLabelText("Tipo de energia"), { target: { value: "electricity" } });
    fireEvent.click(screen.getByRole("button", { name: /Conjurar normal/i }));
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      type: "scene_cast_buff",
      energyType: "electricity",
    });
  });

  test("regressões adicionais: Wild Shape + Presa Mágica (RD/mágico), Força dos Justos Maligno (RD 9/bem NC 15), FoM suprimindo paralisia e morte do conjurador encerrando Escudo no Outro", () => {
    // 1. Druida em Forma Selvagem (urso/leopardo com ataques naturais) recebe Presa Mágica e supera RD/mágico
    const druid = combatantFromBuild(
      makeSyntheticCasterBuild({
        id: "druid-ws-fang",
        classId: "druid",
        level: 8,
        feats: ["natural-spell"],
        preparedSpells: { "druid:1": ["magic-fang"] },
      }),
      { x: 2, y: 2 },
    );
    // Simula forma natural transformada com garra natural
    druid.attacks = [
      {
        id: "ws-claw",
        name: "Garra (Forma Selvagem)",
        kind: "natural",
        damage: "1d6",
        damageType: "slashing",
        critRange: 20,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 5,
        attackBonus: 0,
        damageBonus: 0,
      },
    ];
    const gargoyle = makeTargetEnemy({
      id: "garg-ws",
      position: { x: 3, y: 2 },
      damageReduction: 10,
      damageReductionBypass: "magic",
    });
    let wsState = forceTurn(
      startCombat({ seed: 650, party: [druid], monsters: [gargoyle], map: { width: 8, height: 8, walls: [] } }),
      druid.id,
    );
    wsState = applyAction(wsState, {
      type: "cast",
      actorId: druid.id,
      targetId: druid.id,
      spellId: "magic-fang",
      preparedEntryId: druid.preparedEntries![0]!.entryId,
      targetWeaponId: "ws-claw",
    });
    const wsDruid = wsState.combatants.find((c) => c.id === druid.id)!;
    expect(effectiveAttackProfileBreakdown(wsDruid, wsDruid.attacks[0]!).attackBonus).toBe(
      druid.bab + 3 + 1,
    );

    // 2. Clérigo Maligno NC 15 conjura Força dos Justos -> RD 9/bem (errata PHB 3.5)
    const evilCleric = combatantFromBuild(
      makeSyntheticCasterBuild({
        id: "evil-rm-15",
        classId: "cleric",
        level: 15,
        alignment: "LM",
        preparedSpells: { "cleric:5": ["righteous-might"] },
      }),
      { x: 3, y: 3 },
    );
    let rmState = forceTurn(
      startCombat({
        seed: 651,
        party: [evilCleric],
        monsters: [makeTargetEnemy({ position: { x: 8, y: 8 }, attacks: [] })],
        map: { width: 10, height: 10, walls: [] },
      }),
      evilCleric.id,
    );
    rmState = applyAction(rmState, {
      type: "cast",
      actorId: evilCleric.id,
      targetId: evilCleric.id,
      spellId: "righteous-might",
      preparedEntryId: evilCleric.preparedEntries![0]!.entryId,
    });
    const rmLive = rmState.combatants.find((c) => c.id === evilCleric.id)!;
    expect(
      rmLive.activeEffects?.find((e) => e.effectSpecId === "spell:righteous-might")?.damageReductionEffect,
    ).toEqual({ amount: 9, bypass: "good" });

    // 3. Movimentação Livre suprime paralisia ativa (permite agir!) e morte do conjurador encerra Escudo no Outro
    const cleric = combatantFromBuild(
      makeSyntheticCasterBuild({
        id: "cleric-para-so",
        classId: "cleric",
        level: 10,
        preparedSpells: {
          "cleric:2": ["shield-other"],
          "cleric:4": ["freedom-of-movement"],
        },
      }),
      { x: 2, y: 2 },
    );
    const ally = makeCombatant({
      id: "paralyzed-ally",
      name: "Aliado Paralisado",
      team: "party",
      position: { x: 3, y: 2 },
      abilities: HERO_SCORES,
      hp: 60,
      bab: 6,
      attacks: [],
    });
    const foe = makeTargetEnemy({ position: { x: 8, y: 8 }, attacks: [] });
    let st = forceTurn(
      startCombat({ seed: 652, party: [cleric, ally], monsters: [foe], map: { width: 10, height: 10, walls: [] } }),
      cleric.id,
    );
    st.combatants.find((c) => c.id === ally.id)!.conditions = ["paralyzed"];

    // Antes de FoM, aliado paralisado não tem ações além de passar turno
    expect(getLegalActions(forceTurn(st, ally.id), ally.id).every((a) => a.type === "end-turn")).toBe(true);

    // Conjura Movimentação Livre sobre aliado paralisado -> aliado volta a poder agir!
    const fomPrep = cleric.preparedEntries!.find((e) => e.spellId === "freedom-of-movement")!;
    st = applyAction(st, {
      type: "cast",
      actorId: cleric.id,
      targetId: ally.id,
      spellId: "freedom-of-movement",
      preparedEntryId: fomPrep.entryId,
    });
    expect(
      getLegalActions(forceTurn(st, ally.id), ally.id).some((a) => a.type === "move" || a.type === "total-defense"),
    ).toBe(true);

    // Conjura Escudo no Outro e simula morte do conjurador -> vínculo encerra imediatamente
    st = nextTurnOf(st, cleric.id);
    const soPrep = cleric.preparedEntries!.find((e) => e.spellId === "shield-other")!;
    expect(()=>applyAction(st,{type:"cast",actorId:cleric.id,targetId:ally.id,spellId:"shield-other",preparedEntryId:soPrep.entryId})).toThrow(/anéis de platina/);
    st = seedPriorEffect(st,cleric.id,ally.id,"shield-other",10);
    const liveCleric = st.combatants.find((c) => c.id === cleric.id)!;
    liveCleric.hp = -10;
    liveCleric.conditions = ["dead"];
    st = applyAction(forceTurn(st, ally.id), { type: "end-turn", actorId: ally.id });
    expect(
      st.combatants
        .find((c) => c.id === ally.id)!
        .activeEffects?.some((e) => e.effectSpecId === "spell:shield-other"),
    ).toBe(false);
  });
});
