import { expect, test } from "vitest";
import { getSpellShard } from "@/lib/data/compendium/shards";
import { resolveCompendiumEntry, searchCompendium } from "@/lib/data/compendium/query";
import { getSpell } from "./catalog";
import { getSpellCoverage } from "./coverage-matrix";
import { getHonestCatalogSupportForSpell, isSpellRuntimeExecutable } from "./runtime-contract";
import { getPriorityVerifiedIngress, PRIORITY_VERIFIED_SPELL_IDS } from "./verified-priority-ingress";
import { resolveSpellCapability } from "@/components/sheet/grimoire/spellCapability";

test("six real QA paths earn only partial, exact modes and no further capability", () => {
  const expected = {
    "magic-fang-greater": ["arenaOnline", "arenaLocal"],
    longstrider: ["arenaOnline", "arenaLocal", "storySolo", "storyCoop"],
    "resist-energy": ["arenaOnline", "arenaLocal"],
    "protection-from-energy": ["arenaOnline"],
    "righteous-might": ["arenaOnline"],
    "invisibility-greater": ["arenaOnline"],
  };
  expect([...PRIORITY_VERIFIED_SPELL_IDS].sort()).toEqual(Object.keys(expected).sort());
  const spells = getSpellShard();
  expect(spells).toHaveLength(615);
  expect(spells.filter(s => s.support === "automated")).toHaveLength(61);
  expect(spells.filter(s => s.support === "partial")).toHaveLength(15);
  expect(spells.filter(s => s.support === "reference")).toHaveLength(539);
  for (const [id, scopes] of Object.entries(expected)) {
    const entry = resolveCompendiumEntry(id,"spell");
    expect(entry.support,id).toBe("partial");
    expect(entry.supportedModes,id).toEqual(scopes.includes("storySolo")?["compendium","sheet","arena","story","mesa"]:["compendium","sheet","arena","mesa"]);
    expect(searchCompendium({query:id.replaceAll("-"," "),kinds:["spell"],support:["partial"],mode:"arena"}).items.some(e=>e.id===id),id).toBe(true);
    expect(getSpell(id).support,id).toBe("partial");
    expect(getHonestCatalogSupportForSpell(id),id).toBe("partial");
    expect(getSpellCoverage(id)?.verifiedPriorityIngress,id).toEqual(scopes);
    expect(getSpellCoverage(id)?.limitationsPt,id).toMatch(/Suporte parcial/);
    expect(resolveSpellCapability({spellId:id}).category,id).toBe("combat-route-partial");
    expect(resolveSpellCapability({spellId:id}).canCastNow,id).toBe(false);
  }
  for(const id of ["stoneskin","shield-other","restoration","restoration-greater","true-seeing"]){
    expect(getPriorityVerifiedIngress(id),id).toBeNull();
    expect(getHonestCatalogSupportForSpell(id),id).toBe("reference");
    expect(isSpellRuntimeExecutable(id),id).toBe(false);
  }
  for(const id of ["magic-fang","magic-weapon-greater","freedom-of-movement","shatter","dictum","detect-poison","create-water"]){
    expect(getPriorityVerifiedIngress(id),id).toBeNull();
    expect(getHonestCatalogSupportForSpell(id),id).toBe("reference");
  }
});
