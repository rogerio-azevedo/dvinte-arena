import { describe, expect, test } from "vitest";
import { CLERIC_CORE_DOMAINS } from "@/lib/data/compendium/glossary";
import weaponsJson from "@/lib/data/compendium/generated/weapons.json";
import {
  DEITIES_CATALOG,
  DEITY_CAUSE_ID,
  allowedClericAlignmentsForDeity,
  clericDeityAlignmentError,
  clericDeityRaceError,
  clericDomainDeityError,
  domainAlignmentError,
  formatDeityLabelPt,
  getClericDomain,
  getDeity,
  isValidDeityId,
  matchesDeityQuery,
  recommendedDeitiesFor,
  selectableDomainsForCleric,
} from "./index";

describe("D&D 3.5 deities catalog", () => {
  test("contains all 19 core PHB 3.5 deities with valid domains and compendium weapons", () => {
    expect(DEITIES_CATALOG).toHaveLength(19);
    const ids = new Set(DEITIES_CATALOG.map((d) => d.id));
    expect(ids.size).toBe(19);

    const weaponIds = new Set(weaponsJson.map((w) => w.id));
    const coveredDomains = new Set<string>();

    for (const deity of DEITIES_CATALOG) {
      expect(isValidDeityId(deity.id)).toBe(true);
      expect(weaponIds.has(deity.favoredWeaponId), deity.id).toBe(true);
      expect(deity.domains.length).toBeGreaterThanOrEqual(3);
      for (const domId of deity.domains) {
        expect(getClericDomain(domId), `${deity.id}:${domId}`).toBeDefined();
        coveredDomains.add(domId);
      }
      // Every deity + every allowed Cleric alignment must still have at least 2 selectable domains
      const allowed = allowedClericAlignmentsForDeity(deity);
      expect(allowed.length).toBeGreaterThanOrEqual(2);
      for (const alignment of allowed) {
        const selectable = selectableDomainsForCleric(deity.id, alignment);
        expect(
          selectable.length,
          `${deity.id} (${alignment}) must offer >= 2 domains`,
        ).toBeGreaterThanOrEqual(2);
      }
    }

    // All 22 core SRD 3.5 Cleric domains are granted by at least one PHB deity
    for (const coreDom of CLERIC_CORE_DOMAINS) {
      expect(coveredDomains.has(coreDom), coreDom).toBe(true);
    }

    expect(isValidDeityId(DEITY_CAUSE_ID)).toBe(true);
    expect(isValidDeityId("unknown-god")).toBe(false);
    expect(formatDeityLabelPt("pelor")).toBe("Pelor");
    expect(formatDeityLabelPt(DEITY_CAUSE_ID)).toBe("Causa ou Ideal");
    expect(formatDeityLabelPt(undefined)).toBeNull();
  });

  test("enforces PHB 3.5 one-step alignment, True Neutral rule, and St. Cuthbert non-evil exception", () => {
    const pelor = getDeity("pelor")!;
    expect(allowedClericAlignmentsForDeity(pelor)).toEqual(["LB", "NB", "CB"]);
    expect(clericDeityAlignmentError(pelor, "N")).toContain("Neutro autêntico");
    expect(clericDeityAlignmentError(pelor, "LM")).toContain("até um passo");

    const heironeous = getDeity("heironeous")!;
    expect(allowedClericAlignmentsForDeity(heironeous)).toEqual(["LB", "NB", "LN"]);

    const stCuthbert = getDeity("st-cuthbert")!;
    expect(allowedClericAlignmentsForDeity(stCuthbert)).toEqual(["LB", "LN"]);
    expect(clericDeityAlignmentError(stCuthbert, "LM")).toContain("St. Cuthbert");

    const weeJas = getDeity("wee-jas")!;
    expect(allowedClericAlignmentsForDeity(weeJas)).toEqual(["LB", "LN", "LM"]);

    const obadHai = getDeity("obad-hai")!;
    expect(allowedClericAlignmentsForDeity(obadHai)).toEqual(["NB", "LN", "N", "CN", "NM"]);

    const hextor = getDeity("hextor")!;
    expect(allowedClericAlignmentsForDeity(hextor)).toEqual(["LN", "LM", "NM"]);

    const gruumsh = getDeity("gruumsh")!;
    expect(allowedClericAlignmentsForDeity(gruumsh)).toEqual(["CN", "NM", "CM"]);
  });

  test("enforces racial deity Cleric restrictions and alignment domain rules", () => {
    const moradin = getDeity("moradin")!;
    expect(clericDeityRaceError(moradin, "dwarf")).toBeNull();
    expect(clericDeityRaceError(moradin, "human")).toContain("Anão");

    const corellon = getDeity("corellon-larethian")!;
    expect(clericDeityRaceError(corellon, "elf")).toBeNull();
    expect(clericDeityRaceError(corellon, "half-elf")).toBeNull();
    expect(clericDeityRaceError(corellon, "dwarf")).toContain("Elfo ou Meio-Elfo");

    const pelor = getDeity("pelor")!;
    expect(clericDeityRaceError(pelor, "dwarf")).toBeNull();
    expect(clericDomainDeityError("domain:sun", "pelor")).toBeNull();
    expect(clericDomainDeityError("domain:travel", "pelor")).toContain("Pelor");
    expect(clericDomainDeityError("domain:glory", "pelor", true)).toBeNull();

    expect(domainAlignmentError("domain:good", "NB")).toBeNull();
    expect(domainAlignmentError("domain:good", "LN")).toContain("Boa");
    expect(domainAlignmentError("domain:evil", "NM")).toBeNull();
    expect(domainAlignmentError("domain:evil", "LN")).toContain("Maligna");
    expect(domainAlignmentError("domain:law", "LB")).toBeNull();
    expect(domainAlignmentError("domain:law", "NB")).toContain("Leal");
    expect(domainAlignmentError("domain:chaos", "CB")).toBeNull();
    expect(domainAlignmentError("domain:chaos", "NB")).toContain("Caótica");
  });

  test("supports accent-insensitive search and race/class recommendations", () => {
    const cuthbert = getDeity("st-cuthbert")!;
    expect(matchesDeityQuery(cuthbert, "sao cuthbert")).toBe(true);
    expect(matchesDeityQuery(cuthbert, "retribuicao")).toBe(true);

    const garl = getDeity("garl-glittergold")!;
    expect(matchesDeityQuery(garl, "ouro liquido")).toBe(true);

    const moradin = getDeity("moradin")!;
    expect(matchesDeityQuery(moradin, "martelo de guerra")).toBe(true);

    expect(recommendedDeitiesFor("dwarf", "fighter").map((d) => d.id)).toContain("moradin");
    expect(recommendedDeitiesFor("human", "paladin").map((d) => d.id)).toContain("heironeous");
    expect(recommendedDeitiesFor("human", "druid").map((d) => d.id)).toContain("obad-hai");
  });
});
