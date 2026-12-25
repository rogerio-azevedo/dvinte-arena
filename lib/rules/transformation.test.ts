import { describe, expect, test } from "vitest";
import { MONSTERS } from "@/lib/data/srd/monsters";
import { chooseMonsterAction } from "@/lib/ai/tactics";
import { combatantFromBuild } from "@/lib/game/build-character";
import { featBlockReason } from "@/lib/game/feats";
import {
  advanceHeroVitalsGameTime,
  applyHeroVitalsToCombatant,
  extractHeroVitals,
} from "@/lib/game/gm-campaign/engine";
import { projectCombatForPlayer } from "@/lib/game/gm-campaign/projection";
import type { GmCampaignSettings } from "@/lib/game/gm-campaign/types";
import { figureLoadoutKey } from "@/lib/minis/board-scene";
import { kaykitAttackClip } from "@/lib/minis/kaykit";
import { miniSpec } from "@/lib/minis/manifest";
import { applyAction, getLegalActions, publicAc, startCombat } from "@/lib/rules/combat/engine";
import { makeCombatant } from "@/lib/rules/combat/factory";
import {
  buildLegacyImportAudit,
  legacyImportBlueprintSchema,
} from "@/lib/rules/legacy-import";
import {
  COMBAT_ROUND_SECONDS,
  canCastSpellInCurrentForm,
  deriveTransformedAttacks,
  deriveTransformedSpecialAbilities,
  formatTransformationDurationPt,
  hasFormUniqueVisualAsset,
  isEligiblePolymorphForm,
  isEligibleWildShapeForm,
  listEligibleTransformationForms,
  parseMonsterHitDiceCount,
  tickTransformationGameTime,
  validateTransformationRequest,
} from "@/lib/rules/transformation";
import { isWarshaperTransformed } from "@/lib/rules/warshaper";
import type { ArenaMap, CharacterBuild, Combatant } from "@/lib/rules/types";

function openMap(width = 10, height = 10, walls: string[] = []): ArenaMap {
  return {
    width,
    height,
    walls,
  };
}

function makeDruid8Build(opts?: {
  id?: string;
  withNaturalSpell?: boolean;
  withBeltAndArmor?: boolean;
}): CharacterBuild {
  return {
    id: opts?.id ?? "hero-druid8",
    name: "Druida 8 Teste",
    raceId: "human",
    classId: "druid",
    level: 8,
    classes: [{ classId: "druid", level: 8 }],
    deityId: "ehlonna",
    alignment: "NB",
    abilityMethod: "point-buy",
    baseScores: { str: 14, dex: 14, con: 14, int: 12, wis: 16, cha: 8 },
    levelScores: { wis: 2 },
    skillRanks: {},
    feats: opts?.withNaturalSpell ? ["natural-spell"] : [],
    weaponId: "quarterstaff",
    armorId: opts?.withBeltAndArmor ? "leather" : null,
    shieldId: null,
    gear: opts?.withBeltAndArmor ? { waist: "belt-giant-strength-4" } : undefined,
    spells: [],
    grimoire: {
      preparedSpells: {
        "1": ["cure-light-wounds"],
        "2": ["bulls-strength"],
      },
    },
    xp: 28_000,
  };
}

function makeDruidWarshaperBuild(opts?: {
  id?: string;
  withNaturalSpell?: boolean;
  withBeltAndArmor?: boolean;
}): CharacterBuild {
  const audit = buildLegacyImportAudit(
    legacyImportBlueprintSchema.parse({
      sourceSystem: "dvinte-legacy",
      sourceRef: "characterview/synthetic-9",
      abilityPolicy: "legacy-declared",
      abilityAuditNote: "Fixture sintética de teste.",
      historicalMaxHp: 111,
      hpDivergenceReason: "PV históricos sintéticos para teste.",
      allowIncompleteChoices: true,
      pendingReviewItems: [
        { area: "feats", summary: "Talentos pendentes de revisão sintética." },
      ],
    }),
    { userId: "gm-1", campaignId: "camp-1", authorizedAt: "2026-12-24T18:00:00.000Z" },
    94,
  );
  return {
    id: opts?.id ?? "hero-summit",
    name: "Druida Teste",
    raceId: "human",
    classId: "druid",
    level: 13,
    classes: [
      { classId: "druid", level: 8 },
      { classId: "warshaper", level: 5 },
    ],
    deityId: "ehlonna",
    alignment: "NB",
    abilityMethod: "gm-legacy-import",
    baseScores: { str: 16, dex: 16, con: 14, int: 12, wis: 14, cha: 8 },
    levelScores: { wis: 3 },
    skillRanks: {},
    feats: opts?.withNaturalSpell ? ["natural-spell"] : [],
    weaponId: "quarterstaff",
    armorId: opts?.withBeltAndArmor ? "leather" : null,
    shieldId: null,
    gear: opts?.withBeltAndArmor ? { waist: "belt-giant-strength-4" } : undefined,
    spells: [],
    grimoire: {
      preparedSpells: {
        "1": ["cure-light-wounds"],
        "2": ["bulls-strength"],
      },
    },
    xp: 78_000,
    legacyImport: audit,
  };
}

function makeDummyEnemy(overrides: Partial<Combatant> = {}): Combatant {
  const base = makeCombatant({
    id: "enemy-1",
    name: "Alvo de Treino",
    team: "monsters",
    kind: "monster",
    miniId: "goblin",
    position: { x: 3, y: 2 },
    hp: 120,
    bab: 1,
    armorBonus: 0,
    naturalArmor: 0,
    abilities: { str: 10, dex: 10, con: 10, int: 8, wis: 10, cha: 8 },
    attacks: [],
  });
  base.saves = { fort: -5, ref: 0, will: 0 };
  return Object.assign(base, overrides);
}

describe("Fatia B — Errata SRD 3.5 de dinossauros e catálogo de formas suplementares", () => {
  test("Deinonychus e Megaraptor seguem a errata SRD 3.5 (Médio 4 DV e Grande 8 DV, alcance 5 pés)", () => {
    const deino = MONSTERS.find((m) => m.id === "deinonychus");
    const mega = MONSTERS.find((m) => m.id === "megaraptor");
    expect(deino).toBeDefined();
    expect(mega).toBeDefined();

    expect(deino!.size).toBe("medium");
    expect(parseMonsterHitDiceCount(deino!.hitDice, deino!.hp)).toBe(4);
    expect(deino!.reachFeet).toBe(5);
    expect(deino!.naturalArmor).toBe(5);
    expect(deino!.attacks.length).toBeGreaterThanOrEqual(4); // talons + 2 foreclaws + bite

    expect(mega!.size).toBe("large");
    expect(parseMonsterHitDiceCount(mega!.hitDice, mega!.hp)).toBe(8);
    expect(mega!.reachFeet).toBe(5);
    expect(mega!.naturalArmor).toBe(6);
    expect(mega!.attacks.length).toBeGreaterThanOrEqual(4);

    // Ambos elegíveis para Druida 8
    expect(isEligibleWildShapeForm(deino!, 8).eligible).toBe(true);
    expect(isEligibleWildShapeForm(mega!, 8).eligible).toBe(true);
    // Megaraptor Grande 8 DV é bloqueado para Druida 7 (só até Médio e 7 DV)
    expect(isEligibleWildShapeForm(mega!, 7).eligible).toBe(false);
  });

  test("Fleshraker (MM III p.40) é Médio 4 DV com veneno em garras e cauda, SEM veneno na mordida e SEM dano sônico", () => {
    const fr = MONSTERS.find((m) => m.id === "fleshraker");
    expect(fr).toBeDefined();
    expect(fr!.size).toBe("medium");
    expect(fr!.type).toBe("Animal");
    expect(parseMonsterHitDiceCount(fr!.hitDice, fr!.hp)).toBe(4);
    expect(fr!.abilities).toEqual({ str: 17, dex: 19, con: 15, int: 2, wis: 14, cha: 12 });
    expect(fr!.naturalArmor).toBe(6);
    expect(fr!.speed).toBe(50);
    expect(fr!.reachFeet).toBe(5);
    expect(fr!.attacks.map((a) => a.id)).toEqual(["claw-left", "claw-right", "bite", "tail"]);
    expect(fr!.attacks.every((a) => !a.extraDamage)).toBe(true); // sem dano sônico não confirmado

    const poison = fr!.abilitiesSpec?.find((s) => s.effect.kind === "poison");
    expect(poison).toBeDefined();
    expect(poison!.effect.saveDc).toBe(14);
    expect(poison!.attackIds).toEqual(["claw-left", "claw-right", "tail"]);
    expect(poison!.attackIds).not.toContain("bite");
    expect(isEligibleWildShapeForm(fr!, 8).eligible).toBe(true);
  });

  test("Troll das Cavernas (MM III pp.177-178) é Grande Gigante 9 DV, bloqueado em Wild Shape e sem Cura Acelerada em Polymorph", () => {
    const caveTroll = MONSTERS.find((m) => m.id === "cave-troll");
    expect(caveTroll).toBeDefined();
    expect(caveTroll!.size).toBe("large");
    expect(caveTroll!.type).toBe("Giant");
    expect(parseMonsterHitDiceCount(caveTroll!.hitDice, caveTroll!.hp)).toBe(9);
    expect(caveTroll!.abilities).toEqual({ str: 29, dex: 13, con: 27, int: 3, wis: 13, cha: 6 });
    expect(caveTroll!.naturalArmor).toBe(11);
    expect(caveTroll!.reachFeet).toBe(10);

    // Forma Selvagem de Druida 8 bloqueia Gigantes e > 8 DV
    expect(isEligibleWildShapeForm(caveTroll!, 8).eligible).toBe(false);
    // Polymorph exige NC >= 9 e DV do alvo >= 9
    expect(isEligiblePolymorphForm(caveTroll!, 8, 13).eligible).toBe(false);
    expect(isEligiblePolymorphForm(caveTroll!, 9, 8).eligible).toBe(false);
    expect(isEligiblePolymorphForm(caveTroll!, 9, 13).eligible).toBe(true);

    // Base tem Cura Acelerada 8, mas Polymorph NÃO concede qualidades especiais passivas
    expect(caveTroll!.abilitiesSpec?.some((s) => s.effect.kind === "fast-healing")).toBe(true);
    const derivedSpecs = deriveTransformedSpecialAbilities(caveTroll!, "polymorph");
    expect(derivedSpecs.some((s) => s.effect.kind === "fast-healing")).toBe(false);
    expect(derivedSpecs.some((s) => s.effect.kind === "improved-grab")).toBe(true);
  });

  test("Bloqueia animais acima do limite de Druida 8 (Triceratops 16 DV e Urso Atroz 12 DV), mesmo em personagem nível total 13", () => {
    const triceratops = MONSTERS.find((m) => m.id === "triceratops");
    const direBear = MONSTERS.find((m) => m.id === "dire-bear");
    expect(triceratops).toBeDefined();
    expect(direBear).toBeDefined();
    expect(isEligibleWildShapeForm(triceratops!, 8).eligible).toBe(false);
    expect(isEligibleWildShapeForm(direBear!, 8).eligible).toBe(false);

    const build = makeDruidWarshaperBuild();
    const hero = combatantFromBuild(build, { x: 2, y: 2 });
    const forms = listEligibleTransformationForms(hero, "wild-shape");
    expect(forms.some((f) => f.id === "fleshraker")).toBe(true);
    expect(forms.some((f) => f.id === "megaraptor")).toBe(true);
    expect(forms.some((f) => f.id === "triceratops")).toBe(false);
    expect(forms.some((f) => f.id === "dire-bear")).toBe(false);
  });
});

describe("Fatia B — Motor autoritativo de Forma Selvagem, equipamentos, PV e veneno", () => {
  test("Forma Selvagem pura (Druida 8) em Fleshraker mescla Cinto +4 FOR e armadura, preserva PV máximos, cura 1 PV/nível e reverte sem drift", () => {
    const build = makeDruid8Build({ id: "hero-summit", withBeltAndArmor: true });
    const hero = combatantFromBuild(build, { x: 2, y: 2 });
    hero.initiativeBonus = 20;
    expect(hero.druidLevel).toBe(8);
    expect(hero.warshaperLevel).toBeUndefined();
    expect(hero.wildShapeUsesMax).toBe(3);
    expect(hero.wildShapeUsesRemaining).toBe(3);
    // Com Cinto +4 FOR na forma natural: FOR 14 + 4 = 18
    expect(hero.abilities.str).toBe(18);
    expect(hero.equipmentAbilityBonuses?.str).toBe(4);
    expect(hero.armorBonus).toBe(2); // Couro (leather)

    // Ferido antes da transformação (20 PV de dano + 10 contusão)
    const baseMaxHp = hero.maxHp;
    const baseSaves = { ...hero.saves };
    const baseKey = figureLoadoutKey(hero);
    hero.hp = baseMaxHp - 20;
    hero.nonlethalDamage = 10;

    // Buff independente ativo (Força do Touro +4 FOR) deve sobreviver à transformação
    hero.activeEffects = [
      {
        id: "buff-bull",
        effectSpecId: "spell:bulls-strength",
        appliedRound: 1,
        durationRounds: 80,
        remainingRounds: 80,
        conditions: [],
        abilityBonus: { str: 4 },
        label: "Força do Touro",
        dispellable: true,
        casterLevel: 8,
      },
    ];

    let state = startCombat({
      seed: 42,
      party: [hero],
      monsters: [makeDummyEnemy({ position: { x: 8, y: 8 }, initiativeBonus: -20 })],
      map: openMap(),
    });
    const baseAc = publicAc(state.combatants.find((c) => c.id === "hero-summit")!);

    // Ativa Fleshraker (Médio 4 DV)
    state = applyAction(state, {
      type: "transform",
      actorId: "hero-summit",
      formId: "fleshraker",
      transformationSource: "wild-shape",
    });

    const transformed = state.combatants.find((c) => c.id === "hero-summit")!;
    expect(transformed.id).toBe("hero-summit");
    expect(transformed.team).toBe("party");
    expect(transformed.miniId).toBe("fleshraker");
    expect(transformed.size).toBe("medium");
    expect(transformed.speed).toBe(50);
    expect(transformed.wildShapeUsesRemaining).toBe(2);
    expect(transformed.meldedEquipment).toBe(true);
    // Cinto +4 FOR mesclou: FOR base da forma é 17 (NÃO 17+4=21!), e buff independente continua em activeEffects
    expect(transformed.abilities.str).toBe(17);
    expect(transformed.abilities.dex).toBe(19);
    expect(transformed.abilities.con).toBe(15);
    expect(transformed.abilities.wis).toBe(18); // mental preservado
    expect(transformed.armorBonus).toBe(0);
    expect(transformed.naturalArmor).toBe(6);
    expect(transformed.activeEffects?.some((e) => e.id === "buff-bull")).toBe(true);
    // PV máximos NÃO mudam pela CON da forma animal; cura natural recupera 1 PV/nível (8) e reduz contusão em 8
    expect(transformed.maxHp).toBe(baseMaxHp);
    expect(transformed.hp).toBe(baseMaxHp - 20 + 8);
    expect(transformed.nonlethalDamage).toBe(2);
    // Metadados de forma e loadout 3D com GLB próprio do Codex integrado
    expect(transformed.activeTransformation?.formId).toBe("fleshraker");
    expect(transformed.activeTransformation?.remainingDurationSeconds).toBe(8 * 3600);
    expect(transformed.activeTransformation?.visualAssetStatus).toBe("unique");
    expect(miniSpec("fleshraker")?.url).toBe("/minis/tokens/monsters/fleshraker.glb");
    expect(miniSpec("cave-troll")?.url).toBe("/minis/tokens/monsters/cave-troll.glb");
    expect(kaykitAttackClip("fleshraker", "natural", "claw-left")).toBe("Claw_Left");
    expect(kaykitAttackClip("fleshraker", "natural", "claw-right")).toBe("Attack");
    expect(kaykitAttackClip("fleshraker", "natural", "bite")).toBe("Bite");
    expect(kaykitAttackClip("fleshraker", "natural", "tail")).toBe("Tail");
    expect(kaykitAttackClip("cave-troll", "natural", "bite")).toBe("Bite");
    // Todas as formas elegíveis de Forma Selvagem (Druida 8) agora possuem GLB próprio; IDs não registrados seguem retornando falso
    const eligibleWildShape = listEligibleTransformationForms(hero, "wild-shape");
    expect(eligibleWildShape.length).toBeGreaterThan(0);
    expect(eligibleWildShape.every((f) => f.visualAssetStatus === "unique")).toBe(true);
    expect(hasFormUniqueVisualAsset("unregistered-form-sentinel")).toBe(false);
    expect(figureLoadoutKey(transformed)).not.toBe(baseKey);
    expect(state.log.some((e) => e.type === "transform" && e.transformationFormId === "fleshraker")).toBe(
      true,
    );

    // Avança turno e volta à forma natural
    state = applyAction(state, { type: "end-turn", actorId: "hero-summit" });
    state = applyAction(state, { type: "end-turn", actorId: "enemy-1" });
    state = applyAction(state, { type: "revert-form", actorId: "hero-summit" });

    const reverted = state.combatants.find((c) => c.id === "hero-summit")!;
    expect(reverted.activeTransformation).toBeUndefined();
    expect(reverted.meldedEquipment).toBe(false);
    expect(reverted.abilities.str).toBe(18); // Cinto +4 FOR restaurado!
    expect(reverted.armorBonus).toBe(2); // Armadura restaurada!
    expect(reverted.saves).toEqual(baseSaves);
    expect(publicAc(reverted)).toBe(baseAc);
    expect(reverted.maxHp).toBe(baseMaxHp);
    expect(reverted.hp).toBe(baseMaxHp - 12); // Dano restante preservado (sem drift)
    expect(reverted.wildShapeUsesRemaining).toBe(2); // Uso gasto permanece gasto
    expect(figureLoadoutKey(reverted)).toBe(baseKey);
    expect(state.log.some((e) => e.type === "revert-form")).toBe(true);
  });

  test("Fleshraker aplica veneno (CD 14, 1d6 Des) nas garras/cauda e NÃO aplica veneno na mordida", () => {
    const hero = combatantFromBuild(makeDruidWarshaperBuild(), { x: 2, y: 2 });
    hero.bab = 20; // garante acerto determinístico no teste
    hero.initiativeBonus = 20;
    let state = startCombat({
      seed: 101,
      party: [hero],
      monsters: [makeDummyEnemy({ position: { x: 3, y: 2 }, initiativeBonus: -20 })],
      map: openMap(),
    });

    state = applyAction(state, {
      type: "transform",
      actorId: "hero-summit",
      formId: "fleshraker",
      transformationSource: "wild-shape",
    });
    state = applyAction(state, { type: "end-turn", actorId: "hero-summit" });
    state = applyAction(state, { type: "end-turn", actorId: "enemy-1" });

    // 1) Ataque de MORDIDA: nunca dispara veneno
    const biteState = applyAction(state, {
      type: "attack",
      actorId: "hero-summit",
      targetId: "enemy-1",
      attackId: "bite",
    });
    const enemyAfterBite = biteState.combatants.find((c) => c.id === "enemy-1")!;
    expect(enemyAfterBite.abilityDamage?.dex ?? 0).toBe(0);
    expect(biteState.log.some((e) => e.sourceAbilityId === "fleshraker-poison")).toBe(false);

    // 2) Ataque de GARRA: dispara veneno (Fort CD 14 -> 1d6 dano de Destreza)
    const clawState = applyAction(state, {
      type: "attack",
      actorId: "hero-summit",
      targetId: "enemy-1",
      attackId: "claw-left",
    });
    const enemyAfterClaw = clawState.combatants.find((c) => c.id === "enemy-1")!;
    expect(clawState.log.some((e) => e.sourceAbilityId === "fleshraker-poison")).toBe(true);
    expect(enemyAfterClaw.abilityDamage?.dex ?? 0).toBeGreaterThanOrEqual(1);
    expect(enemyAfterClaw.abilityDamage?.dex ?? 0).toBeLessThanOrEqual(6);

    // 3) Ataque de CAUDA: também dispara veneno
    const tailState = applyAction(state, {
      type: "attack",
      actorId: "hero-summit",
      targetId: "enemy-1",
      attackId: "tail",
    });
    expect(tailState.log.some((e) => e.sourceAbilityId === "fleshraker-poison")).toBe(true);
  });

  test("Bloqueia forma não familiar, 4º uso diário e expansão 2×2 sem espaço livre SEM gastar uso", () => {
    const hero = combatantFromBuild(makeDruidWarshaperBuild(), { x: 1, y: 1 });
    hero.initiativeBonus = 20;
    hero.familiarWildShapeFormIds = ["fleshraker", "megaraptor"];
    // Mapa com paredes cercando (1,1) para que 2×2 não caiba em nenhuma âncora
    const tightWalls = ["2,0", "2,1", "2,2", "0,2", "1,2", "0,0"];
    const state = startCombat({
      seed: 7,
      party: [hero],
      monsters: [makeDummyEnemy({ position: { x: 8, y: 8 }, initiativeBonus: -20 })],
      map: openMap(10, 10, tightWalls),
    });

    // Forma não familiar bloqueada sem gastar uso
    expect(() =>
      applyAction(state, {
        type: "transform",
        actorId: "hero-summit",
        formId: "wolf",
        transformationSource: "wild-shape",
      }),
    ).toThrow(/familiares/i);
    expect(state.combatants.find((c) => c.id === "hero-summit")!.wildShapeUsesRemaining).toBe(3);

    // Megaraptor 2×2 sem espaço bloqueado ANTES de gastar uso
    expect(() =>
      applyAction(state, {
        type: "transform",
        actorId: "hero-summit",
        formId: "megaraptor",
        transformationSource: "wild-shape",
      }),
    ).toThrow(/espaço livre/i);
    expect(state.combatants.find((c) => c.id === "hero-summit")!.wildShapeUsesRemaining).toBe(3);

    // Consome os 3 usos válidos em mapa aberto e bloqueia o 4º
    const openHero = combatantFromBuild(makeDruidWarshaperBuild(), { x: 4, y: 4 });
    openHero.initiativeBonus = 20;
    let openState = startCombat({
      seed: 7,
      party: [openHero],
      monsters: [makeDummyEnemy({ position: { x: 8, y: 8 }, initiativeBonus: -20 })],
      map: openMap(),
    });
    for (let i = 0; i < 3; i += 1) {
      openState = applyAction(openState, {
        type: "transform",
        actorId: "hero-summit",
        formId: i % 2 === 0 ? "fleshraker" : "megaraptor",
        transformationSource: "wild-shape",
      });
      openState = applyAction(openState, { type: "end-turn", actorId: "hero-summit" });
      openState = applyAction(openState, { type: "end-turn", actorId: "enemy-1" });
      openState = applyAction(openState, { type: "revert-form", actorId: "hero-summit" });
      openState = applyAction(openState, { type: "end-turn", actorId: "hero-summit" });
      openState = applyAction(openState, { type: "end-turn", actorId: "enemy-1" });
    }
    expect(openState.combatants.find((c) => c.id === "hero-summit")!.wildShapeUsesRemaining).toBe(0);
    expect(() =>
      applyAction(openState, {
        type: "transform",
        actorId: "hero-summit",
        formId: "fleshraker",
        transformationSource: "wild-shape",
      }),
    ).toThrow(/não possui usos restantes/i);
  });

  test("Megaraptor (Grande 2×2) altera footprint e loadoutKey, mantendo identidade de herói sem alterar PV máximo em Druida puro", () => {
    const hero = combatantFromBuild(makeDruid8Build({ id: "hero-summit" }), { x: 4, y: 4 });
    hero.initiativeBonus = 20;
    let state = startCombat({
      seed: 19,
      party: [hero],
      monsters: [makeDummyEnemy({ position: { x: 8, y: 8 }, initiativeBonus: -20 })],
      map: openMap(),
    });
    state = applyAction(state, {
      type: "transform",
      actorId: "hero-summit",
      formId: "megaraptor",
      transformationSource: "wild-shape",
    });
    const megaHero = state.combatants.find((c) => c.id === "hero-summit")!;
    expect(megaHero.size).toBe("large");
    expect(megaHero.team).toBe("party");
    expect(megaHero.reachFeet).toBe(5);
    expect(megaHero.speed).toBe(60);
    expect(megaHero.abilities.str).toBe(21);
    expect(megaHero.abilities.dex).toBe(15);
    expect(megaHero.abilities.con).toBe(21);
    // PV máximo NÃO sobe pela CON 21 do Megaraptor!
    expect(megaHero.maxHp).toBe(hero.maxHp);
    expect(figureLoadoutKey(megaHero)).toContain(":large:megaraptor@1:");
  });
});

describe("Fatia B — Magia Natural, Polymorph (Troll das Cavernas), Dissipação e Tempo de Jogo", () => {
  test("Magia Natural exige Druida 5+ e SAB 13; bloqueia conjuração em forma animal sem o talento e libera com o talento", () => {
    const druid4: CharacterBuild = {
      id: "d4",
      name: "Druida 4",
      raceId: "human",
      classId: "druid",
      level: 4,
      alignment: "N",
      abilityMethod: "point-buy",
      baseScores: { str: 10, dex: 12, con: 14, int: 10, wis: 16, cha: 10 },
      levelScores: {},
      skillRanks: {},
      feats: [],
      weaponId: "quarterstaff",
      armorId: "leather",
      shieldId: null,
      spells: [],
      xp: 6000,
    };
    const druid5: CharacterBuild = { ...druid4, id: "d5", level: 5, xp: 10000 };
    const druid5LowWis: CharacterBuild = {
      ...druid5,
      baseScores: { ...druid5.baseScores, wis: 12 },
    };

    expect(featBlockReason(druid4, "natural-spell")).not.toBeNull();
    expect(featBlockReason(druid5LowWis, "natural-spell")).not.toBeNull();
    expect(featBlockReason(druid5, "natural-spell")).toBeNull();

    // Sem Magia Natural: conjuração bloqueada em forma animal
    const noFeatHero = combatantFromBuild(
      makeDruidWarshaperBuild({ id: "hero-no-ns", withNaturalSpell: false }),
      { x: 2, y: 2 },
    );
    noFeatHero.initiativeBonus = 20;
    let stateNoFeat = startCombat({
      seed: 33,
      party: [noFeatHero],
      monsters: [makeDummyEnemy({ position: { x: 8, y: 8 }, initiativeBonus: -20 })],
      map: openMap(),
    });
    stateNoFeat = applyAction(stateNoFeat, {
      type: "transform",
      actorId: "hero-no-ns",
      formId: "fleshraker",
      transformationSource: "wild-shape",
    });
    stateNoFeat = applyAction(stateNoFeat, { type: "end-turn", actorId: "hero-no-ns" });
    stateNoFeat = applyAction(stateNoFeat, { type: "end-turn", actorId: "enemy-1" });
    const legalNoFeat = getLegalActions(stateNoFeat, "hero-no-ns");
    expect(legalNoFeat.some((a) => a.type === "cast")).toBe(false);
    expect(canCastSpellInCurrentForm(stateNoFeat.combatants[0]!).allowed).toBe(false);
    expect(() =>
      applyAction(stateNoFeat, {
        type: "cast",
        actorId: "hero-no-ns",
        spellId: "cure-light-wounds",
        targetId: "hero-no-ns",
      }),
    ).toThrow(/Ação ilegal|Magia Natural/i);

    // Com Magia Natural: conjura normalmente usando NC/slots de Druida 8 (não 13!)
    const withFeatHero = combatantFromBuild(
      makeDruidWarshaperBuild({ id: "hero-with-ns", withNaturalSpell: true }),
      { x: 2, y: 2 },
    );
    withFeatHero.initiativeBonus = 20;
    expect(withFeatHero.casterLevel).toBe(8);
    let stateWithFeat = startCombat({
      seed: 33,
      party: [withFeatHero],
      monsters: [makeDummyEnemy({ position: { x: 8, y: 8 }, initiativeBonus: -20 })],
      map: openMap(),
    });
    stateWithFeat = applyAction(stateWithFeat, {
      type: "transform",
      actorId: "hero-with-ns",
      formId: "fleshraker",
      transformationSource: "wild-shape",
    });
    stateWithFeat = applyAction(stateWithFeat, { type: "end-turn", actorId: "hero-with-ns" });
    stateWithFeat = applyAction(stateWithFeat, { type: "end-turn", actorId: "enemy-1" });
    const legalWithFeat = getLegalActions(stateWithFeat, "hero-with-ns");
    expect(legalWithFeat.some((a) => a.type === "cast" && a.spellId === "cure-light-wounds")).toBe(true);
  });

  test("Anti-spoofing & Polymorph: Clérigo sem magia não pode usar Polymorph nem GM adjudicado; Mago 9 transforma aliado em Cave Troll e Dispel dissipa Polymorph mas NÃO Wild Shape", () => {
    const cleric = makeCombatant({
      id: "hero-cleric",
      name: "Clérigo 13",
      team: "party",
      level: 13,
      hp: 95,
      bab: 9,
      casterLevel: 13,
      spellcasting: "prepared",
      spellAbility: "wis",
      abilities: { str: 10, dex: 10, con: 14, int: 10, wis: 18, cha: 12 },
      armorBonus: 8,
      position: { x: 4, y: 4 },
      attacks: [],
      spells: [{ id: "cure-light-wounds", remaining: 2 }],
    });
    cleric.initiativeBonus = 10;
    const wizard = makeCombatant({
      id: "hero-wizard",
      name: "Mago 9",
      team: "party",
      level: 9,
      hp: 48,
      bab: 4,
      casterLevel: 9,
      spellcasting: "prepared",
      spellAbility: "int",
      abilities: { str: 8, dex: 14, con: 12, int: 18, wis: 12, cha: 10 },
      position: { x: 3, y: 4 },
      attacks: [],
      spells: [{ id: "polymorph", remaining: 1 }],
    });
    wizard.initiativeBonus = 25;
    const dispeller = makeCombatant({
      id: "enemy-mage",
      name: "Inimigo Dissipador",
      team: "monsters",
      kind: "monster",
      level: 15,
      hp: 80,
      bab: 7,
      casterLevel: 15,
      spellcasting: "prepared",
      spellAbility: "int",
      abilities: { str: 10, dex: 12, con: 12, int: 18, wis: 12, cha: 10 },
      position: { x: 6, y: 4 },
      attacks: [],
      spells: [{ id: "dispel-magic", remaining: 2 }],
    });
    dispeller.initiativeBonus = -20;

    let state = startCombat({
      seed: 9,
      party: [cleric, wizard],
      monsters: [dispeller],
      map: openMap(),
    });

    // Mago 9 lança Polymorph em aliado adjacente voluntário (Clérigo 13 -> Troll das Cavernas 9 DV)
    state = applyAction(state, {
      type: "transform",
      actorId: "hero-wizard",
      targetId: "hero-cleric",
      formId: "cave-troll",
      transformationSource: "polymorph",
    });

    const trollCleric = state.combatants.find((c) => c.id === "hero-cleric")!;
    const wizardAfter = state.combatants.find((c) => c.id === "hero-wizard")!;
    expect(wizardAfter.spells.find((s) => s.id === "polymorph")?.remaining).toBe(0);
    expect(trollCleric.size).toBe("large");
    expect(trollCleric.abilities.str).toBe(29);
    expect(trollCleric.abilities.dex).toBe(13);
    expect(trollCleric.abilities.con).toBe(27);
    expect(trollCleric.naturalArmor).toBe(11);
    // Anatomia Gigante mantém equipamento compatível e conjuração; NÃO concede Cura Acelerada 8!
    expect(trollCleric.meldedEquipment).toBe(false);
    expect(trollCleric.armorBonus).toBe(8);
    expect(trollCleric.abilitiesSpec?.some((s) => s.effect.kind === "fast-healing")).toBe(false);
    expect(trollCleric.activeTransformation?.dispellable).toBe(true);
    expect(trollCleric.activeTransformation?.remainingDurationSeconds).toBe(9 * 60);
    expect(trollCleric.activeTransformation?.canVoluntarilyRevert).toBe(false);

    // Próximo turno: Clérigo tenta spoofar polymorph próprio ou gm-adjudicated -> BLOQUEADO!
    state = applyAction(state, { type: "end-turn", actorId: "hero-wizard" });
    expect(() =>
      applyAction(state, {
        type: "transform",
        actorId: "hero-cleric",
        formId: "fleshraker",
        transformationSource: "polymorph",
      }),
    ).toThrow(/Metamorfose exige/i);
    expect(() =>
      applyAction(state, {
        type: "transform",
        actorId: "hero-cleric",
        formId: "fleshraker",
        transformationSource: "gm-adjudicated",
      }),
    ).toThrow(/Mestre/i);

    // Dissipar Magia do inimigo dissipa Polymorph (testando seed com rolagem alta de dispel)
    let dispelled = false;
    for (let seed = 1; seed <= 25; seed += 1) {
      let s = startCombat({
        seed,
        party: [cleric, wizard],
        monsters: [dispeller],
        map: openMap(),
      });
      s = applyAction(s, {
        type: "transform",
        actorId: "hero-wizard",
        targetId: "hero-cleric",
        formId: "cave-troll",
        transformationSource: "polymorph",
      });
      s = applyAction(s, { type: "end-turn", actorId: "hero-wizard" });
      s = applyAction(s, { type: "end-turn", actorId: "hero-cleric" });
      s = applyAction(s, {
        type: "cast",
        actorId: "enemy-mage",
        spellId: "dispel-magic",
        targetId: "hero-cleric",
      });
      if (!s.combatants.find((c) => c.id === "hero-cleric")!.activeTransformation) {
        dispelled = true;
        expect(s.combatants.find((c) => c.id === "hero-cleric")!.size).toBe("medium");
        expect(s.combatants.find((c) => c.id === "hero-cleric")!.abilities.str).toBe(10);
        break;
      }
    }
    expect(dispelled).toBe(true);

    // Em contraste, Forma Selvagem (Sob) NÃO é dissipável por Dissipar Magia
    const druid = combatantFromBuild(makeDruidWarshaperBuild({ id: "hero-druid" }), { x: 4, y: 4 });
    druid.initiativeBonus = 25;
    let wsState = startCombat({
      seed: 1,
      party: [druid],
      monsters: [dispeller],
      map: openMap(),
    });
    wsState = applyAction(wsState, {
      type: "transform",
      actorId: "hero-druid",
      formId: "fleshraker",
      transformationSource: "wild-shape",
    });
    wsState = applyAction(wsState, { type: "end-turn", actorId: "hero-druid" });
    wsState = applyAction(wsState, {
      type: "cast",
      actorId: "enemy-mage",
      spellId: "dispel-magic",
      targetId: "hero-druid",
    });
    expect(wsState.combatants.find((c) => c.id === "hero-druid")!.activeTransformation?.formId).toBe(
      "fleshraker",
    );
  });

  test("Relógio de tempo de jogo (6s/rodada + tempo narrativo), persistência F5/reload sem cura dupla e Fog of War", () => {
    const build = makeDruid8Build({ id: "hero-summit", withBeltAndArmor: true });
    const hero = combatantFromBuild(build, { x: 2, y: 2 });
    hero.initiativeBonus = 25;

    let state = startCombat({
      seed: 55,
      party: [hero],
      monsters: [makeDummyEnemy({ position: { x: 8, y: 8 }, initiativeBonus: -20 })],
      map: openMap(),
    });
    state = applyAction(state, {
      type: "transform",
      actorId: "hero-summit",
      formId: "fleshraker",
      transformationSource: "wild-shape",
    });

    // Avança 1 rodada completa (rodada 1 -> rodada 2) => -6s de tempo de jogo
    state = applyAction(state, { type: "end-turn", actorId: "hero-summit" });
    state = applyAction(state, { type: "end-turn", actorId: "enemy-1" });
    const afterRound1 = state.combatants.find((c) => c.id === "hero-summit")!;
    expect(afterRound1.activeTransformation?.remainingDurationSeconds).toBe(
      8 * 3600 - COMBAT_ROUND_SECONDS,
    );
    expect(formatTransformationDurationPt(afterRound1.activeTransformation!.remainingDurationSeconds)).toBe(
      "7h 59min",
    );

    // Extrai vitais (como ao salvar sessão/pausar/recarregar F5) e reidrata sobre ficha fresca
    afterRound1.hp -= 15;
    const vitals = extractHeroVitals(afterRound1, "2026-12-25T00:00:00Z");
    expect(vitals.wildShapeUsesSpent).toBe(1);
    expect(vitals.activeTransformation?.formId).toBe("fleshraker");

    const reloaded = combatantFromBuild(build, { x: 2, y: 2 });
    applyHeroVitalsToCombatant(reloaded, vitals);
    expect(reloaded.activeTransformation?.formId).toBe("fleshraker");
    expect(reloaded.activeTransformation?.activationId).toBe(
      afterRound1.activeTransformation?.activationId,
    );
    expect(reloaded.wildShapeUsesRemaining).toBe(2); // não gastou uso extra no reload
    expect(reloaded.hp).toBe(afterRound1.hp); // não curou de novo no reload
    expect(reloaded.abilities.str).toBe(17);

    // Avanço de tempo narrativo fora de combate (2h) e expiração após 8h
    const after2h = advanceHeroVitalsGameTime(vitals, 2 * 3600, "2026-12-25T02:00:00Z");
    expect(after2h.activeTransformation?.remainingDurationSeconds).toBe(
      8 * 3600 - COMBAT_ROUND_SECONDS - 2 * 3600,
    );
    const expiredVitals = advanceHeroVitalsGameTime(after2h, 6 * 3600, "2026-12-25T08:00:00Z");
    expect(expiredVitals.activeTransformation).toBeUndefined();
    expect(tickTransformationGameTime(vitals.activeTransformation, 9 * 3600).expired).toBe(true);

    // Expiração em combate quando faltam 6s (1 rodada)
    state.combatants.find((c) => c.id === "hero-summit")!.activeTransformation!.remainingDurationSeconds = 6;
    state = applyAction(state, { type: "end-turn", actorId: "hero-summit" });
    state = applyAction(state, { type: "end-turn", actorId: "enemy-1" });
    const expiredInCombat = state.combatants.find((c) => c.id === "hero-summit")!;
    expect(expiredInCombat.activeTransformation).toBeUndefined();
    expect(expiredInCombat.abilities.str).toBe(18); // voltou ao Cinto +4 FOR

    // Fog of War: unidade oculta transformada nunca vaza na projeção do jogador
    const hiddenEnemy = combatantFromBuild(makeDruidWarshaperBuild({ id: "enemy-druid" }), { x: 7, y: 7 });
    hiddenEnemy.team = "monsters";
    hiddenEnemy.activeTransformation = vitals.activeTransformation;
    const partyHero = combatantFromBuild(build, { x: 2, y: 2 });
    partyHero.initiativeBonus = 25;
    const fogState = startCombat({
      seed: 12,
      party: [partyHero],
      monsters: [hiddenEnemy],
      map: openMap(),
    });
    const settings: GmCampaignSettings = {
      version: 1,
      showEnemyHpToPlayers: false,
      allowPlayerFreeRoll: true,
      defaultAiDifficulty: "adventurer",
    };
    const projected = projectCombatForPlayer(fogState, settings, new Set(["enemy-druid"]), ["hero-summit"]);
    expect(projected.combat.combatants.some((c) => c.id === "enemy-druid")).toBe(false);

    // IA de Druida transforma sem entrar em loop de transform/revert
    const aiChoice1 = chooseMonsterAction(fogState);
    expect(aiChoice1.type).not.toBe("revert-form");
    const afterAiTransform = applyAction(fogState, {
      type: "transform",
      actorId: fogState.initiative[fogState.turnIndex]!.id,
      formId: "fleshraker",
      transformationSource: "wild-shape",
    });
    const aiChoice2 = chooseMonsterAction(afterAiTransform);
    expect(aiChoice2.type).not.toBe("transform");
    expect(aiChoice2.type).not.toBe("revert-form");
  });

  test("Coordenação com Companheiro Animal independente: Summit transformado em Fleshraker e Dino Sauro (6 DV, FOR 18/DES 20/AN +8) coexistem sem mistura de ficha, colisão ou bônus de Metamorfo", () => {
    const summit = combatantFromBuild(makeDruidWarshaperBuild({ id: "hero-summit" }), { x: 3, y: 3 });
    summit.initiativeBonus = 25;

    // Companheiro animal Fleshraker (Druida efetivo 8-3=5 -> +2 DV total 6, +2 AN total +8, +1 FOR/DES -> 18/20)
    const baseFleshraker = MONSTERS.find((m) => m.id === "fleshraker")!;
    const dinoDerived = deriveTransformedAttacks(baseFleshraker);
    const dinoSauro = makeCombatant({
      id: "companion-dino-sauro",
      name: "Dino Sauro",
      team: "party",
      kind: "monster",
      miniId: "fleshraker-dino",
      position: { x: 4, y: 3 }, // adjacente ao Summit — deve bloquear sobreposição ao crescer para Grande!
      size: "medium",
      reachFeet: 5,
      speed: 50,
      level: 6,
      bab: 4, // 6 DV Animal (3/4 BBA = +4)
      hp: 45,
      naturalArmor: 8,
      abilities: { str: 18, dex: 20, con: 15, int: 2, wis: 14, cha: 12 },
      attacks: dinoDerived.attacks,
      naturalSlots: dinoDerived.naturalSlots,
      abilitiesSpec: baseFleshraker.abilitiesSpec,
      companionMeta: {
        companionId: "dino-sauro",
        ownerCombatantId: "hero-summit",
        kind: "animal-companion",
        speciesId: "fleshraker",
      },
      // Mesmo se alguém erroneamente passasse warshaperLevel/druidLevel, o contrato isola o companheiro!
      warshaperLevel: 5,
      druidLevel: 8,
      wildShapeUsesMax: 3,
    });
    dinoSauro.initiativeBonus = 15;

    const enemy = makeDummyEnemy({ position: { x: 8, y: 3 }, initiativeBonus: -20 });
    let state = startCombat({
      seed: 303,
      party: [summit, dinoSauro],
      monsters: [enemy],
      map: openMap(),
    });

    // 1. Companheiro nunca herda Forma Selvagem nem bônus de Metamorfo de Guerra
    const illegalCompanionWildShape = validateTransformationRequest(
      state,
      state.combatants.find((c) => c.id === "companion-dino-sauro")!,
      { sourceKind: "wild-shape", formId: "megaraptor" },
    );
    expect(illegalCompanionWildShape.ok).toBe(false);
    if (!illegalCompanionWildShape.ok) {
      expect(illegalCompanionWildShape.code).toBe("invalid-source");
    }

    // 2. Summit se transforma em Fleshraker -> dois Fleshrakers simultâneos e distinguíveis no time aliado!
    state = applyAction(state, {
      type: "transform",
      actorId: "hero-summit",
      formId: "fleshraker",
      transformationSource: "wild-shape",
    });

    const summitFleshraker = state.combatants.find((c) => c.id === "hero-summit")!;
    const dinoAfterSummitTransform = state.combatants.find((c) => c.id === "companion-dino-sauro")!;

    expect(summitFleshraker.miniId).toBe("fleshraker");
    expect(dinoAfterSummitTransform.miniId).toBe("fleshraker-dino");
    expect(miniSpec("fleshraker")!.height * miniSpec("fleshraker")!.scale).toBeCloseTo(0.88, 3);
    expect(miniSpec("fleshraker-dino")!.height * miniSpec("fleshraker-dino")!.scale).toBeCloseTo(0.83, 3);
    expect(figureLoadoutKey(summitFleshraker)).not.toBe(figureLoadoutKey(dinoAfterSummitTransform));

    // Summit recebe bônus de Metamorfo (+4 FOR/+4 CON, +26 PV, alcance 10 pés); Dino mantém ficha própria intacta!
    expect(summitFleshraker.abilities.str).toBe(21); // 17 + 4
    expect(summitFleshraker.abilities.con).toBe(19); // 15 + 4
    expect(summitFleshraker.reachFeet).toBe(10);
    expect(dinoAfterSummitTransform.abilities.str).toBe(18);
    expect(dinoAfterSummitTransform.abilities.dex).toBe(20);
    expect(dinoAfterSummitTransform.abilities.con).toBe(15);
    expect(dinoAfterSummitTransform.naturalArmor).toBe(8);
    expect(dinoAfterSummitTransform.reachFeet).toBe(5);
    expect(dinoAfterSummitTransform.hp).toBe(45);
    expect(dinoAfterSummitTransform.maxHp).toBe(45);
    expect(dinoAfterSummitTransform.activeTransformation).toBeUndefined();
    expect(isWarshaperTransformed(summitFleshraker, 1)).toBe(true);
    expect(isWarshaperTransformed(dinoAfterSummitTransform, 1)).toBe(false);

    // 3. Summit usa Multiforme para Megaraptor (Grande 2×2): âncora NUNCA sobrepõe o quadrado (4,3) de Dino Sauro!
    state = applyAction(state, { type: "end-turn", actorId: "hero-summit" });
    state = applyAction(state, { type: "end-turn", actorId: "companion-dino-sauro" });
    state = applyAction(state, { type: "end-turn", actorId: "enemy-1" });
    state = applyAction(state, {
      type: "transform",
      actorId: "hero-summit",
      formId: "megaraptor",
      transformationSource: "wild-shape",
    });

    const summitMega = state.combatants.find((c) => c.id === "hero-summit")!;
    const dinoDuringMega = state.combatants.find((c) => c.id === "companion-dino-sauro")!;
    expect(summitMega.size).toBe("large");
    const megaCells = [
      { x: summitMega.position.x, y: summitMega.position.y },
      { x: summitMega.position.x + 1, y: summitMega.position.y },
      { x: summitMega.position.x, y: summitMega.position.y + 1 },
      { x: summitMega.position.x + 1, y: summitMega.position.y + 1 },
    ];
    expect(
      megaCells.some((c) => c.x === dinoDuringMega.position.x && c.y === dinoDuringMega.position.y),
    ).toBe(false);

    // 4. Dano sofrido em Dino Sauro permanece independente quando Summit reverte à forma natural
    dinoDuringMega.hp -= 12;
    state = applyAction(state, { type: "end-turn", actorId: "hero-summit" });
    state = applyAction(state, { type: "end-turn", actorId: "companion-dino-sauro" });
    state = applyAction(state, { type: "end-turn", actorId: "enemy-1" });
    state = applyAction(state, { type: "revert-form", actorId: "hero-summit" });

    const summitReverted = state.combatants.find((c) => c.id === "hero-summit")!;
    const dinoAfterRevert = state.combatants.find((c) => c.id === "companion-dino-sauro")!;
    expect(summitReverted.activeTransformation).toBeUndefined();
    expect(dinoAfterRevert.id).toBe("companion-dino-sauro");
    expect(dinoAfterRevert.hp).toBe(33);
    expect(dinoAfterRevert.maxHp).toBe(45);
    expect(dinoAfterRevert.abilities.str).toBe(18);
    expect(dinoAfterRevert.abilities.dex).toBe(20);
    expect(dinoAfterRevert.naturalArmor).toBe(8);
  });
});

describe("Miniaturas em Forma Selvagem", () => {
  test("o catálogo oferece modelos próprios nos dois perfis", () => {
    const summit = combatantFromBuild(makeDruidWarshaperBuild(), { x: 2, y: 2 });
    const druid20 = { level: 20, druidLevel: 20, casterLevel: 20 };
    for (const [actor, count] of [
      [summit, 53],
      [druid20, 76],
    ] as const) {
      const forms = listEligibleTransformationForms(actor, "wild-shape");
      expect(forms).toHaveLength(count);
      expect(forms.every((f) => f.visualAssetStatus === "unique")).toBe(true);
    }
  });

  test.each(["bear-polar", "eagle"])("%s troca e restaura a miniatura em combate", (formId) => {
    const hero = combatantFromBuild(makeDruidWarshaperBuild(), { x: 2, y: 2 });
    hero.initiativeBonus = 20;
    const base = figureLoadoutKey(hero);
    const actorId = hero.id;
    let state = startCombat({
      seed: 42,
      party: [hero],
      monsters: [makeDummyEnemy({ position: { x: 8, y: 8 }, initiativeBonus: -20 })],
      map: openMap(),
    });
    state = applyAction(state, { type: "transform", actorId, formId, transformationSource: "wild-shape" });
    const animal = state.combatants.find((c) => c.id === actorId)!;
    expect(animal.miniId).toBe(formId);
    expect(miniSpec(animal.miniId!)?.url).toBe(`/minis/tokens/monsters/${formId}.glb`);
    expect(figureLoadoutKey(animal)).not.toBe(base);
    state = applyAction(state, { type: "end-turn", actorId });
    state = applyAction(state, { type: "end-turn", actorId: "enemy-1" });
    state = applyAction(state, { type: "revert-form", actorId });
    expect(figureLoadoutKey(state.combatants.find((c) => c.id === actorId)!)).toBe(base);
  });
});
