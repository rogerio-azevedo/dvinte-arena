import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db/client";
import { gmMember, mcpGrimoireQuote, oauthClient } from "@/lib/db/schema";
import { formatClassSummaryPt } from "@/lib/game/multiclass";
import type { CharacterBuild, HeroVitals } from "@/lib/rules/types";
import {
  buildMcpGrimoireViewPayload,
  checkActiveStateForGrimoireTx,
  computeCharacterGrimoireStateHash,
  GRIMOIRE_QUOTE_TTL_MS,
  GrimoireMcpOperationsListSchema,
  inspectMesaAnyspellSessionEligibilityTx,
  isSingleAnyspellMesaOperation,
  listCharacterSpellOptions,
  listSpellOptionsFilterSchema,
  simulateCharacterGrimoireChanges,
  type MesaAnyspellSessionEligibilityResult,
} from "@/lib/server/grimoire-mcp";
import {
  computeGrimoirePreviewHash,
  executeMcpApprovedGrimoireChanges,
  grimoireApprovalUrls,
} from "@/lib/server/grimoire-quote-exec";
import { isMcpAnyspellMesaEnabled } from "./config";
import {
  requireAuthorizedCampaignHeroGrimoireGrantTx,
  requireAuthorizedGlobalGrimoireGrantTx,
} from "./grimoire-grants";
import {
  verifyUserAndPilotAccessTx,
  writeCopilotAuditLog,
  type VerifiedMcpPrincipal,
} from "./grants";
import {
  handleToolException,
  idempotencyKeySchema,
  McpDomainValidationError,
  type ToolOutcome,
} from "./tools";

// =========================================================================
// Schemas Zod estritos — Tools de Grimório MCP (P0: leitura, opções e preview)
// =========================================================================

const ContextTypeInputSchema = z.enum(["global", "gm_hero", "campaign"]);

function normalizeContextType(raw: "global" | "gm_hero" | "campaign"): "global" | "gm_hero" {
  return raw === "campaign" ? "gm_hero" : raw;
}

function refineTargetIdentity(
  v: {
    contextType: "global" | "gm_hero" | "campaign";
    characterId?: string;
    heroId?: string;
    campaignId?: string;
  },
  ctx: z.RefinementCtx,
) {
  const norm = normalizeContextType(v.contextType);
  if (!v.characterId && !v.heroId) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["characterId"],
      message: "Informe characterId (ou heroId para herói de campanha).",
    });
  }
  if (v.characterId && v.heroId && v.characterId !== v.heroId) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["heroId"],
      message: "characterId e heroId divergentes; informe apenas um ou valores idênticos.",
    });
  }
  if (norm === "gm_hero" && !v.campaignId) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["campaignId"],
      message: "campaignId é obrigatório quando contextType='gm_hero' ou 'campaign'.",
    });
  }
  if (norm === "global" && v.campaignId) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["campaignId"],
      message: "Não informe campaignId quando contextType='global'.",
    });
  }
  if (norm === "global" && v.heroId && !v.characterId) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["characterId"],
      message: "Use characterId quando contextType='global'.",
    });
  }
}

export const getCharacterGrimoireInputSchema = z
  .object({
    contextType: ContextTypeInputSchema,
    characterId: z.string().trim().min(1).max(120).optional(),
    heroId: z.string().trim().min(1).max(120).optional(),
    campaignId: z.uuid("campaignId deve ser um UUID válido.").optional(),
  })
  .strict()
  .superRefine(refineTargetIdentity);

export const listCharacterSpellOptionsInputSchema = z
  .object({
    contextType: ContextTypeInputSchema,
    characterId: z.string().trim().min(1).max(120).optional(),
    heroId: z.string().trim().min(1).max(120).optional(),
    campaignId: z.uuid("campaignId deve ser um UUID válido.").optional(),
    listId: z.string().trim().min(1).max(60).optional(),
    progressionId: z.string().trim().min(1).max(60).optional(),
    circle: z.number().int().min(0).max(9).optional(),
    minCircle: z.number().int().min(0).max(9).optional(),
    maxCircle: z.number().int().min(0).max(9).optional(),
    query: z.string().trim().max(120).optional(),
    school: z.string().trim().max(40).optional(),
    support: listSpellOptionsFilterSchema.shape.support,
    slotKind: listSpellOptionsFilterSchema.shape.slotKind,
    onlyEligible: z.boolean().default(false),
    onlyInSpellbook: z.boolean().default(false),
    onlyRuntimeExecutable: z.boolean().default(false),
    page: z.number().int().min(1).max(200).default(1),
    pageSize: z.number().int().min(1).max(50).default(20),
  })
  .strict()
  .superRefine((v, ctx) => {
    refineTargetIdentity(v, ctx);
    if (v.listId && v.progressionId && v.listId !== v.progressionId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["progressionId"],
        message: "listId e progressionId divergentes; informe apenas um ou valores idênticos.",
      });
    }
  });

export const previewCharacterGrimoireChangesInputSchema = z
  .object({
    contextType: ContextTypeInputSchema,
    characterId: z.string().trim().min(1).max(120).optional(),
    heroId: z.string().trim().min(1).max(120).optional(),
    campaignId: z.uuid("campaignId deve ser um UUID válido.").optional(),
    expectedRevision: z.number().int().min(0),
    sessionId: z.uuid("sessionId deve ser um UUID válido.").optional(),
    expectedSessionRevision: z.number().int().min(0).optional(),
    operations: GrimoireMcpOperationsListSchema,
  })
  .strict()
  .superRefine((v, ctx) => {
    refineTargetIdentity(v, ctx);
    const norm = normalizeContextType(v.contextType);
    if (norm === "global" && (v.sessionId || v.expectedSessionRevision !== undefined)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["sessionId"],
        message: "sessionId e expectedSessionRevision só se aplicam a herói de campanha (gm_hero).",
      });
    }
  });

/**
 * Schema estrito (.strict()): rejeita explicitamente qualquer boolean arbitrário como
 * `confirmed: true` enviado pelo modelo. Execução só ocorre após aprovação verificável no DVinte.
 */
export const executeCharacterGrimoireChangesInputSchema = z
  .object({
    quoteId: z.uuid("quoteId deve ser um UUID válido."),
    previewHash: z
      .string()
      .regex(/^[a-f0-9]{64}$/, "previewHash deve ser o SHA-256 retornado pela prévia."),
    idempotencyKey: idempotencyKeySchema,
    contextType: ContextTypeInputSchema,
    characterId: z.string().trim().min(1).max(120).optional(),
    heroId: z.string().trim().min(1).max(120).optional(),
    campaignId: z.uuid("campaignId deve ser um UUID válido.").optional(),
    expectedRevision: z.number().int().min(0),
    sessionId: z.uuid("sessionId deve ser um UUID válido.").optional(),
    expectedSessionRevision: z.number().int().min(0).optional(),
  })
  .strict()
  .superRefine((v, ctx) => {
    refineTargetIdentity(v, ctx);
    const norm = normalizeContextType(v.contextType);
    if (norm === "global" && (v.sessionId || v.expectedSessionRevision !== undefined)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["sessionId"],
        message: "sessionId e expectedSessionRevision só se aplicam a herói de campanha (gm_hero).",
      });
    }
  });

// =========================================================================
// Helper interno de carga autorizada (somente leitura)
// =========================================================================

async function loadAuthorizedGrimoireTargetReadTx(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  principal: VerifiedMcpPrincipal,
  params: {
    contextType: "global" | "gm_hero";
    targetId: string;
    campaignId?: string;
    allowWriteScopeFallback?: boolean;
  },
): Promise<{
  contextObj: {
    contextType: "global" | "gm_hero";
    characterId: string;
    characterName: string;
    ownerUserId: string;
    isOwner: boolean;
    actorRole: "owner" | "gm";
    campaignId: string | null;
    campaignTitle: string | null;
    isolationNote: string;
  };
  build: CharacterBuild;
  vitals: HeroVitals | null;
  expectedRevision: number;
  grimoireRevision: number;
  heroRevision: number | null;
  hasWriteAccess: boolean;
  requiredWriteScope: "character:grimoire:write" | "campaign:grimoire:write";
  policySnapshotHash: string;
  activeState: Awaited<ReturnType<typeof checkActiveStateForGrimoireTx>>;
  stateFingerprint: string;
}> {
  const { consentedScopes } = await verifyUserAndPilotAccessTx(tx, principal);

  if (params.contextType === "global") {
    const requiredWriteScope = "character:grimoire:write" as const;
    const readScope =
      principal.tokenScopes.has("character:grimoire:read") &&
      consentedScopes.has("character:grimoire:read")
        ? ("character:grimoire:read" as const)
        : params.allowWriteScopeFallback
          ? ("character:grimoire:write" as const)
          : ("character:grimoire:read" as const);

    const grant = await requireAuthorizedGlobalGrimoireGrantTx(
      tx,
      principal,
      params.targetId,
      readScope,
      "read",
    );
    const c = grant.characterRow;
    const build: CharacterBuild = { ...c.build, id: c.id, ownerId: c.ownerId };
    const grimoireRevision = build.grimoire?.revision ?? 0;
    const activeState = await checkActiveStateForGrimoireTx(tx, {
      contextType: "global",
      characterId: c.id,
    });
    const stateFingerprint = computeCharacterGrimoireStateHash({
      build,
      contextType: "global",
      heroRevision: null,
      vitals: null,
      sessionSnapshot: null,
      policySnapshotHash: grant.policySnapshotHash,
    });

    return {
      contextObj: {
        contextType: "global",
        characterId: c.id,
        characterName: c.name,
        ownerUserId: c.ownerId,
        isOwner: true,
        actorRole: "owner",
        campaignId: null,
        campaignTitle: null,
        isolationNote: activeState.nextEntryNotice,
      },
      build,
      vitals: null,
      expectedRevision: grimoireRevision,
      grimoireRevision,
      heroRevision: null,
      hasWriteAccess: grant.scopes.includes("character:grimoire:write"),
      requiredWriteScope,
      policySnapshotHash: grant.policySnapshotHash,
      activeState,
      stateFingerprint,
    };
  }

  // gm_hero
  const requiredWriteScope = "campaign:grimoire:write" as const;
  const readScope =
    principal.tokenScopes.has("campaign:grimoire:read") &&
    consentedScopes.has("campaign:grimoire:read")
      ? ("campaign:grimoire:read" as const)
      : params.allowWriteScopeFallback
        ? ("campaign:grimoire:write" as const)
        : ("campaign:grimoire:read" as const);

  const grant = await requireAuthorizedCampaignHeroGrimoireGrantTx(
    tx,
    principal,
    params.campaignId!,
    params.targetId,
    readScope,
    "read",
  );
  const { campaignRow, heroRow, actorRole } = grant;
  const build: CharacterBuild = { ...heroRow.build, id: heroRow.id, ownerId: heroRow.ownerId };
  const grimoireRevision = build.grimoire?.revision ?? 0;

  let hasWriteAccess =
    campaignRow.status === "active" && grant.scopes.includes("campaign:grimoire:write");
  if (hasWriteAccess && heroRow.ownerId !== principal.userId) {
    try {
      await requireAuthorizedCampaignHeroGrimoireGrantTx(
        tx,
        principal,
        params.campaignId!,
        params.targetId,
        "campaign:grimoire:write",
        "read",
      );
    } catch {
      hasWriteAccess = false;
    }
  }

  const activeState = await checkActiveStateForGrimoireTx(tx, {
    contextType: "gm_hero",
    campaignId: campaignRow.id,
    heroId: heroRow.id,
  });

  const stateFingerprint = computeCharacterGrimoireStateHash({
    build,
    contextType: "gm_hero",
    heroRevision: heroRow.revision,
    vitals: heroRow.vitals,
    sessionSnapshot: activeState.sessionSnapshot,
    policySnapshotHash: grant.policySnapshotHash,
  });

  return {
    contextObj: {
      contextType: "gm_hero",
      characterId: heroRow.id,
      characterName: heroRow.name,
      ownerUserId: heroRow.ownerId,
      isOwner: heroRow.ownerId === principal.userId,
      actorRole,
      campaignId: campaignRow.id,
      campaignTitle: campaignRow.title,
      isolationNote: activeState.nextEntryNotice,
    },
    build,
    vitals: heroRow.vitals,
    expectedRevision: heroRow.revision,
    grimoireRevision,
    heroRevision: heroRow.revision,
    hasWriteAccess,
    requiredWriteScope,
    policySnapshotHash: grant.policySnapshotHash,
    activeState,
    stateFingerprint,
  };
}

// =========================================================================
// 1. get_character_grimoire — Leitura canônica completa do grimório
// =========================================================================

export async function runGetCharacterGrimoire(
  principal: VerifiedMcpPrincipal,
  input: z.infer<typeof getCharacterGrimoireInputSchema>,
): Promise<ToolOutcome<Record<string, unknown>>> {
  const contextType = normalizeContextType(input.contextType);
  const targetId = (input.characterId ?? input.heroId)!;

  try {
    const payload = await db.transaction(async (tx) => {
      const loaded = await loadAuthorizedGrimoireTargetReadTx(tx, principal, {
        contextType,
        targetId,
        campaignId: input.campaignId,
      });

      const grimoireView = buildMcpGrimoireViewPayload({
        build: loaded.build,
        contextType,
        vitals: loaded.vitals,
      });

      return {
        ok: true,
        context: loaded.contextObj,
        character: {
          name: loaded.contextObj.characterName,
          raceId: loaded.build.raceId,
          classId: loaded.build.classId,
          classSummary: formatClassSummaryPt(loaded.build),
          level: loaded.build.level,
          alignment: loaded.build.alignment,
          deityId: loaded.build.deityId ?? null,
        },
        expectedRevision: loaded.expectedRevision,
        revisions: {
          grimoireRevision: loaded.grimoireRevision,
          ...(loaded.heroRevision !== null ? { heroRevision: loaded.heroRevision } : {}),
        },
        stateFingerprint: loaded.stateFingerprint,
        activeState: loaded.activeState,
        canWriteGrimoire: loaded.hasWriteAccess && loaded.activeState.canModifyNow,
        grimoire: grimoireView,
      };
    });

    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: input.campaignId ?? null,
      action: "mcp.read.get_character_grimoire",
      origin: principal.origin,
      resourceId: targetId,
      outcome: "ok",
    });

    const ctx = payload.context;
    const progLines = payload.grimoire.progressions.map(
      (p) =>
        `- ${p.labelPt} (${p.listId}, ${p.casting === "prepared" ? "preparado" : "espontâneo"}, NC ${p.casterLevel}, ${p.spellAbility.toUpperCase()} ${p.spellAbilityScore}): ` +
        (p.casting === "prepared"
          ? `preparadas ${p.totals.totalPrepared}/${p.totals.totalCap} (normal ${p.totals.normalPrepared}/${p.totals.normalCap}` +
            `${p.hasDomainSlots ? `, domínio ${p.totals.domainPrepared}/${p.totals.domainCap}` : ""})`
          : `conhecidas ${p.totals.knownCount}/${p.totals.knownCap}`),
    );
    const ambNote =
      payload.grimoire.ambiguities.length > 0
        ? `\nAmbiguidades/alertas: ${payload.grimoire.ambiguities.map((a) => `[${a.code}] ${a.messagePt}`).join(" | ")}`
        : "";

    return {
      text:
        `[${ctx.contextType === "global" ? "GLOBAL" : `GM_HERO · ${ctx.campaignTitle}`}] ` +
        `${ctx.characterName} (${payload.character.classSummary}) · rev ${payload.expectedRevision}\n` +
        (progLines.length > 0
          ? progLines.join("\n")
          : "Personagem sem progressões conjuradoras ativas.") +
        `\nEstado runtime: ${payload.grimoire.runtimeState.notePt}` +
        ambNote,
      structuredContent: payload as Record<string, unknown>,
    };
  } catch (err) {
    const handled = handleToolException(err);
    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: input.campaignId ?? null,
      action: "mcp.read.get_character_grimoire",
      origin: principal.origin,
      resourceId: targetId,
      outcome: handled.auditOutcome,
      errorCode: handled.errorCode,
    });
    return handled.outcome;
  }
}

// =========================================================================
// 2. list_character_spell_options — Alternativas elegíveis canônicas
// =========================================================================

export async function runListCharacterSpellOptions(
  principal: VerifiedMcpPrincipal,
  input: z.infer<typeof listCharacterSpellOptionsInputSchema>,
): Promise<ToolOutcome<Record<string, unknown>>> {
  const contextType = normalizeContextType(input.contextType);
  const targetId = (input.characterId ?? input.heroId)!;
  const resolvedListId = input.listId ?? input.progressionId;

  try {
    const result = await db.transaction(async (tx) => {
      const loaded = await loadAuthorizedGrimoireTargetReadTx(tx, principal, {
        contextType,
        targetId,
        campaignId: input.campaignId,
      });

      const optionsRes = listCharacterSpellOptions(loaded.build, {
        listId: resolvedListId,
        circle: input.circle,
        minCircle: input.minCircle,
        maxCircle: input.maxCircle,
        query: input.query,
        school: input.school,
        support: input.support,
        slotKind: input.slotKind,
        onlyEligible: input.onlyEligible,
        onlyInSpellbook: input.onlyInSpellbook,
        onlyRuntimeExecutable: input.onlyRuntimeExecutable,
        page: input.page,
        pageSize: input.pageSize,
      });

      if (!optionsRes.ok) {
        throw new McpDomainValidationError(optionsRes.code, optionsRes.message, {
          context: loaded.contextObj,
          ...(optionsRes.availableProgressions
            ? { availableProgressions: optionsRes.availableProgressions }
            : {}),
        });
      }

      return {
        ...optionsRes,
        context: loaded.contextObj,
        expectedRevision: loaded.expectedRevision,
      };
    });

    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: input.campaignId ?? null,
      action: "mcp.read.list_character_spell_options",
      origin: principal.origin,
      resourceId: targetId,
      outcome: "ok",
    });

    const sampleLines = result.items
      .slice(0, 10)
      .map(
        (i) =>
          `- ${i.namePt} (${i.spellId}) · ${i.nativeCircle}º · ${i.school} · catálogo: ${i.support} · runtime: ${i.runtimeExecutable ? "sim" : "manual/ref"}` +
          `${i.viaDomain && i.domainId ? ` · domínio ${i.domainId}` : ""}`,
      );

    return {
      text:
        `Opções de magia (${result.progression.labelPt}, ${result.context.characterName}): ` +
        `${result.items.length} exibida(s) na página ${result.page} de ${result.total} total.\n` +
        (sampleLines.length > 0 ? sampleLines.join("\n") : "Nenhuma magia encontrada para os filtros.") +
        `\n${result.catalogRuntimeNoticePt}`,
      structuredContent: result as Record<string, unknown>,
    };
  } catch (err) {
    const handled = handleToolException(err);
    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: input.campaignId ?? null,
      action: "mcp.read.list_character_spell_options",
      origin: principal.origin,
      resourceId: targetId,
      outcome: handled.auditOutcome,
      errorCode: handled.errorCode,
    });
    return handled.outcome;
  }
}

// =========================================================================
// 3. preview_character_grimoire_changes — Prévia determinística sem efeitos
//    (Em P0: estritamente informativa, zero persistência de escrita!)
// =========================================================================

export async function runPreviewCharacterGrimoireChanges(
  principal: VerifiedMcpPrincipal,
  input: z.infer<typeof previewCharacterGrimoireChangesInputSchema>,
): Promise<ToolOutcome<Record<string, unknown>>> {
  const contextType = normalizeContextType(input.contextType);
  const targetId = (input.characterId ?? input.heroId)!;

  try {
    const previewOutput = await db.transaction(async (tx) => {
      const loaded = await loadAuthorizedGrimoireTargetReadTx(tx, principal, {
        contextType,
        targetId,
        campaignId: input.campaignId,
        allowWriteScopeFallback: true,
      });

      if (input.expectedRevision !== loaded.expectedRevision) {
        throw new McpDomainValidationError(
          "REVISION_CONFLICT",
          `Revisão desatualizada: ficha está na revisão ${loaded.expectedRevision}, mas foi informado expectedRevision=${input.expectedRevision}. Consulte get_character_grimoire novamente.`,
          {
            currentRevision: loaded.expectedRevision,
            expectedRevision: input.expectedRevision,
            context: loaded.contextObj,
          },
        );
      }

      const isSingleAnyspellMesa =
        contextType === "gm_hero" && isSingleAnyspellMesaOperation(input.operations);
      let mesaEligibility: MesaAnyspellSessionEligibilityResult | null = null;
      let mesaAnyspellSessionOpt:
        | {
            enabled: true;
            sessionId: string;
            sessionRevision: number;
            clockBeforeSeconds: number;
            partyImpact: Extract<MesaAnyspellSessionEligibilityResult, { eligible: true }>["partyImpact"];
          }
        | { enabled: false; blockedCode?: string; blockedReason?: string }
        | undefined;
      let effectiveStateFingerprint = loaded.stateFingerprint;
      let principalIsActiveGm = false;

      if (isSingleAnyspellMesa) {
        if (!isMcpAnyspellMesaEnabled()) {
          mesaAnyspellSessionOpt = {
            enabled: false,
            blockedCode: "FEATURE_DISABLED",
            blockedReason:
              "Anyspell na Mesa via MCP está desabilitado neste ambiente (MCP_ANYSPELL_MESA_ENABLED). Use o comando dedicado diretamente na sessão da Mesa.",
          };
        } else {
          mesaEligibility = await inspectMesaAnyspellSessionEligibilityTx(tx, {
            campaignId: loaded.contextObj.campaignId!,
            heroId: loaded.contextObj.characterId,
            requestedSessionId: input.sessionId,
            requestedSessionRevision: input.expectedSessionRevision,
          });
          if (!mesaEligibility.eligible) {
            if (mesaEligibility.code === "SESSION_REVISION_CONFLICT") {
              throw new McpDomainValidationError(
                "SESSION_REVISION_CONFLICT",
                mesaEligibility.reason,
                {
                  currentSessionRevision: mesaEligibility.currentSessionRevision,
                  expectedSessionRevision: input.expectedSessionRevision,
                  sessionId: mesaEligibility.currentSessionId,
                  context: loaded.contextObj,
                },
              );
            }
            if (mesaEligibility.code === "SESSION_ID_MISMATCH") {
              throw new McpDomainValidationError(
                "SESSION_ID_MISMATCH",
                mesaEligibility.reason,
                {
                  currentSessionId: mesaEligibility.currentSessionId,
                  requestedSessionId: input.sessionId,
                  context: loaded.contextObj,
                },
              );
            }
            mesaAnyspellSessionOpt = {
              enabled: false,
              blockedCode: mesaEligibility.code,
              blockedReason: mesaEligibility.reason,
            };
          } else {
            mesaAnyspellSessionOpt = {
              enabled: true,
              sessionId: mesaEligibility.sessionId,
              sessionRevision: mesaEligibility.sessionRevision,
              clockBeforeSeconds: mesaEligibility.clockBeforeSeconds,
              partyImpact: mesaEligibility.partyImpact,
            };
            effectiveStateFingerprint = computeCharacterGrimoireStateHash({
              build: loaded.build,
              contextType: "gm_hero",
              heroRevision: loaded.heroRevision,
              vitals: loaded.vitals,
              sessionSnapshot: loaded.activeState.sessionSnapshot,
              policySnapshotHash: loaded.policySnapshotHash,
              mesaAnyspellPartySnapshot: mesaEligibility.partyStateSnapshot,
            });
            const [memberRow] = await tx
              .select({ role: gmMember.role, status: gmMember.status })
              .from(gmMember)
              .where(
                and(
                  eq(gmMember.campaignId, loaded.contextObj.campaignId!),
                  eq(gmMember.userId, principal.userId),
                ),
              )
              .limit(1);
            principalIsActiveGm = Boolean(
              memberRow && memberRow.status === "active" && memberRow.role === "gm",
            );
          }
        }
      }

      const sim = simulateCharacterGrimoireChanges(loaded.build, input.operations, {
        contextType,
        vitals: loaded.vitals,
        ...(mesaAnyspellSessionOpt ? { mesaAnyspellSession: mesaAnyspellSessionOpt } : {}),
      });

      const isEligibleMesaAnyspell = Boolean(
        isSingleAnyspellMesa && mesaEligibility && mesaEligibility.eligible,
      );
      const eligMesa =
        isSingleAnyspellMesa && mesaEligibility && mesaEligibility.eligible
          ? mesaEligibility
          : null;

      const previewHash = computeGrimoirePreviewHash({
        userId: principal.userId,
        clientId: principal.clientId,
        contextType,
        characterId: loaded.contextObj.characterId,
        campaignId: loaded.contextObj.campaignId,
        targetOwnerUserId: loaded.contextObj.ownerUserId,
        expectedRevision: loaded.expectedRevision,
        expectedGrimoireRevision: loaded.grimoireRevision,
        stateFingerprint: effectiveStateFingerprint,
        policySnapshotHash: loaded.policySnapshotHash,
        operations: input.operations,
        ...(eligMesa
          ? {
              sessionId: eligMesa.sessionId,
              expectedSessionRevision: eligMesa.sessionRevision,
              expectedClockSeconds: eligMesa.clockBeforeSeconds,
            }
          : {}),
      });

      const now = new Date();
      const expiresAt = new Date(now.getTime() + GRIMOIRE_QUOTE_TTL_MS);

      // Edições normais de grimório continuam EXIGINDO `loaded.activeState.canModifyNow` (fora de sessão/combate).
      // Somente `prepare-anyspell` isolado em `gm_hero` com sessão Mesa elegível (A2) emite cotação com dupla aprovação.
      const canIssueQuote = isEligibleMesaAnyspell
        ? sim.valid && sim.executableViaMcp && loaded.hasWriteAccess
        : sim.valid && sim.executableViaMcp && loaded.hasWriteAccess && loaded.activeState.canModifyNow;

      let quoteId: string | null = null;
      let approvalUrls: { approvalUrl: string; absoluteApprovalUrl: string } | null = null;

      const sessionContextObj = eligMesa
        ? {
            sessionId: eligMesa.sessionId,
            sessionTitle: eligMesa.sessionTitle,
            sessionRevision: eligMesa.sessionRevision,
            clockBeforeSeconds: eligMesa.clockBeforeSeconds,
            clockAfterSeconds: eligMesa.clockAfterSeconds,
            partyImpact: eligMesa.partyImpact,
          }
        : null;

      if (canIssueQuote) {
        const [clientRow] = await tx
          .select({ name: oauthClient.name })
          .from(oauthClient)
          .where(eq(oauthClient.clientId, principal.clientId))
          .limit(1);
        const clientName = clientRow?.name?.trim() || principal.clientId;
        quoteId = randomUUID();
        approvalUrls = grimoireApprovalUrls(quoteId);

        const summarySnapshot: Record<string, unknown> = {
          operations: sim.operations,
          circleDiffs: sim.circleDiffs,
          anyspellDiffs: sim.anyspellDiffs,
          consumedResources: sim.consumedResources,
          totalCostCp: sim.totalCostCp,
          totalCostGp: sim.totalCostCp / 100,
          estimatedTimeNotes: sim.estimatedTimeNotes,
          grimoireRevisionBefore: sim.grimoireRevisionBefore,
          grimoireRevisionAfter: sim.grimoireRevisionAfter,
          ambiguities: sim.ambiguities,
          warnings: sim.warnings,
          isolationNote: eligMesa
            ? "Ritual Anyspell na Mesa aplica +15 min (+900s) no relógio compartilhado e nos vitais ativos do grupo; gm_hero.build, ficha global e outras campanhas permanecem intocados."
            : loaded.contextObj.isolationNote,
          ...(sessionContextObj ? { sessionAnyspellContext: sessionContextObj } : {}),
        };

        await tx.insert(mcpGrimoireQuote).values({
          id: quoteId,
          userId: principal.userId,
          clientId: principal.clientId,
          clientName,
          contextType,
          characterId: loaded.contextObj.characterId,
          characterName: loaded.contextObj.characterName,
          campaignId: loaded.contextObj.campaignId,
          targetOwnerUserId: loaded.contextObj.ownerUserId,
          actorRole: loaded.contextObj.actorRole,
          expectedRevision: loaded.expectedRevision,
          expectedGrimoireRevision: loaded.grimoireRevision,
          sessionId: eligMesa ? eligMesa.sessionId : null,
          expectedSessionRevision: eligMesa ? eligMesa.sessionRevision : null,
          expectedClockSeconds: eligMesa ? eligMesa.clockBeforeSeconds : null,
          requiresGmTimeApproval: Boolean(eligMesa),
          stateFingerprint: effectiveStateFingerprint,
          previewHash,
          policySnapshotHash: loaded.policySnapshotHash,
          operationsJson: input.operations as unknown as Array<Record<string, unknown>>,
          summaryJson: summarySnapshot,
          status: "pending_approval",
          expiresAt,
          createdAt: now,
          updatedAt: now,
        });
      }

      return {
        ok: sim.valid,
        valid: sim.valid,
        context: loaded.contextObj,
        expectedRevision: loaded.expectedRevision,
        revisions: {
          grimoireRevisionBefore: sim.grimoireRevisionBefore,
          grimoireRevisionAfter: sim.grimoireRevisionAfter,
          ...(loaded.heroRevision !== null ? { heroRevision: loaded.heroRevision } : {}),
          ...(eligMesa ? { sessionRevision: eligMesa.sessionRevision } : {}),
        },
        stateFingerprint: effectiveStateFingerprint,
        previewHash,
        quoteId,
        expiresAt: canIssueQuote ? expiresAt.toISOString() : null,
        approvalStatus: canIssueQuote
          ? "pending_approval"
          : !sim.valid
            ? "invalid_batch"
            : !sim.executableViaMcp
              ? "manual_or_dedicated_flow_required"
              : !isEligibleMesaAnyspell && !loaded.activeState.canModifyNow
                ? "blocked_active_state"
                : "read_only_preview",
        ...(approvalUrls ?? {}),
        ...(sessionContextObj ? { sessionContext: sessionContextObj } : {}),
        ...(eligMesa
          ? {
              approvalRequirements: {
                requiresSheetApproval: true,
                requiresGmTimeApproval: true,
                principalIsActiveGm,
                requiresSeparateGmApproval: !principalIsActiveGm,
              },
            }
          : {}),
        canExecuteAfterApproval: canIssueQuote,
        ...(!loaded.hasWriteAccess ? { requiredWriteScope: loaded.requiredWriteScope } : {}),
        executableViaMcp: sim.executableViaMcp,
        activeState: loaded.activeState,
        operations: sim.operations,
        circleDiffs: sim.circleDiffs,
        anyspellDiffs: sim.anyspellDiffs,
        consumedResources: sim.consumedResources,
        totalCostCp: sim.totalCostCp,
        totalCostGp: sim.totalCostCp / 100,
        estimatedTimeNotes: sim.estimatedTimeNotes,
        ambiguities: sim.ambiguities,
        warnings: sim.warnings,
        errors: sim.errors,
        nextStepInstruction: canIssueQuote
          ? eligMesa
            ? principalIsActiveGm
              ? `Ritual Anyspell na Mesa (+15 min / +900s): envie o link de dupla confirmação explícita no DVinte (${approvalUrls!.absoluteApprovalUrl}). Como Mestre autorizado para a ficha, confirme explicitamente AMBAS as caixas (alteração na ficha + avanço de +15 min no relógio compartilhado do grupo) e então execute (ou clique em "Confirmar ambos e aplicar agora").`
              : `Ritual Anyspell na Mesa (+15 min / +900s): exige DUPLA APROVAÇÃO no DVinte no mesmo link (${approvalUrls!.absoluteApprovalUrl}) — (1) o jogador dono aprova a ficha e (2) o Mestre ativo da campanha autoriza o avanço de +15 min (+900s) no relógio compartilhado do grupo. Somente após ambas as aprovações chame execute_character_grimoire_changes com quoteId, previewHash, expectedRevision, sessionId, expectedSessionRevision e idempotencyKey.`
            : `Apresente o diff exato ao usuário e envie o link de aprovação (1 clique para o lote inteiro): ${approvalUrls!.absoluteApprovalUrl}. Após aprovação no DVinte, chame execute_character_grimoire_changes com quoteId, previewHash, expectedRevision e idempotencyKey (ou o usuário pode clicar em "Aprovar e executar agora" direto no DVinte).`
          : !sim.valid
            ? `Corrija os erros do lote antes de pedir aprovação: ${sim.errors.map((e) => e.message).join(" | ")}`
            : !sim.executableViaMcp
              ? isSingleAnyspellMesa && mesaAnyspellSessionOpt && !mesaAnyspellSessionOpt.enabled && mesaAnyspellSessionOpt.blockedReason
                ? mesaAnyspellSessionOpt.blockedReason
                : "Este lote inclui operação que exige fluxo dedicado/manual no DVinte (sem execução automática via MCP)."
              : !isEligibleMesaAnyspell && !loaded.activeState.canModifyNow
                ? loaded.activeState.blockedReason ?? "Aguarde checkpoint seguro fora de combate/sessão."
                : `Esta conexão possui apenas leitura. Para aplicar mudanças no grimório, reautorize com o escopo "${loaded.requiredWriteScope}".`,
      };
    });

    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: input.campaignId ?? null,
      action: "mcp.read.preview_character_grimoire_changes",
      origin: principal.origin,
      resourceId: targetId,
      outcome: previewOutput.valid ? "ok" : "error",
      errorCode: previewOutput.valid
        ? null
        : (previewOutput.errors[0]?.code ?? "INVALID_GRIMOIRE_BATCH"),
    });

    const ctx = previewOutput.context;
    const summaryText = previewOutput.valid
      ? `Prévia de grimório válida para [${ctx.contextType === "global" ? "GLOBAL" : `GM_HERO · ${ctx.campaignTitle}`}] ${ctx.characterName} (rev ${previewOutput.expectedRevision}):\n` +
        previewOutput.operations.map((o) => `- ${o.labelPt}`).join("\n") +
        `\n` +
        (previewOutput.canExecuteAfterApproval
          ? `Aprovação em 1 clique no DVinte: ${previewOutput.absoluteApprovalUrl}\nquoteId: ${previewOutput.quoteId}\npreviewHash: ${previewOutput.previewHash}`
          : previewOutput.nextStepInstruction)
      : `Prévia de grimório rejeitada (${previewOutput.errors.length} erro(s)) para ${ctx.characterName}:\n` +
        previewOutput.errors.map((e) => `- [${e.code}] ${e.message}`).join("\n");

    return {
      isError: !previewOutput.valid,
      text: summaryText,
      structuredContent: previewOutput as Record<string, unknown>,
    };
  } catch (err) {
    const handled = handleToolException(err);
    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: input.campaignId ?? null,
      action: "mcp.read.preview_character_grimoire_changes",
      origin: principal.origin,
      resourceId: targetId,
      outcome: handled.auditOutcome,
      errorCode: handled.errorCode,
    });
    return handled.outcome;
  }
}

// =========================================================================
// 4. execute_character_grimoire_changes — Execução atômica idempotente pós-aprovação
// =========================================================================

export async function runExecuteCharacterGrimoireChanges(
  principal: VerifiedMcpPrincipal,
  input: z.infer<typeof executeCharacterGrimoireChangesInputSchema>,
): Promise<ToolOutcome<Record<string, unknown>>> {
  const contextType = normalizeContextType(input.contextType);
  const targetId = (input.characterId ?? input.heroId)!;

  try {
    const result = await executeMcpApprovedGrimoireChanges({
      principal,
      quoteId: input.quoteId,
      previewHash: input.previewHash,
      idempotencyKey: input.idempotencyKey,
      contextType,
      characterId: targetId,
      campaignId: input.campaignId,
      expectedRevision: input.expectedRevision,
      sessionId: input.sessionId,
      expectedSessionRevision: input.expectedSessionRevision,
    });

    const p = result.payload;
    const ctx = p.context as {
      contextType: string;
      characterName: string;
      campaignTitle: string | null;
    };
    const newRev = Number(p.newRevision ?? 0);
    const opsCount = Array.isArray(p.operations) ? p.operations.length : 0;
    const isMesaAnyspell = p.executionMode === "mesa_anyspell";
    const newSessRev = p.newSessionRevision !== undefined ? Number(p.newSessionRevision) : null;
    const nextClockSec = p.nextClockSeconds !== undefined ? Number(p.nextClockSeconds) : null;

    return {
      text: isMesaAnyspell
        ? `Ritual Anyspell na Mesa ${result.replay ? "(replay idempotente) " : ""}aplicado com sucesso para ` +
          `[GM_HERO · ${ctx.campaignTitle}] ${ctx.characterName}!\n` +
          `Relógio compartilhado avançado em +15 min (+900s${nextClockSec !== null ? ` → ${nextClockSec / 60} min` : ""})` +
          `${newSessRev !== null ? ` · Revisão da sessão: ${newSessRev}` : ""} · Revisão do build preservada (${newRev}).`
        : `Alterações de grimório ${result.replay ? "(replay idempotente) " : ""}aplicadas com sucesso para ` +
          `[${ctx.contextType === "global" ? "GLOBAL" : `GM_HERO · ${ctx.campaignTitle}`}] ${ctx.characterName}!\n` +
          `Operações aplicadas: ${opsCount} · Nova revisão: ${newRev}.`,
      structuredContent: p,
    };
  } catch (err) {
    const handled = handleToolException(err);
    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: input.campaignId ?? null,
      action: "mcp.write.execute_character_grimoire_changes",
      origin: principal.origin,
      resourceId: targetId,
      outcome: handled.auditOutcome,
      errorCode: handled.errorCode,
    });
    return handled.outcome;
  }
}
