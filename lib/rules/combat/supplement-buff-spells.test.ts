import {getCombatantEquipmentProfile,setCombatantEquipmentProfile} from "../wild-shape-equipment";
import { describe, expect, test } from "vitest";
import { applyAction, getLegalActions, publicAc, publicTouchAc, startCombat } from "./engine";
import { makeCombatant } from "./factory";
import {
  activeEffectAttackBonus,
  activeEffectCritRange,
  activeEffectMeleeAttackerPenalty,
  activeEffectMeleeDamageBonus,
  hasHasteExtraAttack,
} from "./monster-specials";
import { combatantAcBreakdown, combatantAcFast, magicCircleEvilBonusForCombatant } from "../stat-breakdowns";
import { effectiveSaveBreakdown } from "../checks";
import { hasCondition } from "../conditions";
import { collectSpellLightSources } from "../vision";
import { validateSpellSubstitution } from "./artifact-substitution";
import { combatantFromBuild, summarizeBuild, validateBuild } from "@/lib/game/build-character";
import { SPELL_DOMAIN_GM_APPROVAL_ID } from "@/lib/data/compendium/glossary";
import { applyClassLevelCommand } from "@/lib/server/classes";
import { compileAndValidateCharacterBlueprint } from "@/lib/server/gm-copilot/character-build";
import { applyGrimoireCommand } from "@/lib/server/grimoire";
import { resolveCompendiumSubstitutionSpell } from "@/lib/server/gm-campaign/artifact-spell-resolver";
import type { Alignment, ArenaMap, CharacterBuild, CombatState, Combatant } from "../types";

const OPEN_MAP: ArenaMap = {
  width: 18,
  height: 12,
  walls: [],
};

type HelperOverrides = Partial<Parameters<typeof makeCombatant>[0]> & {
  alignment?: Alignment;
  deityId?: string;
};

function makeCleric(overrides: HelperOverrides = {}): Combatant {
  const { alignment, deityId, ...factoryOverrides } = overrides;
  const c = makeCombatant({
    id: factoryOverrides.id ?? "ramza",
    name: factoryOverrides.name ?? "Ramza",
    team: factoryOverrides.team ?? "party",
    kind: factoryOverrides.kind ?? "pc",
    position: factoryOverrides.position ?? { x: 4, y: 5 },
    abilities: factoryOverrides.abilities ?? { str: 14, dex: 24, con: 14, int: 12, wis: 20, cha: 16 },
    hp: factoryOverrides.hp ?? 90,
    bab: factoryOverrides.bab ?? 9,
    attacks: factoryOverrides.attacks ?? [
      {
        id: "greatclub",
        name: "Clava grande",
        kind: "melee",
        damage: "1d10",
        damageType: "bludgeoning",
        critRange: 20,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 5,
        attackBonus: 0,
        damageBonus: 0,
        woodenWeapon: true,
      },
    ],
    casterLevel: factoryOverrides.casterLevel ?? 12,
    spellcasting: factoryOverrides.spellcasting ?? "prepared",
    spellAbility: factoryOverrides.spellAbility ?? "wis",
    ...factoryOverrides,
  });
  c.alignment = alignment ?? "LB";
  c.deityId = deityId ?? "pelor";
  return c;
}

function makeEnemy(
  id: string,
  x: number,
  y: number,
  overrides: HelperOverrides = {},
): Combatant {
  const { alignment, deityId, ...factoryOverrides } = overrides;
  const e = makeCombatant({
    id,
    name: factoryOverrides.name ?? `Inimigo ${id}`,
    team: "monsters",
    kind: "monster",
    position: { x, y },
    abilities: factoryOverrides.abilities ?? { str: 14, dex: 10, con: 14, int: 10, wis: 10, cha: 10 },
    hp: factoryOverrides.hp ?? 120,
    bab: factoryOverrides.bab ?? 8,
    attacks: factoryOverrides.attacks ?? [
      {
        id: "greataxe",
        name: "Machado grande",
        kind: "melee",
        damage: "1d12",
        damageType: "slashing",
        critRange: 20,
        critMultiplier: 3,
        rangeIncrement: 0,
        reachFeet: 5,
        attackBonus: 0,
        damageBonus: 0,
      },
    ],
    creatureType: factoryOverrides.creatureType ?? "Humanoid",
    ...factoryOverrides,
  });
  if (alignment !== undefined) e.alignment = alignment;
  if (deityId !== undefined) e.deityId = deityId;
  return e;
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

function nextTurnOf(state: CombatState, actorId: string, maxSteps = 20): CombatState {
  const active = state.initiative[state.turnIndex];
  const stepped = active ? applyAction(state, { type: "end-turn", actorId: active.id }) : state;
  return advanceTo(stepped, actorId, maxSteps);
}

describe("Magias suplementares prioritárias (Spell Compendium / BoED) e buffs SRD 3.5", () => {
  test("Ira Justa dos Fiéis: +3 moral ataque/dano corpo a corpo, +1 ataque extra (não empilha com Velocidade/Bênção)", () => {
    const cleric = makeCleric({
      position: { x: 4, y: 5 },
      spells: [
        { id: "righteous-wrath-of-the-faithful", remaining: 1 },
        { id: "bless", remaining: 1 },
        { id: "haste", remaining: 1 },
      ],
    });
    const nearAlly = makeCleric({
      id: "near",
      name: "Kael",
      position: { x: 6, y: 5 }, // 10 pés <= 30 pés
      bab: 6,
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
        {
          id: "longbow",
          name: "Arco longo",
          kind: "ranged",
          damage: "1d8",
          damageType: "piercing",
          critRange: 20,
          critMultiplier: 3,
          rangeIncrement: 100,
          reachFeet: 5,
          attackBonus: 0,
          damageBonus: 0,
        },
      ],
    });
    const farAlly = makeCleric({
      id: "far",
      name: "Distante",
      position: { x: 14, y: 5 }, // 50 pés > 30 pés
    });
    const foe = makeEnemy("foe", 7, 5, { hp: 200 });

    let state = startCombat({
      seed: 1001,
      party: [cleric, nearAlly, farAlly],
      monsters: [foe],
      map: OPEN_MAP,
    });
    state = advanceTo(state, "ramza");

    state = applyAction(state, {
      type: "cast",
      actorId: "ramza",
      spellId: "righteous-wrath-of-the-faithful",
      targetId: "ramza",
    });

    const kael = state.combatants.find((c) => c.id === "near")!;
    const far = state.combatants.find((c) => c.id === "far")!;
    expect(activeEffectAttackBonus(kael, kael.attacks[0])).toBe(3);
    expect(activeEffectMeleeDamageBonus(kael, kael.attacks[0])).toBe(3);
    expect(hasHasteExtraAttack(kael, "melee")).toBe(true);
    // Não aplica em ataque à distância
    expect(activeEffectAttackBonus(kael, kael.attacks[1])).toBe(0);
    expect(activeEffectMeleeDamageBonus(kael, kael.attacks[1])).toBe(0);
    expect(hasHasteExtraAttack(kael, "ranged")).toBe(false);
    // Aliado fora dos 9 m não recebe
    expect(activeEffectAttackBonus(far, far.attacks[0])).toBe(0);

    // Ataque total de Kael (BBA +6 => +6/+1 + 1 extra de Ira Justa = 3 ataques!)
    state = advanceTo(state, "near");
    const logsBefore = state.log.length;
    state = applyAction(state, {
      type: "full-attack",
      actorId: "near",
      targetId: "foe",
      attackId: "longsword",
    });
    const attackEvents = state.log
      .slice(logsBefore)
      .filter((e) => (e.type === "hit" || e.type === "miss") && e.actorId === "near");
    expect(attackEvents).toHaveLength(3);

    // Bênção (+1 moral) NÃO empilha com Ira Justa (+3 moral)
    state = advanceTo(state, "ramza");
    state = applyAction(state, {
      type: "cast",
      actorId: "ramza",
      spellId: "bless",
      targetId: "ramza",
    });
    const kaelWithBless = state.combatants.find((c) => c.id === "near")!;
    expect(activeEffectAttackBonus(kaelWithBless, kaelWithBless.attacks[0])).toBe(3);

    // Velocidade NÃO concede 2º ataque extra sobre Ira Justa (mantém 3 ataques no full-attack, +1 ataque untyped = +4)
    state = nextTurnOf(state, "ramza");
    state = applyAction(state, {
      type: "cast",
      actorId: "ramza",
      spellId: "haste",
      targetId: "near",
    });
    const kaelWithHaste = state.combatants.find((c) => c.id === "near")!;
    expect(activeEffectAttackBonus(kaelWithHaste, kaelWithHaste.attacks[0])).toBe(4); // +3 moral + 1 untyped
    state = advanceTo(state, "near");
    const logsBefore2 = state.log.length;
    state = applyAction(state, {
      type: "full-attack",
      actorId: "near",
      targetId: "foe",
      attackId: "longsword",
    });
    const attackEvents2 = state.log
      .slice(logsBefore2)
      .filter((e) => (e.type === "hit" || e.type === "miss") && e.actorId === "near");
    expect(attackEvents2).toHaveLength(3);
  });

  test("Recitação: +3 sorte para mesma divindade e +2 para outra; aplica em CA normal/toque/TR e não empilha sorte com Oração", () => {
    const ramza = makeCleric({
      deityId: "pelor",
      spells: [
        { id: "recitation", remaining: 1 },
        { id: "prayer", remaining: 1 },
      ],
    });
    const kael = makeCleric({
      id: "kael",
      name: "Kael",
      position: { x: 6, y: 5 },
      deityId: "pelor",
    });
    const summit = makeCleric({
      id: "summit",
      name: "Summit",
      position: { x: 8, y: 5 },
      deityId: "ehlonna",
    });
    const foe = makeEnemy("foe", 14, 5);

    let state = startCombat({
      seed: 1002,
      party: [ramza, kael, summit],
      monsters: [foe],
      map: OPEN_MAP,
    });
    state = advanceTo(state, "ramza");

    const kaelAc0 = publicAc(state.combatants.find((c) => c.id === "kael")!, state);
    const kaelTouch0 = publicTouchAc(state.combatants.find((c) => c.id === "kael")!, state);
    const kaelWill0 = effectiveSaveBreakdown(state.combatants.find((c) => c.id === "kael")!, "will").total;
    const summitAc0 = publicAc(state.combatants.find((c) => c.id === "summit")!, state);
    const summitWill0 = effectiveSaveBreakdown(state.combatants.find((c) => c.id === "summit")!, "will").total;

    state = applyAction(state, {
      type: "cast",
      actorId: "ramza",
      spellId: "recitation",
      targetId: "ramza",
    });

    const kaelAfter = state.combatants.find((c) => c.id === "kael")!;
    const summitAfter = state.combatants.find((c) => c.id === "summit")!;

    // Mesma divindade (Pelor): +3 sorte em CA, toque, ataque e TRs
    expect(publicAc(kaelAfter, state)).toBe(kaelAc0 + 3);
    expect(publicTouchAc(kaelAfter, state)).toBe(kaelTouch0 + 3);
    expect(activeEffectAttackBonus(kaelAfter, kaelAfter.attacks[0])).toBe(3);
    expect(effectiveSaveBreakdown(kaelAfter, "will").total).toBe(kaelWill0 + 3);

    // Outra divindade (Ehlonna): +2 sorte em CA, ataque e TRs
    expect(publicAc(summitAfter, state)).toBe(summitAc0 + 2);
    expect(activeEffectAttackBonus(summitAfter, summitAfter.attacks[0])).toBe(2);
    expect(effectiveSaveBreakdown(summitAfter, "will").total).toBe(summitWill0 + 2);

    // Oração (+1 sorte) NÃO acumula sorte com Recitação (+3 sorte)
    state = nextTurnOf(state, "ramza");
    state = applyAction(state, {
      type: "cast",
      actorId: "ramza",
      spellId: "prayer",
      targetId: "ramza",
    });
    const kaelBoth = state.combatants.find((c) => c.id === "kael")!;
    expect(activeEffectAttackBonus(kaelBoth, kaelBoth.attacks[0])).toBe(3);
    expect(effectiveSaveBreakdown(kaelBoth, "will").total).toBe(kaelWill0 + 3);
  });

  test("Vigor Menor em Massa: Cura Acelerada 1 por min(25, 10+NC) rodadas, respeita limite floor(NC/2) e estabiliza moribundo", () => {
    const cleric = makeCleric({
      casterLevel: 6, // máx 3 alvos, duração 16 rodadas
      position: { x: 4, y: 5 },
      spells: [{ id: "vigor-mass-lesser", remaining: 1 }],
    });
    const ally1 = makeCleric({ id: "a1", name: "Ferido", position: { x: 5, y: 5 }, hp: 50 });
    ally1.hp = 35;
    const ally2 = makeCleric({ id: "a2", name: "Moribundo", position: { x: 6, y: 5 }, hp: 50 });
    ally2.hp = -3;
    ally2.conditions = ["unconscious", "dying"];
    const ally3 = makeCleric({ id: "a3", name: "Quarto", position: { x: 7, y: 5 }, hp: 50 });
    const foe = makeEnemy("foe", 14, 5);

    let state = startCombat({
      seed: 1003,
      party: [cleric, ally1, ally2, ally3],
      monsters: [foe],
      map: OPEN_MAP,
    });
    state = advanceTo(state, "ramza");

    const a2Before = state.combatants.find((c) => c.id === "a2")!.hp;
    state = applyAction(state, {
      type: "cast",
      actorId: "ramza",
      spellId: "vigor-mass-lesser",
      targetId: "a1",
      targetIds: ["ramza", "a1", "a2"],
    });

    const buffed = state.combatants.filter((c) =>
      c.activeEffects?.some((e) => e.effectSpecId === "spell:vigor-mass-lesser"),
    );
    expect(buffed).toHaveLength(3); // floor(6 / 2) = 3 alvos!
    expect(
      buffed[0]!.activeEffects!.find((e) => e.effectSpecId === "spell:vigor-mass-lesser")!.durationRounds,
    ).toBe(16); // 10 + 6

    // Avança uma rodada inteira para passar pela vez de a1 (+1 PV) e a2 (estabiliza e cura +1 PV)
    state = nextTurnOf(state, "ramza");
    expect(state.combatants.find((c) => c.id === "a1")!.hp).toBe(36);
    const a2After = state.combatants.find((c) => c.id === "a2")!;
    expect(a2After.hp).toBe(a2Before + 1);
    expect(hasCondition(a2After, "dying")).toBe(false);
    expect(hasCondition(a2After, "stable")).toBe(true);
  });

  test("Vestimenta Mágica (Roupa Encantada): +1/4 NC em armadura/roupa e 2ª conjuração no escudo sem empilhar melhoria", () => {
    const cleric = makeCleric({
      casterLevel: 8, // +2 melhoria
      armorBonus: 6, // Ex.: Peitoral +1 (5 base + 1 melhoria)
      shieldBonus: 2,
      spells: [{ id: "magic-vestment", remaining: 2 }],
    });
    cleric.wornArmorEnhancement = 1;
    cleric.wornShieldBonus = 2;
    cleric.wornShieldEnhancement = 0;
    cleric.shieldItemId = "heavy-steel";

    const foe = makeEnemy("foe", 10, 5);
    let state = startCombat({ seed: 1004, party: [cleric], monsters: [foe], map: OPEN_MAP });
    state = advanceTo(state, "ramza");

    const acBase = publicAc(state.combatants.find((c) => c.id === "ramza")!, state);

    // 1ª conjuração: armadura (+2 sobre +1 existente => ganho líquido +1!)
    state = applyAction(state, {
      type: "cast",
      actorId: "ramza",
      spellId: "magic-vestment",
      targetId: "ramza",
    });
    expect(publicAc(state.combatants.find((c) => c.id === "ramza")!, state)).toBe(acBase + 1);

    // 2ª conjuração sobre o mesmo alvo: alterna automaticamente para o escudo (+2 sobre +0 => +2 líquido!)
    state = nextTurnOf(state, "ramza");
    state = applyAction(state, {
      type: "cast",
      actorId: "ramza",
      spellId: "magic-vestment",
      targetId: "ramza",
    });
    expect(publicAc(state.combatants.find((c) => c.id === "ramza")!, state)).toBe(acBase + 1 + 2);
  });

  test("Armadura Luminosa Maior (Santificada): exige Bondoso, +8 armadura, −4 em ataques melee contra o alvo, Luz do Dia e sacrifício 1d3 FOR ao dissipar", () => {
    const cleric = makeCleric({
      casterLevel: 12,
      alignment: "LB",
      armorBonus: 2,
      position: { x: 4, y: 5 },
      spells: [{ id: "luminous-armor-greater", remaining: 1 }],
    });
    const evilAlly = makeCleric({
      id: "evil-ally",
      name: "Neutro",
      alignment: "N",
      position: { x: 5, y: 5 },
    });
    const enemy = makeEnemy("orc", 5, 6, {
      abilities: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10 },
      spells: [{ id: "dispel-magic", remaining: 1 }],
      casterLevel: 20, // garante dissipação fácil em vários seeds
      spellcasting: "prepared",
      spellAbility: "int",
    });

    let state = startCombat({
      seed: 1005,
      party: [cleric, evilAlly],
      monsters: [enemy],
      map: OPEN_MAP,
    });
    state = advanceTo(state, "ramza");

    // Alvo Neutro é rejeitado pela regra Santificada
    expect(() =>
      applyAction(state, {
        type: "cast",
        actorId: "ramza",
        spellId: "luminous-armor-greater",
        targetId: "evil-ally",
      }),
    ).toThrow(/Bondosa/i);

    const acBefore = publicAc(state.combatants.find((c) => c.id === "ramza")!, state);
    state = applyAction(state, {
      type: "cast",
      actorId: "ramza",
      spellId: "luminous-armor-greater",
      targetId: "ramza",
    });

    const glowing = state.combatants.find((c) => c.id === "ramza")!;
    // Substitui armadura +2 por +8 (ganho líquido +6; não empilha!)
    expect(publicAc(glowing, state)).toBe(acBefore + 6);
    expect(activeEffectMeleeAttackerPenalty(glowing)).toBe(-4);

    // Irradia luz equivalente a Luz do Dia (60/120 pés)
    const lights = collectSpellLightSources(state.combatants);
    expect(lights.some((l) => l.kind === "spell-daylight" && l.brightFeet === 60)).toBe(true);

    // Ataque corpo a corpo do inimigo contra Ramza recebe penalidade explícita −4 de brilho
    state = advanceTo(state, "orc");
    const logIdx = state.log.length;
    state = applyAction(state, {
      type: "attack",
      actorId: "orc",
      targetId: "ramza",
      attackId: "greataxe",
    });
    const atkLog = state.log
      .slice(logIdx)
      .find((e) => (e.type === "hit" || e.type === "miss") && e.actorId === "orc");
    expect(atkLog?.modifiers?.some((m) => /brilho/i.test(m.label) && m.value === -4)).toBe(true);

    // Ao ser dissipada: remove +8 de armadura e aplica sacrifício 1d3 de dano de Força ao conjurador!
    state = nextTurnOf(state, "orc");
    const dispelledState = applyAction(state, {
      type: "cast",
      actorId: "orc",
      spellId: "dispel-magic",
      targetId: "ramza",
    });
    const ramzaAfterDispel = dispelledState.combatants.find((c) => c.id === "ramza")!;
    const wasDispelled = !ramzaAfterDispel.activeEffects?.some(
      (e) => e.effectSpecId === "spell:luminous-armor-greater",
    );
    expect(wasDispelled).toBe(true);
    expect(publicAc(ramzaAfterDispel, dispelledState)).toBe(acBefore);
    expect(ramzaAfterDispel.abilityDamage?.str ?? 0).toBeGreaterThanOrEqual(1);
    expect(ramzaAfterDispel.abilityDamage?.str ?? 0).toBeLessThanOrEqual(3);
  });

  test("Círculo Mágico contra o Mal: aura 3 m dá +2 deflexão/resistência apenas contra Malignos e não contra Neutros", () => {
    const cleric = makeCleric({
      position: { x: 4, y: 5 },
      spells: [{ id: "magic-circle-against-evil", remaining: 1 }],
    });
    const allyInAura = makeCleric({
      id: "ally-in",
      name: "Aliado Perto",
      position: { x: 5, y: 5 }, // 5 pés <= 10 pés
    });
    const evilFoe = makeEnemy("evil-foe", 6, 5, {
      alignment: "CM",
      spells: [{ id: "hold-person", remaining: 1 }],
      casterLevel: 5,
      spellcasting: "prepared",
      spellAbility: "wis",
    });
    const neutralFoe = makeEnemy("neutral-foe", 5, 6, { alignment: "N" });

    let state = startCombat({
      seed: 1006,
      party: [cleric, allyInAura],
      monsters: [evilFoe, neutralFoe],
      map: OPEN_MAP,
    });
    state = advanceTo(state, "ramza");

    // Garante que ally-in já agiu e não está mais surpreso (flat-footed) ao medir CA normal
    state = advanceTo(state, "ally-in");
    const baseAc = publicAc(state.combatants.find((c) => c.id === "ally-in")!, state);
    state = nextTurnOf(state, "ramza");

    state = applyAction(state, {
      type: "cast",
      actorId: "ramza",
      spellId: "magic-circle-against-evil",
      targetId: "ramza",
    });

    // Ataque do inimigo Maligno enfrenta CA +2 de deflexão; ataque do Neutro enfrenta CA base!
    state = advanceTo(state, "evil-foe");
    const logBeforeEvil = state.log.length;
    state = applyAction(state, {
      type: "attack",
      actorId: "evil-foe",
      targetId: "ally-in",
      attackId: "greataxe",
    });
    const evilAtk = state.log.slice(logBeforeEvil).find((e) => e.type === "hit" || e.type === "miss");
    expect(evilAtk?.dc).toBe(baseAc + 2);

    state = nextTurnOf(state, "neutral-foe");
    const logBeforeNeutral = state.log.length;
    state = applyAction(state, {
      type: "attack",
      actorId: "neutral-foe",
      targetId: "ally-in",
      attackId: "greataxe",
    });
    const neutralAtk = state.log
      .slice(logBeforeNeutral)
      .find((e) => e.type === "hit" || e.type === "miss");
    expect(neutralAtk?.dc).toBe(baseAc);

    // Teste de resistência contra magia de conjurador Maligno recebe +2 resistência do Círculo Mágico!
    state = nextTurnOf(state, "evil-foe");
    const logBeforeSpell = state.log.length;
    state = applyAction(state, {
      type: "cast",
      actorId: "evil-foe",
      spellId: "hold-person",
      targetId: "ally-in",
    });
    const saveLog = state.log.slice(logBeforeSpell).find((e) => e.type === "save");
    expect(
      saveLog?.modifiers?.some(
        (m) => /Círculo Mágico contra o Mal/i.test(m.label) && m.value === 2,
      ),
    ).toBe(true);
  });

  test.each(["magic-circle-against-evil","magic-circle-against-chaos"] as const)("%s real cast: all creatures, LoE, AMF source/beneficiary, non-stacking, Colossal degradation and expiration",spellId=>{
    const build:CharacterBuild={id:"circle-caster",name:"QA Cleric",raceId:"human",classId:"cleric",level:13,alignment:"NB",deityId:"pelor",domains:["domain:sun","domain:protection"],baseScores:{str:14,dex:12,con:14,int:12,wis:22,cha:12},feats:[],skillRanks:{},weaponId:"quarterstaff",armorId:null,shieldId:null,spells:[],xp:78000,goldCp:0,grimoire:{revision:1,preparedSpells:{"cleric:3":[spellId]},domainPreparedSpells:{}}};
    const caster=combatantFromBuild(build,{x:4,y:5});
    const ally=makeCleric({id:"circle-ally",position:{x:6,y:5}});
    const diagIn=makeCleric({id:"circle-diag-in",position:{x:6,y:6}}); // 1 diag + 1 straight = 10 ft
    const diagOut=makeCleric({id:"circle-diag-out",position:{x:6,y:7}}); // 2 diags = 15 ft
    const foeIn=makeEnemy("circle-other-team",4,7,{alignment:"N"});
    const source=makeEnemy("circle-source",9,5,{alignment:"CM"});
    const lawfulEvil=makeEnemy("circle-le",9,6,{alignment:"LM"});
    const chaoticGood=makeEnemy("circle-cg",9,7,{alignment:"CB"});
    const unknownAlign=makeEnemy("circle-unknown",9,8,{});
    const neutralChaoticSubtype=makeEnemy("circle-subtype",9,9,{alignment:"N",creatureType:"Outsider (Chaotic, Evil)"});
    let state=advanceTo(startCombat({seed:812,party:[caster,ally,diagIn,diagOut],monsters:[foeIn,source,lawfulEvil,chaoticGood,unknownAlign,neutralChaoticSubtype],map:OPEN_MAP}),caster.id);
    const get=(id:string)=>state.combatants.find(c=>c.id===id)!;
    const entry=get(caster.id).preparedEntries!.find(e=>e.spellId===spellId)!;
    state=applyAction(state,{type:"cast",actorId:caster.id,targetId:caster.id,spellId,preparedEntryId:entry.entryId});
    const actual=get(caster.id).activeEffects!.find(e=>e.effectSpecId===`spell:${spellId}`)!;
    expect(actual).toBeTruthy();expect(get(caster.id).preparedEntries!.find(e=>e.entryId===entry.entryId)!.spent).toBe(true);
    const bonus=(targetId:string,attackerId=source.id)=>magicCircleEvilBonusForCombatant(state,get(targetId),get(attackerId));
    expect(bonus(ally.id)).toBe(2);expect(bonus(diagIn.id)).toBe(2);expect(bonus(foeIn.id)).toBe(2);
    expect(bonus(diagOut.id)).toBe(0); // 15 ft diagonal outside 10 ft
    expect(bonus(source.id)).toBe(0); // 25 ft outside 10 ft
    // Pole selectivity, subtype support, and unknown alignment fail-closed
    expect(bonus(ally.id,lawfulEvil.id)).toBe(spellId==="magic-circle-against-evil"?2:0);
    expect(bonus(ally.id,chaoticGood.id)).toBe(spellId==="magic-circle-against-chaos"?2:0);
    expect(bonus(ally.id,unknownAlign.id)).toBe(0);
    expect(bonus(ally.id,neutralChaoticSubtype.id)).toBe(2);
    // Normal, touch and flat-footed AC + contextual Live Sheet breakdown
    const ac=(kind:"normal"|"touch"|"flat")=>combatantAcFast(get(ally.id),get(source.id),kind,0,{state});
    const save=(saveType:"fort"|"ref"|"will")=>effectiveSaveBreakdown(get(ally.id),saveType,{magicCircleEvilBonus:bonus(ally.id)}).total;
    const protectedNormal=ac("normal"),protectedTouch=ac("touch"),protectedFlat=ac("flat"),protectedWill=save("will");
    const sheetBeforeWall=combatantAcBreakdown(get(ally.id),null,"normal",0,{state});
    expect(sheetBeforeWall.contextual.some(c=>c.sourceEffectId===actual.id&&c.value===2&&c.bonusType==="deflection")).toBe(true);
    const knownAcBreakdown=combatantAcBreakdown(get(ally.id),get(source.id),"normal",0,{state});
    expect(knownAcBreakdown.contributions.some(c=>c.sourceEffectId===actual.id&&c.status==="applied"&&c.value===2)).toBe(true);
    // Wall blocks LoE only on blocked side; removing wall restores
    const before=structuredClone(actual);
    state.map={...state.map,walls:["5,5"]};
    expect(bonus(ally.id)).toBe(0);expect(bonus(foeIn.id)).toBe(2);
    expect(ac("normal")).toBe(protectedNormal-2);expect(ac("touch")).toBe(protectedTouch-2);expect(ac("flat")).toBe(protectedFlat-2);
    expect(save("will")).toBe(protectedWill-2);
    expect(combatantAcBreakdown(get(ally.id),null,"normal",0,{state}).contextual.some(c=>c.sourceEffectId===actual.id)).toBe(false);
    state.map={...state.map,walls:[]};expect(bonus(ally.id)).toBe(2);
    // AMF on bearer suppresses aura without touching remainingRounds; wall blocks AMF; removing AMF restores
    get(caster.id).activeEffects!.push({id:"qa-amf",effectSpecId:"spell:antimagic-field",appliedRound:state.round,remainingRounds:10,conditions:[],antimagicFieldRadiusFeet:5});
    expect(bonus(ally.id)).toBe(0);expect(bonus(caster.id)).toBe(0);expect(bonus(foeIn.id)).toBe(0);expect(actual).toEqual(before);
    get(caster.id).activeEffects=get(caster.id).activeEffects!.filter(e=>e.id!=="qa-amf");expect(bonus(ally.id)).toBe(2);
    // AMF on beneficiary suppresses only beneficiary inside AMF, keeping other creatures covered
    get(ally.id).activeEffects!.push({id:"qa-amf-ally",effectSpecId:"spell:antimagic-field",appliedRound:state.round,remainingRounds:10,conditions:[],antimagicFieldRadiusFeet:5});
    expect(bonus(ally.id)).toBe(0);expect(bonus(foeIn.id)).toBe(2);expect(bonus(caster.id)).toBe(2);
    get(ally.id).activeEffects=get(ally.id).activeEffects!.filter(e=>e.id!=="qa-amf-ally");expect(bonus(ally.id)).toBe(2);
    // Colossal bearer (> 20 ft diameter) degrades to personal protection only (no aura for other creatures)
    const originalSize=get(caster.id).size;
    get(caster.id).size="colossal";
    expect(bonus(caster.id)).toBe(2);expect(bonus(ally.id)).toBe(0);expect(bonus(foeIn.id)).toBe(0);
    get(caster.id).size=originalSize;expect(bonus(ally.id)).toBe(2);
    // Expiration by rounds or seconds zeroes bonus for everyone
    actual.remainingSeconds=0;expect(bonus(ally.id)).toBe(0);expect(bonus(caster.id)).toBe(0);
    delete actual.remainingSeconds;expect(bonus(ally.id)).toBe(2);
    actual.remainingRounds=0;expect(bonus(ally.id)).toBe(0);expect(bonus(caster.id)).toBe(0);
  });

  test("Espinhos: exige arma de madeira, aplica +2 ataque / +10 dano em NC 12 sem empilhar melhoria e dobra margem de crítico", () => {
    const clericWood = makeCleric({
      casterLevel: 12,
      spells: [{ id: "spikes", remaining: 1 }],
      attacks: [
        {
          id: "greatclub",
          name: "Clava grande",
          kind: "melee",
          damage: "1d10",
          damageType: "bludgeoning",
          critRange: 20,
          critMultiplier: 2,
          rangeIncrement: 0,
          reachFeet: 5,
          attackBonus: 0,
          damageBonus: 0,
          woodenWeapon: true,
        },
      ],
    });
    const certified=combatantFromBuild({id:"wood-proof",name:"QA",raceId:"human",classId:"fighter",level:1,alignment:"NB",baseScores:{str:12,dex:12,con:12,int:12,wis:12,cha:12},feats:[],skillRanks:{},weaponId:"quarterstaff",armorId:null,shieldId:null,spells:[],xp:0,inventoryInstances:[{instanceId:"wood-one",itemId:"quarterstaff",quantity:1,identified:true,origin:"starting",rulesVersion:"1",boundSlot:"weapon"}]},{x:4,y:5});
    clericWood.weaponItemId=certified.weaponItemId;
    clericWood.attacks=certified.attacks;
    setCombatantEquipmentProfile(clericWood,getCombatantEquipmentProfile(certified));
    const metalAlly = makeCleric({
      id: "metal",
      name: "Espadachim",
      position: { x: 5, y: 5 },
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
          woodenWeapon: false,
        },
      ],
    });
    const foe = makeEnemy("foe", 6, 5);

    let state = startCombat({
      seed: 1007,
      party: [clericWood, metalAlly],
      monsters: [foe],
      map: OPEN_MAP,
    });
    state = advanceTo(state, "ramza");

    // Rejeita arma metálica
    expect(() =>
      applyAction(state, {
        type: "cast",
        actorId: "ramza",
        spellId: "spikes",
        targetId: "metal",
      }),
    ).toThrow(/madeira/i);

    // Aceita arma de madeira e aplica +2 ataque, +10 dano (teto NC 10+) e dobra crítico (20 -> 19)
    state = applyAction(state, {
      type: "cast",
      actorId: "ramza",
      spellId: "spikes",
      targetId: "ramza",
    });
    const spiked = state.combatants.find((c) => c.id === "ramza")!;
    expect(activeEffectAttackBonus(spiked, spiked.attacks[0])).toBe(2);
    expect(activeEffectMeleeDamageBonus(spiked, spiked.attacks[0])).toBe(10);
    expect(activeEffectCritRange(spiked, spiked.attacks[0]!)).toBe(19);

    // Em arma +1 já com crítico dobrado (Afiada/Sucesso Decisivo Aprimorado): não empilha melhoria nem dobra 2x
    expect(
      activeEffectAttackBonus(spiked, { ...spiked.attacks[0]!, enhancementBonus: 1 }),
    ).toBe(1);
    expect(
      activeEffectMeleeDamageBonus(spiked, { ...spiked.attacks[0]!, enhancementBonus: 1 }),
    ).toBe(9);
    expect(
      activeEffectCritRange(spiked, {
        kind: "melee",
        critRange: 19,
        critRangeAlreadyDoubled: true,
      }),
    ).toBe(19);

    // Troca real pelo executor, não apenas comparação de perfis clonados.
    let swapping=nextTurnOf(state,"ramza");
    const wielding=swapping.combatants.find(c=>c.id==="ramza")!;
    wielding.spareWeapons=[{itemId:"longsword",attack:metalAlly.attacks[0]!,twoHanded:false,ready:true}];
    swapping=applyAction(swapping,{type:"swap-weapon",actorId:"ramza",itemId:"longsword",drop:true});
    const metal=swapping.combatants.find(c=>c.id==="ramza")!;
    expect(activeEffectAttackBonus(metal,metal.attacks[0])).toBe(0);
    expect(activeEffectMeleeDamageBonus(metal,metal.attacks[0]!)).toBe(0);
    swapping=nextTurnOf(swapping,"ramza");
    swapping=applyAction(swapping,{type:"swap-weapon",actorId:"ramza",itemId:"quarterstaff",drop:true});
    const recovered=swapping.combatants.find(c=>c.id==="ramza")!;
    expect(recovered.attacks[0]?.woodenWeaponInstanceId).toBe("wood-one");
    expect(activeEffectAttackBonus(recovered,recovered.attacks[0])).toBe(2);
    expect(activeEffectMeleeDamageBonus(recovered,recovered.attacks[0]!)).toBe(10);
  });

  test("Grimório + Domínio da Purificação + Graça de Eldranor aceitam as novas magias e bloqueiam Santificada para não-Bondosos", () => {
    const goodClericBuild: CharacterBuild = {
      id: "ramza-grimoire",
      name: "Ramza",
      raceId: "human",
      classId: "cleric",
      level: 13,
      alignment: "LB",
      deityId: "pelor",
      domains: ["domain:sun", "domain:purification"],
      classes: [
        { classId: "cleric", level: 6 },
        { classId: "radiant-servant-of-pelor", level: 7 },
      ],
      baseScores: { str: 10, dex: 10, con: 14, int: 12, wis: 18, cha: 14 },
      levelScores: { wis: 3 },
      skillRanks: { concentration: 13, heal: 5, "knowledge-religion": 13 },
      feats: ["extra-turning", "toughness"],
      weaponId: "quarterstaff",
      inventoryInstances:[{instanceId:"proof-grimoire-staff",itemId:"quarterstaff",quantity:1,identified:true,origin:"starting",rulesVersion:"1",boundSlot:"weapon"}],
      armorId: null,
      shieldId: "heavy-steel",
      spells: [],
      xp: 78000,
    };

    // Prepara Recitação no espaço de domínio de 3º círculo (Domínio da Purificação!)
    const r1 = applyGrimoireCommand(goodClericBuild, {
      action: "prepare",
      spellId: "recitation",
      slotCircle: 3,
      domainSlot: true,
    });
    expect(r1.ok).toBe(true);
    if (!r1.ok) return;

    // Prepara Ira Justa dos Fiéis (5º), Vigor Menor em Massa (3º), Espinhos (3º), Vestimenta Mágica (3º),
    // Círculo Mágico contra o Mal (3º) e Armadura Luminosa Maior (4º Santificada — Bondoso permitido!)
    let cur = r1.build;
    for (const [spellId, slotCircle] of [
      ["righteous-wrath-of-the-faithful", 5],
      ["vigor-mass-lesser", 3],
      ["spikes", 3],
      ["magic-vestment", 3],
      ["magic-circle-against-evil", 3],
      ["luminous-armor-greater", 4],
    ] as const) {
      const res = applyGrimoireCommand(cur, { action: "prepare", spellId, slotCircle });
      expect(res.ok).toBe(true);
      if (res.ok) cur = res.build;
    }

    // Clérigo Neutro NÃO pode preparar Armadura Luminosa Maior (Santificada)
    const neutralBuild: CharacterBuild = {
      ...goodClericBuild,
      alignment: "LN",
      deityId: "st-cuthbert",
      domains: ["domain:law", "domain:strength"],
      classes: [{ classId: "cleric", level: 13 }],
    };
    const deniedGrimoire = applyGrimoireCommand(neutralBuild, {
      action: "prepare",
      spellId: "luminous-armor-greater",
      slotCircle: 4,
    });
    expect(deniedGrimoire.ok).toBe(false);

    // Conecta com combate + ações legais
    const hero = combatantFromBuild(cur, { x: 4, y: 5 });
    expect(hero.spells.some((s) => s.id === "recitation")).toBe(true);
    expect(hero.spells.some((s) => s.id === "luminous-armor-greater")).toBe(true);
    expect(hero.attacks[0]?.woodenWeapon).toBe(true);

    const st = startCombat({
      seed: 1008,
      party: [hero],
      monsters: [makeEnemy("orc", 6, 5)],
      map: OPEN_MAP,
    });
    const acts = getLegalActions(advanceTo(st, hero.id));
    expect(acts.some((a) => a.type === "cast" && a.spellId === "recitation")).toBe(true);
    expect(acts.some((a) => a.type === "cast" && a.spellId === "spikes")).toBe(true);

    // Graça de Eldranor (artifact substitution): aceita Recitação para LB e rejeita Santificada para LN
    const recitationInfo = resolveCompendiumSubstitutionSpell("recitation");
    const luminousInfo = resolveCompendiumSubstitutionSpell("luminous-armor-greater");
    expect(recitationInfo?.levelsByList.cleric).toBe(4);
    expect(luminousInfo?.sanctified).toBe(true);

    hero.artifactPowers = [
      {
        instanceId: "inst-shield",
        definitionId: "graca-de-eldranor",
        definitionRevision: 1,
        artifactName: "Escudo Celestial de Eldranor",
        powerId: "graca-substituicao",
        powerName: "Graça de Eldranor",
        kind: "substitute-prepared-spell",
        mode: "executable",
        activation: "1 ação padrão",
        identified: true,
        equipState: "equipped",
        requireIdentified: true,
        requireEquipped: true,
        disableWhenMelded: true,
        remainingUses: 3,
        maxUses: 3,
        recharge: "long-rest",
        homebrew: true,
        descriptionPublic: "Substitui magia preparada por outra magia de Clérigo elegível.",
        substituteConfig: {
          allowedSpellListId: "cleric",
          circleRule: "same-or-lower",
          allowDomainSlot: false,
          enforceAbilityMinimum: true,
          enforceAlignmentDescriptor: true,
        },
      },
    ];
    const sacEntry = hero.preparedEntries!.find((e) => !e.domainRestricted && e.circle >= 5)!;
    const okSub = validateSpellSubstitution({
      actor: hero,
      artifactInstanceId: "inst-shield",
      artifactPowerId: "graca-substituicao",
      sacrificedEntryId: sacEntry.entryId,
      targetSpell: recitationInfo,
      inCombat: false,
    });
    expect(okSub.ok).toBe(true);

    const neutralHero: Combatant = { ...hero, alignment: "LN" };
    const blockedSub = validateSpellSubstitution({
      actor: neutralHero,
      artifactInstanceId: "inst-shield",
      artifactPowerId: "graca-substituicao",
      sacrificedEntryId: sacEntry.entryId,
      targetSpell: luminousInfo,
      inCombat: false,
    });
    expect(blockedSub.ok).toBe(false);
  });

  test("Spell Domain (Domínio do Feitiço, SpC p. 280): exige aprovação GM, aplica +2 Concentração/Identificar Magia e libera Anyspell/Anyspell Maior", () => {
    const baseCleric: CharacterBuild = {
      id: "ramza-spell-domain",
      name: "Ramza",
      raceId: "human",
      classId: "cleric",
      level: 13,
      alignment: "LB",
      deityId: "pelor",
      domains: ["domain:sun", "domain:good"],
      classes: [
        { classId: "cleric", level: 12 },
        { classId: "contemplative", level: 1 },
      ],
      gmApprovedRituals: ["contemplative-divine-contact"],
      baseScores: { str: 10, dex: 10, con: 14, int: 12, wis: 16, cha: 12 },
      levelScores: { wis: 3 },
      skillRanks: {
        concentration: 10,
        spellcraft: 8,
        "knowledge-religion": 13,
      },
      feats: ["extra-turning", "toughness"],
      weaponId: "mace",
      armorId: "chain-shirt",
      shieldId: "heavy-steel",
      spells: [],
      xp: 78000,
    };

    // 1) Sem aprovação GM, não pode selecionar domain:spell no Grimório nem passar em validateBuild
    const deniedDomain = applyGrimoireCommand(baseCleric, {
      action: "set-domains",
      domains: ["domain:sun", "domain:good", "domain:spell"],
    });
    expect(deniedDomain.ok).toBe(false);
    if (!deniedDomain.ok) {
      expect(deniedDomain.error).toMatch(/aprovação do Mestre/i);
    }

    const unapprovedValidation = validateBuild({
      ...baseCleric,
      domains: ["domain:sun", "domain:good", "domain:spell"],
    });
    expect(unapprovedValidation.some((e) => /aprovação do Mestre/i.test(e))).toBe(true);

    // 2) Jogador comum não pode auto-aprovar spell-domain-gm-approval (403)
    const selfApprove = applyClassLevelCommand(baseCleric, {
      action: "set-ritual-approval",
      ritualId: SPELL_DOMAIN_GM_APPROVAL_ID,
      approved: true,
    });
    expect(selfApprove.ok).toBe(false);
    if (!selfApprove.ok) expect(selfApprove.status).toBe(403);

    // 3) Mestre aprova spell-domain-gm-approval -> seleciona domain:spell legalmente
    const gmApproved = applyClassLevelCommand(
      baseCleric,
      {
        action: "set-ritual-approval",
        ritualId: SPELL_DOMAIN_GM_APPROVAL_ID,
        approved: true,
      },
      { allowGmRitualApproval: true },
    );
    expect(gmApproved.ok).toBe(true);
    if (!gmApproved.ok) return;

    const baseSummary = summarizeBuild(gmApproved.build);
    const baseConc = baseSummary.skills.find((s) => s.id === "concentration")!.total;
    const baseSpellcraft = baseSummary.skills.find((s) => s.id === "spellcraft")!.total;
    const baseCombatant = combatantFromBuild(gmApproved.build, { x: 2, y: 2 });

    const withSpellDom = applyGrimoireCommand(gmApproved.build, {
      action: "set-domains",
      domains: ["domain:sun", "domain:good", "domain:spell"],
    });
    expect(withSpellDom.ok).toBe(true);
    if (!withSpellDom.ok) return;

    // 4) Poder concedido (+2 Concentração e +2 Identificar Magia) na ficha e em combate
    const domSummary = summarizeBuild(withSpellDom.build);
    expect(domSummary.skills.find((s) => s.id === "concentration")!.total).toBe(baseConc + 2);
    expect(domSummary.skills.find((s) => s.id === "spellcraft")!.total).toBe(baseSpellcraft + 2);
    const domCombatant = combatantFromBuild(withSpellDom.build, { x: 2, y: 2 });
    expect(domCombatant.concentration).toBe((baseCombatant.concentration ?? 0) + 2);

    // 5) Prepara Anyspell (3º) e Anyspell Maior (6º) nos espaços de domínio
    const prepAnyspell = applyGrimoireCommand(withSpellDom.build, {
      action: "prepare",
      spellId: "anyspell",
      slotCircle: 3,
      domainSlot: true,
    });
    expect(prepAnyspell.ok).toBe(true);
    if (!prepAnyspell.ok) return;
    expect(prepAnyspell.build.grimoire?.domainPreparedSpells?.["3"]).toBe("anyspell");

    const prepGreater = applyGrimoireCommand(prepAnyspell.build, {
      action: "prepare",
      spellId: "anyspell-greater",
      slotCircle: 6,
      domainSlot: true,
    });
    expect(prepGreater.ok).toBe(true);
    if (!prepGreater.ok) return;
    expect(prepGreater.build.grimoire?.domainPreparedSpells?.["6"]).toBe("anyspell-greater");

    // 6) Revogar aprovação GM enquanto domain:spell está ativo é bloqueado até remover o domínio
    const blockedRevoke = applyClassLevelCommand(
      prepGreater.build,
      {
        action: "set-ritual-approval",
        ritualId: SPELL_DOMAIN_GM_APPROVAL_ID,
        approved: false,
      },
      { allowGmRitualApproval: true },
    );
    expect(blockedRevoke.ok).toBe(false);
    if (!blockedRevoke.ok) expect(blockedRevoke.status).toBe(400);

    // 7) MCP Blueprint: rejeita domain:spell sem autorização GM e aceita com allowGmRitualApproval
    const mcpBase = {
      name: "Clérigo do Feitiço",
      raceId: "human",
      classId: "cleric",
      level: 5,
      alignment: "NB" as const,
      deityId: "pelor",
      domains: ["domain:sun", "domain:spell"],
      mode: "auto" as const,
      pointBuyBudget: 25 as const,
      gmApprovedRituals: [SPELL_DOMAIN_GM_APPROVAL_ID],
    };
    const mcpDenied = compileAndValidateCharacterBlueprint(mcpBase);
    expect(mcpDenied.valid).toBe(false);
    expect(
      mcpDenied.errors.some(
        (e) => e.code === "GM_DOMAIN_APPROVAL_REQUIRED" || e.code === "GM_RITUAL_APPROVAL_NOT_AUTHORIZED",
      ),
    ).toBe(true);

    const mcpAllowed = compileAndValidateCharacterBlueprint(mcpBase, {
      allowGmRitualApproval: true,
    });
    expect(mcpAllowed.valid).toBe(true);
    expect(mcpAllowed.build?.domains).toContain("domain:spell");
  });
});
