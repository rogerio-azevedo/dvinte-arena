"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import type {
  GmContentVisibility,
  GmLocation,
  GmLocationKind,
  GmNpc,
} from "@/lib/game/gm-campaign/organizer";
import {
  WORLD_MAP_EXPLORATION_LABELS,
  WORLD_MAP_PIN_STYLE_META,
  WORLD_MAP_REVEAL_SCOPE_LABELS,
  WORLD_MAP_ROUTE_TRAVEL_META,
  WORLD_MAP_SCALE_LABELS,
  formatRouteMetricLabel,
  resolvePinDisplayLabel,
  type GmWorldMapAnchorStatus,
  type GmWorldMapAssetOption,
  type GmWorldMapChapterSummary,
  type GmWorldMapEncounterOption,
  type GmWorldMapExplorationStatus,
  type GmWorldMapMemberOption,
  type GmWorldMapPin,
  type GmWorldMapPinStyle,
  type GmWorldMapRevealScope,
  type GmWorldMapRoute,
  type GmWorldMapTacticalOption,
  type GmWorldMapVersionSummary,
} from "@/lib/game/gm-campaign/world-map";
import { gmFetch } from "./client-api";

const LOCATION_KIND_LABELS: Record<GmLocationKind, string> = {
  region: "Região",
  settlement: "Cidade / Vilarejo",
  dungeon: "Masmorra / Ruína",
  landmark: "Marco / Ponto",
  "faction-hq": "Sede de Facção",
  other: "Outro",
};

const ATTITUDE_LABELS: Record<string, string> = {
  ally: "Aliado",
  friendly: "Amigável",
  neutral: "Neutro",
  suspicious: "Desconfiado",
  hostile: "Hostil",
  unknown: "Desconhecida",
};

const CHAPTER_STATUS_LABELS: Record<string, string> = {
  not_started: "Não iniciado",
  in_progress: "Em andamento",
  completed: "Concluído",
};

export interface WorldMapPinDetailPanelProps {
  campaignId: string;
  worldMapId: string;
  pin: GmWorldMapPin;
  pinCount: number;
  location: GmLocation | null;
  allLocations: GmLocation[];
  allPins: GmWorldMapPin[];
  visibleLocationById: ReadonlyMap<string, GmLocation>;
  npcsAtLocation: GmNpc[];
  unassignedNpcs: GmNpc[];
  chapters: GmWorldMapChapterSummary[];
  pinAssets: GmWorldMapAssetOption[];
  tacticalMaps: GmWorldMapTacticalOption[];
  encounters?: GmWorldMapEncounterOption[];
  versions: GmWorldMapVersionSummary[];
  routes: GmWorldMapRoute[];
  members: GmWorldMapMemberOption[];
  isEditingAllowed: boolean;
  fogEnabled: boolean;
  busy: boolean;
  onBusyChange: (busy: boolean) => void;
  onError: (msg: string | null) => void;
  onFeedback: (msg: string | null) => void;
  onClose: () => void;
  onReload: () => Promise<void>;
  onSelectRoute: (routeId: string) => void;
  onOpenSubmap: (worldMapId: string) => void;
  onMovePartyHere: (pin: GmWorldMapPin) => Promise<void>;
  onTogglePublicPreview?: () => void;
}

export function WorldMapPinDetailPanel({
  campaignId,
  worldMapId,
  pin,
  pinCount,
  location,
  allLocations,
  allPins,
  visibleLocationById,
  npcsAtLocation,
  unassignedNpcs,
  chapters,
  pinAssets,
  tacticalMaps,
  encounters = [],
  versions,
  routes,
  members,
  isEditingAllowed,
  fogEnabled,
  busy,
  onBusyChange,
  onError,
  onFeedback,
  onClose,
  onReload,
  onSelectRoute,
  onOpenSubmap,
  onMovePartyHere,
  onTogglePublicPreview,
}: WorldMapPinDetailPanelProps) {
  const [pinLabelOverride, setPinLabelOverride] = useState(pin.labelOverride ?? "");
  const [pinStyle, setPinStyle] = useState<GmWorldMapPinStyle>(pin.pinStyle);
  const [pinRevealScope, setPinRevealScope] = useState<GmWorldMapRevealScope>(
    pin.revealScope ?? (pin.visibility === "public" ? "public" : "gm-secret"),
  );
  const [pinRevealedMembers, setPinRevealedMembers] = useState<string[]>(
    pin.revealedToUserIds ?? [],
  );
  const [pinExploration, setPinExploration] = useState<GmWorldMapExplorationStatus>(
    pin.explorationStatus ?? "unexplored",
  );
  const [pinRevealRadius, setPinRevealRadius] = useState(pin.revealRadius ?? 0.12);
  const [pinAnchorStatus, setPinAnchorStatus] = useState<GmWorldMapAnchorStatus>(
    pin.anchorStatus,
  );
  const [pinLocationId, setPinLocationId] = useState(pin.locationId ?? "");
  const [pinLinkedMapId, setPinLinkedMapId] = useState(pin.linkedMapId ?? "");
  const [pinLinkedMapPublic, setPinLinkedMapPublic] = useState(
    Boolean(pin.linkedMapVisibleToPlayers),
  );
  const [pinLinkedChapters, setPinLinkedChapters] = useState<string[]>(
    pin.linkedChapterIds ?? [],
  );
  const [pinLinkedAssets, setPinLinkedAssets] = useState<string[]>(pin.linkedAssetIds ?? []);
  const [pinLinkedEncounters, setPinLinkedEncounters] = useState<string[]>(
    pin.linkedEncounterIds ?? [],
  );
  const [pinChildSubmapId, setPinChildSubmapId] = useState(pin.childWorldMapId ?? "");
  const [pinX, setPinX] = useState(pin.x.toFixed(4));
  const [pinY, setPinY] = useState(pin.y.toFixed(4));
  const [pinNotes, setPinNotes] = useState(pin.notes ?? "");

  // Revelação rápida com opção de registrar na timeline
  const [recordDiscoveryEvent, setRecordDiscoveryEvent] = useState(true);
  const [alsoPublishLocation, setAlsoPublishLocation] = useState(true);
  const [revealDayLabel, setRevealDayLabel] = useState("");

  // Inline location creation/edit
  const [showInlineCreateLoc, setShowInlineCreateLoc] = useState(false);
  const [inlineLocName, setInlineLocName] = useState("");
  const [inlineLocKind, setInlineLocKind] = useState<GmLocationKind>("settlement");
  const [inlineLocVisibility, setInlineLocVisibility] =
    useState<GmContentVisibility>("gm-secret");
  const [inlineLocPublicDesc, setInlineLocPublicDesc] = useState("");

  const [editLocName, setEditLocName] = useState(location?.name ?? "");
  const [editLocKind, setEditLocKind] = useState<GmLocationKind>(
    location?.kind ?? "settlement",
  );
  const [editLocVisibility, setEditLocVisibility] = useState<GmContentVisibility>(
    location?.visibility ?? "public",
  );
  const [editLocPublicDesc, setEditLocPublicDesc] = useState(
    location?.publicDescription ?? "",
  );
  const [editLocPrivateNotes, setEditLocPrivateNotes] = useState(
    location?.privateNotes ?? "",
  );

  const [assignNpcId, setAssignNpcId] = useState("");
  const [lightboxAsset, setLightboxAsset] = useState<GmWorldMapAssetOption | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  // Sincronização determinística quando muda o pin ou revisão
  const pinSyncKey = `${pin.id}:${pin.revision}:${pin.x}:${pin.y}`;
  const [lastPinSyncKey, setLastPinSyncKey] = useState(pinSyncKey);
  if (pinSyncKey !== lastPinSyncKey) {
    setLastPinSyncKey(pinSyncKey);
    setPinLabelOverride(pin.labelOverride ?? "");
    setPinStyle(pin.pinStyle);
    setPinRevealScope(
      pin.revealScope ?? (pin.visibility === "public" ? "public" : "gm-secret"),
    );
    setPinRevealedMembers(pin.revealedToUserIds ?? []);
    setPinExploration(pin.explorationStatus ?? "unexplored");
    setPinRevealRadius(pin.revealRadius ?? 0.12);
    setPinAnchorStatus(pin.anchorStatus);
    setPinLocationId(pin.locationId ?? "");
    setPinLinkedMapId(pin.linkedMapId ?? "");
    setPinLinkedMapPublic(Boolean(pin.linkedMapVisibleToPlayers));
    setPinLinkedChapters(pin.linkedChapterIds ?? []);
    setPinLinkedAssets(pin.linkedAssetIds ?? []);
    setPinLinkedEncounters(pin.linkedEncounterIds ?? []);
    setPinChildSubmapId(pin.childWorldMapId ?? "");
    setPinX(pin.x.toFixed(4));
    setPinY(pin.y.toFixed(4));
    setPinNotes(pin.notes ?? "");
    setShowInlineCreateLoc(false);
  }

  const locSyncKey = location ? `${location.id}:${location.revision}` : "";
  const [lastLocSyncKey, setLastLocSyncKey] = useState(locSyncKey);
  if (locSyncKey !== lastLocSyncKey) {
    setLastLocSyncKey(locSyncKey);
    if (location) {
      setEditLocName(location.name);
      setEditLocKind(location.kind);
      setEditLocVisibility(location.visibility);
      setEditLocPublicDesc(location.publicDescription);
      setEditLocPrivateNotes(location.privateNotes ?? "");
    }
  }

  const displayLabel = resolvePinDisplayLabel(pin, visibleLocationById);

  const relatedChapters = useMemo(() => {
    const explicit = new Set(pin.linkedChapterIds ?? []);
    return chapters.filter(
      (ch) =>
        explicit.has(ch.id) ||
        (pin.locationId ? ch.sceneLocationIds.includes(pin.locationId) : false),
    );
  }, [chapters, pin.linkedChapterIds, pin.locationId]);

  const attachedAssets = useMemo(() => {
    const explicit = new Set(pin.linkedAssetIds ?? []);
    return pinAssets.filter((a) => explicit.has(a.id));
  }, [pinAssets, pin.linkedAssetIds]);

  const linkedTacticalMap = useMemo(() => {
    if (!pin.linkedMapId) return null;
    return tacticalMaps.find((m) => m.id === pin.linkedMapId) ?? null;
  }, [tacticalMaps, pin.linkedMapId]);

  const linkedEncounters = useMemo(() => {
    const ids = new Set(pin.linkedEncounterIds ?? []);
    if (ids.size === 0) return [];
    return encounters.filter((e) => ids.has(e.id));
  }, [encounters, pin.linkedEncounterIds]);

  const linkedChildSubmap = useMemo(() => {
    if (!pin.childWorldMapId) return null;
    return versions.find((v) => v.id === pin.childWorldMapId) ?? null;
  }, [versions, pin.childWorldMapId]);

  const connectedRoutes = useMemo(() => {
    return routes.filter((r) => r.fromPinId === pin.id || r.toPinId === pin.id);
  }, [routes, pin.id]);

  const pinById = useMemo(() => new Map(allPins.map((p) => [p.id, p])), [allPins]);
  const playerMembers = useMemo(
    () => members.filter((m) => m.role === "player"),
    [members],
  );
  const submapCandidates = useMemo(
    () => versions.filter((v) => v.id !== worldMapId && v.archivedAt === null),
    [versions, worldMapId],
  );

  async function handleCopyShareLink() {
    const shareUrl = `${window.location.origin}/mesa/${campaignId}/mundo?pin=${encodeURIComponent(pin.id)}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      onFeedback(`Link de "${displayLabel}" copiado para compartilhar na campanha.`);
      setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      onFeedback(`Link do local: ${shareUrl}`);
    }
  }

  async function handleSavePin(e: React.FormEvent) {
    e.preventDefault();
    const xNum = Number(pinX);
    const yNum = Number(pinY);
    if (
      !Number.isFinite(xNum) ||
      !Number.isFinite(yNum) ||
      xNum < 0 ||
      xNum > 1 ||
      yNum < 0 ||
      yNum > 1
    ) {
      onError("As coordenadas X e Y devem estar entre 0 e 1.");
      return;
    }
    if (pinRevealScope === "members" && pinRevealedMembers.length === 0) {
      onError("Selecione ao menos um membro da campanha para o modo 'Membros específicos'.");
      return;
    }

    onBusyChange(true);
    onError(null);
    onFeedback(null);
    try {
      await gmFetch(`/api/mesa/${campaignId}/world-map/pins/${pin.id}`, {
        method: "PATCH",
        json: {
          expectedRevision: pin.revision,
          x: xNum,
          y: yNum,
          locationId: pinLocationId || null,
          linkedMapId: pinLinkedMapId || null,
          linkedMapVisibleToPlayers: pinLinkedMapPublic,
          linkedChapterIds: pinLinkedChapters,
          linkedAssetIds: pinLinkedAssets,
          linkedEncounterIds: pinLinkedEncounters,
          childWorldMapId: pinChildSubmapId || null,
          labelOverride: pinLabelOverride.trim() || null,
          pinStyle,
          revealScope: pinRevealScope,
          revealedToUserIds: pinRevealScope === "members" ? pinRevealedMembers : [],
          explorationStatus: pinExploration,
          revealRadius: pinRevealRadius,
          anchorStatus: pinAnchorStatus,
          notes: pinNotes.trim() || null,
        },
      });
      onFeedback("Ponto atualizado.");
      await onReload();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Falha ao atualizar ponto.");
    } finally {
      onBusyChange(false);
    }
  }

  async function handleExplicitReveal(
    targetScope: GmWorldMapRevealScope,
    targetStatus: GmWorldMapExplorationStatus,
  ) {
    if (targetScope === "members" && pinRevealedMembers.length === 0) {
      onError("Selecione ao menos um membro antes de revelar para membros específicos.");
      return;
    }
    onBusyChange(true);
    onError(null);
    onFeedback(null);
    try {
      await gmFetch(`/api/mesa/${campaignId}/world-map/pins/${pin.id}/reveal`, {
        method: "POST",
        json: {
          expectedRevision: pin.revision,
          revealScope: targetScope,
          revealedToUserIds: targetScope === "members" ? pinRevealedMembers : [],
          explorationStatus: targetStatus,
          revealRadius: pinRevealRadius,
          alsoPublishLocation,
          recordDiscoveryEvent,
          dayLabel: revealDayLabel.trim(),
        },
      });
      onFeedback(
        targetScope === "gm-secret"
          ? `"${displayLabel}" ocultado novamente (Só Mestre).`
          : `"${displayLabel}" atualizado (${WORLD_MAP_REVEAL_SCOPE_LABELS[targetScope]} · ${WORLD_MAP_EXPLORATION_LABELS[targetStatus]}).`,
      );
      await onReload();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Falha ao revelar local.");
    } finally {
      onBusyChange(false);
    }
  }

  async function handleDeletePin() {
    onBusyChange(true);
    onError(null);
    onFeedback(null);
    try {
      await gmFetch(`/api/mesa/${campaignId}/world-map/pins/${pin.id}`, {
        method: "DELETE",
      });
      onClose();
      onFeedback("Ponto removido do mapa.");
      await onReload();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Falha ao remover ponto.");
    } finally {
      onBusyChange(false);
    }
  }

  async function handleCreateAndLinkLocation(e: React.FormEvent) {
    e.preventDefault();
    if (!inlineLocName.trim()) return;
    onBusyChange(true);
    onError(null);
    onFeedback(null);
    try {
      const createdLoc = await gmFetch<GmLocation>(`/api/mesa/${campaignId}/locations`, {
        method: "POST",
        json: {
          name: inlineLocName.trim(),
          kind: inlineLocKind,
          visibility: inlineLocVisibility,
          publicDescription: inlineLocPublicDesc,
        },
      });
      await gmFetch(`/api/mesa/${campaignId}/world-map/pins/${pin.id}`, {
        method: "PATCH",
        json: {
          expectedRevision: pin.revision,
          locationId: createdLoc.id,
          labelOverride: null,
        },
      });
      setShowInlineCreateLoc(false);
      setInlineLocName("");
      setInlineLocPublicDesc("");
      onFeedback(`Local "${createdLoc.name}" criado e vinculado ao ponto.`);
      await onReload();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Falha ao criar e vincular local.");
    } finally {
      onBusyChange(false);
    }
  }

  async function handleSaveLinkedLocation(e: React.FormEvent) {
    e.preventDefault();
    if (!location || !editLocName.trim()) return;
    onBusyChange(true);
    onError(null);
    onFeedback(null);
    try {
      await gmFetch(`/api/mesa/${campaignId}/locations/${location.id}`, {
        method: "PATCH",
        json: {
          expectedRevision: location.revision,
          name: editLocName.trim(),
          kind: editLocKind,
          visibility: editLocVisibility,
          publicDescription: editLocPublicDesc,
          privateNotes: editLocPrivateNotes.trim() || undefined,
        },
      });
      onFeedback(`Local "${editLocName.trim()}" atualizado no cadastro da campanha.`);
      await onReload();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Falha ao atualizar local.");
    } finally {
      onBusyChange(false);
    }
  }

  async function handleAssignNpcLocation(npcId: string, targetLocationId: string | null) {
    const npc = [...npcsAtLocation, ...unassignedNpcs].find((n) => n.id === npcId);
    if (!npc) return;
    onBusyChange(true);
    onError(null);
    onFeedback(null);
    try {
      await gmFetch(`/api/mesa/${campaignId}/npcs/${npc.id}`, {
        method: "PATCH",
        json: {
          expectedRevision: npc.revision,
          locationId: targetLocationId,
        },
      });
      setAssignNpcId("");
      onFeedback(
        targetLocationId
          ? `NPC "${npc.name}" associado a este local.`
          : `NPC "${npc.name}" desvinculado deste local.`,
      );
      await onReload();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Falha ao associar NPC.");
    } finally {
      onBusyChange(false);
    }
  }

  const toggleInList = (list: string[], id: string) =>
    list.includes(id) ? list.filter((item) => item !== id) : [...list, id];

  const currentScope =
    pin.revealScope ?? (pin.visibility === "public" ? "public" : "gm-secret");

  return (
    <div className="space-y-4">
      {/* Cabeçalho do local com link compartilhável */}
      <div className="flex items-start justify-between gap-2 border-b border-[#3a2a1c] pb-3">
        <div className="min-w-0 space-y-1.5">
          <button
            type="button"
            onClick={onClose}
            className="text-[11px] text-[#d4a054] hover:underline"
          >
            ← Todos os pontos ({pinCount})
          </button>
          <h2 className="break-words text-base font-semibold text-[#f3e6d0]">
            {displayLabel}
          </h2>
          <div className="flex flex-wrap gap-1.5">
            <span className="rounded-full bg-[#2a1e16] px-2 py-0.5 text-[10px] text-[#f0c36a]">
              {WORLD_MAP_PIN_STYLE_META[pin.pinStyle]?.label ?? "Ponto"}
            </span>
            {location && (
              <span className="rounded-full bg-[#140f0c] px-2 py-0.5 text-[10px] text-[#b9a48a]">
                {LOCATION_KIND_LABELS[location.kind]}
              </span>
            )}
            {pin.explorationStatus && (
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                  pin.explorationStatus === "visited"
                    ? "bg-emerald-950/75 text-emerald-200"
                    : pin.explorationStatus === "discovered"
                      ? "bg-sky-950/75 text-sky-200"
                      : "bg-[#1e1510] text-[#8f7b65]"
                }`}
              >
                {WORLD_MAP_EXPLORATION_LABELS[pin.explorationStatus]}
              </span>
            )}
            {isEditingAllowed && currentScope === "gm-secret" && (
              <span className="rounded-full bg-purple-950/75 px-2 py-0.5 text-[10px] text-purple-200">
                Só Mestre
              </span>
            )}
            {isEditingAllowed && currentScope === "party" && (
              <span className="rounded-full bg-emerald-950/75 px-2 py-0.5 text-[10px] text-emerald-200">
                Descoberto pelo grupo
              </span>
            )}
            {isEditingAllowed && currentScope === "members" && (
              <span className="rounded-full bg-sky-950/75 px-2 py-0.5 text-[10px] text-sky-200">
                Membros ({(pin.revealedToUserIds ?? []).length})
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            <button
              type="button"
              onClick={() => void handleCopyShareLink()}
              className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1 text-[11px] font-medium text-[#d4a054] hover:border-[#d4a054]"
            >
              {copiedLink ? "✓ Link copiado" : "Copiar link do local"}
            </button>
            {isEditingAllowed && onTogglePublicPreview && (
              <button
                type="button"
                onClick={onTogglePublicPreview}
                className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1 text-[11px] text-[#b9a48a] hover:border-[#d4a054] hover:text-[#f3e6d0]"
              >
                Ver visão pública
              </button>
            )}
            {isEditingAllowed && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void onMovePartyHere(pin)}
                className="rounded-lg border border-amber-700/60 bg-amber-950/35 px-2.5 py-1 text-[11px] font-medium text-amber-200 hover:bg-amber-900/40 disabled:opacity-50"
              >
                ⚑ Mover grupo p/ cá
              </button>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar detalhes do ponto"
          className="text-[#8f7b65] hover:text-white"
        >
          ✕
        </button>
      </div>

      {/* BLOCO RICO COMPARTILHADO (visão de consulta para jogador e resumo para o mestre) */}
      <div className="space-y-3.5">
        {!isEditingAllowed && (
          location?.publicDescription ? (
            <div className="space-y-1">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#d4a054]">
                Sobre este local
              </h3>
              <p className="whitespace-pre-wrap leading-relaxed text-[#d6c3a9]">
                {location.publicDescription}
              </p>
            </div>
          ) : (
            <p className="text-[#8f7b65]">
              Nenhuma descrição pública registrada para este local ainda.
            </p>
          )
        )}

        {/* Submapa futuro (cidade / masmorra / região) */}
        {linkedChildSubmap && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-[#d4a054]/45 bg-[#20160f] p-2.5">
            <div className="min-w-0">
              <p className="text-[10px] uppercase tracking-wider text-[#d4a054]">
                Submapa ({WORLD_MAP_SCALE_LABELS[linkedChildSubmap.mapScale ?? "region"]})
              </p>
              <p className="truncate font-semibold text-[#f3e6d0]">{linkedChildSubmap.name}</p>
            </div>
            <button
              type="button"
              onClick={() => onOpenSubmap(linkedChildSubmap.id)}
              className="shrink-0 rounded-lg bg-[#c45c26] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#d9692f]"
            >
              Abrir submapa →
            </button>
          </div>
        )}

        {/* Rotas conectadas a este local */}
        {connectedRoutes.length > 0 && (
          <div className="space-y-1.5 border-t border-[#3a2a1c] pt-3">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#d4a054]">
              Rotas conectadas ({connectedRoutes.length})
            </h3>
            <div className="space-y-1.5">
              {connectedRoutes.map((route) => {
                const otherPinId = route.fromPinId === pin.id ? route.toPinId : route.fromPinId;
                const otherPin = otherPinId ? pinById.get(otherPinId) : null;
                const otherLabel = otherPin
                  ? resolvePinDisplayLabel(otherPin, visibleLocationById)
                  : null;
                const metric = formatRouteMetricLabel(route);
                return (
                  <button
                    key={route.id}
                    type="button"
                    onClick={() => onSelectRoute(route.id)}
                    className="flex w-full items-center justify-between gap-2 rounded-xl border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-2 text-left hover:border-[#d4a054]/70"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium text-[#f3e6d0]">
                        {route.isCurrentRoute && <span className="mr-1 text-[#f5c469]">⚑</span>}
                        {route.name}
                      </p>
                      <p className="truncate text-[10px] text-[#8f7b65]">
                        {[
                          otherLabel ? `→ ${otherLabel}` : null,
                          WORLD_MAP_ROUTE_TRAVEL_META[route.travelType]?.label,
                          metric || null,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    </div>
                    <span className="shrink-0 text-[10px] text-[#d4a054]">Ver →</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Capítulos relacionados */}
        {relatedChapters.length > 0 && (
          <div className="space-y-1.5 border-t border-[#3a2a1c] pt-3">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#d4a054]">
              Capítulos ({relatedChapters.length})
            </h3>
            <div className="space-y-1.5">
              {relatedChapters.map((ch) => (
                <div
                  key={ch.id}
                  className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#f3e6d0]">
                      Cap. {ch.chapterNumber} · {ch.title}
                    </span>
                    <span className="rounded-full bg-[#241a13] px-2 py-0.5 text-[10px] text-[#b9a48a]">
                      {CHAPTER_STATUS_LABELS[ch.status] ?? ch.status}
                    </span>
                  </div>
                  {ch.objective && (
                    <p className="mt-1 text-[11px] text-[#d6c3a9]">{ch.objective}</p>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Encontros preparados vinculados (estritamente Só Mestre) */}
        {isEditingAllowed && linkedEncounters.length > 0 && (
          <div className="space-y-1.5 border-t border-[#3a2a1c] pt-3">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-purple-300">
              ⚔ Encontros preparados — Só GM ({linkedEncounters.length})
            </h3>
            <div className="space-y-1.5">
              {linkedEncounters.map((enc) => (
                <Link
                  key={enc.id}
                  href={`/mesa/${campaignId}?section=encounters&encounterId=${enc.id}`}
                  className="flex items-center justify-between gap-2 rounded-xl border border-purple-900/60 bg-purple-950/25 px-2.5 py-2 hover:border-purple-400/70"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium text-purple-100">{enc.title}</p>
                    <p className="text-[10px] text-purple-300/80">
                      {enc.unitCount} unidade(s) · rascunho rev {enc.draftRevision}
                      {enc.publishedVersion > 0 ? ` · pub v${enc.publishedVersion}` : ""}
                    </p>
                  </div>
                  <span className="shrink-0 text-[10px] text-purple-200">Abrir →</span>
                </Link>
              ))}
            </div>
          </div>
        )}

        {/* Imagens / Handouts vinculados */}
        {attachedAssets.length > 0 && (
          <div className="space-y-2 border-t border-[#3a2a1c] pt-3">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#d4a054]">
              Imagens do local ({attachedAssets.length})
            </h3>
            <div className="grid grid-cols-2 gap-2">
              {attachedAssets.map((asset) => (
                <button
                  key={asset.id}
                  type="button"
                  onClick={() => setLightboxAsset(asset)}
                  className="group overflow-hidden rounded-xl border border-[#3a2a1c] bg-[#140f0c] text-left hover:border-[#d4a054]"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={asset.url}
                    alt={asset.filename}
                    className="h-24 w-full object-cover transition-transform group-hover:scale-105 motion-reduce:transition-none"
                  />
                  <p className="truncate px-2 py-1 text-[10px] text-[#b9a48a]">{asset.filename}</p>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Mapa tático permitido (somente referência — NUNCA inicia combate ao clicar!) */}
        {linkedTacticalMap && (
          <div className="space-y-1.5 border-t border-[#3a2a1c] pt-3">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#d4a054]">
              Mapa tático associado
            </h3>
            <div className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-[#f3e6d0]">{linkedTacticalMap.title}</span>
                <span className="rounded-full bg-[#241a13] px-2 py-0.5 text-[10px] text-[#f0c36a]">
                  {linkedTacticalMap.category}
                </span>
              </div>
              <p className="mt-1 text-[10px] text-[#8f7b65]">
                Referência de terreno (grid 1,5 m) — abrir ou consultar não inicia combate.
              </p>
              {isEditingAllowed && (
                <Link
                  href={`/mesa/${campaignId}?section=maps&mapId=${linkedTacticalMap.id}`}
                  className="mt-1.5 inline-flex text-[11px] font-medium text-[#d4a054] hover:underline"
                >
                  Abrir no editor de mapas táticos →
                </Link>
              )}
            </div>
          </div>
        )}

        {/* NPCs conhecidos (visão jogador) */}
        {!isEditingAllowed && npcsAtLocation.length > 0 && (
          <div className="space-y-2 border-t border-[#3a2a1c] pt-3">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#d4a054]">
              NPCs conhecidos ({npcsAtLocation.length})
            </h3>
            <div className="space-y-2">
              {npcsAtLocation.map((npc) => (
                <div
                  key={npc.id}
                  className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#f3e6d0]">{npc.name}</span>
                    <span className="rounded-full bg-[#2b1f16] px-2 py-0.5 text-[10px] text-[#f0c36a]">
                      {ATTITUDE_LABELS[npc.attitude] ?? npc.attitude}
                    </span>
                  </div>
                  {(npc.titleRole || npc.faction) && (
                    <p className="text-[11px] text-[#8f7b65]">
                      {[npc.titleRole, npc.faction].filter(Boolean).join(" · ")}
                    </p>
                  )}
                  {npc.publicDescription && (
                    <p className="mt-1 text-[#d6c3a9]">{npc.publicDescription}</p>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* CONTROLES DO MESTRE */}
      {isEditingAllowed && (
        <div className="space-y-5 border-t border-[#3a2a1c] pt-4">
          {/* Painel explícito de Revelação e Exploração */}
          <section className="space-y-2.5 rounded-xl border border-sky-900/60 bg-sky-950/20 p-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-sky-300">
                Revelação & Exploração
              </h3>
              <span className="text-[10px] text-sky-200/75">Somente ação do mestre</span>
            </div>
            <p className="text-[11px] text-[#b9a48a]">
              Locais nunca são revelados por hover ou zoom. Escolha quem conhece este ponto e seu
              status na campanha.
            </p>

            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleExplicitReveal("party", "discovered")}
                className="rounded-lg bg-sky-700 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-sky-600 disabled:opacity-50"
              >
                Revelar p/ grupo
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void handleExplicitReveal(
                    currentScope === "gm-secret" ? "party" : currentScope,
                    "visited",
                  )
                }
                className="rounded-lg bg-emerald-700 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-600 disabled:opacity-50"
              >
                ✓ Marcar visitado
              </button>
              {currentScope !== "gm-secret" && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleExplicitReveal("gm-secret", "unexplored")}
                  className="rounded-lg border border-purple-700/70 bg-purple-950/50 px-2.5 py-1.5 text-[11px] text-purple-200 hover:bg-purple-900/50 disabled:opacity-50"
                >
                  Ocultar (Só GM)
                </button>
              )}
            </div>

            <div className="space-y-1.5 pt-1 text-[11px] text-[#b9a48a]">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={recordDiscoveryEvent}
                  onChange={(e) => setRecordDiscoveryEvent(e.target.checked)}
                />
                Registrar descoberta/chegada na timeline da jornada
              </label>
              {recordDiscoveryEvent && (
                <input
                  value={revealDayLabel}
                  onChange={(e) => setRevealDayLabel(e.target.value)}
                  placeholder="Rótulo do dia (opcional, ex.: Dia 3)"
                  className="w-full rounded-lg border border-[#3a2a1c] bg-[#120d0a] px-2.5 py-1 text-[11px] text-[#f3e6d0]"
                />
              )}
              {location && location.visibility === "gm-secret" && (
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={alsoPublishLocation}
                    onChange={(e) => setAlsoPublishLocation(e.target.checked)}
                  />
                  Tornar local vinculado ({location.name}) público no Hub também
                </label>
              )}
            </div>
          </section>

          {pinRevealScope === "public" && location && location.visibility === "gm-secret" && (
            <div className="rounded-xl border border-amber-700/60 bg-amber-950/40 p-2.5 text-[11px] text-amber-200">
              Este pin está marcado como <strong>público</strong>, mas o local vinculado (
              <strong>{location.name}</strong>) ainda está <strong>Só Mestre</strong>. Jogadores
              não verão o ponto até que o local seja público ou o escopo seja &quot;Descoberto pelo
              grupo&quot; / &quot;Membros específicos&quot;.
            </div>
          )}

          {/* Formulário completo do marcador */}
          <form onSubmit={handleSavePin} className="space-y-3">
            <label className="flex flex-col gap-1 text-[#b9a48a]">
              Rótulo no mapa (opcional — usa o nome do local se vazio)
              <input
                value={pinLabelOverride}
                onChange={(e) => setPinLabelOverride(e.target.value)}
                placeholder={location?.name ?? "Ex.: Lotharan"}
                className="rounded-lg border border-[#3a2a1c] bg-[#120d0a] px-2.5 py-1.5 text-[#f3e6d0]"
              />
            </label>

            <div className="grid grid-cols-2 gap-2">
              <label className="flex flex-col gap-1 text-[#b9a48a]">
                Ícone / Estilo
                <select
                  value={pinStyle}
                  onChange={(e) => setPinStyle(e.target.value as GmWorldMapPinStyle)}
                  className="rounded-lg border border-[#3a2a1c] bg-[#120d0a] px-2 py-1.5 text-[#f3e6d0]"
                >
                  {Object.entries(WORLD_MAP_PIN_STYLE_META).map(([k, meta]) => (
                    <option key={k} value={k}>
                      {meta.shortGlyph} {meta.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1 text-[#b9a48a]">
                Status de exploração
                <select
                  value={pinExploration}
                  onChange={(e) =>
                    setPinExploration(e.target.value as GmWorldMapExplorationStatus)
                  }
                  className="rounded-lg border border-[#3a2a1c] bg-[#120d0a] px-2 py-1.5 text-[#f3e6d0]"
                >
                  {Object.entries(WORLD_MAP_EXPLORATION_LABELS).map(([k, lbl]) => (
                    <option key={k} value={k}>
                      {lbl}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <label className="flex flex-col gap-1 text-[#b9a48a]">
              Escopo de revelação / visibilidade
              <select
                aria-label="Escopo de revelação do pin"
                value={pinRevealScope}
                onChange={(e) => setPinRevealScope(e.target.value as GmWorldMapRevealScope)}
                className="rounded-lg border border-[#3a2a1c] bg-[#120d0a] px-2 py-1.5 text-[#f3e6d0]"
              >
                {Object.entries(WORLD_MAP_REVEAL_SCOPE_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>
                    {lbl}
                  </option>
                ))}
              </select>
            </label>

            {pinRevealScope === "members" && (
              <div className="space-y-1.5 rounded-xl border border-sky-900/50 bg-[#120d0a] p-2.5">
                <p className="text-[11px] font-medium text-sky-200">
                  Membros que conhecem este local:
                </p>
                {playerMembers.length === 0 ? (
                  <p className="text-[10px] text-[#8f7b65]">
                    Nenhum jogador ingressou nesta campanha ainda.
                  </p>
                ) : (
                  <div className="space-y-1">
                    {playerMembers.map((m) => (
                      <label key={m.userId} className="flex items-center gap-2 text-[11px]">
                        <input
                          type="checkbox"
                          checked={pinRevealedMembers.includes(m.userId)}
                          onChange={() =>
                            setPinRevealedMembers((cur) => toggleInList(cur, m.userId))
                          }
                        />
                        <span>{m.alias}</span>
                      </label>
                    ))}
                  </div>
                )}
              </div>
            )}

            {fogEnabled && (
              <label className="flex flex-col gap-1 text-[#b9a48a]">
                Raio de clareira na névoa ({Math.round(pinRevealRadius * 100)}%)
                <input
                  type="range"
                  min={0.04}
                  max={0.35}
                  step={0.01}
                  value={pinRevealRadius}
                  onChange={(e) => setPinRevealRadius(Number(e.target.value))}
                />
              </label>
            )}

            <div className="grid grid-cols-3 gap-2">
              <label className="flex flex-col gap-1 text-[#b9a48a]">
                X (0..1)
                <input
                  type="number"
                  step="any"
                  min={0}
                  max={1}
                  value={pinX}
                  onChange={(e) => setPinX(e.target.value)}
                  className="rounded-lg border border-[#3a2a1c] bg-[#120d0a] px-2 py-1.5 font-mono text-[#f3e6d0]"
                />
              </label>
              <label className="flex flex-col gap-1 text-[#b9a48a]">
                Y (0..1)
                <input
                  type="number"
                  step="any"
                  min={0}
                  max={1}
                  value={pinY}
                  onChange={(e) => setPinY(e.target.value)}
                  className="rounded-lg border border-[#3a2a1c] bg-[#120d0a] px-2 py-1.5 font-mono text-[#f3e6d0]"
                />
              </label>
              <label className="flex flex-col gap-1 text-[#b9a48a]">
                Âncora
                <select
                  value={pinAnchorStatus}
                  onChange={(e) =>
                    setPinAnchorStatus(e.target.value as GmWorldMapAnchorStatus)
                  }
                  className="rounded-lg border border-[#3a2a1c] bg-[#120d0a] px-2 py-1.5 text-[#f3e6d0]"
                >
                  <option value="confirmed">Confirmada</option>
                  <option value="needs-review">Revisar</option>
                </select>
              </label>
            </div>

            <label className="flex flex-col gap-1 text-[#b9a48a]">
              Local vinculado (cadastro único da campanha)
              <select
                value={pinLocationId}
                onChange={(e) => setPinLocationId(e.target.value)}
                className="rounded-lg border border-[#3a2a1c] bg-[#120d0a] px-2 py-1.5 text-[#f3e6d0]"
              >
                <option value="">Sem local vinculado (rascunho)</option>
                {allLocations.map((loc) => (
                  <option key={loc.id} value={loc.id}>
                    {loc.name} ({LOCATION_KIND_LABELS[loc.kind]}
                    {loc.visibility === "gm-secret" ? " · Só GM" : ""})
                  </option>
                ))}
              </select>
            </label>

            {/* Mapa tático + permissão explícita para jogadores */}
            <div className="space-y-1.5">
              <label className="flex flex-col gap-1 text-[#b9a48a]">
                Mapa tático associado (opcional — não inicia combate)
                <select
                  value={pinLinkedMapId}
                  onChange={(e) => setPinLinkedMapId(e.target.value)}
                  className="rounded-lg border border-[#3a2a1c] bg-[#120d0a] px-2 py-1.5 text-[#f3e6d0]"
                >
                  <option value="">Nenhum mapa tático</option>
                  {tacticalMaps.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.title} ({m.status === "published" ? "Publicado" : "Rascunho"})
                    </option>
                  ))}
                </select>
              </label>
              {pinLinkedMapId && (
                <label className="flex items-center gap-2 text-[11px] text-[#b9a48a]">
                  <input
                    type="checkbox"
                    checked={pinLinkedMapPublic}
                    onChange={(e) => setPinLinkedMapPublic(e.target.checked)}
                  />
                  Exibir referência deste mapa tático aos jogadores (se publicado)
                </label>
              )}
            </div>

            {/* Submapa futuro (cidade / masmorra / região) */}
            {submapCandidates.length > 0 && (
              <label className="flex flex-col gap-1 text-[#b9a48a]">
                Submapa vinculado (cidade / masmorra / região)
                <select
                  value={pinChildSubmapId}
                  onChange={(e) => setPinChildSubmapId(e.target.value)}
                  className="rounded-lg border border-[#3a2a1c] bg-[#120d0a] px-2 py-1.5 text-[#f3e6d0]"
                >
                  <option value="">Nenhum submapa</option>
                  {submapCandidates.map((m) => (
                    <option key={m.id} value={m.id}>
                      v{m.version} · {m.name} ({WORLD_MAP_SCALE_LABELS[m.mapScale ?? "world"]})
                    </option>
                  ))}
                </select>
              </label>
            )}

            {/* Associação de capítulos */}
            {chapters.length > 0 && (
              <details className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-2.5">
                <summary className="cursor-pointer font-medium text-[#d4a054]">
                  Capítulos vinculados ({pinLinkedChapters.length})
                </summary>
                <div className="mt-2 max-h-36 space-y-1 overflow-y-auto">
                  {chapters.map((ch) => (
                    <label key={ch.id} className="flex items-center gap-2 text-[11px]">
                      <input
                        type="checkbox"
                        checked={pinLinkedChapters.includes(ch.id)}
                        onChange={() =>
                          setPinLinkedChapters((cur) => toggleInList(cur, ch.id))
                        }
                      />
                      <span className="truncate">
                        Cap. {ch.chapterNumber} · {ch.title}
                        {ch.visibility === "gm-secret" ? " (Só GM)" : ""}
                      </span>
                    </label>
                  ))}
                </div>
              </details>
            )}

            {/* Associação de imagens/handouts */}
            {pinAssets.length > 0 && (
              <details className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-2.5">
                <summary className="cursor-pointer font-medium text-[#d4a054]">
                  Imagens / Handouts do local ({pinLinkedAssets.length})
                </summary>
                <div className="mt-2 max-h-36 space-y-1 overflow-y-auto">
                  {pinAssets.map((asset) => (
                    <label key={asset.id} className="flex items-center gap-2 text-[11px]">
                      <input
                        type="checkbox"
                        checked={pinLinkedAssets.includes(asset.id)}
                        onChange={() =>
                          setPinLinkedAssets((cur) => toggleInList(cur, asset.id))
                        }
                      />
                      <span className="truncate">
                        {asset.filename}
                        {asset.visibility === "gm-secret" ? " (Só GM)" : ""}
                      </span>
                    </label>
                  ))}
                </div>
              </details>
            )}

            {/* Associação de encontros (Só GM) */}
            {encounters.length > 0 && (
              <details className="rounded-xl border border-purple-900/50 bg-[#140f0c] p-2.5">
                <summary className="cursor-pointer font-medium text-purple-200">
                  ⚔ Encontros vinculados — Só GM ({pinLinkedEncounters.length})
                </summary>
                <div className="mt-2 max-h-36 space-y-1 overflow-y-auto">
                  {encounters.map((enc) => (
                    <label key={enc.id} className="flex items-center gap-2 text-[11px]">
                      <input
                        type="checkbox"
                        checked={pinLinkedEncounters.includes(enc.id)}
                        onChange={() =>
                          setPinLinkedEncounters((cur) => toggleInList(cur, enc.id))
                        }
                      />
                      <span className="truncate">
                        {enc.title} ({enc.unitCount} unid.)
                      </span>
                    </label>
                  ))}
                </div>
              </details>
            )}

            <label className="flex flex-col gap-1 text-[#b9a48a]">
              Notas privadas do marcador (só GM)
              <textarea
                rows={2}
                value={pinNotes}
                onChange={(e) => setPinNotes(e.target.value)}
                placeholder="Anotações de bastidores sobre este ponto..."
                className="rounded-lg border border-purple-900/50 bg-[#120d0a] px-2.5 py-1.5 text-[#f3e6d0]"
              />
            </label>

            <div className="flex items-center justify-between gap-2 pt-1">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleDeletePin()}
                className="rounded-lg border border-red-900/70 px-3 py-1.5 text-red-300 hover:bg-red-950/40 disabled:opacity-50"
              >
                Remover ponto
              </button>
              <button
                type="submit"
                disabled={busy}
                className="rounded-lg bg-[#c45c26] px-4 py-1.5 font-semibold text-white hover:bg-[#d9692f] disabled:opacity-50"
              >
                {busy ? "Salvando..." : "Salvar ponto"}
              </button>
            </div>
          </form>

          {/* Criar local inline se sem local */}
          {!location && (
            <div className="space-y-2 border-t border-[#3a2a1c] pt-3">
              {!showInlineCreateLoc ? (
                <button
                  type="button"
                  onClick={() => {
                    setInlineLocName(pinLabelOverride.trim() || "");
                    setShowInlineCreateLoc(true);
                  }}
                  className="w-full rounded-lg border border-[#d4a054]/50 bg-[#221812] px-3 py-2 font-medium text-[#f0c36a] hover:bg-[#2c1f16]"
                >
                  + Criar novo local e vincular a este ponto
                </button>
              ) : (
                <form
                  onSubmit={handleCreateAndLinkLocation}
                  className="space-y-2.5 rounded-xl border border-[#d4a054]/45 bg-[#140f0c] p-3"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[#f0c36a]">Novo Local da Campanha</span>
                    <button
                      type="button"
                      onClick={() => setShowInlineCreateLoc(false)}
                      className="text-[#8f7b65] hover:text-white"
                    >
                      ✕
                    </button>
                  </div>
                  <input
                    required
                    minLength={2}
                    value={inlineLocName}
                    onChange={(e) => setInlineLocName(e.target.value)}
                    placeholder="Nome do local"
                    className="w-full rounded-lg border border-[#3a2a1c] bg-[#1c140f] px-2.5 py-1.5 text-[#f3e6d0]"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={inlineLocKind}
                      onChange={(e) => setInlineLocKind(e.target.value as GmLocationKind)}
                      className="rounded-lg border border-[#3a2a1c] bg-[#1c140f] px-2 py-1.5 text-[#f3e6d0]"
                    >
                      {Object.entries(LOCATION_KIND_LABELS).map(([k, lbl]) => (
                        <option key={k} value={k}>
                          {lbl}
                        </option>
                      ))}
                    </select>
                    <select
                      value={inlineLocVisibility}
                      onChange={(e) =>
                        setInlineLocVisibility(e.target.value as GmContentVisibility)
                      }
                      className="rounded-lg border border-[#3a2a1c] bg-[#1c140f] px-2 py-1.5 text-[#f3e6d0]"
                    >
                      <option value="gm-secret">Só Mestre</option>
                      <option value="public">Público</option>
                    </select>
                  </div>
                  <textarea
                    rows={2}
                    value={inlineLocPublicDesc}
                    onChange={(e) => setInlineLocPublicDesc(e.target.value)}
                    placeholder="Descrição pública (opcional)"
                    className="w-full rounded-lg border border-[#3a2a1c] bg-[#1c140f] px-2.5 py-1.5 text-[#f3e6d0]"
                  />
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full rounded-lg bg-[#c45c26] px-3 py-1.5 font-semibold text-white"
                  >
                    Criar local e vincular
                  </button>
                </form>
              )}
            </div>
          )}

          {/* Edição direta do gmLocation */}
          {location && (
            <form
              onSubmit={handleSaveLinkedLocation}
              className="space-y-2.5 border-t border-[#3a2a1c] pt-3"
            >
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#d4a054]">
                Editar local vinculado ({location.name})
              </h3>
              <input
                required
                minLength={2}
                value={editLocName}
                onChange={(e) => setEditLocName(e.target.value)}
                className="w-full rounded-lg border border-[#3a2a1c] bg-[#120d0a] px-2.5 py-1.5 text-[#f3e6d0]"
              />
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={editLocKind}
                  onChange={(e) => setEditLocKind(e.target.value as GmLocationKind)}
                  className="rounded-lg border border-[#3a2a1c] bg-[#120d0a] px-2 py-1.5 text-[#f3e6d0]"
                >
                  {Object.entries(LOCATION_KIND_LABELS).map(([k, lbl]) => (
                    <option key={k} value={k}>
                      {lbl}
                    </option>
                  ))}
                </select>
                <select
                  value={editLocVisibility}
                  onChange={(e) => setEditLocVisibility(e.target.value as GmContentVisibility)}
                  className="rounded-lg border border-[#3a2a1c] bg-[#120d0a] px-2 py-1.5 text-[#f3e6d0]"
                >
                  <option value="public">Local público</option>
                  <option value="gm-secret">Local Só Mestre</option>
                </select>
              </div>
              <textarea
                rows={3}
                value={editLocPublicDesc}
                onChange={(e) => setEditLocPublicDesc(e.target.value)}
                placeholder="Descrição pública do local..."
                className="w-full rounded-lg border border-[#3a2a1c] bg-[#120d0a] px-2.5 py-1.5 text-[#f3e6d0]"
              />
              <textarea
                rows={2}
                value={editLocPrivateNotes}
                onChange={(e) => setEditLocPrivateNotes(e.target.value)}
                placeholder="Notas privadas do mestre sobre o local..."
                className="w-full rounded-lg border border-purple-900/50 bg-[#120d0a] px-2.5 py-1.5 text-[#f3e6d0]"
              />
              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-lg border border-[#d4a054]/70 bg-[#221812] px-3 py-1.5 font-medium text-[#f0c36a] hover:bg-[#2c1f16] disabled:opacity-50"
              >
                Salvar dados do local
              </button>
            </form>
          )}

          {/* NPCs associados ao local */}
          {location && (
            <div className="space-y-2.5 border-t border-[#3a2a1c] pt-3">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#d4a054]">
                NPCs neste local ({npcsAtLocation.length})
              </h3>
              {npcsAtLocation.length === 0 ? (
                <p className="text-[11px] text-[#8f7b65]">
                  Nenhum NPC associado a {location.name} ainda.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {npcsAtLocation.map((npc) => (
                    <div
                      key={npc.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1.5"
                    >
                      <div className="min-w-0">
                        <Link
                          href={`/mesa/${campaignId}?section=world&npcId=${npc.id}`}
                          className="truncate font-medium text-[#f3e6d0] hover:text-[#f0c36a]"
                        >
                          {npc.name}
                        </Link>
                        {npc.titleRole && (
                          <p className="truncate text-[10px] text-[#8f7b65]">{npc.titleRole}</p>
                        )}
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleAssignNpcLocation(npc.id, null)}
                        className="shrink-0 text-[10px] text-[#b9a48a] hover:text-red-300"
                      >
                        Desvincular
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {unassignedNpcs.length > 0 && (
                <div className="flex gap-1.5">
                  <select
                    aria-label="Associar NPC existente a este local"
                    value={assignNpcId}
                    onChange={(e) => setAssignNpcId(e.target.value)}
                    className="min-w-0 flex-1 rounded-lg border border-[#3a2a1c] bg-[#120d0a] px-2 py-1.5 text-[11px] text-[#f3e6d0]"
                  >
                    <option value="">Associar NPC existente...</option>
                    {unassignedNpcs.map((npc) => (
                      <option key={npc.id} value={npc.id}>
                        {npc.name}
                        {npc.titleRole ? ` (${npc.titleRole})` : ""}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={!assignNpcId || busy}
                    onClick={() => void handleAssignNpcLocation(assignNpcId, location.id)}
                    className="rounded-lg border border-[#d4a054]/60 px-2.5 py-1.5 text-[11px] font-medium text-[#f0c36a] disabled:opacity-40"
                  >
                    Vincular
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Lightbox para imagem/handout do local */}
      {lightboxAsset && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Visualizar imagem: ${lightboxAsset.filename}`}
          onClick={() => setLightboxAsset(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90dvh] max-w-3xl space-y-2 overflow-hidden rounded-2xl border border-[#d4a054]/50 bg-[#140f0c] p-3"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="truncate text-xs font-medium text-[#f0c36a]">
                {lightboxAsset.filename}
              </p>
              <button
                type="button"
                onClick={() => setLightboxAsset(null)}
                className="text-xs text-[#b9a48a] hover:text-white"
              >
                Fechar ✕
              </button>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={lightboxAsset.url}
              alt={lightboxAsset.filename}
              className="max-h-[78dvh] w-auto max-w-full rounded-lg object-contain"
            />
          </div>
        </div>
      )}
    </div>
  );
}
