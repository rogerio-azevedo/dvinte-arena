import { describe, expect, test } from "vitest";
import {
  COMPANION_EQUIPMENT_HOST_SUPPORT,
  type CompanionEquipmentHostId,
  type CompanionEquipmentHostSupportEntry,
} from "@/lib/rules/companion-equipment";
import type { AnimalCompanionRecord } from "@/lib/rules/companions";
import type { CharacterBuild } from "@/lib/rules/types";
import {
  CompanionEquipmentCommandSchema,
  executeCompanionEquipmentOperationPure,
} from "./equipment";
import { CompanionServiceError, createCompanionForOwner } from "./store";

function makeSummitBuild(overrides?: Partial<CharacterBuild>): CharacterBuild {
  return {
    id: "hero-summit-b-test",
    name: "Summit Sintético",
    ownerId: "user-owner-1",
    raceId: "human",
    classId: "druid",
    level: 13,
    classes: [
      { classId: "druid", level: 8 },
      { classId: "warshaper", level: 5 },
    ],
    alignment: "NB",
    baseScores: { str: 16, dex: 16, con: 14, int: 12, wis: 17, cha: 8 },
    levelScores: { wis: 1 },
    skillRanks: {},
    feats: [],
    weaponId: "quarterstaff",
    armorId: "leather",
    shieldId: null,
    spells: [],
    xp: 0,
    goldCp: 250_000, // 2.500 PO
    shopRevision: 3,
    inventoryInstances: [
      {
        instanceId: "owner_inst_staff_1",
        itemId: "quarterstaff",
        quantity: 1,
        identified: true,
        origin: "starting",
        boundSlot: "weapon",
        rulesVersion: "srd-3.5-v1",
      },
    ],
    ...overrides,
  };
}

function makeDinoRecord(overrides?: Partial<AnimalCompanionRecord>): AnimalCompanionRecord {
  const now = "2026-12-27T21:00:00.000Z";
  return {
    id: "comp-dino-b-1",
    ownerContext: "character",
    ownerEntityId: "hero-summit-b-test",
    ownerUserId: "user-owner-1",
    kind: "animal-companion",
    name: "Dino Sauro",
    speciesId: "fleshraker",
    miniId: "fleshraker-dino",
    status: "active",
    knownTricks: ["attack", "defend", "heel", "stay", "down", "flank"],
    bonusTricks: ["guard", "track"],
    feats: ["improved-initiative"],
    skillRanks: { listen: 4, spot: 5 },
    bardingArmorId: null,
    vitals: {
      currentHp: 39,
      maxHp: 39,
      nonlethalDamage: 0,
      conditions: [],
      updatedAt: now,
    },
    revision: 2,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function enabledHostTable(
  host: CompanionEquipmentHostId,
): Record<CompanionEquipmentHostId, CompanionEquipmentHostSupportEntry> {
  return {
    ...COMPANION_EQUIPMENT_HOST_SUPPORT,
    [host]: {
      ...COMPANION_EQUIPMENT_HOST_SUPPORT[host],
      readSupported: true,
      mutationSupported: true,
      status: "partial",
    },
  };
}

describe("Fatia B — Economia autoritativa do companheiro, ACL, CAS dupla revisão e bloqueio de barding grátis", () => {
  test("1. Bloqueia criação gratuita de barda via bardingArmorId em createCompanionForOwner", async () => {
    const prevEnabled = process.env.ANIMAL_COMPANIONS_ENABLED;
    const prevAllow = process.env.ANIMAL_COMPANIONS_ALLOWLIST;
    process.env.ANIMAL_COMPANIONS_ENABLED = "true";
    delete process.env.ANIMAL_COMPANIONS_ALLOWLIST;
    try {
      await expect(
        createCompanionForOwner({
          actor: { userId: "user-owner-1", role: "player" },
          ownerContext: "character",
          ownerEntityId: "hero-summit-b-test",
          ownerUserId: "user-owner-1",
          ownerBuild: makeSummitBuild(),
          name: "Dino Sauro",
          speciesId: "fleshraker",
          bardingArmorId: "chain-shirt",
        }),
      ).rejects.toMatchObject({
        name: "CompanionServiceError",
        code: "FREE_BARDING_FORBIDDEN",
        status: 400,
      } satisfies Partial<CompanionServiceError>);
    } finally {
      if (prevEnabled === undefined) delete process.env.ANIMAL_COMPANIONS_ENABLED;
      else process.env.ANIMAL_COMPANIONS_ENABLED = prevEnabled;
      if (prevAllow === undefined) delete process.env.ANIMAL_COMPANIONS_ALLOWLIST;
      else process.env.ANIMAL_COMPANIONS_ALLOWLIST = prevAllow;
    }
  });

  test("2. ACL bloqueia outro usuário antes de expor qualquer bloqueio de regra; GM pode operar na campanha", () => {
    const table = enabledHostTable("gm-mesa");
    const stranger = executeCompanionEquipmentOperationPure({
      actor: { userId: "user-stranger", role: "player" },
      ownerBuild: makeSummitBuild(),
      ownerRevision: 3,
      companion: makeDinoRecord({ ownerContext: "gm_hero", campaignId: "camp-1" }),
      command: { action: "quote-buy", baseArmorId: "leather" },
      host: "gm-mesa",
      hostSupportTable: table,
    });
    expect(stranger.ok).toBe(false);
    if (!stranger.ok) {
      expect(stranger.status).toBe(403);
      expect(stranger.code).toBe("FORBIDDEN");
    }

    const gmQuote = executeCompanionEquipmentOperationPure({
      actor: { userId: "user-gm-1", role: "gm" },
      ownerBuild: makeSummitBuild(),
      ownerRevision: 3,
      companion: makeDinoRecord({ ownerContext: "gm_hero", campaignId: "camp-1" }),
      command: { action: "quote-buy", baseArmorId: "chain-shirt", materialId: "mithral" },
      host: "gm-mesa",
      hostSupportTable: table,
    });
    expect(gmQuote.ok).toBe(true);
    if (gmQuote.ok && !gmQuote.mutated) {
      expect(gmQuote.quote.priceCp).toBe(120_000);
      expect(gmQuote.quote.ownerCopperBefore).toBe(250_000);
      expect(gmQuote.quote.ownerCopperAfter).toBe(130_000);
    }
  });

  test("3. Fluxo completo compra (saldo do dono) -> CAS -> idempotência -> equip -> unequip -> revenda 50% mantendo equipamento do dono intacto", () => {
    const table = enabledHostTable("global-sheet");
    const now = "2026-12-27T21:10:00.000Z";
    const owner = makeSummitBuild();
    const dino = makeDinoRecord();

    // CAS falha se revisão do dono ou do companheiro divergir
    const badOwnerCas = executeCompanionEquipmentOperationPure({
      actor: { userId: "user-owner-1", role: "player" },
      ownerBuild: owner,
      ownerRevision: 3,
      companion: dino,
      command: {
        action: "buy",
        baseArmorId: "chain-shirt",
        materialId: "mithral",
        expectedOwnerRevision: 2,
        expectedCompanionRevision: 2,
      },
      host: "global-sheet",
      hostSupportTable: table,
      nowIso: now,
    });
    expect(badOwnerCas.ok).toBe(false);
    if (!badOwnerCas.ok) {
      expect(badOwnerCas.status).toBe(409);
      expect(badOwnerCas.code).toBe("REVISION_CONFLICT");
    }

    const badCompCas = executeCompanionEquipmentOperationPure({
      actor: { userId: "user-owner-1", role: "player" },
      ownerBuild: owner,
      ownerRevision: 3,
      companion: dino,
      command: {
        action: "buy",
        baseArmorId: "chain-shirt",
        materialId: "mithral",
        expectedOwnerRevision: 3,
        expectedCompanionRevision: 1,
      },
      host: "global-sheet",
      hostSupportTable: table,
      nowIso: now,
    });
    expect(badCompCas.ok).toBe(false);
    if (!badCompCas.ok) {
      expect(badCompCas.status).toBe(409);
      expect(badCompCas.code).toBe("REVISION_CONFLICT");
    }

    // Compra válida (Mithral Chain Shirt 1.200 PO = 120.000 PC)
    const bought = executeCompanionEquipmentOperationPure({
      actor: { userId: "user-owner-1", role: "player" },
      ownerBuild: owner,
      ownerRevision: 3,
      companion: dino,
      command: {
        action: "buy",
        baseArmorId: "chain-shirt",
        materialId: "mithral",
        idempotencyKey: "buy-dino-mithral-1",
        expectedOwnerRevision: 3,
        expectedCompanionRevision: 2,
      },
      host: "global-sheet",
      hostSupportTable: table,
      nowIso: now,
      newInstanceId: "comp_item_dino_mithral_1",
      ledgerEntryId: "tx_buy_1",
    });
    expect(bought.ok).toBe(true);
    if (!bought.ok || !bought.mutated) return;
    expect(bought.replayed).toBe(false);
    expect(bought.ownerBuild.goldCp).toBe(130_000);
    expect(bought.ownerBuild.shopRevision).toBe(4);
    expect(bought.ownerRevision).toBe(4);
    expect(bought.companion.revision).toBe(3);
    // Equipamento do dono 100% intacto
    expect(bought.ownerBuild.weaponId).toBe("quarterstaff");
    expect(bought.ownerBuild.armorId).toBe("leather");
    expect(bought.ownerBuild.inventoryInstances).toHaveLength(1);
    expect(bought.ownerBuild.economyLog?.at(-1)?.deltaCp).toBe(-120_000);
    expect(bought.companion.equipment?.instances).toHaveLength(1);
    expect(bought.companion.equipment?.equippedSlots.armor).toBeUndefined();

    // Retry idempotente com a mesma chave (mesmo enviando revisões antigas do retry de rede) não debita duas vezes
    const replay = executeCompanionEquipmentOperationPure({
      actor: { userId: "user-owner-1", role: "player" },
      ownerBuild: bought.ownerBuild,
      ownerRevision: bought.ownerRevision,
      companion: bought.companion,
      command: {
        action: "buy",
        baseArmorId: "chain-shirt",
        materialId: "mithral",
        idempotencyKey: "buy-dino-mithral-1",
        expectedOwnerRevision: 3,
        expectedCompanionRevision: 2,
      },
      host: "global-sheet",
      hostSupportTable: table,
      nowIso: now,
    });
    expect(replay.ok).toBe(true);
    if (replay.ok && replay.mutated) {
      expect(replay.replayed).toBe(true);
      expect(replay.ownerBuild.goldCp).toBe(130_000);
      expect(replay.companion.equipment?.instances).toHaveLength(1);
    }

    // Equipar não mexe no saldo do dono e incrementa revisão do companheiro
    const equipped = executeCompanionEquipmentOperationPure({
      actor: { userId: "user-owner-1", role: "player" },
      ownerBuild: bought.ownerBuild,
      ownerRevision: bought.ownerRevision,
      companion: bought.companion,
      command: {
        action: "equip",
        instanceId: "comp_item_dino_mithral_1",
        expectedCompanionRevision: 3,
      },
      host: "global-sheet",
      hostSupportTable: table,
      nowIso: now,
    });
    expect(equipped.ok).toBe(true);
    if (!equipped.ok || !equipped.mutated) return;
    expect(equipped.ownerBuild.goldCp).toBe(130_000);
    expect(equipped.companion.revision).toBe(4);
    expect(equipped.companion.equipment?.equippedSlots.armor).toBe("comp_item_dino_mithral_1");

    // Desequipar
    const unequipped = executeCompanionEquipmentOperationPure({
      actor: { userId: "user-owner-1", role: "player" },
      ownerBuild: equipped.ownerBuild,
      ownerRevision: equipped.ownerRevision,
      companion: equipped.companion,
      command: { action: "unequip", expectedCompanionRevision: 4 },
      host: "global-sheet",
      hostSupportTable: table,
      nowIso: now,
    });
    expect(unequipped.ok).toBe(true);
    if (!unequipped.ok || !unequipped.mutated) return;
    expect(unequipped.companion.equipment?.equippedSlots.armor).toBeUndefined();

    // Vender devolve 50% (600 PO = 60.000 PC) ao dono
    const sold = executeCompanionEquipmentOperationPure({
      actor: { userId: "user-owner-1", role: "player" },
      ownerBuild: unequipped.ownerBuild,
      ownerRevision: unequipped.ownerRevision,
      companion: unequipped.companion,
      command: {
        action: "sell",
        instanceId: "comp_item_dino_mithral_1",
        idempotencyKey: "sell-dino-mithral-1",
        expectedOwnerRevision: 4,
        expectedCompanionRevision: 5,
      },
      host: "global-sheet",
      hostSupportTable: table,
      nowIso: now,
      ledgerEntryId: "tx_sell_1",
    });
    expect(sold.ok).toBe(true);
    if (!sold.ok || !sold.mutated) return;
    expect(sold.ownerBuild.goldCp).toBe(190_000); // 130.000 + 60.000
    expect(sold.ownerRevision).toBe(5);
    expect(sold.companion.revision).toBe(6);
    expect(sold.companion.equipment?.instances).toHaveLength(0);
  });

  test("4. Bloqueia combate ativo, companheiro morto, host não liberado, política de loja e schema inválido", () => {
    // Host padrão fail-closed antes da Fatia D (ou qualquer host não homologado como MCP)
    const mcpBlocked = executeCompanionEquipmentOperationPure({
      actor: { userId: "user-owner-1", role: "player" },
      ownerBuild: makeSummitBuild(),
      ownerRevision: 3,
      companion: makeDinoRecord(),
      command: { action: "buy", baseArmorId: "leather" },
      host: "mcp",
    });
    expect(mcpBlocked.ok).toBe(false);
    if (!mcpBlocked.ok) {
      expect(mcpBlocked.status).toBe(501);
      expect(mcpBlocked.code).toBe("UNSUPPORTED_HOST");
    }

    const table = enabledHostTable("global-sheet");
    const combatBlocked = executeCompanionEquipmentOperationPure({
      actor: { userId: "user-owner-1", role: "player" },
      ownerBuild: makeSummitBuild(),
      ownerRevision: 3,
      companion: makeDinoRecord(),
      command: { action: "buy", baseArmorId: "leather" },
      host: "global-sheet",
      hostSupportTable: table,
      inCombat: true,
    });
    expect(combatBlocked.ok).toBe(false);
    if (!combatBlocked.ok) {
      expect(combatBlocked.status).toBe(409);
      expect(combatBlocked.code).toBe("IN_ACTIVE_COMBAT");
    }

    const deadBlocked = executeCompanionEquipmentOperationPure({
      actor: { userId: "user-owner-1", role: "player" },
      ownerBuild: makeSummitBuild(),
      ownerRevision: 3,
      companion: makeDinoRecord({ status: "dead" }),
      command: { action: "buy", baseArmorId: "leather" },
      host: "global-sheet",
      hostSupportTable: table,
    });
    expect(deadBlocked.ok).toBe(false);
    if (!deadBlocked.ok) {
      expect(deadBlocked.status).toBe(409);
      expect(deadBlocked.code).toBe("COMPANION_DEAD");
    }

    const shopDisabled = executeCompanionEquipmentOperationPure({
      actor: { userId: "user-owner-1", role: "player" },
      ownerBuild: makeSummitBuild(),
      ownerRevision: 3,
      companion: makeDinoRecord(),
      command: { action: "buy", baseArmorId: "leather" },
      host: "global-sheet",
      hostSupportTable: table,
      policy: { shopEnabled: false },
    });
    expect(shopDisabled.ok).toBe(false);
    if (!shopDisabled.ok) {
      expect(shopDisabled.status).toBe(403);
      expect(shopDisabled.code).toBe("SHOP_DISABLED");
    }

    // Schema strict rejeita campos extras injetados (ex.: tentativa de injetar preço do cliente)
    const tamperedPayload = CompanionEquipmentCommandSchema.safeParse({
      action: "buy",
      baseArmorId: "leather",
      priceCp: 1,
    });
    expect(tamperedPayload.success).toBe(false);
  });
});
