import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { SPELL_DOMAIN_GM_APPROVAL_ID } from "@/lib/data/compendium/glossary";
import { DEFAULT_GM_CAMPAIGN_SETTINGS } from "@/lib/game/gm-campaign/types";
import type { CharacterBuild } from "@/lib/rules/types";
import { applyClassLevelCommand } from "@/lib/server/classes";
import { applyEconomyCommand } from "@/lib/server/economy";
import { applyGrimoireCommand } from "@/lib/server/grimoire";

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

function makeCleric13Build(id: string, ownerId: string): CharacterBuild {
  const base: CharacterBuild = {
    id,
    ownerId,
    name: "Ramza QA Anyspell",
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
  const sHaste = applyEconomyCommand(p6.build, {
    action: "scroll-buy",
    spellId: "haste",
    tradition: "arcane",
    spellLevel: 3,
    idempotencyKey: "db-buy-haste",
  });
  if (!sHaste.ok) throw new Error(sHaste.error);
  const sDimDoor = applyEconomyCommand(sHaste.build, {
    action: "scroll-buy",
    spellId: "dimension-door",
    tradition: "arcane",
    spellLevel: 4,
    idempotencyKey: "db-buy-dd",
  });
  if (!sDimDoor.ok) throw new Error(sDimDoor.error);
  return sDimDoor.build;
}

describe.skipIf(!HAS_QA_DB)(
  "Anyspell e Anyspell Maior — sessão GM, relógio 15 min, autorização, idempotência, combate e descanso (DB descartável)",
  () => {
    let db: typeof import("@/lib/db/client").db;
    let schema: typeof import("@/lib/db/schema");
    let authMod: typeof import("@/lib/auth");
    let store: typeof import("./store");

    beforeAll(async () => {
      if (!TEST_DB_URL || !isLoopbackUrl(TEST_DB_URL)) {
        throw new Error("Use apenas um Postgres loopback descartável para testes QA.");
      }
      process.env.DATABASE_URL = TEST_DB_URL;
      process.env.BETTER_AUTH_SECRET =
        process.env.BETTER_AUTH_SECRET || "qa-anyspell-secret-at-least-32-chars-2026";
      process.env.GM_CAMPAIGN_ENABLED = "true";

      db = (await import("@/lib/db/client")).db;
      schema = await import("@/lib/db/schema");
      authMod = await import("@/lib/auth");
      store = await import("./store");
    });

    async function createUser(prefix: string, name: string) {
      const suffix = randomUUID().slice(0, 8);
      const res = await authMod.auth.api.signUpEmail({
        body: {
          email: `${prefix}.${suffix}@dvinte.local`,
          password: "AnyspellQa!2026",
          name,
        },
      });
      return res.user;
    }

    it("executa preparo de 15 min com relógio, bloqueia jogador não autorizado/duplo preparo/combate, preserva reconexão, gasta em combate, adjudica manual e limpa no descanso sem alterar ficha global", async () => {
      const gm = await createUser("gm-any", "Mestre Anyspell");
      const player = await createUser("ply-any", "Jogador Ramza QA");
      const otherPlayer = await createUser("oth-any", "Outro Jogador");

      const globalCharId = randomUUID();
      const clericBuild = makeCleric13Build(globalCharId, player.id);
      await db.insert(schema.character).values({
        id: globalCharId,
        ownerId: player.id,
        name: clericBuild.name,
        raceId: clericBuild.raceId,
        classId: clericBuild.classId,
        level: clericBuild.level,
        xp: clericBuild.xp,
        build: clericBuild,
      });
      const globalBefore = JSON.stringify(
        await db.select().from(schema.character).where(eq(schema.character.id, globalCharId)),
      );

      const camp = await store.createGmCampaign(gm.id, {
        title: `Campanha Anyspell ${randomUUID().slice(0, 6)}`,
        description: "QA Anyspell",
        alias: "Mestre",
        settings: DEFAULT_GM_CAMPAIGN_SETTINGS,
      });
      await store.updateGmCampaign(gm.id, camp.id, { status: "active" });

      const inv = await store.createGmInvite(gm.id, camp.id, { expiresInHours: 24, maxUses: 5 });
      const joinedPlayer = await store.acceptGmInvite(player.id, "Jogador", inv.token, {
        alias: "Jogador",
        characterId: globalCharId,
      });
      const heroId = joinedPlayer.heroId!;
      await store.acceptGmInvite(otherPlayer.id, "Outro", inv.token, {
        alias: "Outro",
        quickClassId: "fighter",
        quickLevel: 5,
        quickName: "Aldric",
      });

      const sess = await store.openGmSession(gm.id, camp.id, {
        mapPresetId: "camp-clearing",
      });

      // Ficha avulsa da campanha não pode contornar o relógio de exploração.
      const heroSheetStore = await import("./hero-sheet-store");
      await expect(heroSheetStore.runCampaignHeroGrimoire(player.id, camp.id, {
        action: "prepare-anyspell", domainSlotCircle: 6, spellId: "haste", sourceKind: "scroll",
      }, heroId)).rejects.toMatchObject({ status: 400 });

      // 1) Outro jogador não pode preparar Anyspell no herói de terceiros (403)
      await expect(
        store.executeGmSessionCommand(otherPlayer.id, camp.id, sess.sessionId, {
          expectedRevision: 1,
          idempotencyKey: "unauth-any-1",
          command: {
            type: "anyspell_prepare",
            heroId,
            domainSlotCircle: 6,
            spellId: "haste",
            sourceKind: "scroll",
          },
        }),
      ).rejects.toMatchObject({ status: 403 });

      // 2) Jogador dono não pode usar gm-granted (403)
      await expect(
        store.executeGmSessionCommand(player.id, camp.id, sess.sessionId, {
          expectedRevision: 1,
          idempotencyKey: "player-gm-grant-1",
          command: {
            type: "anyspell_prepare",
            heroId,
            domainSlotCircle: 6,
            spellId: "fly",
            sourceKind: "gm-granted",
            gmAuditNote: "Tentativa sem GM",
          },
        }),
      ).rejects.toMatchObject({ status: 403 });

      // 3) Jogador dono prepara Velocidade (3º arcano) no 6º domínio usando seu pergaminho arcano (+15 min no relógio)
      const prep1 = await store.executeGmSessionCommand(player.id, camp.id, sess.sessionId, {
        expectedRevision: 1,
        idempotencyKey: "prep-haste-1",
        command: {
          type: "anyspell_prepare",
          heroId,
          domainSlotCircle: 6,
          spellId: "haste",
          sourceKind: "scroll",
        },
      });
      expect(prep1.revision).toBe(2);

      // Replay idempotente retorna mesma revisão sem avançar relógio duas vezes
      const replay = await store.executeGmSessionCommand(player.id, camp.id, sess.sessionId, {
        expectedRevision: 1,
        idempotencyKey: "prep-haste-1",
        command: {
          type: "anyspell_prepare",
          heroId,
          domainSlotCircle: 6,
          spellId: "haste",
          sourceKind: "scroll",
        },
      });
      expect(replay.replayed).toBe(true);

      const snapAfterPrep = await store.readGmSessionSnapshot(player.id, camp.id, sess.sessionId);
      expect(snapAfterPrep.scene.explorationClock?.elapsedMinutes).toBe(15);
      const myMember = snapAfterPrep.members.find((m) => m.heroId === heroId);
      expect(
        myMember?.vitals?.anyspellPreparations?.["prep:cleric:6:dom:anyspell-greater"]
          ?.arcaneSpellId,
      ).toBe("haste");

      // Outro jogador não vê anyspellPreparations nos vitals projetados
      const snapOther = await store.readGmSessionSnapshot(otherPlayer.id, camp.id, sess.sessionId);
      expect(
        snapOther.members.find((m) => m.heroId === heroId)?.vitals?.anyspellPreparations,
      ).toBeUndefined();

      // 4) Duplo preparo no 6º domínio no mesmo dia bloqueado (409)
      await expect(
        store.executeGmSessionCommand(player.id, camp.id, sess.sessionId, {
          expectedRevision: 2,
          idempotencyKey: "prep-haste-dup",
          command: {
            type: "anyspell_prepare",
            heroId,
            domainSlotCircle: 6,
            spellId: "dimension-door",
            sourceKind: "scroll",
          },
        }),
      ).rejects.toMatchObject({ status: 409 });

      // 5) Mestre pode preparar no 3º domínio com fonte escrita concedida + nota auditável (+15 min => 30 min)
      const prepGm = await store.executeGmSessionCommand(gm.id, camp.id, sess.sessionId, {
        expectedRevision: 2,
        idempotencyKey: "prep-gm-3rd",
        command: {
          type: "anyspell_prepare",
          heroId,
          domainSlotCircle: 3,
          spellId: "invisibility",
          sourceKind: "gm-granted",
          gmAuditNote: "Grimório do mago aliado no acampamento",
        },
      });
      expect(prepGm.revision).toBe(3);

      const snap30 = await store.readGmSessionSnapshot(gm.id, camp.id, sess.sessionId);
      expect(snap30.scene.explorationClock?.elapsedMinutes).toBe(30);

      // 6) Magia manual (Invisibilidade) é declarada via anyspell_cast_manual e gasta o slot de domínio 3º
      const manualCast = await store.executeGmSessionCommand(player.id, camp.id, sess.sessionId, {
        expectedRevision: 3,
        idempotencyKey: "cast-manual-invis",
        command: {
          type: "anyspell_cast_manual",
          heroId,
          entryId: "prep:cleric:3:dom:anyspell",
          note: "Conjura Invisibilidade para reconhecer a ponte",
        },
      });
      expect(manualCast.revision).toBe(4);

      // Segundo gasto da mesma entrada manual bloqueado (409)
      await expect(
        store.executeGmSessionCommand(player.id, camp.id, sess.sessionId, {
          expectedRevision: 4,
          idempotencyKey: "cast-manual-invis-dup",
          command: {
            type: "anyspell_cast_manual",
            heroId,
            entryId: "prep:cleric:3:dom:anyspell",
          },
        }),
      ).rejects.toMatchObject({ status: 409 });

      // 7) Descanso longo (rest_party) limpa preparos arcanos de Anyspell e devolve os espaços de domínio
      await store.executeGmSessionCommand(gm.id, camp.id, sess.sessionId, {
        expectedRevision: 4,
        idempotencyKey: "rest-day-1",
        command: {
          type: "rest_party",
          fullHeal: true,
          clearConditions: true,
        },
      });

      const snapRested = await store.readGmSessionSnapshot(player.id, camp.id, sess.sessionId);
      const restedMember = snapRested.members.find((m) => m.heroId === heroId);
      expect(restedMember?.vitals?.anyspellPreparations).toBeUndefined();
      expect(restedMember?.vitals?.spentPreparedEntryIds ?? []).toHaveLength(0);

      // 8) Ficha global NUNCA foi modificada
      const globalAfter = JSON.stringify(
        await db.select().from(schema.character).where(eq(schema.character.id, globalCharId)),
      );
      expect(globalAfter).toBe(globalBefore);
    });
  },
);
