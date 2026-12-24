import { z } from "zod";
import {
  WORLD_MAP_JOURNEY_KIND_META,
  WORLD_MAP_PIN_STYLE_META,
  WORLD_MAP_ROUTE_TRAVEL_META,
  normalizedCoordSchema,
  resolvePinDisplayLabel,
  worldMapAnchorStatusSchema,
  worldMapPinStyleSchema,
  worldMapPointSchema,
  worldMapRouteTravelTypeSchema,
} from "@/lib/game/gm-campaign/world-map";
import {
  createWorldMapJourneyEventTx,
  createWorldMapRouteTx,
  updateWorldMapJourneyEventTx,
  updateWorldMapRouteTx,
} from "@/lib/server/gm-campaign/world-map-journey-store";
import {
  createWorldMapPinTx,
  getCampaignWorldMapPayload,
  updateWorldMapPinTx,
} from "@/lib/server/gm-campaign/world-map-store";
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
  truncateText,
  type ToolOutcome,
} from "./tools";

const hexColorSchema = z
  .string()
  .trim()
  .regex(/^#[0-9a-fA-F]{6}$/, "Informe uma cor hexadecimal (#RRGGBB).");

/**
 * Tipos de registro de jornada que o Copiloto MCP pode rascunhar no Atlas.
 * Não permite forjar eventos de histórico real do grupo (departure, arrival, discovery, party_move).
 */
export const mcpWorldMapJourneyKindSchema = z.enum([
  "camp",
  "encounter",
  "event",
  "note",
]);

export type McpWorldMapJourneyKind = z.infer<typeof mcpWorldMapJourneyKindSchema>;

export function worldMapEditUrl(
  campaignId: string,
  options?: {
    worldMapId?: string;
    pinId?: string;
    routeId?: string;
    eventId?: string;
  },
): { editUrl: string; absoluteEditUrl: string } {
  const qs = new URLSearchParams();
  if (options?.worldMapId) qs.set("worldMapId", options.worldMapId);
  if (options?.pinId) qs.set("pin", options.pinId);
  if (options?.routeId) qs.set("route", options.routeId);
  if (options?.eventId) qs.set("event", options.eventId);
  const query = qs.toString();
  const editUrl = `/mesa/${campaignId}/mundo${query ? `?${query}` : ""}`;
  return {
    editUrl,
    absoluteEditUrl: `${getCanonicalAppOrigin()}${editUrl}`,
  };
}

function assertSafeTexts(checks: Array<[string, string | null | undefined]>): void {
  for (const [label, value] of checks) {
    if (!value) continue;
    const problem = assertSafeNarrativeString(value, label);
    if (problem) {
      throw new McpDomainValidationError("UNSAFE_TEXT", problem);
    }
  }
}

// =========================================================================
// Schemas Zod estritos — Fatia 3 (Atlas MCP)
// Nenhum schema de escrita aceita visibility, revealScope, status publicado,
// isCurrentRoute, linkedMapVisibleToPlayers ou explorationStatus.
// =========================================================================

export const listWorldMapsInputSchema = z
  .object({
    campaignId: z.uuid("campaignId deve ser um UUID válido."),
    includeArchived: z.boolean().default(false),
  })
  .strict();

export const getWorldMapContextInputSchema = z
  .object({
    campaignId: z.uuid("campaignId deve ser um UUID válido."),
    worldMapId: z.uuid("worldMapId deve ser um UUID válido.").optional(),
    includePins: z.boolean().default(true),
    includeRoutes: z.boolean().default(true),
    includeJourney: z.boolean().default(true),
    includeReferences: z.boolean().default(true),
    includeCatalogs: z.boolean().default(true),
  })
  .strict();

const mcpInlinePrivateLocationSchema = z
  .object({
    name: z.string().trim().min(2).max(100),
    kind: z
      .enum(["region", "settlement", "dungeon", "landmark", "faction-hq", "other"])
      .default("settlement"),
    publicDescription: z.string().max(4000).default(""),
    privateNotes: z.string().max(8000).optional(),
  })
  .strict();

export const createWorldMapPinDraftInputSchema = z
  .object({
    campaignId: z.uuid("campaignId deve ser um UUID válido."),
    worldMapId: z.uuid("worldMapId deve ser um UUID válido."),
    idempotencyKey: idempotencyKeySchema,
    x: normalizedCoordSchema,
    y: normalizedCoordSchema,
    locationId: z.uuid("locationId deve ser um UUID válido.").nullable().optional(),
    createLocation: mcpInlinePrivateLocationSchema.optional(),
    labelOverride: z.string().trim().max(100).nullable().optional(),
    pinStyle: worldMapPinStyleSchema.default("landmark"),
    linkedMapId: z.uuid("linkedMapId deve ser um UUID válido.").nullable().optional(),
    linkedChapterIds: z.array(z.uuid()).max(20).default([]),
    linkedEncounterIds: z.array(z.uuid()).max(20).default([]),
    anchorStatus: worldMapAnchorStatusSchema.default("needs-review"),
    notes: z.string().max(4000).optional(),
  })
  .strict()
  .refine((v) => !(v.locationId && v.createLocation), {
    message: "Informe locationId ou createLocation, não ambos.",
    path: ["locationId"],
  });

export const reviseWorldMapPinDraftInputSchema = z
  .object({
    campaignId: z.uuid("campaignId deve ser um UUID válido."),
    pinId: z.uuid("pinId deve ser um UUID válido."),
    expectedRevision: z
      .number()
      .int()
      .min(1, "expectedRevision é obrigatório para evitar sobrescrever edições manuais."),
    idempotencyKey: idempotencyKeySchema,
    x: normalizedCoordSchema.optional(),
    y: normalizedCoordSchema.optional(),
    locationId: z.uuid("locationId deve ser um UUID válido.").nullable().optional(),
    labelOverride: z.string().trim().max(100).nullable().optional(),
    pinStyle: worldMapPinStyleSchema.optional(),
    linkedMapId: z.uuid("linkedMapId deve ser um UUID válido.").nullable().optional(),
    linkedChapterIds: z.array(z.uuid()).max(20).optional(),
    linkedEncounterIds: z.array(z.uuid()).max(20).optional(),
    anchorStatus: worldMapAnchorStatusSchema.optional(),
    notes: z.string().max(4000).nullable().optional(),
  })
  .strict();

export const createWorldMapRouteDraftInputSchema = z
  .object({
    campaignId: z.uuid("campaignId deve ser um UUID válido."),
    worldMapId: z.uuid("worldMapId deve ser um UUID válido."),
    idempotencyKey: idempotencyKeySchema,
    name: z.string().trim().min(2).max(120),
    fromPinId: z.uuid("fromPinId deve ser um UUID válido.").nullable().optional(),
    toPinId: z.uuid("toPinId deve ser um UUID válido.").nullable().optional(),
    waypoints: z
      .array(worldMapPointSchema)
      .min(2, "Uma rota precisa de ao menos 2 pontos normalizados (0..1).")
      .max(60),
    distanceValue: z
      .number()
      .refine((v) => Number.isFinite(v) && v >= 0 && v <= 100000, {
        message: "Distância fictícia deve ser um número entre 0 e 100000.",
      })
      .nullable()
      .optional(),
    distanceUnit: z.string().trim().max(40).default(""),
    durationDays: z
      .number()
      .refine((v) => Number.isFinite(v) && v >= 0 && v <= 3650, {
        message: "Duração em dias deve estar entre 0 e 3650.",
      })
      .nullable()
      .optional(),
    travelType: worldMapRouteTravelTypeSchema.default("road"),
    color: hexColorSchema.optional(),
    publicNotes: z.string().max(4000).default(""),
    privateHazards: z.string().max(4000).nullable().optional(),
    privateNotes: z.string().max(4000).nullable().optional(),
  })
  .strict();

export const reviseWorldMapRouteDraftInputSchema = z
  .object({
    campaignId: z.uuid("campaignId deve ser um UUID válido."),
    routeId: z.uuid("routeId deve ser um UUID válido."),
    expectedRevision: z
      .number()
      .int()
      .min(1, "expectedRevision é obrigatório para evitar sobrescrever edições manuais."),
    idempotencyKey: idempotencyKeySchema,
    name: z.string().trim().min(2).max(120).optional(),
    fromPinId: z.uuid("fromPinId deve ser um UUID válido.").nullable().optional(),
    toPinId: z.uuid("toPinId deve ser um UUID válido.").nullable().optional(),
    waypoints: z.array(worldMapPointSchema).min(2).max(60).optional(),
    distanceValue: z
      .number()
      .refine((v) => Number.isFinite(v) && v >= 0 && v <= 100000)
      .nullable()
      .optional(),
    distanceUnit: z.string().trim().max(40).optional(),
    durationDays: z
      .number()
      .refine((v) => Number.isFinite(v) && v >= 0 && v <= 3650)
      .nullable()
      .optional(),
    travelType: worldMapRouteTravelTypeSchema.optional(),
    color: hexColorSchema.optional(),
    publicNotes: z.string().max(4000).optional(),
    privateHazards: z.string().max(4000).nullable().optional(),
    privateNotes: z.string().max(4000).nullable().optional(),
  })
  .strict();

export const createWorldMapJourneyDraftInputSchema = z
  .object({
    campaignId: z.uuid("campaignId deve ser um UUID válido."),
    worldMapId: z.uuid("worldMapId deve ser um UUID válido."),
    idempotencyKey: idempotencyKeySchema,
    kind: mcpWorldMapJourneyKindSchema.default("camp"),
    title: z.string().trim().min(2).max(140),
    dayLabel: z.string().trim().max(80).default(""),
    publicSummary: z.string().max(4000).default(""),
    privateNotes: z.string().max(4000).nullable().optional(),
    x: normalizedCoordSchema.nullable().optional(),
    y: normalizedCoordSchema.nullable().optional(),
    routeId: z.uuid("routeId deve ser um UUID válido.").nullable().optional(),
    pinId: z.uuid("pinId deve ser um UUID válido.").nullable().optional(),
    chapterId: z.uuid("chapterId deve ser um UUID válido.").nullable().optional(),
    encounterId: z.uuid("encounterId deve ser um UUID válido.").nullable().optional(),
    sortOrder: z.number().int().min(0).max(100000).optional(),
  })
  .strict();

export const reviseWorldMapJourneyDraftInputSchema = z
  .object({
    campaignId: z.uuid("campaignId deve ser um UUID válido."),
    eventId: z.uuid("eventId deve ser um UUID válido."),
    expectedRevision: z
      .number()
      .int()
      .min(1, "expectedRevision é obrigatório para evitar sobrescrever edições manuais."),
    idempotencyKey: idempotencyKeySchema,
    kind: mcpWorldMapJourneyKindSchema.optional(),
    title: z.string().trim().min(2).max(140).optional(),
    dayLabel: z.string().trim().max(80).optional(),
    publicSummary: z.string().max(4000).optional(),
    privateNotes: z.string().max(4000).nullable().optional(),
    x: normalizedCoordSchema.nullable().optional(),
    y: normalizedCoordSchema.nullable().optional(),
    routeId: z.uuid("routeId deve ser um UUID válido.").nullable().optional(),
    pinId: z.uuid("pinId deve ser um UUID válido.").nullable().optional(),
    chapterId: z.uuid("chapterId deve ser um UUID válido.").nullable().optional(),
    encounterId: z.uuid("encounterId deve ser um UUID válido.").nullable().optional(),
    sortOrder: z.number().int().min(0).max(100000).optional(),
  })
  .strict();

// =========================================================================
// Implementações — Leitura (escopo campaign:world:read)
// =========================================================================

export async function runListWorldMaps(
  principal: VerifiedMcpPrincipal,
  input: z.infer<typeof listWorldMapsInputSchema>,
): Promise<ToolOutcome<Record<string, unknown>>> {
  try {
    const grant = await requireAuthorizedCampaignGrant(
      principal,
      input.campaignId,
      "campaign:world:read",
      "read",
    );

    const payload = await getCampaignWorldMapPayload(principal.userId, grant.campaignId, {
      includeArchived: input.includeArchived,
    });

    const maps = payload.versions.map((v) => ({
      worldMapId: v.id,
      name: v.name,
      description: truncateText(v.description, 240),
      mapScale: v.mapScale ?? "world",
      status: v.status,
      visibility: v.visibility,
      version: v.version,
      revision: v.revision,
      imageWidth: v.imageWidth,
      imageHeight: v.imageHeight,
      fogEnabled: Boolean(v.fogEnabled),
      needsAnchorReview: v.needsAnchorReview,
      pinCount: v.pinCount,
      publicPinCount: v.publicPinCount,
      archivedAt: v.archivedAt,
      updatedAt: v.updatedAt,
      ...worldMapEditUrl(grant.campaignId, { worldMapId: v.id }),
    }));

    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: grant.campaignId,
      action: "mcp.read.list_world_maps",
      origin: principal.origin,
      outcome: "ok",
    });

    return {
      text:
        `Atlas da campanha "${grant.campaignTitle}" (${maps.length} versão(ões)/submapa(s)):\n` +
        (maps.length === 0
          ? "Nenhum mapa-múndi configurado ainda. O mestre precisa subir/configurar a arte do Atlas na UI primeiro."
          : maps
              .map(
                (m) =>
                  `- ${m.name} (v${m.version}, ${m.mapScale}, ${m.status}, ${m.imageWidth}×${m.imageHeight}, ${m.pinCount} pins [${m.publicPinCount} visíveis]) — id: ${m.worldMapId}`,
              )
              .join("\n")),
      structuredContent: {
        ok: true,
        untrustedDataNotice: UNTRUSTED_DATA_NOTICE,
        campaignId: grant.campaignId,
        activeWorldMapId: payload.activeMap?.id ?? null,
        total: maps.length,
        maps,
      },
    };
  } catch (err) {
    const handled = handleToolException(err);
    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: input.campaignId,
      action: "mcp.read.list_world_maps",
      origin: principal.origin,
      outcome: handled.auditOutcome,
      errorCode: handled.errorCode,
    });
    return handled.outcome;
  }
}

export async function runGetWorldMapContext(
  principal: VerifiedMcpPrincipal,
  input: z.infer<typeof getWorldMapContextInputSchema>,
): Promise<ToolOutcome<Record<string, unknown>>> {
  try {
    const grant = await requireAuthorizedCampaignGrant(
      principal,
      input.campaignId,
      "campaign:world:read",
      "read",
    );

    const payload = await getCampaignWorldMapPayload(principal.userId, grant.campaignId, {
      ...(input.worldMapId ? { worldMapId: input.worldMapId } : {}),
    });

    const activeMap = payload.activeMap;
    const locMap = new Map(payload.locations.map((l) => [l.id, l]));

    const pins =
      input.includePins && activeMap
        ? activeMap.pins.map((p) => ({
            pinId: p.id,
            label: resolvePinDisplayLabel(p, locMap),
            labelOverride: p.labelOverride,
            locationId: p.locationId,
            x: p.x,
            y: p.y,
            pinStyle: p.pinStyle,
            visibility: p.visibility,
            revealScope: p.revealScope ?? "gm-secret",
            explorationStatus: p.explorationStatus ?? "unexplored",
            anchorStatus: p.anchorStatus,
            linkedMapId: p.linkedMapId,
            linkedChapterIds: p.linkedChapterIds ?? [],
            linkedEncounterIds: p.linkedEncounterIds ?? [],
            notes: truncateText(p.notes, 300),
            revision: p.revision,
            editableByMcp:
              p.visibility === "gm-secret" && (p.revealScope ?? "gm-secret") === "gm-secret",
          }))
        : [];

    const routes =
      input.includeRoutes && activeMap
        ? (activeMap.routes ?? []).map((r) => ({
            routeId: r.id,
            name: r.name,
            fromPinId: r.fromPinId,
            toPinId: r.toPinId,
            waypoints: r.waypoints,
            distanceValue: r.distanceValue,
            distanceUnit: r.distanceUnit,
            durationDays: r.durationDays,
            travelType: r.travelType,
            status: r.status,
            visibility: r.visibility,
            revealScope: r.revealScope,
            color: r.color,
            publicNotes: truncateText(r.publicNotes, 240),
            privateHazards: truncateText(r.privateHazards, 300),
            privateNotes: truncateText(r.privateNotes, 300),
            isCurrentRoute: r.isCurrentRoute,
            revision: r.revision,
            editableByMcp:
              r.visibility === "gm-secret" &&
              r.revealScope === "gm-secret" &&
              r.status === "draft" &&
              !r.isCurrentRoute,
          }))
        : [];

    const journeyEvents =
      input.includeJourney && activeMap
        ? (activeMap.journeyEvents ?? []).map((ev) => ({
            eventId: ev.id,
            kind: ev.kind,
            title: ev.title,
            dayLabel: ev.dayLabel,
            x: ev.x,
            y: ev.y,
            routeId: ev.routeId,
            pinId: ev.pinId,
            chapterId: ev.chapterId,
            encounterId: ev.encounterId ?? null,
            publicSummary: truncateText(ev.publicSummary, 240),
            privateNotes: truncateText(ev.privateNotes, 300),
            visibility: ev.visibility,
            revealScope: ev.revealScope,
            sortOrder: ev.sortOrder,
            revision: ev.revision,
            editableByMcp: ev.visibility === "gm-secret" && ev.revealScope === "gm-secret",
          }))
        : [];

    const references = input.includeReferences
      ? {
          locations: payload.locations.slice(0, 80).map((l) => ({
            locationId: l.id,
            name: l.name,
            kind: l.kind,
            visibility: l.visibility,
          })),
          chapters: (payload.chapters ?? []).slice(0, 40).map((c) => ({
            chapterId: c.id,
            chapterNumber: c.chapterNumber,
            title: c.title,
            visibility: c.visibility,
          })),
          tacticalMaps: payload.tacticalMaps.slice(0, 50).map((m) => ({
            mapId: m.id,
            title: m.title,
            category: m.category,
            status: m.status,
          })),
          encounters: (payload.encounters ?? []).slice(0, 50).map((e) => ({
            encounterId: e.id,
            title: e.title,
            draftRevision: e.draftRevision,
            publishedVersion: e.publishedVersion,
            unitCount: e.unitCount,
          })),
        }
      : undefined;

    const catalogs = input.includeCatalogs
      ? {
          pinStyles: Object.entries(WORLD_MAP_PIN_STYLE_META).map(([id, m]) => ({
            id,
            label: m.label,
          })),
          travelTypes: Object.entries(WORLD_MAP_ROUTE_TRAVEL_META).map(([id, m]) => ({
            id,
            label: m.label,
            defaultColor: m.defaultColor,
          })),
          mcpJourneyKinds: (["camp", "encounter", "event", "note"] as const).map((id) => ({
            id,
            label: WORLD_MAP_JOURNEY_KIND_META[id].label,
            glyph: WORLD_MAP_JOURNEY_KIND_META[id].glyph,
          })),
          coordinateSystem:
            "Coordenadas normalizadas (x, y) em [0..1] relativas à imagem do mapa: (0,0) = canto superior esquerdo, (1,1) = canto inferior direito. Nunca inferir quilômetros a partir de pixels.",
          visibilityPolicy:
            "Tudo criado via MCP nasce estritamente oculto (gm-secret / draft) e invisível aos jogadores até revelação manual do mestre na UI. Itens já revelados não podem ser revisados via MCP.",
        }
      : undefined;

    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: grant.campaignId,
      action: "mcp.read.get_world_map_context",
      origin: principal.origin,
      resourceId: activeMap?.id ?? null,
      outcome: "ok",
    });

    if (!activeMap) {
      return {
        text: `A campanha "${grant.campaignTitle}" ainda não possui um Atlas configurado.`,
        structuredContent: {
          ok: true,
          untrustedDataNotice: UNTRUSTED_DATA_NOTICE,
          campaignId: grant.campaignId,
          worldMap: null,
          pins: [],
          routes: [],
          journeyEvents: [],
          ...(references ? { references } : {}),
          ...(catalogs ? { catalogs } : {}),
        },
      };
    }

    const links = worldMapEditUrl(grant.campaignId, { worldMapId: activeMap.id });
    return {
      text:
        `Atlas "${activeMap.name}" (v${activeMap.version}, ${activeMap.status}, ${activeMap.imageWidth}×${activeMap.imageHeight}): ` +
        `${pins.length} pin(s), ${routes.length} rota(s), ${journeyEvents.length} registro(s) de jornada/acampamento/encontro.`,
      structuredContent: {
        ok: true,
        untrustedDataNotice: UNTRUSTED_DATA_NOTICE,
        campaignId: grant.campaignId,
        worldMap: {
          worldMapId: activeMap.id,
          name: activeMap.name,
          description: truncateText(activeMap.description, 400),
          mapScale: activeMap.mapScale ?? "world",
          status: activeMap.status,
          visibility: activeMap.visibility,
          version: activeMap.version,
          revision: activeMap.revision,
          imageWidth: activeMap.imageWidth,
          imageHeight: activeMap.imageHeight,
          fogEnabled: Boolean(activeMap.fogEnabled),
          partyState: activeMap.partyState ?? null,
          ...links,
        },
        pins,
        routes,
        journeyEvents,
        ...(references ? { references } : {}),
        ...(catalogs ? { catalogs } : {}),
      },
    };
  } catch (err) {
    const handled = handleToolException(err);
    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: input.campaignId,
      action: "mcp.read.get_world_map_context",
      origin: principal.origin,
      resourceId: input.worldMapId ?? null,
      outcome: handled.auditOutcome,
      errorCode: handled.errorCode,
    });
    return handled.outcome;
  }
}

// =========================================================================
// Implementações — Escrita privada (escopo campaign:world:draft)
// =========================================================================

export async function runCreateWorldMapPinDraft(
  principal: VerifiedMcpPrincipal,
  input: z.infer<typeof createWorldMapPinDraftInputSchema>,
): Promise<ToolOutcome<Record<string, unknown>>> {
  try {
    assertSafeTexts([
      ["labelOverride", input.labelOverride],
      ["notes", input.notes],
      ["createLocation.name", input.createLocation?.name],
      ["createLocation.publicDescription", input.createLocation?.publicDescription],
      ["createLocation.privateNotes", input.createLocation?.privateNotes],
    ]);

    const payloadHash = hashPayload({
      worldMapId: input.worldMapId,
      x: input.x,
      y: input.y,
      locationId: input.locationId ?? null,
      createLocation: input.createLocation ?? null,
      labelOverride: input.labelOverride ?? null,
      pinStyle: input.pinStyle,
      linkedMapId: input.linkedMapId ?? null,
      linkedChapterIds: input.linkedChapterIds,
      linkedEncounterIds: input.linkedEncounterIds,
      anchorStatus: input.anchorStatus,
      notes: input.notes ?? null,
    });

    const writeResult = await runAuthorizedIdempotentWriteTx({
      principal,
      campaignId: input.campaignId,
      requiredScope: "campaign:world:draft",
      operation: "create_world_map_pin_draft",
      auditAction: "mcp.write.create_world_map_pin_draft",
      idempotencyKey: input.idempotencyKey,
      payloadHash,
      execute: async (tx, grant) => {
        const { pin, createdLocation } = await createWorldMapPinTx(
          tx,
          principal.userId,
          grant.campaignId,
          {
            worldMapId: input.worldMapId,
            x: input.x,
            y: input.y,
            locationId: input.locationId ?? null,
            createLocation: input.createLocation
              ? {
                  name: input.createLocation.name,
                  kind: input.createLocation.kind,
                  // Blindagem: local criado via MCP nasce estritamente gm-secret
                  visibility: "gm-secret",
                  publicDescription: input.createLocation.publicDescription,
                  privateNotes: input.createLocation.privateNotes,
                }
              : undefined,
            linkedMapId: input.linkedMapId ?? null,
            linkedMapVisibleToPlayers: false,
            linkedChapterIds: input.linkedChapterIds,
            linkedAssetIds: [],
            linkedEncounterIds: input.linkedEncounterIds,
            childWorldMapId: null,
            labelOverride: input.labelOverride ?? null,
            pinStyle: input.pinStyle,
            // Blindagem: pin nasce estritamente oculto aos jogadores
            visibility: "gm-secret",
            revealScope: "gm-secret",
            revealedToUserIds: [],
            explorationStatus: "unexplored",
            revealRadius: 0.12,
            anchorStatus: input.anchorStatus,
            notes: input.notes,
          },
        );

        const links = worldMapEditUrl(grant.campaignId, {
          worldMapId: pin.worldMapId,
          pinId: pin.id,
        });
        return {
          resourceId: pin.id,
          payload: {
            ok: true,
            visibleToPlayers: false,
            published: false,
            campaignId: grant.campaignId,
            worldMapId: pin.worldMapId,
            pinId: pin.id,
            locationId: pin.locationId,
            createdLocationId: createdLocation?.id ?? null,
            label: pin.labelOverride ?? createdLocation?.name ?? "Ponto em rascunho",
            x: pin.x,
            y: pin.y,
            pinStyle: pin.pinStyle,
            anchorStatus: pin.anchorStatus,
            linkedEncounterIds: pin.linkedEncounterIds ?? [],
            revision: pin.revision,
            ...links,
          },
        };
      },
    });

    const p = writeResult.payload;
    return {
      text:
        `Ponto privado criado no Atlas: "${String(p.label)}" em (${Number(p.x).toFixed(3)}, ${Number(p.y).toFixed(3)}) — ` +
        `rev ${String(p.revision)}, invisível aos jogadores (gm-secret)${writeResult.replay ? " [replay idempotente]" : ""}. ` +
        `Revisar/revelar em: ${String(p.editUrl)}`,
      structuredContent: p,
    };
  } catch (err) {
    const handled = handleToolException(err);
    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: input.campaignId,
      action: "mcp.write.create_world_map_pin_draft",
      origin: principal.origin,
      resourceId: input.worldMapId,
      outcome: handled.auditOutcome,
      errorCode: handled.errorCode,
    });
    return handled.outcome;
  }
}

export async function runReviseWorldMapPinDraft(
  principal: VerifiedMcpPrincipal,
  input: z.infer<typeof reviseWorldMapPinDraftInputSchema>,
): Promise<ToolOutcome<Record<string, unknown>>> {
  try {
    assertSafeTexts([
      ["labelOverride", input.labelOverride],
      ["notes", input.notes],
    ]);

    const payloadHash = hashPayload({
      pinId: input.pinId,
      expectedRevision: input.expectedRevision,
      x: input.x,
      y: input.y,
      locationId: input.locationId,
      labelOverride: input.labelOverride,
      pinStyle: input.pinStyle,
      linkedMapId: input.linkedMapId,
      linkedChapterIds: input.linkedChapterIds,
      linkedEncounterIds: input.linkedEncounterIds,
      anchorStatus: input.anchorStatus,
      notes: input.notes,
    });

    const writeResult = await runAuthorizedIdempotentWriteTx({
      principal,
      campaignId: input.campaignId,
      requiredScope: "campaign:world:draft",
      operation: "revise_world_map_pin_draft",
      auditAction: "mcp.write.revise_world_map_pin_draft",
      idempotencyKey: input.idempotencyKey,
      payloadHash,
      execute: async (tx, grant) => {
        const pin = await updateWorldMapPinTx(
          tx,
          principal.userId,
          grant.campaignId,
          input.pinId,
          {
            expectedRevision: input.expectedRevision,
            ...(input.x !== undefined ? { x: input.x } : {}),
            ...(input.y !== undefined ? { y: input.y } : {}),
            ...(input.locationId !== undefined ? { locationId: input.locationId } : {}),
            ...(input.labelOverride !== undefined ? { labelOverride: input.labelOverride } : {}),
            ...(input.pinStyle !== undefined ? { pinStyle: input.pinStyle } : {}),
            ...(input.linkedMapId !== undefined ? { linkedMapId: input.linkedMapId } : {}),
            ...(input.linkedChapterIds !== undefined
              ? { linkedChapterIds: input.linkedChapterIds }
              : {}),
            ...(input.linkedEncounterIds !== undefined
              ? { linkedEncounterIds: input.linkedEncounterIds }
              : {}),
            ...(input.anchorStatus !== undefined ? { anchorStatus: input.anchorStatus } : {}),
            ...(input.notes !== undefined ? { notes: input.notes } : {}),
          },
          { requireStillGmSecret: true },
        );

        const links = worldMapEditUrl(grant.campaignId, {
          worldMapId: pin.worldMapId,
          pinId: pin.id,
        });
        return {
          resourceId: pin.id,
          payload: {
            ok: true,
            visibleToPlayers: false,
            published: false,
            campaignId: grant.campaignId,
            worldMapId: pin.worldMapId,
            pinId: pin.id,
            locationId: pin.locationId,
            x: pin.x,
            y: pin.y,
            pinStyle: pin.pinStyle,
            anchorStatus: pin.anchorStatus,
            linkedEncounterIds: pin.linkedEncounterIds ?? [],
            revision: pin.revision,
            ...links,
          },
        };
      },
    });

    const p = writeResult.payload;
    return {
      text:
        `Ponto privado atualizado no Atlas (rev ${String(p.revision)}, invisível aos jogadores)` +
        `${writeResult.replay ? " [replay idempotente]" : ""}. Revisar em: ${String(p.editUrl)}`,
      structuredContent: p,
    };
  } catch (err) {
    const handled = handleToolException(err);
    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: input.campaignId,
      action: "mcp.write.revise_world_map_pin_draft",
      origin: principal.origin,
      resourceId: input.pinId,
      outcome: handled.auditOutcome,
      errorCode: handled.errorCode,
    });
    return handled.outcome;
  }
}

export async function runCreateWorldMapRouteDraft(
  principal: VerifiedMcpPrincipal,
  input: z.infer<typeof createWorldMapRouteDraftInputSchema>,
): Promise<ToolOutcome<Record<string, unknown>>> {
  try {
    assertSafeTexts([
      ["name", input.name],
      ["distanceUnit", input.distanceUnit],
      ["publicNotes", input.publicNotes],
      ["privateHazards", input.privateHazards],
      ["privateNotes", input.privateNotes],
    ]);

    const payloadHash = hashPayload({
      worldMapId: input.worldMapId,
      name: input.name,
      fromPinId: input.fromPinId ?? null,
      toPinId: input.toPinId ?? null,
      waypoints: input.waypoints,
      distanceValue: input.distanceValue ?? null,
      distanceUnit: input.distanceUnit,
      durationDays: input.durationDays ?? null,
      travelType: input.travelType,
      color: input.color ?? null,
      publicNotes: input.publicNotes,
      privateHazards: input.privateHazards ?? null,
      privateNotes: input.privateNotes ?? null,
    });

    const writeResult = await runAuthorizedIdempotentWriteTx({
      principal,
      campaignId: input.campaignId,
      requiredScope: "campaign:world:draft",
      operation: "create_world_map_route_draft",
      auditAction: "mcp.write.create_world_map_route_draft",
      idempotencyKey: input.idempotencyKey,
      payloadHash,
      execute: async (tx, grant) => {
        const route = await createWorldMapRouteTx(tx, principal.userId, grant.campaignId, {
          worldMapId: input.worldMapId,
          name: input.name,
          fromPinId: input.fromPinId ?? null,
          toPinId: input.toPinId ?? null,
          waypoints: input.waypoints,
          distanceValue: input.distanceValue ?? null,
          distanceUnit: input.distanceUnit,
          durationDays: input.durationDays ?? null,
          travelType: input.travelType,
          // Blindagem: rota nasce sempre em rascunho privado e não ativa
          status: "draft",
          visibility: "gm-secret",
          revealScope: "gm-secret",
          revealedToUserIds: [],
          color: input.color,
          publicNotes: input.publicNotes,
          privateHazards: input.privateHazards ?? null,
          privateNotes: input.privateNotes ?? null,
          isCurrentRoute: false,
        });

        const links = worldMapEditUrl(grant.campaignId, {
          worldMapId: route.worldMapId,
          routeId: route.id,
        });
        return {
          resourceId: route.id,
          payload: {
            ok: true,
            visibleToPlayers: false,
            published: false,
            campaignId: grant.campaignId,
            worldMapId: route.worldMapId,
            routeId: route.id,
            name: route.name,
            travelType: route.travelType,
            status: route.status,
            waypointCount: route.waypoints.length,
            durationDays: route.durationDays,
            revision: route.revision,
            ...links,
          },
        };
      },
    });

    const p = writeResult.payload;
    return {
      text:
        `Rota em rascunho criada no Atlas: "${String(p.name)}" (${String(p.waypointCount)} pontos, status draft, invisível aos jogadores)` +
        `${writeResult.replay ? " [replay idempotente]" : ""}. Revisar/revelar em: ${String(p.editUrl)}`,
      structuredContent: p,
    };
  } catch (err) {
    const handled = handleToolException(err);
    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: input.campaignId,
      action: "mcp.write.create_world_map_route_draft",
      origin: principal.origin,
      resourceId: input.worldMapId,
      outcome: handled.auditOutcome,
      errorCode: handled.errorCode,
    });
    return handled.outcome;
  }
}

export async function runReviseWorldMapRouteDraft(
  principal: VerifiedMcpPrincipal,
  input: z.infer<typeof reviseWorldMapRouteDraftInputSchema>,
): Promise<ToolOutcome<Record<string, unknown>>> {
  try {
    assertSafeTexts([
      ["name", input.name],
      ["distanceUnit", input.distanceUnit],
      ["publicNotes", input.publicNotes],
      ["privateHazards", input.privateHazards],
      ["privateNotes", input.privateNotes],
    ]);

    const payloadHash = hashPayload({
      routeId: input.routeId,
      expectedRevision: input.expectedRevision,
      name: input.name,
      fromPinId: input.fromPinId,
      toPinId: input.toPinId,
      waypoints: input.waypoints,
      distanceValue: input.distanceValue,
      distanceUnit: input.distanceUnit,
      durationDays: input.durationDays,
      travelType: input.travelType,
      color: input.color,
      publicNotes: input.publicNotes,
      privateHazards: input.privateHazards,
      privateNotes: input.privateNotes,
    });

    const writeResult = await runAuthorizedIdempotentWriteTx({
      principal,
      campaignId: input.campaignId,
      requiredScope: "campaign:world:draft",
      operation: "revise_world_map_route_draft",
      auditAction: "mcp.write.revise_world_map_route_draft",
      idempotencyKey: input.idempotencyKey,
      payloadHash,
      execute: async (tx, grant) => {
        const route = await updateWorldMapRouteTx(
          tx,
          principal.userId,
          grant.campaignId,
          input.routeId,
          {
            expectedRevision: input.expectedRevision,
            ...(input.name !== undefined ? { name: input.name } : {}),
            ...(input.fromPinId !== undefined ? { fromPinId: input.fromPinId } : {}),
            ...(input.toPinId !== undefined ? { toPinId: input.toPinId } : {}),
            ...(input.waypoints !== undefined ? { waypoints: input.waypoints } : {}),
            ...(input.distanceValue !== undefined ? { distanceValue: input.distanceValue } : {}),
            ...(input.distanceUnit !== undefined ? { distanceUnit: input.distanceUnit } : {}),
            ...(input.durationDays !== undefined ? { durationDays: input.durationDays } : {}),
            ...(input.travelType !== undefined ? { travelType: input.travelType } : {}),
            ...(input.color !== undefined ? { color: input.color } : {}),
            ...(input.publicNotes !== undefined ? { publicNotes: input.publicNotes } : {}),
            ...(input.privateHazards !== undefined
              ? { privateHazards: input.privateHazards }
              : {}),
            ...(input.privateNotes !== undefined ? { privateNotes: input.privateNotes } : {}),
          },
          { requireStillDraftSecret: true },
        );

        const links = worldMapEditUrl(grant.campaignId, {
          worldMapId: route.worldMapId,
          routeId: route.id,
        });
        return {
          resourceId: route.id,
          payload: {
            ok: true,
            visibleToPlayers: false,
            published: false,
            campaignId: grant.campaignId,
            worldMapId: route.worldMapId,
            routeId: route.id,
            name: route.name,
            status: route.status,
            waypointCount: route.waypoints.length,
            revision: route.revision,
            ...links,
          },
        };
      },
    });

    const p = writeResult.payload;
    return {
      text:
        `Rota em rascunho atualizada no Atlas: "${String(p.name)}" (rev ${String(p.revision)}, invisível aos jogadores)` +
        `${writeResult.replay ? " [replay idempotente]" : ""}. Revisar em: ${String(p.editUrl)}`,
      structuredContent: p,
    };
  } catch (err) {
    const handled = handleToolException(err);
    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: input.campaignId,
      action: "mcp.write.revise_world_map_route_draft",
      origin: principal.origin,
      resourceId: input.routeId,
      outcome: handled.auditOutcome,
      errorCode: handled.errorCode,
    });
    return handled.outcome;
  }
}

export async function runCreateWorldMapJourneyDraft(
  principal: VerifiedMcpPrincipal,
  input: z.infer<typeof createWorldMapJourneyDraftInputSchema>,
): Promise<ToolOutcome<Record<string, unknown>>> {
  try {
    assertSafeTexts([
      ["title", input.title],
      ["dayLabel", input.dayLabel],
      ["publicSummary", input.publicSummary],
      ["privateNotes", input.privateNotes],
    ]);

    const payloadHash = hashPayload({
      worldMapId: input.worldMapId,
      kind: input.kind,
      title: input.title,
      dayLabel: input.dayLabel,
      publicSummary: input.publicSummary,
      privateNotes: input.privateNotes ?? null,
      x: input.x ?? null,
      y: input.y ?? null,
      routeId: input.routeId ?? null,
      pinId: input.pinId ?? null,
      chapterId: input.chapterId ?? null,
      encounterId: input.encounterId ?? null,
      sortOrder: input.sortOrder ?? null,
    });

    const writeResult = await runAuthorizedIdempotentWriteTx({
      principal,
      campaignId: input.campaignId,
      requiredScope: "campaign:world:draft",
      operation: "create_world_map_journey_draft",
      auditAction: "mcp.write.create_world_map_journey_draft",
      idempotencyKey: input.idempotencyKey,
      payloadHash,
      execute: async (tx, grant) => {
        const ev = await createWorldMapJourneyEventTx(
          tx,
          principal.userId,
          grant.campaignId,
          {
            worldMapId: input.worldMapId,
            routeId: input.routeId ?? null,
            pinId: input.pinId ?? null,
            chapterId: input.chapterId ?? null,
            encounterId: input.encounterId ?? null,
            kind: input.kind,
            title: input.title,
            dayLabel: input.dayLabel,
            publicSummary: input.publicSummary,
            privateNotes: input.privateNotes ?? null,
            x: input.x ?? null,
            y: input.y ?? null,
            // Blindagem: acampamento/encontro/evento nasce estritamente oculto
            visibility: "gm-secret",
            revealScope: "gm-secret",
            revealedToUserIds: [],
            sortOrder: input.sortOrder,
          },
        );

        const links = worldMapEditUrl(grant.campaignId, {
          worldMapId: ev.worldMapId,
          eventId: ev.id,
        });
        return {
          resourceId: ev.id,
          payload: {
            ok: true,
            visibleToPlayers: false,
            published: false,
            campaignId: grant.campaignId,
            worldMapId: ev.worldMapId,
            eventId: ev.id,
            kind: ev.kind,
            title: ev.title,
            dayLabel: ev.dayLabel,
            x: ev.x,
            y: ev.y,
            routeId: ev.routeId,
            pinId: ev.pinId,
            encounterId: ev.encounterId ?? null,
            revision: ev.revision,
            ...links,
          },
        };
      },
    });

    const p = writeResult.payload;
    const kindLabel =
      WORLD_MAP_JOURNEY_KIND_META[p.kind as McpWorldMapJourneyKind]?.label ?? String(p.kind);
    return {
      text:
        `${kindLabel} privado criado no Atlas: "${String(p.title)}" (rev ${String(p.revision)}, invisível aos jogadores)` +
        `${writeResult.replay ? " [replay idempotente]" : ""}. Revisar/revelar em: ${String(p.editUrl)}`,
      structuredContent: p,
    };
  } catch (err) {
    const handled = handleToolException(err);
    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: input.campaignId,
      action: "mcp.write.create_world_map_journey_draft",
      origin: principal.origin,
      resourceId: input.worldMapId,
      outcome: handled.auditOutcome,
      errorCode: handled.errorCode,
    });
    return handled.outcome;
  }
}

export async function runReviseWorldMapJourneyDraft(
  principal: VerifiedMcpPrincipal,
  input: z.infer<typeof reviseWorldMapJourneyDraftInputSchema>,
): Promise<ToolOutcome<Record<string, unknown>>> {
  try {
    assertSafeTexts([
      ["title", input.title],
      ["dayLabel", input.dayLabel],
      ["publicSummary", input.publicSummary],
      ["privateNotes", input.privateNotes],
    ]);

    const payloadHash = hashPayload({
      eventId: input.eventId,
      expectedRevision: input.expectedRevision,
      kind: input.kind,
      title: input.title,
      dayLabel: input.dayLabel,
      publicSummary: input.publicSummary,
      privateNotes: input.privateNotes,
      x: input.x,
      y: input.y,
      routeId: input.routeId,
      pinId: input.pinId,
      chapterId: input.chapterId,
      encounterId: input.encounterId,
      sortOrder: input.sortOrder,
    });

    const writeResult = await runAuthorizedIdempotentWriteTx({
      principal,
      campaignId: input.campaignId,
      requiredScope: "campaign:world:draft",
      operation: "revise_world_map_journey_draft",
      auditAction: "mcp.write.revise_world_map_journey_draft",
      idempotencyKey: input.idempotencyKey,
      payloadHash,
      execute: async (tx, grant) => {
        const ev = await updateWorldMapJourneyEventTx(
          tx,
          principal.userId,
          grant.campaignId,
          input.eventId,
          {
            expectedRevision: input.expectedRevision,
            ...(input.kind !== undefined ? { kind: input.kind } : {}),
            ...(input.title !== undefined ? { title: input.title } : {}),
            ...(input.dayLabel !== undefined ? { dayLabel: input.dayLabel } : {}),
            ...(input.publicSummary !== undefined ? { publicSummary: input.publicSummary } : {}),
            ...(input.privateNotes !== undefined ? { privateNotes: input.privateNotes } : {}),
            ...(input.x !== undefined ? { x: input.x } : {}),
            ...(input.y !== undefined ? { y: input.y } : {}),
            ...(input.routeId !== undefined ? { routeId: input.routeId } : {}),
            ...(input.pinId !== undefined ? { pinId: input.pinId } : {}),
            ...(input.chapterId !== undefined ? { chapterId: input.chapterId } : {}),
            ...(input.encounterId !== undefined ? { encounterId: input.encounterId } : {}),
            ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
          },
          { requireStillGmSecret: true },
        );

        const links = worldMapEditUrl(grant.campaignId, {
          worldMapId: ev.worldMapId,
          eventId: ev.id,
        });
        return {
          resourceId: ev.id,
          payload: {
            ok: true,
            visibleToPlayers: false,
            published: false,
            campaignId: grant.campaignId,
            worldMapId: ev.worldMapId,
            eventId: ev.id,
            kind: ev.kind,
            title: ev.title,
            encounterId: ev.encounterId ?? null,
            revision: ev.revision,
            ...links,
          },
        };
      },
    });

    const p = writeResult.payload;
    return {
      text:
        `Registro privado da jornada atualizado no Atlas: "${String(p.title)}" (rev ${String(p.revision)}, invisível aos jogadores)` +
        `${writeResult.replay ? " [replay idempotente]" : ""}. Revisar em: ${String(p.editUrl)}`,
      structuredContent: p,
    };
  } catch (err) {
    const handled = handleToolException(err);
    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: input.campaignId,
      action: "mcp.write.revise_world_map_journey_draft",
      origin: principal.origin,
      resourceId: input.eventId,
      outcome: handled.auditOutcome,
      errorCode: handled.errorCode,
    });
    return handled.outcome;
  }
}
