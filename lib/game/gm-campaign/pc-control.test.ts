import { describe, expect, it } from "vitest";
import { generateCharacter } from "@/lib/game/generate-character";
import { applyAction, currentActor, getLegalActions } from "@/lib/rules/combat/engine";
import type { CombatAction } from "@/lib/rules/types";
import { isGmPcTemporaryControlEnabled } from "@/lib/server/gm-campaign/flag";
import {
  applyGmIntervention,
  buildPublishedRevision,
  buildSessionSceneState,
  initialHeroVitals,
  startEncounterFromRevision,
} from "./engine";
import {
  assertCombatActionAuthorized,
  classifyCombatAction,
  DEFAULT_CONSERVATIVE_ACTION_KINDS,
  DEFAULT_CONSERVATIVE_RESOURCE_KINDS,
  DEFAULT_GM_CAMPAIGN_ABSENCE_POLICY,
  DEFAULT_GM_MEMBER_ABSENCE_PREFERENCE,
  DEFAULT_GM_PC_RESOURCE_PERMISSIONS,
  evaluatePostActionLeaseCompletion,
  filterLegalActionsForPcLease,
  isActionPermittedByLease,
  resolveActorControl,
  type GmCampaignAbsencePolicy,
  type GmMemberAbsencePreference,
  type GmPcControlLeaseRecord,
} from "./pc-control";
import { projectSessionSnapshot } from "./projection";
import { gmCampaignSettingsSchema } from "./schemas";
import {
  DEFAULT_GM_CAMPAIGN_SETTINGS,
  type GmEncounterDraft,
  type GmHeroMemberView,
} from "./types";

function makeCombatFixture() {
  const nowIso = "2026-12-24T12:00:00.000Z";
  const fighterBase = generateCharacter({ classId: "fighter", level: 6, seed: 42 });
  const kaelBuild = {
    ...fighterBase,
    id: "hero-kael",
    name: "Kael Sintético",
    ownerId: "user-andre",
  };
  const clericBase = generateCharacter({ classId: "cleric", level: 6, seed: 84 });
  const lyraBuild = {
    ...clericBase,
    id: "hero-lyra",
    name: "Lyra Sintética",
    ownerId: "user-jardel",
  };
  const heroes: GmHeroMemberView[] = [
    {
      heroId: "hero-kael",
      userId: "user-andre",
      alias: "André",
      build: kaelBuild,
      vitals: initialHeroVitals(kaelBuild, nowIso),
    },
    {
      heroId: "hero-lyra",
      userId: "user-jardel",
      alias: "Jardel",
      build: lyraBuild,
      vitals: initialHeroVitals(lyraBuild, nowIso),
    },
  ];
  const draft: GmEncounterDraft = {
    schemaVersion: 1,
    title: "Encontro de Teste",
    objective: "Teste unitário",
    publicDescription: "Quadro vazio",
    mapPresetId: "blank:grid:12x10",
    mapRef: { kind: "blank", mode: "grid", width: 12, height: 10 },
    aiDifficulty: "adventurer",
    units: [
      {
        unitId: "construct-1",
        label: "Construto 1",
        source: { kind: "srd", templateId: "orc" },
        team: "monsters",
        position: { x: 2, y: 2 },
        control: "auto",
      },
    ],
    partySpawns: [
      { x: 1, y: 2 },
      { x: 1, y: 4 },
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
    seed: 1234,
  });
  // Posiciona turno no Kael Sintético
  const kaelTurnIdx = run.combat.initiative.findIndex((i) => i.id === "hero-kael");
  run.combat.turnIndex = kaelTurnIdx;
  const kael = run.combat.combatants.find((c) => c.id === "hero-kael")!;
  const scene = buildSessionSceneState("blank:grid:12x10", heroes, 99);
  return { run, kael, heroes, scene };
}

function makePolicy(overrides: Partial<GmCampaignAbsencePolicy> = {}): GmCampaignAbsencePolicy {
  return {
    ...DEFAULT_GM_CAMPAIGN_ABSENCE_POLICY,
    allowTemporaryControl: true,
    allowGmManual: true,
    allowLocalAi: true,
    ...overrides,
  };
}

function makeOwnerPref(
  overrides: Partial<GmMemberAbsencePreference> = {},
): GmMemberAbsencePreference {
  return {
    ...DEFAULT_GM_MEMBER_ABSENCE_PREFERENCE,
    policyVersion: 2,
    allowGmManual: true,
    allowLocalAi: true,
    resources: { ...DEFAULT_GM_PC_RESOURCE_PERMISSIONS },
    ...overrides,
  };
}

function makeLease(
  overrides: Partial<GmPcControlLeaseRecord> = {},
): GmPcControlLeaseRecord {
  const now = 1_700_000_000_000;
  return {
    id: "lease-1",
    campaignId: "camp-1",
    sessionId: "sess-1",
    encounterRunId: "run-1",
    gmHeroId: "hero-kael",
    combatantId: "hero-kael",
    ownerUserId: "user-andre",
    grantedByGmUserId: "user-gm",
    controller: "gm_manual",
    authorizedClientId: null,
    authorizedGrantId: null,
    reason: "André ausente na rodada",
    policyVersion: 2,
    scopeKind: "single_turn",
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
    createdAtMs: now - 5_000,
    expiresAtMs: now + 60_000,
    revokedAtMs: null,
    completedAtMs: null,
    ...overrides,
  };
}

describe("Fatia B — Flag fail-closed, Política de Recursos e Resolver Central de Autorização", () => {
  const NOW = 1_700_000_000_000;

  it("feature flag GM_PC_TEMPORARY_CONTROL_ENABLED falha fechada por padrão", () => {
    expect(isGmPcTemporaryControlEnabled({ GM_CAMPAIGN_ENABLED: "true" })).toBe(false);
    expect(
      isGmPcTemporaryControlEnabled({
        GM_CAMPAIGN_ENABLED: "true",
        GM_PC_TEMPORARY_CONTROL_ENABLED: "false",
      }),
    ).toBe(false);
    expect(
      isGmPcTemporaryControlEnabled({
        GM_CAMPAIGN_ENABLED: "false",
        GM_PC_TEMPORARY_CONTROL_ENABLED: "true",
      }),
    ).toBe(false);
    expect(
      isGmPcTemporaryControlEnabled({
        GM_CAMPAIGN_ENABLED: "true",
        GM_PC_TEMPORARY_CONTROL_ENABLED: "true",
      }),
    ).toBe(true);
  });

  it("classifica e bloqueia recursos permanentes/diários/cargas/troca de arma por padrão, respeitando interseção com opt-in do dono", () => {
    const { kael } = makeCombatFixture();
    const conservativePref = makeOwnerPref();
    const conservativeLease = makeLease();

    const allowedSamples: CombatAction[] = [
      { type: "move", actorId: kael.id, destination: { x: 1, y: 3 } },
      { type: "five-foot-step", actorId: kael.id, destination: { x: 1, y: 3 } },
      { type: "attack", actorId: kael.id, targetId: "construct-1" },
      { type: "total-defense", actorId: kael.id },
      { type: "aoo", actorId: kael.id },
      { type: "decline-aoo", actorId: kael.id },
      { type: "end-turn", actorId: kael.id },
    ];
    for (const act of allowedSamples) {
      expect(isActionPermittedByLease(act, kael, conservativePref, conservativeLease).ok).toBe(
        true,
      );
    }

    const forbiddenSamples: CombatAction[] = [
      { type: "use-item", actorId: kael.id, itemId: "potion-clw" },
      { type: "cast", actorId: kael.id, spellId: "magic-missile", targetId: "construct-1" },
      { type: "artifact-cast", actorId: kael.id, spellId: "heal" },
      { type: "rage", actorId: kael.id },
      { type: "smite", actorId: kael.id },
      { type: "lay-on-hands", actorId: kael.id, targetId: kael.id },
      { type: "grapple-hog-tie", actorId: kael.id, targetId: "construct-1", restraintKind: "rope" },
      { type: "swap-weapon", actorId: kael.id, drop: true },
    ];
    for (const act of forbiddenSamples) {
      expect(isActionPermittedByLease(act, kael, conservativePref, conservativeLease).ok).toBe(
        false,
      );
    }

    // Interseção estrita: mesmo que a lease liste "consumables", se o dono bloqueou consumíveis, segue proibido!
    const widenedLease = makeLease({
      allowedActionKinds: [...DEFAULT_CONSERVATIVE_ACTION_KINDS, "consumables"],
      allowedResourceKinds: ["none", "consumables"],
    });
    expect(
      isActionPermittedByLease(
        { type: "use-item", actorId: kael.id, itemId: "potion-clw" },
        kael,
        conservativePref,
        widenedLease,
      ).ok,
    ).toBe(false);

    // Somente quando dono E lease autorizam consumíveis é que use-item passa
    const optInPref = makeOwnerPref({
      resources: { ...DEFAULT_GM_PC_RESOURCE_PERMISSIONS, allowConsumables: true },
    });
    expect(
      isActionPermittedByLease(
        { type: "use-item", actorId: kael.id, itemId: "potion-clw" },
        kael,
        optInPref,
        widenedLease,
      ).ok,
    ).toBe(true);
    expect(classifyCombatAction({ type: "cast", actorId: kael.id }).resourceKind).toBe(
      "spell_slots",
    );
  });

  it("resolveActorControl valida presença, flag, TTL, fronteira de turno, policyVersion, revogação e isolamento entre jogadores", () => {
    const { run, kael } = makeCombatFixture();
    const lease = makeLease({ startRound: run.combat.round, startTurnIndex: run.combat.turnIndex });
    const baseInput = {
      featureEnabled: true,
      campaignId: "camp-1",
      sessionId: "sess-1",
      sessionPhase: "combat" as const,
      encounterRunId: "run-1",
      combat: run.combat,
      nowMs: NOW,
      requesterUserId: "user-gm",
      requesterRole: "gm" as const,
      intent: "combat_action" as const,
      targetCombatant: kael,
      campaignAbsencePolicy: makePolicy(),
      ownerMember: {
        userId: "user-andre",
        status: "active" as const,
        presenceState: "absent" as const,
        absencePreference: makeOwnerPref(),
      },
      activeLease: lease,
    };

    // Caso feliz: GM autorizado com lease válida e jogador ausente
    const ok = resolveActorControl(baseInput);
    expect(ok.authorized).toBe(true);
    if (ok.authorized) expect(ok.mode).toBe("pc_lease_gm_manual");

    // Flag desligada -> negado (fail-closed)
    expect(resolveActorControl({ ...baseInput, featureEnabled: false }).authorized).toBe(false);

    // Jogador presente (Online) -> negado + marca retorno do dono
    const onlineRes = resolveActorControl({
      ...baseInput,
      ownerMember: { ...baseInput.ownerMember, presenceState: "online" },
    });
    expect(onlineRes.authorized).toBe(false);
    if (!onlineRes.authorized) {
      expect(onlineRes.code).toBe("OWNER_RETURNED");
      expect(onlineRes.status).toBe(409);
    }

    // Presença indeterminada -> negado (409)
    const indetRes = resolveActorControl({
      ...baseInput,
      ownerMember: { ...baseInput.ownerMember, presenceState: "indeterminate" },
    });
    expect(indetRes.authorized).toBe(false);
    if (!indetRes.authorized) expect(indetRes.code).toBe("PRESENCE_INDETERMINATE");

    // TTL expirado -> negado (409)
    const expRes = resolveActorControl({ ...baseInput, nowMs: lease.expiresAtMs + 1 });
    expect(expRes.authorized).toBe(false);
    if (!expRes.authorized) expect(expRes.code).toBe("LEASE_EXPIRED");

    // Troca de policyVersion pelo dono -> negado (409)
    const polRes = resolveActorControl({
      ...baseInput,
      ownerMember: {
        ...baseInput.ownerMember,
        absencePreference: makeOwnerPref({ policyVersion: 3 }),
      },
    });
    expect(polRes.authorized).toBe(false);
    if (!polRes.authorized) expect(polRes.code).toBe("OWNER_POLICY_CHANGED");

    // Membro revogado -> negado (403)
    const revRes = resolveActorControl({
      ...baseInput,
      ownerMember: { ...baseInput.ownerMember, status: "revoked" },
    });
    expect(revRes.authorized).toBe(false);
    if (!revRes.authorized) expect(revRes.code).toBe("OWNER_MEMBER_REVOKED");

    // Outro jogador tentando agir pelo Kael -> negado (403)
    const otherPlayerRes = resolveActorControl({
      ...baseInput,
      requesterUserId: "user-jardel",
      requesterRole: "player",
    });
    expect(otherPlayerRes.authorized).toBe(false);
    if (!otherPlayerRes.authorized) expect(otherPlayerRes.code).toBe("FORBIDDEN_OTHER_PLAYER_PC");

    // O próprio dono agindo enquanto lease existia -> autorizado + sinaliza auto-revogação
    const ownerRes = resolveActorControl({
      ...baseInput,
      requesterUserId: "user-andre",
      requesterRole: "player",
    });
    expect(ownerRes.authorized).toBe(true);
    if (ownerRes.authorized) {
      expect(ownerRes.mode).toBe("owner");
      expect(ownerRes.shouldAutoRevokeLeaseId).toBe("lease-1");
    }

    // Lease de gm_manual tentando disparar IA -> negado (controller mismatch)
    const aiMismatch = resolveActorControl({ ...baseInput, intent: "ai_play_unit_turn" });
    expect(aiMismatch.authorized).toBe(false);
    if (!aiMismatch.authorized) expect(aiMismatch.code).toBe("LEASE_CONTROLLER_MISMATCH");

    // Lease copilot (P1) bloqueada em A+B+C
    const copilotRes = resolveActorControl({
      ...baseInput,
      activeLease: makeLease({
        controller: "copilot",
        startRound: run.combat.round,
        startTurnIndex: run.combat.turnIndex,
      }),
    });
    expect(copilotRes.authorized).toBe(false);
    if (!copilotRes.authorized) expect(copilotRes.code).toBe("COPILOT_PC_NOT_ENABLED");
  });

  it("assertCombatActionAuthorized filtra ações legais e evaluatePostActionLeaseCompletion encerra single_turn ao fim do turno", () => {
    const { run, kael } = makeCombatFixture();
    const legal = getLegalActions(run.combat, kael.id);
    const attackAct = legal.find((a) => a.type === "attack" && a.targetId === "construct-1");
    expect(attackAct).toBeDefined();

    const lease = makeLease({
      startRound: run.combat.round,
      startTurnIndex: run.combat.turnIndex,
    });
    const authOk = assertCombatActionAuthorized({
      featureEnabled: true,
      campaignId: "camp-1",
      sessionId: "sess-1",
      sessionPhase: "combat",
      encounterRunId: "run-1",
      combat: run.combat,
      nowMs: NOW,
      requesterUserId: "user-gm",
      requesterRole: "gm",
      campaignAbsencePolicy: makePolicy(),
      ownerMember: {
        userId: "user-andre",
        status: "active",
        presenceState: "absent",
        absencePreference: makeOwnerPref(),
      },
      activeLease: lease,
      action: attackAct!,
    });
    expect(authOk.authorized).toBe(true);

    // Após encerrar o turno, single_turn deve concluir automaticamente
    const afterEndTurn = applyAction(run.combat, { type: "end-turn", actorId: kael.id });
    const post = evaluatePostActionLeaseCompletion({
      lease,
      prevRound: run.combat.round,
      prevTurnIndex: run.combat.turnIndex,
      wasPendingAoo: false,
      nextCombat: afterEndTurn,
    });
    expect(post.shouldComplete).toBe(true);
    expect(post.reason).toBe("turn_ended");

    const filtered = filterLegalActionsForPcLease(legal, kael, makeOwnerPref(), lease);
    expect(filtered.every((a) => a.type !== "use-item" && a.type !== "swap-weapon")).toBe(true);
  });

  it("projectSessionSnapshot oculta legalActions do GM sem lease e nunca vaza absencePreference de um jogador para outro", () => {
    const { run, heroes, scene } = makeCombatFixture();
    const baseMembers = [
      {
        userId: "user-gm",
        role: "gm" as const,
        alias: "Mestre",
        heroId: null,
        heroName: null,
        heroLevel: null,
        vitals: null,
        online: true,
        presenceState: "online" as const,
        absencePreference: makeOwnerPref(),
      },
      {
        userId: "user-andre",
        role: "player" as const,
        alias: "André",
        heroId: "hero-kael",
        heroName: "Kael Sintético",
        heroLevel: 6,
        vitals: heroes[0]!.vitals,
        online: false,
        presenceState: "absent" as const,
        absencePreference: makeOwnerPref({ allowGmManual: true }),
      },
      {
        userId: "user-jardel",
        role: "player" as const,
        alias: "Jardel",
        heroId: "hero-lyra",
        heroName: "Lyra Sintética",
        heroLevel: 6,
        vitals: heroes[1]!.vitals,
        online: true,
        presenceState: "online" as const,
        absencePreference: makeOwnerPref({ allowGmManual: false, allowLocalAi: false }),
      },
    ];

    // Sem lease ativa, GM recebe legalActions vazio no turno do Kael
    const gmNoLease = projectSessionSnapshot({
      campaignId: "camp-1",
      campaignTitle: "Teste",
      sessionId: "sess-1",
      phase: "combat",
      revision: 2,
      viewerRole: "gm",
      viewerUserId: "user-gm",
      settings: { ...DEFAULT_GM_CAMPAIGN_SETTINGS, absenceControlPolicy: makePolicy() },
      pcTemporaryControlEnabled: true,
      activeRunId: "run-1",
      activePcControlLeases: [],
      members: baseMembers,
      scene,
      run,
      publishedEncounters: [],
      events: [],
      nowMs: NOW,
    });
    expect(gmNoLease.encounter?.legalActions).toEqual([]);

    // Com lease válida, GM recebe legalActions filtradas para Kael
    const lease = makeLease({
      startRound: run.combat.round,
      startTurnIndex: run.combat.turnIndex,
    });
    const gmWithLease = projectSessionSnapshot({
      campaignId: "camp-1",
      campaignTitle: "Teste",
      sessionId: "sess-1",
      phase: "combat",
      revision: 3,
      viewerRole: "gm",
      viewerUserId: "user-gm",
      settings: { ...DEFAULT_GM_CAMPAIGN_SETTINGS, absenceControlPolicy: makePolicy() },
      pcTemporaryControlEnabled: true,
      activeRunId: "run-1",
      activePcControlLeases: [lease],
      members: baseMembers,
      scene,
      run,
      publishedEncounters: [],
      events: [],
      nowMs: NOW,
    });
    expect(gmWithLease.encounter?.legalActions.length).toBeGreaterThan(0);

    // Visão do jogador Jardel: vê sua própria preferência, mas NUNCA a preferência de André!
    const jardelSnap = projectSessionSnapshot({
      campaignId: "camp-1",
      campaignTitle: "Teste",
      sessionId: "sess-1",
      phase: "combat",
      revision: 3,
      viewerRole: "player",
      viewerUserId: "user-jardel",
      settings: { ...DEFAULT_GM_CAMPAIGN_SETTINGS, absenceControlPolicy: makePolicy() },
      pcTemporaryControlEnabled: true,
      activeRunId: "run-1",
      activePcControlLeases: [lease],
      members: baseMembers,
      scene,
      run,
      publishedEncounters: [],
      events: [],
      nowMs: NOW,
    });
    const andreViewForJardel = jardelSnap.members.find((m) => m.userId === "user-andre");
    const jardelOwnView = jardelSnap.members.find((m) => m.userId === "user-jardel");
    expect(andreViewForJardel?.absencePreference).toBeUndefined();
    expect(jardelOwnView?.absencePreference).toBeDefined();
  });

  it("intervenção decline_pending_aoo resolve reação travada de forma auditável", () => {
    const { run, kael } = makeCombatFixture();
    // Força pendingAoo no Kael
    run.combat.pendingAoo = {
      reactorId: kael.id,
      moverId: "construct-1",
      from: { x: 2, y: 2 },
      reason: "movement",
      remainingPath: [{ x: 3, y: 2 }],
      remainingReactorIds: [],
      interrupted: {
        type: "move",
        actorId: "construct-1",
        destination: { x: 3, y: 2 },
        path: [
          { x: 2, y: 2 },
          { x: 3, y: 2 },
        ],
      },
      moveOpts: {},
    };
    expect(currentActor(run.combat).id).toBe(kael.id);

    const res = applyGmIntervention(
      run,
      { kind: "decline_pending_aoo", reason: "Jogador ausente sem autorização de takeover" },
      "2026-12-24T12:10:00.000Z",
    );
    expect(res.run.combat.pendingAoo).toBeUndefined();
    expect(res.summary).toContain("Recusou Ataque de Oportunidade");
  });

  it("gmCampaignSettingsSchema preserva hideSaveDcFromPlayers e rollTimerMode ao salvar políticas de ausência", () => {
    const parsed = gmCampaignSettingsSchema.parse({
      ...DEFAULT_GM_CAMPAIGN_SETTINGS,
      hideSaveDcFromPlayers: true,
      rollTimerMode: "narrative-no-deadline",
      absenceControlPolicy: {
        ...DEFAULT_GM_CAMPAIGN_ABSENCE_POLICY,
        allowTemporaryControl: true,
        allowExternalCopilot: true,
      },
    });
    expect(parsed.hideSaveDcFromPlayers).toBe(true);
    expect(parsed.rollTimerMode).toBe("narrative-no-deadline");
    expect(parsed.absenceControlPolicy?.allowExternalCopilot).toBe(true);
  });
});
