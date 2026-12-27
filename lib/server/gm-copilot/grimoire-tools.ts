import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db/client";
import { mcpGrimoireQuote, oauthClient } from "@/lib/db/schema";
import { formatClassSummaryPt } from "@/lib/game/multiclass";
import type { CharacterBuild, HeroVitals } from "@/lib/rules/types";
import {
  buildMcpGrimoireViewPayload,
  checkActiveStateForGrimoireTx,
  computeCharacterGrimoireStateHash,
  GRIMOIRE_QUOTE_TTL_MS,
  GrimoireMcpOperationsListSchema,
  listCharacterSpellOptions,
  listSpellOptionsFilterSchema,
  simulateCharacterGrimoireChanges,
} from "@/lib/server/grimoire-mcp";
import {
  computeGrimoirePreviewHash,
  executeMcpApprovedGrimoireChanges,
  grimoireApprovalUrls,
} from "@/lib/server/grimoire-quote-exec";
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
    operations: GrimoireMcpOperationsListSchema,
  })
  .strict()
  .superRefine(refineTargetIdentity);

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
  })
  .strict()
  .superRefine(refineTargetIdentity);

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

      const sim = simulateCharacterGrimoireChanges(loaded.build, input.operations, {
        contextType,
        vitals: loaded.vitals,
      });

      const previewHash = computeGrimoirePreviewHash({
        userId: principal.userId,
        clientId: principal.clientId,
        contextType,
        characterId: loaded.contextObj.characterId,
        campaignId: loaded.contextObj.campaignId,
        targetOwnerUserId: loaded.contextObj.ownerUserId,
        expectedRevision: loaded.expectedRevision,
        expectedGrimoireRevision: loaded.grimoireRevision,
        stateFingerprint: loaded.stateFingerprint,
        policySnapshotHash: loaded.policySnapshotHash,
        operations: input.operations,
      });

      const now = new Date();
      const expiresAt = new Date(now.getTime() + GRIMOIRE_QUOTE_TTL_MS);

      const canIssueQuote =
        sim.valid &&
        sim.executableViaMcp &&
        loaded.hasWriteAccess &&
        loaded.activeState.canModifyNow;

      let quoteId: string | null = null;
      let approvalUrls: { approvalUrl: string; absoluteApprovalUrl: string } | null = null;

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
          isolationNote: loaded.contextObj.isolationNote,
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
          stateFingerprint: loaded.stateFingerprint,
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
        },
        stateFingerprint: loaded.stateFingerprint,
        previewHash,
        quoteId,
        expiresAt: canIssueQuote ? expiresAt.toISOString() : null,
        approvalStatus: canIssueQuote
          ? "pending_approval"
          : !sim.valid
            ? "invalid_batch"
            : !sim.executableViaMcp
              ? "manual_or_dedicated_flow_required"
              : !loaded.activeState.canModifyNow
                ? "blocked_active_state"
                : "read_only_preview",
        ...(approvalUrls ?? {}),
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
          ? `Apresente o diff exato ao usuário e envie o link de aprovação (1 clique para o lote inteiro): ${approvalUrls!.absoluteApprovalUrl}. Após aprovação no DVinte, chame execute_character_grimoire_changes com quoteId, previewHash, expectedRevision e idempotencyKey (ou o usuário pode clicar em "Aprovar e executar agora" direto no DVinte).`
          : !sim.valid
            ? `Corrija os erros do lote antes de pedir aprovação: ${sim.errors.map((e) => e.message).join(" | ")}`
            : !sim.executableViaMcp
              ? "Este lote inclui operação que exige fluxo dedicado/manual no DVinte (sem execução automática via MCP)."
              : !loaded.activeState.canModifyNow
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
    });

    const p = result.payload;
    const ctx = p.context as {
      contextType: string;
      characterName: string;
      campaignTitle: string | null;
    };
    const newRev = Number(p.newRevision ?? 0);
    const opsCount = Array.isArray(p.operations) ? p.operations.length : 0;

    return {
      text:
        `Alterações de grimório ${result.replay ? "(replay idempotente) " : ""}aplicadas com sucesso para ` +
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
