import { describe, expect, it } from "vitest";
import { generateCharacter } from "@/lib/game/generate-character";
import { currentActor, getLegalActions } from "@/lib/rules/combat/engine";
import { createInteractiveRollsState, enqueuePendingRoll } from "@/lib/rules/interactive-rolls/core";
import type { CombatAction } from "@/lib/rules/types";
import {
  buildPublishedRevision,
  initialHeroVitals,
  startEncounterFromRevision,
} from "./engine";
import { DEFAULT_GM_PC_RESOURCE_PERMISSIONS } from "./pc-control";
import {
  assertPeerDelegatedCombatActionAuthorized,
  assertPeerDelegationNonCombatForbidden,
  authorizePeerDelegatedRollResolution,
  computePeerDelegationPermissions,
  createPeerDelegationOfferSchema,
  describeActionResourceSpend,
  evaluatePostActionPeerDelegationCompletion,
  filterLegalActionsForPeerDelegation,
  isPeerDelegatedActionPermitted,
  resolvePeerDelegationActorControl,
  respondPeerDelegationInviteSchema,
  shouldPresenceAutoRevokeGrant,
  terminatePeerDelegationSchema,
  type PeerDelegationInviteRecord,
  type PeerDelegationLeaseRecord,
} from "./peer-delegation";
import {
  computePeerDelegationSseFingerprint,
  projectEncounterForSelectedActor,
  resolveControllableActorsForPlayer,
} from "./peer-delegation-projection";
import {
  DEFAULT_GM_CAMPAIGN_SETTINGS,
  type GmEncounterDraft,
  type GmHeroMemberView,
} from "./types";

function makeTwoHeroFixture() {
  const nowIso = "2026-12-27T12:00:00.000Z";
  const fighterBase = generateCharacter({ classId: "fighter", level: 5, seed: 11 });
  const ramzaBuild = {
    ...fighterBase,
    id: "hero-ramza",
    name: "Ramza",
    ownerId: "user-jardel",
  };
  const clericBase = generateCharacter({ classId: "cleric", level: 5, seed: 22 });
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

  // Mapa com parede vertical no meio (x = 5, y = 0..9) isolando a visão de Ramza (esquerda) e Summit (direita)
  const draft: GmEncounterDraft = {
    schemaVersion: 1,
    title: "Câmara Dividida",
    objective: "Teste de delegação e percepção isolada",
    publicDescription: "Duas alas separadas por um muro de pedra.",
    mapPresetId: "blank:grid:12x10",
    mapRef: { kind: "blank", mode: "grid", width: 12, height: 10 },
    aiDifficulty: "adventurer",
    units: [
      {
        unitId: "enemy-west",
        label: "Orc Oeste",
        source: { kind: "srd", templateId: "orc" },
        team: "monsters",
        position: { x: 2, y: 2 },
        control: "auto",
      },
      {
        unitId: "enemy-east",
        label: "Goblin Leste",
        source: { kind: "srd", templateId: "orc" },
        team: "monsters",
        position: { x: 9, y: 2 },
        control: "auto",
      },
    ],
    partySpawns: [
      { x: 1, y: 2 }, // Ramza a oeste
      { x: 8, y: 2 }, // Summit a leste
    ],
  };

  const rev = buildPublishedRevision({
    encounterId: "enc-1",
    revisionNumber: 1,
    draft,
    creatures: {},
    publishedAt: nowIso,
  });

  // Insere parede completa na coluna x = 5 separando oeste e leste (formato canônico "x,y")
  rev.map.walls = Array.from({ length: 10 }, (_, y) => `5,${y}`);

  const run = startEncounterFromRevision({
    revisionId: "rev-1",
    revision: rev,
    heroes,
    seed: 2026,
  });

  // Garante posições exatas dos combatentes
  const ramza = run.combat.combatants.find((c) => c.id === "hero-ramza")!;
  const summit = run.combat.combatants.find((c) => c.id === "hero-summit")!;
  ramza.position = { x: 1, y: 2 };
  summit.position = { x: 8, y: 2 };

  // Coloca o turno atual em Summit
  const summitTurnIdx = run.combat.initiative.findIndex((i) => i.id === "hero-summit");
  run.combat.turnIndex = summitTurnIdx;

  // Ativa Fog of War individual para validar isolamento de percepção
  run.vision = {
    schemaVersion: 1,
    enabled: true,
    mode: "individual",
    ambientLight: "bright",
    lightSources: [],
    gmOverride: { forcedVisible: [], forcedHidden: [] },
    exploredByKey: {},
    stealthedUnits: {},
  };

  return { run, ramza, summit, heroes };
}

function makePeerLease(
  overrides: Partial<PeerDelegationLeaseRecord> = {},
): PeerDelegationLeaseRecord {
  const now = 1_750_000_000_000;
  const resources = overrides.allowedResources ?? {
    ...DEFAULT_GM_PC_RESOURCE_PERMISSIONS,
  };
  const perms = computePeerDelegationPermissions(resources);
  return {
    id: "peer-lease-1",
    inviteId: "peer-invite-1",
    campaignId: "camp-1",
    sessionId: "sess-1",
    encounterRunId: "run-1",
    gmHeroId: "hero-summit",
    combatantId: "hero-summit",
    heroName: "Summit",
    grantedByUserId: "user-andre",
    ownerUserId: "user-andre",
    ownerAlias: "André",
    recipientUserId: "user-jardel",
    recipientAlias: "Jardel",
    controller: "peer_player",
    grantOrigin: "voluntary_peer",
    scopeKind: "until_encounter_end",
    allowedResources: resources,
    allowedActionKinds: perms.allowedActionKinds,
    allowedResourceKinds: perms.allowedResourceKinds,
    note: "Cobre o Summit enquanto atendo a porta",
    startRound: 1,
    startTurnIndex: 0,
    maxRound: null,
    status: "active",
    terminationReason: null,
    terminatedByUserId: null,
    revision: 1,
    createdAtMs: now - 5_000,
    expiresAtMs: now + 60 * 60_000,
    revokedAtMs: null,
    completedAtMs: null,
    ...overrides,
  };
}

describe("Delegação voluntária entre colegas — Contratos de domínio, recursos e autorização", () => {
  const NOW = 1_750_000_000_000;

  it("diferencia origem voluntária da tomada de controle por ausência quanto ao retorno por presença", () => {
    expect(shouldPresenceAutoRevokeGrant("absence_takeover")).toBe(true);
    expect(shouldPresenceAutoRevokeGrant("voluntary_peer")).toBe(false);
  });

  it("valida schemas Zod estritos para oferta, resposta e encerramento", () => {
    const validOffer = createPeerDelegationOfferSchema.safeParse({
      gmHeroId: "hero-summit",
      recipientUserId: "user-jardel",
      scopeKind: "max_rounds",
      maxRoundsCount: 3,
      ttlMinutes: 45,
      inviteTtlMinutes: 10,
      allowedResources: {
        allowConsumables: false,
        allowSpellSlots: true,
        allowDailyAbilities: false,
        allowArtifactPowers: false,
      },
      expectedRevision: 4,
      idempotencyKey: "offer_1",
    });
    expect(validOffer.success).toBe(true);

    // max_rounds exige maxRoundsCount
    expect(
      createPeerDelegationOfferSchema.safeParse({
        gmHeroId: "hero-summit",
        recipientUserId: "user-jardel",
        scopeKind: "max_rounds",
        expectedRevision: 4,
        idempotencyKey: "offer_2",
      }).success,
    ).toBe(false);

    // .strict() rejeita campos extras forjados (ex.: ownerUserId)
    expect(
      createPeerDelegationOfferSchema.safeParse({
        gmHeroId: "hero-summit",
        recipientUserId: "user-jardel",
        expectedRevision: 4,
        idempotencyKey: "offer_3",
        ownerUserId: "forged",
      }).success,
    ).toBe(false);

    expect(
      respondPeerDelegationInviteSchema.safeParse({
        action: "accept",
        expectedRevision: 5,
        idempotencyKey: "acc_1",
      }).success,
    ).toBe(true);

    expect(
      terminatePeerDelegationSchema.safeParse({
        action: "reclaim",
        expectedRevision: 6,
      }).success,
    ).toBe(true);
  });

  it("aplica recorte conservador por padrão e exige permissões separadas para slots, consumíveis, usos diários e artefatos", () => {
    const { summit } = makeTwoHeroFixture();
    const conservativeLease = makePeerLease();

    // Permitidos sem extras
    expect(
      isPeerDelegatedActionPermitted(
        { type: "move", actorId: summit.id, destination: { x: 8, y: 3 } },
        summit,
        conservativeLease,
      ).ok,
    ).toBe(true);
    expect(
      isPeerDelegatedActionPermitted(
        { type: "attack", actorId: summit.id, targetId: "enemy-east" },
        summit,
        conservativeLease,
      ).ok,
    ).toBe(true);
    expect(
      isPeerDelegatedActionPermitted(
        { type: "total-defense", actorId: summit.id },
        summit,
        conservativeLease,
      ).ok,
    ).toBe(true);
    expect(
      isPeerDelegatedActionPermitted(
        { type: "aoo", actorId: summit.id, targetId: "enemy-east" },
        summit,
        conservativeLease,
      ).ok,
    ).toBe(true);
    expect(
      isPeerDelegatedActionPermitted(
        { type: "end-turn", actorId: summit.id },
        summit,
        conservativeLease,
      ).ok,
    ).toBe(true);

    // Bloqueados sem permissão explícita
    const spellAction: CombatAction = {
      type: "cast",
      actorId: summit.id,
      spellId: "bless",
    };
    const itemAction: CombatAction = {
      type: "use-item",
      actorId: summit.id,
      itemId: "potion-cure-light",
    };
    const dailyAction: CombatAction = {
      type: "turn-undead",
      actorId: summit.id,
    };
    const artifactAction: CombatAction = {
      type: "artifact-cast",
      actorId: summit.id,
      artifactInstanceId: "art-1",
      artifactPowerId: "pow-1",
      spellId: "daylight",
    };
    const swapAction: CombatAction = {
      type: "swap-weapon",
      actorId: summit.id,
      itemId: "dagger",
    };

    expect(
      isPeerDelegatedActionPermitted(spellAction, summit, conservativeLease).ok,
    ).toBe(false);
    expect(
      isPeerDelegatedActionPermitted(itemAction, summit, conservativeLease).ok,
    ).toBe(false);
    expect(
      isPeerDelegatedActionPermitted(dailyAction, summit, conservativeLease).ok,
    ).toBe(false);
    expect(
      isPeerDelegatedActionPermitted(artifactAction, summit, conservativeLease).ok,
    ).toBe(false);
    expect(
      isPeerDelegatedActionPermitted(swapAction, summit, conservativeLease).ok,
    ).toBe(false);

    // Liberando todos os 4 recursos: libera os 4, mas swap-weapon segue SEMPRE bloqueado
    const generousLease = makePeerLease({
      allowedResources: {
        allowConsumables: true,
        allowSpellSlots: true,
        allowDailyAbilities: true,
        allowArtifactPowers: true,
      },
    });
    expect(
      isPeerDelegatedActionPermitted(spellAction, summit, generousLease).ok,
    ).toBe(true);
    expect(
      isPeerDelegatedActionPermitted(itemAction, summit, generousLease).ok,
    ).toBe(true);
    expect(
      isPeerDelegatedActionPermitted(dailyAction, summit, generousLease).ok,
    ).toBe(true);
    expect(
      isPeerDelegatedActionPermitted(artifactAction, summit, generousLease).ok,
    ).toBe(true);
    expect(
      isPeerDelegatedActionPermitted(swapAction, summit, generousLease).ok,
    ).toBe(false);

    // Descrição de confirmação de gasto
    expect(describeActionResourceSpend(spellAction, summit).requiresConfirmation).toBe(true);
    expect(
      describeActionResourceSpend(
        { type: "attack", actorId: summit.id, targetId: "enemy-east" },
        summit,
      ).requiresConfirmation,
    ).toBe(false);

    // Bloqueio explícito de capacidades fora de combate (edição de ficha, loja, transferência, notas, subdelegação)
    for (const cap of [
      "sheet_edit",
      "shop",
      "transfer",
      "private_notes",
      "other_participant_data",
      "sub_delegate",
    ] as const) {
      const denied = assertPeerDelegationNonCombatForbidden(cap);
      expect(denied.authorized).toBe(false);
      expect(denied.status).toBe(403);
    }
  });

  it("resolvePeerDelegationActorControl garante exclusividade, rejeita mismatch de ator/escopo/prazo e respeita feature flag", () => {
    const { run, summit } = makeTwoHeroFixture();
    const lease = makePeerLease({
      startRound: run.combat.round,
      startTurnIndex: run.combat.turnIndex,
    });

    // Colega aceito autorizado
    const okDelegate = resolvePeerDelegationActorControl({
      featureEnabled: true,
      campaignId: "camp-1",
      sessionId: "sess-1",
      sessionPhase: "combat",
      encounterRunId: "run-1",
      combat: run.combat,
      nowMs: NOW,
      requesterUserId: "user-jardel",
      requesterRole: "player",
      intent: "combat_action",
      targetCombatant: summit,
      ownerMember: { userId: "user-andre", status: "active" },
      requesterMember: { userId: "user-jardel", role: "player", status: "active" },
      activePeerLease: lease,
    });
    expect(okDelegate.authorized).toBe(true);
    if (okDelegate.authorized) expect(okDelegate.mode).toBe("peer_delegate");

    // Dono com delegação ativa precisa clicar em "Retomar controle" (409)
    const ownerBlocked = resolvePeerDelegationActorControl({
      featureEnabled: true,
      campaignId: "camp-1",
      sessionId: "sess-1",
      sessionPhase: "combat",
      encounterRunId: "run-1",
      combat: run.combat,
      nowMs: NOW,
      requesterUserId: "user-andre",
      requesterRole: "player",
      intent: "combat_action",
      targetCombatant: summit,
      ownerMember: { userId: "user-andre", status: "active" },
      requesterMember: { userId: "user-andre", role: "player", status: "active" },
      activePeerLease: lease,
    });
    expect(ownerBlocked.authorized).toBe(false);
    if (!ownerBlocked.authorized) {
      expect(ownerBlocked.status).toBe(409);
      expect(ownerBlocked.code).toBe("DELEGATED_TO_PEER_RECLAIM_FIRST");
    }

    // Terceiro jogador (não destinatário) sempre bloqueado (403)
    const thirdBlocked = resolvePeerDelegationActorControl({
      featureEnabled: true,
      campaignId: "camp-1",
      sessionId: "sess-1",
      sessionPhase: "combat",
      encounterRunId: "run-1",
      combat: run.combat,
      nowMs: NOW,
      requesterUserId: "user-carla",
      requesterRole: "player",
      intent: "combat_action",
      targetCombatant: summit,
      ownerMember: { userId: "user-andre", status: "active" },
      requesterMember: { userId: "user-carla", role: "player", status: "active" },
      activePeerLease: lease,
    });
    expect(thirdBlocked.authorized).toBe(false);
    if (!thirdBlocked.authorized) expect(thirdBlocked.status).toBe(403);

    // Feature flag desligada: bloqueia colega, libera o dono
    const flagOffDelegate = resolvePeerDelegationActorControl({
      featureEnabled: false,
      campaignId: "camp-1",
      sessionId: "sess-1",
      sessionPhase: "combat",
      encounterRunId: "run-1",
      combat: run.combat,
      nowMs: NOW,
      requesterUserId: "user-jardel",
      requesterRole: "player",
      intent: "combat_action",
      targetCombatant: summit,
      activePeerLease: lease,
    });
    expect(flagOffDelegate.authorized).toBe(false);
    const flagOffOwner = resolvePeerDelegationActorControl({
      featureEnabled: false,
      campaignId: "camp-1",
      sessionId: "sess-1",
      sessionPhase: "combat",
      encounterRunId: "run-1",
      combat: run.combat,
      nowMs: NOW,
      requesterUserId: "user-andre",
      requesterRole: "player",
      intent: "combat_action",
      targetCombatant: summit,
      activePeerLease: lease,
    });
    expect(flagOffOwner.authorized).toBe(true);

    // TTL expirado -> 409 com shouldExpireLeaseId
    const expired = resolvePeerDelegationActorControl({
      featureEnabled: true,
      campaignId: "camp-1",
      sessionId: "sess-1",
      sessionPhase: "combat",
      encounterRunId: "run-1",
      combat: run.combat,
      nowMs: lease.expiresAtMs + 1,
      requesterUserId: "user-jardel",
      requesterRole: "player",
      intent: "combat_action",
      targetCombatant: summit,
      activePeerLease: lease,
    });
    expect(expired.authorized).toBe(false);
    if (!expired.authorized) {
      expect(expired.status).toBe(409);
      expect(expired.code).toBe("DELEGATION_EXPIRED");
      expect(expired.shouldExpireLeaseId).toBe(lease.id);
    }

    // Mismatch entre actingAsCombatantId e action.actorId -> 409 ACTING_ACTOR_MISMATCH
    const mismatch = assertPeerDelegatedCombatActionAuthorized({
      featureEnabled: true,
      campaignId: "camp-1",
      sessionId: "sess-1",
      sessionPhase: "combat",
      encounterRunId: "run-1",
      combat: run.combat,
      nowMs: NOW,
      requesterUserId: "user-jardel",
      requesterRole: "player",
      activePeerLease: lease,
      actingAsCombatantId: "hero-ramza",
      action: { type: "end-turn", actorId: "hero-summit" },
    });
    expect(mismatch.authorized).toBe(false);
    if (!mismatch.authorized) {
      expect(mismatch.code).toBe("ACTING_ACTOR_MISMATCH");
    }
  });

  it("autoriza rolagem pendente para o colega aceito e devolve ao dono sem permitir segunda rolagem", () => {
    const { run, summit } = makeTwoHeroFixture();
    const ir = createInteractiveRollsState({
      enabled: true,
      timerMode: "timed-10s",
      nowMs: NOW,
    });
    const pendingReq = enqueuePendingRoll(ir, {
      kind: "save",
      actor: summit,
      authorizedController: "player",
      dieSides: 20,
      dieCount: 1,
      bonus: 4,
      modifiers: [],
      dc: 15,
      dcVisibility: "public",
      saveType: "ref",
      title: "Reflexos contra Armadilha",
      narrative: "Summit tenta desviar",
      nowMs: NOW,
      visibility: "public",
      blocksTurnProgression: true,
      continuation: {
        kind: "combat-action-check",
        actionType: "cast",
      } as never,
    });
    const lease = makePeerLease();

    // Colega aceito pode rolar
    const delegateAuth = authorizePeerDelegatedRollResolution({
      featureEnabled: true,
      request: pendingReq,
      actorCombatant: summit,
      requesterRole: "player",
      requesterUserId: "user-jardel",
      nowMs: NOW,
      encounterRunId: "run-1",
      activePeerLease: lease,
    });
    expect(delegateAuth.ok).toBe(true);
    if (delegateAuth.ok) expect(delegateAuth.source).toBe("delegated");

    // Dono bloqueado enquanto delegação ativa
    const ownerWhileDelegated = authorizePeerDelegatedRollResolution({
      featureEnabled: true,
      request: pendingReq,
      actorCombatant: summit,
      requesterRole: "player",
      requesterUserId: "user-andre",
      nowMs: NOW,
      encounterRunId: "run-1",
      activePeerLease: lease,
    });
    expect(ownerWhileDelegated.ok).toBe(false);
    if (!ownerWhileDelegated.ok) expect(ownerWhileDelegated.status).toBe(409);

    // Após retomada (sem lease ativa), dono volta a poder rolar e ex-colega é bloqueado
    const ownerAfterReclaim = authorizePeerDelegatedRollResolution({
      featureEnabled: true,
      request: pendingReq,
      actorCombatant: summit,
      requesterRole: "player",
      requesterUserId: "user-andre",
      nowMs: NOW,
      encounterRunId: "run-1",
      activePeerLease: null,
    });
    expect(ownerAfterReclaim.ok).toBe(true);
    if (ownerAfterReclaim.ok) expect(ownerAfterReclaim.source).toBe("manual");

    const exDelegateAfterReclaim = authorizePeerDelegatedRollResolution({
      featureEnabled: true,
      request: pendingReq,
      actorCombatant: summit,
      requesterRole: "player",
      requesterUserId: "user-jardel",
      nowMs: NOW,
      encounterRunId: "run-1",
      activePeerLease: null,
    });
    expect(exDelegateAfterReclaim.ok).toBe(false);

    // Pedido já resolvido nunca aceita segunda rolagem
    const alreadyResolved = authorizePeerDelegatedRollResolution({
      featureEnabled: true,
      request: { ...pendingReq, status: "resolved" },
      actorCombatant: summit,
      requesterRole: "player",
      requesterUserId: "user-andre",
      nowMs: NOW,
      encounterRunId: "run-1",
      activePeerLease: null,
    });
    expect(alreadyResolved.ok).toBe(false);
    if (!alreadyResolved.ok) expect(alreadyResolved.code).toBe("ROLL_ALREADY_RESOLVED");

    expect(run.combat.initiative.length).toBeGreaterThan(0);
  });

  it("isola visão, alvos legais e ficha de sessão por ator sem mesclar listas e preserva ordem de iniciativa", () => {
    const { run, heroes, summit } = makeTwoHeroFixture();
    const originalInit = run.combat.initiative.map((e) => `${e.id}:${e.total}`);
    const lease = makePeerLease({
      startRound: run.combat.round,
      startTurnIndex: run.combat.turnIndex,
    });

    // Turno atual é de Summit, mas Jardel manteve seleção manual em Ramza
    const viewOnRamza = projectEncounterForSelectedActor({
      runId: "run-1",
      run,
      viewerUserId: "user-jardel",
      viewerAlias: "Jardel",
      ownHero: { heroId: "hero-ramza", heroName: "Ramza" },
      partyBuilds: heroes.map((h) => ({ ...h.build, id: h.heroId })),
      settings: DEFAULT_GM_CAMPAIGN_SETTINGS,
      paused: false,
      nowMs: NOW,
      featureEnabled: true,
      activePeerLeases: [lease],
      preferredSelectedActorId: "hero-ramza",
    });

    // Escolha manual mantida em Ramza, com destaque para "Ir para o turno de Summit"
    expect(viewOnRamza.shouldShowSelector).toBe(true);
    expect(viewOnRamza.selectedActorId).toBe("hero-ramza");
    expect(viewOnRamza.otherActorUrgency).toEqual({
      actorId: "hero-summit",
      actorName: "Summit",
      kind: "delegated",
      reason: "turn",
      label: "Ir para o turno de Summit",
    });
    // Ramza vê Orc Oeste e NÃO vê Goblin Leste (atrás da parede)
    const ramzaVisibleIds = viewOnRamza.combat!.combatants.map((c) => c.id);
    expect(ramzaVisibleIds).toContain("enemy-west");
    expect(ramzaVisibleIds).not.toContain("enemy-east");
    // Não é o turno de Ramza -> zero legalActions para Ramza
    expect(viewOnRamza.legalActions).toEqual([]);
    expect(viewOnRamza.legalTargetIds).toEqual([]);

    // Alternando manualmente para Summit
    const viewOnSummit = projectEncounterForSelectedActor({
      runId: "run-1",
      run,
      viewerUserId: "user-jardel",
      viewerAlias: "Jardel",
      ownHero: { heroId: "hero-ramza", heroName: "Ramza" },
      partyBuilds: heroes.map((h) => ({ ...h.build, id: h.heroId })),
      settings: DEFAULT_GM_CAMPAIGN_SETTINGS,
      paused: false,
      nowMs: NOW,
      featureEnabled: true,
      activePeerLeases: [lease],
      preferredSelectedActorId: "hero-summit",
    });

    expect(viewOnSummit.selectedActorId).toBe("hero-summit");
    expect(viewOnSummit.otherActorUrgency).toBeNull();
    // Summit vê Goblin Leste e NÃO vê Orc Oeste (zero mesclagem de visão ou alvos!)
    const summitVisibleIds = viewOnSummit.combat!.combatants.map((c) => c.id);
    expect(summitVisibleIds).toContain("enemy-east");
    expect(summitVisibleIds).not.toContain("enemy-west");
    expect(viewOnSummit.legalTargetIds).toContain("enemy-east");
    expect(viewOnSummit.legalTargetIds).not.toContain("enemy-west");

    // Todas as ações legais são exclusivamente de Summit e filtradas pela política conservadora (sem cast)
    expect(viewOnSummit.legalActions.length).toBeGreaterThan(0);
    expect(viewOnSummit.legalActions.every((a) => a.actorId === summit.id)).toBe(true);
    expect(viewOnSummit.legalActions.some((a) => a.type === "cast")).toBe(false);
    expect(
      filterLegalActionsForPeerDelegation(
        getLegalActions(run.combat, summit.id),
        summit,
        lease,
      ).some((a) => a.type === "cast"),
    ).toBe(false);

    // Ficha restrita de Summit trava edição/loja/transferência/notas privadas
    expect(viewOnSummit.actorSheet?.actorId).toBe("hero-summit");
    expect(viewOnSummit.actorSheet?.capabilities).toEqual({
      canEditSheet: false,
      canAccessShop: false,
      canTransferItems: false,
      canViewPrivateNotes: false,
    });

    // Ordem de iniciativa preservada integralmente
    expect(viewOnSummit.initiativeOrder.map((e) => `${e.id}:${e.total}`)).toEqual(
      originalInit,
    );
    expect(currentActor(run.combat).id).toBe("hero-summit");
  });

  it("faz fallback ao personagem próprio quando a delegação termina e muda fingerprint SSE sem vazar convites alheios", () => {
    const { run } = makeTwoHeroFixture();
    const expiredLease = makePeerLease({ expiresAtMs: NOW - 1_000 });

    const resolved = resolveControllableActorsForPlayer({
      viewerUserId: "user-jardel",
      viewerAlias: "Jardel",
      ownHero: { heroId: "hero-ramza", heroName: "Ramza" },
      activePeerLeases: [expiredLease],
      nowMs: NOW,
      encounterRunId: "run-1",
      combat: run.combat,
      paused: false,
      featureEnabled: true,
      preferredSelectedActorId: "hero-summit",
    });

    expect(resolved.shouldShowSelector).toBe(false);
    expect(resolved.selectedActorId).toBe("hero-ramza");
    expect(resolved.fellBackToOwnHero).toBe(true);

    // Fingerprint SSE opaco
    const invite: PeerDelegationInviteRecord = {
      id: "inv-1",
      campaignId: "camp-1",
      sessionId: "sess-1",
      encounterRunId: "run-1",
      gmHeroId: "hero-summit",
      combatantId: "hero-summit",
      heroName: "Summit",
      ownerUserId: "user-andre",
      ownerAlias: "André",
      recipientUserId: "user-jardel",
      recipientAlias: "Jardel",
      grantOrigin: "voluntary_peer",
      scopeKind: "until_encounter_end",
      maxRoundsCount: null,
      ttlMinutes: 60,
      allowedResources: { ...DEFAULT_GM_PC_RESOURCE_PERMISSIONS },
      note: null,
      status: "pending",
      resolutionReason: null,
      resolvedByUserId: null,
      acceptedLeaseId: null,
      createdAtMs: NOW - 1_000,
      expiresAtMs: NOW + 60_000,
      resolvedAtMs: null,
      revision: 1,
    };

    const fpJardel = computePeerDelegationSseFingerprint({
      viewerUserId: "user-jardel",
      viewerRole: "player",
      invites: [invite],
      leases: [],
      nowMs: NOW,
    });
    const fpThird = computePeerDelegationSseFingerprint({
      viewerUserId: "user-carla",
      viewerRole: "player",
      invites: [invite],
      leases: [],
      nowMs: NOW,
    });
    const fpGm = computePeerDelegationSseFingerprint({
      viewerUserId: "user-gm",
      viewerRole: "gm",
      invites: [invite],
      leases: [],
      nowMs: NOW,
    });

    // Destinatário e GM veem o convite pendente; terceiro jogador não vê
    expect(fpJardel.startsWith("1:0:")).toBe(true);
    expect(fpGm.startsWith("1:0:")).toBe(true);
    expect(fpThird.startsWith("0:0:")).toBe(true);

    // Pós-ação encerra single_turn ao mudar de turno
    const singleTurnLease = makePeerLease({ scopeKind: "single_turn" });
    const post = evaluatePostActionPeerDelegationCompletion({
      lease: singleTurnLease,
      prevRound: 1,
      prevTurnIndex: 0,
      wasPendingAoo: false,
      nextCombat: { ...run.combat, turnIndex: 1 },
    });
    expect(post).toEqual({ shouldComplete: true, reason: "turn_ended" });
  });
});
