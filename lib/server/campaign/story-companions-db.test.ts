import { createHash, randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { companionCombatantId } from "@/lib/rules/companions";
import { currentActor, getLegalActions } from "@/lib/rules/combat/engine";
import { generateCharacter } from "@/lib/game/generate-character";
import type { CampaignSaveV1 } from "@/lib/campaign/types";
import type { CharacterBuild } from "@/lib/rules/types";

const TEST_DB_URL = process.env.STORY_COMPANIONS_QA_DATABASE_URL?.trim();
const HAS_QA_DB = Boolean(TEST_DB_URL);

function isLoopbackUrl(raw: string): boolean {
  try {
    const host = new URL(raw).hostname.toLowerCase();
    return host === "localhost" || host === "127.0.0.1" || host === "::1";
  } catch {
    return false;
  }
}

function extractCookies(response: Response): string {
  const setCookies = response.headers.getSetCookie?.() ?? [];
  return setCookies.map((c) => c.split(";")[0]!).join("; ");
}

function sha256Json(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

function makeSyntheticSummit(id: string, ownerId: string): CharacterBuild {
  const base = generateCharacter({ level: 13, classId: "druid", seed: 113 });
  return {
    ...base,
    id,
    name: "Summit Porter (QA DB)",
    ownerId,
    alignment: "NB",
    level: 13,
    classes: [
      { classId: "druid", level: 8 },
      { classId: "warshaper", level: 5 },
    ],
    feats: ["natural-spell", "toughness", "improved-initiative", "dodge", "combat-casting", "iron-will"],
  };
}

function makeSyntheticDruidB(id: string, ownerId: string): CharacterBuild {
  const base = generateCharacter({ level: 6, classId: "druid", seed: 106 });
  return {
    ...base,
    id,
    name: "Selene Druida (QA DB)",
    ownerId,
    alignment: "N",
    level: 6,
    classes: [{ classId: "druid", level: 6 }],
  };
}

describe.skipIf(!HAS_QA_DB)(
  "Modo História · Companheiros em Postgres descartável (Solo API, Co-op ACL, Isolamento gm_hero e Saves Legados)",
  () => {
    const ORIGIN = "http://localhost:3000";
    const PASS = "StoryCompQa!2026";
    const USER_A_EMAIL = `summit.qa.${randomUUID().slice(0, 8)}@dvinte.local`;
    const USER_B_EMAIL = `friend.qa.${randomUUID().slice(0, 8)}@dvinte.local`;
    const OUTSIDER_EMAIL = `outsider.qa.${randomUUID().slice(0, 8)}@dvinte.local`;

    let db: typeof import("@/lib/db/client").db;
    let schema: typeof import("@/lib/db/schema");
    let authRoutes: typeof import("@/app/api/auth/[...all]/route");
    let storyCompanionsRoute: typeof import("@/app/api/campaign/companions/route");
    let coopRootRoute: typeof import("@/app/api/coop/route");
    let coopIdRoute: typeof import("@/app/api/coop/[id]/route");
    let companionStore: typeof import("@/lib/server/companions/store");
    let gmStore: typeof import("@/lib/server/gm-campaign/store");
    let campaignStore: typeof import("@/lib/server/campaign/store");
    let campaignRules: typeof import("@/lib/server/campaign/rules");

    let userAId = "";
    let userACookie = "";
    let userBId = "";
    let userBCookie = "";
    let outsiderCookie = "";

    let summitCharId = "";
    let druidBCharId = "";
    let deadCompCharId = "";
    let gmCampaignId = "";
    let gmSummitHeroId = "";
    let charDinoId = "";
    let gmRexId = "";
    let charWolfBId = "";
    let deadCompId = "";

    function nextReq(
      urlPath: string,
      opts: { method?: string; cookie?: string; json?: unknown } = {},
    ): NextRequest {
      const headers = new Headers({ host: "localhost:3000", origin: ORIGIN });
      if (opts.cookie) headers.set("cookie", opts.cookie);
      let body: string | undefined;
      if (opts.json !== undefined) {
        headers.set("content-type", "application/json");
        body = JSON.stringify(opts.json);
      }
      return new NextRequest(`${ORIGIN}${urlPath}`, {
        method: opts.method ?? "GET",
        headers,
        ...(body !== undefined ? { body } : {}),
      });
    }

    async function signUp(email: string, name: string) {
      const res = await authRoutes.POST(
        nextReq("/api/auth/sign-up/email", {
          method: "POST",
          json: { email, password: PASS, name },
        }),
      );
      expect(res.status).toBe(200);
      const data = (await res.json()) as { user: { id: string } };
      return { userId: data.user.id, cookie: extractCookies(res) };
    }

    beforeAll(async () => {
      if (!TEST_DB_URL || !isLoopbackUrl(TEST_DB_URL)) {
        throw new Error("STORY_COMPANIONS_QA_DATABASE_URL precisa apontar para Postgres local descartável.");
      }
      process.env.DATABASE_URL = TEST_DB_URL;
      process.env.BETTER_AUTH_SECRET =
        process.env.BETTER_AUTH_SECRET || "qa-story-companions-secret-32-chars-2026";
      process.env.BETTER_AUTH_URL = ORIGIN;
      process.env.ANIMAL_COMPANIONS_ENABLED = "true";
      delete process.env.ANIMAL_COMPANIONS_ALLOWLIST;

      ({ db } = await import("@/lib/db/client"));
      schema = await import("@/lib/db/schema");
      authRoutes = await import("@/app/api/auth/[...all]/route");
      storyCompanionsRoute = await import("@/app/api/campaign/companions/route");
      coopRootRoute = await import("@/app/api/coop/route");
      coopIdRoute = await import("@/app/api/coop/[id]/route");
      companionStore = await import("@/lib/server/companions/store");
      gmStore = await import("@/lib/server/gm-campaign/store");
      campaignStore = await import("@/lib/server/campaign/store");
      campaignRules = await import("@/lib/server/campaign/rules");

      const a = await signUp(USER_A_EMAIL, "Jogador A QA");
      userAId = a.userId;
      userACookie = a.cookie;

      const b = await signUp(USER_B_EMAIL, "Jogador B QA");
      userBId = b.userId;
      userBCookie = b.cookie;

      const out = await signUp(OUTSIDER_EMAIL, "Outsider QA");
      outsiderCookie = out.cookie;

      // 1. Cria fichas globais `character`
      summitCharId = `char_summit_${randomUUID().slice(0, 8)}`;
      const summitBuild = makeSyntheticSummit(summitCharId, userAId);
      await db.insert(schema.character).values({
        id: summitCharId,
        ownerId: userAId,
        name: summitBuild.name,
        raceId: summitBuild.raceId,
        classId: summitBuild.classId,
        level: summitBuild.level,
        xp: 0,
        build: summitBuild,
      });

      druidBCharId = `char_druidb_${randomUUID().slice(0, 8)}`;
      const druidBBuild = makeSyntheticDruidB(druidBCharId, userBId);
      await db.insert(schema.character).values({
        id: druidBCharId,
        ownerId: userBId,
        name: druidBBuild.name,
        raceId: druidBBuild.raceId,
        classId: druidBBuild.classId,
        level: druidBBuild.level,
        xp: 0,
        build: druidBBuild,
      });

      deadCompCharId = `char_deadcomp_${randomUUID().slice(0, 8)}`;
      const deadOwnerBuild = makeSyntheticDruidB(deadCompCharId, userBId);
      await db.insert(schema.character).values({
        id: deadCompCharId,
        ownerId: userBId,
        name: "Druida com Companheiro Morto",
        raceId: deadOwnerBuild.raceId,
        classId: deadOwnerBuild.classId,
        level: deadOwnerBuild.level,
        xp: 0,
        build: deadOwnerBuild,
      });

      // 2. Cria companheiros globais em `character`: Dino (Fleshraker de A), Lobo B (de B), e Finado (morto de B)
      const createdDino = await companionStore.createCompanionForOwner({
        actor: { userId: userAId, email: USER_A_EMAIL, role: "player" },
        ownerContext: "character",
        ownerEntityId: summitCharId,
        ownerUserId: userAId,
        ownerBuild: summitBuild,
        name: "Dino",
        speciesId: "fleshraker",
        knownTricks: ["attack", "attack-all", "defend", "flank", "heel", "stay"],
        bonusTricks: ["come", "down"],
        feats: ["improved-initiative"],
      });
      charDinoId = createdDino.record.id;

      const createdWolfB = await companionStore.createCompanionForOwner({
        actor: { userId: userBId, email: USER_B_EMAIL, role: "player" },
        ownerContext: "character",
        ownerEntityId: druidBCharId,
        ownerUserId: userBId,
        ownerBuild: druidBBuild,
        name: "Lobo B",
        speciesId: "wolf",
        knownTricks: ["attack", "defend", "heel"],
      });
      charWolfBId = createdWolfB.record.id;

      const createdDead = await companionStore.createCompanionForOwner({
        actor: { userId: userBId, email: USER_B_EMAIL, role: "player" },
        ownerContext: "character",
        ownerEntityId: deadCompCharId,
        ownerUserId: userBId,
        ownerBuild: deadOwnerBuild,
        name: "Finado",
        speciesId: "wolf",
      });
      deadCompId = createdDead.record.id;
      await db
        .update(schema.heroCompanion)
        .set({
          status: "dead",
          vitals: {
            ...createdDead.record.vitals,
            currentHp: -12,
            conditions: ["dead"],
            deathRecordedAt: new Date().toISOString(),
          },
        })
        .where(eq(schema.heroCompanion.id, deadCompId));

      // 3. Cria também uma campanha GM com `gm_hero` + companheiro `Rex` para User A — NUNCA deve vazar no Modo História!
      const createdCamp = await gmStore.createGmCampaign(userAId, {
        title: "Campanha GM Isolada QA",
        description: "Campanha isolada para teste de separacao gm_hero",
        alias: "Mestre QA",
      });
      gmCampaignId = createdCamp.id;
      gmSummitHeroId = `gmh_summit_${randomUUID().slice(0, 8)}`;
      const gmBuild = makeSyntheticSummit(gmSummitHeroId, userAId);
      await db.insert(schema.gmHero).values({
        id: gmSummitHeroId,
        campaignId: gmCampaignId,
        ownerId: userAId,
        name: gmBuild.name,
        classId: gmBuild.classId,
        level: gmBuild.level,
        status: "active",
        build: gmBuild,
        vitals: { currentHp: 80, maxHpSnapshot: 80, conditions: [], updatedAt: new Date().toISOString() },
      });
      const createdRex = await companionStore.createCompanionForOwner({
        actor: { userId: userAId, email: USER_A_EMAIL, role: "gm" },
        ownerContext: "gm_hero",
        ownerEntityId: gmSummitHeroId,
        ownerUserId: userAId,
        campaignId: gmCampaignId,
        ownerBuild: gmBuild,
        name: "Rex GM Privado",
        speciesId: "fleshraker",
        notes: "SEGREDO_GM_NAO_VAZAR",
      });
      gmRexId = createdRex.record.id;
    });

    afterAll(() => {
      delete process.env.ANIMAL_COMPANIONS_ALLOWLIST;
    });

    test("1. GET /api/campaign/companions retorna somente companions ativos da ficha global character do próprio usuário (nunca gm_hero, mortos ou de terceiros)", async () => {
      process.env.ANIMAL_COMPANIONS_ENABLED = "true";
      delete process.env.ANIMAL_COMPANIONS_ALLOWLIST;

      // Sem autenticação -> vazio
      const guestRes = await storyCompanionsRoute.GET(nextReq("/api/campaign/companions"));
      expect(guestRes.status).toBe(200);
      expect(await guestRes.json()).toEqual({
        enabled: false,
        authenticated: false,
        companions: [],
      });

      // User A -> recebe somente Dino (`character`), NUNCA Rex (`gm_hero`), NUNCA Lobo B
      const resA = await storyCompanionsRoute.GET(
        nextReq("/api/campaign/companions", { cookie: userACookie }),
      );
      expect(resA.status).toBe(200);
      const bodyA = (await resA.json()) as {
        enabled: boolean;
        companions: Array<{ sourceCharacterId: string; companion: { id: string; name: string; ownerContext: string; campaignId?: string; notes?: string } }>;
      };
      expect(bodyA.enabled).toBe(true);
      expect(bodyA.companions).toHaveLength(1);
      expect(bodyA.companions[0]!.sourceCharacterId).toBe(summitCharId);
      expect(bodyA.companions[0]!.companion.id).toBe(charDinoId);
      expect(bodyA.companions[0]!.companion.ownerContext).toBe("character");
      expect(bodyA.companions[0]!.companion.campaignId).toBeUndefined();
      expect(bodyA.companions[0]!.companion.notes).toBeUndefined();
      expect(JSON.stringify(bodyA)).not.toContain(gmRexId);
      expect(JSON.stringify(bodyA)).not.toContain("SEGREDO_GM_NAO_VAZAR");
      expect(JSON.stringify(bodyA)).not.toContain(charWolfBId);

      // User B -> recebe somente Lobo B (ativo), NUNCA Finado (morto), NUNCA Dino (de A)
      const resB = await storyCompanionsRoute.GET(
        nextReq("/api/campaign/companions", { cookie: userBCookie }),
      );
      const bodyB = (await resB.json()) as {
        companions: Array<{ sourceCharacterId: string; companion: { id: string } }>;
      };
      expect(bodyB.companions).toHaveLength(1);
      expect(bodyB.companions[0]!.sourceCharacterId).toBe(druidBCharId);
      expect(bodyB.companions[0]!.companion.id).toBe(charWolfBId);
      expect(JSON.stringify(bodyB)).not.toContain(deadCompId);
      expect(JSON.stringify(bodyB)).not.toContain(charDinoId);

      // Fail-closed para allowlist / flag desligada
      process.env.ANIMAL_COMPANIONS_ALLOWLIST = userAId;
      const blockedOut = await storyCompanionsRoute.GET(
        nextReq("/api/campaign/companions", { cookie: outsiderCookie }),
      );
      expect((await blockedOut.json()).companions).toEqual([]);
      delete process.env.ANIMAL_COMPANIONS_ALLOWLIST;
    });

    test("2. Co-op Postgres ponta a ponta: criação com Druida, bloqueio de payload forjado, cada jogador só traz o próprio companion, ACL em turno/ataque real e ZERO write-back global", async () => {
      process.env.ANIMAL_COMPANIONS_ENABLED = "true";
      delete process.env.ANIMAL_COMPANIONS_ALLOWLIST;

      const [summitCharBefore] = await db.select().from(schema.character).where(eq(schema.character.id, summitCharId));
      const [dinoGlobalBefore] = await db.select().from(schema.heroCompanion).where(eq(schema.heroCompanion.id, charDinoId));
      const [gmRexBefore] = await db.select().from(schema.heroCompanion).where(eq(schema.heroCompanion.id, gmRexId));
      const summitCharHash = sha256Json(summitCharBefore);
      const dinoGlobalHash = sha256Json(dinoGlobalBefore);
      const gmRexHash = sha256Json(gmRexBefore);

      // Rejeita tentativa de enviar companion forjado no POST /api/coop
      const forgedCreate = await coopRootRoute.POST(
        nextReq("/api/coop", {
          method: "POST",
          cookie: userACookie,
          json: {
            key: randomUUID(),
            title: "Valdoria Forjada",
            alias: "Summit",
            characterId: summitCharId,
            companions: [{ id: "forged" }],
            settings: { version: 1, difficulty: "adventurer", startingLevel: 13 },
          },
        }),
      );
      expect(forgedCreate.status).toBe(400);

      // User A cria campanha Co-op escolhendo Summit (`character` global, Druida)
      const createRes = await coopRootRoute.POST(
        nextReq("/api/coop", {
          method: "POST",
          cookie: userACookie,
          json: {
            key: randomUUID(),
            title: "Valdoria Dino Coop",
            alias: "Summit",
            characterId: summitCharId,
            settings: { version: 1, difficulty: "adventurer", startingLevel: 13 },
          },
        }),
      );
      expect(createRes.status).toBe(200);
      const { id: coopId } = (await createRes.json()) as { id: string };

      const ctx = { params: Promise.resolve({ id: coopId }) };

      // User B solicita entrada; User A aprova
      const reqEntryRes = await coopIdRoute.POST(
        nextReq(`/api/coop/${coopId}`, {
          method: "POST",
          cookie: userBCookie,
          json: { type: "request", alias: "Selene" },
        }),
        ctx,
      );
      expect(reqEntryRes.status).toBe(200);
      const { requestId } = (await reqEntryRes.json()) as { requestId: string };

      const state1 = await campaignStore.readCampaign(userAId, coopId);
      expect(state1.progress.companions).toHaveLength(1);
      expect(state1.progress.companions![0]!.name).toBe("Dino");
      expect(state1.progress.companions![0]!.speciesId).toBe("fleshraker");
      expect(JSON.stringify(state1)).not.toContain(gmRexId);

      const invRes = await campaignStore.executeCampaign(userAId, {
        campaignId: coopId,
        sessionId: null,
        expectedRevision: state1.revision,
        key: randomUUID(),
        command: { type: "invite", userId: userBId, requestId },
      });
      const bEntries = await campaignStore.myCampaigns(userBId);
      const inviteId = bEntries.find((e) => e.id === coopId)!.inviteId!;

      // User B tenta aceitar usando o characterId de User A -> NEGADO!
      await expect(
        campaignStore.executeCampaign(userBId, {
          campaignId: coopId,
          sessionId: null,
          expectedRevision: invRes.revision,
          key: randomUUID(),
          command: { type: "accept", inviteId, characterId: summitCharId },
        }),
      ).rejects.toThrow("denied");

      // User B aceita usando SUA própria ficha `druidBCharId` -> traz SOMENTE Lobo B!
      const accRes = await campaignStore.executeCampaign(userBId, {
        campaignId: coopId,
        sessionId: null,
        expectedRevision: invRes.revision,
        key: randomUUID(),
        command: { type: "accept", inviteId, characterId: druidBCharId },
      });

      // Abre sessão, B entra, forma grupo [A, B], avança prólogo e inicia Capítulo 1
      const openRes = await campaignStore.executeCampaign(userAId, {
        campaignId: coopId,
        sessionId: null,
        expectedRevision: accRes.revision,
        key: randomUUID(),
        command: { type: "open" },
      });
      const sid = openRes.sessionId!;
      let rev = openRes.revision;

      rev = (
        await campaignStore.executeCampaign(userBId, {
          campaignId: coopId,
          sessionId: sid,
          expectedRevision: rev,
          key: randomUUID(),
          command: { type: "join" },
        })
      ).revision;
      rev = (
        await campaignStore.executeCampaign(userAId, {
          campaignId: coopId,
          sessionId: sid,
          expectedRevision: rev,
          key: randomUUID(),
          command: { type: "roster", userIds: [userAId, userBId] },
        })
      ).revision;
      // overview -> prologue -> chapter_intro -> start combat
      rev = (
        await campaignStore.executeCampaign(userAId, {
          campaignId: coopId,
          sessionId: sid,
          expectedRevision: rev,
          key: randomUUID(),
          command: { type: "advance" },
        })
      ).revision;
      rev = (
        await campaignStore.executeCampaign(userAId, {
          campaignId: coopId,
          sessionId: sid,
          expectedRevision: rev,
          key: randomUUID(),
          command: { type: "advance" },
        })
      ).revision;
      await campaignStore.executeCampaign(userAId, {
        campaignId: coopId,
        sessionId: sid,
        expectedRevision: rev,
        key: randomUUID(),
        command: { type: "start" },
      });

      // Lê estado salvo e confirma ambos os companheiros com donos corretos
      let live = await campaignStore.readCampaign(userAId, coopId);
      const combat = live.progress.activeCombat!;
      const [authority] = await db.select({snapshot:schema.campaign.snapshot}).from(schema.campaign).where(eq(schema.campaign.id,coopId));
      expect((authority!.snapshot as {progress:{activeCombat:typeof combat}}).progress.activeCombat.fleshrakerStoryTrip).toBe(true);
      expect((authority!.snapshot as {progress:{activeCombat:typeof combat}}).progress.activeCombat.fleshrakerPounceGrapplePractice).toBe(true);
      expect(combat.fleshrakerPounceGrapplePractice).toBeUndefined();
      expect(combat.fleshrakerStoryTrip).toBeUndefined(); // host-only, even owner projection
      const dinoUnit = combat.combatants.find((c) => c.companionMeta && c.name === "Dino")!;
      const wolfUnit = combat.combatants.find((c) => c.companionMeta && c.name === "Lobo B")!;
      expect(dinoUnit).toBeDefined();
      expect(wolfUnit).toBeDefined();
      expect(dinoUnit.ownerId).toBe(userAId);
      expect(wolfUnit.ownerId).toBe(userBId);
      expect(combat.combatants.filter((c) => c.team === "party" && !c.companionMeta)).toHaveLength(2);

      // Joga turnos reais pelo store Postgres verificando Owner ACL no turno de Dino
      let dinoActed = false;
      let aclDeniedVerified = false;
      for (let i = 0; i < 60 && live.progress.activeCombat?.status === "active"; i += 1) {
        const curCombat = live.progress.activeCombat!;
        const pendingRolls = curCombat.interactiveRolls?.pending ?? [];
        if (pendingRolls.length > 0) {
          const req = pendingRolls[0]!;
          await campaignStore.executeCampaign(req.authorizedOwnerUserId ?? userAId, {
            campaignId: coopId,
            sessionId: sid,
            expectedRevision: live.revision,
            key: randomUUID(),
            command: {
              type: "act",
              action: { type: "resolve-roll", actorId: req.actorId, rollRequestId: req.id },
            },
          });
          live = await campaignStore.readCampaign(userAId, coopId);
          continue;
        }
        const unit = curCombat.pendingAoo
          ? curCombat.combatants.find((c) => c.id === curCombat.pendingAoo!.reactorId)!
          : currentActor(curCombat);
        const otherUser = unit.ownerId === userAId ? userBId : userAId;

        if (unit.id === dinoUnit.id && !aclDeniedVerified) {
          // User B tenta agir no turno de Dino (dono = User A) -> NEGADO!
          await expect(
            campaignStore.executeCampaign(otherUser, {
              campaignId: coopId,
              sessionId: sid,
              expectedRevision: live.revision,
              key: randomUUID(),
              command: {
                type: "act",
                action: curCombat.pendingAoo
                  ? { type: "decline-aoo", actorId: unit.id }
                  : { type: "end-turn", actorId: unit.id },
              },
            }),
          ).rejects.toThrow("denied");
          aclDeniedVerified = true;
        }

        let action = curCombat.pendingAoo
          ? ({ type: "decline-aoo", actorId: unit.id } as const)
          : ({ type: "end-turn", actorId: unit.id } as const);

        if (!curCombat.pendingAoo && unit.id === dinoUnit.id) {
          const legal = getLegalActions(curCombat, unit.id);
          const atk =
            legal.find((a) => a.type === "attack") ??
            legal.find((a) => a.type === "charge");
          if (atk) {
            action = atk as typeof action;
            dinoActed = true;
          } else {
            const enemy = curCombat.combatants.find((c) => c.team === "monsters" && c.hp > 0);
            const moves = legal.filter((a) => a.type === "move" && a.destination);
            if (enemy && moves.length > 0) {
              moves.sort((x, y) => {
                const dx = Math.hypot(x.destination!.x - enemy.position.x, x.destination!.y - enemy.position.y);
                const dy = Math.hypot(y.destination!.x - enemy.position.x, y.destination!.y - enemy.position.y);
                return dx - dy;
              });
              action = moves[0]! as typeof action;
            }
          }
        }

        await campaignStore.executeCampaign(unit.ownerId!, {
          campaignId: coopId,
          sessionId: sid,
          expectedRevision: live.revision,
          key: randomUUID(),
          command: { type: "act", action },
        });
        live = await campaignStore.readCampaign(userAId, coopId);
        if (dinoActed) break;
      }

      expect(aclDeniedVerified).toBe(true);
      expect(dinoActed).toBe(true);
      expect(
        live.progress.activeCombat!.log.some(
          (e) =>
            (e.type === "attack" || e.type === "hit" || e.type === "miss" || e.type === "damage") &&
            e.actorId === dinoUnit.id,
        ),
      ).toBe(true);

      // Recarrega de ambos os jogadores -> estado idêntico, sem duplicatas
      const rereadB = await campaignStore.readCampaign(userBId, coopId);
      expect(rereadB.progress.activeCombat!.combatants.filter((c) => c.companionMeta)).toHaveLength(2);
      expect(companionCombatantId(live.progress.companions![0]!.id)).toBe(dinoUnit.id);

      // SHA-256 ZERO WRITE-BACK PROOF nas tabelas globais!
      const [summitCharAfter] = await db.select().from(schema.character).where(eq(schema.character.id, summitCharId));
      const [dinoGlobalAfter] = await db.select().from(schema.heroCompanion).where(eq(schema.heroCompanion.id, charDinoId));
      const [gmRexAfter] = await db.select().from(schema.heroCompanion).where(eq(schema.heroCompanion.id, gmRexId));
      expect(sha256Json(summitCharAfter)).toBe(summitCharHash);
      expect(sha256Json(dinoGlobalAfter)).toBe(dinoGlobalHash);
      expect(sha256Json(gmRexAfter)).toBe(gmRexHash);
    });

    test("3. Save Co-op legado em Postgres já em combate ativo sem companion: NÃO injeta no meio da luta e restaura no retry (próxima transição segura)", async () => {
      process.env.ANIMAL_COMPANIONS_ENABLED = "true";
      delete process.env.ANIMAL_COMPANIONS_ALLOWLIST;

      const legacyCampId = randomUUID();
      const legacySessionId = randomUUID();
      const now = new Date();
      const nowIso = now.toISOString();
      const heroA = campaignRules.cloneHeroForCoop(
        makeSyntheticSummit(summitCharId, userAId),
        userAId,
        randomUUID(),
      );
      const settings = { version: 1 as const, difficulty: "adventurer" as const, startingLevel: 13 };
      let legacySave: CampaignSaveV1 = campaignRules.initialSave(heroA, settings, nowIso, {
        allowAnyLevel: true,
      });
      legacySave = { ...legacySave, phase: "chapter_intro" };
      // Inicia combate SEM companions (exatamente como saves criados antes deste fix!)
      legacySave = campaignRules.transition(legacySave, userAId, true, { type: "start" }, nowIso);
      expect(legacySave.companions).toBeUndefined();
      expect(legacySave.companionSources).toBeUndefined();
      expect(legacySave.activeCombat!.combatants.filter((c) => c.companionMeta)).toHaveLength(0);

      await db.insert(schema.campaign).values({
        id: legacyCampId,
        title: "Legacy Coop Em Luta",
        ownerId: userAId,
        creationKey: randomUUID(),
        revision: 3,
        snapshot: campaignRules.snapshot(legacySave),
        createdAt: now,
        updatedAt: now,
      });
      await db.insert(schema.campaignMember).values({
        campaignId: legacyCampId,
        userId: userAId,
        alias: "Summit",
        acceptedAt: now,
        classId: heroA.classId,
        hero: heroA,
      });
      await db.insert(schema.campaignSession).values({
        id: legacySessionId,
        campaignId: legacyCampId,
        openedBy: userAId,
        openedAt: now,
        turnSince: now,
        participants: [userAId],
      });
      // Registra o evento legado de criação com characterId (exatamente como o store sempre gravou)
      await db.insert(schema.campaignEvent).values({
        campaignId: legacyCampId,
        revision: 1,
        actorId: userAId,
        requestKey: randomUUID(),
        command: { type: "create", characterId: summitCharId, settings },
      });

      // 1. Ação no meio do combate ativo: NÃO injeta Dino no meio da luta!
      const readMid = await campaignStore.readCampaign(userAId, legacyCampId);
      expect(readMid.progress.activeCombat!.combatants.filter((c) => c.companionMeta)).toHaveLength(0);
      const curUnit = currentActor(readMid.progress.activeCombat!);
      const actRes = await campaignStore.executeCampaign(userAId, {
        campaignId: legacyCampId,
        sessionId: legacySessionId,
        expectedRevision: readMid.revision,
        key: randomUUID(),
        command: { type: "act", action: { type: "end-turn", actorId: curUnit.id } },
      });
      const afterMidAct = await campaignStore.readCampaign(userAId, legacyCampId);
      expect(afterMidAct.progress.activeCombat!.combatants.filter((c) => c.companionMeta)).toHaveLength(0);

      // 2. Simula derrota (party_lost) no estado persistido em DB (preservando seed/rngState autoritativos) e executa retry -> próxima transição segura hidrata Dino da ficha `character`!
      const [persistedCampRow] = await db
        .select({ snapshot: schema.campaign.snapshot })
        .from(schema.campaign)
        .where(eq(schema.campaign.id, legacyCampId));
      const persistedCombat = (persistedCampRow!.snapshot as { progress: { activeCombat: typeof legacySave.activeCombat } }).progress.activeCombat!;
      const lostSave = {
        ...legacySave,
        activeCombat: { ...persistedCombat, status: "party_lost" as const },
      };
      await db
        .update(schema.campaign)
        .set({ snapshot: campaignRules.snapshot(lostSave) })
        .where(eq(schema.campaign.id, legacyCampId));

      await campaignStore.executeCampaign(userAId, {
        campaignId: legacyCampId,
        sessionId: legacySessionId,
        expectedRevision: actRes.revision,
        key: randomUUID(),
        command: { type: "retry" },
      });

      const afterRetry = await campaignStore.readCampaign(userAId, legacyCampId);
      const dinoInRetry = afterRetry.progress.activeCombat!.combatants.find(
        (c) => c.companionMeta && c.name === "Dino",
      );
      expect(dinoInRetry).toBeDefined();
      expect(dinoInRetry!.miniId).toBe("fleshraker-dino");
      expect(dinoInRetry!.ownerId).toBe(userAId);
      expect(JSON.stringify(afterRetry)).not.toContain(gmRexId);
      // Ainda não inseriu nada em campaignReward para Dino
      const rewardRows = await db
        .select()
        .from(schema.campaignReward)
        .where(eq(schema.campaignReward.campaignId, legacyCampId));
      expect(rewardRows).toHaveLength(0);
    });
  },
);
