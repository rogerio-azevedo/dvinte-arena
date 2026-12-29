import { z } from "zod";
import type { GmMapDoor } from "@/lib/game/gm-campaign/map-draft";
import {
  classifyCombatAction,
  computeEffectiveLeasePermissions,
  DEFAULT_GM_PC_RESOURCE_PERMISSIONS,
  evaluatePostActionLeaseCompletion,
  filterLegalActionsForPcLease,
  gmPcResourcePermissionsSchema,
  isActionPermittedByLease,
  type GmCampaignAbsencePolicy,
  type GmMemberAbsencePreference,
  type GmPcControlLeaseRecord,
  type GmPcResourceKind,
  type GmPcResourcePermissions,
  type GmPcTacticalPosture,
} from "@/lib/game/gm-campaign/pc-control";
import type { GmSessionPresenceState } from "@/lib/game/gm-campaign/presence";
import type { GmEncounterRunData } from "@/lib/game/gm-campaign/types";
import {
  buildDelegatedPerceptionProjection,
  computeLegalActionKey,
  describeLegalAction,
  filterLegalActionsByPerception,
  matchActionAgainstLegal,
  type DelegatedPerceptionProjection,
} from "@/lib/game/gm-copilot/delegation";
import { currentActor, getLegalActions } from "@/lib/rules/combat/engine";
import { hasBlockingPendingRolls, type PendingRollRequest } from "@/lib/rules/interactive-rolls";
import type { CombatAction, CombatState, Combatant } from "@/lib/rules/types";

// =========================================================================
// Escopo OAuth independente e constantes — Copiloto MCP para PC ausente
// =========================================================================

/**
 * Escopo OAuth independente para atuação do Copiloto MCP em PCs de jogadores ausentes.
 * Totalmente isolado de `session:combat:delegate` (que permanece restrito a NPCs `!ownerId`).
 */
export const ABSENT_PLAYER_DELEGATE_SCOPE = "session:combat:delegate:absent-player" as const;

export type AbsentPlayerDelegateScope = typeof ABSENT_PLAYER_DELEGATE_SCOPE;

/**
 * Descritor pronto para registro futuro em `lib/game/gm-copilot/scopes.ts` na integração serial.
 */
export const ABSENT_PLAYER_DELEGATE_SCOPE_DESCRIPTOR = {
  scope: ABSENT_PLAYER_DELEGATE_SCOPE,
  label: "Cobrir personagem de jogador ausente (turno autorizado)",
  description:
    "Permite consultar percepção/ações legais, executar ações táticas legais e solicitar rolagens canônicas do motor do DVinte exclusivamente para um herói de jogador comprovadamente ausente, mediante opt-in prévio do dono e concessão específica do Mestre vinculada ao cliente OAuth, ao encontro e ao turno. Nunca amplia o escopo de NPCs, nunca altera fichas/posse e é revogado automaticamente quando o dono retorna.",
  readOnly: false,
  context: "campaign" as const,
};

export const ABSENT_PLAYER_MCP_TOOL_NAMES = {
  getTurnContext: "get_absent_pc_turn_context",
  executeCombatAction: "execute_absent_pc_combat_action",
  resolvePendingRoll: "resolve_absent_pc_pending_roll",
} as const;

export const ABSENT_PLAYER_DEFAULT_SCOPE_KIND = "single_turn" as const;
export const ABSENT_PLAYER_DEFAULT_MAX_ACTIONS_PER_TURN = 6;
export const ABSENT_PLAYER_DEFAULT_LEASE_TTL_MINUTES = 30;
export const ABSENT_PLAYER_MAX_LEASE_TTL_MINUTES = 120;

// =========================================================================
// Schemas Zod estritos — Concessão de Lease e Ações Legais de PC Ausente
// =========================================================================

export const createAbsentPcCopilotLeaseSchema = z
  .object({
    combatantId: z.string().trim().min(1).max(100),
    authorizedClientId: z.string().trim().min(3).max(300),
    reason: z
      .string()
      .trim()
      .min(3, "Informe o motivo da cobertura temporária pelo Copiloto.")
      .max(240),
    /** Na primeira entrega, a concessão para Copiloto em PC ausente é estritamente de um turno. */
    scopeKind: z.literal("single_turn").default("single_turn"),
    ttlMinutes: z
      .number()
      .int()
      .min(5)
      .max(ABSENT_PLAYER_MAX_LEASE_TTL_MINUTES)
      .default(ABSENT_PLAYER_DEFAULT_LEASE_TTL_MINUTES),
    aiTactic: z
      .enum(["balanced", "defensive", "aggressive", "protect_allies"])
      .optional(),
    allowedResources: gmPcResourcePermissionsSchema.default({
      ...DEFAULT_GM_PC_RESOURCE_PERMISSIONS,
    }),
    expectedRevision: z.number().int().min(1),
    idempotencyKey: z.string().regex(/^[a-zA-Z0-9._:-]{6,100}$/),
  })
  .strict();

export type CreateAbsentPcCopilotLeaseInput = z.infer<
  typeof createAbsentPcCopilotLeaseSchema
>;

const positionStrictSchema = z
  .object({
    x: z.number().int().min(0).max(60),
    y: z.number().int().min(0).max(60),
  })
  .strict();

const position3DStrictSchema = z
  .object({
    x: z.number().int().min(0).max(60),
    y: z.number().int().min(0).max(60),
    elevationFeet: z.number().int().min(0).max(2000),
  })
  .strict();

/**
 * Schema estrito para ações de combate de um PC ausente via Copiloto MCP.
 * Bloqueia categoricamente:
 * - campos fabricados (`damage`, `roll`, `hit`, `gmAuthorizePcMentalControl`, etc.);
 * - `swap-weapon` (proibido em controle temporário);
 * - `resolve-roll` / `resolve-rolls-batch` (possuem tool dedicada de rolagem canônica);
 * - `hellfire-shield-react` / `toggle-hellfire-shield` (custo de CON exige decisão do dono);
 * - comandos fora de combate (`gm_intervene`, `finish_encounter`, edição de ficha, etc.).
 */
export const absentPlayerCombatActionSchema = z
  .object({
    type: z.enum([
      "move",
      "five-foot-step",
      "climb",
      "hop-up",
      "jump-down",
      "long-jump",
      "fly",
      "attack",
      "full-attack",
      "charge",
      "total-defense",
      "withdraw",
      "cast",
      "artifact-cast",
      "rage",
      "smite",
      "lay-on-hands",
      "divine-wholeness",
      "stabilize",
      "wake-ally",
      "extinguish-brimstone",
      "stand-up",
      "face",
      "use-item",
      "grapple-start",
      "grapple-pin",
      "grapple-hog-tie",
      "grapple-escape",
      "grapple-damage",
      "grapple-release",
      "end-turn",
      "aoo",
      "decline-aoo",
      "power-attack",
      "combat-expertise",
      "eldritch-blast",
      "eldritch-glaive",
      "fiendish-resilience",
      "hellfire-infusion",
      "decline-hellfire-shield",
      "bind-vestige",
      "transform",
      "revert-form",
      "morphic-weapon",
      "morphic-heal",
      "command-companion",
      "dominate-command",
    ]),
    actorId: z.string().trim().min(1).max(80),
    actionId: z.string().max(120).optional(),
    path: z.array(positionStrictSchema).max(40).optional(),
    targetId: z.string().max(80).optional(),
    attackId: z.string().max(80).optional(),
    spellId: z.string().max(80).optional(),
    preparedEntryId: z.string().max(250).optional(),
    magicVestmentTarget: z.enum(["armor", "shield"]).optional(),
    energyType: z.enum(["acid", "cold", "electricity", "fire", "sonic"]).optional(),
    targetWeaponId: z.string().max(120).optional(),
    magicFangMode: z.enum(["single", "all"]).optional(),
    spellImmunityIds: z.array(z.string().max(120)).min(1).max(5).optional(),
    targetIds: z.array(z.string().max(80)).min(1).max(24).optional(),
    restorationAbility: z.enum(["str", "dex", "con", "int", "wis", "cha"]).optional(),
    restorationMode: z.enum(["cure-damage", "dispel-penalty"]).optional(),
    cleanseChoice: z.enum(["blinded", "deafened"]).optional(),
    blindnessDeafnessChoice: z.enum(["blinded", "deafened"]).optional(),
    dominateDirective: z.enum(["stand-still", "fight-for-caster", "retreat"]).optional(),
    dispelMode: z.enum(["targeted", "area"]).optional(),
    dispelEffectId: z.string().max(120).optional(),
    continueCast: z.boolean().optional(),
    itemId: z.string().max(80).optional(),
    consumableInstanceId: z.string().max(80).optional(),
    destination: positionStrictSchema.optional(),
    destinationElevationFeet: z.number().int().min(0).max(2000).optional(),
    flightPath: z.array(position3DStrictSchema).min(1).max(60).optional(),
    flightIntent: z.enum(["takeoff", "fly", "land", "hover"]).optional(),
    flightHeadingDeg: z
      .number()
      .int()
      .min(0)
      .max(315)
      .refine((v) => v % 45 === 0)
      .optional(),
    facing: z.number().optional(),
    amount: z.number().int().optional(),
    style: z.enum(["rapid-shot", "manyshot", "whirlwind"]).optional(),
    damageMode: z.enum(["lethal", "nonlethal"]).optional(),
    restraintKind: z
      .enum(["rope", "silk-rope", "chain", "manacles", "manacles-masterwork"])
      .optional(),
    useRope: z.boolean().optional(),
    defensive: z.boolean().optional(),
    holdId: z.string().max(80).optional(),
    escapeMethod: z.enum(["grapple", "escape-artist", "strength"]).optional(),
    grabIntent: z.enum(["normal", "limb-only", "off"]).optional(),
    sequence: z
      .array(
        z
          .object({
            slotId: z.string().max(80),
            targetId: z.string().max(80),
          })
          .strict(),
      )
      .max(12)
      .optional(),
    sequenceCursor: z.number().int().min(0).max(16).optional(),
    edgeId: z.string().max(80).optional(),
    accelerated: z.boolean().optional(),
    expectedRevision: z.string().max(80).optional(),
    artifactInstanceId: z.string().max(80).optional(),
    artifactPowerId: z.string().max(80).optional(),
    sacrificedEntryId: z.string().max(80).optional(),
    essenceId: z.string().max(80).optional(),
    shapeId: z.string().max(80).optional(),
    hellfire: z.boolean().optional(),
    infusionMetamagic: z
      .enum(["empower", "enlarge", "widen", "energy-substitution"])
      .optional(),
    vestigeId: z.string().max(80).optional(),
    formId: z.string().max(80).optional(),
    transformationSource: z.enum(["wild-shape", "polymorph", "draconic-polymorph", "alternate-form"]).optional(),
    trickId: z.string().max(80).optional(),
    shareWithCompanion: z.boolean().optional(),
    transformationAnchor: positionStrictSchema.optional(),
    morphicWeaponKind: z
      .enum(["bite", "claw", "gore", "slam", "sting", "tail-slap", "tentacle"])
      .optional(),
  })
  .strict();

// =========================================================================
// Contrato central puro de autorização — Copiloto MCP para PC ausente
// =========================================================================

export type AbsentPlayerCopilotIntent =
  | "turn_context"
  | "combat_action"
  | "aoo_reaction"
  | "pending_roll";

export type AbsentPlayerCopilotErrorCode =
  | "ABSENT_PC_COPILOT_DISABLED"
  | "INSUFFICIENT_SCOPE"
  | "TARGET_NOT_PLAYER_HERO"
  | "GRANT_NOT_FOUND"
  | "ROLE_REVOKED"
  | "SESSION_PAUSED"
  | "COMBAT_NOT_ACTIVE"
  | "ENCOUNTER_RUN_MISMATCH"
  | "PENDING_HELLFIRE_SHIELD_OWNER_ONLY"
  | "NO_ACTIVE_COPILOT_PC_LEASE"
  | "LEASE_CONTROLLER_MISMATCH"
  | "LEASE_SCOPE_MISMATCH"
  | "CLIENT_MISMATCH"
  | "GRANT_MISMATCH"
  | "LEASE_EXPIRED"
  | "LEASE_SCOPE_KIND_NOT_ALLOWED"
  | "LEASE_TURN_BOUNDARY_EXCEEDED"
  | "LEASE_ROUND_LIMIT_EXCEEDED"
  | "OWNER_MEMBER_REVOKED"
  | "OWNER_RETURNED"
  | "PRESENCE_INDETERMINATE"
  | "CAMPAIGN_COPILOT_POLICY_DISALLOWED"
  | "OWNER_COPILOT_OPT_IN_REQUIRED"
  | "OWNER_POLICY_CHANGED"
  | "PENDING_ROLL_BLOCKING"
  | "NOT_COMBATANT_TURN"
  | "PC_LEASE_RESOURCE_FORBIDDEN"
  | "ILLEGAL_ACTION"
  | "ROLL_ACTOR_MISMATCH"
  | "ROLL_VERSION_CONFLICT"
  | "ROLL_NOT_AVAILABLE_YET";

export interface AbsentPlayerGrantContext {
  grantId: string;
  campaignId: string;
  clientId: string;
  gmUserId: string;
  gmRoleActive: boolean;
  effectiveScopes: ReadonlySet<string>;
}

export interface AbsentPlayerOwnerContext {
  userId: string;
  status: "active" | "revoked";
  presenceState: GmSessionPresenceState;
  absencePreference: GmMemberAbsencePreference;
}

export interface ResolveAbsentPlayerCopilotControlInput {
  featureEnabled: boolean;
  principalUserId: string;
  principalClientId: string;
  grant: AbsentPlayerGrantContext | null;
  campaignId: string;
  sessionId: string;
  sessionPhase: "scene" | "combat" | "paused" | "closed";
  activeRunId: string | null;
  encounterRunId: string;
  combat: CombatState;
  nowMs: number;
  intent: AbsentPlayerCopilotIntent;
  targetCombatant: Combatant;
  campaignAbsencePolicy: GmCampaignAbsencePolicy;
  ownerMember: AbsentPlayerOwnerContext | null;
  activeLease: GmPcControlLeaseRecord | null;
  /** Por padrão false: exige estritamente `scopeKind === "single_turn"`. */
  allowMultiTurnScope?: boolean;
}

export type AbsentPlayerCopilotControlResolution =
  | {
      authorized: true;
      mode: "pc_lease_copilot";
      lease: GmPcControlLeaseRecord;
      ownerPreference: GmMemberAbsencePreference;
      effectiveResourceKinds: ReadonlySet<GmPcResourceKind>;
      effectiveResources: GmPcResourcePermissions;
    }
  | {
      authorized: false;
      status: 400 | 403 | 409 | 503;
      code: AbsentPlayerCopilotErrorCode;
      message: string;
      shouldRevokeLeaseId?: string;
      shouldRevokeReason?: string;
      shouldExpireLeaseId?: string;
    };

export function hasAbsentPlayerDelegateScope(scopes: ReadonlySet<string>): boolean {
  return scopes.has(ABSENT_PLAYER_DELEGATE_SCOPE);
}

/**
 * Avalia todas as invariantes fail-closed para atuação do Copiloto MCP em um PC ausente:
 * 1) Kill-switch de servidor (`featureEnabled`);
 * 2) Escopo independente `session:combat:delegate:absent-player` (jamais herdado de `session:combat:delegate`);
 * 3) Alvo estritamente PC pertencente a jogador (`team === "party" && ownerId`);
 * 4) Grant ativo da campanha + papel GM ativo do principal;
 * 5) Sessão em combate ativo (nunca pausada/fechada) no `encounterRunId` correto;
 * 6) Concessão específica do Mestre (`controller === "copilot"`) vinculada a cliente, grant, combate, TTL e turno único;
 * 7) Dono membro ativo com presença estritamente `"absent"` (nunca `"online"` nem `"indeterminate"`);
 * 8) Consentimento cumulativo: política da campanha (`allowTemporaryControl && allowExternalCopilot`) +
 *    opt-in prévio do dono (`allowExternalCopilot`) + `policyVersion` atual;
 * 9) Vez correta (turno / AoO) quando o intent é de execução de ação.
 */
export function resolveAbsentPlayerCopilotControl(
  input: ResolveAbsentPlayerCopilotControlInput,
): AbsentPlayerCopilotControlResolution {
  const {
    featureEnabled,
    principalUserId,
    principalClientId,
    grant,
    campaignId,
    sessionId,
    sessionPhase,
    activeRunId,
    encounterRunId,
    combat,
    nowMs,
    intent,
    targetCombatant,
    campaignAbsencePolicy,
    ownerMember,
    activeLease,
    allowMultiTurnScope = false,
  } = input;

  // 1) Kill-switch de servidor (fail-closed)
  if (!featureEnabled) {
    return {
      authorized: false,
      status: 503,
      code: "ABSENT_PC_COPILOT_DISABLED",
      message:
        "Controle de personagem ausente pelo Copiloto MCP está desligado neste ambiente.",
    };
  }

  // 2) Grant ativo da campanha + papel GM + escopo independente (nunca aceita session:combat:delegate)
  if (
    !grant ||
    grant.campaignId !== campaignId ||
    grant.clientId !== principalClientId ||
    grant.gmUserId !== principalUserId
  ) {
    return {
      authorized: false,
      status: 403,
      code: "GRANT_NOT_FOUND",
      message:
        "Esta conexão MCP não possui autorização ativa para a campanha informada.",
    };
  }

  if (!grant.gmRoleActive) {
    return {
      authorized: false,
      status: 403,
      code: "ROLE_REVOKED",
      message: "O titular desta conexão MCP não possui papel ativo de Mestre nesta campanha.",
    };
  }

  if (!hasAbsentPlayerDelegateScope(grant.effectiveScopes)) {
    return {
      authorized: false,
      status: 403,
      code: "INSUFFICIENT_SCOPE",
      message: `Escopo insuficiente: requer "${ABSENT_PLAYER_DELEGATE_SCOPE}" (o escopo de NPCs não concede acesso a personagens de jogadores).`,
    };
  }

  // 3) Alvo estritamente PC pertencente a jogador (bloqueia uso para NPCs/monstros)
  if (targetCombatant.team !== "party" || !targetCombatant.ownerId) {
    return {
      authorized: false,
      status: 400,
      code: "TARGET_NOT_PLAYER_HERO",
      message:
        "Este caminho é exclusivo para heróis pertencentes a jogadores ausentes; NPCs sem dono usam a delegação de NPCs.",
    };
  }

  // 4) Estado da sessão e encontro
  if (sessionPhase === "paused") {
    return {
      authorized: false,
      status: 409,
      code: "SESSION_PAUSED",
      message:
        "Sessão pausada pelo Mestre. Nenhuma ação de personagem ausente pode ser executada enquanto pausada.",
    };
  }

  if (sessionPhase !== "combat" || combat.status !== "active") {
    return {
      authorized: false,
      status: 409,
      code: "COMBAT_NOT_ACTIVE",
      message: "Não há combate ativo no momento.",
    };
  }

  if (!activeRunId || activeRunId !== encounterRunId) {
    return {
      authorized: false,
      status: 409,
      code: "ENCOUNTER_RUN_MISMATCH",
      message: "encounterRunId não corresponde ao encontro ativo nesta sessão.",
    };
  }

  // 5) Concessão específica do Mestre (gm_pc_control_lease com controller === "copilot")
  if (!activeLease || activeLease.status !== "active") {
    return {
      authorized: false,
      status: 403,
      code: "NO_ACTIVE_COPILOT_PC_LEASE",
      message:
        "Não há concessão temporária ativa do Mestre autorizando o Copiloto para este personagem ausente.",
    };
  }

  if (activeLease.controller !== "copilot") {
    return {
      authorized: false,
      status: 403,
      code: "LEASE_CONTROLLER_MISMATCH",
      message:
        "A concessão ativa deste personagem não foi atribuída ao Copiloto MCP (concessões Manual ou IA local não autorizam MCP).",
    };
  }

  if (
    activeLease.campaignId !== campaignId ||
    activeLease.sessionId !== sessionId ||
    activeLease.encounterRunId !== encounterRunId ||
    activeLease.combatantId !== targetCombatant.id ||
    activeLease.gmHeroId !== targetCombatant.id ||
    activeLease.ownerUserId !== targetCombatant.ownerId
  ) {
    return {
      authorized: false,
      status: 409,
      code: "LEASE_SCOPE_MISMATCH",
      message: "A concessão temporária não corresponde a esta campanha, sessão, encontro ou herói.",
    };
  }

  if (!activeLease.authorizedClientId || activeLease.authorizedClientId !== principalClientId) {
    return {
      authorized: false,
      status: 403,
      code: "CLIENT_MISMATCH",
      message: "Esta concessão temporária está vinculada a outro cliente OAuth autorizado pelo Mestre.",
    };
  }

  if (!activeLease.authorizedGrantId || activeLease.authorizedGrantId !== grant.grantId) {
    return {
      authorized: false,
      status: 403,
      code: "GRANT_MISMATCH",
      message:
        "A autorização OAuth desta campanha foi substituída ou não corresponde à concessão do encontro.",
    };
  }

  // 6) TTL e fronteira de turno único
  if (activeLease.expiresAtMs <= nowMs) {
    return {
      authorized: false,
      status: 409,
      code: "LEASE_EXPIRED",
      message: "A concessão temporária do Copiloto expirou.",
      shouldExpireLeaseId: activeLease.id,
    };
  }

  if (!allowMultiTurnScope && activeLease.scopeKind !== "single_turn") {
    return {
      authorized: false,
      status: 403,
      code: "LEASE_SCOPE_KIND_NOT_ALLOWED",
      message:
        "A política atual do Copiloto para personagem ausente aceita exclusivamente concessões de um turno (single_turn).",
    };
  }

  if (activeLease.scopeKind === "single_turn") {
    const sameTurn =
      combat.round === activeLease.startRound &&
      combat.turnIndex === activeLease.startTurnIndex;
    if (!sameTurn) {
      return {
        authorized: false,
        status: 409,
        code: "LEASE_TURN_BOUNDARY_EXCEEDED",
        message: "A concessão temporária de turno único já se encerrou.",
        shouldExpireLeaseId: activeLease.id,
      };
    }
  } else if (
    activeLease.scopeKind === "max_rounds" &&
    activeLease.maxRound !== null &&
    combat.round > activeLease.maxRound
  ) {
    return {
      authorized: false,
      status: 409,
      code: "LEASE_ROUND_LIMIT_EXCEEDED",
      message: "O limite de rodadas da concessão temporária foi atingido.",
      shouldExpireLeaseId: activeLease.id,
    };
  }

  // 7) Status de membro do dono e presença real confirmada (online e indeterminate NUNCA autorizam)
  if (!ownerMember || ownerMember.status !== "active") {
    return {
      authorized: false,
      status: 403,
      code: "OWNER_MEMBER_REVOKED",
      message: "O membro dono deste herói não está mais ativo na campanha.",
      shouldRevokeLeaseId: activeLease.id,
      shouldRevokeReason: "member_revoked",
    };
  }

  if (ownerMember.presenceState === "online") {
    return {
      authorized: false,
      status: 409,
      code: "OWNER_RETURNED",
      message: "O jogador retornou à mesa e retomou o controle do herói.",
      shouldRevokeLeaseId: activeLease.id,
      shouldRevokeReason: "owner_returned",
    };
  }

  if (ownerMember.presenceState !== "absent") {
    return {
      authorized: false,
      status: 409,
      code: "PRESENCE_INDETERMINATE",
      message:
        "A presença do jogador está indeterminada no momento; cobertura pelo Copiloto bloqueada.",
    };
  }

  // 8) Política da campanha + opt-in prévio do dono + policyVersion vigente
  if (
    !campaignAbsencePolicy.allowTemporaryControl ||
    !campaignAbsencePolicy.allowExternalCopilot
  ) {
    return {
      authorized: false,
      status: 409,
      code: "CAMPAIGN_COPILOT_POLICY_DISALLOWED",
      message:
        "A política desta campanha não autoriza controle temporário por Copiloto MCP.",
      shouldRevokeLeaseId: activeLease.id,
      shouldRevokeReason: "campaign_policy_changed",
    };
  }

  const ownerPref = ownerMember.absencePreference;
  if (!ownerPref.allowExternalCopilot) {
    return {
      authorized: false,
      status: 403,
      code: "OWNER_COPILOT_OPT_IN_REQUIRED",
      message:
        "O dono do personagem não autorizou cobertura pelo Copiloto MCP nas preferências de ausência.",
      shouldRevokeLeaseId: activeLease.id,
      shouldRevokeReason: "policy_changed",
    };
  }

  if (activeLease.policyVersion !== ownerPref.policyVersion) {
    return {
      authorized: false,
      status: 409,
      code: "OWNER_POLICY_CHANGED",
      message:
        "O jogador alterou sua preferência de ausência; a concessão anterior foi invalidada.",
      shouldRevokeLeaseId: activeLease.id,
      shouldRevokeReason: "policy_changed",
    };
  }

  // 9) Validação de turno / AoO / bloqueios de reação exclusivos do dono
  if (intent === "combat_action" || intent === "aoo_reaction") {
    if (combat.pendingHellfireShield) {
      return {
        authorized: false,
        status: 409,
        code: "PENDING_HELLFIRE_SHIELD_OWNER_ONLY",
        message:
          "Escudo Infernal consome Constituição e exige decisão do dono ou intervenção do Mestre.",
      };
    }

    if (hasBlockingPendingRolls(combat)) {
      return {
        authorized: false,
        status: 409,
        code: "PENDING_ROLL_BLOCKING",
        message:
          "Há rolagem interativa pendente bloqueando o combate. Resolva a rolagem pendente primeiro.",
      };
    }

    if (combat.pendingAoo) {
      if (combat.pendingAoo.reactorId !== targetCombatant.id) {
        return {
          authorized: false,
          status: 409,
          code: "NOT_COMBATANT_TURN",
          message: "Há um Ataque de Oportunidade pendente de outro combatente.",
        };
      }
    } else {
      const active = combat.initiative.length > 0 ? currentActor(combat) : null;
      if (!active || active.id !== targetCombatant.id) {
        return {
          authorized: false,
          status: 409,
          code: "NOT_COMBATANT_TURN",
          message: `Não é o turno de ${targetCombatant.name}.`,
        };
      }
    }
  }

  const effective = computeEffectiveLeasePermissions(ownerPref, activeLease);
  const effectiveResources: GmPcResourcePermissions = {
    allowConsumables: effective.allowedResourceKinds.has("consumables"),
    allowSpellSlots: effective.allowedResourceKinds.has("spell_slots"),
    allowDailyAbilities: effective.allowedResourceKinds.has("daily_abilities"),
    allowArtifactPowers: effective.allowedResourceKinds.has("artifact_powers"),
  };

  return {
    authorized: true,
    mode: "pc_lease_copilot",
    lease: activeLease,
    ownerPreference: ownerPref,
    effectiveResourceKinds: effective.allowedResourceKinds,
    effectiveResources,
  };
}

// =========================================================================
// Percepção estrita do personagem e filtragem de ações legais/recursos
// =========================================================================

/**
 * Constrói a projeção tática estritamente sob a percepção do próprio PC ausente
 * (`combatant_perception` sempre; nunca visão de Mestre, portas secretas ou PV exato de inimigos).
 */
export function buildAbsentPcPerceptionProjection(params: {
  run: GmEncounterRunData;
  actor: Combatant;
  doors?: readonly GmMapDoor[];
}): DelegatedPerceptionProjection {
  return buildDelegatedPerceptionProjection({
    run: params.run,
    actor: params.actor,
    visibilityPolicy: "combatant_perception",
    doors: params.doors,
  });
}

function isOwnerOnlyReactionAction(action: CombatAction): boolean {
  return (
    action.type === "hellfire-shield-react" ||
    action.type === "toggle-hellfire-shield" ||
    action.type === "swap-weapon" ||
    action.type === "resolve-roll" ||
    action.type === "resolve-rolls-batch"
  );
}

export interface AbsentPcLegalActionsResult {
  perception: DelegatedPerceptionProjection;
  rawLegalCount: number;
  perceptionFilteredCount: number;
  blockedByResourcePolicyCount: number;
  allowedLegalActions: CombatAction[];
  serializedLegalActions: Array<{
    actionKey: string;
    type: CombatAction["type"];
    description: string;
    action: CombatAction;
  }>;
}

/**
 * Calcula a lista fechada de ações legais para o PC ausente aplicando cumulativamente:
 * 1) `getLegalActions(combat, actor.id)` do motor canônico;
 * 2) Percepção real do personagem (`combatant_perception`);
 * 3) Interseção de recursos/ações entre opt-in do dono e concessão do Mestre;
 * 4) Bloqueio absoluto de troca/descarte permanente de arma e reações exclusivas do dono.
 */
export function computeAbsentPcLegalActions(params: {
  run: GmEncounterRunData;
  actor: Combatant;
  ownerPref: GmMemberAbsencePreference;
  lease: Pick<GmPcControlLeaseRecord, "allowedActionKinds" | "allowedResourceKinds">;
  doors?: readonly GmMapDoor[];
}): AbsentPcLegalActionsResult {
  const { run, actor, ownerPref, lease, doors } = params;
  const perception = buildAbsentPcPerceptionProjection({ run, actor, doors });
  const rawLegal = getLegalActions(run.combat, actor.id);
  const perceptionFiltered = filterLegalActionsByPerception(
    rawLegal,
    actor.id,
    perception,
  );
  const withoutOwnerOnly = perceptionFiltered.filter((a) => !isOwnerOnlyReactionAction(a));
  const allowedLegalActions = filterLegalActionsForPcLease(
    withoutOwnerOnly,
    actor,
    ownerPref,
    lease,
  );
  const blockedByResourcePolicyCount = Math.max(
    0,
    perceptionFiltered.length - allowedLegalActions.length,
  );

  return {
    perception,
    rawLegalCount: rawLegal.length,
    perceptionFilteredCount: perceptionFiltered.length,
    blockedByResourcePolicyCount,
    allowedLegalActions,
    serializedLegalActions: allowedLegalActions.map((action) => ({
      actionKey: computeLegalActionKey(action),
      type: action.type,
      description: describeLegalAction(action, run.combat.combatants),
      action,
    })),
  };
}

export type AbsentPcActionSelectionResult =
  | {
      ok: true;
      matched: CombatAction;
      actionKey: string;
      description: string;
      perception: DelegatedPerceptionProjection;
    }
  | {
      ok: false;
      status: 400 | 403;
      code: "PC_LEASE_RESOURCE_FORBIDDEN" | "ILLEGAL_ACTION";
      message: string;
      details?: Record<string, unknown>;
    };

/**
 * Valida a ação escolhida pelo Copiloto contra:
 * 1) Bloqueios de recursos/consentimento (retornando `PC_LEASE_RESOURCE_FORBIDDEN` claro);
 * 2) Casamento exato contra a lista fechada filtrada por percepção + motor (`ILLEGAL_ACTION`).
 */
export function selectAndValidateAbsentPcAction(params: {
  run: GmEncounterRunData;
  actor: Combatant;
  ownerPref: GmMemberAbsencePreference;
  lease: Pick<GmPcControlLeaseRecord, "allowedActionKinds" | "allowedResourceKinds">;
  doors?: readonly GmMapDoor[];
  selector: { actionKey?: string; action?: CombatAction };
}): AbsentPcActionSelectionResult {
  const { run, actor, ownerPref, lease, doors, selector } = params;
  const computed = computeAbsentPcLegalActions({ run, actor, ownerPref, lease, doors });

  // Primeiro verifica se o Copiloto tentou explicitamente uma ação bloqueada por política de recursos/troca
  const explicitCandidate: CombatAction | null =
    selector.action ??
    matchActionAgainstLegal(
      filterLegalActionsByPerception(
        getLegalActions(run.combat, actor.id),
        actor.id,
        computed.perception,
      ),
      { actionKey: selector.actionKey },
    )?.matched ??
    null;

  if (explicitCandidate) {
    if (explicitCandidate.actorId !== actor.id) {
      return {
        ok: false,
        status: 400,
        code: "ILLEGAL_ACTION",
        message: "O actorId da ação não corresponde ao personagem ausente autorizado.",
      };
    }
    if (isOwnerOnlyReactionAction(explicitCandidate)) {
      const cls = classifyCombatAction(explicitCandidate, actor);
      return {
        ok: false,
        status: 403,
        code: "PC_LEASE_RESOURCE_FORBIDDEN",
        message: `Ação bloqueada no controle temporário por Copiloto (${cls.labelPt}).`,
        details: { resourceKind: cls.resourceKind },
      };
    }
    const policyCheck = isActionPermittedByLease(
      explicitCandidate,
      actor,
      ownerPref,
      lease,
    );
    if (!policyCheck.ok) {
      return {
        ok: false,
        status: 403,
        code: "PC_LEASE_RESOURCE_FORBIDDEN",
        message: policyCheck.reason,
        details: {
          resourceKind: policyCheck.resourceKind,
          allowedResourceKinds: [...lease.allowedResourceKinds],
        },
      };
    }
  }

  const matched = matchActionAgainstLegal(computed.allowedLegalActions, selector);
  if (!matched) {
    return {
      ok: false,
      status: 400,
      code: "ILLEGAL_ACTION",
      message:
        "Ação recusada pelo motor do DVinte: não pertence às ações legais e percebidas atuais do personagem ausente. Releia get_absent_pc_turn_context.",
      details: { legalActionCount: computed.allowedLegalActions.length },
    };
  }

  return {
    ok: true,
    matched: matched.matched,
    actionKey: matched.actionKey,
    description: describeLegalAction(matched.matched, run.combat.combatants),
    perception: computed.perception,
  };
}

// =========================================================================
// Contrato de autorização para rolagem interativa delegada do PC ausente
// =========================================================================

export type AbsentPcRollAuthorizationResult =
  | {
      authorized: true;
      alreadyResolved: boolean;
      source: "delegated";
      lease: GmPcControlLeaseRecord;
      ownerPreference: GmMemberAbsencePreference;
    }
  | {
      authorized: false;
      status: 400 | 403 | 409 | 503;
      code: AbsentPlayerCopilotErrorCode;
      message: string;
      shouldRevokeLeaseId?: string;
      shouldRevokeReason?: string;
      shouldExpireLeaseId?: string;
    };

/**
 * Valida autorização para o Copiloto MCP solicitar a rolagem canônica do servidor
 * (`resolve-roll`) para um pedido pendente do PC ausente.
 * Nunca aceita valor de dado do cliente e nunca permite rolar pedido de outro participante.
 */
export function authorizeAbsentPcRollResolution(
  input: Omit<ResolveAbsentPlayerCopilotControlInput, "intent"> & {
    request: PendingRollRequest;
    expectedRollVersion?: number;
  },
): AbsentPcRollAuthorizationResult {
  const control = resolveAbsentPlayerCopilotControl({
    ...input,
    intent: "pending_roll",
  });
  if (!control.authorized) {
    return control;
  }

  const { request, targetCombatant, nowMs, expectedRollVersion } = input;

  if (request.actorId !== targetCombatant.id) {
    return {
      authorized: false,
      status: 403,
      code: "ROLL_ACTOR_MISMATCH",
      message:
        "Este pedido de rolagem pertence a outro combatente e não pode ser resolvido por esta concessão.",
    };
  }

  if (
    request.authorizedOwnerUserId &&
    request.authorizedOwnerUserId !== control.lease.ownerUserId
  ) {
    return {
      authorized: false,
      status: 403,
      code: "ROLL_ACTOR_MISMATCH",
      message: "O dono autorizado deste pedido de rolagem não corresponde ao dono da concessão.",
    };
  }

  // Sem segunda rolagem para o mesmo pedido já liquidado
  if (request.status !== "pending") {
    return {
      authorized: true,
      alreadyResolved: true,
      source: "delegated",
      lease: control.lease,
      ownerPreference: control.ownerPreference,
    };
  }

  if (expectedRollVersion !== undefined && request.version !== expectedRollVersion) {
    return {
      authorized: false,
      status: 409,
      code: "ROLL_VERSION_CONFLICT",
      message: `Versão da rolagem desatualizada (esperada ${expectedRollVersion}, atual ${request.version}).`,
    };
  }

  if (nowMs < request.availableAtMs) {
    return {
      authorized: false,
      status: 409,
      code: "ROLL_NOT_AVAILABLE_YET",
      message: "A janela de rolagem ainda não está disponível.",
    };
  }

  return {
    authorized: true,
    alreadyResolved: false,
    source: "delegated",
    lease: control.lease,
    ownerPreference: control.ownerPreference,
  };
}

/**
 * Avalia pós-ação (e pós-rolagem) se a concessão de PC ausente deve ser encerrada (`completed`).
 * Nunca desfaz uma ação ou rolagem já liquidada pelo motor.
 */
export function evaluatePostRollAbsentPcLeaseCompletion(params: {
  lease: GmPcControlLeaseRecord;
  combatantId: string;
  prevRound: number;
  prevTurnIndex: number;
  wasInitiativePhase: boolean;
  wasOwnTurn: boolean;
  nextCombat: CombatState;
}): { shouldComplete: boolean; reason?: string } {
  const {
    lease,
    combatantId,
    prevRound,
    prevTurnIndex,
    wasInitiativePhase,
    wasOwnTurn,
    nextCombat,
  } = params;

  if (nextCombat.status !== "active") {
    return { shouldComplete: true, reason: "encounter_ended" };
  }

  if (lease.scopeKind !== "single_turn") {
    return evaluatePostActionLeaseCompletion({
      lease,
      prevRound,
      prevTurnIndex,
      wasPendingAoo: false,
      nextCombat,
    });
  }

  if (
    nextCombat.round !== prevRound ||
    nextCombat.turnIndex !== prevTurnIndex
  ) {
    return { shouldComplete: true, reason: "turn_ended" };
  }

  const remainingOwnPendingRolls = (nextCombat.interactiveRolls?.pending ?? []).some(
    (p) => p.status === "pending" && p.actorId === combatantId,
  );
  if (remainingOwnPendingRolls) {
    return { shouldComplete: false };
  }

  const nextActiveId =
    nextCombat.initiative.length > 0 ? currentActor(nextCombat).id : null;
  const isNowOwnTurn =
    nextCombat.interactiveRolls?.phase !== "initiative" &&
    (nextActiveId === combatantId || nextCombat.pendingAoo?.reactorId === combatantId);

  if (wasInitiativePhase && nextCombat.interactiveRolls?.phase !== "initiative" && !isNowOwnTurn) {
    return { shouldComplete: true, reason: "roll_resolved" };
  }

  if (!wasOwnTurn && !wasInitiativePhase && !isNowOwnTurn) {
    return { shouldComplete: true, reason: "roll_resolved" };
  }

  return { shouldComplete: false };
}

export interface AbsentPcLeaseSummaryView {
  leaseId: string;
  combatantId: string;
  scopeKind: GmPcControlLeaseRecord["scopeKind"];
  aiTactic: GmPcTacticalPosture;
  reason: string;
  startRound: number;
  startTurnIndex: number;
  maxRound: number | null;
  expiresAt: string;
  allowedResourceKinds: GmPcResourceKind[];
  effectiveResources: GmPcResourcePermissions;
}

export function buildAbsentPcLeaseSummaryView(
  lease: GmPcControlLeaseRecord,
  effectiveResources: GmPcResourcePermissions,
): AbsentPcLeaseSummaryView {
  return {
    leaseId: lease.id,
    combatantId: lease.combatantId,
    scopeKind: lease.scopeKind,
    aiTactic: lease.aiTactic,
    reason: lease.reason,
    startRound: lease.startRound,
    startTurnIndex: lease.startTurnIndex,
    maxRound: lease.maxRound,
    expiresAt: new Date(lease.expiresAtMs).toISOString(),
    allowedResourceKinds: [...lease.allowedResourceKinds],
    effectiveResources: { ...effectiveResources },
  };
}
