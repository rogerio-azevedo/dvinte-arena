import { describe, it, expect } from "vitest";
import { getMonster } from "@/lib/data/srd/monsters";
import { buildCombatantFromUnit } from "@/lib/game/gm-campaign/creatures";
import { SUMMON_OPTIONS } from "./catalog";
import {
  applySrdSummonTemplate,
  isSummonOptionDryFlatEligible,
  listLegalSummonOptions,
  parseMonsterHitDiceCount,
  verifySrdSummonTemplateApplied,
} from "./templates";
import {
  confirmSummonCompletion,
  confirmSummonStart,
  completeSummon,
  planSummonStart,
  summonLifecycleFingerprint,
} from "./planner";

describe("P3B SRD Celestial & Fiendish templates and legal option filtering", () => {
  it("parses whole and fractional HD strictly and rejects malformed strings", () => {
    expect(parseMonsterHitDiceCount("1d8+2 (6 hp)")).toBe(1);
    expect(parseMonsterHitDiceCount("1/4 d8 (1 hp)")).toBe(1);
    expect(parseMonsterHitDiceCount("3d8+15 (28 hp)")).toBe(3);
    expect(parseMonsterHitDiceCount("12d10+60 (126 hp)")).toBe(12);
    expect(parseMonsterHitDiceCount(undefined)).toBeNull();
    expect(parseMonsterHitDiceCount("unknown")).toBeNull();
  });

  it("applies Celestial and Fiendish SRD traits across HD tiers and verifies post-conditions", () => {
    const dogDef = getMonster("dog"); // 1 HD Animal -> Celestial
    const dogBase = buildCombatantFromUnit(
      { unitId: "summon:a:0", label: dogDef.name, source: { kind: "srd", templateId: "dog" }, team: "party", position: { x: 1, y: 1 }, control: "auto" },
      {},
    );
    const celDog = applySrdSummonTemplate(dogBase, "celestial", dogDef, "LB")!;
    expect(celDog).not.toBeNull();
    expect(celDog.name).toBe("Cão celestial");
    expect(celDog.creatureType).toBe("Magical Beast");
    expect(celDog.alignment).toBe("LB");
    expect(celDog.abilities.int).toBe(3);
    expect(celDog.damageResistances).toMatchObject({ acid: 5, cold: 5, electricity: 5 });
    expect(celDog.damageReduction).toBe(0);
    expect(celDog.spellResistance).toBe(6);
    expect(celDog.activeEffects?.some((e) => e.effectSpecId === "darkvision")).toBe(true);
    expect(celDog.activeEffects?.find((e) => e.effectSpecId === "template:celestial-smite")?.label).toBe(
      "Destruir o Mal 1/dia (+1 dano)",
    );
    expect(verifySrdSummonTemplateApplied(celDog, "celestial", dogDef, "LB")).toBe(true);
    // Raw untemplated dog fails verification and never substitutes for celestial dog.
    expect(verifySrdSummonTemplateApplied(dogBase, "celestial", dogDef, "LB")).toBe(false);
    // Alignment mismatch refused.
    expect(applySrdSummonTemplate(dogBase, "celestial", dogDef, "CM")).toBeNull();

    const wolfDef = getMonster("wolf"); // 2 HD Animal -> Fiendish
    const wolfBase = buildCombatantFromUnit(
      { unitId: "summon:b:0", label: wolfDef.name, source: { kind: "srd", templateId: "wolf" }, team: "party", position: { x: 1, y: 1 }, control: "auto" },
      {},
    );
    const fiendWolf = applySrdSummonTemplate(wolfBase, "fiendish", wolfDef, "LM")!;
    expect(fiendWolf.name).toBe("Lobo infernal");
    expect(fiendWolf.creatureType).toBe("Magical Beast");
    expect(fiendWolf.abilities.int).toBe(3);
    expect(fiendWolf.damageResistances).toMatchObject({ cold: 5, fire: 5 });
    expect(fiendWolf.spellResistance).toBe(7);
    expect(fiendWolf.damageReduction).toBe(0);
    expect(verifySrdSummonTemplateApplied(fiendWolf, "fiendish", wolfDef, "LM")).toBe(true);

    // 4-7 HD tier: DR 5/magic, res 5, SR HD+5, CR +1
    const apeDef = getMonster("ape"); // 4d8+11
    const apeBase = buildCombatantFromUnit(
      { unitId: "summon:c:0", label: apeDef.name, source: { kind: "srd", templateId: "ape" }, team: "party", position: { x: 1, y: 1 }, control: "auto" },
      {},
    );
    const fiendApe = applySrdSummonTemplate(apeBase, "fiendish", apeDef, "LM")!;
    expect(fiendApe.damageReduction).toBe(5);
    expect(fiendApe.damageReductionBypass).toBe("magic");
    expect(fiendApe.damageResistances).toMatchObject({ cold: 5, fire: 5 });
    expect(fiendApe.spellResistance).toBe(9);
    expect(fiendApe.cr).toBe(apeDef.cr + 1);
    expect(verifySrdSummonTemplateApplied(fiendApe, "fiendish", apeDef, "LM")).toBe(true);

    // 12+ HD tier: DR 10/magic, res 10, SR capped at 25, CR +2, Smite capped at +20
    const elephantDef = getMonster("elephant"); // 11 HD -> DR 5, res 10, SR 16
    const elephantBase = buildCombatantFromUnit(
      { unitId: "summon:d:0", label: elephantDef.name, source: { kind: "srd", templateId: "elephant" }, team: "party", position: { x: 1, y: 1 }, control: "auto" },
      {},
    );
    const celElephant = applySrdSummonTemplate(elephantBase, "celestial", elephantDef, "LB")!;
    expect(celElephant.damageReduction).toBe(5);
    expect(celElephant.damageResistances).toMatchObject({ acid: 10, cold: 10, electricity: 10 });
    expect(celElephant.spellResistance).toBe(16);
    expect(celElephant.cr).toBe(elephantDef.cr + 2);
    expect(verifySrdSummonTemplateApplied(celElephant, "celestial", elephantDef, "LB")).toBe(true);
  });

  it("keeps manual variants, aquatic, fly-only, large footprints, and synthetic casters out of dry/flat host eligibility", () => {
    const find = (family: "monster" | "nature", tier: number, key: string) =>
      SUMMON_OPTIONS.find((o) => o.family === family && o.tier === tier && o.key === key)!;

    expect(isSummonOptionDryFlatEligible(find("nature", 1, "wolf"))).toBe(true);
    expect(isSummonOptionDryFlatEligible(find("nature", 1, "porpoise"))).toBe(false); // aquatic
    expect(isSummonOptionDryFlatEligible(find("nature", 2, "crocodile"))).toBe(false); // synthetic caster archetype
    expect(isSummonOptionDryFlatEligible(find("nature", 2, "air-elemental-small"))).toBe(false); // flyOnly
    expect(isSummonOptionDryFlatEligible(find("nature", 2, "fire-elemental-small"))).toBe(true);
    expect(isSummonOptionDryFlatEligible(find("nature", 3, "dire-wolf"))).toBe(false); // Large footprint
    expect(isSummonOptionDryFlatEligible(find("nature", 3, "satyr"))).toBe(false); // variantManual
    expect(isSummonOptionDryFlatEligible(find("monster", 2, "lemure"))).toBe(false); // catalog-id-missing
    expect(isSummonOptionDryFlatEligible(find("monster", 1, "celestial-dog"), { allowTemplates: false })).toBe(false);
    expect(isSummonOptionDryFlatEligible(find("monster", 1, "celestial-dog"), { allowTemplates: true })).toBe(true);
    expect(isSummonOptionDryFlatEligible(find("monster", 1, "fiendish-dire-rat"), { allowTemplates: true })).toBe(true);
    expect(isSummonOptionDryFlatEligible(find("monster", 3, "dretch"), { allowTemplates: true })).toBe(false); // caster archetype
  });

  it("planner opt-in allowVerifiedTemplates permits Celestial/Fiendish while preserving manual defaults and alignment rules", () => {
    const baseStart = {
      actionId: "a1",
      encounterId: "e1",
      actorId: "pc",
      controllerId: "owner",
      actorIdNamespace: "123e4567-e89b-42d3-a456-426614174000",
      expectedRevision: 1,
      spellId: "summon-monster-i" as const,
      optionKey: "celestial-dog",
      optionTier: 1 as const,
      count: "one" as const,
      casterLevel: 3,
      casterTurn: 1,
      spellSource: "cleric" as const,
      casterAlignment: "NB" as const,
      deityAlignment: "NB" as const,
      sourceAuthorized: true,
      componentsAvailable: true,
      canConcentrate: true,
    };
    // Without opt-in, stays manual.
    expect(planSummonStart(confirmSummonStart(baseStart))).toMatchObject({
      kind: "manual",
      reason: "exact-monster-variant-not-implemented",
    });
    // With opt-in, legal Celestial Dog plans and completes with appliedTemplate.
    const plan = planSummonStart(confirmSummonStart({ ...baseStart, allowVerifiedTemplates: true }));
    expect(plan.kind).toBe("casting");
    if (plan.kind !== "casting") throw Error("expected casting");
    const cells = Array.from({ length: 10 }, (_, y) => Array.from({ length: 10 }, (_, x) => `${x},${y}`)).flat();
    const completed = completeSummon(
      plan,
      confirmSummonCompletion({
        actionId: "a1",
        encounterId: "e1",
        actorId: "pc",
        expectedRevision: 2,
        currentRevision: 2,
        currentLifecycleFingerprint: summonLifecycleFingerprint(plan),
        casterTurn: 2,
        uninterrupted: true,
        concentrationSucceeded: true,
        casterPosition: { x: 1, y: 1 },
        width: 10,
        height: 10,
        knownCells: cells,
        blockedCells: [],
        occupiedCells: ["1,1"],
        lineOfEffectCells: cells,
        aquaticCells: [],
        environmentVerified: true,
        flatGeometryVerified: true,
        casterSingleCellGrounded: true,
        placementSupported: true,
        positions: [{ x: 2, y: 1 }],
      }),
    );
    expect(completed.kind).toBe("completed");
    if (completed.kind !== "completed") throw Error("expected completed");
    expect(completed.actors[0]).toMatchObject({
      sourceMonsterId: "dog",
      appliedTemplate: "celestial",
      alignment: "LB",
      awardsXP: false,
      dropsLoot: false,
    });
    // Opposed alignment still blocked even with allowVerifiedTemplates!
    expect(
      planSummonStart(
        confirmSummonStart({
          ...baseStart,
          optionKey: "fiendish-dire-rat",
          allowVerifiedTemplates: true,
        }),
      ),
    ).toMatchObject({ kind: "blocked", reason: "opposed-descriptor" });
    // Manual variant (Lemure) stays manual even with allowVerifiedTemplates!
    expect(
      planSummonStart(
        confirmSummonStart({
          ...baseStart,
          spellId: "summon-monster-ii",
          optionKey: "lemure",
          optionTier: 2,
          casterAlignment: "LM",
          deityAlignment: "LM",
          allowVerifiedTemplates: true,
        }),
      ),
    ).toMatchObject({ kind: "manual", reason: "exact-monster-variant-not-implemented" });
  });

  it("listLegalSummonOptions enforces alignment opposition, blackguard evil-only, wizard freedom, and tier counts", () => {
    const clericGoodSm1 = listLegalSummonOptions({
      spellId: "summon-monster-i",
      spellSource: "cleric",
      casterAlignment: "LB",
      deityAlignment: "LB",
      allowTemplates: true,
      dryFlatOnly: true,
    });
    expect(clericGoodSm1.length).toBeGreaterThan(0);
    // LB Cleric cannot summon chaotic or evil creatures.
    expect(clericGoodSm1.every((o) => !o.option.descriptors.includes("evil") && !o.option.descriptors.includes("chaos"))).toBe(true);
    expect(clericGoodSm1.some((o) => o.option.key === "celestial-dog" && o.count === "one")).toBe(true);

    const wizardSm2 = listLegalSummonOptions({
      spellId: "summon-monster-ii",
      spellSource: "wizard",
      allowTemplates: true,
      dryFlatOnly: true,
    });
    expect(wizardSm2.some((o) => o.option.key === "fiendish-wolf" && o.count === "one")).toBe(true);
    expect(wizardSm2.some((o) => o.option.key === "celestial-dog" && o.count === "d3")).toBe(true);
    expect(wizardSm2.some((o) => o.option.key === "fiendish-dire-rat" && o.count === "d3")).toBe(true);

    const blackguardSm2 = listLegalSummonOptions({
      spellId: "summon-monster-ii",
      spellSource: "blackguard",
      casterAlignment: "LM",
      allowTemplates: true,
      dryFlatOnly: true,
    });
    expect(blackguardSm2.every((o) => o.option.descriptors.includes("evil"))).toBe(true);

    const druidSna3 = listLegalSummonOptions({
      spellId: "summon-natures-ally-iii",
      spellSource: "druid",
      casterAlignment: "N",
      divineNoDeity: true,
      allowTemplates: true,
      dryFlatOnly: true,
    });
    expect(druidSna3.some((o) => o.option.key === "wolf" && o.option.tier === 1 && o.count === "d4+1")).toBe(true);
    expect(druidSna3.some((o) => o.option.key === "bear-black" && o.option.tier === 2 && o.count === "d3")).toBe(true);
    expect(druidSna3.some((o) => o.option.key === "fire-elemental-small" && o.option.tier === 2 && o.count === "d3")).toBe(true);
    expect(druidSna3.some((o) => o.option.key === "thoqqua" && o.option.tier === 3 && o.count === "one")).toBe(true);
    expect(druidSna3.some((o) => o.option.key === "satyr")).toBe(false);
  });
});
