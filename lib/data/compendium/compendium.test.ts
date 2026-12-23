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
  composeProtection,
  composeScroll,
  composeWeapon,
  findCompendiumEntry,
  getArmorShard,
  getCompendiumIndex,
  getCompendiumManifest,
  getEquipmentAbilityShard,
  getGoodsShard,
  getMagicItemShard,
  getPotionShard,
  getShieldShard,
  getSpecialMaterialShard,
  getSpellShard,
  getWeaponShard,
  hydrateLegacyInventory,
  listCompendiumEntries,
  resolveCompendiumEntry,
  resolveComposedProtectionById,
  resolveComposedWeaponById,
  searchCompendium,
  type ArmorEntry,
  type ShieldEntry,
  type SpellEntry,
  type WeaponEntry,
} from "./index";
import {
  ARMORS,
  GOODS,
  MAGIC_ITEMS,
  SHIELDS,
  WEAPONS,
  getCatalogItem,
  getWeapon,
  resolveLoadout,
} from "@/lib/data/srd";
import { combatantFromBuild, summarizeBuild } from "@/lib/game/build-character";
import { priceCp } from "@/lib/game/shop";
import { SPELLS, getSpell } from "@/lib/rules/spells/catalog";
import type { CharacterBuild } from "@/lib/rules/types";
import { runPhase0Audit } from "@/scripts/compendium/audit-current";
import { buildCompendiumFromSrd } from "@/scripts/compendium/import-srd";

const SRD_CACHE_DIR = path.resolve(process.cwd(), ".cache/srd-v3.5-md");

describe("Compêndio SRD 3.5 — Fase 1B (equipamentos, materiais, bens, poções e itens mágicos)", () => {
  test("valida manifesto, shards, licença OGL 1.0a e ausência total de Product Identity", () => {
    const manifest = getCompendiumManifest();
    const entries = listCompendiumEntries();
    const index = getCompendiumIndex();

    expect(manifest.ruleset).toBe(COMPENDIUM_RULESET);
    expect(manifest.rulesVersion).toBe(COMPENDIUM_RULES_VERSION);
    expect(manifest.source.license).toBe("OGL-1.0a");
    expect(manifest.source.pinnedCommit).toBe(SRD_UPSTREAM_SOURCE.pinnedCommit);
    expect(manifest.crossRefErrors).toEqual([]);
    expect(manifest.shards).toHaveLength(9);

    expect(entries.length).toBeGreaterThan(1000);
    expect(index).toHaveLength(entries.length);
    expect(new Set(entries.map((e) => e.id)).size).toBe(entries.length);

    expect(getWeaponShard().length).toBeGreaterThanOrEqual(70);
    expect(getArmorShard().length).toBe(14);
    expect(getShieldShard().length).toBe(7);
    expect(getSpecialMaterialShard().length).toBe(6);
    expect(getGoodsShard().length).toBeGreaterThanOrEqual(180);
    expect(getPotionShard().length).toBe(85);
    expect(getMagicItemShard().length).toBeGreaterThanOrEqual(570);
    expect(getEquipmentAbilityShard().length).toBeGreaterThanOrEqual(70);
    expect(getSpellShard().length).toBeGreaterThanOrEqual(1);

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

  test("importador é idempotente e reproduz exatamente o mesmo SHA-256 com a fonte pinada local", () => {
    if (!fs.existsSync(path.join(SRD_CACHE_DIR, "basic-rules-and-legal/legal-information.md"))) {
      return;
    }
    const run1 = buildCompendiumFromSrd({ srdDir: SRD_CACHE_DIR });
    const run2 = buildCompendiumFromSrd({ srdDir: SRD_CACHE_DIR });
    const committed = getCompendiumManifest();

    expect(run1.manifest.contentSha256).toBe(run2.manifest.contentSha256);
    expect(run1.manifest.contentSha256).toBe(committed.contentSha256);
    expect(run1.index).toEqual(getCompendiumIndex());
  });

  test("arquitetura: TODOS os 45 itens legados de armas/armaduras/escudos/bens/mágicos + fireball derivam da fonte única", () => {
    for (const weapon of WEAPONS) {
      const comp = resolveCompendiumEntry(weapon.id);
      expect(comp.kind).toBe("weapon");
      expect(weapon.name).toBe(comp.namePt);
      if (comp.kind === "weapon" && comp.price.kind === "priced") {
        expect(priceCp(weapon.id)).toBe(comp.price.amountCp);
      }
    }

    for (const armor of ARMORS.filter((a) => a.id !== "none")) {
      const comp = resolveCompendiumEntry(armor.id);
      expect(comp.kind).toBe("armor");
      expect(armor.name).toBe(comp.namePt);
      if (comp.kind === "armor" && comp.price.kind === "priced") {
        expect(priceCp(armor.id)).toBe(comp.price.amountCp);
      }
    }

    for (const shield of SHIELDS.filter((s) => s.id !== "none")) {
      const comp = resolveCompendiumEntry(shield.id);
      expect(comp.kind).toBe("shield");
      expect(shield.name).toBe(comp.namePt);
      if (comp.kind === "shield" && comp.price.kind === "priced") {
        expect(priceCp(shield.id)).toBe(comp.price.amountCp);
      }
    }

    for (const good of GOODS) {
      const comp = resolveCompendiumEntry(good.id);
      expect(comp.kind === "potion" || comp.kind === "goods").toBe(true);
      expect(good.name).toBe(comp.namePt);
      if ((comp.kind === "potion" || comp.kind === "goods") && comp.price.kind === "priced") {
        expect(priceCp(good.id)).toBe(comp.price.amountCp);
      }
    }

    for (const magic of MAGIC_ITEMS.filter((m) => !m.id.startsWith("plus"))) {
      const comp = resolveCompendiumEntry(magic.id);
      expect(comp.kind).toBe("magic-item");
      expect(magic.name).toBe(comp.namePt);
      if (comp.kind === "magic-item" && comp.price.kind === "priced") {
        expect(priceCp(magic.id)).toBe(comp.price.amountCp);
      }
    }

    // Conferência específica de bônus e combate
    const loadout = resolveLoadout({
      weaponId: "plus1-longsword",
      armorId: "chain-shirt",
      shieldId: null,
      gear: { shoulders: "cloak-resistance-1", feet: "boots-striding" },
    });
    expect(loadout.weapon.id).toBe("longsword");
    expect(loadout.resistance).toBe(1);
    expect(loadout.speedBonus).toBe(10);
    expect(loadout.skills.jump).toBe(5); // Corrigido para regra SRD 3.5 (+5)

    const spell = getSpell("fireball");
    expect(spell.name).toBe(resolveCompendiumEntry("fireball").namePt);
    expect(SPELLS.some((s) => s.id === "fireball")).toBe(true);
    expect(getWeapon("mace").damageMedium).toBe("1d8");
    expect(getCatalogItem("rope")?.price).toBe(1);
  });

  test("artefatos e itens amaldiçoados nunca recebem preço zero e exibem motivo explícito", () => {
    const magicItems = getMagicItemShard();
    const artifacts = magicItems.filter(
      (m) => m.category === "minor-artifact" || m.category === "major-artifact",
    );
    const cursed = magicItems.filter((m) => m.category === "cursed");

    expect(artifacts).toHaveLength(14);
    expect(cursed).toHaveLength(29);
    for (const item of [...artifacts, ...cursed]) {
      expect(item.price.kind).toBe("unpriced");
      if (item.price.kind === "unpriced") {
        expect(item.price.reasonPt.length).toBeGreaterThan(10);
      }
    }
  });

  test("itens do cenário Valandil (Carisma, proteção, resistência, varinhas 50 cargas) existem no compêndio", () => {
    const cha6 = resolveCompendiumEntry("cloak-charisma-6");
    expect(cha6.kind).toBe("magic-item");
    if (cha6.kind === "magic-item") {
      expect(cha6.price).toEqual({ kind: "priced", amountCp: 3_600_000 });
      expect(cha6.bonuses).toContainEqual({
        target: "ability",
        bonusType: "enhancement",
        ability: "cha",
        amount: 6,
      });
    }

    const res5 = resolveCompendiumEntry("cloak-resistance-5");
    expect(res5.kind).toBe("magic-item");
    if (res5.kind === "magic-item") {
      expect(res5.price).toEqual({ kind: "priced", amountCp: 2_500_000 });
      expect(res5.support).toBe("automated");
    }

    const ring5 = resolveCompendiumEntry("ring-protection-5");
    expect(ring5.kind).toBe("magic-item");
    if (ring5.kind === "magic-item") {
      expect(ring5.price).toEqual({ kind: "priced", amountCp: 5_000_000 });
      expect(ring5.bonuses).toContainEqual({ target: "ac", bonusType: "deflection", amount: 5 });
    }

    const wand = resolveCompendiumEntry("wand-fireball-10th");
    expect(wand.kind).toBe("magic-item");
    if (wand.kind === "magic-item") {
      expect(wand.category).toBe("wand");
      expect(wand.maxCharges).toBe(50);
      expect(wand.casterLevel).toBe(10);
      expect(wand.price).toEqual({ kind: "priced", amountCp: 2_250_000 });
    }
  });

  test("busca bilíngue PT/EN, sem acentos, filtros de categoria/preço e erro explícito para ID desconhecido", () => {
    expect(searchCompendium({ query: "bola de fogo" }).items[0]?.id).toBe("fireball");
    expect(searchCompendium({ query: "fireball", kinds: ["spell"] }).items[0]?.id).toBe("fireball");
    expect(searchCompendium({ query: "manto do carisma +6" }).items[0]?.id).toBe("cloak-charisma-6");
    expect(searchCompendium({ query: "cloak of charisma +4" }).items[0]?.id).toBe("cloak-charisma-4");
    expect(searchCompendium({ query: "machado de guerra anao" }).items[0]?.id).toBe("waraxe-dwarven");
    expect(searchCompendium({ query: "mithral", kinds: ["special-material"] }).items[0]?.id).toBe(
      "material-mithral",
    );

    const wands = searchCompendium({ kinds: ["magic-item"], categories: ["wand"], pageSize: 100 });
    expect(wands.total).toBeGreaterThanOrEqual(80);

    const ringsUnder5k = searchCompendium({
      kinds: ["magic-item"],
      categories: ["ring"],
      maxPriceCp: 500_000,
    });
    expect(ringsUnder5k.items.some((r) => r.id === "ring-protection-1")).toBe(true);
    expect(ringsUnder5k.items.every((r) => (r.priceCp ?? Infinity) <= 500_000)).toBe(true);

    expect(findCompendiumEntry("heavy-mace")?.id).toBe("mace");
    expect(findCompendiumEntry("item-que-nao-existe")).toBeNull();
    expect(() => resolveCompendiumEntry("item-que-nao-existe")).toThrow(
      UnknownCompendiumEntryError,
    );
  });

  test("compositores determinísticos: armas, armaduras/escudos (materiais + hab. especiais) e pergaminhos", () => {
    const abilities = new Map(getEquipmentAbilityShard().map((a) => [a.id, a]));

    // Armas compostas (legadas + materiais + propriedades do shard)
    const longsword = resolveCompendiumEntry("longsword") as WeaponEntry;
    expect(resolveComposedWeaponById("mw-longsword")?.totalPriceCp).toBe(31_500);
    expect(resolveComposedWeaponById("plus1-longsword")?.totalPriceCp).toBe(231_500);

    const plus1Flaming = composeWeapon(
      longsword,
      { masterwork: true, enhancement: 1, specialAbilityIds: ["ability-weap-flaming"] },
      abilities,
    );
    expect(plus1Flaming.equivalentBonus).toBe(2);
    expect(plus1Flaming.totalPriceCp).toBe(831_500); // 15 + 300 + 8000 PO

    const coldIronPlus1 = composeWeapon(longsword, {
      masterwork: true,
      materialId: "cold-iron",
      enhancement: 1,
      specialAbilityIds: [],
    });
    expect(coldIronPlus1.totalPriceCp).toBe(433_000);

    // Armaduras compostas (Mithral Chain Shirt, Adamantine Full Plate, Glamered +2.700 PO flat)
    const chainShirt = resolveCompendiumEntry("chain-shirt") as ArmorEntry;
    const mithralShirt = composeProtection(chainShirt, {
      masterwork: false,
      materialId: "mithral",
      enhancement: 0,
      specialAbilityIds: [],
    });
    expect(mithralShirt.totalPriceCp).toBe(110_000); // 100 + 1000 PO = 1100 PO (exatamente como Specific Armor Mithral Shirt!)
    expect(mithralShirt.maxDex).toBe(6); // 4 + 2
    expect(mithralShirt.checkPenalty).toBe(0); // -2 + 3 => 0
    expect(mithralShirt.spellFailure).toBe(10); // 20% - 10%
    expect(mithralShirt.weightLb).toBe(12.5);

    const fullPlate = resolveCompendiumEntry("full-plate") as ArmorEntry;
    const adamantinePlatePlus1Glamered = composeProtection(
      fullPlate,
      {
        masterwork: false,
        materialId: "adamantine",
        enhancement: 1,
        specialAbilityIds: ["ability-prot-glamered"],
      },
      abilities,
    );
    // 1500 + 15000 (adamantina pesada) + 1000 (+1) + 2700 (glamered flat) = 20200 PO
    expect(adamantinePlatePlus1Glamered.totalPriceCp).toBe(2_020_000);
    expect(adamantinePlatePlus1Glamered.bonuses).toContainEqual({
      target: "damage-reduction",
      bonusType: "untyped",
      amount: 3,
    });

    // Escudo de madeira negra (Darkwood light wooden shield: 3 + 150 + 5*10 = 203 PO, 2.5 lb, ACP 0)
    const lightWooden = resolveCompendiumEntry("light-wooden") as ShieldEntry;
    const darkwoodShield = composeProtection(lightWooden, {
      masterwork: false,
      materialId: "darkwood",
      enhancement: 0,
      specialAbilityIds: [],
    });
    expect(darkwoodShield.totalPriceCp).toBe(20_300);
    expect(darkwoodShield.weightLb).toBe(2.5);
    expect(darkwoodShield.checkPenalty).toBe(0);

    expect(resolveComposedProtectionById("plus2-full-plate")?.totalPriceCp).toBe(565_000); // 1500 + 150 + 4000 PO

    // Pergaminho (SRD 3.5: Bola de Fogo 3º círculo, NC 5º = 3 × 5 × 25 = 375 PO = 37.500 PC)
    const fireball = resolveCompendiumEntry("fireball") as SpellEntry;
    const scroll = composeScroll(fireball, { tradition: "arcane", spellLevel: 3 });
    expect(scroll.casterLevel).toBe(5);
    expect(scroll.totalPriceCp).toBe(37_500);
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
    expect(hydrated.filter((inst) => inst.itemId === "potion-cure-light")).toHaveLength(3);
    expect(
      hydrated.filter((inst) => inst.itemId === "longsword" && inst.composition?.enhancement === 2),
    ).toHaveLength(2);

    const summary = summarizeBuild(legacyFighter);
    expect(summary.saves.fort).toBe(7);
    const combatant = combatantFromBuild(legacyFighter, { x: 1, y: 1 });
    expect(combatant.consumables).toHaveLength(3);
  });

  test("auditoria automatizada da Fase 0 mantém contagens íntegras", () => {
    const audit = runPhase0Audit(SRD_CACHE_DIR);
    expect(audit.currentInventory.weapons).toBe(11);
    expect(audit.currentInventory.spells).toBe(27);
    expect(audit.monsters.rawJsonCount).toBe(681);
    if (audit.upstreamInventory) {
      expect(audit.upstreamInventory.spells).toBe(608);
      expect(audit.upstreamInventory.prestigeClasses).toBe(15);
      expect(audit.upstreamInventory.skillsCore).toBe(36);
    }
  });
});
