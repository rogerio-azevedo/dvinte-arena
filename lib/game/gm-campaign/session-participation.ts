import { z } from "zod";
import {
  DEFAULT_GM_PC_RESOURCE_PERMISSIONS,
  gmPcResourcePermissionsSchema,
  type GmCampaignAbsencePolicy,
  type GmMemberAbsencePreference,
  type GmPcResourcePermissions,
  type GmPcTacticalPosture,
} from "./pc-control";

// =========================================================================
// Tipos canônicos — Participação na Sessão, Ausência Total & Recompensas
// =========================================================================

export type GmSessionParticipationMode =
  | "available"
  | "absent_excluded"
  | "absent_covered";

export type GmSessionCoverageController = "gm_manual" | "game_ai";

export type GmAbsenceXpPolicy = "none" | "half" | "full";
export type GmAbsenceLootPolicy = "none" | "gold_only" | "full";

export interface GmCampaignAbsenceRewardPolicy {
  /** Regra para personagem mantido fora da sessão ("Seguir sem o personagem"). */
  excludedXp: GmAbsenceXpPolicy;
  excludedLoot: GmAbsenceLootPolicy;
  /** Regra para personagem mantido na sessão sob cobertura previamente autorizada. */
  coveredXp: GmAbsenceXpPolicy;
  coveredLoot: GmAbsenceLootPolicy;
  /** Regra para personagem que ficou fora inicialmente e entrou tarde na sessão. */
  lateJoinXp: GmAbsenceXpPolicy;
  lateJoinLoot: GmAbsenceLootPolicy;
}

export const DEFAULT_SUGGESTED_ABSENCE_REWARD_POLICY: GmCampaignAbsenceRewardPolicy = {
  excludedXp: "none",
  excludedLoot: "none",
  coveredXp: "full",
  coveredLoot: "full",
  lateJoinXp: "full",
  lateJoinLoot: "full",
};

export const PARTICIPATION_MODE_LABELS: Record<GmSessionParticipationMode, string> = {
  available: "Disponível na sessão",
  absent_excluded: "Fora da sessão (seguir sem)",
  absent_covered: "Ausente com cobertura autorizada",
};

export const ABSENCE_XP_POLICY_LABELS: Record<GmAbsenceXpPolicy, string> = {
  none: "Não recebe XP (0%)",
  half: "Recebe metade do XP (50%)",
  full: "Recebe XP completo (100%)",
};

export const ABSENCE_LOOT_POLICY_LABELS: Record<GmAbsenceLootPolicy, string> = {
  none: "Sem ouro nem itens",
  gold_only: "Apenas parte em ouro (sem itens)",
  full: "Ouro e itens normalmente",
};

export type GmSettlementParticipationBucket =
  | "available"
  | "absent_excluded"
  | "absent_covered"
  | "late_join";

export const SETTLEMENT_BUCKET_LABELS: Record<GmSettlementParticipationBucket, string> = {
  available: "Presente na sessão",
  absent_excluded: "Fora da sessão",
  absent_covered: "Cobertura autorizada",
  late_join: "Chegada tardia",
};

export interface GmSessionParticipationRecord {
  sessionId: string;
  campaignId: string;
  gmHeroId: string;
  ownerUserId: string;
  mode: GmSessionParticipationMode;
  /**
   * Quando o Mestre decide "Seguir sem o personagem" durante um combate ativo,
   * a unidade permanece na iniciativa/combate atual e esta coluna aponta para
   * o run em curso; a exclusão passa a valer a partir do próximo encontro.
   */
  deferredAfterRunId: string | null;
  coverageController: GmSessionCoverageController | null;
  coverageAiTactic: GmPcTacticalPosture | null;
  coverageAllowedResources: GmPcResourcePermissions | null;
  coveragePolicyVersion: number | null;
  wasEverExcluded: boolean;
  wasEverCovered: boolean;
  reason: string;
  decidedByUserId: string;
  decidedAtMs: number;
  lateArrivalDetectedAtMs: number | null;
  lateArrivalAcknowledgedAtMs: number | null;
  rejoinedAtMs: number | null;
  revision: number;
}

export interface PublicSessionParticipationView {
  gmHeroId: string;
  ownerUserId: string;
  mode: GmSessionParticipationMode;
  /** Verdadeiro se a exclusão foi decidida durante combate ativo e só vale no próximo encontro. */
  deferredExclusionActive: boolean;
  /** Verdadeiro se o herói entrará na formação efetiva do próximo encontro. */
  includedInNextEncounter: boolean;
  /** Verdadeiro se o herói está na formação efetiva atual da cena/mesa. */
  includedInCurrentFormation: boolean;
  coverageController: GmSessionCoverageController | null;
  coverageAiTactic: GmPcTacticalPosture | null;
  /** Exposto apenas ao Mestre e ao próprio dono. */
  coverageAllowedResources?: GmPcResourcePermissions | null;
  reason: string;
  wasEverExcluded: boolean;
  wasEverCovered: boolean;
  lateArrivalDetectedAt: string | null;
  lateArrivalPendingReview: boolean;
  rejoinedAt: string | null;
  revision: number;
}

export interface GmLateArrivalNotice {
  gmHeroId: string;
  heroName: string;
  ownerUserId: string;
  ownerAlias: string;
  mode: GmSessionParticipationMode;
  inActiveCombat: boolean;
  detectedAt: string;
}

export interface GmSettlementHeroDistributionEntry {
  heroId: string;
  heroName: string;
  ownerUserId: string;
  ownerAlias: string;
  bucket: GmSettlementParticipationBucket;
  xpAwarded: number;
  goldGpAwarded: number;
  receivesItems: boolean;
  excluded: boolean;
  reason: string;
}

export interface GmSettlementDistributionSnapshot {
  policyConfiguredOnCampaign: boolean;
  policySource: "campaign" | "override" | "explicit_hero_ids" | "all_present";
  appliedPolicy: GmCampaignAbsenceRewardPolicy | null;
  entries: GmSettlementHeroDistributionEntry[];
}

// =========================================================================
// Schemas Zod estritos
// =========================================================================

export const gmAbsenceXpPolicySchema = z.enum(["none", "half", "full"]);
export const gmAbsenceLootPolicySchema = z.enum(["none", "gold_only", "full"]);

export const gmCampaignAbsenceRewardPolicySchema = z
  .object({
    excludedXp: gmAbsenceXpPolicySchema.default("none"),
    excludedLoot: gmAbsenceLootPolicySchema.default("none"),
    coveredXp: gmAbsenceXpPolicySchema.default("full"),
    coveredLoot: gmAbsenceLootPolicySchema.default("full"),
    lateJoinXp: gmAbsenceXpPolicySchema.default("full"),
    lateJoinLoot: gmAbsenceLootPolicySchema.default("full"),
  })
  .strict();

export const sessionCoverageSpecSchema = z
  .object({
    controller: z.enum(["gm_manual", "game_ai"]),
    aiTactic: z
      .enum(["balanced", "defensive", "aggressive", "protect_allies"])
      .optional(),
    allowedResources: gmPcResourcePermissionsSchema.default({
      ...DEFAULT_GM_PC_RESOURCE_PERMISSIONS,
    }),
  })
  .strict();

export const initialSessionParticipationItemSchema = z
  .object({
    heroId: z.string().trim().min(1).max(100),
    mode: z.enum(["available", "absent_excluded", "absent_covered"]),
    coverage: sessionCoverageSpecSchema.optional(),
    reason: z.string().trim().max(240).default(""),
  })
  .strict()
  .superRefine((val, ctx) => {
    if (val.mode === "absent_covered" && !val.coverage) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["coverage"],
        message: "Informe o controlador autorizado (Manual ou IA local) para cobertura na sessão.",
      });
    }
  });

export const sessionParticipationMutationSchema = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("set_mode"),
      heroId: z.string().trim().min(1).max(100),
      mode: z.enum(["available", "absent_excluded", "absent_covered"]),
      coverage: sessionCoverageSpecSchema.optional(),
      reason: z.string().trim().max(240).default(""),
      expectedRevision: z.number().int().min(1),
      idempotencyKey: z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/),
    })
    .strict()
    .superRefine((val, ctx) => {
      if (val.mode === "absent_covered" && !val.coverage) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["coverage"],
          message:
            "Informe o controlador autorizado (Manual ou IA local) para cobertura na sessão.",
        });
      }
    }),
  z
    .object({
      action: z.literal("rejoin"),
      heroId: z.string().trim().min(1).max(100),
      reason: z.string().trim().max(240).default("Chegada tardia reincluída pelo Mestre"),
      expectedRevision: z.number().int().min(1),
      idempotencyKey: z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/),
    })
    .strict(),
  z
    .object({
      action: z.literal("reinforce_combat"),
      heroId: z.string().trim().min(1).max(100),
      position: z
        .object({
          x: z.number().int().min(0).max(40),
          y: z.number().int().min(0).max(40),
        })
        .strict()
        .optional(),
      reason: z
        .string()
        .trim()
        .min(2)
        .max(240)
        .default("Reforço explícito por chegada tardia"),
      expectedRevision: z.number().int().min(1),
      idempotencyKey: z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/),
    })
    .strict(),
  z
    .object({
      action: z.literal("acknowledge_late_arrival"),
      heroId: z.string().trim().min(1).max(100),
      expectedRevision: z.number().int().min(1),
      idempotencyKey: z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/),
    })
    .strict(),
]);

export type SessionParticipationMutationInput = z.infer<
  typeof sessionParticipationMutationSchema
>;

export const settlementHeroOverrideSchema = z
  .object({
    heroId: z.uuid(),
    xpAwarded: z.number().int().min(0).max(100_000),
    goldGpAwarded: z.number().int().min(0).max(1_000_000),
    receivesItems: z.boolean().default(true),
    reason: z.string().trim().max(200).optional(),
  })
  .strict();

// =========================================================================
// Regras puras: formação efetiva, validação de cobertura e recompensas
// =========================================================================

export function normalizeCampaignAbsenceRewardPolicy(
  raw?: Partial<GmCampaignAbsenceRewardPolicy> | null,
): GmCampaignAbsenceRewardPolicy | null {
  if (!raw) return null;
  const parsed = gmCampaignAbsenceRewardPolicySchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

export function isHeroIncludedInNextEncounter(
  record?: Pick<GmSessionParticipationRecord, "mode"> | null,
): boolean {
  if (!record) return true;
  return record.mode !== "absent_excluded";
}

export function isHeroIncludedInCurrentFormation(
  record: Pick<GmSessionParticipationRecord, "mode" | "deferredAfterRunId"> | null | undefined,
  activeRunId: string | null | undefined,
): boolean {
  if (!record) return true;
  if (record.mode !== "absent_excluded") return true;
  return Boolean(activeRunId && record.deferredAfterRunId === activeRunId);
}

/**
 * Filtra os heróis ativos do roster da campanha para obter a lista efetiva da sessão
 * (formação, criação do próximo encontro e cálculo de dificuldade).
 */
export function filterEffectiveSessionHeroes<T extends { heroId: string }>(
  allHeroes: readonly T[],
  participationByHeroId: ReadonlyMap<string, GmSessionParticipationRecord>,
): {
  effectiveHeroes: T[];
  excludedHeroes: T[];
  coveredHeroes: T[];
} {
  const effectiveHeroes: T[] = [];
  const excludedHeroes: T[] = [];
  const coveredHeroes: T[] = [];

  for (const hero of allHeroes) {
    const rec = participationByHeroId.get(hero.heroId);
    if (rec?.mode === "absent_excluded") {
      excludedHeroes.push(hero);
      continue;
    }
    effectiveHeroes.push(hero);
    if (rec?.mode === "absent_covered") {
      coveredHeroes.push(hero);
    }
  }

  return { effectiveHeroes, excludedHeroes, coveredHeroes };
}

/**
 * Valida se a política da campanha e o consentimento prévio do dono autorizam
 * cobertura temporária na sessão (Manual ou IA local) e calcula a interseção de recursos.
 */
export function validateSessionCoverageConsent(params: {
  featureEnabled: boolean;
  campaignPolicy: GmCampaignAbsencePolicy;
  ownerPref: GmMemberAbsencePreference;
  ownerAlias: string;
  controller: GmSessionCoverageController;
  requestedResources?: GmPcResourcePermissions | null;
}):
  | { ok: true; effectiveResources: GmPcResourcePermissions }
  | { ok: false; status: 403 | 503; code: string; message: string } {
  if (!params.featureEnabled) {
    return {
      ok: false,
      status: 503,
      code: "PC_TEMP_CONTROL_DISABLED",
      message:
        "Cobertura temporária de jogador ausente está desligada neste ambiente (GM_PC_TEMPORARY_CONTROL_ENABLED=false).",
    };
  }
  if (!params.campaignPolicy.allowTemporaryControl) {
    return {
      ok: false,
      status: 403,
      code: "CAMPAIGN_POLICY_DISALLOWED",
      message:
        "A política desta campanha não permite controle temporário de jogadores ausentes.",
    };
  }
  if (params.controller === "gm_manual" && !params.campaignPolicy.allowGmManual) {
    return {
      ok: false,
      status: 403,
      code: "CAMPAIGN_MANUAL_DISALLOWED",
      message: "A política da campanha não autoriza cobertura Manual pelo Mestre.",
    };
  }
  if (params.controller === "game_ai" && !params.campaignPolicy.allowLocalAi) {
    return {
      ok: false,
      status: 403,
      code: "CAMPAIGN_AI_DISALLOWED",
      message: "A política da campanha não autoriza cobertura pela IA local.",
    };
  }
  if (params.controller === "gm_manual" && !params.ownerPref.allowGmManual) {
    return {
      ok: false,
      status: 403,
      code: "OWNER_MANUAL_OPT_IN_REQUIRED",
      message: `${params.ownerAlias} não autorizou previamente cobertura Manual pelo Mestre. Use "Seguir sem o personagem".`,
    };
  }
  if (params.controller === "game_ai" && !params.ownerPref.allowLocalAi) {
    return {
      ok: false,
      status: 403,
      code: "OWNER_AI_OPT_IN_REQUIRED",
      message: `${params.ownerAlias} não autorizou previamente cobertura pela IA local. Use "Seguir sem o personagem".`,
    };
  }

  const reqRes = params.requestedResources ?? DEFAULT_GM_PC_RESOURCE_PERMISSIONS;
  if (
    (reqRes.allowConsumables && !params.ownerPref.resources.allowConsumables) ||
    (reqRes.allowSpellSlots && !params.ownerPref.resources.allowSpellSlots) ||
    (reqRes.allowDailyAbilities && !params.ownerPref.resources.allowDailyAbilities) ||
    (reqRes.allowArtifactPowers && !params.ownerPref.resources.allowArtifactPowers)
  ) {
    return {
      ok: false,
      status: 403,
      code: "OWNER_RESOURCES_EXCEEDED",
      message: `Os recursos solicitados para cobertura excedem a autorização prévia de ${params.ownerAlias}.`,
    };
  }

  return {
    ok: true,
    effectiveResources: {
      allowConsumables: Boolean(reqRes.allowConsumables && params.ownerPref.resources.allowConsumables),
      allowSpellSlots: Boolean(reqRes.allowSpellSlots && params.ownerPref.resources.allowSpellSlots),
      allowDailyAbilities: Boolean(
        reqRes.allowDailyAbilities && params.ownerPref.resources.allowDailyAbilities,
      ),
      allowArtifactPowers: Boolean(
        reqRes.allowArtifactPowers && params.ownerPref.resources.allowArtifactPowers,
      ),
    },
  };
}

/**
 * Classifica o bucket de recompensa de um herói na sessão conforme seu histórico de participação.
 */
export function resolveHeroSettlementBucket(
  record?: GmSessionParticipationRecord | null,
): GmSettlementParticipationBucket {
  if (!record) return "available";
  if (record.mode === "absent_excluded") return "absent_excluded";
  if (record.mode === "absent_covered") return "absent_covered";
  if (record.rejoinedAtMs !== null && record.wasEverExcluded) return "late_join";
  return "available";
}

function applyXpRule(baseXp: number, rule: GmAbsenceXpPolicy): number {
  if (rule === "none") return 0;
  if (rule === "half") return Math.floor(baseXp / 2);
  return baseXp;
}

function applyLootRule(
  baseGoldGp: number,
  rule: GmAbsenceLootPolicy,
): { goldGpAwarded: number; receivesItems: boolean } {
  if (rule === "none") return { goldGpAwarded: 0, receivesItems: false };
  if (rule === "gold_only") return { goldGpAwarded: baseGoldGp, receivesItems: false };
  return { goldGpAwarded: baseGoldGp, receivesItems: true };
}

export function computeSessionSettlementPreview(params: {
  heroes: ReadonlyArray<{
    heroId: string;
    heroName: string;
    ownerUserId: string;
    ownerAlias: string;
  }>;
  participationByHeroId: ReadonlyMap<string, GmSessionParticipationRecord>;
  xpEach: number;
  goldGpEach: number;
  campaignPolicy: GmCampaignAbsenceRewardPolicy | null;
  policyOverride?: GmCampaignAbsenceRewardPolicy | null;
  heroOverrides?: ReadonlyArray<{
    heroId: string;
    xpAwarded: number;
    goldGpAwarded: number;
    receivesItems: boolean;
    reason?: string;
  }>;
  explicitHeroIds?: readonly string[];
}): {
  hasNonStandardParticipants: boolean;
  requiresPolicyConfirmation: boolean;
  distribution: GmSettlementDistributionSnapshot;
} {
  const buckets = params.heroes.map((h) => ({
    hero: h,
    bucket: resolveHeroSettlementBucket(params.participationByHeroId.get(h.heroId)),
  }));
  const hasNonStandardParticipants = buckets.some((b) => b.bucket !== "available");

  // 1) Overrides explícitos por herói têm precedência máxima
  if (params.heroOverrides && params.heroOverrides.length > 0) {
    const overrideById = new Map(params.heroOverrides.map((o) => [o.heroId, o]));
    const entries: GmSettlementHeroDistributionEntry[] = buckets.map(({ hero, bucket }) => {
      const ov = overrideById.get(hero.heroId);
      if (!ov) {
        return {
          heroId: hero.heroId,
          heroName: hero.heroName,
          ownerUserId: hero.ownerUserId,
          ownerAlias: hero.ownerAlias,
          bucket,
          xpAwarded: 0,
          goldGpAwarded: 0,
          receivesItems: false,
          excluded: true,
          reason: "Fora da lista confirmada pelo Mestre nesta distribuição.",
        };
      }
      const excluded = ov.xpAwarded <= 0 && ov.goldGpAwarded <= 0 && !ov.receivesItems;
      return {
        heroId: hero.heroId,
        heroName: hero.heroName,
        ownerUserId: hero.ownerUserId,
        ownerAlias: hero.ownerAlias,
        bucket,
        xpAwarded: ov.xpAwarded,
        goldGpAwarded: ov.goldGpAwarded,
        receivesItems: ov.receivesItems,
        excluded,
        reason:
          ov.reason?.trim() ||
          `Confirmado manualmente pelo Mestre (${SETTLEMENT_BUCKET_LABELS[bucket]}).`,
      };
    });
    return {
      hasNonStandardParticipants,
      requiresPolicyConfirmation: false,
      distribution: {
        policyConfiguredOnCampaign: params.campaignPolicy !== null,
        policySource: "override",
        appliedPolicy: params.policyOverride ?? params.campaignPolicy,
        entries,
      },
    };
  }

  // 2) Seleção explícita de heroIds (compatibilidade legada e override rápido)
  if (params.explicitHeroIds && params.explicitHeroIds.length > 0) {
    const selected = new Set(params.explicitHeroIds);
    const entries: GmSettlementHeroDistributionEntry[] = buckets.map(({ hero, bucket }) => {
      const included = selected.has(hero.heroId);
      return {
        heroId: hero.heroId,
        heroName: hero.heroName,
        ownerUserId: hero.ownerUserId,
        ownerAlias: hero.ownerAlias,
        bucket,
        xpAwarded: included ? params.xpEach : 0,
        goldGpAwarded: included ? params.goldGpEach : 0,
        receivesItems: included,
        excluded: !included,
        reason: included
          ? "Selecionado explicitamente para esta recompensa."
          : "Excluído explicitamente pelo Mestre nesta recompensa.",
      };
    });
    return {
      hasNonStandardParticipants,
      requiresPolicyConfirmation: false,
      distribution: {
        policyConfiguredOnCampaign: params.campaignPolicy !== null,
        policySource: "explicit_hero_ids",
        appliedPolicy: null,
        entries,
      },
    };
  }

  const effectivePolicy = params.policyOverride ?? params.campaignPolicy;
  const requiresPolicyConfirmation =
    hasNonStandardParticipants && effectivePolicy === null;

  const policyForPreview =
    effectivePolicy ?? DEFAULT_SUGGESTED_ABSENCE_REWARD_POLICY;

  const entries: GmSettlementHeroDistributionEntry[] = buckets.map(({ hero, bucket }) => {
    if (bucket === "available") {
      return {
        heroId: hero.heroId,
        heroName: hero.heroName,
        ownerUserId: hero.ownerUserId,
        ownerAlias: hero.ownerAlias,
        bucket,
        xpAwarded: params.xpEach,
        goldGpAwarded: params.goldGpEach,
        receivesItems: true,
        excluded: false,
        reason: "Participou da sessão.",
      };
    }
    const xpRule =
      bucket === "absent_excluded"
        ? policyForPreview.excludedXp
        : bucket === "absent_covered"
          ? policyForPreview.coveredXp
          : policyForPreview.lateJoinXp;
    const lootRule =
      bucket === "absent_excluded"
        ? policyForPreview.excludedLoot
        : bucket === "absent_covered"
          ? policyForPreview.coveredLoot
          : policyForPreview.lateJoinLoot;

    const xpAwarded = applyXpRule(params.xpEach, xpRule);
    const { goldGpAwarded, receivesItems } = applyLootRule(params.goldGpEach, lootRule);
    const excluded = xpRule === "none" && lootRule === "none";

    return {
      heroId: hero.heroId,
      heroName: hero.heroName,
      ownerUserId: hero.ownerUserId,
      ownerAlias: hero.ownerAlias,
      bucket,
      xpAwarded,
      goldGpAwarded,
      receivesItems,
      excluded,
      reason: `${SETTLEMENT_BUCKET_LABELS[bucket]} · ${ABSENCE_XP_POLICY_LABELS[xpRule]} · ${ABSENCE_LOOT_POLICY_LABELS[lootRule]}`,
    };
  });

  return {
    hasNonStandardParticipants,
    requiresPolicyConfirmation,
    distribution: {
      policyConfiguredOnCampaign: params.campaignPolicy !== null,
      policySource: !hasNonStandardParticipants
        ? "all_present"
        : params.policyOverride
          ? "override"
          : "campaign",
      appliedPolicy: effectivePolicy,
      entries,
    },
  };
}

export function toPublicSessionParticipationView(
  record: GmSessionParticipationRecord,
  options: {
    activeRunId: string | null;
    includePrivateResources: boolean;
  },
): PublicSessionParticipationView {
  const deferredExclusionActive = Boolean(
    record.mode === "absent_excluded" &&
      options.activeRunId &&
      record.deferredAfterRunId === options.activeRunId,
  );
  const lateArrivalPendingReview = Boolean(
    record.lateArrivalDetectedAtMs !== null &&
      (record.lateArrivalAcknowledgedAtMs === null ||
        record.lateArrivalDetectedAtMs > record.lateArrivalAcknowledgedAtMs),
  );
  return {
    gmHeroId: record.gmHeroId,
    ownerUserId: record.ownerUserId,
    mode: record.mode,
    deferredExclusionActive,
    includedInNextEncounter: isHeroIncludedInNextEncounter(record),
    includedInCurrentFormation: isHeroIncludedInCurrentFormation(
      record,
      options.activeRunId,
    ),
    coverageController: record.coverageController,
    coverageAiTactic: record.coverageAiTactic,
    ...(options.includePrivateResources
      ? {
          coverageAllowedResources: record.coverageAllowedResources
            ? { ...record.coverageAllowedResources }
            : null,
        }
      : {}),
    reason: record.reason,
    wasEverExcluded: record.wasEverExcluded,
    wasEverCovered: record.wasEverCovered,
    lateArrivalDetectedAt: record.lateArrivalDetectedAtMs
      ? new Date(record.lateArrivalDetectedAtMs).toISOString()
      : null,
    lateArrivalPendingReview,
    rejoinedAt: record.rejoinedAtMs ? new Date(record.rejoinedAtMs).toISOString() : null,
    revision: record.revision,
  };
}

export function hasSameHeroIdSet(
  expectedIds: readonly string[],
  providedIds?: readonly string[],
): boolean {
  if (!providedIds) return expectedIds.length === 0;
  const expectedSet = new Set(expectedIds);
  const providedSet = new Set(providedIds);
  if (expectedSet.size !== providedSet.size) return false;
  for (const id of expectedSet) {
    if (!providedSet.has(id)) return false;
  }
  return true;
}
