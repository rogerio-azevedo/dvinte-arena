"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  projectLocationForViewer,
  projectNpcForViewer,
  type GmContentVisibility,
  type GmLocation,
  type GmLocationKind,
  type GmNpc,
} from "@/lib/game/gm-campaign/organizer";
import {
  WORLD_MAP_PIN_STYLE_META,
  projectWorldMapDetailForViewer,
  resolvePinDisplayLabel,
  type GmWorldMapAnchorStatus,
  type GmWorldMapDetail,
  type GmWorldMapPayload,
  type GmWorldMapPin,
  type GmWorldMapPinStyle,
} from "@/lib/game/gm-campaign/world-map";
import { WorldMapImportModal } from "./WorldMapImportModal";
import { WorldMapViewer, type WorldMapFocusTarget } from "./WorldMapViewer";
import { GmApiClientError, gmFetch } from "./client-api";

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
  const [addMode, setAddMode] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(true);
  const [selectedPinId, setSelectedPinId] = useState<string | null>(null);
  const [focusTarget, setFocusTarget] = useState<WorldMapFocusTarget | null>(null);
  const focusNonceRef = useRef(0);

  // Modais auxiliares
  const [showNewVersionModal, setShowNewVersionModal] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [confirmPublishAction, setConfirmPublishAction] = useState<
    "publish" | "unpublish" | null
  >(null);

  // Filtros do diretório de pontos
  const [pinSearch, setPinSearch] = useState("");
  const [pinFilter, setPinFilter] = useState<"all" | "public" | "gm-secret" | "review">("all");

  // Formulário de criação / nova versão do atlas
  const [newMapName, setNewMapName] = useState("Atlas do Mundo");
  const [newMapDesc, setNewMapDesc] = useState("");
  const [selectedExistingAssetId, setSelectedExistingAssetId] = useState("");
  const [uploadingArt, setUploadingArt] = useState(false);

  // Formulário de edição do pin selecionado
  const [pinLabelOverride, setPinLabelOverride] = useState("");
  const [pinStyle, setPinStyle] = useState<GmWorldMapPinStyle>("city");
  const [pinVisibility, setPinVisibility] = useState<GmContentVisibility>("gm-secret");
  const [pinAnchorStatus, setPinAnchorStatus] = useState<GmWorldMapAnchorStatus>("confirmed");
  const [pinLocationId, setPinLocationId] = useState("");
  const [pinLinkedMapId, setPinLinkedMapId] = useState("");
  const [pinX, setPinX] = useState("0.5");
  const [pinY, setPinY] = useState("0.5");
  const [pinNotes, setPinNotes] = useState("");

  // Formulário inline para criar novo local vinculado ao pin
  const [showInlineCreateLoc, setShowInlineCreateLoc] = useState(false);
  const [inlineLocName, setInlineLocName] = useState("");
  const [inlineLocKind, setInlineLocKind] = useState<GmLocationKind>("settlement");
  const [inlineLocVisibility, setInlineLocVisibility] =
    useState<GmContentVisibility>("gm-secret");
  const [inlineLocPublicDesc, setInlineLocPublicDesc] = useState("");

  // Formulário inline para editar o local vinculado (reutilizando gmLocation)
  const [editLocName, setEditLocName] = useState("");
  const [editLocKind, setEditLocKind] = useState<GmLocationKind>("settlement");
  const [editLocVisibility, setEditLocVisibility] = useState<GmContentVisibility>("public");
  const [editLocPublicDesc, setEditLocPublicDesc] = useState("");
  const [editLocPrivateNotes, setEditLocPrivateNotes] = useState("");

  // Associação rápida de NPC ao local do pin
  const [assignNpcId, setAssignNpcId] = useState("");

  // Metadados da versão atual
  const [metaName, setMetaName] = useState("");
  const [metaDescription, setMetaDescription] = useState("");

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
          // Versão anterior removida/arquivada: recarrega padrão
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
  }, [campaignId, requestedVersionId]);

  const isActualGm = payload?.role === "gm";
  const effectiveRole: "gm" | "player" =
    isActualGm && !previewAsPlayer ? "gm" : "player";
  const isEditingAllowed = effectiveRole === "gm";

  // Mapa de localizações reais (para projeção anti-vazamento em preview "Como jogador")
  const rawLocationById = useMemo(
    () => new Map((payload?.locations ?? []).map((l) => [l.id, l])),
    [payload],
  );

  // Projeção fiel do que está visível no papel efetivo (GM vs Prévia Como Jogador vs Jogador real)
  const visibleMap: GmWorldMapDetail | null = useMemo(() => {
    if (!payload?.activeMap) return null;
    if (effectiveRole === "gm") return payload.activeMap;
    return projectWorldMapDetailForViewer(payload.activeMap, rawLocationById, "player");
  }, [payload, effectiveRole, rawLocationById]);

  const visibleLocations: GmLocation[] = useMemo(() => {
    if (!payload) return [];
    if (effectiveRole === "gm") return payload.locations;
    return payload.locations
      .map((l) => projectLocationForViewer(l, "player"))
      .filter((l): l is GmLocation => l !== null);
  }, [payload, effectiveRole]);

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

  const selectedPin: GmWorldMapPin | null = useMemo(() => {
    if (!visibleMap || !selectedPinId) return null;
    return visibleMap.pins.find((p) => p.id === selectedPinId) ?? null;
  }, [visibleMap, selectedPinId]);

  const selectedPinLocation: GmLocation | null = useMemo(() => {
    if (!selectedPin?.locationId) return null;
    return visibleLocationById.get(selectedPin.locationId) ?? null;
  }, [selectedPin, visibleLocationById]);

  // Sincroniza campos do formulário quando o pin selecionado ou sua revisão muda
  const selectedPinSyncKey = selectedPin
    ? `${selectedPin.id}:${selectedPin.revision}:${selectedPin.x}:${selectedPin.y}`
    : "";
  const [lastSyncedPinKey, setLastSyncedPinKey] = useState("");
  if (selectedPinSyncKey !== lastSyncedPinKey) {
    setLastSyncedPinKey(selectedPinSyncKey);
    if (selectedPin) {
      setPinLabelOverride(selectedPin.labelOverride ?? "");
      setPinStyle(selectedPin.pinStyle);
      setPinVisibility(selectedPin.visibility);
      setPinAnchorStatus(selectedPin.anchorStatus);
      setPinLocationId(selectedPin.locationId ?? "");
      setPinLinkedMapId(selectedPin.linkedMapId ?? "");
      setPinX(selectedPin.x.toFixed(4));
      setPinY(selectedPin.y.toFixed(4));
      setPinNotes(selectedPin.notes ?? "");
      setShowInlineCreateLoc(false);
    }
  }

  const selectedLocSyncKey = selectedPinLocation
    ? `${selectedPinLocation.id}:${selectedPinLocation.revision}`
    : "";
  const [lastSyncedLocKey, setLastSyncedLocKey] = useState("");
  if (selectedLocSyncKey !== lastSyncedLocKey) {
    setLastSyncedLocKey(selectedLocSyncKey);
    if (selectedPinLocation) {
      setEditLocName(selectedPinLocation.name);
      setEditLocKind(selectedPinLocation.kind);
      setEditLocVisibility(selectedPinLocation.visibility);
      setEditLocPublicDesc(selectedPinLocation.publicDescription);
      setEditLocPrivateNotes(selectedPinLocation.privateNotes ?? "");
    }
  }

  const activeMapMetaKey = payload?.activeMap
    ? `${payload.activeMap.id}:${payload.activeMap.revision}`
    : "";
  const [lastSyncedMapMetaKey, setLastSyncedMapMetaKey] = useState("");
  if (activeMapMetaKey !== lastSyncedMapMetaKey) {
    setLastSyncedMapMetaKey(activeMapMetaKey);
    if (payload?.activeMap) {
      setMetaName(payload.activeMap.name);
      setMetaDescription(payload.activeMap.description);
    }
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
          ...(dims ? { imageWidth: dims.width, imageHeight: dims.height } : {}),
        },
      });

      setRequestedVersionId(created.id);
      setShowNewVersionModal(false);
      setSelectedPinId(null);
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
        },
      });
      setRequestedVersionId(created.id);
      setShowNewVersionModal(false);
      setSelectedPinId(null);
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
        },
      });
      setRequestedVersionId(created.id);
      setShowNewVersionModal(false);
      setSelectedPinId(null);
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
          ? `Versão v${updated.version} publicada! Jogadores agora veem o atlas e os pontos marcados como públicos.`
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
        },
      });
      setFeedback("Metadados do atlas salvos.");
      await load(active.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao salvar metadados do atlas.");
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
          anchorStatus: "confirmed",
        },
      });
      setAddMode(false);
      setSelectedPinId(res.pin.id);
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

    // Otimista na tela para evitar salto visual enquanto grava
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

  async function handleSavePin(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedPin || !payload?.activeMap) return;
    const xNum = Number(pinX);
    const yNum = Number(pinY);
    if (!Number.isFinite(xNum) || !Number.isFinite(yNum) || xNum < 0 || xNum > 1 || yNum < 0 || yNum > 1) {
      setError("As coordenadas X e Y devem estar entre 0 e 1.");
      return;
    }

    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      await gmFetch(`/api/mesa/${campaignId}/world-map/pins/${selectedPin.id}`, {
        method: "PATCH",
        json: {
          expectedRevision: selectedPin.revision,
          x: xNum,
          y: yNum,
          locationId: pinLocationId || null,
          linkedMapId: pinLinkedMapId || null,
          labelOverride: pinLabelOverride.trim() || null,
          pinStyle,
          visibility: pinVisibility,
          anchorStatus: pinAnchorStatus,
          notes: pinNotes.trim() || null,
        },
      });
      setFeedback("Ponto atualizado.");
      await load(payload.activeMap.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao atualizar ponto.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDeletePin() {
    if (!selectedPin || !payload?.activeMap) return;
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      await gmFetch(`/api/mesa/${campaignId}/world-map/pins/${selectedPin.id}`, {
        method: "DELETE",
      });
      setSelectedPinId(null);
      setFeedback("Ponto removido do mapa.");
      await load(payload.activeMap.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao remover ponto.");
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateAndLinkLocation(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedPin || !payload?.activeMap || !inlineLocName.trim()) return;
    setBusy(true);
    setError(null);
    setFeedback(null);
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
      await gmFetch(`/api/mesa/${campaignId}/world-map/pins/${selectedPin.id}`, {
        method: "PATCH",
        json: {
          expectedRevision: selectedPin.revision,
          locationId: createdLoc.id,
          labelOverride: null,
        },
      });
      setShowInlineCreateLoc(false);
      setInlineLocName("");
      setInlineLocPublicDesc("");
      setFeedback(`Local "${createdLoc.name}" criado e vinculado ao ponto.`);
      await load(payload.activeMap.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao criar e vincular local.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveLinkedLocation(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedPinLocation || !payload?.activeMap || !editLocName.trim()) return;
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      await gmFetch(`/api/mesa/${campaignId}/locations/${selectedPinLocation.id}`, {
        method: "PATCH",
        json: {
          expectedRevision: selectedPinLocation.revision,
          name: editLocName.trim(),
          kind: editLocKind,
          visibility: editLocVisibility,
          publicDescription: editLocPublicDesc,
          privateNotes: editLocPrivateNotes.trim() || undefined,
        },
      });
      setFeedback(`Local "${editLocName.trim()}" atualizado no cadastro da campanha.`);
      await load(payload.activeMap.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao atualizar local.");
    } finally {
      setBusy(false);
    }
  }

  async function handleAssignNpcLocation(npcId: string, targetLocationId: string | null) {
    if (!payload?.activeMap) return;
    const npc = payload.npcs.find((n) => n.id === npcId);
    if (!npc) return;
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      await gmFetch(`/api/mesa/${campaignId}/npcs/${npc.id}`, {
        method: "PATCH",
        json: {
          expectedRevision: npc.revision,
          locationId: targetLocationId,
        },
      });
      setAssignNpcId("");
      setFeedback(
        targetLocationId
          ? `NPC "${npc.name}" associado a este local.`
          : `NPC "${npc.name}" desvinculado deste local.`,
      );
      await load(payload.activeMap.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao associar NPC.");
    } finally {
      setBusy(false);
    }
  }

  function focusOnPin(pin: GmWorldMapPin) {
    setSelectedPinId(pin.id);
    focusNonceRef.current += 1;
    setFocusTarget({ x: pin.x, y: pin.y, zoom: 2.2, nonce: focusNonceRef.current });
  }

  const directoryPins = useMemo(() => {
    const list = visibleMap?.pins ?? [];
    const q = pinSearch.trim().toLowerCase();
    return list.filter((pin) => {
      if (pinFilter === "public" && pin.visibility !== "public") return false;
      if (pinFilter === "gm-secret" && pin.visibility !== "gm-secret") return false;
      if (pinFilter === "review" && pin.anchorStatus !== "needs-review") return false;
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
                  setAddMode(false);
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
              {drawerOpen ? "Ocultar painel" : "Painel de pontos"}
            </button>
          )}
        </div>
      </header>

      {/* Banners contextuais */}
      {previewAsPlayer && isActualGm && (
        <div className="border-b border-amber-700/60 bg-amber-950/45 px-4 py-2 text-xs text-amber-100">
          <strong>Prévia: Como jogador.</strong> Rascunhos, versões não publicadas, pontos ocultos
          e notas do mestre estão filtrados exatamente como na visualização dos jogadores.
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
                <strong>{rawActiveMap.publicPinCount} ponto(s) públicos</strong> ficarão visíveis
                para todos os jogadores da campanha. Versões anteriores continuam salvas como
                histórico reversível.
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
                  onClick={() => setAddMode(false)}
                  aria-pressed={!addMode}
                  className={`rounded-lg px-2.5 py-1.5 text-[11px] font-medium ${
                    !addMode
                      ? "bg-[#c45c26] text-white"
                      : "text-[#b9a48a] hover:bg-[#221812] hover:text-[#f3e6d0]"
                  }`}
                >
                  Mover / Selecionar
                </button>
                <button
                  type="button"
                  onClick={() => setAddMode((v) => !v)}
                  aria-pressed={addMode}
                  className={`rounded-lg px-2.5 py-1.5 text-[11px] font-medium ${
                    addMode
                      ? "bg-[#d4a054] text-[#140f0c]"
                      : "border border-[#3a2a1c] text-[#f0c36a] hover:border-[#d4a054]"
                  }`}
                >
                  + Adicionar ponto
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
                if (id) setDrawerOpen(true);
              }}
              editable={isEditingAllowed}
              addMode={addMode}
              onAddPinAt={(x, y) => void handleAddPinAt(x, y)}
              onMovePin={(id, x, y) => void handleMovePin(id, x, y)}
              focusTarget={focusTarget}
              isGmView={isEditingAllowed}
              className="min-h-0 flex-1"
            />
          </div>

          {/* Painel lateral (inspetor de ponto / diretório de locais) */}
          {drawerOpen && (
            <aside
              aria-label="Detalhes e editor de pontos do mapa"
              className="flex w-full shrink-0 flex-col border-t border-[#3a2a1c] bg-[#18110d] lg:h-full lg:w-[370px] lg:border-l lg:border-t-0 xl:w-[400px]"
            >
              <div className="flex-1 space-y-4 overflow-y-auto p-4 text-xs">
                {selectedPin ? (
                  <div className="space-y-4">
                    <div className="flex items-start justify-between gap-2 border-b border-[#3a2a1c] pb-3">
                      <div className="space-y-1">
                        <button
                          type="button"
                          onClick={() => setSelectedPinId(null)}
                          className="text-[11px] text-[#d4a054] hover:underline"
                        >
                          ← Todos os pontos ({visibleMap.pins.length})
                        </button>
                        <h2 className="text-base font-semibold text-[#f3e6d0]">
                          {resolvePinDisplayLabel(selectedPin, visibleLocationById)}
                        </h2>
                        <div className="flex flex-wrap gap-1.5">
                          <span className="rounded-full bg-[#2a1e16] px-2 py-0.5 text-[10px] text-[#f0c36a]">
                            {WORLD_MAP_PIN_STYLE_META[selectedPin.pinStyle]?.label ?? "Ponto"}
                          </span>
                          {selectedPinLocation && (
                            <span className="rounded-full bg-[#140f0c] px-2 py-0.5 text-[10px] text-[#b9a48a]">
                              {LOCATION_KIND_LABELS[selectedPinLocation.kind]}
                            </span>
                          )}
                          {isEditingAllowed && selectedPin.visibility === "gm-secret" && (
                            <span className="rounded-full bg-purple-950/75 px-2 py-0.5 text-[10px] text-purple-200">
                              Só Mestre
                            </span>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedPinId(null)}
                        aria-label="Fechar detalhes do ponto"
                        className="text-[#8f7b65] hover:text-white"
                      >
                        ✕
                      </button>
                    </div>

                    {/* VISÃO DE JOGADOR (ou prévia Como jogador) */}
                    {!isEditingAllowed ? (
                      <div className="space-y-4">
                        {selectedPinLocation?.publicDescription ? (
                          <div className="space-y-1">
                            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#d4a054]">
                              Sobre este local
                            </h3>
                            <p className="whitespace-pre-wrap leading-relaxed text-[#d6c3a9]">
                              {selectedPinLocation.publicDescription}
                            </p>
                          </div>
                        ) : (
                          <p className="text-[#8f7b65]">
                            Nenhuma descrição pública registrada para este local ainda.
                          </p>
                        )}

                        {npcsAtSelectedLocation.length > 0 && (
                          <div className="space-y-2 border-t border-[#3a2a1c] pt-3">
                            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#d4a054]">
                              NPCs conhecidos ({npcsAtSelectedLocation.length})
                            </h3>
                            <div className="space-y-2">
                              {npcsAtSelectedLocation.map((npc) => (
                                <div
                                  key={npc.id}
                                  className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-2.5"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="font-semibold text-[#f3e6d0]">
                                      {npc.name}
                                    </span>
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
                    ) : (
                      /* EDITOR DO MESTRE */
                      <div className="space-y-5">
                        {pinVisibility === "public" &&
                          selectedPinLocation &&
                          selectedPinLocation.visibility === "gm-secret" && (
                            <div className="rounded-xl border border-amber-700/60 bg-amber-950/40 p-2.5 text-[11px] text-amber-200">
                              Este pin está marcado como <strong>público</strong>, mas o local
                              vinculado (<strong>{selectedPinLocation.name}</strong>) ainda está{" "}
                              <strong>Só Mestre</strong>. Jogadores não verão o ponto até que o
                              local também seja público.
                            </div>
                          )}

                        <form onSubmit={handleSavePin} className="space-y-3">
                          <label className="flex flex-col gap-1 text-[#b9a48a]">
                            Rótulo no mapa (opcional — usa o nome do local se vazio)
                            <input
                              value={pinLabelOverride}
                              onChange={(e) => setPinLabelOverride(e.target.value)}
                              placeholder={selectedPinLocation?.name ?? "Ex.: Lotharan"}
                              className="rounded-lg border border-[#3a2a1c] bg-[#120d0a] px-2.5 py-1.5 text-[#f3e6d0]"
                            />
                          </label>

                          <div className="grid grid-cols-2 gap-2">
                            <label className="flex flex-col gap-1 text-[#b9a48a]">
                              Ícone / Estilo
                              <select
                                value={pinStyle}
                                onChange={(e) =>
                                  setPinStyle(e.target.value as GmWorldMapPinStyle)
                                }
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
                              Visibilidade do pin
                              <select
                                value={pinVisibility}
                                onChange={(e) =>
                                  setPinVisibility(e.target.value as GmContentVisibility)
                                }
                                className="rounded-lg border border-[#3a2a1c] bg-[#120d0a] px-2 py-1.5 text-[#f3e6d0]"
                              >
                                <option value="gm-secret">Oculto (Só Mestre)</option>
                                <option value="public">Visível para jogadores</option>
                              </select>
                            </label>
                          </div>

                          <div className="grid grid-cols-3 gap-2">
                            <label className="flex flex-col gap-1 text-[#b9a48a]">
                              X (0..1)
                              <input
                                type="number"
                                step="0.001"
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
                                step="0.001"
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
                              {payload.locations.map((loc) => (
                                <option key={loc.id} value={loc.id}>
                                  {loc.name} ({LOCATION_KIND_LABELS[loc.kind]}
                                  {loc.visibility === "gm-secret" ? " · Só GM" : ""})
                                </option>
                              ))}
                            </select>
                          </label>

                          <label className="flex flex-col gap-1 text-[#b9a48a]">
                            Mapa tático associado (opcional — não inicia combate)
                            <select
                              value={pinLinkedMapId}
                              onChange={(e) => setPinLinkedMapId(e.target.value)}
                              className="rounded-lg border border-[#3a2a1c] bg-[#120d0a] px-2 py-1.5 text-[#f3e6d0]"
                            >
                              <option value="">Nenhum mapa tático</option>
                              {payload.tacticalMaps.map((m) => (
                                <option key={m.id} value={m.id}>
                                  {m.title} ({m.status === "published" ? "Publicado" : "Rascunho"})
                                </option>
                              ))}
                            </select>
                          </label>

                          {pinLinkedMapId && (
                            <Link
                              href={`/mesa/${campaignId}?section=maps&mapId=${pinLinkedMapId}`}
                              className="inline-flex text-[11px] font-medium text-[#d4a054] hover:underline"
                            >
                              Abrir mapa tático no editor →
                            </Link>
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

                        {/* Criar local inline se o pin ainda não tem local vinculado */}
                        {!selectedPinLocation && (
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
                                  <span className="font-semibold text-[#f0c36a]">
                                    Novo Local da Campanha
                                  </span>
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
                                    onChange={(e) =>
                                      setInlineLocKind(e.target.value as GmLocationKind)
                                    }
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
                                      setInlineLocVisibility(
                                        e.target.value as GmContentVisibility,
                                      )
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

                        {/* Edição direta do gmLocation vinculado */}
                        {selectedPinLocation && (
                          <form
                            onSubmit={handleSaveLinkedLocation}
                            className="space-y-2.5 border-t border-[#3a2a1c] pt-3"
                          >
                            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#d4a054]">
                              Editar local vinculado ({selectedPinLocation.name})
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
                                onChange={(e) =>
                                  setEditLocKind(e.target.value as GmLocationKind)
                                }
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
                                onChange={(e) =>
                                  setEditLocVisibility(e.target.value as GmContentVisibility)
                                }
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
                        {selectedPinLocation && (
                          <div className="space-y-2.5 border-t border-[#3a2a1c] pt-3">
                            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#d4a054]">
                              NPCs neste local ({npcsAtSelectedLocation.length})
                            </h3>
                            {npcsAtSelectedLocation.length === 0 ? (
                              <p className="text-[11px] text-[#8f7b65]">
                                Nenhum NPC associado a {selectedPinLocation.name} ainda.
                              </p>
                            ) : (
                              <div className="space-y-1.5">
                                {npcsAtSelectedLocation.map((npc) => (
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
                                        <p className="truncate text-[10px] text-[#8f7b65]">
                                          {npc.titleRole}
                                        </p>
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

                            {unassignedNpcsForLocation.length > 0 && (
                              <div className="flex gap-1.5">
                                <select
                                  aria-label="Associar NPC existente a este local"
                                  value={assignNpcId}
                                  onChange={(e) => setAssignNpcId(e.target.value)}
                                  className="min-w-0 flex-1 rounded-lg border border-[#3a2a1c] bg-[#120d0a] px-2 py-1.5 text-[11px] text-[#f3e6d0]"
                                >
                                  <option value="">Associar NPC existente...</option>
                                  {unassignedNpcsForLocation.map((npc) => (
                                    <option key={npc.id} value={npc.id}>
                                      {npc.name}
                                      {npc.titleRole ? ` (${npc.titleRole})` : ""}
                                    </option>
                                  ))}
                                </select>
                                <button
                                  type="button"
                                  disabled={!assignNpcId || busy}
                                  onClick={() =>
                                    void handleAssignNpcLocation(
                                      assignNpcId,
                                      selectedPinLocation.id,
                                    )
                                  }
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
                  </div>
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

                      {isEditingAllowed && (
                        <div className="flex flex-wrap gap-1">
                          {(
                            [
                              ["all", "Todos"],
                              ["public", "Públicos"],
                              ["gm-secret", "Só GM"],
                              ["review", "Revisar"],
                            ] as const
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
                      )}
                    </div>

                    {directoryPins.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-[#3a2a1c] bg-[#140f0c] p-5 text-center text-[#8f7b65]">
                        {visibleMap.pins.length === 0
                          ? isEditingAllowed
                            ? "Nenhum ponto marcado nesta versão ainda. Use '+ Adicionar ponto' ou 'Importar locais'."
                            : "Nenhum ponto público marcado neste atlas ainda."
                          : "Nenhum ponto corresponde ao filtro atual."}
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        {directoryPins.map((pin) => {
                          const label = resolvePinDisplayLabel(pin, visibleLocationById);
                          const meta =
                            WORLD_MAP_PIN_STYLE_META[pin.pinStyle] ??
                            WORLD_MAP_PIN_STYLE_META.city;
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
                                  <p className="text-[10px] text-[#8f7b65]">{meta.label}</p>
                                </div>
                              </div>
                              <div className="flex shrink-0 items-center gap-1">
                                {isEditingAllowed && pin.visibility === "gm-secret" && (
                                  <span className="rounded bg-purple-950/75 px-1.5 py-0.5 text-[9px] text-purple-200">
                                    GM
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
                          Descrição
                          <textarea
                            rows={2}
                            value={metaDescription}
                            onChange={(e) => setMetaDescription(e.target.value)}
                            className="rounded-lg border border-[#3a2a1c] bg-[#120d0a] px-2.5 py-1.5 text-[#f3e6d0]"
                          />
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

      {/* Modal: criar nova versão (preserva versão anterior como reversível!) */}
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
                Nova versão do Mapa-múndi (rascunho)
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
              Os pontos não são copiados automaticamente entre artes diferentes para evitar âncoras
              desalinhadas.
            </p>

            <div className="space-y-2">
              <label className="flex flex-col gap-1 text-[#b9a48a]">
                Nome da nova versão
                <input
                  value={newMapName}
                  onChange={(e) => setNewMapName(e.target.value)}
                  className="rounded-lg border border-[#3a2a1c] bg-[#130e0b] px-3 py-1.5 text-[#f3e6d0]"
                />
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
