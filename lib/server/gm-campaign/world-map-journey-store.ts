import { randomUUID } from "node:crypto";
import { and, eq, ne, sql } from "drizzle-orm";
import type { z } from "zod";
import {
  gmChapter,
  gmLocation,
  gmWorldMap,
  gmWorldMapJourneyEvent,
  gmWorldMapPartyState,
  gmWorldMapPin,
  gmWorldMapRoute,
} from "@/lib/db/schema";
import {
  WORLD_MAP_ROUTE_TRAVEL_META,
  normalizeVisibilityForRevealScope,
  resolveEffectiveRevealScope,
  type GmWorldMapJourneyEvent,
  type GmWorldMapPartyState,
  type GmWorldMapPin,
  type GmWorldMapRoute,
  type worldMapJourneyEventCreateSchema,
  type worldMapJourneyEventPatchSchema,
  type worldMapPartyStateUpsertSchema,
  type worldMapPinRevealSchema,
  type worldMapRouteCreateSchema,
  type worldMapRoutePatchSchema,
} from "@/lib/game/gm-campaign/world-map";
import { GmCampaignError } from "./errors";
import {
  assertCampaignEncounter,
  assertCampaignMemberUserIds,
  requireGm,
  rowToJourneyEvent,
  rowToPartyState,
  rowToPin,
  rowToRoute,
  withWorldMapTx,
  type WorldMapTx,
} from "./world-map-store";

async function assertCampaignWorldMap(
  tx: WorldMapTx,
  campaignId: string,
  worldMapId: string,
) {
  const [wm] = await tx
    .select({ id: gmWorldMap.id, archivedAt: gmWorldMap.archivedAt })
    .from(gmWorldMap)
    .where(and(eq(gmWorldMap.id, worldMapId), eq(gmWorldMap.campaignId, campaignId)));
  if (!wm || wm.archivedAt !== null) {
    throw new GmCampaignError("Mapa-múndi não encontrado nesta campanha.", 404);
  }
  return wm;
}

async function assertWorldMapPin(
  tx: WorldMapTx,
  campaignId: string,
  worldMapId: string,
  pinId: string,
) {
  const [pin] = await tx
    .select()
    .from(gmWorldMapPin)
    .where(
      and(
        eq(gmWorldMapPin.id, pinId),
        eq(gmWorldMapPin.campaignId, campaignId),
        eq(gmWorldMapPin.worldMapId, worldMapId),
      ),
    );
  if (!pin || pin.archivedAt !== null) {
    throw new GmCampaignError("Ponto não encontrado nesta versão do mapa.", 404);
  }
  return pin;
}

async function assertWorldMapRoute(
  tx: WorldMapTx,
  campaignId: string,
  worldMapId: string,
  routeId: string,
) {
  const [route] = await tx
    .select({ id: gmWorldMapRoute.id, archivedAt: gmWorldMapRoute.archivedAt })
    .from(gmWorldMapRoute)
    .where(
      and(
        eq(gmWorldMapRoute.id, routeId),
        eq(gmWorldMapRoute.campaignId, campaignId),
        eq(gmWorldMapRoute.worldMapId, worldMapId),
      ),
    );
  if (!route || route.archivedAt !== null) {
    throw new GmCampaignError("Rota não encontrada nesta versão do mapa.", 404);
  }
  return route;
}

async function assertCampaignChapter(
  tx: WorldMapTx,
  campaignId: string,
  chapterId: string,
) {
  const [ch] = await tx
    .select({ id: gmChapter.id, archivedAt: gmChapter.archivedAt })
    .from(gmChapter)
    .where(and(eq(gmChapter.id, chapterId), eq(gmChapter.campaignId, campaignId)));
  if (!ch || ch.archivedAt !== null) {
    throw new GmCampaignError("Capítulo não encontrado nesta campanha.", 404);
  }
  return ch;
}

// =========================================================================
// Revelação explícita de local / pin (nunca por hover ou zoom)
// =========================================================================

export async function revealWorldMapPin(
  userId: string,
  campaignId: string,
  pinId: string,
  input: z.infer<typeof worldMapPinRevealSchema>,
): Promise<{ pin: GmWorldMapPin; journeyEvent: GmWorldMapJourneyEvent | null }> {
  return withWorldMapTx(async (tx) => {
    await requireGm(tx, campaignId, userId);

    const [existing] = await tx
      .select()
      .from(gmWorldMapPin)
      .where(and(eq(gmWorldMapPin.id, pinId), eq(gmWorldMapPin.campaignId, campaignId)))
      .for("update");
    if (!existing || existing.archivedAt !== null) {
      throw new GmCampaignError("Ponto do mapa não encontrado.", 404);
    }
    if (existing.revision !== input.expectedRevision) {
      throw new GmCampaignError(
        "Este ponto foi modificado em outra aba. Recarregue antes de revelar.",
        409,
        existing.revision,
      );
    }

    const { revealScope, visibility } = normalizeVisibilityForRevealScope(
      input.revealScope,
      undefined,
    );
    const revealedToUserIds =
      revealScope === "members"
        ? await assertCampaignMemberUserIds(tx, campaignId, input.revealedToUserIds)
        : [];
    if (revealScope === "members" && revealedToUserIds.length === 0) {
      throw new GmCampaignError(
        "Selecione ao menos um membro da campanha para revelar este local.",
        400,
      );
    }

    const now = new Date();
    const nextStatus =
      input.explorationStatus ??
      (revealScope === "gm-secret"
        ? existing.explorationStatus
        : existing.explorationStatus === "unexplored"
          ? "discovered"
          : existing.explorationStatus);

    let nextDiscoveredAt = existing.discoveredAt;
    let nextVisitedAt = existing.visitedAt;
    if (nextStatus === "unexplored") {
      nextDiscoveredAt = null;
      nextVisitedAt = null;
    } else if (nextStatus === "discovered") {
      nextDiscoveredAt = existing.discoveredAt ?? now;
      nextVisitedAt = null;
    } else if (nextStatus === "visited") {
      nextDiscoveredAt = existing.discoveredAt ?? now;
      nextVisitedAt = existing.visitedAt ?? now;
    }

    await tx
      .update(gmWorldMapPin)
      .set({
        visibility,
        revealScope,
        revealedToUserIds,
        explorationStatus: nextStatus,
        ...(input.revealRadius !== undefined ? { revealRadius: input.revealRadius } : {}),
        discoveredAt: nextDiscoveredAt,
        visitedAt: nextVisitedAt,
        revision: existing.revision + 1,
        updatedAt: now,
      })
      .where(eq(gmWorldMapPin.id, pinId));

    let locationName: string | null = null;
    if (existing.locationId) {
      const [loc] = await tx
        .select()
        .from(gmLocation)
        .where(
          and(eq(gmLocation.id, existing.locationId), eq(gmLocation.campaignId, campaignId)),
        )
        .for("update");
      if (loc && loc.archivedAt === null) {
        locationName = loc.name;
        if (input.alsoPublishLocation && revealScope !== "gm-secret" && loc.visibility !== "public") {
          await tx
            .update(gmLocation)
            .set({ visibility: "public", revision: loc.revision + 1, updatedAt: now })
            .where(eq(gmLocation.id, loc.id));
        }
      }
    }

    let journeyEvent: GmWorldMapJourneyEvent | null = null;
    if (input.recordDiscoveryEvent && revealScope !== "gm-secret") {
      const displayName = existing.labelOverride?.trim() || locationName || "Local desconhecido";
      const evId = randomUUID();
      const [maxSort] = await tx
        .select({
          maxOrder: sql<number>`coalesce(max(${gmWorldMapJourneyEvent.sortOrder}), 0)`,
        })
        .from(gmWorldMapJourneyEvent)
        .where(
          and(
            eq(gmWorldMapJourneyEvent.campaignId, campaignId),
            eq(gmWorldMapJourneyEvent.worldMapId, existing.worldMapId),
          ),
        );
      await tx.insert(gmWorldMapJourneyEvent).values({
        id: evId,
        campaignId,
        worldMapId: existing.worldMapId,
        routeId: null,
        pinId: existing.id,
        chapterId: null,
        kind: nextStatus === "visited" ? "arrival" : "discovery",
        title:
          nextStatus === "visited"
            ? `Chegada em ${displayName}`
            : `Descoberta: ${displayName}`,
        dayLabel: input.dayLabel.trim(),
        publicSummary:
          nextStatus === "visited"
            ? `O grupo visitou ${displayName}.`
            : `${displayName} foi revelado no mapa da campanha.`,
        privateNotes: null,
        x: existing.x,
        y: existing.y,
        visibility,
        revealScope,
        revealedToUserIds,
        sortOrder: Number(maxSort?.maxOrder ?? 0) + 1,
        occurredAt: now,
        revision: 1,
        createdAt: now,
        updatedAt: now,
      });
      const [createdEv] = await tx
        .select()
        .from(gmWorldMapJourneyEvent)
        .where(eq(gmWorldMapJourneyEvent.id, evId));
      journeyEvent = rowToJourneyEvent(createdEv!);
    }

    const [updatedPin] = await tx
      .select()
      .from(gmWorldMapPin)
      .where(eq(gmWorldMapPin.id, pinId));
    return {
      pin: rowToPin(updatedPin!),
      journeyEvent,
    };
  });
}

// =========================================================================
// Rotas de viagem editáveis (distância fictícia, duração em dias, perigos privados)
// =========================================================================

export async function createWorldMapRouteTx(
  tx: WorldMapTx,
  userId: string,
  campaignId: string,
  input: z.infer<typeof worldMapRouteCreateSchema>,
): Promise<GmWorldMapRoute> {
  await requireGm(tx, campaignId, userId);
  await assertCampaignWorldMap(tx, campaignId, input.worldMapId);

  if (input.fromPinId) {
    await assertWorldMapPin(tx, campaignId, input.worldMapId, input.fromPinId);
  }
  if (input.toPinId) {
    await assertWorldMapPin(tx, campaignId, input.worldMapId, input.toPinId);
  }

  const { revealScope, visibility } = normalizeVisibilityForRevealScope(
    input.revealScope,
    input.visibility,
  );
  const revealedToUserIds =
    revealScope === "members"
      ? await assertCampaignMemberUserIds(tx, campaignId, input.revealedToUserIds)
      : [];

  const now = new Date();
  const id = randomUUID();

  if (input.isCurrentRoute) {
    await tx
      .update(gmWorldMapRoute)
      .set({
        isCurrentRoute: false,
        revision: sql`${gmWorldMapRoute.revision} + 1`,
        updatedAt: now,
      })
      .where(
        and(
          eq(gmWorldMapRoute.campaignId, campaignId),
          eq(gmWorldMapRoute.worldMapId, input.worldMapId),
          eq(gmWorldMapRoute.isCurrentRoute, true),
        ),
      );
  }

  const defaultColor = WORLD_MAP_ROUTE_TRAVEL_META[input.travelType]?.defaultColor ?? "#e0a958";

  await tx.insert(gmWorldMapRoute).values({
    id,
    campaignId,
    worldMapId: input.worldMapId,
    name: input.name,
    fromPinId: input.fromPinId ?? null,
    toPinId: input.toPinId ?? null,
    waypoints: input.waypoints,
    distanceValue: input.distanceValue ?? null,
    distanceUnit: input.distanceUnit,
    durationDays: input.durationDays ?? null,
    travelType: input.travelType,
    status: input.status,
    visibility,
    revealScope,
    revealedToUserIds,
    color: input.color ?? defaultColor,
    publicNotes: input.publicNotes,
    privateHazards: input.privateHazards ?? null,
    privateNotes: input.privateNotes ?? null,
    isCurrentRoute: input.isCurrentRoute,
    revision: 1,
    createdAt: now,
    updatedAt: now,
  });

  const [created] = await tx
    .select()
    .from(gmWorldMapRoute)
    .where(eq(gmWorldMapRoute.id, id));
  return rowToRoute(created!);
}

export async function createWorldMapRoute(
  userId: string,
  campaignId: string,
  input: z.infer<typeof worldMapRouteCreateSchema>,
): Promise<GmWorldMapRoute> {
  return withWorldMapTx((tx) => createWorldMapRouteTx(tx, userId, campaignId, input));
}

export async function updateWorldMapRouteTx(
  tx: WorldMapTx,
  userId: string,
  campaignId: string,
  routeId: string,
  input: z.infer<typeof worldMapRoutePatchSchema>,
  opts?: { requireStillDraftSecret?: boolean },
): Promise<GmWorldMapRoute> {
  await requireGm(tx, campaignId, userId);

  const [existing] = await tx
    .select()
    .from(gmWorldMapRoute)
    .where(
      and(eq(gmWorldMapRoute.id, routeId), eq(gmWorldMapRoute.campaignId, campaignId)),
    )
    .for("update");
  if (!existing || existing.archivedAt !== null) {
    throw new GmCampaignError("Rota não encontrada.", 404);
  }
  if (existing.revision !== input.expectedRevision) {
    throw new GmCampaignError(
      "Esta rota foi modificada em outra aba. Recarregue antes de salvar.",
      409,
      existing.revision,
    );
  }
  if (opts?.requireStillDraftSecret) {
    const currentScope = resolveEffectiveRevealScope(existing.revealScope, existing.visibility);
    if (
      existing.visibility !== "gm-secret" ||
      currentScope !== "gm-secret" ||
      existing.status !== "draft" ||
      existing.isCurrentRoute
    ) {
      throw new GmCampaignError(
        "ALREADY_VISIBLE_TO_PLAYERS: Esta rota já foi ativada ou revelada pelo mestre e não pode ser alterada via MCP.",
        409,
        existing.revision,
      );
    }
  }

  if (input.fromPinId !== undefined && input.fromPinId !== null) {
    await assertWorldMapPin(tx, campaignId, existing.worldMapId, input.fromPinId);
  }
  if (input.toPinId !== undefined && input.toPinId !== null) {
    await assertWorldMapPin(tx, campaignId, existing.worldMapId, input.toPinId);
  }

  const shouldUpdateScope =
    input.revealScope !== undefined || input.visibility !== undefined;
  const normalizedVis = shouldUpdateScope
    ? normalizeVisibilityForRevealScope(input.revealScope, input.visibility)
    : {
        revealScope: resolveEffectiveRevealScope(existing.revealScope, existing.visibility),
        visibility: existing.visibility,
      };
  const nextRevealedTo =
    normalizedVis.revealScope === "members"
      ? input.revealedToUserIds !== undefined
        ? await assertCampaignMemberUserIds(tx, campaignId, input.revealedToUserIds)
        : (existing.revealedToUserIds ?? [])
      : [];

  const now = new Date();
  if (input.isCurrentRoute === true && !existing.isCurrentRoute) {
    await tx
      .update(gmWorldMapRoute)
      .set({
        isCurrentRoute: false,
        revision: sql`${gmWorldMapRoute.revision} + 1`,
        updatedAt: now,
      })
      .where(
        and(
          eq(gmWorldMapRoute.campaignId, campaignId),
          eq(gmWorldMapRoute.worldMapId, existing.worldMapId),
          eq(gmWorldMapRoute.isCurrentRoute, true),
          ne(gmWorldMapRoute.id, routeId),
        ),
      );
  }

  await tx
    .update(gmWorldMapRoute)
    .set({
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.fromPinId !== undefined ? { fromPinId: input.fromPinId } : {}),
      ...(input.toPinId !== undefined ? { toPinId: input.toPinId } : {}),
      ...(input.waypoints !== undefined ? { waypoints: input.waypoints } : {}),
      ...(input.distanceValue !== undefined ? { distanceValue: input.distanceValue } : {}),
      ...(input.distanceUnit !== undefined ? { distanceUnit: input.distanceUnit } : {}),
      ...(input.durationDays !== undefined ? { durationDays: input.durationDays } : {}),
      ...(input.travelType !== undefined ? { travelType: input.travelType } : {}),
      ...(input.status !== undefined ? { status: input.status } : {}),
      ...(shouldUpdateScope
        ? {
            visibility: normalizedVis.visibility,
            revealScope: normalizedVis.revealScope,
            revealedToUserIds: nextRevealedTo,
          }
        : input.revealedToUserIds !== undefined && normalizedVis.revealScope === "members"
          ? { revealedToUserIds: nextRevealedTo }
          : {}),
      ...(input.color !== undefined ? { color: input.color } : {}),
      ...(input.publicNotes !== undefined ? { publicNotes: input.publicNotes } : {}),
      ...(input.privateHazards !== undefined ? { privateHazards: input.privateHazards } : {}),
      ...(input.privateNotes !== undefined ? { privateNotes: input.privateNotes } : {}),
      ...(input.isCurrentRoute !== undefined ? { isCurrentRoute: input.isCurrentRoute } : {}),
      revision: existing.revision + 1,
      updatedAt: now,
    })
    .where(eq(gmWorldMapRoute.id, routeId));

  const [updated] = await tx
    .select()
    .from(gmWorldMapRoute)
    .where(eq(gmWorldMapRoute.id, routeId));
  return rowToRoute(updated!);
}

export async function updateWorldMapRoute(
  userId: string,
  campaignId: string,
  routeId: string,
  input: z.infer<typeof worldMapRoutePatchSchema>,
): Promise<GmWorldMapRoute> {
  return withWorldMapTx((tx) => updateWorldMapRouteTx(tx, userId, campaignId, routeId, input));
}

export async function archiveWorldMapRoute(
  userId: string,
  campaignId: string,
  routeId: string,
): Promise<{ ok: true; id: string; archivedAt: string }> {
  return withWorldMapTx(async (tx) => {
    await requireGm(tx, campaignId, userId);

    const [existing] = await tx
      .select()
      .from(gmWorldMapRoute)
      .where(
        and(eq(gmWorldMapRoute.id, routeId), eq(gmWorldMapRoute.campaignId, campaignId)),
      )
      .for("update");
    if (!existing) {
      throw new GmCampaignError("Rota não encontrada.", 404);
    }

    const now = new Date();
    await tx
      .update(gmWorldMapRoute)
      .set({
        isCurrentRoute: false,
        archivedAt: now,
        revision: existing.revision + 1,
        updatedAt: now,
      })
      .where(eq(gmWorldMapRoute.id, routeId));

    return { ok: true, id: routeId, archivedAt: now.toISOString() };
  });
}

export async function restoreWorldMapRoute(
  userId: string,
  campaignId: string,
  routeId: string,
): Promise<GmWorldMapRoute> {
  return withWorldMapTx(async (tx) => {
    await requireGm(tx, campaignId, userId);

    const [existing] = await tx
      .select()
      .from(gmWorldMapRoute)
      .where(
        and(eq(gmWorldMapRoute.id, routeId), eq(gmWorldMapRoute.campaignId, campaignId)),
      )
      .for("update");
    if (!existing) {
      throw new GmCampaignError("Rota não encontrada.", 404);
    }

    const now = new Date();
    await tx
      .update(gmWorldMapRoute)
      .set({
        archivedAt: null,
        revision: existing.revision + 1,
        updatedAt: now,
      })
      .where(eq(gmWorldMapRoute.id, routeId));

    const [restored] = await tx
      .select()
      .from(gmWorldMapRoute)
      .where(eq(gmWorldMapRoute.id, routeId));
    return rowToRoute(restored!);
  });
}

// =========================================================================
// Marcador do grupo (persistido por campanha/mapa, nunca por sessão/lobby)
// =========================================================================

export async function upsertWorldMapPartyState(
  userId: string,
  campaignId: string,
  input: z.infer<typeof worldMapPartyStateUpsertSchema>,
): Promise<{
  partyState: GmWorldMapPartyState;
  journeyEvent: GmWorldMapJourneyEvent | null;
}> {
  return withWorldMapTx(async (tx) => {
    await requireGm(tx, campaignId, userId);
    await assertCampaignWorldMap(tx, campaignId, input.worldMapId);

    let linkedPinRow: typeof gmWorldMapPin.$inferSelect | null = null;
    if (input.currentPinId) {
      linkedPinRow = await assertWorldMapPin(
        tx,
        campaignId,
        input.worldMapId,
        input.currentPinId,
      );
    }
    if (input.activeRouteId) {
      await assertWorldMapRoute(tx, campaignId, input.worldMapId, input.activeRouteId);
    }

    const [existing] = await tx
      .select()
      .from(gmWorldMapPartyState)
      .where(
        and(
          eq(gmWorldMapPartyState.worldMapId, input.worldMapId),
          eq(gmWorldMapPartyState.campaignId, campaignId),
        ),
      )
      .for("update");

    if (
      existing &&
      input.expectedRevision !== undefined &&
      existing.revision !== input.expectedRevision
    ) {
      throw new GmCampaignError(
        "A posição do grupo foi alterada em outra aba. Recarregue antes de mover novamente.",
        409,
        existing.revision,
      );
    }

    const now = new Date();
    if (!existing) {
      await tx.insert(gmWorldMapPartyState).values({
        worldMapId: input.worldMapId,
        campaignId,
        x: input.x,
        y: input.y,
        currentPinId: input.currentPinId ?? null,
        activeRouteId: input.activeRouteId ?? null,
        label: input.label,
        statusNote: input.statusNote,
        visibility: input.visibility,
        revision: 1,
        updatedBy: userId,
        updatedAt: now,
      });
    } else {
      await tx
        .update(gmWorldMapPartyState)
        .set({
          x: input.x,
          y: input.y,
          currentPinId:
            input.currentPinId !== undefined ? input.currentPinId : existing.currentPinId,
          activeRouteId:
            input.activeRouteId !== undefined ? input.activeRouteId : existing.activeRouteId,
          label: input.label,
          statusNote: input.statusNote,
          visibility: input.visibility,
          revision: existing.revision + 1,
          updatedBy: userId,
          updatedAt: now,
        })
        .where(eq(gmWorldMapPartyState.worldMapId, input.worldMapId));
    }

    // Opcionalmente marca o pin atual como visitado (sem criar XP, combate ou inventário)
    if (input.markPinVisited && linkedPinRow) {
      await tx
        .update(gmWorldMapPin)
        .set({
          explorationStatus: "visited",
          discoveredAt: linkedPinRow.discoveredAt ?? now,
          visitedAt: linkedPinRow.visitedAt ?? now,
          revision: linkedPinRow.revision + 1,
          updatedAt: now,
        })
        .where(eq(gmWorldMapPin.id, linkedPinRow.id));
    }

    let journeyEvent: GmWorldMapJourneyEvent | null = null;
    if (input.recordHistory) {
      let pinName = linkedPinRow?.labelOverride?.trim() || "";
      if (!pinName && linkedPinRow?.locationId) {
        const [loc] = await tx
          .select({ name: gmLocation.name })
          .from(gmLocation)
          .where(eq(gmLocation.id, linkedPinRow.locationId));
        pinName = loc?.name ?? "";
      }
      const evId = randomUUID();
      const [maxSort] = await tx
        .select({
          maxOrder: sql<number>`coalesce(max(${gmWorldMapJourneyEvent.sortOrder}), 0)`,
        })
        .from(gmWorldMapJourneyEvent)
        .where(
          and(
            eq(gmWorldMapJourneyEvent.campaignId, campaignId),
            eq(gmWorldMapJourneyEvent.worldMapId, input.worldMapId),
          ),
        );

      const defaultTitle =
        input.historyTitle?.trim() ||
        (pinName ? `${input.label} em ${pinName}` : `${input.label} avançou no mapa`);
      const evRevealScope = input.visibility === "public" ? "party" : "gm-secret";

      await tx.insert(gmWorldMapJourneyEvent).values({
        id: evId,
        campaignId,
        worldMapId: input.worldMapId,
        routeId: input.activeRouteId ?? null,
        pinId: input.currentPinId ?? null,
        chapterId: null,
        kind: input.historyKind,
        title: defaultTitle,
        dayLabel: input.historyDayLabel.trim(),
        publicSummary: input.statusNote.trim(),
        privateNotes: null,
        x: input.x,
        y: input.y,
        visibility: input.visibility,
        revealScope: evRevealScope,
        revealedToUserIds: [],
        sortOrder: Number(maxSort?.maxOrder ?? 0) + 1,
        occurredAt: now,
        revision: 1,
        createdAt: now,
        updatedAt: now,
      });

      const [createdEv] = await tx
        .select()
        .from(gmWorldMapJourneyEvent)
        .where(eq(gmWorldMapJourneyEvent.id, evId));
      journeyEvent = rowToJourneyEvent(createdEv!);
    }

    const [saved] = await tx
      .select()
      .from(gmWorldMapPartyState)
      .where(eq(gmWorldMapPartyState.worldMapId, input.worldMapId));
    return {
      partyState: rowToPartyState(saved!),
      journeyEvent,
    };
  });
}

// =========================================================================
// Diário cronológico da jornada / Timeline consultável
// =========================================================================

export async function createWorldMapJourneyEventTx(
  tx: WorldMapTx,
  userId: string,
  campaignId: string,
  input: z.infer<typeof worldMapJourneyEventCreateSchema>,
): Promise<GmWorldMapJourneyEvent> {
  await requireGm(tx, campaignId, userId);
  await assertCampaignWorldMap(tx, campaignId, input.worldMapId);

  if (input.routeId) {
    await assertWorldMapRoute(tx, campaignId, input.worldMapId, input.routeId);
  }
  if (input.pinId) {
    await assertWorldMapPin(tx, campaignId, input.worldMapId, input.pinId);
  }
  if (input.chapterId) {
    await assertCampaignChapter(tx, campaignId, input.chapterId);
  }
  if (input.encounterId) {
    await assertCampaignEncounter(tx, campaignId, input.encounterId);
  }

  const { revealScope, visibility } = normalizeVisibilityForRevealScope(
    input.revealScope,
    input.visibility,
  );
  const revealedToUserIds =
    revealScope === "members"
      ? await assertCampaignMemberUserIds(tx, campaignId, input.revealedToUserIds)
      : [];

  const now = new Date();
  const [maxSort] = await tx
    .select({
      maxOrder: sql<number>`coalesce(max(${gmWorldMapJourneyEvent.sortOrder}), 0)`,
    })
    .from(gmWorldMapJourneyEvent)
    .where(
      and(
        eq(gmWorldMapJourneyEvent.campaignId, campaignId),
        eq(gmWorldMapJourneyEvent.worldMapId, input.worldMapId),
      ),
    );

  const id = randomUUID();
  await tx.insert(gmWorldMapJourneyEvent).values({
    id,
    campaignId,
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
    visibility,
    revealScope,
    revealedToUserIds,
    sortOrder: input.sortOrder ?? Number(maxSort?.maxOrder ?? 0) + 1,
    occurredAt: input.occurredAt ? new Date(input.occurredAt) : now,
    revision: 1,
    createdAt: now,
    updatedAt: now,
  });

  const [created] = await tx
    .select()
    .from(gmWorldMapJourneyEvent)
    .where(eq(gmWorldMapJourneyEvent.id, id));
  return rowToJourneyEvent(created!);
}

export async function createWorldMapJourneyEvent(
  userId: string,
  campaignId: string,
  input: z.infer<typeof worldMapJourneyEventCreateSchema>,
): Promise<GmWorldMapJourneyEvent> {
  return withWorldMapTx((tx) => createWorldMapJourneyEventTx(tx, userId, campaignId, input));
}

export async function updateWorldMapJourneyEventTx(
  tx: WorldMapTx,
  userId: string,
  campaignId: string,
  eventId: string,
  input: z.infer<typeof worldMapJourneyEventPatchSchema>,
  opts?: { requireStillGmSecret?: boolean },
): Promise<GmWorldMapJourneyEvent> {
  await requireGm(tx, campaignId, userId);

  const [existing] = await tx
    .select()
    .from(gmWorldMapJourneyEvent)
    .where(
      and(
        eq(gmWorldMapJourneyEvent.id, eventId),
        eq(gmWorldMapJourneyEvent.campaignId, campaignId),
      ),
    )
    .for("update");
  if (!existing || existing.archivedAt !== null) {
    throw new GmCampaignError("Registro da jornada não encontrado.", 404);
  }
  if (existing.revision !== input.expectedRevision) {
    throw new GmCampaignError(
      "Este registro foi alterado em outra aba. Recarregue antes de salvar.",
      409,
      existing.revision,
    );
  }
  if (opts?.requireStillGmSecret) {
    const currentScope = resolveEffectiveRevealScope(existing.revealScope, existing.visibility);
    if (existing.visibility !== "gm-secret" || currentScope !== "gm-secret") {
      throw new GmCampaignError(
        "ALREADY_VISIBLE_TO_PLAYERS: Este registro já foi revelado pelo mestre e não pode ser alterado via MCP.",
        409,
        existing.revision,
      );
    }
  }

  if (input.routeId !== undefined && input.routeId !== null) {
    await assertWorldMapRoute(tx, campaignId, existing.worldMapId, input.routeId);
  }
  if (input.pinId !== undefined && input.pinId !== null) {
    await assertWorldMapPin(tx, campaignId, existing.worldMapId, input.pinId);
  }
  if (input.chapterId !== undefined && input.chapterId !== null) {
    await assertCampaignChapter(tx, campaignId, input.chapterId);
  }
  if (input.encounterId !== undefined && input.encounterId !== null) {
    await assertCampaignEncounter(tx, campaignId, input.encounterId);
  }

  const shouldUpdateScope =
    input.revealScope !== undefined || input.visibility !== undefined;
  const normalizedVis = shouldUpdateScope
    ? normalizeVisibilityForRevealScope(input.revealScope, input.visibility)
    : {
        revealScope: resolveEffectiveRevealScope(existing.revealScope, existing.visibility),
        visibility: existing.visibility,
      };
  const nextRevealedTo =
    normalizedVis.revealScope === "members"
      ? input.revealedToUserIds !== undefined
        ? await assertCampaignMemberUserIds(tx, campaignId, input.revealedToUserIds)
        : (existing.revealedToUserIds ?? [])
      : [];

  const now = new Date();
  await tx
    .update(gmWorldMapJourneyEvent)
    .set({
      ...(input.routeId !== undefined ? { routeId: input.routeId } : {}),
      ...(input.pinId !== undefined ? { pinId: input.pinId } : {}),
      ...(input.chapterId !== undefined ? { chapterId: input.chapterId } : {}),
      ...(input.encounterId !== undefined ? { encounterId: input.encounterId } : {}),
      ...(input.kind !== undefined ? { kind: input.kind } : {}),
      ...(input.title !== undefined ? { title: input.title } : {}),
      ...(input.dayLabel !== undefined ? { dayLabel: input.dayLabel } : {}),
      ...(input.publicSummary !== undefined ? { publicSummary: input.publicSummary } : {}),
      ...(input.privateNotes !== undefined ? { privateNotes: input.privateNotes } : {}),
      ...(input.x !== undefined ? { x: input.x } : {}),
      ...(input.y !== undefined ? { y: input.y } : {}),
      ...(shouldUpdateScope
        ? {
            visibility: normalizedVis.visibility,
            revealScope: normalizedVis.revealScope,
            revealedToUserIds: nextRevealedTo,
          }
        : input.revealedToUserIds !== undefined && normalizedVis.revealScope === "members"
          ? { revealedToUserIds: nextRevealedTo }
          : {}),
      ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
      ...(input.occurredAt !== undefined ? { occurredAt: new Date(input.occurredAt) } : {}),
      revision: existing.revision + 1,
      updatedAt: now,
    })
    .where(eq(gmWorldMapJourneyEvent.id, eventId));

  const [updated] = await tx
    .select()
    .from(gmWorldMapJourneyEvent)
    .where(eq(gmWorldMapJourneyEvent.id, eventId));
  return rowToJourneyEvent(updated!);
}

export async function updateWorldMapJourneyEvent(
  userId: string,
  campaignId: string,
  eventId: string,
  input: z.infer<typeof worldMapJourneyEventPatchSchema>,
): Promise<GmWorldMapJourneyEvent> {
  return withWorldMapTx((tx) =>
    updateWorldMapJourneyEventTx(tx, userId, campaignId, eventId, input),
  );
}

export async function archiveWorldMapJourneyEvent(
  userId: string,
  campaignId: string,
  eventId: string,
): Promise<{ ok: true; id: string; archivedAt: string }> {
  return withWorldMapTx(async (tx) => {
    await requireGm(tx, campaignId, userId);

    const [existing] = await tx
      .select()
      .from(gmWorldMapJourneyEvent)
      .where(
        and(
          eq(gmWorldMapJourneyEvent.id, eventId),
          eq(gmWorldMapJourneyEvent.campaignId, campaignId),
        ),
      )
      .for("update");
    if (!existing) {
      throw new GmCampaignError("Registro da jornada não encontrado.", 404);
    }

    const now = new Date();
    await tx
      .update(gmWorldMapJourneyEvent)
      .set({
        archivedAt: now,
        revision: existing.revision + 1,
        updatedAt: now,
      })
      .where(eq(gmWorldMapJourneyEvent.id, eventId));

    return { ok: true, id: eventId, archivedAt: now.toISOString() };
  });
}

export async function restoreWorldMapJourneyEvent(
  userId: string,
  campaignId: string,
  eventId: string,
): Promise<GmWorldMapJourneyEvent> {
  return withWorldMapTx(async (tx) => {
    await requireGm(tx, campaignId, userId);

    const [existing] = await tx
      .select()
      .from(gmWorldMapJourneyEvent)
      .where(
        and(
          eq(gmWorldMapJourneyEvent.id, eventId),
          eq(gmWorldMapJourneyEvent.campaignId, campaignId),
        ),
      )
      .for("update");
    if (!existing) {
      throw new GmCampaignError("Registro da jornada não encontrado.", 404);
    }

    const now = new Date();
    await tx
      .update(gmWorldMapJourneyEvent)
      .set({
        archivedAt: null,
        revision: existing.revision + 1,
        updatedAt: now,
      })
      .where(eq(gmWorldMapJourneyEvent.id, eventId));

    const [restored] = await tx
      .select()
      .from(gmWorldMapJourneyEvent)
      .where(eq(gmWorldMapJourneyEvent.id, eventId));
    return rowToJourneyEvent(restored!);
  });
}
