import { describe, expect, test } from "vitest";
import { getMonster, MONSTERS } from "@/lib/data/srd/monsters";
import {
  CURATED_MONSTER_OVERLAYS,
  validateCuratedMonsterOverlays,
} from "@/lib/data/srd/monster-abilities";
import {
  ABILITY_SPEC_KIND_POLICIES,
  PENDING_SOURCE_BLOCKED_SPEC_IDS,
  TRANSFORMATION_ALLOWLISTED_EFFECT_KINDS,
  TRANSFORMATION_FORM_INVENTORY,
  canonicalizeNaturalAttackSlug,
  classifyMonsterAbilitySpec,
  classifySrdAttackOrigin,
  computeHeroConstrictDamage,
  computeHeroGrappleCheckBonus,
  computeHeroPoisonSaveDc,
  computeHeroRendDamage,
  computeHeroTripCheckBonus,
  getTransformationFormInventoryEntry,
  isLegitimateNaturalAttackName,
  resolveTransformedAbilitiesAtTrigger,
  resolveTransformedAbilitySpecAtTrigger,
  resolveTransformedActorTriggerMetrics,
  validateTransformationAbilityCatalog,
} from "@/lib/data/srd/transformation-abilities";
import { combatantFromBuild } from "@/lib/game/build-character";
import {
  applyAction,
  buildCanonicalAttackSequenceSlots,
  getLegalActions,
  startCombat,
} from "@/lib/rules/combat/engine";
import { makeCombatant } from "@/lib/rules/combat/factory";
import { effectiveAbilityScore } from "@/lib/rules/combat/maneuvers";
import { applyActiveEffect, hasCondition } from "@/lib/rules/conditions";
import {
  combatantFromAnimalCompanion,
  computeAnimalCompanionSheet,
  type AnimalCompanionRecord,
} from "@/lib/rules/companions";
import {
  applyTransformationToCombatant,
  deriveTransformedAttacks,
  deriveTransformedSpecialAbilities,
  isEligiblePolymorphForm,
  isEligibleWildShapeForm,
  listEligibleTransformationForms,
  refreshTransformedAbilitiesForActor,
  revertTransformationOnCombatant,
} from "@/lib/rules/transformation";
import {
  WARSHAPER_MVP_MAX_MORPHIC_SLOTS,
  selectMorphicWeaponOnCombatant,
} from "@/lib/rules/warshaper";
import type {
  AbilitySpec,
  ArenaMap,
  CharacterBuild,
  Combatant,
  Size,
} from "@/lib/rules/types";

function openMap(width = 14, height = 14): ArenaMap {
  return { width, height, walls: [] };
}

function advanceToActor(
  state: ReturnType<typeof startCombat>,
  actorId: string,
): ReturnType<typeof startCombat> {
  let next = state;
  let guard = 0;
  while (next.status === "active" && next.initiative[next.turnIndex]!.id !== actorId && guard < 12) {
    next = applyAction(next, { type: "end-turn", actorId: next.initiative[next.turnIndex]!.id });
    guard += 1;
  }
  return next;
}

function makeDruidBuild(opts?: {
  id?: string;
  druidLevel?: number;
  warshaperLevel?: number;
  feats?: string[];
  withGear?: boolean;
}): CharacterBuild {
  const druidLevel = opts?.druidLevel ?? 8;
  const warshaperLevel = opts?.warshaperLevel ?? 0;
  return {
    id: opts?.id ?? "hero-druid",
    name: "Druida Fase A",
    raceId: "human",
    classId: "druid",
    level: druidLevel + warshaperLevel,
    classes: [
      { classId: "druid", level: druidLevel },
      ...(warshaperLevel > 0 ? [{ classId: "warshaper", level: warshaperLevel }] : []),
    ],
    alignment: "NB",
    abilityMethod: "point-buy",
    baseScores: { str: 14, dex: 14, con: 14, int: 12, wis: 16, cha: 8 },
    levelScores: { wis: 2 },
    skillRanks: {},
    feats: opts?.feats ?? [],
    weaponId: "quarterstaff",
    armorId: opts?.withGear ? "leather" : null,
    shieldId: null,
    gear: opts?.withGear
      ? { waist: "belt-giant-strength-4", neck: "amulet-natural-armor-1" }
      : undefined,
    spells: [],
    xp: 0,
  };
}

function makePolymorphCaster(opts?: {
  id?: string;
  level?: number;
  casterLevel?: number;
  warshaperLevel?: number;
  bab?: number;
  armorBonus?: number;
}): Combatant {
  const level = opts?.level ?? 12;
  const cl = opts?.casterLevel ?? level;
  const c = makeCombatant({
    id: opts?.id ?? "hero-caster",
    name: "Conjurador Metamorfose",
    team: "party",
    kind: "pc",
    level,
    hitDiceCount: level,
    casterLevel: cl,
    spellcasting: "prepared",
    spellAbility: "int",
    bab: opts?.bab ?? Math.floor(level / 2),
    hp: 80,
    armorBonus: opts?.armorBonus ?? 4,
    naturalArmor: 0,
    abilities: { str: 12, dex: 14, con: 14, int: 18, wis: 14, cha: 10 },
    position: { x: 4, y: 4 },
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
      },
    ],
    spells: [{ id: "polymorph", remaining: 2 }],
    warshaperLevel: opts?.warshaperLevel,
  });
  c.initiativeBonus = 30;
  return c;
}

function makeTargetEnemy(overrides: Partial<{
  id: string;
  name: string;
  position: { x: number; y: number };
  size: Size;
  hp: number;
  str: number;
  dex: number;
  con: number;
  fort: number;
  incorporeal: boolean;
  freedomOfMovement: boolean;
  prone: boolean;
}> = {}): Combatant {
  const enemy = makeCombatant({
    id: overrides.id ?? "enemy-1",
    name: overrides.name ?? "Alvo Teste",
    team: "monsters",
    kind: "monster",
    miniId: "goblin",
    size: overrides.size ?? "medium",
    position: overrides.position ?? { x: 5, y: 4 },
    hp: overrides.hp ?? 200,
    bab: 1,
    armorBonus: 0,
    naturalArmor: 0,
    abilities: {
      str: overrides.str ?? 8,
      dex: overrides.dex ?? 8,
      con: overrides.con ?? 10,
      int: 8,
      wis: 10,
      cha: 8,
    },
    incorporeal: overrides.incorporeal ?? false,
    attacks: [],
  });
  enemy.saves = { fort: overrides.fort ?? -8, ref: 0, will: 0 };
  enemy.initiativeBonus = -20;
  if (overrides.freedomOfMovement) {
    enemy.activeEffects = [
      {
        id: "eff-fom",
        effectSpecId: "spell:freedom-of-movement",
        appliedRound: 1,
        durationRounds: 100,
        remainingRounds: 100,
        conditions: [],
        grantsFreedomOfMovement: true,
        label: "Movimentação Livre",
      },
    ];
  }
  if (overrides.prone) {
    enemy.conditions = ["prone"];
  }
  return enemy;
}

describe("Fase A — Integridade do catálogo puro, IDs canônicos e política de badges", () => {
  test("todos os overlays curados e o inventário de transformação passam validação referencial sem erros", () => {
    expect(validateCuratedMonsterOverlays(MONSTERS)).toEqual([]);
    expect(validateTransformationAbilityCatalog(MONSTERS, deriveTransformedAttacks)).toEqual([]);
    expect(TRANSFORMATION_FORM_INVENTORY.length).toBeGreaterThanOrEqual(25);
  });

  test("todas as formas animais e de Metamorfose geram IDs de ataque e slots únicos, canônicos e sem duplicação", () => {
    const animals = MONSTERS.filter((m) => /^animal\b/i.test(m.type));
    expect(animals.length).toBeGreaterThanOrEqual(80);
    for (const animal of animals) {
      const { attacks, naturalSlots } = deriveTransformedAttacks(animal);
      const atkIds = attacks.map((a) => a.id);
      const slotIds = naturalSlots.map((s) => s.id);
      expect(new Set(atkIds).size, `ataques duplicados em ${animal.id}`).toBe(atkIds.length);
      expect(new Set(slotIds).size, `slots duplicados em ${animal.id}`).toBe(slotIds.length);
      for (const slot of naturalSlots) {
        expect(atkIds, `slot órfão ${slot.id} em ${animal.id}`).toContain(slot.attackId);
      }
      for (const atk of attacks) {
        expect(atk.kind).toBe("natural");
        expect(atk.damageBonus).toBe(0);
        // Nenhum bônus de talento de monstro (+1 Foco em Arma etc.) pode vazar
        expect(atk.attackBonus).toBeLessThanOrEqual(0);
      }
    }

    // Fallback canônico normaliza plurais para singular coerente com overlays
    expect(canonicalizeNaturalAttackSlug("claws")).toBe("claw");
    expect(canonicalizeNaturalAttackSlug("talons")).toBe("talon");
    expect(canonicalizeNaturalAttackSlug("foreclaws")).toBe("foreclaw");
    expect(canonicalizeNaturalAttackSlug("stamps")).toBe("stamp");
    expect(deriveTransformedAttacks(getMonster("eagle")).attacks.map((a) => a.id)).toEqual([
      "talon-left",
      "talon-right",
      "bite",
    ]);
    expect(deriveTransformedAttacks(getMonster("ape")).attacks.map((a) => a.id)).toEqual([
      "claw-left",
      "claw-right",
      "bite",
    ]);
    expect(deriveTransformedAttacks(getMonster("octopus")).attacks).toMatchObject([
      { id: "bite", naturalRole: "primary", attackBonus: 0, strMultiplier: 1.5 },
    ]);

    // Prioridade de Metamorfose resolve hidra pelo ID canônico real (`five-headed-hydra`)
    const caster = makePolymorphCaster({ level: 12, casterLevel: 12 });
    const polyForms = listEligibleTransformationForms(caster, "polymorph");
    const hydra = polyForms.find((f) => f.id === "five-headed-hydra");
    expect(hydra).toBeDefined();
    expect(hydra!.isPriority).toBe(true);
  });

  test("nenhum badge pendente/parcial ou de capacidade nova da Fase A foi promovido prematuramente a executable", () => {
    const mustNotBeExecutable: Array<[string, string]> = [
      ["fleshraker", "fleshraker-pounce-rake"],
      ["deinonychus", "deinonychus-pounce"],
      ["megaraptor", "megaraptor-pounce"],
      ["cave-troll", "cave-troll-rend-dazing"],
      ["lion", "lion-rake"],
      ["tiger", "tiger-rake"],
      ["leopard", "leopard-rake"],
      ["bear-black", "bear-black-natural"],
      ["bear-brown", "bear-brown-improved-grab"],
      ["bear-polar", "bear-polar-improved-grab"],
      ["dire-bear", "dire-bear-improved-grab"],
      ["dire-lion", "dire-lion-pounce-grab"],
      ["dire-lion", "dire-lion-rake"],
      ["dire-tiger", "dire-tiger-pounce-grab"],
      ["dire-tiger", "dire-tiger-rake"],
      ["dire-ape", "dire-ape-rend"],
      ["cheetah", "cheetah-trip"],
      ["cheetah", "cheetah-sprint"],
      ["hyena", "hyena-trip"],
      ["crocodile", "crocodile-improved-grab"],
      ["crocodile-giant", "crocodile-giant-improved-grab"],
      ["snake-small-viper", "viper-small-poison"],
      ["snake-tiny-viper", "viper-tiny-poison"],
    ];

    for (const [monsterId, badgeId] of mustNotBeExecutable) {
      const overlay = CURATED_MONSTER_OVERLAYS.get(monsterId);
      const badge = overlay?.catalogBadges?.find((b) => b.id === badgeId);
      expect(badge, `badge ausente ${monsterId}/${badgeId}`).toBeDefined();
      expect(badge!.status, `badge promovido prematuramente: ${monsterId}/${badgeId}`).not.toBe(
        "executable",
      );
    }
  });
});

describe("Fase A — Classificação Ex ataque vs Ex qualidade / Su / Sp e allowlist conservadora", () => {
  test("allowlist contém exclusivamente ataques especiais Ext verificados e rejeita Ex qualidade, Sob, SM, traço físico e kind desconhecido", () => {
    expect([...TRANSFORMATION_ALLOWLISTED_EFFECT_KINDS].sort()).toEqual([
      "constrict",
      "improved-grab",
      "leaping-pounce",
      "poison",
      "pounce",
      "rend",
      "trip",
    ]);

    // Qualidades especiais Ext SEMPRE negadas (inclusive em gm-adjudicated)
    const regenSpec: AbilitySpec = {
      id: "troll-regeneration",
      name: "Regeneração 5",
      trigger: "passive",
      cost: "free-on-hit",
      effect: { kind: "regeneration", healAmount: 5, bypassDamageTypes: ["fire", "acid"] },
    };
    const fastHealSpec: AbilitySpec = {
      id: "cave-troll-fast-healing",
      name: "Cura Acelerada 8",
      trigger: "passive",
      cost: "free-on-hit",
      effect: { kind: "fast-healing", healAmount: 8 },
    };
    for (const source of ["wild-shape", "polymorph", "gm-adjudicated"] as const) {
      expect(classifyMonsterAbilitySpec(regenSpec, source)).toMatchObject({
        origin: "ex-special-quality",
        allowed: false,
        denyReason: "excluded-ex-quality",
      });
      expect(classifyMonsterAbilitySpec(fastHealSpec, source)).toMatchObject({
        origin: "ex-special-quality",
        allowed: false,
        denyReason: "excluded-ex-quality",
      });
    }

    // Sobrenaturais (Su) SEMPRE negadas em Forma Selvagem e Metamorfose
    const suSpecs: AbilitySpec[] = [
      getMonster("winter-wolf").abilitiesSpec!.find((s) => s.id === "winter-wolf-breath")!,
      getMonster("basilisk").abilitiesSpec!.find((s) => s.id === "basilisk-gaze")!,
      getMonster("choker").abilitiesSpec!.find((s) => s.id === "choker-quickness")!,
      getMonster("mummy").abilitiesSpec!.find((s) => s.id === "mummy-despair")!,
      getMonster("red-dragon-young").abilitiesSpec!.find((s) => s.id === "red-young-breath")!,
    ];
    for (const spec of suSpecs) {
      expect(classifyMonsterAbilitySpec(spec, "wild-shape")).toMatchObject({
        origin: "supernatural",
        allowed: false,
        denyReason: "excluded-supernatural",
      });
      expect(classifyMonsterAbilitySpec(spec, "polymorph")).toMatchObject({
        origin: "supernatural",
        allowed: false,
        denyReason: "excluded-supernatural",
      });
    }

    // Ankheg Cuspir Ácido é distinguido como ex-special-attack, mas mantido fora da allowlist (ativo pendente Fase B)
    const ankhegSpit = getMonster("ankheg").abilitiesSpec!.find((s) => s.id === "ankheg-spit-acid")!;
    expect(classifyMonsterAbilitySpec(ankhegSpit, "polymorph")).toMatchObject({
      origin: "ex-special-attack",
      allowed: false,
      denyReason: "data-supported-pending-phase-b",
    });

    // Traço físico (estabilidade quadrúpede) não entra como AbilitySpec
    const stabilitySpec = getMonster("wolf").abilitiesSpec!.find((s) => s.effect.kind === "stability")!;
    expect(classifyMonsterAbilitySpec(stabilitySpec, "wild-shape")).toMatchObject({
      origin: "physical-trait",
      allowed: false,
      denyReason: "physical-trait-not-spec",
    });

    // Kind desconhecido jamais é ampliado automaticamente
    const unknownSpec = {
      id: "future-unknown-ability",
      name: "Desconhecida",
      trigger: "on-hit",
      cost: "free-on-hit",
      effect: { kind: "unregistered-future-kind" },
    } as unknown as AbilitySpec;
    for (const source of ["wild-shape", "polymorph", "gm-adjudicated"] as const) {
      expect(classifyMonsterAbilitySpec(unknownSpec, source)).toMatchObject({
        known: false,
        origin: "unknown",
        allowed: false,
        denyReason: "unknown-kind",
      });
    }

    // IDs explicitamente bloqueados por pendência de fonte MM III são negados mesmo se injetados
    for (const blockedId of PENDING_SOURCE_BLOCKED_SPEC_IDS) {
      const blocked: AbilitySpec = {
        id: blockedId,
        name: blockedId,
        trigger: "passive",
        cost: "full-round",
        effect: { kind: "pounce" },
      };
      expect(classifyMonsterAbilitySpec(blocked, "wild-shape")).toMatchObject({
        allowed: false,
        denyReason: "pending-source",
      });
      expect(classifyMonsterAbilitySpec(blocked, "polymorph")).toMatchObject({
        allowed: false,
        denyReason: "pending-source",
      });
    }

    // Toda chave do mapa de políticas tem classificação válida
    expect(Object.keys(ABILITY_SPEC_KIND_POLICIES).length).toBeGreaterThanOrEqual(19);
  });

  test("deriva apenas Ex qualificados em formas complexas e exclui qualidades/Su em Hidra, Sufocador, Lobo Invernal, Basilisco e Troll", () => {
    // Hidra 5 cabeças: Cura Acelerada 15 removida em Polymorph
    expect(deriveTransformedSpecialAbilities(getMonster("five-headed-hydra"), "polymorph")).toEqual([]);

    // Sufocador: mantém Agarrar e Constrição (Ext), remove Rapidez (Sob)
    const chokerSpecs = deriveTransformedSpecialAbilities(getMonster("choker"), "polymorph");
    expect(chokerSpecs.map((s) => s.effect.kind).sort()).toEqual(["constrict", "improved-grab"]);

    // Lobo Invernal: mantém Derrubar (Ext), remove Sopro Gélido (Sob)
    const wwSpecs = deriveTransformedSpecialAbilities(getMonster("winter-wolf"), "polymorph");
    expect(wwSpecs.map((s) => s.id)).toEqual(["winter-wolf-trip"]);

    // Basilisco: remove Olhar Petrificante (Sob)
    expect(deriveTransformedSpecialAbilities(getMonster("basilisk"), "polymorph")).toEqual([]);

    // Troll: mantém Dilacerar (Ext), remove Regeneração 5 (Ext qualidade)
    const trollSpecs = deriveTransformedSpecialAbilities(getMonster("troll"), "polymorph");
    expect(trollSpecs.map((s) => s.id)).toEqual(["troll-rend"]);
  });
});

describe("Fase A — Contratos por família (Lobo, Ursos, Felinos, Troll, Cave Troll, Fleshraker)", () => {
  test("Lobo e Lobo Atroz: mordida dispara Derrubar (NÃO Agarrar), falha no miss e respeita imunidade/tamanho/alcance", () => {
    for (const wolfId of ["wolf", "dire-wolf"] as const) {
      const m = getMonster(wolfId);
      // MonsterDef base preserva Foco em Arma (+1), mas transformação REMOVE o bônus de talento do monstro!
      expect(m.attacks[0]!.attackBonus).toBe(1);
      const derived = deriveTransformedAttacks(m);
      expect(derived.attacks).toHaveLength(1);
      expect(derived.attacks[0]).toMatchObject({
        id: "bite",
        attackBonus: 0,
        damageBonus: 0,
        strMultiplier: 1.5,
        trip: true,
      });

      const specs = deriveTransformedSpecialAbilities(m, "wild-shape");
      expect(specs.map((s) => s.effect.kind)).toEqual(["trip"]);
      expect(specs[0]!.attackIds).toEqual(["bite"]);
      expect(specs.some((s) => s.effect.kind === "improved-grab")).toBe(false);
    }

    // Combate determinístico: Lobo Atroz acerta mordida e derruba; miss NÃO derruba; alvo incorpóreo/FoM/muito grande/fora de alcance NÃO derruba
    const hero = combatantFromBuild(makeDruidBuild({ druidLevel: 8 }), { x: 4, y: 4 });
    hero.bab = 25;
    hero.initiativeBonus = 30;
    const victim = makeTargetEnemy({ id: "victim", position: { x: 3, y: 4 }, str: 4, dex: 4 });
    let state = startCombat({ transformationAbilityVersion: "srd-ex-trigger-v1", seed: 11, party: [hero], monsters: [victim], map: openMap() });
    state = applyAction(state, {
      type: "transform",
      actorId: hero.id,
      formId: "dire-wolf",
      transformationSource: "wild-shape",
    });
    state = advanceToActor(applyAction(state, { type: "end-turn", actorId: hero.id }), hero.id);

    // Positivo: acerto com mordida dispara trip (e NUNCA grapple-hold)
    const hitState = applyAction(state, {
      type: "attack",
      actorId: hero.id,
      targetId: "victim",
      attackId: "bite",
    });
    expect(hitState.log.some((e) => e.type === "trip" && e.targetId === "victim")).toBe(true);
    expect(hitState.log.some((e) => e.type === "grapple-hold")).toBe(false);
    expect(hasCondition(hitState.combatants.find((c) => c.id === "victim")!, "prone")).toBe(true);

    // Negativo 1: MISS não dispara trip
    const missHero = combatantFromBuild(makeDruidBuild({ id: "h-miss", druidLevel: 8 }), { x: 4, y: 4 });
    missHero.bab = -30;
    missHero.initiativeBonus = 30;
    const highAcTarget = makeTargetEnemy({ id: "evasive", position: { x: 5, y: 4 } });
    highAcTarget.armorBonus = 40;
    let missState = startCombat({ transformationAbilityVersion: "srd-ex-trigger-v1", seed: 12, party: [missHero], monsters: [highAcTarget], map: openMap() });
    missState = applyAction(missState, {
      type: "transform",
      actorId: "h-miss",
      formId: "wolf",
      transformationSource: "wild-shape",
    });
    missState = applyAction(missState, { type: "end-turn", actorId: "h-miss" });
    missState = applyAction(missState, { type: "end-turn", actorId: "evasive" });
    missState = applyAction(missState, {
      type: "attack",
      actorId: "h-miss",
      targetId: "evasive",
      attackId: "bite",
    });
    expect(missState.log.some((e) => e.type === "miss")).toBe(true);
    expect(missState.log.some((e) => e.type === "trip" || e.type === "trip-fail")).toBe(false);

    // Negativo 2: Imunidade (incorpóreo), alvo já caído (prone) e tamanho excedente (+2 categorias: Lobo Médio vs Enorme) bloqueiam trip
    for (const blockedTarget of [
      makeTargetEnemy({ id: "ghost", position: { x: 5, y: 4 }, incorporeal: true }),
      makeTargetEnemy({ id: "giant-foe", position: { x: 5, y: 4 }, size: "huge" }),
      makeTargetEnemy({ id: "prone-foe", position: { x: 5, y: 4 }, prone: true }),
    ]) {
      const h = combatantFromBuild(makeDruidBuild({ id: `h-${blockedTarget.id}`, druidLevel: 8 }), {
        x: 4,
        y: 4,
      });
      h.bab = 25;
      h.initiativeBonus = 30;
      let s = startCombat({ transformationAbilityVersion: "srd-ex-trigger-v1", seed: 13, party: [h], monsters: [blockedTarget], map: openMap() });
      s = applyAction(s, {
        type: "transform",
        actorId: h.id,
        formId: "wolf",
        transformationSource: "wild-shape",
      });
      s = applyAction(s, { type: "end-turn", actorId: h.id });
      s = applyAction(s, { type: "end-turn", actorId: blockedTarget.id });
      s = applyAction(s, {
        type: "attack",
        actorId: h.id,
        targetId: blockedTarget.id,
        attackId: "bite",
      });
      expect(
        s.log.some((e) => e.type === "trip" || e.type === "trip-fail"),
        `trip deveria ser bloqueado contra ${blockedTarget.id}`,
      ).toBe(false);
    }

    // Negativo 3: Alvo fora de alcance (15 pés vs alcance 5 pés do Lobo) é rejeitado
    const farHero = combatantFromBuild(makeDruidBuild({ id: "h-far", druidLevel: 8 }), { x: 1, y: 1 });
    farHero.initiativeBonus = 30;
    let farState = startCombat({ transformationAbilityVersion: "srd-ex-trigger-v1",
      seed: 14,
      party: [farHero],
      monsters: [makeTargetEnemy({ id: "far-foe", position: { x: 6, y: 1 } })],
      map: openMap(),
    });
    farState = applyAction(farState, {
      type: "transform",
      actorId: "h-far",
      formId: "wolf",
      transformationSource: "wild-shape",
    });
    farState = applyAction(farState, { type: "end-turn", actorId: "h-far" });
    farState = applyAction(farState, { type: "end-turn", actorId: "far-foe" });
    expect(() =>
      applyAction(farState, {
        type: "attack",
        actorId: "h-far",
        targetId: "far-foe",
        attackId: "bite",
      }),
    ).toThrow();
  });

  test("Ursos: Negro sem Agarrar; Pardo, Polar e Atroz com Agarrar SOMENTE nas garras (nunca mordida), respeitando tamanho e modo membro (-20)", () => {
    // Urso Negro: ZERO specs de Agarrar Aprimorado
    expect(deriveTransformedSpecialAbilities(getMonster("bear-black"), "wild-shape")).toEqual([]);
    expect(deriveTransformedAttacks(getMonster("bear-black")).attacks.map((a) => a.id)).toEqual([
      "claw-left",
      "claw-right",
      "bite",
    ]);

    // Pardo (6 DV), Polar (8 DV) e Atroz (12 DV): Improved Grab SOMENTE em claw-left e claw-right, nunca bite
    for (const bearId of ["bear-brown", "bear-polar", "dire-bear"] as const) {
      const m = getMonster(bearId);
      // Preserva attacks[0].id === "claw" no MonsterDef para compatibilidade dos testes de bestiário 3D
      expect(m.attacks[0]!.id).toBe("claw");
      const derived = deriveTransformedAttacks(m);
      expect(derived.attacks.map((a) => a.id)).toEqual(["claw-left", "claw-right", "bite"]);
      const specs = deriveTransformedSpecialAbilities(m, "wild-shape");
      expect(specs).toHaveLength(1);
      expect(specs[0]).toMatchObject({
        trigger: "on-hit",
        attackIds: ["claw-left", "claw-right"],
        target: { maxRelativeSize: -1 },
        effect: { kind: "improved-grab", memberHoldAllowed: true, memberHoldPenalty: -20 },
      });
      expect(specs[0]!.attackIds).not.toContain("bite");
    }

    // Urso Atroz (12 DV) negado para Druida 8 e permitido para Druida 12
    expect(isEligibleWildShapeForm(getMonster("dire-bear"), 8).eligible).toBe(false);
    expect(isEligibleWildShapeForm(getMonster("dire-bear"), 12).eligible).toBe(true);

    // Combate Urso Pardo (Grande): garra em alvo Médio agarra; mordida em alvo Médio NÃO agarra; garra em alvo Grande NÃO agarra
    const hero = combatantFromBuild(makeDruidBuild({ druidLevel: 8 }), { x: 4, y: 4 });
    hero.bab = 20;
    hero.initiativeBonus = 30;
    const medEnemy = makeTargetEnemy({ id: "med", position: { x: 3, y: 4 }, size: "medium", str: 6 });
    let state = startCombat({ transformationAbilityVersion: "srd-ex-trigger-v1", seed: 21, party: [hero], monsters: [medEnemy], map: openMap() });
    state = applyAction(state, {
      type: "transform",
      actorId: hero.id,
      formId: "bear-brown",
      transformationSource: "wild-shape",
    });
    state = advanceToActor(applyAction(state, { type: "end-turn", actorId: hero.id }), hero.id);

    // Mordida NUNCA dispara Improved Grab
    const afterBite = applyAction(state, {
      type: "attack",
      actorId: hero.id,
      targetId: "med",
      attackId: "bite",
    });
    expect(afterBite.log.some((e) => e.type === "grapple-hold" || e.type === "grapple-fail")).toBe(false);

    // Garra esquerda em alvo Médio dispara Improved Grab
    const afterClaw = applyAction(state, {
      type: "attack",
      actorId: hero.id,
      targetId: "med",
      attackId: "claw-left",
    });
    expect(
      afterClaw.log.some((e) => e.type === "grapple-hold" && e.sourceAbilityId === "bear-brown-improved-grab"),
    ).toBe(true);

    // Garra em alvo Grande (mesmo porte que Urso Pardo Grande) bloqueada por maxRelativeSize: -1;
    // e garra em alvo Médio sob Movimentação Livre bloqueada por imunidade a agarrar.
    const largeEnemy = makeTargetEnemy({ id: "big", position: { x: 3, y: 4 }, size: "large", str: 6 });
    const hero2 = combatantFromBuild(
      makeDruidBuild({ id: "hero-bear-big", druidLevel: 8, warshaperLevel: 3 }),
      { x: 5, y: 4 },
    );
    hero2.bab = 20;
    hero2.initiativeBonus = 30;
    let largeState = startCombat({ transformationAbilityVersion: "srd-ex-trigger-v1", seed: 22, party: [hero2], monsters: [largeEnemy], map: openMap() });
    largeState = applyAction(largeState, {
      type: "transform",
      actorId: hero2.id,
      formId: "bear-brown",
      transformationSource: "wild-shape",
    });
    largeState = advanceToActor(applyAction(largeState, { type: "end-turn", actorId: hero2.id }), hero2.id);
    const clawBig = getLegalActions(largeState, hero2.id).find(
      (a) => a.type === "attack" && a.targetId === "big" && a.attackId === "claw-left",
    );
    expect(clawBig).toBeDefined();
    largeState = applyAction(largeState, clawBig!);
    expect(largeState.log.some((e) => e.type === "grapple-hold" || e.type === "grapple-fail")).toBe(false);

    // Movimentação Livre bloqueia Agarrar Aprimorado mesmo em alvo Médio
    const fomEnemy = makeTargetEnemy({
      id: "fom-med",
      position: { x: 3, y: 4 },
      size: "medium",
      freedomOfMovement: true,
    });
    const heroFom = combatantFromBuild(makeDruidBuild({ id: "hero-bear-fom", druidLevel: 8 }), { x: 4, y: 4 });
    heroFom.bab = 20;
    heroFom.initiativeBonus = 30;
    let fomState = startCombat({ transformationAbilityVersion: "srd-ex-trigger-v1", seed: 23, party: [heroFom], monsters: [fomEnemy], map: openMap() });
    fomState = applyAction(fomState, {
      type: "transform",
      actorId: heroFom.id,
      formId: "bear-brown",
      transformationSource: "wild-shape",
    });
    fomState = advanceToActor(applyAction(fomState, { type: "end-turn", actorId: heroFom.id }), heroFom.id);
    fomState = applyAction(fomState, {
      type: "attack",
      actorId: heroFom.id,
      targetId: "fom-med",
      attackId: "claw-left",
    });
    expect(fomState.log.some((e) => e.type === "grapple-hold" || e.type === "grapple-fail")).toBe(false);
  });

  test("Felinos (Leão, Leão Atroz, Leopardo, Tigre, Tigre Atroz e Guepardo): Pounce só em investida, Grab exatamente no ataque permitido e Rake data-supported", () => {
    // Leão, Leão Atroz e Leopardo: Grab SOMENTE na mordida (nunca garras)
    for (const biteOnlyCat of ["lion", "dire-lion", "leopard"] as const) {
      const specs = deriveTransformedSpecialAbilities(getMonster(biteOnlyCat), "wild-shape");
      const grab = specs.find((s) => s.effect.kind === "improved-grab");
      const pounce = specs.find((s) => s.effect.kind === "pounce");
      expect(grab?.attackIds, `${biteOnlyCat} deve agarrar apenas na mordida`).toEqual(["bite"]);
      expect(pounce, `${biteOnlyCat} deve possuir Pounce`).toBeDefined();
      // Rake catalogado no inventário como data-supported-pending-phase-b (não fabricado prematuramente)
      const inv = getTransformationFormInventoryEntry(biteOnlyCat);
      expect(inv?.abilities.find((a) => a.mechanicKind === "rake")?.runtimeStatus).toBe(
        "data-supported-pending-phase-b",
      );
    }

    // Tigre e Tigre Atroz: Grab em garras OU mordida (confirmado MM 3.5 p. 284 e p. 18)
    for (const clawOrBiteCat of ["tiger", "dire-tiger"] as const) {
      const specs = deriveTransformedSpecialAbilities(getMonster(clawOrBiteCat), "wild-shape");
      const grab = specs.find((s) => s.effect.kind === "improved-grab");
      expect(grab?.attackIds).toEqual(["claw-left", "claw-right", "bite"]);
      expect(specs.some((s) => s.effect.kind === "pounce")).toBe(true);
    }

    // Guepardo: Trip em mordida/garras, SEM Grab, SEM Pounce, SEM Sprint (qualidade especial excluída)
    const cheetahSpecs = deriveTransformedSpecialAbilities(getMonster("cheetah"), "wild-shape");
    expect(cheetahSpecs.map((s) => s.effect.kind)).toEqual(["trip"]);
    expect(cheetahSpecs[0]!.attackIds).toEqual(["bite", "claw-left", "claw-right"]);

    // Combate Leão: ataque padrão normal com garra NÃO dispara Pounce nem Grab; investida dispara Pounce (rotina completa)
    const hero = combatantFromBuild(makeDruidBuild({ druidLevel: 8 }), { x: 8, y: 5 });
    hero.bab = 20;
    hero.initiativeBonus = 30;
    const foe = makeTargetEnemy({ id: "foe", position: { x: 4, y: 5 }, size: "medium", str: 6 });
    let state = startCombat({ transformationAbilityVersion: "srd-ex-trigger-v1", seed: 31, party: [hero], monsters: [foe], map: openMap() });
    state = applyAction(state, {
      type: "transform",
      actorId: hero.id,
      formId: "lion",
      transformationSource: "wild-shape",
    });
    state = advanceToActor(applyAction(state, { type: "end-turn", actorId: hero.id }), hero.id);

    // Investida legal dispara Bote (Pounce) com os 3 ataques naturais (2 garras + mordida)
    const chargeAction = getLegalActions(state, hero.id).find(
      (a) => a.type === "charge" && a.targetId === "foe",
    );
    expect(chargeAction).toBeDefined();
    const chargedState = applyAction(state, chargeAction!);
    expect(chargedState.log.some((e) => e.sourceAbilityId === "lion-pounce")).toBe(true);
    const chargeHits = chargedState.log.filter(
      (e) => (e.type === "hit" || e.type === "miss") && e.actorId === hero.id,
    );
    expect(chargeHits).toHaveLength(3);

    // Em turno normal adjacente: ataque simples com garra esquerda faz 1 ataque e NÃO dispara Bote nem Agarrar
    const heroAdj = combatantFromBuild(makeDruidBuild({ id: "lion-adj", druidLevel: 8 }), { x: 5, y: 5 });
    heroAdj.bab = 20;
    heroAdj.initiativeBonus = 30;
    let adjState = startCombat({ transformationAbilityVersion: "srd-ex-trigger-v1",
      seed: 32,
      party: [heroAdj],
      monsters: [makeTargetEnemy({ id: "foe-adj", position: { x: 4, y: 5 }, size: "medium" })],
      map: openMap(),
    });
    adjState = applyAction(adjState, {
      type: "transform",
      actorId: "lion-adj",
      formId: "lion",
      transformationSource: "wild-shape",
    });
    adjState = advanceToActor(applyAction(adjState, { type: "end-turn", actorId: "lion-adj" }), "lion-adj");
    const afterClaw = applyAction(adjState, {
      type: "attack",
      actorId: "lion-adj",
      targetId: "foe-adj",
      attackId: "claw-left",
    });
    expect(afterClaw.log.some((e) => e.sourceAbilityId === "lion-pounce")).toBe(false);
    expect(afterClaw.log.some((e) => e.sourceAbilityId === "lion-improved-grab")).toBe(false);
  });

  test("Troll e Gorila Atroz: Dilacerar dispara UMA vez quando ambas as garras acertam o MESMO alvo com FOR do herói; sem Regeneração em Metamorfose", () => {
    // Troll bloqueado em Forma Selvagem animal (é Gigante)
    expect(isEligibleWildShapeForm(getMonster("troll"), 20).eligible).toBe(false);
    expect(isEligiblePolymorphForm(getMonster("troll"), 7, 7).eligible).toBe(true);

    // Troll via Metamorfose com Metamorfo de Guerra Nv 2 (+4 FOR -> FOR 27, mod +8 -> Rend 2d6+12!)
    const caster = makePolymorphCaster({ level: 12, casterLevel: 12, warshaperLevel: 2, bab: 20 });
    caster.hp = 50; // ferido para provar que NÃO regenera
    const foeA = makeTargetEnemy({ id: "foe-a", position: { x: 6, y: 4 }, hp: 200 });
    const foeB = makeTargetEnemy({ id: "foe-b", position: { x: 6, y: 5 }, hp: 200 });
    let state = startCombat({ transformationAbilityVersion: "srd-ex-trigger-v1", seed: 41, party: [caster], monsters: [foeA, foeB], map: openMap() });
    state = applyAction(state, {
      type: "transform",
      actorId: caster.id,
      formId: "troll",
      transformationSource: "polymorph",
    });

    const trollHero = state.combatants.find((c) => c.id === caster.id)!;
    // Regeneração 5 NÃO existe na forma Metamorfose
    expect(trollHero.abilitiesSpec?.some((s) => s.effect.kind === "regeneration")).toBe(false);
    const rendSpec = trollHero.abilitiesSpec?.find((s) => s.effect.kind === "rend");
    expect(rendSpec).toBeDefined();
    expect(rendSpec!.attackIds).toEqual(["claw-left", "claw-right"]);
    // FOR 23 (Troll) + 4 (Corpo Mórfico) = 27 -> mod +8 -> floor(8 * 1.5) = +12 -> 2d6+12!
    expect(rendSpec!.effect.damage).toBe("2d6+12");

    // Passa rodada: HP NÃO regenera por Troll Regeneration
    const hpAfterTransform = trollHero.hp;
    state = advanceToActor(applyAction(state, { type: "end-turn", actorId: caster.id }), caster.id);
    expect(state.combatants.find((c) => c.id === caster.id)!.hp).toBe(hpAfterTransform);
    expect(state.log.some((e) => e.sourceAbilityId === "troll-regeneration")).toBe(false);

    // 1) Positivo: ambas as garras no MESMO alvo (foe-a) -> dispara Dilacerar exatamente UMA vez
    const sameTargetState = applyAction(state, {
      type: "full-attack",
      actorId: caster.id,
      targetId: "foe-a",
      sequence: [
        { slotId: "claw-left", attackId: "claw-left", targetId: "foe-a" },
        { slotId: "claw-right", attackId: "claw-right", targetId: "foe-a" },
        { slotId: "bite", attackId: "bite", targetId: "foe-a" },
      ],
    });
    const rendEvents = sameTargetState.log.filter((e) => e.sourceAbilityId === "troll-rend");
    expect(rendEvents).toHaveLength(1);
    expect(rendEvents[0]!.targetId).toBe("foe-a");
    expect(rendEvents[0]!.bonus).toBe(12); // +12 da FOR efetiva do herói, não +9 fixo do monstro!

    // 2) Negativo: garra esquerda em foe-a e garra direita em foe-b -> ZERO Dilacerar!
    const splitTargetState = applyAction(state, {
      type: "full-attack",
      actorId: caster.id,
      targetId: "foe-a",
      sequence: [
        { slotId: "claw-left", attackId: "claw-left", targetId: "foe-a" },
        { slotId: "claw-right", attackId: "claw-right", targetId: "foe-b" },
        { slotId: "bite", attackId: "bite", targetId: "foe-a" },
      ],
    });
    expect(splitTargetState.log.some((e) => e.sourceAbilityId === "troll-rend")).toBe(false);

    // 3) Negativo: apenas 1 garra + mordida no mesmo alvo -> ZERO Dilacerar!
    const clawPlusBiteState = applyAction(state, {
      type: "full-attack",
      actorId: caster.id,
      targetId: "foe-a",
      sequence: [
        { slotId: "claw-left", attackId: "claw-left", targetId: "foe-a" },
        { slotId: "bite", attackId: "bite", targetId: "foe-a" },
      ],
    });
    expect(clawPlusBiteState.log.some((e) => e.sourceAbilityId === "troll-rend")).toBe(false);

    // 4) Gorila Atroz (Forma Selvagem Druida 8): FOR 22 -> mod +6 -> 2d6+9; com Warshaper FOR 26 -> 2d6+12
    const direApeSpecsDruid8 = deriveTransformedSpecialAbilities(getMonster("dire-ape"), "wild-shape", {
      actorHd: 8,
      effectiveStr: 22,
      effectiveCon: 14,
    });
    expect(direApeSpecsDruid8.find((s) => s.id === "dire-ape-rend")?.effect.damage).toBe("2d6+9");
    const direApeSpecsWs = deriveTransformedSpecialAbilities(getMonster("dire-ape"), "wild-shape", {
      actorHd: 13,
      effectiveStr: 26,
      effectiveCon: 18,
    });
    expect(direApeSpecsWs.find((s) => s.id === "dire-ape-rend")?.effect.damage).toBe("2d6+12");
  });

  test("Cave Troll (MM III ausente em livros/): negado em Forma Selvagem, sem Cura Acelerada em Metamorfose e gaps marcados pendente de fonte sem fabricação", () => {
    const caveTroll = getMonster("cave-troll");
    expect(isEligibleWildShapeForm(caveTroll, 20).eligible).toBe(false);
    expect(isEligiblePolymorphForm(caveTroll, 8, 12).eligible).toBe(false);
    expect(isEligiblePolymorphForm(caveTroll, 9, 8).eligible).toBe(false);
    expect(isEligiblePolymorphForm(caveTroll, 9, 9).eligible).toBe(true);

    const polySpecs = deriveTransformedSpecialAbilities(caveTroll, "polymorph", {
      actorHd: 13,
      effectiveStr: 29,
      effectiveCon: 27,
    });
    // Cura Acelerada 8 jamais entra em Metamorfose
    expect(polySpecs.some((s) => s.effect.kind === "fast-healing" || s.effect.kind === "regeneration")).toBe(false);
    // Não fabrica Rend, Dazing Blow, Pounce nem Rake sem conferência MM III
    expect(polySpecs.some((s) => s.effect.kind === "rend")).toBe(false);
    expect(polySpecs.some((s) => s.effect.kind === "pounce")).toBe(false);
    expect(polySpecs.some((s) => s.effect.kind === "save-effect")).toBe(false);

    // Inventário registra explicitamente todos os gaps MM III como pending-source
    const inv = getTransformationFormInventoryEntry("cave-troll")!;
    expect(inv.sourceAvailableLocally).toBe(false);
    expect(inv.wildShapeMinDruidLevel).toBeNull();
    for (const pendingId of [
      "cave-troll-rend",
      "cave-troll-dazing-blow",
      "cave-troll-pounce",
      "cave-troll-rake",
    ]) {
      const entry = inv.abilities.find((a) => a.id === pendingId);
      expect(entry?.runtimeStatus).toBe("pending-source");
      expect(entry?.grantedByPolymorph).toBe(false);
      expect(entry?.grantedByWildShape).toBe(false);
    }
    expect(inv.abilities.find((a) => a.id === "cave-troll-fast-healing")?.runtimeStatus).toBe(
      "excluded-by-rule",
    );
  });

  test("Fleshraker: veneno SOMENTE nas garras e cauda (NUNCA mordida), CD escalada por DV+CON do herói, miss não envenena e Leaping Pounce/Rake com fonte MM III e cadeia oposta pendente", () => {
    // Druida 8 puro em Fleshraker (8 DV, CON 15 -> mod +2) => Fort CD = 10 + 4 + 2 = 16
    const druid8 = combatantFromBuild(makeDruidBuild({ id: "d8-fr", druidLevel: 8 }), { x: 4, y: 4 });
    druid8.bab = 20;
    druid8.initiativeBonus = 30;
    let state8 = startCombat({ transformationAbilityVersion: "srd-ex-trigger-v1",
      seed: 51,
      party: [druid8],
      monsters: [makeTargetEnemy({ id: "e1", position: { x: 5, y: 4 }, fort: -10 })],
      map: openMap(),
    });
    state8 = applyAction(state8, {
      type: "transform",
      actorId: "d8-fr",
      formId: "fleshraker",
      transformationSource: "wild-shape",
    });
    const fr8 = state8.combatants.find((c) => c.id === "d8-fr")!;
    const poison8 = fr8.abilitiesSpec!.find((s) => s.id === "fleshraker-poison")!;
    expect(poison8.attackIds).toEqual(["claw-left", "claw-right", "tail"]);
    expect(poison8.attackIds).not.toContain("bite");
    expect(poison8.effect.saveDc).toBe(16); // 10 + floor(8/2) + 2 (NÃO 14 fixo do monstro!)
    // Bote Saltador é explícito, nunca Pounce genérico
    expect(fr8.abilitiesSpec!.some((s) => s.effect.kind === "pounce")).toBe(false);
    expect(fr8.abilitiesSpec!.some((s) => s.effect.kind === "leaping-pounce")).toBe(true);

    // Druida 8 / Metamorfo de Guerra 5 (13 DV, CON 15 + 4 Corpo Mórfico = 19 -> mod +4) => Fort CD = 10 + 6 + 4 = 20
    const ws13 = combatantFromBuild(
      makeDruidBuild({ id: "ws13-fr", druidLevel: 8, warshaperLevel: 5 }),
      { x: 4, y: 4 },
    );
    ws13.bab = 20;
    ws13.initiativeBonus = 30;
    let state13 = startCombat({ transformationAbilityVersion: "srd-ex-trigger-v1",
      seed: 52,
      party: [ws13],
      monsters: [makeTargetEnemy({ id: "e2", position: { x: 5, y: 4 }, fort: -10 })],
      map: openMap(),
    });
    state13 = applyAction(state13, {
      type: "transform",
      actorId: "ws13-fr",
      formId: "fleshraker",
      transformationSource: "wild-shape",
    });
    const fr13 = state13.combatants.find((c) => c.id === "ws13-fr")!;
    expect(fr13.abilitiesSpec!.find((s) => s.id === "fleshraker-poison")?.effect.saveDc).toBe(20);

    // Verifica no log real que garra usa CD 20, mordida NÃO dispara veneno, e miss NÃO dispara veneno
    state13 = applyAction(state13, { type: "end-turn", actorId: "ws13-fr" });
    state13 = applyAction(state13, { type: "end-turn", actorId: "e2" });
    const afterClaw = applyAction(state13, {
      type: "attack",
      actorId: "ws13-fr",
      targetId: "e2",
      attackId: "claw-left",
    });
    const poisonLog = afterClaw.log.find((e) => e.sourceAbilityId === "fleshraker-poison");
    expect(poisonLog?.dc).toBe(20);

    const afterBite = applyAction(state13, {
      type: "attack",
      actorId: "ws13-fr",
      targetId: "e2",
      attackId: "bite",
    });
    expect(afterBite.log.some((e) => e.sourceAbilityId === "fleshraker-poison")).toBe(false);

    // Miss com garra não aplica veneno
    const missState = structuredClone(state13);
    missState.combatants.find((c) => c.id === "ws13-fr")!.bab = -40;
    missState.combatants.find((c) => c.id === "e2")!.armorBonus = 50;
    const afterMiss = applyAction(missState, {
      type: "attack",
      actorId: "ws13-fr",
      targetId: "e2",
      attackId: "claw-left",
    });
    expect(afterMiss.log.some((e) => e.type === "miss")).toBe(true);
    expect(afterMiss.log.some((e) => e.sourceAbilityId === "fleshraker-poison")).toBe(false);

    // Fonte MM III pp.40–41 verificada; cadeia oposta ainda pendente.
    const inv = getTransformationFormInventoryEntry("fleshraker")!;
    expect(inv.abilities.find((a) => a.id === "fleshraker-leaping-pounce")?.runtimeStatus).toBe(
      "data-supported-pending-phase-b",
    );
    expect(inv.abilities.find((a) => a.id === "fleshraker-rake")?.runtimeStatus).toBe("data-supported-pending-phase-b");
  });
});

describe("Fase A — Matemática do herói, Arma Mórfica (1 slot, sem herança), voo, buffs, tempHp, snapshot e Companion Dino", () => {
  test("fórmulas puras do herói, remoção de bônus de talentos do monstro e ausência de iterativos por BBA em armas naturais", () => {
    expect(computeHeroPoisonSaveDc(8, 15)).toBe(16);
    expect(computeHeroPoisonSaveDc(13, 19)).toBe(20);
    expect(computeHeroRendDamage("2d6", 27, 1.5)).toBe("2d6+12");
    expect(computeHeroConstrictDamage("1d3", 21, 1.5)).toBe("1d3+7");
    expect(computeHeroTripCheckBonus(25, "large", false)).toBe(11); // +7 FOR +4 Grande, SEM BBA!
    expect(computeHeroGrappleCheckBonus(10, 27, "large", false)).toBe(22); // +10 BBA +8 FOR +4 Grande

    // Monstros com Ataques Múltiplos (-2) na ficha-base voltam a -5 em herói sem o talento, e -2 se o PRÓPRIO herói possuir
    const wyvernNoFeat = deriveTransformedAttacks(getMonster("wyvern"), { hasMultiattack: false });
    expect(wyvernNoFeat.attacks.find((a) => a.id === "bite")?.attackBonus).toBe(-5);
    const wyvernWithFeat = deriveTransformedAttacks(getMonster("wyvern"), { hasMultiattack: true });
    expect(wyvernWithFeat.attacks.find((a) => a.id === "bite")?.attackBonus).toBe(-2);

    // Herói com BBA +16 em forma natural NUNCA ganha ataques iterativos por BBA em garra!
    const highBabDruid = combatantFromBuild(makeDruidBuild({ id: "bab16", druidLevel: 8 }), { x: 4, y: 4 });
    highBabDruid.bab = 16;
    highBabDruid.initiativeBonus = 30;
    let state = startCombat({ transformationAbilityVersion: "srd-ex-trigger-v1",
      seed: 61,
      party: [highBabDruid],
      monsters: [makeTargetEnemy({ id: "dummy", position: { x: 6, y: 4 } })],
      map: openMap(),
    });
    state = applyAction(state, {
      type: "transform",
      actorId: "bab16",
      formId: "bear-brown",
      transformationSource: "wild-shape",
    });
    const bearHero = state.combatants.find((c) => c.id === "bab16")!;
    const claw = bearHero.attacks.find((a) => a.id === "claw-left")!;
    const seq = buildCanonicalAttackSequenceSlots(state, bearHero, claw);
    expect(seq.source).toBe("natural-multiattack");
    expect(seq.slots.map((s) => s.attackId)).toEqual(["claw-left", "claw-right", "bite"]);
    expect(seq.slots.every((s) => s.origin === "natural" && s.penalty === 0)).toBe(true);
  });

  test("Arma Mórfica mantém 1 único slot ativo e NUNCA herda veneno, derrubar, agarrar ou dilacerar em arma nova", () => {
    expect(WARSHAPER_MVP_MAX_MORPHIC_SLOTS).toBe(1);

    const hero = combatantFromBuild(
      makeDruidBuild({ id: "ws-morphic", druidLevel: 8, warshaperLevel: 5 }),
      { x: 4, y: 4 },
    );
    hero.bab = 20;
    hero.initiativeBonus = 30;
    let state = startCombat({ transformationAbilityVersion: "srd-ex-trigger-v1",
      seed: 71,
      party: [hero],
      monsters: [makeTargetEnemy({ id: "foe", position: { x: 5, y: 4 }, fort: -10 })],
      map: openMap(),
    });
    state = applyAction(state, {
      type: "transform",
      actorId: "ws-morphic",
      formId: "fleshraker",
      transformationSource: "wild-shape",
    });
    state = applyAction(state, { type: "end-turn", actorId: "ws-morphic" });
    state = applyAction(state, { type: "end-turn", actorId: "foe" });

    // Cresce Chifrada mórfica nova (`morphic-gore`) -> NÃO pode herdar veneno do Fleshraker!
    state = applyAction(state, {
      type: "morphic-weapon",
      actorId: "ws-morphic",
      morphicWeaponKind: "gore",
    });
    const ws = state.combatants.find((c) => c.id === "ws-morphic")!;
    expect(ws.activeTransformation?.morphicWeapons).toHaveLength(1);
    const poison = ws.abilitiesSpec?.find((s) => s.id === "fleshraker-poison");
    expect(poison?.attackIds).toEqual(["claw-left", "claw-right", "tail"]);
    expect(poison?.attackIds).not.toContain("morphic-gore");

    const afterGore = applyAction(state, {
      type: "attack",
      actorId: "ws-morphic",
      targetId: "foe",
      attackId: "morphic-gore",
    });
    expect(afterGore.log.some((e) => e.type === "hit" && e.attackId === "morphic-gore")).toBe(true);
    expect(afterGore.log.some((e) => e.sourceAbilityId === "fleshraker-poison")).toBe(false);

    // Mesma garantia em Lobo + garra mórfica nova (`morphic-claw` NÃO herda trip!)
    const wolfWs = combatantFromBuild(
      makeDruidBuild({ id: "ws-wolf", druidLevel: 8, warshaperLevel: 5 }),
      { x: 4, y: 4 },
    );
    const dummyState = startCombat({ transformationAbilityVersion: "srd-ex-trigger-v1",
      seed: 72,
      party: [wolfWs],
      monsters: [makeTargetEnemy({ id: "foe2", position: { x: 5, y: 4 } })],
      map: openMap(),
    });
    const wolfActor = dummyState.combatants.find((c) => c.id === "ws-wolf")!;
    const applied = applyTransformationToCombatant(dummyState, wolfActor, {
      sourceKind: "wild-shape",
      formId: "wolf",
    });
    expect(applied.ok).toBe(true);
    const mwRes = selectMorphicWeaponOnCombatant(wolfActor, "claw");
    expect(mwRes.ok).toBe(true);
    expect(wolfActor.activeTransformation?.morphicWeapons).toHaveLength(1);
    const morphicClaw = wolfActor.attacks.find((a) => a.id === "morphic-claw")!;
    expect(morphicClaw.trip).toBeUndefined();
    expect(wolfActor.abilitiesSpec?.find((s) => s.id === "wolf-trip")?.attackIds).toEqual(["bite"]);
  });

  test("preserva equipamento fundido, buffs, voo, PV temporários, maxHp sem alteração por CON, snapshot imutável e Companion Dino independente", () => {
    const summitBuild = makeDruidBuild({
      id: "hero-summit-inv",
      druidLevel: 8,
      warshaperLevel: 0,
      withGear: true,
    });
    const hero = combatantFromBuild(summitBuild, { x: 4, y: 4 });
    hero.initiativeBonus = 30;
    hero.tempHp = 15;
    hero.tempHpSources = [{ sourceId: "spell:false-life", remaining: 15 }];
    hero.activeEffects = [
      {
        id: "buff-barkskin",
        effectSpecId: "spell:barkskin",
        appliedRound: 1,
        durationRounds: 800,
        remainingRounds: 800,
        conditions: [],
        naturalArmorBonus: 3,
        naturalArmorBonusType: "enhancement",
        label: "Pele de Árvore",
      },
    ];
    const baseMaxHp = hero.maxHp;
    const baseStr = hero.abilities.str;
    const baseArmor = hero.armorBonus;
    const baseNaEnh = hero.naturalArmorEnhancement;

    // Companion Dino Sauro independente (Druida 8 - 3 = 5 -> 6 DV, FOR 18, DES 20, CON 15 -> Veneno CD 15)
    const dinoRecord: AnimalCompanionRecord = {
      id: "comp-dino-phase-a",
      ownerContext: "gm_hero",
      ownerEntityId: summitBuild.id,
      ownerUserId: "player-test",
      kind: "animal-companion",
      name: "Dino Sauro",
      speciesId: "fleshraker",
      miniId: "fleshraker-dino",
      status: "active",
      knownTricks: ["attack", "heel", "defend"],
      bonusTricks: ["guard", "track"],
      feats: ["improved-initiative"],
      skillRanks: {},
      vitals: {
        currentHp: 39,
        maxHp: 39,
        nonlethalDamage: 0,
        conditions: [],
        updatedAt: "2026-12-26T00:00:00.000Z",
      },
      revision: 1,
      createdAt: "2026-12-26T00:00:00.000Z",
      updatedAt: "2026-12-26T00:00:00.000Z",
    };
    const dinoSheet = computeAnimalCompanionSheet(summitBuild, dinoRecord);
    expect(dinoSheet.abilitiesSpec.find((s) => s.id === "fleshraker-poison")?.effect.saveDc).toBe(15);
    const dino = combatantFromAnimalCompanion(dinoSheet, dinoRecord, hero, { x: 7, y: 4 });
    dino.initiativeBonus = 15;

    const state = startCombat({ transformationAbilityVersion: "srd-ex-trigger-v1",
      seed: 81,
      party: [hero, dino],
      monsters: [makeTargetEnemy({ id: "foe", position: { x: 10, y: 10 } })],
      map: openMap(),
    });
    const activeHero = state.combatants.find((c) => c.id === hero.id)!;
    const activeDino = state.combatants.find((c) => c.id === dino.id)!;

    // 1) Transforma em Águia (voo 80 pés médio, equipamento fundido, maxHp e tempHp intactos)
    const eagleRes = applyTransformationToCombatant(state, activeHero, {
      sourceKind: "wild-shape",
      formId: "eagle",
    });
    expect(eagleRes.ok).toBe(true);
    const snapshotFrozen = structuredClone(activeHero.activeTransformation!.baseSnapshot);
    expect(activeHero.flySpeed).toBe(80);
    expect(activeHero.flyManeuverability).toBe("average");
    expect(activeHero.meldedEquipment).toBe(true);
    expect(activeHero.armorBonus).toBe(0);
    expect(activeHero.naturalArmorEnhancement).toBe(0);
    expect(activeHero.maxHp).toBe(baseMaxHp);
    expect(activeHero.tempHp).toBe(15);
    expect(activeHero.activeEffects?.some((e) => e.id === "buff-barkskin")).toBe(true);

    // 2) Reverte: voo removido, equipamento e atributos restaurados, snapshot não foi mutado, Dino intacto!
    const rev = revertTransformationOnCombatant(state, activeHero);
    expect(rev.reverted).toBe(true);
    expect(rev.previous?.baseSnapshot).toEqual(snapshotFrozen);
    expect(activeHero.flySpeed).toBeUndefined();
    expect(activeHero.flyManeuverability).toBeUndefined();
    expect(activeHero.meldedEquipment).toBe(false);
    expect(activeHero.abilities.str).toBe(baseStr);
    expect(activeHero.armorBonus).toBe(baseArmor);
    expect(activeHero.naturalArmorEnhancement).toBe(baseNaEnh);
    expect(activeHero.maxHp).toBe(baseMaxHp);
    expect(activeHero.tempHp).toBe(15);
    expect(activeHero.activeEffects?.some((e) => e.id === "buff-barkskin")).toBe(true);

    // 3) Transforma em Fleshraker (CD 16 para Druida 8) e verifica independência total do Companion Dino (CD 15)
    const frRes = applyTransformationToCombatant(state, activeHero, {
      sourceKind: "wild-shape",
      formId: "fleshraker",
    });
    expect(frRes.ok).toBe(true);
    expect(activeHero.abilitiesSpec?.find((s) => s.id === "fleshraker-poison")?.effect.saveDc).toBe(16);
    expect(activeDino.abilitiesSpec?.find((s) => s.id === "fleshraker-poison")?.effect.saveDc).toBe(15);
    expect(activeDino.abilities.str).toBe(18);
    expect(activeDino.hp).toBe(39);
    expect(activeDino.activeTransformation).toBeUndefined();
  });
});

describe("Fase A — Correção (1): atributos efetivos dinâmicos no gatilho, proveniência e buffs durante a forma", () => {
  test("repro Vigor do Urso (+4 CON) antes da Forma Selvagem em Fleshraker: CON base 15, efetiva 19, veneno CD 18 com PV e DV reais preservados", () => {
    const build = makeDruidBuild({ id: "synthetic-druid-8", druidLevel: 8 });
    const hero = combatantFromBuild(build, { x: 4, y: 4 });
    const baseMaxHp = hero.maxHp;
    const baseHd = hero.hitDiceCount ?? hero.level;
    expect(baseHd).toBe(8);

    const state = startCombat({ transformationAbilityVersion: "srd-ex-trigger-v1",
      seed: 81,
      party: [hero],
      monsters: [makeTargetEnemy({ id: "target", position: { x: 10, y: 10 } })],
      map: openMap(),
    });
    const a = state.combatants.find((x) => x.id === hero.id)!;

    applyActiveEffect(a, {
      id: "bear-endurance-qa",
      effectSpecId: "spell:bears-endurance",
      appliedRound: 1,
      durationRounds: 80,
      remainingRounds: 80,
      conditions: [],
      abilityBonus: { con: 4 },
      label: "Vigor do Urso",
    });

    const res = applyTransformationToCombatant(state, a, {
      sourceKind: "wild-shape",
      formId: "fleshraker",
    });
    expect(res.ok).toBe(true);
    expect(a.abilities.con).toBe(15);
    expect(effectiveAbilityScore(a, "con")).toBe(19);
    expect(a.hitDiceCount).toBe(8);
    expect(a.maxHp).toBe(baseMaxHp);

    const poisonSpec = a.abilitiesSpec?.find((s) => s.effect.kind === "poison");
    expect(poisonSpec).toBeDefined();
    // 10 + floor(8/2) + floor((19-10)/2) = 10 + 4 + 4 = 18 (NÃO 16 congelado pela CON base!)
    expect(poisonSpec!.effect.saveDc).toBe(18);

    // Contrato puro no gatilho confirma exatamente CD 18 e proveniência completa
    const triggerRes = resolveTransformedAbilitySpecAtTrigger(poisonSpec!, a);
    expect(triggerRes.saveDc).toBe(18);
    expect(triggerRes.resolvedSpec.effect.saveDc).toBe(18);
    expect(triggerRes.changedFromStoredSpec).toBe(false);
    expect(triggerRes.provenance).toMatchObject({
      identityKind: "transformed-hero",
      formId: "fleshraker",
      hd: 8,
      hdProvenance: "hero-real-hd",
      formulaKey: "poison-fort-hd-con",
      keyAbility: "con",
      keyAbilityEffectiveScore: 19,
      keyAbilityModifier: 4,
      preservedRealHd: 8,
    });
    expect(triggerRes.provenance.preservedRealHp.maxHp).toBe(baseMaxHp);
    expect(triggerRes.provenance.abilityContributions).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ bonusType: "transformation", value: 15, status: "applied" }),
        expect.objectContaining({ label: "Vigor do Urso", bonusType: "enhancement", value: 4, status: "applied" }),
      ]),
    );
  });

  test("buff aplicado e expirado APÓS entrada na forma recalcula veneno, dilacerar, constrição, derrubar e agarrar no gatilho sem congelamento", () => {
    // 1) Fleshraker (Druida 8): entra SEM buff (CD 16) -> aplica Vigor do Urso (+4 CON -> CD 18) ->
    //    melhoria duplicada (+2 CON) não empilha -> tamanho (+2 CON) empilha (CD 19) -> dano CON (-4 -> CD 17) -> expira (volta CD 16)
    const druid8 = combatantFromBuild(makeDruidBuild({ id: "d8-midbuff", druidLevel: 8 }), { x: 4, y: 4 });
    const baseMaxHp = druid8.maxHp;
    const state = startCombat({ transformationAbilityVersion: "srd-ex-trigger-v1",
      seed: 91,
      party: [druid8],
      monsters: [makeTargetEnemy({ id: "foe", position: { x: 10, y: 10 } })],
      map: openMap(),
    });
    const actor = state.combatants.find((c) => c.id === druid8.id)!;
    expect(applyTransformationToCombatant(state, actor, { sourceKind: "wild-shape", formId: "fleshraker" }).ok).toBe(true);
    const storedPoison = actor.abilitiesSpec!.find((s) => s.id === "fleshraker-poison")!;
    expect(storedPoison.effect.saveDc).toBe(16);

    // Buff aplicado APÓS entrada na forma
    applyActiveEffect(actor, {
      id: "eff-bears-post",
      effectSpecId: "spell:bears-endurance",
      appliedRound: 2,
      durationRounds: 80,
      remainingRounds: 80,
      conditions: [],
      abilityBonus: { con: 4 },
      label: "Vigor do Urso",
    });
    const afterBear = resolveTransformedAbilitySpecAtTrigger(storedPoison, actor);
    expect(afterBear.saveDc).toBe(18);
    expect(afterBear.changedFromStoredSpec).toBe(true);
    // Spec original armazenado não foi mutado pelo avaliador puro
    expect(storedPoison.effect.saveDc).toBe(16);

    // Segundo bônus de melhoria menor (+2 CON) NÃO empilha (suprimido)
    applyActiveEffect(actor, {
      id: "eff-minor-con",
      effectSpecId: "custom:minor-con",
      appliedRound: 2,
      durationRounds: 10,
      remainingRounds: 10,
      conditions: [],
      abilityBonus: { con: 2 },
      label: "Melhoria Menor CON",
    });
    const afterMinor = resolveTransformedAbilitySpecAtTrigger(storedPoison, actor);
    expect(afterMinor.saveDc).toBe(18);
    expect(afterMinor.provenance.abilityContributions).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ label: "Melhoria Menor CON", status: "suppressed" }),
      ]),
    );

    // Bônus de tamanho (+2 CON, Força dos Justos) EMPILHA com melhoria -> CON 21 (+5) -> CD 19
    applyActiveEffect(actor, {
      id: "eff-righteous-con",
      effectSpecId: "spell:righteous-might",
      appliedRound: 2,
      durationRounds: 8,
      remainingRounds: 8,
      conditions: [],
      abilitySizeBonus: { con: 2, str: 4 },
      label: "Força dos Justos",
    });
    expect(resolveTransformedAbilitySpecAtTrigger(storedPoison, actor).saveDc).toBe(19);

    // Dano de atributo (-4 CON) reduz CON efetiva para 17 (+3) -> CD 17
    actor.abilityDamage = { con: 4 };
    expect(resolveTransformedAbilitySpecAtTrigger(storedPoison, actor).saveDc).toBe(17);

    // Expiração dos buffs e limpeza do dano -> retorna exatamente para CD 16, mantendo PV/DV reais intactos
    actor.activeEffects = [];
    actor.abilityDamage = undefined;
    const afterExpire = resolveTransformedAbilitySpecAtTrigger(storedPoison, actor);
    expect(afterExpire.saveDc).toBe(16);
    expect(afterExpire.changedFromStoredSpec).toBe(false);
    expect(actor.maxHp).toBe(baseMaxHp);
    expect(actor.hitDiceCount).toBe(8);

    // Warshaper Nv 5 (13 DV, CON 15 + 4 Corpo Mórfico = 19) + Vigor do Urso (+4 melhoria) => CON 23 (+6) => CD 22
    const ws = combatantFromBuild(
      makeDruidBuild({ id: "ws-midbuff", druidLevel: 8, warshaperLevel: 5 }),
      { x: 4, y: 4 },
    );
    const wsState = startCombat({ transformationAbilityVersion: "srd-ex-trigger-v1",
      seed: 92,
      party: [ws],
      monsters: [makeTargetEnemy({ id: "foe-ws", position: { x: 10, y: 10 } })],
      map: openMap(),
    });
    const wsActor = wsState.combatants.find((c) => c.id === ws.id)!;
    expect(applyTransformationToCombatant(wsState, wsActor, { sourceKind: "wild-shape", formId: "fleshraker" }).ok).toBe(true);
    expect(wsActor.abilitiesSpec!.find((s) => s.id === "fleshraker-poison")!.effect.saveDc).toBe(20);
    applyActiveEffect(wsActor, {
      id: "eff-ws-bear",
      effectSpecId: "spell:bears-endurance",
      appliedRound: 2,
      durationRounds: 80,
      remainingRounds: 80,
      conditions: [],
      abilityBonus: { con: 4 },
      label: "Vigor do Urso",
    });
    expect(resolveTransformedAbilitiesAtTrigger(wsActor).find(s => s.resolvedSpec.id === "fleshraker-poison")!.saveDc).toBe(22);
    // Helper de sincronização explícito para Fase B atualiza `actor.abilitiesSpec` sem alterar PV/DV
    const synced = refreshTransformedAbilitiesForActor(wsActor);
    expect(synced.find((s) => s.id === "fleshraker-poison")!.effect.saveDc).toBe(22);
    wsActor.activeEffects = [];
    expect(resolveTransformedAbilitiesAtTrigger(wsActor).find(s => s.resolvedSpec.id === "fleshraker-poison")!.saveDc).toBe(20);
    expect(refreshTransformedAbilitiesForActor(wsActor).find((s) => s.id === "fleshraker-poison")!.effect.saveDc).toBe(20);

    // 2) Troll (Metamorfose, equipamento não mesclado com Cinto +4 FOR):
    //    Base 23 + Cinto 4 = 27 (+8 -> Rend 2d6+12); Força do Touro +4 NÃO empilha; Força dos Justos +4 tamanho EMPILHA -> 31 (+10 -> 2d6+15)
    const caster = makePolymorphCaster({ id: "troll-midbuff", level: 12, casterLevel: 12 });
    caster.abilities.str = 16; // 12 base + 4 cinto
    caster.equipmentAbilityBonuses = { str: 4 };
    const trollState = startCombat({ transformationAbilityVersion: "srd-ex-trigger-v1",
      seed: 93,
      party: [caster],
      monsters: [makeTargetEnemy({ id: "foe-t", position: { x: 10, y: 10 } })],
      map: openMap(),
    });
    const trollActor = trollState.combatants.find((c) => c.id === caster.id)!;
    expect(
      applyTransformationToCombatant(trollState, trollActor, {
        sourceKind: "polymorph",
        formId: "troll",
        verifiedSpellSource: true,
      }).ok,
    ).toBe(true);
    const storedRend = trollActor.abilitiesSpec!.find((s) => s.id === "troll-rend")!;
    expect(storedRend.effect.damage).toBe("2d6+12");

    // Força do Touro (+4 melhoria) não empilha com Cinto +4 ativo
    applyActiveEffect(trollActor, {
      id: "eff-bull-troll",
      effectSpecId: "spell:bulls-strength",
      appliedRound: 2,
      durationRounds: 120,
      remainingRounds: 120,
      conditions: [],
      abilityBonus: { str: 4 },
      label: "Força do Touro",
    });
    expect(resolveTransformedAbilitySpecAtTrigger(storedRend, trollActor).damageExpr).toBe("2d6+12");

    // Força dos Justos (+4 tamanho) empilha -> FOR 31 (+10) -> Rend 2d6+15!
    applyActiveEffect(trollActor, {
      id: "eff-rm-troll",
      effectSpecId: "spell:righteous-might",
      appliedRound: 2,
      durationRounds: 12,
      remainingRounds: 12,
      conditions: [],
      abilitySizeBonus: { str: 4, con: 2 },
      label: "Força dos Justos",
    });
    const rendBoosted = resolveTransformedAbilitySpecAtTrigger(storedRend, trollActor);
    expect(rendBoosted.damageExpr).toBe("2d6+15");
    expect(rendBoosted.changedFromStoredSpec).toBe(true);

    // Expiração volta para 2d6+12
    trollActor.activeEffects = [];
    expect(resolveTransformedAbilitySpecAtTrigger(storedRend, trollActor).damageExpr).toBe("2d6+12");

    // 3) Cobra Constritora (Forma Selvagem): Constrição escala dinamicamente com Força do Touro aplicada/expirada após entrada
    const snakeDruid = combatantFromBuild(makeDruidBuild({ id: "snake-midbuff", druidLevel: 8 }), { x: 4, y: 4 });
    const snakeState = startCombat({ transformationAbilityVersion: "srd-ex-trigger-v1",
      seed: 94,
      party: [snakeDruid],
      monsters: [makeTargetEnemy({ id: "foe-s", position: { x: 10, y: 10 } })],
      map: openMap(),
    });
    const snakeActor = snakeState.combatants.find((c) => c.id === snakeDruid.id)!;
    expect(
      applyTransformationToCombatant(snakeState, snakeActor, {
        sourceKind: "wild-shape",
        formId: "constrictor-snake",
      }).ok,
    ).toBe(true);
    const storedConstrict = snakeActor.abilitiesSpec!.find((s) => s.effect.kind === "constrict")!;
    const storedGrab = snakeActor.abilitiesSpec!.find((s) => s.effect.kind === "improved-grab")!;
    // Cobra Constritora FOR 17 (+3) -> Constrição 1d3+4; Agarrar = BBA 6 + FOR 3 + Médio 0 = +9
    expect(storedConstrict.effect.damage).toBe("1d3+4");
    expect(resolveTransformedAbilitySpecAtTrigger(storedGrab, snakeActor).checkBonus).toBe(9);

    applyActiveEffect(snakeActor, {
      id: "eff-bull-snake",
      effectSpecId: "spell:bulls-strength",
      appliedRound: 2,
      durationRounds: 80,
      remainingRounds: 80,
      conditions: [],
      abilityBonus: { str: 4 },
      label: "Força do Touro",
    });
    // FOR 21 (+5) -> Constrição 1d3+7; Agarrar = 6 + 5 + 0 = +11
    expect(resolveTransformedAbilitySpecAtTrigger(storedConstrict, snakeActor)).toMatchObject({
      damageExpr: "1d3+7",
      changedFromStoredSpec: true,
    });
    expect(resolveTransformedAbilitySpecAtTrigger(storedGrab, snakeActor).checkBonus).toBe(11);

    snakeActor.activeEffects = [];
    expect(resolveTransformedAbilitySpecAtTrigger(storedConstrict, snakeActor).damageExpr).toBe("1d3+4");
    expect(resolveTransformedAbilitySpecAtTrigger(storedGrab, snakeActor).checkBonus).toBe(9);
  });

  test("Companheiro Animal Dino Sauro mantém estatísticas próprias, DV animais (6) e isolamento total frente aos buffs e Warshaper do dono", () => {
    const ownerBuild = makeDruidBuild({ id: "owner-ws-13", druidLevel: 8, warshaperLevel: 5 });
    const owner = combatantFromBuild(ownerBuild, { x: 4, y: 4 });
    const dinoRecord: AnimalCompanionRecord = {
      id: "comp-dino-trigger",
      ownerContext: "gm_hero",
      ownerEntityId: ownerBuild.id,
      ownerUserId: "player-test",
      kind: "animal-companion",
      name: "Dino Sauro",
      speciesId: "fleshraker",
      miniId: "fleshraker-dino",
      status: "active",
      knownTricks: ["attack", "heel", "defend"],
      bonusTricks: ["guard", "track"],
      feats: ["improved-initiative"],
      skillRanks: {},
      vitals: {
        currentHp: 45,
        maxHp: 45,
        nonlethalDamage: 0,
        conditions: [],
        updatedAt: "2026-12-26T00:00:00.000Z",
      },
      revision: 1,
      createdAt: "2026-12-26T00:00:00.000Z",
      updatedAt: "2026-12-26T00:00:00.000Z",
    };
    const dinoSheet = computeAnimalCompanionSheet(ownerBuild, dinoRecord);
    const dino = combatantFromAnimalCompanion(dinoSheet, dinoRecord, owner, { x: 7, y: 4 });
    // Mesmo que alguém injetasse erroneamente warshaperLevel no companheiro, o contrato o isola!
    dino.warshaperLevel = 5;

    const state = startCombat({ transformationAbilityVersion: "srd-ex-trigger-v1",
      seed: 95,
      party: [owner, dino],
      monsters: [makeTargetEnemy({ id: "foe-comp", position: { x: 10, y: 10 } })],
      map: openMap(),
    });
    const activeOwner = state.combatants.find((c) => c.id === owner.id)!;
    const activeDino = state.combatants.find((c) => c.id === dino.id)!;

    // Dono entra em Fleshraker com Vigor do Urso -> 13 DV, CON 23 (+6) -> CD 22
    applyActiveEffect(activeOwner, {
      id: "owner-bear",
      effectSpecId: "spell:bears-endurance",
      appliedRound: 1,
      durationRounds: 80,
      remainingRounds: 80,
      conditions: [],
      abilityBonus: { con: 4 },
      label: "Vigor do Urso",
    });
    expect(
      applyTransformationToCombatant(state, activeOwner, {
        sourceKind: "wild-shape",
        formId: "fleshraker",
      }).ok,
    ).toBe(true);
    expect(resolveTransformedAbilitiesAtTrigger(activeOwner).find(s => s.resolvedSpec.id === "fleshraker-poison")!.saveDc).toBe(22);

    // Dino Sauro permanece 100% independente: 6 DV animais, CON 15 (+2) -> CD 15
    const dinoMetrics = resolveTransformedActorTriggerMetrics(activeDino);
    expect(dinoMetrics).toMatchObject({
      identityKind: "animal-companion",
      hd: 6,
      hdProvenance: "companion-animal-hd",
      effectiveCon: 15,
      effectiveStr: 18,
    });
    const dinoPoisonSpec = activeDino.abilitiesSpec!.find((s) => s.id === "fleshraker-poison")!;
    expect(resolveTransformedAbilitySpecAtTrigger(dinoPoisonSpec, activeDino).saveDc).toBe(15);

    // Buff próprio (ex.: Share Spells Vigor do Urso no Dino) eleva APENAS o Dino para CD 17 (6 DV, CON 19)
    applyActiveEffect(activeDino, {
      id: "dino-shared-bear",
      effectSpecId: "spell:bears-endurance",
      appliedRound: 1,
      durationRounds: 80,
      remainingRounds: 80,
      conditions: [],
      abilityBonus: { con: 4 },
      label: "Vigor do Urso (Compartilhar Magias)",
    });
    expect(resolveTransformedAbilitySpecAtTrigger(dinoPoisonSpec, activeDino).saveDc).toBe(17);
    expect(resolveTransformedAbilitiesAtTrigger(activeOwner).find(s => s.resolvedSpec.id === "fleshraker-poison")!.saveDc).toBe(22);

    // Expiração no Dino volta exatamente para CD 15; PV originais preservados
    activeDino.activeEffects = [];
    expect(resolveTransformedAbilitySpecAtTrigger(dinoPoisonSpec, activeDino).saveDc).toBe(15);
    expect(activeDino.hp).toBe(dinoSheet.maxHp);
    expect(activeDino.maxHp).toBe(dinoSheet.maxHp);
  });
});

describe("Fase A — Correção (2): separação de armas manufaturadas vs naturais e preservação de equipamento real", () => {
  test("classificador e deriveTransformedAttacks separam armas manufaturadas de naturais em todo o catálogo sem fabricar arma grátis nem perder ataques naturais legítimos", () => {
    expect(classifySrdAttackOrigin("Greatclub", "melee")).toBe("manufactured");
    expect(classifySrdAttackOrigin("+2 frost greataxe", "melee")).toBe("manufactured");
    expect(classifySrdAttackOrigin("Longsword", "melee")).toBe("manufactured");
    expect(classifySrdAttackOrigin("Masterwork longbow", "melee")).toBe("manufactured");
    expect(classifySrdAttackOrigin("Rock", "ranged")).toBe("non-natural-ranged");
    expect(classifySrdAttackOrigin("Attack", "melee")).toBe("unknown");
    expect(classifySrdAttackOrigin("slams", "melee")).toBe("natural");
    expect(classifySrdAttackOrigin("claws", "melee")).toBe("natural");
    expect(classifySrdAttackOrigin("hooves", "melee")).toBe("natural");
    expect(classifySrdAttackOrigin("snakes", "melee")).toBe("natural");
    expect(classifySrdAttackOrigin("head butt", "melee")).toBe("natural");
    expect(classifySrdAttackOrigin("coil whip", "melee")).toBe("natural");

    // Gigantes com pancadas legítimas: preservam 2 slams (NUNCA greatclub/greatsword/greataxe/morningstar!)
    for (const [giantId, expectedDice] of [
      ["hill-giant", "1d4"],
      ["fire-giant", "1d4"],
      ["frost-giant", "1d4"],
      ["stone-giant", "1d4"],
      ["cloud-giant", "1d6"],
      ["storm-giant", "1d6"],
    ] as const) {
      const derived = deriveTransformedAttacks(getMonster(giantId));
      expect(derived.attacks.map((a) => a.id), `${giantId} deve derivar 2 slams`).toEqual([
        "slam-left",
        "slam-right",
      ]);
      expect(derived.attacks.every((a) => a.kind === "natural" && a.damage === expectedDice)).toBe(true);
      expect(derived.naturalSlots.map((s) => s.attackId)).toEqual(["slam-left", "slam-right"]);
    }

    // Formas sem armas naturais no SRD retornam lista vazia (NUNCA fabricam clava/espada/machado/adaga/attack!)
    for (const noNaturalId of [
      "ogre",
      "ogre-mage",
      "orc-1st-level-warrior",
      "bugbear",
      "gnoll",
      "goblin-1st-level-warrior",
      "hobgoblin-1st-level-warrior",
      "elf-1st-level-warrior",
      "dwarf-1st-level-warrior",
      "ettin",
      "dryad",
      "nymph",
      "pixie",
      "human-warrior",
      "bat",
      "toad",
    ]) {
      const derived = deriveTransformedAttacks(getMonster(noNaturalId));
      expect(derived.attacks, `${noNaturalId} não deve fabricar arma natural`).toEqual([]);
      expect(derived.naturalSlots, `${noNaturalId} não deve fabricar slots naturais`).toEqual([]);
    }

    // Formas mistas (arma manufaturada + ataque natural): preservam SOMENTE os ataques naturais legítimos
    expect(deriveTransformedAttacks(getMonster("minotaur")).attacks).toMatchObject([
      { id: "gore", kind: "natural", damage: "1d8", naturalRole: "primary", strMultiplier: 1.5 },
    ]);
    expect(deriveTransformedAttacks(getMonster("centaur")).attacks).toMatchObject([
      { id: "hoof-left", kind: "natural", damage: "1d6", naturalRole: "primary", strMultiplier: 1 },
      { id: "hoof-right", kind: "natural", damage: "1d6", naturalRole: "primary", strMultiplier: 1 },
    ]);
    expect(deriveTransformedAttacks(getMonster("lizardfolk")).attacks.map((a) => a.id)).toEqual([
      "claw-left",
      "claw-right",
      "bite",
    ]);
    expect(deriveTransformedAttacks(getMonster("troglodyte")).attacks.map((a) => a.id)).toEqual([
      "claw-left",
      "claw-right",
      "bite",
    ]);
    expect(deriveTransformedAttacks(getMonster("sahuagin")).attacks.map((a) => a.id)).toEqual([
      "talon-left",
      "talon-right",
      "bite",
    ]);
    expect(deriveTransformedAttacks(getMonster("werebear-hybrid-form")).attacks.map((a) => a.id)).toEqual([
      "claw-left",
      "claw-right",
      "bite",
    ]);
    expect(deriveTransformedAttacks(getMonster("athach")).attacks.map((a) => a.id)).toEqual(["bite"]);
    expect(deriveTransformedAttacks(getMonster("drider")).attacks.map((a) => a.id)).toEqual(["bite"]);
    expect(deriveTransformedAttacks(getMonster("medusa")).attacks.map((a) => a.id)).toEqual(["snakes"]);
    expect(deriveTransformedAttacks(getMonster("satyr")).attacks.map((a) => a.id)).toEqual(["head-butt"]);
    expect(deriveTransformedAttacks(getMonster("harpy")).attacks.map((a) => a.id)).toEqual([
      "claw-left",
      "claw-right",
    ]);
    expect(deriveTransformedAttacks(getMonster("gray-render")).attacks.map((a) => a.id)).toEqual([
      "bite",
      "claw-left",
      "claw-right",
    ]);
    expect(deriveTransformedAttacks(getMonster("lamia")).attacks.map((a) => a.id)).toEqual([
      "claw-left",
      "claw-right",
    ]);

    // Auditoria exaustiva de TODAS as formas elegíveis para Metamorfose: nenhuma arma manufaturada vira `natural`
    const polyTypes = new Set([
      "aberration",
      "animal",
      "dragon",
      "fey",
      "giant",
      "humanoid",
      "magical beast",
      "monstrous humanoid",
      "ooze",
      "plant",
      "vermin",
    ]);
    for (const m of MONSTERS) {
      if (m.undead || m.construct || m.incorporeal || m.swarm) continue;
      const baseType = m.type.replace(/\([^)]*\)/g, "").trim().toLowerCase();
      if (!polyTypes.has(baseType)) continue;
      const derived = deriveTransformedAttacks(m);
      const ids = derived.attacks.map((a) => a.id);
      expect(new Set(ids).size, `IDs duplicados em ${m.id}`).toBe(ids.length);
      for (const atk of derived.attacks) {
        expect(atk.kind, `${m.id}/${atk.id} precisa ser natural`).toBe("natural");
        const stem = atk.id.replace(/-(?:left|right|\d+)$/, "");
        expect(
          isLegitimateNaturalAttackName(atk.name) || isLegitimateNaturalAttackName(stem),
          `${m.id} gerou arma não natural: ${atk.id} (${atk.name})`,
        ).toBe(true);
      }
    }
  });

  test("Metamorfose não-mesclada (Hill Giant / Ogre) preserva armas reais do herói sem fabricar clava e isola Arma Mórfica; Forma Selvagem mescla equipamento", () => {
    const caster = makePolymorphCaster({ id: "poly-gear-hero", level: 12, casterLevel: 12, warshaperLevel: 3 });
    caster.weaponItemId = "longsword-plus-1";
    caster.attacks = [
      {
        id: "longsword-plus-1",
        name: "Espada Longa +1",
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
      {
        id: "longbow",
        name: "Arco Longo",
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
    ];

    const state = startCombat({ transformationAbilityVersion: "srd-ex-trigger-v1",
      seed: 96,
      party: [caster],
      monsters: [makeTargetEnemy({ id: "foe-gear", position: { x: 10, y: 10 } })],
      map: openMap(),
    });
    const actor = state.combatants.find((c) => c.id === caster.id)!;

    // 1) Metamorfose em Hill Giant (equipmentMelds: false): 2 slams naturais (15 pés com Alcance Mórfico) + armas reais preservadas (alcance 10 pés, SEM greatclub!)
    const hgRes = applyTransformationToCombatant(state, actor, {
      sourceKind: "polymorph",
      formId: "hill-giant",
      verifiedSpellSource: true,
    });
    expect(hgRes.ok).toBe(true);
    expect(actor.meldedEquipment).toBe(false);
    expect(actor.weaponItemId).toBe("longsword-plus-1");
    expect(actor.attacks.map((a) => a.id)).toEqual([
      "slam-left",
      "slam-right",
      "longsword-plus-1",
      "longbow",
    ]);
    expect(actor.attacks.some((a) => /greatclub|clava/i.test(a.id) || /greatclub|clava/i.test(a.name))).toBe(false);
    expect(actor.attacks.find((a) => a.id === "slam-left")).toMatchObject({ kind: "natural", reachFeet: 15, damage: "1d4" });
    // Alcance Mórfico (+5 pés) aplica-se SOMENTE a armas naturais; espada longa usa alcance da forma (10 pés), arco mantém 0!
    expect(actor.attacks.find((a) => a.id === "longsword-plus-1")).toMatchObject({
      kind: "melee",
      reachFeet: 10,
      attackBonus: 1,
      damageBonus: 1,
    });
    expect(actor.attacks.find((a) => a.id === "longbow")).toMatchObject({ kind: "ranged", reachFeet: 0 });
    expect(actor.naturalSlots?.map((s) => s.attackId)).toEqual(["slam-left", "slam-right"]);
    // baseSnapshot não foi mutado
    expect(actor.activeTransformation!.baseSnapshot.attacks.find((a) => a.id === "longsword-plus-1")!.reachFeet).toBe(5);

    // Arma Mórfica em Hill Giant mantém 1 único slot mórfico isolado E preserva equipamento real autorizado
    const mw1 = selectMorphicWeaponOnCombatant(actor, "bite");
    expect(mw1.ok).toBe(true);
    expect(actor.activeTransformation!.morphicWeapons).toHaveLength(1);
    expect(actor.attacks.map((a) => a.id)).toEqual([
      "slam-left",
      "slam-right",
      "morphic-bite",
      "longsword-plus-1",
      "longbow",
    ]);
    expect(actor.naturalSlots?.map((s) => s.attackId)).toEqual(["slam-left", "slam-right", "morphic-bite"]);

    // Substituir por outro tipo mórfico mantém teto de 1 slot e preserva equipamento real
    const mw2 = selectMorphicWeaponOnCombatant(actor, "gore");
    expect(mw2.ok).toBe(true);
    expect(actor.activeTransformation!.morphicWeapons).toHaveLength(1);
    expect(actor.attacks.map((a) => a.id)).toEqual([
      "slam-left",
      "slam-right",
      "morphic-gore",
      "longsword-plus-1",
      "longbow",
    ]);

    // Reverte e restaura alcance original da arma
    expect(revertTransformationOnCombatant(state, actor).reverted).toBe(true);
    expect(actor.attacks.map((a) => a.id)).toEqual(["longsword-plus-1", "longbow"]);
    expect(actor.attacks.find((a) => a.id === "longsword-plus-1")!.reachFeet).toBe(5);

    // 2) Metamorfose em Ogre (equipmentMelds: false, 0 armas naturais): preserva armas reais, ZERO greatclub grátis!
    const ogreRes = applyTransformationToCombatant(state, actor, {
      sourceKind: "polymorph",
      formId: "ogre",
      verifiedSpellSource: true,
    });
    expect(ogreRes.ok).toBe(true);
    expect(actor.meldedEquipment).toBe(false);
    expect(actor.attacks.map((a) => a.id)).toEqual(["longsword-plus-1", "longbow"]);
    expect(actor.naturalSlots).toEqual([]);
    expect(actor.attacks.some((a) => a.kind === "natural")).toBe(false);

    // Arma Mórfica em Ogre cria 1 único slot natural sem fabricar greatclub e sem perder espada equipada
    expect(selectMorphicWeaponOnCombatant(actor, "claw").ok).toBe(true);
    expect(actor.attacks.map((a) => a.id)).toEqual(["morphic-claw", "longsword-plus-1", "longbow"]);
    expect(actor.naturalSlots?.map((s) => s.attackId)).toEqual(["morphic-claw"]);

    // Reverte e assume forma Animal (equipmentMelds: true -> Wolf via Metamorfose): armas reais SÃO fundidas!
    expect(revertTransformationOnCombatant(state, actor).reverted).toBe(true);
    const wolfPolyRes = applyTransformationToCombatant(state, actor, {
      sourceKind: "polymorph",
      formId: "wolf",
      verifiedSpellSource: true,
    });
    expect(wolfPolyRes.ok).toBe(true);
    expect(actor.meldedEquipment).toBe(true);
    expect(actor.weaponItemId).toBeUndefined();
    expect(actor.attacks.map((a) => a.id)).toEqual(["bite"]);
    expect(actor.attacks.some((a) => a.id === "longsword-plus-1" || a.id === "longbow")).toBe(false);
    expect(revertTransformationOnCombatant(state, actor).reverted).toBe(true);
    expect(actor.weaponItemId).toBe("longsword-plus-1");
    expect(actor.attacks.map((a) => a.id)).toEqual(["longsword-plus-1", "longbow"]);
  });
});

describe("Fase B1 — stats efetivos em gatilho real e versionamento", () => {
  test("veneno da forma toma CON atual; P3 congela CD no pedido, sem recálculo no reload; legado permanece estático", async () => {
    const {createInteractiveRollsState} = await import("./interactive-rolls");
    function trial(versioned: boolean, buff: boolean) {
      const hero = combatantFromBuild(makeDruidBuild({ id: "qa-trigger", druidLevel: 8 }), { x: 4, y: 4 });
      hero.bab = 30; hero.initiativeBonus = 50;
      const foe = makeTargetEnemy({ id: "qa-human", position: { x: 5, y: 4 }, fort: -10 });
      foe.kind = "pc"; foe.ownerId = "qa-owner";
      const base = startCombat({ seed: 71, party: [hero], monsters: [foe], map: openMap(), rulesVersion: "checks-v3", ...(versioned ? {transformationAbilityVersion: "srd-ex-trigger-v1" as const} : {}) });
      const actor = base.combatants.find(c => c.id === hero.id)!;
      expect(applyTransformationToCombatant(base, actor, { sourceKind: "wild-shape", formId: "fleshraker" }).ok).toBe(true);
      const stored = actor.abilitiesSpec!.find(s => s.id === "fleshraker-poison")!.effect.saveDc;
      if (buff) applyActiveEffect(actor, { id: "qa-buff-con", effectSpecId: "spell:bears-endurance", appliedRound: 1, durationRounds: 80, remainingRounds: 80, conditions: [], abilityBonus: {con:4}, label: "Vigor do Urso" });
      base.turnIndex = base.initiative.findIndex(x => x.id === actor.id);
      base.interactiveRolls = createInteractiveRollsState({enabled:true, defaultTimeoutMs:10000, nowMs:1000}, "combat");
      const after = applyAction(base, { type: "attack", actorId: actor.id, targetId: foe.id, attackId: "claw-left" }, {nowMs:1000});
      const roll = after.interactiveRolls!.pending.find(x => x.continuation.kind === "monster-poison-save");
      expect(roll).toBeDefined();
      expect(roll!.result).toBeUndefined();
      const reloaded = JSON.parse(JSON.stringify(after)) as typeof after;
      // Change actor stats after enqueuing to prove already committed DC is stable.
      reloaded.combatants.find(c => c.id === actor.id)!.activeEffects = [];
      const resolved = applyAction(reloaded,{ type:"resolve-roll", actorId:foe.id, rollRequestId:roll!.id, expectedRollVersion:roll!.version }, {nowMs:2000, rollResolutionSource:"manual", rollResolvedByUserId:"qa-owner"});
      const event = resolved.log.find(e => e.rollRequestId === roll!.id && e.type === "save");
      expect(event?.dc).toBe(roll!.dc);
      expect(resolved.log.filter(e => e.rollRequestId === roll!.id && e.type === "save")).toHaveLength(1);
      return {dc:roll!.dc, stored, version:after.combatants.find(c => c.id===hero.id)!.activeTransformation!.extraordinaryAbilityVersion};
    }
    expect(trial(true,false)).toMatchObject({dc:16,stored:16,version:"srd-ex-trigger-v1"});
    expect(trial(true,true)).toMatchObject({dc:18,stored:16,version:"srd-ex-trigger-v1"});
    const legacy = trial(false,true);
    expect(legacy.dc).toBe(legacy.stored);
    expect(legacy.version).toBeUndefined();
  });
  test("nova derivação não reescreve ativação legada hidratada — arma fabricada antiga e ataques novos separados por versão", () => {
    for (const versioned of [false, true]) {
      const hero = makePolymorphCaster({ id: "qa-legacy", level: 13, casterLevel: 13 });
      const state = startCombat({seed:2,party:[hero],monsters:[makeTargetEnemy({position:{x:10,y:10}})],map:openMap(),...(versioned?{transformationAbilityVersion:"srd-ex-trigger-v1" as const}:{})});
      const actor=state.combatants.find(c=>c.id===hero.id)!;
      expect(applyTransformationToCombatant(state,actor,{sourceKind:"polymorph",formId:"hill-giant",casterLevel:13,casterActorId:actor.id}).ok).toBe(true);
      expect(actor.attacks.some(a=>a.id==="greatclub" && a.kind==="natural")).toBe(!versioned);
      if(versioned) expect(actor.attacks.filter(a=>a.id.startsWith("slam"))).toHaveLength(2);
    }
  });
});

describe("Fase B2 — Rend por membros distintos e Bote verificado", () => {
  test("duplicated attack profile in distinct slots cannot trigger Rend, manual and batch", () => {
    const hero = makePolymorphCaster({ id: "b2-troll", level: 13, casterLevel: 13, bab: 30 });
    const base = startCombat({ transformationAbilityVersion:"srd-ex-trigger-v1", seed:41, party:[hero], monsters:[makeTargetEnemy({id:"b2-foe",position:{x:6,y:4},hp:500})], map:openMap() });
    const actor=base.combatants.find(c=>c.id===hero.id)!;
    expect(applyTransformationToCombatant(base,actor,{sourceKind:"polymorph",formId:"troll",casterLevel:13,casterActorId:actor.id}).ok).toBe(true);
    // Synthetic repeated-member slot (e.g. future extra attack). IDs of slots differ,
    // but the left claw itself is the same. Rend requires left and right.
    actor.naturalSlots!.push({...actor.naturalSlots!.find(s=>s.attackId==="claw-left")!,id:"extra-left"});
    base.turnIndex=base.initiative.findIndex(x=>x.id===actor.id);
    const batch=applyAction(base,{type:"full-attack",actorId:actor.id,targetId:"b2-foe",sequence:[
      {slotId:"claw-left",attackId:"claw-left",targetId:"b2-foe"},
      {slotId:"extra-left",attackId:"claw-left",targetId:"b2-foe"},
    ]});
    expect(batch.log.filter(e=>e.type==="hit"&&e.targetId==="b2-foe")).toHaveLength(2);
    expect(batch.log.filter(e=>e.sourceAbilityId==="troll-rend")).toHaveLength(0);
    const first=applyAction(base,{type:"attack",actorId:actor.id,targetId:"b2-foe",attackId:"claw-left"});
    const second=applyAction(first,{type:"attack",actorId:actor.id,targetId:"b2-foe",attackId:"claw-left"});
    expect(second.log.filter(e=>e.sourceAbilityId==="troll-rend")).toHaveLength(0);
    const third=applyAction(second,{type:"attack",actorId:actor.id,targetId:"b2-foe",attackId:"claw-right"});
    expect(third.log.filter(e=>e.sourceAbilityId==="troll-rend")).toHaveLength(1);
  });
  test("Bote of verified Deinonychus only grants full attack after legal charge", () => {
    const hero=combatantFromBuild(makeDruidBuild({id:"b2-deino",druidLevel:8}),{x:2,y:4});
    hero.bab=30;hero.initiativeBonus=50;
    const foe=makeTargetEnemy({id:"b2-far",position:{x:8,y:4},hp:500});
    const state=startCombat({transformationAbilityVersion:"srd-ex-trigger-v1", seed:41,party:[hero],monsters:[foe],map:openMap()});
    const actor=state.combatants.find(c=>c.id===hero.id)!;
    expect(applyTransformationToCombatant(state,actor,{sourceKind:"wild-shape",formId:"deinonychus"}).ok).toBe(true);
    state.turnIndex=state.initiative.findIndex(x=>x.id===actor.id);
    const charge=getLegalActions(state).find(a=>a.type==="charge" && a.targetId===foe.id);
    expect(charge).toBeDefined();
    const result=applyAction(state,charge!);
    expect(result.log.filter(e=>e.sourceAbilityId==="deinonychus-pounce")).toHaveLength(1);
    expect(result.log.filter(e=>(e.type==="hit"||e.type==="miss")&&e.actorId===actor.id)).toHaveLength(actor.naturalSlots!.length);
    const near=structuredClone(state);
    near.combatants.find(c=>c.id===foe.id)!.position={x:3,y:4};
    const normal=applyAction(near,{type:"attack",actorId:actor.id,targetId:foe.id,attackId:actor.attacks[0]!.id});
    expect(normal.log.some(e=>e.sourceAbilityId==="deinonychus-pounce")).toBe(false);
    expect(normal.log.filter(e=>(e.type==="hit"||e.type==="miss")&&e.actorId===actor.id)).toHaveLength(1);
  });
});

test("B2 ledger Rend de alvo que se tornou oculto não vaza na Arena PvE nem PvP", async()=>{
  const {arenaPayload,computeHiddenEnemyIdsForArenaViewer}=await import("@/lib/server/arena-payload");
  const hero=makePolymorphCaster({id:"qa-fog-troll",level:13,casterLevel:13,bab:30});hero.ownerId="qa-viewer";
  const visible=makeTargetEnemy({id:"qa-visible",position:{x:6,y:4},hp:500});
  const hidden=makeTargetEnemy({id:"qa-hidden-rend",position:{x:8,y:4},hp:500});
  hidden.activeEffects=[{id:"qa-hidden-effect",effectSpecId:"spell:invisibility",appliedRound:1,durationRounds:10,remainingRounds:10,conditions:[],label:"Invisibilidade"}];
  const base=startCombat({transformationAbilityVersion:"srd-ex-trigger-v1",seed:41,party:[hero],monsters:[visible,hidden],map:openMap()});
  const actor=base.combatants.find(c=>c.id===hero.id)!;
  expect(applyTransformationToCombatant(base,actor,{sourceKind:"polymorph",formId:"troll",casterLevel:13,casterActorId:actor.id}).ok).toBe(true);
  base.turnIndex=base.initiative.findIndex(x=>x.id===actor.id);
  const state=applyAction(base,{type:"attack",actorId:actor.id,targetId:visible.id,attackId:"claw-left"});
  const seq=state.combatants.find(c=>c.id===actor.id)!.attackSequence!;
  expect(seq).toBeDefined();
  seq.rendHitAttackIdsByTarget={ [visible.id]:["claw-left"],[hidden.id]:["claw-left","claw-right"] };
  expect(computeHiddenEnemyIdsForArenaViewer(state,hero.ownerId!).has(hidden.id)).toBe(true);
  for(const mode of ["multiplayer","pvp"] as const){
    const dto=arenaPayload({id:"qa-arena",title:"QA",mode,stage:1,seed:41,builds:[],combat:state,log:[],version:1,settledStage:null,reward:null,damageHistory:{},trades:[],updatedAt:new Date(0)},hero.ownerId!);
    expect(JSON.stringify(dto)).not.toContain(hidden.id);
    expect(dto.combat.combatants.find(c=>c.id===actor.id)!.attackSequence?.rendHitAttackIdsByTarget).toEqual({[visible.id]:["claw-left"]});
  }
});

describe("B3a — opções explícitas e P3 das manobras naturais",()=>{
  test("lobo pode declinar derrubar sem rolar oposição; mordida normal abre P3 humano vs humano", async()=>{
    const {createInteractiveRollsState}=await import("./interactive-rolls");
    const hero=combatantFromBuild(makeDruidBuild({id:"b3-wolf",druidLevel:8}),{x:4,y:4});
    hero.bab=30;hero.initiativeBonus=60;hero.ownerId="owner-wolf";
    const foe=makeTargetEnemy({id:"b3-pc",position:{x:5,y:4},hp:500});
    foe.kind="pc";foe.ownerId="owner-target";
    const state=startCombat({transformationAbilityVersion:"srd-ex-trigger-v1",seed:41,party:[hero],monsters:[foe],map:openMap(),rulesVersion:"checks-v3"});
    const actor=state.combatants.find(c=>c.id===hero.id)!;
    expect(applyTransformationToCombatant(state,actor,{sourceKind:"wild-shape",formId:"wolf"}).ok).toBe(true);
    state.turnIndex=state.initiative.findIndex(x=>x.id===hero.id);
    state.interactiveRolls=createInteractiveRollsState({enabled:true,defaultTimeoutMs:10000,nowMs:1000},"combat");
    const choices=getLegalActions(state).filter(a=>a.type==="attack"&&a.attackId==="bite"&&a.targetId===foe.id&&a.damageMode!=="nonlethal");
    const skip=choices.find(a=>a.grabIntent==="off");expect(skip).toBeDefined();
    const declined=applyAction(state,skip!,{nowMs:1000});
    expect(declined.log.some(e=>e.type==="hit"&&e.targetId===foe.id)).toBe(true);
    expect(declined.interactiveRolls!.pending.some(r=>r.subkind==="trip")).toBe(false);
    expect(declined.log.some(e=>e.type==="trip"||e.type==="trip-fail")).toBe(false);
    const normal=applyAction(state,choices.find(a=>!a.grabIntent)!,{nowMs:1000});
    const req=normal.interactiveRolls!.pending.find(r=>r.subkind==="trip");expect(req?.actorId).toBe(hero.id);expect(req?.result).toBeUndefined();
    const one=applyAction(normal,{type:"resolve-roll",actorId:hero.id,rollRequestId:req!.id,expectedRollVersion:req!.version},{nowMs:1500,rollResolutionSource:"manual",rollResolvedByUserId:hero.ownerId});
    const responder=one.interactiveRolls!.pending.find(r=>r.subkind==="trip");expect(responder?.actorId).toBe(foe.id);expect(responder?.result).toBeUndefined();
    const done=applyAction(one,{type:"resolve-roll",actorId:foe.id,rollRequestId:responder!.id,expectedRollVersion:responder!.version},{nowMs:2000,rollResolutionSource:"manual",rollResolvedByUserId:foe.ownerId});
    expect(done.log.filter(e=>e.rollRequestId===responder!.id&&(e.type==="trip"||e.type==="trip-fail"))).toHaveLength(1);
    expect(done.log.filter(e=>e.actorId===foe.id&&e.targetId===hero.id&&e.type==="trip")).toHaveLength(0);
  });
  test("urso só oferece normal/membro -20/declinar após ataque de garra legal; P3 aceita escolha membro", async()=>{
    const {createInteractiveRollsState}=await import("./interactive-rolls");
    const hero=combatantFromBuild(makeDruidBuild({id:"b3-bear",druidLevel:8}),{x:4,y:4});hero.bab=30;hero.initiativeBonus=60;hero.ownerId="bear-owner";
    const foe=makeTargetEnemy({id:"b3-small",position:{x:3,y:4},size:"small",hp:500});foe.kind="pc";foe.ownerId="small-owner";
    const state=startCombat({transformationAbilityVersion:"srd-ex-trigger-v1",seed:41,party:[hero],monsters:[foe],map:openMap(),rulesVersion:"checks-v3"});
    const actor=state.combatants.find(c=>c.id===hero.id)!;
    expect(applyTransformationToCombatant(state,actor,{sourceKind:"wild-shape",formId:"bear-brown"}).ok).toBe(true);
    state.turnIndex=state.initiative.findIndex(x=>x.id===hero.id);
    state.interactiveRolls=createInteractiveRollsState({enabled:true,defaultTimeoutMs:10000,nowMs:1000},"combat");
    const choices=getLegalActions(state).filter(a=>a.type==="attack"&&a.attackId==="claw-left"&&a.targetId===foe.id&&a.damageMode!=="nonlethal");
    const member=choices.find(a=>a.grabIntent==="member"); const off=choices.find(a=>a.grabIntent==="off");
    expect(member).toBeDefined();expect(off).toBeDefined();
    expect(getLegalActions(state).some(a=>a.type==="attack"&&a.attackId==="bite"&&a.grabIntent==="off")).toBe(false);
    const skip=applyAction(state,off!,{nowMs:1000});
    expect(skip.interactiveRolls!.pending.some(r=>r.subkind==="grapple")).toBe(false);
    const result=applyAction(state,member!,{nowMs:1000});
    const roll=result.interactiveRolls!.pending.find(r=>r.subkind==="grapple");expect(roll?.actorId).toBe(hero.id);
    expect(roll?.continuation).toMatchObject({kind:"opposed-dual-human-initiator",maneuverKind:"improved-grab",mode:"member",memberPenalty:-20});
    const batch=applyAction(state,{type:"full-attack",actorId:hero.id,targetId:foe.id,sequence:[
      {slotId:"claw-left",attackId:"claw-left",targetId:foe.id},
      {slotId:"claw-right",attackId:"claw-right",targetId:foe.id},
    ]},{nowMs:1000});
    expect(batch.log.filter(e=>e.type==="hit"&&e.targetId===foe.id)).toHaveLength(2);
    expect(batch.interactiveRolls!.pending.filter(r=>r.subkind==="grapple")).toHaveLength(1);

  });
});

test("B3a jogador lobo contra NPC rola seu Derrubar e NPC resolve automaticamente na mesma continuação",async()=>{
  const {createInteractiveRollsState}=await import("./interactive-rolls");
  const hero=combatantFromBuild(makeDruidBuild({id:"b3-wolf-npc",druidLevel:8}),{x:4,y:4});hero.bab=30;hero.initiativeBonus=60;hero.ownerId="wolf-owner";
  const foe=makeTargetEnemy({id:"b3-monster",position:{x:5,y:4},hp:500});
  const state=startCombat({transformationAbilityVersion:"srd-ex-trigger-v1",seed:41,party:[hero],monsters:[foe],map:openMap(),rulesVersion:"checks-v3"});
  const actor=state.combatants.find(c=>c.id===hero.id)!;
  expect(applyTransformationToCombatant(state,actor,{sourceKind:"wild-shape",formId:"wolf"}).ok).toBe(true);
  state.turnIndex=state.initiative.findIndex(x=>x.id===hero.id);
  state.interactiveRolls=createInteractiveRollsState({enabled:true,defaultTimeoutMs:10000,nowMs:1000},"combat");
  const waiting=applyAction(state,{type:"attack",actorId:hero.id,targetId:foe.id,attackId:"bite"},{nowMs:1000});
  const req=waiting.interactiveRolls!.pending.find(r=>r.subkind==="trip");expect(req?.actorId).toBe(hero.id);
  expect(req?.continuation).toMatchObject({autoResolveDefender:true});expect(req?.result).toBeUndefined();
  expect(waiting.log.some(e=>e.type==="trip"||e.type==="trip-fail")).toBe(false);
  const done=applyAction(waiting,{type:"resolve-roll",actorId:hero.id,rollRequestId:req!.id,expectedRollVersion:req!.version},{nowMs:1500,rollResolutionSource:"manual",rollResolvedByUserId:hero.ownerId});
  expect(done.interactiveRolls!.pending.some(r=>r.subkind==="trip")).toBe(false);
  expect(done.log.filter(e=>e.type==="trip"||e.type==="trip-fail")).toHaveLength(1);
  expect(done.log.find(e=>e.type==="trip"||e.type==="trip-fail")!.resolutionSource).toBe("auto-ai");
});
