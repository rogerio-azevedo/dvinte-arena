import { z } from "zod";
import { getPrestigeClass } from "@/lib/data/srd";
import type { Alignment } from "@/lib/rules/types";

const HTML_OR_SCRIPT_PATTERN = /<\s*\/?\s*[a-z][^>]*>|javascript:|data:text\/html/i;
const EXTERNAL_URL_PATTERN = /https?:\/\/|www\./i;

export const ALIGNMENT_ENUM = z.enum([
  "LB",
  "NB",
  "CB",
  "LN",
  "N",
  "CN",
  "LM",
  "NM",
  "CM",
]);

const idempotencyKeySchema = z.string().regex(/^[a-zA-Z0-9._:-]{1,100}$/);

const safeReasonSchema = (min: number, max: number) =>
  z
    .string()
    .trim()
    .min(min, `Informe um motivo com pelo menos ${min} caracteres.`)
    .max(max, `O motivo deve ter no máximo ${max} caracteres.`)
    .refine((v) => !HTML_OR_SCRIPT_PATTERN.test(v), "O motivo não pode conter HTML ou scripts.")
    .refine((v) => !EXTERNAL_URL_PATTERN.test(v), "O motivo não pode conter URLs externas.");

export type GmPrestigeAlignmentExceptionStatus = "active" | "revoked";

/**
 * Registro autoritativo persistido exclusivamente no servidor (em `gm_campaign.settings`)
 * para uma exceção individual de tendência de classe de prestígio concedida pelo Mestre.
 *
 * Nunca é aceito por schemas de entrada de usuário/jogador e nunca é confiado sem
 * verificação de integridade (`approvalDigest`) + correspondência exata de campanha,
 * jogador, ficha/herói, classe de prestígio, tendência concreta e revisão/hash.
 */
export interface GmPrestigeAlignmentExceptionRecord {
  version: 1;
  id: string;
  campaignId: string;
  targetUserId: string;
  rosterId: string | null;
  heroId: string | null;
  prestigeClassId: string;
  allowedAlignment: Alignment;
  rosterRevision: number | null;
  heroRevision: number | null;
  /** Hash canônico do núcleo estrutural relevante de tendência/identidade (usado na ficha viva). */
  sheetHash: string;
  /** Hash canônico integral da build no momento da aprovação (exigido no vínculo de pré-cadastro). */
  fullSheetHash: string;
  reason: string;
  grantedByUserId: string;
  grantedAt: string;
  status: GmPrestigeAlignmentExceptionStatus;
  revokedAt: string | null;
  revokedByUserId: string | null;
  revokeReason: string | null;
  boundAt: string | null;
  boundAuditId: string | null;
  /** HMAC-SHA256 server-side cobrindo todos os campos autoritativos do registro. */
  approvalDigest: string;
}

/**
 * Projeção segura para exibição exclusiva ao Mestre (omite `approvalDigest` interno).
 */
export interface GmPrestigeAlignmentExceptionSummary {
  id: string;
  campaignId: string;
  targetUserId: string;
  targetAlias?: string;
  rosterId: string | null;
  rosterName?: string | null;
  heroId: string | null;
  heroName?: string | null;
  prestigeClassId: string;
  prestigeClassName: string;
  allowedAlignment: Alignment;
  rosterRevision: number | null;
  heroRevision: number | null;
  sheetHash: string;
  fullSheetHash: string;
  reason: string;
  grantedByUserId: string;
  grantedAt: string;
  status: GmPrestigeAlignmentExceptionStatus;
  revokedAt: string | null;
  revokedByUserId: string | null;
  revokeReason: string | null;
  boundAt: string | null;
  /** Indica ao Mestre se a ficha sofreu alteração relevante/revisão desde a concessão. */
  stale?: boolean;
}

export const gmPrestigeAlignmentExceptionRecordSchema = z
  .object({
    version: z.literal(1),
    id: z.uuid(),
    campaignId: z.string().trim().min(1).max(120),
    targetUserId: z.string().trim().min(1).max(120),
    rosterId: z.uuid().nullable(),
    heroId: z.uuid().nullable(),
    prestigeClassId: z.string().trim().min(1).max(60),
    allowedAlignment: ALIGNMENT_ENUM,
    rosterRevision: z.number().int().min(1).nullable(),
    heroRevision: z.number().int().min(1).nullable(),
    sheetHash: z.string().regex(/^[a-f0-9]{64}$/),
    fullSheetHash: z.string().regex(/^[a-f0-9]{64}$/),
    reason: safeReasonSchema(5, 300),
    grantedByUserId: z.string().trim().min(1).max(120),
    grantedAt: z.string().min(10).max(64),
    status: z.enum(["active", "revoked"]),
    revokedAt: z.string().min(10).max(64).nullable(),
    revokedByUserId: z.string().trim().min(1).max(120).nullable(),
    revokeReason: z.string().trim().min(1).max(300).nullable(),
    boundAt: z.string().min(10).max(64).nullable(),
    boundAuditId: z.string().trim().min(1).max(120).nullable(),
    approvalDigest: z.string().regex(/^[a-f0-9]{64}$/),
  })
  .strict();

export const gmGrantPrestigeAlignmentExceptionBaseSchema = z
  .object({
    targetUserId: z.string().trim().min(1).max(120),
    rosterId: z.uuid().optional(),
    heroId: z.uuid().optional(),
    prestigeClassId: z.string().trim().min(1).max(60),
    allowedAlignment: ALIGNMENT_ENUM,
    expectedRosterRevision: z.number().int().min(1).optional(),
    expectedHeroRevision: z.number().int().min(1).optional(),
    expectedSheetHash: z.string().regex(/^[a-f0-9]{64}$/).optional(),
    reason: safeReasonSchema(5, 300),
    idempotencyKey: idempotencyKeySchema,
  })
  .strict();

export const gmGrantPrestigeAlignmentExceptionSchema =
  gmGrantPrestigeAlignmentExceptionBaseSchema
    .refine(
      (v) => Boolean(v.rosterId) !== Boolean(v.heroId),
      "Informe exatamente um alvo: rosterId (pré-cadastro) ou heroId (herói ativo da campanha).",
    )
    .refine(
      (v) => !v.rosterId || v.expectedRosterRevision !== undefined,
      "expectedRosterRevision é obrigatório ao conceder exceção para ficha pré-cadastrada.",
    )
    .refine(
      (v) => !v.heroId || v.expectedHeroRevision !== undefined,
      "expectedHeroRevision é obrigatório ao conceder exceção para herói ativo da campanha.",
    );

export const gmRevokePrestigeAlignmentExceptionBaseSchema = z
  .object({
    exceptionId: z.uuid(),
    reason: safeReasonSchema(3, 300),
    idempotencyKey: idempotencyKeySchema,
  })
  .strict();

export const gmRevokePrestigeAlignmentExceptionSchema =
  gmRevokePrestigeAlignmentExceptionBaseSchema;

export type GmGrantPrestigeAlignmentExceptionInput = z.infer<
  typeof gmGrantPrestigeAlignmentExceptionSchema
>;
export type GmRevokePrestigeAlignmentExceptionInput = z.infer<
  typeof gmRevokePrestigeAlignmentExceptionSchema
>;

export function summarizeAlignmentExceptionForGm(
  record: GmPrestigeAlignmentExceptionRecord,
  extra?: {
    targetAlias?: string;
    rosterName?: string | null;
    heroName?: string | null;
    stale?: boolean;
  },
): GmPrestigeAlignmentExceptionSummary {
  const prestige = getPrestigeClass(record.prestigeClassId);
  return {
    id: record.id,
    campaignId: record.campaignId,
    targetUserId: record.targetUserId,
    ...(extra?.targetAlias !== undefined ? { targetAlias: extra.targetAlias } : {}),
    rosterId: record.rosterId,
    ...(extra?.rosterName !== undefined ? { rosterName: extra.rosterName } : {}),
    heroId: record.heroId,
    ...(extra?.heroName !== undefined ? { heroName: extra.heroName } : {}),
    prestigeClassId: record.prestigeClassId,
    prestigeClassName: prestige?.name ?? record.prestigeClassId,
    allowedAlignment: record.allowedAlignment,
    rosterRevision: record.rosterRevision,
    heroRevision: record.heroRevision,
    sheetHash: record.sheetHash,
    fullSheetHash: record.fullSheetHash,
    reason: record.reason,
    grantedByUserId: record.grantedByUserId,
    grantedAt: record.grantedAt,
    status: record.status,
    revokedAt: record.revokedAt,
    revokedByUserId: record.revokedByUserId,
    revokeReason: record.revokeReason,
    boundAt: record.boundAt,
    ...(extra?.stale !== undefined ? { stale: extra.stale } : {}),
  };
}

/**
 * Remove campos internos gerenciados exclusivamente pelo servidor antes de serializar
 * `settings` em respostas de API ou projeções de mesa.
 */
export function stripServerManagedCampaignSettings<
  T extends { prestigeAlignmentExceptions?: unknown },
>(settings: T): Omit<T, "prestigeAlignmentExceptions"> {
  const copy = structuredClone(settings);
  delete copy.prestigeAlignmentExceptions;
  return copy;
}
