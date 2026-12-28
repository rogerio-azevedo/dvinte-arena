import { describe, expect, it } from "vitest";
import { generateCharacter } from "@/lib/game/generate-character";
import { currentActor } from "@/lib/rules/combat/engine";
import {
  buildPublishedRevision,
  buildSessionSceneState,
  initialHeroVitals,
  reconcileSessionSceneParty,
  reinforceHeroIntoCombat,
  startEncounterFromRevision,
} from "./engine";
import {
  DEFAULT_CONSERVATIVE_ACTION_KINDS,
  DEFAULT_CONSERVATIVE_RESOURCE_KINDS,
  DEFAULT_GM_CAMPAIGN_ABSENCE_POLICY,
  DEFAULT_GM_MEMBER_ABSENCE_PREFERENCE,
  DEFAULT_GM_PC_RESOURCE_PERMISSIONS,
  resolveActorControl,
  type GmCampaignAbsencePolicy,
  type GmMemberAbsencePreference,
  type GmPcControlLeaseRecord,
} from "./pc-control";
import { projectSessionSnapshot } from "./projection";
import {
  computeSessionSettlementPreview,
  filterEffectiveSessionHeroes,
  hasSameHeroIdSet,
  validateSessionCoverageConsent,
  type GmCampaignAbsenceRewardPolicy,
  type GmSessionParticipationRecord,
} from "./session-participation";
import {
  DEFAULT_GM_CAMPAIGN_SETTINGS,
  type GmEncounterDraft,
  type GmHeroMemberView,
} from "./types";

function makeFixture() {
  const nowIso = "2026-12-27T12:00:00.000Z";
  const kaelBuild = {
    ...generateCharacter({ classId: "fighter", level: 6, seed: 101 }),
    id: "hero-kael",
    name: "Kael Sintético",
    ownerId: "user-andre",
  };
  const lyraBuild = {
    ...generateCharacter({ classId: "cleric", level: 6, seed: 202 }),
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
    title: "Patrulha da Ponte",
    objective: "Validar formação efetiva e reforço",
    publicDescription: "Quadro tático",
    mapPresetId: "blank:grid:12x10",
    mapRef: { kind: "blank", mode: "grid", width: 12, height: 10 },
    aiDifficulty: "adventurer",
    units: [
      {
        unitId: "orc-1",
        label: "Orc 1",
        source: { kind: "srd", templateId: "orc" },
        team: "monsters",
        position: { x: 8, y: 4 },
        control: "auto",
      },
    ],
    partySpawns: [
      { x: 1, y: 2 },
      { x: 1, y: 5 },
    ],
  };
  const rev = buildPublishedRevision({
    encounterId: "enc-1",
    revisionNumber: 1,
    draft,
    creatures: {},
    publishedAt: nowIso,
  });
  return { nowIso, heroes, rev };
}

function makeParticipation(
  overrides: Partial<GmSessionParticipationRecord> = {},
): GmSessionParticipationRecord {
  return {
    sessionId: "sess-1",
    campaignId: "camp-1",
    gmHeroId: "hero-kael",
    ownerUserId: "user-andre",
    mode: "available",
    deferredAfterRunId: null,
    coverageController: null,
    coverageAiTactic: null,
    coverageAllowedResources: null,
    coveragePolicyVersion: null,
    wasEverExcluded: false,
    wasEverCovered: false,
    reason: "",
    decidedByUserId: "user-gm",
    decidedAtMs: 1_700_000_000_000,
    lateArrivalDetectedAtMs: null,
    lateArrivalAcknowledgedAtMs: null,
    rejoinedAtMs: null,
    revision: 1,
    ...overrides,
  };
}

function makePolicy(
  overrides: Partial<GmCampaignAbsencePolicy> = {},
): GmCampaignAbsencePolicy {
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
    grantOrigin: "punctual_absence",
    controller: "gm_manual",
    authorizedClientId: null,
    authorizedGrantId: null,
    reason: "Cobertura",
    policyVersion: 2,
    scopeKind: "until_encounter_end",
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

describe("Participação na sessão e ausência total (Domínio — Implementação A)", () => {
  const NOW = 1_700_000_000_000;

  it("filtra a lista efetiva separando disponíveis, excluídos e cobertos sem alterar os heróis originais", () => {
    const { heroes } = makeFixture();
    const map = new Map<string, GmSessionParticipationRecord>([
      ["hero-kael", makeParticipation({ mode: "absent_excluded", wasEverExcluded: true })],
      [
        "hero-lyra",
        makeParticipation({
          gmHeroId: "hero-lyra",
          ownerUserId: "user-jardel",
          mode: "absent_covered",
          coverageController: "game_ai",
          wasEverCovered: true,
        }),
      ],
    ]);
    const filtered = filterEffectiveSessionHeroes(heroes, map);
    expect(filtered.effectiveHeroes.map((h) => h.heroId)).toEqual(["hero-lyra"]);
    expect(filtered.excludedHeroes.map((h) => h.heroId)).toEqual(["hero-kael"]);
    expect(filtered.coveredHeroes.map((h) => h.heroId)).toEqual(["hero-lyra"]);
    expect(hasSameHeroIdSet(["hero-kael"], ["hero-kael"])).toBe(true);
    expect(hasSameHeroIdSet(["hero-kael"], [])).toBe(false);
    expect(hasSameHeroIdSet([], undefined)).toBe(true);
  });

  it("valida consentimento prévio e teto de recursos para cobertura de sessão (fail-closed)", () => {
    const deniedFlag = validateSessionCoverageConsent({
      featureEnabled: false,
      campaignPolicy: makePolicy(),
      ownerPref: makeOwnerPref(),
      ownerAlias: "André",
      controller: "gm_manual",
    });
    expect(deniedFlag.ok).toBe(false);
    if (!deniedFlag.ok) expect(deniedFlag.status).toBe(503);

    const deniedOptIn = validateSessionCoverageConsent({
      featureEnabled: true,
      campaignPolicy: makePolicy(),
      ownerPref: makeOwnerPref({ allowLocalAi: false }),
      ownerAlias: "André",
      controller: "game_ai",
    });
    expect(deniedOptIn.ok).toBe(false);
    if (!deniedOptIn.ok) expect(deniedOptIn.code).toBe("OWNER_AI_OPT_IN_REQUIRED");

    const deniedResources = validateSessionCoverageConsent({
      featureEnabled: true,
      campaignPolicy: makePolicy(),
      ownerPref: makeOwnerPref(),
      ownerAlias: "André",
      controller: "gm_manual",
      requestedResources: {
        ...DEFAULT_GM_PC_RESOURCE_PERMISSIONS,
        allowSpellSlots: true,
      },
    });
    expect(deniedResources.ok).toBe(false);
    if (!deniedResources.ok) expect(deniedResources.code).toBe("OWNER_RESOURCES_EXCEEDED");

    const allowed = validateSessionCoverageConsent({
      featureEnabled: true,
      campaignPolicy: makePolicy(),
      ownerPref: makeOwnerPref({
        resources: { ...DEFAULT_GM_PC_RESOURCE_PERMISSIONS, allowConsumables: true },
      }),
      ownerAlias: "André",
      controller: "gm_manual",
      requestedResources: {
        ...DEFAULT_GM_PC_RESOURCE_PERMISSIONS,
        allowConsumables: true,
      },
    });
    expect(allowed.ok).toBe(true);
    if (allowed.ok) expect(allowed.effectiveResources.allowConsumables).toBe(true);
  });

  it("diferencia presença conforme a origem da concessão: pontual exige absent; ausência total tolera indeterminate mas revoga em online", () => {
    const { heroes, rev } = makeFixture();
    const run = startEncounterFromRevision({
      revisionId: "rev-1",
      revision: rev,
      heroes,
      seed: 123,
    });
    const kael = run.combat.combatants.find((c) => c.id === "hero-kael")!;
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
    };

    // Pontual + indeterminate -> bloqueado!
    const punctualIndet = resolveActorControl({
      ...baseInput,
      ownerMember: {
        userId: "user-andre",
        status: "active",
        presenceState: "indeterminate",
        absencePreference: makeOwnerPref(),
      },
      activeLease: makeLease({ grantOrigin: "punctual_absence" }),
    });
    expect(punctualIndet.authorized).toBe(false);
    if (!punctualIndet.authorized) expect(punctualIndet.code).toBe("PRESENCE_INDETERMINATE");

    // Ausência total com cobertura + indeterminate -> autorizado (janela inicial da sessão)
    const totalIndet = resolveActorControl({
      ...baseInput,
      ownerMember: {
        userId: "user-andre",
        status: "active",
        presenceState: "indeterminate",
        absencePreference: makeOwnerPref(),
      },
      activeLease: makeLease({ grantOrigin: "session_total_absence" }),
    });
    expect(totalIndet.authorized).toBe(true);

    // Ausência total com cobertura + online -> revogado imediatamente (owner_returned)!
    const totalOnline = resolveActorControl({
      ...baseInput,
      ownerMember: {
        userId: "user-andre",
        status: "active",
        presenceState: "online",
        absencePreference: makeOwnerPref(),
      },
      activeLease: makeLease({ grantOrigin: "session_total_absence" }),
    });
    expect(totalOnline.authorized).toBe(false);
    if (!totalOnline.authorized) {
      expect(totalOnline.code).toBe("OWNER_RETURNED");
      expect(totalOnline.shouldRevokeReason).toBe("owner_returned");
    }

    // Origens reservadas para fatias B e C falham fechadas na fatia A
    const peerRes = resolveActorControl({
      ...baseInput,
      ownerMember: {
        userId: "user-andre",
        status: "active",
        presenceState: "absent",
        absencePreference: makeOwnerPref(),
      },
      activeLease: makeLease({ grantOrigin: "voluntary_peer" }),
    });
    expect(peerRes.authorized).toBe(false);
    if (!peerRes.authorized) expect(peerRes.code).toBe("VOLUNTARY_PEER_NOT_INTEGRATED");
  });

  it("calcula destino de recompensas por participação e exige confirmação quando a campanha não tem regra configurada", () => {
    const heroesMeta = [
      { heroId: "h1", heroName: "Lyra", ownerUserId: "u1", ownerAlias: "Jardel" },
      { heroId: "h2", heroName: "Kael", ownerUserId: "u2", ownerAlias: "André" },
      { heroId: "h3", heroName: "Bram", ownerUserId: "u3", ownerAlias: "Caio" },
      { heroId: "h4", heroName: "Nyx", ownerUserId: "u4", ownerAlias: "Bia" },
    ];
    const partMap = new Map<string, GmSessionParticipationRecord>([
      ["h2", makeParticipation({ gmHeroId: "h2", ownerUserId: "u2", mode: "absent_excluded", wasEverExcluded: true })],
      [
        "h3",
        makeParticipation({
          gmHeroId: "h3",
          ownerUserId: "u3",
          mode: "absent_covered",
          coverageController: "game_ai",
          wasEverCovered: true,
        }),
      ],
      [
        "h4",
        makeParticipation({
          gmHeroId: "h4",
          ownerUserId: "u4",
          mode: "available",
          wasEverExcluded: true,
          rejoinedAtMs: NOW,
        }),
      ],
    ]);

    const unconfigured = computeSessionSettlementPreview({
      heroes: heroesMeta,
      participationByHeroId: partMap,
      xpEach: 600,
      goldGpEach: 100,
      campaignPolicy: null,
    });
    expect(unconfigured.hasNonStandardParticipants).toBe(true);
    expect(unconfigured.requiresPolicyConfirmation).toBe(true);

    const policy: GmCampaignAbsenceRewardPolicy = {
      excludedXp: "none",
      excludedLoot: "none",
      coveredXp: "full",
      coveredLoot: "gold_only",
      lateJoinXp: "half",
      lateJoinLoot: "gold_only",
    };
    const configured = computeSessionSettlementPreview({
      heroes: heroesMeta,
      participationByHeroId: partMap,
      xpEach: 600,
      goldGpEach: 100,
      campaignPolicy: policy,
    });
    expect(configured.requiresPolicyConfirmation).toBe(false);
    const byId = new Map(configured.distribution.entries.map((e) => [e.heroId, e]));
    expect(byId.get("h1")).toMatchObject({ xpAwarded: 600, goldGpAwarded: 100, receivesItems: true, excluded: false });
    expect(byId.get("h2")).toMatchObject({ xpAwarded: 0, goldGpAwarded: 0, receivesItems: false, excluded: true });
    expect(byId.get("h3")).toMatchObject({ xpAwarded: 600, goldGpAwarded: 100, receivesItems: false, excluded: false });
    expect(byId.get("h4")).toMatchObject({ xpAwarded: 300, goldGpAwarded: 100, receivesItems: false, excluded: false });
  });

  it("reconcilia formação da cena e insere reforço tardio em combate preservando o turno atual", () => {
    const { heroes, rev, nowIso } = makeFixture();
    const onlyLyra = [heroes[1]!];

    const sceneOnlyLyra = buildSessionSceneState("blank:grid:12x10", onlyLyra, 55);
    expect(sceneOnlyLyra.sceneState.party.map((h) => h.id)).toEqual(["hero-lyra"]);

    // Reinclusão segura na cena posiciona Kael sem mover Lyra
    const lyraPosBefore = { ...sceneOnlyLyra.sceneState.placements["hero-lyra"]!.position };
    const sceneRejoined = reconcileSessionSceneParty(sceneOnlyLyra, heroes);
    expect(sceneRejoined.sceneState.party.map((h) => h.id)).toEqual(["hero-kael", "hero-lyra"]);
    expect(sceneRejoined.sceneState.placements["hero-lyra"]!.position).toEqual(lyraPosBefore);
    expect(sceneRejoined.sceneState.placements["hero-kael"]).toBeDefined();

    // Reforço explícito durante combate preserva ator atual da iniciativa
    const run = startEncounterFromRevision({
      revisionId: "rev-1",
      revision: rev,
      heroes: onlyLyra,
      seed: 777,
    });
    const activeBefore = currentActor(run.combat).id;
    const reinforced = reinforceHeroIntoCombat({
      run,
      hero: heroes[0]!,
      reason: "Chegada tardia de André",
      nowIso,
    });
    expect(reinforced.run.combat.combatants.some((c) => c.id === "hero-kael")).toBe(true);
    expect(currentActor(reinforced.run.combat).id).toBe(activeBefore);
    expect(reinforced.combatant.ownerId).toBe("user-andre");
  });

  it("projeta participação sem vazar recursos privados de cobertura nem alertas de chegada tardia a terceiros", () => {
    const { heroes } = makeFixture();
    const scene = buildSessionSceneState("blank:grid:12x10", heroes, 77);
    const part = makeParticipation({
      gmHeroId: "hero-kael",
      ownerUserId: "user-andre",
      mode: "absent_covered",
      coverageController: "game_ai",
      coverageAllowedResources: {
        ...DEFAULT_GM_PC_RESOURCE_PERMISSIONS,
        allowConsumables: true,
      },
      lateArrivalDetectedAtMs: NOW,
    });
    const base = {
      campaignId: "camp-1",
      campaignTitle: "Campanha QA",
      sessionId: "sess-1",
      phase: "scene" as const,
      revision: 3,
      settings: DEFAULT_GM_CAMPAIGN_SETTINGS,
      members: [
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
        },
      ],
      scene,
      run: null,
      publishedEncounters: [],
      sessionParticipation: [part],
      lateArrivalNotices: [
        {
          gmHeroId: "hero-kael",
          heroName: "Kael Sintético",
          ownerUserId: "user-andre",
          ownerAlias: "André",
          mode: "absent_covered" as const,
          inActiveCombat: false,
          detectedAt: new Date(NOW).toISOString(),
        },
      ],
      events: [],
      nowMs: NOW,
    };

    const gmSnap = projectSessionSnapshot({
      ...base,
      viewerRole: "gm",
      viewerUserId: "user-gm",
    });
    expect(gmSnap.lateArrivalNotices).toHaveLength(1);
    expect(gmSnap.sessionParticipation?.[0]?.coverageAllowedResources?.allowConsumables).toBe(true);

    const jardelSnap = projectSessionSnapshot({
      ...base,
      viewerRole: "player",
      viewerUserId: "user-jardel",
    });
    expect(jardelSnap.lateArrivalNotices).toBeUndefined();
    expect(jardelSnap.sessionParticipation?.[0]?.mode).toBe("absent_covered");
    expect(jardelSnap.sessionParticipation?.[0]?.coverageAllowedResources).toBeUndefined();

    const andreSnap = projectSessionSnapshot({
      ...base,
      viewerRole: "player",
      viewerUserId: "user-andre",
    });
    expect(andreSnap.lateArrivalNotices).toBeUndefined();
    expect(andreSnap.sessionParticipation?.[0]?.coverageAllowedResources?.allowConsumables).toBe(
      true,
    );
  });
});
