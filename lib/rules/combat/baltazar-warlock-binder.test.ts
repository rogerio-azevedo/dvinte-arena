import { describe, expect, test } from "vitest";
import {
  BALTAZAR_LEGACY_OBSERVED,
  BALTAZAR_PENDING_CONFIRMATIONS,
  buildBaltazarCandidateExecutableBlueprint,
  buildBaltazarLegacyDraftBlueprint,
  formatBaltazarGmReportPt,
} from "@/lib/game/baltazar-legacy";
import { combatantFromBuild, summarizeBuild, validateBuild } from "@/lib/game/build-character";
import {
  applyHeroVitalsToCombatant,
  extractHeroVitals,
} from "@/lib/game/gm-campaign/engine";
import {
  checkPrestigeRequirements,
  effectiveArcaneCasterLevel,
  effectiveInvokingProgression,
  multiclassBab,
  multiclassBaseSaves,
} from "@/lib/game/multiclass";
import {
  applyCombatantAbilityDamage,
  applyCombatantAbilityDrain,
  canPayAbilityDamageCost,
  healCombatantAbilityDamage,
  healCombatantAbilityDrain,
  resolveHighestApplicableDr,
} from "@/lib/rules/ability-damage";
import { resolveVestigeBindingCheck } from "@/lib/rules/binder";
import {
  applyAction,
  currentActor,
  getLegalActions,
  publicAc,
  publicFlatFootedAc,
  publicTouchAc,
  startCombat,
} from "@/lib/rules/combat/engine";
import { makeCombatant } from "@/lib/rules/combat/factory";
import { addCondition, applyDamage, hasCondition } from "@/lib/rules/conditions";
import { createRng } from "@/lib/rules/dice";
import type { ArenaMap, AttackProfile, CharacterBuild, Combatant } from "@/lib/rules/types";
import { compileAndValidateCharacterBlueprint } from "@/lib/server/gm-copilot/character-build";

const OPEN_MAP: ArenaMap = { width: 16, height: 12, walls: [] };

const BITE: AttackProfile = {
  id: "bite",
  name: "Mordida",
  kind: "melee",
  damage: "1d6",
  damageType: "piercing",
  critRange: 20,
  critMultiplier: 2,
  rangeIncrement: 0,
  reachFeet: 5,
  attackBonus: 2,
  damageBonus: 2,
};

function makeTarget(overrides: Partial<Parameters<typeof makeCombatant>[0]> = {}): Combatant {
  return makeCombatant({
    id: "m-target",
    name: "Alvo de Teste",
    team: "monsters",
    kind: "monster",
    position: { x: 7, y: 5 },
    abilities: { str: 14, dex: 10, con: 14, int: 10, wis: 10, cha: 10 },
    hp: 200,
    bab: 6,
    attacks: [BITE],
    ...overrides,
  });
}

const GM_LEGACY_OPTS = {
  seed: 2701,
  allowLegacyImport: true,
  legacyImportActor: { userId: "gm-rogerio", campaignId: "camp-cinzas" },
} as const;

function compiledBaltazar(overrides?: Parameters<typeof buildBaltazarCandidateExecutableBlueprint>[0]) {
  const bp = buildBaltazarCandidateExecutableBlueprint(overrides);
  const compiled = compileAndValidateCharacterBlueprint(bp, GM_LEGACY_OPTS);
  expect(compiled.valid, JSON.stringify(compiled.errors)).toBe(true);
  expect(compiled.build).not.toBeNull();
  expect(compiled.summary).not.toBeNull();
  return {
    bp,
    compiled,
    build: compiled.build!,
    summary: compiled.summary!,
  };
}

describe("Fatia F — Baltazar D&D 3.5 Math, Progression & Prerequisites", () => {
  test("verifies Baltazar exact 3.5 math: saves 5/3/13, BAB +8 (+8/+3), 6d6/12d6 Hellfire, 7 invocations, CL 12 candidate, real Bruxo 8 passives", () => {
    const { build, summary, compiled } = compiledBaltazar();
    const combatant = combatantFromBuild(build, { x: 4, y: 5 });

    // Base saves exact match to legacy #27 (Fort 5 / Ref 3 / Will 13)
    expect(multiclassBaseSaves(build)).toEqual({ fort: 5, ref: 3, will: 13 });
    // Rules BAB is +8 (+6 Warlock 8 + 0 Binder 1 + 2 Hellfire 3 + 0 GSA 1), NOT legacy "+10"
    expect(multiclassBab(build)).toBe(8);
    expect(summary.bab).toBe(8);
    expect(combatant.bab).toBe(8);

    // Effective invoking level 11 vs real Warlock level 8 vs Invocation CL 12 candidate
    const inv = effectiveInvokingProgression(build);
    expect(inv).not.toBeNull();
    expect(inv!.realWarlockLevel).toBe(8);
    expect(inv!.hellfireWarlockLevel).toBe(3);
    expect(inv!.effectiveInvokingLevel).toBe(11);
    expect(inv!.blastDice).toBe(6);
    expect(inv!.hellfireExtraDice).toBe(6);
    expect(inv!.totalHellfireBlastDice).toBe(12);
    expect(inv!.invocationsKnownCount).toBe(7);
    expect(inv!.maxGrade).toBe("greater");
    expect(inv!.invocationCasterLevel).toBe(12);

    // Ruling toggle: disabling GSA Improved CL keeps CL at 11 without changing blast dice/invocations
    const cl11 = compiledBaltazar({ gsaAdvancesWarlockCasterLevel: false });
    expect(effectiveInvokingProgression(cl11.build)!.invocationCasterLevel).toBe(11);
    expect(effectiveInvokingProgression(cl11.build)!.blastDice).toBe(6);

    // Real Bruxo 8 passives ONLY: DR 2/cold iron & Fiendish Resilience 1/day (NO Bruxo 10/11 passives!)
    expect(combatant.fiendishResilienceHeal).toBe(1);
    expect(combatant.fiendishResilienceRemaining).toBe(1);
    expect(combatant.damageReductions).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ amount: 2, bypass: "cold iron" }),
        expect.objectContaining({ amount: 1, bypass: "adamantine" }),
      ]),
    );
    expect(combatant.damageReductions?.find((d) => d.bypass === "cold iron")?.amount).toBe(2);
    // Hellfire 2 grants Fire Resistance 10, NOT Warlock 10 Energy Resistance 5
    expect(combatant.damageResistances?.fire).toBe(10);
    expect(combatant.damageResistances?.acid).toBeUndefined();
    expect(combatant.damageResistances?.cold).toBeUndefined();

    // GSA Lv 1 (+1 STR, -1 DEX, +1 Natural Armor) applied cleanly on top of base 14/17/13/10/10/16 -> 15/16/15(amulet)/10/10/18(crown)
    expect(summary.scores).toEqual({ str: 15, dex: 16, con: 15, int: 10, wis: 10, cha: 18 });
    expect(combatant.hasNoConScore).toBeFalsy();
    expect(combatant.fortificationPercent ?? 0).toBe(0);

    // Historical HP preserved (76) via CON-delta formula (hpDivergence) with canonical SRD HP exposed transparently
    expect(summary.hp).toBe(76);
    expect(summary.canonicalHp).toBeGreaterThan(0);
    expect(summary.hpDivergence).toBe(76 - summary.canonicalHp!);
    expect(summary.calculatedHp).toBe(summary.canonicalHp);

    // CON shift compatibility (e.g., removing/re-equipping Amulet of Health +2 or Morphic Body +4 CON):
    // HP moves by exact CON-mod * HD and reverts back to 76 with ZERO drift!
    const withoutAmulet = { ...build, gear: { ...build.gear, neck: undefined } };
    const summaryWithoutAmulet = summarizeBuild(withoutAmulet);
    expect(summaryWithoutAmulet.scores.con).toBe(13); // +1 mod instead of +2
    expect(summaryWithoutAmulet.hp).toBe(76 - 13);
    const withPlus4Con = { ...build, baseScores: { ...build.baseScores, con: build.baseScores.con + 4 } };
    const summaryPlus4Con = summarizeBuild(withPlus4Con);
    expect(summaryPlus4Con.scores.con).toBe(19); // +4 mod instead of +2 -> +26 HP
    expect(summaryPlus4Con.hp).toBe(76 + 26);
    // Reverted back to base build -> exact 76
    expect(summarizeBuild(build).hp).toBe(76);

    // Reconciliation explicitly flags legacy BAB +10 vs rules +8
    expect(compiled.legacyReconciliation?.divergences.some((d) => d.field === "bab")).toBe(true);
  });

  test("GSA even-level casting + Improved Caster Level does NOT double-count caster level at GSA 2", () => {
    const wizardGsa2: CharacterBuild = {
      id: "wiz-gsa-2",
      name: "Estudioso Estelar",
      raceId: "human",
      classId: "wizard",
      level: 10,
      classes: [
        { classId: "wizard", level: 8 },
        { classId: "green-star-adept", level: 2, advancesClassId: "wizard" },
      ],
      alignment: "LN",
      baseScores: { str: 10, dex: 12, con: 14, int: 16, wis: 10, cha: 10 },
      feats: ["combat-casting"],
      skillRanks: {},
      weaponId: "quarterstaff",
      armorId: null,
      shieldId: null,
      spells: [],
      xp: 45000,
      goldCp: 0,
      gmApprovedRituals: ["starmetal-infusion"],
    };
    // Wizard 8 + GSA 2: even-level casting gives +1 (lv 2), Improved CL gives +1 for odd lv 1 ONLY -> CL = 10, NOT 11!
    expect(effectiveArcaneCasterLevel(wizardGsa2)).toBe(10);
  });

  test("rejects invalid prestige entries: Planes 11, entry before lv 9, missing Infernal, missing essence, Warlock alignment, Warlock SLA trying to enter Arcane Archer / Eldritch Knight / Archmage, GSA without ritual", () => {
    const baseBp = buildBaltazarCandidateExecutableBlueprint();

    // 1) Knowledge (planes) 11 rejected
    const planes11 = compileAndValidateCharacterBlueprint(
      { ...baseBp, skillRanks: { ...baseBp.skillRanks, "knowledge-planes": 11 } },
      { seed: 1 },
    );
    expect(planes11.valid).toBe(false);
    expect(planes11.errors.some((e) => e.code === "PRESTIGE_PREREQUISITE_FAILED")).toBe(true);

    // 2) Hellfire Warlock entered before pre-entry level 9 (e.g. Warlock 8 -> Hellfire 1 at total lv 9 -> max rank at lv 8 is 11 < 12!)
    const earlyHellfire = compileAndValidateCharacterBlueprint(
      {
        ...baseBp,
        level: 9,
        classes: [
          { classId: "warlock", level: 8 },
          { classId: "hellfire-warlock", level: 1 },
        ],
        skillRanks: { intimidate: 6, "knowledge-planes": 12, spellcraft: 6 },
      },
      { seed: 2 },
    );
    expect(earlyHellfire.valid).toBe(false);
    expect(earlyHellfire.errors.some((e) => e.code === "PRESTIGE_PREREQUISITE_FAILED")).toBe(true);

    // 3) Missing Infernal language
    const noInfernal = compileAndValidateCharacterBlueprint(
      { ...baseBp, languages: ["Comum"] },
      { seed: 3 },
    );
    expect(noInfernal.valid).toBe(false);

    // 4) Missing Brimstone Blast / Hellrime Blast
    const noRequiredEssence = compileAndValidateCharacterBlueprint(
      {
        ...baseBp,
        warlockInvocations: [
          "eldritch-glaive",
          "eldritch-spear",
          "see-the-unseen",
          "dark-ones-own-luck",
          "devils-sight",
          "fell-flight",
          "vitriolic-blast",
        ],
      },
      { seed: 4 },
    );
    expect(noRequiredEssence.valid).toBe(false);

    // 5) Warlock alignment restriction (Lawful Neutral rejected)
    const badAlign = compileAndValidateCharacterBlueprint(
      { ...baseBp, alignment: "LN" },
      { seed: 5 },
    );
    expect(badAlign.valid).toBe(false);

    // 6) GSA missing starmetal ritual approval
    const noRitual = compileAndValidateCharacterBlueprint(
      { ...baseBp, gmApprovedRituals: [] },
      { seed: 6 },
    );
    expect(noRitual.valid).toBe(false);

    // 7) Warlock SLA does NOT qualify for spell-circle prestige classes (Eldritch Knight / Arcane Archer / Archmage)
    const pureWarlock10: CharacterBuild = {
      id: "w-10",
      name: "Bruxo Puro",
      raceId: "elf",
      classId: "warlock",
      level: 10,
      classes: [{ classId: "warlock", level: 10 }],
      alignment: "CB",
      baseScores: { str: 12, dex: 16, con: 14, int: 12, wis: 10, cha: 16 },
      feats: ["point-blank-shot", "precise-shot", "weapon-focus", "skill-focus-spellcraft"],
      weaponId: "longbow",
      armorId: "leather",
      shieldId: null,
      spells: [],
      xp: 45000,
      goldCp: 0,
      skillRanks: { spellcraft: 13, "knowledge-arcana": 13 },
    };
    expect(checkPrestigeRequirements(pureWarlock10, "arcane-archer").eligible).toBe(false);
    expect(checkPrestigeRequirements(pureWarlock10, "eldritch-knight").eligible).toBe(false);
    expect(checkPrestigeRequirements(pureWarlock10, "archmage").eligible).toBe(false);
  });
});

describe("Touch AC Audit (SRD 3.5 Addendum 18h25) & Eldritch Blast", () => {
  test("Target AC 33 / Touch AC 9: +11 ranged touch hits on d20>=2, misses only on natural 1; soft cover adds +4 to Touch AC (9 -> 13); Improved Precise Shot ignores soft cover", () => {
    // High AC monster (AC 33 = 10 + 12 armor + 4 shield + 8 natural - 1 size = 33; Touch AC = 10 - 1 size = 9)
    const tank = makeTarget({
      id: "m-tank",
      name: "Golem Blindado",
      position: { x: 8, y: 5 },
      size: "large",
      abilities: { str: 20, dex: 10, con: 18, int: 6, wis: 10, cha: 6 },
      armorBonus: 12,
      shieldBonus: 4,
      naturalArmor: 8,
      hp: 300,
    });
    const warlock = makeCombatant({
      id: "pc-w",
      name: "Baltazar",
      team: "party",
      position: { x: 4, y: 5 },
      abilities: { str: 14, dex: 16, con: 14, int: 10, wis: 10, cha: 18 }, // DEX +3
      hp: 76,
      bab: 8, // +8 BAB + 3 DEX = +11 ranged touch!
      attacks: [BITE],
      warlockClassLevel: 8,
      effectiveInvokingLevel: 11,
      invocationCasterLevel: 12,
      warlockInvocations: ["eldritch-spear"],
    });

    // 1) Without cover: Touch AC = 9, +11 attack bonus -> hits on every d20 >= 2, misses ONLY on nat 1
    let sawHit = false;
    let sawNat1Miss = false;
    for (let seed = 1; seed <= 80; seed++) {
      const state = startCombat({ seed, party: [warlock], monsters: [tank], map: OPEN_MAP });
      const idx = state.initiative.findIndex((i) => i.id === "pc-w");
      state.turnIndex = idx;
      const next = applyAction(state, {
        type: "eldritch-blast",
        actorId: "pc-w",
        targetId: "m-tank",
      });
      const ev = next.log.find((e) => e.tag === "eldritch-blast" && (e.type === "hit" || e.type === "miss"));
      expect(ev?.dc).toBe(9);
      expect(ev?.cover).toBe(0);
      const d20 = ev?.dice?.[0]?.value ?? 0;
      if (d20 === 1) {
        expect(ev?.type).toBe("miss");
        sawNat1Miss = true;
      } else {
        expect(ev?.type).toBe("hit");
        sawHit = true;
      }
      if (sawHit && sawNat1Miss) break;
    }
    expect(sawHit).toBe(true);
    expect(sawNat1Miss).toBe(true);

    // 2) Intervening ally at (6, 5) creates soft cover (+4) -> Touch AC becomes 13!
    const blocker = makeCombatant({
      id: "pc-blocker",
      name: "Escudeiro",
      team: "party",
      position: { x: 6, y: 5 },
      abilities: { str: 14, dex: 10, con: 14, int: 10, wis: 10, cha: 10 },
      hp: 40,
      bab: 4,
      attacks: [BITE],
    });
    const coveredState = startCombat({
      seed: 10,
      party: [warlock, blocker],
      monsters: [tank],
      map: OPEN_MAP,
    });
    coveredState.turnIndex = coveredState.initiative.findIndex((i) => i.id === "pc-w");
    const afterCovered = applyAction(coveredState, {
      type: "eldritch-blast",
      actorId: "pc-w",
      targetId: "m-tank",
    });
    const covEv = afterCovered.log.find((e) => e.tag === "eldritch-blast" && (e.type === "hit" || e.type === "miss"));
    expect(covEv?.cover).toBe(4);
    expect(covEv?.dc).toBe(13);
    expect(covEv?.message).toContain("cobertura +4");

    // 3) Improved Precise Shot ignores soft cover (<99) -> Touch AC returns to 9!
    const sharpWarlock = { ...warlock, feats: ["improved-precise-shot"] };
    const ipsState = startCombat({
      seed: 10,
      party: [sharpWarlock, blocker],
      monsters: [tank],
      map: OPEN_MAP,
    });
    ipsState.turnIndex = ipsState.initiative.findIndex((i) => i.id === "pc-w");
    const afterIps = applyAction(ipsState, {
      type: "eldritch-blast",
      actorId: "pc-w",
      targetId: "m-tank",
    });
    const ipsEv = afterIps.log.find((e) => e.tag === "eldritch-blast" && (e.type === "hit" || e.type === "miss"));
    expect(ipsEv?.cover).toBe(0);
    expect(ipsEv?.dc).toBe(9);
  });

  test("Losing DEX to AC drops dodge bonus, PRESERVES negative DEX penalty, and respects Uncanny Dodge", () => {
    const clumsy = makeTarget({
      id: "m-clumsy",
      name: "Ogro Desajeitado",
      position: { x: 6, y: 5 },
      abilities: { str: 18, dex: 6, con: 16, int: 6, wis: 10, cha: 6 }, // DEX -2!
      dodge: 2,
      hp: 100,
    });
    const nimbleUncanny = makeTarget({
      id: "m-uncanny",
      name: "Bárbaro Ágil",
      position: { x: 6, y: 7 },
      abilities: { str: 16, dex: 16, con: 14, int: 10, wis: 10, cha: 10 }, // DEX +3
      dodge: 2,
      uncannyDodge: true,
      hp: 100,
    });
    const warlock = makeCombatant({
      id: "pc-w",
      name: "Bruxo",
      team: "party",
      position: { x: 3, y: 5 },
      abilities: { str: 10, dex: 14, con: 14, int: 10, wis: 10, cha: 16 },
      hp: 50,
      bab: 6,
      attacks: [BITE],
      warlockClassLevel: 8,
      effectiveInvokingLevel: 8,
      invocationCasterLevel: 8,
    });

    const state = startCombat({
      seed: 42,
      party: [warlock],
      monsters: [clumsy, nimbleUncanny],
      map: OPEN_MAP,
    });
    state.turnIndex = state.initiative.findIndex((i) => i.id === "pc-w");
    const cUnit = state.combatants.find((c) => c.id === "m-clumsy")!;
    const uUnit = state.combatants.find((c) => c.id === "m-uncanny")!;
    cUnit.flatFooted = true;
    uUnit.flatFooted = true;

    // Clumsy flat-footed: Touch AC = 10 + (-2 DEX preserved!) + 0 (dodge 2 LOST!) = 8 (NOT 10, NOT 12!)
    const hitClumsy = applyAction(state, {
      type: "eldritch-blast",
      actorId: "pc-w",
      targetId: "m-clumsy",
    });
    const evClumsy = hitClumsy.log.find((e) => e.targetId === "m-clumsy" && (e.type === "hit" || e.type === "miss"));
    expect(evClumsy?.dc).toBe(8);

    // Uncanny Dodge flat-footed: keeps BOTH +3 DEX AND +2 dodge -> Touch AC = 15!
    const hitUncanny = applyAction(state, {
      type: "eldritch-blast",
      actorId: "pc-w",
      targetId: "m-uncanny",
    });
    const evUncanny = hitUncanny.log.find((e) => e.targetId === "m-uncanny" && (e.type === "hit" || e.type === "miss"));
    expect(evUncanny?.dc).toBe(15);

    // Public AC helpers match exact normal / touch / flat-footed numbers (UI/IA/MCP parity)
    expect(publicAc(cUnit, state)).toBe(8);
    expect(publicTouchAc(cUnit, state)).toBe(8);
    expect(publicFlatFootedAc(cUnit, state)).toBe(8);
    expect(publicAc(uUnit, state)).toBe(15);
    expect(publicTouchAc(uUnit, state)).toBe(15);
    expect(publicFlatFootedAc(uUnit, state)).toBe(15);
  });

  test("Regresses existing SRD ray-or-touch spells (Scorching Ray, Shocking Grasp) with soft cover +4, firing into melee -4, crit confirmation on Touch AC, and MCP AC parity", () => {
    // High AC 33 / Touch AC 9 target (10 + 12 armor + 4 shield + 8 natural - 1 size)
    const tank = makeTarget({
      id: "m-tank",
      name: "Golem Blindado",
      position: { x: 8, y: 5 },
      size: "large",
      abilities: { str: 20, dex: 10, con: 18, int: 6, wis: 10, cha: 6 },
      armorBonus: 12,
      shieldBonus: 4,
      naturalArmor: 8,
      hp: 300,
    });
    const wizard = makeCombatant({
      id: "pc-wiz",
      name: "Mago de Teste",
      team: "party",
      position: { x: 4, y: 5 },
      abilities: { str: 14, dex: 14, con: 12, int: 18, wis: 10, cha: 10 },
      hp: 40,
      bab: 5,
      level: 7,
      casterLevel: 7,
      spellcasting: "prepared",
      spellAbility: "int",
      spells: [
        { id: "scorching-ray", remaining: 2 },
        { id: "shocking-grasp", remaining: 2 },
      ],
      spellSlots: [
        { level: 1, max: 3, remaining: 3 },
        { level: 2, max: 3, remaining: 3 },
      ],
      attacks: [BITE],
    });
    const allyInFront = makeCombatant({
      id: "pc-ally",
      name: "Paladino",
      team: "party",
      position: { x: 6, y: 5 }, // creates +4 soft cover along the line from (4,5) to (8,5)!
      abilities: { str: 16, dex: 10, con: 14, int: 10, wis: 10, cha: 12 },
      hp: 60,
      bab: 6,
      attacks: [BITE],
    });
    // Adjacent ally at (7,5) puts tank "engaged in melee" -> -4 penalty for ranged-touch without Precise Shot!
    const allyEngaged = makeCombatant({
      id: "pc-engager",
      name: "Guerreiro",
      team: "party",
      position: { x: 7, y: 4 },
      abilities: { str: 16, dex: 10, con: 14, int: 10, wis: 10, cha: 10 },
      hp: 60,
      bab: 6,
      attacks: [BITE],
    });

    // 1) Scorching Ray through soft cover + engaged in melee: Touch AC = 9 + 4 = 13, attack bonus = 5 BAB + 2 DEX - 4 melee = +3!
    const rayState = startCombat({
      seed: 19,
      party: [wizard, allyInFront, allyEngaged],
      monsters: [tank],
      map: OPEN_MAP,
    });
    rayState.turnIndex = rayState.initiative.findIndex((i) => i.id === "pc-wiz");
    const afterRay = applyAction(rayState, {
      type: "cast",
      actorId: "pc-wiz",
      spellId: "scorching-ray",
      targetId: "m-tank",
    });
    const rayEv = afterRay.log.find(
      (e) => e.attackKind === "ranged-touch" && (e.type === "hit" || e.type === "miss"),
    );
    expect(rayEv).toBeDefined();
    expect(rayEv!.cover).toBe(4);
    expect(rayEv!.dc).toBe(13);
    expect(rayEv!.bonus).toBe(3); // +5 BAB + 2 DEX - 4 into melee!
    expect(rayEv!.message).toContain("cobertura +4");

    // 2) Shocking Grasp (melee touch) ignores armor/shield/natural -> Touch AC 9, uses STR (+2) + BAB (+5) = +7!
    const closeWizard = { ...wizard, position: { x: 7, y: 5 } };
    const touchState = startCombat({
      seed: 19,
      party: [closeWizard],
      monsters: [tank],
      map: OPEN_MAP,
    });
    touchState.turnIndex = touchState.initiative.findIndex((i) => i.id === "pc-wiz");
    const afterTouch = applyAction(touchState, {
      type: "cast",
      actorId: "pc-wiz",
      spellId: "shocking-grasp",
      targetId: "m-tank",
    });
    const touchEv = afterTouch.log.find(
      (e) => e.attackKind === "touch" && (e.type === "hit" || e.type === "miss"),
    );
    expect(touchEv).toBeDefined();
    expect(touchEv!.dc).toBe(9);
    expect(touchEv!.bonus).toBe(7); // +5 BAB + 2 STR

    // 3) Critical threat (nat 20) & confirmation roll on Eldritch Blast uses Touch AC
    const { build, compiled } = compiledBaltazar();
    expect(compiled.combatantSmoke?.ac).toBe(27);
    expect(compiled.combatantSmoke?.touchAc).toBe(12);
    expect(compiled.combatantSmoke?.flatFootedAc).toBe(25);
    const baltazar = combatantFromBuild(build, { x: 4, y: 5 });
    let sawCritRoll = false;
    for (let seed = 1; seed <= 120; seed++) {
      const s = startCombat({ seed, party: [baltazar], monsters: [tank], map: OPEN_MAP });
      s.turnIndex = s.initiative.findIndex((i) => i.id === baltazar.id);
      const next = applyAction(s, {
        type: "eldritch-blast",
        actorId: baltazar.id,
        targetId: "m-tank",
      });
      const critEv = next.log.find((e) => e.type === "crit" || e.type === "crit-fail");
      if (critEv) {
        expect(critEv.dc).toBe(9); // confirmed against Touch AC 9, NOT AC 33!
        sawCritRoll = true;
        break;
      }
    }
    expect(sawCritRoll).toBe(true);
  });

  test("Eldritch Blast respects SR (Vitriolic ignores SR), concealment, ASF (light armor ignored vs Ectoplasmic 25%), and essences", () => {
    const { build } = compiledBaltazar({ ectoplasmicSkinAsfAppliesToWarlock: false });
    const baltazar = combatantFromBuild(build, { x: 4, y: 5 });
    const srTarget = makeTarget({
      id: "m-sr",
      name: "Demônio com RM",
      position: { x: 8, y: 5 },
      spellResistance: 45, // unbeatable by CL 12 + d20
      damageReduction: 15,
      damageReductionBypass: "good",
      hp: 200,
    });

    const state = startCombat({ seed: 7, party: [baltazar], monsters: [srTarget], map: OPEN_MAP });
    state.turnIndex = state.initiative.findIndex((i) => i.id === baltazar.id);
    // Normal blast blocked by SR 45
    let blockedBySr = false;
    for (let seed = 1; seed <= 30; seed++) {
      const s = startCombat({ seed, party: [baltazar], monsters: [srTarget], map: OPEN_MAP });
      s.turnIndex = s.initiative.findIndex((i) => i.id === baltazar.id);
      const next = applyAction(s, {
        type: "eldritch-blast",
        actorId: baltazar.id,
        targetId: "m-sr",
      });
      if (next.log.some((e) => e.tag === "spell-resistance" && e.check?.status === "fail")) {
        blockedBySr = true;
        expect(next.combatants.find((c) => c.id === "m-sr")!.hp).toBe(200);
        break;
      }
    }
    expect(blockedBySr).toBe(true);

    // Vitriolic Blast ignores SR AND bypasses physical DR 15/good!
    let vitriolicDamaged = false;
    for (let seed = 1; seed <= 30; seed++) {
      const s = startCombat({ seed, party: [baltazar], monsters: [srTarget], map: OPEN_MAP });
      s.turnIndex = s.initiative.findIndex((i) => i.id === baltazar.id);
      const next = applyAction(s, {
        type: "eldritch-blast",
        actorId: baltazar.id,
        targetId: "m-sr",
        essenceId: "vitriolic-blast",
      });
      if (next.log.some((e) => e.type === "hit" && e.targetId === "m-sr")) {
        expect(next.log.some((e) => e.tag === "spell-resistance")).toBe(false);
        expect(next.combatants.find((c) => c.id === "m-sr")!.hp).toBeLessThan(200);
        vitriolicDamaged = true;
        break;
      }
    }
    expect(vitriolicDamaged).toBe(true);

    // Concealment 50% can cause Eldritch Blast to miss even after hitting Touch AC
    let missedConcealment = false;
    for (let seed = 1; seed <= 40; seed++) {
      const s = startCombat({ seed, party: [baltazar], monsters: [makeTarget({ id: "m-dark", position: { x: 7, y: 5 } })], map: OPEN_MAP });
      s.turnIndex = s.initiative.findIndex((i) => i.id === baltazar.id);
      const next = applyAction(
        s,
        { type: "eldritch-blast", actorId: baltazar.id, targetId: "m-dark" },
        { getConcealmentPercent: () => 50 },
      );
      if (next.log.some((e) => e.tag === "concealment" && e.type === "miss")) {
        missedConcealment = true;
        break;
      }
    }
    expect(missedConcealment).toBe(true);

    // Ectoplasmic Skin 25% ASF toggleable
    const { build: asfBuild } = compiledBaltazar({ ectoplasmicSkinAsfAppliesToWarlock: true });
    const asfBaltazar = combatantFromBuild(asfBuild, { x: 4, y: 5 });
    expect(asfBaltazar.warlockInvocationAsfPercent).toBe(25);
    let sawAsfFail = false;
    for (let seed = 1; seed <= 40; seed++) {
      const s = startCombat({ seed, party: [asfBaltazar], monsters: [makeTarget({ id: "m-1" })], map: OPEN_MAP });
      s.turnIndex = s.initiative.findIndex((i) => i.id === asfBaltazar.id);
      const next = applyAction(s, {
        type: "eldritch-blast",
        actorId: asfBaltazar.id,
        targetId: "m-1",
      });
      if (next.log.some((e) => e.tag === "asf" && e.check?.status === "fail")) {
        sawAsfFail = true;
        break;
      }
    }
    expect(sawAsfFail).toBe(true);
  });
});

describe("Eldritch Glaive, Hellfire Warlock, Binder/Naberius & Multi-DR", () => {
  test("Eldritch Glaive executes iterative melee touch attacks (+8/+3), threatens 10ft AoO until start of next turn, and respects Hellfire CON cost policy", () => {
    const { build } = compiledBaltazar({ hellfireGlaiveCostPolicy: "per-activation" });
    const baltazar = combatantFromBuild(build, { x: 5, y: 5 });
    const foe = makeTarget({ id: "m-foe", position: { x: 7, y: 5 }, hp: 300 }); // 10 ft (3 m) away!

    const state = startCombat({ seed: 12, party: [baltazar], monsters: [foe], map: OPEN_MAP });
    state.turnIndex = state.initiative.findIndex((i) => i.id === baltazar.id);

    const afterGlaive = applyAction(state, {
      type: "eldritch-glaive",
      actorId: baltazar.id,
      targetId: "m-foe",
      hellfire: true,
    });
    const glaiveAttacks = afterGlaive.log.filter(
      (e) => e.tag === "hellfire-glaive" && (e.type === "hit" || e.type === "miss"),
    );
    // BAB +8 -> exactly 2 iterative attacks (+8 and +3), 5 points apart!
    expect(glaiveAttacks).toHaveLength(2);
    expect(glaiveAttacks[0]!.bonus! - glaiveAttacks[1]!.bonus!).toBe(5);
    // per-activation policy -> only 1 CON damage paid for the whole full-round activation!
    const bAfter = afterGlaive.combatants.find((c) => c.id === baltazar.id)!;
    expect(bAfter.abilityDamage?.con).toBe(1);
    // Threatens 10 ft!
    expect(bAfter.eldritchGlaiveActive?.reachFeet).toBe(10);

    // End Baltazar's turn -> foe moves away -> triggers melee touch AoO from Glaive at 10 ft!
    const foeTurn = applyAction(afterGlaive, { type: "end-turn", actorId: baltazar.id });
    expect(currentActor(foeTurn).id).toBe("m-foe");
    const afterMove = applyAction(
      foeTurn,
      { type: "move", actorId: "m-foe", destination: { x: 8, y: 5 } },
      { aooMode: "prompt" },
    );
    expect(afterMove.pendingAoo?.reactorId).toBe(baltazar.id);
    const afterAoo = applyAction(afterMove, { type: "aoo", actorId: baltazar.id });
    expect(
      afterAoo.log.some((e) => (e.tag === "eldritch-glaive" || e.tag === "hellfire-glaive") && e.message.includes("(AoO)")),
    ).toBe(true);

    // Advance back to Baltazar's next turn: Glaive clears at start of turn AND Naberius recovers 1 CON!
    const nextRound = applyAction(afterAoo, { type: "end-turn", actorId: "m-foe" });
    expect(currentActor(nextRound).id).toBe(baltazar.id);
    const bNext = nextRound.combatants.find((c) => c.id === baltazar.id)!;
    expect(bNext.eldritchGlaiveActive).toBeUndefined();
    expect(bNext.abilityDamage?.con ?? 0).toBe(0);
    expect(nextRound.log.some((e) => e.tag === "naberius-ability-healing")).toBe(true);

    // per-attack policy charges 1 CON per iterative strike
    const { build: perAtkBuild } = compiledBaltazar({ hellfireGlaiveCostPolicy: "per-attack" });
    const bPerAtk = combatantFromBuild(perAtkBuild, { x: 5, y: 5 });
    const s2 = startCombat({ seed: 12, party: [bPerAtk], monsters: [foe], map: OPEN_MAP });
    s2.turnIndex = s2.initiative.findIndex((i) => i.id === bPerAtk.id);
    const afterPerAtk = applyAction(s2, {
      type: "eldritch-glaive",
      actorId: bPerAtk.id,
      targetId: "m-foe",
      hellfire: true,
    });
    expect(afterPerAtk.combatants.find((c) => c.id === bPerAtk.id)!.abilityDamage?.con).toBe(2);
  });

  test("Hellfire Blast bypasses Fire Resistance/Immunity, costs 1 CON even on miss, and is blocked on Construct/immune-to-ability-damage", () => {
    const { build } = compiledBaltazar();
    const baltazar = combatantFromBuild(build, { x: 4, y: 5 });
    const fireImmune = makeTarget({
      id: "m-fire-immune",
      name: "Elemental de Fogo",
      position: { x: 7, y: 5 },
      damageImmunities: ["fire"],
      damageResistances: { fire: 30 },
      hp: 200,
    });

    // Hit deals full 12d6 bypassing fire immunity & fire resistance 30
    let verifiedHit = false;
    let verifiedMissStillPaysCon = false;
    for (let seed = 1; seed <= 60; seed++) {
      const s = startCombat({ seed, party: [baltazar], monsters: [fireImmune], map: OPEN_MAP });
      s.turnIndex = s.initiative.findIndex((i) => i.id === baltazar.id);
      const next = applyAction(s, {
        type: "eldritch-blast",
        actorId: baltazar.id,
        targetId: "m-fire-immune",
        hellfire: true,
      });
      const bAfter = next.combatants.find((c) => c.id === baltazar.id)!;
      // CON cost ALWAYS paid (even on miss!), and Naberius NEVER heals before/during the same turn!
      expect(bAfter.abilityDamage?.con).toBe(1);
      const hitEv = next.log.find((e) => e.tag === "hellfire-blast" && (e.type === "hit" || e.type === "miss"));
      if (hitEv?.type === "hit") {
        const dealt = 200 - next.combatants.find((c) => c.id === "m-fire-immune")!.hp;
        expect(dealt).toBeGreaterThanOrEqual(12); // minimum of 12d6 is 12!
        verifiedHit = true;
      } else if (hitEv?.type === "miss") {
        verifiedMissStillPaysCon = true;
      }
      if (verifiedHit && verifiedMissStillPaysCon) break;
    }
    expect(verifiedHit).toBe(true);
    expect(verifiedMissStillPaysCon).toBe(true);

    // Blocked when CON-less (e.g. GSA 10 Construct) or immuneToAbilityDamage
    const constructBaltazar: Combatant = { ...baltazar, hasNoConScore: true, construct: true };
    expect(canPayAbilityDamageCost(constructBaltazar, "con", 1).ok).toBe(false);
    const immuneBaltazar: Combatant = { ...baltazar, immuneToAbilityDamage: true };
    expect(canPayAbilityDamageCost(immuneBaltazar, "con", 1).ok).toBe(false);

    const sConstruct = startCombat({ seed: 5, party: [constructBaltazar], monsters: [fireImmune], map: OPEN_MAP });
    sConstruct.turnIndex = sConstruct.initiative.findIndex((i) => i.id === constructBaltazar.id);
    expect(() =>
      applyAction(sConstruct, {
        type: "eldritch-blast",
        actorId: constructBaltazar.id,
        targetId: "m-fire-immune",
        hellfire: true,
      }),
    ).toThrow(/CON|Constituição|dano de atributo|ilegal/i);
  });

  test("Hellfire Shield NEVER auto-triggers without consent; requires explicit arm + reaction consent; consumes 1 CON and next turn swift action", () => {
    const { build } = compiledBaltazar();
    const baltazar = combatantFromBuild(build, { x: 5, y: 5 });
    const orc = makeTarget({ id: "m-orc", position: { x: 6, y: 5 }, hp: 150 });

    // 1) Default: hellfireShieldArmed === false -> melee attack does NOT open prompt or spend CON
    const s1 = startCombat({ seed: 9, party: [baltazar], monsters: [orc], map: OPEN_MAP });
    s1.turnIndex = s1.initiative.findIndex((i) => i.id === "m-orc");
    const afterUnarmed = applyAction(s1, {
      type: "attack",
      actorId: "m-orc",
      targetId: baltazar.id,
      attackId: "bite",
    });
    expect(afterUnarmed.pendingHellfireShield).toBeUndefined();
    expect(afterUnarmed.combatants.find((c) => c.id === baltazar.id)!.abilityDamage?.con ?? 0).toBe(0);

    // 2) Explicitly arm Hellfire Shield -> melee attack opens pendingHellfireShield -> decline saves CON; react blasts & spends 1 CON + next turn swift
    const s2 = startCombat({ seed: 9, party: [baltazar], monsters: [orc], map: OPEN_MAP });
    s2.turnIndex = s2.initiative.findIndex((i) => i.id === baltazar.id);
    const armed = applyAction(s2, {
      type: "toggle-hellfire-shield",
      actorId: baltazar.id,
      armed: true,
    });
    const orcTurn = applyAction(armed, { type: "end-turn", actorId: baltazar.id });
    const prompted = applyAction(orcTurn, {
      type: "attack",
      actorId: "m-orc",
      targetId: baltazar.id,
      attackId: "bite",
    });
    expect(prompted.pendingHellfireShield).toBeDefined();
    expect(prompted.pendingHellfireShield!.defenderId).toBe(baltazar.id);
    expect(prompted.pendingHellfireShield!.attackerId).toBe("m-orc");

    // Branch A: Decline saves CON and deals 0 retaliation damage
    const declined = applyAction(prompted, {
      type: "decline-hellfire-shield",
      actorId: baltazar.id,
    });
    expect(declined.pendingHellfireShield).toBeUndefined();
    expect(declined.combatants.find((c) => c.id === baltazar.id)!.abilityDamage?.con ?? 0).toBe(0);
    expect(declined.combatants.find((c) => c.id === "m-orc")!.hp).toBe(150);

    // Branch B: React deals Hellfire damage (auto-hit, Ref half), spends 1 CON, consumes next turn swift action
    const reacted = applyAction(prompted, {
      type: "hellfire-shield-react",
      actorId: baltazar.id,
    });
    expect(reacted.pendingHellfireShield).toBeUndefined();
    expect(reacted.combatants.find((c) => c.id === baltazar.id)!.abilityDamage?.con).toBe(1);
    expect(reacted.combatants.find((c) => c.id === baltazar.id)!.usedImmediateAction).toBe(true);
    expect(reacted.combatants.find((c) => c.id === "m-orc")!.hp).toBeLessThan(150);
  });

  test("Binder ritual (d20 + EBL + Cha vs DC 15), EBL 1 caps, Naberius idempotency, CON damage vs drain HP/death", () => {
    const rng = createRng(100);
    const goodCheck = resolveVestigeBindingCheck({
      rng,
      effectiveBinderLevel: 1,
      chaScore: 18, // +4
      vestigeId: "naberius",
      activePacts: [],
      nowIso: "2026-12-24T12:00:00.000Z",
    });
    expect(goodCheck.ok).toBe(true);
    if (goodCheck.ok) {
      expect(goodCheck.pact.bindingDc).toBe(15);
      expect(goodCheck.pact.expiresAtIso).toBe("2026-12-25T12:00:00.000Z");
      // Cannot bind a 2nd simultaneous vestige at EBL 1
      const secondBlocked = resolveVestigeBindingCheck({
        rng,
        effectiveBinderLevel: 1,
        chaScore: 18,
        vestigeId: "amun",
        activePacts: [goodCheck.pact],
      });
      expect(secondBlocked.ok).toBe(false);
    }
    // Cannot bind Level 2 vestige (dahlver-nar) at EBL 1
    const lvl2Blocked = resolveVestigeBindingCheck({
      rng,
      effectiveBinderLevel: 1,
      chaScore: 18,
      vestigeId: "dahlver-nar",
      activePacts: [],
    });
    expect(lvl2Blocked.ok).toBe(false);

    // CON damage vs drain: idempotent HP scaling, Naberius heals damage ONLY (not drain), hourly heals drain, CON 0 kills
    const hero = makeCombatant({
      id: "pc-con",
      name: "Teste CON",
      team: "party",
      position: { x: 2, y: 2 },
      abilities: { str: 10, dex: 10, con: 14, int: 10, wis: 10, cha: 10 },
      level: 10,
      hp: 80,
      bab: 5,
      attacks: [BITE],
    });
    // Apply 2 CON damage (14 -> 12, mod +2 -> +1 => -10 HP)
    const r1 = applyCombatantAbilityDamage(hero, "con", 2);
    expect(r1.hpDelta).toBe(-10);
    expect(hero.maxHp).toBe(70);
    expect(hero.hp).toBe(70);

    // Apply 2 CON drain (12 -> 10, mod +1 -> 0 => -10 more HP)
    const r2 = applyCombatantAbilityDrain(hero, "con", 2);
    expect(r2.hpDelta).toBe(-10);
    expect(hero.maxHp).toBe(60);
    expect(hero.hp).toBe(60);

    // Healing 2 points of ability damage recovers +10 HP (restoring ONLY damage, leaving drain intact!)
    const hDmg = healCombatantAbilityDamage(hero, 2);
    expect(hDmg.hpDelta).toBe(10);
    expect(hero.abilityDamage?.con ?? 0).toBe(0);
    expect(hero.abilityDrain?.con).toBe(2);
    expect(hero.maxHp).toBe(70);

    // Combat damage healing does NOT touch drain
    const hAgain = healCombatantAbilityDamage(hero, 5);
    expect(hAgain.hpDelta).toBe(0);
    expect(hero.abilityDrain?.con).toBe(2);

    // Hourly Naberius recovery heals ability drain cleanly
    const hDrain = healCombatantAbilityDrain(hero, 2);
    expect(hDrain.hpDelta).toBe(10);
    expect(hero.abilityDrain?.con ?? 0).toBe(0);
    expect(hero.maxHp).toBe(80);

    // CON reaching 0 kills combatant
    const fatal = applyCombatantAbilityDamage(hero, "con", 14);
    expect(fatal.died).toBe(true);
    expect(hasCondition(hero, "dead")).toBe(true);
  });

  test("Multi-DR separation (DR 2/cold iron + DR 1/adamantine) NEVER sums to 3, and GSA 10 becomes Construct with Fortification 100%", () => {
    const drs = [
      { amount: 2, bypass: "cold-iron" },
      { amount: 1, bypass: "adamantine" },
    ];
    const drHolder = { damageReduction: 0, damageReductions: drs };
    expect(resolveHighestApplicableDr(drHolder)?.amount).toBe(2); // mundane -> 2, NOT 3!
    expect(resolveHighestApplicableDr(drHolder, { material: "cold-iron" })?.amount).toBe(1); // bypasses cold iron, still hit by adamantine 1!
    expect(resolveHighestApplicableDr(drHolder, { material: "adamantine" })?.amount).toBe(2); // bypasses adamantine, still hit by cold iron 2!

    const { build } = compiledBaltazar();
    const baltazar = combatantFromBuild(build, { x: 4, y: 5 });
    const startHp = baltazar.hp;
    const dealtMundane = applyDamage(baltazar, 10, { damageType: "slashing" });
    expect(dealtMundane).toBe(8); // 10 - 2 (NOT 10 - 3!)
    expect(baltazar.hp).toBe(startHp - 8);
    const dealtColdIron = applyDamage(baltazar, 10, { damageType: "slashing", material: "cold-iron" });
    expect(dealtColdIron).toBe(9); // 10 - 1!

    // GSA 10 Construct test
    const gsa10Build: CharacterBuild = {
      id: "gsa-10",
      name: "Adepto Esmeralda",
      raceId: "human",
      classId: "warlock",
      level: 16,
      classes: [
        { classId: "warlock", level: 6 },
        { classId: "green-star-adept", level: 10 },
      ],
      alignment: "CB",
      baseScores: { str: 12, dex: 14, con: 14, int: 12, wis: 10, cha: 16 },
      feats: ["combat-casting"],
      skillRanks: {},
      weaponId: "dagger",
      armorId: null,
      shieldId: null,
      spells: [],
      xp: 120000,
      goldCp: 0,
      gmApprovedRituals: ["starmetal-infusion"],
    };
    const gsa10Sum = summarizeBuild(gsa10Build);
    const gsa10Comb = combatantFromBuild(gsa10Build, { x: 2, y: 2 });
    expect(gsa10Sum.hasNoConScore).toBe(true);
    expect(gsa10Comb.hasNoConScore).toBe(true);
    expect(gsa10Comb.construct).toBe(true);
    expect(gsa10Comb.fortificationPercent).toBe(100);
    expect(canPayAbilityDamageCost(gsa10Comb, "con", 1).ok).toBe(false);
  });

  test("Historical equipment stacking (Soulfire Leather +3 + Ectoplasmic Skin +8 -> 8 not 11, maxDex 2, ACP -6), Ring of Freedom of Movement, Goggles, Banner", () => {
    const { build, summary } = compiledBaltazar();
    const baltazar = combatantFromBuild(build, { x: 4, y: 5 });

    // Armor bonus is max(3, 8) = 8 (NOT 11!)
    const armorPart = summary.acParts.find((p) => p.label === "armadura");
    expect(armorPart?.value).toBe(8);
    // Effective maxDex is min(6, 2) = 2 -> DEX 16 (+3) clamped to +2!
    const dexPart = summary.acParts.find((p) => p.label === "Destreza");
    expect(dexPart?.value).toBe(2);
    // Shield +4 from Bracers of Shield
    expect(summary.acParts.find((p) => p.label === "escudo")?.value).toBe(4);
    // Natural armor: Tooth of Dahlver-Nar (+2) + GSA Lv 1 (+1) = +3
    expect(summary.acParts.find((p) => p.label === "natural")?.value).toBe(3);

    // Freedom of Movement, Soulfire, Goggles, Banner immunities active on combatant
    expect(baltazar.freedomOfMovement).toBe(true);
    expect(baltazar.deathAndNegativeEnergyImmune).toBe(true);
    expect(baltazar.blindnessImmune).toBe(true);
    expect(baltazar.fearAuraSuppressRadiusFeet).toBe(20);

    // Freedom of Movement blocks paralysis & entangled; Goggles blocks blinded
    addCondition(baltazar, "paralyzed");
    addCondition(baltazar, "entangled");
    addCondition(baltazar, "blinded");
    expect(hasCondition(baltazar, "paralyzed")).toBe(false);
    expect(hasCondition(baltazar, "entangled")).toBe(false);
    expect(hasCondition(baltazar, "blinded")).toBe(false);
  });

  test("Legacy Import Contract: blocks unauthorized gm-legacy-import, excludes incomplete draft from combatantSmoke, preserves sandbox isolation, persists Warlock/CON HeroVitals, and reports Marcos confirmations", () => {
    // 1) Unauthorized gm-legacy-import blocked when server-side allowLegacyImport/legacyImportActor are missing
    const draftBp = buildBaltazarLegacyDraftBlueprint();
    const unauth = compileAndValidateCharacterBlueprint(draftBp, { seed: 27 });
    expect(unauth.valid).toBe(false);
    expect(unauth.errors.some((e) => e.code === "LEGACY_IMPORT_NOT_AUTHORIZED")).toBe(true);

    // 2) Honest incomplete draft compiles for preview/reconciliation ONLY with combatantSmoke === null
    const draftPreview = compileAndValidateCharacterBlueprint(draftBp, GM_LEGACY_OPTS);
    expect(draftPreview.valid, JSON.stringify(draftPreview.errors)).toBe(true);
    expect(draftPreview.combatantSmoke).toBeNull();
    expect(draftPreview.build?.legacyImport?.authorizedByUserId).toBe("gm-rogerio");
    expect(draftPreview.build?.legacyImport?.authorizedCampaignId).toBe("camp-cinzas");
    expect(draftPreview.build?.legacyImport?.historicalBuffs).toHaveLength(3);
    expect(draftPreview.build?.legacyImport?.historicalBuffs?.every((b) => !b.activeByDefault)).toBe(true);
    expect(BALTAZAR_LEGACY_OBSERVED.historicalInventoryTotalGp).toBe(114_660);
    expect(BALTAZAR_PENDING_CONFIRMATIONS.length).toBeGreaterThanOrEqual(8);
    expect(formatBaltazarGmReportPt()).toContain("Marcos Paz");
    expect(formatBaltazarGmReportPt()).toContain("Naberius");

    // 3) Arena Sandbox isolation: mutating combatant CON/pacts/uses NEVER mutates source CharacterBuild
    const { build: officialBuild } = compiledBaltazar();
    const snapshotBefore = JSON.stringify(officialBuild);
    const sandboxCombatant = combatantFromBuild(structuredClone(officialBuild), { x: 4, y: 5 });
    const s = startCombat({
      seed: 15,
      party: [sandboxCombatant],
      monsters: [makeTarget({ id: "m-sbx", position: { x: 7, y: 5 } })],
      map: OPEN_MAP,
    });
    s.turnIndex = s.initiative.findIndex((i) => i.id === sandboxCombatant.id);
    const afterBlast = applyAction(s, {
      type: "eldritch-blast",
      actorId: sandboxCombatant.id,
      targetId: "m-sbx",
      hellfire: true,
    });
    const afterResilience = applyAction(afterBlast, {
      type: "fiendish-resilience",
      actorId: sandboxCombatant.id,
    });
    const mutated = afterResilience.combatants.find((c) => c.id === sandboxCombatant.id)!;
    expect(mutated.abilityDamage?.con).toBe(1);
    expect(mutated.fiendishResilienceRemaining).toBe(0);
    // Original build untouched!
    expect(JSON.stringify(officialBuild)).toBe(snapshotBefore);

    // 3b) Fatia 4 HeroVitals persistence round-trip preserves Warlock daily uses + CON damage/drain
    applyCombatantAbilityDrain(mutated, "con", 2);
    const persistedVitals = extractHeroVitals(mutated, "2026-12-24T20:30:00.000Z");
    expect(persistedVitals.dailyClassResources?.fiendishResilienceRemaining).toBe(0);
    expect(persistedVitals.abilityDamage?.con).toBe(1);
    expect(persistedVitals.abilityDrain?.con).toBe(2);
    const nextEncounterCombatant = combatantFromBuild(structuredClone(officialBuild), { x: 4, y: 5 });
    applyHeroVitalsToCombatant(nextEncounterCombatant, persistedVitals);
    expect(nextEncounterCombatant.fiendishResilienceRemaining).toBe(0);
    expect(nextEncounterCombatant.abilityDamage?.con).toBe(1);
    expect(nextEncounterCombatant.abilityDrain?.con).toBe(2);
    expect(nextEncounterCombatant.maxHp).toBe(mutated.maxHp);

    // 4) API/Engine rejects tampered payloads (non-warlock attempting eldritch-blast or hellfire)
    const plainFighter = makeCombatant({
      id: "pc-fighter",
      name: "Guerreiro",
      team: "party",
      position: { x: 4, y: 5 },
      abilities: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10 },
      hp: 30,
      bab: 3,
      attacks: [BITE],
    });
    const sTamper = startCombat({ seed: 3, party: [plainFighter], monsters: [makeTarget({ id: "m-1" })], map: OPEN_MAP });
    sTamper.turnIndex = sTamper.initiative.findIndex((i) => i.id === "pc-fighter");
    expect(() =>
      applyAction(sTamper, {
        type: "eldritch-blast",
        actorId: "pc-fighter",
        targetId: "m-1",
      }),
    ).toThrow();
    expect(getLegalActions(sTamper, "pc-fighter").some((a) => a.type === "eldritch-blast")).toBe(false);

    // 5) validateBuild passes cleanly on valid candidate build
    expect(validateBuild(officialBuild)).toHaveLength(0);
  });
});
