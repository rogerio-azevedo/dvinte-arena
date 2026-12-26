import { describe, expect, test } from "vitest";
import { combatantFromBuild, summarizeBuild } from "@/lib/game/build-character";
import { effectiveAbilityScoreDetailed } from "./ability-damage";
import { effectiveSaveBreakdown } from "./checks";
import {
  applyAction,
  publicAc,
  publicFlatFootedAc,
  publicTouchAc,
  startCombat,
} from "./combat/engine";
import { makeCombatant } from "./combat/factory";
import { effectiveSpeedFeet } from "./combat/monster-specials";
import { hasCondition } from "./conditions";
import {
  classifyEffectDuration,
  projectAuthorizedEffectiveSheetView,
  projectEffectiveSheetView,
  sanitizeActiveEffectsForViewer,
} from "./effective-sheet";
import type { ActiveEffect, ArenaMap, CharacterBuild, CombatState, Combatant, HeroVitals } from "./types";

const OPEN_MAP: ArenaMap = {
  width: 16,
  height: 12,
  walls: [],
};

/**
 * Fixture sintética inspirada em Clérigo nível 13 (Clérigo 3 / Inquisidor da Igreja 3 /
 * Servo Radiante 6 / Contemplativo 1) com equipamentos reais de melhoria/deflexão/resistência.
 * Nunca toca fichas reais do banco.
 */
function makeSyntheticCleric13Build(overrides: Partial<CharacterBuild> = {}): CharacterBuild {
  return {
    id: "synth-cleric-13",
    name: "Aurelio (Sintético Nv 13)",
    raceId: "human",
    classId: "cleric",
    level: 13,
    classes: [
      { classId: "cleric", level: 3 },
      { classId: "church-inquisitor", level: 3, advancesClassId: "cleric" },
      { classId: "radiant-servant-of-pelor", level: 6, advancesClassId: "cleric" },
      { classId: "contemplative", level: 1, advancesClassId: "cleric" },
    ],
    deityId: "pelor",
    domains: ["domain:sun", "domain:healing"],
    alignment: "LB",
    baseScores: { str: 14, dex: 12, con: 14, int: 10, wis: 17, cha: 14 },
    levelScores: { wis: 3 },
    skillRanks: {
      concentration: 16,
      heal: 10,
      spellcraft: 12,
      "knowledge-religion": 12,
    },
    feats: ["extra-turning", "extend-spell", "persistent-spell", "divine-metamagic", "iron-will"],
    divineMetamagicFeatId: "persistent-spell",
    weaponId: "quarterstaff",
    armorId: "breastplate",
    shieldId: null,
    gear: {
      waist: "belt-giant-strength-4",
      neck: "amulet-natural-armor-1",
      shoulders: "cloak-resistance-1",
      ring1: "ring-protection-1",
    },
    grimoire: {
      preparedSpells: {
        "cleric:0": ["resistance"],
        "cleric:1": ["bless", "shield-of-faith"],
        "cleric:2": ["bulls-strength", "aid", "owls-wisdom", "bears-endurance"],
        "cleric:3": ["prayer", "magic-vestment", "magic-circle-against-evil", "dispel-magic", "spikes"],
        "cleric:4": ["recitation", "luminous-armor-greater"],
        "cleric:5": ["righteous-wrath-of-the-faithful"],
      },
    },
    spells: [
      "bulls-strength",
      "barkskin",
      "resistance",
      "prayer",
      "bless",
      "recitation",
      "righteous-wrath-of-the-faithful",
      "haste",
      "shield-of-faith",
      "magic-vestment",
      "magic-circle-against-evil",
      "luminous-armor-greater",
      "aid",
      "owls-wisdom",
      "bears-endurance",
      "heroism",
      "spikes",
      "dispel-magic",
    ],
    xp: 78_000,
    ...overrides,
  };
}

/** Fixture sintética de Druida nível 8 para Forma Selvagem e equipamentos mesclados. */
function makeSyntheticDruid8Build(overrides: Partial<CharacterBuild> = {}): CharacterBuild {
  return {
    id: "synth-druid-8",
    name: "Sylva (Sintética Nv 8)",
    raceId: "human",
    classId: "druid",
    level: 8,
    alignment: "N",
    baseScores: { str: 14, dex: 14, con: 14, int: 10, wis: 16, cha: 10 },
    levelScores: { wis: 2 },
    skillRanks: { concentration: 11, spot: 10, listen: 10 },
    feats: ["improved-initiative"],
    weaponId: "quarterstaff",
    armorId: "leather",
    shieldId: null,
    gear: {
      waist: "belt-giant-strength-4",
      neck: "amulet-natural-armor-1",
    },
    grimoire: {
      preparedSpells: {
        "druid:2": ["bulls-strength", "barkskin"],
        "druid:3": ["cure-moderate-wounds"],
      },
    },
    spells: ["bulls-strength", "barkskin", "cure-moderate-wounds"],
    xp: 28_000,
    ...overrides,
  };
}

/** Fixture sintética de Bárbaro nível 6 para Fúria, Heroísmo e Fadiga. */
function makeSyntheticBarbarian6Build(overrides: Partial<CharacterBuild> = {}): CharacterBuild {
  return {
    id: "synth-barb-6",
    name: "Korg (Sintético Nv 6)",
    raceId: "human",
    classId: "barbarian",
    level: 6,
    alignment: "CN",
    baseScores: { str: 16, dex: 14, con: 16, int: 8, wis: 10, cha: 8 },
    levelScores: { str: 1 },
    skillRanks: { climb: 9, jump: 9, intimidate: 8 },
    feats: ["power-attack", "cleave"],
    weaponId: "greatsword",
    armorId: "chain-shirt",
    shieldId: null,
    spells: [],
    xp: 15_000,
    ...overrides,
  };
}

function makeDummyEnemy(
  id = "enemy-1",
  x = 5,
  y = 5,
  overrides: Partial<Parameters<typeof makeCombatant>[0]> & { initiativeBonus?: number } = {},
): Combatant {
  const { initiativeBonus, ...rest } = overrides;
  const c = makeCombatant({
    id,
    name: "Orc Treino",
    team: "monsters",
    kind: "monster",
    position: { x, y },
    abilities: { str: 16, dex: 10, con: 14, int: 8, wis: 8, cha: 8 },
    hp: 200,
    bab: 4,
    attacks: [
      {
        id: "falchion",
        name: "Falcione",
        kind: "melee",
        damage: "2d4",
        damageType: "slashing",
        critRange: 18,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 5,
        attackBonus: 0,
        damageBonus: 0,
      },
    ],
    creatureType: "Humanoid",
    ...rest,
  });
  if (initiativeBonus !== undefined) c.initiativeBonus = initiativeBonus;
  return c;
}

function advanceTo(state: CombatState, actorId: string, maxSteps = 20): CombatState {
  let cur = state;
  for (let i = 0; i < maxSteps; i += 1) {
    const active = cur.initiative[cur.turnIndex];
    if (active?.id === actorId) return cur;
    if (!active) break;
    cur = applyAction(cur, { type: "end-turn", actorId: active.id });
  }
  return cur;
}

function nextTurnOf(state: CombatState, actorId: string): CombatState {
  const active = state.initiative[state.turnIndex];
  const stepped = active ? applyAction(state, { type: "end-turn", actorId: active.id }) : state;
  return advanceTo(stepped, actorId);
}

function assertSheetMatchesCombatEngine(build: CharacterBuild, state: CombatState, actorId: string) {
  const combatant = state.combatants.find((c) => c.id === actorId)!;
  const view = projectEffectiveSheetView({
    build,
    combatant,
    combat: state,
    context: "arena-local",
    viewerRole: "owner",
  });

  // 1. Seis atributos idênticos ao motor
  for (const ab of ["str", "dex", "con", "int", "wis", "cha"] as const) {
    expect(view.abilities[ab].currentScore).toBe(effectiveAbilityScoreDetailed(combatant, ab));
  }

  // 2. CA normal, toque, surpreso e efetiva idênticas ao motor
  expect(view.ac.normal.current).toBe(publicAc({ ...combatant, flatFooted: false }, state));
  expect(view.ac.touch.current).toBe(publicTouchAc(combatant, state));
  expect(view.ac.flatFooted.current).toBe(publicFlatFootedAc(combatant, state));
  expect(view.ac.currentEffectiveAc).toBe(publicAc(combatant, state));

  // 3. Fortitude / Reflexos / Vontade idênticos ao motor
  expect(view.saves.fort.current).toBe(effectiveSaveBreakdown(combatant, "fort").total);
  expect(view.saves.ref.current).toBe(effectiveSaveBreakdown(combatant, "ref").total);
  expect(view.saves.will.current).toBe(effectiveSaveBreakdown(combatant, "will").total);

  // 4. Deslocamento idêntico ao motor
  expect(view.speed.primary.currentFeet).toBe(effectiveSpeedFeet(combatant));

  // 5. BBA inalterado
  expect(view.bab.current).toBe(combatant.bab);
  expect(view.bab.delta).toBe(0);

  // 6. Serializável 100% em JSON
  expect(JSON.parse(JSON.stringify(view))).toEqual(view);

  return view;
}

describe("Fatia A — EffectiveSheetView: projeção pura, paridade com motor e regras 3.5 de acumulação", () => {
  test("Cinto FOR +4 e Força do Touro +4 NÃO acumulam (supressão explícita); Cinto +2 + Força do Touro +4 soma +2 líquido", () => {
    const buildBelt4 = makeSyntheticCleric13Build();
    const hero4 = combatantFromBuild(buildBelt4, { x: 2, y: 5 });
    hero4.initiativeBonus = 20;
    const enemy = makeDummyEnemy("orc", 4, 5, { initiativeBonus: -20 });

    let state = startCombat({ seed: 101, party: [hero4], monsters: [enemy], map: OPEN_MAP });
    state = advanceTo(state, buildBelt4.id);

    // Base com Cinto +4: FOR 14 + 4 = 18
    const before = assertSheetMatchesCombatEngine(buildBelt4, state, buildBelt4.id);
    expect(before.abilities.str.baseScore).toBe(18);
    expect(before.abilities.str.currentScore).toBe(18);
    expect(before.abilities.str.scoreDelta).toBe(0);

    // Conjura Força do Touro (+4 melhoria) — ANTES de encerrar turno!
    state = applyAction(state, {
      type: "cast",
      actorId: buildBelt4.id,
      spellId: "bulls-strength",
      targetId: buildBelt4.id,
    });
    const afterBelt4 = assertSheetMatchesCombatEngine(buildBelt4, state, buildBelt4.id);
    // Melhoria +4 NÃO acumula com Cinto +4 => FOR continua 18, delta 0!
    expect(afterBelt4.abilities.str.currentScore).toBe(18);
    expect(afterBelt4.abilities.str.scoreDelta).toBe(0);
    expect(
      afterBelt4.abilities.str.contributions.some(
        (c) => c.bonusType === "enhancement" && c.status === "suppressed" && /Força do Touro/i.test(c.label),
      ),
    ).toBe(true);
    const bullItem = afterBelt4.activeEffects.find((e) => e.effectSpecId === "spell:bulls-strength");
    expect(bullItem?.effectiveState).toBe("suppressed");

    // Agora com Manoplas da Força do Ogro (+2 FOR): Força do Touro (+4) supera +2 => +2 líquido (16 -> 18)
    const buildBelt2 = makeSyntheticCleric13Build({
      id: "synth-cleric-belt2",
      gear: { hands: "gauntlets-ogre-power" },
    });
    const hero2 = combatantFromBuild(buildBelt2, { x: 2, y: 5 });
    hero2.initiativeBonus = 20;
    let state2 = startCombat({ seed: 102, party: [hero2], monsters: [makeDummyEnemy("orc", 4, 5, { initiativeBonus: -20 })], map: OPEN_MAP });
    state2 = advanceTo(state2, buildBelt2.id);
    state2 = applyAction(state2, {
      type: "cast",
      actorId: buildBelt2.id,
      spellId: "bulls-strength",
      targetId: buildBelt2.id,
    });
    const afterBelt2 = assertSheetMatchesCombatEngine(buildBelt2, state2, buildBelt2.id);
    expect(afterBelt2.abilities.str.baseScore).toBe(16);
    expect(afterBelt2.abilities.str.currentScore).toBe(18);
    expect(afterBelt2.abilities.str.scoreDelta).toBe(2);
    expect(
      afterBelt2.abilities.str.contributions.some(
        (c) => c.bonusType === "enhancement" && c.status === "suppressed" && /Equipamento/i.test(c.label),
      ),
    ).toBe(true);
  });

  test("Pele de Árvore (+5 em NC 13) + Amuleto AN +2 = +3 líquidos na CA Normal/Surpreso e +0 na CA de Toque", () => {
    const build = makeSyntheticCleric13Build();
    const hero = combatantFromBuild(build, { x: 2, y: 5 });
    // Simula Amuleto de Armadura Natural +2 no combatente (melhoria +2 em AN)
    hero.naturalArmorEnhancement = 2;
    hero.spells = [...hero.spells, { id: "barkskin", remaining: 1 }];
    hero.preparedEntries = [
      ...(hero.preparedEntries ?? []),
      {
        entryId: "qa-eff:barkskin",
        spellId: "barkskin",
        progressionId: "cleric",
        circle: 2,
        domainRestricted: false,
        spent: false,
        executable: true,
      },
    ];
    hero.initiativeBonus = 20;
    let state = startCombat({ seed: 201, party: [hero], monsters: [makeDummyEnemy("orc", 4, 5, { initiativeBonus: -20 })], map: OPEN_MAP });
    state = advanceTo(state, build.id);

    const baseAcWithAmulet2 = publicAc({ ...state.combatants.find((c) => c.id === build.id)!, flatFooted: false }, state);
    state = applyAction(state, {
      type: "cast",
      actorId: build.id,
      spellId: "barkskin",
      targetId: build.id,
    });
    const afterView = assertSheetMatchesCombatEngine(build, state, build.id);

    // Amuleto +2 + Pele de Árvore +5 (NC 13) => +3 líquidos sobre base com Amuleto +2 (NÃO +5!)
    expect(afterView.ac.normal.current).toBe(baseAcWithAmulet2 + 3);
    expect(afterView.ac.touch.delta).toBe(0);
    expect(
      afterView.ac.normal.contributions.some(
        (c) => c.label.includes("Amuleto") && c.status === "suppressed",
      ),
    ).toBe(true);
    expect(
      afterView.ac.normal.contributions.some(
        (c) => c.label.includes("Pele de Árvore") && c.status === "applied" && c.value === 5,
      ),
    ).toBe(true);
  });

  test("Escudo da Fé vs Anel de Proteção +1, Resistência vs Manto +1, Moral (Ira Justa/Heroísmo/Bênção), Sorte (Recitação/Oração) e Velocidade/Lentidão", () => {
    const build = makeSyntheticCleric13Build();
    const hero = combatantFromBuild(build, { x: 3, y: 5 });
    // Garante disponibilidade das magias de buff do cenário (incluindo Heroísmo e Velocidade para testar empilhamento completo)
    for (const id of ["righteous-wrath-of-the-faithful", "bless", "heroism", "recitation", "prayer", "haste", "shield-of-faith", "resistance", "magic-circle-against-evil"]) {
      if (!hero.spells.some((s) => s.id === id)) hero.spells.push({ id, remaining: 1 });
      if (!hero.preparedEntries?.some((e) => e.spellId === id && e.executable && !e.spent)) {
        hero.preparedEntries = [
          ...(hero.preparedEntries ?? []),
          {
            entryId: `qa-stack:${id}`,
            spellId: id,
            progressionId: "cleric",
            circle: 3,
            domainRestricted: false,
            spent: false,
            executable: true,
          },
        ];
      }
    }
    hero.initiativeBonus = 20;
    const foe = makeDummyEnemy("orc", 4, 5, { initiativeBonus: -20 });

    let state = startCombat({ seed: 301, party: [hero], monsters: [foe], map: OPEN_MAP });
    state = advanceTo(state, build.id);
    const baseView = assertSheetMatchesCombatEngine(build, state, build.id);

    // 1. Escudo da Fé em NC 13 => +4 deflexão sobre Anel +1 => +3 líquido em Normal, Toque e Surpreso
    state = applyAction(state, { type: "cast", actorId: build.id, spellId: "shield-of-faith", targetId: build.id });
    const vSof = assertSheetMatchesCombatEngine(build, state, build.id);
    expect(vSof.ac.normal.delta).toBe(3);
    expect(vSof.ac.touch.delta).toBe(3);
    expect(vSof.ac.flatFooted.delta).toBe(3);

    // 2. Resistência (+1) NÃO soma sobre Manto da Resistência +1!
    state = nextTurnOf(state, build.id);
    state = applyAction(state, { type: "cast", actorId: build.id, spellId: "resistance", targetId: build.id });
    const vRes = assertSheetMatchesCombatEngine(build, state, build.id);
    expect(vRes.saves.fort.delta).toBe(0);
    expect(vRes.saves.ref.delta).toBe(0);
    expect(vRes.saves.will.delta).toBe(0);
    expect(vRes.activeEffects.find((e) => e.effectSpecId === "spell:resistance")?.effectiveState).toBe("suppressed");

    // 3. Ira Justa (+3 moral melee) + Bênção (+1 moral) + Heroísmo (+2 moral) + Recitação (+3 sorte) + Oração (+1 sorte) + Velocidade (+1 untyped, +1 CA, +1 Ref, +30 pés)
    for (const spellId of ["righteous-wrath-of-the-faithful", "bless", "heroism", "recitation", "prayer", "haste"]) {
      state = nextTurnOf(state, build.id);
      state = applyAction(state, { type: "cast", actorId: build.id, spellId, targetId: build.id });
    }
    const vAll = assertSheetMatchesCombatEngine(build, state, build.id);

    // Ataque corpo a corpo: +3 (moral Ira Justa) + 3 (sorte Recitação mesma divindade) + 1 (Velocidade untyped) = +7!
    expect(vAll.attacks[0]!.attackDelta).toBe(7);
    // Ataque extra presente, mas 2ª fonte suprimida (Velocidade vs Ira Justa)
    expect(vAll.attacks[0]!.hasExtraAttack).toBe(true);
    expect(vAll.attacks[0]!.extraAttackSuppressedLabels.length).toBeGreaterThanOrEqual(1);

    // Verifica paridade LITERAL com `resolveAttack` executando um golpe real!
    state = nextTurnOf(state, build.id);
    const logStart = state.log.length;
    state = applyAction(state, {
      type: "attack",
      actorId: build.id,
      targetId: "orc",
      attackId: build.weaponId,
    });
    const attackLog = state.log.slice(logStart).find((e) => e.type === "hit" || e.type === "miss")!;
    expect(attackLog.bonus).toBe(vAll.attacks[0]!.currentAttackBonus);

    // CA Normal: +3 deflexão líquida (Escudo da Fé +4 vs Anel +1) + 3 sorte (Recitação) + 1 esquiva (Velocidade) = +7
    expect(vAll.ac.normal.delta).toBe(7);
    // Saves: +2 moral (Heroísmo) + 3 sorte (Recitação) = +5 Fort/Will; +6 Ref (+1 Velocidade)
    expect(vAll.saves.fort.delta).toBe(5);
    expect(vAll.saves.will.delta).toBe(5);
    expect(vAll.saves.ref.delta).toBe(6);
    // Deslocamento: +30 pés (Velocidade)
    expect(vAll.speed.primary.deltaFeet).toBe(30);
    expect(vAll.speed.primary.currentFeet).toBe(baseView.speed.primary.baseFeet + 30);

    // 4. Círculo Mágico contra o Mal aparece como CONTEXTUAL (não infla CA/TR incondicional!)
    state = nextTurnOf(state, build.id);
    state = applyAction(state, {
      type: "cast",
      actorId: build.id,
      spellId: "magic-circle-against-evil",
      targetId: build.id,
    });
    const vCircle = assertSheetMatchesCombatEngine(build, state, build.id);
    expect(vCircle.ac.normal.delta).toBe(7); // Inalterado!
    expect(vCircle.ac.normal.contextual.some((c) => /Círculo Mágico/i.test(c.label))).toBe(true);
    expect(vCircle.saves.will.contextual.some((c) => /Círculo Mágico/i.test(c.label))).toBe(true);
  });

  test("Sabedoria da Coruja (+4 SAB) atualiza CD de magias e Vontade; Ajuda mantém PV temporários separados", () => {
    const build = makeSyntheticCleric13Build();
    const hero = combatantFromBuild(build, { x: 2, y: 5 });
    hero.initiativeBonus = 20;
    let state = startCombat({ seed: 401, party: [hero], monsters: [makeDummyEnemy("orc", 8, 5, { initiativeBonus: -20 })], map: OPEN_MAP });
    state = advanceTo(state, build.id);

    const before = assertSheetMatchesCombatEngine(build, state, build.id);
    const clericProgBefore = before.spellcasting.find((p) => p.listId === "cleric")!;
    const dcCircle1Before = clericProgBefore.dcByCircle.find((d) => d.circle === 1)!.baseDc;

    state = applyAction(state, { type: "cast", actorId: build.id, spellId: "owls-wisdom", targetId: build.id });
    state = nextTurnOf(state, build.id);
    state = applyAction(state, { type: "cast", actorId: build.id, spellId: "aid", targetId: build.id });

    const after = assertSheetMatchesCombatEngine(build, state, build.id);
    expect(after.abilities.wis.scoreDelta).toBe(4);
    expect(after.abilities.wis.modDelta).toBe(2);
    expect(after.saves.will.delta).toBe(2);
    const clericProgAfter = after.spellcasting.find((p) => p.listId === "cleric")!;
    expect(clericProgAfter.dcByCircle.find((d) => d.circle === 1)!.currentDc).toBe(dcCircle1Before + 2);

    // PV temporários da Ajuda são SEPARADOS de currentHp e currentMaxHp!
    expect(after.hp.tempHp).toBeGreaterThanOrEqual(11);
    expect(after.hp.currentMaxHp).toBe(before.hp.baseMaxHp);
    expect(after.hp.maxHpDelta).toBe(0);
    expect(after.activeEffects.some((e) => e.effectSpecId === "resource:temp-hp")).toBe(true);
  });

  test("Druida em Forma Selvagem (Fleshraker): mescla Cinto/Amuleto, aplica buffs independentes na forma, exibe ataques naturais e reverte limpo", () => {
    const build = makeSyntheticDruid8Build();
    const hero = combatantFromBuild(build, { x: 3, y: 5 });
    hero.initiativeBonus = 20;
    let state = startCombat({ seed: 501, party: [hero], monsters: [makeDummyEnemy("orc", 10, 5, { initiativeBonus: -20 })], map: OPEN_MAP });
    state = advanceTo(state, build.id);

    // Conjura Força do Touro (suprimida pelo Cinto +4 na forma humana!) e Pele de Árvore (+3 sobre Amuleto +2 => +1 líquido)
    state = applyAction(state, { type: "cast", actorId: build.id, spellId: "bulls-strength", targetId: build.id });
    state = nextTurnOf(state, build.id);
    state = applyAction(state, { type: "cast", actorId: build.id, spellId: "barkskin", targetId: build.id });

    const preForm = assertSheetMatchesCombatEngine(build, state, build.id);
    expect(preForm.abilities.str.currentScore).toBe(18); // Cinto +4 suprime Força do Touro +4
    expect(preForm.ac.normal.delta).toBe(2); // Pele de Árvore +3 (NC 8) vs Amuleto +1 = +2 líquido

    // Transforma em Fleshraker (mescla Cinto +4 e Amuleto +2 e armadura de couro!)
    state = nextTurnOf(state, build.id);
    state = applyAction(state, {
      type: "transform",
      actorId: build.id,
      formId: "fleshraker",
      transformationSource: "wild-shape",
    });

    const inForm = assertSheetMatchesCombatEngine(build, state, build.id);
    expect(inForm.capabilities.isTransformed).toBe(true);
    expect(inForm.capabilities.equipmentMelded).toBe(true);
    expect(inForm.capabilities.canCastInCurrentForm).toBe(false);
    // Agora o Cinto está mesclado => Força do Touro (+4) aplica integralmente sobre FOR 17 do Fleshraker = 21!
    expect(inForm.abilities.str.currentScore).toBe(21);
    expect(inForm.abilities.str.contributions.some((c) => c.status === "suppressed" && /mesclad/i.test(c.reasonPt ?? ""))).toBe(true);
    // Ataques naturais do Fleshraker presentes
    expect(inForm.attacks.length).toBeGreaterThanOrEqual(3);
    expect(inForm.attacks.every((a) => a.kind === "natural")).toBe(true);
    expect(inForm.speed.primary.currentFeet).toBe(50);

    // Reverte para forma natural: equipamento retorna e volta ao estado esperado!
    state = nextTurnOf(state, build.id);
    state = applyAction(state, { type: "revert-form", actorId: build.id });
    const reverted = assertSheetMatchesCombatEngine(build, state, build.id);
    expect(reverted.capabilities.isTransformed).toBe(false);
    expect(reverted.abilities.str.currentScore).toBe(18);
    expect(reverted.speed.primary.currentFeet).toBe(30);
  });

  test("Bárbaro em Fúria + Heroísmo (não empilha moral em Vontade) e Fadiga pós-fúria + Dissipação limpa de buffs", () => {
    const build = makeSyntheticBarbarian6Build();
    const barb = combatantFromBuild(build, { x: 2, y: 5 });
    barb.initiativeBonus = 20;
    const mage = makeCombatant({
      id: "ally-mage",
      name: "Mago",
      team: "party",
      position: { x: 3, y: 5 },
      abilities: { str: 10, dex: 14, con: 12, int: 18, wis: 12, cha: 10 },
      hp: 40,
      bab: 3,
      attacks: [],
      casterLevel: 10,
      spellcasting: "prepared",
      spellAbility: "int",
      spells: [
        { id: "heroism", remaining: 1 },
        { id: "bulls-strength", remaining: 1 },
        { id: "shield-of-faith", remaining: 1 },
      ],
    });
    const enemy = makeDummyEnemy("orc", 9, 5, {
      initiativeBonus: -20,
      casterLevel: 20,
      spellcasting: "prepared",
      spellAbility: "int",
      spells: [{ id: "dispel-magic", remaining: 2 }],
    });

    let state = startCombat({ seed: 601, party: [barb, mage], monsters: [enemy], map: OPEN_MAP });
    state = advanceTo(state, build.id);
    const baseView = assertSheetMatchesCombatEngine(build, state, build.id);

    // Bárbaro entra em fúria (+4 FOR, +4 CON, +12 PV máx/atual, +2 Fort, +2 Vont moral, -2 CA)
    state = applyAction(state, { type: "rage", actorId: build.id });
    const rageView = assertSheetMatchesCombatEngine(build, state, build.id);
    expect(rageView.abilities.str.scoreDelta).toBe(4);
    expect(rageView.abilities.con.scoreDelta).toBe(4);
    expect(rageView.hp.maxHpDelta).toBe(12);
    expect(rageView.ac.normal.delta).toBe(-2);
    expect(rageView.saves.fort.delta).toBe(2);
    expect(rageView.saves.will.delta).toBe(2);

    // Mago aplica Heroísmo (+2 moral ataque/TRs), Força do Touro (+4 FOR) e Escudo da Fé (+3 deflexão)
    state = advanceTo(state, "ally-mage");
    state = applyAction(state, { type: "cast", actorId: "ally-mage", spellId: "heroism", targetId: build.id });
    state = nextTurnOf(state, "ally-mage");
    state = applyAction(state, { type: "cast", actorId: "ally-mage", spellId: "bulls-strength", targetId: build.id });
    state = nextTurnOf(state, "ally-mage");
    state = applyAction(state, { type: "cast", actorId: "ally-mage", spellId: "shield-of-faith", targetId: build.id });

    const ragedBuffed = assertSheetMatchesCombatEngine(build, state, build.id);
    // Vontade: Fúria (+2 moral) + Heroísmo (+2 moral) NÃO acumulam => apenas +2!
    expect(ragedBuffed.saves.will.delta).toBe(2);
    // Fortitude: Fúria (+2 via CON) + Heroísmo (+2 moral) => +4!
    expect(ragedBuffed.saves.fort.delta).toBe(4);
    // FOR: +4 Fúria + 4 Força do Touro (sem Cinto) => +8!
    expect(ragedBuffed.abilities.str.scoreDelta).toBe(8);

    // Inimigo dissipa efeitos no Bárbaro (NC 20 => dissipação garantida em quase todos; checamos retorno dos dissipados!)
    state = advanceTo(state, "orc");
    state = applyAction(state, { type: "cast", actorId: "orc", spellId: "dispel-magic", targetId: build.id });
    const afterDispelCombatant = state.combatants.find((c) => c.id === build.id)!;
    // Se bulls-strength foi dissipado, abilityBonus.str DEVE ter sido limpo!
    if (!afterDispelCombatant.activeEffects?.some((e) => e.effectSpecId === "spell:bulls-strength")) {
      expect(afterDispelCombatant.abilityBonus?.str).toBeUndefined();
    }
    // Se shield-of-faith foi dissipado, deflection DEVE ter voltado a 0!
    if (!afterDispelCombatant.activeEffects?.some((e) => e.effectSpecId === "spell:shield-of-faith")) {
      expect(afterDispelCombatant.deflection).toBe(0);
    }
    assertSheetMatchesCombatEngine(build, state, build.id);

    // Verifica expiração natural de Força do Touro em 1 rodada (volta exatamente à base sem drift!)
    const freshBarb = combatantFromBuild(build, { x: 2, y: 5 });
    freshBarb.initiativeBonus = 20;
    freshBarb.spells = [{ id: "bulls-strength", remaining: 1 }];
    freshBarb.casterLevel = 1;
    freshBarb.spellcasting = "prepared";
    let expState = startCombat({ seed: 602, party: [freshBarb], monsters: [makeDummyEnemy("orc", 9, 5, { initiativeBonus: -20 })], map: OPEN_MAP });
    expState = advanceTo(expState, build.id);
    expState = applyAction(expState, { type: "cast", actorId: build.id, spellId: "bulls-strength", targetId: build.id });
    const buffedBarb = expState.combatants.find((c) => c.id === build.id)!;
    buffedBarb.activeEffects![0]!.remainingRounds = 1;
    expect(assertSheetMatchesCombatEngine(build, expState, build.id).abilities.str.scoreDelta).toBe(4);
    expState = nextTurnOf(expState, build.id);
    const expiredView = assertSheetMatchesCombatEngine(build, expState, build.id);
    expect(expiredView.abilities.str.currentScore).toBe(baseView.abilities.str.baseScore);
    expect(expiredView.abilities.str.scoreDelta).toBe(0);
    expect(expState.combatants.find((c) => c.id === build.id)!.abilityBonus?.str).toBeUndefined();
  });

  test("Classificação rigorosa de duração: null NUNCA vira Permanente; distingue 24h Persistente, Permanente, Concentração, Mantido e Rodadas/Min/Horas", () => {
    const mk = (partial: Partial<ActiveEffect>): ActiveEffect => ({
      id: "e1",
      effectSpecId: "test:eff",
      appliedRound: 1,
      conditions: [],
      ...partial,
    });

    // null sem durationKind => unknown-gm (NUNCA permanente!)
    const legacyNull = classifyEffectDuration(mk({ remainingRounds: null, durationRounds: null }));
    expect(legacyNull.kind).toBe("unknown-gm");
    expect(legacyNull.isPermanent).toBe(false);
    expect(legacyNull.isPersistent24h).toBe(false);
    expect(legacyNull.labelPt).toMatch(/indefinida|Mestre/i);

    // Permanente explícito
    const perm = classifyEffectDuration(mk({ remainingRounds: null, durationKind: "permanent" }));
    expect(perm.kind).toBe("permanent");
    expect(perm.isPermanent).toBe(true);
    expect(perm.isPersistent24h).toBe(false);

    // Persistente 24h explícito (NÃO é permanente!)
    const p24 = classifyEffectDuration(
      mk({ remainingRounds: 14400, durationRounds: 14400, durationKind: "hours-24", isPersistentSpell: true }),
    );
    expect(p24.kind).toBe("hours-24");
    expect(p24.isPersistent24h).toBe(true);
    expect(p24.isPermanent).toBe(false);
    expect(p24.isLongDuration).toBe(true);

    // Concentração e Mantido
    expect(classifyEffectDuration(mk({ durationKind: "concentration", remainingRounds: 5 })).kind).toBe("concentration");
    expect(classifyEffectDuration(mk({ durationKind: "sustained", remainingRounds: null })).kind).toBe("sustained");

    // Rodadas / Minutos / Horas (6s por rodada)
    const r5 = classifyEffectDuration(mk({ remainingRounds: 5, durationRounds: 5 }));
    expect(r5.kind).toBe("rounds");
    expect(r5.remainingSeconds).toBe(30);

    const m10 = classifyEffectDuration(mk({ remainingRounds: 100, durationRounds: 100 }));
    expect(m10.kind).toBe("minutes");
    expect(m10.remainingSeconds).toBe(600);

    const h12 = classifyEffectDuration(mk({ remainingRounds: 7200, durationRounds: 7200 }));
    expect(h12.kind).toBe("hours");
    expect(h12.isLongDuration).toBe(true);
    expect(h12.isPermanent).toBe(false);
  });

  test("Autorização, privacidade, fontes ocultas, HeroVitals fora de combate e zero mutação em leitura", () => {
    const build = makeSyntheticCleric13Build();
    const vitals: HeroVitals = {
      currentHp: 62,
      maxHpSnapshot: summarizeBuild(build).hp,
      nonlethalDamage: 5,
      conditions: ["shaken"],
      activeEffects: [
        {
          id: "eff-public",
          effectSpecId: "spell:barkskin",
          appliedRound: 1,
          durationRounds: 1300,
          remainingRounds: 1200,
          durationKind: "minutes",
          sourceActorId: "hidden-npc-42",
          sourceLabel: "Clérigo Sombrio Secreto",
          conditions: [],
          label: "Pele de Árvore",
          naturalArmorBonus: 5,
          naturalArmorBonusType: "enhancement",
          dispellable: true,
        },
        {
          id: "eff-gm-secret",
          effectSpecId: "gm:curse-secret",
          appliedRound: 1,
          remainingRounds: null,
          durationKind: "unknown-gm",
          hiddenFromPlayers: true,
          visibility: "gm-only",
          conditions: [],
          label: "Marca Secreta do Culto",
        },
        {
          id: "eff-owner-only",
          effectSpecId: "gm:personal-omen",
          appliedRound: 1,
          remainingRounds: null,
          durationKind: "unknown-gm",
          visibility: "owner-only",
          conditions: [],
          label: "Presságio Pessoal",
        },
      ],
      abilityDamage: { con: 2 },
      abilityDrain: { wis: 2 },
      updatedAt: "2026-12-25T22:00:00.000Z",
    };

    const buildSnapshot = JSON.stringify(build);
    const vitalsSnapshot = JSON.stringify(vitals);
    const hiddenActors = new Set(["hidden-npc-42"]);

    // 1. Dono vê efeito público e owner-only, mas NÃO vê gm-only nem ID/nome da fonte oculta!
    const ownerView = projectAuthorizedEffectiveSheetView({
      build,
      vitals,
      context: "gm-scene",
      viewerRole: "owner",
      hiddenActorIds: hiddenActors,
    })!;
    expect(ownerView).not.toBeNull();
    expect(ownerView.hasLiveState).toBe(true);
    expect(ownerView.activeEffects.some((e) => e.id === "eff-gm-secret")).toBe(false);
    expect(ownerView.activeEffects.some((e) => e.id === "eff-owner-only")).toBe(true);
    const pubItem = ownerView.activeEffects.find((e) => e.id === "eff-public")!;
    expect(pubItem.originLabelPt).toBe("Origem oculta");
    expect(JSON.stringify(ownerView)).not.toContain("hidden-npc-42");
    expect(JSON.stringify(ownerView)).not.toContain("Marca Secreta do Culto");

    // 2. Aliado NÃO vê owner-only nem gm-only
    const allyView = projectAuthorizedEffectiveSheetView({
      build,
      vitals,
      context: "gm-scene",
      viewerRole: "ally",
      hiddenActorIds: hiddenActors,
    })!;
    expect(allyView.activeEffects.some((e) => e.id === "eff-owner-only")).toBe(false);
    expect(allyView.activeEffects.some((e) => e.id === "eff-gm-secret")).toBe(false);

    // 3. GM vê tudo
    const gmView = projectAuthorizedEffectiveSheetView({
      build,
      vitals,
      context: "gm-scene",
      viewerRole: "gm",
      hiddenActorIds: hiddenActors,
    })!;
    expect(gmView.activeEffects.some((e) => e.id === "eff-gm-secret")).toBe(true);
    expect(gmView.activeEffects.some((e) => e.id === "eff-owner-only")).toBe(true);

    // 4. Oponente PvP e jogador inspecionando inimigo => BLOQUEADO (null)
    const enemy = makeDummyEnemy("boss-1");
    expect(
      projectAuthorizedEffectiveSheetView({
        combatant: enemy,
        context: "gm-combat",
        viewerRole: "owner",
      }),
    ).toBeNull();
    expect(
      projectAuthorizedEffectiveSheetView({
        build,
        vitals,
        context: "arena-pvp",
        viewerRole: "opponent",
      }),
    ).toBeNull();

    // 5. Dano de CON e Dreno de SAB refletidos corretamente via vitals fora de combate
    expect(ownerView.abilities.con.scoreDelta).toBe(-2);
    expect(ownerView.abilities.wis.scoreDelta).toBe(-2);
    expect(ownerView.hp.nonlethalDamage).toBe(5);
    expect(hasCondition({ conditions: vitals.conditions } as Combatant, "shaken")).toBe(true);

    // 6. Zero mutações (read-only)
    expect(JSON.stringify(build)).toBe(buildSnapshot);
    expect(JSON.stringify(vitals)).toBe(vitalsSnapshot);

    // 7. sanitizeActiveEffectsForViewer também limpa diretamente
    const sanitized = sanitizeActiveEffectsForViewer(vitals.activeEffects, {
      viewerRole: "player",
      isOwner: false,
      hiddenActorIds: hiddenActors,
    });
    expect(sanitized).toHaveLength(1);
    expect(sanitized[0]!.sourceActorId).toBeUndefined();
    expect(sanitized[0]!.sourceHiddenFromPlayers).toBe(true);
  });

  test("Sem combate/sessão ativa: hasLiveState=false e deltas zerados sem aplicar efeito hipotético", () => {
    const build = makeSyntheticCleric13Build();
    const view = projectEffectiveSheetView({
      build,
      context: "global-sheet",
      viewerRole: "owner",
    });
    expect(view.hasLiveState).toBe(false);
    expect(view.hasAnyDifference).toBe(false);
    expect(view.activeEffects).toHaveLength(0);
    expect(view.ac.normal.delta).toBe(0);
    expect(view.liveStateLabelPt).toMatch(/Sem combate/i);
  });

  test("integração pós-rebase: Voar (flight) aparece no deslocamento e efeitos, e Nightstick preserva +4 expulsões/dia na ficha base", () => {
    const build = makeSyntheticCleric13Build();
    const baseTurn = summarizeBuild(build).turnUndeadPerDay ?? 0;
    const withNightstick: CharacterBuild = {
      ...build,
      bag: [...(build.bag ?? []), "nightstick"],
    };
    expect(summarizeBuild(withNightstick).turnUndeadPerDay).toBe(baseTurn + 4);

    const hero = combatantFromBuild(withNightstick, { x: 2, y: 5 });
    hero.flatFooted = false;
    hero.activeEffects = [
      {
        id: "eff-fly-1",
        effectSpecId: "spell:fly",
        appliedRound: 1,
        durationRounds: 130,
        remainingRounds: 130,
        durationKind: "minutes",
        conditions: [],
        label: "Voar",
        dispellable: true,
        grantsFlight: {
          sourceKind: "spell",
          sourceId: "spell:fly",
          labelPt: "Voar",
          speedFeet: 60,
          maneuverability: "good",
          affectedByMediumOrHeavyLoad: true,
          suppressedByAntimagic: true,
        },
      },
    ];

    const view = projectEffectiveSheetView({
      build: withNightstick,
      combatant: hero,
      context: "arena-local",
      viewerRole: "owner",
    });

    const flyMode = view.speed.modes.find((m) => m.mode === "fly");
    expect(flyMode).toBeDefined();
    expect(flyMode!.currentFeet).toBe(40); // Breastplate (armadura média) reduz Voar de 60 para 40 pés pela SRD 3.5!
    const flyCard = view.activeEffects.find((e) => e.effectSpecId === "spell:fly");
    expect(flyCard?.polarity).toBe("positive");
    expect(flyCard?.affectedFields).toContain("Voo");
  });
});
