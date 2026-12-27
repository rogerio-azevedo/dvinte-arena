import { describe, expect, test } from "vitest";
import { getGoodsShard, getMagicItemShard } from "@/lib/data/compendium/shards";
import { summarizeBuild } from "@/lib/game/build-character";
import { equipmentForSave } from "@/lib/game/equipment-guard";
import { equipItem, unequipItem } from "@/lib/game/inventory";
import type { CharacterBuild } from "@/lib/rules/types";
import { applyEconomyCommand } from "./economy";

const valandilBase: CharacterBuild = {
  id: "valandil-elarion",
  name: "Valandil Elarion",
  raceId: "elf",
  classId: "sorcerer",
  level: 16,
  alignment: "CB",
  baseScores: { str: 8, dex: 14, con: 12, int: 12, wis: 10, cha: 18 },
  levelScores: { cha: 4 }, // +4 nos níveis 4/8/12/16 => Car 22 (+6)
  skillRanks: { concentration: 19, spellcraft: 19 },
  feats: ["combat-casting", "spell-focus", "improved-initiative", "iron-will", "dodge", "toughness"],
  spellFocusSchool: "evocation",
  weaponId: "quarterstaff",
  armorId: null,
  shieldId: null,
  spells: ["fireball"],
  xp: 120_000,
  bag: [],
  goldCp: 25_996_500, // 259.965 PO (cenário de aceite #1)
};

describe("Economia server-authoritative SRD 3.5 (Fase 3)", () => {
  test("Nightstick: compra 7500 PO, +4 tentativas por posse, sem acumular duplicatas, venda remove bônus", () => {
    const cleric: CharacterBuild = {
      ...valandilBase, classId: "cleric", level: 6, raceId: "human",
      baseScores: { str: 12, dex: 10, con: 14, int: 10, wis: 15, cha: 14 }, levelScores: {},
      feats: ["extra-turning"], bag: [], goldCp: 2_000_000, spells: [],
    };
    const baseline = summarizeBuild(cleric).turnUndeadPerDay!;
    expect(baseline).toBe(9);
    const first = applyEconomyCommand(cleric, { action: "buy", itemId: "nightstick", quantity: 1 });
    expect(first.ok).toBe(true);
    if (!first.ok) throw new Error(first.error);
    expect(first.build.goldCp).toBe(1_250_000);
    expect(first.build.bag).toContain("nightstick");
    expect(summarizeBuild(first.build).turnUndeadPerDay).toBe(baseline + 4);
    expect(summarizeBuild(first.build).turnUndeadParts).toContainEqual({label: "Nightstick", value: 4});
    const second = applyEconomyCommand(first.build, { action: "buy", itemId: "nightstick", quantity: 1 });
    expect(second.ok).toBe(true);
    if (!second.ok) throw new Error(second.error);
    expect(summarizeBuild(second.build).turnUndeadPerDay).toBe(baseline + 4);
    const sellOne = applyEconomyCommand(second.build, { action: "sell", itemId: "nightstick" });
    expect(sellOne.ok).toBe(true);
    if (!sellOne.ok) throw new Error(sellOne.error);
    expect(summarizeBuild(sellOne.build).turnUndeadPerDay).toBe(baseline + 4);
    const soldAll = applyEconomyCommand(sellOne.build, { action: "sell", itemId: "nightstick" });
    expect(soldAll.ok).toBe(true);
    if (!soldAll.ok) throw new Error(soldAll.error);
    expect(summarizeBuild(soldAll.build).turnUndeadPerDay).toBe(baseline);
    expect(summarizeBuild({...valandilBase, bag: ["nightstick"]}).turnUndeadPerDay).toBeUndefined();
  });

  test("Cenário Valandil (259.965 PO): compra Carisma +6, Proteção +5, Resistência +5, Varinha 50 cargas e Pergaminho, aplica bônus e empilhamento 3.5", () => {
    const before = summarizeBuild(valandilBase);
    expect(before.scores.cha).toBe(22);

    // 1. Compra Manto do Carisma +6 (36.000 PO = 3.600.000 PC)
    const buyCha = applyEconomyCommand(valandilBase, {
      action: "buy",
      itemId: "cloak-charisma-6",
      quantity: 1,
      idempotencyKey: "valandil-cha6",
      expectedRevision: 0,
    });
    expect(buyCha.ok).toBe(true);
    if (!buyCha.ok) return;
    expect(buyCha.build.goldCp).toBe(25_996_500 - 3_600_000);

    // 2. Compra Anel de Proteção +5 (50.000 PO = 5.000.000 PC) e Anel de Proteção +1 (2.000 PO = 200.000 PC)
    const buyRing5 = applyEconomyCommand(buyCha.build, {
      action: "buy",
      itemId: "ring-protection-5",
      quantity: 1,
      idempotencyKey: "valandil-ring5",
      expectedRevision: 1,
    });
    expect(buyRing5.ok).toBe(true);
    if (!buyRing5.ok) return;

    const buyRing1 = applyEconomyCommand(buyRing5.build, {
      action: "buy",
      itemId: "ring-protection-1",
      quantity: 1,
      idempotencyKey: "valandil-ring1",
      expectedRevision: 2,
    });
    expect(buyRing1.ok).toBe(true);
    if (!buyRing1.ok) return;

    // 3. Compra Colete de Resistência +5 (ou Manto de Resistência +5 -> testa vest-resistance-5 / cloak-resistance-5)
    const resistanceItem =
      getMagicItemShard().find((m) => m.id === "vest-resistance-5")?.id ?? "cloak-resistance-5";
    const buyRes = applyEconomyCommand(buyRing1.build, {
      action: "buy",
      itemId: resistanceItem,
      quantity: 1,
      idempotencyKey: "valandil-res5",
      expectedRevision: 3,
    });
    expect(buyRes.ok).toBe(true);
    if (!buyRes.ok) return;

    // 4. Compra Varinha de Bola de Fogo NC 10 (22.500 PO = 2.250.000 PC, 50 cargas)
    const buyWand = applyEconomyCommand(buyRes.build, {
      action: "buy",
      itemId: "wand-fireball-10th",
      quantity: 1,
      idempotencyKey: "valandil-wand",
      expectedRevision: 4,
    });
    expect(buyWand.ok).toBe(true);
    if (!buyWand.ok) return;
    const wandInst = buyWand.build.inventoryInstances?.find((i) => i.itemId === "wand-fireball-10th");
    expect(wandInst?.charges).toBe(50);
    expect(wandInst?.maxCharges).toBe(50);

    // 5. Compra Pergaminho Arcano de Bola de Fogo (375 PO = 37.500 PC)
    const buyScroll = applyEconomyCommand(buyWand.build, {
      action: "scroll-buy",
      spellId: "fireball",
      tradition: "arcane",
      spellLevel: 3,
      idempotencyKey: "valandil-scroll",
      expectedRevision: 5,
    });
    expect(buyScroll.ok).toBe(true);
    if (!buyScroll.ok) return;
    expect(buyScroll.ledgerEntry?.deltaCp).toBe(-37_500);

    // Equipa Manto do Carisma +6, Anel de Proteção +5 e Anel de Proteção +1 (testa não-empilhamento de deflexão!)
    const eq1 = equipItem(buyScroll.build, "cloak-charisma-6");
    expect(eq1.ok).toBe(true);
    if (!eq1.ok) return;
    const eq2 = equipItem(eq1.build, "ring-protection-5", "ring1");
    expect(eq2.ok).toBe(true);
    if (!eq2.ok) return;
    const eq3 = equipItem(eq2.build, "ring-protection-1", "ring2");
    expect(eq3.ok).toBe(true);
    if (!eq3.ok) return;

    const after = summarizeBuild(eq3.build);
    expect(after.scores.cha).toBe(28); // 22 + 6
    expect(after.deflection).toBe(5); // +5 e +1 NÃO acumulam -> maior vence!
    expect(after.ac).toBe(before.ac + 5);

    // Salvar edição genérica do personagem preserva instâncias, revisão, chaves e saldo
    const guarded = equipmentForSave(eq3.build, {
      ...eq3.build,
      name: "Valandil o Arcano",
      goldCp: 1, // tentativa de adulteração no cliente ignorada
    });
    expect(guarded.ok).toBe(true);
    if (!guarded.ok) return;
    expect(guarded.build.name).toBe("Valandil o Arcano");
    expect(guarded.build.goldCp).toBe(eq3.build.goldCp);
    expect(guarded.build.shopRevision).toBe(6);
    expect(guarded.build.inventoryInstances?.length).toBe(eq3.build.inventoryInstances?.length);
  });

  test("idempotência impede débito duplo e concorrência retorna 409 em revisão desatualizada", () => {
    const first = applyEconomyCommand(valandilBase, {
      action: "buy",
      itemId: "potion-cure-light",
      quantity: 3,
      idempotencyKey: "idem-pot-3",
      expectedRevision: 0,
    });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.replayed).toBe(false);
    expect(first.build.goldCp).toBe(valandilBase.goldCp! - 15_000); // 3 × 50 PO
    expect(first.build.inventoryInstances?.filter((i) => i.itemId === "potion-cure-light")).toHaveLength(3);

    // Replay exato com a mesma idempotencyKey -> idêntico, sem debitar de novo!
    const replay = applyEconomyCommand(first.build, {
      action: "buy",
      itemId: "potion-cure-light",
      quantity: 3,
      idempotencyKey: "idem-pot-3",
      expectedRevision: 0,
    });
    expect(replay.ok).toBe(true);
    if (!replay.ok) return;
    expect(replay.replayed).toBe(true);
    expect(replay.build.goldCp).toBe(first.build.goldCp);
    expect(replay.build.inventoryInstances?.filter((i) => i.itemId === "potion-cure-light")).toHaveLength(3);

    // Segunda aba tentando comprar com revisão antiga (0 em vez de 1) -> 409 Conflict!
    const race = applyEconomyCommand(first.build, {
      action: "buy",
      itemId: "potion-cure-light",
      quantity: 1,
      idempotencyKey: "idem-second-tab",
      expectedRevision: 0,
    });
    expect(race.ok).toBe(false);
    if (race.ok) return;
    expect(race.status).toBe(409);
  });

  test("consumo de cargas em varinha (50 -> 49), consumo de poção única e venda proporcional/equipada bloqueada", () => {
    const boughtPotions = applyEconomyCommand(valandilBase, {
      action: "buy",
      itemId: "potion-cure-light",
      quantity: 3,
    });
    expect(boughtPotions.ok).toBe(true);
    if (!boughtPotions.ok) return;

    // Consome exatamente 1 das 3 poções
    const drink = applyEconomyCommand(boughtPotions.build, {
      action: "consume",
      itemId: "potion-cure-light",
    });
    expect(drink.ok).toBe(true);
    if (!drink.ok) return;
    expect(drink.build.inventoryInstances?.filter((i) => i.itemId === "potion-cure-light")).toHaveLength(2);
    expect(drink.build.bag?.filter((id) => id === "potion-cure-light")).toHaveLength(2);

    // Compra varinha (50 cargas) e consome 1 carga -> resta 49/50 sem destruir varinha
    const boughtWand = applyEconomyCommand(drink.build, {
      action: "buy",
      itemId: "wand-fireball-10th",
      quantity: 1,
    });
    expect(boughtWand.ok).toBe(true);
    if (!boughtWand.ok) return;
    const wandInst = boughtWand.build.inventoryInstances!.find((i) => i.itemId === "wand-fireball-10th")!;

    const zap = applyEconomyCommand(boughtWand.build, {
      action: "consume",
      instanceId: wandInst.instanceId,
    });
    expect(zap.ok).toBe(true);
    if (!zap.ok) return;
    const updatedWand = zap.build.inventoryInstances!.find((i) => i.instanceId === wandInst.instanceId)!;
    expect(updatedWand.charges).toBe(49);

    // Tentar consumir item não consumível falha sem alterar nada
    const badConsume = applyEconomyCommand(zap.build, {
      action: "consume",
      itemId: "quarterstaff",
    });
    expect(badConsume.ok).toBe(false);

    // Vender varinha com 49/50 cargas devolve floor(2.250.000 * 0.5 * 49/50) = 1.102.500 PC
    const goldBeforeSell = zap.build.goldCp!;
    const soldWand = applyEconomyCommand(zap.build, {
      action: "sell",
      instanceId: wandInst.instanceId,
    });
    expect(soldWand.ok).toBe(true);
    if (!soldWand.ok) return;
    expect(soldWand.build.goldCp).toBe(goldBeforeSell + Math.floor(2_250_000 * 0.5 * (49 / 50)));

    // Não permite vender item equipado (precisa desequipar primeiro)
    const buyRing = applyEconomyCommand(soldWand.build, {
      action: "buy",
      itemId: "ring-protection-1",
      quantity: 1,
    });
    expect(buyRing.ok).toBe(true);
    if (!buyRing.ok) return;
    const eqRing = equipItem(buyRing.build, "ring-protection-1");
    expect(eqRing.ok).toBe(true);
    if (!eqRing.ok) return;

    const sellEquipped = applyEconomyCommand(eqRing.build, {
      action: "sell",
      itemId: "ring-protection-1",
    });
    expect(sellEquipped.ok).toBe(false);
    if (!sellEquipped.ok) {
      expect(sellEquipped.error).toMatch(/Desequipe/i);
    }

    // Depois de desequipar, vende por 50% (1.000 PO = 100.000 PC)
    const uneqRing = unequipItem(eqRing.build, "ring1");
    expect(uneqRing.ok).toBe(true);
    if (!uneqRing.ok) return;
    const sellUnequipped = applyEconomyCommand(uneqRing.build, {
      action: "sell",
      itemId: "ring-protection-1",
    });
    expect(sellUnequipped.ok).toBe(true);
    if (!sellUnequipped.ok) return;
    expect(sellUnequipped.ledgerEntry?.deltaCp).toBe(100_000);
  });

  test("forja determinística (compose-buy), venda de mercadoria de troca (100%) e bloqueio de ouro insuficiente/artefatos/magias", () => {
    const fighter: CharacterBuild = {
      ...valandilBase,
      id: "bram-forge",
      name: "Bram",
      classId: "fighter",
      weaponId: "longsword",
      goldCp: 2_000_000, // 20.000 PO
    };

    // Forja Espada Longa +1 Flamejante (8.315 PO = 831.500 PC)
    const flaming = applyEconomyCommand(fighter, {
      action: "compose-buy",
      baseId: "longsword",
      masterwork: true,
      enhancement: 1,
      specialAbilityIds: ["ability-weap-flaming"],
    });
    expect(flaming.ok).toBe(true);
    if (!flaming.ok) return;
    expect(flaming.ledgerEntry?.deltaCp).toBe(-831_500);

    // Forja Camisa de Cota de Malha de Mithral (1.100 PO = 110.000 PC) e equipa
    const mithral = applyEconomyCommand(flaming.build, {
      action: "compose-buy",
      baseId: "chain-shirt",
      masterwork: false,
      materialId: "mithral",
      enhancement: 0,
      specialAbilityIds: [],
    });
    expect(mithral.ok).toBe(true);
    if (!mithral.ok) return;
    expect(mithral.ledgerEntry?.deltaCp).toBe(-110_000);

    const mithralId = mithral.ledgerEntry!.itemId;
    const equippedMithral = equipItem(mithral.build, mithralId);
    expect(equippedMithral.ok).toBe(true);
    if (!equippedMithral.ok) return;
    const summary = summarizeBuild(equippedMithral.build);
    expect(summary.armor.maxDex).toBe(6);
    expect(summary.armor.checkPenalty).toBe(0);
    expect(summary.armor.spellFailure).toBe(10);

    // Mercadoria de troca (trade-good) revende por 100%
    const tradeGood = getGoodsShard().find((g) => g.category === "trade-good" && g.price.kind === "priced")!;
    const buyTrade = applyEconomyCommand(equippedMithral.build, {
      action: "buy",
      itemId: tradeGood.id,
      quantity: 1,
    });
    expect(buyTrade.ok).toBe(true);
    if (!buyTrade.ok) return;
    const sellTrade = applyEconomyCommand(buyTrade.build, {
      action: "sell",
      itemId: tradeGood.id,
    });
    expect(sellTrade.ok).toBe(true);
    if (!sellTrade.ok) return;
    expect(sellTrade.ledgerEntry?.deltaCp).toBe(-buyTrade.ledgerEntry!.deltaCp); // 100%

    // Bloqueia ouro insuficiente
    const poor = { ...fighter, goldCp: 100 }; // 1 PO
    const tooExpensive = applyEconomyCommand(poor, {
      action: "buy",
      itemId: "full-plate",
      quantity: 1,
    });
    expect(tooExpensive.ok).toBe(false);
    if (!tooExpensive.ok) expect(tooExpensive.error).toMatch(/Ouro insuficiente/i);

    // Bloqueia compra de artefato sem preço e compra de magia direta
    const artifact = getMagicItemShard().find((m) => m.category === "major-artifact")!;
    const buyArtifact = applyEconomyCommand(fighter, {
      action: "buy",
      itemId: artifact.id,
      quantity: 1,
    });
    expect(buyArtifact.ok).toBe(false);

    const buySpellDirect = applyEconomyCommand(fighter, {
      action: "buy",
      itemId: "fireball",
      quantity: 1,
    });
    expect(buySpellDirect.ok).toBe(false);
    if (!buySpellDirect.ok) expect(buySpellDirect.error).toMatch(/pergaminho|grimório/i);

    // Política de campanha bloqueia item restrito
    const blocked = applyEconomyCommand(
      fighter,
      { action: "buy", itemId: "ring-protection-1", quantity: 1 },
      { resaleRatio: 0.5, blockedItemIds: new Set(["ring-protection-1"]) },
    );
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) expect(blocked.status).toBe(403);
  });

  test("P5-A1: pergaminhos de ressurreição embutem o componente material SRD (sem subprecificação) e diamantes físicos são compráveis/revendíveis a 100%", () => {
    const richCleric: CharacterBuild = {
      ...valandilBase,
      id: "synth-cleric-shop",
      classId: "cleric",
      level: 13,
      raceId: "human",
      alignment: "NB",
      bag: [],
      inventoryInstances: [],
      goldCp: 5_000_000, // 50.000 PO
    };

    // Pergaminho de Reviver os Mortos (CL 9): 1.125 PO base + 5.000 PO diamantes = 6.125 PO (612.500 PC)
    const buyRaiseScroll = applyEconomyCommand(richCleric, {
      action: "scroll-buy",
      spellId: "raise-dead",
      tradition: "divine",
      idempotencyKey: "p5-scroll-raise",
    });
    expect(buyRaiseScroll.ok).toBe(true);
    if (!buyRaiseScroll.ok) return;
    expect(buyRaiseScroll.ledgerEntry?.deltaCp).toBe(-612_500);
    expect(buyRaiseScroll.build.inventoryInstances?.[0]?.paidCp).toBe(612_500);
    // Selo do compêndio permanece honestamente "reference" (não promovido sem integração de combate)
    expect(buyRaiseScroll.build.inventoryInstances?.[0]?.resolved?.support).toBe("reference");

    // Pergaminho de Ressurreição (CL 13): 2.275 PO + 10.000 PO = 12.275 PO (1.227.500 PC)
    const buyResScroll = applyEconomyCommand(buyRaiseScroll.build, {
      action: "scroll-buy",
      spellId: "resurrection",
      tradition: "divine",
      idempotencyKey: "p5-scroll-res",
    });
    expect(buyResScroll.ok).toBe(true);
    if (!buyResScroll.ok) return;
    expect(buyResScroll.ledgerEntry?.deltaCp).toBe(-1_227_500);

    // Pergaminho de Ressurreição Verdadeira (CL 17): 3.825 PO + 25.000 PO = 28.825 PO (2.882.500 PC)
    const buyTrueScroll = applyEconomyCommand(buyResScroll.build, {
      action: "scroll-buy",
      spellId: "true-resurrection",
      tradition: "divine",
      idempotencyKey: "p5-scroll-true",
    });
    expect(buyTrueScroll.ok).toBe(true);
    if (!buyTrueScroll.ok) return;
    expect(buyTrueScroll.ledgerEntry?.deltaCp).toBe(-2_882_500);

    // Pergaminho de Restauração Maior (CL 13): 2.275 PO + 500 XP×5 PO (2.500 PO) = 4.775 PO (477.500 PC)
    const buyGreaterRest = applyEconomyCommand(richCleric, {
      action: "scroll-buy",
      spellId: "restoration-greater",
      tradition: "divine",
      idempotencyKey: "p5-scroll-grest",
    });
    expect(buyGreaterRest.ok).toBe(true);
    if (!buyGreaterRest.ok) return;
    expect(buyGreaterRest.ledgerEntry?.deltaCp).toBe(-477_500);

    // Diamante físico de 5.000 PO comprável e revendível a 100% (tradeGood)
    const buyDiamond = applyEconomyCommand(richCleric, {
      action: "buy",
      itemId: "diamond-5000gp",
      quantity: 1,
      idempotencyKey: "p5-buy-diamond-5k",
    });
    expect(buyDiamond.ok).toBe(true);
    if (!buyDiamond.ok) return;
    expect(buyDiamond.ledgerEntry?.deltaCp).toBe(-500_000);
    const diamondInst = buyDiamond.build.inventoryInstances?.find((i) => i.itemId === "diamond-5000gp");
    expect(diamondInst?.resolved?.tradeGood).toBe(true);

    const sellDiamond = applyEconomyCommand(buyDiamond.build, {
      action: "sell",
      instanceId: diamondInst!.instanceId,
      idempotencyKey: "p5-sell-diamond-5k",
    });
    expect(sellDiamond.ok).toBe(true);
    if (!sellDiamond.ok) return;
    expect(sellDiamond.ledgerEntry?.deltaCp).toBe(500_000);
  });
});
