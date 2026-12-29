import { expect, test } from "vitest";
import { getSpellShard } from "@/lib/data/compendium/shards";
import { resolveCompendiumEntry, searchCompendium } from "@/lib/data/compendium/query";
import { getSpell } from "./catalog";
import { getSpellCoverage } from "./coverage-matrix";
import { getHonestCatalogSupportForSpell, isSpellRuntimeExecutable } from "./runtime-contract";
import { getPriorityVerifiedIngress, nightVerifiedSupportedModes, PRIORITY_VERIFIED_SPELL_IDS } from "./verified-priority-ingress";
import { resolveSpellCapability } from "@/components/sheet/grimoire/spellCapability";

test("fifty scoped real QA paths earn only partial, exact modes and no further capability", () => {
  const expected = {
    "magic-fang-greater": ["arenaOnline", "arenaLocal"],
    longstrider: ["arenaOnline", "arenaLocal", "storySolo", "storyCoop"],
    "resist-energy": ["arenaOnline", "arenaLocal"],
    "protection-from-energy": ["arenaOnline"],
    "righteous-might": ["arenaOnline"],
    "invisibility-greater": ["arenaOnline"],
    "magic-weapon-greater": ["arenaOnline"],
    "magic-fang": ["arenaOnline", "arenaLocal"],
    "death-ward": ["arenaOnline", "arenaLocal"],
    "freedom-of-movement": ["arenaOnline"],
    "spell-resistance": ["arenaOnline"],
    "mirror-image": ["arenaOnline", "arenaLocal"],
    "cure-light-wounds-mass": ["arenaOnline"],
    "cure-moderate-wounds-mass": ["arenaOnline"],
    "cure-serious-wounds-mass": ["arenaOnline"],
    "cure-critical-wounds-mass": ["arenaOnline"],
    "dispel-magic-greater": ["arenaOnline"],
    "spell-immunity": ["arenaOnline"],
    "restoration-lesser": ["arenaOnline"],
    "remove-paralysis": ["arenaOnline", "gmMesaCombat"],
    "remove-disease": ["arenaOnline"],
    "magic-weapon": ["arenaOnline"],
    "protection-from-evil": ["arenaOnline"],
    "remove-blindness-deafness": ["arenaOnline"],
    "heal-mass": ["arenaOnline"],
    "blink": ["arenaOnline"],
    "blur": ["arenaOnline"],
    "displacement": ["arenaOnline"],
    "invisibility": ["arenaPvp"],
    "light": ["arenaOnline"],
    "daylight": ["arenaOnline"],
    "darkvision": ["arenaOnline"],
    "see-invisibility": ["arenaPvp"],
    "fly": ["arenaOnline"],
    "obscuring-mist": ["arenaOnline"],
    "fog-cloud": ["arenaOnline"],
    "solid-fog": ["arenaOnline"],
    "darkness": ["arenaOnline"],
    "blindness-deafness": ["arenaOnline", "arenaPvp"],
    "glitterdust": ["arenaOnline", "arenaPvp"],
    "silence": ["arenaOnline"],
    "sleet-storm": ["arenaOnline"],
    "hold-monster": ["arenaOnline", "arenaPvp"],
    "antimagic-field": ["arenaOnline"],
    "polymorph": ["arenaOnline"],
    "break-enchantment": ["arenaOnline"],
    "charm-person": ["arenaOnline"],
    "finger-of-death": ["arenaPvp"],
    "power-word-kill": ["arenaPvp"],
    "draconic-polymorph": ["arenaPvp"],
  };
  expect([...PRIORITY_VERIFIED_SPELL_IDS].sort()).toEqual(Object.keys(expected).sort());
  const spells = getSpellShard();
  expect(spells).toHaveLength(618);
  expect(spells.filter(s => s.support === "automated")).toHaveLength(61);
  expect(spells.filter(s => s.support === "partial")).toHaveLength(64);
  expect(spells.filter(s => s.support === "reference")).toHaveLength(493);
  for (const [id, scopes] of Object.entries(expected)) {
    const entry = resolveCompendiumEntry(id,"spell");
    expect(entry.support,id).toBe("partial");
    expect(entry.supportedModes,id).toEqual(nightVerifiedSupportedModes(id)??(scopes.includes("storySolo")?["compendium","sheet","arena","story","mesa"]:["compendium","sheet","arena","mesa"]));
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
  for(const id of ["dominate-person","feather-fall","shatter","dictum","detect-poison","create-water"]){
    expect(getPriorityVerifiedIngress(id),id).toBeNull();
    expect(getHonestCatalogSupportForSpell(id),id).toBe("reference");
  }
});


test("night proof promotes only its three labels, preserves mode limits and cannot grant cast permission",()=>{
  for(const id of ["finger-of-death","power-word-kill"]){
    const cap=resolveSpellCapability({spellId:id,snapshotSupport:"reference",catalogLimitationsPt:"Consulta até QA",legalActionAuthorized:false});
    expect(cap).toMatchObject({catalogSupport:"partial",canCastNow:false,staleSnapshotDetected:true});
    expect(cap.catalogLimitationsPt).toMatch(/PvP.*mobile 390/);
    expect(cap.catalogLimitationsPt).toContain("não comprova História, Mesa");
    expect(getSpellCoverage(id)?.surfaces).toMatchObject({arenaOnline:"partial",arenaLocal:"reference",story:"reference",gmMesaCombat:"reference",gmMesaExploration:"reference",mcpCopilot:"reference"});
    expect(resolveCompendiumEntry(id,"spell").supportedModes).toEqual(["compendium","sheet","arena"]);
  }
  const drac=resolveSpellCapability({spellId:"draconic-polymorph",snapshotSupport:"reference"});
  expect(drac).toMatchObject({catalogSupport:"partial",route:"transform",castActionExecutable:false,canCastNow:false});
  expect(drac.catalogLimitationsPt).toContain("Não é ativação direta do pergaminho");
  expect(drac.catalogLimitationsPt).toContain("sem ritual pela interface");
  expect(getSpellCoverage("draconic-polymorph")?.surfaces).toMatchObject({arenaOnline:"partial",arenaLocal:"reference",story:"reference",gmMesaCombat:"partial",gmMesaExploration:"reference",mcpCopilot:"reference"});
  for(const id of ["ray-of-exhaustion","spell-jump","remove-curse","bestow-curse"]){
    expect(getHonestCatalogSupportForSpell(id),id).toBe("reference");expect(getPriorityVerifiedIngress(id),id).toBeNull();
  }
});
