import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { SPELL_DOMAIN_GM_APPROVAL_ID } from "@/lib/data/compendium/glossary";
import { DEFAULT_GM_CAMPAIGN_SETTINGS } from "@/lib/game/gm-campaign/types";
import type { CharacterBuild } from "@/lib/rules/types";
import { applyClassLevelCommand } from "@/lib/server/classes";
import { applyEconomyCommand } from "@/lib/server/economy";
import { lockGmCampaignEconomyTx } from "@/lib/server/economy-locks";
import { applyGrimoireCommand } from "@/lib/server/grimoire";
import {
  ANYSPELL_PREPARATION_SECONDS,
  executeCampaignSessionAnyspellCommandInTx,
  previewSessionAnyspellPartyImpact,
} from "./anyspell-session";

const TEST_DB_URL =
  process.env.GM_HERO_BINDING_QA_DATABASE_URL?.trim() ||
  process.env.GM_PARITY_QA_DATABASE_URL?.trim() ||
  process.env.MCP_QA_DATABASE_URL?.trim();
const HAS_QA_DB = Boolean(TEST_DB_URL);

function isLoopbackUrl(raw: string): boolean {
  try {
    const h = new URL(raw).hostname.toLowerCase();
    return h === "localhost" || h === "127.0.0.1" || h === "::1";
  } catch {
    return false;
  }
}

function makeAnyspellCleric(id: string, ownerId: string, name: string): CharacterBuild {
  const base: CharacterBuild = {
    id,
    ownerId,
    name,
    raceId: "human",
    classId: "cleric",
    level: 13,
    alignment: "NB",
    deityId: "pelor",
    domains: ["domain:sun"],
    baseScores: { str: 14, dex: 12, con: 14, int: 10, wis: 18, cha: 14 },
    levelScores: { wis: 3 },
    skillRanks: { concentration: 16, spellcraft: 16 },
    feats: ["improved-initiative"],
    weaponId: "mace",
    armorId: null,
    shieldId: null,
    gear: { neck: "periapt-wisdom-4" },
    spells: ["bless"],
    xp: 78_000,
    goldCp: 500_000,
    grimoire: {
      preparedSpells: { "1": ["bless"] },
      domainPreparedSpells: {},
      revision: 1,
    },
  };
  const a = applyClassLevelCommand(
    base,
    { action: "set-ritual-approval", ritualId: SPELL_DOMAIN_GM_APPROVAL_ID, approved: true },
    { allowGmRitualApproval: true },
  );
  if (!a.ok) throw new Error(a.error);
  const d = applyGrimoireCommand(a.build, {
    action: "set-domains",
    domains: ["domain:sun", "domain:spell"],
  });
  if (!d.ok) throw new Error(d.error);
  const p3 = applyGrimoireCommand(d.build, {
    action: "prepare",
    spellId: "anyspell",
    slotCircle: 3,
    domainSlot: true,
  });
  if (!p3.ok) throw new Error(p3.error);
  const p6 = applyGrimoireCommand(p3.build, {
    action: "prepare",
    spellId: "anyspell-greater",
    slotCircle: 6,
    domainSlot: true,
  });
  if (!p6.ok) throw new Error(p6.error);
  const sShield = applyEconomyCommand(p6.build, {
    action: "scroll-buy",
    spellId: "shield",
    tradition: "arcane",
  });
  if (!sShield.ok) throw new Error(sShield.error);
  const sHaste = applyEconomyCommand(sShield.build, {
    action: "scroll-buy",
    spellId: "haste",
    tradition: "arcane",
  });
  if (!sHaste.ok) throw new Error(sHaste.error);
  return sHaste.build;
}

function makeAllyFighter(id: string, ownerId: string, name: string): CharacterBuild {
  return {
    id,
    ownerId,
    name,
    raceId: "human",
    classId: "fighter",
    level: 10,
    alignment: "NB",
    baseScores: { str: 18, dex: 14, con: 14, int: 10, wis: 10, cha: 10 },
    skillRanks: { climb: 8 },
    feats: ["power-attack", "improved-initiative"],
    weaponId: "longsword",
    armorId: "chain-shirt",
    shieldId: null,
    gear: {},
    spells: [],
    xp: 45_000,
    goldCp: 100_000,
  };
}

describe("A1 — previewSessionAnyspellPartyImpact (puro, sem vazamento de segredos de terceiros)", () => {
  it("projeta +900s, efeitos próprios do conjurador e apenas contagem agregada de outros heróis", () => {
    const impact = previewSessionAnyspellPartyImpact({
      clockBeforeSeconds: 120,
      casterHeroId: "hero-caster",
      activeHeroes: [
        {
          heroId: "hero-caster",
          vitals: {
            currentHp: 80,
            maxHpSnapshot: 80,
            conditions: [],
            activeEffects: [
              {
                id: "eff-short-caster",
                effectSpecId: "spell:shield-of-faith",
                label: "Escudo da Fé",
                appliedRound: 1,
                conditions: [],
                durationRounds: 100,
                remainingRounds: 100, // 600s <= 900s -> expira
                durationKind: "minutes",
              },
              {
                id: "eff-long-caster",
                effectSpecId: "spell:magic-vestment",
                label: "Vestimenta Mágica",
                appliedRound: 1,
                conditions: [],
                durationRounds: 7800,
                remainingRounds: 7800, // 46800s -> sobrevive
                durationKind: "hours",
              },
            ],
            updatedAt: "2026-12-26T20:00:00.000Z",
          },
        },
        {
          heroId: "hero-ally",
          vitals: {
            currentHp: 95,
            maxHpSnapshot: 95,
            conditions: [],
            activeEffects: [
              {
                id: "eff-secret-ally",
                effectSpecId: "spell:invisibility",
                label: "Invisibilidade Secreta do Aliado",
                appliedRound: 1,
                conditions: [],
                durationRounds: 50,
                remainingRounds: 50, // 300s <= 900s -> expira
                durationKind: "minutes",
              },
            ],
            updatedAt: "2026-12-26T20:00:00.000Z",
          },
        },
      ],
    });

    expect(impact.elapsedSeconds).toBe(ANYSPELL_PREPARATION_SECONDS);
    expect(impact.clockBeforeSeconds).toBe(120);
    expect(impact.clockAfterSeconds).toBe(1020);
    expect(impact.casterExpiringEffectLabels).toEqual(["Escudo da Fé"]);
    expect(impact.otherHeroesCount).toBe(1);
    expect(impact.otherHeroesAffectedCount).toBe(1);
    expect(impact.otherHeroesExpiringEffectsTotal).toBe(1);
    // Privacidade: nenhum nome/spec de efeito de outro herói aparece na prévia!
    expect(JSON.stringify(impact)).not.toContain("Invisibilidade Secreta");
    expect(JSON.stringify(impact)).not.toContain("invisibility");
  });
});

describe.skipIf(!HAS_QA_DB)(
  "A1 — Helper canônico transacional Anyspell Mesa + ordem de locks / concorrência (Postgres descartável)",
  () => {
    let db: typeof import("@/lib/db/client").db;
    let schema: typeof import("@/lib/db/schema");
    let authMod: typeof import("@/lib/auth");
    let store: typeof import("./store");
    let heroSheetStore: typeof import("./hero-sheet-store");

    beforeAll(async () => {
      if (!TEST_DB_URL || !isLoopbackUrl(TEST_DB_URL)) {
        throw new Error("Use apenas um Postgres loopback descartável para testes A1.");
      }
      process.env.DATABASE_URL = TEST_DB_URL;
      process.env.BETTER_AUTH_SECRET =
        process.env.BETTER_AUTH_SECRET || "qa-anyspell-a1-secret-32-chars-local-2026";
      process.env.GM_CAMPAIGN_ENABLED = "true";
      db = (await import("@/lib/db/client")).db;
      schema = await import("@/lib/db/schema");
      authMod = await import("@/lib/auth");
      store = await import("./store");
      heroSheetStore = await import("./hero-sheet-store");
    });

    async function createUser(prefix: string) {
      const suffix = randomUUID().slice(0, 8);
      return (
        await authMod.auth.api.signUpEmail({
          body: {
            email: `${prefix}.${suffix}@dvinte.local`,
            password: "AnyspellA1!2026",
            name: `${prefix} QA`,
          },
        })
      ).user;
    }

    it("executa helper canônico dentro de tx com Tier 2 lock, aplica +900s e tick em TODOS os heróis 1×, grava evento/gm_command/CAS/idempotência e mantém zero deadlock em corridas com start_encounter e loja", async () => {
      const gm = await createUser("gm.a1");
      const clericPlayer = await createUser("cleric.a1");
      const allyPlayer = await createUser("ally.a1");

      const clericCharId = randomUUID();
      const clericBuild = makeAnyspellCleric(clericCharId, clericPlayer.id, "Ramza A1");
      await db.insert(schema.character).values({
        id: clericCharId,
        ownerId: clericPlayer.id,
        name: clericBuild.name,
        raceId: clericBuild.raceId,
        classId: clericBuild.classId,
        level: clericBuild.level,
        xp: clericBuild.xp,
        build: clericBuild,
      });

      const allyCharId = randomUUID();
      const allyBuild = makeAllyFighter(allyCharId, allyPlayer.id, "Gafgarion A1");
      await db.insert(schema.character).values({
        id: allyCharId,
        ownerId: allyPlayer.id,
        name: allyBuild.name,
        raceId: allyBuild.raceId,
        classId: allyBuild.classId,
        level: allyBuild.level,
        xp: allyBuild.xp,
        build: allyBuild,
      });

      const camp = await store.createGmCampaign(gm.id, {
        title: "QA A1 Anyspell Canônico",
        description: "Fixture descartável A1",
        alias: "Mestre A1",
        settings: DEFAULT_GM_CAMPAIGN_SETTINGS,
      });
      await store.updateGmCampaign(gm.id, camp.id, { status: "active" });
      const inv = await store.createGmInvite(gm.id, camp.id, {
        expiresInHours: 24,
        maxUses: 5,
      });
      const clericBind = await store.acceptGmInvite(clericPlayer.id, "Clérigo", inv.token, {
        alias: "Clérigo",
        characterId: clericCharId,
      });
      const allyBind = await store.acceptGmInvite(allyPlayer.id, "Aliado", inv.token, {
        alias: "Aliado",
        characterId: allyCharId,
      });
      const clericHeroId = clericBind.heroId!;
      const allyHeroId = allyBind.heroId!;

      // Planta um buff temporário de 10 min (100 rodadas = 600s) no aliado e de 20 min (200 rodadas = 1200s) no clérigo
      await db
        .update(schema.gmHero)
        .set({
          vitals: {
            currentHp: 90,
            maxHpSnapshot: 90,
            conditions: [],
            activeEffects: [
              {
                id: "ally-short-buff",
                effectSpecId: "spell:bulls-strength",
                label: "Força do Touro",
                appliedRound: 1,
                conditions: [],
                durationRounds: 100,
                remainingRounds: 100,
                durationKind: "minutes",
              },
            ],
            updatedAt: new Date().toISOString(),
          },
        })
        .where(eq(schema.gmHero.id, allyHeroId));

      await db
        .update(schema.gmHero)
        .set({
          vitals: {
            currentHp: 80,
            maxHpSnapshot: 80,
            conditions: [],
            activeEffects: [
              {
                id: "cleric-20m-buff",
                effectSpecId: "spell:barkskin",
                label: "Pele de Árvore",
                appliedRound: 1,
                conditions: [],
                durationRounds: 200,
                remainingRounds: 200,
                durationKind: "minutes",
              },
            ],
            spellRestEpoch: 1,
            updatedAt: new Date().toISOString(),
          },
        })
        .where(eq(schema.gmHero.id, clericHeroId));

      // Publica encontro para teste de corrida com start_encounter
      const encDraft = await store.saveGmEncounterDraft(gm.id, camp.id, {
        schemaVersion: 1,
        title: "Corrida A1",
        objective: "Testar locks",
        publicDescription: "QA",
        mapPresetId: "blank:grid",
        mapRef: { kind: "blank", mode: "grid", width: 10, height: 10 },
        aiDifficulty: "adventurer",
        units: [
          {
            unitId: "foe-1",
            label: "Esqueleto",
            source: { kind: "srd", templateId: "skeleton" },
            team: "monsters",
            position: { x: 8, y: 5 },
            control: "manual",
          },
        ],
        partySpawns: [
          { x: 2, y: 4 },
          { x: 2, y: 5 },
        ],
      });
      const published = await store.publishGmEncounter(gm.id, camp.id, encDraft.id);
      const sess = await store.openGmSession(gm.id, camp.id, { mapPresetId: "camp-night" });

      const shieldScroll = clericBuild.inventoryInstances!.find((i) =>
        i.itemId.includes("scroll-arcane-shield-"),
      )!;
      const hasteScroll = clericBuild.inventoryInstances!.find((i) =>
        i.itemId.includes("scroll-arcane-haste-"),
      )!;

      // 1. Executa helper canônico diretamente numa tx com Tier 2 lock (caminho usado pela A2)
      const beforeRev = (await store.readGmSessionSnapshot(gm.id, camp.id, sess.sessionId)).revision;
      const exec1 = await db.transaction(async (tx) => {
        await lockGmCampaignEconomyTx(tx, camp.id);
        return executeCampaignSessionAnyspellCommandInTx(tx, {
          campaignId: camp.id,
          sessionId: sess.sessionId,
          actorUserId: clericPlayer.id,
          isGmActor: false,
          allowGmGrantedSource: false,
          expectedSessionRevision: beforeRev,
          expectedClockSeconds: 0,
          idempotencyKey: "a1-canonical-shield",
          command: {
            heroId: clericHeroId,
            domainSlotCircle: 3,
            spellId: "shield",
            sourceKind: "scroll",
            sourceInstanceId: shieldScroll.instanceId,
          },
        });
      });
      expect(exec1.idempotentReplay).toBe(false);
      expect(exec1.nextSessionRevision).toBe(beforeRev + 1);
      expect(exec1.nextClockSeconds).toBe(900);
      expect(exec1.affectedHeroCount).toBe(2);
      expect(exec1.otherHeroesExpiredEffectsCount).toBe(1);

      // Replay idempotente retorna o mesmo recibo SEM duplicar +900s nem tick!
      const replay = await db.transaction(async (tx) => {
        await lockGmCampaignEconomyTx(tx, camp.id);
        return executeCampaignSessionAnyspellCommandInTx(tx, {
          campaignId: camp.id,
          sessionId: sess.sessionId,
          actorUserId: clericPlayer.id,
          isGmActor: false,
          allowGmGrantedSource: false,
          expectedSessionRevision: beforeRev,
          expectedClockSeconds: 0,
          idempotencyKey: "a1-canonical-shield",
          command: {
            heroId: clericHeroId,
            domainSlotCircle: 3,
            spellId: "shield",
            sourceKind: "scroll",
            sourceInstanceId: shieldScroll.instanceId,
          },
        });
      });
      expect(replay.idempotentReplay).toBe(true);
      expect(replay.receipt).toEqual(exec1.receipt);

      // Verifica que o aliado teve o buff de 600s expirado (tick de 900s 1×) e o clérigo ficou com 50 rodadas (200 - 150)
      const [allyAfter] = await db
        .select()
        .from(schema.gmHero)
        .where(eq(schema.gmHero.id, allyHeroId));
      expect(allyAfter!.vitals.activeEffects ?? []).toHaveLength(0);

      const [clericAfter] = await db
        .select()
        .from(schema.gmHero)
        .where(eq(schema.gmHero.id, clericHeroId));
      expect(clericAfter!.vitals.activeEffects?.[0]?.remainingRounds).toBe(50);
      expect(
        clericAfter!.vitals.anyspellPreparations?.["prep:cleric:3:dom:anyspell"]?.arcaneSpellId,
      ).toBe("shield");
      // Pergaminho NÃO consumido e ficha global 100% intacta!
      expect(
        clericAfter!.build.inventoryInstances?.some((i) => i.instanceId === shieldScroll.instanceId),
      ).toBe(true);
      const [globalCleric] = await db
        .select()
        .from(schema.character)
        .where(eq(schema.character.id, clericCharId));
      expect(globalCleric!.build.grimoire?.anyspellPreparations).toBeUndefined();

      // 2. Corrida paralela sob locks canônicos: Anyspell Maior (6º, haste) x Loja na ficha do aliado (mutateCampaignHero) -> ZERO deadlock, ZERO lost update!
      const revBeforeShopRace = (await store.readGmSessionSnapshot(gm.id, camp.id, sess.sessionId))
        .revision;
      const [anyspellRaceRes, shopRaceRes] = await Promise.all([
        store.executeGmSessionCommand(clericPlayer.id, camp.id, sess.sessionId, {
          expectedRevision: revBeforeShopRace,
          idempotencyKey: "a1-race-haste",
          command: {
            type: "anyspell_prepare",
            heroId: clericHeroId,
            domainSlotCircle: 6,
            spellId: "haste",
            sourceKind: "scroll",
            sourceInstanceId: hasteScroll.instanceId,
          },
        }),
        heroSheetStore.runCampaignHeroShop(allyPlayer.id, camp.id, {
          action: "buy",
          itemId: "cloak-resistance-1",
          quantity: 1,
        }),
      ]);
      expect((anyspellRaceRes as { ok: boolean }).ok).toBe(true);
      expect(shopRaceRes.character.goldCp).toBeLessThan(100_000);

      // Verifica que ambos os efeitos sobreviveram sem lost update (+1800s total no relógio, aliado mantém compra, clérigo tem haste no 6º!)
      const snapAfterRace = await store.readGmSessionSnapshot(gm.id, camp.id, sess.sessionId);
      expect(snapAfterRace.scene.explorationClock?.elapsedSeconds).toBe(1800);
      const [allyAfterShop] = await db
        .select()
        .from(schema.gmHero)
        .where(and(eq(schema.gmHero.id, allyHeroId), eq(schema.gmHero.campaignId, camp.id)));
      expect(allyAfterShop!.build.goldCp).toBeLessThan(100_000);

      // 3. Corrida paralela: start_encounter x nova tentativa de Anyspell (ou segundo comando na mesma revisão) -> exatamente 1 vence naquela revisão, ZERO deadlock!
      // Limpa o preparo do 3º via descanso primeiro para ter slot livre para a corrida com start_encounter
      await store.executeGmSessionCommand(gm.id, camp.id, sess.sessionId, {
        expectedRevision: snapAfterRace.revision,
        idempotencyKey: "a1-rest-for-race",
        command: { type: "rest_party", fullHeal: true, clearConditions: false },
      });
      const revBeforeCombatRace = (
        await store.readGmSessionSnapshot(gm.id, camp.id, sess.sessionId)
      ).revision;
      const settled = await Promise.allSettled([
        store.executeGmSessionCommand(gm.id, camp.id, sess.sessionId, {
          expectedRevision: revBeforeCombatRace,
          idempotencyKey: "a1-start-enc-race",
          command: { type: "start_encounter", revisionId: published.revisionId },
        }),
        store.executeGmSessionCommand(clericPlayer.id, camp.id, sess.sessionId, {
          expectedRevision: revBeforeCombatRace,
          idempotencyKey: "a1-anyspell-combat-race",
          command: {
            type: "anyspell_prepare",
            heroId: clericHeroId,
            domainSlotCircle: 3,
            spellId: "shield",
            sourceKind: "scroll",
            sourceInstanceId: shieldScroll.instanceId,
          },
        }),
      ]);
      const fulfilledCount = settled.filter((r) => r.status === "fulfilled").length;
      const rejectedCount = settled.filter((r) => r.status === "rejected").length;
      expect(fulfilledCount).toBe(1);
      expect(rejectedCount).toBe(1);
    }, 30_000);
  },
);
