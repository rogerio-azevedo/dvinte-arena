import { describe, expect, test } from "vitest";
import { getMonster } from "@/lib/data/srd";
import { combatantFromBuild, summarizeBuild } from "@/lib/game/build-character";
import { DEFAULT_CAMPAIGN_SETTINGS } from "@/lib/campaign/adaptive";
import {
  advanceJourneyEncounter,
  advanceJourneyScene,
  chooseJourneyOption,
  startJourneyEncounter,
} from "@/lib/campaign/journey";
import {
  CRYPT_STAIR_TRAP,
  getExplorationContext,
  getExplorationJournal,
  resolveExplorationCheck,
  resolveExplorationTrap,
} from "@/lib/campaign/exploration";
import {
  configureCampaign,
  createInitialCampaignSave,
  finishChapterScreen,
  openChapterIntro,
  parseCampaignSave,
  startChapterCombat,
  updateActiveCombat,
} from "@/lib/campaign/storage";
import { FIRST_CHAPTER_ID } from "@/lib/campaign/valdoria";
import {
  applyReflexDamageWithEvasion,
  canUseEvasion,
  effectiveSaveBreakdown,
  estimateSavingThrowFailureProbability,
  resolveSavingThrow,
} from "./checks";
import { applyAction, startCombat } from "./combat/engine";
import { makeCombatant } from "./combat/factory";
import { createRng } from "./dice";
import type { CampaignSaveV1 } from "@/lib/campaign/types";
import type { ArenaMap, CharacterBuild, CombatState } from "./types";

const openMap: ArenaMap = { width: 12, height: 10, walls: [] };

function makeHeroBuild(overrides: Partial<CharacterBuild> = {}): CharacterBuild {
  return {
    id: "hero-1",
    name: "Aelin",
    raceId: "human",
    classId: "fighter",
    level: 3,
    alignment: "NB",
    baseScores: { str: 14, dex: 14, con: 14, int: 12, wis: 12, cha: 14 },
    skillRanks: { heal: 5, "disable-device": 4, search: 4 },
    feats: [],
    weaponId: "longsword",
    armorId: "studded-leather",
    shieldId: null,
    spells: [],
    xp: 3000,
    ...overrides,
  };
}

describe("D&D 3.5 Saving Throws & Dynamic Modifiers (checks-v3)", () => {

  test("save probability is deterministic, respects immunity, and keeps natural-roll bounds", () => {
    const hero = combatantFromBuild(makeHeroBuild(), { x: 2, y: 2 });
    const bonus = effectiveSaveBreakdown(hero, "fort").total;
    expect(estimateSavingThrowFailureProbability(hero, "fort", bonus + 11)).toBe(0.5);
    expect(estimateSavingThrowFailureProbability(hero, "fort", bonus - 100)).toBe(0.05);
    expect(estimateSavingThrowFailureProbability(hero, "fort", bonus + 100)).toBe(0.95);
    expect(estimateSavingThrowFailureProbability(hero, "fort", bonus - 100, {}, { naturalAuto: false })).toBe(0);
    const elf = combatantFromBuild(makeHeroBuild({ raceId: "elf" }), { x: 2, y: 2 });
    const before = JSON.stringify(elf);
    expect(estimateSavingThrowFailureProbability(elf, "will", 200, { descriptor: "sleep" })).toBe(0);
    expect(JSON.stringify(elf)).toBe(before);
  });

  test("natural 1 always fails and natural 20 always succeeds on saving throws", () => {
    const hero = combatantFromBuild(makeHeroBuild(), { x: 2, y: 2 });
    hero.saves.ref = 30;
    let sawNat1 = false;
    for (let seed = 1; seed <= 500; seed++) {
      const res = resolveSavingThrow(createRng(seed), hero, "ref", 5, {}, { naturalAuto: true, rulesVersion: "checks-v3" });
      if (res.roll === 1) {
        expect(res.passed).toBe(false);
        expect(res.natural).toBe(1);
        expect(res.outcome.status).toBe("fail");
        sawNat1 = true;
        break;
      }
    }
    expect(sawNat1).toBe(true);

    hero.saves.ref = -5;
    let sawNat20 = false;
    for (let seed = 1; seed <= 500; seed++) {
      const res = resolveSavingThrow(createRng(seed), hero, "ref", 40, {}, { naturalAuto: true, rulesVersion: "checks-v3" });
      if (res.roll === 20) {
        expect(res.passed).toBe(true);
        expect(res.natural).toBe(20);
        expect(res.outcome.status).toBe("success");
        sawNat20 = true;
        break;
      }
    }
    expect(sawNat20).toBe(true);
  });

  test("unifies Paladin Divine Grace across summarizeBuild and combatantFromBuild", () => {
    const paladinBuild = makeHeroBuild({
      id: "pal-1",
      name: "Sir Cedric",
      classId: "paladin",
      alignment: "LB",
      level: 2,
      baseScores: { str: 14, dex: 10, con: 14, int: 10, wis: 12, cha: 16 },
    });
    const summary = summarizeBuild(paladinBuild);
    const combatant = combatantFromBuild(paladinBuild, { x: 1, y: 1 });
    expect(summary.saveParts.will.some((p) => p.label === "Graça Divina" && p.value === 3)).toBe(true);
    expect(combatant.saves).toEqual(summary.saves);
    expect(summary.saves.will).toBe(0 + 1 + 3);
  });

  test("applies dynamic Rage, Fatigued, Entangled, Fear, Racial traits, and Trap Sense", () => {
    const barb = combatantFromBuild(
      makeHeroBuild({ id: "b1", classId: "barbarian", raceId: "dwarf", alignment: "CN", level: 3 }),
      { x: 1, y: 1 },
    );
    const baseFort = effectiveSaveBreakdown(barb, "fort").total;
    const baseWill = effectiveSaveBreakdown(barb, "will").total;
    const baseRef = effectiveSaveBreakdown(barb, "ref").total;

    barb.conditions.push("raging");
    expect(effectiveSaveBreakdown(barb, "fort").total).toBe(baseFort + 2);
    expect(effectiveSaveBreakdown(barb, "will").total).toBe(baseWill + 2);
    // Dwarf +2 vs spell and poison
    expect(effectiveSaveBreakdown(barb, "will", { source: "spell" }).total).toBe(baseWill + 4);
    expect(effectiveSaveBreakdown(barb, "fort", { source: "poison" }).total).toBe(baseFort + 4);
    // Barbarian lvl 3 Trap Sense +1 Ref vs traps
    expect(effectiveSaveBreakdown(barb, "ref", { source: "trap" }).total).toBe(baseRef + 1);

    barb.conditions = ["fatigued", "entangled", "shaken"];
    // fatigued -1 Ref, entangled -2 Ref, shaken -2 all
    expect(effectiveSaveBreakdown(barb, "ref").total).toBe(baseRef - 5);
  });

  test("Trap Sense stacks actual Rogue and Barbarian levels, never total character level", () => {
    const rookie = combatantFromBuild(makeHeroBuild({
      classId: "rogue", level: 9,
      classes: [{ classId: "rogue", level: 1 }, { classId: "fighter", level: 8 }],
    }), { x: 1, y: 1 });
    expect(rookie.trapSenseBonus).toBe(0);
    expect(effectiveSaveBreakdown(rookie, "ref", { source: "trap" }).total)
      .toBe(effectiveSaveBreakdown(rookie, "ref").total);
    const multiclass = combatantFromBuild(makeHeroBuild({
      classId: "fighter", level: 9, alignment: "CN",
      classes: [{ classId: "fighter", level: 3 }, { classId: "rogue", level: 3 }, { classId: "barbarian", level: 3 }],
    }), { x: 1, y: 1 });
    expect(multiclass.trapSenseBonus).toBe(2);
    const unscoped = effectiveSaveBreakdown(multiclass, "ref");
    const scoped = effectiveSaveBreakdown(multiclass, "ref", { source: "trap" });
    expect(scoped.total).toBe(unscoped.total + 2);
    expect(scoped.modifiers).toContainEqual({ label: "Sentir Armadilhas", value: 2 });
    expect(effectiveSaveBreakdown(multiclass, "fort", { source: "trap" }).total)
      .toBe(effectiveSaveBreakdown(multiclass, "fort").total);
  });

  test("Evasion works in light/no armor only, fails when helpless or in medium/heavy armor, and Improved Evasion halves on fail", () => {
    const rogueLight = combatantFromBuild(
      makeHeroBuild({ classId: "rogue", level: 2, armorId: "studded-leather" }),
      { x: 1, y: 1 },
    );
    expect(canUseEvasion(rogueLight)).toBe(true);
    expect(applyReflexDamageWithEvasion(12, true, rogueLight, true)).toEqual({
      damage: 0,
      evasionApplied: "evasion",
    });

    const rogueHeavy = combatantFromBuild(
      makeHeroBuild({ classId: "rogue", level: 2, armorId: "chainmail" }),
      { x: 1, y: 1 },
    );
    expect(canUseEvasion(rogueHeavy)).toBe(false);
    expect(applyReflexDamageWithEvasion(12, true, rogueHeavy, true)).toEqual({ damage: 6 });

    rogueLight.conditions.push("paralyzed");
    expect(canUseEvasion(rogueLight)).toBe(false);

    const rogue10 = combatantFromBuild(
      makeHeroBuild({ classId: "rogue", level: 10, armorId: "leather" }),
      { x: 1, y: 1 },
    );
    expect(applyReflexDamageWithEvasion(13, false, rogue10, true)).toEqual({
      damage: 6,
      evasionApplied: "improved-evasion",
    });
  });
});

describe("Spell fixes & Racial immunities in checks-v3", () => {
  test("inflict-light-wounds resolves Will save BEFORE applying damage so a low-HP target that saves survives", () => {
    let verified = false;
    for (let seed = 1; seed <= 100 && !verified; seed++) {
      const cleric = makeCombatant({
        id: "clr",
        name: "Clérigo",
        team: "party",
        position: { x: 2, y: 5 },
        abilities: { str: 18, dex: 10, con: 12, int: 10, wis: 14, cha: 10 },
        hp: 20,
        bab: 6,
        spells: [{ id: "inflict-light-wounds", remaining: 1 }],
        spellSlots: [{ level: 1, remaining: 1, max: 1 }],
        casterLevel: 5,
        attacks: [],
      });
      cleric.spellcasting = "prepared";
      cleric.spellAbility = "wis";

      const foe = makeCombatant({
        id: "foe",
        name: "Goblin",
        team: "monsters",
        kind: "monster",
        position: { x: 3, y: 5 },
        abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
        hp: 6,
        bab: 0,
        attacks: [],
      });
      foe.saves.will = 30; // passes unless nat 1

      const state = startCombat({ seed, party: [cleric], monsters: [foe], map: openMap, rulesVersion: "checks-v3" });
      state.initiative = [
        { id: "clr", total: 20, dex: 10 },
        { id: "foe", total: 1, dex: 10 },
      ];
      state.turnIndex = 0;

      const next = applyAction(state, {
        type: "cast",
        actorId: "clr",
        spellId: "inflict-light-wounds",
        targetId: "foe",
      });
      const saveEvt = next.log.find((e) => e.type === "save" && e.targetId === "foe");
      const dmgEvt = next.log.find((e) => e.type === "damage" && e.targetId === "foe");
      if (!saveEvt || saveEvt.check?.status !== "success" || !dmgEvt || (dmgEvt.total ?? 0) < 7) continue;

      // Full damage >= 7 would have killed a 6 HP monster, but half damage <= 6 keeps it alive or accurately computed!
      const afterFoe = next.combatants.find((c) => c.id === "foe")!;
      if (Math.floor((dmgEvt.total ?? 0) / 2) < 6) {
        expect(afterFoe.hp).toBe(6 - Math.floor((dmgEvt.total ?? 0) / 2));
        expect(afterFoe.conditions).not.toContain("dead");
        verified = true;
      }
    }
    expect(verified).toBe(true);
  });

  test("Elf is immune to sleep spell in checks-v3 and consumes zero save RNG", () => {
    const wizard = makeCombatant({
      id: "wiz",
      name: "Mago",
      team: "monsters",
      kind: "monster",
      position: { x: 2, y: 5 },
      abilities: { str: 10, dex: 10, con: 10, int: 16, wis: 10, cha: 10 },
      hp: 15,
      bab: 1,
      spells: [{ id: "sleep", remaining: 1 }],
      spellSlots: [{ level: 1, remaining: 1, max: 1 }],
      casterLevel: 1,
      attacks: [],
    });
    wizard.spellcasting = "prepared";
    wizard.spellAbility = "int";

    const elf = combatantFromBuild(
      makeHeroBuild({ id: "elf-1", name: "Lyra", raceId: "elf", classId: "rogue", level: 1 }),
      { x: 5, y: 5 },
    );
    const state = startCombat({ seed: 12, party: [elf], monsters: [wizard], map: openMap, rulesVersion: "checks-v3" });
    state.initiative = [
      { id: "wiz", total: 20, dex: 10 },
      { id: "elf-1", total: 5, dex: 14 },
    ];
    state.turnIndex = 0;
    const rngBefore = state.rngState;
    const next = applyAction(state, { type: "cast", actorId: "wiz", spellId: "sleep", targetId: "elf-1" });
    const afterElf = next.combatants.find((c) => c.id === "elf-1")!;
    expect(afterElf.conditions).not.toContain("sleeping");
    const immuneLog = next.log.find((e) => e.type === "save" && e.targetId === "elf-1");
    expect(immuneLog?.check?.status).toBe("immune");
    expect(next.rngState).toBe(rngBefore);
  });

  test("Fireball in checks-v3 rolls base damage once and applies Rogue Evasion cleanly", () => {
    const wizard = makeCombatant({
      id: "wiz",
      name: "Mago",
      team: "monsters",
      kind: "monster",
      position: { x: 1, y: 5 },
      abilities: { str: 10, dex: 10, con: 10, int: 16, wis: 10, cha: 10 },
      hp: 30,
      bab: 2,
      spells: [{ id: "fireball", remaining: 1 }],
      spellSlots: [{ level: 3, remaining: 1, max: 1 }],
      casterLevel: 5,
      attacks: [],
    });
    wizard.spellcasting = "prepared";
    wizard.spellAbility = "int";

    const fighterA = combatantFromBuild(makeHeroBuild({ id: "f1", name: "F1", level: 5 }), { x: 6, y: 5 });
    const fighterB = combatantFromBuild(makeHeroBuild({ id: "f2", name: "F2", level: 5 }), { x: 7, y: 5 });
    const rogue = combatantFromBuild(
      makeHeroBuild({ id: "r1", name: "Milo", classId: "rogue", level: 5, armorId: "leather" }),
      { x: 6, y: 6 },
    );
    fighterA.saves.ref = -20;
    fighterB.saves.ref = -20;
    rogue.saves.ref = 40;

    let verified = false;
    for (let seed = 1; seed <= 50 && !verified; seed++) {
      const state = startCombat({
        seed,
        party: [fighterA, fighterB, rogue],
        monsters: [wizard],
        map: openMap,
        rulesVersion: "checks-v3",
      });
      state.initiative = [
        { id: "wiz", total: 20, dex: 10 },
        { id: "f1", total: 10, dex: 10 },
        { id: "f2", total: 9, dex: 10 },
        { id: "r1", total: 8, dex: 14 },
      ];
      state.turnIndex = 0;

      const next = applyAction(state, { type: "cast", actorId: "wiz", spellId: "fireball", targetId: "f1" });
      const dmgA = next.log.find((e) => e.type === "damage" && e.targetId === "f1");
      const dmgB = next.log.find((e) => e.type === "damage" && e.targetId === "f2");
      const dmgR = next.log.find((e) => e.type === "damage" && e.targetId === "r1");
      const saveA = next.log.find((e) => e.type === "save" && e.targetId === "f1");
      const saveB = next.log.find((e) => e.type === "save" && e.targetId === "f2");
      const saveR = next.log.find((e) => e.type === "save" && e.targetId === "r1");
      if (saveA?.check?.status === "fail" && saveB?.check?.status === "fail" && saveR?.check?.status === "success") {
        // Both failed fighters took the exact same single base damage roll!
        expect(dmgA?.dealt).toBe(dmgB?.dealt);
        expect(dmgA?.dealt).toBeGreaterThan(0);
        // Rogue with Evasion in light armor took 0 damage on passed Reflex!
        expect(dmgR?.dealt).toBe(0);
        verified = true;
      }
    }
    expect(verified).toBe(true);
  });
});

describe("Dying (10%) & Heal CD 15 Stabilization (checks-v3 vs tactics-v2)", () => {
  test("dying hero in checks-v3 uses 10% d100 roll and emits structured CheckOutcome", () => {
    let sawStabilize = false;
    let sawBleed = false;
    for (let seed = 1; seed <= 120 && (!sawStabilize || !sawBleed); seed++) {
      const hero = combatantFromBuild(makeHeroBuild({ id: "h1", name: "Aldric" }), { x: 2, y: 2 });
      const ally = combatantFromBuild(makeHeroBuild({ id: "h2", name: "Lyra" }), { x: 3, y: 2 });
      const gob = makeCombatant({
        id: "m1",
        name: "Goblin",
        team: "monsters",
        kind: "monster",
        position: { x: 9, y: 9 },
        abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
        hp: 10,
        bab: 1,
        attacks: [],
      });
      const state = startCombat({ seed, party: [hero, ally], monsters: [gob], map: openMap, rulesVersion: "checks-v3" });
      state.initiative = [
        { id: "h2", total: 20, dex: 12 },
        { id: "h1", total: 15, dex: 12 },
        { id: "m1", total: 5, dex: 10 },
      ];
      state.turnIndex = 0;
      const h1 = state.combatants.find((c) => c.id === "h1")!;
      h1.hp = -3;
      h1.conditions = ["dying", "unconscious"];

      const next = applyAction(state, { type: "end-turn", actorId: "h2" });
      const stab = next.log.find((e) => e.type === "stabilize" && e.actorId === "h1");
      const bleed = next.log.find((e) => e.type === "dying" && e.actorId === "h1");
      if (stab) {
        expect(stab.dice).toEqual([{ sides: 100, value: stab.total }]);
        expect(stab.total).toBeLessThanOrEqual(10);
        expect(stab.check?.subkind).toBe("dying-stabilize");
        expect(next.combatants.find((c) => c.id === "h1")!.conditions).toContain("stable");
        sawStabilize = true;
      }
      if (bleed) {
        expect(bleed.dice?.[0]?.sides).toBe(100);
        expect(bleed.total).toBeGreaterThan(10);
        expect(next.combatants.find((c) => c.id === "h1")!.hp).toBe(-4);
        sawBleed = true;
      }
    }
    expect(sawStabilize).toBe(true);
    expect(sawBleed).toBe(true);
  });

  test("stabilize action in checks-v3 requires Heal DC 15 check, while tactics-v2 auto-stabilizes", () => {
    const hero = combatantFromBuild(makeHeroBuild({ id: "h1", name: "Aldric" }), { x: 2, y: 2 });
    const healer = combatantFromBuild(
      makeHeroBuild({ id: "h2", name: "Clérigo", classId: "cleric", skillRanks: { heal: 0 }, baseScores: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 } }),
      { x: 3, y: 2 },
    );
    const gob = makeCombatant({
      id: "m1",
      name: "Goblin",
      team: "monsters",
      kind: "monster",
      position: { x: 9, y: 9 },
      abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
      hp: 10,
      bab: 1,
      attacks: [],
    });

    // tactics-v2 auto-stabilizes
    const v2 = startCombat({ seed: 1, party: [hero, healer], monsters: [gob], map: openMap, rulesVersion: "tactics-v2" });
    v2.initiative = [
      { id: "h2", total: 20, dex: 10 },
      { id: "m1", total: 5, dex: 10 },
      { id: "h1", total: 1, dex: 10 },
    ];
    v2.turnIndex = 0;
    v2.combatants.find((c) => c.id === "h1")!.hp = -3;
    v2.combatants.find((c) => c.id === "h1")!.conditions = ["dying", "unconscious"];
    const afterV2 = applyAction(v2, { type: "stabilize", actorId: "h2", targetId: "h1" });
    expect(afterV2.combatants.find((c) => c.id === "h1")!.conditions).toContain("stable");

    // checks-v3 requires Heal DC 15
    let sawFail = false;
    let sawPass = false;
    for (let seed = 1; seed <= 80 && (!sawFail || !sawPass); seed++) {
      const v3 = startCombat({ seed, party: [hero, healer], monsters: [gob], map: openMap, rulesVersion: "checks-v3" });
      v3.initiative = [
        { id: "h2", total: 20, dex: 10 },
        { id: "m1", total: 5, dex: 10 },
        { id: "h1", total: 1, dex: 10 },
      ];
      v3.turnIndex = 0;
      v3.combatants.find((c) => c.id === "h1")!.hp = -3;
      v3.combatants.find((c) => c.id === "h1")!.conditions = ["dying", "unconscious"];
      const afterV3 = applyAction(v3, { type: "stabilize", actorId: "h2", targetId: "h1" });
      const evt = afterV3.log.find((e) => e.type === "stabilize" && e.actorId === "h2");
      expect(evt?.dc).toBe(15);
      expect(evt?.check?.subkind).toBe("heal-stabilize");
      if (evt?.check?.status === "success") {
        expect(afterV3.combatants.find((c) => c.id === "h1")!.conditions).toContain("stable");
        sawPass = true;
      } else {
        expect(afterV3.combatants.find((c) => c.id === "h1")!.conditions).toContain("dying");
        sawFail = true;
      }
    }
    expect(sawFail).toBe(true);
    expect(sawPass).toBe(true);
  });
});

describe("Monster save-effect: Ghoul Paralysis (MM 3.5 p.43)", () => {
  function ghoulCombat(target: ReturnType<typeof combatantFromBuild>, seed: number): CombatState {
    const def = getMonster("ghoul");
    const ghoul = makeCombatant({
      id: "m-ghoul",
      name: def.name,
      team: "monsters",
      kind: "monster",
      position: { x: 4, y: 5 },
      abilities: def.abilities,
      hp: def.hp,
      bab: def.bab,
      attacks: def.attacks.map((a) => ({ ...a, attackBonus: 20 })),
      size: def.size,
      naturalArmor: def.naturalArmor,
      speed: def.speed,
      reachFeet: def.reachFeet,
      creatureType: def.type,
      undead: def.undead,
      naturalSlots: def.naturalSlots,
      abilitiesSpec: def.abilitiesSpec,
      tacticalProfile: def.tacticalProfile,
    });
    const state = startCombat({ seed, party: [target], monsters: [ghoul], map: openMap, rulesVersion: "checks-v3" });
    state.initiative = [
      { id: "m-ghoul", total: 20, dex: 15 },
      { id: target.id, total: 5, dex: 12 },
    ];
    state.turnIndex = 0;
    return state;
  }

  test("Ghoul bite forces Fortitude DC 12, paralyzes human on failure, skips turns, and expires after duration", () => {
    let verified = false;
    for (let seed = 1; seed <= 60 && !verified; seed++) {
      const human = combatantFromBuild(makeHeroBuild({ id: "h1", name: "Aldric", raceId: "human", level: 5 }), { x: 5, y: 5 });
      human.saves.fort = -10;
      const state = ghoulCombat(human, seed);
      let next = applyAction(state, {
        type: "attack",
        actorId: "m-ghoul",
        targetId: "h1",
        attackId: "bite",
      });
      const saveEvt = next.log.find((e) => e.type === "save" && e.sourceAbilityId === "ghoul-paralysis");
      if (!saveEvt || saveEvt.check?.status !== "fail") continue;

      const victim = next.combatants.find((c) => c.id === "h1")!;
      expect(victim.conditions).toContain("paralyzed");
      const eff = victim.activeEffects?.find((e) => e.effectSpecId === "ghoul-paralysis");
      expect(eff?.remainingRounds).toBeGreaterThanOrEqual(2);
      expect(eff?.remainingRounds).toBeLessThanOrEqual(5);

      // End ghoul turns until human recovers automatically
      let rounds = 0;
      while (next.combatants.find((c) => c.id === "h1")!.conditions.includes("paralyzed") && rounds < 8) {
        next = applyAction(next, { type: "end-turn", actorId: "m-ghoul" });
        rounds += 1;
      }
      expect(next.combatants.find((c) => c.id === "h1")!.conditions).not.toContain("paralyzed");
      verified = true;
    }
    expect(verified).toBe(true);
  });

  test("Elf is immune to Ghoul paralysis (zero save RNG consumed, status immune)", () => {
    const elf = combatantFromBuild(makeHeroBuild({ id: "elf-1", name: "Lyra", raceId: "elf", level: 5 }), { x: 5, y: 5 });
    const state = ghoulCombat(elf, 7);
    const next = applyAction(state, {
      type: "attack",
      actorId: "m-ghoul",
      targetId: "elf-1",
      attackId: "bite",
    });
    const saveEvt = next.log.find((e) => e.type === "save" && e.sourceAbilityId === "ghoul-paralysis");
    expect(saveEvt?.check?.status).toBe("immune");
    expect(next.combatants.find((c) => c.id === "elf-1")!.conditions).not.toContain("paralyzed");
  });
});

describe("Exploration trap + partyVitals persistence into combat", () => {
  function saveAtCh4Arrival() {
    let s = createInitialCampaignSave(undefined, "2026-12-22T12:00:00.000Z");
    s = configureCampaign(s, { ...DEFAULT_CAMPAIGN_SETTINGS, difficulty: "adventurer", startingLevel: 1 });
    s = startChapterCombat(s, FIRST_CHAPTER_ID);
    s = updateActiveCombat(s, {
      ...s.activeCombat!,
      status: "party_won",
      combatants: s.activeCombat!.combatants.map((c) => (c.team === "monsters" ? { ...c, hp: 0, conditions: ["dead"] } : c)),
    });
    s = finishChapterScreen(s);
    s = openChapterIntro(s, "ch02-moinho-abandonado");
    s = advanceJourneyScene(s);
    s = startChapterCombat(s);
    s = advanceJourneyEncounter(updateActiveCombat(s, { ...s.activeCombat!, status: "party_won", combatants: s.activeCombat!.combatants.map((c) => (c.team === "monsters" ? { ...c, hp: 0, conditions: ["dead"] } : c)) }));
    s = advanceJourneyScene(s);
    s = chooseJourneyOption(s, "decline");
    s = finishChapterScreen(advanceJourneyEncounter(updateActiveCombat(startChapterCombat(s), { ...startChapterCombat(s).activeCombat!, status: "party_won", combatants: startChapterCombat(s).activeCombat!.combatants.map((c) => (c.team === "monsters" ? { ...c, hp: 0, conditions: ["dead"] } : c)) })));
    s = openChapterIntro(s, "ch03-minas-de-cobre");
    s = advanceJourneyScene(s);
    s = advanceJourneyEncounter(updateActiveCombat(startChapterCombat(s), { ...startChapterCombat(s).activeCombat!, status: "party_won", combatants: startChapterCombat(s).activeCombat!.combatants.map((c) => (c.team === "monsters" ? { ...c, hp: 0, conditions: ["dead"] } : c)) }));
    s = chooseJourneyOption(s, "truce");
    s = advanceJourneyScene(s);
    s = finishChapterScreen(advanceJourneyEncounter(updateActiveCombat(startChapterCombat(s), { ...startChapterCombat(s).activeCombat!, status: "party_won", combatants: startChapterCombat(s).activeCombat!.combatants.map((c) => (c.team === "monsters" ? { ...c, hp: 0, conditions: ["dead"] } : c)) })));
    return openChapterIntro(s, "ch04-cripta-sem-descanso"); // crypt-arrival
  }

  test("crypt-stair-trap triggers on Disable Device failure by 5+, updates partyVitals, survives reload, and carries HP into crypt-skeletons combat", () => {
    const base = saveAtCh4Arrival();
    const ctx = getExplorationContext(base);
    expect(ctx.targets.some((t) => t.id === "crypt-stair-trap")).toBe(true);

    // Use the real pilot Rogue (Milo, trained in Disable Device) without modifying his build
    const hero = base.party.find((h) => h.classId === "rogue")!;
    const save: CampaignSaveV1 = { ...base, settings: { ...DEFAULT_CAMPAIGN_SETTINGS, difficulty: "nightmare", startingLevel: 1 } };
    const maxHp = summarizeBuild(hero).hp;

    let triggeredSave = save;
    let foundTrigger = false;
    for (let seed = 1; seed <= 500; seed++) {
      const attempt = resolveExplorationCheck(save, {
        targetId: "crypt-stair-trap",
        actionId: "disable-crypt-stair-trap",
        characterId: hero.id,
        seed,
      });
      const roll = attempt.exploration?.targets["crypt-stair-trap"]?.rolls[hero.id];
      if (roll?.trapResolution && roll.trapResolution.outcomes[0]!.damageDealt > 0) {
        triggeredSave = attempt;
        foundTrigger = true;
        break;
      }
    }
    expect(foundTrigger).toBe(true);

    const vitals = triggeredSave.partyVitals?.[hero.id];
    expect(vitals).toBeTruthy();
    expect(vitals!.currentHp).toBeLessThan(maxHp);

    // Journal includes trap outcome
    const journal = getExplorationJournal(triggeredSave);
    expect(journal.some((e) => e.trapResolution?.trapId === CRYPT_STAIR_TRAP.id)).toBe(true);

    // Round-trips cleanly through JSON serialization & parseCampaignSave
    const reloaded = parseCampaignSave(JSON.stringify(triggeredSave));
    expect(reloaded.source).toBe("restored");
    expect(reloaded.save.partyVitals?.[hero.id]?.currentHp).toBe(vitals!.currentHp);

    // Entering the next combat carries the exact reduced HP!
    const atSkeletons = advanceJourneyScene(reloaded.save);
    const inCombat = startJourneyEncounter(atSkeletons);
    const combatHero = inCombat.activeCombat!.combatants.find((c) => c.id === hero.id)!;
    expect(combatHero.hp).toBe(vitals!.currentHp);
    expect(combatHero.hp).toBeLessThan(combatHero.maxHp);
  });

  test("solo hero survives lethal trap outside combat floored at 1 HP (no soft-lock)", () => {
    const solo = makeHeroBuild({ id: "solo", classId: "wizard", level: 1, baseScores: { str: 8, dex: 8, con: 8, int: 16, wis: 10, cha: 10 }, armorId: null });
    const save = createInitialCampaignSave([solo]);
    const bigTrap = { ...CRYPT_STAIR_TRAP, dc: 30, damageDice: "10d6" };
    const res = resolveExplorationTrap(save, bigTrap, solo, createRng(5));
    expect(res.partyVitals[solo.id]!.currentHp).toBe(1);
    expect(res.resolution.outcomes[0]!.hpAfter).toBe(1);
  });
});
