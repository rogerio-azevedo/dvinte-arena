"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  projectLocationForViewer,
  projectNpcForViewer,
  type GmLocation,
  type GmNpc,
} from "@/lib/game/gm-campaign/organizer";
import {
  WORLD_MAP_EXPLORATION_LABELS,
  WORLD_MAP_PIN_STYLE_META,
  WORLD_MAP_SCALE_LABELS,
  projectWorldMapDetailForViewer,
  resolvePinDisplayLabel,
  type GmWorldMapAssetOption,
  type GmWorldMapChapterSummary,
  type GmWorldMapDetail,
  type GmWorldMapPayload,
  type GmWorldMapPin,
  type GmWorldMapPoint,
  type GmWorldMapScale,
  type GmWorldMapTacticalOption,
} from "@/lib/game/gm-campaign/world-map";
import { WorldMapImportModal } from "./WorldMapImportModal";
import { WorldMapJourneyPanel } from "./WorldMapJourneyPanel";
import { WorldMapPinDetailPanel } from "./WorldMapPinDetailPanel";
import { WorldMapRoutesPanel } from "./WorldMapRoutesPanel";
import { WorldMapViewer, type WorldMapFocusTarget } from "./WorldMapViewer";
import { GmApiClientError, gmFetch } from "./client-api";

type DrawerTab = "pins" | "routes" | "journey";

function readBrowserImageDimensions(file: File): Promise<{ width: number; height: number } | null> {
  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const dims =
        img.naturalWidth > 0 && img.naturalHeight > 0
          ? { width: img.naturalWidth, height: img.naturalHeight }
          : null;
      URL.revokeObjectURL(objectUrl);
      resolve(dims);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(null);
    };
    img.src = objectUrl;
  });
}

export function WorldMapPageClient({ campaignId }: { campaignId: string }) {
  const [payload, setPayload] = useState<GmWorldMapPayload | null>(null);
  const [requestedVersionId, setRequestedVersionId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Modos de visualização/edição
  const [previewAsPlayer, setPreviewAsPlayer] = useState(false);
  const [previewMemberId, setPreviewMemberId] = useState<string>("");
  const [addMode, setAddMode] = useState(false);
  const [routeDrawMode, setRouteDrawMode] = useState(false);
  const [placePartyMode, setPlacePartyMode] = useState(false);
  const [draftRouteWaypoints, setDraftRouteWaypoints] = useState<GmWorldMapPoint[]>([]);
  const [draftFromPinId, setDraftFromPinId] = useState<string | null>(null);
  const [draftToPinId, setDraftToPinId] = useState<string | null>(null);

  const [drawerOpen, setDrawerOpen] = useState(true);
  const [drawerTab, setDrawerTab] = useState<DrawerTab>("pins");
  const [selectedPinId, setSelectedPinId] = useState<string | null>(null);
  const [selectedRouteId, setSelectedRouteId] = useState<string | null>(null);
  const [highlightedEventId, setHighlightedEventId] = useState<string | null>(null);
  const [focusTarget, setFocusTarget] = useState<WorldMapFocusTarget | null>(null);
  const focusNonceRef = useRef(0);
  const deepLinkAppliedRef = useRef(false);

  // Modais auxiliares
  const [showNewVersionModal, setShowNewVersionModal] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [confirmPublishAction, setConfirmPublishAction] = useState<
    "publish" | "unpublish" | null
  >(null);

  // Filtros do diretório de pontos
  const [pinSearch, setPinSearch] = useState("");
  const [pinFilter, setPinFilter] = useState<
    "all" | "public" | "gm-secret" | "review" | "discovered" | "visited"
  >("all");

  // Formulário de criação / nova versão ou submapa
  const [newMapName, setNewMapName] = useState("Atlas do Mundo");
  const [newMapDesc, setNewMapDesc] = useState("");
  const [newMapScale, setNewMapScale] = useState<GmWorldMapScale>("world");
  const [selectedExistingAssetId, setSelectedExistingAssetId] = useState("");
  const [uploadingArt, setUploadingArt] = useState(false);

  // Metadados da versão atual
  const [metaName, setMetaName] = useState("");
  const [metaDescription, setMetaDescription] = useState("");
  const [metaFogEnabled, setMetaFogEnabled] = useState(false);
  const [metaMapScale, setMetaMapScale] = useState<GmWorldMapScale>("world");

  const focusPoint = useCallback((x: number, y: number, zoom = 2.2) => {
    focusNonceRef.current += 1;
    setFocusTarget({ x, y, zoom, nonce: focusNonceRef.current });
  }, []);

  const load = useCallback(
    async (overrideVersionId?: string | null) => {
      const targetVersion =
        overrideVersionId !== undefined ? overrideVersionId : requestedVersionId;
      const qs = targetVersion ? `?worldMapId=${encodeURIComponent(targetVersion)}` : "";
      try {
        const res = await gmFetch<GmWorldMapPayload>(`/api/mesa/${campaignId}/world-map${qs}`);
        setPayload(res);
        setError(null);
      } catch (err) {
        if (err instanceof GmApiClientError && err.status === 404 && targetVersion) {
          setRequestedVersionId(null);
          try {
            const fallback = await gmFetch<GmWorldMapPayload>(
              `/api/mesa/${campaignId}/world-map`,
            );
            setPayload(fallback);
            setError(null);
          } catch (inner) {
            setError(
              inner instanceof Error ? inner.message : "Falha ao carregar o mapa-múndi.",
            );
          }
        } else {
          setError(err instanceof Error ? err.message : "Falha ao carregar o mapa-múndi.");
        }
      } finally {
        setLoading(false);
      }
    },
    [campaignId, requestedVersionId],
  );

  useEffect(() => {
    let active = true;
    const qs = requestedVersionId
      ? `?worldMapId=${encodeURIComponent(requestedVersionId)}`
      : "";
    gmFetch<GmWorldMapPayload>(`/api/mesa/${campaignId}/world-map${qs}`)
      .then((res) => {
        if (!active) return;
        setPayload(res);
        setError(null);
        // Deep-link interno ?worldMapId=<id>&pin=<id>&location=<id>&route=<id>&event=<id>
        // (somente seleciona e foca — nunca inicia partida nem altera visibilidade!)
        if (!deepLinkAppliedRef.current && res.activeMap && typeof window !== "undefined") {
          const params = new URLSearchParams(window.location.search);
          const wmParam = params.get("worldMapId");
          if (
            wmParam &&
            requestedVersionId === null &&
            res.activeMap.id !== wmParam &&
            res.versions.some((v) => v.id === wmParam)
          ) {
            setRequestedVersionId(wmParam);
            return;
          }
          deepLinkAppliedRef.current = true;
          const pinParam = params.get("pin");
          const locParam = params.get("location");
          const routeParam = params.get("route");
          const eventParam = params.get("event");
          if (pinParam || locParam) {
            const targetPin = pinParam
              ? res.activeMap.pins.find((p) => p.id === pinParam)
              : locParam
                ? res.activeMap.pins.find((p) => p.locationId === locParam)
                : undefined;
            if (targetPin) {
              setSelectedPinId(targetPin.id);
              setDrawerTab("pins");
              setDrawerOpen(true);
              focusPoint(targetPin.x, targetPin.y, 2.4);
            }
          } else if (routeParam) {
            const targetRoute = (res.activeMap.routes ?? []).find((r) => r.id === routeParam);
            if (targetRoute) {
              setSelectedRouteId(targetRoute.id);
              setDrawerTab("routes");
              setDrawerOpen(true);
              const mid = targetRoute.waypoints[Math.floor(targetRoute.waypoints.length / 2)];
              if (mid) focusPoint(mid.x, mid.y, 2.0);
            }
          } else if (eventParam) {
            const targetEv = (res.activeMap.journeyEvents ?? []).find(
              (ev) => ev.id === eventParam,
            );
            if (targetEv) {
              setHighlightedEventId(targetEv.id);
              setDrawerTab("journey");
              setDrawerOpen(true);
              if (targetEv.x !== null && targetEv.y !== null) {
                focusPoint(targetEv.x, targetEv.y, 2.4);
              }
            }
          }
        }
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Falha ao carregar o mapa-múndi.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [campaignId, requestedVersionId, focusPoint]);

  const isActualGm = payload?.role === "gm";
  const effectiveRole: "gm" | "player" =
    isActualGm && !previewAsPlayer ? "gm" : "player";
  const isEditingAllowed = effectiveRole === "gm";

  const rawLocationById = useMemo(
    () => new Map((payload?.locations ?? []).map((l) => [l.id, l])),
    [payload],
  );

  const visibleChapters: GmWorldMapChapterSummary[] = useMemo(() => {
    const all = payload?.chapters ?? [];
    if (effectiveRole === "gm") return all;
    return all.filter((c) => c.visibility === "public");
  }, [payload, effectiveRole]);

  const visibleChapterIds = useMemo(
    () => new Set(visibleChapters.map((c) => c.id)),
    [visibleChapters],
  );

  const publicAssetIds = useMemo(
    () =>
      new Set(
        (payload?.pinAssets ?? payload?.availableAssets ?? [])
          .filter((a) => a.visibility === "public")
          .map((a) => a.id),
      ),
    [payload],
  );

  const publishedTacticalMapIds = useMemo(
    () =>
      new Set(
        (payload?.tacticalMaps ?? [])
          .filter((m) => m.status === "published")
          .map((m) => m.id),
      ),
    [payload],
  );

  const publishedSubmapIds = useMemo(
    () =>
      new Set(
        (payload?.versions ?? [])
          .filter((v) => v.status === "published" && v.visibility === "public" && !v.archivedAt)
          .map((v) => v.id),
      ),
    [payload],
  );

  const effectiveViewerUserId =
    effectiveRole === "player"
      ? previewAsPlayer
        ? previewMemberId || null
        : (payload?.viewerUserId ?? null)
      : (payload?.viewerUserId ?? null);

  const visibleMap: GmWorldMapDetail | null = useMemo(() => {
    if (!payload?.activeMap) return null;
    if (effectiveRole === "gm") return payload.activeMap;
    return projectWorldMapDetailForViewer(payload.activeMap, rawLocationById, "player", {
      viewerUserId: effectiveViewerUserId,
      permittedTacticalMapIds: publishedTacticalMapIds,
      visibleSubmapIds: publishedSubmapIds,
      visibleChapterIds,
      visibleAssetIds: publicAssetIds,
    });
  }, [
    payload,
    effectiveRole,
    rawLocationById,
    effectiveViewerUserId,
    publishedTacticalMapIds,
    publishedSubmapIds,
    visibleChapterIds,
    publicAssetIds,
  ]);

  // Deep-link ?pin= / ?location= é aplicado no carregamento inicial acima (sem cascading render)

  const visibleLocations: GmLocation[] = useMemo(() => {
    if (!payload) return [];
    if (effectiveRole === "gm") return payload.locations;
    const discoveredLocIds = new Set(
      (visibleMap?.pins ?? [])
        .filter((p) => p.locationId && (p.revealScope === "party" || p.revealScope === "members"))
        .map((p) => p.locationId!),
    );
    const list: GmLocation[] = [];
    for (const loc of payload.locations) {
      const projected = projectLocationForViewer(loc, "player");
      if (projected) {
        list.push(projected);
      } else if (discoveredLocIds.has(loc.id) && loc.archivedAt === null) {
        list.push({
          id: loc.id,
          campaignId: loc.campaignId,
          parentLocationId: loc.parentLocationId,
          name: loc.name,
          kind: loc.kind,
          visibility: "public",
          publicDescription: loc.publicDescription,
          tags: [...loc.tags],
          revision: loc.revision,
          archivedAt: null,
          createdAt: loc.createdAt,
          updatedAt: loc.updatedAt,
        });
      }
    }
    return list;
  }, [payload, effectiveRole, visibleMap]);

  const visibleLocationById = useMemo(
    () => new Map(visibleLocations.map((l) => [l.id, l])),
    [visibleLocations],
  );

  const visibleNpcs: GmNpc[] = useMemo(() => {
    if (!payload) return [];
    if (effectiveRole === "gm") return payload.npcs;
    return payload.npcs
      .map((n) => projectNpcForViewer(n, "player"))
      .filter((n): n is GmNpc => n !== null);
  }, [payload, effectiveRole]);

  const visibleTacticalMaps: GmWorldMapTacticalOption[] = useMemo(() => {
    const all = payload?.tacticalMaps ?? [];
    if (effectiveRole === "gm") return all;
    const permittedIds = new Set(
      (visibleMap?.pins ?? [])
        .map((p) => p.linkedMapId)
        .filter((id): id is string => Boolean(id)),
    );
    return all.filter((m) => m.status === "published" && permittedIds.has(m.id));
  }, [payload, effectiveRole, visibleMap]);

  const visiblePinAssets: GmWorldMapAssetOption[] = useMemo(() => {
    const all = payload?.pinAssets ?? payload?.availableAssets ?? [];
    if (effectiveRole === "gm") return all;
    const referenced = new Set<string>();
    for (const p of visibleMap?.pins ?? []) {
      for (const aid of p.linkedAssetIds ?? []) referenced.add(aid);
    }
    return all.filter((a) => a.visibility === "public" && referenced.has(a.id));
  }, [payload, effectiveRole, visibleMap]);

  const visibleRoutes = useMemo(() => visibleMap?.routes ?? [], [visibleMap]);
  const visibleJourneyEvents = useMemo(() => visibleMap?.journeyEvents ?? [], [visibleMap]);
  const visiblePartyState = visibleMap?.partyState ?? null;

  const partyHistoryTrail = useMemo<GmWorldMapPoint[]>(() => {
    const pts: GmWorldMapPoint[] = [];
    for (const ev of visibleJourneyEvents) {
      if (
        ev.x !== null &&
        ev.y !== null &&
        (ev.kind === "departure" ||
          ev.kind === "arrival" ||
          ev.kind === "camp" ||
          ev.kind === "party_move")
      ) {
        pts.push({ x: ev.x, y: ev.y });
      }
    }
    if (visiblePartyState) {
      const last = pts[pts.length - 1];
      if (
        !last ||
        Math.abs(last.x - visiblePartyState.x) > 0.0005 ||
        Math.abs(last.y - visiblePartyState.y) > 0.0005
      ) {
        pts.push({ x: visiblePartyState.x, y: visiblePartyState.y });
      }
    }
    return pts;
  }, [visibleJourneyEvents, visiblePartyState]);

  const selectedPin: GmWorldMapPin | null = useMemo(() => {
    if (!visibleMap || !selectedPinId) return null;
    return visibleMap.pins.find((p) => p.id === selectedPinId) ?? null;
  }, [visibleMap, selectedPinId]);

  const selectedPinLocation: GmLocation | null = useMemo(() => {
    if (!selectedPin?.locationId) return null;
    return visibleLocationById.get(selectedPin.locationId) ?? null;
  }, [selectedPin, visibleLocationById]);

  const activeMapMetaKey = payload?.activeMap
    ? `${payload.activeMap.id}:${payload.activeMap.revision}`
    : "";
  const [lastSyncedMapMetaKey, setLastSyncedMapMetaKey] = useState("");
  if (activeMapMetaKey !== lastSyncedMapMetaKey) {
    setLastSyncedMapMetaKey(activeMapMetaKey);
    if (payload?.activeMap) {
      setMetaName(payload.activeMap.name);
      setMetaDescription(payload.activeMap.description);
      setMetaFogEnabled(Boolean(payload.activeMap.fogEnabled));
      setMetaMapScale(payload.activeMap.mapScale ?? "world");
    }
  }

  function clearInteractiveModes() {
    setAddMode(false);
    setRouteDrawMode(false);
    setPlacePartyMode(false);
    setDraftRouteWaypoints([]);
    setDraftFromPinId(null);
    setDraftToPinId(null);
  }

  // Upload de imagem + criação imediata de versão rascunho
  async function handleUploadAndCreateVersion(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setUploadingArt(true);
    setError(null);
    setFeedback(null);
    try {
      const browserDims = await readBrowserImageDimensions(file);
      const form = new FormData();
      form.append("file", file);
      form.append("kind", "world-map");
      form.append("visibility", "gm-secret");

      const uploadRes = await fetch(`/api/mesa/${campaignId}/assets`, {
        method: "POST",
        credentials: "same-origin",
        body: form,
      });
      const assetData = (await uploadRes.json().catch(() => null)) as {
        id?: string;
        detectedDimensions?: { width: number; height: number } | null;
        error?: string;
      } | null;
      if (!uploadRes.ok || !assetData?.id) {
        throw new Error(assetData?.error ?? "Falha ao enviar imagem do mapa-múndi.");
      }

      const dims = assetData.detectedDimensions ?? browserDims;
      const created = await gmFetch<GmWorldMapDetail>(`/api/mesa/${campaignId}/world-map`, {
        method: "POST",
        json: {
          mode: "asset",
          name: newMapName.trim() || file.name.replace(/\.[^.]+$/, "") || "Atlas do Mundo",
          description: newMapDesc.trim(),
          assetId: assetData.id,
          mapScale: newMapScale,
          ...(dims ? { imageWidth: dims.width, imageHeight: dims.height } : {}),
        },
      });

      setRequestedVersionId(created.id);
      setShowNewVersionModal(false);
      setSelectedPinId(null);
      setSelectedRouteId(null);
      setFeedback(
        `Versão v${created.version} criada em rascunho (${created.imageWidth}×${created.imageHeight}). Os jogadores só verão após você publicar.`,
      );
      await load(created.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao criar versão do atlas.");
    } finally {
      setUploadingArt(false);
    }
  }

  async function handleCreateFromExistingAsset(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedExistingAssetId) return;
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      const created = await gmFetch<GmWorldMapDetail>(`/api/mesa/${campaignId}/world-map`, {
        method: "POST",
        json: {
          mode: "asset",
          name: newMapName.trim() || "Atlas do Mundo",
          description: newMapDesc.trim(),
          assetId: selectedExistingAssetId,
          mapScale: newMapScale,
        },
      });
      setRequestedVersionId(created.id);
      setShowNewVersionModal(false);
      setSelectedPinId(null);
      setSelectedRouteId(null);
      setFeedback(`Versão v${created.version} criada em rascunho.`);
      await load(created.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao criar atlas com o arquivo escolhido.");
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateFromPilotElathar() {
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      const created = await gmFetch<GmWorldMapDetail>(`/api/mesa/${campaignId}/world-map`, {
        method: "POST",
        json: {
          mode: "pilot-elathar",
          name: newMapName.trim() || "Atlas de Elathar (Rascunho)",
          description: newMapDesc.trim(),
          mapScale: newMapScale,
        },
      });
      setRequestedVersionId(created.id);
      setShowNewVersionModal(false);
      setSelectedPinId(null);
      setSelectedRouteId(null);
      setFeedback(
        `Arte piloto 4K (${created.imageWidth}×${created.imageHeight}) carregada na versão v${created.version} em rascunho.`,
      );
      await load(created.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao carregar arte piloto.");
    } finally {
      setBusy(false);
    }
  }

  async function handlePublishOrUnpublish(action: "publish" | "unpublish") {
    const active = payload?.activeMap;
    if (!active) return;
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      const updated = await gmFetch<GmWorldMapDetail>(`/api/mesa/${campaignId}/world-map`, {
        method: "PATCH",
        json: {
          worldMapId: active.id,
          expectedRevision: active.revision,
          action,
        },
      });
      setConfirmPublishAction(null);
      setFeedback(
        action === "publish"
          ? `Versão v${updated.version} publicada! Jogadores agora veem o atlas e os elementos autorizados.`
          : `Publicação revogada. A versão v${updated.version} voltou para rascunho privado do mestre.`,
      );
      await load(updated.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao atualizar publicação.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveMapMetadata(e: React.FormEvent) {
    e.preventDefault();
    const active = payload?.activeMap;
    if (!active || !metaName.trim()) return;
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      await gmFetch(`/api/mesa/${campaignId}/world-map`, {
        method: "PATCH",
        json: {
          worldMapId: active.id,
          expectedRevision: active.revision,
          action: "update",
          name: metaName.trim(),
          description: metaDescription.trim(),
          fogEnabled: metaFogEnabled,
          mapScale: metaMapScale,
        },
      });
      setFeedback("Configurações do atlas salvas.");
      await load(active.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao salvar metadados do atlas.");
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleFogQuick() {
    const active = payload?.activeMap;
    if (!active || !isEditingAllowed) return;
    const nextFog = !Boolean(active.fogEnabled);
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      await gmFetch(`/api/mesa/${campaignId}/world-map`, {
        method: "PATCH",
        json: {
          worldMapId: active.id,
          expectedRevision: active.revision,
          action: "update",
          fogEnabled: nextFog,
        },
      });
      setFeedback(
        nextFog
          ? "Névoa leve de exploração ativada sobre áreas não descobertas."
          : "Névoa leve de exploração desativada.",
      );
      await load(active.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao alternar névoa de exploração.");
    } finally {
      setBusy(false);
    }
  }

  async function handleAddPinAt(x: number, y: number) {
    const active = payload?.activeMap;
    if (!active || !isEditingAllowed) return;
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await gmFetch<{ pin: GmWorldMapPin }>(`/api/mesa/${campaignId}/world-map/pins`, {
        method: "POST",
        json: {
          worldMapId: active.id,
          x,
          y,
          labelOverride: `Novo Ponto #${active.pins.length + 1}`,
          pinStyle: "city",
          visibility: "gm-secret",
          revealScope: "gm-secret",
          explorationStatus: "unexplored",
          anchorStatus: "confirmed",
        },
      });
      setAddMode(false);
      setSelectedPinId(res.pin.id);
      setDrawerTab("pins");
      setDrawerOpen(true);
      setFeedback("Ponto criado em rascunho (Só Mestre). Associe um local ou edite ao lado.");
      await load(active.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao adicionar ponto.");
    } finally {
      setBusy(false);
    }
  }

  async function handleMovePin(pinId: string, x: number, y: number) {
    const active = payload?.activeMap;
    const pin = active?.pins.find((p) => p.id === pinId);
    if (!active || !pin || !isEditingAllowed) return;

    setPayload((prev) => {
      if (!prev?.activeMap) return prev;
      return {
        ...prev,
        activeMap: {
          ...prev.activeMap,
          pins: prev.activeMap.pins.map((p) =>
            p.id === pinId ? { ...p, x, y, anchorStatus: "confirmed" } : p,
          ),
        },
      };
    });

    try {
      const updated = await gmFetch<GmWorldMapPin>(
        `/api/mesa/${campaignId}/world-map/pins/${pinId}`,
        {
          method: "PATCH",
          json: {
            expectedRevision: pin.revision,
            x,
            y,
            anchorStatus: "confirmed",
          },
        },
      );
      setPayload((prev) => {
        if (!prev?.activeMap) return prev;
        return {
          ...prev,
          activeMap: {
            ...prev.activeMap,
            pins: prev.activeMap.pins.map((p) => (p.id === pinId ? updated : p)),
          },
        };
      });
      setFeedback(`Posição salva (${x.toFixed(3)}, ${y.toFixed(3)}).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao reposicionar ponto.");
      await load(active.id);
    }
  }

  async function handlePlaceOrMoveParty(
    x: number,
    y: number,
    snapPinId: string | null = null,
    markVisited = false,
  ) {
    const active = payload?.activeMap;
    if (!active || !isEditingAllowed) return;
    const currentParty = active.partyState ?? null;
    const currentRoute = active.routes?.find((r) => r.isCurrentRoute) ?? null;

    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      await gmFetch(`/api/mesa/${campaignId}/world-map/party`, {
        method: "PUT",
        json: {
          worldMapId: active.id,
          ...(currentParty ? { expectedRevision: currentParty.revision } : {}),
          x,
          y,
          currentPinId: snapPinId,
          activeRouteId: currentParty?.activeRouteId ?? currentRoute?.id ?? null,
          label: currentParty?.label ?? "Grupo",
          statusNote: currentParty?.statusNote ?? "",
          visibility: currentParty?.visibility ?? "public",
          markPinVisited: markVisited && Boolean(snapPinId),
          recordHistory: true,
          historyKind: snapPinId ? "arrival" : "party_move",
        },
      });
      setPlacePartyMode(false);
      setFeedback("Marcador do grupo atualizado e registrado na timeline da campanha.");
      await load(active.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao mover marcador do grupo.");
    } finally {
      setBusy(false);
    }
  }

  function handleAddRouteWaypoint(x: number, y: number, snapPinId?: string | null) {
    setDraftRouteWaypoints((prev) => {
      if (prev.length === 0 && snapPinId) {
        setDraftFromPinId(snapPinId);
      } else if (snapPinId) {
        setDraftToPinId(snapPinId);
      }
      return [...prev, { x, y }];
    });
  }

  function focusOnPin(pin: GmWorldMapPin) {
    setSelectedPinId(pin.id);
    setSelectedRouteId(null);
    setDrawerTab("pins");
    focusPoint(pin.x, pin.y, 2.2);
  }

  const directoryPins = useMemo(() => {
    const list = visibleMap?.pins ?? [];
    const q = pinSearch.trim().toLowerCase();
    return list.filter((pin) => {
      const scope = pin.revealScope ?? (pin.visibility === "public" ? "public" : "gm-secret");
      if (pinFilter === "public" && scope === "gm-secret") return false;
      if (pinFilter === "gm-secret" && scope !== "gm-secret") return false;
      if (pinFilter === "review" && pin.anchorStatus !== "needs-review") return false;
      if (pinFilter === "discovered" && pin.explorationStatus !== "discovered") return false;
      if (pinFilter === "visited" && pin.explorationStatus !== "visited") return false;
      if (!q) return true;
      const label = resolvePinDisplayLabel(pin, visibleLocationById).toLowerCase();
      return label.includes(q);
    });
  }, [visibleMap, pinFilter, pinSearch, visibleLocationById]);

  const npcsAtSelectedLocation = useMemo(() => {
    if (!selectedPin?.locationId) return [];
    return visibleNpcs.filter((n) => n.locationId === selectedPin.locationId);
  }, [selectedPin, visibleNpcs]);

  const unassignedNpcsForLocation = useMemo(() => {
    if (!selectedPin?.locationId || !isEditingAllowed) return [];
    return visibleNpcs.filter((n) => n.locationId !== selectedPin.locationId);
  }, [selectedPin, visibleNpcs, isEditingAllowed]);

  const needsReviewCount = useMemo(() => {
    if (!isEditingAllowed || !payload?.activeMap) return 0;
    return payload.activeMap.pins.filter((p) => p.anchorStatus === "needs-review").length;
  }, [isEditingAllowed, payload]);

  const primaryWorldVersion = useMemo(
    () =>
      (payload?.versions ?? []).find(
        (v) => (v.mapScale ?? "world") === "world" && v.id !== visibleMap?.id,
      ) ?? null,
    [payload, visibleMap],
  );

  if (loading) {
    return (
      <div className="flex h-dvh items-center justify-center bg-[#0a1217] text-sm text-[#b9a48a]">
        Carregando atlas da campanha...
      </div>
    );
  }

  if (!payload) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-2xl flex-col items-center justify-center gap-4 px-4 py-12 text-center">
        <p className="rounded-xl border border-red-700/60 bg-red-950/40 px-4 py-3 text-sm text-red-200">
          {error ?? "Não foi possível abrir o mapa-múndi desta campanha."}
        </p>
        <Link
          href={`/mesa/${campaignId}?section=world`}
          className="text-sm text-[#d4a054] hover:underline"
        >
          ← Voltar ao painel da campanha
        </Link>
      </main>
    );
  }

  const rawActiveMap = payload.activeMap;
  const playerMembers = (payload.members ?? []).filter((m) => m.role === "player");

  return (
    <div className="flex min-h-[calc(100dvh-61px)] flex-col overflow-x-hidden bg-[#0a1217] text-[#f3e6d0] lg:h-[calc(100dvh-61px)] lg:overflow-hidden">
      {/* Barra superior compacta */}
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-[#3a2a1c] bg-[#16100c] px-3 py-2.5 sm:px-4">
        <div className="flex min-w-0 flex-wrap items-center gap-2.5">
          <Link
            href={`/mesa/${campaignId}?section=world`}
            className="rounded-lg border border-[#3a2a1c] bg-[#1f1611] px-2.5 py-1.5 text-xs font-medium text-[#d4a054] hover:border-[#d4a054]"
          >
            ← Hub
          </Link>
          {visibleMap && (visibleMap.mapScale ?? "world") !== "world" && primaryWorldVersion && (
            <button
              type="button"
              onClick={() => {
                setRequestedVersionId(primaryWorldVersion.id);
                setSelectedPinId(null);
                setSelectedRouteId(null);
                void load(primaryWorldVersion.id);
              }}
              className="rounded-lg border border-[#d4a054]/60 bg-[#261a11] px-2.5 py-1.5 text-xs font-medium text-[#f0c36a] hover:bg-[#322216]"
            >
              ← Voltar ao mapa-múndi
            </button>
          )}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="truncate text-sm font-semibold text-[#f3e6d0] sm:text-base">
                {visibleMap?.name ?? rawActiveMap?.name ?? "Mapa-múndi"}
              </h1>
              {rawActiveMap && isActualGm && (
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                    rawActiveMap.status === "published"
                      ? "bg-emerald-950/80 text-emerald-200"
                      : "bg-amber-950/80 text-amber-200"
                  }`}
                >
                  v{rawActiveMap.version} ·{" "}
                  {rawActiveMap.status === "published" ? "Publicado" : "Rascunho"}
                </span>
              )}
              {visibleMap && (visibleMap.mapScale ?? "world") !== "world" && (
                <span className="rounded-full bg-sky-950/80 px-2 py-0.5 text-[10px] font-medium text-sky-200">
                  {WORLD_MAP_SCALE_LABELS[visibleMap.mapScale ?? "region"]}
                </span>
              )}
            </div>
            <p className="truncate text-[11px] text-[#8f7b65]">{payload.campaignTitle}</p>
          </div>
        </div>

        {/* Controles do mestre e toggle de painel */}
        <div className="flex flex-wrap items-center gap-1.5">
          {isActualGm && payload.versions.length > 0 && (
            <select
              aria-label="Selecionar versão do atlas"
              value={rawActiveMap?.id ?? ""}
              onChange={(e) => {
                const nextId = e.target.value;
                setRequestedVersionId(nextId);
                setSelectedPinId(null);
                setSelectedRouteId(null);
                clearInteractiveModes();
                void load(nextId);
              }}
              className="rounded-lg border border-[#3a2a1c] bg-[#1d140f] px-2.5 py-1.5 text-xs text-[#f3e6d0]"
            >
              {payload.versions.map((v) => (
                <option key={v.id} value={v.id}>
                  v{v.version} · {v.name} ({v.status === "published" ? "Publicado" : "Rascunho"})
                </option>
              ))}
            </select>
          )}

          {isActualGm && (
            <>
              <button
                type="button"
                onClick={() => {
                  setNewMapName(
                    rawActiveMap
                      ? `${rawActiveMap.name} (v${(payload.versions[0]?.version ?? 0) + 1})`
                      : "Atlas do Mundo",
                  );
                  setNewMapScale("world");
                  setShowNewVersionModal(true);
                }}
                className="rounded-lg border border-[#3a2a1c] bg-[#1f1611] px-2.5 py-1.5 text-xs font-medium text-[#f3e6d0] hover:border-[#d4a054]"
              >
                + Nova versão
              </button>

              <button
                type="button"
                onClick={() => {
                  setPreviewAsPlayer((v) => !v);
                  clearInteractiveModes();
                }}
                aria-pressed={previewAsPlayer}
                className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium ${
                  previewAsPlayer
                    ? "border-amber-400 bg-amber-950/70 text-amber-100"
                    : "border-[#3a2a1c] bg-[#1f1611] text-[#b9a48a] hover:text-[#f3e6d0]"
                }`}
              >
                {previewAsPlayer ? "Sair de Como jogador" : "Como jogador"}
              </button>

              {rawActiveMap && !previewAsPlayer && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    setConfirmPublishAction(
                      rawActiveMap.status === "published" ? "unpublish" : "publish",
                    )
                  }
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50 ${
                    rawActiveMap.status === "published"
                      ? "border border-emerald-700/70 bg-emerald-950/60 text-emerald-200 hover:bg-emerald-900/60"
                      : "bg-[#c45c26] hover:bg-[#d9692f]"
                  }`}
                >
                  {rawActiveMap.status === "published"
                    ? "Revogar publicação"
                    : "Publicar versão"}
                </button>
              )}
            </>
          )}

          {visibleMap && (
            <button
              type="button"
              onClick={() => setDrawerOpen((v) => !v)}
              aria-expanded={drawerOpen}
              className="rounded-lg border border-[#3a2a1c] bg-[#1f1611] px-2.5 py-1.5 text-xs text-[#b9a48a] hover:text-[#f3e6d0]"
            >
              {drawerOpen ? "Ocultar painel" : "Painel do atlas"}
            </button>
          )}
        </div>
      </header>

      {/* Banner de prévia Como jogador (com filtro opcional por membro) */}
      {previewAsPlayer && isActualGm && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-700/60 bg-amber-950/45 px-4 py-2 text-xs text-amber-100">
          <span>
            <strong>Prévia: Como jogador.</strong> Rascunhos, rotas privadas, perigos, notas do
            mestre e locais ocultos estão filtrados exatamente como na visão dos jogadores.
          </span>
          {playerMembers.length > 0 && (
            <label className="flex items-center gap-1.5 text-[11px]">
              <span>Simular membro:</span>
              <select
                aria-label="Simular membro na prévia como jogador"
                value={previewMemberId}
                onChange={(e) => setPreviewMemberId(e.target.value)}
                className="rounded-md border border-amber-600/60 bg-[#1d140f] px-2 py-0.5 text-[11px] text-amber-100"
              >
                <option value="">Grupo (visão geral)</option>
                {playerMembers.map((m) => (
                  <option key={m.userId} value={m.userId}>
                    {m.alias}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      )}

      {error && (
        <div className="flex items-center justify-between border-b border-red-700/60 bg-red-950/50 px-4 py-2 text-xs text-red-200">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            className="ml-3 text-red-300 hover:text-white"
          >
            ✕
          </button>
        </div>
      )}

      {feedback && (
        <div className="flex items-center justify-between border-b border-emerald-700/60 bg-emerald-950/45 px-4 py-2 text-xs text-emerald-200">
          <span>{feedback}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="ml-3 text-emerald-300 hover:text-white"
          >
            ✕
          </button>
        </div>
      )}

      {/* Confirmação explícita de publicação / revogação */}
      {confirmPublishAction && rawActiveMap && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#d4a054]/60 bg-[#271b13] px-4 py-2.5 text-xs">
          <p className="text-[#f3e6d0]">
            {confirmPublishAction === "publish" ? (
              <>
                Confirmar publicação da <strong>v{rawActiveMap.version} ({rawActiveMap.name})</strong>?
                A imagem e os{" "}
                <strong>{rawActiveMap.publicPinCount} ponto(s) autorizados</strong> ficarão visíveis
                para os jogadores conforme o escopo de revelação. Versões anteriores continuam
                salvas como histórico reversível.
              </>
            ) : (
              <>
                Confirmar revogação da publicação de{" "}
                <strong>v{rawActiveMap.version} ({rawActiveMap.name})</strong>? Os jogadores
                deixarão de ver o mapa imediatamente até que uma versão seja publicada novamente.
              </>
            )}
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setConfirmPublishAction(null)}
              className="rounded-lg border border-[#3a2a1c] px-3 py-1 text-[#b9a48a]"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handlePublishOrUnpublish(confirmPublishAction)}
              className="rounded-lg bg-[#c45c26] px-3.5 py-1 font-semibold text-white hover:bg-[#d9692f] disabled:opacity-50"
            >
              {busy
                ? "Aplicando..."
                : confirmPublishAction === "publish"
                  ? "Confirmar publicação"
                  : "Confirmar revogação"}
            </button>
          </div>
        </div>
      )}

      {/* Corpo principal */}
      {!visibleMap ? (
        <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col items-center justify-center gap-6 px-4 py-10">
          {!isEditingAllowed ? (
            <div className="space-y-3 rounded-2xl border border-[#3a2a1c] bg-[#18110d] p-8 text-center">
              <p className="text-2xl text-[#d4a054]" aria-hidden="true">
                ✦
              </p>
              <h2 className="text-lg font-semibold text-[#f0c36a]">
                {previewAsPlayer && rawActiveMap
                  ? "Atlas ainda em rascunho"
                  : "Nenhum mapa-múndi publicado"}
              </h2>
              <p className="max-w-md text-xs text-[#b9a48a]">
                {previewAsPlayer && rawActiveMap
                  ? `A versão v${rawActiveMap.version} está em rascunho. Quando você clicar em "Publicar versão", ela aparecerá aqui para os jogadores.`
                  : "O mestre ainda não publicou um mapa-múndi para esta campanha."}
              </p>
              {previewAsPlayer ? (
                <button
                  type="button"
                  onClick={() => setPreviewAsPlayer(false)}
                  className="rounded-lg bg-[#c45c26] px-4 py-2 text-xs font-semibold text-white"
                >
                  Voltar à visão do mestre
                </button>
              ) : (
                <Link
                  href={`/mesa/${campaignId}?section=world`}
                  className="inline-block rounded-lg border border-[#d4a054]/60 px-4 py-2 text-xs font-medium text-[#f0c36a]"
                >
                  ← Voltar ao Hub da Campanha
                </Link>
              )}
            </div>
          ) : (
            <section className="w-full space-y-5 rounded-2xl border border-[#d4a054]/40 bg-[#1a130e] p-6 shadow-2xl">
              <div className="space-y-1">
                <h2 className="text-lg font-semibold text-[#f0c36a]">
                  Configurar Mapa-múndi da Campanha
                </h2>
                <p className="text-xs text-[#b9a48a]">
                  Cada campanha possui seu próprio atlas. Envie uma imagem panorâmica (PNG, JPEG
                  ou WebP até 4 MB) ou selecione um arquivo já enviado — tudo começa como{" "}
                  <strong>rascunho privado</strong> até você publicar.
                </p>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="flex flex-col gap-1 text-xs text-[#b9a48a]">
                  Nome do atlas
                  <input
                    value={newMapName}
                    onChange={(e) => setNewMapName(e.target.value)}
                    placeholder="Ex.: Atlas do Continente"
                    className="rounded-lg border border-[#3a2a1c] bg-[#130e0b] px-3 py-2 text-xs text-[#f3e6d0]"
                  />
                </label>
                <label className="flex flex-col gap-1 text-xs text-[#b9a48a]">
                  Descrição (opcional)
                  <input
                    value={newMapDesc}
                    onChange={(e) => setNewMapDesc(e.target.value)}
                    placeholder="Ex.: Era das Cinzas · Revisão 1"
                    className="rounded-lg border border-[#3a2a1c] bg-[#130e0b] px-3 py-2 text-xs text-[#f3e6d0]"
                  />
                </label>
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-3 rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-4">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[#d4a054]">
                    1. Enviar arte do mapa
                  </h3>
                  <p className="text-xs text-[#b9a48a]">
                    Aceita PNG, JPEG ou WebP de até 4 MB. Sem textos físicos: você adicionará os
                    nomes como marcadores editáveis.
                  </p>
                  <label
                    className={`inline-flex cursor-pointer items-center justify-center rounded-lg px-4 py-2 text-xs font-semibold text-white ${
                      payload.r2Configured
                        ? "bg-[#c45c26] hover:bg-[#d9692f]"
                        : "cursor-not-allowed bg-stone-700 opacity-60"
                    }`}
                  >
                    {uploadingArt ? "Enviando imagem..." : "Escolher imagem e criar rascunho"}
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      disabled={!payload.r2Configured || uploadingArt}
                      onChange={(e) => void handleUploadAndCreateVersion(e)}
                      className="sr-only"
                    />
                  </label>
                  {!payload.r2Configured && (
                    <p className="text-[11px] text-amber-300">
                      Storage Cloudflare R2 não configurado neste ambiente local.
                    </p>
                  )}
                </div>

                <form
                  onSubmit={handleCreateFromExistingAsset}
                  className="space-y-3 rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-4"
                >
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[#d4a054]">
                    2. Usar imagem já enviada
                  </h3>
                  {payload.availableAssets.length > 0 ? (
                    <>
                      <select
                        value={selectedExistingAssetId}
                        onChange={(e) => setSelectedExistingAssetId(e.target.value)}
                        className="w-full rounded-lg border border-[#3a2a1c] bg-[#1d140f] px-2.5 py-2 text-xs text-[#f3e6d0]"
                      >
                        <option value="">Selecione um arquivo da campanha...</option>
                        {payload.availableAssets.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.filename} ({Math.round(a.sizeBytes / 1024)} KB)
                          </option>
                        ))}
                      </select>
                      <button
                        type="submit"
                        disabled={!selectedExistingAssetId || busy}
                        className="rounded-lg border border-[#d4a054] px-3.5 py-1.5 text-xs font-medium text-[#f0c36a] hover:bg-[#d4a054]/10 disabled:opacity-40"
                      >
                        Criar rascunho com esta imagem
                      </button>
                    </>
                  ) : (
                    <p className="text-xs text-[#8f7b65]">
                      Nenhuma imagem cadastrada nesta campanha ainda.
                    </p>
                  )}
                </form>
              </div>

              {payload.pilotArtAvailable && payload.pilotArtInfo && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-sky-800/60 bg-sky-950/25 p-4 text-xs">
                  <div className="space-y-0.5">
                    <p className="font-semibold text-sky-200">
                      Arte piloto local disponível (opcional · somente com sua confirmação)
                    </p>
                    <p className="text-[11px] text-sky-100/80">
                      {payload.pilotArtInfo.filename} · {payload.pilotArtInfo.width}×
                      {payload.pilotArtInfo.height} px · cria um rascunho privado nesta campanha
                      sem pins automáticos.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleCreateFromPilotElathar()}
                    className="rounded-lg bg-sky-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-600 disabled:opacity-50"
                  >
                    {busy ? "Carregando..." : "Carregar arte piloto em rascunho"}
                  </button>
                </div>
              )}
            </section>
          )}
        </main>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
          {/* Área panorâmica do visualizador */}
          <div className="relative flex h-[62dvh] min-h-[380px] flex-none flex-col lg:h-auto lg:min-h-0 lg:flex-1">
            {/* Barra de ferramentas de edição do mestre (flutuante no topo esquerdo) */}
            {isEditingAllowed && (
              <div className="absolute left-2 top-2 z-30 flex max-w-[calc(100%-1rem)] flex-wrap items-center gap-1 rounded-xl border border-[#3a2a1c]/90 bg-[#140f0c]/90 p-1 text-xs shadow-xl backdrop-blur-md sm:left-3 sm:top-3 sm:gap-1.5 sm:p-1.5">
                <button
                  type="button"
                  onClick={clearInteractiveModes}
                  aria-pressed={!addMode && !routeDrawMode && !placePartyMode}
                  className={`rounded-lg px-2.5 py-1.5 text-[11px] font-medium ${
                    !addMode && !routeDrawMode && !placePartyMode
                      ? "bg-[#c45c26] text-white"
                      : "text-[#b9a48a] hover:bg-[#221812] hover:text-[#f3e6d0]"
                  }`}
                >
                  Mover / Selecionar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const next = !addMode;
                    clearInteractiveModes();
                    setAddMode(next);
                  }}
                  aria-pressed={addMode}
                  className={`rounded-lg px-2.5 py-1.5 text-[11px] font-medium ${
                    addMode
                      ? "bg-[#d4a054] text-[#140f0c]"
                      : "border border-[#3a2a1c] text-[#f0c36a] hover:border-[#d4a054]"
                  }`}
                >
                  + Ponto
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const next = !routeDrawMode;
                    clearInteractiveModes();
                    setRouteDrawMode(next);
                    if (next) {
                      setSelectedPinId(null);
                      setSelectedRouteId(null);
                      setDrawerTab("routes");
                      setDrawerOpen(true);
                    }
                  }}
                  aria-pressed={routeDrawMode}
                  className={`rounded-lg px-2.5 py-1.5 text-[11px] font-medium ${
                    routeDrawMode
                      ? "bg-sky-500 text-[#0b141a]"
                      : "border border-[#3a2a1c] text-sky-200 hover:border-sky-400"
                  }`}
                >
                  + Rota
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const next = !placePartyMode;
                    clearInteractiveModes();
                    setPlacePartyMode(next);
                    if (next) {
                      setDrawerTab("journey");
                      setDrawerOpen(true);
                    }
                  }}
                  aria-pressed={placePartyMode}
                  className={`rounded-lg px-2.5 py-1.5 text-[11px] font-medium ${
                    placePartyMode
                      ? "bg-amber-400 text-[#140f0c]"
                      : "border border-[#3a2a1c] text-amber-200 hover:border-amber-400"
                  }`}
                >
                  ⚑ Grupo
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleToggleFogQuick()}
                  aria-pressed={Boolean(visibleMap.fogEnabled)}
                  title="Ativa ou desativa a camada de névoa leve sobre áreas não descobertas"
                  className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-medium ${
                    visibleMap.fogEnabled
                      ? "border-sky-500/70 bg-sky-950/60 text-sky-200"
                      : "border-[#3a2a1c] text-[#b9a48a] hover:border-[#d4a054]"
                  }`}
                >
                  Névoa: {visibleMap.fogEnabled ? "ON" : "OFF"}
                </button>
                <button
                  type="button"
                  onClick={() => setShowImportModal(true)}
                  className="rounded-lg border border-[#3a2a1c] px-2.5 py-1.5 text-[11px] font-medium text-[#d6c3a9] hover:border-[#d4a054]"
                >
                  Importar locais
                </button>
                {needsReviewCount > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedPinId(null);
                      setDrawerTab("pins");
                      setPinFilter("review");
                      setDrawerOpen(true);
                    }}
                    className="rounded-lg border border-amber-600/70 bg-amber-950/60 px-2.5 py-1.5 text-[11px] font-medium text-amber-200"
                  >
                    {needsReviewCount} âncora(s) p/ revisar
                  </button>
                )}
              </div>
            )}

            <WorldMapViewer
              imageUrl={visibleMap.imageUrl}
              imageWidth={visibleMap.imageWidth}
              imageHeight={visibleMap.imageHeight}
              alt={visibleMap.name}
              pins={visibleMap.pins}
              locationById={visibleLocationById}
              selectedPinId={selectedPinId}
              onSelectPin={(id) => {
                setSelectedPinId(id);
                if (id) {
                  setSelectedRouteId(null);
                  setDrawerTab("pins");
                  setDrawerOpen(true);
                }
              }}
              routes={visibleRoutes}
              selectedRouteId={selectedRouteId}
              onSelectRoute={(id) => {
                setSelectedRouteId(id);
                if (id) {
                  setSelectedPinId(null);
                  setDrawerTab("routes");
                  setDrawerOpen(true);
                }
              }}
              draftRouteWaypoints={draftRouteWaypoints}
              routeDrawMode={routeDrawMode}
              onAddRouteWaypoint={handleAddRouteWaypoint}
              partyState={visiblePartyState}
              partyHistoryTrail={partyHistoryTrail}
              journeyEvents={visibleJourneyEvents}
              selectedEventId={highlightedEventId}
              onSelectEvent={(eventId) => {
                setHighlightedEventId(eventId);
                setSelectedPinId(null);
                setSelectedRouteId(null);
                setDrawerTab("journey");
                setDrawerOpen(true);
                const ev = visibleJourneyEvents.find((e) => e.id === eventId);
                if (ev && ev.x !== null && ev.y !== null) {
                  focusPoint(ev.x, ev.y, 2.2);
                }
              }}
              placePartyMode={placePartyMode}
              onPlacePartyAt={(x, y, snapPinId) =>
                void handlePlaceOrMoveParty(x, y, snapPinId ?? null, Boolean(snapPinId))
              }
              onMoveParty={(x, y) => void handlePlaceOrMoveParty(x, y, null, false)}
              fogEnabled={Boolean(visibleMap.fogEnabled)}
              editable={isEditingAllowed}
              addMode={addMode}
              onAddPinAt={(x, y) => void handleAddPinAt(x, y)}
              onMovePin={(id, x, y) => void handleMovePin(id, x, y)}
              focusTarget={focusTarget}
              isGmView={isEditingAllowed}
              className="min-h-0 flex-1"
            />
          </div>

          {/* Painel lateral (Pontos / Rotas / Jornada) */}
          {drawerOpen && (
            <aside
              aria-label="Detalhes e editor do atlas"
              className="flex w-full shrink-0 flex-col border-t border-[#3a2a1c] bg-[#18110d] lg:h-full lg:w-[380px] lg:border-l lg:border-t-0 xl:w-[410px]"
            >
              {/* Abas do painel lateral */}
              <div
                role="tablist"
                aria-label="Seções do painel do atlas"
                className="grid grid-cols-3 border-b border-[#3a2a1c] bg-[#130e0b] p-1 text-xs"
              >
                {(
                  [
                    ["pins", `Pontos (${visibleMap.pins.length})`],
                    ["routes", `Rotas (${visibleRoutes.length})`],
                    ["journey", `Jornada (${visibleJourneyEvents.length})`],
                  ] as const
                ).map(([tabId, label]) => (
                  <button
                    key={tabId}
                    type="button"
                    role="tab"
                    aria-selected={drawerTab === tabId}
                    onClick={() => {
                      setDrawerTab(tabId);
                      if (tabId !== "pins") setSelectedPinId(null);
                      if (tabId !== "routes") setSelectedRouteId(null);
                    }}
                    className={`rounded-lg px-2 py-1.5 text-[11px] font-medium transition-colors ${
                      drawerTab === tabId
                        ? "bg-[#2a1d14] text-[#f0c36a] shadow-inner"
                        : "text-[#8f7b65] hover:text-[#f3e6d0]"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="flex-1 space-y-4 overflow-y-auto p-4 text-xs">
                {drawerTab === "routes" ? (
                  <WorldMapRoutesPanel
                    campaignId={campaignId}
                    worldMapId={visibleMap.id}
                    routes={visibleRoutes}
                    pins={visibleMap.pins}
                    visibleLocationById={visibleLocationById}
                    members={payload.members ?? []}
                    selectedRouteId={selectedRouteId}
                    onSelectRoute={setSelectedRouteId}
                    onFocusPoint={focusPoint}
                    isEditingAllowed={isEditingAllowed}
                    routeDrawMode={routeDrawMode}
                    draftWaypoints={draftRouteWaypoints}
                    draftFromPinId={draftFromPinId}
                    draftToPinId={draftToPinId}
                    onStartDrawRoute={() => {
                      clearInteractiveModes();
                      setRouteDrawMode(true);
                    }}
                    onCancelDrawRoute={() => {
                      setRouteDrawMode(false);
                      setDraftRouteWaypoints([]);
                      setDraftFromPinId(null);
                      setDraftToPinId(null);
                    }}
                    onUndoDraftWaypoint={() =>
                      setDraftRouteWaypoints((prev) => prev.slice(0, -1))
                    }
                    busy={busy}
                    onBusyChange={setBusy}
                    onError={setError}
                    onFeedback={setFeedback}
                    onReload={() => load(visibleMap.id)}
                  />
                ) : drawerTab === "journey" ? (
                  <WorldMapJourneyPanel
                    campaignId={campaignId}
                    worldMapId={visibleMap.id}
                    partyState={visiblePartyState}
                    journeyEvents={visibleJourneyEvents}
                    pins={visibleMap.pins}
                    routes={visibleRoutes}
                    chapters={visibleChapters}
                    encounters={isEditingAllowed ? (payload.encounters ?? []) : []}
                    highlightedEventId={highlightedEventId}
                    members={payload.members ?? []}
                    visibleLocationById={visibleLocationById}
                    isEditingAllowed={isEditingAllowed}
                    placePartyMode={placePartyMode}
                    onTogglePlacePartyMode={() => {
                      const next = !placePartyMode;
                      clearInteractiveModes();
                      setPlacePartyMode(next);
                    }}
                    onFocusPoint={focusPoint}
                    busy={busy}
                    onBusyChange={setBusy}
                    onError={setError}
                    onFeedback={setFeedback}
                    onReload={() => load(visibleMap.id)}
                  />
                ) : selectedPin ? (
                  <WorldMapPinDetailPanel
                    campaignId={campaignId}
                    worldMapId={visibleMap.id}
                    pin={selectedPin}
                    pinCount={visibleMap.pins.length}
                    location={selectedPinLocation}
                    allLocations={payload.locations}
                    allPins={visibleMap.pins}
                    visibleLocationById={visibleLocationById}
                    npcsAtLocation={npcsAtSelectedLocation}
                    unassignedNpcs={unassignedNpcsForLocation}
                    chapters={visibleChapters}
                    pinAssets={visiblePinAssets}
                    tacticalMaps={visibleTacticalMaps}
                    encounters={isEditingAllowed ? (payload.encounters ?? []) : []}
                    versions={payload.versions}
                    routes={visibleRoutes}
                    members={payload.members ?? []}
                    isEditingAllowed={isEditingAllowed}
                    fogEnabled={Boolean(visibleMap.fogEnabled)}
                    busy={busy}
                    onBusyChange={setBusy}
                    onError={setError}
                    onFeedback={setFeedback}
                    onClose={() => setSelectedPinId(null)}
                    onReload={() => load(visibleMap.id)}
                    onSelectRoute={(routeId) => {
                      setSelectedPinId(null);
                      setSelectedRouteId(routeId);
                      setDrawerTab("routes");
                    }}
                    onOpenSubmap={(submapId) => {
                      setRequestedVersionId(submapId);
                      setSelectedPinId(null);
                      setSelectedRouteId(null);
                      clearInteractiveModes();
                      void load(submapId);
                    }}
                    onMovePartyHere={(pin) =>
                      handlePlaceOrMoveParty(pin.x, pin.y, pin.id, true)
                    }
                    onTogglePublicPreview={
                      isActualGm
                        ? () => {
                            setPreviewAsPlayer(true);
                            clearInteractiveModes();
                          }
                        : undefined
                    }
                  />
                ) : (
                  /* DIRETÓRIO DE PONTOS */
                  <div className="space-y-4">
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <h2 className="text-sm font-semibold text-[#f0c36a]">
                          Pontos do Atlas ({visibleMap.pins.length})
                        </h2>
                        <span className="text-[10px] text-[#8f7b65]">
                          {visibleMap.imageWidth}×{visibleMap.imageHeight}
                        </span>
                      </div>

                      <input
                        value={pinSearch}
                        onChange={(e) => setPinSearch(e.target.value)}
                        placeholder="Filtrar lugares..."
                        aria-label="Filtrar lugares no mapa"
                        className="w-full rounded-lg border border-[#3a2a1c] bg-[#120d0a] px-2.5 py-1.5 text-xs text-[#f3e6d0]"
                      />

                      <div className="flex flex-wrap gap-1">
                        {(isEditingAllowed
                          ? ([
                              ["all", "Todos"],
                              ["public", "Visíveis"],
                              ["gm-secret", "Só GM"],
                              ["discovered", "Descobertos"],
                              ["visited", "Visitados"],
                              ["review", "Revisar"],
                            ] as const)
                          : ([
                              ["all", "Todos"],
                              ["discovered", "Descobertos"],
                              ["visited", "Visitados"],
                            ] as const)
                        ).map(([id, lbl]) => (
                          <button
                            key={id}
                            type="button"
                            onClick={() => setPinFilter(id)}
                            className={`rounded-md px-2 py-1 text-[10px] font-medium ${
                              pinFilter === id
                                ? "bg-[#c45c26] text-white"
                                : "border border-[#3a2a1c] bg-[#140f0c] text-[#b9a48a]"
                            }`}
                          >
                            {lbl}
                          </button>
                        ))}
                      </div>
                    </div>

                    {directoryPins.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-[#3a2a1c] bg-[#140f0c] p-5 text-center text-[#8f7b65]">
                        {visibleMap.pins.length === 0
                          ? isEditingAllowed
                            ? "Nenhum ponto marcado nesta versão ainda. Use '+ Ponto' ou 'Importar locais'."
                            : "Nenhum ponto revelado neste atlas ainda."
                          : "Nenhum ponto corresponde ao filtro atual."}
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        {directoryPins.map((pin) => {
                          const label = resolvePinDisplayLabel(pin, visibleLocationById);
                          const meta =
                            WORLD_MAP_PIN_STYLE_META[pin.pinStyle] ??
                            WORLD_MAP_PIN_STYLE_META.city;
                          const scope =
                            pin.revealScope ??
                            (pin.visibility === "public" ? "public" : "gm-secret");
                          return (
                            <button
                              key={pin.id}
                              type="button"
                              onClick={() => focusOnPin(pin)}
                              className="flex w-full items-center justify-between gap-2 rounded-xl border border-[#3a2a1c] bg-[#140f0c] px-3 py-2 text-left hover:border-[#d4a054]/70"
                            >
                              <div className="flex min-w-0 items-center gap-2">
                                <span
                                  aria-hidden="true"
                                  style={{
                                    backgroundColor: meta.accentBg,
                                    borderColor: meta.accentBorder,
                                    color: meta.accentText,
                                  }}
                                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-[11px]"
                                >
                                  {meta.shortGlyph}
                                </span>
                                <div className="min-w-0">
                                  <p className="truncate font-medium text-[#f3e6d0]">{label}</p>
                                  <p className="text-[10px] text-[#8f7b65]">
                                    {meta.label}
                                    {pin.explorationStatus &&
                                    pin.explorationStatus !== "unexplored"
                                      ? ` · ${WORLD_MAP_EXPLORATION_LABELS[pin.explorationStatus]}`
                                      : ""}
                                  </p>
                                </div>
                              </div>
                              <div className="flex shrink-0 items-center gap-1">
                                {pin.explorationStatus === "visited" && (
                                  <span className="rounded bg-emerald-950/75 px-1.5 py-0.5 text-[9px] text-emerald-200">
                                    ✓
                                  </span>
                                )}
                                {isEditingAllowed && scope === "gm-secret" && (
                                  <span className="rounded bg-purple-950/75 px-1.5 py-0.5 text-[9px] text-purple-200">
                                    GM
                                  </span>
                                )}
                                {isEditingAllowed && scope === "members" && (
                                  <span className="rounded bg-sky-950/75 px-1.5 py-0.5 text-[9px] text-sky-200">
                                    Membros
                                  </span>
                                )}
                                {isEditingAllowed && pin.anchorStatus === "needs-review" && (
                                  <span className="rounded bg-amber-950/75 px-1.5 py-0.5 text-[9px] text-amber-200">
                                    Revisar
                                  </span>
                                )}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {/* Configurações da versão atual (GM) */}
                    {isEditingAllowed && rawActiveMap && (
                      <form
                        onSubmit={handleSaveMapMetadata}
                        className="space-y-2.5 border-t border-[#3a2a1c] pt-4"
                      >
                        <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#d4a054]">
                          Versão v{rawActiveMap.version}
                        </h3>
                        <label className="flex flex-col gap-1 text-[#b9a48a]">
                          Título
                          <input
                            required
                            minLength={2}
                            value={metaName}
                            onChange={(e) => setMetaName(e.target.value)}
                            className="rounded-lg border border-[#3a2a1c] bg-[#120d0a] px-2.5 py-1.5 text-[#f3e6d0]"
                          />
                        </label>
                        <label className="flex flex-col gap-1 text-[#b9a48a]">
                          Escala cartográfica
                          <select
                            value={metaMapScale}
                            onChange={(e) =>
                              setMetaMapScale(e.target.value as GmWorldMapScale)
                            }
                            className="rounded-lg border border-[#3a2a1c] bg-[#120d0a] px-2.5 py-1.5 text-[#f3e6d0]"
                          >
                            {Object.entries(WORLD_MAP_SCALE_LABELS).map(([k, lbl]) => (
                              <option key={k} value={k}>
                                {lbl}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="flex flex-col gap-1 text-[#b9a48a]">
                          Descrição
                          <textarea
                            rows={2}
                            value={metaDescription}
                            onChange={(e) => setMetaDescription(e.target.value)}
                            className="rounded-lg border border-[#3a2a1c] bg-[#120d0a] px-2.5 py-1.5 text-[#f3e6d0]"
                          />
                        </label>
                        <label className="flex items-center gap-2 text-[11px] text-[#b9a48a]">
                          <input
                            type="checkbox"
                            checked={metaFogEnabled}
                            onChange={(e) => setMetaFogEnabled(e.target.checked)}
                          />
                          Ativar névoa leve sobre áreas não descobertas
                        </label>
                        <button
                          type="submit"
                          disabled={busy}
                          className="w-full rounded-lg border border-[#3a2a1c] bg-[#221812] px-3 py-1.5 font-medium text-[#f3e6d0] hover:border-[#d4a054]"
                        >
                          Salvar informações da versão
                        </button>
                      </form>
                    )}
                  </div>
                )}
              </div>
            </aside>
          )}
        </div>
      )}

      {/* Modal: criar nova versão ou submapa */}
      {showNewVersionModal && isActualGm && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Criar nova versão do mapa-múndi"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-xl space-y-4 rounded-2xl border border-[#d4a054]/45 bg-[#1b130e] p-5 text-xs shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-[#f0c36a]">
                Nova versão / Submapa (rascunho)
              </h2>
              <button
                type="button"
                onClick={() => setShowNewVersionModal(false)}
                className="text-[#8f7b65] hover:text-white"
              >
                ✕
              </button>
            </div>
            <p className="text-[#b9a48a]">
              Criar uma nova versão preserva integralmente a versão anterior e seus marcadores.
              Você também pode criar submapas de cidade, região ou masmorra para vincular a um
              ponto do mapa-múndi.
            </p>

            <div className="space-y-2">
              <label className="flex flex-col gap-1 text-[#b9a48a]">
                Nome
                <input
                  value={newMapName}
                  onChange={(e) => setNewMapName(e.target.value)}
                  className="rounded-lg border border-[#3a2a1c] bg-[#130e0b] px-3 py-1.5 text-[#f3e6d0]"
                />
              </label>
              <label className="flex flex-col gap-1 text-[#b9a48a]">
                Tipo / Escala
                <select
                  value={newMapScale}
                  onChange={(e) => setNewMapScale(e.target.value as GmWorldMapScale)}
                  className="rounded-lg border border-[#3a2a1c] bg-[#130e0b] px-3 py-1.5 text-[#f3e6d0]"
                >
                  {Object.entries(WORLD_MAP_SCALE_LABELS).map(([k, lbl]) => (
                    <option key={k} value={k}>
                      {lbl}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-[#b9a48a]">
                Descrição (opcional)
                <input
                  value={newMapDesc}
                  onChange={(e) => setNewMapDesc(e.target.value)}
                  className="rounded-lg border border-[#3a2a1c] bg-[#130e0b] px-3 py-1.5 text-[#f3e6d0]"
                />
              </label>
            </div>

            <div className="space-y-3 border-t border-[#3a2a1c] pt-3">
              <label
                className={`inline-flex cursor-pointer items-center justify-center rounded-lg px-4 py-2 font-semibold text-white ${
                  payload.r2Configured
                    ? "bg-[#c45c26] hover:bg-[#d9692f]"
                    : "cursor-not-allowed bg-stone-700 opacity-60"
                }`}
              >
                {uploadingArt ? "Enviando..." : "Enviar nova imagem (PNG/JPEG/WebP ≤ 4 MB)"}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  disabled={!payload.r2Configured || uploadingArt}
                  onChange={(e) => void handleUploadAndCreateVersion(e)}
                  className="sr-only"
                />
              </label>

              {payload.availableAssets.length > 0 && (
                <form onSubmit={handleCreateFromExistingAsset} className="flex gap-2">
                  <select
                    value={selectedExistingAssetId}
                    onChange={(e) => setSelectedExistingAssetId(e.target.value)}
                    className="min-w-0 flex-1 rounded-lg border border-[#3a2a1c] bg-[#130e0b] px-2.5 py-1.5 text-[#f3e6d0]"
                  >
                    <option value="">Ou reutilizar imagem da campanha...</option>
                    {payload.availableAssets.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.filename}
                      </option>
                    ))}
                  </select>
                  <button
                    type="submit"
                    disabled={!selectedExistingAssetId || busy}
                    className="rounded-lg border border-[#d4a054] px-3 py-1.5 font-medium text-[#f0c36a] disabled:opacity-40"
                  >
                    Criar
                  </button>
                </form>
              )}

              {payload.pilotArtAvailable && payload.pilotArtInfo && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleCreateFromPilotElathar()}
                  className="w-full rounded-lg border border-sky-700/70 bg-sky-950/35 px-3 py-2 font-medium text-sky-200 hover:bg-sky-900/40"
                >
                  Carregar arte piloto local ({payload.pilotArtInfo.filename} ·{" "}
                  {payload.pilotArtInfo.width}×{payload.pilotArtInfo.height})
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal: importador de locais em rascunho */}
      {showImportModal && rawActiveMap && isActualGm && (
        <WorldMapImportModal
          campaignId={campaignId}
          worldMapId={rawActiveMap.id}
          onClose={() => setShowImportModal(false)}
          onImported={async (msg) => {
            setFeedback(msg);
            await load(rawActiveMap.id);
          }}
        />
      )}
    </div>
  );
}
