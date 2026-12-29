import { z } from "zod";
import { currentActor, getLegalActions } from "@/lib/rules/combat/engine";
import type { CombatAction, CombatState, Combatant } from "@/lib/rules/types";
import type { GmSessionPresenceState } from "./presence";

// =========================================================================
// Tipos canônicos — Política de Ausência, Opt-in e Lease Temporário de PC
// =========================================================================

export type GmPcLeaseController = "gm_manual" | "game_ai" | "copilot";

export type GmPcLeaseGrantOrigin =
  | "punctual_absence"
  | "session_total_absence"
  | "voluntary_peer"
  | "absent_copilot";

export const PC_LEASE_GRANT_ORIGIN_LABELS: Record<GmPcLeaseGrantOrigin, string> = {
  punctual_absence: "Ausência pontual",
  session_total_absence: "Ausência total na sessão",
  voluntary_peer: "Delegação voluntária a colega",
  absent_copilot: "Copiloto MCP (ausência)",
};

export type GmPcLeaseScopeKind =
  | "single_turn"
  | "until_return"
  | "max_rounds"
  | "until_encounter_end";

export type GmPcLeaseStatus = "active" | "revoked" | "expired" | "completed";

export type GmPcTacticalPosture =
  | "balanced"
  | "defensive"
  | "aggressive"
  | "protect_allies";

export type GmPcActionKind =
  | "movement"
  | "basic_attack"
  | "defense"
  | "maneuvers"
  | "reactions"
  | "spells"
  | "consumables"
  | "daily_abilities"
  | "artifact_powers"
  | "weapon_swap";

export type GmPcResourceKind =
  | "none"
  | "consumables"
  | "spell_slots"
  | "daily_abilities"
  | "artifact_powers";

export interface GmPcResourcePermissions {
  /** Poções, pergaminhos, varinhas, itens com carga e amarras consumíveis (default: false). */
  allowConsumables: boolean;
  /** Slots de magia / preparações diárias (default: false). */
  allowSpellSlots: boolean;
  /** Usos diários de classe: Fúria, Destruir o Mal, Impor Mãos, etc. (default: false). */
  allowDailyAbilities: boolean;
  /** Poderes e cargas de artefatos de campanha (default: false). */
  allowArtifactPowers: boolean;
}

export interface GmCampaignAbsencePolicy {
  /** Se a campanha permite concessão de controle temporário de PC ausente (default: false, fail-closed). */
  allowTemporaryControl: boolean;
  /** Permite modo Manual — Mestre quando também autorizado pelo jogador. */
  allowGmManual: boolean;
  /** Permite modo Automático — IA local quando também autorizado pelo jogador. */
  allowLocalAi: boolean;
  /** Reservado para P1 (Fatia D — Copiloto MCP): mantido desligado até homologação. */
  allowExternalCopilot: boolean;
  /** Teto padrão de recursos da campanha (conservador por padrão: tudo false). */
  defaultResources: GmPcResourcePermissions;
  /** Comportamento no retorno: servidor restitui controle automaticamente antes da próxima ação. */
  returnBehavior: "auto_return";
}

export interface GmMemberAbsencePreference {
  policyVersion: number;
  allowGmManual: boolean;
  allowLocalAi: boolean;
  /** Opt-in explícito futuro para P1 (Copiloto MCP). Default false. */
  allowExternalCopilot: boolean;
  resources: GmPcResourcePermissions;
  preferredAiTactic: GmPcTacticalPosture;
  updatedAt?: string;
}

export const DEFAULT_GM_PC_RESOURCE_PERMISSIONS: GmPcResourcePermissions = {
  allowConsumables: false,
  allowSpellSlots: false,
  allowDailyAbilities: false,
  allowArtifactPowers: false,
};

export const DEFAULT_GM_CAMPAIGN_ABSENCE_POLICY: GmCampaignAbsencePolicy = {
  allowTemporaryControl: false,
  allowGmManual: true,
  allowLocalAi: true,
  allowExternalCopilot: false,
  defaultResources: { ...DEFAULT_GM_PC_RESOURCE_PERMISSIONS },
  returnBehavior: "auto_return",
};

export const DEFAULT_GM_MEMBER_ABSENCE_PREFERENCE: GmMemberAbsencePreference = {
  policyVersion: 0,
  allowGmManual: false,
  allowLocalAi: false,
  allowExternalCopilot: false,
  resources: { ...DEFAULT_GM_PC_RESOURCE_PERMISSIONS },
  preferredAiTactic: "balanced",
};

export const DEFAULT_CONSERVATIVE_ACTION_KINDS: readonly GmPcActionKind[] = [
  "movement",
  "basic_attack",
  "defense",
  "maneuvers",
  "reactions",
];

export const DEFAULT_CONSERVATIVE_RESOURCE_KINDS: readonly GmPcResourceKind[] = ["none"];

export const DEFAULT_PC_LEASE_TTL_MINUTES = 60;
export const MAX_PC_LEASE_TTL_MINUTES = 180;

export const PC_LEASE_CONTROLLER_LABELS: Record<GmPcLeaseController, string> = {
  gm_manual: "Mestre temporário",
  game_ai: "IA local",
  copilot: "Copiloto",
};

export const PC_LEASE_SCOPE_LABELS: Record<GmPcLeaseScopeKind, string> = {
  single_turn: "Apenas este turno",
  until_return: "Até o jogador retornar",
  max_rounds: "Limite de rodadas",
  until_encounter_end: "Até o fim do encontro",
};

export const PC_AI_TACTIC_LABELS: Record<GmPcTacticalPosture, string> = {
  balanced: "Equilibrada (atacar / sobreviver)",
  defensive: "Defensiva (sobreviver / recuar)",
  aggressive: "Agressiva (pressionar inimigos)",
  protect_allies: "Proteger aliados (estabilizar / cobrir)",
};

export const PC_RESOURCE_LABELS: Record<Exclude<GmPcResourceKind, "none">, string> = {
  consumables: "Poções, cargas e consumíveis",
  spell_slots: "Magias e slots preparados",
  daily_abilities: "Usos diários (Fúria, Destruir o Mal, Impor Mãos)",
  artifact_powers: "Poderes e cargas de artefatos",
};

// =========================================================================
// Schemas Zod estritos
// =========================================================================

export const gmPcResourcePermissionsSchema = z
  .object({
    allowConsumables: z.boolean().default(false),
    allowSpellSlots: z.boolean().default(false),
    allowDailyAbilities: z.boolean().default(false),
    allowArtifactPowers: z.boolean().default(false),
  })
  .strict();

export const gmCampaignAbsencePolicySchema = z
  .object({
    allowTemporaryControl: z.boolean().default(false),
    allowGmManual: z.boolean().default(true),
    allowLocalAi: z.boolean().default(true),
    allowExternalCopilot: z.boolean().default(false),
    defaultResources: gmPcResourcePermissionsSchema.default({
      ...DEFAULT_GM_PC_RESOURCE_PERMISSIONS,
    }),
    returnBehavior: z.literal("auto_return").default("auto_return"),
  })
  .strict();

export const updateMemberAbsencePreferenceSchema = z
  .object({
    allowGmManual: z.boolean(),
    allowLocalAi: z.boolean(),
    allowExternalCopilot: z.boolean().optional().default(false),
    resources: gmPcResourcePermissionsSchema.default({
      ...DEFAULT_GM_PC_RESOURCE_PERMISSIONS,
    }),
    preferredAiTactic: z
      .enum(["balanced", "defensive", "aggressive", "protect_allies"])
      .default("balanced"),
  })
  .strict();

export const createPcControlLeaseSchema = z
  .object({
    combatantId: z.string().trim().min(1).max(100),
    controller: z.enum(["gm_manual", "game_ai"]),
    reason: z.string().trim().min(3, "Informe o motivo da assunção temporária.").max(240),
    scopeKind: z
      .enum(["single_turn", "until_return", "max_rounds", "until_encounter_end"])
      .default("single_turn"),
    maxRoundsCount: z.number().int().min(1).max(10).optional(),
    ttlMinutes: z
      .number()
      .int()
      .min(5)
      .max(MAX_PC_LEASE_TTL_MINUTES)
      .default(DEFAULT_PC_LEASE_TTL_MINUTES),
    aiTactic: z
      .enum(["balanced", "defensive", "aggressive", "protect_allies"])
      .optional(),
    allowedResources: gmPcResourcePermissionsSchema.default({
      ...DEFAULT_GM_PC_RESOURCE_PERMISSIONS,
    }),
    expectedRevision: z.number().int().min(1),
    idempotencyKey: z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/),
  })
  .strict()
  .superRefine((val, ctx) => {
    if (val.scopeKind === "max_rounds" && val.maxRoundsCount === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["maxRoundsCount"],
        message: "Informe o número máximo de rodadas (1 a 10).",
      });
    }
  });

export const controlPcLeaseActionSchema = z
  .object({
    action: z.enum(["revoke", "reclaim"]),
    reason: z.string().trim().max(240).optional(),
  })
  .strict();

// =========================================================================
// Estruturas de Lease (domínio + projeção pública segura)
// =========================================================================

export interface GmPcControlLeaseRecord {
  id: string;
  campaignId: string;
  sessionId: string;
  encounterRunId: string;
  gmHeroId: string;
  combatantId: string;
  ownerUserId: string;
  grantedByGmUserId: string;
  grantedByUserId?: string | null;
  delegateUserId?: string | null;
  grantOrigin?: GmPcLeaseGrantOrigin;
  controller: GmPcLeaseController;
  authorizedClientId: string | null;
  authorizedGrantId: string | null;
  reason: string;
  policyVersion: number;
  scopeKind: GmPcLeaseScopeKind;
  allowedActionKinds: readonly GmPcActionKind[];
  allowedResourceKinds: readonly GmPcResourceKind[];
  aiTactic: GmPcTacticalPosture;
  startRound: number;
  startTurnIndex: number;
  maxRound: number | null;
  status: GmPcLeaseStatus;
  revocationReason: string | null;
  revokedByUserId: string | null;
  revision: number;
  createdAtMs: number;
  expiresAtMs: number;
  revokedAtMs: number | null;
  completedAtMs: number | null;
}

export interface PublicPcControlLeaseView {
  id: string;
  encounterRunId: string;
  gmHeroId: string;
  combatantId: string;
  ownerUserId: string;
  controller: GmPcLeaseController;
  grantOrigin?: GmPcLeaseGrantOrigin;
  reason: string;
  scopeKind: GmPcLeaseScopeKind;
  allowedResourceKinds: GmPcResourceKind[];
  aiTactic: GmPcTacticalPosture;
  startRound: number;
  maxRound: number | null;
  expiresAt: string;
  revision: number;
}

export interface ReclaimedPcControlNotice {
  leaseId: string;
  heroId: string;
  heroName: string;
  controller: GmPcLeaseController;
  revokedAt: string;
  revocationReason: string;
}

// =========================================================================
// Normalização, Interseção de Política e Classificação de Ações/Recursos
// =========================================================================

export function normalizeCampaignAbsencePolicy(
  raw?: Partial<GmCampaignAbsencePolicy> | null,
): GmCampaignAbsencePolicy {
  if (!raw) {
    return {
      ...DEFAULT_GM_CAMPAIGN_ABSENCE_POLICY,
      defaultResources: { ...DEFAULT_GM_PC_RESOURCE_PERMISSIONS },
    };
  }
  return {
    allowTemporaryControl: Boolean(raw.allowTemporaryControl),
    allowGmManual: raw.allowGmManual !== false,
    allowLocalAi: raw.allowLocalAi !== false,
    allowExternalCopilot: Boolean(raw.allowExternalCopilot),
    defaultResources: {
      allowConsumables: Boolean(raw.defaultResources?.allowConsumables),
      allowSpellSlots: Boolean(raw.defaultResources?.allowSpellSlots),
      allowDailyAbilities: Boolean(raw.defaultResources?.allowDailyAbilities),
      allowArtifactPowers: Boolean(raw.defaultResources?.allowArtifactPowers),
    },
    returnBehavior: "auto_return",
  };
}

export function normalizeMemberAbsencePreference(
  raw?: Partial<GmMemberAbsencePreference> | null,
): GmMemberAbsencePreference {
  if (!raw) {
    return {
      ...DEFAULT_GM_MEMBER_ABSENCE_PREFERENCE,
      resources: { ...DEFAULT_GM_PC_RESOURCE_PERMISSIONS },
    };
  }
  return {
    policyVersion:
      typeof raw.policyVersion === "number" && Number.isInteger(raw.policyVersion)
        ? Math.max(0, raw.policyVersion)
        : 0,
    allowGmManual: Boolean(raw.allowGmManual),
    allowLocalAi: Boolean(raw.allowLocalAi),
    allowExternalCopilot: Boolean(raw.allowExternalCopilot),
    resources: {
      allowConsumables: Boolean(raw.resources?.allowConsumables),
      allowSpellSlots: Boolean(raw.resources?.allowSpellSlots),
      allowDailyAbilities: Boolean(raw.resources?.allowDailyAbilities),
      allowArtifactPowers: Boolean(raw.resources?.allowArtifactPowers),
    },
    preferredAiTactic:
      raw.preferredAiTactic === "defensive" ||
      raw.preferredAiTactic === "aggressive" ||
      raw.preferredAiTactic === "protect_allies"
        ? raw.preferredAiTactic
        : "balanced",
    ...(raw.updatedAt ? { updatedAt: raw.updatedAt } : {}),
  };
}

export function resourcePermissionsToKinds(
  perms: GmPcResourcePermissions,
): GmPcResourceKind[] {
  const kinds: GmPcResourceKind[] = ["none"];
  if (perms.allowConsumables) kinds.push("consumables");
  if (perms.allowSpellSlots) kinds.push("spell_slots");
  if (perms.allowDailyAbilities) kinds.push("daily_abilities");
  if (perms.allowArtifactPowers) kinds.push("artifact_powers");
  return kinds;
}

export function actionKindsForResources(
  perms: GmPcResourcePermissions,
): GmPcActionKind[] {
  const kinds: GmPcActionKind[] = [...DEFAULT_CONSERVATIVE_ACTION_KINDS];
  if (perms.allowConsumables) kinds.push("consumables");
  if (perms.allowSpellSlots) kinds.push("spells");
  if (perms.allowDailyAbilities) kinds.push("daily_abilities");
  if (perms.allowArtifactPowers) kinds.push("artifact_powers");
  return kinds;
}

/**
 * Calcula a interseção efetiva entre:
 * 1) opt-in atual do dono do PC (teto inviolável do jogador),
 * 2) política da campanha e
 * 3) limites da lease específica concedida pelo Mestre.
 * O Mestre NUNCA pode ampliar o que o jogador não permitiu.
 */
export function computeEffectiveLeasePermissions(
  ownerPref: GmMemberAbsencePreference,
  lease: Pick<GmPcControlLeaseRecord, "allowedActionKinds" | "allowedResourceKinds">,
): {
  allowedActionKinds: Set<GmPcActionKind>;
  allowedResourceKinds: Set<GmPcResourceKind>;
} {
  const ownerResources = new Set<GmPcResourceKind>(
    resourcePermissionsToKinds(ownerPref.resources),
  );
  const ownerActions = new Set<GmPcActionKind>(
    actionKindsForResources(ownerPref.resources),
  );

  const allowedResourceKinds = new Set<GmPcResourceKind>(["none"]);
  for (const r of lease.allowedResourceKinds) {
    if (r === "none" || ownerResources.has(r)) {
      allowedResourceKinds.add(r);
    }
  }

  const allowedActionKinds = new Set<GmPcActionKind>();
  for (const a of lease.allowedActionKinds) {
    // Nunca libera weapon_swap permanente em controle temporário
    if (a === "weapon_swap") continue;
    if (ownerActions.has(a)) {
      allowedActionKinds.add(a);
    }
  }

  return { allowedActionKinds, allowedResourceKinds };
}

export interface ActionClassification {
  actionKind: GmPcActionKind;
  resourceKind: GmPcResourceKind;
  alwaysSafeFallback: boolean;
  labelPt: string;
}

/**
 * Classifica cada `CombatAction` segundo o impacto em recursos permanentes/diários/cargas.
 */
export function classifyCombatAction(
  action: CombatAction,
  actor?: Combatant,
): ActionClassification {
  switch (action.type) {
    case "end-turn":
      return {
        actionKind: "defense",
        resourceKind: "none",
        alwaysSafeFallback: true,
        labelPt: "Encerrar turno",
      };
    case "decline-aoo":
      return {
        actionKind: "reactions",
        resourceKind: "none",
        alwaysSafeFallback: true,
        labelPt: "Recusar Ataque de Oportunidade",
      };
    case "resolve-roll":
    case "resolve-rolls-batch":
      return {
        actionKind: "reactions",
        resourceKind: "none",
        alwaysSafeFallback: true,
        labelPt: "Resolver rolagem pendente",
      };
    case "aoo":
      return {
        actionKind: "reactions",
        resourceKind: "none",
        alwaysSafeFallback: false,
        labelPt: "Ataque de Oportunidade",
      };
    case "move":
    case "five-foot-step":
    case "climb":
    case "hop-up":
    case "jump-down":
    case "long-jump":
    case "fly":
    case "stand-up":
    case "face":
      return {
        actionKind: "movement",
        resourceKind: "none",
        alwaysSafeFallback: false,
        labelPt: "Movimento / posicionamento",
      };
    case "attack":
    case "full-attack":
    case "charge":
    case "power-attack":
    case "combat-expertise":
      return {
        actionKind: "basic_attack",
        resourceKind: "none",
        alwaysSafeFallback: false,
        labelPt: "Ataque básico / postura",
      };
    case "total-defense":
    case "withdraw":
    case "stabilize":
    case "wake-ally":
    case "extinguish-brimstone":
      return {
        actionKind: "defense",
        resourceKind: "none",
        alwaysSafeFallback: action.type === "total-defense",
        labelPt: "Defesa / estabilização",
      };
    case "grapple-start":
    case "grapple-pin":
    case "grapple-escape":
    case "grapple-damage":
    case "grapple-release":
      return {
        actionKind: "maneuvers",
        resourceKind: "none",
        alwaysSafeFallback: false,
        labelPt: "Manobra de combate",
      };
    case "grapple-hog-tie":
      // Consome corda/algemas do inventário
      return {
        actionKind: "consumables",
        resourceKind: "consumables",
        alwaysSafeFallback: false,
        labelPt: "Algemar/Amarrar (consome item de restrição)",
      };
    case "use-item":
      return {
        actionKind: "consumables",
        resourceKind: "consumables",
        alwaysSafeFallback: false,
        labelPt: "Consumível / poção / carga de item",
      };
    case "convert-cleric-cure":
    case "convert-cleric-inflict":
    case "cast":
      return {
        actionKind: "spells",
        resourceKind: "spell_slots",
        alwaysSafeFallback: false,
        labelPt: "Conjuração de magia (gasta slot/preparação)",
      };
    case "artifact-cast":
      return {
        actionKind: "artifact_powers",
        resourceKind: "artifact_powers",
        alwaysSafeFallback: false,
        labelPt: "Ativação de poder de artefato",
      };
    case "major-cloak-command":
      return {
        actionKind: "daily_abilities", resourceKind: "daily_abilities", alwaysSafeFallback: false,
        labelPt: "Manto do Deslocamento Maior (reserva diária)",
      };
    case "rage":
    case "smite":
    case "lay-on-hands":
    case "greater-turn-undead":
    case "turn-undead":
    case "divine-wholeness":
    case "transform":
      return {
        actionKind: "daily_abilities",
        resourceKind: "daily_abilities",
        alwaysSafeFallback: false,
        labelPt: "Habilidade de uso diário",
      };
    case "revert-form":
      return {
        actionKind: "maneuvers",
        resourceKind: "none",
        alwaysSafeFallback: false,
        labelPt: "Retornar à forma natural",
      };
    case "morphic-weapon":
    case "morphic-heal":
      return {
        actionKind: "maneuvers",
        resourceKind: "none",
        alwaysSafeFallback: false,
        labelPt: "Habilidade mórfica (Metamorfo de Guerra)",
      };
    case "command-companion":
      return {
        actionKind: "maneuvers",
        resourceKind: "none",
        alwaysSafeFallback: false,
        labelPt: "Comandar companheiro animal",
      };
    case "dominate-command":
      return {
        actionKind: "spells",
        resourceKind: "spell_slots",
        alwaysSafeFallback: false,
        labelPt: "Redirecionar Dominar Pessoa",
      };
    case "hellfire-practice-enlarge": // Private local dispatcher only.
    case "hellfire-practice-stow":
    case "dancing-practice-launch": // Local-only dispatcher, never via Mesa lease.
    case "dancing-practice-retrieve":
    case "throw-weapon": // Local training only; server schema rejects this action.
    case "weapon-defending-allocation":
    case "weapon-element-command": // Modifica estado persistente de equipamento: nunca por lease.
    case "swap-weapon":
      return {
        actionKind: "weapon_swap",
        resourceKind: "none",
        alwaysSafeFallback: false,
        labelPt: "Trocar/largar equipamento",
      };
    case "monster-ability": {
      const spec = actor?.abilitiesSpec?.find((s) => s.id === action.abilityId);
      if (spec?.uses) {
        return {
          actionKind: "daily_abilities",
          resourceKind: "daily_abilities",
          alwaysSafeFallback: false,
          labelPt: "Habilidade com usos limitados",
        };
      }
      return {
        actionKind: "basic_attack",
        resourceKind: "none",
        alwaysSafeFallback: false,
        labelPt: "Habilidade especial",
      };
    }
    case "warlock-invocation":
      return {
        actionKind: "spells", resourceKind: "none", alwaysSafeFallback: false,
        labelPt: "Invocação utilitária de Bruxo à vontade",
      };
    case "eldritch-blast":
    case "eldritch-glaive":
      if (action.hellfire) {
        return {
          actionKind: "daily_abilities",
          resourceKind: "daily_abilities",
          alwaysSafeFallback: false,
          labelPt: "Fogo Infernal (custa 1 dano de CON)",
        };
      }
      return {
        actionKind: "basic_attack",
        resourceKind: "none",
        alwaysSafeFallback: false,
        labelPt: "Invocação de Bruxo à vontade",
      };
    case "fiendish-resilience":
    case "hellfire-infusion":
    case "bind-vestige":
      return {
        actionKind: "daily_abilities",
        resourceKind: "daily_abilities",
        alwaysSafeFallback: false,
        labelPt: "Habilidade ou ritual de uso limitado",
      };
    case "toggle-hellfire-shield":
      return {
        actionKind: "defense",
        resourceKind: "none",
        alwaysSafeFallback: false,
        labelPt: "Alternar consentimento de Escudo Infernal",
      };
    case "hellfire-shield-react":
      return {
        actionKind: "reactions",
        resourceKind: "daily_abilities",
        alwaysSafeFallback: false,
        labelPt: "Escudo Infernal (reação com custo de 1 dano de CON)",
      };
    case "decline-hellfire-shield":
      return {
        actionKind: "reactions",
        resourceKind: "none",
        alwaysSafeFallback: true,
        labelPt: "Recusar Escudo Infernal (economizar CON)",
      };
  }
}

export function isActionPermittedByLease(
  action: CombatAction,
  actor: Combatant,
  ownerPref: GmMemberAbsencePreference,
  lease: Pick<GmPcControlLeaseRecord, "allowedActionKinds" | "allowedResourceKinds">,
): { ok: true } | { ok: false; reason: string; resourceKind: GmPcResourceKind } {
  const cls = classifyCombatAction(action, actor);
  if (cls.alwaysSafeFallback) {
    return { ok: true };
  }
  const effective = computeEffectiveLeasePermissions(ownerPref, lease);
  if (!effective.allowedActionKinds.has(cls.actionKind)) {
    return {
      ok: false,
      resourceKind: cls.resourceKind,
      reason: `Ação bloqueada pela política conservadora de controle temporário (${cls.labelPt}).`,
    };
  }
  if (!effective.allowedResourceKinds.has(cls.resourceKind)) {
    const resLabel =
      cls.resourceKind === "none" ? cls.labelPt : PC_RESOURCE_LABELS[cls.resourceKind];
    return {
      ok: false,
      resourceKind: cls.resourceKind,
      reason: `Consumo não autorizado no controle temporário: ${resLabel}.`,
    };
  }
  return { ok: true };
}

export function filterLegalActionsForPcLease(
  legalActions: readonly CombatAction[],
  actor: Combatant,
  ownerPref: GmMemberAbsencePreference,
  lease: Pick<GmPcControlLeaseRecord, "allowedActionKinds" | "allowedResourceKinds">,
): CombatAction[] {
  return legalActions.filter(
    (action) => action.type!=="major-cloak-command"&&action.spellId!=="align-weapon"&&isActionPermittedByLease(action, actor, ownerPref, lease).ok,
  );
}

// =========================================================================
// Resolver Central de Autorização (resolveActorControl & assertCombatActionAuthorized)
// =========================================================================

export type ControlIntent =
  | "combat_action"
  | "aoo_reaction"
  | "ai_step_action"
  | "ai_play_unit_turn"
  | "legal_actions_view";

export interface ResolveActorControlInput {
  featureEnabled: boolean;
  campaignId: string;
  sessionId: string;
  sessionPhase: "scene" | "combat" | "paused" | "closed";
  encounterRunId: string;
  combat: CombatState;
  nowMs: number;
  requesterUserId: string;
  requesterRole: "gm" | "player";
  intent: ControlIntent;
  targetCombatant: Combatant;
  campaignAbsencePolicy: GmCampaignAbsencePolicy;
  ownerMember?: {
    userId: string;
    status: "active" | "revoked";
    presenceState: GmSessionPresenceState;
    absencePreference: GmMemberAbsencePreference;
  } | null;
  activeLease?: GmPcControlLeaseRecord | null;
}

export type ActorControlResolution =
  | {
      authorized: true;
      mode: "owner" | "gm_npc" | "pc_lease_gm_manual" | "pc_lease_game_ai";
      lease?: GmPcControlLeaseRecord;
      ownerPreference?: GmMemberAbsencePreference;
      shouldAutoRevokeLeaseId?: string;
    }
  | {
      authorized: false;
      status: 400 | 403 | 409;
      code: string;
      message: string;
      shouldRevokeLeaseId?: string;
      shouldRevokeReason?: string;
      shouldExpireLeaseId?: string;
    };

export function resolveActorControl(
  input: ResolveActorControlInput,
): ActorControlResolution {
  const {
    featureEnabled,
    campaignId,
    sessionId,
    sessionPhase,
    encounterRunId,
    combat,
    nowMs,
    requesterUserId,
    requesterRole,
    intent,
    targetCombatant,
    campaignAbsencePolicy,
    ownerMember,
    activeLease,
  } = input;

  const isPlayerHero = Boolean(targetCombatant.team === "party" && targetCombatant.ownerId);

  // 1) Criaturas / NPCs sem dono jogador: preserva integralmente as regras existentes
  if (!isPlayerHero) {
    if (requesterRole !== "gm") {
      return {
        authorized: false,
        status: 403,
        code: "NOT_OWNER",
        message:
          intent === "aoo_reaction"
            ? "Este Ataque de Oportunidade pertence a outro participante."
            : "Você só pode agir no turno do seu próprio herói.",
      };
    }
    return { authorized: true, mode: "gm_npc" };
  }

  // 2) Herói de jogador (PC com ownerId)
  // 2a) O próprio dono autenticado
  if (requesterUserId === targetCombatant.ownerId) {
    if (ownerMember && ownerMember.status !== "active") {
      return {
        authorized: false,
        status: 403,
        code: "MEMBER_REVOKED",
        message: "Seu acesso a esta campanha foi revogado.",
      };
    }
    if (intent === "ai_step_action" || intent === "ai_play_unit_turn") {
      return {
        authorized: false,
        status: 403,
        code: "GM_ONLY_AI",
        message: "Apenas o mestre pode acionar a IA.",
      };
    }
    return {
      authorized: true,
      mode: "owner",
      ...(activeLease && activeLease.status === "active"
        ? { shouldAutoRevokeLeaseId: activeLease.id }
        : {}),
    };
  }

  // 2b) Outro jogador nunca pode controlar o herói alheio (nem ler motivo/detalhes privados)
  if (requesterRole !== "gm") {
    return {
      authorized: false,
      status: 403,
      code: "FORBIDDEN_OTHER_PLAYER_PC",
      message:
        intent === "aoo_reaction"
          ? "Este Ataque de Oportunidade pertence a outro jogador."
          : "Você só pode agir no turno do seu próprio herói.",
    };
  }

  // 2c) Mestre tentando agir sobre um PC de jogador -> exige feature flag + lease válida + ausência + política/opt-in
  const isAiIntent = intent === "ai_step_action" || intent === "ai_play_unit_turn";

  if (!featureEnabled) {
    return {
      authorized: false,
      status: isAiIntent ? 400 : 403,
      code: "PC_TEMP_CONTROL_DISABLED",
      message: isAiIntent
        ? "Não é possível rodar IA no turno de um herói de jogador."
        : intent === "aoo_reaction"
          ? "Aguardando a reação do jogador dono do herói."
          : "Aguardando o turno do jogador (use Intervenção do Mestre se precisar pular ausente).",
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

  if (!activeLease || activeLease.status !== "active") {
    return {
      authorized: false,
      status: isAiIntent ? 400 : 403,
      code: "NO_ACTIVE_PC_LEASE",
      message: isAiIntent
        ? "Não é possível rodar IA no turno de um herói de jogador sem concessão temporária ativa."
        : intent === "aoo_reaction"
          ? "Aguardando a reação do jogador dono do herói."
          : "Aguardando o turno do jogador (ative Controle Temporário se estiver ausente ou use Pular turno).",
    };
  }

  // Escopo estrito da lease (campanha, sessão, run, herói, dono)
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
      message: "A concessão temporária não corresponde a este encontro ou combatente.",
    };
  }

  // TTL expirado
  if (activeLease.expiresAtMs <= nowMs) {
    return {
      authorized: false,
      status: 409,
      code: "LEASE_EXPIRED",
      message: "A concessão temporária expirou.",
      shouldExpireLeaseId: activeLease.id,
    };
  }

  // Limite de turno / rodadas
  if (activeLease.scopeKind === "single_turn") {
    const sameTurn =
      combat.round === activeLease.startRound &&
      combat.turnIndex === activeLease.startTurnIndex;
    const isSameRoundPendingAoo =
      Boolean(combat.pendingAoo && combat.pendingAoo.reactorId === targetCombatant.id) &&
      combat.round === activeLease.startRound &&
      combat.turnIndex === activeLease.startTurnIndex;
    if (!sameTurn && !isSameRoundPendingAoo) {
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

  // Status de membro do dono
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

  // Revalidação de presença ao vivo no servidor conforme a origem da concessão:
  // - `punctual_absence`: exige presença confirmadamente `absent` (Online ou Indeterminado NUNCA autorizam).
  // - `session_total_absence`: decisão explícita de ausência total com opt-in prévio; `online` revoga imediatamente
  //   (`owner_returned`), mas `indeterminate` (ex.: janela inicial de abertura) não bloqueia a cobertura da sessão.
  // - `voluntary_peer` / `absent_copilot`: reservados para integração serial das fatias B e C (fail-closed nesta fatia A).
  const grantOrigin: GmPcLeaseGrantOrigin = activeLease.grantOrigin ?? "punctual_absence";
  if (grantOrigin === "voluntary_peer") {
    return {
      authorized: false,
      status: 403,
      code: "VOLUNTARY_PEER_NOT_INTEGRATED",
      message: "Delegação voluntária entre jogadores aguarda integração da fatia B.",
    };
  }
  if (grantOrigin === "absent_copilot") {
    return {
      authorized: false,
      status: 403,
      code: "COPILOT_PC_NOT_ENABLED",
      message: "Controle externo por Copiloto MCP de PC aguarda homologação de política (fatia C).",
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
  if (grantOrigin === "punctual_absence" && ownerMember.presenceState !== "absent") {
    return {
      authorized: false,
      status: 409,
      code: "PRESENCE_INDETERMINATE",
      message:
        "A presença do jogador está indeterminada no momento; controle temporário por ausência pontual bloqueado.",
    };
  }

  // Revalidação da política da campanha + opt-in atual + policyVersion
  if (!campaignAbsencePolicy.allowTemporaryControl) {
    return {
      authorized: false,
      status: 409,
      code: "CAMPAIGN_POLICY_DISALLOWED",
      message: "A política da campanha não autoriza controle temporário.",
      shouldRevokeLeaseId: activeLease.id,
      shouldRevokeReason: "campaign_policy_changed",
    };
  }

  const ownerPref = ownerMember.absencePreference;
  if (activeLease.policyVersion !== ownerPref.policyVersion) {
    return {
      authorized: false,
      status: 409,
      code: "OWNER_POLICY_CHANGED",
      message:
        "O jogador alterou sua preferência de ausência; a concessão anterior foi revogada.",
      shouldRevokeLeaseId: activeLease.id,
      shouldRevokeReason: "policy_changed",
    };
  }

  if (activeLease.controller === "copilot") {
    return {
      authorized: false,
      status: 403,
      code: "COPILOT_PC_NOT_ENABLED",
      message: "Controle externo por Copiloto MCP de PC aguarda homologação de política (P1).",
    };
  }

  if (activeLease.controller === "gm_manual") {
    if (!campaignAbsencePolicy.allowGmManual || !ownerPref.allowGmManual) {
      return {
        authorized: false,
        status: 409,
        code: "GM_MANUAL_POLICY_REVOKED",
        message: "O modo Manual do Mestre não está autorizado pela política/preferência atual.",
        shouldRevokeLeaseId: activeLease.id,
        shouldRevokeReason: "policy_changed",
      };
    }
    if (isAiIntent) {
      return {
        authorized: false,
        status: 409,
        code: "LEASE_CONTROLLER_MISMATCH",
        message:
          "A concessão ativa deste herói está em modo Manual (Mestre), não em IA local.",
      };
    }
    return {
      authorized: true,
      mode: "pc_lease_gm_manual",
      lease: activeLease,
      ownerPreference: ownerPref,
    };
  }

  // activeLease.controller === "game_ai"
  if (!campaignAbsencePolicy.allowLocalAi || !ownerPref.allowLocalAi) {
    return {
      authorized: false,
      status: 409,
      code: "GAME_AI_POLICY_REVOKED",
      message: "O modo Automático (IA local) não está autorizado pela política/preferência atual.",
      shouldRevokeLeaseId: activeLease.id,
      shouldRevokeReason: "policy_changed",
    };
  }
  if (intent === "combat_action" || intent === "legal_actions_view") {
    return {
      authorized: false,
      status: 409,
      code: "LEASE_CONTROLLER_MISMATCH",
      message:
        "Este herói está em modo Automático (IA local). Use os controles de IA ou troque a concessão.",
    };
  }

  return {
    authorized: true,
    mode: "pc_lease_game_ai",
    lease: activeLease,
    ownerPreference: ownerPref,
  };
}

export type CombatActionAuthResult =
  | {
      authorized: true;
      mode: "owner" | "gm_npc" | "pc_lease_gm_manual" | "pc_lease_game_ai";
      lease?: GmPcControlLeaseRecord;
      ownerPreference?: GmMemberAbsencePreference;
      shouldAutoRevokeLeaseId?: string;
    }
  | {
      authorized: false;
      status: 400 | 403 | 409;
      code: string;
      message: string;
      shouldRevokeLeaseId?: string;
      shouldRevokeReason?: string;
      shouldExpireLeaseId?: string;
    };

/**
 * Validação central completa para execução de `combat_action` (turno normal ou reação AoO).
 * Revalida: turno/AoO correto, ator correto, autorização (dono ou lease válida) e política de recursos/ações.
 */
export function assertCombatActionAuthorized(
  input: Omit<ResolveActorControlInput, "intent" | "targetCombatant"> & {
    action: CombatAction;
  },
): CombatActionAuthResult {
  const { combat, action } = input;
  const isAoo = Boolean(combat.pendingAoo);

  let targetCombatant: Combatant | undefined;
  if (isAoo) {
    targetCombatant = combat.combatants.find((c) => c.id === combat.pendingAoo!.reactorId);
    if (!targetCombatant) {
      return {
        authorized: false,
        status: 400,
        code: "INVALID_AOO_REACTOR",
        message: "Reator de AoO inválido.",
      };
    }
    if (action.actorId !== targetCombatant.id) {
      return {
        authorized: false,
        status: 400,
        code: "AOO_ACTOR_MISMATCH",
        message: "Ator da reação não corresponde ao AoO pendente.",
      };
    }
  } else {
    targetCombatant = currentActor(combat);
    if (action.actorId !== targetCombatant.id) {
      return {
        authorized: false,
        status: 409,
        code: "NOT_ACTOR_TURN",
        message: "Não é o turno deste combatente.",
      };
    }
  }

  const control = resolveActorControl({
    ...input,
    intent: isAoo ? "aoo_reaction" : "combat_action",
    targetCombatant,
  });
  if (!control.authorized) {
    return control;
  }

  if (control.mode === "pc_lease_gm_manual" && control.lease && control.ownerPreference) {
    const policyCheck = isActionPermittedByLease(
      action,
      targetCombatant,
      control.ownerPreference,
      control.lease,
    );
    if (!policyCheck.ok) {
      return {
        authorized: false,
        status: 403,
        code: "PC_LEASE_RESOURCE_FORBIDDEN",
        message: policyCheck.reason,
      };
    }

    // Garante que a ação exista nas ações legais do motor (nunca confia em campos fabricados do front)
    const legal = getLegalActions(combat, targetCombatant.id);
    const hasLegalType = legal.some(
      (candidate) =>
        candidate.type === action.type &&
        candidate.actorId === action.actorId &&
        (action.targetId === undefined || candidate.targetId === action.targetId),
    );
    if (!hasLegalType) {
      return {
        authorized: false,
        status: 400,
        code: "ILLEGAL_COMBAT_ACTION",
        message: "Ação ilegal para o estado atual do combate.",
      };
    }
  }

  return control;
}

/**
 * Avalia após uma ação bem-sucedida se a lease deve ser encerrada (completed)
 * por fim do turno único, limite de rodadas ou encerramento do combate.
 */
export function evaluatePostActionLeaseCompletion(params: {
  lease: GmPcControlLeaseRecord;
  prevRound: number;
  prevTurnIndex: number;
  wasPendingAoo: boolean;
  nextCombat: CombatState;
}): { shouldComplete: boolean; reason?: string } {
  const { lease, prevRound, prevTurnIndex, wasPendingAoo, nextCombat } = params;
  if (nextCombat.status !== "active") {
    return { shouldComplete: true, reason: "encounter_ended" };
  }
  if (lease.scopeKind === "single_turn") {
    if (wasPendingAoo && !nextCombat.pendingAoo) {
      return { shouldComplete: true, reason: "aoo_resolved" };
    }
    if (
      nextCombat.round !== prevRound ||
      nextCombat.turnIndex !== prevTurnIndex
    ) {
      return { shouldComplete: true, reason: "turn_ended" };
    }
  }
  if (
    lease.scopeKind === "max_rounds" &&
    lease.maxRound !== null &&
    nextCombat.round > lease.maxRound
  ) {
    return { shouldComplete: true, reason: "round_limit_reached" };
  }
  return { shouldComplete: false };
}

export function toPublicPcLeaseView(
  lease: GmPcControlLeaseRecord,
): PublicPcControlLeaseView {
  return {
    id: lease.id,
    encounterRunId: lease.encounterRunId,
    gmHeroId: lease.gmHeroId,
    combatantId: lease.combatantId,
    ownerUserId: lease.ownerUserId,
    controller: lease.controller,
    grantOrigin: lease.grantOrigin ?? "punctual_absence",
    reason: lease.reason,
    scopeKind: lease.scopeKind,
    allowedResourceKinds: [...lease.allowedResourceKinds],
    aiTactic: lease.aiTactic,
    startRound: lease.startRound,
    maxRound: lease.maxRound,
    expiresAt: new Date(lease.expiresAtMs).toISOString(),
    revision: lease.revision,
  };
}
