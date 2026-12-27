import { randomUUID } from "node:crypto";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import {
  character,
  gmCampaign,
  gmHero,
  gmHeroGrimoirePermission,
  gmMember,
  mcpCampaignHeroGrant,
  mcpCharacterGrant,
  mcpGrimoireIdempotency,
  mcpGrimoireQuote,
  oauthClient,
  oauthConsent,
  type McpCharacterContextType,
} from "@/lib/db/schema";
import { alignmentRestrictionForBuild } from "@/lib/game/alignment";
import { totalCharacterLevel } from "@/lib/game/multiclass";
import type { CharacterBuild, HeroVitals } from "@/lib/rules/types";
import {
  lockGlobalCharacterTx,
  lockGmCampaignEconomyTx,
  lockMcpPrincipalClientTx,
} from "@/lib/server/economy-locks";
import { GmCampaignError } from "@/lib/server/gm-campaign/errors";
import { executeCampaignSessionAnyspellCommandInTx } from "@/lib/server/gm-campaign/anyspell-session";
import { resolveVerifiedExceptionsForCampaignHero } from "@/lib/server/gm-campaign/prestige-alignment-exception";
import { validateSpentPreparationMutation } from "@/lib/server/gm-campaign/spent-preparations";
import {
  checkActiveStateForGrimoireTx,
  computeCharacterGrimoireStateHash,
  GrimoireMcpOperationsListSchema,
  inspectMesaAnyspellSessionEligibilityTx,
  isSingleAnyspellMesaOperation,
  simulateCharacterGrimoireChanges,
  type GrimoireActiveStateCheckResult,
  type GrimoireMcpOperation,
  type GrimoireSimulationResult,
  type MesaAnyspellSessionEligibilityResult,
} from "@/lib/server/grimoire-mcp";
import {
  getCanonicalAppOrigin,
  getMcpResourceUrl,
  isMcpAllowedForUser,
  isMcpAnyspellMesaEnabled,
  isMcpEnabled,
  MCP_IDEMPOTENCY_TTL_MS,
} from "./gm-copilot/config";
import {
  requireAuthorizedCampaignHeroGrimoireGrantTx,
  requireAuthorizedGlobalGrimoireGrantTx,
} from "./gm-copilot/grimoire-grants";
import {
  McpAuthzError,
  writeCopilotAuditLogTx,
  type CopilotDbTx,
  type VerifiedMcpPrincipal,
} from "./gm-copilot/grants";
import {
  canonicalStringify,
  hashPayload,
  idempotencyKeySchema,
  McpDomainValidationError,
} from "./gm-copilot/tools";

export function grimoireApprovalUrls(quoteId: string): {
  approvalUrl: string;
  absoluteApprovalUrl: string;
} {
  const approvalUrl = `/mesa/conexoes-ia/grimorio/${quoteId}`;
  return {
    approvalUrl,
    absoluteApprovalUrl: `${getCanonicalAppOrigin()}${approvalUrl}`,
  };
}

export function computeGrimoirePreviewHash(params: {
  userId: string;
  clientId: string;
  contextType: McpCharacterContextType;
  characterId: string;
  campaignId: string | null;
  targetOwnerUserId: string;
  expectedRevision: number;
  expectedGrimoireRevision: number;
  stateFingerprint: string;
  policySnapshotHash: string;
  operations: readonly GrimoireMcpOperation[];
  sessionId?: string;
  expectedSessionRevision?: number;
  expectedClockSeconds?: number;
}): string {
  const payload = {
    userId: params.userId,
    clientId: params.clientId,
    contextType: params.contextType,
    characterId: params.characterId,
    campaignId: params.campaignId,
    targetOwnerUserId: params.targetOwnerUserId,
    expectedRevision: params.expectedRevision,
    expectedGrimoireRevision: params.expectedGrimoireRevision,
    stateFingerprint: params.stateFingerprint,
    policySnapshotHash: params.policySnapshotHash,
    operations: params.operations,
    ...(params.sessionId !== undefined
      ? {
          sessionId: params.sessionId,
          expectedSessionRevision: params.expectedSessionRevision,
          expectedClockSeconds: params.expectedClockSeconds,
        }
      : {}),
  };
  return hashPayload(payload);
}

/**
 * Invariante rígida pré-commit: garante que operações de grimório JAMAIS alteram
 * identidade, dono, XP, nível, classe, raça, tendência, divindade, domínios,
 * atributos base, talentos, perícias, equipamento corporal ou saldo/inventário
 * (exceto quando `allowInscriptionResourceChanges` está habilitado por inscrição legítima
 * em P2, caso em que ouro nunca fica negativo e deltas batem exatamente com a simulação).
 */
export function assertCharacterGrimoireInvariants(
  before: CharacterBuild,
  after: CharacterBuild,
  options?: {
    allowInscriptionResourceChanges?: boolean;
    expectedGoldDeltaCp?: number;
  },
): void {
  const alwaysImmutable: Array<[string, unknown, unknown]> = [
    ["id", before.id, after.id],
    ["ownerId", before.ownerId ?? null, after.ownerId ?? null],
    ["name", before.name, after.name],
    ["raceId", before.raceId, after.raceId],
    ["classId", before.classId, after.classId],
    ["level", before.level, after.level],
    ["xp", before.xp ?? 0, after.xp ?? 0],
    ["alignment", before.alignment, after.alignment],
    ["deityId", before.deityId ?? null, after.deityId ?? null],
    ["domains", before.domains ?? null, after.domains ?? null],
    ["baseScores", before.baseScores, after.baseScores],
    ["levelScores", before.levelScores ?? null, after.levelScores ?? null],
    ["classes", before.classes ?? null, after.classes ?? null],
    ["feats", before.feats, after.feats],
    ["skillRanks", before.skillRanks, after.skillRanks],
    ["gmApprovedRituals", before.gmApprovedRituals ?? null, after.gmApprovedRituals ?? null],
    ["weaponId", before.weaponId, after.weaponId],
    ["secondaryWeaponId", before.secondaryWeaponId ?? null, after.secondaryWeaponId ?? null],
    ["armorId", before.armorId ?? null, after.armorId ?? null],
    ["shieldId", before.shieldId ?? null, after.shieldId ?? null],
    ["gear", before.gear ?? null, after.gear ?? null],
    ["slotlessGear", before.slotlessGear ?? null, after.slotlessGear ?? null],
    ["warlockInvocations", before.warlockInvocations ?? null, after.warlockInvocations ?? null],
    ["binderState", before.binderState ?? null, after.binderState ?? null],
  ];

  for (const [field, a, b] of alwaysImmutable) {
    if (canonicalStringify(a) !== canonicalStringify(b)) {
      throw new GmCampaignError(
        `Invariante de integridade violada no campo "${field}" durante transação de grimório.`,
        500,
      );
    }
  }

  if (!options?.allowInscriptionResourceChanges) {
    const resourceFields: Array<[string, unknown, unknown]> = [
      ["goldCp", before.goldCp ?? 0, after.goldCp ?? 0],
      ["shopRevision", before.shopRevision ?? 0, after.shopRevision ?? 0],
      ["bag", before.bag ?? null, after.bag ?? null],
      ["inventoryInstances", before.inventoryInstances ?? null, after.inventoryInstances ?? null],
      ["economyLog", before.economyLog ?? null, after.economyLog ?? null],
    ];
    for (const [field, a, b] of resourceFields) {
      if (canonicalStringify(a) !== canonicalStringify(b)) {
        throw new GmCampaignError(
          `Invariante econômica violada no campo "${field}" durante operação pura de grimório.`,
          500,
        );
      }
    }
  } else {
    const afterGold = after.goldCp ?? 0;
    const beforeGold = before.goldCp ?? 0;
    if (afterGold < 0 || !Number.isInteger(afterGold)) {
      throw new GmCampaignError("Saldo em PC negativo ou inválido bloqueado pré-commit.", 400);
    }
    if (
      options.expectedGoldDeltaCp !== undefined &&
      afterGold - beforeGold !== options.expectedGoldDeltaCp
    ) {
      throw new GmCampaignError(
        "Delta de saldo divergente do custo calculado de inscrição.",
        500,
      );
    }
  }

  const expectedNextGrimoireRev = (before.grimoire?.revision ?? 0) + 1;
  if ((after.grimoire?.revision ?? 0) !== expectedNextGrimoireRev) {
    throw new GmCampaignError(
      `Revisão de grimório inesperada pré-commit (esperada ${expectedNextGrimoireRev}).`,
      500,
    );
  }
}

interface QuoteDriftOk {
  ok: true;
  sim: GrimoireSimulationResult;
  currentBuild: CharacterBuild;
  liveStateFingerprint: string;
}

interface QuoteDriftFail {
  ok: false;
  stale: boolean;
  reason: string;
  currentRevision?: number;
  domainError?: McpDomainValidationError | GmCampaignError;
}

function validateGrimoireQuoteAgainstCurrentState(params: {
  quoteRow: typeof mcpGrimoireQuote.$inferSelect;
  currentBuild: CharacterBuild;
  currentRevision: number;
  currentGrimoireRevision: number;
  heroRevision: number | null;
  vitals: HeroVitals | null;
  activeState: GrimoireActiveStateCheckResult;
  livePolicySnapshotHash: string;
  mesaAnyspellEligibility?: MesaAnyspellSessionEligibilityResult | null;
  nowIso?: string;
}): QuoteDriftOk | QuoteDriftFail {
  const {
    quoteRow,
    currentBuild,
    currentRevision,
    currentGrimoireRevision,
    heroRevision,
    vitals,
    activeState,
    livePolicySnapshotHash,
    mesaAnyspellEligibility,
    nowIso,
  } = params;

  if (
    currentRevision !== quoteRow.expectedRevision ||
    currentGrimoireRevision !== quoteRow.expectedGrimoireRevision
  ) {
    return {
      ok: false,
      stale: true,
      currentRevision,
      reason:
        `Revisão desatualizada: ficha na revisão ${currentRevision} (grimório ${currentGrimoireRevision}), ` +
        `mas a proposta era para revisão ${quoteRow.expectedRevision} (grimório ${quoteRow.expectedGrimoireRevision}). ` +
        `Gere uma nova prévia e aprove novamente.`,
    };
  }

  if (livePolicySnapshotHash !== quoteRow.policySnapshotHash) {
    return {
      ok: false,
      stale: true,
      currentRevision,
      reason:
        "A política, permissão ou escopos do grant mudaram desde a prévia. Gere uma nova prévia e aprove novamente.",
    };
  }

  const operations = GrimoireMcpOperationsListSchema.parse(quoteRow.operationsJson);

  // Ramo A2: Anyspell único em sessão ativa da Mesa GM (com dupla aprovação + relógio real +900s)
  if (quoteRow.requiresGmTimeApproval) {
    if (!isMcpAnyspellMesaEnabled()) {
      return {
        ok: false,
        stale: false,
        reason:
          "Anyspell na Mesa via MCP está desabilitado neste ambiente (MCP_ANYSPELL_MESA_ENABLED).",
        domainError: new McpDomainValidationError(
          "FEATURE_DISABLED",
          "Anyspell na Mesa via MCP está desabilitado neste ambiente.",
        ),
      };
    }

    if (
      quoteRow.contextType !== "gm_hero" ||
      !quoteRow.campaignId ||
      !quoteRow.sessionId ||
      quoteRow.expectedSessionRevision === null ||
      quoteRow.expectedClockSeconds === null ||
      !isSingleAnyspellMesaOperation(operations)
    ) {
      return {
        ok: false,
        stale: false,
        reason:
          "Proposta de Anyspell na Mesa inválida: exige contexto gm_hero, sessão vinculada e operação única prepare-anyspell.",
        domainError: new McpDomainValidationError(
          "INVALID_MESA_ANYSPELL_QUOTE",
          "Proposta de Anyspell na Mesa inválida: exige contexto gm_hero, sessão vinculada e operação única prepare-anyspell.",
        ),
      };
    }

    if (!mesaAnyspellEligibility || !mesaAnyspellEligibility.eligible) {
      const reason =
        mesaAnyspellEligibility && !mesaAnyspellEligibility.eligible
          ? mesaAnyspellEligibility.reason
          : "A sessão da Mesa não está mais elegível para executar Anyspell (+15 min).";
      const isDriftCode =
        mesaAnyspellEligibility &&
        !mesaAnyspellEligibility.eligible &&
        (mesaAnyspellEligibility.code === "SESSION_REVISION_CONFLICT" ||
          mesaAnyspellEligibility.code === "SESSION_CLOCK_DRIFT" ||
          mesaAnyspellEligibility.code === "SESSION_ID_MISMATCH" ||
          mesaAnyspellEligibility.code === "NO_OPEN_MESA_SESSION");
      return {
        ok: false,
        stale: Boolean(isDriftCode),
        currentRevision,
        reason,
        ...(!isDriftCode
          ? {
              domainError: new GmCampaignError(reason, 409, currentRevision),
            }
          : {}),
      };
    }

    if (
      mesaAnyspellEligibility.sessionId !== quoteRow.sessionId ||
      mesaAnyspellEligibility.sessionRevision !== quoteRow.expectedSessionRevision ||
      mesaAnyspellEligibility.clockBeforeSeconds !== quoteRow.expectedClockSeconds
    ) {
      return {
        ok: false,
        stale: true,
        currentRevision,
        reason:
          "A sessão ou o relógio de exploração da Mesa mudou desde a prévia do Anyspell. Gere uma nova prévia e aprove novamente.",
      };
    }

    const liveStateFingerprint = computeCharacterGrimoireStateHash({
      build: currentBuild,
      contextType: "gm_hero",
      heroRevision,
      vitals,
      sessionSnapshot: activeState.sessionSnapshot,
      policySnapshotHash: livePolicySnapshotHash,
      mesaAnyspellPartySnapshot: mesaAnyspellEligibility.partyStateSnapshot,
    });

    if (liveStateFingerprint !== quoteRow.stateFingerprint) {
      return {
        ok: false,
        stale: true,
        currentRevision,
        reason:
          "O estado relevante da ficha, dos efeitos ativos do grupo ou da sessão mudou desde a prévia do Anyspell. Gere uma nova prévia e aprove novamente.",
      };
    }

    const sim = simulateCharacterGrimoireChanges(currentBuild, operations, {
      contextType: "gm_hero",
      vitals,
      nowIso,
      mesaAnyspellSession: {
        enabled: true,
        sessionId: mesaAnyspellEligibility.sessionId,
        sessionRevision: mesaAnyspellEligibility.sessionRevision,
        clockBeforeSeconds: mesaAnyspellEligibility.clockBeforeSeconds,
        partyImpact: mesaAnyspellEligibility.partyImpact,
      },
    });

    if (!sim.valid || !sim.executableViaMcp) {
      const firstErr = sim.errors[0];
      return {
        ok: false,
        stale: false,
        reason:
          firstErr?.message ??
          "Esta proposta de Anyspell na Mesa não está mais válida para execução.",
        domainError: new McpDomainValidationError(
          firstErr?.code ?? "GRIMOIRE_EXECUTION_BLOCKED",
          firstErr?.message ??
            "Esta proposta de Anyspell na Mesa não está mais válida para execução.",
          { errors: sim.errors, warnings: sim.warnings },
        ),
      };
    }

    return { ok: true, sim, currentBuild, liveStateFingerprint };
  }

  // Ramo padrão P1 (edições puras fora de sessão/combate): inscrição e Anyspell bloqueados aqui
  const liveStateFingerprint = computeCharacterGrimoireStateHash({
    build: currentBuild,
    contextType: quoteRow.contextType,
    heroRevision,
    vitals,
    sessionSnapshot: activeState.sessionSnapshot,
    policySnapshotHash: livePolicySnapshotHash,
  });

  if (liveStateFingerprint !== quoteRow.stateFingerprint) {
    return {
      ok: false,
      stale: true,
      currentRevision,
      reason:
        "O estado relevante da ficha (equipamento, nível/classe, domínios, grimório, fontes escritas, vitals gastos ou sessão) mudou desde a prévia. Gere uma nova prévia e aprove novamente.",
    };
  }

  if (operations.some((op) => op.action === "inscribe" || op.action === "prepare-anyspell")) {
    return {
      ok: false,
      stale: false,
      reason:
        "Inscrição no grimório (24h/páginas) e Anyspell fora de sessão elegível exigem fluxo dedicado com relógio confiável e não são executáveis via MCP.",
      domainError: new McpDomainValidationError(
        "MANUAL_OR_DEDICATED_FLOW_REQUIRED",
        "Inscrição no grimório (24h/páginas) e Anyspell fora de sessão elegível exigem fluxo dedicado com relógio confiável e não são executáveis via MCP.",
      ),
    };
  }
  const sim = simulateCharacterGrimoireChanges(currentBuild, operations, {
    contextType: quoteRow.contextType,
    vitals,
    nowIso,
  });

  if (!sim.valid || !sim.executableViaMcp) {
    const firstErr = sim.errors[0];
    return {
      ok: false,
      stale: false,
      reason:
        firstErr?.message ??
        "Este lote contém operação que exige fluxo manual/dedicado e não pode ser executado via MCP.",
      domainError: new McpDomainValidationError(
        firstErr?.code ?? "GRIMOIRE_EXECUTION_BLOCKED",
        firstErr?.message ??
          "Este lote não é executável automaticamente via MCP.",
        { errors: sim.errors, warnings: sim.warnings },
      ),
    };
  }

  return { ok: true, sim, currentBuild, liveStateFingerprint };
}

type CoreExecuteOutcome =
  | { kind: "executed"; receipt: Record<string, unknown> }
  | { kind: "stale"; message: string; currentRevision?: number };

async function executeApprovedGrimoireCoreTx(
  tx: CopilotDbTx,
  params: {
    quoteRow: typeof mcpGrimoireQuote.$inferSelect;
    actingUserId: string;
    idempotencyKey: string;
    auditAction: string;
    correlationId: string;
    origin: string | null;
    livePolicySnapshotHash: string;
    writeAuthorizationExpiresAtMs?: number;
    target:
      | {
          contextType: "global";
          charRow: typeof character.$inferSelect;
        }
      | {
          contextType: "gm_hero";
          campRow: typeof gmCampaign.$inferSelect;
          heroRow: typeof gmHero.$inferSelect;
        };
  },
): Promise<CoreExecuteOutcome> {
  const {
    quoteRow,
    actingUserId,
    idempotencyKey,
    auditAction,
    correlationId,
    origin,
    livePolicySnapshotHash,
    target,
  } = params;
  const now = new Date();
  const nowIso = now.toISOString();

  if (target.contextType === "global") {
    const { charRow } = target;
    if (charRow.ownerId !== quoteRow.targetOwnerUserId || charRow.ownerId !== actingUserId) {
      throw new McpAuthzError(
        "A propriedade deste personagem global mudou desde a prévia.",
        "ROLE_REVOKED",
        403,
      );
    }

    const activeState = await checkActiveStateForGrimoireTx(tx, {
      contextType: "global",
      characterId: charRow.id,
    });
    if (!activeState.canModifyNow) {
      throw new GmCampaignError(
        activeState.blockedReason ?? "Personagem em estado ativo; aguarde checkpoint seguro.",
        409,
      );
    }

    const currentBuild: CharacterBuild = {
      ...charRow.build,
      id: charRow.id,
      ownerId: charRow.ownerId,
    };
    const currentGrimoireRev = currentBuild.grimoire?.revision ?? 0;

    const check = validateGrimoireQuoteAgainstCurrentState({
      quoteRow,
      currentBuild,
      currentRevision: currentGrimoireRev,
      currentGrimoireRevision: currentGrimoireRev,
      heroRevision: null,
      vitals: null,
      activeState,
      livePolicySnapshotHash,
      nowIso,
    });

    if (!check.ok) {
      if (check.stale) {
        await tx
          .update(mcpGrimoireQuote)
          .set({ status: "stale", updatedAt: now })
          .where(eq(mcpGrimoireQuote.id, quoteRow.id));
        return {
          kind: "stale",
          message: check.reason,
          currentRevision: check.currentRevision,
        };
      }
      throw check.domainError ?? new GmCampaignError(check.reason, 400);
    }

    const { sim } = check;
    const nextBuild: CharacterBuild = {
      ...sim.finalBuild,
      id: charRow.id,
      ownerId: charRow.ownerId,
    };
    // Defesa em profundidade: nenhuma execução MCP de grimório altera ouro, inventário ou shopRevision
    assertCharacterGrimoireInvariants(currentBuild, nextBuild, {
      allowInscriptionResourceChanges: false,
    });

    // Persiste SOMENTE na tabela `character` — NUNCA chama writeBuildAndSnapshot nem altera arenas/saves!
    await tx
      .update(character)
      .set({ build: nextBuild, updatedAt: now })
      .where(eq(character.id, charRow.id));

    const receipt: Record<string, unknown> = {
      ok: true,
      executed: true,
      idempotentReplay: false,
      quoteId: quoteRow.id,
      previewHash: quoteRow.previewHash,
      stateFingerprintBefore: quoteRow.stateFingerprint,
      context: {
        contextType: "global",
        characterId: charRow.id,
        characterName: charRow.name,
        ownerUserId: charRow.ownerId,
        isOwner: true,
        actorRole: "owner",
        campaignId: null,
        campaignTitle: null,
        isolationNote: activeState.nextEntryNotice,
      },
      previousRevision: quoteRow.expectedRevision,
      newRevision: nextBuild.grimoire?.revision ?? quoteRow.expectedRevision + 1,
      grimoireRevisionBefore: sim.grimoireRevisionBefore,
      grimoireRevisionAfter: sim.grimoireRevisionAfter,
      totalCostCp: sim.totalCostCp,
      totalCostGp: sim.totalCostCp / 100,
      operations: sim.operations,
      circleDiffs: sim.circleDiffs,
      anyspellDiffs: sim.anyspellDiffs,
      consumedResources: sim.consumedResources,
      estimatedTimeNotes: sim.estimatedTimeNotes,
      warnings: sim.warnings,
      executedAt: nowIso,
    };

    await tx
      .update(mcpGrimoireQuote)
      .set({
        status: "executed",
        executedAt: now,
        executedByIdempotencyKey: idempotencyKey,
        executionReceiptJson: receipt,
        updatedAt: now,
      })
      .where(eq(mcpGrimoireQuote.id, quoteRow.id));

    await writeCopilotAuditLogTx(tx, {
      correlationId,
      userId: actingUserId,
      clientId: quoteRow.clientId,
      campaignId: null,
      action: auditAction,
      origin,
      resourceId: charRow.id,
      outcome: "ok",
    });

    return { kind: "executed", receipt };
  }

  // Contexto GM_HERO
  const { campRow, heroRow } = target;
  if (heroRow.ownerId !== quoteRow.targetOwnerUserId) {
    await tx
      .update(mcpGrimoireQuote)
      .set({ status: "stale", updatedAt: now })
      .where(eq(mcpGrimoireQuote.id, quoteRow.id));
    return {
      kind: "stale",
      message: "O dono deste herói de campanha mudou desde a prévia. Gere uma nova prévia.",
      currentRevision: heroRow.revision,
    };
  }

  const activeState = await checkActiveStateForGrimoireTx(tx, {
    contextType: "gm_hero",
    campaignId: campRow.id,
    heroId: heroRow.id,
  });

  // =========================================================================
  // Ramo A2: Execução atômica de `prepare-anyspell` na Mesa GM via helper canônico A1
  // =========================================================================
  if (quoteRow.requiresGmTimeApproval) {
    if (!isMcpAnyspellMesaEnabled()) {
      throw new McpDomainValidationError(
        "FEATURE_DISABLED",
        "Anyspell na Mesa via MCP está desabilitado neste ambiente.",
      );
    }

    if (
      quoteRow.approvedByUserId !== quoteRow.userId ||
      !quoteRow.approvedAt ||
      !quoteRow.gmTimeApprovedByUserId ||
      !quoteRow.gmTimeApprovedAt
    ) {
      throw new McpDomainValidationError(
        "APPROVAL_REQUIRED",
        "Dupla aprovação incompleta: Anyspell na Mesa exige aprovação da ficha e autorização explícita do Mestre para avançar o relógio em +15 min (+900s).",
      );
    }

    // Revalida sob lock que o usuário que aprovou o avanço do relógio AINDA é Mestre ativo da campanha
    const [gmApproverMember] = await tx
      .select({ role: gmMember.role, status: gmMember.status })
      .from(gmMember)
      .where(
        and(
          eq(gmMember.campaignId, campRow.id),
          eq(gmMember.userId, quoteRow.gmTimeApprovedByUserId),
        ),
      )
      .for("share");
    if (!gmApproverMember || gmApproverMember.status !== "active" || gmApproverMember.role !== "gm") {
      await tx
        .update(mcpGrimoireQuote)
        .set({ status: "stale", updatedAt: now })
        .where(eq(mcpGrimoireQuote.id, quoteRow.id));
      throw new McpAuthzError(
        "A autorização de tempo (+15 min) tornou-se inválida porque o Mestre aprovador não possui mais papel ativo de Mestre nesta campanha.",
        "ROLE_REVOKED",
        403,
      );
    }

    if (
      !quoteRow.sessionId ||
      quoteRow.expectedSessionRevision === null ||
      quoteRow.expectedClockSeconds === null
    ) {
      throw new McpDomainValidationError(
        "INVALID_MESA_ANYSPELL_QUOTE",
        "Proposta de Anyspell na Mesa sem vínculo válido de sessão e relógio.",
      );
    }

    const mesaEligibility = await inspectMesaAnyspellSessionEligibilityTx(tx, {
      campaignId: campRow.id,
      heroId: heroRow.id,
      requestedSessionId: quoteRow.sessionId,
      requestedSessionRevision: quoteRow.expectedSessionRevision,
      expectedClockSeconds: quoteRow.expectedClockSeconds,
    });

    const currentBuild: CharacterBuild = {
      ...heroRow.build,
      id: heroRow.id,
      ownerId: heroRow.ownerId,
    };
    const currentHeroRev = heroRow.revision;
    const currentGrimoireRev = currentBuild.grimoire?.revision ?? 0;

    const check = validateGrimoireQuoteAgainstCurrentState({
      quoteRow,
      currentBuild,
      currentRevision: currentHeroRev,
      currentGrimoireRevision: currentGrimoireRev,
      heroRevision: currentHeroRev,
      vitals: heroRow.vitals,
      activeState,
      livePolicySnapshotHash,
      mesaAnyspellEligibility: mesaEligibility,
      nowIso,
    });

    if (!check.ok) {
      if (check.stale) {
        await tx
          .update(mcpGrimoireQuote)
          .set({ status: "stale", updatedAt: now })
          .where(eq(mcpGrimoireQuote.id, quoteRow.id));
        return {
          kind: "stale",
          message: check.reason,
          currentRevision: check.currentRevision,
        };
      }
      throw check.domainError ?? new GmCampaignError(check.reason, 400);
    }

    const operations = GrimoireMcpOperationsListSchema.parse(quoteRow.operationsJson);
    const op = operations[0];
    if (!op || op.action !== "prepare-anyspell") {
      throw new McpDomainValidationError(
        "INVALID_MESA_ANYSPELL_QUOTE",
        "Proposta de Anyspell na Mesa deve conter exatamente uma operação prepare-anyspell.",
      );
    }

    // Executa o helper canônico transacional A1 na MESMA transação (Tier 2 já travado!)
    // - Avança relógio em +900s, aplica tick 1× em TODOS os heróis ativos, grava vitals.anyspellPreparations,
    //   incrementa gm_session.revision, insere gm_event público e gm_command idempotente.
    // - NÃO altera `gm_hero.build`, NÃO consome pergaminho, NÃO aprende magia, NÃO concede descanso.
    const requireFreshMesaAuthorization = () => {
      const liveNowMs = Date.now();
      if (quoteRow.expiresAt.getTime() <= liveNowMs) {
        throw new GmCampaignError("Esta proposta de Anyspell expirou. Gere e aprove uma nova prévia.", 409);
      }
      if (params.writeAuthorizationExpiresAtMs === undefined ||
          params.writeAuthorizationExpiresAtMs <= liveNowMs) {
        throw new GmCampaignError("A autorização de escrita no grimório expirou. Renove a conexão e gere nova prévia.", 403);
      }
    };
    requireFreshMesaAuthorization();
    const cmdIdempotencyKey = `mcp-anyspell-${quoteRow.id}`;
    const cmdRes = await executeCampaignSessionAnyspellCommandInTx(tx, {
      campaignId: campRow.id,
      sessionId: quoteRow.sessionId,
      actorUserId: quoteRow.userId,
      isGmActor: quoteRow.actorRole === "gm",
      allowGmGrantedSource: false,
      preAuthorizedActor: true,
      expectedHeroOwnerUserId: quoteRow.targetOwnerUserId,
      expectedSessionRevision: quoteRow.expectedSessionRevision,
      expectedClockSeconds: quoteRow.expectedClockSeconds,
      idempotencyKey: cmdIdempotencyKey,
      command: {
        heroId: heroRow.id,
        domainSlotCircle: op.domainSlotCircle,
        spellId: op.spellId,
        progressionId: op.progressionId,
        arcaneListId: op.arcaneListId,
        sourceKind: op.sourceKind,
        sourceInstanceId: op.sourceInstanceId,
      },
      now,
      auditOrigin: "mcp",
      gmTimeApprovedByUserId: quoteRow.gmTimeApprovedByUserId,
    });

    // The helper may have waited on session/run/party row locks. Throwing here
    // rolls back its clock, vitals, event and command before the quote is settled.
    requireFreshMesaAuthorization();
    const { sim } = check;
    const receipt: Record<string, unknown> = {
      ok: true,
      executed: true,
      executionMode: "mesa_anyspell",
      idempotentReplay: false,
      quoteId: quoteRow.id,
      previewHash: quoteRow.previewHash,
      stateFingerprintBefore: quoteRow.stateFingerprint,
      context: {
        contextType: "gm_hero",
        characterId: heroRow.id,
        characterName: heroRow.name,
        ownerUserId: heroRow.ownerId,
        isOwner: heroRow.ownerId === quoteRow.userId,
        actorRole: quoteRow.actorRole,
        campaignId: campRow.id,
        campaignTitle: campRow.title,
        isolationNote:
          "Ritual Anyspell aplicado exclusivamente aos vitais da sessão ativa da Mesa (+15 min / +900s no relógio compartilhado); gm_hero.build, ficha global e outras campanhas permanecem 100% intactos.",
      },
      previousRevision: heroRow.revision,
      newRevision: heroRow.revision,
      grimoireRevisionBefore: sim.grimoireRevisionBefore,
      grimoireRevisionAfter: sim.grimoireRevisionAfter,
      sessionId: quoteRow.sessionId,
      previousSessionRevision: cmdRes.previousSessionRevision,
      newSessionRevision: cmdRes.nextSessionRevision,
      previousClockSeconds: cmdRes.previousClockSeconds ?? quoteRow.expectedClockSeconds,
      nextClockSeconds: cmdRes.nextClockSeconds ?? quoteRow.expectedClockSeconds + 900,
      elapsedSeconds: 900,
      explorationClock: cmdRes.explorationClock ?? null,
      anyspellPreparation: cmdRes.preparation ?? null,
      expectedDc: cmdRes.expectedDc ?? null,
      affectedHeroCount: cmdRes.affectedHeroCount ?? 1,
      otherHeroesUpdatedCount: cmdRes.otherHeroesUpdatedCount ?? 0,
      casterExpiredEffectLabels: cmdRes.casterExpiredEffectLabels ?? [],
      otherHeroesExpiredEffectsCount: cmdRes.otherHeroesExpiredEffectsCount ?? 0,
      approvedByUserId: quoteRow.approvedByUserId,
      gmTimeApprovedByUserId: quoteRow.gmTimeApprovedByUserId,
      totalCostCp: 0,
      totalCostGp: 0,
      operations: sim.operations,
      circleDiffs: [],
      anyspellDiffs: sim.anyspellDiffs,
      consumedResources: [],
      estimatedTimeNotes: sim.estimatedTimeNotes,
      warnings: sim.warnings,
      executedAt: nowIso,
    };

    await tx
      .update(mcpGrimoireQuote)
      .set({
        status: "executed",
        executedAt: now,
        executedByIdempotencyKey: idempotencyKey,
        executionReceiptJson: receipt,
        updatedAt: now,
      })
      .where(eq(mcpGrimoireQuote.id, quoteRow.id));

    await writeCopilotAuditLogTx(tx, {
      correlationId,
      userId: actingUserId,
      clientId: quoteRow.clientId,
      campaignId: campRow.id,
      action: auditAction,
      origin,
      resourceId: heroRow.id,
      outcome: "ok",
    });

    return { kind: "executed", receipt };
  }

  // Ramo padrão P1 (fora de sessão/combate): exige canModifyNow
  if (!activeState.canModifyNow) {
    throw new GmCampaignError(
      activeState.blockedReason ?? "Campanha com sessão/combate ativo; aguarde checkpoint seguro.",
      409,
    );
  }

  const currentBuild: CharacterBuild = {
    ...heroRow.build,
    id: heroRow.id,
    ownerId: heroRow.ownerId,
  };
  const currentHeroRev = heroRow.revision;
  const currentGrimoireRev = currentBuild.grimoire?.revision ?? 0;

  const check = validateGrimoireQuoteAgainstCurrentState({
    quoteRow,
    currentBuild,
    currentRevision: currentHeroRev,
    currentGrimoireRevision: currentGrimoireRev,
    heroRevision: currentHeroRev,
    vitals: heroRow.vitals,
    activeState,
    livePolicySnapshotHash,
    nowIso,
  });

  if (!check.ok) {
    if (check.stale) {
      await tx
        .update(mcpGrimoireQuote)
        .set({ status: "stale", updatedAt: now })
        .where(eq(mcpGrimoireQuote.id, quoteRow.id));
      return {
        kind: "stale",
        message: check.reason,
        currentRevision: check.currentRevision,
      };
    }
    throw check.domainError ?? new GmCampaignError(check.reason, 400);
  }

  const { sim } = check;
  const nextBuild: CharacterBuild = {
    ...sim.finalBuild,
    id: heroRow.id,
    ownerId: heroRow.ownerId,
  };

  // Revalida gastos de preparação pré-commit (jamais recuperar slot gasto)
  const spentMutationErr = validateSpentPreparationMutation(
    currentBuild,
    nextBuild,
    heroRow.vitals.spentPreparedEntryIds,
  );
  if (spentMutationErr) {
    throw new GmCampaignError(spentMutationErr, 409);
  }

  // Defesa em profundidade: nenhuma execução MCP de grimório altera ouro, inventário ou shopRevision
  assertCharacterGrimoireInvariants(currentBuild, nextBuild, {
    allowInscriptionResourceChanges: false,
  });

  // Revalida requisito de tendência (consistente com hero-sheet-store.ts)
  const postExceptions = resolveVerifiedExceptionsForCampaignHero({
    settings: campRow.settings,
    campaignId: campRow.id,
    ownerUserId: heroRow.ownerId,
    heroId: heroRow.id,
    build: nextBuild,
  });
  const alignErr = alignmentRestrictionForBuild(nextBuild, nextBuild.alignment, {
    approvedPrestigeAlignmentExceptions: postExceptions.verified,
  });
  if (alignErr) {
    throw new GmCampaignError(
      `${alignErr} (exige exceção individual ativa do Mestre para esta ficha).`,
      422,
      heroRow.revision,
      "PRESTIGE_ALIGNMENT_EXCEPTION_REQUIRED",
    );
  }

  const nextHeroRev = heroRow.revision + 1;
  // INVARIANTE: `vitals` (PV, espaços gastos, turn attempts, descanso) permanece 100% intocado!
  await tx
    .update(gmHero)
    .set({
      level: totalCharacterLevel(nextBuild),
      build: nextBuild,
      revision: nextHeroRev,
      updatedAt: now,
    })
    .where(eq(gmHero.id, heroRow.id));

  const receipt: Record<string, unknown> = {
    ok: true,
    executed: true,
    idempotentReplay: false,
    quoteId: quoteRow.id,
    previewHash: quoteRow.previewHash,
    stateFingerprintBefore: quoteRow.stateFingerprint,
    context: {
      contextType: "gm_hero",
      characterId: heroRow.id,
      characterName: heroRow.name,
      ownerUserId: heroRow.ownerId,
      isOwner: heroRow.ownerId === actingUserId,
      actorRole: heroRow.ownerId === actingUserId ? "owner" : "gm",
      campaignId: campRow.id,
      campaignTitle: campRow.title,
      isolationNote: activeState.nextEntryNotice,
    },
    previousRevision: quoteRow.expectedRevision,
    newRevision: nextHeroRev,
    grimoireRevisionBefore: sim.grimoireRevisionBefore,
    grimoireRevisionAfter: sim.grimoireRevisionAfter,
    totalCostCp: sim.totalCostCp,
    totalCostGp: sim.totalCostCp / 100,
    operations: sim.operations,
    circleDiffs: sim.circleDiffs,
    anyspellDiffs: sim.anyspellDiffs,
    consumedResources: sim.consumedResources,
    estimatedTimeNotes: sim.estimatedTimeNotes,
    warnings: sim.warnings,
    executedAt: nowIso,
  };

  await tx
    .update(mcpGrimoireQuote)
    .set({
      status: "executed",
      executedAt: now,
      executedByIdempotencyKey: idempotencyKey,
      executionReceiptJson: receipt,
      updatedAt: now,
    })
    .where(eq(mcpGrimoireQuote.id, quoteRow.id));

  await writeCopilotAuditLogTx(tx, {
    correlationId,
    userId: actingUserId,
    clientId: quoteRow.clientId,
    campaignId: campRow.id,
    action: auditAction,
    origin,
    resourceId: heroRow.id,
    outcome: "ok",
  });

  return { kind: "executed", receipt };
}

/**
 * Executa uma proposta de grimório previamente cotada e APROVADA humanamente no DVinte.
 * Segue estritamente a hierarquia global de locks (Tier 1 -> Tier 8).
 */
export async function executeMcpApprovedGrimoireChanges(input: {
  principal: VerifiedMcpPrincipal;
  quoteId: string;
  previewHash: string;
  idempotencyKey: string;
  contextType: McpCharacterContextType;
  characterId: string;
  campaignId?: string;
  expectedRevision: number;
  sessionId?: string;
  expectedSessionRevision?: number;
}): Promise<{ replay: boolean; payload: Record<string, unknown> }> {
  idempotencyKeySchema.parse(input.idempotencyKey);
  if (input.contextType === "gm_hero" && !input.campaignId) {
    throw new McpDomainValidationError(
      "CAMPAIGN_ID_REQUIRED",
      "campaignId é obrigatório quando contextType='gm_hero'.",
    );
  }
  if (input.contextType === "global" && input.campaignId) {
    throw new McpDomainValidationError(
      "CAMPAIGN_ID_FORBIDDEN",
      "Não informe campaignId para personagem global (contextType='global').",
    );
  }

  const campaignKey = input.contextType === "gm_hero" ? input.campaignId! : "";
  const payloadHash = hashPayload({
    quoteId: input.quoteId,
    previewHash: input.previewHash,
    contextType: input.contextType,
    characterId: input.characterId,
    campaignId: input.campaignId ?? null,
    expectedRevision: input.expectedRevision,
    ...(input.sessionId !== undefined ? { sessionId: input.sessionId } : {}),
    ...(input.expectedSessionRevision !== undefined
      ? { expectedSessionRevision: input.expectedSessionRevision }
      : {}),
  });

  const txOutcome = await db.transaction(async (tx) => {
    // Tier 1 -> Tier 2
    await lockMcpPrincipalClientTx(tx, input.principal.userId, input.principal.clientId);
    if (input.contextType === "global") {
      await lockGlobalCharacterTx(tx, input.characterId);
    } else {
      await lockGmCampaignEconomyTx(tx, input.campaignId!);
    }

    const now = new Date();
    let lockedQuoteRow: typeof mcpGrimoireQuote.$inferSelect | null = null;
    let earlyReplay: { replay: true; payload: Record<string, unknown> } | null = null;

    const lockQuoteAndCheckIdempotencyTier6 = async () => {
      const [prior] = await tx
        .select()
        .from(mcpGrimoireIdempotency)
        .where(
          and(
            eq(mcpGrimoireIdempotency.userId, input.principal.userId),
            eq(mcpGrimoireIdempotency.clientId, input.principal.clientId),
            eq(mcpGrimoireIdempotency.contextType, input.contextType),
            eq(mcpGrimoireIdempotency.characterId, input.characterId),
            eq(mcpGrimoireIdempotency.campaignKey, campaignKey),
            eq(mcpGrimoireIdempotency.operation, "execute_character_grimoire_changes"),
            eq(mcpGrimoireIdempotency.idempotencyKey, input.idempotencyKey),
          ),
        );

      if (prior) {
        if (prior.expiresAt.getTime() > now.getTime()) {
          if (prior.payloadHash !== payloadHash) {
            throw new GmCampaignError(
              "IDEMPOTENCY_CONFLICT: Chave de idempotência já utilizada com payload diferente.",
              409,
            );
          }
          await writeCopilotAuditLogTx(tx, {
            correlationId: input.principal.correlationId,
            userId: input.principal.userId,
            clientId: input.principal.clientId,
            campaignId: input.campaignId ?? null,
            action: "mcp.write.execute_character_grimoire_changes",
            origin: input.principal.origin,
            resourceId: input.characterId,
            outcome: "ok",
          });
          earlyReplay = {
            replay: true,
            payload: { ...prior.responseJson, idempotentReplay: true },
          };
          return;
        }
        await tx
          .delete(mcpGrimoireIdempotency)
          .where(eq(mcpGrimoireIdempotency.id, prior.id));
      }

      // Tier 6: trava a proposta filtrada por principal/client/contexto/alvo
      const [quoteRow] = await tx
        .select()
        .from(mcpGrimoireQuote)
        .where(
          and(
            eq(mcpGrimoireQuote.id, input.quoteId),
            eq(mcpGrimoireQuote.userId, input.principal.userId),
            eq(mcpGrimoireQuote.clientId, input.principal.clientId),
            eq(mcpGrimoireQuote.contextType, input.contextType),
            eq(mcpGrimoireQuote.characterId, input.characterId),
            input.contextType === "gm_hero"
              ? eq(mcpGrimoireQuote.campaignId, input.campaignId!)
              : isNull(mcpGrimoireQuote.campaignId),
          ),
        )
        .for("update");

      if (!quoteRow) {
        throw new McpAuthzError(
          "Proposta de grimório indisponível para esta conexão e contexto.",
          "GRANT_NOT_FOUND",
          403,
        );
      }

      if (quoteRow.previewHash !== input.previewHash) {
        throw new McpDomainValidationError(
          "PREVIEW_HASH_MISMATCH",
          "previewHash não confere com a proposta armazenada no servidor.",
        );
      }

      if (quoteRow.expectedRevision !== input.expectedRevision) {
        throw new GmCampaignError(
          `expectedRevision (${input.expectedRevision}) difere da revisão vinculada à proposta (${quoteRow.expectedRevision}).`,
          409,
        );
      }

      if (
        input.sessionId !== undefined &&
        quoteRow.sessionId !== input.sessionId
      ) {
        throw new GmCampaignError(
          `sessionId (${input.sessionId}) difere da sessão vinculada à proposta (${quoteRow.sessionId ?? "nenhuma"}).`,
          409,
        );
      }

      if (
        input.expectedSessionRevision !== undefined &&
        quoteRow.expectedSessionRevision !== input.expectedSessionRevision
      ) {
        throw new GmCampaignError(
          `expectedSessionRevision (${input.expectedSessionRevision}) difere da revisão de sessão vinculada à proposta (${quoteRow.expectedSessionRevision ?? "nenhuma"}).`,
          409,
        );
      }

      if (quoteRow.status === "executed" && quoteRow.executionReceiptJson) {
        const verifiedReceipt: Record<string, unknown> = {
          ...quoteRow.executionReceiptJson,
          idempotentReplay: true,
          alreadyExecutedInWebUi:
            quoteRow.executedByIdempotencyKey !== input.idempotencyKey,
        };
        await tx.insert(mcpGrimoireIdempotency).values({
          id: randomUUID(),
          userId: input.principal.userId,
          clientId: input.principal.clientId,
          contextType: input.contextType,
          characterId: input.characterId,
          campaignKey,
          operation: "execute_character_grimoire_changes",
          idempotencyKey: input.idempotencyKey,
          payloadHash,
          quoteId: quoteRow.id,
          responseJson: verifiedReceipt,
          createdAt: now,
          expiresAt: new Date(now.getTime() + MCP_IDEMPOTENCY_TTL_MS),
        });
        earlyReplay = { replay: true, payload: verifiedReceipt };
        return;
      }

      if (quoteRow.status === "rejected") {
        throw new McpDomainValidationError(
          "QUOTE_REJECTED",
          "Esta proposta de grimório foi recusada ou cancelada pelo usuário e não pode ser executada.",
        );
      }

      if (quoteRow.status === "stale") {
        throw new GmCampaignError(
          "Esta proposta tornou-se obsoleta (estado da ficha, equipamento, vitals ou política alterados). Gere uma nova prévia e aprove novamente.",
          409,
        );
      }

      if (quoteRow.expiresAt.getTime() <= now.getTime() || quoteRow.status === "expired") {
        lockedQuoteRow = quoteRow;
        return;
      }

      const sheetApproved =
        quoteRow.approvedByUserId === input.principal.userId && Boolean(quoteRow.approvedAt);
      const gmTimeApproved =
        !quoteRow.requiresGmTimeApproval ||
        Boolean(quoteRow.gmTimeApprovedByUserId && quoteRow.gmTimeApprovedAt);

      if (quoteRow.status !== "approved" || !sheetApproved || !gmTimeApproved) {
        const urls = grimoireApprovalUrls(quoteRow.id);
        const approvalMsg = quoteRow.requiresGmTimeApproval
          ? !sheetApproved && !gmTimeApproved
            ? `Dupla aprovação obrigatória no DVinte: falta aprovação humana da ficha e autorização explícita do Mestre para avançar o relógio da Mesa em +15 min (+900s). Link: ${urls.absoluteApprovalUrl}`
            : !sheetApproved
              ? `Falta aprovação humana da ficha no DVinte antes de executar o Anyspell na Mesa (o Mestre já autorizou os +15 min). Link: ${urls.absoluteApprovalUrl}`
              : `A ficha já foi aprovada, mas falta a autorização explícita do Mestre ativo da campanha para avançar o relógio compartilhado da Mesa em +15 min (+900s). Link para o Mestre: ${urls.absoluteApprovalUrl}`
          : `Aprovação humana obrigatória: o usuário ainda não aprovou esta lista de magias no DVinte. Envie o link de aprovação ao usuário (1 clique para o lote inteiro): ${urls.absoluteApprovalUrl}`;
        throw new McpDomainValidationError("APPROVAL_REQUIRED", approvalMsg, {
          quoteId: quoteRow.id,
          previewHash: quoteRow.previewHash,
          approvalStatus: quoteRow.status,
          requiresGmTimeApproval: quoteRow.requiresGmTimeApproval,
          sheetApproved,
          gmTimeApproved,
          ...urls,
          expiresAt: quoteRow.expiresAt.toISOString(),
        });
      }

      lockedQuoteRow = quoteRow;
    };

    // Tiers 3 -> 4 -> 5 -> (Tier 6 via callback) -> Tier 7
    const globalGrant =
      input.contextType === "global"
        ? await requireAuthorizedGlobalGrimoireGrantTx(
            tx,
            input.principal,
            input.characterId,
            "character:grimoire:write",
            "write",
            { beforeLoadTarget: lockQuoteAndCheckIdempotencyTier6 },
          )
        : null;

    const heroGrant =
      input.contextType === "gm_hero"
        ? await requireAuthorizedCampaignHeroGrimoireGrantTx(
            tx,
            input.principal,
            input.campaignId!,
            input.characterId,
            "campaign:grimoire:write",
            "write",
            { beforeLoadTarget: lockQuoteAndCheckIdempotencyTier6 },
          )
        : null;

    if (earlyReplay) {
      return { kind: "done" as const, result: earlyReplay };
    }

    const quoteRow = lockedQuoteRow!;
    if (quoteRow.expiresAt.getTime() <= now.getTime() || quoteRow.status === "expired") {
      if (quoteRow.status !== "expired") {
        await tx
          .update(mcpGrimoireQuote)
          .set({ status: "expired", updatedAt: now })
          .where(eq(mcpGrimoireQuote.id, quoteRow.id));
      }
      return {
        kind: "expired" as const,
        message: "A proposta expirou. Gere uma nova prévia com preview_character_grimoire_changes.",
      };
    }

    const coreRes = await executeApprovedGrimoireCoreTx(tx, {
      quoteRow,
      actingUserId: input.principal.userId,
      idempotencyKey: input.idempotencyKey,
      auditAction: "mcp.write.execute_character_grimoire_changes",
      correlationId: input.principal.correlationId,
      origin: input.principal.origin,
      livePolicySnapshotHash:
        input.contextType === "global"
          ? globalGrant!.policySnapshotHash
          : heroGrant!.policySnapshotHash,
      writeAuthorizationExpiresAtMs: heroGrant?.writeAuthorizationExpiresAtMs,
      target:
        input.contextType === "global"
          ? { contextType: "global", charRow: globalGrant!.characterRow }
          : {
              contextType: "gm_hero",
              campRow: heroGrant!.campaignRow,
              heroRow: heroGrant!.heroRow,
            },
    });

    if (coreRes.kind === "stale") {
      return {
        kind: "stale" as const,
        message: coreRes.message,
        currentRevision: coreRes.currentRevision,
      };
    }

    // Tier 8: persiste recibo de idempotência atomicamente
    await tx.insert(mcpGrimoireIdempotency).values({
      id: randomUUID(),
      userId: input.principal.userId,
      clientId: input.principal.clientId,
      contextType: input.contextType,
      characterId: input.characterId,
      campaignKey,
      operation: "execute_character_grimoire_changes",
      idempotencyKey: input.idempotencyKey,
      payloadHash,
      quoteId: quoteRow.id,
      responseJson: coreRes.receipt,
      createdAt: now,
      expiresAt: new Date(now.getTime() + MCP_IDEMPOTENCY_TTL_MS),
    });

    return {
      kind: "done" as const,
      result: { replay: false, payload: coreRes.receipt },
    };
  });

  if (txOutcome.kind === "expired") {
    throw new McpDomainValidationError("QUOTE_EXPIRED", txOutcome.message);
  }
  if (txOutcome.kind === "stale") {
    throw new GmCampaignError(txOutcome.message, 409, txOutcome.currentRevision);
  }
  return txOutcome.result;
}

// =========================================================================
// Fluxo Web Autenticado de Inspeção e Aprovação (/mesa/conexoes-ia/grimorio/[quoteId])
// =========================================================================

export type GrimoireQuoteWebViewerRole =
  | "principal_owner"
  | "principal_gm_dual"
  | "campaign_gm_time_approver";

export type ResolveGrimoireQuoteWebAction =
  | "approve"
  | "approve_and_execute"
  | "approve_gm_time"
  | "approve_gm_time_and_execute"
  | "approve_dual"
  | "approve_dual_and_execute"
  | "reject";

async function assertWebGrimoireQuoteVisibility(
  tx: Pick<CopilotDbTx, "select">,
  userId: string,
  quote: typeof mcpGrimoireQuote.$inferSelect,
): Promise<{ campaignTitle: string | null; viewerRole: GrimoireQuoteWebViewerRole }> {
  const unavailable = () => new GmCampaignError("Proposta de grimório não encontrada.", 404);
  if (quote.contextType === "global") {
    if (quote.userId !== userId) throw unavailable();
    const [owned] = await tx
      .select({ id: character.id })
      .from(character)
      .where(
        and(
          eq(character.id, quote.characterId),
          eq(character.ownerId, userId),
          eq(character.ownerId, quote.targetOwnerUserId),
        ),
      )
      .limit(1);
    if (!owned) throw unavailable();
    return { campaignTitle: null, viewerRole: "principal_owner" };
  }

  if (!quote.campaignId) throw unavailable();

  // Caso A: Visualizador é o próprio usuário que iniciou a cotação MCP
  if (quote.userId === userId) {
    const [authorized] = await tx
      .select({ title: gmCampaign.title, memberRole: gmMember.role })
      .from(gmCampaign)
      .innerJoin(
        gmMember,
        and(
          eq(gmMember.campaignId, gmCampaign.id),
          eq(gmMember.userId, userId),
          eq(gmMember.status, "active"),
        ),
      )
      .innerJoin(
        gmHero,
        and(
          eq(gmHero.campaignId, gmCampaign.id),
          eq(gmHero.id, quote.characterId),
          eq(gmHero.ownerId, quote.targetOwnerUserId),
        ),
      )
      .where(
        and(
          eq(gmCampaign.id, quote.campaignId),
          sql`EXISTS (SELECT 1 FROM ${gmMember} AS target_member
            WHERE target_member.campaign_id = ${gmCampaign.id}
              AND target_member.user_id = ${gmHero.ownerId}
              AND target_member.status = 'active')`,
          quote.targetOwnerUserId === userId
            ? undefined
            : and(
                eq(gmMember.role, "gm"),
                sql`EXISTS (SELECT 1 FROM ${gmHeroGrimoirePermission}
                  WHERE ${gmHeroGrimoirePermission.campaignId} = ${gmCampaign.id}
                    AND ${gmHeroGrimoirePermission.heroId} = ${gmHero.id}
                    AND ${gmHeroGrimoirePermission.ownerUserId} = ${gmHero.ownerId}
                    AND ${gmHeroGrimoirePermission.revokedAt} IS NULL
                    AND ${gmHeroGrimoirePermission.expiresAt} > clock_timestamp()
                    AND ${gmHeroGrimoirePermission.allowRead} = true)`,
              ),
        ),
      )
      .limit(1);
    if (!authorized) throw unavailable();
    const viewerRole: GrimoireQuoteWebViewerRole =
      quote.requiresGmTimeApproval && authorized.memberRole === "gm"
        ? "principal_gm_dual"
        : "principal_owner";
    return { campaignTitle: authorized.title, viewerRole };
  }

  // Caso B: Visualizador diferente do iniciador — permitido EXCLUSIVAMENTE para Mestre ativo da campanha
  // em propostas Anyspell na Mesa (`requiresGmTimeApproval === true`) para autorizar/recusar o relógio (+15 min).
  // Qualquer terceiro (ex.: outro jogador da campanha) recebe 404 (zero vazamento/IDOR).
  if (!quote.requiresGmTimeApproval) {
    throw unavailable();
  }

  const [gmAuthorized] = await tx
    .select({ title: gmCampaign.title })
    .from(gmCampaign)
    .innerJoin(
      gmMember,
      and(
        eq(gmMember.campaignId, gmCampaign.id),
        eq(gmMember.userId, userId),
        eq(gmMember.role, "gm"),
        eq(gmMember.status, "active"),
      ),
    )
    .innerJoin(
      gmHero,
      and(
        eq(gmHero.campaignId, gmCampaign.id),
        eq(gmHero.id, quote.characterId),
        eq(gmHero.ownerId, quote.targetOwnerUserId),
      ),
    )
    .where(
      and(
        eq(gmCampaign.id, quote.campaignId),
        sql`EXISTS (SELECT 1 FROM ${gmMember} AS target_member
          WHERE target_member.campaign_id = ${gmCampaign.id}
            AND target_member.user_id = ${gmHero.ownerId}
            AND target_member.status = 'active')`,
        sql`EXISTS (SELECT 1 FROM ${gmMember} AS initiator_member
          WHERE initiator_member.campaign_id = ${gmCampaign.id}
            AND initiator_member.user_id = ${quote.userId}
            AND initiator_member.status = 'active')`,
      ),
    )
    .limit(1);

  if (!gmAuthorized) throw unavailable();
  return { campaignTitle: gmAuthorized.title, viewerRole: "campaign_gm_time_approver" };
}

export async function getGrimoireQuoteForWebUser(userId: string, quoteId: string) {
  const [quoteRow] = await db
    .select()
    .from(mcpGrimoireQuote)
    .where(eq(mcpGrimoireQuote.id, quoteId))
    .limit(1);

  if (!quoteRow) {
    throw new GmCampaignError("Proposta de grimório não encontrada.", 404);
  }

  const { campaignTitle, viewerRole } = await assertWebGrimoireQuoteVisibility(
    db,
    userId,
    quoteRow,
  );

  const now = new Date();
  const resource = getMcpResourceUrl();
  let effectiveStatus = quoteRow.status;
  if (
    (effectiveStatus === "pending_approval" || effectiveStatus === "approved") &&
    quoteRow.expiresAt.getTime() <= now.getTime()
  ) {
    effectiveStatus = "expired";
  }

  let liveStaleReason: string | null = null;
  let shouldMarkStaleInDb = false;
  let activeState: GrimoireActiveStateCheckResult | null = null;
  let liveSessionContext: Record<string, unknown> | null =
    (quoteRow.summaryJson?.sessionAnyspellContext as Record<string, unknown> | undefined) ?? null;

  if (effectiveStatus === "pending_approval" || effectiveStatus === "approved") {
    await db.transaction(async (tx) => {
      const requiredScope =
        quoteRow.contextType === "global"
          ? "character:grimoire:write"
          : "campaign:grimoire:write";
      const [clientRow] = await tx
        .select({ disabled: oauthClient.disabled })
        .from(oauthClient)
        .where(eq(oauthClient.clientId, quoteRow.clientId));
      const [consentRow] = await tx
        .select({ scopes: oauthConsent.scopes })
        .from(oauthConsent)
        .where(
          and(
            eq(oauthConsent.userId, quoteRow.userId),
            eq(oauthConsent.clientId, quoteRow.clientId),
          ),
        );

      if (
        !clientRow ||
        clientRow.disabled ||
        !consentRow ||
        !(consentRow.scopes ?? []).includes(requiredScope)
      ) {
        liveStaleReason = `A conexão ou o consentimento OAuth para "${requiredScope}" foi revogado ou estreitado.`;
        return;
      }

      if (quoteRow.contextType === "global") {
        const [grantRow] = await tx
          .select({
            id: mcpCharacterGrant.id,
            scopes: mcpCharacterGrant.scopes,
            expiresAt: mcpCharacterGrant.expiresAt,
          })
          .from(mcpCharacterGrant)
          .where(
            and(
              eq(mcpCharacterGrant.userId, quoteRow.userId),
              eq(mcpCharacterGrant.clientId, quoteRow.clientId),
              eq(mcpCharacterGrant.characterId, quoteRow.characterId),
              eq(mcpCharacterGrant.resource, resource),
              isNull(mcpCharacterGrant.revokedAt),
            ),
          )
          .limit(1);
        if (
          !grantRow ||
          grantRow.expiresAt.getTime() <= now.getTime() ||
          !grantRow.scopes.includes("character:grimoire:write")
        ) {
          liveStaleReason =
            "A autorização de escrita no grimório deste personagem global foi revogada ou expirou.";
          return;
        }

        const [c] = await tx
          .select()
          .from(character)
          .where(
            and(
              eq(character.id, quoteRow.characterId),
              eq(character.ownerId, quoteRow.userId),
              isNull(character.deletedAt),
            ),
          )
          .limit(1);
        if (!c || c.ownerId !== quoteRow.targetOwnerUserId) {
          liveStaleReason = "Personagem global não pertence mais à conta ou foi excluído.";
          shouldMarkStaleInDb = true;
          return;
        }

        const currentBuild: CharacterBuild = { ...c.build, id: c.id, ownerId: c.ownerId };
        const currentRev = currentBuild.grimoire?.revision ?? 0;
        const consentedSet = new Set(consentRow.scopes ?? []);
        const grimoireScopes = grantRow.scopes.filter(
          (s) =>
            (s === "character:grimoire:read" || s === "character:grimoire:write") &&
            consentedSet.has(s),
        );
        const livePolicyHash = hashPayload({
          contextType: "global",
          grantId: grantRow.id,
          grimoireScopes,
          ownerUserId: c.ownerId,
        });

        activeState = await checkActiveStateForGrimoireTx(tx, {
          contextType: "global",
          characterId: c.id,
        });

        const drift = validateGrimoireQuoteAgainstCurrentState({
          quoteRow,
          currentBuild,
          currentRevision: currentRev,
          currentGrimoireRevision: currentRev,
          heroRevision: null,
          vitals: null,
          activeState,
          livePolicySnapshotHash: livePolicyHash,
        });
        if (!drift.ok) {
          liveStaleReason = drift.reason;
          shouldMarkStaleInDb = drift.stale;
        }
      } else if (quoteRow.campaignId) {
        const [grantRow] = await tx
          .select({
            id: mcpCampaignHeroGrant.id,
            scopes: mcpCampaignHeroGrant.scopes,
            expiresAt: mcpCampaignHeroGrant.expiresAt,
            accessMode: mcpCampaignHeroGrant.accessMode,
          })
          .from(mcpCampaignHeroGrant)
          .where(
            and(
              eq(mcpCampaignHeroGrant.userId, quoteRow.userId),
              eq(mcpCampaignHeroGrant.clientId, quoteRow.clientId),
              eq(mcpCampaignHeroGrant.campaignId, quoteRow.campaignId),
              eq(mcpCampaignHeroGrant.heroId, quoteRow.characterId),
              eq(mcpCampaignHeroGrant.resource, resource),
              isNull(mcpCampaignHeroGrant.revokedAt),
            ),
          )
          .limit(1);

        const [camp] = await tx
          .select()
          .from(gmCampaign)
          .where(eq(gmCampaign.id, quoteRow.campaignId))
          .limit(1);

        if (
          !grantRow ||
          grantRow.expiresAt.getTime() <= now.getTime() ||
          !grantRow.scopes.includes("campaign:grimoire:write")
        ) {
          liveStaleReason =
            "A autorização de escrita no grimório deste herói de campanha foi revogada ou expirou.";
          return;
        }
        if (!camp || camp.status !== "active") {
          liveStaleReason = "Campanha arquivada ou não ativa.";
          return;
        }

        const [initiatorMember] = await tx
          .select({ role: gmMember.role, status: gmMember.status })
          .from(gmMember)
          .where(and(eq(gmMember.campaignId, camp.id), eq(gmMember.userId, quoteRow.userId)))
          .limit(1);
        if (!initiatorMember || initiatorMember.status !== "active") {
          liveStaleReason = "O autor da solicitação não é mais membro ativo desta campanha.";
          return;
        }

        // Se já houve aprovação de tempo GM, revalida que esse GM ainda está ativo com papel `gm`
        if (quoteRow.requiresGmTimeApproval && quoteRow.gmTimeApprovedByUserId) {
          const [gmApprover] = await tx
            .select({ role: gmMember.role, status: gmMember.status })
            .from(gmMember)
            .where(
              and(
                eq(gmMember.campaignId, camp.id),
                eq(gmMember.userId, quoteRow.gmTimeApprovedByUserId),
              ),
            )
            .limit(1);
          if (!gmApprover || gmApprover.status !== "active" || gmApprover.role !== "gm") {
            liveStaleReason =
              "O Mestre que aprovou o avanço de +15 min não possui mais papel ativo de Mestre nesta campanha.";
            shouldMarkStaleInDb = true;
            return;
          }
        }

        let gmPermissionId: string | null = null;
        let allowWritePerm = true;
        if (quoteRow.targetOwnerUserId !== quoteRow.userId) {
          if (initiatorMember.role !== "gm") {
            liveStaleReason = "Papel de Mestre revogado nesta campanha.";
            return;
          }
          const [perm] = await tx
            .select()
            .from(gmHeroGrimoirePermission)
            .where(
              and(
                eq(gmHeroGrimoirePermission.campaignId, camp.id),
                eq(gmHeroGrimoirePermission.heroId, quoteRow.characterId),
                eq(gmHeroGrimoirePermission.ownerUserId, quoteRow.targetOwnerUserId),
                isNull(gmHeroGrimoirePermission.revokedAt),
              ),
            )
            .limit(1);
          if (!perm || perm.expiresAt.getTime() <= now.getTime() || !perm.allowWrite) {
            liveStaleReason =
              "Permissão explícita de grimório do jogador dono do herói foi revogada ou expirou.";
            return;
          }
          gmPermissionId = perm.id;
          allowWritePerm = perm.allowWrite;
        }

        const [hero] = await tx
          .select()
          .from(gmHero)
          .where(
            and(
              eq(gmHero.id, quoteRow.characterId),
              eq(gmHero.campaignId, quoteRow.campaignId),
              eq(gmHero.ownerId, quoteRow.targetOwnerUserId),
              eq(gmHero.status, "active"),
              isNull(gmHero.archivedAt),
            ),
          )
          .limit(1);
        if (!hero) {
          liveStaleReason = "Herói não encontrado, arquivado ou com dono alterado nesta campanha.";
          shouldMarkStaleInDb = true;
          return;
        }

        const currentBuild: CharacterBuild = {
          ...hero.build,
          id: hero.id,
          ownerId: hero.ownerId,
        };
        const consentedSet = new Set(consentRow.scopes ?? []);
        const grimoireScopes = grantRow.scopes.filter(
          (s) =>
            (s === "campaign:grimoire:read" || s === "campaign:grimoire:write") &&
            consentedSet.has(s),
        );
        const livePolicyHash = hashPayload({
          contextType: "gm_hero",
          campaignId: camp.id,
          campaignStatus: camp.status,
          grantId: grantRow.id,
          accessMode: grantRow.accessMode,
          actorRole: quoteRow.targetOwnerUserId === quoteRow.userId ? "owner" : "gm",
          grimoireScopes,
          gmPermissionId,
          allowWritePerm,
        });

        activeState = await checkActiveStateForGrimoireTx(tx, {
          contextType: "gm_hero",
          campaignId: camp.id,
          heroId: hero.id,
        });

        let mesaAnyspellEligibility: MesaAnyspellSessionEligibilityResult | null = null;
        if (quoteRow.requiresGmTimeApproval) {
          mesaAnyspellEligibility = await inspectMesaAnyspellSessionEligibilityTx(tx, {
            campaignId: camp.id,
            heroId: hero.id,
            requestedSessionId: quoteRow.sessionId ?? undefined,
            requestedSessionRevision: quoteRow.expectedSessionRevision ?? undefined,
            expectedClockSeconds: quoteRow.expectedClockSeconds ?? undefined,
          });
          if (mesaAnyspellEligibility.eligible) {
            liveSessionContext = {
              sessionId: mesaAnyspellEligibility.sessionId,
              sessionTitle: mesaAnyspellEligibility.sessionTitle,
              sessionRevision: mesaAnyspellEligibility.sessionRevision,
              clockBeforeSeconds: mesaAnyspellEligibility.clockBeforeSeconds,
              clockAfterSeconds: mesaAnyspellEligibility.clockAfterSeconds,
              partyImpact: mesaAnyspellEligibility.partyImpact,
            };
          }
        }

        const drift = validateGrimoireQuoteAgainstCurrentState({
          quoteRow,
          currentBuild,
          currentRevision: hero.revision,
          currentGrimoireRevision: currentBuild.grimoire?.revision ?? 0,
          heroRevision: hero.revision,
          vitals: hero.vitals,
          activeState,
          livePolicySnapshotHash: livePolicyHash,
          mesaAnyspellEligibility,
        });
        if (!drift.ok) {
          liveStaleReason = drift.reason;
          shouldMarkStaleInDb = drift.stale;
        }
      }
    });

    if (shouldMarkStaleInDb) {
      effectiveStatus = "stale";
      await db.transaction(async (tx) => {
        await lockMcpPrincipalClientTx(tx, quoteRow.userId, quoteRow.clientId);
        if (quoteRow.contextType === "global") {
          await lockGlobalCharacterTx(tx, quoteRow.characterId);
        } else if (quoteRow.campaignId) {
          await lockGmCampaignEconomyTx(tx, quoteRow.campaignId);
        }
        await tx
          .update(mcpGrimoireQuote)
          .set({ status: "stale", updatedAt: now })
          .where(
            and(
              eq(mcpGrimoireQuote.id, quoteRow.id),
              inArray(mcpGrimoireQuote.status, ["pending_approval", "approved"]),
            ),
          );
      });
    }
  }

  const resolvedActiveState = activeState as GrimoireActiveStateCheckResult | null;
  const sheetApproved =
    quoteRow.approvedByUserId === quoteRow.userId && Boolean(quoteRow.approvedAt);
  const gmTimeApproved =
    !quoteRow.requiresGmTimeApproval ||
    Boolean(quoteRow.gmTimeApprovedByUserId && quoteRow.gmTimeApprovedAt);
  const isActionable =
    (effectiveStatus === "pending_approval" || effectiveStatus === "approved") &&
    !liveStaleReason &&
    (quoteRow.requiresGmTimeApproval ||
      !resolvedActiveState ||
      resolvedActiveState.canModifyNow);

  const canApproveSheet =
    isActionable &&
    effectiveStatus === "pending_approval" &&
    viewerRole === "principal_owner" &&
    !sheetApproved;
  const canApproveGmTime =
    isActionable &&
    effectiveStatus === "pending_approval" &&
    quoteRow.requiresGmTimeApproval &&
    viewerRole === "campaign_gm_time_approver" &&
    !gmTimeApproved;
  const canDualApprove =
    isActionable &&
    effectiveStatus === "pending_approval" &&
    quoteRow.requiresGmTimeApproval &&
    viewerRole === "principal_gm_dual" &&
    (!sheetApproved || !gmTimeApproved);
  const canExecuteOnThisApproval = quoteRow.requiresGmTimeApproval
    ? viewerRole === "principal_gm_dual"
      ? canDualApprove
      : viewerRole === "principal_owner"
        ? canApproveSheet && gmTimeApproved
        : canApproveGmTime && sheetApproved
    : canApproveSheet;

  return {
    quoteId: quoteRow.id,
    clientId: quoteRow.clientId,
    clientName: quoteRow.clientName,
    contextType: quoteRow.contextType,
    characterId: quoteRow.characterId,
    characterName: quoteRow.characterName,
    campaignId: quoteRow.campaignId,
    campaignTitle,
    actorRole: quoteRow.actorRole,
    viewerRole,
    requiresGmTimeApproval: quoteRow.requiresGmTimeApproval,
    sessionId: quoteRow.sessionId,
    expectedSessionRevision: quoteRow.expectedSessionRevision,
    expectedClockSeconds: quoteRow.expectedClockSeconds,
    sessionContext: liveSessionContext,
    sheetApproved,
    gmTimeApproved,
    gmTimeApprovedAt: quoteRow.gmTimeApprovedAt
      ? quoteRow.gmTimeApprovedAt.toISOString()
      : null,
    gmTimeApprovedByMe: quoteRow.gmTimeApprovedByUserId === userId,
    canApproveSheet,
    canApproveGmTime,
    canDualApprove,
    canExecuteOnThisApproval,
    expectedRevision: quoteRow.expectedRevision,
    expectedGrimoireRevision: quoteRow.expectedGrimoireRevision,
    previewHash: quoteRow.previewHash,
    stateFingerprint: quoteRow.stateFingerprint,
    status: effectiveStatus,
    liveStaleReason,
    activeState,
    operations: quoteRow.operationsJson,
    summary: quoteRow.summaryJson,
    approvedAt: quoteRow.approvedAt ? quoteRow.approvedAt.toISOString() : null,
    rejectedAt: quoteRow.rejectedAt ? quoteRow.rejectedAt.toISOString() : null,
    executedAt: quoteRow.executedAt ? quoteRow.executedAt.toISOString() : null,
    executionReceipt: quoteRow.executionReceiptJson,
    expiresAt: quoteRow.expiresAt.toISOString(),
    createdAt: quoteRow.createdAt.toISOString(),
  };
}

export async function resolveGrimoireQuoteAsWebUser(input: {
  userId: string;
  email?: string | null;
  quoteId: string;
  action: ResolveGrimoireQuoteWebAction;
  confirmSheetApproval?: boolean;
  confirmGmTimeApproval?: boolean;
  origin?: string | null;
}): Promise<{
  ok: true;
  quoteId: string;
  status: string;
  sheetApproved?: boolean;
  gmTimeApproved?: boolean;
  approvedAt?: string | null;
  gmTimeApprovedAt?: string | null;
  rejectedAt?: string;
  receipt?: Record<string, unknown>;
}> {
  if (!isMcpEnabled()) {
    throw new GmCampaignError("Copiloto MCP está desligado neste ambiente.", 503);
  }

  const now = new Date();
  const correlationId = randomUUID();
  const resource = getMcpResourceUrl();

  const txOutcome = await db.transaction(async (tx) => {
    const [peek] = await tx
      .select({
        id: mcpGrimoireQuote.id,
        userId: mcpGrimoireQuote.userId,
        clientId: mcpGrimoireQuote.clientId,
        contextType: mcpGrimoireQuote.contextType,
        characterId: mcpGrimoireQuote.characterId,
        campaignId: mcpGrimoireQuote.campaignId,
        targetOwnerUserId: mcpGrimoireQuote.targetOwnerUserId,
        requiresGmTimeApproval: mcpGrimoireQuote.requiresGmTimeApproval,
      })
      .from(mcpGrimoireQuote)
      .where(eq(mcpGrimoireQuote.id, input.quoteId));

    if (!peek) {
      throw new GmCampaignError("Proposta de grimório não encontrada.", 404);
    }

    const isInitiator = peek.userId === input.userId;

    // Separação rígida de papéis antes mesmo de tocar locks pesados:
    if (isInitiator) {
      if (!isMcpAllowedForUser(input.userId, input.email)) {
        throw new GmCampaignError("Copiloto MCP indisponível para esta conta.", 403);
      }
      if (
        (input.action === "approve_dual" || input.action === "approve_dual_and_execute") &&
        (!peek.requiresGmTimeApproval ||
          input.confirmSheetApproval !== true ||
          input.confirmGmTimeApproval !== true)
      ) {
        throw new GmCampaignError(
          "Aprovação dupla do Mestre exige marcação explícita de ambas as confirmações (alteração na ficha E avanço de +15 min no relógio compartilhado da Mesa).",
          400,
        );
      }
      if (
        (input.action === "approve_gm_time" || input.action === "approve_gm_time_and_execute") &&
        !peek.requiresGmTimeApproval
      ) {
        throw new GmCampaignError(
          "Esta proposta não exige autorização de tempo do Mestre.",
          400,
        );
      }
    } else {
      // Usuário diferente do iniciador: SÓ pode ser Mestre ativo numa proposta Anyspell na Mesa!
      if (!peek.requiresGmTimeApproval || peek.contextType !== "gm_hero" || !peek.campaignId) {
        throw new GmCampaignError("Proposta de grimório não encontrada.", 404);
      }
      if (!isMcpAnyspellMesaEnabled()) {
        throw new GmCampaignError("Anyspell na Mesa via MCP está desligado neste ambiente.", 503);
      }
      const [gmCheck] = await tx
        .select({ role: gmMember.role, status: gmMember.status })
        .from(gmMember)
        .where(
          and(
            eq(gmMember.campaignId, peek.campaignId),
            eq(gmMember.userId, input.userId),
            eq(gmMember.role, "gm"),
            eq(gmMember.status, "active"),
          ),
        )
        .limit(1);
      if (!gmCheck) {
        // Zero vazamento/IDOR para terceiros (outros jogadores, estranhos, ex-GMs)
        throw new GmCampaignError("Proposta de grimório não encontrada.", 404);
      }
      if (
        input.action !== "approve_gm_time" &&
        input.action !== "approve_gm_time_and_execute" &&
        input.action !== "reject"
      ) {
        throw new GmCampaignError(
          "Apenas o jogador autor da solicitação pode aprovar a alteração na própria ficha; como Mestre você pode autorizar o avanço do relógio (+15 min) ou recusar.",
          403,
        );
      }
    }

    // Tier 1 -> Tier 2 (SEMPRE trava o principal iniciador da cotação no Tier 1 para ordem global determinística!)
    await lockMcpPrincipalClientTx(tx, peek.userId, peek.clientId);
    if (peek.contextType === "global") {
      await lockGlobalCharacterTx(tx, peek.characterId);
    } else if (peek.campaignId) {
      await lockGmCampaignEconomyTx(tx, peek.campaignId);
    }

    if (input.action === "reject") {
      // Revalida sob lock papel GM ativo se não for o iniciador
      if (!isInitiator && peek.campaignId) {
        const [gmLocked] = await tx
          .select({ role: gmMember.role, status: gmMember.status })
          .from(gmMember)
          .where(
            and(
              eq(gmMember.campaignId, peek.campaignId),
              eq(gmMember.userId, input.userId),
              eq(gmMember.role, "gm"),
              eq(gmMember.status, "active"),
            ),
          )
          .for("share");
        if (!gmLocked) {
          throw new GmCampaignError("Proposta de grimório não encontrada.", 404);
        }
      }

      const [quoteRow] = await tx
        .select()
        .from(mcpGrimoireQuote)
        .where(eq(mcpGrimoireQuote.id, input.quoteId))
        .for("update");
      if (!quoteRow) {
        throw new GmCampaignError("Proposta de grimório não encontrada.", 404);
      }
      if (quoteRow.status === "executed") {
        throw new GmCampaignError(
          "Esta proposta de grimório já foi executada e não pode ser recusada.",
          409,
        );
      }
      await tx
        .update(mcpGrimoireQuote)
        .set({ status: "rejected", rejectedAt: now, updatedAt: now })
        .where(eq(mcpGrimoireQuote.id, quoteRow.id));
      await writeCopilotAuditLogTx(tx, {
        correlationId,
        userId: input.userId,
        clientId: quoteRow.clientId,
        campaignId: quoteRow.campaignId,
        action: isInitiator ? "grimoire_quote.rejected" : "grimoire_quote.rejected_by_gm",
        origin: input.origin ?? null,
        resourceId: quoteRow.characterId,
        outcome: "ok",
      });
      return {
        kind: "done" as const,
        response: {
          ok: true as const,
          quoteId: quoteRow.id,
          status: "rejected",
          rejectedAt: now.toISOString(),
        },
      };
    }

    // Tier 3: oauth_consent do iniciador da cotação MCP
    const [clientRow] = await tx
      .select({ disabled: oauthClient.disabled })
      .from(oauthClient)
      .where(eq(oauthClient.clientId, peek.clientId));
    if (!clientRow || clientRow.disabled) {
      throw new GmCampaignError("Conexão do cliente MCP revogada ou desabilitada.", 403);
    }
    const [consentRow] = await tx
      .select({ scopes: oauthConsent.scopes })
      .from(oauthConsent)
      .where(
        and(eq(oauthConsent.userId, peek.userId), eq(oauthConsent.clientId, peek.clientId)),
      )
      .for("share");
    if (!consentRow) {
      throw new GmCampaignError("Consentimento OAuth revogado.", 403);
    }
    const requiredScope =
      peek.contextType === "global"
        ? "character:grimoire:write"
        : "campaign:grimoire:write";
    if (!(consentRow.scopes ?? []).includes(requiredScope)) {
      throw new GmCampaignError(
        `O consentimento OAuth atual não inclui "${requiredScope}".`,
        403,
      );
    }

    const consentedSet = new Set(consentRow.scopes ?? []);
    let targetCamp: typeof gmCampaign.$inferSelect | null = null;
    let livePolicySnapshotHash = "";
    let actingUserIsActiveGm = false;
    let writeAuthorizationExpiresAtMs: number | undefined;

    // Tier 4 (+ Tier 5)
    if (peek.contextType === "global") {
      const [g] = await tx
        .select()
        .from(mcpCharacterGrant)
        .where(
          and(
            eq(mcpCharacterGrant.userId, peek.userId),
            eq(mcpCharacterGrant.clientId, peek.clientId),
            eq(mcpCharacterGrant.characterId, peek.characterId),
            eq(mcpCharacterGrant.resource, resource),
            isNull(mcpCharacterGrant.revokedAt),
          ),
        )
        .for("update");
      if (
        !g ||
        g.expiresAt.getTime() <= now.getTime() ||
        !g.scopes.includes("character:grimoire:write")
      ) {
        throw new GmCampaignError(
          "A autorização de escrita no grimório deste personagem global foi revogada ou expirou.",
          403,
        );
      }
      livePolicySnapshotHash = hashPayload({
        contextType: "global",
        grantId: g.id,
        grimoireScopes: g.scopes.filter(
          (s) =>
            (s === "character:grimoire:read" || s === "character:grimoire:write") &&
            consentedSet.has(s),
        ),
        ownerUserId: peek.targetOwnerUserId,
      });
    } else {
      if (!peek.campaignId) {
        throw new GmCampaignError("campaignId ausente na proposta de herói.", 400);
      }
      const [g] = await tx
        .select()
        .from(mcpCampaignHeroGrant)
        .where(
          and(
            eq(mcpCampaignHeroGrant.userId, peek.userId),
            eq(mcpCampaignHeroGrant.clientId, peek.clientId),
            eq(mcpCampaignHeroGrant.campaignId, peek.campaignId),
            eq(mcpCampaignHeroGrant.heroId, peek.characterId),
            eq(mcpCampaignHeroGrant.resource, resource),
            isNull(mcpCampaignHeroGrant.revokedAt),
          ),
        )
        .for("update");
      if (
        !g ||
        g.expiresAt.getTime() <= now.getTime() ||
        !g.scopes.includes("campaign:grimoire:write")
      ) {
        throw new GmCampaignError(
          "A autorização de escrita no grimório deste herói de campanha foi revogada ou expirou.",
          403,
        );
      }
      writeAuthorizationExpiresAtMs = g.expiresAt.getTime();
      const [camp] = await tx
        .select()
        .from(gmCampaign)
        .where(eq(gmCampaign.id, peek.campaignId));
      if (!camp || camp.status !== "active") {
        throw new GmCampaignError("Campanha não ativa ou arquivada.", 403);
      }
      const [initiatorMember] = await tx
        .select({ role: gmMember.role, status: gmMember.status })
        .from(gmMember)
        .where(and(eq(gmMember.campaignId, camp.id), eq(gmMember.userId, peek.userId)))
        .for("share");
      if (!initiatorMember || initiatorMember.status !== "active") {
        throw new GmCampaignError("O autor da solicitação não é membro ativo desta campanha.", 403);
      }

      if (isInitiator) {
        actingUserIsActiveGm = initiatorMember.role === "gm";
      } else {
        const [actingMember] = await tx
          .select({ role: gmMember.role, status: gmMember.status })
          .from(gmMember)
          .where(and(eq(gmMember.campaignId, camp.id), eq(gmMember.userId, input.userId)))
          .for("share");
        if (!actingMember || actingMember.status !== "active" || actingMember.role !== "gm") {
          throw new GmCampaignError("Papel de Mestre ativo obrigatório para autorizar +15 min na Mesa.", 403);
        }
        actingUserIsActiveGm = true;
      }

      let gmPermissionId: string | null = null;
      let allowWritePerm = true;
      if (peek.targetOwnerUserId !== peek.userId) {
        if (initiatorMember.role !== "gm") {
          throw new GmCampaignError("Papel de Mestre revogado nesta campanha.", 403);
        }
        const [perm] = await tx
          .select()
          .from(gmHeroGrimoirePermission)
          .where(
            and(
              eq(gmHeroGrimoirePermission.campaignId, camp.id),
              eq(gmHeroGrimoirePermission.heroId, peek.characterId),
              eq(gmHeroGrimoirePermission.ownerUserId, peek.targetOwnerUserId),
              isNull(gmHeroGrimoirePermission.revokedAt),
            ),
          )
          .orderBy(gmHeroGrimoirePermission.id)
          .for("share");
        if (!perm || perm.expiresAt.getTime() <= now.getTime() || !perm.allowWrite) {
          throw new GmCampaignError(
            "Permissão explícita de grimório do jogador dono do herói foi revogada ou expirou.",
            403,
          );
        }
        gmPermissionId = perm.id;
        allowWritePerm = perm.allowWrite;
        writeAuthorizationExpiresAtMs = Math.min(writeAuthorizationExpiresAtMs!, perm.expiresAt.getTime());
      }

      targetCamp = camp;
      livePolicySnapshotHash = hashPayload({
        contextType: "gm_hero",
        campaignId: camp.id,
        campaignStatus: camp.status,
        grantId: g.id,
        accessMode: g.accessMode,
        actorRole: peek.targetOwnerUserId === peek.userId ? "owner" : "gm",
        grimoireScopes: g.scopes.filter(
          (s) =>
            (s === "campaign:grimoire:read" || s === "campaign:grimoire:write") &&
            consentedSet.has(s),
        ),
        gmPermissionId,
        allowWritePerm,
      });
    }

    const wantsGmTimeApproval =
      input.action === "approve_gm_time" ||
      input.action === "approve_gm_time_and_execute" ||
      input.action === "approve_dual" ||
      input.action === "approve_dual_and_execute";
    if (wantsGmTimeApproval && !actingUserIsActiveGm) {
      throw new GmCampaignError(
        "Somente um Mestre ativo da campanha pode autorizar o avanço de +15 min (+900s) no relógio compartilhado da Mesa.",
        403,
      );
    }

    // Tier 6: trava a proposta
    const [quoteRow] = await tx
      .select()
      .from(mcpGrimoireQuote)
      .where(eq(mcpGrimoireQuote.id, input.quoteId))
      .for("update");
    if (!quoteRow) {
      throw new GmCampaignError("Proposta de grimório não encontrada.", 404);
    }

    if (quoteRow.status === "executed" && quoteRow.executionReceiptJson) {
      return {
        kind: "done" as const,
        response: {
          ok: true as const,
          quoteId: quoteRow.id,
          status: "executed",
          sheetApproved: true,
          gmTimeApproved: true,
          approvedAt: quoteRow.approvedAt ? quoteRow.approvedAt.toISOString() : null,
          gmTimeApprovedAt: quoteRow.gmTimeApprovedAt
            ? quoteRow.gmTimeApprovedAt.toISOString()
            : null,
          receipt: { ...quoteRow.executionReceiptJson, idempotentReplay: true },
        },
      };
    }
    if (quoteRow.status === "rejected") {
      throw new GmCampaignError("Esta proposta já foi recusada.", 409);
    }
    if (quoteRow.status === "stale") {
      throw new GmCampaignError(
        "Esta proposta está obsoleta. Gere uma nova prévia pelo assistente.",
        409,
      );
    }
    if (quoteRow.expiresAt.getTime() <= now.getTime() || quoteRow.status === "expired") {
      await tx
        .update(mcpGrimoireQuote)
        .set({ status: "expired", updatedAt: now })
        .where(eq(mcpGrimoireQuote.id, quoteRow.id));
      return {
        kind: "expired" as const,
        message: "Esta proposta expirou. Peça uma nova prévia ao assistente.",
      };
    }

    // Tier 7: trava alvo (character / gm_hero)
    let lockedChar: typeof character.$inferSelect | null = null;
    let lockedHero: typeof gmHero.$inferSelect | null = null;

    if (quoteRow.contextType === "global") {
      const [charRow] = await tx
        .select()
        .from(character)
        .where(
          and(
            eq(character.id, quoteRow.characterId),
            eq(character.ownerId, quoteRow.userId),
            isNull(character.deletedAt),
          ),
        )
        .for("update");
      if (!charRow || charRow.ownerId !== quoteRow.targetOwnerUserId) {
        throw new GmCampaignError("Personagem global indisponível.", 404);
      }
      lockedChar = charRow;
    } else {
      const [heroRow] = await tx
        .select()
        .from(gmHero)
        .where(
          and(
            eq(gmHero.id, quoteRow.characterId),
            eq(gmHero.campaignId, quoteRow.campaignId!),
            eq(gmHero.ownerId, quoteRow.targetOwnerUserId),
            eq(gmHero.status, "active"),
            isNull(gmHero.archivedAt),
            sql`EXISTS (SELECT 1 FROM ${gmMember} AS target_member WHERE target_member.campaign_id = ${gmHero.campaignId} AND target_member.user_id = ${gmHero.ownerId} AND target_member.status = 'active')`,
          ),
        )
        .for("update");
      if (!heroRow) {
        throw new GmCampaignError("Herói de campanha indisponível.", 404);
      }
      lockedHero = heroRow;
    }

    // Revalida estado ativo + fingerprint integral ao aprovar
    const activeState = await checkActiveStateForGrimoireTx(
      tx,
      quoteRow.contextType === "global"
        ? { contextType: "global", characterId: lockedChar!.id }
        : {
            contextType: "gm_hero",
            campaignId: targetCamp!.id,
            heroId: lockedHero!.id,
          },
    );

    let mesaAnyspellEligibility: MesaAnyspellSessionEligibilityResult | null = null;
    if (quoteRow.requiresGmTimeApproval) {
      mesaAnyspellEligibility = await inspectMesaAnyspellSessionEligibilityTx(tx, {
        campaignId: targetCamp!.id,
        heroId: lockedHero!.id,
        requestedSessionId: quoteRow.sessionId ?? undefined,
        requestedSessionRevision: quoteRow.expectedSessionRevision ?? undefined,
        expectedClockSeconds: quoteRow.expectedClockSeconds ?? undefined,
      });
    } else if (!activeState.canModifyNow) {
      throw new GmCampaignError(
        activeState.blockedReason ?? "Aguarde checkpoint seguro fora de sessão/combate.",
        409,
      );
    }

    const currentBuild: CharacterBuild =
      quoteRow.contextType === "global"
        ? { ...lockedChar!.build, id: lockedChar!.id, ownerId: lockedChar!.ownerId }
        : { ...lockedHero!.build, id: lockedHero!.id, ownerId: lockedHero!.ownerId };
    const currentRev =
      quoteRow.contextType === "global"
        ? (currentBuild.grimoire?.revision ?? 0)
        : lockedHero!.revision;

    const driftCheck = validateGrimoireQuoteAgainstCurrentState({
      quoteRow,
      currentBuild,
      currentRevision: currentRev,
      currentGrimoireRevision: currentBuild.grimoire?.revision ?? 0,
      heroRevision: quoteRow.contextType === "gm_hero" ? lockedHero!.revision : null,
      vitals: quoteRow.contextType === "gm_hero" ? lockedHero!.vitals : null,
      activeState,
      livePolicySnapshotHash,
      mesaAnyspellEligibility,
      nowIso: now.toISOString(),
    });
    if (!driftCheck.ok) {
      if (driftCheck.stale) {
        await tx
          .update(mcpGrimoireQuote)
          .set({ status: "stale", updatedAt: now })
          .where(eq(mcpGrimoireQuote.id, quoteRow.id));
        return {
          kind: "stale" as const,
          message: driftCheck.reason,
          currentRevision: driftCheck.currentRevision,
        };
      }
      throw driftCheck.domainError ?? new GmCampaignError(driftCheck.reason, 400);
    }

    // A2 approvals are time-limited even if this request started before expiry.
    // All policy and target rows used above are locked; use the actual current wall time.
    if (quoteRow.requiresGmTimeApproval) {
      const liveNowMs = Date.now();
      if (quoteRow.expiresAt.getTime() <= liveNowMs) {
        throw new GmCampaignError("Esta proposta de Anyspell expirou. Gere e aprove uma nova prévia.", 409);
      }
      if (writeAuthorizationExpiresAtMs === undefined || writeAuthorizationExpiresAtMs <= liveNowMs) {
        throw new GmCampaignError("A autorização de escrita no grimório expirou. Renove a conexão e gere nova prévia.", 403);
      }
    }

    const setsSheetApproval =
      input.action === "approve" ||
      input.action === "approve_and_execute" ||
      input.action === "approve_dual" ||
      input.action === "approve_dual_and_execute";
    const setsGmTimeApproval =
      input.action === "approve_gm_time" ||
      input.action === "approve_gm_time_and_execute" ||
      input.action === "approve_dual" ||
      input.action === "approve_dual_and_execute";
    const wantsExecute =
      input.action === "approve_and_execute" ||
      input.action === "approve_gm_time_and_execute" ||
      input.action === "approve_dual_and_execute";

    const nextApprovedByUserId = setsSheetApproval
      ? input.userId
      : quoteRow.approvedByUserId;
    const nextApprovedAt = setsSheetApproval ? now : quoteRow.approvedAt;
    const nextGmTimeApprovedByUserId = setsGmTimeApproval
      ? input.userId
      : quoteRow.gmTimeApprovedByUserId;
    const nextGmTimeApprovedAt = setsGmTimeApproval ? now : quoteRow.gmTimeApprovedAt;

    const nextSheetApproved =
      nextApprovedByUserId === quoteRow.userId && Boolean(nextApprovedAt);
    const nextGmTimeApproved =
      !quoteRow.requiresGmTimeApproval ||
      Boolean(nextGmTimeApprovedByUserId && nextGmTimeApprovedAt);
    const bothApproved = nextSheetApproved && nextGmTimeApproved;

    if (wantsExecute && !bothApproved) {
      throw new GmCampaignError(
        "Não é possível executar ainda: Anyspell na Mesa exige tanto a aprovação humana da ficha quanto a autorização explícita do Mestre para avançar o relógio em +15 min (+900s).",
        409,
      );
    }

    const nextStatus = bothApproved ? "approved" : "pending_approval";

    await tx
      .update(mcpGrimoireQuote)
      .set({
        status: nextStatus,
        approvedByUserId: nextApprovedByUserId,
        approvedAt: nextApprovedAt,
        gmTimeApprovedByUserId: nextGmTimeApprovedByUserId,
        gmTimeApprovedAt: nextGmTimeApprovedAt,
        updatedAt: now,
      })
      .where(eq(mcpGrimoireQuote.id, quoteRow.id));

    await writeCopilotAuditLogTx(tx, {
      correlationId,
      userId: input.userId,
      clientId: quoteRow.clientId,
      campaignId: quoteRow.campaignId,
      action:
        setsSheetApproval && setsGmTimeApproval
          ? "grimoire_quote.dual_approved"
          : setsGmTimeApproval
            ? "grimoire_quote.gm_time_approved"
            : "grimoire_quote.approved",
      origin: input.origin ?? null,
      resourceId: quoteRow.characterId,
      outcome: "ok",
    });

    if (!wantsExecute) {
      return {
        kind: "done" as const,
        response: {
          ok: true as const,
          quoteId: quoteRow.id,
          status: nextStatus,
          sheetApproved: nextSheetApproved,
          gmTimeApproved: nextGmTimeApproved,
          approvedAt: nextApprovedAt ? nextApprovedAt.toISOString() : null,
          gmTimeApprovedAt: nextGmTimeApprovedAt ? nextGmTimeApprovedAt.toISOString() : null,
        },
      };
    }

    // *_and_execute: executa atomicamente na mesma transação!
    const webIdempKey = `web-approve-${quoteRow.id}`;
    const coreRes = await executeApprovedGrimoireCoreTx(tx, {
      quoteRow: {
        ...quoteRow,
        status: "approved",
        approvedByUserId: nextApprovedByUserId,
        approvedAt: nextApprovedAt,
        gmTimeApprovedByUserId: nextGmTimeApprovedByUserId,
        gmTimeApprovedAt: nextGmTimeApprovedAt,
      },
      actingUserId: input.userId,
      idempotencyKey: webIdempKey,
      auditAction:
        setsSheetApproval && setsGmTimeApproval
          ? "grimoire_quote.dual_approved_and_executed"
          : setsGmTimeApproval
            ? "grimoire_quote.gm_time_approved_and_executed"
            : "grimoire_quote.approved_and_executed",
      correlationId,
      origin: input.origin ?? null,
      livePolicySnapshotHash,
      writeAuthorizationExpiresAtMs,
      target:
        quoteRow.contextType === "global"
          ? { contextType: "global", charRow: lockedChar! }
          : { contextType: "gm_hero", campRow: targetCamp!, heroRow: lockedHero! },
    });

    if (coreRes.kind === "stale") {
      return {
        kind: "stale" as const,
        message: coreRes.message,
        currentRevision: coreRes.currentRevision,
      };
    }

    return {
      kind: "done" as const,
      response: {
        ok: true as const,
        quoteId: quoteRow.id,
        status: "executed",
        sheetApproved: true,
        gmTimeApproved: true,
        approvedAt: nextApprovedAt ? nextApprovedAt.toISOString() : null,
        gmTimeApprovedAt: nextGmTimeApprovedAt ? nextGmTimeApprovedAt.toISOString() : null,
        receipt: coreRes.receipt,
      },
    };
  });

  if (txOutcome.kind === "expired") {
    throw new GmCampaignError(txOutcome.message, 409);
  }
  if (txOutcome.kind === "stale") {
    throw new GmCampaignError(txOutcome.message, 409, txOutcome.currentRevision);
  }
  return txOutcome.response;
}
