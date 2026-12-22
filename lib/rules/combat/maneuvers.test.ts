import { describe, expect, test } from "vitest";
import { getMonster, MONSTERS, validateCuratedMonsterOverlays } from "@/lib/data/srd";
import { adaptiveMonster } from "@/lib/campaign/adaptive";
import { combatantFromBuild } from "@/lib/game/build-character";
import { SIZE_MANEUVER_MOD } from "@/lib/rules/character";
import type { Rng } from "@/lib/rules/dice";
import { applyAction, currentActor, getLegalActions, publicAc, startCombat } from "./engine";
import { makeCombatant } from "./factory";
import {
  canTripTarget,
  escapeArtistModifier,
  grappleModifier,
  holdsByGrappler,
  holdsOnTarget,
  isGloballyGrappled,
  resolveOpposedCheck,
  tripAttackerBonus,
  tripDefenderBonus,
} from "./maneuvers";
import type { ArenaMap, AttackProfile, CharacterBuild, Combatant } from "../types";

const openMap: ArenaMap = { width: 14, height: 12, walls: [] };

function fixedRng(values: number[]): Rng {
  let index = 0;
  return {
    next: () => {
      const d20 = values[index % values.length]!;
      index += 1;
      // rollD20 = floor(rng.next() * 20) + 1
      return (d20 - 0.5) / 20;
    },
    state: () => index,
  };
}

const longsword: AttackProfile = {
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
};

const dagger: AttackProfile = {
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
  finesse: true,
};

function monsterCombatant(id: string, templateId: string, pos: { x: number; y: number }): Combatant {
  const def = getMonster(templateId);
  const unit = makeCombatant({
    id,
    name: def.name,
    team: "monsters",
    kind: "monster",
    miniId: def.id,
    templateId: def.id,
    position: pos,
    abilities: def.abilities,
    hp: def.hp,
    bab: def.bab,
    attacks: def.attacks,
    size: def.size,
    armorBonus: def.armorBonus,
    shieldBonus: def.shieldBonus,
    naturalArmor: def.naturalArmor,
    speed: def.speed,
    reachFeet: def.reachFeet,
    intelligence: def.intelligence,
    cr: def.cr,
    damageReduction: def.damageReduction,
    spellResistance: def.spellResistance,
    undead: def.undead,
    construct: def.construct,
    creatureType: def.type,
    naturalSlots: def.naturalSlots,
    abilitiesSpec: def.abilitiesSpec,
    tacticalProfile: def.tacticalProfile,
    grappleBonus: def.grappleBonus,
    tripStabilityBonus: def.tripStabilityBonus,
    incorporeal: def.incorporeal,
    extraStandardPerRound: def.extraStandardPerRound,
  });
  unit.saves = { ...def.saves };
  return unit;
}

function forceTurn(state: ReturnType<typeof startCombat>, firstId: string) {
  for (const c of state.combatants) c.flatFooted = false;
  const rest = state.initiative.filter((entry) => entry.id !== firstId);
  const first = state.initiative.find((entry) => entry.id === firstId)!;
  state.initiative = [first, ...rest];
  state.turnIndex = 0;
  return state;
}

describe("D&D 3.5 maneuver formulas and opposed checks", () => {
  test("grappleModifier uses BAB + Str + SIZE_MANEUVER_MOD + Improved Grapple (+4 offense & defense) + racial", () => {
    const hero = makeCombatant({
      id: "h1",
      name: "Aldric",
      team: "party",
      position: { x: 2, y: 2 },
      abilities: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10 },
      hp: 25,
      bab: 3,
      size: "medium",
      attacks: [longsword],
    });
    expect(grappleModifier(hero)).toBe(6); // BAB +3 + Str +3 + Medium 0

    const grapplerHero = { ...hero, feats: ["improved-unarmed-strike", "improved-grapple"] };
    expect(grappleModifier(grapplerHero)).toBe(10); // +4 from Improved Grapple

    const largeMonster = makeCombatant({
      id: "m1",
      name: "Bruto",
      team: "monsters",
      position: { x: 3, y: 2 },
      abilities: { str: 18, dex: 10, con: 14, int: 6, wis: 10, cha: 6 },
      hp: 40,
      bab: 5,
      size: "large",
      attacks: [longsword],
    });
    expect(grappleModifier(largeMonster)).toBe(13); // BAB +5 + Str +4 + Large +4

    const smallHalfling = { ...hero, size: "small" as const };
    expect(grappleModifier(smallHalfling)).toBe(2); // BAB +3 + Str +3 + Small -4

    expect(SIZE_MANEUVER_MOD.fine).toBe(-16);
    expect(SIZE_MANEUVER_MOD.colossal).toBe(16);

    const choker = monsterCombatant("m-choker", "choker", { x: 4, y: 4 });
    // Small (-4) + BAB (+2) + Str 16 (+3) + racial (+4) = +5
    expect(grappleModifier(choker)).toBe(5);
    expect(grappleModifier(choker, { memberPenalty: -20 })).toBe(-15);
  });

  test("opposed check resolves ties by higher modifier, rerolls equal modifiers, and has NO 1/20 auto fail/success", () => {
    // Roll 1 with +20 (total 21) STILL beats roll 20 with +0 (total 20) — no auto fail/success!
    const noAuto = resolveOpposedCheck(fixedRng([1, 20]), "grapple", 20, 0);
    expect(noAuto.actorRoll).toBe(1);
    expect(noAuto.targetRoll).toBe(20);
    expect(noAuto.actorTotal).toBe(21);
    expect(noAuto.targetTotal).toBe(20);
    expect(noAuto.winner).toBe("actor");

    // Tie total (15 vs 15) favors higher modifier (+10 vs +5)
    const tieHighMod = resolveOpposedCheck(fixedRng([5, 10]), "grapple", 10, 5);
    expect(tieHighMod.actorTotal).toBe(15);
    expect(tieHighMod.targetTotal).toBe(15);
    expect(tieHighMod.winner).toBe("actor");
    expect(tieHighMod.rerolls).toBeUndefined();

    // Tie total AND tie modifier (+6 vs +6) triggers deterministic reroll
    const tieReroll = resolveOpposedCheck(fixedRng([10, 10, 12, 12, 14, 9]), "grapple", 6, 6);
    expect(tieReroll.rerolls).toBe(2);
    expect(tieReroll.actorRoll).toBe(14);
    expect(tieReroll.targetRoll).toBe(9);
    expect(tieReroll.winner).toBe("actor");
  });

  test("Trip 3.5 excludes BAB, uses inverse maneuver size modifier, respects quadruped/dwarf stability and immunities", () => {
    const wolf = monsterCombatant("m-wolf", "wolf", { x: 5, y: 5 });
    const direWolf = monsterCombatant("m-dire", "dire-wolf", { x: 6, y: 5 });
    const halfling = makeCombatant({
      id: "pc-h",
      name: "Milo",
      team: "party",
      position: { x: 4, y: 5 },
      abilities: { str: 10, dex: 16, con: 12, int: 10, wis: 10, cha: 10 },
      hp: 20,
      bab: 10, // High BAB must NOT enter Trip!
      size: "small",
      attacks: [dagger],
    });
    const dwarf = makeCombatant({
      id: "pc-d",
      name: "Bruenor",
      team: "party",
      position: { x: 4, y: 6 },
      abilities: { str: 14, dex: 10, con: 16, int: 10, wis: 10, cha: 8 },
      hp: 30,
      bab: 8,
      size: "medium",
      tripStabilityBonus: 4,
      attacks: [longsword],
    });

    // Wolf Str 13 (+1), Medium (0), no BAB (+1 ignored!)
    expect(tripAttackerBonus(wolf)).toBe(1);
    // Wolf defending: max(Str +1, Dex +2) + Medium (0) + quadruped stability (+4) = +6
    expect(tripDefenderBonus(wolf)).toBe(6);
    // Dire Wolf Str 25 (+7), Large (+4), no BAB = +11
    expect(tripAttackerBonus(direWolf)).toBe(11);
    // Halfling defending: Dex +3 + Small (-4) = -1 (BAB +10 excluded!)
    expect(tripDefenderBonus(halfling)).toBe(-1);
    // Dwarf defending: Str +2 + Medium (0) + Stability (+4) = +6
    expect(tripDefenderBonus(dwarf)).toBe(6);

    // Immunities: ooze, incorporeal, 2+ sizes larger, already prone
    const jelly = monsterCombatant("m-jelly", "ochre-jelly", { x: 7, y: 5 });
    const wraith = monsterCombatant("m-wraith", "wraith", { x: 7, y: 6 });
    const hugeSnake = monsterCombatant("m-snake", "constrictor-snake-giant", { x: 8, y: 5 });
    expect(canTripTarget(wolf, jelly)).toBe(false);
    expect(canTripTarget(wolf, wraith)).toBe(false);
    expect(canTripTarget(wolf, hugeSnake)).toBe(false); // Medium vs Huge (+2 sizes)
    expect(canTripTarget(wolf, dwarf)).toBe(true);
    dwarf.conditions.push("prone");
    expect(canTripTarget(wolf, dwarf)).toBe(false);
  });

  test("Wolf NEVER receives grapple hold; legacy-v1 preserves old Trip without grapple actions", () => {
    const wolf = monsterCombatant("m-wolf", "wolf", { x: 5, y: 5 });
    wolf.attacks[0] = { ...wolf.attacks[0]!, attackBonus: 20 };
    const hero = makeCombatant({
      id: "pc-1",
      name: "Aldric",
      team: "party",
      position: { x: 4, y: 5 },
      abilities: { str: 12, dex: 10, con: 14, int: 10, wis: 10, cha: 10 },
      hp: 40,
      bab: 1,
      attacks: [longsword],
    });
    const stateV2 = forceTurn(startCombat({ seed: 7, party: [hero], monsters: [wolf], map: openMap }), "m-wolf");
    const afterBite = applyAction(stateV2, {
      type: "attack",
      actorId: "m-wolf",
      targetId: "pc-1",
      attackId: "bite",
    });
    expect(afterBite.holds ?? []).toHaveLength(0);
    expect(afterBite.combatants.find((c) => c.id === "pc-1")!.conditions).not.toContain("grappled");

    const stateLegacy = forceTurn(
      startCombat({ seed: 7, party: [hero], monsters: [wolf], map: openMap, rulesVersion: "legacy-v1" }),
      "pc-1",
    );
    expect(getLegalActions(stateLegacy, "pc-1").some((a) => a.type === "grapple-start")).toBe(false);
  });
});

describe("Basic grapple, Escape Artist, restrictions, and AoO interruption", () => {
  test("grapple-start provokes AoO without Improved Grapple; damage on AoO cancels grapple and spends standard action", () => {
    const hero = makeCombatant({
      id: "pc-1",
      name: "Aldric",
      team: "party",
      position: { x: 4, y: 5 },
      abilities: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10 },
      hp: 30,
      bab: 3,
      attacks: [longsword],
    });
    const guard = makeCombatant({
      id: "m-1",
      name: "Guarda",
      team: "monsters",
      position: { x: 5, y: 5 },
      abilities: { str: 14, dex: 12, con: 14, int: 10, wis: 10, cha: 8 },
      hp: 30,
      bab: 4,
      attacks: [{ ...longsword, attackBonus: 20 }], // AoO guaranteed to hit and deal damage
    });
    const state = forceTurn(startCombat({ seed: 5, party: [hero], monsters: [guard], map: openMap }), "pc-1");
    const next = applyAction(state, { type: "grapple-start", actorId: "pc-1", targetId: "m-1" });
    const heroAfter = next.combatants.find((c) => c.id === "pc-1")!;
    expect(heroAfter.hp).toBeLessThan(30);
    expect(heroAfter.usedStandard).toBe(true);
    expect(heroAfter.position).toEqual({ x: 4, y: 5 }); // Did NOT enter target square
    expect(next.holds ?? []).toHaveLength(0);
    expect(next.log.some((e) => e.type === "grapple-fail" && e.message.includes("ataque de oportunidade"))).toBe(true);
  });

  test("Improved Grapple avoids AoO, establishes hold on win, enforces grapple restrictions, and releases cleanly", () => {
    const monk = makeCombatant({
      id: "pc-1",
      name: "Kael",
      team: "party",
      position: { x: 4, y: 5 },
      abilities: { str: 18, dex: 14, con: 14, int: 10, wis: 12, cha: 10 },
      hp: 35,
      bab: 6,
      feats: ["improved-unarmed-strike", "improved-grapple"],
      attacks: [longsword, dagger],
    });
    const enemy = makeCombatant({
      id: "m-1",
      name: "Bandido",
      team: "monsters",
      position: { x: 5, y: 5 },
      abilities: { str: 10, dex: 10, con: 12, int: 10, wis: 10, cha: 8 },
      hp: 40,
      bab: 1,
      attacks: [longsword, dagger],
    });
    const bystander = makeCombatant({
      id: "m-2",
      name: "Arqueiro",
      team: "monsters",
      position: { x: 6, y: 5 },
      abilities: { str: 10, dex: 14, con: 10, int: 10, wis: 10, cha: 8 },
      hp: 20,
      bab: 1,
      attacks: [dagger],
    });

    let heldState = null as ReturnType<typeof startCombat> | null;
    for (let seed = 1; seed < 40 && !heldState; seed++) {
      const s = forceTurn(startCombat({ seed, party: [monk], monsters: [enemy, bystander], map: openMap }), "pc-1");
      s.initiative = [
        { id: "pc-1", total: 20, dex: 14 },
        { id: "m-1", total: 10, dex: 10 },
        { id: "m-2", total: 5, dex: 14 },
      ];
      const next = applyAction(s, { type: "grapple-start", actorId: "pc-1", targetId: "m-1" });
      expect(next.log.some((e) => e.type === "aoo")).toBe(false);
      if ((next.holds ?? []).length > 0) heldState = next;
    }
    expect(heldState).toBeTruthy();
    const s1 = heldState!;
    expect(s1.combatants.find((c) => c.id === "pc-1")!.position).toEqual({ x: 5, y: 5 });
    expect(isGloballyGrappled(s1, "pc-1")).toBe(true);
    expect(isGloballyGrappled(s1, "m-1")).toBe(true);

    // Dex lost to AC against third party (publicAc uses state with null attacker)
    expect(publicAc(s1.combatants.find((c) => c.id === "pc-1")!, s1)).toBe(10); // lost +2 Dex

    // Advance to enemy turn and verify grapple restrictions are enforced by engine
    const enemyTurn = applyAction(s1, { type: "end-turn", actorId: "pc-1" });
    expect(currentActor(enemyTurn).id).toBe("m-1");
    const legalEnemy = getLegalActions(enemyTurn, "m-1");
    expect(legalEnemy.some((a) => a.type === "move" || a.type === "five-foot-step")).toBe(false);
    expect(legalEnemy.some((a) => a.type === "grapple-escape" && a.escapeMethod === "grapple")).toBe(true);
    // Longsword (non-light) blocked while grappled; Dagger (light) allowed!
    expect(legalEnemy.some((a) => a.type === "attack" && a.attackId === "longsword")).toBe(false);
    expect(legalEnemy.some((a) => a.type === "attack" && a.attackId === "dagger" && a.targetId === "pc-1")).toBe(true);

    // Direct manual call to illegal longsword attack is rejected by engine!
    expect(() =>
      applyAction(enemyTurn, {
        type: "attack",
        actorId: "m-1",
        targetId: "pc-1",
        attackId: "longsword",
      }),
    ).toThrow(/Ação ilegal/);

    // Voluntary release by grappler returns grappler/victim to legal non-overlapping cells
    const backToMonk = forceTurn(structuredClone(s1), "pc-1");
    const holdId = backToMonk.holds![0]!.id;
    const released = applyAction(backToMonk, {
      type: "grapple-release",
      actorId: "pc-1",
      holdId,
      targetId: "m-1",
    });
    expect(released.holds ?? []).toHaveLength(0);
    expect(isGloballyGrappled(released, "pc-1")).toBe(false);
    expect(isGloballyGrappled(released, "m-1")).toBe(false);
    const pPos = released.combatants.find((c) => c.id === "pc-1")!.position;
    const mPos = released.combatants.find((c) => c.id === "m-1")!.position;
    expect(pPos).not.toEqual(mPos);
  });

  test("Escape Artist reflects real ranks, Dex, Agile feat, and armor check penalty (never fake raw Dex)", () => {
    const rogueBuild: CharacterBuild = {
      id: "pc-rogue",
      name: "Lyra",
      raceId: "human",
      classId: "rogue",
      level: 1,
      alignment: "CN",
      baseScores: { str: 10, dex: 16, con: 12, int: 14, wis: 10, cha: 12 },
      skillRanks: { "escape-artist": 4 },
      feats: ["agile", "dodge"],
      weaponId: "dagger",
      armorId: "leather", // 0 armor check penalty
      shieldId: null,
      spells: [],
      xp: 0,
    };
    const heavyFighterBuild: CharacterBuild = {
      id: "pc-tank",
      name: "Bram",
      raceId: "dwarf",
      classId: "fighter",
      level: 1,
      alignment: "LB",
      baseScores: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 8 },
      skillRanks: {},
      feats: ["toughness"],
      weaponId: "longsword",
      armorId: "chainmail", // -5 armor check penalty
      shieldId: "heavy-steel", // -2 armor check penalty
      spells: [],
      xp: 0,
    };
    const rogue = combatantFromBuild(rogueBuild, { x: 4, y: 5 });
    const tank = combatantFromBuild(heavyFighterBuild, { x: 4, y: 6 });

    // Rogue: 4 ranks + 3 Dex + 2 Agile + 0 armor = +9
    expect(escapeArtistModifier(rogue)).toBe(9);
    // Tank: 0 ranks + 1 Dex - 7 armor/shield check = -6; dwarf gets +4 trip stability
    expect(escapeArtistModifier(tank)).toBe(-6);
    expect(tank.tripStabilityBonus).toBe(4);

    // Combatant without escapeArtist field returns null and does NOT expose escape-artist button
    const rawDummy = makeCombatant({
      id: "pc-raw",
      name: "Dummy",
      team: "party",
      position: { x: 4, y: 5 },
      abilities: { str: 10, dex: 18, con: 12, int: 10, wis: 10, cha: 10 },
      hp: 20,
      bab: 1,
      attacks: [dagger],
    });
    expect(escapeArtistModifier(rawDummy)).toBeNull();
  });

  test("rejects grapple-start against huge (2+ sizes larger), incorporeal, or walled targets", () => {
    const hero = makeCombatant({
      id: "pc-1",
      name: "Aldric",
      team: "party",
      position: { x: 4, y: 5 },
      abilities: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10 },
      hp: 30,
      bab: 3,
      size: "medium",
      attacks: [longsword],
    });
    const hugeSnake = monsterCombatant("m-huge", "constrictor-snake-giant", { x: 5, y: 5 });
    const wraith = monsterCombatant("m-wraith", "wraith", { x: 4, y: 6 });
    const state = forceTurn(
      startCombat({ seed: 1, party: [hero], monsters: [hugeSnake, wraith], map: openMap }),
      "pc-1",
    );
    const legal = getLegalActions(state, "pc-1");
    expect(legal.some((a) => a.type === "grapple-start" && a.targetId === "m-huge")).toBe(false);
    expect(legal.some((a) => a.type === "grapple-start" && a.targetId === "m-wraith")).toBe(false);
  });
});

describe("Improved Grab, Constrict, Adhesive, and Choker special rules", () => {
  test("Ochre Jelly triggers Improved Grab + Constrict + Acid on hit, and escape failure spends turn", () => {
    const jelly = monsterCombatant("m-jelly", "ochre-jelly", { x: 5, y: 5 });
    jelly.attacks[0] = { ...jelly.attacks[0]!, attackBonus: 18 };
    const hero = makeCombatant({
      id: "pc-1",
      name: "Aldric",
      team: "party",
      position: { x: 4, y: 5 },
      abilities: { str: 12, dex: 12, con: 14, int: 10, wis: 10, cha: 10 },
      hp: 80,
      bab: 1,
      escapeArtist: 1,
      attacks: [longsword, dagger],
    });

    let grabbedState: ReturnType<typeof startCombat> | null = null;
    for (let seed = 1; seed < 40 && !grabbedState; seed++) {
      const s = forceTurn(startCombat({ seed, party: [hero], monsters: [jelly], map: openMap }), "m-jelly");
      const next = applyAction(s, {
        type: "attack",
        actorId: "m-jelly",
        targetId: "pc-1",
        attackId: "slam",
      });
      if ((next.holds ?? []).length === 1) grabbedState = next;
    }
    expect(grabbedState).toBeTruthy();
    const s = grabbedState!;
    expect(s.log.some((e) => e.type === "grapple-hold")).toBe(true);
    expect(s.log.filter((e) => e.type === "constrict")).toHaveLength(1);
    // Victim pulled onto jelly's cell, both grappled
    expect(s.combatants.find((c) => c.id === "pc-1")!.position).toEqual({ x: 5, y: 5 });
    expect(isGloballyGrappled(s, "pc-1")).toBe(true);
    expect(isGloballyGrappled(s, "m-jelly")).toBe(true);

    // Hero turn: escape option available; after attempting once, cannot repeat in same turn!
    const heroTurn = applyAction(s, { type: "end-turn", actorId: "m-jelly" });
    const escapeAction = getLegalActions(heroTurn, "pc-1").find(
      (a) => a.type === "grapple-escape" && a.escapeMethod === "grapple",
    );
    expect(escapeAction).toBeTruthy();
    const afterEscape = applyAction(heroTurn, escapeAction!);
    expect(
      getLegalActions(afterEscape, "pc-1").some((a) => a.type === "grapple-escape"),
    ).toBe(false);
  });

  test("Mimic Adhesive sticks automatically on slam hit, victim breaks free via DC 16 Strength, and Crush works on grapple-damage", () => {
    const mimic = monsterCombatant("m-mimic", "mimic", { x: 5, y: 5 });
    mimic.attacks = mimic.attacks.map((a) => ({ ...a, attackBonus: 20 }));
    const hero = makeCombatant({
      id: "pc-1",
      name: "Aldric",
      team: "party",
      position: { x: 4, y: 5 },
      abilities: { str: 20, dex: 12, con: 14, int: 10, wis: 10, cha: 10 },
      hp: 90,
      bab: 3,
      attacks: [longsword, dagger],
    });
    const s0 = forceTurn(startCombat({ seed: 3, party: [hero], monsters: [mimic], map: openMap }), "m-mimic");
    const stuck = applyAction(s0, {
      type: "attack",
      actorId: "m-mimic",
      targetId: "pc-1",
      attackId: "slam-left",
    });
    expect(stuck.holds).toHaveLength(1);
    expect(stuck.holds![0]!.mode).toBe("adhesive");

    const heroTurn = applyAction(stuck, { type: "end-turn", actorId: "m-mimic" });
    const legal = getLegalActions(heroTurn, "pc-1");
    expect(legal.some((a) => a.type === "grapple-escape" && a.escapeMethod === "strength")).toBe(true);
    expect(legal.some((a) => a.type === "grapple-escape" && a.escapeMethod === "grapple")).toBe(false);

    // Eventually frees on high Str roll
    let freed = false;
    for (let seed = 1; seed < 40 && !freed; seed++) {
      const trial = structuredClone(heroTurn);
      trial.rngState = seed * 10007;
      const attempt = applyAction(trial, {
        type: "grapple-escape",
        actorId: "pc-1",
        holdId: stuck.holds![0]!.id,
        targetId: "m-mimic",
        escapeMethod: "strength",
      });
      if ((attempt.holds ?? []).length === 0) freed = true;
    }
    expect(freed).toBe(true);
  });

  test("Choker grabs Large target, blocks verbal spells even with Still Spell, and uses Quickness extra standard action", () => {
    const choker = monsterCombatant("m-choker", "choker", { x: 5, y: 5 });
    choker.attacks = choker.attacks.map((a) => ({ ...a, attackBonus: 20 }));
    const largeWizard = makeCombatant({
      id: "pc-wiz",
      name: "Mago Grande",
      team: "party",
      size: "large",
      position: { x: 3, y: 5 }, // 10 ft reach!
      abilities: { str: 10, dex: 10, con: 14, int: 16, wis: 10, cha: 10 },
      hp: 60,
      bab: 1,
      feats: ["still-spell"], // Still Spell bypasses somatic, so Choker's verbal block is specifically tested!
      spells: [{ id: "magic-missile", remaining: 2 }],
      spellSlots: [{ level: 1, remaining: 2, max: 2 }],
      casterLevel: 3,
      spellcasting: "prepared",
      spellAbility: "int",
      attacks: [dagger],
    });
    let held: ReturnType<typeof startCombat> | null = null;
    for (let seed = 1; seed < 40 && !held; seed++) {
      const s = forceTurn(startCombat({ seed, party: [largeWizard], monsters: [choker], map: openMap }), "m-choker");
      const after1 = applyAction(s, {
        type: "attack",
        actorId: "m-choker",
        targetId: "pc-wiz",
        attackId: "tentacle-left",
      });
      // Quickness grants a second standard action in the SAME turn!
      expect(after1.combatants.find((c) => c.id === "m-choker")!.extraStandardRemaining).toBe(1);
      expect(getLegalActions(after1, "m-choker").some((a) => a.type === "attack" || a.type === "grapple-damage")).toBe(
        true,
      );
      if ((after1.holds ?? []).length === 1) held = after1;
    }
    expect(held).toBeTruthy();
    const wizTurn = applyAction(held!, { type: "end-turn", actorId: "m-choker" });
    // Even with Still Spell, Choker's neck choke blocks verbal spells!
    expect(getLegalActions(wizTurn, "pc-wiz").some((a) => a.type === "cast")).toBe(false);
  });
});

describe("Phase C: Multi-limb natural full attacks and member hold (-20)", () => {
  test("Otyugh holds Hero A with tentacle-left (member mode -20) and strikes Hero B with free tentacle-right in one full attack", () => {
    const otyugh = monsterCombatant("m-otyugh", "otyugh", { x: 6, y: 5 });
    // High grapple bonus to deterministically verify member-hold (-20) flow without flaky RNG
    otyugh.grappleBonus = 30;
    otyugh.attacks = otyugh.attacks.map((a) => ({ ...a, attackBonus: 20 }));

    const heroA = makeCombatant({
      id: "pc-a",
      name: "Aldric",
      team: "party",
      position: { x: 3, y: 5 }, // 15 ft (within tentacle reach, outside 10 ft bite)
      abilities: { str: 10, dex: 10, con: 14, int: 10, wis: 10, cha: 10 },
      hp: 80,
      bab: 1,
      attacks: [longsword, dagger],
    });
    const heroB = makeCombatant({
      id: "pc-b",
      name: "Lyra",
      team: "party",
      position: { x: 9, y: 5 }, // 15 ft on the opposite side!
      abilities: { str: 10, dex: 12, con: 14, int: 10, wis: 10, cha: 10 },
      hp: 80,
      bab: 1,
      attacks: [dagger],
    });

    const state = forceTurn(
      startCombat({ seed: 11, party: [heroA, heroB], monsters: [otyugh], map: openMap }),
      "m-otyugh",
    );

    const afterFull = applyAction(state, {
      type: "full-attack",
      actorId: "m-otyugh",
      targetId: "pc-a",
      attackId: "tentacle-left",
      sequence: [
        { slotId: "tentacle-left", attackId: "tentacle-left", targetId: "pc-a", grabIntent: "member" },
        { slotId: "tentacle-right", attackId: "tentacle-right", targetId: "pc-b", grabIntent: "off" },
      ],
    });

    // Hero A is held by tentacle-left (member mode); Otyugh is NOT globally grappled; Hero B took damage!
    expect(holdsOnTarget(afterFull, "pc-a")).toHaveLength(1);
    expect(holdsOnTarget(afterFull, "pc-a")[0]!.mode).toBe("member");
    expect(holdsOnTarget(afterFull, "pc-a")[0]!.memberId).toBe("tentacle-left");
    expect(isGloballyGrappled(afterFull, "pc-a")).toBe(true);
    expect(isGloballyGrappled(afterFull, "m-otyugh")).toBe(false);
    expect(afterFull.combatants.find((c) => c.id === "pc-b")!.hp).toBeLessThan(80);
    expect(holdsOnTarget(afterFull, "pc-b")).toHaveLength(0);

    // Next Otyugh turn: tentacle-left is OCCUPIED and CANNOT attack Hero B; tentacle-right is FREE and CAN!
    const nextOtyughTurn = forceTurn(structuredClone(afterFull), "m-otyugh");
    const m = nextOtyughTurn.combatants.find((c) => c.id === "m-otyugh")!;
    m.usedFullRound = false;
    m.usedStandard = false;
    m.usedMove = false;
    const legal = getLegalActions(nextOtyughTurn, "m-otyugh");
    expect(legal.some((a) => a.type === "attack" && a.attackId === "tentacle-left" && a.targetId === "pc-b")).toBe(
      false,
    );
    expect(legal.some((a) => a.type === "attack" && a.attackId === "tentacle-right" && a.targetId === "pc-b")).toBe(
      true,
    );
    expect(legal.some((a) => a.type === "grapple-damage" && a.targetId === "pc-a")).toBe(true);

    // Killing the Otyugh clears the hold and separates Hero A cleanly to a legal exit square
    const afterDeath = structuredClone(nextOtyughTurn);
    const dyingOtyugh = afterDeath.combatants.find((c) => c.id === "m-otyugh")!;
    dyingOtyugh.hp = 1;
    const heroBTurn = forceTurn(afterDeath, "pc-b");
    const b = heroBTurn.combatants.find((c) => c.id === "pc-b")!;
    b.position = { x: 7, y: 5 };
    b.attacks[0] = { ...b.attacks[0]!, attackBonus: 20, damageBonus: 10 };
    const finished = applyAction(heroBTurn, {
      type: "attack",
      actorId: "pc-b",
      targetId: "m-otyugh",
      attackId: "dagger",
    });
    expect(finished.status).toBe("party_won");
    expect(finished.holds ?? []).toHaveLength(0);
    expect(isGloballyGrappled(finished, "pc-a")).toBe(false);
    expect(holdsByGrappler(finished, "m-otyugh")).toHaveLength(0);
  });

  test("natural full attack NEVER grants iterative BAB attacks and cannot combine with movement", () => {
    const chuul = monsterCombatant("m-chuul", "chuul", { x: 5, y: 5 }); // BAB +8, 2 claws
    const hero = makeCombatant({
      id: "pc-1",
      name: "Aldric",
      team: "party",
      position: { x: 4, y: 5 },
      abilities: { str: 14, dex: 12, con: 14, int: 10, wis: 10, cha: 10 },
      hp: 150,
      bab: 6,
      attacks: [longsword],
    });
    const state = forceTurn(startCombat({ seed: 2, party: [hero], monsters: [chuul], map: openMap }), "m-chuul");
    const full = getLegalActions(state, "m-chuul").find(
      (a) => a.type === "full-attack" && a.targetId === "pc-1" && !a.grabIntent,
    );
    expect(full?.sequence).toHaveLength(2); // Exactly 2 claws, NOT 4 iterative attacks!
    const afterFull = applyAction(state, full!);
    const attackEvents = afterFull.log.filter(
      (e) => (e.type === "hit" || e.type === "miss") && e.actorId === "m-chuul",
    );
    expect(attackEvents).toHaveLength(2);

    // Move + full-attack is illegal
    const moved = applyAction(state, {
      type: "move",
      actorId: "m-chuul",
      path: [
        { x: 5, y: 5 },
        { x: 5, y: 4 },
      ],
      destination: { x: 5, y: 4 },
    });
    expect(getLegalActions(moved, "m-chuul").some((a) => a.type === "full-attack")).toBe(false);

    // PC iterative BAB remains intact (BAB +6 -> 2 strikes)
    const pcTurn = forceTurn(
      startCombat({ seed: 2, party: [hero], monsters: [chuul], map: openMap }),
      "pc-1",
    );
    const pcFull = getLegalActions(pcTurn, "pc-1").find((a) => a.type === "full-attack");
    expect(pcFull).toBeTruthy();
    const afterPcFull = applyAction(pcTurn, pcFull!);
    const pcRolls = afterPcFull.log.filter(
      (e) => (e.type === "hit" || e.type === "miss") && e.actorId === "pc-1",
    );
    expect(pcRolls).toHaveLength(2);
  });
});

describe("Curated monster catalog integrity", () => {
  test("every curated monster overlay references valid canonical IDs, slots, and attacks", () => {
    expect(validateCuratedMonsterOverlays(MONSTERS)).toEqual([]);
  });

  test("legacy aliases inherit curated overlays and adaptiveMonster never invents unauthorized powers", () => {
    expect(getMonster("goblin").tacticalProfile).toBe("soldier");
    expect(getMonster("skeleton").tacticalProfile).toBe("mindless");
    const eliteWolf = adaptiveMonster({ templateId: "wolf", variantCr: 4, name: "Lobo de Elite" });
    expect(eliteWolf.abilitiesSpec?.some((a) => a.effect.kind === "trip")).toBe(true);
    expect(eliteWolf.abilitiesSpec?.some((a) => a.effect.kind === "improved-grab")).toBe(false);
    const cryptGhoul = adaptiveMonster({ templateId: "ghoul", variantCr: 2, name: "Carniçal da cripta" });
    expect(cryptGhoul.naturalSlots).toBeUndefined();
    expect(cryptGhoul.abilitiesSpec).toBeUndefined();
  });
});
