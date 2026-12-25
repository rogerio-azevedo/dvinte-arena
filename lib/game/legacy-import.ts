import { z } from "zod";
import type {
  AbilityScores,
  CharacterBuild,
  LegacyDivergenceRecord,
  LegacyImportMetadata,
} from "@/lib/rules/types";

/**
 * Contrato comum e reutilizável de importação de fichas legadas (exclusivo GM).
 * Compartilhado entre Baltazar Magiceye (Bruxo/Pactuante/Hellfire/Adepto),
 * Summit Porter (Druida/Metamorfo) e futuras migrações de campanha.
 *
 * Regras invariantes:
 * - Nunca desabilita point-buy para jogadores comuns (exige `authorizedByGm: true` + `sourceCharacterId` + `reasonPt`).
 * - Atributos base legados respeitam o limite oficial 3..18 (aumentos raciais/nível/classe continuam auditados separadamente).
 * - PV histórico e patrimônio histórico acima de WBL só valem mediante autorização explícita do Mestre, com comparação preservada.
 * - Buffs de cena/grupo são mantidos fora de equipamento e desativados por padrão.
 * - Escolhas não observadas no legado permanecem em `pendingConfirmations`, jamais preenchidas silenciosamente.
 */

export const legacyDivergenceSchema = z
  .object({
    field: z.string().trim().min(1).max(60),
    observed: z.string().trim().min(1).max(200),
    calculated: z.string().trim().min(1).max(200),
    resolution: z.enum(["preserved-historical", "corrected-engine", "requires-gm-ruling"]),
    notePt: z.string().trim().min(2).max(400),
  })
  .strict();

export const legacyPendingConfirmationSchema = z
  .object({
    id: z.string().trim().min(1).max(60),
    category: z.enum([
      "class-order",
      "abilities",
      "hp-method",
      "feats",
      "skills",
      "languages",
      "invocations",
      "vestige",
      "equipment",
      "portrait",
      "ruling",
    ]),
    summaryPt: z.string().trim().min(2).max(400),
    candidateNotePt: z.string().trim().max(400).optional(),
    blockingPublish: z.boolean(),
  })
  .strict();

export const legacyHistoricalBuffSchema = z
  .object({
    namePt: z.string().trim().min(1).max(100),
    legacyNotationPt: z.string().trim().min(1).max(200),
    activeByDefault: z.literal(false),
    notePt: z.string().trim().min(2).max(400),
  })
  .strict();

export const legacyImportMetadataSchema = z
  .object({
    schemaVersion: z.literal(1),
    sourceSystem: z.literal("dvinte-legacy"),
    sourceCharacterId: z.string().trim().min(1).max(60),
    sourceLabelPt: z.string().trim().min(2).max(160),
    authorizedByGm: z.boolean(),
    campaignId: z.string().trim().min(1).max(80).optional(),
    playerLabel: z.string().trim().max(60).optional(),
    reasonPt: z.string().trim().min(5).max(400),
    importedAtIso: z.string().trim().max(40).optional(),
    historicalHp: z.number().int().min(1).max(2000).optional(),
    gmApprovedWealthOverrideGp: z.number().min(0).max(5_000_000).optional(),
    observedSnapshot: z
      .object({
        bab: z.number().int().min(0).max(40).optional(),
        ac: z.number().int().min(1).max(100).optional(),
        hp: z.number().int().min(1).max(2000).optional(),
        xpRaw: z.string().trim().max(60).optional(),
        fort: z.number().int().min(-10).max(60).optional(),
        ref: z.number().int().min(-10).max(60).optional(),
        will: z.number().int().min(-10).max(60).optional(),
        wealthGp: z.number().min(0).max(5_000_000).optional(),
      })
      .strict()
      .optional(),
    historicalBuffs: z.array(legacyHistoricalBuffSchema).max(24).optional(),
    legacyAnnotations: z.array(z.string().trim().min(1).max(400)).max(40).optional(),
    divergences: z.array(legacyDivergenceSchema).max(30).optional(),
    pendingConfirmations: z.array(legacyPendingConfirmationSchema).max(40).optional(),
    draftIncomplete: z.boolean().optional(),
  })
  .strict();

/**
 * Valida atributos base em modo `gm-legacy`.
 * Não aceita bypass sem autorização GM explícita nem valores fora de 3..18.
 */
export function validateGmLegacyAbilities(
  baseScores: AbilityScores,
  legacyImport?: LegacyImportMetadata,
): string | null {
  if (!legacyImport || !legacyImport.authorizedByGm) {
    return "Importação com método gm-legacy exige autorização explícita do Mestre (legacyImport.authorizedByGm=true).";
  }
  if (!legacyImport.sourceCharacterId.trim()) {
    return "Importação legada exige sourceCharacterId auditável.";
  }
  if (!legacyImport.reasonPt.trim() || legacyImport.reasonPt.trim().length < 5) {
    return "Importação legada exige justificativa explícita do Mestre.";
  }
  for (const [ab, val] of Object.entries(baseScores)) {
    if (!Number.isInteger(val) || val < 3 || val > 18) {
      return `Atributo base legado inválido (${ab.toUpperCase()}=${String(val)}): deve ficar entre 3 e 18 antes de modificadores raciais/nível/classe.`;
    }
  }
  return null;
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
  legacyImport: LegacyImportMetadata;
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

  if (input.legacyImport.historicalHp !== undefined && input.legacyImport.historicalHp !== input.calculatedHp) {
    pushUnique({
      field: "hp",
      observed: `${input.legacyImport.historicalHp}`,
      calculated: `${input.calculatedHp}`,
      resolution: "preserved-historical",
      notePt: `PV histórico (${input.legacyImport.historicalHp}) preservado por autorização do Mestre (cálculo padrão por média d/2+1 seria ${input.calculatedHp}).`,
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

  if ((input.legacyImport.historicalBuffs?.length ?? 0) > 0) {
    warningsPt.push(
      `${input.legacyImport.historicalBuffs!.length} buff(s) histórico(s) foram separados do inventário e mantidos desativados por padrão.`,
    );
  }

  const pending = input.legacyImport.pendingConfirmations ?? [];
  const blockingPending = pending.filter((p) => p.blockingPublish);
  if (blockingPending.length > 0) {
    warningsPt.push(
      `Existem ${blockingPending.length} pendência(s) bloqueante(s) aguardando confirmação do jogador/Mestre antes da publicação oficial.`,
    );
  }

  const canEnterAutomatedCombat = !input.legacyImport.draftIncomplete;
  if (!canEnterAutomatedCombat) {
    warningsPt.push(
      "Rascunho legado marcado como incompleto (catalog-only/draft): bloqueado de entrar como combatente executável automático até confirmação.",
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
  return Boolean(build.legacyImport?.draftIncomplete);
}
