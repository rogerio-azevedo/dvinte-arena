import { describe, expect, it } from "vitest";
import {
  DEFAULT_CONSERVATIVE_ACTION_KINDS,
  DEFAULT_CONSERVATIVE_RESOURCE_KINDS,
  DEFAULT_GM_CAMPAIGN_ABSENCE_POLICY,
  DEFAULT_GM_MEMBER_ABSENCE_PREFERENCE,
  DEFAULT_GM_PC_RESOURCE_PERMISSIONS,
  type GmCampaignAbsencePolicy,
  type GmMemberAbsencePreference,
  type GmPcControlLeaseRecord,
} from "@/lib/game/gm-campaign/pc-control";
import type { GmEncounterRunData } from "@/lib/game/gm-campaign/types";
import {
  ABSENT_PLAYER_DELEGATE_SCOPE,
  ABSENT_PLAYER_DELEGATE_SCOPE_DESCRIPTOR,
  ABSENT_PLAYER_MCP_TOOL_NAMES,
  absentPlayerCombatActionSchema,
  authorizeAbsentPcRollResolution,
  buildAbsentPcPerceptionProjection,
  computeAbsentPcLegalActions,
  createAbsentPcCopilotLeaseSchema,
  evaluatePostRollAbsentPcLeaseCompletion,
  hasAbsentPlayerDelegateScope,
  resolveAbsentPlayerCopilotControl,
  selectAndValidateAbsentPcAction,
  type AbsentPlayerGrantContext,
  type AbsentPlayerOwnerContext,
} from "@/lib/game/gm-copilot/absent-player-delegation";
import {
  computeLegalActionKey,
  validateDelegatedCombatants,
} from "@/lib/game/gm-copilot/delegation";
import { GM_COPILOT_SCOPES } from "@/lib/game/gm-copilot/scopes";
import type { PendingRollRequest } from "@/lib/rules/interactive-rolls";
import type { CombatAction, CombatState, Combatant } from "@/lib/rules/types";

const NOW_MS = Date.UTC(2026, 11, 27, 14, 0, 0);

function makeCombatant(overrides: Partial<Combatant> = {}): Combatant {
  return {
    id: overrides.id ?? "hero-lyra",
    name: overrides.name ?? "Lyra",
    team: overrides.team ?? "party",
    ownerId: "ownerId" in overrides ? overrides.ownerId : "user-owner",
    kind: overrides.kind ?? "pc",
    size: "medium",
    reachFeet: 5,
    abilities: { str: 14, dex: 12, con: 14, int: 10, wis: 14, cha: 12 },
    hp: overrides.hp ?? 28,
    maxHp: overrides.maxHp ?? 28,
    armorBonus: 4,
    shieldBonus: 2,
    naturalArmor: 0,
    deflection: 0,
    dodge: 0,
    maxDex: null,
    bab: 3,
    initiativeBonus: 1,
    saves: { fort: 5, ref: 2, will: 5 },
    speed: 30,
    attacks: overrides.attacks ?? [
      {
        id: "longsword",
        name: "Espada Longa",
        kind: "melee",
        attackBonus: 5,
        damage: "1d8",
        damageBonus: 2,
        damageType: "slashing",
        critRange: 19,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 5,
      },
    ],
    position: overrides.position ?? { x: 2, y: 2 },
    conditions: overrides.conditions ?? [],
    feats: [],
    sneakAttackDice: 0,
    spells: overrides.spells ?? [],
    spellSlots: overrides.spellSlots ?? [],
    casterLevel: overrides.casterLevel ?? 0,
    spellcasting: overrides.spellcasting ?? "none",
    spellAbility: "wis",
    level: 3,
    rageRemaining: overrides.rageRemaining ?? 0,
    rageRounds: 0,
    rageHpBonus: 0,
    smiteRemaining: overrides.smiteRemaining ?? 0,
    smiteArmed: false,
    layOnHands: overrides.layOnHands ?? 0,
    uncannyDodge: false,
    intelligence: 10,
    cr: 3,
    damageReduction: 0,
    undead: false,
    construct: false,
    aooRemaining: 1,
    usedStandard: false,
    usedMove: false,
    usedFullRound: false,
    fiveFootStepUsed: false,
    movedThisTurn: false,
    movedFeet: 0,
    flatFooted: false,
    ...overrides,
  };
}

function makeBasePolicy(
  overrides: Partial<GmCampaignAbsencePolicy> = {},
): GmCampaignAbsencePolicy {
  return {
    ...DEFAULT_GM_CAMPAIGN_ABSENCE_POLICY,
    allowTemporaryControl: true,
    allowExternalCopilot: true,
    ...overrides,
  };
}

function makeBaseOwnerPref(
  overrides: Partial<GmMemberAbsencePreference> = {},
): GmMemberAbsencePreference {
  return {
    ...DEFAULT_GM_MEMBER_ABSENCE_PREFERENCE,
    policyVersion: 2,
    allowExternalCopilot: true,
    resources: { ...DEFAULT_GM_PC_RESOURCE_PERMISSIONS, ...(overrides.resources ?? {}) },
    ...overrides,
  };
}

function makeBaseOwner(
  overrides: Partial<AbsentPlayerOwnerContext> = {},
): AbsentPlayerOwnerContext {
  return {
    userId: "user-owner",
    status: "active",
    presenceState: "absent",
    absencePreference: makeBaseOwnerPref(),
    ...overrides,
  };
}

function makeBaseGrant(
  overrides: Partial<AbsentPlayerGrantContext> = {},
): AbsentPlayerGrantContext {
  return {
    grantId: "grant-1",
    campaignId: "camp-1",
    clientId: "https://copilot-a.example/client.json",
    gmUserId: "user-gm",
    gmRoleActive: true,
    effectiveScopes: new Set(["session:read", ABSENT_PLAYER_DELEGATE_SCOPE]),
    ...overrides,
  };
}

function makeBaseLease(
  overrides: Partial<GmPcControlLeaseRecord> = {},
): GmPcControlLeaseRecord {
  return {
    id: "lease-1",
    campaignId: "camp-1",
    sessionId: "sess-1",
    encounterRunId: "run-1",
    gmHeroId: "hero-lyra",
    combatantId: "hero-lyra",
    ownerUserId: "user-owner",
    grantedByGmUserId: "user-gm",
    controller: "copilot",
    authorizedClientId: "https://copilot-a.example/client.json",
    authorizedGrantId: "grant-1",
    reason: "Jogadora caiu da chamada na rodada 1",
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
    createdAtMs: NOW_MS - 10_000,
    expiresAtMs: NOW_MS + 30 * 60_000,
    revokedAtMs: null,
    completedAtMs: null,
    ...overrides,
  };
}

function makeCombat(
  combatants: Combatant[],
  overrides: Partial<CombatState> = {},
): CombatState {
  return {
    seed: 42,
    rngState: 42,
    round: 1,
    turnIndex: 0,
    initiative: combatants.map((c, idx) => ({ id: c.id, total: 20 - idx, dex: 12 })),
    combatants,
    map: {
      width: 10,
      height: 8,
      walls: [],
    },
    log: [],
    status: "active",
    actionLog: [],
    ...overrides,
  };
}

function makePendingRoll(
  overrides: Partial<PendingRollRequest> = {},
): PendingRollRequest {
  return {
    id: "roll-fort-1",
    version: 1,
    schemaVersion: 1,
    kind: "save",
    actorId: "hero-lyra",
    actorName: "Lyra",
    authorizedController: "player",
    authorizedOwnerUserId: "user-owner",
    title: "Teste de Fortitude (CD 14)",
    narrative: "Veneno de aranha",
    dieSides: 20,
    dieCount: 1,
    bonus: 5,
    modifiers: [],
    dc: 14,
    dcVisibility: "public",
    saveType: "fort",
    visibility: "public",
    blocksTurnProgression: true,
    status: "pending",
    availableAtMs: NOW_MS - 1_000,
    deadlineAtMs: NOW_MS + 30_000,
    timeoutMs: 30_000,
    createdAtMs: NOW_MS - 1_000,
    continuation: {
      kind: "dying-stabilize",
      actorId: "hero-lyra",
      round: 1,
      turnIndex: 0,
      usesChecksV3: true,
    },
    ...overrides,
  };
}

describe("Copiloto MCP para PC ausente — Contratos de autorização, escopo e percepção", () => {
  it("mantém o escopo session:combat:delegate:absent-player isolado e preserva o bloqueio de PC no caminho de NPC", () => {
    expect(ABSENT_PLAYER_DELEGATE_SCOPE).toBe("session:combat:delegate:absent-player");
    expect(ABSENT_PLAYER_DELEGATE_SCOPE_DESCRIPTOR.scope).toBe(
      "session:combat:delegate:absent-player",
    );
    expect(ABSENT_PLAYER_DELEGATE_SCOPE_DESCRIPTOR.readOnly).toBe(false);
    expect(Object.values(ABSENT_PLAYER_MCP_TOOL_NAMES)).toEqual([
      "get_absent_pc_turn_context",
      "execute_absent_pc_combat_action",
      "resolve_absent_pc_pending_roll",
    ]);

    // Na primeira rodada isolada, o registro central de escopos ainda não mistura o novo escopo
    expect(GM_COPILOT_SCOPES).toContain("session:combat:delegate");
    expect(hasAbsentPlayerDelegateScope(new Set(["session:read", "session:combat:delegate"]))).toBe(
      false,
    );
    expect(
      hasAbsentPlayerDelegateScope(new Set(["session:read", ABSENT_PLAYER_DELEGATE_SCOPE])),
    ).toBe(true);

    // Regressão obrigatória: o caminho de NPCs continua bloqueando categoricamente qualquer PC com ownerId
    const lyra = makeCombatant({ id: "hero-lyra", ownerId: "user-owner" });
    const goblin = makeCombatant({
      id: "mob-goblin",
      name: "Goblin",
      team: "monsters",
      kind: "monster",
      ownerId: undefined,
    });
    const npcCheck = validateDelegatedCombatants([lyra, goblin], ["hero-lyra"]);
    expect(npcCheck.ok).toBe(false);
    if (!npcCheck.ok) {
      expect(npcCheck.code).toBe("PLAYER_HERO_DELEGATION_FORBIDDEN");
    }
  });

  it("autoriza PC ausente quando todos os requisitos cumulativos estão válidos e bloqueia kill-switch, escopo NPC, cliente e campanha errados", () => {
    const lyra = makeCombatant();
    const goblin = makeCombatant({
      id: "mob-goblin",
      name: "Goblin",
      team: "monsters",
      kind: "monster",
      ownerId: undefined,
      position: { x: 3, y: 2 },
    });
    const combat = makeCombat([lyra, goblin]);

    const baseInput = {
      featureEnabled: true,
      principalUserId: "user-gm",
      principalClientId: "https://copilot-a.example/client.json",
      grant: makeBaseGrant(),
      campaignId: "camp-1",
      sessionId: "sess-1",
      sessionPhase: "combat" as const,
      activeRunId: "run-1",
      encounterRunId: "run-1",
      combat,
      nowMs: NOW_MS,
      intent: "combat_action" as const,
      targetCombatant: lyra,
      campaignAbsencePolicy: makeBasePolicy(),
      ownerMember: makeBaseOwner(),
      activeLease: makeBaseLease(),
    };

    const ok = resolveAbsentPlayerCopilotControl(baseInput);
    expect(ok.authorized).toBe(true);

    // Kill-switch desligado
    const disabled = resolveAbsentPlayerCopilotControl({
      ...baseInput,
      featureEnabled: false,
    });
    expect(disabled.authorized).toBe(false);
    if (!disabled.authorized) expect(disabled.code).toBe("ABSENT_PC_COPILOT_DISABLED");

    // Escopo de NPC NÃO ganha acesso a PC
    const npcScopeOnly = resolveAbsentPlayerCopilotControl({
      ...baseInput,
      grant: makeBaseGrant({
        effectiveScopes: new Set(["session:read", "session:combat:delegate"]),
      }),
    });
    expect(npcScopeOnly.authorized).toBe(false);
    if (!npcScopeOnly.authorized) expect(npcScopeOnly.code).toBe("INSUFFICIENT_SCOPE");

    // Cliente errado (outro clientId no grant ou na lease)
    const wrongClient = resolveAbsentPlayerCopilotControl({
      ...baseInput,
      principalClientId: "https://copilot-other.example/client.json",
      grant: makeBaseGrant({
        clientId: "https://copilot-other.example/client.json",
      }),
    });
    expect(wrongClient.authorized).toBe(false);
    if (!wrongClient.authorized) expect(wrongClient.code).toBe("CLIENT_MISMATCH");

    // Grant trocado/rotacionado
    const wrongGrant = resolveAbsentPlayerCopilotControl({
      ...baseInput,
      grant: makeBaseGrant({ grantId: "grant-rotated" }),
    });
    expect(wrongGrant.authorized).toBe(false);
    if (!wrongGrant.authorized) expect(wrongGrant.code).toBe("GRANT_MISMATCH");

    // Campanha errada
    const wrongCampaign = resolveAbsentPlayerCopilotControl({
      ...baseInput,
      campaignId: "camp-other",
      grant: makeBaseGrant({ campaignId: "camp-other" }),
    });
    expect(wrongCampaign.authorized).toBe(false);
    if (!wrongCampaign.authorized) expect(wrongCampaign.code).toBe("LEASE_SCOPE_MISMATCH");

    // Alvo NPC bloqueado no caminho de PC ausente
    const targetNpc = resolveAbsentPlayerCopilotControl({
      ...baseInput,
      targetCombatant: goblin,
    });
    expect(targetNpc.authorized).toBe(false);
    if (!targetNpc.authorized) expect(targetNpc.code).toBe("TARGET_NOT_PLAYER_HERO");

    // Lease manual ou IA local NÃO autoriza Copiloto MCP
    const manualLease = resolveAbsentPlayerCopilotControl({
      ...baseInput,
      activeLease: makeBaseLease({ controller: "gm_manual" }),
    });
    expect(manualLease.authorized).toBe(false);
    if (!manualLease.authorized) expect(manualLease.code).toBe("LEASE_CONTROLLER_MISMATCH");
  });

  it("bloqueia ausência indeterminada, retorno do dono, falta de consentimento prévio, política alterada, expiração e fim do turno único", () => {
    const lyra = makeCombatant();
    const goblin = makeCombatant({
      id: "mob-goblin",
      team: "monsters",
      kind: "monster",
      ownerId: undefined,
      position: { x: 3, y: 2 },
    });
    const combat = makeCombat([lyra, goblin]);

    const baseInput = {
      featureEnabled: true,
      principalUserId: "user-gm",
      principalClientId: "https://copilot-a.example/client.json",
      grant: makeBaseGrant(),
      campaignId: "camp-1",
      sessionId: "sess-1",
      sessionPhase: "combat" as const,
      activeRunId: "run-1",
      encounterRunId: "run-1",
      combat,
      nowMs: NOW_MS,
      intent: "combat_action" as const,
      targetCombatant: lyra,
      campaignAbsencePolicy: makeBasePolicy(),
      ownerMember: makeBaseOwner(),
      activeLease: makeBaseLease(),
    };

    // Presença indeterminada NUNCA autoriza
    const indet = resolveAbsentPlayerCopilotControl({
      ...baseInput,
      ownerMember: makeBaseOwner({ presenceState: "indeterminate" }),
    });
    expect(indet.authorized).toBe(false);
    if (!indet.authorized) expect(indet.code).toBe("PRESENCE_INDETERMINATE");

    // Retorno do dono revoga imediatamente
    const returned = resolveAbsentPlayerCopilotControl({
      ...baseInput,
      ownerMember: makeBaseOwner({ presenceState: "online" }),
    });
    expect(returned.authorized).toBe(false);
    if (!returned.authorized) {
      expect(returned.code).toBe("OWNER_RETURNED");
      expect(returned.shouldRevokeReason).toBe("owner_returned");
    }

    // Sem consentimento prévio do dono para Copiloto
    const noOptIn = resolveAbsentPlayerCopilotControl({
      ...baseInput,
      ownerMember: makeBaseOwner({
        absencePreference: makeBaseOwnerPref({ allowExternalCopilot: false }),
      }),
    });
    expect(noOptIn.authorized).toBe(false);
    if (!noOptIn.authorized) expect(noOptIn.code).toBe("OWNER_COPILOT_OPT_IN_REQUIRED");

    // Mudança de policyVersion invalida lease anterior
    const policyChanged = resolveAbsentPlayerCopilotControl({
      ...baseInput,
      ownerMember: makeBaseOwner({
        absencePreference: makeBaseOwnerPref({ policyVersion: 3 }),
      }),
    });
    expect(policyChanged.authorized).toBe(false);
    if (!policyChanged.authorized) expect(policyChanged.code).toBe("OWNER_POLICY_CHANGED");

    // Política da campanha desabilitada para Copiloto externo
    const campOff = resolveAbsentPlayerCopilotControl({
      ...baseInput,
      campaignAbsencePolicy: makeBasePolicy({ allowExternalCopilot: false }),
    });
    expect(campOff.authorized).toBe(false);
    if (!campOff.authorized) expect(campOff.code).toBe("CAMPAIGN_COPILOT_POLICY_DISALLOWED");

    // TTL expirado
    const expired = resolveAbsentPlayerCopilotControl({
      ...baseInput,
      activeLease: makeBaseLease({ expiresAtMs: NOW_MS - 1 }),
    });
    expect(expired.authorized).toBe(false);
    if (!expired.authorized) {
      expect(expired.code).toBe("LEASE_EXPIRED");
      expect(expired.shouldExpireLeaseId).toBe("lease-1");
    }

    // Escopo de 1 turno: bloqueia qualquer turno diferente de (startRound, startTurnIndex)
    const nextTurn = resolveAbsentPlayerCopilotControl({
      ...baseInput,
      combat: makeCombat([lyra, goblin], { round: 2, turnIndex: 0 }),
    });
    expect(nextTurn.authorized).toBe(false);
    if (!nextTurn.authorized) expect(nextTurn.code).toBe("LEASE_TURN_BOUNDARY_EXCEEDED");

    // Escopo mais amplo que single_turn bloqueado por padrão nesta primeira entrega
    const broaderScope = resolveAbsentPlayerCopilotControl({
      ...baseInput,
      activeLease: makeBaseLease({ scopeKind: "until_encounter_end" }),
    });
    expect(broaderScope.authorized).toBe(false);
    if (!broaderScope.authorized) {
      expect(broaderScope.code).toBe("LEASE_SCOPE_KIND_NOT_ALLOWED");
    }

    // Schema de criação de lease exige estritamente scopeKind: "single_turn"
    const invalidScopeCreate = createAbsentPcCopilotLeaseSchema.safeParse({
      combatantId: "hero-lyra",
      authorizedClientId: "https://copilot-a.example/client.json",
      reason: "Teste",
      scopeKind: "until_encounter_end",
      expectedRevision: 1,
      idempotencyKey: "key-123456",
    });
    expect(invalidScopeCreate.success).toBe(false);
  });

  it("impõe limites de recursos sem consentimento, rejeita ações fabricadas/ilegais e aplica percepção estrita do personagem", () => {
    // Campos fabricados e tipos proibidos rejeitados pelo schema estrito
    expect(
      absentPlayerCombatActionSchema.safeParse({
        type: "attack",
        actorId: "hero-lyra",
        targetId: "mob-goblin",
        damage: 99,
        roll: 20,
      }).success,
    ).toBe(false);
    expect(
      absentPlayerCombatActionSchema.safeParse({
        type: "swap-weapon",
        actorId: "hero-lyra",
        itemId: "dagger",
      }).success,
    ).toBe(false);
    expect(
      absentPlayerCombatActionSchema.safeParse({
        type: "resolve-roll",
        actorId: "hero-lyra",
        rollRequestId: "r-1",
      }).success,
    ).toBe(false);

    const lyra = makeCombatant({
      id: "hero-lyra",
      position: { x: 2, y: 2 },
      rageRemaining: 1,
      consumableInstances: [
        {
          instanceId: "pot-1",
          itemId: "potion-cure-light-wounds",
          namePt: "Poção de Curar Ferimentos Leves",
          kind: "potion",
          charges: 1,
          maxCharges: 1,
          spellId: "cure-light-wounds",
          casterLevel: 1,
        },
      ],
      spellcasting: "prepared",
      casterLevel: 3,
      spellSlots: [{ level: 1, max: 2, remaining: 2 }],
      spells: [{ id: "cure-light-wounds", remaining: 1 }],
    });
    const visibleGoblin = makeCombatant({
      id: "mob-goblin",
      name: "Goblin Visível",
      team: "monsters",
      kind: "monster",
      ownerId: undefined,
      hp: 11,
      maxHp: 15,
      position: { x: 3, y: 2 },
    });
    const stealthedKobold = makeCombatant({
      id: "mob-kobold",
      name: "Kobold Furtivo",
      team: "monsters",
      kind: "monster",
      ownerId: undefined,
      position: { x: 4, y: 2 },
    });
    const behindWallOrc = makeCombatant({
      id: "mob-orc",
      name: "Orc Atrás da Parede",
      team: "monsters",
      kind: "monster",
      ownerId: undefined,
      position: { x: 7, y: 2 },
    });

    const combat = makeCombat([lyra, visibleGoblin, stealthedKobold, behindWallOrc], {
      map: {
        width: 10,
        height: 6,
        walls: ["5,0", "5,1", "5,2", "5,3", "5,4", "5,5"],
      },
    });
    const run = {
      combat,
      vision: {
        schemaVersion: 1,
        enabled: true,
        mode: "individual",
        ambientLight: "bright",
        lightSources: [],
        exploredByKey: {},
        gmOverride: { forcedVisible: [], forcedHidden: [] },
        stealthedUnits: {
          "mob-kobold": { hideTotal: 26, spottedByHeroIds: [] },
        },
      },
    } as unknown as GmEncounterRunData;

    const secretDoors = [
      {
        id: "door-sec",
        cell: "5,2",
        orientation: "v" as const,
        state: "closed" as const,
        visibility: "gm-secret" as const,
      },
    ];

    const ownerConservative = makeBaseOwnerPref({
      resources: {
        allowConsumables: false,
        allowSpellSlots: false,
        allowDailyAbilities: false,
        allowArtifactPowers: false,
      },
    });
    const leaseConservative = makeBaseLease();

    const perception = buildAbsentPcPerceptionProjection({
      run,
      actor: lyra,
      doors: secretDoors,
    });
    expect(perception.visibilityPolicy).toBe("combatant_perception");
    expect(perception.perceivedCombatantIds.has("mob-goblin")).toBe(true);
    expect(perception.perceivedCombatantIds.has("mob-kobold")).toBe(false);
    expect(perception.perceivedCombatantIds.has("mob-orc")).toBe(false);
    expect(perception.asciiBoard).not.toContain("S");
    // Nunca vaza PV exato de inimigo
    const goblinView = perception.combatants.find((c) => c.id === "mob-goblin");
    expect(goblinView).toBeDefined();
    expect(goblinView?.hp).toBeUndefined();
    expect(goblinView?.maxHp).toBeUndefined();

    const legalComputed = computeAbsentPcLegalActions({
      run,
      actor: lyra,
      ownerPref: ownerConservative,
      lease: leaseConservative,
      doors: secretDoors,
    });
    expect(
      legalComputed.allowedLegalActions.some((a) => a.type === "use-item"),
    ).toBe(false);
    expect(
      legalComputed.allowedLegalActions.some((a) => a.type === "cast"),
    ).toBe(false);
    expect(
      legalComputed.allowedLegalActions.some((a) => a.type === "rage"),
    ).toBe(false);
    expect(
      legalComputed.allowedLegalActions.some(
        (a) => a.targetId === "mob-kobold" || a.targetId === "mob-orc",
      ),
    ).toBe(false);
    expect(
      legalComputed.allowedLegalActions.some(
        (a) => a.type === "attack" && a.targetId === "mob-goblin",
      ),
    ).toBe(true);

    // Forçar uso de consumível / magia / fúria sem consentimento retorna PC_LEASE_RESOURCE_FORBIDDEN
    const potionAttempt = selectAndValidateAbsentPcAction({
      run,
      actor: lyra,
      ownerPref: ownerConservative,
      lease: leaseConservative,
      selector: {
        action: {
          type: "use-item",
          actorId: "hero-lyra",
          itemId: "potion-cure-light-wounds",
          consumableInstanceId: "pot-1",
          targetId: "hero-lyra",
        },
      },
    });
    expect(potionAttempt.ok).toBe(false);
    if (!potionAttempt.ok) {
      expect(potionAttempt.code).toBe("PC_LEASE_RESOURCE_FORBIDDEN");
    }

    const spellAttempt = selectAndValidateAbsentPcAction({
      run,
      actor: lyra,
      ownerPref: ownerConservative,
      lease: leaseConservative,
      selector: {
        action: {
          type: "cast",
          actorId: "hero-lyra",
          spellId: "cure-light-wounds",
          targetId: "hero-lyra",
        },
      },
    });
    expect(spellAttempt.ok).toBe(false);
    if (!spellAttempt.ok) {
      expect(spellAttempt.code).toBe("PC_LEASE_RESOURCE_FORBIDDEN");
    }

    const rageAttempt = selectAndValidateAbsentPcAction({
      run,
      actor: lyra,
      ownerPref: ownerConservative,
      lease: leaseConservative,
      selector: { action: { type: "rage", actorId: "hero-lyra" } },
    });
    expect(rageAttempt.ok).toBe(false);
    if (!rageAttempt.ok) {
      expect(rageAttempt.code).toBe("PC_LEASE_RESOURCE_FORBIDDEN");
    }

    // Atacar alvo oculto ou fora de alcance retorna ILLEGAL_ACTION
    const hiddenAttack = selectAndValidateAbsentPcAction({
      run,
      actor: lyra,
      ownerPref: ownerConservative,
      lease: leaseConservative,
      selector: {
        action: {
          type: "attack",
          actorId: "hero-lyra",
          targetId: "mob-orc",
          attackId: "longsword",
        },
      },
    });
    expect(hiddenAttack.ok).toBe(false);
    if (!hiddenAttack.ok) {
      expect(hiddenAttack.code).toBe("ILLEGAL_ACTION");
    }

    // Ataque legal no alvo visível é aceito via actionKey exata
    const validAttack = legalComputed.allowedLegalActions.find(
      (a) => a.type === "attack" && a.targetId === "mob-goblin",
    ) as CombatAction;
    const validSelect = selectAndValidateAbsentPcAction({
      run,
      actor: lyra,
      ownerPref: ownerConservative,
      lease: leaseConservative,
      selector: { actionKey: computeLegalActionKey(validAttack) },
    });
    expect(validSelect.ok).toBe(true);
  });

  it("valida contrato de rolagem pendente delegada (actor mismatch, sem segunda rolagem, encerramento pós-rolagem)", () => {
    const lyra = makeCombatant({ id: "hero-lyra", ownerId: "user-owner" });
    const bram = makeCombatant({ id: "hero-bram", name: "Bram", ownerId: "user-ally" });
    const combat = makeCombat([lyra, bram]);
    const ownRoll = makePendingRoll({ actorId: "hero-lyra", authorizedOwnerUserId: "user-owner" });
    const otherRoll = makePendingRoll({
      id: "roll-ally-1",
      actorId: "hero-bram",
      actorName: "Bram",
      authorizedOwnerUserId: "user-ally",
    });

    const baseRollInput = {
      featureEnabled: true,
      principalUserId: "user-gm",
      principalClientId: "https://copilot-a.example/client.json",
      grant: makeBaseGrant(),
      campaignId: "camp-1",
      sessionId: "sess-1",
      sessionPhase: "combat" as const,
      activeRunId: "run-1",
      encounterRunId: "run-1",
      combat,
      nowMs: NOW_MS,
      targetCombatant: lyra,
      campaignAbsencePolicy: makeBasePolicy(),
      ownerMember: makeBaseOwner(),
      activeLease: makeBaseLease(),
    };

    const allowed = authorizeAbsentPcRollResolution({
      ...baseRollInput,
      request: ownRoll,
      expectedRollVersion: 1,
    });
    expect(allowed.authorized).toBe(true);
    if (allowed.authorized) {
      expect(allowed.alreadyResolved).toBe(false);
      expect(allowed.source).toBe("delegated");
    }

    // Rolagem de outro jogador bloqueada
    const wrongActor = authorizeAbsentPcRollResolution({
      ...baseRollInput,
      request: otherRoll,
    });
    expect(wrongActor.authorized).toBe(false);
    if (!wrongActor.authorized) expect(wrongActor.code).toBe("ROLL_ACTOR_MISMATCH");

    // Rolagem já liquidada devolve alreadyResolved=true sem segunda rolagem
    const alreadyDone = authorizeAbsentPcRollResolution({
      ...baseRollInput,
      request: makePendingRoll({ status: "resolved" }),
    });
    expect(alreadyDone.authorized).toBe(true);
    if (alreadyDone.authorized) expect(alreadyDone.alreadyResolved).toBe(true);

    // Conflito de versão da rolagem
    const staleVersion = authorizeAbsentPcRollResolution({
      ...baseRollInput,
      request: ownRoll,
      expectedRollVersion: 2,
    });
    expect(staleVersion.authorized).toBe(false);
    if (!staleVersion.authorized) expect(staleVersion.code).toBe("ROLL_VERSION_CONFLICT");

    // Pós-rolagem fora do próprio turno encerra a lease de turno único automaticamente
    const postOutOfTurn = evaluatePostRollAbsentPcLeaseCompletion({
      lease: makeBaseLease({ startRound: 1, startTurnIndex: 1 }),
      combatantId: "hero-lyra",
      prevRound: 1,
      prevTurnIndex: 1,
      wasInitiativePhase: false,
      wasOwnTurn: false,
      nextCombat: makeCombat([lyra, bram], { round: 1, turnIndex: 1 }),
    });
    expect(postOutOfTurn).toEqual({ shouldComplete: true, reason: "roll_resolved" });

    // Pós-rolagem durante o próprio turno mantém a lease ativa para concluir o turno
    const postInTurn = evaluatePostRollAbsentPcLeaseCompletion({
      lease: makeBaseLease({ startRound: 1, startTurnIndex: 0 }),
      combatantId: "hero-lyra",
      prevRound: 1,
      prevTurnIndex: 0,
      wasInitiativePhase: false,
      wasOwnTurn: true,
      nextCombat: makeCombat([lyra, bram], { round: 1, turnIndex: 0 }),
    });
    expect(postInTurn.shouldComplete).toBe(false);
  });
});
