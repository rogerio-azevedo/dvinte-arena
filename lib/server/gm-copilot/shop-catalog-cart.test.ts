import { findCompendiumEntry, searchCompendium } from "@/lib/data/compendium/query";
import { describe, expect, it } from "vitest";
import {
  CAMPAIGN_HERO_SHOP_SCOPES,
  CHARACTER_GLOBAL_SCOPES,
  GM_CAMPAIGN_TABLE_SCOPES,
  GM_COPILOT_OAUTH_SCOPES,
  GM_COPILOT_SCOPES,
  GM_COPILOT_SCOPE_DESCRIPTORS,
} from "@/lib/game/gm-copilot/scopes";
import type { CharacterBuild } from "@/lib/rules/types";
import { withWildingClaspBindings } from "@/lib/rules/wild-shape-equipment";
import { computeCharacterEconomicStateHash } from "@/lib/server/economy-locks";
import {
  assertCharacterNonEconomyInvariants,
  simulateCharacterShopCart,
} from "@/lib/server/shop-cart";
import {
  characterCatalogFilterSchema,
  queryCharacterCatalog,
} from "./character-catalog";
import { executeCharacterShopCartInputSchema } from "./economy-tools";
import { queryCanonicalShopCatalog } from "./shop-catalog";

const summitDruidFixture: CharacterBuild = {
  id: "synthetic-summit-copy",
  ownerId: "user-synthetic-a",
  name: "Summit Porter (Cópia Sintética)",
  raceId: "human",
  classId: "druid",
  level: 13,
  alignment: "NB",
  classes: [
    { classId: "druid", level: 8 },
    { classId: "warshaper", level: 5 },
  ],
  baseScores: { str: 14, dex: 12, con: 14, int: 10, wis: 18, cha: 10 },
  levelScores: { wis: 3 },
  skillRanks: { concentration: 16, listen: 10, spot: 10 },
  feats: ["natural-spell", "power-attack", "toughness", "improved-initiative"],
  weaponId: "quarterstaff",
  armorId: "leather",
  shieldId: null,
  gear: {
    neck: "amulet-natural-armor-1",
  },
  spells: ["cure-light-wounds", "barkskin"],
  xp: 78_000,
  bag: ["ring-protection-1", "hide--mat-dragonhide"],
  goldCp: 9_570_000, // 95.700 PO
  shopRevision: 2,
};

const ramzaClericFixture: CharacterBuild = {
  id: "synthetic-ramza-copy",
  ownerId: "user-synthetic-b",
  name: "Ramza (Cópia Sintética)",
  raceId: "human",
  classId: "cleric",
  level: 13,
  alignment: "LB",
  baseScores: { str: 14, dex: 10, con: 14, int: 10, wis: 18, cha: 16 },
  levelScores: { wis: 3 },
  skillRanks: { concentration: 16, spellcraft: 12 },
  feats: ["extra-turning", "extend-spell", "persistent-spell", "divine-metamagic"],
  divineMetamagicFeatId: "persistent-spell",
  weaponId: "mace",
  armorId: "chain-shirt",
  shieldId: "heavy-steel",
  gear: {},
  spells: ["cure-light-wounds", "bless"],
  xp: 78_000,
  bag: ["cloak-resistance-1"],
  goldCp: 9_570_000, // 95.700 PO
  shopRevision: 0,
};

describe("P0 — Catálogo Canônico da Loja e Escopos Granulares", () => {
  it("expõe os 4 novos escopos granulares de economia sem misturar com escopos de campanha", () => {
    for (const s of [...CHARACTER_GLOBAL_SCOPES, ...CAMPAIGN_HERO_SHOP_SCOPES]) {
      expect(GM_COPILOT_SCOPES).toContain(s);
      expect(GM_COPILOT_OAUTH_SCOPES).toContain(s);
      expect(GM_CAMPAIGN_TABLE_SCOPES).not.toContain(s);
      expect(GM_COPILOT_SCOPE_DESCRIPTORS.some((d) => d.scope === s)).toBe(true);
    }
  });

  it("corrige divergência legada: busca 'sabedoria' retorna Periapto +2/+4/+6 com preços reais e nota de Forma Selvagem", () => {
    const shopRes = queryCanonicalShopCatalog({ query: "sabedoria", pageSize: 20 });
    const ids = shopRes.items.map((i) => i.id);
    expect(ids).toContain("periapt-wisdom-2");
    expect(ids).toContain("periapt-wisdom-4");
    expect(ids).toContain("periapt-wisdom-6");

    const p6 = shopRes.items.find((i) => i.id === "periapt-wisdom-6")!;
    expect(p6.priceGp).toBe(36_000);
    expect(p6.priceCp).toBe(3_600_000);
    expect(p6.slot).toBe("neck");
    expect(p6.support).toBe("automated");
    expect(p6.purchasable).toBe(true);
    expect(p6.wildShapeBehavior.meldsInWildShape).toBe(true);
    expect(p6.wildShapeBehavior.worksWhileMeldedInEngine).toBe(false);

    // get_character_catalog(category='equipment') também usa a fonte canônica (não mais só +2!)
    const catRes = queryCharacterCatalog(
      characterCatalogFilterSchema.parse({
        category: "equipment",
        search: "sabedoria",
        limit: 20,
      }),
    ) as { items: Array<{ id: string; priceGp: number }> };
    expect(catRes.items.some((i) => i.id === "periapt-wisdom-2" && i.priceGp === 4_000)).toBe(true);
    expect(catRes.items.some((i) => i.id === "periapt-wisdom-4" && i.priceGp === 16_000)).toBe(true);
    expect(catRes.items.some((i) => i.id === "periapt-wisdom-6" && i.priceGp === 36_000)).toBe(true);
  });

  it("retorna Manto do Carisma +6 (36.000), Nightstick (7.500 partial sem stacking), Wild (automated), Wilding Clasp (4.000 automated), Amulet of Mighty Fists (automated) e Tome of Understanding (reference) honestamente", () => {
    const chaRes = queryCanonicalShopCatalog({ query: "carisma", pageSize: 20 });
    const cha6 = chaRes.items.find((i) => i.id === "cloak-charisma-6");
    expect(cha6).toBeDefined();
    expect(cha6?.priceGp).toBe(36_000);
    expect(cha6?.slot).toBe("shoulders");
    expect(cha6?.support).toBe("automated");

    const nightRes = queryCanonicalShopCatalog({ query: "nightstick" });
    const nightstick = nightRes.items.find((i) => i.id === "nightstick");
    expect(nightstick).toBeDefined();
    expect(nightstick?.priceGp).toBe(7_500);
    expect(nightstick?.support).toBe("partial");
    expect(nightstick?.limitationsPt).toMatch(/acumulam/i);

    const wildRes = queryCanonicalShopCatalog({ query: "wild" });
    const wildAb = wildRes.items.find((i) => i.id === "ability-prot-wild");
    expect(wildAb).toBeDefined();
    expect(wildAb?.support).toBe("partial");
    expect(wildAb?.purchasable).toBe(false);
    expect(wildAb?.composableViaForge).toBe(true);
    expect(wildAb?.wildShapeBehavior.worksWhileMeldedInEngine).toBe(true);

    const claspRes = queryCanonicalShopCatalog({ query: "wilding clasp" });
    const clasp = claspRes.items.find((i) => i.id === "wilding-clasp");
    expect(clasp).toBeDefined();
    expect(clasp?.priceGp).toBe(4_000);
    expect(clasp?.priceCp).toBe(400_000);
    expect(clasp?.slot).toBe("slotless");
    expect(clasp?.support).toBe("partial");
    expect(clasp?.purchasable).toBe(true);
    expect(clasp?.wildShapeBehavior.worksWhileMeldedInEngine).toBe(true);
    expect(findCompendiumEntry("wilding-clasp", "magic-item")?.support).toBe("partial");
    expect(searchCompendium({ query: "Fecho Selvagem" }).items.some((item) => item.id === "wilding-clasp")).toBe(true);


    const mightyRes = queryCanonicalShopCatalog({ query: "mighty fists" });
    const mighty1 = mightyRes.items.find((i) => i.id === "amulet-of-mighty-fists-1");
    expect(mighty1).toBeDefined();
    expect(mighty1?.support).toBe("partial");
    expect(mighty1?.slot).toBe("neck");

    const tomeRes = queryCanonicalShopCatalog({ query: "tome of understanding" });
    const tome1 = tomeRes.items.find((i) => i.id === "tome-of-understanding-1");
    expect(tome1).toBeDefined();
    expect(tome1?.support).toBe("reference");
    expect(tome1?.limitationsPt).toMatch(/atributos base/i);

    // onlyAutomated nunca transforma reference em executável
    const tomeAuto = queryCanonicalShopCatalog({
      query: "tome of understanding",
      onlyAutomated: true,
    });
    expect(tomeAuto.items).toHaveLength(0);

    // Prévia de forja com Wild (+3) calcula preço SRD 3.5 (700 + 16.000 = 16.700 PO) com suporte parcial
    const forgeWild = queryCanonicalShopCatalog({
      composePreview: {
        mode: "equipment",
        baseId: "breastplate",
        materialId: "dragonhide",
        masterwork: true,
        enhancement: 1,
        specialAbilityIds: ["ability-prot-wild"],
      },
    });
    expect(forgeWild.composePreview?.ok).toBe(true);
    expect(forgeWild.composePreview?.totalPriceCp).toBe(1_670_000);
    expect(forgeWild.composePreview?.support).toBe("partial");
    expect(forgeWild.composePreview?.warningPt).toMatch(/Forma Selvagem/i);
  });
});

describe("P1/P2 — Simulador de Cesta Determinístico (33.000/95.700 PO, slots, conflito neck, venda, invariantes)", () => {
  it("valida prévia com orçamento de 33.000 PO vs 95.700 PO, saldo insuficiente e orçamento excedido", () => {
    const summit33k: CharacterBuild = { ...summitDruidFixture, goldCp: 3_300_000 };

    // 33.000 PO: Periapto +4 (16.000) + Manto Carisma +4 (16.000) = 32.000 PO -> OK!
    const ok33k = simulateCharacterShopCart(
      summit33k,
      [
        { action: "buy", itemId: "periapt-wisdom-4", quantity: 1, equipAfterBuy: true },
        { action: "buy", itemId: "cloak-charisma-4", quantity: 1, equipAfterBuy: true },
      ],
      undefined,
      { maxBudgetCp: 3_300_000, onSlotConflict: "displace_to_bag" },
    );
    expect(ok33k.valid).toBe(true);
    expect(ok33k.grossSpendCp).toBe(3_200_000);
    expect(ok33k.balanceAfterCp).toBe(100_000); // sobra 1.000 PO
    expect(ok33k.statDelta.scores.wis).toBe(4);
    expect(ok33k.statDelta.scores.cha).toBe(4);
    // Amuleto anterior no neck foi devolvido à mochila, nunca destruído!
    expect(ok33k.slotConflicts).toHaveLength(1);
    expect(ok33k.slotConflicts[0]?.slot).toBe("neck");
    expect(ok33k.slotConflicts[0]?.previousItemId).toBe("amulet-natural-armor-1");
    expect(ok33k.slotConflicts[0]?.resolution).toBe("moved_to_bag");
    expect(ok33k.finalBuild.bag).toContain("amulet-natural-armor-1");

    // Com 33.000 PO, tentar comprar Periapto +6 (36.000) falha por saldo/orçamento
    const fail33k = simulateCharacterShopCart(
      summit33k,
      [{ action: "buy", itemId: "periapt-wisdom-6", quantity: 1, equipAfterBuy: false }],
      undefined,
      { maxBudgetCp: 3_300_000 },
    );
    expect(fail33k.valid).toBe(false);
    expect(fail33k.errors.some((e) => e.code === "INSUFFICIENT_GOLD")).toBe(true);

    // Com 95.700 PO no Ramza: Periapto +6 (36.000) + Manto Carisma +6 (36.000) + Nightstick (7.500) = 79.500 PO -> OK!
    const ok95k = simulateCharacterShopCart(
      ramzaClericFixture,
      [
        { action: "buy", itemId: "periapt-wisdom-6", quantity: 1, equipAfterBuy: true },
        { action: "buy", itemId: "cloak-charisma-6", quantity: 1, equipAfterBuy: true },
        { action: "buy", itemId: "nightstick", quantity: 1, equipAfterBuy: false },
      ],
      undefined,
      { maxBudgetCp: 9_570_000 },
    );
    expect(ok95k.valid).toBe(true);
    expect(ok95k.grossSpendCp).toBe(7_950_000);
    expect(ok95k.balanceAfterCp).toBe(1_620_000); // 16.200 PO
    expect(ok95k.statDelta.scores.wis).toBe(6);
    expect(ok95k.statDelta.scores.cha).toBe(6);
    expect(ok95k.statDelta.turnUndeadPerDay).toBe(7); // +3 do +6 CAR + 4 do Nightstick!
    assertCharacterNonEconomyInvariants(ramzaClericFixture, ok95k.finalBuild);
  });

  it("suporta equipar item já possuído sem comprar (0 PO), bloqueia conflito de slot neck em modo fail, trata venda de equipado e bloqueia item inexistente/armadura metálica em Druida", () => {
    // 1. Equipar sem comprar (ring-protection-1 já está na mochila de Summit)
    const equipOwned = simulateCharacterShopCart(summitDruidFixture, [
      { action: "equip", itemId: "ring-protection-1", slot: "ring1" },
    ]);
    expect(equipOwned.valid).toBe(true);
    expect(equipOwned.grossSpendCp).toBe(0);
    expect(equipOwned.balanceAfterCp).toBe(summitDruidFixture.goldCp);
    expect(equipOwned.statDelta.ac).toBe(1);

    // 2. Conflito no slot neck com onSlotConflict='fail' -> rejeita explicitamente
    const neckFail = simulateCharacterShopCart(
      summitDruidFixture,
      [{ action: "buy", itemId: "periapt-wisdom-6", quantity: 1, equipAfterBuy: true }],
      undefined,
      { onSlotConflict: "fail" },
    );
    expect(neckFail.valid).toBe(false);
    expect(neckFail.errors.some((e) => e.code === "SLOT_CONFLICT")).toBe(true);
    expect(neckFail.slotConflicts[0]?.resolution).toBe("blocked");

    // 3. Vender item equipado diretamente falha; desequipar + vender na mesma cesta funciona
    const sellEquippedFail = simulateCharacterShopCart(summitDruidFixture, [
      { action: "sell", itemId: "amulet-natural-armor-1" },
    ]);
    expect(sellEquippedFail.valid).toBe(false);
    expect(sellEquippedFail.errors[0]?.code).toBe("ITEM_EQUIPPED_MUST_UNEQUIP");

    const unequipAndSell = simulateCharacterShopCart(summitDruidFixture, [
      { action: "unequip", slot: "neck" },
      { action: "sell", itemId: "amulet-natural-armor-1" },
    ]);
    expect(unequipAndSell.valid).toBe(true);
    expect(unequipAndSell.grossRefundCp).toBe(100_000); // 50% de 2.000 PO = 1.000 PO

    // 4. Item inexistente e Druida tentando equipar armadura metálica falham
    const missingItem = simulateCharacterShopCart(summitDruidFixture, [
      { action: "buy", itemId: "espada-inventada-999", quantity: 1, equipAfterBuy: false },
    ]);
    expect(missingItem.valid).toBe(false);

    const metalArmor = simulateCharacterShopCart(summitDruidFixture, [
      { action: "buy", itemId: "full-plate", quantity: 1, equipAfterBuy: true },
    ]);
    expect(metalArmor.valid).toBe(false);
    expect(metalArmor.errors.some((e) => e.code === "DRUID_METAL_ARMOR_FORBIDDEN")).toBe(true);

    const metalShield = simulateCharacterShopCart(summitDruidFixture, [
      { action: "buy", itemId: "heavy-steel", quantity: 1, equipAfterBuy: true },
    ]);
    expect(metalShield.valid).toBe(false);
    expect(metalShield.errors.some((e) => e.code === "DRUID_METAL_ARMOR_FORBIDDEN")).toBe(true);
  });

  it("rejeita campo arbitrário confirmed=true no schema de execute_character_shop_cart e detecta drift de preço via pricingFingerprint", () => {
    const spoofed = executeCharacterShopCartInputSchema.safeParse({
      quoteId: "11111111-1111-4111-8111-111111111111",
      previewHash: "a".repeat(64),
      idempotencyKey: "shop-exec-123456",
      contextType: "global",
      characterId: "synthetic-summit-copy",
      expectedRevision: 2,
      confirmed: true, // proibido!
    });
    expect(spoofed.success).toBe(false);

    const baseSim = simulateCharacterShopCart(ramzaClericFixture, [
      { action: "buy", itemId: "nightstick", quantity: 1, equipAfterBuy: false },
    ]);
    const driftedSim = simulateCharacterShopCart(
      ramzaClericFixture,
      [{ action: "buy", itemId: "nightstick", quantity: 1, equipAfterBuy: false }],
      undefined,
      { unitPriceOverrideCp: (_id, cp) => cp + 50_000 },
    );
    expect(baseSim.pricingFingerprint).not.toBe(driftedSim.pricingFingerprint);
  });

  it("computeCharacterEconomicStateHash detecta qualquer drift de saldo, revisão, slots, mochila ou instâncias mesmo com preços iguais", () => {
    const base = computeCharacterEconomicStateHash(summitDruidFixture, { heroRevision: null });
    expect(base).toMatch(/^[a-f0-9]{64}$/);
    expect(computeCharacterEconomicStateHash(summitDruidFixture, { heroRevision: null })).toBe(
      base,
    );

    // Mudança de saldo
    expect(
      computeCharacterEconomicStateHash(
        { ...summitDruidFixture, goldCp: (summitDruidFixture.goldCp ?? 0) - 100 },
        { heroRevision: null },
      ),
    ).not.toBe(base);

    // Mudança de slot/equipamento mantendo mesma shopRevision
    expect(
      computeCharacterEconomicStateHash(
        { ...summitDruidFixture, gear: { ...summitDruidFixture.gear, ring1: "ring-protection-1" } },
        { heroRevision: null },
      ),
    ).not.toBe(base);

    // Mudança na mochila mantendo mesma shopRevision
    expect(
      computeCharacterEconomicStateHash(
        { ...summitDruidFixture, bag: [...(summitDruidFixture.bag ?? []), "torch"] },
        { heroRevision: null },
      ),
    ).not.toBe(base);

    // Mudança de slotlessGear
    expect(
      computeCharacterEconomicStateHash(
        { ...summitDruidFixture, slotlessGear: ["nightstick"] },
        { heroRevision: null },
      ),
    ).not.toBe(base);

    // O vínculo é parte do estado econômico mesmo sem mudança da revisão
    // ou dos demais itens / slots (ex.: drift em save legado).
    const bound = withWildingClaspBindings(summitDruidFixture, [
      { claspInstanceId: "clasp-a", targetInstanceId: "target-a", targetSlot: "neck" },
    ]);
    expect(computeCharacterEconomicStateHash(bound, { heroRevision: null })).not.toBe(base);
    expect(computeCharacterEconomicStateHash(withWildingClaspBindings(bound, []), { heroRevision: null })).toBe(base);

    // Mudança de revisão de herói de campanha
    expect(computeCharacterEconomicStateHash(summitDruidFixture, { heroRevision: 1 })).not.toBe(
      computeCharacterEconomicStateHash(summitDruidFixture, { heroRevision: 2 }),
    );
  });
});
