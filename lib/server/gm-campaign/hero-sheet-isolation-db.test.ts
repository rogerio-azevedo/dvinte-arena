import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { generateCharacter } from "@/lib/game/generate-character";
import { DEFAULT_GM_CAMPAIGN_SETTINGS } from "@/lib/game/gm-campaign/types";

const TEST_DB_URL =
  process.env.GM_PARITY_QA_DATABASE_URL?.trim() || process.env.MCP_QA_DATABASE_URL?.trim();
const HAS_QA_DB = Boolean(TEST_DB_URL);

function isLoopbackUrl(raw: string): boolean {
  try {
    const h = new URL(raw).hostname.toLowerCase();
    return h === "localhost" || h === "127.0.0.1" || h === "::1";
  } catch {
    return false;
  }
}

describe.skipIf(!HAS_QA_DB)(
  "Fatia 4 — Ficha viva da campanha (gm_hero 100% isolado de character, loja, level-up, grimório, transferência e consumíveis)",
  () => {
    let db: typeof import("@/lib/db/client").db;
    let schema: typeof import("@/lib/db/schema");
    let authMod: typeof import("@/lib/auth");
    let store: typeof import("./store");
    let prepStore: typeof import("./prep-store");
    let heroSheetStore: typeof import("./hero-sheet-store");
    let artifactsStore: typeof import("./artifacts-store");

    beforeAll(async () => {
      if (!TEST_DB_URL || !isLoopbackUrl(TEST_DB_URL)) {
        throw new Error("Use apenas um Postgres loopback descartável para testes QA.");
      }
      process.env.DATABASE_URL = TEST_DB_URL;
      process.env.GM_CAMPAIGN_ENABLED = "true";
      db = (await import("@/lib/db/client")).db;
      schema = await import("@/lib/db/schema");
      authMod = await import("@/lib/auth");
      store = await import("./store");
      prepStore = await import("./prep-store");
      heroSheetStore = await import("./hero-sheet-store");
      artifactsStore = await import("./artifacts-store");
    });

    it("mantém character global 100% intocado ao longo de settlement, saque, loja com shopPolicy, level-up, transferência e combate com bloqueio 409", async () => {
      const suffix = randomUUID().slice(0, 8);
      const gmRes = await authMod.auth.api.signUpEmail({
        body: { email: `gm.f4.${suffix}@dvinte.local`, password: "Fatia4Qa!2026", name: "GM F4" },
      });
      const p1Res = await authMod.auth.api.signUpEmail({
        body: { email: `p1.f4.${suffix}@dvinte.local`, password: "Fatia4Qa!2026", name: "P1 F4" },
      });
      const p2Res = await authMod.auth.api.signUpEmail({
        body: { email: `p2.f4.${suffix}@dvinte.local`, password: "Fatia4Qa!2026", name: "P2 F4" },
      });
      const gmUserId = gmRes.user.id;
      const p1UserId = p1Res.user.id;
      const p2UserId = p2Res.user.id;

      // 1. Cria personagem global `character` para P1 (será o sourceCharacterId do gm_hero)
      const globalCharId = randomUUID();
      const globalBuild = {
        ...generateCharacter({ classId: "fighter", level: 1, seed: 101 }),
        id: globalCharId,
        ownerId: p1UserId,
        name: "Aldric Global",
        xp: 0,
        goldCp: 10000, // 100 PO
      };
      await db.insert(schema.character).values({
        id: globalCharId,
        ownerId: p1UserId,
        name: globalBuild.name,
        raceId: globalBuild.raceId,
        classId: globalBuild.classId,
        level: globalBuild.level,
        xp: globalBuild.xp,
        build: globalBuild,
      });

      // 2. Cria campanha com política de loja restrita (Aldeia: ≤ 100 PO, sem mágicos)
      const camp = await store.createGmCampaign(gmUserId, {
        title: `Campanha F4 ${suffix}`,
        description: "Isolamento total de gm_hero",
        alias: "Mestre F4",
        settings: {
          ...DEFAULT_GM_CAMPAIGN_SETTINGS,
          shopPolicy: {
            shopEnabled: true,
            settlementLabel: "Aldeia",
            maxItemPriceGp: 100,
            allowMagicItems: false,
            allowScrolls: false,
            allowCustomForge: false,
            resaleRatio: 0.5,
            blockedItemIds: [],
          },
        },
      });
      const inv = await store.createGmInvite(gmUserId, camp.id, {
        expiresInHours: 12,
        maxUses: 5,
      });

      // P1 entra importando do character global; P2 entra com mago nível 1
      const p1Join = await store.acceptGmInvite(p1UserId, "P1", inv.token, {
        alias: "P1",
        characterId: globalCharId,
      });
      const p2Join = await store.acceptGmInvite(p2UserId, "P2", inv.token, {
        alias: "P2",
        quickClassId: "wizard",
        quickLevel: 1,
        quickName: "Elara F4",
      });

      const p1HeroId = p1Join.heroId!;
      const p2HeroId = p2Join.heroId!;
      expect(p1HeroId).toBeTruthy();
      expect(p2HeroId).toBeTruthy();

      const sess = await store.openGmSession(gmUserId, camp.id, {
        title: "Sessão F4",
        mapRef: { kind: "blank", mode: "grid", width: 12, height: 10 },
      });

      // 3. GM concede saque + identificação + Settlement (+2000 XP, +500 PO, poção canônica)
      await store.executeGmSessionCommand(gmUserId, camp.id, sess.sessionId, {
        expectedRevision: 1,
        idempotencyKey: `loot-${suffix}`,
        command: {
          type: "gm_grant_loot",
          heroId: p1HeroId,
          goldDeltaCp: 2500,
          itemId: "potion-cure-light",
          quantity: 1,
          identified: false,
          note: "Baú da taverna",
        },
      });
      const snapAfterLoot = await store.readGmSessionSnapshot(gmUserId, camp.id, sess.sessionId);
      const p1InSnap = snapAfterLoot.scene.party.find((h) => h.id === p1HeroId)!;
      const unidInst = p1InSnap.inventoryInstances!.find((i) => i.identified === false)!;
      await store.executeGmSessionCommand(gmUserId, camp.id, sess.sessionId, {
        expectedRevision: snapAfterLoot.revision,
        idempotencyKey: `ident-${suffix}`,
        command: {
          type: "gm_identify_item",
          heroId: p1HeroId,
          instanceId: unidInst.instanceId,
        },
      });

      await prepStore.applySessionSettlement(gmUserId, camp.id, sess.sessionId, {
        settlementKey: `f4-settle-${suffix}`,
        xpEach: 1500,
        goldGpEach: 500,
        items: ["Anel de cobre decorativo"],
        canonicalItemIds: ["sunrod"],
        notes: "Vitória no vilarejo",
      });

      // 4. Loja respeita shopPolicy (Aldeia rejeita item mágico; aceita item mundano <= 100 PO)
      await expect(
        heroSheetStore.runCampaignHeroShop(p1UserId, camp.id, {
          action: "buy",
          itemId: "potion-cure-light",
          quantity: 1,
          idempotencyKey: `shop-block-${suffix}`,
        }),
      ).rejects.toThrow(/mágic|bloquead|indisponível|permit/i);

      const bought = await heroSheetStore.runCampaignHeroShop(p1UserId, camp.id, {
        action: "buy",
        itemId: "dagger",
        quantity: 1,
        idempotencyKey: `shop-ok-${suffix}`,
      });
      expect(bought.character.bag).toContain("dagger");

      // 5. Subir de nível em gm_hero (XP suficiente: 1500 >= 1000 para Nv 2; falha ao tentar Nv 3 com 1500 < 3000)
      const leveled = await heroSheetStore.runCampaignHeroClasses(p1UserId, camp.id, {
        action: "add-level",
        classId: "fighter",
      });
      expect(leveled.character.level).toBe(2);

      await expect(
        heroSheetStore.runCampaignHeroClasses(p1UserId, camp.id, {
          action: "add-level",
          classId: "fighter",
        }),
      ).rejects.toThrow(/XP insuficiente/i);

      // 6. Perfil (renomear na campanha) + Grimório (mago aprende/prepara, bloqueia auto-rest do jogador)
      await heroSheetStore.runCampaignHeroProfile(p1UserId, camp.id, {
        name: "Aldric da Campanha",
      });

      await expect(
        heroSheetStore.runCampaignHeroGrimoire(p2UserId, camp.id, {
          action: "rest",
          clearPrepared: false,
        }),
      ).rejects.toThrow(/Mestre/i);

      await heroSheetStore.runCampaignHeroGrimoire(p2UserId, camp.id, {
        action: "learn",
        spellId: "magic-missile",
      });
      const grimoireUpdated = await heroSheetStore.runCampaignHeroGrimoire(p2UserId, camp.id, {
        action: "prepare",
        spellId: "magic-missile",
        slotCircle: 1,
      });
      expect(grimoireUpdated.character.grimoire?.preparedSpells?.["1"]).toContain("magic-missile");

      // 7. Transferência fora de combate entre P1 e P2 (gm_hero -> gm_hero)
      const transfer = await heroSheetStore.transferCampaignHeroItem(p1UserId, camp.id, {
        targetHeroId: p2HeroId,
        goldGp: 25,
        itemId: "dagger",
      });
      expect(transfer.toBuild.bag).toContain("dagger");
      expect(transfer.fromBuild.bag).not.toContain("dagger");

      // 8. Inicia combate -> TODAS as mutações de ficha são bloqueadas com 409!
      const enc = await store.saveGmEncounterDraft(gmUserId, camp.id, {
        schemaVersion: 1,
        title: "Emboscada F4",
        objective: "",
        publicDescription: "",
        privateNotes: "",
        mapPresetId: "blank:grid",
        mapRef: { kind: "blank", mode: "grid", width: 12, height: 10 },
        aiDifficulty: "adventurer",
        units: [
          {
            unitId: "gob-1",
            label: "Goblin F4",
            source: { kind: "srd", templateId: "goblin" },
            team: "monsters",
            position: { x: 8, y: 5 },
            control: "auto",
          },
        ],
      });
      const pub = await store.publishGmEncounter(gmUserId, camp.id, enc.id);
      const snapBeforeCombat = await store.readGmSessionSnapshot(gmUserId, camp.id, sess.sessionId);
      await store.executeGmSessionCommand(gmUserId, camp.id, sess.sessionId, {
        expectedRevision: snapBeforeCombat.revision,
        idempotencyKey: `start-f4-${suffix}`,
        command: {
          type: "start_encounter",
          revisionId: pub.revisionId,
          fromCurrentScene: false,
        },
      });

      await expect(
        heroSheetStore.runCampaignHeroShop(p1UserId, camp.id, {
          action: "buy",
          itemId: "dagger",
          quantity: 1,
          idempotencyKey: `combat-block-${suffix}`,
        }),
      ).rejects.toThrow(/combate ativo/i);

      await expect(
        artifactsStore.changeCampaignHeroEquipment(p1UserId, camp.id, {
          action: "equip",
          itemId: "sunrod",
        }),
      ).rejects.toThrow(/combate ativo/i);

      // 9. GARANTIA ABSOLUTA DE ISOLAMENTO: `character` global de P1 permanece 100% inalterado!
      const [globalAfter] = await db
        .select()
        .from(schema.character)
        .where(eq(schema.character.id, globalCharId));
      expect(globalAfter).toBeDefined();
      expect(globalAfter!.name).toBe("Aldric Global");
      expect(globalAfter!.level).toBe(1);
      expect(globalAfter!.xp).toBe(0);
      expect(globalAfter!.build.goldCp).toBe(10000);
      expect(globalAfter!.build.bag ?? []).not.toContain("potion-cure-light");
      expect(globalAfter!.build.bag ?? []).not.toContain("sunrod");
      expect(globalAfter!.build.bag ?? []).not.toContain("dagger");
    });
  },
);
