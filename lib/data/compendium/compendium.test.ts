import fs from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import {
  COMPENDIUM_RULESET,
  COMPENDIUM_RULES_VERSION,
  OGL_NOTICE_PT,
  OGL_PRODUCT_IDENTITY_BLOCKLIST,
  OGL_SECTION_15,
  SRD_UPSTREAM_SOURCE,
  UnknownCompendiumEntryError,
  composeWeapon,
  findCompendiumEntry,
  getCompendiumIndex,
  getCompendiumManifest,
  hydrateLegacyInventory,
  listCompendiumEntries,
  resolveCompendiumEntry,
  resolveComposedWeaponById,
  searchCompendium,
  type WeaponEntry,
} from "./index";
import { GOODS, MAGIC_ITEMS, WEAPONS, getCatalogItem, getWeapon, resolveLoadout } from "@/lib/data/srd";
import { combatantFromBuild, summarizeBuild } from "@/lib/game/build-character";
import { priceCp } from "@/lib/game/shop";
import { SPELLS, getSpell } from "@/lib/rules/spells/catalog";
import type { CharacterBuild } from "@/lib/rules/types";
import { runPhase0Audit } from "@/scripts/compendium/audit-current";
import { buildVerticalSliceFromSrd } from "@/scripts/compendium/import-srd";

const SRD_CACHE_DIR = path.resolve(process.cwd(), ".cache/srd-v3.5-md");

describe("Compêndio SRD 3.5 — contrato, licença e lote vertical", () => {
  test("valida manifesto, licença OGL 1.0a, hash e exclusão de Product Identity", () => {
    const manifest = getCompendiumManifest();
    const entries = listCompendiumEntries();
    const index = getCompendiumIndex();

    expect(manifest.ruleset).toBe(COMPENDIUM_RULESET);
    expect(manifest.rulesVersion).toBe(COMPENDIUM_RULES_VERSION);
    expect(manifest.source.license).toBe("OGL-1.0a");
    expect(manifest.source.pinnedCommit).toBe(SRD_UPSTREAM_SOURCE.pinnedCommit);
    expect(manifest.crossRefErrors).toEqual([]);
    expect(entries).toHaveLength(4);
    expect(index).toHaveLength(4);
    expect(OGL_NOTICE_PT).toMatch(/OGL|Open Game License/i);
    expect(OGL_SECTION_15.some((line) => line.includes("System Reference Document"))).toBe(true);

    for (const entry of entries) {
      expect(entry.source.license).toBe("OGL-1.0a");
      expect(entry.source.oglStatus).toBe("open-game-content");
      const text = `${entry.namePt} ${entry.nameEn} ${entry.descriptionPt} ${entry.descriptionEn ?? ""}`
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase();
      for (const blocked of OGL_PRODUCT_IDENTITY_BLOCKLIST) {
        expect(text).not.toContain(blocked);
      }
    }

    const oglDoc = fs.readFileSync(path.resolve(process.cwd(), "docs/compendio/OGL-1.0a.md"), "utf8");
    expect(oglDoc).toContain("OPEN GAME LICENSE Version 1.0a");
    expect(oglDoc).toContain("15. COPYRIGHT NOTICE");
    expect(oglDoc).toContain("END OF LICENSE");
  });

  test("importador é idempotente e gera exatamente o mesmo hash quando a fonte pinada está presente", () => {
    if (!fs.existsSync(path.join(SRD_CACHE_DIR, "basic-rules-and-legal/legal-information.md"))) {
      return;
    }
    const run1 = buildVerticalSliceFromSrd({ srdDir: SRD_CACHE_DIR });
    const run2 = buildVerticalSliceFromSrd({ srdDir: SRD_CACHE_DIR });
    const committed = getCompendiumManifest();

    expect(run1.manifest.contentSha256).toBe(run2.manifest.contentSha256);
    expect(run1.manifest.contentSha256).toBe(committed.contentSha256);
    expect(run1.entries).toEqual(listCompendiumEntries());
    expect(run1.index).toEqual(getCompendiumIndex());
  });

  test("arquitetura: consumidores legados (armas, loja, ficha, magias) derivam da fonte canônica única", () => {
    const compSword = resolveCompendiumEntry("longsword");
    const compCloak = resolveCompendiumEntry("cloak-resistance-1");
    const compPotion = resolveCompendiumEntry("potion-cure-light");
    const compFireball = resolveCompendiumEntry("fireball");

    expect(compSword.kind).toBe("weapon");
    expect(compCloak.kind).toBe("magic-item");
    expect(compPotion.kind).toBe("potion");
    expect(compFireball.kind).toBe("spell");

    // Arma: WEAPONS, getCatalogItem e priceCp derivam do mesmo registro
    const weapon = getWeapon("longsword");
    expect(weapon.name).toBe(compSword.namePt);
    expect(weapon.price).toBe(15);
    expect(weapon.damageMedium).toBe("1d8");
    expect(weapon.damageSmall).toBe("1d6");
    expect(weapon.critRange).toBe(19);
    expect(weapon.critMultiplier).toBe(2);
    expect(WEAPONS.some((w) => w.id === "longsword")).toBe(true);
    expect(priceCp("longsword")).toBe(1500);

    // Item mágico: MAGIC_ITEMS, getCatalogItem e resolveLoadout derivam do mesmo registro
    const cloak = getCatalogItem("cloak-resistance-1");
    expect(cloak).not.toBeNull();
    expect(cloak?.name).toBe(compCloak.namePt);
    expect(cloak?.slot).toBe("shoulders");
    expect(cloak?.price).toBe(1000);
    expect(priceCp("cloak-resistance-1")).toBe(100_000);
    expect(MAGIC_ITEMS.some((m) => m.id === "cloak-resistance-1")).toBe(true);

    const loadout = resolveLoadout({
      weaponId: "plus1-longsword",
      armorId: "chain-shirt",
      shieldId: null,
      gear: { shoulders: "cloak-resistance-1" },
    });
    expect(loadout.weapon.id).toBe("longsword");
    expect(loadout.weaponAttack).toBe(1);
    expect(loadout.weaponDamage).toBe(1);
    expect(loadout.resistance).toBe(1);

    // Poção: GOODS e priceCp derivam do mesmo registro
    const potion = getCatalogItem("potion-cure-light");
    expect(potion?.name).toBe(compPotion.namePt);
    expect(potion?.price).toBe(50);
    expect(potion?.magical).toBe(true);
    expect(priceCp("potion-cure-light")).toBe(5000);
    expect(GOODS.some((g) => g.id === "potion-cure-light")).toBe(true);

    // Magia: SPELLS e getSpell derivam do mesmo registro
    const spell = getSpell("fireball");
    expect(spell.name).toBe(compFireball.namePt);
    expect(spell.level).toBe(3);
    expect(spell.school).toBe("evocation");
    expect(spell.classes).toEqual(["wizard", "sorcerer"]);
    expect(spell.shape).toBe("burst");
    expect(spell.radiusFeet).toBe(20);
    expect(spell.save).toBe("ref");
    expect(spell.components).toEqual({ verbal: true, somatic: true, material: true });
    expect(SPELLS.some((s) => s.id === "fireball")).toBe(true);
  });

  test("busca bilíngue PT/EN, sem acentos, aliases, filtros e erro explícito para ID desconhecido", () => {
    expect(searchCompendium({ query: "bola de fogo" }).items[0]?.id).toBe("fireball");
    expect(searchCompendium({ query: "fireball" }).items[0]?.id).toBe("fireball");
    expect(searchCompendium({ query: "pocao de curar" }).items[0]?.id).toBe("potion-cure-light");
    expect(searchCompendium({ query: "cure light wounds" }).items[0]?.id).toBe("potion-cure-light");
    expect(searchCompendium({ query: "manto resistencia" }).items[0]?.id).toBe("cloak-resistance-1");
    expect(searchCompendium({ query: "longsword" }).items[0]?.id).toBe("longsword");
    expect(searchCompendium({ query: "espadas longas" }).items[0]?.id).toBe("longsword");

    // Filtros por lista de magia, nível, preço e suporte
    const wizard3 = searchCompendium({ spellList: "wizard", spellLevel: 3 });
    expect(wizard3.items.map((i) => i.id)).toEqual(["fireball"]);
    expect(searchCompendium({ spellList: "cleric", spellLevel: 3 }).items).toEqual([]);
    expect(searchCompendium({ maxPriceCp: 6000 }).items.map((i) => i.id).sort()).toEqual([
      "longsword",
      "potion-cure-light",
    ]);
    expect(searchCompendium({ support: ["partial"] }).items.map((i) => i.id)).toEqual(["fireball"]);

    // Aliases legados e erro explícito (sem fallback silencioso)
    expect(findCompendiumEntry("bola-de-fogo")?.id).toBe("fireball");
    expect(findCompendiumEntry("potion-of-cure-light-wounds")?.id).toBe("potion-cure-light");
    expect(findCompendiumEntry("item-que-nao-existe")).toBeNull();
    expect(() => resolveCompendiumEntry("item-que-nao-existe")).toThrow(
      UnknownCompendiumEntryError,
    );
  });

  test("compositor determinístico de arma (obra-prima, materiais, aprimoramento e limite +10)", () => {
    const longsword = resolveCompendiumEntry("longsword") as WeaponEntry;

    // Compatibilidade com IDs compostos legados
    const mw = resolveComposedWeaponById("mw-longsword");
    expect(mw).not.toBeNull();
    expect(mw?.totalPriceCp).toBe(31_500); // 15 + 300 PO
    expect(mw?.masterwork).toBe(true);
    expect(mw?.magical).toBe(false);

    const plus1 = resolveComposedWeaponById("plus1-longsword");
    expect(plus1?.totalPriceCp).toBe(231_500); // 15 + 300 + 2000 PO
    expect(plus1?.magical).toBe(true);
    expect(plus1?.enhancement).toBe(1);

    // Materiais especiais conforme SRD 3.5
    const adamantine = composeWeapon(longsword, {
      masterwork: false,
      materialId: "adamantine",
      enhancement: 0,
      specialAbilityIds: [],
    });
    expect(adamantine.totalPriceCp).toBe(301_500); // 15 + 3000 PO (obra-prima incluída)
    expect(adamantine.masterwork).toBe(true);

    const mithral = composeWeapon(longsword, {
      masterwork: false,
      materialId: "mithral",
      enhancement: 0,
      specialAbilityIds: [],
    });
    expect(mithral.totalPriceCp).toBe(201_500); // 15 + (4 lb * 500 PO)
    expect(mithral.weightLb).toBe(2);

    const coldIronPlus1 = composeWeapon(longsword, {
      masterwork: true,
      materialId: "cold-iron",
      enhancement: 1,
      specialAbilityIds: [],
    });
    // 15*2 (ferro frio) + 300 (obra-prima) + 2000 (+1) + 2000 (sobretaxa ferro frio) = 4330 PO
    expect(coldIronPlus1.totalPriceCp).toBe(433_000);

    const silver = composeWeapon(longsword, {
      masterwork: false,
      materialId: "alchemical-silver",
      enhancement: 0,
      specialAbilityIds: [],
    });
    expect(silver.totalPriceCp).toBe(10_500); // 15 + 90 PO
    expect(silver.bonuses).toContainEqual({
      target: "damage",
      bonusType: "untyped",
      amount: -1,
    });

    // Propriedade especial + limite de +10 equivalente
    const flaming = new Map([
      ["flaming", { id: "flaming", namePt: "Flamejante", nameEn: "Flaming", bonusEquivalent: 1 }],
      ["vorpal", { id: "vorpal", namePt: "Vorpal", nameEn: "Vorpal", bonusEquivalent: 5 }],
      ["brilliant", { id: "brilliant", namePt: "Energia Brilhante", nameEn: "Brilliant Energy", bonusEquivalent: 4 }],
    ]);
    const plus1Flaming = composeWeapon(
      longsword,
      { masterwork: true, enhancement: 1, specialAbilityIds: ["flaming"] },
      flaming,
    );
    expect(plus1Flaming.equivalentBonus).toBe(2);
    expect(plus1Flaming.totalPriceCp).toBe(831_500); // 15 + 300 + 8000 PO

    expect(() =>
      composeWeapon(
        longsword,
        { masterwork: true, enhancement: 3, specialAbilityIds: ["vorpal", "brilliant"] },
        flaming,
      ),
    ).toThrow(/limite de \+10/);
  });

  test("fixtures sintéticos de saves legados preservam equipamentos, instâncias múltiplas e saldo real", () => {
    const legacyFighter: CharacterBuild = {
      id: "fixture-fighter-legacy",
      name: "Bram",
      raceId: "human",
      classId: "fighter",
      level: 5,
      alignment: "LB",
      baseScores: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 8 },
      skillRanks: { climb: 5 },
      feats: ["weapon-focus", "power-attack", "toughness", "dodge", "improved-initiative", "iron-will"],
      weaponId: "plus1-longsword",
      armorId: "chain-shirt",
      shieldId: "heavy-steel",
      gear: { shoulders: "cloak-resistance-1" },
      bag: ["potion-cure-light", "potion-cure-light", "potion-cure-light", "plus2-longsword", "plus2-longsword"],
      spells: [],
      xp: 10_000,
      goldCp: 42_500,
    };

    const hydrated = hydrateLegacyInventory(legacyFighter);
    // Não deduplica unidades possuídas: 3 poções e 2 espadas +2 distintas
    const potions = hydrated.filter((inst) => inst.itemId === "potion-cure-light");
    expect(potions).toHaveLength(3);
    expect(new Set(potions.map((p) => p.instanceId)).size).toBe(3);

    const plus2Swords = hydrated.filter(
      (inst) => inst.itemId === "longsword" && inst.composition?.enhancement === 2,
    );
    expect(plus2Swords).toHaveLength(2);
    expect(plus2Swords[0]!.instanceId).not.toBe(plus2Swords[1]!.instanceId);

    const summary = summarizeBuild(legacyFighter);
    expect(summary.saves.fort).toBe(4 + 2 + 1); // base 4 + Con 2 + Cloak +1
    expect(summary.weaponAttack).toBe(1);
    const combatant = combatantFromBuild(legacyFighter, { x: 1, y: 1 });
    expect(combatant.consumables).toHaveLength(3);

    // Fixture sintético Valandil Elarion (nível 16, saldo preservado de 259.965 PO)
    const valandilFixture: CharacterBuild = {
      id: "fixture-valandil-16",
      name: "Valandil Elarion",
      raceId: "elf",
      classId: "sorcerer",
      level: 16,
      alignment: "CB",
      baseScores: { str: 8, dex: 14, con: 12, int: 12, wis: 10, cha: 16 },
      levelScores: { cha: 4 },
      skillRanks: { concentration: 19, spellcraft: 19 },
      feats: ["spell-focus", "greater-spell-focus", "spell-penetration", "improved-initiative", "iron-will", "toughness"],
      spellFocusSchool: "evocation",
      weaponId: "light-crossbow",
      armorId: null,
      shieldId: null,
      gear: { shoulders: "cloak-resistance-1" },
      bag: ["potion-cure-light"],
      spells: ["fireball"],
      xp: 120_000,
      goldCp: 25_996_500,
    };

    const valSummary = summarizeBuild(valandilFixture);
    expect(valSummary.scores.cha).toBe(20);
    expect(valSummary.saves.will).toBe(10 + 0 + 1 + 2); // base 10 + Wis 0 + Cloak +1 + Iron Will +2
    expect(valandilFixture.goldCp).toBe(25_996_500);
    expect(hydrateLegacyInventory(valandilFixture).some((i) => i.itemId === "cloak-resistance-1")).toBe(
      true,
    );
  });

  test("auditoria automatizada da Fase 0 contabiliza catálogo atual e diagnóstico do bestiário", () => {
    const audit = runPhase0Audit(SRD_CACHE_DIR);
    expect(audit.currentInventory.weapons).toBe(11);
    expect(audit.currentInventory.spells).toBe(27);
    expect(audit.currentInventory.classes).toBe(8);
    expect(audit.monsters.rawJsonCount).toBe(681);
    expect(audit.monsters.droppedEntries.some((d) => d.name === "Dwarf, 1st-Level Warrior")).toBe(true);
    expect(audit.monsters.acMismatchCount).toBe(70);
    if (audit.upstreamInventory) {
      expect(audit.upstreamInventory.spells).toBe(608);
      expect(audit.upstreamInventory.prestigeClasses).toBe(15);
      expect(audit.upstreamInventory.skillsCore).toBe(36);
      expect(audit.upstreamInventory.baseClasses).toBe(11);
    }
  });
});
