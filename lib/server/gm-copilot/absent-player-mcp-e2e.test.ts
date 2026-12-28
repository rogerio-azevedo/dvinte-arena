import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ABSENT_PLAYER_DELEGATE_SCOPE } from "@/lib/game/gm-copilot/absent-player-delegation";
import type { GmCopilotScope } from "@/lib/game/gm-copilot/scopes";
import type { VerifiedMcpPrincipal } from "@/lib/server/gm-copilot/grants";

const TEST_DB_URL =
  process.env.ABSENT_PC_MCP_QA_DATABASE_URL?.trim() ||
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

describe.skipIf(!HAS_QA_DB)(
  "Copiloto MCP para PC ausente — Contratos, Handlers e Regressão em Postgres descartável",
  () => {
    const ORIGIN = "http://localhost:3333";
    const RESOURCE = `${ORIGIN}/api/mcp`;
    const CLIENT_A = `https://absent-pc-a-${randomUUID().slice(0, 8)}.example/oauth/client.json`;
    const CLIENT_B = `https://absent-pc-b-${randomUUID().slice(0, 8)}.example/oauth/client.json`;
    const CLIENT_NPC_ONLY = `https://npc-only-${randomUUID().slice(0, 8)}.example/oauth/client.json`;
    const GM_EMAIL = `gm.abspc.${randomUUID().slice(0, 8)}@dvinte.local`;
    const OWNER_EMAIL = `owner.abspc.${randomUUID().slice(0, 8)}@dvinte.local`;
    const ALLY_EMAIL = `ally.abspc.${randomUUID().slice(0, 8)}@dvinte.local`;
    const PASS = "AbsentPcMcp!2026";

    let db: typeof import("@/lib/db/client").db;
    let schema: typeof import("@/lib/db/schema");
    let authRoutes: typeof import("@/app/api/auth/[...all]/route");
    let gmStore: typeof import("@/lib/server/gm-campaign/store");
    let pcControlStore: typeof import("@/lib/server/gm-campaign/pc-control-store");
    let presenceStore: typeof import("@/lib/server/gm-campaign/presence-store");
    let npcDelegation: typeof import("@/lib/server/gm-copilot/session-delegation");
    let absentPcService: typeof import("@/lib/server/gm-copilot/absent-player-delegation");
    let absentPcTools: typeof import("@/lib/server/gm-copilot/absent-player-tools");

    let gmUserId = "";
    let ownerUserId = "";
    let allyUserId = "";
    let campaignId = "";
    let otherCampaignId = "";
    let sessionId = "";
    let encounterRunId = "";
    let lyraHeroId = "";
    let bramHeroId = "";
    let visibleGoblinId = "";
    let behindWallOrcId = "";
    let stealthedKoboldId = "";
    let grantAId = "";

    function makePrincipal(
      clientId: string,
      scopes: readonly string[],
      userId = gmUserId,
    ): VerifiedMcpPrincipal {
      return {
        userId,
        clientId,
        tokenScopes: new Set(scopes),
        resource: RESOURCE,
        correlationId: randomUUID(),
        origin: ORIGIN,
      };
    }

    async function registerSyntheticOAuthClient(params: {
      clientId: string;
      name: string;
      consentScopes: string[];
      grants: Array<{ campaignId: string; scopes: string[] }>;
    }): Promise<Map<string, string>> {
      const now = new Date();
      await db.insert(schema.oauthClient).values({
        id: randomUUID(),
        clientId: params.clientId,
        name: params.name,
        redirectUris: ["http://127.0.0.1:6281/callback"],
        scopes: ["openid", "offline_access", ...params.consentScopes],
        disabled: false,
        createdAt: now,
        updatedAt: now,
      });
      await db.insert(schema.oauthConsent).values({
        id: randomUUID(),
        clientId: params.clientId,
        userId: gmUserId,
        resources: [RESOURCE],
        scopes: ["openid", "offline_access", ...params.consentScopes],
        createdAt: now,
        updatedAt: now,
      });

      const grantIds = new Map<string, string>();
      for (const g of params.grants) {
        const gid = randomUUID();
        await db.insert(schema.gmCopilotGrant).values({
          id: gid,
          userId: gmUserId,
          clientId: params.clientId,
          clientName: params.name,
          campaignId: g.campaignId,
          resource: RESOURCE,
          scopes: g.scopes as unknown as GmCopilotScope[],
          expiresAt: new Date(now.getTime() + 24 * 60 * 60 * 1000),
          revokedAt: null,
          createdAt: now,
          updatedAt: now,
        });
        grantIds.set(g.campaignId, gid);
      }
      return grantIds;
    }

    async function setCampaignAbsencePolicy(
      cid: string,
      policy: {
        allowTemporaryControl: boolean;
        allowGmManual: boolean;
        allowLocalAi: boolean;
        allowExternalCopilot: boolean;
      },
    ) {
      const [camp] = await db
        .select()
        .from(schema.gmCampaign)
        .where(eq(schema.gmCampaign.id, cid));
      await db
        .update(schema.gmCampaign)
        .set({
          settings: {
            ...camp!.settings,
            absenceControlPolicy: {
              ...policy,
              defaultResources: {
                allowConsumables: false,
                allowSpellSlots: false,
                allowDailyAbilities: false,
                allowArtifactPowers: false,
              },
              returnBehavior: "auto_return",
            },
          },
          updatedAt: new Date(),
        })
        .where(eq(schema.gmCampaign.id, cid));
    }

    async function setOwnerPresenceTab(opts: {
      ageMs: number;
      disconnected?: boolean;
      tabId?: string;
    }) {
      const ts = new Date(Date.now() - opts.ageMs);
      const tabId = opts.tabId ?? "owner-tab-primary-1";
      await db
        .delete(schema.gmSessionPresence)
        .where(
          and(
            eq(schema.gmSessionPresence.sessionId, sessionId),
            eq(schema.gmSessionPresence.userId, ownerUserId),
          ),
        );
      await db.insert(schema.gmSessionPresence).values({
        sessionId,
        campaignId,
        userId: ownerUserId,
        clientTabId: tabId,
        authSessionId: "synthetic-auth-session-owner",
        visibilityState: "visible",
        lastHeartbeatAt: ts,
        disconnectedAt: opts.disconnected ? ts : null,
        createdAt: ts,
      });
    }

    async function getSessionRevision(): Promise<number> {
      const [sess] = await db
        .select({ revision: schema.gmSession.revision })
        .from(schema.gmSession)
        .where(eq(schema.gmSession.id, sessionId));
      return sess!.revision;
    }

    async function setupLyraTurnFixture() {
      const [runRow] = await db
        .select()
        .from(schema.gmEncounterRun)
        .where(eq(schema.gmEncounterRun.id, encounterRunId));
      const data = structuredClone(runRow!.data);
      const lyraIdx = data.combat.initiative.findIndex((i) => i.id === lyraHeroId);
      expect(lyraIdx).toBeGreaterThanOrEqual(0);
      data.combat.round = 1;
      data.combat.turnIndex = lyraIdx;
      delete data.combat.pendingAoo;
      delete data.combat.pendingHellfireShield;
      if (data.combat.interactiveRolls) {
        data.combat.interactiveRolls.pending = [];
        data.combat.interactiveRolls.phase = "combat";
      }

      data.combat.map = {
        width: 10,
        height: 8,
        walls: ["5,0", "5,1", "5,2", "5,3", "5,4", "5,5", "5,6", "5,7"],
      };
      data.customVisual = {
        width: 10,
        height: 8,
        floorColor: "#3a3530",
        floorStyle: "stone",
        ambientLight: "bright",
        walls: [...data.combat.map.walls],
        doors: [
          {
            id: "secret-door-1",
            cell: "5,2",
            orientation: "v",
            state: "closed",
            visibility: "gm-secret",
          },
        ],
        props: [],
        spawns: [],
      };
      data.vision = {
        schemaVersion: 1,
        enabled: true,
        mode: "individual",
        ambientLight: "bright",
        lightSources: [],
        exploredByKey: {},
        gmOverride: { forcedVisible: [], forcedHidden: [] },
        stealthedUnits: {
          [stealthedKoboldId]: { hideTotal: 28, spottedByHeroIds: [] },
        },
      };

      const lyra = data.combat.combatants.find((c) => c.id === lyraHeroId)!;
      lyra.position = { x: 2, y: 2 };
      lyra.hp = Math.max(12, lyra.maxHp - 4);
      lyra.flatFooted = false;
      lyra.usedStandard = false;
      lyra.usedMove = false;
      lyra.usedFullRound = false;
      lyra.fiveFootStepUsed = false;
      lyra.movedThisTurn = false;
      lyra.movedFeet = 0;
      lyra.conditions = [];
      lyra.rageRemaining = 1;
      lyra.spellcasting = "prepared";
      lyra.casterLevel = 3;
      lyra.spellSlots = [{ level: 1, max: 2, remaining: 2 }];
      lyra.spells = [{ id: "cure-light-wounds", remaining: 1 }];
      lyra.consumableInstances = [
        {
          instanceId: "pot-clw-1",
          itemId: "potion-cure-light-wounds",
          namePt: "Poção de Curar Ferimentos Leves",
          kind: "potion",
          charges: 1,
          maxCharges: 1,
          spellId: "cure-light-wounds",
          casterLevel: 1,
        },
      ];

      const bram = data.combat.combatants.find((c) => c.id === bramHeroId)!;
      bram.position = { x: 1, y: 3 };
      bram.hp = bram.maxHp;

      const goblin = data.combat.combatants.find((c) => c.id === visibleGoblinId)!;
      goblin.position = { x: 3, y: 2 };
      goblin.hp = goblin.maxHp;
      goblin.conditions = [];

      const kobold = data.combat.combatants.find((c) => c.id === stealthedKoboldId)!;
      kobold.position = { x: 4, y: 2 };
      kobold.hp = kobold.maxHp;

      const orc = data.combat.combatants.find((c) => c.id === behindWallOrcId)!;
      orc.position = { x: 7, y: 2 };
      orc.hp = orc.maxHp;

      await db
        .update(schema.gmEncounterRun)
        .set({ data, updatedAt: new Date() })
        .where(eq(schema.gmEncounterRun.id, encounterRunId));
    }

    beforeAll(async () => {
      if (!TEST_DB_URL || !isLoopbackUrl(TEST_DB_URL)) {
        throw new Error(
          "ABSENT_PC_MCP_QA_DATABASE_URL precisa apontar para Postgres loopback descartável.",
        );
      }

      process.env.DATABASE_URL = TEST_DB_URL;
      process.env.BETTER_AUTH_URL = ORIGIN;
      process.env.BETTER_AUTH_SECRET =
        process.env.BETTER_AUTH_SECRET || "qa-absent-pc-mcp-secret-32-chars-minimum-2026";
      process.env.MCP_RESOURCE_URL = RESOURCE;
      process.env.GM_CAMPAIGN_ENABLED = "true";
      process.env.GM_PC_TEMPORARY_CONTROL_ENABLED = "true";
      process.env.MCP_ENABLED = "true";
      process.env.MCP_LIVE_SESSION_ENABLED = "true";
      process.env.MCP_DELEGATED_COMBAT_ENABLED = "true";
      process.env.MCP_ABSENT_PLAYER_COPILOT_ENABLED = "true";
      process.env.MCP_RATE_LIMIT_READ_PER_MIN = "200";
      process.env.MCP_RATE_LIMIT_WRITE_PER_MIN = "200";

      db = (await import("@/lib/db/client")).db;
      schema = await import("@/lib/db/schema");
      authRoutes = await import("@/app/api/auth/[...all]/route");
      gmStore = await import("@/lib/server/gm-campaign/store");
      pcControlStore = await import("@/lib/server/gm-campaign/pc-control-store");
      presenceStore = await import("@/lib/server/gm-campaign/presence-store");
      npcDelegation = await import("@/lib/server/gm-copilot/session-delegation");
      absentPcService = await import("@/lib/server/gm-copilot/absent-player-delegation");
      absentPcTools = await import("@/lib/server/gm-copilot/absent-player-tools");

      // Cria 1 Mestre + 2 Jogadores sintéticos
      for (const [email, name, assign] of [
        [GM_EMAIL, "Mestre Ausencia C", (id: string) => { gmUserId = id; }],
        [OWNER_EMAIL, "Dona Lyra", (id: string) => { ownerUserId = id; }],
        [ALLY_EMAIL, "Colega Bram", (id: string) => { allyUserId = id; }],
      ] as const) {
        const res = await authRoutes.POST(
          new Request(`${ORIGIN}/api/auth/sign-up/email`, {
            method: "POST",
            headers: { "content-type": "application/json", origin: ORIGIN },
            body: JSON.stringify({ name, email, password: PASS }),
          }),
        );
        expect(res.status).toBe(200);
        const body = (await res.json()) as { user: { id: string } };
        assign(body.user.id);
      }

      process.env.MCP_PILOT_ALLOWLIST = gmUserId;
      process.env.GM_CAMPAIGN_ALLOWLIST = `${gmUserId},${ownerUserId},${allyUserId}`;

      const campA = await gmStore.createGmCampaign(gmUserId, {
        title: "Campanha Sintética PC Ausente A",
        description: "Testes isolados do Copiloto MCP para PC ausente.",
        alias: "Mestre",
      });
      campaignId = campA.id;

      const campB = await gmStore.createGmCampaign(gmUserId, {
        title: "Campanha Sintética Isolada B",
        description: "Segunda campanha para validar isolamento cross-campaign.",
        alias: "Mestre",
      });
      otherCampaignId = campB.id;

      const invite = await gmStore.createGmInvite(gmUserId, campaignId, {
        expiresInHours: 24,
        maxUses: 5,
      });
      await gmStore.acceptGmInvite(ownerUserId, "Dona Lyra", invite.token, {
        alias: "Dona Lyra",
        quickClassId: "fighter",
        quickLevel: 3,
        quickName: "Lyra",
      });
      await gmStore.acceptGmInvite(allyUserId, "Colega Bram", invite.token, {
        alias: "Colega Bram",
        quickClassId: "fighter",
        quickLevel: 3,
        quickName: "Bram",
      });

      const encDraft = await gmStore.saveGmEncounterDraft(gmUserId, campaignId, {
        schemaVersion: 1,
        title: "Emboscada na Galeria",
        objective: "Conter os invasores.",
        publicDescription: "Uma galeria dividida por um muro de pedra.",
        privateNotes: "SEGREDO_MESTRE_PC_AUSENTE",
        mapPresetId: "blank:grid",
        mapRef: { kind: "blank", mode: "grid", width: 10, height: 8 },
        aiDifficulty: "adventurer",
        units: [
          {
            unitId: "u-goblin-vis",
            source: { kind: "srd", templateId: "goblin-1st-level-warrior" },
            label: "Goblin Visível",
            team: "monsters",
            control: "auto",
            position: { x: 3, y: 2 },
            hidden: false,
            wave: 1,
          },
          {
            unitId: "u-kobold-stealth",
            source: { kind: "srd", templateId: "kobold-1st-level-warrior" },
            label: "Kobold Furtivo",
            team: "monsters",
            control: "auto",
            position: { x: 4, y: 2 },
            hidden: false,
            wave: 1,
          },
          {
            unitId: "u-orc-wall",
            source: { kind: "srd", templateId: "orc-1st-level-warrior" },
            label: "Orc Atrás da Parede",
            team: "monsters",
            control: "auto",
            position: { x: 7, y: 2 },
            hidden: false,
            wave: 1,
          },
        ],
      });
      const published = await gmStore.publishGmEncounter(gmUserId, campaignId, encDraft.id);

      const opened = await gmStore.openGmSession(gmUserId, campaignId, {
        title: "Sessão Sintética Ausência C",
      });
      sessionId = opened.sessionId;
      // Garante que a sessão tenha aberto há mais de 2 min (fora da janela de 30s de join grace)
      await db
        .update(schema.gmSession)
        .set({ openedAt: new Date(Date.now() - 180_000) })
        .where(eq(schema.gmSession.id, sessionId));

      await gmStore.executeGmSessionCommand(gmUserId, campaignId, sessionId, {
        expectedRevision: 1,
        idempotencyKey: "abspc-start-enc",
        command: { type: "start_encounter", revisionId: published.revisionId },
      });

      // Resolve iniciativa interativa inicial para entrar em combate ativo
      let snap = await gmStore.readGmSessionSnapshot(gmUserId, campaignId, sessionId);
      for (const req of snap.encounter?.combat.interactiveRolls?.pending ?? []) {
        await gmStore.executeGmSessionCommand(
          req.authorizedOwnerUserId ?? gmUserId,
          campaignId,
          sessionId,
          {
            expectedRevision: snap.revision,
            idempotencyKey: `init-roll-${req.id}`,
            command: {
              type: "combat_action",
              action: {
                type: "resolve-roll",
                actorId: req.actorId,
                rollRequestId: req.id,
                expectedRollVersion: req.version,
              },
            },
          },
        );
        snap = await gmStore.readGmSessionSnapshot(gmUserId, campaignId, sessionId);
      }

      encounterRunId = snap.encounter!.runId!;
      const combatants = snap.encounter!.combat.combatants;
      lyraHeroId = combatants.find((c) => c.ownerId === ownerUserId)!.id;
      bramHeroId = combatants.find((c) => c.ownerId === allyUserId)!.id;
      visibleGoblinId = combatants.find((c) => c.name.includes("Goblin"))!.id;
      stealthedKoboldId = combatants.find((c) => c.name.includes("Kobold"))!.id;
      behindWallOrcId = combatants.find((c) => c.name.includes("Orc"))!.id;

      // Registra clientes OAuth sintéticos
      const grantsA = await registerSyntheticOAuthClient({
        clientId: CLIENT_A,
        name: "Copiloto Autorizado A",
        consentScopes: [
          "campaign:read",
          "session:read",
          "session:combat:delegate",
          ABSENT_PLAYER_DELEGATE_SCOPE,
        ],
        grants: [
          {
            campaignId,
            scopes: [
              "campaign:read",
              "session:read",
              "session:combat:delegate",
              ABSENT_PLAYER_DELEGATE_SCOPE,
            ],
          },
        ],
      });
      grantAId = grantsA.get(campaignId)!;

      await registerSyntheticOAuthClient({
        clientId: CLIENT_B,
        name: "Copiloto Outro Cliente B",
        consentScopes: ["campaign:read", "session:read", ABSENT_PLAYER_DELEGATE_SCOPE],
        grants: [
          {
            campaignId,
            scopes: ["campaign:read", "session:read", ABSENT_PLAYER_DELEGATE_SCOPE],
          },
          {
            campaignId: otherCampaignId,
            scopes: ["campaign:read", "session:read", ABSENT_PLAYER_DELEGATE_SCOPE],
          },
        ],
      });

      await registerSyntheticOAuthClient({
        clientId: CLIENT_NPC_ONLY,
        name: "Copiloto Apenas NPC",
        consentScopes: ["campaign:read", "session:read", "session:combat:delegate"],
        grants: [
          {
            campaignId,
            scopes: ["campaign:read", "session:read", "session:combat:delegate"],
          },
        ],
      });

      await setupLyraTurnFixture();
    });

    afterAll(async () => {
      process.env.MCP_ABSENT_PLAYER_COPILOT_ENABLED = "false";
    });

    it("preserva bloqueio de PC no escopo de NPC, isola o novo escopo e respeita kill-switch do servidor", async () => {
      // 1) Caminho MCP de NPC continua rejeitando PC categoricamente
      await expect(
        npcDelegation.createOrUpdateDelegationAsGm({
          userId: gmUserId,
          email: GM_EMAIL,
          campaignId,
          sessionId,
          allowedClientId: CLIENT_NPC_ONLY,
          delegatedCombatantIds: [lyraHeroId],
          directive: {
            globalGoal: "Tentativa indevida de delegar PC pela trilha de NPC.",
            combatantDirectives: {},
            stopConditions: {
              pauseIfCombatantHpPercentBelow: [],
              pauseIfAnyHeroDown: { enabled: false, pauseSessionOnTrigger: false },
              pauseAtRound: null,
              pauseOnLastEnemy: { enabled: false, pauseSessionOnTrigger: false },
            },
            aooPolicy: "auto_engine",
            visibilityPolicy: "combatant_perception",
            maxActionsPerTurn: 6,
          },
        }),
      ).rejects.toThrow(/PLAYER_HERO_DELEGATION_FORBIDDEN/);

      // 2) Cliente com apenas `session:combat:delegate` NÃO ganha acesso aos handlers de PC ausente
      const npcOnlyPrincipal = makePrincipal(CLIENT_NPC_ONLY, [
        "session:read",
        "session:combat:delegate",
      ]);
      const ctxDenied = await absentPcTools.runGetAbsentPcTurnContext(npcOnlyPrincipal, {
        campaignId,
        sessionId,
        encounterRunId,
        combatantId: lyraHeroId,
      });
      expect(ctxDenied.isError).toBe(true);
      expect(ctxDenied.structuredContent.errorCode).toBe("INSUFFICIENT_SCOPE");

      // 3) Kill-switch do lado do servidor bloqueia fail-closed
      process.env.MCP_ABSENT_PLAYER_COPILOT_ENABLED = "false";
      const principalA = makePrincipal(CLIENT_A, [
        "session:read",
        ABSENT_PLAYER_DELEGATE_SCOPE,
      ]);
      const disabledRes = await absentPcTools.runGetAbsentPcTurnContext(principalA, {
        campaignId,
        sessionId,
        encounterRunId,
        combatantId: lyraHeroId,
      });
      expect(disabledRes.isError).toBe(true);
      expect(disabledRes.structuredContent.errorCode).toBe("ABSENT_PC_COPILOT_DISABLED");
      process.env.MCP_ABSENT_PLAYER_COPILOT_ENABLED = "true";
    });

    it("exige consentimento prévio do dono, política da campanha, presença ausente confirmada e isola cliente/campanha", async () => {
      // Sem política da campanha -> negado
      await setCampaignAbsencePolicy(campaignId, {
        allowTemporaryControl: true,
        allowGmManual: true,
        allowLocalAi: true,
        allowExternalCopilot: false,
      });
      await setOwnerPresenceTab({ ageMs: 120_000, disconnected: true });

      await expect(
        absentPcService.createAbsentPcCopilotLeaseAsGm({
          gmUserId,
          gmEmail: GM_EMAIL,
          campaignId,
          sessionId,
          rawInput: {
            combatantId: lyraHeroId,
            authorizedClientId: CLIENT_A,
            reason: "Teste sem política da campanha",
            expectedRevision: await getSessionRevision(),
            idempotencyKey: "grant-fail-camp-policy",
          },
        }),
      ).rejects.toThrow(/política desta campanha/i);

      // Habilita política da campanha, mas dono ainda não deu opt-in para Copiloto
      await setCampaignAbsencePolicy(campaignId, {
        allowTemporaryControl: true,
        allowGmManual: true,
        allowLocalAi: true,
        allowExternalCopilot: true,
      });
      await expect(
        absentPcService.createAbsentPcCopilotLeaseAsGm({
          gmUserId,
          gmEmail: GM_EMAIL,
          campaignId,
          sessionId,
          rawInput: {
            combatantId: lyraHeroId,
            authorizedClientId: CLIENT_A,
            reason: "Teste sem opt-in do dono",
            expectedRevision: await getSessionRevision(),
            idempotencyKey: "grant-fail-owner-optin",
          },
        }),
      ).rejects.toThrow(/não autorizou cobertura pelo Copiloto/i);

      // Dono autoriza Copiloto com política conservadora (todos recursos = false)
      await pcControlStore.updateMyCampaignAbsencePreference(ownerUserId, campaignId, {
        allowGmManual: false,
        allowLocalAi: false,
        allowExternalCopilot: true,
        resources: {
          allowConsumables: false,
          allowSpellSlots: false,
          allowDailyAbilities: false,
          allowArtifactPowers: false,
        },
        preferredAiTactic: "balanced",
      });

      // Presença Online -> bloqueada
      await setOwnerPresenceTab({ ageMs: 5_000, disconnected: false });
      await expect(
        absentPcService.createAbsentPcCopilotLeaseAsGm({
          gmUserId,
          gmEmail: GM_EMAIL,
          campaignId,
          sessionId,
          rawInput: {
            combatantId: lyraHeroId,
            authorizedClientId: CLIENT_A,
            reason: "Teste dona online",
            expectedRevision: await getSessionRevision(),
            idempotencyKey: "grant-fail-online",
          },
        }),
      ).rejects.toThrow(/Online/i);

      // Presença Indeterminada (55s: entre 45s e 75s) -> bloqueada
      await setOwnerPresenceTab({ ageMs: 55_000, disconnected: false });
      await expect(
        absentPcService.createAbsentPcCopilotLeaseAsGm({
          gmUserId,
          gmEmail: GM_EMAIL,
          campaignId,
          sessionId,
          rawInput: {
            combatantId: lyraHeroId,
            authorizedClientId: CLIENT_A,
            reason: "Teste presença indeterminada",
            expectedRevision: await getSessionRevision(),
            idempotencyKey: "grant-fail-indeterminate",
          },
        }),
      ).rejects.toThrow(/Indeterminada/i);

      // Presença Ausente confirmada -> concessão de turno único bem-sucedida
      await setOwnerPresenceTab({ ageMs: 120_000, disconnected: true });
      const granted = await absentPcService.createAbsentPcCopilotLeaseAsGm({
        gmUserId,
        gmEmail: GM_EMAIL,
        campaignId,
        sessionId,
        rawInput: {
          combatantId: lyraHeroId,
          authorizedClientId: CLIENT_A,
          reason: "Dona desconectou na rodada 1",
          scopeKind: "single_turn",
          expectedRevision: await getSessionRevision(),
          idempotencyKey: "grant-ok-turn-1",
        },
      });
      expect(granted.ok).toBe(true);
      expect(granted.lease.controller).toBe("copilot");
      expect(granted.lease.scopeKind).toBe("single_turn");
      expect(granted.authorizedClientId).toBe(CLIENT_A);
      expect(granted.authorizedGrantId).toBe(grantAId);

      // Confirma que gm_hero.owner_id jamais é alterado
      const [heroAfterGrant] = await db
        .select({ ownerId: schema.gmHero.ownerId })
        .from(schema.gmHero)
        .where(eq(schema.gmHero.id, lyraHeroId));
      expect(heroAfterGrant?.ownerId).toBe(ownerUserId);

      // Cliente errado (CLIENT_B) é bloqueado
      const principalB = makePrincipal(CLIENT_B, [
        "session:read",
        ABSENT_PLAYER_DELEGATE_SCOPE,
      ]);
      const wrongClientRes = await absentPcTools.runGetAbsentPcTurnContext(principalB, {
        campaignId,
        sessionId,
        encounterRunId,
        combatantId: lyraHeroId,
      });
      expect(wrongClientRes.isError).toBe(true);
      expect(wrongClientRes.structuredContent.errorCode).toBe("CLIENT_MISMATCH");

      // Campanha errada (CLIENT_A não tem grant na Campaign B; CLIENT_B tem grant na B mas sessão é da A)
      const principalA = makePrincipal(CLIENT_A, [
        "session:read",
        ABSENT_PLAYER_DELEGATE_SCOPE,
      ]);
      const wrongCampA = await absentPcTools.runGetAbsentPcTurnContext(principalA, {
        campaignId: otherCampaignId,
        sessionId,
        encounterRunId,
        combatantId: lyraHeroId,
      });
      expect(wrongCampA.isError).toBe(true);
      expect(wrongCampA.structuredContent.errorCode).toBe("GRANT_NOT_FOUND");

      const wrongCampB = await absentPcTools.runGetAbsentPcTurnContext(principalB, {
        campaignId: otherCampaignId,
        sessionId,
        encounterRunId,
        combatantId: lyraHeroId,
      });
      expect(wrongCampB.isError).toBe(true);
      expect(wrongCampB.structuredContent.errorCode).toBe("NOT_FOUND");

      // Se a presença ficar indeterminada durante a lease ativa, o Copiloto é bloqueado fail-closed
      await setOwnerPresenceTab({ ageMs: 55_000, disconnected: false });
      const indetCtx = await absentPcTools.runGetAbsentPcTurnContext(principalA, {
        campaignId,
        sessionId,
        encounterRunId,
        combatantId: lyraHeroId,
      });
      expect(indetCtx.isError).toBe(true);
      expect(indetCtx.structuredContent.errorCode).toBe("PRESENCE_INDETERMINATE");

      // Restaura presença ausente para os testes seguintes
      await setOwnerPresenceTab({ ageMs: 120_000, disconnected: true });
    });

    it("aplica percepção do personagem, bloqueia gasto de recursos sem consentimento e ações ilegais, e conclui turno único com retry idempotente", async () => {
      const principalA = makePrincipal(CLIENT_A, [
        "session:read",
        ABSENT_PLAYER_DELEGATE_SCOPE,
      ]);

      // 1) Contexto respeita estritamente percepção da personagem (sem segredos, sem ocultos, sem PV exato de inimigo)
      const ctx = await absentPcTools.runGetAbsentPcTurnContext(principalA, {
        campaignId,
        sessionId,
        encounterRunId,
        combatantId: lyraHeroId,
      });
      expect(ctx.isError).toBeFalsy();
      const sc = ctx.structuredContent;
      expect(sc.visibilityPolicy).toBe("combatant_perception");
      expect(sc.waitingForAbsentPcActor).toBe(true);
      const serializedCtx = JSON.stringify(sc);
      expect(serializedCtx).not.toContain("SEGREDO_MESTRE_PC_AUSENTE");
      expect(String(sc.asciiBoard)).not.toContain("S");

      const perceived = sc.perceivedCombatants as Array<{
        id: string;
        hp?: number;
        maxHp?: number;
      }>;
      expect(perceived.some((c) => c.id === visibleGoblinId)).toBe(true);
      expect(perceived.some((c) => c.id === stealthedKoboldId)).toBe(false);
      expect(perceived.some((c) => c.id === behindWallOrcId)).toBe(false);
      const goblinPerc = perceived.find((c) => c.id === visibleGoblinId)!;
      expect(goblinPerc.hp).toBeUndefined();
      expect(goblinPerc.maxHp).toBeUndefined();

      const legalActions = sc.legalActions as Array<{
        actionKey: string;
        type: string;
        action: { type: string; targetId?: string };
      }>;
      expect(legalActions.some((a) => a.type === "use-item")).toBe(false);
      expect(legalActions.some((a) => a.type === "cast")).toBe(false);
      expect(legalActions.some((a) => a.type === "rage")).toBe(false);
      expect(
        legalActions.some(
          (a) =>
            a.action.targetId === stealthedKoboldId ||
            a.action.targetId === behindWallOrcId,
        ),
      ).toBe(false);

      const revBeforeBlocked = Number(sc.revision);

      // 2) Tentativas de gasto de recurso sem consentimento são bloqueadas sem alterar revisão ou cargas
      const potionDenied = await absentPcTools.runExecuteAbsentPcCombatAction(principalA, {
        campaignId,
        sessionId,
        encounterRunId,
        combatantId: lyraHeroId,
        expectedRevision: revBeforeBlocked,
        idempotencyKey: "deny-potion-01",
        action: {
          type: "use-item",
          actorId: lyraHeroId,
          itemId: "potion-cure-light-wounds",
          consumableInstanceId: "pot-clw-1",
          targetId: lyraHeroId,
        },
      });
      expect(potionDenied.isError).toBe(true);
      expect(potionDenied.structuredContent.errorCode).toBe("PC_LEASE_RESOURCE_FORBIDDEN");

      const spellDenied = await absentPcTools.runExecuteAbsentPcCombatAction(principalA, {
        campaignId,
        sessionId,
        encounterRunId,
        combatantId: lyraHeroId,
        expectedRevision: revBeforeBlocked,
        idempotencyKey: "deny-spell-01",
        action: {
          type: "cast",
          actorId: lyraHeroId,
          spellId: "cure-light-wounds",
          targetId: lyraHeroId,
        },
      });
      expect(spellDenied.isError).toBe(true);
      expect(spellDenied.structuredContent.errorCode).toBe("PC_LEASE_RESOURCE_FORBIDDEN");

      const rageDenied = await absentPcTools.runExecuteAbsentPcCombatAction(principalA, {
        campaignId,
        sessionId,
        encounterRunId,
        combatantId: lyraHeroId,
        expectedRevision: revBeforeBlocked,
        idempotencyKey: "deny-rage-01",
        action: { type: "rage", actorId: lyraHeroId },
      });
      expect(rageDenied.isError).toBe(true);
      expect(rageDenied.structuredContent.errorCode).toBe("PC_LEASE_RESOURCE_FORBIDDEN");

      // 3) Ação ilegal (alvo oculto atrás de parede + payload fabricado)
      const hiddenTargetDenied = await absentPcTools.runExecuteAbsentPcCombatAction(
        principalA,
        {
          campaignId,
          sessionId,
          encounterRunId,
          combatantId: lyraHeroId,
          expectedRevision: revBeforeBlocked,
          idempotencyKey: "deny-hidden-01",
          action: {
            type: "attack",
            actorId: lyraHeroId,
            targetId: behindWallOrcId,
          },
        },
      );
      expect(hiddenTargetDenied.isError).toBe(true);
      expect(hiddenTargetDenied.structuredContent.errorCode).toBe("ILLEGAL_ACTION");

      const fabricatedDenied = await absentPcTools.runExecuteAbsentPcCombatAction(
        principalA,
        {
          campaignId,
          sessionId,
          encounterRunId,
          combatantId: lyraHeroId,
          expectedRevision: revBeforeBlocked,
          idempotencyKey: "deny-fabricated-01",
          action: {
            type: "attack",
            actorId: lyraHeroId,
            targetId: visibleGoblinId,
            damage: 99,
          } as never,
        },
      );
      expect(fabricatedDenied.isError).toBe(true);
      expect(fabricatedDenied.structuredContent.errorCode).toBe("INVALID_INPUT");
      expect(await getSessionRevision()).toBe(revBeforeBlocked);

      // 4) Executa ação legal + retry idempotente + conflito em payload divergente
      const legalAttack = legalActions.find(
        (a) => a.type === "attack" && a.action.targetId === visibleGoblinId,
      );
      expect(legalAttack).toBeDefined();

      const exec1 = await absentPcTools.runExecuteAbsentPcCombatAction(principalA, {
        campaignId,
        sessionId,
        encounterRunId,
        combatantId: lyraHeroId,
        expectedRevision: revBeforeBlocked,
        idempotencyKey: "legal-attack-001",
        actionKey: legalAttack!.actionKey,
        tacticalNotePrivate: "NOTA_PRIVADA_COPILOTO_NAO_VAZAR",
      });
      expect(exec1.isError).toBeFalsy();
      expect(exec1.structuredContent.executedByEngine).toBe(true);
      const revAfterAttack = Number(exec1.structuredContent.newRevision);
      expect(revAfterAttack).toBe(revBeforeBlocked + 1);

      // Nota privada NÃO aparece nos eventos públicos da sessão
      const publicEvents = await db
        .select({ summary: schema.gmEvent.summary, payload: schema.gmEvent.payload })
        .from(schema.gmEvent)
        .where(
          and(
            eq(schema.gmEvent.sessionId, sessionId),
            eq(schema.gmEvent.visibility, "public"),
          ),
        );
      expect(JSON.stringify(publicEvents)).not.toContain("NOTA_PRIVADA_COPILOTO_NAO_VAZAR");
      expect(JSON.stringify(publicEvents)).toContain("controlAttribution");

      // Retry idêntico devolve replay sem reexecutar nem incrementar revisão
      const replay = await absentPcTools.runExecuteAbsentPcCombatAction(principalA, {
        campaignId,
        sessionId,
        encounterRunId,
        combatantId: lyraHeroId,
        expectedRevision: revBeforeBlocked,
        idempotencyKey: "legal-attack-001",
        actionKey: legalAttack!.actionKey,
        tacticalNotePrivate: "NOTA_PRIVADA_COPILOTO_NAO_VAZAR",
      });
      expect(replay.isError).toBeFalsy();
      expect(replay.structuredContent.idempotentReplay).toBe(true);
      expect(await getSessionRevision()).toBe(revAfterAttack);

      // Reuso da mesma chave com payload diferente retorna IDEMPOTENCY_CONFLICT
      const endTurnAction = legalActions.find((a) => a.type === "end-turn")!;
      const conflict = await absentPcTools.runExecuteAbsentPcCombatAction(principalA, {
        campaignId,
        sessionId,
        encounterRunId,
        combatantId: lyraHeroId,
        expectedRevision: revBeforeBlocked,
        idempotencyKey: "legal-attack-001",
        actionKey: endTurnAction.actionKey,
      });
      expect(conflict.isError).toBe(true);
      expect(conflict.structuredContent.errorCode).toBe("IDEMPOTENCY_CONFLICT");

      // 5) Encerra o turno -> lease single_turn é concluída automaticamente e bloqueia ações seguintes
      const endRes = await absentPcTools.runExecuteAbsentPcCombatAction(principalA, {
        campaignId,
        sessionId,
        encounterRunId,
        combatantId: lyraHeroId,
        expectedRevision: revAfterAttack,
        idempotencyKey: "legal-end-turn-001",
        action: { type: "end-turn", actorId: lyraHeroId },
      });
      expect(endRes.isError).toBeFalsy();
      expect(endRes.structuredContent.turnEnded).toBe(true);
      expect(endRes.structuredContent.leaseStatus).toBe("completed");
      expect(endRes.structuredContent.leaseCompletedReason).toBe("turn_ended");

      const afterTurnCtx = await absentPcTools.runGetAbsentPcTurnContext(principalA, {
        campaignId,
        sessionId,
        encounterRunId,
        combatantId: lyraHeroId,
      });
      expect(afterTurnCtx.isError).toBe(true);
      expect(afterTurnCtx.structuredContent.errorCode).toBe("NO_ACTIVE_COPILOT_PC_LEASE");
    });

    it("resolve rolagem interativa pendente pelo motor canônico com isolamento de dono, retry e sem segunda rolagem", async () => {
      await setupLyraTurnFixture();
      await setOwnerPresenceTab({ ageMs: 120_000, disconnected: true });

      // Injeta dois pedidos pendentes: um de Lyra (ausente) e outro de Bram (colega)
      const [runRow] = await db
        .select()
        .from(schema.gmEncounterRun)
        .where(eq(schema.gmEncounterRun.id, encounterRunId));
      const data = structuredClone(runRow!.data);
      const nowMs = Date.now();
      const lyraRollId = `roll-lyra-${randomUUID().slice(0, 8)}`;
      const bramRollId = `roll-bram-${randomUUID().slice(0, 8)}`;
      data.combat.interactiveRolls = {
        schemaVersion: 1,
        enabled: true,
        phase: "initiative",
        timerMode: "narrative-no-deadline",
        timerPaused: false,
        defaultTimeoutMs: 10_000,
        nextSeq: 3,
        revision: 1,
        initiativeRolls: {
          [lyraHeroId]: {
            combatantId: lyraHeroId,
            name: "Lyra",
            team: "party",
            ownerId: ownerUserId,
            bonus: 2,
            dexScore: 14,
            status: "pending",
            rollRequestId: lyraRollId,
          },
          [bramHeroId]: {
            combatantId: bramHeroId,
            name: "Bram",
            team: "party",
            ownerId: allyUserId,
            bonus: 1,
            dexScore: 12,
            status: "pending",
            rollRequestId: bramRollId,
          },
        },
        pending: [
          {
            id: lyraRollId,
            version: 1,
            schemaVersion: 1,
            kind: "initiative",
            actorId: lyraHeroId,
            actorName: "Lyra",
            authorizedController: "player",
            authorizedOwnerUserId: ownerUserId,
            title: "Iniciativa — Lyra",
            narrative: "Role iniciativa para Lyra",
            dieSides: 20,
            dieCount: 1,
            bonus: 2,
            modifiers: [],
            dcVisibility: "hidden",
            visibility: "public",
            blocksTurnProgression: true,
            status: "pending",
            availableAtMs: nowMs - 1_000,
            deadlineAtMs: null,
            timeoutMs: 10_000,
            createdAtMs: nowMs - 1_000,
            continuation: {
              kind: "initiative-entry",
              combatantId: lyraHeroId,
              initiativeBonus: 2,
              dexScore: 14,
            },
          },
          {
            id: bramRollId,
            version: 1,
            schemaVersion: 1,
            kind: "initiative",
            actorId: bramHeroId,
            actorName: "Bram",
            authorizedController: "player",
            authorizedOwnerUserId: allyUserId,
            title: "Iniciativa — Bram",
            narrative: "Role iniciativa para Bram",
            dieSides: 20,
            dieCount: 1,
            bonus: 1,
            modifiers: [],
            dcVisibility: "hidden",
            visibility: "public",
            blocksTurnProgression: true,
            status: "pending",
            availableAtMs: nowMs - 1_000,
            deadlineAtMs: null,
            timeoutMs: 10_000,
            createdAtMs: nowMs - 1_000,
            continuation: {
              kind: "initiative-entry",
              combatantId: bramHeroId,
              initiativeBonus: 1,
              dexScore: 12,
            },
          },
        ],
        recentResolved: [],
      };
      await db
        .update(schema.gmEncounterRun)
        .set({ data, updatedAt: new Date() })
        .where(eq(schema.gmEncounterRun.id, encounterRunId));

      const granted = await absentPcService.createAbsentPcCopilotLeaseAsGm({
        gmUserId,
        gmEmail: GM_EMAIL,
        campaignId,
        sessionId,
        rawInput: {
          combatantId: lyraHeroId,
          authorizedClientId: CLIENT_A,
          reason: "Teste de rolagem delegada para Lyra ausente",
          expectedRevision: await getSessionRevision(),
          idempotencyKey: "grant-roll-turn-2",
        },
      });

      const principalA = makePrincipal(CLIENT_A, [
        "session:read",
        ABSENT_PLAYER_DELEGATE_SCOPE,
      ]);

      // Contexto mostra APENAS a rolagem de Lyra (nunca a de Bram)
      const ctx = await absentPcTools.runGetAbsentPcTurnContext(principalA, {
        campaignId,
        sessionId,
        encounterRunId,
        combatantId: lyraHeroId,
      });
      expect(ctx.isError).toBeFalsy();
      expect(ctx.structuredContent.waitingForAbsentPcRoll).toBe(true);
      const pendingRolls = ctx.structuredContent.pendingRolls as Array<{
        rollRequestId: string;
        actorId: string;
      }>;
      expect(pendingRolls.map((r) => r.rollRequestId)).toEqual([lyraRollId]);

      // Tentar resolver rolagem de outro jogador (Bram) é bloqueado
      const otherRollDenied = await absentPcTools.runResolveAbsentPcPendingRoll(
        principalA,
        {
          campaignId,
          sessionId,
          encounterRunId,
          combatantId: lyraHeroId,
          rollRequestId: bramRollId,
          expectedRevision: granted.revision,
          idempotencyKey: "roll-bram-denied",
        },
      );
      expect(otherRollDenied.isError).toBe(true);
      expect(otherRollDenied.structuredContent.errorCode).toBe("ROLL_ACTOR_MISMATCH");

      // Resolve a rolagem de Lyra pelo motor canônico
      const rollRes = await absentPcTools.runResolveAbsentPcPendingRoll(principalA, {
        campaignId,
        sessionId,
        encounterRunId,
        combatantId: lyraHeroId,
        rollRequestId: lyraRollId,
        expectedRevision: granted.revision,
        expectedRollVersion: 1,
        idempotencyKey: "roll-lyra-exec-1",
      });
      expect(rollRes.isError).toBeFalsy();
      expect(rollRes.structuredContent.executedByEngine).toBe(true);
      expect(rollRes.structuredContent.alreadyResolved).toBe(false);
      expect(rollRes.structuredContent.result).toBeTruthy();
      const revAfterRoll = Number(rollRes.structuredContent.newRevision);

      // Retry com mesma chave -> replay idempotente
      const rollReplay = await absentPcTools.runResolveAbsentPcPendingRoll(principalA, {
        campaignId,
        sessionId,
        encounterRunId,
        combatantId: lyraHeroId,
        rollRequestId: lyraRollId,
        expectedRevision: granted.revision,
        expectedRollVersion: 1,
        idempotencyKey: "roll-lyra-exec-1",
      });
      expect(rollReplay.isError).toBeFalsy();
      expect(rollReplay.structuredContent.idempotentReplay).toBe(true);

      // Chamada com chave nova para o mesmo pedido já liquidado -> alreadyResolved sem segunda rolagem
      const secondAttempt = await absentPcTools.runResolveAbsentPcPendingRoll(principalA, {
        campaignId,
        sessionId,
        encounterRunId,
        combatantId: lyraHeroId,
        rollRequestId: lyraRollId,
        expectedRevision: revAfterRoll,
        idempotencyKey: "roll-lyra-exec-2",
      });
      expect(secondAttempt.isError).toBeFalsy();
      expect(secondAttempt.structuredContent.alreadyResolved).toBe(true);
      expect(secondAttempt.structuredContent.executedByEngine).toBe(false);
      expect(await getSessionRevision()).toBe(revAfterRoll);

      // Revoga lease para o próximo cenário
      await pcControlStore.revokeOrReclaimPcControlLease({
        userId: gmUserId,
        campaignId,
        sessionId,
        leaseId: granted.lease.id,
        action: "revoke",
        reason: "Fim do teste de rolagem",
      });
    });

    it("revoga imediatamente na volta do dono, mudança de preferência, revogação do Mestre/OAuth e serializa corrida concorrente", async () => {
      const principalA = makePrincipal(CLIENT_A, [
        "session:read",
        ABSENT_PLAYER_DELEGATE_SCOPE,
      ]);

      // --- A) Retorno real da dona via heartbeat revoga a lease e bloqueia comandos atrasados ---
      await setupLyraTurnFixture();
      await setOwnerPresenceTab({ ageMs: 120_000, disconnected: true });
      const leaseReturn = await absentPcService.createAbsentPcCopilotLeaseAsGm({
        gmUserId,
        gmEmail: GM_EMAIL,
        campaignId,
        sessionId,
        rawInput: {
          combatantId: lyraHeroId,
          authorizedClientId: CLIENT_A,
          reason: "Teste volta do dono",
          expectedRevision: await getSessionRevision(),
          idempotencyKey: "grant-owner-return-1",
        },
      });

      const hb = await presenceStore.recordSessionPresenceHeartbeat({
        userId: ownerUserId,
        authSessionId: "synthetic-auth-session-owner-back",
        campaignId,
        sessionId,
        input: {
          clientTabId: "owner-tab-back-1",
          status: "active",
          visibilityState: "visible",
        },
        onActivePresenceTx: pcControlStore.reclaimOwnerLeasesOnPresenceTx,
      });
      expect(hb.presenceState).toBe("online");
      expect(hb.reclaimedLeases.map((r) => r.leaseId)).toContain(leaseReturn.lease.id);

      // Ação atrasada com revisão obsoleta -> REVISION_CONFLICT
      const staleAfterReturn = await absentPcTools.runExecuteAbsentPcCombatAction(
        principalA,
        {
          campaignId,
          sessionId,
          encounterRunId,
          combatantId: lyraHeroId,
          expectedRevision: leaseReturn.revision,
          idempotencyKey: "act-after-return-stale",
          action: { type: "end-turn", actorId: lyraHeroId },
        },
      );
      expect(staleAfterReturn.isError).toBe(true);
      expect(staleAfterReturn.structuredContent.errorCode).toBe("REVISION_CONFLICT");

      // Mesmo lendo revisão atual -> lease já foi revogada
      const freshAfterReturn = await absentPcTools.runGetAbsentPcTurnContext(principalA, {
        campaignId,
        sessionId,
        encounterRunId,
        combatantId: lyraHeroId,
      });
      expect(freshAfterReturn.isError).toBe(true);
      expect(freshAfterReturn.structuredContent.errorCode).toBe(
        "NO_ACTIVE_COPILOT_PC_LEASE",
      );

      // --- B) Revogação pelo Mestre bloqueia imediatamente ---
      await setOwnerPresenceTab({ ageMs: 120_000, disconnected: true });
      const leaseGmRevoke = await absentPcService.createAbsentPcCopilotLeaseAsGm({
        gmUserId,
        gmEmail: GM_EMAIL,
        campaignId,
        sessionId,
        rawInput: {
          combatantId: lyraHeroId,
          authorizedClientId: CLIENT_A,
          reason: "Teste revogação pelo Mestre",
          expectedRevision: await getSessionRevision(),
          idempotencyKey: "grant-gm-revoke-1",
        },
      });
      await pcControlStore.revokeOrReclaimPcControlLease({
        userId: gmUserId,
        campaignId,
        sessionId,
        leaseId: leaseGmRevoke.lease.id,
        action: "revoke",
        reason: "Mestre assumiu",
      });
      const afterGmRevoke = await absentPcTools.runGetAbsentPcTurnContext(principalA, {
        campaignId,
        sessionId,
        encounterRunId,
        combatantId: lyraHeroId,
      });
      expect(afterGmRevoke.isError).toBe(true);
      expect(afterGmRevoke.structuredContent.errorCode).toBe("NO_ACTIVE_COPILOT_PC_LEASE");

      // --- C) Mudança de preferência da dona (policyVersion++) revoga lease ativa ---
      const leasePrefChange = await absentPcService.createAbsentPcCopilotLeaseAsGm({
        gmUserId,
        gmEmail: GM_EMAIL,
        campaignId,
        sessionId,
        rawInput: {
          combatantId: lyraHeroId,
          authorizedClientId: CLIENT_A,
          reason: "Teste alteração de preferência",
          expectedRevision: await getSessionRevision(),
          idempotencyKey: "grant-pref-change-1",
        },
      });
      const prefUpdate = await pcControlStore.updateMyCampaignAbsencePreference(
        ownerUserId,
        campaignId,
        {
          allowGmManual: false,
          allowLocalAi: false,
          allowExternalCopilot: true,
          resources: {
            allowConsumables: false,
            allowSpellSlots: false,
            allowDailyAbilities: false,
            allowArtifactPowers: false,
          },
          preferredAiTactic: "defensive",
        },
      );
      expect(prefUpdate.revokedLeaseCount).toBe(1);
      const afterPrefChange = await absentPcTools.runExecuteAbsentPcCombatAction(
        principalA,
        {
          campaignId,
          sessionId,
          encounterRunId,
          combatantId: lyraHeroId,
          expectedRevision: leasePrefChange.revision,
          idempotencyKey: "act-after-pref-change",
          action: { type: "end-turn", actorId: lyraHeroId },
        },
      );
      expect(afterPrefChange.isError).toBe(true);

      // --- D) Corrida concorrente: ação do Copiloto vs revogação/retomada simultânea ---
      await setupLyraTurnFixture();
      const leaseRace = await absentPcService.createAbsentPcCopilotLeaseAsGm({
        gmUserId,
        gmEmail: GM_EMAIL,
        campaignId,
        sessionId,
        rawInput: {
          combatantId: lyraHeroId,
          authorizedClientId: CLIENT_A,
          reason: "Teste corrida ação vs retomada",
          expectedRevision: await getSessionRevision(),
          idempotencyKey: "grant-race-1",
        },
      });
      const [actionOutcome, reclaimOutcome] = await Promise.all([
        absentPcTools.runExecuteAbsentPcCombatAction(principalA, {
          campaignId,
          sessionId,
          encounterRunId,
          combatantId: lyraHeroId,
          expectedRevision: leaseRace.revision,
          idempotencyKey: "race-action-1",
          action: { type: "end-turn", actorId: lyraHeroId },
        }),
        pcControlStore.revokeOrReclaimPcControlLease({
          userId: ownerUserId,
          campaignId,
          sessionId,
          leaseId: leaseRace.lease.id,
          action: "reclaim",
        }),
      ]);
      expect(reclaimOutcome.ok).toBe(true);
      const [raceLeaseRow] = await db
        .select({ status: schema.gmPcControlLease.status })
        .from(schema.gmPcControlLease)
        .where(eq(schema.gmPcControlLease.id, leaseRace.lease.id));
      expect(["completed", "revoked"]).toContain(raceLeaseRow?.status);
      if (actionOutcome.isError) {
        expect(["REVISION_CONFLICT", "NO_ACTIVE_COPILOT_PC_LEASE"]).toContain(
          actionOutcome.structuredContent.errorCode,
        );
      } else {
        expect(actionOutcome.structuredContent.leaseStatus).toBe("completed");
      }

      // --- E) Revogação do grant OAuth bloqueia imediatamente mesmo com lease ainda ativa ---
      await setupLyraTurnFixture();
      await absentPcService.createAbsentPcCopilotLeaseAsGm({
        gmUserId,
        gmEmail: GM_EMAIL,
        campaignId,
        sessionId,
        rawInput: {
          combatantId: lyraHeroId,
          authorizedClientId: CLIENT_A,
          reason: "Teste revogação de grant OAuth",
          expectedRevision: await getSessionRevision(),
          idempotencyKey: "grant-oauth-revoke-1",
        },
      });
      await db
        .update(schema.gmCopilotGrant)
        .set({ revokedAt: new Date(), updatedAt: new Date() })
        .where(eq(schema.gmCopilotGrant.id, grantAId));

      const afterGrantRevoke = await absentPcTools.runGetAbsentPcTurnContext(principalA, {
        campaignId,
        sessionId,
        encounterRunId,
        combatantId: lyraHeroId,
      });
      expect(afterGrantRevoke.isError).toBe(true);
      expect(afterGrantRevoke.structuredContent.errorCode).toBe("GRANT_NOT_FOUND");
    });
  },
);
