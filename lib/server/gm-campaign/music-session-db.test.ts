import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { resolveCombatMusicTrack } from "@/lib/audio/music-context-map";
import { computeEffectiveMusicGain } from "@/lib/audio/music-engine";
import { mcpProposalPayloadSchema } from "@/lib/game/gm-copilot/proposals";
import type {
  GmEncounterDraft,
  GmSessionSnapshot,
  PlayerSessionSnapshot,
} from "@/lib/game/gm-campaign/types";

const TEST_DB_URL = process.env.MUSIC_QA_DATABASE_URL?.trim();
const HAS_QA_DB = Boolean(TEST_DB_URL);

function isLoopbackUrl(raw: string): boolean {
  try {
    const h = new URL(raw).hostname.toLowerCase();
    return h === "localhost" || h === "127.0.0.1" || h === "::1";
  } catch {
    return false;
  }
}

function extractCookies(response: Response): string {
  const setCookies = response.headers.getSetCookie?.() ?? [];
  return setCookies.map((c) => c.split(";")[0]!).join("; ");
}

describe.skipIf(!HAS_QA_DB)(
  "Trilha musical dinâmica — Fatia B integração PG descartável (GM + 2 jogadores + recém-chegado + adversarial 403 + isolamento)",
  () => {
    const ORIGIN = "http://localhost:3000";
    const suffix = randomUUID().slice(0, 8);
    const PASS = "MusicQa!2026";

    let db: typeof import("@/lib/db/client").db;
    let schema: typeof import("@/lib/db/schema");
    let authRoutes: typeof import("@/app/api/auth/[...all]/route");
    let commandsRoute: typeof import("@/app/api/mesa/[campaignId]/sessoes/[sessionId]/commands/route");
    let snapshotRoute: typeof import("@/app/api/mesa/[campaignId]/sessoes/[sessionId]/snapshot/route");
    let dryRunRoute: typeof import("@/app/api/mesa/[campaignId]/encontros/dry-run/route");
    let gmStore: typeof import("@/lib/server/gm-campaign/store");

    let gmUserId = "";
    let gmCookie = "";
    let playerAUserId = "";
    let playerACookie = "";
    let playerBUserId = "";
    let playerBCookie = "";
    let playerCUserId = "";
    let playerCCookie = "";
    let outsiderCookie = "";

    let campaignAId = "";
    let sessionAId = "";
    let campaignBId = "";
    let sessionBId = "";
    let inviteAToken = "";

    async function signUp(name: string, email: string) {
      const res = await authRoutes.POST(
        new Request(`${ORIGIN}/api/auth/sign-up/email`, {
          method: "POST",
          headers: { "content-type": "application/json", origin: ORIGIN },
          body: JSON.stringify({ name, email, password: PASS }),
        }),
      );
      expect(res.status).toBe(200);
      const body = (await res.json()) as { user: { id: string } };
      return { userId: body.user.id, cookie: extractCookies(res) };
    }

    async function fetchSnapshot(
      campaignId: string,
      sessionId: string,
      cookie: string,
    ): Promise<GmSessionSnapshot | PlayerSessionSnapshot> {
      const res = await snapshotRoute.GET(
        new Request(
          `${ORIGIN}/api/mesa/${campaignId}/sessoes/${sessionId}/snapshot`,
          {
            method: "GET",
            headers: { cookie, origin: ORIGIN },
          },
        ),
        { params: Promise.resolve({ campaignId, sessionId }) },
      );
      expect(res.status).toBe(200);
      return (await res.json()) as GmSessionSnapshot | PlayerSessionSnapshot;
    }

    async function postCommand(
      campaignId: string,
      sessionId: string,
      cookie: string,
      envelope: Record<string, unknown>,
    ): Promise<Response> {
      return commandsRoute.POST(
        new Request(
          `${ORIGIN}/api/mesa/${campaignId}/sessoes/${sessionId}/commands`,
          {
            method: "POST",
            headers: {
              "content-type": "application/json",
              host: "localhost:3000",
              cookie,
              origin: ORIGIN,
            },
            body: JSON.stringify(envelope),
          },
        ),
        { params: Promise.resolve({ campaignId, sessionId }) },
      );
    }

    beforeAll(async () => {
      if (!TEST_DB_URL || !isLoopbackUrl(TEST_DB_URL)) {
        throw new Error(
          "MUSIC_QA_DATABASE_URL precisa apontar para Postgres loopback local.",
        );
      }
      process.env.DATABASE_URL = TEST_DB_URL;
      process.env.BETTER_AUTH_URL = ORIGIN;
      process.env.BETTER_AUTH_SECRET =
        process.env.BETTER_AUTH_SECRET ||
        "qa-music-session-secret-at-least-32-chars-2026";
      process.env.GM_CAMPAIGN_ENABLED = "true";

      db = (await import("@/lib/db/client")).db;
      schema = await import("@/lib/db/schema");
      authRoutes = await import("@/app/api/auth/[...all]/route");
      commandsRoute = await import(
        "@/app/api/mesa/[campaignId]/sessoes/[sessionId]/commands/route"
      );
      snapshotRoute = await import(
        "@/app/api/mesa/[campaignId]/sessoes/[sessionId]/snapshot/route"
      );
      dryRunRoute = await import(
        "@/app/api/mesa/[campaignId]/encontros/dry-run/route"
      );
      gmStore = await import("@/lib/server/gm-campaign/store");

      const gm = await signUp("Mestre QA", `gm.music.${suffix}@dvinte.local`);
      gmUserId = gm.userId;
      gmCookie = gm.cookie;

      const pA = await signUp("Jogador A", `pa.music.${suffix}@dvinte.local`);
      playerAUserId = pA.userId;
      playerACookie = pA.cookie;

      const pB = await signUp("Jogador B", `pb.music.${suffix}@dvinte.local`);
      playerBUserId = pB.userId;
      playerBCookie = pB.cookie;

      const pC = await signUp("Jogador C", `pc.music.${suffix}@dvinte.local`);
      playerCUserId = pC.userId;
      playerCCookie = pC.cookie;

      const outsider = await signUp(
        "Intruso D",
        `outsider.music.${suffix}@dvinte.local`,
      );
      outsiderCookie = outsider.cookie;

      // Campanha A + 2 jogadores (A e B) + convite sobrando para C entrar depois
      const campA = await gmStore.createGmCampaign(gmUserId, {
        title: "Campanha A — Trilha Dinâmica",
        description: "Sessão A para QA descartável",
        alias: "Mestre",
      });
      campaignAId = campA.id;

      const invA = await gmStore.createGmInvite(gmUserId, campaignAId, {
        expiresInHours: 24,
        maxUses: 5,
      });
      inviteAToken = invA.token;

      await gmStore.acceptGmInvite(playerAUserId, "Jogador A", inviteAToken, {
        alias: "Alice",
        quickClassId: "fighter",
        quickLevel: 3,
        quickName: "Aldric",
      });
      await gmStore.acceptGmInvite(playerBUserId, "Jogador B", inviteAToken, {
        alias: "Bruno",
        quickClassId: "cleric",
        quickLevel: 3,
        quickName: "Bram",
      });

      const sessA = await gmStore.openGmSession(gmUserId, campaignAId, {
        title: "Sessão A — Estrada do Moinho",
        mapPresetId: "valdoria-ch02-ambush",
      });
      sessionAId = sessA.sessionId;

      // Publica e inicia encontro na Sessão A para estar em combate ativo
      const draft: GmEncounterDraft = {
        schemaVersion: 1,
        title: "Emboscada na Estrada",
        objective: "Defender a caravana",
        publicDescription: "Goblins surgem entre os muros baixos.",
        privateNotes: "Chefe secreto escondido atrás da árvore (não revelar)",
        mapPresetId: "valdoria-ch02-ambush",
        mapRef: { kind: "preset", presetId: "valdoria-ch02-ambush" },
        aiDifficulty: "adventurer",
        units: [
          {
            unitId: "gob-1",
            label: "Goblin 1",
            source: { kind: "srd", templateId: "goblin-1st-level-warrior" },
            team: "monsters",
            position: { x: 11, y: 5 },
            control: "auto",
          },
          {
            unitId: "hidden-boss",
            label: "Dragão Oculto",
            source: { kind: "srd", templateId: "ogre" },
            team: "monsters",
            position: { x: 13, y: 5 },
            control: "auto",
            hidden: true,
          },
        ],
      };
      const savedEnc = await gmStore.saveGmEncounterDraft(
        gmUserId,
        campaignAId,
        draft,
      );
      const published = await gmStore.publishGmEncounter(
        gmUserId,
        campaignAId,
        savedEnc.id,
      );

      const snapInit = await fetchSnapshot(campaignAId, sessionAId, gmCookie);
      const startRes = await postCommand(campaignAId, sessionAId, gmCookie, {
        expectedRevision: snapInit.revision,
        idempotencyKey: `start-enc-${suffix}`,
        command: {
          type: "start_encounter",
          revisionId: published.revisionId,
          seed: 42,
        },
      });
      expect(startRes.status).toBe(200);

      // Campanha B + Sessão B (para provar isolamento total de realm)
      const campB = await gmStore.createGmCampaign(gmUserId, {
        title: "Campanha B — Isolada",
        description: "Sessão B independente",
        alias: "Mestre",
      });
      campaignBId = campB.id;
      const sessB = await gmStore.openGmSession(gmUserId, campaignBId, {
        title: "Sessão B — Cripta Paralela",
        mapPresetId: "valdoria-ch04-skeletons",
      });
      sessionBId = sessB.sessionId;
    });

    afterAll(() => {
      vi.restoreAllMocks();
    });

    it("valida ciclo completo: local A vs B, global GM mute, 403 adversarial, recém-chegado, religar preservando mute pessoal, preset allowlist, legado, sessão B e dry-run sem alterar fichas", async () => {
      // Snapshot inicial das fichas reais (gm_hero) para provar zero mutação em fichas reais
      const heroesBefore = await db
        .select({
          id: schema.gmHero.id,
          revision: schema.gmHero.revision,
          vitals: schema.gmHero.vitals,
          build: schema.gmHero.build,
          updatedAt: schema.gmHero.updatedAt,
        })
        .from(schema.gmHero)
        .where(eq(schema.gmHero.campaignId, campaignAId));
      expect(heroesBefore.length).toBe(2);

      const snapABefore = await fetchSnapshot(campaignAId, sessionAId, playerACookie);
      const snapBBefore = await fetchSnapshot(campaignAId, sessionAId, playerBCookie);
      const snapSessionBBefore = await fetchSnapshot(
        campaignBId,
        sessionBId,
        gmCookie,
      );

      expect(snapABefore.scene.musicMutedForAll).toBe(false);
      expect(snapABefore.scene.musicPreset).toBe("auto");
      expect(snapBBefore.scene.musicMutedForAll).toBe(false);
      expect(snapSessionBBefore.scene.musicMutedForAll).toBe(false);

      // Hidden boss NÃO vaza e NÃO antecipa trilha de boss!
      const trackForPlayerA = resolveCombatMusicTrack({
        inCombat: snapABefore.phase === "combat" && Boolean(snapABefore.encounter),
        combatStatus: snapABefore.encounter?.combat.status ?? null,
        sessionPreset: snapABefore.scene.musicPreset,
        scenePreset: snapABefore.encounter?.scenePreset ?? snapABefore.scene.scenePreset,
        map: snapABefore.encounter?.combat.map ?? snapABefore.scene.map,
        publicTitle: snapABefore.encounter?.title,
        visibleCombatants: snapABefore.encounter?.combat.combatants,
      });
      expect(trackForPlayerA).toBe("combat-common");

      // Estado local independente de cada jogador (A, B, GM)
      const localA = { volume: 0.12, muted: false };
      const localB = { volume: 0.12, muted: false };
      const localC = { volume: 0.15, muted: false };
      const localGm = { volume: 0.12, muted: false };

      const gainOf = (
        local: { volume: number; muted: boolean },
        snap: GmSessionSnapshot | PlayerSessionSnapshot,
      ) =>
        computeEffectiveMusicGain({
          desiredTrackId: trackForPlayerA,
          localVolume: local.volume,
          localMuted: local.muted,
          globalMutedByGm: Boolean(snap.scene.musicMutedForAll),
          tabHidden: false,
          mediaPaused: false,
          sessionPaused: snap.phase === "paused",
          duckFactor: 1,
        });

      // 1) Inicialmente ambos A e B ouvem a 12%
      expect(gainOf(localA, snapABefore)).toBeCloseTo(0.12, 5);
      expect(gainOf(localB, snapBBefore)).toBeCloseTo(0.12, 5);

      // 2) Jogador A silencia LOCALMENTE => A silencia, B mantém som, DB intacto
      localA.muted = true;
      expect(gainOf(localA, snapABefore)).toBe(0);
      expect(gainOf(localB, snapBBefore)).toBeCloseTo(0.12, 5);

      const revisionBeforeGmMute = snapABefore.revision;

      // 3) Adversarial: Jogador A tenta forjar POST /commands session_set_music => 403!
      const forgedPlayerA = await postCommand(
        campaignAId,
        sessionAId,
        playerACookie,
        {
          expectedRevision: revisionBeforeGmMute,
          idempotencyKey: `forged-a-${suffix}`,
          command: { type: "session_set_music", musicMutedForAll: true },
        },
      );
      expect(forgedPlayerA.status).toBe(403);
      expect(((await forgedPlayerA.json()) as { error?: string }).error).toMatch(
        /Apenas o mestre/i,
      );

      // Adversarial: Jogador B tenta forjar preset => 403!
      const forgedPlayerB = await postCommand(
        campaignAId,
        sessionAId,
        playerBCookie,
        {
          expectedRevision: revisionBeforeGmMute,
          idempotencyKey: `forged-b-${suffix}`,
          command: { type: "session_set_music", musicPreset: "combat-boss" },
        },
      );
      expect(forgedPlayerB.status).toBe(403);
      expect(((await forgedPlayerB.json()) as { error?: string }).error).toMatch(
        /Apenas o mestre/i,
      );

      // Adversarial: Intruso D fora da campanha tenta forjar => 403/404!
      const forgedOutsider = await postCommand(
        campaignAId,
        sessionAId,
        outsiderCookie,
        {
          expectedRevision: revisionBeforeGmMute,
          idempotencyKey: `forged-d-${suffix}`,
          command: { type: "session_set_music", musicMutedForAll: true },
        },
      );
      expect([403, 404]).toContain(forgedOutsider.status);

      // Adversarial MCP: proposta MCP não aceita session_set_music (sem escopo extra)
      expect(
        mcpProposalPayloadSchema.safeParse({
          type: "session_set_music",
          musicMutedForAll: true,
        }).success,
      ).toBe(false);

      // Estado e revisão permaneceram 100% intactos após todos os ataques forjados!
      const snapAfterAttacks = await fetchSnapshot(
        campaignAId,
        sessionAId,
        gmCookie,
      );
      expect(snapAfterAttacks.revision).toBe(revisionBeforeGmMute);
      expect(snapAfterAttacks.scene.musicMutedForAll).toBe(false);
      expect(snapAfterAttacks.scene.musicPreset).toBe("auto");

      // 4) Mestre envia preset fora da allowlist => 400!
      const badPresetRes = await postCommand(campaignAId, sessionAId, gmCookie, {
        expectedRevision: revisionBeforeGmMute,
        idempotencyKey: `bad-preset-${suffix}`,
        command: { type: "session_set_music", musicPreset: "boss-secreto" },
      });
      expect(badPresetRes.status).toBe(400);

      // 5) Mestre ativa mute global na Sessão A => 200, revisão avança +1
      const gmMuteKey = `gm-mute-a-${suffix}`;
      const gmMuteRes = await postCommand(campaignAId, sessionAId, gmCookie, {
        expectedRevision: revisionBeforeGmMute,
        idempotencyKey: gmMuteKey,
        command: { type: "session_set_music", musicMutedForAll: true },
      });
      expect(gmMuteRes.status).toBe(200);
      const gmMuteReceipt = (await gmMuteRes.json()) as { revision: number };
      expect(gmMuteReceipt.revision).toBe(revisionBeforeGmMute + 1);

      // Replay idempotente retorna mesmo recibo sem duplicar revisão
      const idempotentReplay = await postCommand(
        campaignAId,
        sessionAId,
        gmCookie,
        {
          expectedRevision: revisionBeforeGmMute,
          idempotencyKey: gmMuteKey,
          command: { type: "session_set_music", musicMutedForAll: true },
        },
      );
      expect(idempotentReplay.status).toBe(200);
      expect(((await idempotentReplay.json()) as { revision: number }).revision).toBe(
        gmMuteReceipt.revision,
      );

      // Revisão obsoleta => 409 Conflict
      const staleRes = await postCommand(campaignAId, sessionAId, gmCookie, {
        expectedRevision: revisionBeforeGmMute,
        idempotencyKey: `stale-rev-${suffix}`,
        command: { type: "session_set_music", musicMutedForAll: false },
      });
      expect(staleRes.status).toBe(409);

      // Refresh / reconexão de A e B: ambos recebem musicMutedForAll=true => ambos silenciam!
      const snapAMuted = await fetchSnapshot(campaignAId, sessionAId, playerACookie);
      const snapBMuted = await fetchSnapshot(campaignAId, sessionAId, playerBCookie);
      expect(snapAMuted.scene.musicMutedForAll).toBe(true);
      expect(snapBMuted.scene.musicMutedForAll).toBe(true);
      expect(gainOf(localA, snapAMuted)).toBe(0);
      expect(gainOf(localB, snapBMuted)).toBe(0);

      // Adversarial enquanto mutado: Jogador A tenta religar global => 403, segue true!
      const forgedUnmute = await postCommand(
        campaignAId,
        sessionAId,
        playerACookie,
        {
          expectedRevision: gmMuteReceipt.revision,
          idempotencyKey: `forged-unmute-${suffix}`,
          command: { type: "session_set_music", musicMutedForAll: false },
        },
      );
      expect(forgedUnmute.status).toBe(403);

      // 6) Novo jogador C entra na campanha durante o mute global => respeita estado global!
      await gmStore.acceptGmInvite(playerCUserId, "Jogador C", inviteAToken, {
        alias: "Clara",
        quickClassId: "rogue",
        quickLevel: 3,
        quickName: "Celia",
      });
      const snapCMuted = await fetchSnapshot(campaignAId, sessionAId, playerCCookie);
      expect(snapCMuted.scene.musicMutedForAll).toBe(true);
      expect(gainOf(localC, snapCMuted)).toBe(0);

      // 7) Isolamento de realm: Sessão B permanece intocada!
      const snapSessionBAfterMuteA = await fetchSnapshot(
        campaignBId,
        sessionBId,
        gmCookie,
      );
      expect(snapSessionBAfterMuteA.revision).toBe(snapSessionBBefore.revision);
      expect(snapSessionBAfterMuteA.scene.musicMutedForAll).toBe(false);

      // 8) Mestre religa música global da Sessão A + escolhe preset allowlist "combat-dungeon"
      const gmUnmuteRes = await postCommand(campaignAId, sessionAId, gmCookie, {
        expectedRevision: gmMuteReceipt.revision,
        idempotencyKey: `gm-unmute-a-${suffix}`,
        command: {
          type: "session_set_music",
          musicMutedForAll: false,
          musicPreset: "combat-dungeon",
        },
      });
      expect(gmUnmuteRes.status).toBe(200);
      const gmUnmuteReceipt = (await gmUnmuteRes.json()) as { revision: number };
      expect(gmUnmuteReceipt.revision).toBe(gmMuteReceipt.revision + 1);

      // Refresh de A, B e C:
      // - B (sem mute pessoal) volta a tocar a 12%!
      // - C (sem mute pessoal) toca a 15%!
      // - A (com mute pessoal ativo) PERMANECE em silêncio!
      const snapAReconnect = await fetchSnapshot(campaignAId, sessionAId, playerACookie);
      const snapBReconnect = await fetchSnapshot(campaignAId, sessionAId, playerBCookie);
      const snapCReconnect = await fetchSnapshot(campaignAId, sessionAId, playerCCookie);

      expect(snapAReconnect.scene.musicMutedForAll).toBe(false);
      expect(snapBReconnect.scene.musicMutedForAll).toBe(false);
      expect(snapCReconnect.scene.musicMutedForAll).toBe(false);
      expect(snapBReconnect.scene.musicPreset).toBe("combat-dungeon");

      expect(gainOf(localA, snapAReconnect)).toBe(0);
      expect(gainOf(localB, snapBReconnect)).toBeCloseTo(0.12, 5);
      expect(gainOf(localC, snapCReconnect)).toBeCloseTo(0.15, 5);

      // 9) Se o Mestre silenciar LOCALMENTE, os demais jogadores continuam ouvindo!
      localGm.muted = true;
      expect(gainOf(localGm, snapBReconnect)).toBe(0);
      expect(gainOf(localB, snapBReconnect)).toBeCloseTo(0.12, 5);

      // 10) Save legado sem campos de música no JSONB (Sessão B) => projeta false / "auto"
      await db
        .update(schema.gmSession)
        .set({
          scene: sql`${schema.gmSession.scene} - 'musicMutedForAll' - 'musicPreset'`,
        })
        .where(eq(schema.gmSession.id, sessionBId));

      const snapLegacyB = await fetchSnapshot(campaignBId, sessionBId, gmCookie);
      expect(snapLegacyB.scene.musicMutedForAll).toBe(false);
      expect(snapLegacyB.scene.musicPreset).toBe("auto");

      // 11) Dry-run separado não afeta Sessão A, Sessão B nem fichas reais!
      const dryRunDraft: GmEncounterDraft = {
        schemaVersion: 1,
        title: "Ensaio Chefe Isolado",
        objective: "Testar música e tática sem tocar mesa real",
        publicDescription: "Simulação descartável",
        mapPresetId: "valdoria-ch11-sineiro",
        mapRef: { kind: "preset", presetId: "valdoria-ch11-sineiro" },
        aiDifficulty: "heroic",
        units: [
          {
            unitId: "ogre-dry",
            label: "Ogro de Ensaio",
            source: { kind: "srd", templateId: "ogre" },
            team: "monsters",
            position: { x: 12, y: 6 },
            control: "auto",
          },
        ],
      };
      const dryRunRes = await dryRunRoute.POST(
        new Request(`${ORIGIN}/api/mesa/${campaignAId}/encontros/dry-run`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            host: "localhost:3000",
            cookie: gmCookie,
            origin: ORIGIN,
          },
          body: JSON.stringify(dryRunDraft),
        }),
        { params: Promise.resolve({ campaignId: campaignAId }) },
      );
      expect(dryRunRes.status).toBe(200);

      // Sessão A e Sessão B seguem com exatamente as mesmas revisões após o dry-run
      const snapAFinal = await fetchSnapshot(campaignAId, sessionAId, gmCookie);
      const snapBFinal = await fetchSnapshot(campaignBId, sessionBId, gmCookie);
      expect(snapAFinal.revision).toBe(gmUnmuteReceipt.revision);
      expect(snapBFinal.revision).toBe(snapSessionBBefore.revision);

      // Fichas reais (Aldric e Bram) não tiveram nenhuma escrita durante os comandos de música ou dry-run
      const heroesAfter = await db
        .select({
          id: schema.gmHero.id,
          revision: schema.gmHero.revision,
          vitals: schema.gmHero.vitals,
          build: schema.gmHero.build,
          updatedAt: schema.gmHero.updatedAt,
        })
        .from(schema.gmHero)
        .where(eq(schema.gmHero.campaignId, campaignAId));

      for (const beforeHero of heroesBefore) {
        const afterHero = heroesAfter.find((h) => h.id === beforeHero.id);
        expect(afterHero).toBeDefined();
        expect(afterHero!.revision).toBe(beforeHero.revision);
        expect(afterHero!.vitals).toEqual(beforeHero.vitals);
        expect(afterHero!.build).toEqual(beforeHero.build);
        expect(afterHero!.updatedAt.toISOString()).toBe(
          beforeHero.updatedAt.toISOString(),
        );
      }
    });
  },
);
