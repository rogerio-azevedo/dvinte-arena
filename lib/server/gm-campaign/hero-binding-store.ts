import { createHash, randomBytes, randomUUID } from "node:crypto";
import { and, desc, eq, gt, inArray, isNotNull, isNull, ne, or } from "drizzle-orm";
import { db } from "@/lib/db/client";
import {
  arena,
  arenaParticipant,
  gmCampaign,
  gmCampaignRoster,
  gmCopilotCombatDelegation,
  gmCopilotProposal,
  gmEncounterRun,
  gmHero,
  gmHeroBindingAudit,
  gmHeroBindingInvite,
  gmMember,
  gmPcControlLease,
  gmSession,
  lobby,
  lobbyPlayer,
} from "@/lib/db/schema";
import {
  prestigeAlignmentConflictsForBuild,
  type PrestigeAlignmentConflict,
  type VerifiedPrestigeAlignmentException,
} from "@/lib/game/alignment";
import { combatantFromBuild, summarizeBuild, validateBuild } from "@/lib/game/build-character";
import {
  detachArtifactFromBuild,
  isCampaignArtifactInstance,
} from "@/lib/game/gm-campaign/artifacts";
import type {
  ArchivedCampaignHeroSummary,
  ArchivedRosterSummary,
  GmHeroBindingArtifactsPolicy,
  GmHeroBindingInviteStatus,
  GmHeroBindingStatePayload,
  HeroBindingAuditSummary,
  HeroBindingInviteSummary,
  HeroBindingMutationReceipt,
  HeroBindingPreviewHeroSummary,
  HeroBindingPreviewResult,
  HeroBindingPreviewRosterSummary,
  HeroUnlinkReceipt,
  TargetedBindingInvitePreviewResponse,
} from "@/lib/game/gm-campaign/hero-binding";
import type { GmPrestigeAlignmentExceptionSummary } from "@/lib/game/gm-campaign/prestige-alignment-exception";
import { formatClassSummaryPt, totalCharacterLevel } from "@/lib/game/multiclass";
import { isIncompleteLegacyDraft } from "@/lib/rules/legacy-import";
import type { CharacterBuild, HeroVitals } from "@/lib/rules/types";
import {
  listHolderArtifactsInTx,
  migrateRosterArtifactsToHeroInTx,
  returnHeroArtifactsToVaultInTx,
  type HolderArtifactSummary,
} from "./artifacts-store";
import { GmCampaignError } from "./errors";
import { isGmHeroBindingEnabled, isGmHeroBindingEnabledForCampaign } from "./flag";
import {
  applyAlignmentExceptionsOnHeroBind,
  computeRosterBuildFullHash,
  listCampaignPrestigeAlignmentExceptionsInTx,
  resolveVerifiedExceptionsForRosterBinding,
  revokeHeroAlignmentExceptionsOnUnlink,
} from "./prestige-alignment-exception";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function stableHash(payload: unknown): string {
  return sha256(JSON.stringify(payload));
}

function pgErrorCode(err: unknown): string | undefined {
  if (!err || typeof err !== "object") return undefined;
  const code =
    (err as { code?: unknown; cause?: { code?: unknown } }).code ??
    (err as { cause?: { code?: unknown } }).cause?.code;
  return typeof code === "string" ? code : undefined;
}

function isMissingRelationOrColumnError(err: unknown): boolean {
  const code = pgErrorCode(err);
  return code === "42P01" || code === "42703";
}

export function requireHeroBindingEnabled(campaignId?: string): void {
  const allowed = campaignId
    ? isGmHeroBindingEnabledForCampaign(campaignId)
    : isGmHeroBindingEnabled();
  if (!allowed) {
    throw new GmCampaignError(
      "Vinculação de ficha da campanha indisponível.",
      404,
      undefined,
      "HERO_BINDING_DISABLED",
    );
  }
}

async function withHeroBindingTx<T>(
  fn: (tx: Tx) => Promise<T>,
  opts?: Parameters<typeof db.transaction>[1],
): Promise<T> {
  requireHeroBindingEnabled();
  try {
    return await db.transaction(fn, opts);
  } catch (err) {
    if (isMissingRelationOrColumnError(err)) {
      throw new GmCampaignError(
        "Estrutura de vinculação de heróis pendente de migração (execute npm run db:migrate).",
        503,
        undefined,
        "MIGRATION_PENDING",
      );
    }
    if (pgErrorCode(err) === "23505") {
      throw new GmCampaignError(
        "Conflito concorrente de vinculação de herói. Recarregue e tente novamente.",
        409,
        undefined,
        "CONCURRENT_BINDING_CONFLICT",
      );
    }
    throw err;
  }
}

async function requireActiveMember(tx: Tx, campaignId: string, userId: string) {
  const [member] = await tx
    .select()
    .from(gmMember)
    .where(
      and(
        eq(gmMember.campaignId, campaignId),
        eq(gmMember.userId, userId),
        eq(gmMember.status, "active"),
      ),
    );
  if (!member) throw new GmCampaignError("Acesso indisponível.", 404);
  return member;
}

async function requireGm(tx: Tx, campaignId: string, userId: string) {
  const member = await requireActiveMember(tx, campaignId, userId);
  if (member.role !== "gm") {
    throw new GmCampaignError("Apenas o mestre pode realizar esta ação.", 403);
  }
  return member;
}

function describeBuildOrigin(build: CharacterBuild): string {
  if (build.legacyImport) {
    const label = build.legacyImport.sourceLabelPt?.trim() || build.legacyImport.sourceSystem;
    return `Importação legada (${label})`;
  }
  if (build.abilityMethod === "rolled-4d6") {
    return "Atributos rolados (4d6)";
  }
  return "Pré-cadastro da campanha (SRD 3.5)";
}

function safeMaxHp(build: CharacterBuild, vitals: HeroVitals): number {
  if (typeof vitals.maxHpSnapshot === "number" && Number.isFinite(vitals.maxHpSnapshot)) {
    return vitals.maxHpSnapshot;
  }
  try {
    return summarizeBuild(build).hp;
  } catch {
    return Math.max(1, vitals.currentHp);
  }
}

function stripCampaignArtifactsFromBuild(build: CharacterBuild): CharacterBuild {
  const copy = structuredClone(build);
  const instances = copy.inventoryInstances ?? [];
  let cleaned = copy;
  for (const inst of instances) {
    if (isCampaignArtifactInstance(inst)) {
      cleaned = detachArtifactFromBuild(cleaned, inst.instanceId);
    }
  }
  return cleaned;
}

export function validateRosterBuildForBinding(
  build: CharacterBuild,
  campaignId: string,
  options?: {
    approvedPrestigeAlignmentExceptions?: readonly VerifiedPrestigeAlignmentException[];
    appliedAlignmentExceptions?: readonly GmPrestigeAlignmentExceptionSummary[];
  },
): {
  valid: boolean;
  legacyIncomplete: boolean;
  code?: string;
  errors: string[];
  sheetHash: string;
  prestigeAlignmentConflicts: PrestigeAlignmentConflict[];
  nonAlignmentErrors: string[];
  appliedAlignmentExceptions: GmPrestigeAlignmentExceptionSummary[];
} {
  const sheetHash = computeRosterBuildFullHash(build);
  const appliedAlignmentExceptions = [...(options?.appliedAlignmentExceptions ?? [])];
  const blockingPending = (build.legacyImport?.pendingReviewItems ?? []).filter(
    (item) => item.blockingPublish !== false,
  );
  if (isIncompleteLegacyDraft(build) || blockingPending.length > 0) {
    const errors = [
      blockingPending.length > 0
        ? `Ficha legada incompleta (LEGACY_DRAFT_INCOMPLETE): ${blockingPending.length} pendência(s) bloqueante(s) aguardam confirmação do jogador/Mestre.`
        : "Ficha legada marcada como rascunho incompleto (LEGACY_DRAFT_INCOMPLETE) e não pode ser vinculada até confirmação do Mestre.",
    ];
    return {
      valid: false,
      legacyIncomplete: true,
      code: "LEGACY_DRAFT_INCOMPLETE",
      errors,
      sheetHash,
      prestigeAlignmentConflicts: [],
      nonAlignmentErrors: errors,
      appliedAlignmentExceptions,
    };
  }

  if (build.legacyImport && build.legacyImport.authorizedCampaignId !== campaignId) {
    const errors = [
      "A autorização de importação legada desta ficha pertence a outra campanha e não pode ser vinculada aqui.",
    ];
    return {
      valid: false,
      legacyIncomplete: false,
      code: "LEGACY_IMPORT_CAMPAIGN_MISMATCH",
      errors,
      sheetHash,
      prestigeAlignmentConflicts: [],
      nonAlignmentErrors: errors,
      appliedAlignmentExceptions,
    };
  }

  const approved = options?.approvedPrestigeAlignmentExceptions ?? [];
  const prestigeAlignmentConflicts = prestigeAlignmentConflictsForBuild(
    build,
    build.alignment,
    { approvedPrestigeAlignmentExceptions: approved },
  );

  const buildErrors = validateBuild(build, {
    approvedPrestigeAlignmentExceptions: approved,
  });

  // Classificação puramente estrutural no nível do requisito (sem filtragem por string)
  const nonAlignmentErrors = validateBuild(build, {
    approvedPrestigeAlignmentExceptions: [
      ...approved,
      ...prestigeAlignmentConflicts.map((c) => ({
        prestigeClassId: c.prestigeClassId,
        allowedAlignment: c.actualAlignment,
      })),
    ],
  });

  if (buildErrors.length > 0) {
    return {
      valid: false,
      legacyIncomplete: false,
      code:
        prestigeAlignmentConflicts.length > 0 && nonAlignmentErrors.length === 0
          ? "PRESTIGE_ALIGNMENT_CONFLICT"
          : "BUILD_VALIDATION_FAILED",
      errors: buildErrors,
      sheetHash,
      prestigeAlignmentConflicts,
      nonAlignmentErrors,
      appliedAlignmentExceptions,
    };
  }

  try {
    combatantFromBuild(build, { x: 0, y: 0 });
  } catch (err) {
    const errors = [
      err instanceof Error
        ? `Ficha não executável em combate: ${err.message}`
        : "Ficha não executável em combate.",
    ];
    return {
      valid: false,
      legacyIncomplete: false,
      code: "BUILD_VALIDATION_FAILED",
      errors,
      sheetHash,
      prestigeAlignmentConflicts: [],
      nonAlignmentErrors: errors,
      appliedAlignmentExceptions,
    };
  }

  return {
    valid: true,
    legacyIncomplete: false,
    errors: [],
    sheetHash,
    prestigeAlignmentConflicts: [],
    nonAlignmentErrors: [],
    appliedAlignmentExceptions,
  };
}

async function countOrphanedClosedSessionRunsTx(tx: Tx, campaignId: string): Promise<number> {
  const rows = await tx
    .select({ id: gmEncounterRun.id })
    .from(gmEncounterRun)
    .innerJoin(
      gmSession,
      and(
        eq(gmSession.id, gmEncounterRun.sessionId),
        eq(gmSession.campaignId, campaignId),
      ),
    )
    .where(
      and(
        eq(gmEncounterRun.campaignId, campaignId),
        ne(gmEncounterRun.status, "finished"),
        eq(gmSession.phase, "closed"),
        isNotNull(gmSession.closedAt),
      ),
    );
  return rows.length;
}

async function collectRuntimeBlockersTx(
  tx: Tx,
  params: {
    campaignId: string;
    activeHeroId: string | null;
    now: Date;
    lockSessions?: boolean;
  },
): Promise<Array<{ code: string; message: string }>> {
  const blockers: Array<{ code: string; message: string }> = [];

  const sessionQuery = tx
    .select({ id: gmSession.id, phase: gmSession.phase, title: gmSession.title })
    .from(gmSession)
    .where(and(eq(gmSession.campaignId, params.campaignId), isNull(gmSession.closedAt)));
  const openSessions = params.lockSessions ? await sessionQuery.for("update") : await sessionQuery;
  if (openSessions.length > 0) {
    const inCombat = openSessions.some((s) => s.phase === "combat");
    blockers.push({
      code: inCombat ? "ACTIVE_COMBAT" : "ACTIVE_SESSION",
      message: inCombat
        ? "Há um combate ativo nesta campanha. Encerre o combate e a sessão antes de alterar o vínculo."
        : "Há uma sessão aberta nesta campanha. Encerre a sessão antes de alterar o vínculo de heróis.",
    });
  }

  const [activeRun] = await tx
    .select({ id: gmEncounterRun.id })
    .from(gmEncounterRun)
    .where(
      and(
        eq(gmEncounterRun.campaignId, params.campaignId),
        ne(gmEncounterRun.status, "finished"),
      ),
    )
    .limit(1);
  if (activeRun) {
    blockers.push({
      code: "ACTIVE_ENCOUNTER_RUN",
      message: "Existe um encontro em andamento ou pausado nesta campanha. Finalize-o antes de prosseguir.",
    });
  }

  try {
    const [activeLease] = await tx
      .select({ id: gmPcControlLease.id })
      .from(gmPcControlLease)
      .where(
        and(
          eq(gmPcControlLease.campaignId, params.campaignId),
          eq(gmPcControlLease.status, "active"),
        ),
      )
      .limit(1);
    if (activeLease) {
      blockers.push({
        code: "ACTIVE_PC_LEASE",
        message: "Há uma concessão temporária (lease) de controle ativa. Revogue-a antes de alterar o vínculo.",
      });
    }
  } catch (err) {
    if (!isMissingRelationOrColumnError(err)) throw err;
  }

  try {
    const [pendingProposal] = await tx
      .select({ id: gmCopilotProposal.id })
      .from(gmCopilotProposal)
      .where(
        and(
          eq(gmCopilotProposal.campaignId, params.campaignId),
          eq(gmCopilotProposal.status, "pending"),
          gt(gmCopilotProposal.expiresAt, params.now),
        ),
      )
      .limit(1);
    if (pendingProposal) {
      blockers.push({
        code: "PENDING_COPILOT_PROPOSAL",
        message: "Há propostas pendentes do Copiloto aguardando aprovação nesta campanha. Resolva-as antes de prosseguir.",
      });
    }
  } catch (err) {
    if (!isMissingRelationOrColumnError(err)) throw err;
  }

  try {
    const [activeDelegation] = await tx
      .select({ id: gmCopilotCombatDelegation.id })
      .from(gmCopilotCombatDelegation)
      .where(
        and(
          eq(gmCopilotCombatDelegation.campaignId, params.campaignId),
          inArray(gmCopilotCombatDelegation.status, ["active", "paused_for_gm"]),
        ),
      )
      .limit(1);
    if (activeDelegation) {
      blockers.push({
        code: "ACTIVE_COPILOT_DELEGATION",
        message: "Há uma delegação tática do Copiloto ativa nesta campanha. Encerre-a antes de prosseguir.",
      });
    }
  } catch (err) {
    if (!isMissingRelationOrColumnError(err)) throw err;
  }

  if (params.activeHeroId) {
    try {
      const [activeLobby] = await tx
        .select({ lobbyId: lobby.id, code: lobby.code })
        .from(lobbyPlayer)
        .innerJoin(lobby, eq(lobby.id, lobbyPlayer.lobbyId))
        .where(
          and(
            eq(lobbyPlayer.gmCampaignId, params.campaignId),
            eq(lobbyPlayer.gmHeroId, params.activeHeroId),
            inArray(lobby.status, ["open", "running"]),
          ),
        )
        .limit(1);
      if (activeLobby) {
        blockers.push({
          code: "ACTIVE_ARENA_SANDBOX_LOBBY",
          message:
            "O herói atual está selecionado em uma sala aberta da Arena Sandbox. Encerre ou saia da sala antes de alterar o vínculo.",
        });
      }

      const [activeArena] = await tx
        .select({ arenaId: arena.id })
        .from(arenaParticipant)
        .innerJoin(arena, eq(arena.id, arenaParticipant.arenaId))
        .where(
          and(
            eq(arenaParticipant.sourceCampaignId, params.campaignId),
            eq(arenaParticipant.sourceGmHeroId, params.activeHeroId),
            eq(arena.status, "active"),
          ),
        )
        .limit(1);
      if (activeArena) {
        blockers.push({
          code: "ACTIVE_ARENA_SANDBOX_RUN",
          message:
            "O herói atual está em um combate ativo na Arena Sandbox. Encerre o treino antes de alterar o vínculo.",
        });
      }
    } catch (err) {
      if (!isMissingRelationOrColumnError(err)) throw err;
    }
  }

  return blockers;
}

const BINDING_GUARANTEES = [
  "A ficha global da conta e demais campanhas deste jogador permanecem 100% intactas.",
  "A participação do jogador (membro ativo), histórico de sessões, saves e convites de entrada originais são preservados.",
  "XP, inventário, ouro, PV, magias e artefatos da ficha anterior NÃO são copiados para a nova ficha.",
  "O histórico do herói anterior é preservado sem reescrita; quando habilitado, uma cópia arquivada recuperável permanece no elenco do Mestre.",
];

function summarizeActiveHero(
  hero: typeof gmHero.$inferSelect,
  heldArtifacts: HolderArtifactSummary[],
): HeroBindingPreviewHeroSummary {
  return {
    id: hero.id,
    name: hero.name,
    raceId: hero.build.raceId,
    classId: hero.classId,
    classSummary: formatClassSummaryPt(hero.build),
    level: totalCharacterLevel(hero.build),
    currentHp: hero.vitals.currentHp,
    maxHp: safeMaxHp(hero.build, hero.vitals),
    xp: hero.build.xp ?? 0,
    goldCp: hero.build.goldCp ?? 0,
    revision: hero.revision,
    sourceCharacterId: hero.sourceCharacterId,
    sourceRosterId: hero.sourceRosterId,
    heldArtifacts: heldArtifacts.map((a) => ({
      instanceId: a.instanceId,
      name: a.name,
      equipState: a.equipState,
    })),
  };
}

function summarizeTargetRoster(
  roster: typeof gmCampaignRoster.$inferSelect,
  rosterArtifacts: HolderArtifactSummary[],
  validation: ReturnType<typeof validateRosterBuildForBinding>,
): HeroBindingPreviewRosterSummary {
  return {
    id: roster.id,
    name: roster.name,
    playerLabel: roster.playerLabel,
    raceId: roster.raceId,
    classId: roster.classId,
    classSummary: formatClassSummaryPt(roster.build),
    level: totalCharacterLevel(roster.build),
    currentHp: roster.vitals.currentHp,
    maxHp: safeMaxHp(roster.build, roster.vitals),
    xp: roster.build.xp ?? 0,
    goldCp: roster.build.goldCp ?? 0,
    revision: roster.revision,
    originLabel: describeBuildOrigin(roster.build),
    publicSummary: roster.publicSummary,
    legacyIncomplete: validation.legacyIncomplete,
    validationErrors: validation.errors,
    sheetHash: validation.sheetHash,
    prestigeAlignmentConflicts: validation.prestigeAlignmentConflicts,
    nonAlignmentErrors: validation.nonAlignmentErrors,
    appliedAlignmentExceptions: validation.appliedAlignmentExceptions,
    rosterArtifacts: rosterArtifacts.map((a) => ({
      instanceId: a.instanceId,
      name: a.name,
      equipState: a.equipState,
    })),
  };
}

async function preserveOrDetachPreviousHeroRosterTx(
  tx: Tx,
  params: {
    campaignId: string;
    previousHero: typeof gmHero.$inferSelect;
    memberAlias: string;
    preserveAsRoster: boolean;
    reasonSummary: string;
    now: Date;
  },
): Promise<string | null> {
  const cleanedBuildBase = stripCampaignArtifactsFromBuild(params.previousHero.build);
  const [linkedRoster] = await tx
    .select()
    .from(gmCampaignRoster)
    .where(
      and(
        eq(gmCampaignRoster.campaignId, params.campaignId),
        eq(gmCampaignRoster.linkedHeroId, params.previousHero.id),
      ),
    )
    .for("update");

  if (linkedRoster) {
    if (params.preserveAsRoster) {
      const nextBuild: CharacterBuild = {
        ...cleanedBuildBase,
        id: linkedRoster.id,
        name: params.previousHero.name,
        ownerId: undefined,
      };
      await tx
        .update(gmCampaignRoster)
        .set({
          name: params.previousHero.name,
          playerLabel: linkedRoster.playerLabel || params.memberAlias,
          raceId: nextBuild.raceId,
          classId: nextBuild.classId,
          level: totalCharacterLevel(nextBuild),
          build: nextBuild,
          vitals: structuredClone(params.previousHero.vitals),
          linkedHeroId: null,
          claimedByUserId: null,
          archivedAt: params.now,
          revision: linkedRoster.revision + 1,
          updatedAt: params.now,
        })
        .where(eq(gmCampaignRoster.id, linkedRoster.id));
      return linkedRoster.id;
    }

    await tx
      .update(gmCampaignRoster)
      .set({
        linkedHeroId: null,
        claimedByUserId: null,
        archivedAt: params.now,
        revision: linkedRoster.revision + 1,
        updatedAt: params.now,
      })
      .where(eq(gmCampaignRoster.id, linkedRoster.id));
    return null;
  }

  if (!params.preserveAsRoster) return null;

  const preservedRosterId = randomUUID();
  const nextBuild: CharacterBuild = {
    ...cleanedBuildBase,
    id: preservedRosterId,
    name: params.previousHero.name,
    ownerId: undefined,
  };
  await tx.insert(gmCampaignRoster).values({
    id: preservedRosterId,
    campaignId: params.campaignId,
    name: params.previousHero.name,
    playerLabel: params.memberAlias,
    raceId: nextBuild.raceId,
    classId: nextBuild.classId,
    level: totalCharacterLevel(nextBuild),
    build: nextBuild,
    vitals: structuredClone(params.previousHero.vitals),
    publicSummary: params.reasonSummary,
    privateNotes: `Snapshot arquivado de gm_hero=${params.previousHero.id} em ${params.now.toISOString()}.`,
    claimedByUserId: null,
    linkedHeroId: null,
    revision: 1,
    archivedAt: params.now,
    createdAt: params.now,
    updatedAt: params.now,
  });
  return preservedRosterId;
}

async function revokeConflictingBindingInvitesTx(
  tx: Tx,
  params: {
    campaignId: string;
    targetUserId: string;
    rosterId?: string;
    excludeInviteId?: string;
    revokedByUserId: string;
    now: Date;
  },
): Promise<void> {
  const matchCondition = params.rosterId
    ? or(
        eq(gmHeroBindingInvite.intendedUserId, params.targetUserId),
        eq(gmHeroBindingInvite.rosterId, params.rosterId),
      )
    : eq(gmHeroBindingInvite.intendedUserId, params.targetUserId);

  await tx
    .update(gmHeroBindingInvite)
    .set({
      status: "revoked",
      revokedAt: params.now,
      revokedByUserId: params.revokedByUserId,
      updatedAt: params.now,
    })
    .where(
      and(
        eq(gmHeroBindingInvite.campaignId, params.campaignId),
        eq(gmHeroBindingInvite.status, "pending"),
        matchCondition,
        ...(params.excludeInviteId
          ? [ne(gmHeroBindingInvite.id, params.excludeInviteId)]
          : []),
      ),
    );
}

// =========================================================================
// Operação transacional única compartilhada entre Fatia A (GM) e Fatia B (Convite)
// =========================================================================

interface ExecuteBindingParams {
  campaignId: string;
  actorUserId: string;
  issuedByGmUserId: string;
  auditAction: "gm_bind_roster" | "invite_accept_bind";
  targetUserId: string;
  rosterId: string;
  expectedRosterRevision: number;
  expectedActiveHeroId: string | null;
  expectedActiveHeroRevision?: number | null;
  preservePreviousHeroAsRoster: boolean;
  previousHeroArtifactsPolicy: GmHeroBindingArtifactsPolicy;
  idempotencyKey: string;
  inviteId?: string;
  reason?: string;
  now: Date;
}

async function executeHeroRosterBindingTx(
  tx: Tx,
  params: ExecuteBindingParams,
): Promise<HeroBindingMutationReceipt> {
  const payloadHash = stableHash({
    campaignId: params.campaignId,
    auditAction: params.auditAction,
    targetUserId: params.targetUserId,
    rosterId: params.rosterId,
    expectedRosterRevision: params.expectedRosterRevision,
    expectedActiveHeroId: params.expectedActiveHeroId,
    expectedActiveHeroRevision: params.expectedActiveHeroRevision ?? null,
    preservePreviousHeroAsRoster: params.preservePreviousHeroAsRoster,
    previousHeroArtifactsPolicy: params.previousHeroArtifactsPolicy,
    inviteId: params.inviteId ?? null,
  });

  // 1. Idempotência por (campaignId, actorUserId, action, idempotencyKey)
  const [priorAudit] = await tx
    .select()
    .from(gmHeroBindingAudit)
    .where(
      and(
        eq(gmHeroBindingAudit.campaignId, params.campaignId),
        eq(gmHeroBindingAudit.actorUserId, params.actorUserId),
        eq(gmHeroBindingAudit.action, params.auditAction),
        eq(gmHeroBindingAudit.idempotencyKey, params.idempotencyKey),
      ),
    );
  if (priorAudit) {
    if (priorAudit.payloadHash !== payloadHash) {
      throw new GmCampaignError(
        "Chave de idempotência reutilizada com parâmetros diferentes.",
        409,
        undefined,
        "IDEMPOTENCY_CONFLICT",
      );
    }
    return {
      ...(priorAudit.receipt as unknown as HeroBindingMutationReceipt),
      idempotentReplay: true,
    };
  }

  // 2. Lock campanha (ordem determinística)
  const [camp] = await tx
    .select()
    .from(gmCampaign)
    .where(eq(gmCampaign.id, params.campaignId))
    .for("update");
  if (!camp || camp.status === "archived") {
    throw new GmCampaignError("Campanha arquivada ou indisponível.", 404);
  }

  // 3. Lock membro alvo (ativo e jogador da mesma campanha)
  const [targetMember] = await tx
    .select()
    .from(gmMember)
    .where(
      and(
        eq(gmMember.campaignId, params.campaignId),
        eq(gmMember.userId, params.targetUserId),
      ),
    )
    .for("update");
  if (!targetMember) {
    throw new GmCampaignError("Membro não encontrado nesta campanha.", 404);
  }
  if (targetMember.status !== "active") {
    throw new GmCampaignError(
      "Este membro está inativo ou revogado nesta campanha.",
      409,
      undefined,
      "MEMBER_INACTIVE",
    );
  }
  if (targetMember.role !== "player") {
    throw new GmCampaignError(
      "Apenas membros ativos com papel de jogador podem receber vinculação de ficha.",
      400,
      undefined,
      "TARGET_NOT_PLAYER",
    );
  }

  // 4. Lock herói ativo atual do membro (0 ou 1 pela unique parcial)
  const [activeHero] = await tx
    .select()
    .from(gmHero)
    .where(
      and(
        eq(gmHero.campaignId, params.campaignId),
        eq(gmHero.ownerId, params.targetUserId),
        eq(gmHero.status, "active"),
        isNull(gmHero.archivedAt),
      ),
    )
    .for("update");

  const actualActiveHeroId = activeHero?.id ?? null;
  if (actualActiveHeroId !== params.expectedActiveHeroId) {
    throw new GmCampaignError(
      "O herói ativo deste jogador foi alterado desde a prévia. Recarregue antes de confirmar.",
      409,
      activeHero?.revision,
      "STALE_ACTIVE_HERO",
    );
  }
  if (
    activeHero &&
    params.expectedActiveHeroRevision !== undefined &&
    params.expectedActiveHeroRevision !== null &&
    activeHero.revision !== params.expectedActiveHeroRevision
  ) {
    throw new GmCampaignError(
      "A ficha ativa do jogador foi modificada recentemente. Recarregue antes de confirmar.",
      409,
      activeHero.revision,
      "STALE_ACTIVE_HERO_REVISION",
    );
  }

  // 5. Lock ficha pré-cadastrada alvo (mesma campanha, não arquivada, não assumida)
  const [targetRoster] = await tx
    .select()
    .from(gmCampaignRoster)
    .where(
      and(
        eq(gmCampaignRoster.id, params.rosterId),
        eq(gmCampaignRoster.campaignId, params.campaignId),
      ),
    )
    .for("update");
  if (!targetRoster) {
    throw new GmCampaignError("Ficha pré-cadastrada não encontrada nesta campanha.", 404);
  }
  if (targetRoster.archivedAt !== null) {
    throw new GmCampaignError(
      "Esta ficha pré-cadastrada está arquivada e não pode ser vinculada.",
      409,
      targetRoster.revision,
      "ROSTER_ARCHIVED",
    );
  }
  if (targetRoster.linkedHeroId !== null || targetRoster.claimedByUserId !== null) {
    throw new GmCampaignError(
      "Esta ficha pré-cadastrada já foi vinculada a outro jogador.",
      409,
      targetRoster.revision,
      "ROSTER_ALREADY_CLAIMED",
    );
  }
  if (targetRoster.revision !== params.expectedRosterRevision) {
    throw new GmCampaignError(
      "Esta ficha pré-cadastrada foi editada desde a prévia. Recarregue antes de confirmar.",
      409,
      targetRoster.revision,
      "STALE_ROSTER_REVISION",
    );
  }

  // 6. Valida contrato da ficha alvo (verificando exceção individual do Mestre no nível do requisito)
  const verifiedExceptions = resolveVerifiedExceptionsForRosterBinding({
    settings: camp.settings,
    campaignId: params.campaignId,
    targetUserId: params.targetUserId,
    rosterId: targetRoster.id,
    rosterRevision: targetRoster.revision,
    build: targetRoster.build,
  });
  const buildCheck = validateRosterBuildForBinding(targetRoster.build, params.campaignId, {
    approvedPrestigeAlignmentExceptions: verifiedExceptions.verified,
    appliedAlignmentExceptions: verifiedExceptions.summaries,
  });
  if (!buildCheck.valid) {
    throw new GmCampaignError(
      buildCheck.errors[0] ?? "A ficha pré-cadastrada não atende às regras da campanha.",
      422,
      targetRoster.revision,
      buildCheck.code ?? "BUILD_VALIDATION_FAILED",
      {
        validationErrors: buildCheck.errors,
        prestigeAlignmentConflicts: buildCheck.prestigeAlignmentConflicts,
        nonAlignmentErrors: buildCheck.nonAlignmentErrors,
      },
    );
  }

  // 7. Verifica bloqueios de runtime (sessão ativa, combate, lease, propostas, Arena Sandbox)
  const blockers = await collectRuntimeBlockersTx(tx, {
    campaignId: params.campaignId,
    activeHeroId: activeHero?.id ?? null,
    now: params.now,
    lockSessions: true,
  });
  if (blockers.length > 0) {
    const first = blockers[0]!;
    throw new GmCampaignError(first.message, 409, undefined, first.code, { blockers });
  }

  // 8. Artefatos do herói anterior — exige decisão explícita do GM; nunca duplica nem migra entre personagens
  let returnedArtifactInstanceIds: string[] = [];
  if (activeHero) {
    const heldArtifacts = await listHolderArtifactsInTx(
      tx,
      params.campaignId,
      "hero",
      activeHero.id,
      { forUpdate: true },
    );
    if (heldArtifacts.length > 0) {
      if (params.previousHeroArtifactsPolicy === "block") {
        const names = heldArtifacts.map((a) => a.name).join(", ");
        throw new GmCampaignError(
          `O herói atual (${activeHero.name}) porta artefato(s) de campanha (${names}). Escolha devolver ao Cofre, manter arquivado ou transfira antes de substituir.`,
          409,
          activeHero.revision,
          "HERO_ARTIFACTS_REQUIRE_DECISION",
          { heldArtifacts },
        );
      }
      if (params.previousHeroArtifactsPolicy === "return_to_vault") {
        returnedArtifactInstanceIds = await returnHeroArtifactsToVaultInTx(tx, {
          campaignId: params.campaignId,
          heroId: activeHero.id,
          actorUserId: params.actorUserId,
          reason: `substituição por ${targetRoster.name}`,
          now: params.now,
        });
      }
    }
  }

  // 9. Preserva histórico do herói anterior (nunca sobrescreve ID histórico nem altera `character` global)
  const newHeroId = randomUUID();
  let preservedRosterId: string | null = null;
  if (activeHero) {
    preservedRosterId = await preserveOrDetachPreviousHeroRosterTx(tx, {
      campaignId: params.campaignId,
      previousHero: activeHero,
      memberAlias: targetMember.alias,
      preserveAsRoster: params.preservePreviousHeroAsRoster,
      reasonSummary: `Ficha preservada ao vincular ${targetRoster.name} para ${targetMember.alias}.`,
      now: params.now,
    });

    await tx
      .update(gmHero)
      .set({
        status: "archived",
        archivedAt: params.now,
        archivedReason:
          params.reason?.trim() ||
          (params.auditAction === "invite_accept_bind"
            ? "replaced_by_binding_invite"
            : "replaced_by_gm_binding"),
        archivedByUserId: params.actorUserId,
        supersededByHeroId: newHeroId,
        preservedRosterId,
        revision: activeHero.revision + 1,
        updatedAt: params.now,
      })
      .where(eq(gmHero.id, activeHero.id));
  }

  // 10. Insere novo `gm_hero` ativo exclusivamente com os recursos/vitals do roster alvo
  const newBuild: CharacterBuild = {
    ...structuredClone(targetRoster.build),
    id: newHeroId,
    name: targetRoster.name,
    ownerId: params.targetUserId,
  };
  const newVitals: HeroVitals = structuredClone(targetRoster.vitals);
  const newLevel = totalCharacterLevel(newBuild);

  await tx.insert(gmHero).values({
    id: newHeroId,
    campaignId: params.campaignId,
    ownerId: params.targetUserId,
    sourceCharacterId: null,
    sourceRosterId: targetRoster.id,
    status: "active",
    revision: 1,
    name: targetRoster.name,
    classId: newBuild.classId,
    level: newLevel,
    build: newBuild,
    vitals: newVitals,
    archivedAt: null,
    archivedReason: null,
    archivedByUserId: null,
    supersededByHeroId: null,
    preservedRosterId: null,
    createdAt: params.now,
    updatedAt: params.now,
  });

  // 11. Vincula roster alvo ao novo herói e migra SOMENTE artefatos do roster alvo
  await tx
    .update(gmCampaignRoster)
    .set({
      linkedHeroId: newHeroId,
      claimedByUserId: params.targetUserId,
      revision: targetRoster.revision + 1,
      updatedAt: params.now,
    })
    .where(eq(gmCampaignRoster.id, targetRoster.id));

  const migratedArtifactInstanceIds = await migrateRosterArtifactsToHeroInTx(tx, {
    campaignId: params.campaignId,
    rosterId: targetRoster.id,
    heroId: newHeroId,
    claimingUserId: params.actorUserId,
    now: params.now,
  });

  // 12. Revoga outros convites de vinculação pendentes que ficaram obsoletos
  await revokeConflictingBindingInvitesTx(tx, {
    campaignId: params.campaignId,
    targetUserId: params.targetUserId,
    rosterId: targetRoster.id,
    excludeInviteId: params.inviteId,
    revokedByUserId: params.actorUserId,
    now: params.now,
  });

  // 13. Incrementa revisão da campanha e vincula exceções de tendência aplicadas ao novo herói
  const auditId = randomUUID();
  const updatedExceptions = applyAlignmentExceptionsOnHeroBind({
    settings: camp.settings,
    appliedExceptionIds: verifiedExceptions.records.map((r) => r.id),
    newHeroId,
    newHeroRevision: 1,
    previousHeroId: activeHero?.id ?? null,
    actorUserId: params.actorUserId,
    auditId,
    nowIso: params.now.toISOString(),
  });
  await tx
    .update(gmCampaign)
    .set({
      ...(updatedExceptions.changed ? { settings: updatedExceptions.settings } : {}),
      revision: camp.revision + 1,
      updatedAt: params.now,
    })
    .where(eq(gmCampaign.id, params.campaignId));

  // 14. Registra auditoria imutável + recibo de idempotência
  const receipt: HeroBindingMutationReceipt = {
    ok: true,
    idempotentReplay: false,
    auditId,
    campaignId: params.campaignId,
    targetUserId: params.targetUserId,
    newHeroId,
    newHeroName: targetRoster.name,
    sourceRosterId: targetRoster.id,
    previousHeroId: activeHero?.id ?? null,
    previousHeroName: activeHero?.name ?? null,
    preservedRosterId,
    migratedArtifactInstanceIds,
    returnedArtifactInstanceIds,
    previousHeroArtifactsPolicy: params.previousHeroArtifactsPolicy,
  };

  await tx.insert(gmHeroBindingAudit).values({
    id: auditId,
    campaignId: params.campaignId,
    action: params.auditAction,
    actorUserId: params.actorUserId,
    issuedByGmUserId: params.issuedByGmUserId,
    targetUserId: params.targetUserId,
    sourceRosterId: targetRoster.id,
    sourceRosterRevision: targetRoster.revision,
    previousHeroId: activeHero?.id ?? null,
    previousHeroRevision: activeHero?.revision ?? null,
    previousHeroName: activeHero?.name ?? null,
    newHeroId,
    newHeroName: targetRoster.name,
    preservedRosterId,
    inviteId: params.inviteId ?? null,
    idempotencyKey: params.idempotencyKey,
    payloadHash,
    receipt: receipt as unknown as Record<string, unknown>,
    metadata: {
      reason: params.reason ?? null,
      preservePreviousHeroAsRoster: params.preservePreviousHeroAsRoster,
      previousHeroArtifactsPolicy: params.previousHeroArtifactsPolicy,
      migratedArtifactInstanceIds,
      returnedArtifactInstanceIds,
      campaignRevisionAfter: camp.revision + 1,
      appliedAlignmentExceptions: verifiedExceptions.summaries.map((s) => ({
        id: s.id,
        prestigeClassId: s.prestigeClassId,
        allowedAlignment: s.allowedAlignment,
        grantedByUserId: s.grantedByUserId,
        grantedAt: s.grantedAt,
        reason: s.reason,
      })),
    },
    createdAt: params.now,
  });

  return receipt;
}

// =========================================================================
// Fatia A — Preview, Vinculação GM direta e Desvinculação do Elenco Ativo
// =========================================================================

export async function previewHeroRosterBinding(
  gmUserId: string,
  campaignId: string,
  input: { targetUserId: string; rosterId: string },
): Promise<HeroBindingPreviewResult> {
  requireHeroBindingEnabled(campaignId);
  return withHeroBindingTx(
    async (tx) => {
      await requireGm(tx, campaignId, gmUserId);
      const [camp] = await tx
        .select({
          id: gmCampaign.id,
          status: gmCampaign.status,
          settings: gmCampaign.settings,
        })
        .from(gmCampaign)
        .where(eq(gmCampaign.id, campaignId));
      if (!camp || camp.status === "archived") {
        throw new GmCampaignError("Campanha arquivada ou indisponível.", 404);
      }

      const [targetMember] = await tx
        .select()
        .from(gmMember)
        .where(
          and(
            eq(gmMember.campaignId, campaignId),
            eq(gmMember.userId, input.targetUserId),
          ),
        );
      if (!targetMember) {
        throw new GmCampaignError("Membro não encontrado nesta campanha.", 404);
      }
      if (targetMember.status !== "active") {
        throw new GmCampaignError("Este membro não está ativo nesta campanha.", 409);
      }
      if (targetMember.role !== "player") {
        throw new GmCampaignError(
          "Apenas membros ativos com papel de jogador podem receber vinculação de ficha.",
          400,
        );
      }

      const [targetRoster] = await tx
        .select()
        .from(gmCampaignRoster)
        .where(
          and(
            eq(gmCampaignRoster.id, input.rosterId),
            eq(gmCampaignRoster.campaignId, campaignId),
          ),
        );
      if (!targetRoster) {
        throw new GmCampaignError("Ficha pré-cadastrada não encontrada nesta campanha.", 404);
      }

      const [activeHero] = await tx
        .select()
        .from(gmHero)
        .where(
          and(
            eq(gmHero.campaignId, campaignId),
            eq(gmHero.ownerId, input.targetUserId),
            eq(gmHero.status, "active"),
            isNull(gmHero.archivedAt),
          ),
        );

      const now = new Date();
      const blockers: Array<{ code: string; message: string }> = [];

      if (targetRoster.archivedAt !== null) {
        blockers.push({
          code: "ROSTER_ARCHIVED",
          message: "Esta ficha pré-cadastrada está arquivada. Restaure-a antes de vincular.",
        });
      }
      if (targetRoster.linkedHeroId !== null || targetRoster.claimedByUserId !== null) {
        blockers.push({
          code: "ROSTER_ALREADY_CLAIMED",
          message: "Esta ficha pré-cadastrada já está vinculada a outro jogador.",
        });
      }

      const verifiedExceptions = resolveVerifiedExceptionsForRosterBinding({
        settings: camp.settings,
        campaignId,
        targetUserId: input.targetUserId,
        rosterId: targetRoster.id,
        rosterRevision: targetRoster.revision,
        build: targetRoster.build,
      });
      const buildCheck = validateRosterBuildForBinding(targetRoster.build, campaignId, {
        approvedPrestigeAlignmentExceptions: verifiedExceptions.verified,
        appliedAlignmentExceptions: verifiedExceptions.summaries,
      });
      if (!buildCheck.valid) {
        if (buildCheck.nonAlignmentErrors.length > 0) {
          blockers.push({
            code: buildCheck.code ?? "BUILD_VALIDATION_FAILED",
            message: buildCheck.nonAlignmentErrors[0] ?? "Ficha pré-cadastrada inválida.",
          });
        }
        for (const conflict of buildCheck.prestigeAlignmentConflicts) {
          blockers.push({
            code: `PRESTIGE_ALIGNMENT_CONFLICT:${conflict.prestigeClassId}`,
            message: conflict.message,
          });
        }
        if (
          buildCheck.nonAlignmentErrors.length === 0 &&
          buildCheck.prestigeAlignmentConflicts.length === 0
        ) {
          blockers.push({
            code: buildCheck.code ?? "BUILD_VALIDATION_FAILED",
            message: buildCheck.errors[0] ?? "Ficha pré-cadastrada inválida.",
          });
        }
      }

      const runtimeBlockers = await collectRuntimeBlockersTx(tx, {
        campaignId,
        activeHeroId: activeHero?.id ?? null,
        now,
      });
      blockers.push(...runtimeBlockers);
      const hasOpenSessionBlocker = runtimeBlockers.some(
        (b) => b.code === "ACTIVE_COMBAT" || b.code === "ACTIVE_SESSION",
      );
      const hasActiveRunBlocker = runtimeBlockers.some((b) => b.code === "ACTIVE_ENCOUNTER_RUN");
      const orphanedClosedSessionRunsCount =
        !hasOpenSessionBlocker && hasActiveRunBlocker
          ? await countOrphanedClosedSessionRunsTx(tx, campaignId)
          : 0;

      const heldArtifacts = activeHero
        ? await listHolderArtifactsInTx(tx, campaignId, "hero", activeHero.id)
        : [];
      const rosterArtifacts = await listHolderArtifactsInTx(
        tx,
        campaignId,
        "roster",
        targetRoster.id,
      );

      return {
        canProceed: blockers.length === 0,
        requiresArtifactDecision: heldArtifacts.length > 0,
        blockers,
        ...(orphanedClosedSessionRunsCount > 0 ? { orphanedClosedSessionRunsCount } : {}),
        member: {
          userId: targetMember.userId,
          alias: targetMember.alias,
          role: "player",
          joinedAt: targetMember.joinedAt.toISOString(),
        },
        currentHero: activeHero ? summarizeActiveHero(activeHero, heldArtifacts) : null,
        targetRoster: summarizeTargetRoster(targetRoster, rosterArtifacts, buildCheck),
        guarantees: BINDING_GUARANTEES,
      };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}

export async function bindRosterHeroToMemberAsGm(
  gmUserId: string,
  campaignId: string,
  input: {
    targetUserId: string;
    rosterId: string;
    expectedRosterRevision: number;
    expectedActiveHeroId: string | null;
    expectedActiveHeroRevision?: number | null;
    preservePreviousHeroAsRoster: boolean;
    previousHeroArtifactsPolicy: GmHeroBindingArtifactsPolicy;
    reason?: string;
    idempotencyKey: string;
  },
): Promise<HeroBindingMutationReceipt> {
  requireHeroBindingEnabled(campaignId);
  return withHeroBindingTx(async (tx) => {
    await requireGm(tx, campaignId, gmUserId);
    return executeHeroRosterBindingTx(tx, {
      campaignId,
      actorUserId: gmUserId,
      issuedByGmUserId: gmUserId,
      auditAction: "gm_bind_roster",
      targetUserId: input.targetUserId,
      rosterId: input.rosterId,
      expectedRosterRevision: input.expectedRosterRevision,
      expectedActiveHeroId: input.expectedActiveHeroId,
      expectedActiveHeroRevision: input.expectedActiveHeroRevision,
      preservePreviousHeroAsRoster: input.preservePreviousHeroAsRoster,
      previousHeroArtifactsPolicy: input.previousHeroArtifactsPolicy,
      idempotencyKey: input.idempotencyKey,
      reason: input.reason,
      now: new Date(),
    });
  });
}

export async function unlinkCampaignHeroFromMember(
  gmUserId: string,
  campaignId: string,
  input: {
    targetUserId: string;
    expectedActiveHeroId: string;
    expectedActiveHeroRevision: number;
    preserveAsRoster: boolean;
    previousHeroArtifactsPolicy: GmHeroBindingArtifactsPolicy;
    reason?: string;
    idempotencyKey: string;
  },
): Promise<HeroUnlinkReceipt> {
  requireHeroBindingEnabled(campaignId);
  return withHeroBindingTx(async (tx) => {
    await requireGm(tx, campaignId, gmUserId);
    const now = new Date();

    const payloadHash = stableHash({
      campaignId,
      targetUserId: input.targetUserId,
      expectedActiveHeroId: input.expectedActiveHeroId,
      expectedActiveHeroRevision: input.expectedActiveHeroRevision,
      preserveAsRoster: input.preserveAsRoster,
      previousHeroArtifactsPolicy: input.previousHeroArtifactsPolicy,
    });

    const [priorAudit] = await tx
      .select()
      .from(gmHeroBindingAudit)
      .where(
        and(
          eq(gmHeroBindingAudit.campaignId, campaignId),
          eq(gmHeroBindingAudit.actorUserId, gmUserId),
          eq(gmHeroBindingAudit.action, "gm_unlink_hero"),
          eq(gmHeroBindingAudit.idempotencyKey, input.idempotencyKey),
        ),
      );
    if (priorAudit) {
      if (priorAudit.payloadHash !== payloadHash) {
        throw new GmCampaignError(
          "Chave de idempotência reutilizada com parâmetros diferentes.",
          409,
          undefined,
          "IDEMPOTENCY_CONFLICT",
        );
      }
      return {
        ...(priorAudit.receipt as unknown as HeroUnlinkReceipt),
        idempotentReplay: true,
      };
    }

    const [camp] = await tx
      .select()
      .from(gmCampaign)
      .where(eq(gmCampaign.id, campaignId))
      .for("update");
    if (!camp || camp.status === "archived") {
      throw new GmCampaignError("Campanha arquivada ou indisponível.", 404);
    }

    const [targetMember] = await tx
      .select()
      .from(gmMember)
      .where(
        and(
          eq(gmMember.campaignId, campaignId),
          eq(gmMember.userId, input.targetUserId),
        ),
      )
      .for("update");
    if (!targetMember) {
      throw new GmCampaignError("Membro não encontrado nesta campanha.", 404);
    }
    if (targetMember.status !== "active") {
      throw new GmCampaignError("Este membro não está ativo nesta campanha.", 409);
    }
    if (targetMember.role !== "player") {
      throw new GmCampaignError(
        "Apenas fichas vinculadas a jogadores podem ser desvinculadas do elenco.",
        400,
      );
    }

    const [activeHero] = await tx
      .select()
      .from(gmHero)
      .where(
        and(
          eq(gmHero.campaignId, campaignId),
          eq(gmHero.ownerId, input.targetUserId),
          eq(gmHero.status, "active"),
          isNull(gmHero.archivedAt),
        ),
      )
      .for("update");
    if (!activeHero) {
      throw new GmCampaignError(
        "Este jogador já não possui ficha ativa vinculada nesta campanha.",
        409,
        undefined,
        "NO_ACTIVE_HERO",
      );
    }
    if (activeHero.id !== input.expectedActiveHeroId) {
      throw new GmCampaignError(
        "O herói ativo deste jogador foi alterado desde a prévia. Recarregue antes de desvincular.",
        409,
        activeHero.revision,
        "STALE_ACTIVE_HERO",
      );
    }
    if (activeHero.revision !== input.expectedActiveHeroRevision) {
      throw new GmCampaignError(
        "A ficha do jogador foi alterada recentemente. Recarregue antes de desvincular.",
        409,
        activeHero.revision,
        "STALE_ACTIVE_HERO_REVISION",
      );
    }

    const blockers = await collectRuntimeBlockersTx(tx, {
      campaignId,
      activeHeroId: activeHero.id,
      now,
      lockSessions: true,
    });
    if (blockers.length > 0) {
      const first = blockers[0]!;
      const hasOpenSessionBlocker = blockers.some(
        (b) => b.code === "ACTIVE_COMBAT" || b.code === "ACTIVE_SESSION",
      );
      const orphanedClosedSessionRunsCount =
        !hasOpenSessionBlocker && blockers.some((b) => b.code === "ACTIVE_ENCOUNTER_RUN")
          ? await countOrphanedClosedSessionRunsTx(tx, campaignId)
          : 0;
      throw new GmCampaignError(first.message, 409, undefined, first.code, {
        blockers,
        ...(orphanedClosedSessionRunsCount > 0 ? { orphanedClosedSessionRunsCount } : {}),
      });
    }

    let returnedArtifactInstanceIds: string[] = [];
    const heldArtifacts = await listHolderArtifactsInTx(
      tx,
      campaignId,
      "hero",
      activeHero.id,
      { forUpdate: true },
    );
    if (heldArtifacts.length > 0) {
      if (input.previousHeroArtifactsPolicy === "block") {
        const names = heldArtifacts.map((a) => a.name).join(", ");
        throw new GmCampaignError(
          `Este herói (${activeHero.name}) porta artefato(s) de campanha (${names}). Escolha devolver ao Cofre ou manter arquivado antes de desvincular.`,
          409,
          activeHero.revision,
          "HERO_ARTIFACTS_REQUIRE_DECISION",
          { heldArtifacts },
        );
      }
      if (input.previousHeroArtifactsPolicy === "return_to_vault") {
        returnedArtifactInstanceIds = await returnHeroArtifactsToVaultInTx(tx, {
          campaignId,
          heroId: activeHero.id,
          actorUserId: gmUserId,
          reason: `desvinculação de ${activeHero.name} do elenco ativo`,
          now,
        });
      }
    }

    const preservedRosterId = await preserveOrDetachPreviousHeroRosterTx(tx, {
      campaignId,
      previousHero: activeHero,
      memberAlias: targetMember.alias,
      preserveAsRoster: input.preserveAsRoster,
      reasonSummary: `Ficha desvinculada do elenco ativo de ${targetMember.alias} e preservada pelo Mestre.`,
      now,
    });

    await tx
      .update(gmHero)
      .set({
        status: "archived",
        archivedAt: now,
        archivedReason: input.reason?.trim() || "unlinked_by_gm",
        archivedByUserId: gmUserId,
        supersededByHeroId: null,
        preservedRosterId,
        revision: activeHero.revision + 1,
        updatedAt: now,
      })
      .where(eq(gmHero.id, activeHero.id));

    await revokeConflictingBindingInvitesTx(tx, {
      campaignId,
      targetUserId: input.targetUserId,
      revokedByUserId: gmUserId,
      now,
    });

    const revokedHeroExceptions = revokeHeroAlignmentExceptionsOnUnlink({
      settings: camp.settings,
      heroId: activeHero.id,
      actorUserId: gmUserId,
      nowIso: now.toISOString(),
    });
    await tx
      .update(gmCampaign)
      .set({
        ...(revokedHeroExceptions.changed ? { settings: revokedHeroExceptions.settings } : {}),
        revision: camp.revision + 1,
        updatedAt: now,
      })
      .where(eq(gmCampaign.id, campaignId));

    const auditId = randomUUID();
    const receipt: HeroUnlinkReceipt = {
      ok: true,
      idempotentReplay: false,
      auditId,
      campaignId,
      targetUserId: input.targetUserId,
      unlinkedHeroId: activeHero.id,
      unlinkedHeroName: activeHero.name,
      preservedRosterId,
      returnedArtifactInstanceIds,
      previousHeroArtifactsPolicy: input.previousHeroArtifactsPolicy,
    };

    await tx.insert(gmHeroBindingAudit).values({
      id: auditId,
      campaignId,
      action: "gm_unlink_hero",
      actorUserId: gmUserId,
      issuedByGmUserId: gmUserId,
      targetUserId: input.targetUserId,
      sourceRosterId: activeHero.sourceRosterId,
      sourceRosterRevision: null,
      previousHeroId: activeHero.id,
      previousHeroRevision: activeHero.revision,
      previousHeroName: activeHero.name,
      newHeroId: null,
      newHeroName: null,
      preservedRosterId,
      inviteId: null,
      idempotencyKey: input.idempotencyKey,
      payloadHash,
      receipt: receipt as unknown as Record<string, unknown>,
      metadata: {
        reason: input.reason ?? null,
        preserveAsRoster: input.preserveAsRoster,
        previousHeroArtifactsPolicy: input.previousHeroArtifactsPolicy,
        returnedArtifactInstanceIds,
      },
      createdAt: now,
    });

    return receipt;
  });
}

// =========================================================================
// Fatia B — Convite direcionado de vinculação (criação, revogação, preview, aceite)
// =========================================================================

export async function createHeroBindingInvite(
  gmUserId: string,
  campaignId: string,
  input: {
    targetUserId: string;
    rosterId: string;
    expectedRosterRevision: number;
    expectedActiveHeroId: string | null;
    expectedActiveHeroRevision?: number | null;
    preservePreviousHeroAsRoster: boolean;
    previousHeroArtifactsPolicy: GmHeroBindingArtifactsPolicy;
    expiresInHours: number;
    idempotencyKey?: string;
  },
): Promise<{
  inviteId: string;
  token: string;
  acceptPath: string;
  expiresAt: string;
  campaignId: string;
  intendedUserId: string;
  intendedAlias: string;
  rosterId: string;
  rosterName: string;
  expectedRosterRevision: number;
  expectedActiveHeroId: string | null;
  previousHeroName: string | null;
}> {
  requireHeroBindingEnabled(campaignId);
  return withHeroBindingTx(async (tx) => {
    await requireGm(tx, campaignId, gmUserId);
    const now = new Date();

    const [camp] = await tx
      .select()
      .from(gmCampaign)
      .where(eq(gmCampaign.id, campaignId))
      .for("update");
    if (!camp || camp.status === "archived") {
      throw new GmCampaignError("Campanha arquivada ou indisponível.", 404);
    }

    const [targetMember] = await tx
      .select()
      .from(gmMember)
      .where(
        and(
          eq(gmMember.campaignId, campaignId),
          eq(gmMember.userId, input.targetUserId),
        ),
      )
      .for("update");
    if (!targetMember) {
      throw new GmCampaignError("Membro não encontrado nesta campanha.", 404);
    }
    if (targetMember.status !== "active") {
      throw new GmCampaignError("Este membro não está ativo nesta campanha.", 409);
    }
    if (targetMember.role !== "player") {
      throw new GmCampaignError(
        "Convites de vinculação só podem ser gerados para membros ativos com papel de jogador.",
        400,
      );
    }

    const [activeHero] = await tx
      .select()
      .from(gmHero)
      .where(
        and(
          eq(gmHero.campaignId, campaignId),
          eq(gmHero.ownerId, input.targetUserId),
          eq(gmHero.status, "active"),
          isNull(gmHero.archivedAt),
        ),
      )
      .for("update");

    if ((activeHero?.id ?? null) !== input.expectedActiveHeroId) {
      throw new GmCampaignError(
        "O herói ativo deste jogador foi alterado. Recarregue antes de gerar o convite.",
        409,
        activeHero?.revision,
        "STALE_ACTIVE_HERO",
      );
    }
    if (
      activeHero &&
      input.expectedActiveHeroRevision !== undefined &&
      input.expectedActiveHeroRevision !== null &&
      activeHero.revision !== input.expectedActiveHeroRevision
    ) {
      throw new GmCampaignError(
        "A ficha ativa do jogador mudou. Recarregue antes de gerar o convite.",
        409,
        activeHero.revision,
        "STALE_ACTIVE_HERO_REVISION",
      );
    }

    const [targetRoster] = await tx
      .select()
      .from(gmCampaignRoster)
      .where(
        and(
          eq(gmCampaignRoster.id, input.rosterId),
          eq(gmCampaignRoster.campaignId, campaignId),
        ),
      )
      .for("update");
    if (!targetRoster) {
      throw new GmCampaignError("Ficha pré-cadastrada não encontrada nesta campanha.", 404);
    }
    if (targetRoster.archivedAt !== null) {
      throw new GmCampaignError("Esta ficha pré-cadastrada está arquivada.", 409);
    }
    if (targetRoster.linkedHeroId !== null || targetRoster.claimedByUserId !== null) {
      throw new GmCampaignError(
        "Esta ficha pré-cadastrada já está vinculada a um jogador.",
        409,
        targetRoster.revision,
        "ROSTER_ALREADY_CLAIMED",
      );
    }
    if (targetRoster.revision !== input.expectedRosterRevision) {
      throw new GmCampaignError(
        "Esta ficha pré-cadastrada foi modificada. Recarregue antes de gerar o convite.",
        409,
        targetRoster.revision,
        "STALE_ROSTER_REVISION",
      );
    }

    const verifiedExceptions = resolveVerifiedExceptionsForRosterBinding({
      settings: camp.settings,
      campaignId,
      targetUserId: input.targetUserId,
      rosterId: targetRoster.id,
      rosterRevision: targetRoster.revision,
      build: targetRoster.build,
    });
    const buildCheck = validateRosterBuildForBinding(targetRoster.build, campaignId, {
      approvedPrestigeAlignmentExceptions: verifiedExceptions.verified,
      appliedAlignmentExceptions: verifiedExceptions.summaries,
    });
    if (!buildCheck.valid) {
      throw new GmCampaignError(
        buildCheck.errors[0] ?? "Ficha pré-cadastrada inválida para vinculação.",
        422,
        targetRoster.revision,
        buildCheck.code ?? "BUILD_VALIDATION_FAILED",
        {
          validationErrors: buildCheck.errors,
          prestigeAlignmentConflicts: buildCheck.prestigeAlignmentConflicts,
          nonAlignmentErrors: buildCheck.nonAlignmentErrors,
        },
      );
    }

    if (activeHero && input.previousHeroArtifactsPolicy === "block") {
      const heldArtifacts = await listHolderArtifactsInTx(
        tx,
        campaignId,
        "hero",
        activeHero.id,
      );
      if (heldArtifacts.length > 0) {
        const names = heldArtifacts.map((a) => a.name).join(", ");
        throw new GmCampaignError(
          `O herói atual (${activeHero.name}) porta artefato(s) (${names}). Defina a política de artefatos (Cofre ou manter arquivado) antes de gerar o convite.`,
          409,
          activeHero.revision,
          "HERO_ARTIFACTS_REQUIRE_DECISION",
          { heldArtifacts },
        );
      }
    }

    // Token opaco de alta entropia (256 bits) — nunca salvo em claro no banco
    const rawToken = randomBytes(32).toString("base64url");
    const tokenDigest = sha256(rawToken);
    const inviteId = randomUUID();
    const expiresAt = new Date(now.getTime() + input.expiresInHours * 3600 * 1000);

    await tx.insert(gmHeroBindingInvite).values({
      id: inviteId,
      campaignId,
      tokenDigest,
      intendedUserId: input.targetUserId,
      rosterId: targetRoster.id,
      expectedRosterRevision: targetRoster.revision,
      expectedActiveHeroId: activeHero?.id ?? null,
      expectedActiveHeroRevision: activeHero?.revision ?? null,
      preservePreviousHeroAsRoster: input.preservePreviousHeroAsRoster,
      previousHeroArtifactsPolicy: input.previousHeroArtifactsPolicy,
      createdByGmUserId: gmUserId,
      status: "pending",
      expiresAt,
      revokedAt: null,
      revokedByUserId: null,
      acceptedAt: null,
      acceptedByUserId: null,
      resultingHeroId: null,
      auditId: null,
      idempotencyKey: input.idempotencyKey ?? null,
      createdAt: now,
      updatedAt: now,
    });

    await tx.insert(gmHeroBindingAudit).values({
      id: randomUUID(),
      campaignId,
      action: "invite_created",
      actorUserId: gmUserId,
      issuedByGmUserId: gmUserId,
      targetUserId: input.targetUserId,
      sourceRosterId: targetRoster.id,
      sourceRosterRevision: targetRoster.revision,
      previousHeroId: activeHero?.id ?? null,
      previousHeroRevision: activeHero?.revision ?? null,
      previousHeroName: activeHero?.name ?? null,
      newHeroId: null,
      newHeroName: targetRoster.name,
      preservedRosterId: null,
      inviteId,
      idempotencyKey: null,
      payloadHash: null,
      receipt: {
        ok: true,
        inviteId,
        expiresAt: expiresAt.toISOString(),
        rosterId: targetRoster.id,
        intendedUserId: input.targetUserId,
      },
      metadata: {
        preservePreviousHeroAsRoster: input.preservePreviousHeroAsRoster,
        previousHeroArtifactsPolicy: input.previousHeroArtifactsPolicy,
        expiresInHours: input.expiresInHours,
      },
      createdAt: now,
    });

    return {
      inviteId,
      token: rawToken,
      acceptPath: `/mesa/vincular/${rawToken}`,
      expiresAt: expiresAt.toISOString(),
      campaignId,
      intendedUserId: targetMember.userId,
      intendedAlias: targetMember.alias,
      rosterId: targetRoster.id,
      rosterName: targetRoster.name,
      expectedRosterRevision: targetRoster.revision,
      expectedActiveHeroId: activeHero?.id ?? null,
      previousHeroName: activeHero?.name ?? null,
    };
  });
}

export async function revokeHeroBindingInvite(
  gmUserId: string,
  campaignId: string,
  inviteId: string,
): Promise<{ ok: true; inviteId: string }> {
  requireHeroBindingEnabled(campaignId);
  return withHeroBindingTx(async (tx) => {
    await requireGm(tx, campaignId, gmUserId);
    const [existing] = await tx
      .select()
      .from(gmHeroBindingInvite)
      .where(
        and(
          eq(gmHeroBindingInvite.id, inviteId),
          eq(gmHeroBindingInvite.campaignId, campaignId),
        ),
      )
      .for("update");
    if (!existing) {
      throw new GmCampaignError("Convite de vinculação não encontrado.", 404);
    }
    if (existing.status === "accepted") {
      throw new GmCampaignError(
        "Este convite já foi aceito e não pode mais ser revogado.",
        409,
      );
    }
    if (existing.status === "revoked") {
      return { ok: true, inviteId: existing.id };
    }

    const now = new Date();
    await tx
      .update(gmHeroBindingInvite)
      .set({
        status: "revoked",
        revokedAt: now,
        revokedByUserId: gmUserId,
        updatedAt: now,
      })
      .where(eq(gmHeroBindingInvite.id, existing.id));

    await tx.insert(gmHeroBindingAudit).values({
      id: randomUUID(),
      campaignId,
      action: "invite_revoked",
      actorUserId: gmUserId,
      issuedByGmUserId: existing.createdByGmUserId,
      targetUserId: existing.intendedUserId,
      sourceRosterId: existing.rosterId,
      sourceRosterRevision: existing.expectedRosterRevision,
      previousHeroId: existing.expectedActiveHeroId,
      previousHeroRevision: existing.expectedActiveHeroRevision,
      previousHeroName: null,
      newHeroId: null,
      newHeroName: null,
      preservedRosterId: null,
      inviteId: existing.id,
      idempotencyKey: null,
      payloadHash: null,
      receipt: { ok: true, inviteId: existing.id, revokedAt: now.toISOString() },
      metadata: {},
      createdAt: now,
    });

    return { ok: true, inviteId: existing.id };
  });
}

/**
 * Preview autenticado do convite de vinculação (Fatia B).
 * Fail-closed estrito: conta diferente ou token inexistente recebe resposta genérica
 * sem vazar título da campanha, nome de personagem, apelido ou dados privados.
 */
export async function previewHeroBindingInvite(
  userId: string,
  rawToken: string,
): Promise<TargetedBindingInvitePreviewResponse> {
  if (!isGmHeroBindingEnabled()) {
    return {
      valid: false,
      reason: "unavailable",
      message: "Convite de vinculação indisponível no momento.",
    };
  }
  const tokenDigest = sha256(rawToken);
  return withHeroBindingTx(
    async (tx) => {
      const [invite] = await tx
        .select()
        .from(gmHeroBindingInvite)
        .where(eq(gmHeroBindingInvite.tokenDigest, tokenDigest));

      // Anti-vazamento: conta diferente, token desconhecido ou campanha fora da allowlist retornam exatamente a mesma resposta genérica
      if (!invite || invite.intendedUserId !== userId || !isGmHeroBindingEnabledForCampaign(invite.campaignId)) {
        return {
          valid: false as const,
          reason: "unavailable" as const,
          message:
            "Este link de vinculação é inválido, não pertence à sua conta autenticada ou não está mais disponível.",
        };
      }

      const [camp] = await tx
        .select({
          id: gmCampaign.id,
          title: gmCampaign.title,
          status: gmCampaign.status,
          settings: gmCampaign.settings,
        })
        .from(gmCampaign)
        .where(eq(gmCampaign.id, invite.campaignId));
      const [member] = await tx
        .select()
        .from(gmMember)
        .where(
          and(
            eq(gmMember.campaignId, invite.campaignId),
            eq(gmMember.userId, userId),
          ),
        );

      if (!camp || camp.status === "archived" || !member || member.status !== "active" || member.role !== "player") {
        return {
          valid: false as const,
          reason: "unavailable" as const,
          message:
            "Sua participação nesta campanha não está ativa ou a campanha não está mais disponível.",
        };
      }

      if (invite.status === "accepted" && invite.acceptedByUserId === userId) {
        const [resulting] = invite.resultingHeroId
          ? await tx
              .select({ id: gmHero.id, name: gmHero.name })
              .from(gmHero)
              .where(eq(gmHero.id, invite.resultingHeroId))
          : [];
        return {
          valid: true as const,
          alreadyAccepted: true as const,
          campaignId: camp.id,
          campaignTitle: camp.title,
          heroId: resulting?.id ?? invite.resultingHeroId ?? null,
          heroName: resulting?.name ?? null,
        };
      }

      const now = new Date();
      if (invite.status === "revoked" || invite.revokedAt !== null) {
        return {
          valid: false as const,
          reason: "revoked" as const,
          message: "Este convite de vinculação foi revogado pelo mestre.",
        };
      }
      if (invite.status === "expired" || invite.expiresAt.getTime() <= now.getTime()) {
        return {
          valid: false as const,
          reason: "expired" as const,
          message: "Este convite de vinculação expirou. Peça um novo link ao mestre.",
        };
      }

      const [targetRoster] = await tx
        .select()
        .from(gmCampaignRoster)
        .where(
          and(
            eq(gmCampaignRoster.id, invite.rosterId),
            eq(gmCampaignRoster.campaignId, camp.id),
          ),
        );
      if (
        !targetRoster ||
        targetRoster.archivedAt !== null ||
        targetRoster.linkedHeroId !== null ||
        targetRoster.claimedByUserId !== null ||
        targetRoster.revision !== invite.expectedRosterRevision
      ) {
        return {
          valid: false as const,
          reason: "stale" as const,
          message:
            "A ficha pré-cadastrada foi alterada, arquivada ou já vinculada após a emissão deste link. Peça um novo convite ao mestre.",
        };
      }

      const verifiedExceptions = resolveVerifiedExceptionsForRosterBinding({
        settings: camp.settings,
        campaignId: camp.id,
        targetUserId: invite.intendedUserId,
        rosterId: targetRoster.id,
        rosterRevision: targetRoster.revision,
        build: targetRoster.build,
      });
      const buildCheck = validateRosterBuildForBinding(targetRoster.build, camp.id, {
        approvedPrestigeAlignmentExceptions: verifiedExceptions.verified,
        appliedAlignmentExceptions: verifiedExceptions.summaries,
      });
      if (!buildCheck.valid) {
        return {
          valid: false as const,
          reason: "stale" as const,
          message:
            buildCheck.errors[0] ??
            "Esta ficha pré-cadastrada não está liberada para vinculação.",
        };
      }

      const [activeHero] = await tx
        .select()
        .from(gmHero)
        .where(
          and(
            eq(gmHero.campaignId, camp.id),
            eq(gmHero.ownerId, userId),
            eq(gmHero.status, "active"),
            isNull(gmHero.archivedAt),
          ),
        );
      if (
        (activeHero?.id ?? null) !== invite.expectedActiveHeroId ||
        (activeHero &&
          invite.expectedActiveHeroRevision !== null &&
          activeHero.revision !== invite.expectedActiveHeroRevision)
      ) {
        return {
          valid: false as const,
          reason: "stale" as const,
          message:
            "Sua ficha ativa nesta campanha mudou desde a emissão deste convite. Peça ao mestre um novo link atualizado.",
        };
      }

      const blockers = await collectRuntimeBlockersTx(tx, {
        campaignId: camp.id,
        activeHeroId: activeHero?.id ?? null,
        now,
      });

      const heldArtifacts = activeHero
        ? await listHolderArtifactsInTx(tx, camp.id, "hero", activeHero.id)
        : [];
      if (heldArtifacts.length > 0 && invite.previousHeroArtifactsPolicy === "block") {
        blockers.push({
          code: "HERO_ARTIFACTS_REQUIRE_DECISION",
          message:
            "Seu herói atual porta artefato(s) de campanha que exigem decisão prévia do mestre antes da troca.",
        });
      }

      const rosterArtifacts = await listHolderArtifactsInTx(
        tx,
        camp.id,
        "roster",
        targetRoster.id,
      );

      return {
        valid: true as const,
        alreadyAccepted: false as const,
        inviteId: invite.id,
        campaignId: camp.id,
        campaignTitle: camp.title,
        memberAlias: member.alias,
        expiresAt: invite.expiresAt.toISOString(),
        preservePreviousHeroAsRoster: invite.preservePreviousHeroAsRoster,
        previousHeroArtifactsPolicy: invite.previousHeroArtifactsPolicy,
        expectedRosterRevision: invite.expectedRosterRevision,
        expectedActiveHeroId: invite.expectedActiveHeroId,
        canAccept: blockers.length === 0,
        blockers,
        targetRoster: {
          id: targetRoster.id,
          name: targetRoster.name,
          raceId: targetRoster.raceId,
          classId: targetRoster.classId,
          classSummary: formatClassSummaryPt(targetRoster.build),
          level: totalCharacterLevel(targetRoster.build),
          currentHp: targetRoster.vitals.currentHp,
          maxHp: safeMaxHp(targetRoster.build, targetRoster.vitals),
          xp: targetRoster.build.xp ?? 0,
          goldCp: targetRoster.build.goldCp ?? 0,
          publicSummary: targetRoster.publicSummary,
          originLabel: describeBuildOrigin(targetRoster.build),
          artifacts: rosterArtifacts
            .filter((a) => a.identified)
            .map((a) => ({ name: a.name })),
        },
        currentHero: activeHero
          ? {
              id: activeHero.id,
              name: activeHero.name,
              classSummary: formatClassSummaryPt(activeHero.build),
              level: totalCharacterLevel(activeHero.build),
              currentHp: activeHero.vitals.currentHp,
              maxHp: safeMaxHp(activeHero.build, activeHero.vitals),
              xp: activeHero.build.xp ?? 0,
              goldCp: activeHero.build.goldCp ?? 0,
              heldArtifactsCount: heldArtifacts.length,
            }
          : null,
        guarantees: BINDING_GUARANTEES,
      };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}

/**
 * Aceite autenticado do convite direcionado de vinculação (Fatia B).
 * Executa a MESMA operação transacional da Fatia A (`executeHeroRosterBindingTx`).
 */
export async function acceptHeroBindingInvite(
  userId: string,
  rawToken: string,
  input: {
    expectedRosterRevision: number;
    expectedActiveHeroId: string | null;
    idempotencyKey: string;
  },
): Promise<HeroBindingMutationReceipt> {
  const tokenDigest = sha256(rawToken);
  return withHeroBindingTx(async (tx) => {
    const now = new Date();
    const [invite] = await tx
      .select()
      .from(gmHeroBindingInvite)
      .where(eq(gmHeroBindingInvite.tokenDigest, tokenDigest))
      .for("update");

    // Fail-closed sem vazar detalhes para outra conta, token inválido ou campanha fora da allowlist
    if (!invite || invite.intendedUserId !== userId || !isGmHeroBindingEnabledForCampaign(invite.campaignId)) {
      throw new GmCampaignError(
        "Convite de vinculação inválido, expirado ou não destinado à sua conta.",
        404,
        undefined,
        "INVITE_UNAVAILABLE",
      );
    }

    if (invite.status === "accepted") {
      // Verifica replay idempotente pelo mesmo destinatário com mesma chave
      const [priorAudit] = await tx
        .select()
        .from(gmHeroBindingAudit)
        .where(
          and(
            eq(gmHeroBindingAudit.campaignId, invite.campaignId),
            eq(gmHeroBindingAudit.actorUserId, userId),
            eq(gmHeroBindingAudit.action, "invite_accept_bind"),
            eq(gmHeroBindingAudit.idempotencyKey, input.idempotencyKey),
          ),
        );
      if (priorAudit && priorAudit.inviteId === invite.id) {
        return {
          ...(priorAudit.receipt as unknown as HeroBindingMutationReceipt),
          idempotentReplay: true,
        };
      }
      throw new GmCampaignError(
        "Este convite de vinculação já foi utilizado.",
        409,
        undefined,
        "INVITE_ALREADY_USED",
      );
    }

    if (invite.status === "revoked" || invite.revokedAt !== null) {
      throw new GmCampaignError(
        "Este convite de vinculação foi revogado pelo mestre.",
        409,
        undefined,
        "INVITE_REVOKED",
      );
    }

    if (invite.status === "expired" || invite.expiresAt.getTime() <= now.getTime()) {
      await tx
        .update(gmHeroBindingInvite)
        .set({ status: "expired", updatedAt: now })
        .where(eq(gmHeroBindingInvite.id, invite.id));
      throw new GmCampaignError(
        "Este convite de vinculação expirou. Solicite um novo link ao mestre.",
        410,
        undefined,
        "INVITE_EXPIRED",
      );
    }

    if (
      input.expectedRosterRevision !== invite.expectedRosterRevision ||
      input.expectedActiveHeroId !== invite.expectedActiveHeroId
    ) {
      throw new GmCampaignError(
        "A prévia deste convite está desatualizada. Recarregue a página antes de confirmar.",
        409,
        invite.expectedRosterRevision,
        "INVITE_PREVIEW_STALE",
      );
    }

    const receipt = await executeHeroRosterBindingTx(tx, {
      campaignId: invite.campaignId,
      actorUserId: userId,
      issuedByGmUserId: invite.createdByGmUserId,
      auditAction: "invite_accept_bind",
      targetUserId: userId,
      rosterId: invite.rosterId,
      expectedRosterRevision: invite.expectedRosterRevision,
      expectedActiveHeroId: invite.expectedActiveHeroId,
      expectedActiveHeroRevision: invite.expectedActiveHeroRevision,
      preservePreviousHeroAsRoster: invite.preservePreviousHeroAsRoster,
      previousHeroArtifactsPolicy: invite.previousHeroArtifactsPolicy,
      idempotencyKey: input.idempotencyKey,
      inviteId: invite.id,
      reason: "replaced_by_binding_invite",
      now,
    });

    await tx
      .update(gmHeroBindingInvite)
      .set({
        status: "accepted",
        acceptedAt: now,
        acceptedByUserId: userId,
        resultingHeroId: receipt.newHeroId,
        auditId: receipt.auditId,
        updatedAt: now,
      })
      .where(eq(gmHeroBindingInvite.id, invite.id));

    return receipt;
  });
}

// =========================================================================
// Estado consolidado de vínculos, convites e histórico para o painel do GM
// =========================================================================

export async function listHeroBindingState(
  gmUserId: string,
  campaignId: string,
): Promise<GmHeroBindingStatePayload> {
  requireHeroBindingEnabled(campaignId);
  return withHeroBindingTx(
    async (tx) => {
      await requireGm(tx, campaignId, gmUserId);
      const nowMs = Date.now();

      const [camp] = await tx
        .select({ settings: gmCampaign.settings })
        .from(gmCampaign)
        .where(eq(gmCampaign.id, campaignId));
      const alignmentExceptions = await listCampaignPrestigeAlignmentExceptionsInTx(
        tx,
        campaignId,
        camp?.settings,
      );

      const members = await tx
        .select({ userId: gmMember.userId, alias: gmMember.alias })
        .from(gmMember)
        .where(eq(gmMember.campaignId, campaignId));
      const aliasByUser = new Map(members.map((m) => [m.userId, m.alias]));

      const allRoster = await tx
        .select()
        .from(gmCampaignRoster)
        .where(eq(gmCampaignRoster.campaignId, campaignId))
        .orderBy(desc(gmCampaignRoster.updatedAt));
      const rosterNameById = new Map(allRoster.map((r) => [r.id, r.name]));

      const allHeroes = await tx
        .select()
        .from(gmHero)
        .where(eq(gmHero.campaignId, campaignId))
        .orderBy(desc(gmHero.updatedAt));
      const heroNameById = new Map(allHeroes.map((h) => [h.id, h.name]));

      const inviteRows = await tx
        .select()
        .from(gmHeroBindingInvite)
        .where(eq(gmHeroBindingInvite.campaignId, campaignId))
        .orderBy(desc(gmHeroBindingInvite.createdAt))
        .limit(30);

      const invites: HeroBindingInviteSummary[] = inviteRows.map((inv) => {
        const effectiveStatus: GmHeroBindingInviteStatus =
          inv.status === "pending" && inv.expiresAt.getTime() <= nowMs
            ? "expired"
            : inv.status;
        return {
          id: inv.id,
          campaignId: inv.campaignId,
          intendedUserId: inv.intendedUserId,
          intendedAlias: aliasByUser.get(inv.intendedUserId) ?? "Jogador",
          rosterId: inv.rosterId,
          rosterName: rosterNameById.get(inv.rosterId) ?? "Ficha pré-cadastrada",
          expectedRosterRevision: inv.expectedRosterRevision,
          expectedActiveHeroId: inv.expectedActiveHeroId,
          expectedActiveHeroName: inv.expectedActiveHeroId
            ? heroNameById.get(inv.expectedActiveHeroId) ?? null
            : null,
          preservePreviousHeroAsRoster: inv.preservePreviousHeroAsRoster,
          previousHeroArtifactsPolicy: inv.previousHeroArtifactsPolicy,
          status: inv.status,
          effectiveStatus,
          expiresAt: inv.expiresAt.toISOString(),
          revokedAt: inv.revokedAt ? inv.revokedAt.toISOString() : null,
          acceptedAt: inv.acceptedAt ? inv.acceptedAt.toISOString() : null,
          resultingHeroId: inv.resultingHeroId,
          createdAt: inv.createdAt.toISOString(),
        };
      });

      const auditRows = await tx
        .select()
        .from(gmHeroBindingAudit)
        .where(eq(gmHeroBindingAudit.campaignId, campaignId))
        .orderBy(desc(gmHeroBindingAudit.createdAt))
        .limit(25);

      const recentAudit: HeroBindingAuditSummary[] = auditRows.map((a) => ({
        id: a.id,
        action: a.action,
        actorUserId: a.actorUserId,
        targetUserId: a.targetUserId,
        targetAlias: aliasByUser.get(a.targetUserId) ?? "Jogador",
        previousHeroId: a.previousHeroId,
        previousHeroName: a.previousHeroName,
        newHeroId: a.newHeroId,
        newHeroName: a.newHeroName,
        preservedRosterId: a.preservedRosterId,
        sourceRosterId: a.sourceRosterId,
        createdAt: a.createdAt.toISOString(),
      }));

      const archivedHeroes: ArchivedCampaignHeroSummary[] = allHeroes
        .filter((h) => h.status === "archived" || h.archivedAt !== null)
        .map((h) => ({
          id: h.id,
          ownerId: h.ownerId,
          ownerAlias: aliasByUser.get(h.ownerId) ?? "Jogador",
          name: h.name,
          classId: h.classId,
          classSummary: formatClassSummaryPt(h.build),
          level: totalCharacterLevel(h.build),
          archivedAt: (h.archivedAt ?? h.updatedAt).toISOString(),
          archivedReason: h.archivedReason,
          supersededByHeroId: h.supersededByHeroId,
          preservedRosterId: h.preservedRosterId,
        }));

      const archivedRoster: ArchivedRosterSummary[] = allRoster
        .filter((r) => r.archivedAt !== null)
        .map((r) => ({
          id: r.id,
          name: r.name,
          playerLabel: r.playerLabel,
          raceId: r.raceId,
          classId: r.classId,
          classSummary: formatClassSummaryPt(r.build),
          level: totalCharacterLevel(r.build),
          archivedAt: r.archivedAt!.toISOString(),
          publicSummary: r.publicSummary,
        }));

      return {
        enabled: true,
        invites,
        recentAudit,
        archivedHeroes,
        archivedRoster,
        alignmentExceptions,
      };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}
