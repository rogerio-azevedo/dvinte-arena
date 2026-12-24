import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db/client";
import { gmEncounter } from "@/lib/db/schema";
import { summarizeEncounterUnit } from "@/lib/game/gm-campaign/creatures";
import { encounterDraftSchema } from "@/lib/game/gm-campaign/schemas";
import {
  buildGmEncounterDryRunTx,
  saveGmEncounterDraftTx,
} from "@/lib/server/gm-campaign/store";
import { assertSafeNarrativeString } from "./character-build";
import { getCanonicalAppOrigin } from "./config";
import {
  requireAuthorizedCampaignGrant,
  runAuthorizedIdempotentWriteTx,
  writeCopilotAuditLog,
  type VerifiedMcpPrincipal,
} from "./grants";
import {
  McpDomainValidationError,
  UNTRUSTED_DATA_NOTICE,
  handleToolException,
  hashPayload,
  idempotencyKeySchema,
  type ToolOutcome,
} from "./tools";

export function encounterEditUrl(campaignId: string, encounterId: string): {
  editUrl: string;
  absoluteEditUrl: string;
} {
  const editUrl = `/mesa/${campaignId}?section=encounters&encounterId=${encounterId}`;
  return {
    editUrl,
    absoluteEditUrl: `${getCanonicalAppOrigin()}${editUrl}`,
  };
}

function assertSafeEncounterDraftStrings(draft: z.infer<typeof encounterDraftSchema>): void {
  const checks: Array<[string, string | undefined]> = [
    ["draft.title", draft.title],
    ["draft.objective", draft.objective],
    ["draft.publicDescription", draft.publicDescription],
    ["draft.privateNotes", draft.privateNotes],
  ];
  for (const [label, value] of checks) {
    if (!value) continue;
    const problem = assertSafeNarrativeString(value, label);
    if (problem) {
      throw new McpDomainValidationError("UNSAFE_TEXT", problem);
    }
  }
  for (const unit of draft.units) {
    const labelErr = assertSafeNarrativeString(unit.label, `unit(${unit.unitId}).label`);
    if (labelErr) throw new McpDomainValidationError("UNSAFE_TEXT", labelErr);
    if (unit.privateNotes) {
      const noteErr = assertSafeNarrativeString(
        unit.privateNotes,
        `unit(${unit.unitId}).privateNotes`,
      );
      if (noteErr) throw new McpDomainValidationError("UNSAFE_TEXT", noteErr);
    }
  }
}

// =========================================================================
// Schemas Zod — Fatia D (encontros em rascunho + dry-run sem publicação)
// =========================================================================

export const listCampaignEncountersInputSchema = z
  .object({
    campaignId: z.uuid("campaignId deve ser um UUID válido."),
  })
  .strict();

export const dryRunEncounterInputSchema = z
  .object({
    campaignId: z.uuid("campaignId deve ser um UUID válido."),
    encounterId: z.uuid("encounterId deve ser um UUID válido.").optional(),
    draft: encounterDraftSchema.optional(),
    simulatedPartyLevel: z.number().int().min(1).max(20).optional(),
    simulatedPartySize: z.number().int().min(1).max(6).optional(),
  })
  .strict()
  .refine((v) => Boolean(v.encounterId || v.draft), {
    message: 'Informe "encounterId" ou "draft" para simular o encontro.',
  });

export const createEncounterDraftInputSchema = z
  .object({
    campaignId: z.uuid("campaignId deve ser um UUID válido."),
    idempotencyKey: idempotencyKeySchema,
    draft: encounterDraftSchema,
    simulatedPartyLevel: z.number().int().min(1).max(20).optional(),
    simulatedPartySize: z.number().int().min(1).max(6).optional(),
  })
  .strict();

export const reviseEncounterDraftInputSchema = z
  .object({
    campaignId: z.uuid("campaignId deve ser um UUID válido."),
    encounterId: z.uuid("encounterId deve ser um UUID válido."),
    expectedDraftRevision: z
      .number()
      .int()
      .min(1, "expectedDraftRevision é obrigatório para evitar sobrescrever edições manuais."),
    idempotencyKey: idempotencyKeySchema,
    draft: encounterDraftSchema,
    simulatedPartyLevel: z.number().int().min(1).max(20).optional(),
    simulatedPartySize: z.number().int().min(1).max(6).optional(),
  })
  .strict();

// =========================================================================
// Implementações — Fatia D
// =========================================================================

export async function runListCampaignEncounters(
  principal: VerifiedMcpPrincipal,
  input: z.infer<typeof listCampaignEncountersInputSchema>,
): Promise<ToolOutcome<Record<string, unknown>>> {
  try {
    const grant = await requireAuthorizedCampaignGrant(
      principal,
      input.campaignId,
      "campaign:read",
      "read",
    );

    const rows = await db
      .select()
      .from(gmEncounter)
      .where(eq(gmEncounter.campaignId, grant.campaignId))
      .orderBy(desc(gmEncounter.updatedAt));

    const encounters = rows.map((row) => ({
      encounterId: row.id,
      title: row.title,
      draftRevision: row.draftRevision,
      publishedVersion: row.latestRevisionNumber,
      unitCount: row.draft.units.length,
      mapRef: row.draft.mapRef ?? { kind: "preset", presetId: row.draft.mapPresetId },
      aiDifficulty: row.draft.aiDifficulty,
      updatedAt: row.updatedAt.toISOString(),
      ...encounterEditUrl(grant.campaignId, row.id),
    }));

    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: grant.campaignId,
      action: "mcp.read.list_campaign_encounters",
      origin: principal.origin,
      outcome: "ok",
    });

    return {
      text:
        `Encontros de "${grant.campaignTitle}" (${encounters.length}):\n` +
        (encounters.length === 0
          ? "Nenhum encontro criado ainda."
          : encounters
              .map(
                (e) =>
                  `- ${e.title} · ${e.unitCount} unidade(s) · rascunho rev ${e.draftRevision} · publicado v${e.publishedVersion}`,
              )
              .join("\n")),
      structuredContent: {
        ok: true,
        untrustedDataNotice: UNTRUSTED_DATA_NOTICE,
        campaignId: grant.campaignId,
        total: encounters.length,
        encounters,
      },
    };
  } catch (err) {
    const handled = handleToolException(err);
    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: input.campaignId,
      action: "mcp.read.list_campaign_encounters",
      origin: principal.origin,
      outcome: handled.auditOutcome,
      errorCode: handled.errorCode,
    });
    return handled.outcome;
  }
}

export async function runDryRunEncounter(
  principal: VerifiedMcpPrincipal,
  input: z.infer<typeof dryRunEncounterInputSchema>,
): Promise<ToolOutcome<Record<string, unknown>>> {
  try {
    const grant = await requireAuthorizedCampaignGrant(
      principal,
      input.campaignId,
      "campaign:read",
      "read",
    );

    if (input.draft) {
      assertSafeEncounterDraftStrings(input.draft);
    }

    const dry = await db.transaction((tx) =>
      buildGmEncounterDryRunTx(tx, principal.userId, grant.campaignId, {
        encounterId: input.encounterId,
        draft: input.draft,
        simulatedPartyLevel: input.simulatedPartyLevel,
        simulatedPartySize: input.simulatedPartySize,
      }),
    );

    const draftUnits = input.draft?.units ?? dry.run.hiddenUnits;
    const unitSummaries = (input.draft?.units ?? []).map((u) => ({
      unitId: u.unitId,
      team: u.team,
      control: u.control,
      hidden: Boolean(u.hidden),
      wave: u.wave ?? 1,
      position: u.position,
      ...summarizeEncounterUnit(u, dry.creatures),
    }));

    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: grant.campaignId,
      action: "mcp.read.dry_run_encounter",
      origin: principal.origin,
      resourceId: input.encounterId ?? null,
      outcome: "ok",
    });

    const d = dry.difficulty;
    return {
      text:
        `Ensaio (dry-run, sem gravação) "${dry.run.title}" — ${d.ratingLabel} ` +
        `(NE visível: ${d.visibleEl ?? "?"} / NE total: ${d.totalEl ?? "?"} vs grupo nv ${d.averagePartyLevel} com ${d.partyCount} heróis${dry.simulatedParty ? " simulados" : ""}).\n` +
        `Combatentes instanciados: ${dry.run.combat.combatants.length} (+ ${dry.run.hiddenUnits.length} oculto(s)).`,
      structuredContent: {
        ok: true,
        persisted: false,
        published: false,
        campaignId: grant.campaignId,
        title: dry.run.title,
        mapDimensions: dry.mapDimensions,
        simulatedParty: dry.simulatedParty,
        difficulty: d,
        instantiatedCombatants: dry.run.combat.combatants.map((c) => ({
          id: c.id,
          name: c.name,
          team: c.team,
          maxHp: c.maxHp,
          cr: c.cr,
          position: c.position,
          hasOwner: Boolean(c.ownerId),
        })),
        hiddenUnitsCount: dry.run.hiddenUnits.length,
        ...(unitSummaries.length > 0 ? { unitSummaries } : { draftUnitCount: draftUnits.length }),
      },
    };
  } catch (err) {
    const handled = handleToolException(err);
    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: input.campaignId,
      action: "mcp.read.dry_run_encounter",
      origin: principal.origin,
      resourceId: input.encounterId ?? null,
      outcome: handled.auditOutcome,
      errorCode: handled.errorCode,
    });
    return handled.outcome;
  }
}

export async function runCreateEncounterDraft(
  principal: VerifiedMcpPrincipal,
  input: z.infer<typeof createEncounterDraftInputSchema>,
): Promise<ToolOutcome<Record<string, unknown>>> {
  try {
    const payloadHash = hashPayload({
      campaignId: input.campaignId,
      draft: input.draft,
      simulatedPartyLevel: input.simulatedPartyLevel,
      simulatedPartySize: input.simulatedPartySize,
    });

    const txResult = await runAuthorizedIdempotentWriteTx<Record<string, unknown>>({
      principal,
      campaignId: input.campaignId,
      requiredScope: "campaign:encounter:draft",
      operation: "create_encounter_draft",
      auditAction: "mcp.write.create_encounter_draft",
      idempotencyKey: input.idempotencyKey,
      payloadHash,
      execute: async (tx, grant) => {
        assertSafeEncounterDraftStrings(input.draft);

        // Salva SOMENTE rascunho (nunca publica automaticamente!)
        const saved = await saveGmEncounterDraftTx(
          tx,
          principal.userId,
          grant.campaignId,
          input.draft,
        );

        // Executa dry-run dentro da transação para validar instanciação + ND/NE reais
        const dry = await buildGmEncounterDryRunTx(tx, principal.userId, grant.campaignId, {
          encounterId: saved.id,
          draft: saved.draft,
          simulatedPartyLevel: input.simulatedPartyLevel,
          simulatedPartySize: input.simulatedPartySize,
        });

        const unitSummaries = saved.draft.units.map((u) => ({
          unitId: u.unitId,
          team: u.team,
          control: u.control,
          hidden: Boolean(u.hidden),
          wave: u.wave ?? 1,
          position: u.position,
          ...summarizeEncounterUnit(u, dry.creatures),
        }));

        const links = encounterEditUrl(grant.campaignId, saved.id);
        return {
          resourceId: saved.id,
          payload: {
            ok: true,
            campaignId: grant.campaignId,
            encounterId: saved.id,
            title: saved.title,
            draftRevision: saved.draftRevision,
            published: false,
            publishedVersion: saved.latestRevisionNumber,
            mapDimensions: dry.mapDimensions,
            simulatedParty: dry.simulatedParty,
            difficulty: dry.difficulty,
            unitSummaries,
            ...links,
            idempotentReplay: false,
          },
        };
      },
    });

    const p = txResult.payload;
    const d = p.difficulty as { ratingLabel: string; totalEl: number | null };
    return {
      text:
        `Rascunho de encontro "${String(p.title)}" ${txResult.replay ? "(replay idempotente)" : "criado"} ` +
        `(id: ${String(p.encounterId)}, rev: ${String(p.draftRevision)}, não publicado · ${d.ratingLabel}, NE ${d.totalEl ?? "?"}).\n` +
        `Abrir no Preparador de Encontros: ${String(p.absoluteEditUrl)}`,
      structuredContent: p,
    };
  } catch (err) {
    const handled = handleToolException(err);
    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: input.campaignId,
      action: "mcp.write.create_encounter_draft",
      origin: principal.origin,
      outcome: handled.auditOutcome,
      errorCode: handled.errorCode,
    });
    return handled.outcome;
  }
}

export async function runReviseEncounterDraft(
  principal: VerifiedMcpPrincipal,
  input: z.infer<typeof reviseEncounterDraftInputSchema>,
): Promise<ToolOutcome<Record<string, unknown>>> {
  try {
    const payloadHash = hashPayload({
      campaignId: input.campaignId,
      encounterId: input.encounterId,
      expectedDraftRevision: input.expectedDraftRevision,
      draft: input.draft,
      simulatedPartyLevel: input.simulatedPartyLevel,
      simulatedPartySize: input.simulatedPartySize,
    });

    const txResult = await runAuthorizedIdempotentWriteTx<Record<string, unknown>>({
      principal,
      campaignId: input.campaignId,
      requiredScope: "campaign:encounter:draft",
      operation: "revise_encounter_draft",
      auditAction: "mcp.write.revise_encounter_draft",
      idempotencyKey: input.idempotencyKey,
      payloadHash,
      execute: async (tx, grant) => {
        assertSafeEncounterDraftStrings(input.draft);

        const saved = await saveGmEncounterDraftTx(
          tx,
          principal.userId,
          grant.campaignId,
          input.draft,
          input.encounterId,
          {
            expectedDraftRevision: input.expectedDraftRevision,
            requireExpectedDraftRevision: true,
          },
        );

        const dry = await buildGmEncounterDryRunTx(tx, principal.userId, grant.campaignId, {
          encounterId: saved.id,
          draft: saved.draft,
          simulatedPartyLevel: input.simulatedPartyLevel,
          simulatedPartySize: input.simulatedPartySize,
        });

        const unitSummaries = saved.draft.units.map((u) => ({
          unitId: u.unitId,
          team: u.team,
          control: u.control,
          hidden: Boolean(u.hidden),
          wave: u.wave ?? 1,
          position: u.position,
          ...summarizeEncounterUnit(u, dry.creatures),
        }));

        const links = encounterEditUrl(grant.campaignId, saved.id);
        return {
          resourceId: saved.id,
          payload: {
            ok: true,
            campaignId: grant.campaignId,
            encounterId: saved.id,
            title: saved.title,
            previousDraftRevision: input.expectedDraftRevision,
            draftRevision: saved.draftRevision,
            publishedVersion: saved.latestRevisionNumber,
            mapDimensions: dry.mapDimensions,
            simulatedParty: dry.simulatedParty,
            difficulty: dry.difficulty,
            unitSummaries,
            ...links,
            idempotentReplay: false,
          },
        };
      },
    });

    const p = txResult.payload;
    return {
      text:
        `Rascunho de encontro "${String(p.title)}" ${txResult.replay ? "(replay idempotente)" : "atualizado"} ` +
        `para rev ${String(p.draftRevision)} (revisões publicadas permanecem intactas).\n` +
        `Abrir no Preparador de Encontros: ${String(p.absoluteEditUrl)}`,
      structuredContent: p,
    };
  } catch (err) {
    const handled = handleToolException(err);
    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: input.campaignId,
      action: "mcp.write.revise_encounter_draft",
      origin: principal.origin,
      resourceId: input.encounterId,
      outcome: handled.auditOutcome,
      errorCode: handled.errorCode,
    });
    return handled.outcome;
  }
}
