import { describe, expect, test } from "vitest";
import { combatantFromBuild, summarizeBuild } from "@/lib/game/build-character";
import { generateCharacter } from "@/lib/game/generate-character";
import type { CharacterBuild } from "@/lib/rules/types";
import {
  buildContainsSandboxArtifacts,
  buildSandboxSnapshot,
  computeHeroSourceRevision,
  isCampaignHeroOfficiallyDead,
} from "./snapshot";

function syntheticJusticiarFixture(): CharacterBuild {
  const base = generateCharacter({ classId: "fighter", level: 7, seed: 1337 });
  const artifactWeaponId = "artifact:00000000-0000-4000-8000-000000000101";
  const secretRelicId = "artifact:00000000-0000-4000-8000-000000000202";
  return {
    ...base,
    id: "00000000-0000-4000-8000-000000000099",
    name: "Synthetic Justiciar 13",
    ownerId: "user_player_1",
    level: 13,
    xp: 78000,
    classes: [
      { classId: "fighter", level: 7 },
      { classId: "justiciar", level: 6 },
    ],
    weaponId: artifactWeaponId,
    bag: ["potion-cure-moderate", "manacles-masterwork", secretRelicId],
    gear: { shoulders: "cloak-resistance-1" },
    goldCp: 45000,
    shopRevision: 9,
    processedEconomyKeys: ["key-1", "key-2"],
    economyLog: [
      {
        txId: "tx:1",
        at: "2026-12-24T00:00:00.000Z",
        kind: "buy",
        itemId: "potion-cure-moderate",
        labelPt: "Poção de Curar Ferimentos Moderados",
        quantity: 1,
        deltaCp: -30000,
        balanceAfterCp: 45000,
      },
    ],
    inventoryInstances: [
      {
        instanceId: artifactWeaponId,
        itemId: artifactWeaponId,
        quantity: 1,
        boundSlot: "weapon",
        identified: true,
        origin: "gm",
        campaignId: "camp_secret_1",
        rulesVersion: "srd-3.5-v1",
        resolved: {
          namePt: "Lâmina do Juramento +2",
          slot: "weapon",
          summaryPt: "Espada longa +2 forjada para testes.",
          magical: true,
          priceCp: null,
          weightLb: 4,
          support: "automated",
          bonuses: [{ target: "attack", bonusType: "enhancement", amount: 2 }],
          baseId: "longsword",
          twoHanded: false,
          proficiency: "martial",
          weaponStats: {
            kind: "melee",
            damageMedium: "1d8",
            damageSmall: "1d6",
            damageType: "slashing",
            critRange: 19,
            critMultiplier: 2,
            rangeIncrement: 0,
          },
        },
        campaignArtifact: {
          artifactInstanceId: "00000000-0000-4000-8000-000000000101",
          definitionId: "def_101",
          definitionRevision: 2,
          campaignId: "camp_secret_1",
          category: "weapon",
          homebrew: true,
        },
      },
      {
        instanceId: secretRelicId,
        itemId: secretRelicId,
        quantity: 1,
        identified: false,
        origin: "gm",
        campaignId: "camp_secret_1",
        rulesVersion: "srd-3.5-v1",
        resolved: {
          namePt: "Selo Oculto do Primeiro Deus",
          slot: "slotless",
          summaryPt: "Segredo de campanha não revelado.",
          magical: true,
          priceCp: null,
          weightLb: 1,
          support: "manual",
          bonuses: [{ target: "ac", bonusType: "deflection", amount: 5 }],
        },
        campaignArtifact: {
          artifactInstanceId: "00000000-0000-4000-8000-000000000202",
          definitionId: "def_202",
          definitionRevision: 1,
          campaignId: "camp_secret_1",
          category: "relic",
          homebrew: true,
        },
      },
      {
        instanceId: "gm-potion-inst-1",
        itemId: "potion-cure-moderate",
        quantity: 1,
        charges: 1,
        maxCharges: 1,
        identified: true,
        origin: "gm",
        campaignId: "camp_secret_1",
        rulesVersion: "srd-3.5-v1",
      },
    ],
  };
}

describe("arena-sandbox snapshot isolation", () => {
  test("creates isolated Fighter 7 / Justiciar 6 sandbox instance without leaking IDs, ledgers, or unidentified artifact secrets", () => {
    const source = syntheticJusticiarFixture();
    const beforeJson = JSON.stringify(source);

    const snapshot = buildSandboxSnapshot({
      sourceBuild: source,
      ownerId: "user_player_1",
      ownerName: "Jogador Teste",
    });

    // Source object is completely untouched
    expect(JSON.stringify(source)).toBe(beforeJson);

    // Distinct sandbox instanceId, never official gmHero.id
    expect(snapshot.id).toMatch(/^sbx_/);
    expect(snapshot.id).not.toBe(source.id);
    expect(snapshot.ownerId).toBe("user_player_1");
    expect(snapshot.level).toBe(13);
    expect(snapshot.classes).toEqual([
      { classId: "fighter", level: 7 },
      { classId: "justiciar", level: 6 },
    ]);

    // Economy ledger and campaign metadata stripped
    expect(snapshot.shopRevision).toBe(0);
    expect(snapshot.processedEconomyKeys).toEqual([]);
    expect(snapshot.economyLog).toEqual([]);

    // Campaign artifacts remapped to local sbx-artifact:* IDs with no campaignArtifact ledger link
    expect(snapshot.weaponId).toMatch(/^sbx-artifact:/);
    expect(snapshot.weaponId).not.toContain("00000000-0000-4000-8000");
    expect(
      snapshot.inventoryInstances?.every(
        (inst) =>
          !inst.campaignArtifact &&
          !inst.campaignId &&
          !inst.instanceId.includes("00000000-0000-4000-8000") &&
          !inst.instanceId.startsWith("gm-potion"),
      ),
    ).toBe(true);

    // Unidentified artifact has secret name, summary, and bonuses masked
    const unidentified = snapshot.inventoryInstances?.find(
      (inst) => inst.identified === false,
    );
    expect(unidentified?.resolved?.namePt).toBe("Relíquia não identificada");
    expect(unidentified?.resolved?.bonuses).toEqual([]);
    expect(unidentified?.resolved?.magical).toBe(false);
    expect(JSON.stringify(snapshot)).not.toContain("Selo Oculto");

    // Identified weapon still computes identically under the D&D 3.5 engine
    const summary = summarizeBuild(snapshot);
    expect(summary.weaponLabel).toBe("Lâmina do Juramento +2");
    expect(summary.weaponAttack).toBe(2);
    expect(summary.justiciarLevel).toBe(6);

    // Combatant starts with full HP and fresh resources (wounded official vitals are NOT applied)
    const unit = combatantFromBuild(snapshot, { x: 2, y: 2 });
    expect(unit.id).toBe(snapshot.id);
    expect(unit.hp).toBe(summary.hp);
    expect(unit.maxHp).toBe(summary.hp);
    expect(unit.conditions).toEqual([]);
    expect(unit.justiciarLevel).toBe(6);
    expect(unit.artifactPowers).toBeUndefined();

    // Negative guard detects sandbox items/IDs
    expect(buildContainsSandboxArtifacts(snapshot)).toBe(true);
    expect(buildContainsSandboxArtifacts(source)).toBe(false);
  });

  test("computes deterministic sourceRevision sensitive to build changes", () => {
    const source = syntheticJusticiarFixture();
    const rev1 = computeHeroSourceRevision(source);
    const rev2 = computeHeroSourceRevision(structuredClone(source));
    expect(rev1).toBe(rev2);
    expect(rev1).toHaveLength(24);

    const modified = { ...source, xp: source.xp + 500 };
    expect(computeHeroSourceRevision(modified)).not.toBe(rev1);
  });

  test("distinguishes wounded campaign heroes (allowed in training) from dead heroes (blocked)", () => {
    expect(
      isCampaignHeroOfficiallyDead({
        currentHp: 12,
        conditions: ["shaken", "fatigued"],
        updatedAt: "2026-12-24T00:00:00.000Z",
      }),
    ).toBe(false);

    expect(
      isCampaignHeroOfficiallyDead({
        currentHp: -10,
        conditions: [],
        updatedAt: "2026-12-24T00:00:00.000Z",
      }),
    ).toBe(true);

    expect(
      isCampaignHeroOfficiallyDead({
        currentHp: 5,
        conditions: ["dead"],
        updatedAt: "2026-12-24T00:00:00.000Z",
      }),
    ).toBe(true);
  });
});
