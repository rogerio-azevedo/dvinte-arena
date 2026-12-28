import { describe, expect, it } from "vitest";
import { generateCharacter } from "@/lib/game/generate-character";
import {
  buildPublishedRevision,
  initialHeroVitals,
  startEncounterFromRevision,
} from "@/lib/game/gm-campaign/engine";
import {
  DEFAULT_CONSERVATIVE_ACTION_KINDS,
  DEFAULT_CONSERVATIVE_RESOURCE_KINDS,
  DEFAULT_GM_PC_RESOURCE_PERMISSIONS,
  type GmPcControlLeaseRecord,
} from "@/lib/game/gm-campaign/pc-control";
import {
  DEFAULT_GM_CAMPAIGN_SETTINGS,
  type GmEncounterDraft,
  type GmHeroMemberView,
} from "@/lib/game/gm-campaign/types";
import { currentActor, getLegalActions } from "@/lib/rules/combat/engine";
import {
  createInteractiveRollsState,
  enqueuePendingRoll,
} from "@/lib/rules/interactive-rolls/core";
import { GmCampaignError } from "./errors";
import {
  InMemoryPeerDelegationRepository,
  isGmPeerDelegationEnabled,
  PeerDelegationService,
} from "./peer-delegation-service";

function createTestEnvironment(opts?: {
  featureEnabled?: boolean;
  startNowMs?: number;
}) {
  let currentNowMs = opts?.startNowMs ?? 1_750_000_000_000;
  let featureEnabled = opts?.featureEnabled ?? true;

  const nowIso = new Date(currentNowMs).toISOString();
  const fighterBase = generateCharacter({ classId: "fighter", level: 5, seed: 31 });
  const ramzaBuild = {
    ...fighterBase,
    id: "hero-ramza",
    name: "Ramza",
    ownerId: "user-jardel",
  };
  const clericBase = generateCharacter({ classId: "cleric", level: 5, seed: 47 });
  const summitBuild = {
    ...clericBase,
    id: "hero-summit",
    name: "Summit",
    ownerId: "user-andre",
  };

  const heroes: GmHeroMemberView[] = [
    {
      heroId: "hero-ramza",
      userId: "user-jardel",
      alias: "Jardel",
      build: ramzaBuild,
      vitals: initialHeroVitals(ramzaBuild, nowIso),
    },
    {
      heroId: "hero-summit",
      userId: "user-andre",
      alias: "André",
      build: summitBuild,
      vitals: initialHeroVitals(summitBuild, nowIso),
    },
  ];

  const draft: GmEncounterDraft = {
    schemaVersion: 1,
    title: "Pátio da Torre",
    objective: "Validar delegação temporária entre colegas",
    publicDescription: "Pátio amplo",
    mapPresetId: "blank:grid:12x10",
    mapRef: { kind: "blank", mode: "grid", width: 12, height: 10 },
    aiDifficulty: "adventurer",
    units: [
      {
        unitId: "orc-1",
        label: "Orc Sentinela",
        source: { kind: "srd", templateId: "orc" },
        team: "monsters",
        position: { x: 4, y: 2 },
        control: "auto",
      },
    ],
    partySpawns: [
      { x: 1, y: 2 }, // Ramza
      { x: 3, y: 2 }, // Summit adjacente ao Orc
    ],
  };

  const rev = buildPublishedRevision({
    encounterId: "enc-1",
    revisionNumber: 1,
    draft,
    creatures: {},
    publishedAt: nowIso,
  });

  const run = startEncounterFromRevision({
    revisionId: "rev-1",
    revision: rev,
    heroes,
    seed: 9001,
  });

  // Posiciona Summit adjacente ao Orc e força turno inicial em Summit
  const ramza = run.combat.combatants.find((c) => c.id === "hero-ramza")!;
  const summit = run.combat.combatants.find((c) => c.id === "hero-summit")!;
  const orc = run.combat.combatants.find((c) => c.id === "orc-1")!;
  ramza.position = { x: 1, y: 2 };
  summit.position = { x: 3, y: 2 };
  orc.position = { x: 4, y: 2 };
  orc.hp = 80;
  orc.maxHp = 80;
  summit.consumables = ["potion-cure-light"];

  const summitTurnIndex = run.combat.initiative.findIndex((i) => i.id === "hero-summit");
  run.combat.turnIndex = summitTurnIndex;

  const repo = new InMemoryPeerDelegationRepository();
  repo.seedMember({
    campaignId: "camp-1",
    userId: "user-gm",
    role: "gm",
    status: "active",
    alias: "Mestre",
  });
  repo.seedMember({
    campaignId: "camp-1",
    userId: "user-andre",
    role: "player",
    status: "active",
    alias: "André",
  });
  repo.seedMember({
    campaignId: "camp-1",
    userId: "user-jardel",
    role: "player",
    status: "active",
    alias: "Jardel",
  });
  repo.seedMember({
    campaignId: "camp-1",
    userId: "user-carla",
    role: "player",
    status: "active",
    alias: "Carla",
  });
  repo.seedMember({
    campaignId: "camp-1",
    userId: "user-revoked",
    role: "player",
    status: "revoked",
    alias: "ExMembro",
  });

  repo.seedHero({
    id: "hero-ramza",
    campaignId: "camp-1",
    ownerId: "user-jardel",
    name: "Ramza",
    status: "active",
    build: ramzaBuild,
  });
  repo.seedHero({
    id: "hero-summit",
    campaignId: "camp-1",
    ownerId: "user-andre",
    name: "Summit",
    status: "active",
    build: summitBuild,
  });

  repo.seedSession({
    id: "sess-1",
    campaignId: "camp-1",
    phase: "combat",
    revision: 1,
    activeRunId: "run-1",
    settings: DEFAULT_GM_CAMPAIGN_SETTINGS,
    encounterRun: {
      id: "run-1",
      status: "active",
      data: run,
    },
  });

  const service = new PeerDelegationService({
    repository: repo,
    isFeatureEnabled: () => featureEnabled,
    now: () => currentNowMs,
  });

  return {
    repo,
    service,
    advanceTimeMs(deltaMs: number) {
      currentNowMs += deltaMs;
    },
    setFeatureEnabled(enabled: boolean) {
      featureEnabled = enabled;
    },
    getNowMs() {
      return currentNowMs;
    },
  };
}

describe("PeerDelegationService — Fluxo completo, segurança, recursos, reconexão e corrida de retomada", () => {
  it("feature flag GM_PEER_DELEGATION_ENABLED falha fechada por padrão", () => {
    expect(isGmPeerDelegationEnabled({ GM_CAMPAIGN_ENABLED: "true" })).toBe(false);
    expect(
      isGmPeerDelegationEnabled({
        GM_CAMPAIGN_ENABLED: "true",
        GM_PEER_DELEGATION_ENABLED: "false",
      }),
    ).toBe(false);
    expect(
      isGmPeerDelegationEnabled({
        GM_CAMPAIGN_ENABLED: "false",
        GM_PEER_DELEGATION_ENABLED: "true",
      }),
    ).toBe(false);
    expect(
      isGmPeerDelegationEnabled({
        GM_CAMPAIGN_ENABLED: "true",
        GM_PEER_DELEGATION_ENABLED: "true",
      }),
    ).toBe(true);
  });

  it("permite delegação voluntária com ambos online e mantém ativa com a aba do dono aberta (diferente da ausência)", async () => {
    const env = createTestEnvironment();

    // Semeia também uma lease de ausência em outro herói (Ramza) para comprovar a diferença
    const absenceLease: GmPcControlLeaseRecord = {
      id: "abs-lease-1",
      campaignId: "camp-1",
      sessionId: "sess-1",
      encounterRunId: "run-1",
      gmHeroId: "hero-ramza",
      combatantId: "hero-ramza",
      ownerUserId: "user-jardel",
      grantedByGmUserId: "user-gm",
      controller: "gm_manual",
      authorizedClientId: null,
      authorizedGrantId: null,
      reason: "Ausência simulada",
      policyVersion: 1,
      scopeKind: "until_return",
      allowedActionKinds: [...DEFAULT_CONSERVATIVE_ACTION_KINDS],
      allowedResourceKinds: [...DEFAULT_CONSERVATIVE_RESOURCE_KINDS],
      aiTactic: "balanced",
      startRound: 1,
      startTurnIndex: 0,
      maxRound: null,
      status: "active",
      revocationReason: null,
      revokedByUserId: null,
      revision: 1,
      createdAtMs: env.getNowMs() - 10_000,
      expiresAtMs: env.getNowMs() + 60_000,
      revokedAtMs: null,
      completedAtMs: null,
    };
    env.repo.seedAbsenceLease(absenceLease);

    // 1) André (online) oferece Summit a Jardel (online)
    const offer = await env.service.createOffer({
      requesterUserId: "user-andre",
      campaignId: "camp-1",
      sessionId: "sess-1",
      rawInput: {
        gmHeroId: "hero-summit",
        recipientUserId: "user-jardel",
        scopeKind: "until_encounter_end",
        ttlMinutes: 60,
        inviteTtlMinutes: 5,
        allowedResources: DEFAULT_GM_PC_RESOURCE_PERMISSIONS,
        note: "Vou pegar café, minha aba continua aberta",
        expectedRevision: 1,
        idempotencyKey: "offer_1",
      },
    });
    expect(offer.revision).toBe(2);
    expect(offer.invite.status).toBe("pending");
    expect(offer.invite.grantOrigin).toBe("voluntary_peer");

    // 2) Jardel aceita o convite
    const accepted = await env.service.respondToInvite({
      requesterUserId: "user-jardel",
      campaignId: "camp-1",
      sessionId: "sess-1",
      inviteId: offer.invite.id,
      rawInput: {
        action: "accept",
        expectedRevision: 2,
        idempotencyKey: "accept_1",
      },
    });
    expect(accepted.action).toBe("accept");
    expect(accepted.revision).toBe(3);
    if (accepted.action !== "accept") throw new Error("expected accept");
    expect(accepted.lease.grantOrigin).toBe("voluntary_peer");
    expect(accepted.lease.ownerUserId).toBe("user-andre");

    // 3) Aba aberta do dono (André) envia heartbeat "active" -> delegação voluntária PERMANECE ATIVA!
    const andreHeartbeat = await env.service.recordOwnerPresenceHeartbeat({
      userId: "user-andre",
      campaignId: "camp-1",
      sessionId: "sess-1",
    });
    expect(andreHeartbeat.revokedAbsenceLeaseIds).toEqual([]);
    expect(andreHeartbeat.preservedPeerLeaseIds).toEqual([accepted.lease.id]);
    expect(
      env.repo.getPeerLeasesSnapshot().find((l) => l.id === accepted.lease.id)?.status,
    ).toBe("active");

    // 4) Já o heartbeat "active" de Jardel REVOGA automaticamente a lease de ausência (`absence_takeover`)!
    const jardelHeartbeat = await env.service.recordOwnerPresenceHeartbeat({
      userId: "user-jardel",
      campaignId: "camp-1",
      sessionId: "sess-1",
    });
    expect(jardelHeartbeat.revokedAbsenceLeaseIds).toEqual(["abs-lease-1"]);
    expect(
      env.repo.getAbsenceLeasesSnapshot().find((l) => l.id === "abs-lease-1")?.status,
    ).toBe("revoked");
  });

  it("rejeita destinatário errado, aceite duplo (sequencial e concorrente), subdelegação e conflito de controlador", async () => {
    const env = createTestEnvironment();

    // Autodelegação, delegação ao Mestre e delegação a membro revogado/externo são bloqueadas
    await expect(
      env.service.createOffer({
        requesterUserId: "user-andre",
        campaignId: "camp-1",
        sessionId: "sess-1",
        rawInput: {
          gmHeroId: "hero-summit",
          recipientUserId: "user-andre",
          expectedRevision: 1,
          idempotencyKey: "self_1",
        },
      }),
    ).rejects.toMatchObject({ status: 400 });

    await expect(
      env.service.createOffer({
        requesterUserId: "user-andre",
        campaignId: "camp-1",
        sessionId: "sess-1",
        rawInput: {
          gmHeroId: "hero-summit",
          recipientUserId: "user-gm",
          expectedRevision: 1,
          idempotencyKey: "gm_1",
        },
      }),
    ).rejects.toMatchObject({ status: 400 });

    await expect(
      env.service.createOffer({
        requesterUserId: "user-andre",
        campaignId: "camp-1",
        sessionId: "sess-1",
        rawInput: {
          gmHeroId: "hero-summit",
          recipientUserId: "user-revoked",
          expectedRevision: 1,
          idempotencyKey: "rev_1",
        },
      }),
    ).rejects.toMatchObject({ status: 403 });

    // Oferta legítima para Jardel
    const offer = await env.service.createOffer({
      requesterUserId: "user-andre",
      campaignId: "camp-1",
      sessionId: "sess-1",
      rawInput: {
        gmHeroId: "hero-summit",
        recipientUserId: "user-jardel",
        expectedRevision: 1,
        idempotencyKey: "offer_ok",
      },
    });

    // Destinatário errado (Carla, dono André, Mestre) -> 403
    for (const wrongUser of ["user-carla", "user-andre", "user-gm"]) {
      await expect(
        env.service.respondToInvite({
          requesterUserId: wrongUser,
          campaignId: "camp-1",
          sessionId: "sess-1",
          inviteId: offer.invite.id,
          rawInput: {
            action: "accept",
            expectedRevision: offer.revision,
            idempotencyKey: `wrong_${wrongUser}`,
          },
        }),
      ).rejects.toMatchObject({ status: 403 });
    }

    // Corrida de aceite duplo concorrente com chaves diferentes: exatamente 1 aceita, 1 falha 409
    const race = await Promise.allSettled([
      env.service.respondToInvite({
        requesterUserId: "user-jardel",
        campaignId: "camp-1",
        sessionId: "sess-1",
        inviteId: offer.invite.id,
        rawInput: {
          action: "accept",
          expectedRevision: offer.revision,
          idempotencyKey: "accept_race_a",
        },
      }),
      env.service.respondToInvite({
        requesterUserId: "user-jardel",
        campaignId: "camp-1",
        sessionId: "sess-1",
        inviteId: offer.invite.id,
        rawInput: {
          action: "accept",
          expectedRevision: offer.revision,
          idempotencyKey: "accept_race_b",
        },
      }),
    ]);

    const fulfilled = race.filter((r) => r.status === "fulfilled");
    const rejected = race.filter((r) => r.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect((rejected[0] as PromiseRejectedResult).reason).toBeInstanceOf(GmCampaignError);
    expect(((rejected[0] as PromiseRejectedResult).reason as GmCampaignError).status).toBe(409);

    // Aceite duplo sequencial -> 409
    const currentRev = env.repo.getSessionSnapshot("camp-1", "sess-1")!.revision;
    await expect(
      env.service.respondToInvite({
        requesterUserId: "user-jardel",
        campaignId: "camp-1",
        sessionId: "sess-1",
        inviteId: offer.invite.id,
        rawInput: {
          action: "accept",
          expectedRevision: currentRev,
          idempotencyKey: "accept_seq_dup",
        },
      }),
    ).rejects.toMatchObject({ status: 409 });

    // Subdelegação proibida: Jardel (colega aceito) tenta oferecer Summit para Carla -> 403
    await expect(
      env.service.createOffer({
        requesterUserId: "user-jardel",
        campaignId: "camp-1",
        sessionId: "sess-1",
        rawInput: {
          gmHeroId: "hero-summit",
          recipientUserId: "user-carla",
          expectedRevision: currentRev,
          idempotencyKey: "subdelegate_1",
        },
      }),
    ).rejects.toMatchObject({ status: 403 });

    // Exclusividade: dono não pode criar segunda delegação para Summit enquanto já há uma ativa -> 409
    await expect(
      env.service.createOffer({
        requesterUserId: "user-andre",
        campaignId: "camp-1",
        sessionId: "sess-1",
        rawInput: {
          gmHeroId: "hero-summit",
          recipientUserId: "user-carla",
          expectedRevision: currentRev,
          idempotencyKey: "double_offer_1",
        },
      }),
    ).rejects.toMatchObject({ status: 409 });

    // Apenas 1 lease ativa registrada no total
    expect(env.repo.getPeerLeasesSnapshot().filter((l) => l.status === "active")).toHaveLength(1);
  });

  it("impõe limites de recursos em combate, atribui log ao personagem + colega e preserva a ordem de iniciativa", async () => {
    const env = createTestEnvironment();
    const initialSnap = env.repo.getSessionSnapshot("camp-1", "sess-1")!;
    const originalInitiative = initialSnap.encounterRun!.data.combat.initiative.map(
      (i) => `${i.id}:${i.total}`,
    );

    const offer = await env.service.createOffer({
      requesterUserId: "user-andre",
      campaignId: "camp-1",
      sessionId: "sess-1",
      rawInput: {
        gmHeroId: "hero-summit",
        recipientUserId: "user-jardel",
        scopeKind: "until_encounter_end",
        allowedResources: {
          allowConsumables: false,
          allowSpellSlots: false,
          allowDailyAbilities: false,
          allowArtifactPowers: false,
        },
        expectedRevision: 1,
        idempotencyKey: "offer_res",
      },
    });
    const accepted = await env.service.respondToInvite({
      requesterUserId: "user-jardel",
      campaignId: "camp-1",
      sessionId: "sess-1",
      inviteId: offer.invite.id,
      rawInput: {
        action: "accept",
        expectedRevision: offer.revision,
        idempotencyKey: "acc_res",
      },
    });
    expect(accepted.action).toBe("accept");

    // Ações com recursos não liberados são rejeitadas com 403
    const legal = getLegalActions(
      env.repo.getSessionSnapshot("camp-1", "sess-1")!.encounterRun!.data.combat,
      "hero-summit",
    );
    const castAction = legal.find((a) => a.type === "cast");
    if (castAction) {
      await expect(
        env.service.submitCombatAction({
          requesterUserId: "user-jardel",
          campaignId: "camp-1",
          sessionId: "sess-1",
          actingAsCombatantId: "hero-summit",
          expectedRevision: accepted.revision,
          idempotencyKey: "act_cast_blocked",
          action: castAction,
        }),
      ).rejects.toMatchObject({ status: 403 });
    }

    await expect(
      env.service.submitCombatAction({
        requesterUserId: "user-jardel",
        campaignId: "camp-1",
        sessionId: "sess-1",
        actingAsCombatantId: "hero-summit",
        expectedRevision: accepted.revision,
        idempotencyKey: "act_potion_blocked",
        action: { type: "use-item", actorId: "hero-summit", itemId: "potion-cure-light" },
      }),
    ).rejects.toMatchObject({ status: 403 });

    await expect(
      env.service.submitCombatAction({
        requesterUserId: "user-jardel",
        campaignId: "camp-1",
        sessionId: "sess-1",
        actingAsCombatantId: "hero-summit",
        expectedRevision: accepted.revision,
        idempotencyKey: "act_swap_blocked",
        action: { type: "swap-weapon", actorId: "hero-summit", itemId: "dagger" },
      }),
    ).rejects.toMatchObject({ status: 403 });

    // Ação básica (ataque ou defesa total) é permitida e atribuída a Summit comandado por Jardel
    const attackOrDefense =
      legal.find((a) => a.type === "attack" && a.targetId === "orc-1") ??
      legal.find((a) => a.type === "total-defense")!;
    expect(attackOrDefense).toBeDefined();

    const acted = await env.service.submitCombatAction({
      requesterUserId: "user-jardel",
      campaignId: "camp-1",
      sessionId: "sess-1",
      actingAsCombatantId: "hero-summit",
      expectedRevision: accepted.revision,
      idempotencyKey: "act_basic_ok",
      action: attackOrDefense,
    });
    expect(acted.ok).toBe(true);
    expect(acted.mode).toBe("peer_delegate");

    // Verifica atribuição no evento público
    const events = env.repo.getEventsSnapshot("sess-1");
    const combatEvent = events.find((e) => e.kind === "combat");
    expect(combatEvent?.summary).toContain("[Delegado · Summit comandado por Jardel]");
    expect(combatEvent?.payload?.controlAttribution).toMatchObject({
      mode: "peer_player",
      grantOrigin: "voluntary_peer",
      combatantId: "hero-summit",
      ownerUserId: "user-andre",
      actingUserId: "user-jardel",
      actingUserAlias: "Jardel",
    });

    // Ordem de iniciativa preservada
    expect(acted.combat.initiative.map((i) => `${i.id}:${i.total}`)).toEqual(
      originalInitiative,
    );
  });

  it("corrida de retomada: primeira transação válida decide, obsoleta falha 409 e ação liquidada permanece no histórico", async () => {
    // Caso A: Retomada pelo dono vence a trava primeiro -> ação concorrente do colega falha 409 e NÃO executa
    {
      const env = createTestEnvironment();
      const offer = await env.service.createOffer({
        requesterUserId: "user-andre",
        campaignId: "camp-1",
        sessionId: "sess-1",
        rawInput: {
          gmHeroId: "hero-summit",
          recipientUserId: "user-jardel",
          expectedRevision: 1,
          idempotencyKey: "raceA_offer",
        },
      });
      const accepted = await env.service.respondToInvite({
        requesterUserId: "user-jardel",
        campaignId: "camp-1",
        sessionId: "sess-1",
        inviteId: offer.invite.id,
        rawInput: {
          action: "accept",
          expectedRevision: offer.revision,
          idempotencyKey: "raceA_acc",
        },
      });
      if (accepted.action !== "accept") throw new Error("expected accept");
      const revBeforeRace = accepted.revision;

      const [reclaimRes, actionRes] = await Promise.allSettled([
        env.service.terminateDelegation({
          requesterUserId: "user-andre",
          campaignId: "camp-1",
          sessionId: "sess-1",
          leaseId: accepted.lease.id,
          rawInput: {
            action: "reclaim",
            expectedRevision: revBeforeRace,
            idempotencyKey: "raceA_reclaim",
          },
          artificialDelayBeforeExecMs: 10,
        }),
        env.service.submitCombatAction({
          requesterUserId: "user-jardel",
          campaignId: "camp-1",
          sessionId: "sess-1",
          actingAsCombatantId: "hero-summit",
          expectedRevision: revBeforeRace,
          idempotencyKey: "raceA_action",
          action: { type: "end-turn", actorId: "hero-summit" },
        }),
      ]);

      expect(reclaimRes.status).toBe("fulfilled");
      expect(actionRes.status).toBe("rejected");
      expect(((actionRes as PromiseRejectedResult).reason as GmCampaignError).status).toBe(409);

      // O turno ainda está em Summit, agora sob controle exclusivo de André
      const afterSnap = env.repo.getSessionSnapshot("camp-1", "sess-1")!;
      expect(currentActor(afterSnap.encounterRun!.data.combat).id).toBe("hero-summit");
      const ownerAct = await env.service.submitCombatAction({
        requesterUserId: "user-andre",
        campaignId: "camp-1",
        sessionId: "sess-1",
        actingAsCombatantId: "hero-summit",
        expectedRevision: afterSnap.revision,
        idempotencyKey: "raceA_owner_act",
        action: { type: "total-defense", actorId: "hero-summit" },
      });
      expect(ownerAct.mode).toBe("owner");
    }

    // Caso B: Ação do colega vence a trava primeiro -> ação fica liquidada no histórico e retomada obsoleta falha 409 (ou retoma em seguida sem rollback)
    {
      const env = createTestEnvironment();
      const offer = await env.service.createOffer({
        requesterUserId: "user-andre",
        campaignId: "camp-1",
        sessionId: "sess-1",
        rawInput: {
          gmHeroId: "hero-summit",
          recipientUserId: "user-jardel",
          expectedRevision: 1,
          idempotencyKey: "raceB_offer",
        },
      });
      const accepted = await env.service.respondToInvite({
        requesterUserId: "user-jardel",
        campaignId: "camp-1",
        sessionId: "sess-1",
        inviteId: offer.invite.id,
        rawInput: {
          action: "accept",
          expectedRevision: offer.revision,
          idempotencyKey: "raceB_acc",
        },
      });
      if (accepted.action !== "accept") throw new Error("expected accept");
      const revBeforeRace = accepted.revision;

      const [actionRes, staleReclaimRes] = await Promise.allSettled([
        env.service.submitCombatAction({
          requesterUserId: "user-jardel",
          campaignId: "camp-1",
          sessionId: "sess-1",
          actingAsCombatantId: "hero-summit",
          expectedRevision: revBeforeRace,
          idempotencyKey: "raceB_action",
          action: { type: "total-defense", actorId: "hero-summit" },
          artificialDelayBeforeExecMs: 10,
        }),
        env.service.terminateDelegation({
          requesterUserId: "user-andre",
          campaignId: "camp-1",
          sessionId: "sess-1",
          leaseId: accepted.lease.id,
          rawInput: {
            action: "reclaim",
            expectedRevision: revBeforeRace,
            idempotencyKey: "raceB_reclaim_stale",
          },
        }),
      ]);

      expect(actionRes.status).toBe("fulfilled");
      expect(staleReclaimRes.status).toBe("rejected");
      expect(
        ((staleReclaimRes as PromiseRejectedResult).reason as GmCampaignError).status,
      ).toBe(409);

      // Ação liquidada permanece preservada após o dono retomar com a revisão atualizada
      const revAfterAction = env.repo.getSessionSnapshot("camp-1", "sess-1")!.revision;
      await env.service.terminateDelegation({
        requesterUserId: "user-andre",
        campaignId: "camp-1",
        sessionId: "sess-1",
        leaseId: accepted.lease.id,
        rawInput: {
          action: "reclaim",
          expectedRevision: revAfterAction,
          idempotencyKey: "raceB_reclaim_fresh",
        },
      });

      const events = env.repo.getEventsSnapshot("sess-1");
      expect(
        events.some(
          (e) =>
            e.kind === "combat" &&
            e.summary.includes("[Delegado · Summit comandado por Jardel]"),
        ),
      ).toBe(true);
    }
  });

  it("devolve rolagem pendente ao dono na retomada sem permitir segunda rolagem para o mesmo pedido", async () => {
    const env = createTestEnvironment();
    const sess = env.repo.getSessionSnapshot("camp-1", "sess-1")!;
    const ir = createInteractiveRollsState({
      enabled: true,
      timerMode: "timed-10s",
      nowMs: env.getNowMs(),
    });
    const summitCombatant = sess.encounterRun!.data.combat.combatants.find(
      (c) => c.id === "hero-summit",
    )!;
    const rollReq = enqueuePendingRoll(ir, {
      kind: "initiative",
      actor: summitCombatant,
      authorizedController: "player",
      dieSides: 20,
      dieCount: 1,
      bonus: 2,
      modifiers: [],
      dcVisibility: "hidden",
      title: "Iniciativa de Summit",
      narrative: "Summit prepara sua iniciativa",
      nowMs: env.getNowMs(),
      visibility: "public",
      blocksTurnProgression: true,
      continuation: {
        kind: "initiative-entry",
        combatantId: "hero-summit",
        initiativeBonus: 2,
        dexScore: 14,
      },
    });
    ir.initiativeRolls = {
      "hero-summit": {
        combatantId: "hero-summit",
        name: "Summit",
        team: "party",
        ownerId: "user-andre",
        bonus: 2,
        dexScore: 14,
        status: "pending",
        rollRequestId: rollReq.id,
      },
    };
    sess.encounterRun!.data.combat.interactiveRolls = ir;
    env.repo.seedSession(sess);

    // Delega Summit para Jardel
    const offer = await env.service.createOffer({
      requesterUserId: "user-andre",
      campaignId: "camp-1",
      sessionId: "sess-1",
      rawInput: {
        gmHeroId: "hero-summit",
        recipientUserId: "user-jardel",
        expectedRevision: 1,
        idempotencyKey: "roll_offer",
      },
    });
    const accepted = await env.service.respondToInvite({
      requesterUserId: "user-jardel",
      campaignId: "camp-1",
      sessionId: "sess-1",
      inviteId: offer.invite.id,
      rawInput: {
        action: "accept",
        expectedRevision: offer.revision,
        idempotencyKey: "roll_acc",
      },
    });
    if (accepted.action !== "accept") throw new Error("expected accept");

    // Enquanto delegado, dono não pode resolver a rolagem (409)
    await expect(
      env.service.resolvePendingRoll({
        requesterUserId: "user-andre",
        campaignId: "camp-1",
        sessionId: "sess-1",
        rollRequestId: rollReq.id,
        expectedRevision: accepted.revision,
        idempotencyKey: "owner_roll_blocked",
      }),
    ).rejects.toMatchObject({ status: 409 });

    // Avança 6s e dono retoma controle antes da rolagem -> prazo é renovado e rolagem volta ao dono
    env.advanceTimeMs(6_000);
    const reclaimed = await env.service.terminateDelegation({
      requesterUserId: "user-andre",
      campaignId: "camp-1",
      sessionId: "sess-1",
      leaseId: accepted.lease.id,
      rawInput: {
        action: "reclaim",
        expectedRevision: accepted.revision,
        idempotencyKey: "roll_reclaim",
      },
    });

    // Ex-colega bloqueado (403)
    await expect(
      env.service.resolvePendingRoll({
        requesterUserId: "user-jardel",
        campaignId: "camp-1",
        sessionId: "sess-1",
        rollRequestId: rollReq.id,
        expectedRevision: reclaimed.revision,
        idempotencyKey: "ex_delegate_roll_blocked",
      }),
    ).rejects.toMatchObject({ status: 403 });

    // Dono resolve a rolagem pendente com sucesso
    const resolved = await env.service.resolvePendingRoll({
      requesterUserId: "user-andre",
      campaignId: "camp-1",
      sessionId: "sess-1",
      rollRequestId: rollReq.id,
      expectedRevision: reclaimed.revision,
      idempotencyKey: "owner_roll_ok",
    });
    expect(resolved.ok).toBe(true);
    expect(resolved.source).toBe("manual");

    // Segunda rolagem para o mesmo pedido com nova idempotencyKey é rejeitada (409)
    await expect(
      env.service.resolvePendingRoll({
        requesterUserId: "user-andre",
        campaignId: "camp-1",
        sessionId: "sess-1",
        rollRequestId: rollReq.id,
        expectedRevision: resolved.revision,
        idempotencyKey: "owner_roll_duplicate",
      }),
    ).rejects.toMatchObject({ status: 409 });
  });

  it("suporta devolução pelo colega, revogação pelo Mestre, expiração, rollback fail-closed e sincronização de recarga/múltiplas abas", async () => {
    const env = createTestEnvironment();

    // Oferta -> Aceite -> Devolução pelo colega
    const offer1 = await env.service.createOffer({
      requesterUserId: "user-andre",
      campaignId: "camp-1",
      sessionId: "sess-1",
      rawInput: {
        gmHeroId: "hero-summit",
        recipientUserId: "user-jardel",
        ttlMinutes: 15,
        expectedRevision: 1,
        idempotencyKey: "o1",
      },
    });
    const fpBeforeAccept = (
      await env.service.getPlayerSessionView({
        viewerUserId: "user-jardel",
        campaignId: "camp-1",
        sessionId: "sess-1",
      })
    ).sseFingerprint;

    const acc1 = await env.service.respondToInvite({
      requesterUserId: "user-jardel",
      campaignId: "camp-1",
      sessionId: "sess-1",
      inviteId: offer1.invite.id,
      rawInput: {
        action: "accept",
        expectedRevision: offer1.revision,
        idempotencyKey: "a1",
      },
    });
    if (acc1.action !== "accept") throw new Error("expected accept");

    // Reconexão / segunda aba do colega e aba do dono observam o mesmo estado e novo SSE fingerprint
    const tab1 = await env.service.getPlayerSessionView({
      viewerUserId: "user-jardel",
      campaignId: "camp-1",
      sessionId: "sess-1",
      preferredSelectedActorId: "hero-summit",
    });
    const tab2 = await env.service.getPlayerSessionView({
      viewerUserId: "user-jardel",
      campaignId: "camp-1",
      sessionId: "sess-1",
      preferredSelectedActorId: "hero-summit",
    });
    expect(tab1.sseFingerprint).not.toBe(fpBeforeAccept);
    expect(tab1.sseFingerprint).toBe(tab2.sseFingerprint);
    expect(tab1.encounterView?.shouldShowSelector).toBe(true);
    expect(tab1.encounterView?.selectedActorId).toBe("hero-summit");

    // Colega devolve o controle
    const returned = await env.service.terminateDelegation({
      requesterUserId: "user-jardel",
      campaignId: "camp-1",
      sessionId: "sess-1",
      leaseId: acc1.lease.id,
      rawInput: {
        action: "return",
        expectedRevision: acc1.revision,
        idempotencyKey: "ret_1",
      },
    });
    expect(returned.terminationReason).toBe("delegate_returned");

    // Recarga após devolução volta automaticamente para Ramza e oculta o seletor
    const afterReturnView = await env.service.getPlayerSessionView({
      viewerUserId: "user-jardel",
      campaignId: "camp-1",
      sessionId: "sess-1",
      preferredSelectedActorId: "hero-summit",
    });
    expect(afterReturnView.encounterView?.shouldShowSelector).toBe(false);
    expect(afterReturnView.encounterView?.selectedActorId).toBe("hero-ramza");
    expect(afterReturnView.encounterView?.fellBackToOwnHero).toBe(true);

    // Nova oferta -> Aceite -> Revogação pelo Mestre
    const offer2 = await env.service.createOffer({
      requesterUserId: "user-andre",
      campaignId: "camp-1",
      sessionId: "sess-1",
      rawInput: {
        gmHeroId: "hero-summit",
        recipientUserId: "user-jardel",
        ttlMinutes: 10,
        expectedRevision: returned.revision,
        idempotencyKey: "o2",
      },
    });
    const acc2 = await env.service.respondToInvite({
      requesterUserId: "user-jardel",
      campaignId: "camp-1",
      sessionId: "sess-1",
      inviteId: offer2.invite.id,
      rawInput: {
        action: "accept",
        expectedRevision: offer2.revision,
        idempotencyKey: "a2",
      },
    });
    if (acc2.action !== "accept") throw new Error("expected accept");

    const gmRevoked = await env.service.terminateDelegation({
      requesterUserId: "user-gm",
      campaignId: "camp-1",
      sessionId: "sess-1",
      leaseId: acc2.lease.id,
      rawInput: {
        action: "revoke",
        expectedRevision: acc2.revision,
        idempotencyKey: "gm_rev_1",
      },
    });
    expect(gmRevoked.terminationReason).toBe("gm_revoked");

    // Nova oferta -> Aceite -> Kill-switch desligado bloqueia colega, mas permite dono retomar!
    const offer3 = await env.service.createOffer({
      requesterUserId: "user-andre",
      campaignId: "camp-1",
      sessionId: "sess-1",
      rawInput: {
        gmHeroId: "hero-summit",
        recipientUserId: "user-jardel",
        ttlMinutes: 10,
        expectedRevision: gmRevoked.revision,
        idempotencyKey: "o3",
      },
    });
    const acc3 = await env.service.respondToInvite({
      requesterUserId: "user-jardel",
      campaignId: "camp-1",
      sessionId: "sess-1",
      inviteId: offer3.invite.id,
      rawInput: {
        action: "accept",
        expectedRevision: offer3.revision,
        idempotencyKey: "a3",
      },
    });
    if (acc3.action !== "accept") throw new Error("expected accept");

    env.setFeatureEnabled(false);
    await expect(
      env.service.submitCombatAction({
        requesterUserId: "user-jardel",
        campaignId: "camp-1",
        sessionId: "sess-1",
        actingAsCombatantId: "hero-summit",
        expectedRevision: acc3.revision,
        idempotencyKey: "flag_off_act",
        action: { type: "end-turn", actorId: "hero-summit" },
      }),
    ).rejects.toMatchObject({ status: 403 });

    const safeReclaim = await env.service.terminateDelegation({
      requesterUserId: "user-andre",
      campaignId: "camp-1",
      sessionId: "sess-1",
      leaseId: acc3.lease.id,
      rawInput: {
        action: "reclaim",
        expectedRevision: acc3.revision,
        idempotencyKey: "flag_off_reclaim",
      },
    });
    expect(safeReclaim.terminationReason).toBe("owner_reclaimed");

    // Reativa flag e testa expiração de TTL
    env.setFeatureEnabled(true);
    const offer4 = await env.service.createOffer({
      requesterUserId: "user-andre",
      campaignId: "camp-1",
      sessionId: "sess-1",
      rawInput: {
        gmHeroId: "hero-summit",
        recipientUserId: "user-jardel",
        ttlMinutes: 5,
        expectedRevision: safeReclaim.revision,
        idempotencyKey: "o4",
      },
    });
    const acc4 = await env.service.respondToInvite({
      requesterUserId: "user-jardel",
      campaignId: "camp-1",
      sessionId: "sess-1",
      inviteId: offer4.invite.id,
      rawInput: {
        action: "accept",
        expectedRevision: offer4.revision,
        idempotencyKey: "a4",
      },
    });
    if (acc4.action !== "accept") throw new Error("expected accept");

    env.advanceTimeMs(6 * 60_000);
    await expect(
      env.service.submitCombatAction({
        requesterUserId: "user-jardel",
        campaignId: "camp-1",
        sessionId: "sess-1",
        actingAsCombatantId: "hero-summit",
        expectedRevision: acc4.revision,
        idempotencyKey: "expired_act",
        action: { type: "end-turn", actorId: "hero-summit" },
      }),
    ).rejects.toMatchObject({ status: 409 });
  });

  it("encerra automaticamente escopo single_turn ao fim do turno e recusa de convite/cancelamento respeitam papéis", async () => {
    const env = createTestEnvironment();

    // Oferta 1 recusada pelo destinatário -> não pode ser aceita depois
    const offerDecline = await env.service.createOffer({
      requesterUserId: "user-andre",
      campaignId: "camp-1",
      sessionId: "sess-1",
      rawInput: {
        gmHeroId: "hero-summit",
        recipientUserId: "user-jardel",
        scopeKind: "single_turn",
        expectedRevision: 1,
        idempotencyKey: "od_1",
      },
    });
    const declined = await env.service.respondToInvite({
      requesterUserId: "user-jardel",
      campaignId: "camp-1",
      sessionId: "sess-1",
      inviteId: offerDecline.invite.id,
      rawInput: {
        action: "decline",
        expectedRevision: offerDecline.revision,
        idempotencyKey: "od_dec",
      },
    });
    expect(declined.invite.status).toBe("declined");

    await expect(
      env.service.respondToInvite({
        requesterUserId: "user-jardel",
        campaignId: "camp-1",
        sessionId: "sess-1",
        inviteId: offerDecline.invite.id,
        rawInput: {
          action: "accept",
          expectedRevision: declined.revision,
          idempotencyKey: "od_acc_after_dec",
        },
      }),
    ).rejects.toMatchObject({ status: 409 });

    // Oferta 2 com escopo single_turn -> aceita -> colega encerra o turno -> delegação completa automaticamente
    const offerSingle = await env.service.createOffer({
      requesterUserId: "user-andre",
      campaignId: "camp-1",
      sessionId: "sess-1",
      rawInput: {
        gmHeroId: "hero-summit",
        recipientUserId: "user-jardel",
        scopeKind: "single_turn",
        expectedRevision: declined.revision,
        idempotencyKey: "os_1",
      },
    });
    const accSingle = await env.service.respondToInvite({
      requesterUserId: "user-jardel",
      campaignId: "camp-1",
      sessionId: "sess-1",
      inviteId: offerSingle.invite.id,
      rawInput: {
        action: "accept",
        expectedRevision: offerSingle.revision,
        idempotencyKey: "os_acc",
      },
    });
    if (accSingle.action !== "accept") throw new Error("expected accept");

    const ended = await env.service.submitCombatAction({
      requesterUserId: "user-jardel",
      campaignId: "camp-1",
      sessionId: "sess-1",
      actingAsCombatantId: "hero-summit",
      expectedRevision: accSingle.revision,
      idempotencyKey: "os_end_turn",
      action: { type: "end-turn", actorId: "hero-summit" },
    });
    expect(ended.completedDelegationReason).toBe("turn_ended");
    expect(
      env.repo.getPeerLeasesSnapshot().find((l) => l.id === accSingle.lease.id)?.status,
    ).toBe("completed");
  });
});
