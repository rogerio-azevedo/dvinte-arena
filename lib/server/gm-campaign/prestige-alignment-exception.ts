import { createHash, createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import { getPrestigeClass, isPrestigeClassId } from "@/lib/data/srd";
import { db } from "@/lib/db/client";
import {
  gmCampaign,
  gmCampaignRoster,
  gmHero,
  gmImportBatch,
  gmMember,
} from "@/lib/db/schema";
import {
  isAlignment,
  prestigeAlignmentConflictsForBuild,
  type VerifiedPrestigeAlignmentException,
} from "@/lib/game/alignment";
import {
  gmPrestigeAlignmentExceptionRecordSchema,
  summarizeAlignmentExceptionForGm,
  type GmGrantPrestigeAlignmentExceptionInput,
  type GmPrestigeAlignmentExceptionRecord,
  type GmPrestigeAlignmentExceptionSummary,
  type GmRevokePrestigeAlignmentExceptionInput,
} from "@/lib/game/gm-campaign/prestige-alignment-exception";
import type { GmCampaignSettings } from "@/lib/game/gm-campaign/types";
import { classLevelOf, normalizedClasses } from "@/lib/game/multiclass";
import type { CharacterBuild } from "@/lib/rules/types";
import { GmCampaignError } from "./errors";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

const DIGEST_DOMAIN_SALT = "dvinte:gm-prestige-alignment-exception:v1";

const ALIGNMENT_RESTRICTED_BASE_CLASSES = new Set([
  "paladin",
  "barbarian",
  "bard",
  "monk",
  "druid",
  "warlock",
]);

function canonicalize(value: unknown): unknown {
  if (value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map(canonicalize);
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(value as Record<string, unknown>).sort()) {
    const v = (value as Record<string, unknown>)[key];
    if (v !== undefined) out[key] = canonicalize(v);
  }
  return out;
}

function stableJson(value: unknown): string {
  return JSON.stringify(canonicalize(value));
}

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function resolveIntegrityKey(): string {
  const secret =
    process.env.GM_ALIGNMENT_EXCEPTION_SECRET?.trim() ||
    process.env.BETTER_AUTH_SECRET?.trim() ||
    process.env.AUTH_SECRET?.trim();
  if (secret) {
    return `${DIGEST_DOMAIN_SALT}:${secret}`;
  }
  if (process.env.NODE_ENV === "test" || process.env.VITEST) {
    return `${DIGEST_DOMAIN_SALT}:vitest-local-key`;
  }
  // Fallback determinístico em ambiente dev local sem BETTER_AUTH_SECRET definido
  return `${DIGEST_DOMAIN_SALT}:dev-local-fallback`;
}

/**
 * Hash SHA-256 canônico da build integral (usado no vínculo de pré-cadastro para exigir nova
 * aprovação diante de qualquer edição de ficha/revisão).
 */
export function computeRosterBuildFullHash(build: CharacterBuild): string {
  const {
    id: _ignoredId,
    ownerId: _ignoredOwnerId,
    ownerName: _ignoredOwnerName,
    shopRevision: _ignoredShopRevision,
    processedEconomyKeys: _ignoredEconKeys,
    economyLog: _ignoredEconLog,
    ...stableBuild
  } = build;
  void _ignoredId;
  void _ignoredOwnerId;
  void _ignoredOwnerName;
  void _ignoredShopRevision;
  void _ignoredEconKeys;
  void _ignoredEconLog;
  return sha256(stableJson(stableBuild));
}

/**
 * Hash SHA-256 canônico do núcleo estrutural relevante para a exceção de tendência na ficha viva
 * da campanha.
 *
 * Permite jogabilidade normal (PV, XP, ouro, loja, equipamento, preparação/uso de magias,
 * talentos/perícias de progressão, level-up em classes compatíveis), mas invalida a exceção
 * automaticamente e exige nova aprovação do Mestre diante de alteração relevante:
 * - mudança de tendência;
 * - mudança de divindade ou raça;
 * - mudança de atributos base, método de geração, point-buy ou autorização de importação legada;
 * - remoção completa da classe de prestígio excepcionada;
 * - adição/remoção de outra classe com restrição de tendência.
 */
export function computeAlignmentExceptionRelevantHash(
  build: CharacterBuild,
  prestigeClassId: string,
): string {
  const stack = normalizedClasses(build);
  const otherAlignmentRestrictedClasses = Array.from(
    new Set(
      stack
        .map((entry) => entry.classId)
        .filter((cid) => {
          if (cid === prestigeClassId) return false;
          if (ALIGNMENT_RESTRICTED_BASE_CLASSES.has(cid)) return true;
          return Boolean(getPrestigeClass(cid)?.requirements.alignment);
        }),
    ),
  ).sort();

  const relevantCore = {
    v: 1,
    raceId: build.raceId,
    alignment: build.alignment,
    deityId: build.deityId ?? null,
    abilityMethod: build.abilityMethod ?? "point-buy",
    pointBuyBudget: build.pointBuyBudget ?? null,
    baseScores: {
      str: build.baseScores.str,
      dex: build.baseScores.dex,
      con: build.baseScores.con,
      int: build.baseScores.int,
      wis: build.baseScores.wis,
      cha: build.baseScores.cha,
    },
    hasLegacyImport: Boolean(build.legacyImport),
    legacyAuthorizedCampaignId: build.legacyImport?.authorizedCampaignId ?? null,
    prestigeClassId,
    hasExceptedPrestigeClass: classLevelOf(build, prestigeClassId) > 0,
    otherAlignmentRestrictedClasses,
  };
  return sha256(stableJson(relevantCore));
}

export function computeAlignmentExceptionDigest(
  payload: Omit<GmPrestigeAlignmentExceptionRecord, "approvalDigest">,
): string {
  return createHmac("sha256", resolveIntegrityKey())
    .update(stableJson(payload))
    .digest("hex");
}

function signExceptionRecord(
  payload: Omit<GmPrestigeAlignmentExceptionRecord, "approvalDigest">,
): GmPrestigeAlignmentExceptionRecord {
  return {
    ...payload,
    approvalDigest: computeAlignmentExceptionDigest(payload),
  };
}

/**
 * Valida estruturalmente e criptograficamente um registro de exceção salvo no servidor.
 * Qualquer adulteração em qualquer campo falha fechado (`null`).
 */
export function verifyAlignmentExceptionRecord(
  raw: unknown,
): GmPrestigeAlignmentExceptionRecord | null {
  const parsed = gmPrestigeAlignmentExceptionRecordSchema.safeParse(raw);
  if (!parsed.success) return null;
  const rec = parsed.data;

  if (!isPrestigeClassId(rec.prestigeClassId)) return null;
  const def = getPrestigeClass(rec.prestigeClassId);
  if (!def?.requirements.alignment) return null;
  if (!isAlignment(rec.allowedAlignment)) return null;

  if (rec.status === "active" && (rec.revokedAt !== null || rec.revokedByUserId !== null)) {
    return null;
  }
  if (rec.status === "revoked" && rec.revokedAt === null) {
    return null;
  }
  if (rec.rosterId === null && rec.heroId === null) {
    return null;
  }

  const { approvalDigest, ...unsigned } = rec;
  const expected = computeAlignmentExceptionDigest(unsigned);
  const actualBuf = Buffer.from(approvalDigest, "hex");
  const expectedBuf = Buffer.from(expected, "hex");
  if (
    actualBuf.length !== expectedBuf.length ||
    !timingSafeEqual(actualBuf, expectedBuf)
  ) {
    return null;
  }
  return rec;
}

export function readVerifiedAlignmentExceptionRecords(
  settings: GmCampaignSettings | null | undefined,
): GmPrestigeAlignmentExceptionRecord[] {
  const raw = settings?.prestigeAlignmentExceptions;
  if (!Array.isArray(raw) || raw.length === 0) return [];
  const valid: GmPrestigeAlignmentExceptionRecord[] = [];
  for (const item of raw) {
    const verified = verifyAlignmentExceptionRecord(item);
    if (verified) valid.push(verified);
  }
  return valid;
}

export interface ResolvedVerifiedAlignmentExceptions {
  records: GmPrestigeAlignmentExceptionRecord[];
  verified: VerifiedPrestigeAlignmentException[];
  summaries: GmPrestigeAlignmentExceptionSummary[];
}

/**
 * Resolve exceções verificadas especificamente para a operação de vínculo de uma ficha
 * pré-cadastrada (`gm_campaign_roster`) para um membro alvo na campanha.
 *
 * Exige correspondência simultânea e exata de:
 * - campanha, jogador alvo, rosterId, heroId=null (pré-vínculo);
 * - status ativo (não revogado) + digest íntegro;
 * - revisão exata do roster (`rosterRevision`), hash integral (`fullSheetHash`) e hash relevante (`sheetHash`);
 * - classe de prestígio presente na ficha e tendência concreta igual a `allowedAlignment`.
 */
export function resolveVerifiedExceptionsForRosterBinding(params: {
  settings: GmCampaignSettings | null | undefined;
  campaignId: string;
  targetUserId: string;
  rosterId: string;
  rosterRevision: number;
  build: CharacterBuild;
}): ResolvedVerifiedAlignmentExceptions {
  const all = readVerifiedAlignmentExceptionRecords(params.settings);
  if (all.length === 0) return { records: [], verified: [], summaries: [] };

  const fullHash = computeRosterBuildFullHash(params.build);
  const matched: GmPrestigeAlignmentExceptionRecord[] = [];

  for (const rec of all) {
    if (rec.status !== "active") continue;
    if (rec.campaignId !== params.campaignId) continue;
    if (rec.targetUserId !== params.targetUserId) continue;
    if (rec.rosterId !== params.rosterId) continue;
    if (rec.heroId !== null) continue;
    if (rec.rosterRevision !== params.rosterRevision) continue;
    if (rec.allowedAlignment !== params.build.alignment) continue;
    if (rec.fullSheetHash !== fullHash) continue;
    if (classLevelOf(params.build, rec.prestigeClassId) <= 0) continue;
    const relevantHash = computeAlignmentExceptionRelevantHash(
      params.build,
      rec.prestigeClassId,
    );
    if (rec.sheetHash !== relevantHash) continue;
    matched.push(rec);
  }

  return {
    records: matched,
    verified: matched.map((r) => ({
      prestigeClassId: r.prestigeClassId,
      allowedAlignment: r.allowedAlignment,
    })),
    summaries: matched.map((r) => summarizeAlignmentExceptionForGm(r, { stale: false })),
  };
}

/**
 * Resolve exceções verificadas para um herói vivo vinculado à campanha (`gm_hero`),
 * usadas em validação de ficha viva, level-up e combate de campanha.
 *
 * Exige correspondência simultânea e exata de:
 * - campanha, dono (`ownerUserId`), `heroId` exato;
 * - status ativo (não revogado) + digest íntegro;
 * - tendência concreta igual a `allowedAlignment`;
 * - hash do núcleo estrutural relevante (`sheetHash`) intacto (alteração relevante exige nova aprovação).
 */
export function resolveVerifiedExceptionsForCampaignHero(params: {
  settings: GmCampaignSettings | null | undefined;
  campaignId: string;
  ownerUserId: string;
  heroId: string;
  build: CharacterBuild;
}): ResolvedVerifiedAlignmentExceptions {
  const all = readVerifiedAlignmentExceptionRecords(params.settings);
  if (all.length === 0) return { records: [], verified: [], summaries: [] };

  const matched: GmPrestigeAlignmentExceptionRecord[] = [];
  for (const rec of all) {
    if (rec.status !== "active") continue;
    if (rec.campaignId !== params.campaignId) continue;
    if (rec.targetUserId !== params.ownerUserId) continue;
    if (rec.heroId !== params.heroId) continue;
    if (rec.allowedAlignment !== params.build.alignment) continue;
    if (classLevelOf(params.build, rec.prestigeClassId) <= 0) continue;
    const relevantHash = computeAlignmentExceptionRelevantHash(
      params.build,
      rec.prestigeClassId,
    );
    if (rec.sheetHash !== relevantHash) continue;
    matched.push(rec);
  }

  return {
    records: matched,
    verified: matched.map((r) => ({
      prestigeClassId: r.prestigeClassId,
      allowedAlignment: r.allowedAlignment,
    })),
    summaries: matched.map((r) => summarizeAlignmentExceptionForGm(r, { stale: false })),
  };
}

/**
 * Atualiza atomicamente os registros de exceção de tendência ao confirmar vínculo de um roster:
 * - vincula as exceções aplicadas ao `newHeroId` (`heroRevision = 1`, `boundAt`, `boundAuditId`);
 * - encerra (revoga com auditoria) eventuais exceções ativas que pertenciam ao `previousHeroId` arquivado,
 *   garantindo que nunca vazem nem se transfiram para outro herói.
 */
export function applyAlignmentExceptionsOnHeroBind(params: {
  settings: GmCampaignSettings;
  appliedExceptionIds: readonly string[];
  newHeroId: string;
  newHeroRevision: number;
  previousHeroId: string | null;
  actorUserId: string;
  auditId: string;
  nowIso: string;
}): { settings: GmCampaignSettings; changed: boolean } {
  const raw = params.settings.prestigeAlignmentExceptions;
  if (!Array.isArray(raw) || raw.length === 0) {
    return { settings: params.settings, changed: false };
  }

  const appliedSet = new Set(params.appliedExceptionIds);
  let changed = false;
  const nextList: GmPrestigeAlignmentExceptionRecord[] = [];

  for (const item of raw) {
    const verified = verifyAlignmentExceptionRecord(item);
    if (!verified) {
      // Nunca reaproveita registro adulterado; preserva sem ativar
      continue;
    }

    if (appliedSet.has(verified.id) && verified.status === "active") {
      const { approvalDigest: _oldDigest, ...unsigned } = verified;
      void _oldDigest;
      nextList.push(
        signExceptionRecord({
          ...unsigned,
          heroId: params.newHeroId,
          heroRevision: params.newHeroRevision,
          boundAt: params.nowIso,
          boundAuditId: params.auditId,
        }),
      );
      changed = true;
      continue;
    }

    if (
      params.previousHeroId &&
      verified.status === "active" &&
      verified.heroId === params.previousHeroId
    ) {
      const { approvalDigest: _oldDigest, ...unsigned } = verified;
      void _oldDigest;
      nextList.push(
        signExceptionRecord({
          ...unsigned,
          status: "revoked",
          revokedAt: params.nowIso,
          revokedByUserId: params.actorUserId,
          revokeReason: "Herói substituído/arquivado no vínculo de elenco.",
        }),
      );
      changed = true;
      continue;
    }

    nextList.push(verified);
  }

  if (!changed) return { settings: params.settings, changed: false };
  return {
    changed: true,
    settings: {
      ...params.settings,
      prestigeAlignmentExceptions: nextList,
    },
  };
}

/**
 * Encerra (revoga com trilha auditável) exceções ativas vinculadas a um herói desvinculado/arquivado.
 */
export function revokeHeroAlignmentExceptionsOnUnlink(params: {
  settings: GmCampaignSettings;
  heroId: string;
  actorUserId: string;
  nowIso: string;
}): { settings: GmCampaignSettings; changed: boolean } {
  const raw = params.settings.prestigeAlignmentExceptions;
  if (!Array.isArray(raw) || raw.length === 0) {
    return { settings: params.settings, changed: false };
  }

  let changed = false;
  const nextList: GmPrestigeAlignmentExceptionRecord[] = [];

  for (const item of raw) {
    const verified = verifyAlignmentExceptionRecord(item);
    if (!verified) continue;
    if (verified.status === "active" && verified.heroId === params.heroId) {
      const { approvalDigest: _oldDigest, ...unsigned } = verified;
      void _oldDigest;
      nextList.push(
        signExceptionRecord({
          ...unsigned,
          status: "revoked",
          revokedAt: params.nowIso,
          revokedByUserId: params.actorUserId,
          revokeReason: "Herói desvinculado do elenco ativo da campanha.",
        }),
      );
      changed = true;
      continue;
    }
    nextList.push(verified);
  }

  if (!changed) return { settings: params.settings, changed: false };
  return {
    changed: true,
    settings: {
      ...params.settings,
      prestigeAlignmentExceptions: nextList,
    },
  };
}

async function requireActiveGmInTx(tx: Tx, campaignId: string, userId: string) {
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
  if (member.role !== "gm") {
    throw new GmCampaignError(
      "Apenas o Mestre da campanha pode conceder ou revogar exceções individuais de tendência.",
      403,
      undefined,
      "GM_ONLY_ALIGNMENT_EXCEPTION",
    );
  }
  return member;
}

export interface GrantAlignmentExceptionReceipt {
  ok: true;
  idempotentReplay: boolean;
  exception: GmPrestigeAlignmentExceptionSummary;
}

export interface RevokeAlignmentExceptionReceipt {
  ok: true;
  idempotentReplay: boolean;
  exception: GmPrestigeAlignmentExceptionSummary;
}

/**
 * Concede uma exceção individual auditável ao requisito de tendência de uma classe de prestígio
 * para uma ficha pré-cadastrada (`rosterId`) ou herói ativo (`heroId`) dentro da campanha.
 */
export async function grantCampaignPrestigeAlignmentException(
  gmUserId: string,
  campaignId: string,
  input: GmGrantPrestigeAlignmentExceptionInput,
): Promise<GrantAlignmentExceptionReceipt> {
  if (Boolean(input.rosterId) === Boolean(input.heroId)) {
    throw new GmCampaignError(
      "Informe exatamente um alvo: rosterId (pré-cadastro) ou heroId (herói ativo da campanha).",
      400,
      undefined,
      "INVALID_EXCEPTION_TARGET",
    );
  }
  if (input.rosterId && input.expectedRosterRevision === undefined) {
    throw new GmCampaignError(
      "expectedRosterRevision é obrigatório ao conceder exceção para ficha pré-cadastrada.",
      400,
      undefined,
      "EXPECTED_ROSTER_REVISION_REQUIRED",
    );
  }
  if (input.heroId && input.expectedHeroRevision === undefined) {
    throw new GmCampaignError(
      "expectedHeroRevision é obrigatório ao conceder exceção para herói ativo da campanha.",
      400,
      undefined,
      "EXPECTED_HERO_REVISION_REQUIRED",
    );
  }
  const scopedKey = `align-ex-grant:${input.idempotencyKey}`;
  const payloadHash = sha256(
    stableJson({
      campaignId,
      targetUserId: input.targetUserId,
      rosterId: input.rosterId ?? null,
      heroId: input.heroId ?? null,
      prestigeClassId: input.prestigeClassId,
      allowedAlignment: input.allowedAlignment,
      expectedRosterRevision: input.expectedRosterRevision ?? null,
      expectedHeroRevision: input.expectedHeroRevision ?? null,
      expectedSheetHash: input.expectedSheetHash ?? null,
      reason: input.reason.trim(),
    }),
  );

  return db.transaction(async (tx) => {
    await requireActiveGmInTx(tx, campaignId, gmUserId);

    const [priorBatch] = await tx
      .select()
      .from(gmImportBatch)
      .where(
        and(
          eq(gmImportBatch.campaignId, campaignId),
          eq(gmImportBatch.actorId, gmUserId),
          eq(gmImportBatch.idempotencyKey, scopedKey),
        ),
      );
    if (priorBatch) {
      if (priorBatch.payloadHash !== payloadHash) {
        throw new GmCampaignError(
          "Chave de idempotência reutilizada com parâmetros diferentes.",
          409,
          undefined,
          "IDEMPOTENCY_CONFLICT",
        );
      }
      return {
        ...(priorBatch.receipt as unknown as GrantAlignmentExceptionReceipt),
        idempotentReplay: true,
      };
    }

    // 1. Lock campanha
    const [camp] = await tx
      .select()
      .from(gmCampaign)
      .where(eq(gmCampaign.id, campaignId))
      .for("update");
    if (!camp || camp.status === "archived") {
      throw new GmCampaignError("Campanha arquivada ou indisponível.", 404);
    }

    // 2. Valida classe de prestígio (somente prestígio com requisito formal de tendência)
    if (!isPrestigeClassId(input.prestigeClassId)) {
      throw new GmCampaignError(
        "Exceções individuais de tendência aplicam-se exclusivamente a classes de prestígio.",
        400,
        undefined,
        "NOT_A_PRESTIGE_CLASS",
      );
    }
    const prestigeDef = getPrestigeClass(input.prestigeClassId);
    if (!prestigeDef?.requirements.alignment) {
      throw new GmCampaignError(
        `${prestigeDef?.name ?? input.prestigeClassId} não possui restrição de tendência que exija exceção.`,
        400,
        undefined,
        "PRESTIGE_HAS_NO_ALIGNMENT_REQUIREMENT",
      );
    }

    // 3. Valida membro alvo (jogador ativo da MESMA campanha)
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
      throw new GmCampaignError("Jogador alvo não encontrado nesta campanha.", 404);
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
        "Exceções de vínculo/ficha de herói aplicam-se somente a membros com papel de jogador.",
        400,
        undefined,
        "TARGET_NOT_PLAYER",
      );
    }

    // 4. Lock alvo exato (roster pré-cadastrado OU herói ativo) e computa hashes autoritativos
    let targetBuild: CharacterBuild;
    let rosterId: string | null = null;
    let rosterRevision: number | null = null;
    let rosterName: string | null = null;
    let heroId: string | null = null;
    let heroRevision: number | null = null;
    let heroName: string | null = null;

    if (input.rosterId) {
      const [rosterRow] = await tx
        .select()
        .from(gmCampaignRoster)
        .where(
          and(
            eq(gmCampaignRoster.id, input.rosterId),
            eq(gmCampaignRoster.campaignId, campaignId),
          ),
        )
        .for("update");
      if (!rosterRow) {
        throw new GmCampaignError("Ficha pré-cadastrada não encontrada nesta campanha.", 404);
      }
      if (rosterRow.archivedAt !== null) {
        throw new GmCampaignError(
          "Esta ficha pré-cadastrada está arquivada e não pode receber exceção.",
          409,
          rosterRow.revision,
          "ROSTER_ARCHIVED",
        );
      }
      if (rosterRow.linkedHeroId !== null || rosterRow.claimedByUserId !== null) {
        throw new GmCampaignError(
          "Esta ficha pré-cadastrada já foi vinculada a um jogador.",
          409,
          rosterRow.revision,
          "ROSTER_ALREADY_CLAIMED",
        );
      }
      if (rosterRow.revision !== input.expectedRosterRevision) {
        throw new GmCampaignError(
          "A ficha pré-cadastrada foi alterada. Recarregue a prévia antes de conceder a exceção.",
          409,
          rosterRow.revision,
          "STALE_ROSTER_REVISION",
        );
      }
      if (
        rosterRow.build.legacyImport &&
        rosterRow.build.legacyImport.authorizedCampaignId !== campaignId
      ) {
        throw new GmCampaignError(
          "A autorização de importação legada desta ficha pertence a outra campanha.",
          422,
          rosterRow.revision,
          "LEGACY_IMPORT_CAMPAIGN_MISMATCH",
        );
      }
      targetBuild = rosterRow.build;
      rosterId = rosterRow.id;
      rosterRevision = rosterRow.revision;
      rosterName = rosterRow.name;
    } else {
      const [heroRow] = await tx
        .select()
        .from(gmHero)
        .where(
          and(
            eq(gmHero.id, input.heroId!),
            eq(gmHero.campaignId, campaignId),
            eq(gmHero.ownerId, input.targetUserId),
            eq(gmHero.status, "active"),
            isNull(gmHero.archivedAt),
          ),
        )
        .for("update");
      if (!heroRow) {
        throw new GmCampaignError(
          "Herói ativo do jogador não encontrado nesta campanha.",
          404,
        );
      }
      if (heroRow.revision !== input.expectedHeroRevision) {
        throw new GmCampaignError(
          "A ficha ativa do herói foi modificada. Recarregue antes de conceder a exceção.",
          409,
          heroRow.revision,
          "STALE_ACTIVE_HERO_REVISION",
        );
      }
      targetBuild = heroRow.build;
      rosterId = heroRow.sourceRosterId;
      heroId = heroRow.id;
      heroRevision = heroRow.revision;
      heroName = heroRow.name;
    }

    // 5. Confere aderência exata da ficha ao conflito de tendência solicitado
    if (targetBuild.alignment !== input.allowedAlignment) {
      throw new GmCampaignError(
        `A tendência da ficha (${targetBuild.alignment}) não corresponde à tendência informada (${input.allowedAlignment}).`,
        422,
        undefined,
        "ALIGNMENT_MISMATCH",
      );
    }
    if (classLevelOf(targetBuild, input.prestigeClassId) <= 0) {
      throw new GmCampaignError(
        `A ficha não possui níveis em ${prestigeDef.name}.`,
        422,
        undefined,
        "PRESTIGE_CLASS_NOT_IN_BUILD",
      );
    }
    const conflicts = prestigeAlignmentConflictsForBuild(targetBuild, targetBuild.alignment);
    if (!conflicts.some((c) => c.prestigeClassId === input.prestigeClassId)) {
      throw new GmCampaignError(
        `${prestigeDef.name} não apresenta conflito de tendência para ${targetBuild.alignment}.`,
        422,
        undefined,
        "NO_ALIGNMENT_CONFLICT_TO_WAIVE",
      );
    }

    const fullSheetHash = computeRosterBuildFullHash(targetBuild);
    const sheetHash = computeAlignmentExceptionRelevantHash(targetBuild, input.prestigeClassId);
    if (input.expectedSheetHash && input.expectedSheetHash !== fullSheetHash) {
      throw new GmCampaignError(
        "O conteúdo da ficha mudou desde a prévia. Recarregue antes de autorizar a exceção.",
        409,
        undefined,
        "STALE_SHEET_HASH",
      );
    }

    const now = new Date();
    const nowIso = now.toISOString();

    // 6. Substitui (revoga com auditoria) eventuais exceções ativas anteriores do mesmo escopo
    const existingVerified = readVerifiedAlignmentExceptionRecords(camp.settings);
    const nextExceptions: GmPrestigeAlignmentExceptionRecord[] = existingVerified.map((rec) => {
      const sameTarget =
        rec.status === "active" &&
        rec.campaignId === campaignId &&
        rec.targetUserId === input.targetUserId &&
        rec.prestigeClassId === input.prestigeClassId &&
        ((rosterId !== null && rec.rosterId === rosterId && rec.heroId === null) ||
          (heroId !== null && rec.heroId === heroId));
      if (!sameTarget) return rec;
      const { approvalDigest: _old, ...unsigned } = rec;
      void _old;
      return signExceptionRecord({
        ...unsigned,
        status: "revoked",
        revokedAt: nowIso,
        revokedByUserId: gmUserId,
        revokeReason: "Substituída por nova aprovação do Mestre.",
      });
    });

    const createdRecord = signExceptionRecord({
      version: 1,
      id: randomUUID(),
      campaignId,
      targetUserId: input.targetUserId,
      rosterId,
      heroId,
      prestigeClassId: input.prestigeClassId,
      allowedAlignment: input.allowedAlignment,
      rosterRevision,
      heroRevision,
      sheetHash,
      fullSheetHash,
      reason: input.reason.trim(),
      grantedByUserId: gmUserId,
      grantedAt: nowIso,
      status: "active",
      revokedAt: null,
      revokedByUserId: null,
      revokeReason: null,
      boundAt: heroId ? nowIso : null,
      boundAuditId: null,
    });
    nextExceptions.push(createdRecord);

    const nextSettings: GmCampaignSettings = {
      ...camp.settings,
      prestigeAlignmentExceptions: nextExceptions,
    };

    await tx
      .update(gmCampaign)
      .set({
        settings: nextSettings,
        revision: camp.revision + 1,
        updatedAt: now,
      })
      .where(eq(gmCampaign.id, campaignId));

    const summary = summarizeAlignmentExceptionForGm(createdRecord, {
      targetAlias: targetMember.alias,
      rosterName,
      heroName,
      stale: false,
    });

    const receipt: GrantAlignmentExceptionReceipt = {
      ok: true,
      idempotentReplay: false,
      exception: summary,
    };

    await tx.insert(gmImportBatch).values({
      id: randomUUID(),
      campaignId,
      actorId: gmUserId,
      idempotencyKey: scopedKey,
      payloadHash,
      receipt: receipt as unknown as Record<string, unknown>,
    });

    return receipt;
  });
}

/**
 * Revoga uma exceção individual de tendência de classe de prestígio nesta campanha,
 * preservando o histórico auditável e bloqueando imediatamente prévia, vínculo, ficha viva e combate.
 */
export async function revokeCampaignPrestigeAlignmentException(
  gmUserId: string,
  campaignId: string,
  input: GmRevokePrestigeAlignmentExceptionInput,
): Promise<RevokeAlignmentExceptionReceipt> {
  const scopedKey = `align-ex-revoke:${input.idempotencyKey}`;
  const payloadHash = sha256(
    stableJson({
      campaignId,
      exceptionId: input.exceptionId,
      reason: input.reason.trim(),
    }),
  );

  return db.transaction(async (tx) => {
    await requireActiveGmInTx(tx, campaignId, gmUserId);

    const [priorBatch] = await tx
      .select()
      .from(gmImportBatch)
      .where(
        and(
          eq(gmImportBatch.campaignId, campaignId),
          eq(gmImportBatch.actorId, gmUserId),
          eq(gmImportBatch.idempotencyKey, scopedKey),
        ),
      );
    if (priorBatch) {
      if (priorBatch.payloadHash !== payloadHash) {
        throw new GmCampaignError(
          "Chave de idempotência reutilizada com parâmetros diferentes.",
          409,
          undefined,
          "IDEMPOTENCY_CONFLICT",
        );
      }
      return {
        ...(priorBatch.receipt as unknown as RevokeAlignmentExceptionReceipt),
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

    const existingVerified = readVerifiedAlignmentExceptionRecords(camp.settings);
    const targetIdx = existingVerified.findIndex(
      (r) => r.id === input.exceptionId && r.campaignId === campaignId,
    );
    if (targetIdx < 0) {
      throw new GmCampaignError("Exceção de tendência não encontrada nesta campanha.", 404);
    }

    const existing = existingVerified[targetIdx]!;
    const now = new Date();
    const nowIso = now.toISOString();

    let updatedRecord = existing;
    if (existing.status === "active") {
      const { approvalDigest: _old, ...unsigned } = existing;
      void _old;
      updatedRecord = signExceptionRecord({
        ...unsigned,
        status: "revoked",
        revokedAt: nowIso,
        revokedByUserId: gmUserId,
        revokeReason: input.reason.trim(),
      });
      const nextExceptions = existingVerified.map((r, i) =>
        i === targetIdx ? updatedRecord : r,
      );
      await tx
        .update(gmCampaign)
        .set({
          settings: {
            ...camp.settings,
            prestigeAlignmentExceptions: nextExceptions,
          },
          revision: camp.revision + 1,
          updatedAt: now,
        })
        .where(eq(gmCampaign.id, campaignId));
    }

    const [member] = await tx
      .select({ alias: gmMember.alias })
      .from(gmMember)
      .where(
        and(
          eq(gmMember.campaignId, campaignId),
          eq(gmMember.userId, updatedRecord.targetUserId),
        ),
      );

    const receipt: RevokeAlignmentExceptionReceipt = {
      ok: true,
      idempotentReplay: false,
      exception: summarizeAlignmentExceptionForGm(updatedRecord, {
        targetAlias: member?.alias,
        stale: false,
      }),
    };

    await tx.insert(gmImportBatch).values({
      id: randomUUID(),
      campaignId,
      actorId: gmUserId,
      idempotencyKey: scopedKey,
      payloadHash,
      receipt: receipt as unknown as Record<string, unknown>,
    });

    return receipt;
  });
}

/**
 * Lista todas as exceções de tendência verificadas da campanha para visualização do Mestre
 * (com indicação explícita de obsolescência caso revisão ou hash tenham mudado).
 */
export async function listCampaignPrestigeAlignmentExceptionsInTx(
  tx: Tx,
  campaignId: string,
  settings: GmCampaignSettings | null | undefined,
): Promise<GmPrestigeAlignmentExceptionSummary[]> {
  const records = readVerifiedAlignmentExceptionRecords(settings).filter(
    (r) => r.campaignId === campaignId,
  );
  if (records.length === 0) return [];

  const [members, rosters, heroes] = await Promise.all([
    tx
      .select({ userId: gmMember.userId, alias: gmMember.alias })
      .from(gmMember)
      .where(eq(gmMember.campaignId, campaignId)),
    tx
      .select({
        id: gmCampaignRoster.id,
        name: gmCampaignRoster.name,
        revision: gmCampaignRoster.revision,
        build: gmCampaignRoster.build,
        archivedAt: gmCampaignRoster.archivedAt,
        linkedHeroId: gmCampaignRoster.linkedHeroId,
      })
      .from(gmCampaignRoster)
      .where(eq(gmCampaignRoster.campaignId, campaignId)),
    tx
      .select({
        id: gmHero.id,
        name: gmHero.name,
        ownerId: gmHero.ownerId,
        status: gmHero.status,
        archivedAt: gmHero.archivedAt,
        build: gmHero.build,
      })
      .from(gmHero)
      .where(eq(gmHero.campaignId, campaignId)),
  ]);

  const aliasByUser = new Map(members.map((m) => [m.userId, m.alias]));
  const rosterById = new Map(rosters.map((r) => [r.id, r]));
  const heroById = new Map(heroes.map((h) => [h.id, h]));

  return records
    .slice()
    .sort((a, b) => (a.grantedAt < b.grantedAt ? 1 : -1))
    .map((rec) => {
      const roster = rec.rosterId ? rosterById.get(rec.rosterId) : undefined;
      const hero = rec.heroId ? heroById.get(rec.heroId) : undefined;
      let stale = false;
      if (rec.status === "active") {
        if (rec.heroId) {
          if (
            !hero ||
            hero.status !== "active" ||
            hero.archivedAt !== null ||
            hero.ownerId !== rec.targetUserId ||
            hero.build.alignment !== rec.allowedAlignment ||
            computeAlignmentExceptionRelevantHash(hero.build, rec.prestigeClassId) !==
              rec.sheetHash
          ) {
            stale = true;
          }
        } else if (rec.rosterId) {
          if (
            !roster ||
            roster.archivedAt !== null ||
            roster.linkedHeroId !== null ||
            roster.revision !== rec.rosterRevision ||
            roster.build.alignment !== rec.allowedAlignment ||
            computeRosterBuildFullHash(roster.build) !== rec.fullSheetHash ||
            computeAlignmentExceptionRelevantHash(roster.build, rec.prestigeClassId) !==
              rec.sheetHash
          ) {
            stale = true;
          }
        }
      }
      return summarizeAlignmentExceptionForGm(rec, {
        targetAlias: aliasByUser.get(rec.targetUserId) ?? "Jogador",
        rosterName: roster?.name ?? null,
        heroName: hero?.name ?? null,
        stale,
      });
    });
}

export async function listCampaignPrestigeAlignmentExceptions(
  gmUserId: string,
  campaignId: string,
): Promise<{ exceptions: GmPrestigeAlignmentExceptionSummary[] }> {
  return db.transaction(
    async (tx) => {
      await requireActiveGmInTx(tx, campaignId, gmUserId);
      const [camp] = await tx
        .select({ settings: gmCampaign.settings })
        .from(gmCampaign)
        .where(eq(gmCampaign.id, campaignId));
      if (!camp) throw new GmCampaignError("Campanha indisponível.", 404);
      const exceptions = await listCampaignPrestigeAlignmentExceptionsInTx(
        tx,
        campaignId,
        camp.settings,
      );
      return { exceptions };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}
