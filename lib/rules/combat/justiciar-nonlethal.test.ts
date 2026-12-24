import { describe, expect, test } from "vitest";
import { getPrestigeClass, FEATS, GOODS } from "@/lib/data/srd";
import { combatantFromBuild, summarizeBuild } from "@/lib/game/build-character";
import {
  checkPrestigeRequirements,
  justiciarNonlethalStrikeDice,
  justiciarStreetSavvyBonus,
  justiciarUnlockedFeatures,
  multiclassBab,
  multiclassBaseSaves,
} from "@/lib/game/multiclass";
import { applyAction, getLegalActions, startCombat } from "@/lib/rules/combat/engine";
import { makeCombatant } from "@/lib/rules/combat/factory";
import { canHogTieInGrapple, RESTRAINT_SPECS } from "@/lib/rules/combat/maneuvers";
import {
  applyDamage,
  applyNonlethalDamage,
  hasCondition,
  heal,
  isHelpless,
  isImmuneToNonlethal,
  recoverNonlethalHourly,
  recoverVitalsNonlethalHourly,
} from "@/lib/rules/conditions";
import { chooseMonsterAction } from "@/lib/ai/tactics";
import {
  applyHeroVitalsToCombatant,
  extractHeroVitals,
  initialHeroVitals,
} from "@/lib/game/gm-campaign/engine";
import { projectCombatForPlayer } from "@/lib/game/gm-campaign/projection";
import { createDryRunSession, executeDryRunAction } from "@/lib/game/gm-campaign/dry-run";
import { arenaPayload } from "@/lib/server/arena-payload";
import { onlineInput } from "@/lib/server/campaign/input";
import { segmentByTurn } from "@/lib/game/dice-feed";
import type { ArenaMap, CharacterBuild, CombatState, Combatant } from "@/lib/rules/types";

const OPEN_MAP: ArenaMap = {
  width: 8,
  height: 6,
  walls: [],
};

function makeJusticiarBuild(overrides: Partial<CharacterBuild> = {}): CharacterBuild {
  return {
    id: "justiciar-test",
    name: "Kael Teste",
    raceId: "human",
    classId: "fighter",
    level: 13,
    classes: [
      { classId: "fighter", level: 6 },
      { classId: "justiciar", level: 7 },
    ],
    alignment: "LB",
    baseScores: { str: 16, dex: 14, con: 16, int: 14, wis: 10, cha: 8 },
    levelScores: { str: 1 },
    skillRanks: {
      "gather-information": 5,
      search: 5,
      survival: 5,
      "use-rope": 10,
      "escape-artist": 2,
    },
    feats: [
      "power-attack",
      "weapon-focus",
      "weapon-specialization",
      "track",
      "skill-focus",
    ],
    weaponFocusId: "greatsword",
    skillFocusId: "gather-information",
    weaponId: "greatsword",
    armorId: "full-plate",
    shieldId: null,
    bag: ["rope", "manacles"],
    spells: [],
    xp: 78000,
    ...overrides,
  };
}

function makeBandit(overrides: Partial<Combatant> = {}): Combatant {
  const base = makeCombatant({
    id: "bandit-1",
    name: "Bandido",
    team: "monsters",
    kind: "monster",
    size: "medium",
    abilities: { str: 12, dex: 12, con: 12, int: 10, wis: 10, cha: 8 },
    hp: 30,
    armorBonus: 2,
    bab: 2,
    speed: 30,
    position: { x: 2, y: 2 },
    creatureType: "Humanoid (human)",
    level: 3,
    attacks: [
      {
        id: "shortsword",
        name: "Espada curta",
        kind: "melee",
        damage: "1d6",
        damageType: "piercing",
        critRange: 19,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 5,
        attackBonus: 0,
        damageBonus: 0,
        light: true,
      },
    ],
  });
  return { ...base, saves: { fort: 3, ref: 1, will: 0 }, ...overrides };
}

function activeActorState(
  party: Combatant[],
  monsters: Combatant[],
  actorId: string,
  opts: { seed?: number; endPolicy?: "auto" | "manual-gm" } = {},
): CombatState {
  const state = startCombat({
    seed: opts.seed ?? 42,
    party,
    monsters,
    map: OPEN_MAP,
    rulesVersion: "checks-v3",
    endPolicy: opts.endPolicy,
  });
  const idx = state.initiative.findIndex((entry) => entry.id === actorId);
  if (idx >= 0) state.turnIndex = idx;
  for (const c of state.combatants) {
    c.usedStandard = false;
    c.usedMove = false;
    c.usedFullRound = false;
    c.movedFeet = 0;
    c.movedThisTurn = false;
    c.fiveFootStepUsed = false;
  }
  return state;
}

describe("Fatia 1 — Classe de Prestígio Justiciar (Complete Warrior, pp. 59–61)", () => {
  test("catálogo oficial do Justiciar: d10, BBA completo, Fort/Ref ruins, Von boa, 4+INT, 19 perícias, sem proficiências extras", () => {
    const justiciar = getPrestigeClass("justiciar")!;
    expect(justiciar).not.toBeNull();
    expect(justiciar.name).toBe("Justiciar");
    expect(justiciar.sourceLabelPt).toBe("Complete Warrior");
    expect(justiciar.hitDie).toBe(10);
    expect(justiciar.maxLevels).toBe(10);
    expect(justiciar.bab).toBe("full");
    expect(justiciar.fort).toBe("poor");
    expect(justiciar.ref).toBe("poor");
    expect(justiciar.will).toBe("good");
    expect(justiciar.skillPoints).toBe(4);
    expect(justiciar.weaponProficiency).toBeUndefined();
    expect(justiciar.armorProficiency).toBeUndefined();
    // 18 perícias nomeadas + todas as 10 sub-perícias de Conhecimento = 28 IDs (Complete Warrior, p. 60)
    expect(justiciar.classSkills).toHaveLength(28);
    expect(justiciar.classSkills).toEqual(
      expect.arrayContaining([
        "open-lock",
        "bluff",
        "ride",
        "knowledge-local",
        "knowledge-arcana",
        "heal",
        "disguise",
        "climb",
        "hide",
        "move-silently",
        "intimidate",
        "swim",
        "spot",
        "gather-information",
        "listen",
        "search",
        "jump",
        "sense-motive",
        "survival",
        "use-rope",
      ]),
    );

    const track = FEATS.find((f) => f.id === "track");
    expect(track?.effect).toBe("sheet");
    expect(GOODS.some((g) => g.id === "manacles")).toBe(true);
    expect(GOODS.some((g) => g.id === "manacles-masterwork")).toBe(true);
    expect(GOODS.some((g) => g.id === "rope-silk-50-ft")).toBe(true);
    expect(GOODS.some((g) => g.id === "chain-10-ft")).toBe(true);
  });

  test("progressão de capacidades por nível (1–10) com status executável / ficha / manual", () => {
    expect(justiciarNonlethalStrikeDice(1)).toBe(1);
    expect(justiciarNonlethalStrikeDice(3)).toBe(1);
    expect(justiciarNonlethalStrikeDice(4)).toBe(2);
    expect(justiciarNonlethalStrikeDice(7)).toBe(3);
    expect(justiciarNonlethalStrikeDice(10)).toBe(4);

    expect(justiciarStreetSavvyBonus(2)).toBe(0);
    expect(justiciarStreetSavvyBonus(3)).toBe(2);
    expect(justiciarStreetSavvyBonus(6)).toBe(4);
    expect(justiciarStreetSavvyBonus(9)).toBe(6);

    const lvl7 = justiciarUnlockedFeatures(7);
    expect(lvl7.map((f) => f.id)).toEqual([
      "bring-em-back-alive",
      "nonlethal-strike",
      "improved-grapple",
      "crippling-strike",
      "exotic-weapon-proficiency-manacles",
      "street-savvy",
      "hog-tie",
    ]);
    expect(lvl7.some((f) => f.id === "improved-hog-tie")).toBe(false);
    expect(lvl7.find((f) => f.id === "bring-em-back-alive")?.status).toBe("executable");
    expect(lvl7.find((f) => f.id === "exotic-weapon-proficiency-manacles")?.status).toBe("manual");
    expect(lvl7.find((f) => f.id === "street-savvy")?.status).toBe("sheet-only");

    const lvl10 = justiciarUnlockedFeatures(10);
    expect(lvl10.find((f) => f.id === "improved-hog-tie")?.level).toBe(8);
    expect(lvl10.find((f) => f.id === "intuition")?.status).toBe("manual");
    expect(lvl10.find((f) => f.id === "nonlethal-strike")?.name).toContain("+4d6");
  });

  test("requisitos de entrada validam tendência leal, BBA +6, Foco em Perícia específico (Obter Informação) e limite cruzado no nível de entrada", () => {
    // Guerreiro 7 puro alcança limite cruzado floor((7+3)/2) = 5 -> entrada legal
    const fighter7Legal = makeJusticiarBuild({
      level: 7,
      classes: [{ classId: "fighter", level: 7 }],
    });
    expect(checkPrestigeRequirements(fighter7Legal, "justiciar").eligible).toBe(true);

    // Guerreiro 6 puro tem limite cruzado floor((6+3)/2) = 4 (< 5) -> entrada BLOQUEADA
    const fighter6Pure = makeJusticiarBuild({
      level: 6,
      classes: [{ classId: "fighter", level: 6 }],
    });
    const f6Check = checkPrestigeRequirements(fighter6Pure, "justiciar");
    expect(f6Check.eligible).toBe(false);
    expect(f6Check.missing.some((m) => m.includes("máx. cruzada no nv 6: 4"))).toBe(true);

    // Guerreiro 6 / Justiciar 7 legado também é avaliado no nível de entrada (antes de Justiciar 1)!
    const kaelLegacyStack = makeJusticiarBuild({
      level: 13,
      classes: [
        { classId: "fighter", level: 6 },
        { classId: "justiciar", level: 7 },
      ],
    });
    const kaelEntryCheck = checkPrestigeRequirements(kaelLegacyStack, "justiciar");
    expect(kaelEntryCheck.eligible).toBe(false);
    expect(kaelEntryCheck.missing.some((m) => m.includes("máx. cruzada no nv 6: 4"))).toBe(true);

    // Foco em Perícia em outra perícia (Observar) NÃO satisfaz Foco em Perícia (Obter Informação)
    const wrongSkillFocus = checkPrestigeRequirements(
      { ...fighter7Legal, skillFocusId: "spot" },
      "justiciar",
    );
    expect(wrongSkillFocus.eligible).toBe(false);
    expect(wrongSkillFocus.missing.some((m) => m.includes("Obter Informação"))).toBe(true);

    // Tendência não leal bloqueada
    expect(
      checkPrestigeRequirements({ ...fighter7Legal, alignment: "NB" }, "justiciar").eligible,
    ).toBe(false);

    // Sem talento Rastrear bloqueado
    expect(
      checkPrestigeRequirements(
        { ...fighter7Legal, feats: fighter7Legal.feats.filter((f) => f !== "track") },
        "justiciar",
      ).eligible,
    ).toBe(false);

    // Ranger 6 (Procurar e Sobrevivência de classe) + Ladino 1 (Obter Informação de classe) -> entrada 100% legal!
    const rangerRogueLegal = makeJusticiarBuild({
      classId: "ranger",
      level: 7,
      classes: [
        { classId: "ranger", level: 6 },
        { classId: "rogue", level: 1 },
      ],
    });
    expect(checkPrestigeRequirements(rangerRogueLegal, "justiciar").eligible).toBe(true);
  });

  test("Guerreiro 6 / Justiciar 7 calcula BBA +13, Fort +10, Ref +6, Von +7, Agarrar Aprimorado grátis e uma única espada", () => {
    const build = makeJusticiarBuild();
    expect(multiclassBab(build)).toBe(13); // Fighter 6 (+6) + Justiciar 7 (+7)
    expect(multiclassBaseSaves(build)).toEqual({ fort: 7, ref: 4, will: 7 }); // Ftr (5/2/2) + Just (2/2/5)

    const summary = summarizeBuild(build);
    expect(summary.saves).toEqual({ fort: 10, ref: 6, will: 7 }); // +CON 3, +DEX 2, +WIS 0
    expect(summary.justiciarLevel).toBe(7);
    expect(summary.nonlethalStrikeDice).toBe(3);
    expect(summary.streetSavvyBonus).toBe(4);

    const combatant = combatantFromBuild(build, { x: 1, y: 2 });
    expect(combatant.justiciarLevel).toBe(7);
    expect(combatant.feats).toContain("improved-grapple"); // concedido no 2º nível de Justiciar
    expect(combatant.attacks).toHaveLength(1); // uma única espada — nunca duplicada!
    expect(combatant.restraints?.some((r) => r.kind === "rope")).toBe(true);
    expect(combatant.restraints?.some((r) => r.kind === "manacles")).toBe(true);
  });
});

describe("Fatia 2 — Dano não letal separado de PV, Sob Custódia, Exaurir e Ataque Incapacitante", () => {
  test("reserva separada: NL < PV normal, NL === PV cambaleante (1 ação), NL > PV inconsciente/indefeso vivo", () => {
    const target = makeBandit({ hp: 15, maxHp: 15 });

    applyNonlethalDamage(target, 10);
    expect(target.hp).toBe(15); // nunca reduz PV
    expect(target.nonlethalDamage).toBe(10);
    expect(hasCondition(target, "staggered")).toBe(false);
    expect(hasCondition(target, "unconscious")).toBe(false);

    // NL === PV -> cambaleante
    applyNonlethalDamage(target, 5);
    expect(target.hp).toBe(15);
    expect(target.nonlethalDamage).toBe(15);
    expect(hasCondition(target, "staggered")).toBe(true);
    expect(hasCondition(target, "unconscious")).toBe(false);

    // NL > PV -> inconsciente e indefeso, mas VIVO (hp = 15, não morto nem morrendo)
    applyNonlethalDamage(target, 1);
    expect(target.hp).toBe(15);
    expect(target.nonlethalDamage).toBe(16);
    expect(hasCondition(target, "unconscious")).toBe(true);
    expect(isHelpless(target)).toBe(true);
    expect(hasCondition(target, "dead")).toBe(false);
    expect(hasCondition(target, "dying")).toBe(false);
  });

  test("recalcula condições quando dano letal reduz PV para igual/abaixo do dano não letal já acumulado", () => {
    const target = makeBandit({ hp: 20, maxHp: 20 });
    applyNonlethalDamage(target, 12);
    expect(hasCondition(target, "staggered")).toBe(false);

    applyDamage(target, 8);
    expect(target.hp).toBe(12);
    expect(target.nonlethalDamage).toBe(12);
    expect(hasCondition(target, "staggered")).toBe(true);

    applyDamage(target, 1);
    expect(target.hp).toBe(11);
    expect(hasCondition(target, "unconscious")).toBe(true);
    expect(hasCondition(target, "dead")).toBe(false);
  });

  test("cambaleante (staggered) limita a 1 ação padrão OU 1 movimento por turno (bloqueia ataque total, investida e retirada)", () => {
    const hero = makeCombatant({
      id: "h-1",
      name: "Guerreiro",
      team: "party",
      kind: "pc",
      abilities: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10 },
      bab: 6,
      hp: 10,
      nonlethalDamage: 10,
      position: { x: 1, y: 2 },
      attacks: [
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
      ],
    });
    const foe = makeBandit({ position: { x: 2, y: 2 } });
    const state = activeActorState([hero], [foe], "h-1");
    const actor = state.combatants.find((c) => c.id === "h-1")!;
    expect(hasCondition(actor, "staggered")).toBe(true);

    const legal = getLegalActions(state, "h-1");
    expect(legal.some((a) => a.type === "full-attack")).toBe(false);
    expect(legal.some((a) => a.type === "charge")).toBe(false);
    expect(legal.some((a) => a.type === "withdraw")).toBe(false);
    expect(legal.some((a) => a.type === "attack")).toBe(true);
    expect(legal.some((a) => a.type === "move")).toBe(true);

    // Após gastar 1 ataque (ação padrão), não pode mais se mover no turno
    const afterAttack = applyAction(state, legal.find((a) => a.type === "attack")!);
    const afterLegal = getLegalActions(afterAttack, "h-1");
    expect(afterLegal.some((a) => a.type === "move")).toBe(false);

    // Após gastar 1 movimento, não pode mais atacar no turno
    const moveAction = legal.find((a) => a.type === "move")!;
    const afterMove = applyAction(state, moveAction);
    const legalAfterMove = getLegalActions(afterMove, "h-1");
    expect(legalAfterMove.some((a) => a.type === "attack")).toBe(false);
    expect(legalAfterMove.some((a) => a.type === "move")).toBe(false);
  });

  test("recuperação natural (1/nível/hora) e cura mágica remove valor igual de dano não letal mesmo com PV cheios", () => {
    const hero = makeBandit({ id: "h-rec", team: "party", kind: "pc", level: 5, hp: 20, maxHp: 20 });
    applyNonlethalDamage(hero, 23);
    expect(hasCondition(hero, "unconscious")).toBe(true);

    // 1 hora recupera 5 pontos -> 18 não letal (< 20 PV) -> acorda!
    const recovered = recoverNonlethalHourly(hero, 1);
    expect(recovered).toBe(5);
    expect(hero.nonlethalDamage).toBe(18);
    expect(hasCondition(hero, "unconscious")).toBe(false);
    expect(hasCondition(hero, "staggered")).toBe(false);

    // Cura mágica de 8 PV com PV cheios ainda remove 8 de dano não letal!
    heal(hero, 8);
    expect(hero.hp).toBe(20);
    expect(hero.nonlethalDamage).toBe(10);

    // Vitals fora de combate também recupera por hora
    const vitals = recoverVitalsNonlethalHourly(
      { currentHp: 20, maxHpSnapshot: 20, nonlethalDamage: 12, conditions: ["staggered"], updatedAt: "2026-01-01T00:00:00Z" },
      5,
      2,
      "2026-01-01T02:00:00Z",
    );
    expect(vitals.nonlethalDamage).toBe(2);
    expect(vitals.conditions).not.toContain("staggered");
  });

  test("mesma arma alterna entre Letal e Não letal: −4 para Guerreiro comum, 0 para Justiciar (Sob Custódia)", () => {
    const commonFighter = makeCombatant({
      id: "ftr-1",
      name: "Soldado",
      team: "party",
      kind: "pc",
      hp: 40,
      bab: 6,
      abilities: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10 },
      position: { x: 1, y: 2 },
      attacks: [
        {
          id: "greatsword",
          name: "Espada larga",
          kind: "melee",
          damage: "2d6",
          damageType: "slashing",
          critRange: 19,
          critMultiplier: 2,
          rangeIncrement: 0,
          reachFeet: 5,
          attackBonus: 0,
          damageBonus: 0,
          twoHanded: true,
        },
      ],
    });
    const banditA = makeBandit({ id: "b-a", position: { x: 2, y: 2 }, armorBonus: 0, abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 } });
    const sFtr = activeActorState([commonFighter], [banditA], "ftr-1", { seed: 7 });
    const ftrLegal = getLegalActions(sFtr, "ftr-1");
    const ftrLethal = ftrLegal.find((a) => a.type === "attack" && (a.damageMode ?? "lethal") === "lethal");
    const ftrNonlethal = ftrLegal.find((a) => a.type === "attack" && a.damageMode === "nonlethal");
    expect(ftrLethal).toBeDefined();
    expect(ftrNonlethal).toBeDefined();
    expect(ftrLethal!.attackId).toBe(ftrNonlethal!.attackId); // mesma arma!

    const afterFtrNl = applyAction(sFtr, ftrNonlethal!);
    const ftrRollEvt = afterFtrNl.log.find((e) => e.type === "hit" || e.type === "miss")!;
    expect(ftrRollEvt.modifiers?.some((m) => m.label === "não letal" && m.value === -4)).toBe(true);

    // Justiciar nv 1+ com Sob Custódia: ZERO penalidade de -4!
    const justiciar = combatantFromBuild(makeJusticiarBuild(), { x: 1, y: 2 });
    const banditB = makeBandit({ id: "b-b", position: { x: 2, y: 2 }, hp: 80, maxHp: 80 });
    const sJust = activeActorState([justiciar], [banditB], justiciar.id, { seed: 7 });
    const justNl = getLegalActions(sJust, justiciar.id).find(
      (a) => a.type === "attack" && a.damageMode === "nonlethal",
    )!;
    const afterJustNl = applyAction(sJust, justNl);
    const justRollEvt = afterJustNl.log.find((e) => e.type === "hit" || e.type === "miss")!;
    expect(justRollEvt.modifiers?.some((m) => m.label === "não letal")).toBe(false);
    expect(justRollEvt.message).toContain("[Sob Custódia · não letal]");
  });

  test("espada Flamejante em modo não letal: físico vira contusão separada, fogo (+1d6) permanece dano elemental letal respeitando imunidade", () => {
    const build = makeJusticiarBuild({
      inventoryInstances: [
        {
          instanceId: "inst-flaming-gs",
          itemId: "greatsword",
          quantity: 1,
          identified: true,
          origin: "shop",
          rulesVersion: "3.5e",
          composition: {
            baseId: "greatsword",
            masterwork: true,
            enhancement: 1,
            specialAbilityIds: ["ability-weap-flaming"],
          },
        },
      ],
    });
    const justiciar = combatantFromBuild(build, { x: 1, y: 2 });
    expect(justiciar.attacks).toHaveLength(1);
    expect(justiciar.attacks[0]!.extraDamage?.type).toBe("fire");
    expect(justiciar.attacks[0]!.elementalCommandWord).toBe(true);

    // Contra alvo normal (sem imunidade a fogo)
    const normalBandit = makeBandit({ id: "b-fire", position: { x: 2, y: 2 }, hp: 80, maxHp: 80, armorBonus: 0 });
    const state1 = activeActorState([justiciar], [normalBandit], justiciar.id, { seed: 101 });
    // Garante acerto
    const actor1 = state1.combatants.find((c) => c.id === justiciar.id)!;
    actor1.bab = 25;
    const after1 = applyAction(state1, {
      type: "attack",
      actorId: justiciar.id,
      targetId: "b-fire",
      attackId: justiciar.attacks[0]!.id,
      damageMode: "nonlethal",
    });
    const victim1 = after1.combatants.find((c) => c.id === "b-fire")!;
    expect(victim1.nonlethalDamage ?? 0).toBeGreaterThan(0); // físico -> não letal
    expect(victim1.hp).toBeLessThan(80); // fogo -> letal (entre 1 e 6 PV)
    expect(80 - victim1.hp).toBeGreaterThanOrEqual(1);
    expect(80 - victim1.hp).toBeLessThanOrEqual(6);

    // Contra alvo imune a fogo: fogo causa 0 PV letal, físico ainda causa contusão!
    const fireImmune = makeBandit({
      id: "b-imm",
      position: { x: 2, y: 2 },
      hp: 80,
      maxHp: 80,
      armorBonus: 0,
      damageImmunities: ["fire"],
    });
    const state2 = activeActorState([justiciar], [fireImmune], justiciar.id, { seed: 101 });
    state2.combatants.find((c) => c.id === justiciar.id)!.bab = 25;
    const after2 = applyAction(state2, {
      type: "attack",
      actorId: justiciar.id,
      targetId: "b-imm",
      attackId: justiciar.attacks[0]!.id,
      damageMode: "nonlethal",
    });
    const victim2 = after2.combatants.find((c) => c.id === "b-imm")!;
    expect(victim2.nonlethalDamage ?? 0).toBeGreaterThan(0);
    expect(victim2.hp).toBe(80); // 0 dano de fogo pela imunidade!
  });

  test("Exaurir (+3d6 no nv 7) e Ataque Incapacitante (1 dano real FOR): disparam só com Sob Custódia + exposição, sem fadiga e sem multiplicar em crítico", () => {
    const justiciar = combatantFromBuild(makeJusticiarBuild(), { x: 1, y: 2 });
    const allyFlanker = makeCombatant({
      id: "ally-flank",
      name: "Aliado",
      team: "party",
      kind: "pc",
      abilities: { str: 12, dex: 14, con: 12, int: 10, wis: 10, cha: 10 },
      hp: 30,
      bab: 3,
      position: { x: 3, y: 2 }, // flanqueia o alvo em (2,2) com o Justiciar em (1,2)
      attacks: [
        {
          id: "dagger",
          name: "Adaga",
          kind: "melee",
          damage: "1d4",
          damageType: "piercing",
          critRange: 19,
          critMultiplier: 2,
          rangeIncrement: 0,
          reachFeet: 5,
          attackBonus: 0,
          damageBonus: 0,
          light: true,
        },
      ],
    });
    const bandit = makeBandit({ id: "b-exp", position: { x: 2, y: 2 }, hp: 90, maxHp: 90, armorBonus: 0 });
    const baseState = activeActorState([justiciar, allyFlanker], [bandit], justiciar.id, { seed: 15 });
    baseState.combatants.find((c) => c.id === justiciar.id)!.bab = 25;
    baseState.combatants.find((c) => c.id === "b-exp")!.flatFooted = false;

    // 1. Modo não letal (Sob Custódia) + flanqueamento -> Exaurir +3d6 + Ataque Incapacitante (-1 FOR real)
    const afterNl = applyAction(baseState, {
      type: "attack",
      actorId: justiciar.id,
      targetId: "b-exp",
      attackId: justiciar.attacks[0]!.id,
      damageMode: "nonlethal",
    });
    const exaurirEvt = afterNl.log.find((e) => e.type === "nonlethal-strike");
    expect(exaurirEvt).toBeDefined();
    expect(exaurirEvt!.dice).toHaveLength(3); // +3d6 no nível 7!
    const victimNl = afterNl.combatants.find((c) => c.id === "b-exp")!;
    expect(victimNl.hp).toBe(90); // PV intactos
    expect(victimNl.nonlethalDamage ?? 0).toBeGreaterThan(exaurirEvt!.total ?? 0);
    expect(victimNl.abilityDamage?.str).toBe(1); // Ataque Incapacitante: 1 dano real de FOR
    expect(hasCondition(victimNl, "fatigued")).toBe(false); // Exaurir NUNCA impõe fadiga!

    // 2. Modo letal com a MESMA arma + flanqueamento -> NÃO dispara Exaurir nem Ataque Incapacitante
    const afterLethal = applyAction(baseState, {
      type: "attack",
      actorId: justiciar.id,
      targetId: "b-exp",
      attackId: justiciar.attacks[0]!.id,
      damageMode: "lethal",
    });
    expect(afterLethal.log.some((e) => e.type === "nonlethal-strike")).toBe(false);
    expect(afterLethal.combatants.find((c) => c.id === "b-exp")!.abilityDamage?.str ?? 0).toBe(0);

    // 3. Camuflagem bloqueia Exaurir mesmo quando o ataque acerta
    let concealmentHit = false;
    for (let seed = 1; seed <= 40; seed++) {
      const s = activeActorState([justiciar, allyFlanker], [bandit], justiciar.id, { seed });
      s.combatants.find((c) => c.id === justiciar.id)!.bab = 25;
      const res = applyAction(
        s,
        {
          type: "attack",
          actorId: justiciar.id,
          targetId: "b-exp",
          attackId: justiciar.attacks[0]!.id,
          damageMode: "nonlethal",
        },
        { getConcealmentPercent: () => 20 },
      );
      if (res.log.some((e) => e.type === "exaurir-denied" && e.message.includes("camuflagem"))) {
        concealmentHit = true;
        expect(res.log.some((e) => e.type === "nonlethal-strike")).toBe(false);
        break;
      }
    }
    expect(concealmentHit).toBe(true);

    // 4. Morto-vivo e constructo são imunes a dano não letal e a Exaurir
    const skeleton = makeBandit({
      id: "skel-1",
      name: "Esqueleto",
      position: { x: 2, y: 2 },
      undead: true,
      creatureType: "Undead",
      hp: 30,
      maxHp: 30,
    });
    expect(isImmuneToNonlethal(skeleton)).toBe(true);
    const sUndead = activeActorState([justiciar, allyFlanker], [skeleton], justiciar.id, { seed: 22 });
    sUndead.combatants.find((c) => c.id === justiciar.id)!.bab = 25;
    const afterUndead = applyAction(sUndead, {
      type: "attack",
      actorId: justiciar.id,
      targetId: "skel-1",
      attackId: justiciar.attacks[0]!.id,
      damageMode: "nonlethal",
    });
    const skelAfter = afterUndead.combatants.find((c) => c.id === "skel-1")!;
    expect(skelAfter.nonlethalDamage ?? 0).toBe(0);
    expect(skelAfter.hp).toBe(30);
    expect(skelAfter.abilityDamage?.str ?? 0).toBe(0);
    expect(afterUndead.log.some((e) => e.type === "nonlethal-strike")).toBe(false);
    expect(afterUndead.log.some((e) => e.type === "exaurir-denied")).toBe(true);

    // 5. Crítico: Exaurir NUNCA multiplica os 3d6 extras (permanecem exatamente 3 dados d6)
    let foundCrit = false;
    for (let seed = 1; seed <= 80; seed++) {
      const s = activeActorState([justiciar, allyFlanker], [bandit], justiciar.id, { seed });
      s.combatants.find((c) => c.id === justiciar.id)!.bab = 25;
      const res = applyAction(s, {
        type: "attack",
        actorId: justiciar.id,
        targetId: "b-exp",
        attackId: justiciar.attacks[0]!.id,
        damageMode: "nonlethal",
      });
      if (res.log.some((e) => e.type === "crit")) {
        foundCrit = true;
        const ex = res.log.find((e) => e.type === "nonlethal-strike")!;
        const dmgEvt = res.log.find((e) => e.type === "damage" && e.nonlethal)!;
        expect(ex.dice).toHaveLength(3); // 3d6 sem multiplicar!
        expect(dmgEvt.dice).toHaveLength(4); // espada 2d6 ×2 = 4d6!
        break;
      }
    }
    expect(foundCrit).toBe(true);
  });
});

describe("Fatia 3 — Captura: Imobilizar, Algemar (nv 5 vs nv 8), Escape e Prisioneiro Vivo ≠ Morto", () => {
  test("Justiciar nv 7 exige imobilizar antes de Algemar; nv 8 (Algemar Aprimorado) dispensa imobilizar e Saque Rápido dispensa movimento", () => {
    const just7 = combatantFromBuild(makeJusticiarBuild(), { x: 2, y: 2 });
    const bandit = makeBandit({ id: "b-cap", position: { x: 2, y: 2 }, hp: 40, maxHp: 40 });
    const state = activeActorState([just7], [bandit], just7.id, { seed: 30, endPolicy: "manual-gm" });
    state.holds = [
      {
        id: "hold-1",
        grapplerId: just7.id,
        targetId: "b-cap",
        mode: "normal",
        sourceAbilityId: "basic-grapple",
        initiatingAttackId: "unarmed",
        anchor: { x: 2, y: 2 },
        escapeSquare: { x: 1, y: 2 },
        roundStarted: 1,
      },
    ];
    state.combatants.find((c) => c.id === just7.id)!.conditions.push("grappled");
    state.combatants.find((c) => c.id === "b-cap")!.conditions.push("grappled");

    // Nível 7 SEM imobilizar: pode Imobilizar, NÃO pode Algemar (não antecipa nv 8!)
    const legalBeforePin = getLegalActions(state, just7.id);
    expect(legalBeforePin.some((a) => a.type === "grapple-pin")).toBe(true);
    expect(legalBeforePin.some((a) => a.type === "grapple-hog-tie")).toBe(false);

    // Imobiliza com sucesso -> condição oficial "pinned"
    const jActor = state.combatants.find((c) => c.id === just7.id)!;
    jActor.bab = 25; // garante vencer teste oposto
    const afterPin = applyAction(state, legalBeforePin.find((a) => a.type === "grapple-pin")!);
    const pinnedBandit = afterPin.combatants.find((c) => c.id === "b-cap")!;
    expect(hasCondition(pinnedBandit, "pinned")).toBe(true);
    expect(afterPin.holds?.[0]?.pinned).toBe(true);

    // Vítima imobilizada só pode tentar escapar da imobilização ou encerrar turno
    const victimTurn = structuredClone(afterPin);
    victimTurn.turnIndex = victimTurn.initiative.findIndex((i) => i.id === "b-cap");
    const victimLegal = getLegalActions(victimTurn, "b-cap");
    expect(victimLegal.every((a) => a.type === "end-turn" || a.type === "grapple-escape")).toBe(true);

    // Novo turno do Justiciar nv 7 com o alvo imobilizado -> Algemar torna-se legal!
    const nextTurn = structuredClone(afterPin);
    const jNext = nextTurn.combatants.find((c) => c.id === just7.id)!;
    jNext.usedStandard = false;
    jNext.usedMove = false;
    jNext.movedFeet = 0;
    jNext.movedThisTurn = false;
    const legalAfterPin = getLegalActions(nextTurn, just7.id);
    const hogTieManacles = legalAfterPin.find(
      (a) => a.type === "grapple-hog-tie" && a.restraintKind === "manacles",
    );
    expect(hogTieManacles).toBeDefined();

    // Executa Algemar com Algemas (CD Força 26, Arte da Fuga >= 30) -> alvo fica indefeso e vivo!
    const afterHogTie = applyAction(nextTurn, hogTieManacles!);
    const bound = afterHogTie.combatants.find((c) => c.id === "b-cap")!;
    expect(bound.restraint?.kind).toBe("manacles");
    expect(bound.restraint?.strengthDc).toBe(RESTRAINT_SPECS.manacles.strengthDc);
    expect(bound.restraint?.useRopeDc).toBeGreaterThanOrEqual(30);
    expect(hasCondition(bound, "helpless")).toBe(true);
    expect(hasCondition(bound, "dead")).toBe(false);
    expect(bound.hp).toBe(40);
    // Em manual-gm, combate NÃO encerra automaticamente e emite end-advisory citando prisioneiro vivo
    expect(afterHogTie.status).toBe("active");
    expect(afterHogTie.log.some((e) => e.type === "end-advisory" && e.message.includes("vivo"))).toBe(true);

    // Vítima algemada consegue escapar se vencer o teste de Força / Arte da Fuga
    const escapeTurn = structuredClone(afterHogTie);
    escapeTurn.turnIndex = escapeTurn.initiative.findIndex((i) => i.id === "b-cap");
    const bEsc = escapeTurn.combatants.find((c) => c.id === "b-cap")!;
    bEsc.usedStandard = false;
    bEsc.abilities.str = 50; // garante vencer CD 26
    const escLegal = getLegalActions(escapeTurn, "b-cap");
    expect(escLegal.every((a) => a.type === "end-turn" || (a.type === "grapple-escape" && a.holdId === "restraint"))).toBe(true);
    const afterEscape = applyAction(
      escapeTurn,
      escLegal.find((a) => a.type === "grapple-escape" && a.escapeMethod === "strength")!,
    );
    const freed = afterEscape.combatants.find((c) => c.id === "b-cap")!;
    expect(freed.restraint).toBeUndefined();
    expect(hasCondition(freed, "helpless")).toBe(false);

    // Justiciar nv 8 (Algemar Aprimorado) + Saque Rápido: pode Algemar SEM imobilizar e SEM ação de movimento!
    const just8 = combatantFromBuild(
      makeJusticiarBuild({
        level: 14,
        classes: [
          { classId: "fighter", level: 6 },
          { classId: "justiciar", level: 8 },
        ],
        feats: ["power-attack", "weapon-focus", "weapon-specialization", "track", "skill-focus", "quick-draw"],
      }),
      { x: 2, y: 2 },
    );
    const holdUnpinned = {
      id: "hold-unpinned",
      grapplerId: just8.id,
      targetId: "b-cap",
      mode: "normal" as const,
      sourceAbilityId: "basic-grapple",
      initiatingAttackId: "unarmed",
      anchor: { x: 2, y: 2 },
      escapeSquare: { x: 1, y: 2 },
      roundStarted: 1,
    };
    const check8 = canHogTieInGrapple(just8, bandit, holdUnpinned, { canSpendMoveToDraw: false });
    expect(check8.allowed).toBe(true);
    expect(check8.improved).toBe(true);
  });

  test("Algemar respeita restrições oficiais de tipo, porte (máx +1 tamanho) e posse de amarra", () => {
    const just8 = combatantFromBuild(
      makeJusticiarBuild({
        level: 14,
        classes: [
          { classId: "fighter", level: 6 },
          { classId: "justiciar", level: 8 },
        ],
      }),
      { x: 2, y: 2 },
    );
    const holdBase = {
      id: "h-1",
      grapplerId: just8.id,
      targetId: "t-1",
      mode: "normal" as const,
      sourceAbilityId: "basic-grapple",
      initiatingAttackId: "unarmed",
      anchor: { x: 2, y: 2 },
      escapeSquare: { x: 1, y: 2 },
      roundStarted: 1,
      pinned: true,
    };

    // Inelegíveis: Lobo (Animal), Limo (Ooze), Morto-vivo, Enorme (+2 categorias acima de Médio)
    expect(
      canHogTieInGrapple(just8, makeBandit({ id: "t-1", creatureType: "Animal" }), holdBase, { canSpendMoveToDraw: true }).allowed,
    ).toBe(false);
    expect(
      canHogTieInGrapple(just8, makeBandit({ id: "t-1", creatureType: "Ooze" }), holdBase, { canSpendMoveToDraw: true }).allowed,
    ).toBe(false);
    expect(
      canHogTieInGrapple(just8, makeBandit({ id: "t-1", size: "huge", creatureType: "Giant" }), holdBase, { canSpendMoveToDraw: true }).allowed,
    ).toBe(false);

    // Elegível: Gigante Grande (+1 categoria)
    expect(
      canHogTieInGrapple(just8, makeBandit({ id: "t-1", size: "large", creatureType: "Giant" }), holdBase, { canSpendMoveToDraw: true }).allowed,
    ).toBe(true);

    // Sem corda/corrente/algemas -> bloqueado
    const noRestraints = { ...just8, restraints: [] };
    expect(
      canHogTieInGrapple(noRestraints, makeBandit({ id: "t-1" }), holdBase, { canSpendMoveToDraw: true }).allowed,
    ).toBe(false);
  });

  test("IA normal não escolhe ataque não letal com −4; IA presa em algemas tenta escapar", () => {
    const hero = combatantFromBuild(makeJusticiarBuild(), { x: 1, y: 2 });
    const bandit = makeBandit({ id: "b-ai", position: { x: 2, y: 2 } });
    const state = activeActorState([hero], [bandit], "b-ai", { seed: 5 });
    const chosen = chooseMonsterAction(state);
    expect(chosen.damageMode).not.toBe("nonlethal");

    // Quando algemado, IA escolhe escapar das amarras
    const boundState = structuredClone(state);
    const b = boundState.combatants.find((c) => c.id === "b-ai")!;
    b.restraint = {
      kind: "rope",
      itemId: "rope",
      label: "Corda de cânhamo",
      binderId: hero.id,
      useRopeDc: 25,
      strengthDc: 23,
      roundApplied: 1,
    };
    b.conditions.push("helpless");
    const escAction = chooseMonsterAction(boundState);
    expect(escAction.type).toBe("grapple-escape");
    expect(escAction.holdId).toBe("restraint");
  });
});

describe("Multiplayer, Persistência, Projeção/Redação e FX", () => {
  test("HeroVitals preserva nonlethalDamage e staggered; projeções GM Mesa e PvP ocultam contusão numérica inimiga", () => {
    const build = makeJusticiarBuild();
    const vitals0 = initialHeroVitals(build, "2026-12-24T12:00:00Z");
    expect(vitals0.nonlethalDamage).toBe(0);

    const hero = combatantFromBuild(build, { x: 1, y: 2 });
    hero.hp = 20;
    applyNonlethalDamage(hero, 20);
    expect(hasCondition(hero, "staggered")).toBe(true);

    const extracted = extractHeroVitals(hero, "2026-12-24T12:05:00Z", vitals0);
    expect(extracted.nonlethalDamage).toBe(20);
    expect(extracted.conditions).toContain("staggered");

    const reloaded = combatantFromBuild(build, { x: 1, y: 2 });
    applyHeroVitalsToCombatant(reloaded, extracted);
    expect(reloaded.hp).toBe(20);
    expect(reloaded.nonlethalDamage).toBe(20);
    expect(hasCondition(reloaded, "staggered")).toBe(true);

    // Projeção de jogador (showEnemyHpToPlayers: false) nunca vaza contusão numérica de inimigo
    const enemy = makeBandit({ id: "e-sec", position: { x: 2, y: 2 }, hp: 20, maxHp: 20 });
    applyNonlethalDamage(enemy, 25); // inconsciente vivo
    const state = activeActorState([reloaded], [enemy], reloaded.id, { endPolicy: "manual-gm" });
    state.log.push({
      type: "damage",
      actorId: reloaded.id,
      targetId: "e-sec",
      nonlethal: true,
      nonlethalTotal: 25,
      message: "Bandido sofre 25 de dano não letal (Contusão 25 · PV 20).",
    });

    const projected = projectCombatForPlayer(
      state,
      { version: 1, showEnemyHpToPlayers: false, allowPlayerFreeRoll: true, defaultAiDifficulty: "adventurer" },
      new Set(),
      [reloaded.id],
    );
    const projEnemy = projected.combat.combatants.find((c) => c.id === "e-sec")!;
    expect(projEnemy.nonlethalDamage ?? 0).toBe(0);
    expect(projected.enemyVitality["e-sec"]?.label).toBe("Inconsciente (vivo)");
    expect(projected.combat.log.at(-1)?.message).not.toContain("Contusão 25");
    expect(projected.combat.log.at(-1)?.nonlethalTotal).toBeUndefined();

    // PvP arenaPayload também mascara contusão do adversário
    const pvpState = structuredClone(state);
    pvpState.combatants[0]!.ownerId = "user-a";
    pvpState.combatants[1]!.ownerId = "user-b";
    const pvpPayload = arenaPayload(
      {
        id: "arena-1",
        title: "Duelo",
        mode: "pvp",
        seed: 42,
        stage: 1,
        builds: [build],
        combat: pvpState,
        log: [],
        settledStage: 0,
        version: 1,
        reward: null,
        damageHistory: {},
        trades: [],
        updatedAt: new Date(),
      },
      "user-a",
    );
    expect(pvpPayload.combat.combatants.find((c) => c.id === "e-sec")?.nonlethalDamage).toBe(0);
    expect(pvpPayload.combat.log.at(-1)?.message).not.toContain("Contusão 25");
  });

  test("schema multiplayer Co-op aceita damageMode, grapple-pin e grapple-hog-tie; Dry-Run executa não letal; DiceFeed marca FX nonlethal", () => {
    const parsed = onlineInput.parse({
      key: "11111111-1111-4111-8111-111111111111",
      expectedRevision: 1,
      sessionId: null,
      command: {
        type: "act",
        action: {
          type: "attack",
          actorId: "hero-1",
          targetId: "bandit-1",
          attackId: "greatsword",
          damageMode: "nonlethal",
        },
      },
    });
    expect(parsed).toBeDefined();

    const parsedHogTie = onlineInput.parse({
      key: "22222222-2222-4222-8222-222222222222",
      expectedRevision: 2,
      sessionId: null,
      command: {
        type: "act",
        action: {
          type: "grapple-hog-tie",
          actorId: "hero-1",
          targetId: "bandit-1",
          holdId: "hold-1",
          restraintKind: "manacles",
          useRope: true,
        },
      },
    });
    expect(parsedHogTie).toBeDefined();

    // Dry-Run respeita damageMode: "nonlethal" sem cair para letal!
    const build = makeJusticiarBuild();
    const just = combatantFromBuild(build, { x: 1, y: 2 });
    just.bab = 25;
    const foe = makeBandit({ id: "b-dry", position: { x: 2, y: 2 }, hp: 80, maxHp: 80, armorBonus: 0 });
    const dryCombat = activeActorState([just], [foe], just.id, { seed: 9, endPolicy: "manual-gm" });
    const drySession = createDryRunSession({
      run: {
        schemaVersion: 1,
        encounterId: "enc-1",
        revisionId: "rev-1",
        revisionNumber: 1,
        mapPresetId: "blank-grid",
        title: "Ensaio Justiciar",
        combat: dryCombat,
        unitControl: { [just.id]: "manual", "b-dry": "auto" },
        hiddenUnits: [],
        creatureSnapshots: {},
      },
      simulatedParty: false,
      partyBuilds: [build],
    });
    drySession.mode = "play";
    const stepRes = executeDryRunAction(drySession, {
      type: "attack",
      actorId: just.id,
      targetId: "b-dry",
      attackId: just.attacks[0]!.id,
      damageMode: "nonlethal",
    });
    const dryFoe = stepRes.state.run.combat.combatants.find((c) => c.id === "b-dry")!;
    expect(dryFoe.hp).toBe(80); // não descontou PV!
    expect(dryFoe.nonlethalDamage ?? 0).toBeGreaterThan(0);

    // DiceFeed + AttackFx preservam flag nonlethal para a barra de PV não cair durante animação
    const segments = segmentByTurn(stepRes.state.run.combat.log, stepRes.state.run.combat.combatants);
    const dmgBatches = segments.flatMap((seg) => seg.batches).filter((b) => b.fx?.damage !== undefined);
    expect(dmgBatches.length).toBeGreaterThan(0);
    expect(dmgBatches.every((b) => b.fx?.nonlethal === true)).toBe(true);
  });
});
