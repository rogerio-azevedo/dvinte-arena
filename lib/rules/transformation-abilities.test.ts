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
  computeHeroConstrictDamage,
  computeHeroGrappleCheckBonus,
  computeHeroPoisonSaveDc,
  computeHeroRendDamage,
  computeHeroTripCheckBonus,
  getTransformationFormInventoryEntry,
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
import { hasCondition } from "@/lib/rules/conditions";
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
    let state = startCombat({ seed: 11, party: [hero], monsters: [victim], map: openMap() });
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
    let missState = startCombat({ seed: 12, party: [missHero], monsters: [highAcTarget], map: openMap() });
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
      let s = startCombat({ seed: 13, party: [h], monsters: [blockedTarget], map: openMap() });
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
    let farState = startCombat({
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
    let state = startCombat({ seed: 21, party: [hero], monsters: [medEnemy], map: openMap() });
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
    let largeState = startCombat({ seed: 22, party: [hero2], monsters: [largeEnemy], map: openMap() });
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
    let fomState = startCombat({ seed: 23, party: [heroFom], monsters: [fomEnemy], map: openMap() });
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
    let state = startCombat({ seed: 31, party: [hero], monsters: [foe], map: openMap() });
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
    let adjState = startCombat({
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
    let state = startCombat({ seed: 41, party: [caster], monsters: [foeA, foeB], map: openMap() });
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

  test("Fleshraker: veneno SOMENTE nas garras e cauda (NUNCA mordida), CD escalada por DV+CON do herói, miss não envenena e Leaping Pounce/Rake pendente de fonte MM III", () => {
    // Druida 8 puro em Fleshraker (8 DV, CON 15 -> mod +2) => Fort CD = 10 + 4 + 2 = 16
    const druid8 = combatantFromBuild(makeDruidBuild({ id: "d8-fr", druidLevel: 8 }), { x: 4, y: 4 });
    druid8.bab = 20;
    druid8.initiativeBonus = 30;
    let state8 = startCombat({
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
    // Não fabrica Pounce genérico para Leaping Pounce sem MM III
    expect(fr8.abilitiesSpec!.some((s) => s.effect.kind === "pounce")).toBe(false);

    // Druida 8 / Metamorfo de Guerra 5 (13 DV, CON 15 + 4 Corpo Mórfico = 19 -> mod +4) => Fort CD = 10 + 6 + 4 = 20
    const ws13 = combatantFromBuild(
      makeDruidBuild({ id: "ws13-fr", druidLevel: 8, warshaperLevel: 5 }),
      { x: 4, y: 4 },
    );
    ws13.bab = 20;
    ws13.initiativeBonus = 30;
    let state13 = startCombat({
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

    // Inventário marca Leaping Pounce e Rake como pending-source (MM III ausente em livros/)
    const inv = getTransformationFormInventoryEntry("fleshraker")!;
    expect(inv.abilities.find((a) => a.id === "fleshraker-leaping-pounce")?.runtimeStatus).toBe(
      "pending-source",
    );
    expect(inv.abilities.find((a) => a.id === "fleshraker-rake")?.runtimeStatus).toBe("pending-source");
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
    let state = startCombat({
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
    let state = startCombat({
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
    const dummyState = startCombat({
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

    const state = startCombat({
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
