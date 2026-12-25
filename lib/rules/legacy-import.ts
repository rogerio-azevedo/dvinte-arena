import { z } from "zod";
import { getClass, getPrestigeClass } from "@/lib/data/srd";
import { validateRolledAbilities } from "@/lib/rules/physical";
import type {
  Ability,
  AbilityScores,
  CharacterBuild,
  ClassLevelEntry,
  LegacyDivergenceRecord,
  LegacyHistoricalBuff,
  LegacyImportAudit,
  LegacyPendingArea,
  LegacyPendingReviewItem,
} from "@/lib/rules/types";

const HTML_OR_SCRIPT_PATTERN = /<\s*\/?\s*[a-z][^>]*>|javascript:|data:text\/html/i;
const EXTERNAL_URL_PATTERN = /https?:\/\/|www\./i;

function safeLegacyTextSchema(min: number, max: number, label: string) {
  return z
    .string()
    .trim()
    .min(min, `${label} é obrigatório.`)
    .max(max, `${label} excede o limite de ${max} caracteres.`)
    .refine((v) => !HTML_OR_SCRIPT_PATTERN.test(v), `${label} não pode conter HTML/scripts.`)
    .refine((v) => !EXTERNAL_URL_PATTERN.test(v), `${label} não pode conter URLs externas.`);
}

export const LEGACY_PENDING_AREAS = [
  "abilities",
  "hp",
  "class-order",
  "feats",
  "skills",
  "languages",
  "spells",
  "invocations",
  "vestige",
  "equipment",
  "forms",
  "companion",
  "portrait",
  "ruling",
  "other",
] as const satisfies readonly LegacyPendingArea[];

export const legacyPendingReviewItemSchema = z
  .object({
    area: z.enum(LEGACY_PENDING_AREAS),
    summary: safeLegacyTextSchema(3, 400, "pendingReviewItems.summary"),
    id: safeLegacyTextSchema(1, 60, "pendingReviewItems.id").optional(),
    candidateNotePt: safeLegacyTextSchema(1, 400, "pendingReviewItems.candidateNotePt").optional(),
    blockingPublish: z.boolean().optional(),
  })
  .strict();

export const legacyDivergenceSchema = z
  .object({
    field: safeLegacyTextSchema(1, 60, "divergences.field"),
    observed: safeLegacyTextSchema(1, 200, "divergences.observed"),
    calculated: safeLegacyTextSchema(1, 200, "divergences.calculated"),
    resolution: z.enum(["preserved-historical", "corrected-engine", "requires-gm-ruling"]),
    notePt: safeLegacyTextSchema(2, 400, "divergences.notePt"),
  })
  .strict();

export const legacyHistoricalBuffSchema = z
  .object({
    namePt: safeLegacyTextSchema(1, 100, "historicalBuffs.namePt"),
    legacyNotationPt: safeLegacyTextSchema(1, 200, "historicalBuffs.legacyNotationPt"),
    activeByDefault: z.literal(false),
    notePt: safeLegacyTextSchema(2, 400, "historicalBuffs.notePt"),
  })
  .strict();

export const rolledAbilityEntrySchema = z
  .object({
    dice: z.tuple([
      z.number().int().min(1).max(6),
      z.number().int().min(1).max(6),
      z.number().int().min(1).max(6),
      z.number().int().min(1).max(6),
    ]),
    kept: z.tuple([
      z.number().int().min(1).max(6),
      z.number().int().min(1).max(6),
      z.number().int().min(1).max(6),
    ]),
    dropped: z.number().int().min(1).max(6),
    total: z.number().int().min(3).max(18),
  })
  .strict();

export const rolledAbilityPoolSchema = z
  .object({
    rolls: z.array(rolledAbilityEntrySchema).length(6),
    assignments: z
      .object({
        str: z.number().int().min(0).max(5),
        dex: z.number().int().min(0).max(5),
        con: z.number().int().min(0).max(5),
        int: z.number().int().min(0).max(5),
        wis: z.number().int().min(0).max(5),
        cha: z.number().int().min(0).max(5),
      })
      .strict()
      .optional(),
  })
  .strict();

/**
 * Contrato único e compartilhado de entrada para importação controlada de fichas legadas por GM
 * (reutilizável por Summit Porter, Baltazar Magiceye e demais personagens legados de campanha).
 *
 * Invariantes:
 * - Nunca desabilita point-buy para jogadores comuns (exige autorização GM/campanha no servidor).
 * - Atributos base legados respeitam o limite oficial 3–18 (antes de modificadores raciais/nível/classe).
 * - PV histórico preserva o delta fixo de rolagem (`hpDivergence`) sobre `canonicalMaxHp`, evitando drift quando CON mudar.
 * - Patrimônio histórico acima de WBL só vale mediante autorização explícita do Mestre.
 * - Buffs de cena/grupo são mantidos fora de equipamento e desativados por padrão.
 * - Escolhas pendentes permanecem auditadas em `pendingReviewItems`, jamais preenchidas silenciosamente.
 */
export const legacyImportBlueprintSchema = z
  .object({
    sourceSystem: safeLegacyTextSchema(2, 60, "legacyImport.sourceSystem"),
    sourceRef: safeLegacyTextSchema(1, 120, "legacyImport.sourceRef").optional(),
    sourceLabelPt: safeLegacyTextSchema(2, 160, "legacyImport.sourceLabelPt").optional(),
    playerLabel: safeLegacyTextSchema(1, 60, "legacyImport.playerLabel").optional(),
    abilityPolicy: z.enum(["rolled-4d6", "legacy-declared"]).default("legacy-declared"),
    abilityAuditNote: safeLegacyTextSchema(8, 400, "legacyImport.abilityAuditNote"),
    historicalMaxHp: z.number().int().min(1).max(2000).optional(),
    hpDivergenceReason: safeLegacyTextSchema(6, 300, "legacyImport.hpDivergenceReason").optional(),
    gmApprovedWealthOverrideGp: z.number().min(0).max(5_000_000).optional(),
    observedSnapshot: z
      .object({
        bab: z.number().int().min(0).max(40).optional(),
        ac: z.number().int().min(1).max(100).optional(),
        hp: z.number().int().min(1).max(2000).optional(),
        xpRaw: safeLegacyTextSchema(1, 60, "legacyImport.observedSnapshot.xpRaw").optional(),
        fort: z.number().int().min(-10).max(60).optional(),
        ref: z.number().int().min(-10).max(60).optional(),
        will: z.number().int().min(-10).max(60).optional(),
        wealthGp: z.number().min(0).max(5_000_000).optional(),
      })
      .strict()
      .optional(),
    historicalBuffNotes: z
      .array(safeLegacyTextSchema(2, 200, "legacyImport.historicalBuffNotes"))
      .max(20)
      .optional(),
    historicalBuffs: z.array(legacyHistoricalBuffSchema).max(24).optional(),
    legacyAnnotations: z
      .array(safeLegacyTextSchema(1, 400, "legacyImport.legacyAnnotations"))
      .max(40)
      .optional(),
    divergences: z.array(legacyDivergenceSchema).max(30).optional(),
    allowIncompleteChoices: z.boolean().default(false),
    pendingReviewItems: z.array(legacyPendingReviewItemSchema).max(40).default([]),
  })
  .strict();

export type LegacyImportBlueprintInput = z.infer<typeof legacyImportBlueprintSchema>;

export interface LegacyImportActorContext {
  userId: string;
  campaignId: string;
  authorizedAt?: string;
}

const ABILITY_KEYS: readonly Ability[] = ["str", "dex", "con", "int", "wis", "cha"];

function classEntriesForHp(
  build: Pick<CharacterBuild, "classId" | "level" | "classes">,
): ClassLevelEntry[] {
  if (build.classes && build.classes.length > 0) {
    return build.classes.filter((entry) => entry.level > 0);
  }
  return [{ classId: build.classId, level: Math.max(1, build.level) }];
}

/**
 * Faixa matematicamente válida [minHp, maxHp] para dados de vida rolados (D&D 3.5),
 * impedindo importações absurdas (ex.: 999 PV) ao mesmo tempo que preserva rolagens legítimas.
 */
export function rolledHitPointsBounds(
  build: Pick<CharacterBuild, "classId" | "level" | "classes">,
  conMod: number,
  toughnessCount: number,
  constructBonusHp = 0,
): { minHp: number; maxHp: number } {
  const stack = classEntriesForHp(build);
  let minHp = 0;
  let maxHp = 0;
  let isFirstLevel = true;

  for (const entry of stack) {
    const hd = getPrestigeClass(entry.classId)?.hitDie ?? getClass(entry.classId).hitDie;
    for (let i = 0; i < entry.level; i += 1) {
      if (isFirstLevel) {
        minHp += Math.max(1, 1 + conMod);
        maxHp += Math.max(1, hd + conMod);
        isFirstLevel = false;
      } else {
        minHp += Math.max(1, 1 + conMod);
        maxHp += Math.max(1, hd + conMod);
      }
    }
  }

  const featBonus = Math.max(0, toughnessCount) * 3 + Math.max(0, constructBonusHp);
  return {
    minHp: Math.max(1, minHp + featBonus),
    maxHp: Math.max(1, maxHp + featBonus),
  };
}

export function validateLegacyBaseScores(scores: AbilityScores): string | null {
  for (const key of ABILITY_KEYS) {
    const val = scores[key];
    if (!Number.isInteger(val) || val < 3 || val > 18) {
      return `Atributo base "${key}" (${String(val)}) fora da faixa legal 3–18 para importação legada (sem ultrapassar 18 na base).`;
    }
  }
  return null;
}

/**
 * Calcula o PV máximo efetivo preservando o delta de rolagem histórica sem drift quando CON mudar
 * (ex.: ao ganhar +4 CON de Corpo Mórfico, equipar/remover Amuleto da Saúde ou sofrer dano de CON).
 */
export function effectiveMaxHpWithLegacy(
  build: Pick<CharacterBuild, "legacyImport">,
  canonicalMaxHp: number,
): {
  hp: number;
  canonicalHp: number;
  hpDivergence: number;
  isHistorical: boolean;
} {
  const legacy = build.legacyImport;
  if (!legacy || legacy.historicalMaxHp === undefined) {
    return {
      hp: canonicalMaxHp,
      canonicalHp: canonicalMaxHp,
      hpDivergence: 0,
      isHistorical: false,
    };
  }
  const delta =
    legacy.hpDivergence !== undefined
      ? legacy.hpDivergence
      : legacy.historicalMaxHp - legacy.canonicalMaxHp;
  return {
    hp: Math.max(1, canonicalMaxHp + delta),
    canonicalHp: canonicalMaxHp,
    hpDivergence: delta,
    isHistorical: true,
  };
}

/**
 * Constrói o registro auditável de importação legada no servidor após autorização de GM.
 */
export function buildLegacyImportAudit(
  input: LegacyImportBlueprintInput,
  actor: LegacyImportActorContext,
  canonicalMaxHp: number,
): LegacyImportAudit {
  const historicalMaxHp = input.historicalMaxHp;
  const hpDivergence =
    historicalMaxHp !== undefined ? historicalMaxHp - canonicalMaxHp : undefined;

  return {
    schemaVersion: 1,
    sourceSystem: input.sourceSystem,
    ...(input.sourceRef ? { sourceRef: input.sourceRef } : {}),
    ...(input.sourceLabelPt ? { sourceLabelPt: input.sourceLabelPt } : {}),
    authorizedByUserId: actor.userId,
    authorizedCampaignId: actor.campaignId,
    authorizedAt: actor.authorizedAt ?? new Date().toISOString(),
    ...(input.playerLabel ? { playerLabel: input.playerLabel } : {}),
    abilityPolicy: input.abilityPolicy,
    abilityAuditNote: input.abilityAuditNote,
    canonicalMaxHp,
    ...(historicalMaxHp !== undefined ? { historicalMaxHp } : {}),
    ...(hpDivergence !== undefined ? { hpDivergence } : {}),
    ...(input.hpDivergenceReason ? { hpDivergenceReason: input.hpDivergenceReason } : {}),
    ...(input.gmApprovedWealthOverrideGp !== undefined
      ? { gmApprovedWealthOverrideGp: input.gmApprovedWealthOverrideGp }
      : {}),
    ...(input.observedSnapshot ? { observedSnapshot: { ...input.observedSnapshot } } : {}),
    ...(input.historicalBuffNotes && input.historicalBuffNotes.length > 0
      ? { historicalBuffNotes: [...input.historicalBuffNotes] }
      : {}),
    ...(input.historicalBuffs && input.historicalBuffs.length > 0
      ? {
          historicalBuffs: input.historicalBuffs.map(
            (b): LegacyHistoricalBuff => ({
              namePt: b.namePt,
              legacyNotationPt: b.legacyNotationPt,
              activeByDefault: false,
              notePt: b.notePt,
            }),
          ),
        }
      : {}),
    ...(input.legacyAnnotations && input.legacyAnnotations.length > 0
      ? { legacyAnnotations: [...input.legacyAnnotations] }
      : {}),
    ...(input.divergences && input.divergences.length > 0
      ? { divergences: input.divergences.map((d) => ({ ...d })) }
      : {}),
    ...(input.allowIncompleteChoices ? { allowIncompleteChoices: true } : {}),
    pendingReviewItems: input.pendingReviewItems.map(
      (item): LegacyPendingReviewItem => ({
        area: item.area,
        summary: item.summary,
        ...(item.id ? { id: item.id } : {}),
        ...(item.candidateNotePt ? { candidateNotePt: item.candidateNotePt } : {}),
        ...(item.blockingPublish !== undefined ? { blockingPublish: item.blockingPublish } : {}),
      }),
    ),
  };
}

/**
 * Valida integralmente uma ficha com `abilityMethod === "gm-legacy-import"` (ou com `legacyImport`).
 * Usada por `validateBuild`, Forja/salvamento e compilador MCP para garantir fonte única de regras.
 */
export function validateLegacyImportBuild(
  build: Pick<
    CharacterBuild,
    | "classId"
    | "level"
    | "classes"
    | "abilityMethod"
    | "rolledAbilityPool"
    | "baseScores"
    | "legacyImport"
  >,
  canonicalMaxHp: number,
  conMod: number,
  toughnessCount: number,
  constructBonusHp = 0,
): string[] {
  const errors: string[] = [];
  const legacy = build.legacyImport;

  if (!legacy) {
    errors.push(
      "Importação legada exige metadados de auditoria (legacyImport) autorizados pelo Mestre.",
    );
    return errors;
  }
  if (legacy.schemaVersion !== 1) {
    errors.push("Versão de schema inválida em legacyImport.");
  }
  if (!legacy.sourceSystem?.trim()) {
    errors.push("legacyImport.sourceSystem é obrigatório.");
  }
  if (!legacy.authorizedByUserId?.trim() || !legacy.authorizedCampaignId?.trim()) {
    errors.push("Importação legada exige autorização auditada de Mestre e campanha.");
  }
  if (!legacy.abilityAuditNote?.trim()) {
    errors.push("legacyImport.abilityAuditNote é obrigatório para justificar atributos legados.");
  }

  const scoreErr = validateLegacyBaseScores(build.baseScores);
  if (scoreErr) errors.push(scoreErr);

  if (legacy.abilityPolicy === "rolled-4d6") {
    const rollErr = validateRolledAbilities(build.baseScores, build.rolledAbilityPool);
    if (rollErr) errors.push(rollErr);
  }

  if (legacy.historicalMaxHp !== undefined) {
    const bounds = rolledHitPointsBounds(build, conMod, toughnessCount, constructBonusHp);
    if (
      !Number.isInteger(legacy.historicalMaxHp) ||
      legacy.historicalMaxHp < bounds.minHp ||
      legacy.historicalMaxHp > bounds.maxHp
    ) {
      errors.push(
        `PV histórico (${String(legacy.historicalMaxHp)}) fora da faixa plausível de dados de vida rolados [${bounds.minHp}–${bounds.maxHp}] (média SRD: ${canonicalMaxHp}).`,
      );
    }
    if (legacy.historicalMaxHp !== canonicalMaxHp && !legacy.hpDivergenceReason?.trim()) {
      errors.push(
        `Divergência de PV histórico (${legacy.historicalMaxHp} vs. média SRD ${canonicalMaxHp}) exige hpDivergenceReason explícito.`,
      );
    }
  }

  if (legacy.allowIncompleteChoices && legacy.pendingReviewItems.length === 0) {
    errors.push(
      "allowIncompleteChoices exige ao menos um item explícito em legacyImport.pendingReviewItems.",
    );
  }

  return errors;
}

export interface LegacyReconciliationReport {
  hasDivergences: boolean;
  hasBlockingPendingConfirmations: boolean;
  canEnterAutomatedCombat: boolean;
  divergences: LegacyDivergenceRecord[];
  pendingCount: number;
  blockingPendingCount: number;
  warningsPt: string[];
}

/**
 * Reconcilia valores observados da ficha legada contra os valores calculados pelo motor D&D 3.5,
 * sem sobrescrever destrutivamente os dados históricos nem esconder controvérsias.
 */
export function reconcileLegacyImport(input: {
  legacyImport: LegacyImportAudit;
  calculatedBab: number;
  calculatedHp: number;
  calculatedAc: number;
  calculatedSaves: { fort: number; ref: number; will: number };
  calculatedSpentGp: number;
  standardWealthBudgetGp: number;
}): LegacyReconciliationReport {
  const divergences: LegacyDivergenceRecord[] = [...(input.legacyImport.divergences ?? [])];
  const warningsPt: string[] = [];
  const obs = input.legacyImport.observedSnapshot;

  const pushUnique = (entry: LegacyDivergenceRecord) => {
    if (!divergences.some((d) => d.field === entry.field)) {
      divergences.push(entry);
    }
  };

  if (obs?.bab !== undefined && obs.bab !== input.calculatedBab) {
    pushUnique({
      field: "bab",
      observed: `+${obs.bab}`,
      calculated: `+${input.calculatedBab}`,
      resolution: "corrected-engine",
      notePt: `BBA legado (+${obs.bab}) diverge da soma multiclasse oficial D&D 3.5 (+${input.calculatedBab}); motor aplica +${input.calculatedBab} sem duplicar modificador de atributo.`,
    });
  }

  if (
    input.legacyImport.historicalMaxHp !== undefined &&
    input.legacyImport.historicalMaxHp !== input.calculatedHp
  ) {
    pushUnique({
      field: "hp",
      observed: `${input.legacyImport.historicalMaxHp}`,
      calculated: `${input.calculatedHp}`,
      resolution: "preserved-historical",
      notePt: `PV histórico (${input.legacyImport.historicalMaxHp}) preservado por delta de rolagem sob autorização do Mestre (média SRD d/2+1 seria ${input.calculatedHp}).`,
    });
  }

  if (obs?.ac !== undefined && obs.ac !== input.calculatedAc) {
    pushUnique({
      field: "ac",
      observed: `${obs.ac}`,
      calculated: `${input.calculatedAc}`,
      resolution: "requires-gm-ruling",
      notePt: `CA observada no legado (${obs.ac}) difere da CA sem buffs temporários calculada pelo motor (${input.calculatedAc}); confirmar empilhamento de itens e buffs de cena.`,
    });
  }

  if (
    input.calculatedSpentGp > input.standardWealthBudgetGp &&
    input.legacyImport.gmApprovedWealthOverrideGp !== undefined
  ) {
    pushUnique({
      field: "wealth",
      observed: `${input.calculatedSpentGp.toFixed(0)} PO`,
      calculated: `WBL padrão ${input.standardWealthBudgetGp.toFixed(0)} PO`,
      resolution: "preserved-historical",
      notePt: `Patrimônio histórico (${input.calculatedSpentGp.toFixed(0)} PO) autorizado pelo Mestre (teto legado aprovado: ${input.legacyImport.gmApprovedWealthOverrideGp.toFixed(0)} PO).`,
    });
  }

  const buffCount =
    (input.legacyImport.historicalBuffs?.length ?? 0) +
    (input.legacyImport.historicalBuffNotes?.length ?? 0);
  if (buffCount > 0) {
    warningsPt.push(
      `${buffCount} registro(s) de buff histórico foram separados do inventário e mantidos desativados por padrão.`,
    );
  }

  const pending = input.legacyImport.pendingReviewItems ?? [];
  const blockingPending = pending.filter((p) => p.blockingPublish !== false);
  if (blockingPending.length > 0) {
    warningsPt.push(
      `Existem ${blockingPending.length} pendência(s) bloqueante(s) aguardando confirmação do jogador/Mestre antes da publicação oficial.`,
    );
  }

  const canEnterAutomatedCombat = !input.legacyImport.allowIncompleteChoices;
  if (!canEnterAutomatedCombat) {
    warningsPt.push(
      "Rascunho legado marcado como incompleto (allowIncompleteChoices=true): bloqueado de entrar como combatente executável automático até confirmação.",
    );
  }

  return {
    hasDivergences: divergences.length > 0,
    hasBlockingPendingConfirmations: blockingPending.length > 0,
    canEnterAutomatedCombat,
    divergences,
    pendingCount: pending.length,
    blockingPendingCount: blockingPending.length,
    warningsPt,
  };
}

/** Retorna verdadeiro quando uma ficha é rascunho legado incompleto (não executável em combate automático). */
export function isIncompleteLegacyDraft(build: Pick<CharacterBuild, "legacyImport">): boolean {
  return Boolean(build.legacyImport?.allowIncompleteChoices);
}
