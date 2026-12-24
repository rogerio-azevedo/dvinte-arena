"use client";

import { useMemo, useState } from "react";
import type { GmLocation } from "@/lib/game/gm-campaign/organizer";
import {
  WORLD_MAP_REVEAL_SCOPE_LABELS,
  WORLD_MAP_ROUTE_STATUS_LABELS,
  WORLD_MAP_ROUTE_TRAVEL_META,
  formatRouteMetricLabel,
  resolvePinDisplayLabel,
  type GmWorldMapMemberOption,
  type GmWorldMapPin,
  type GmWorldMapPoint,
  type GmWorldMapRevealScope,
  type GmWorldMapRoute,
  type GmWorldMapRouteStatus,
  type GmWorldMapRouteTravelType,
} from "@/lib/game/gm-campaign/world-map";
import { gmFetch } from "./client-api";

export interface WorldMapRoutesPanelProps {
  campaignId: string;
  worldMapId: string;
  routes: GmWorldMapRoute[];
  pins: GmWorldMapPin[];
  visibleLocationById: ReadonlyMap<string, GmLocation>;
  members: GmWorldMapMemberOption[];
  selectedRouteId: string | null;
  onSelectRoute: (routeId: string | null) => void;
  onFocusPoint: (x: number, y: number, zoom?: number) => void;
  isEditingAllowed: boolean;
  routeDrawMode: boolean;
  draftWaypoints: GmWorldMapPoint[];
  draftFromPinId: string | null;
  draftToPinId: string | null;
  onStartDrawRoute: () => void;
  onCancelDrawRoute: () => void;
  onUndoDraftWaypoint: () => void;
  busy: boolean;
  onBusyChange: (busy: boolean) => void;
  onError: (msg: string | null) => void;
  onFeedback: (msg: string | null) => void;
  onReload: () => Promise<void>;
}

export function WorldMapRoutesPanel({
  campaignId,
  worldMapId,
  routes,
  pins,
  visibleLocationById,
  members,
  selectedRouteId,
  onSelectRoute,
  onFocusPoint,
  isEditingAllowed,
  routeDrawMode,
  draftWaypoints,
  draftFromPinId,
  draftToPinId,
  onStartDrawRoute,
  onCancelDrawRoute,
  onUndoDraftWaypoint,
  busy,
  onBusyChange,
  onError,
  onFeedback,
  onReload,
}: WorldMapRoutesPanelProps) {
  const pinById = useMemo(() => new Map(pins.map((p) => [p.id, p])), [pins]);
  const playerMembers = useMemo(() => members.filter((m) => m.role === "player"), [members]);

  const selectedRoute = useMemo(
    () => (selectedRouteId ? routes.find((r) => r.id === selectedRouteId) ?? null : null),
    [routes, selectedRouteId],
  );

  // Formulário de criação (usando waypoints desenhados ou 2 pins conectados)
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newName, setNewName] = useState("");
  const [newFromPinId, setNewFromPinId] = useState("");
  const [newToPinId, setNewToPinId] = useState("");
  const [newDistanceValue, setNewDistanceValue] = useState("");
  const [newDistanceUnit, setNewDistanceUnit] = useState("léguas");
  const [newDurationDays, setNewDurationDays] = useState("");
  const [newTravelType, setNewTravelType] = useState<GmWorldMapRouteTravelType>("road");
  const [newStatus, setNewStatus] = useState<GmWorldMapRouteStatus>("draft");
  const [newRevealScope, setNewRevealScope] = useState<GmWorldMapRevealScope>("gm-secret");
  const [newRevealedMembers, setNewRevealedMembers] = useState<string[]>([]);
  const [newColor, setNewColor] = useState("#e0a958");
  const [newPublicNotes, setNewPublicNotes] = useState("");
  const [newPrivateHazards, setNewPrivateHazards] = useState("");
  const [newPrivateNotes, setNewPrivateNotes] = useState("");
  const [newIsCurrent, setNewIsCurrent] = useState(false);

  // Formulário de edição da rota selecionada
  const [editName, setEditName] = useState("");
  const [editFromPinId, setEditFromPinId] = useState("");
  const [editToPinId, setEditToPinId] = useState("");
  const [editDistanceValue, setEditDistanceValue] = useState("");
  const [editDistanceUnit, setEditDistanceUnit] = useState("");
  const [editDurationDays, setEditDurationDays] = useState("");
  const [editTravelType, setEditTravelType] = useState<GmWorldMapRouteTravelType>("road");
  const [editStatus, setEditStatus] = useState<GmWorldMapRouteStatus>("draft");
  const [editRevealScope, setEditRevealScope] = useState<GmWorldMapRevealScope>("gm-secret");
  const [editRevealedMembers, setEditRevealedMembers] = useState<string[]>([]);
  const [editColor, setEditColor] = useState("#e0a958");
  const [editPublicNotes, setEditPublicNotes] = useState("");
  const [editPrivateHazards, setEditPrivateHazards] = useState("");
  const [editPrivateNotes, setEditPrivateNotes] = useState("");
  const [editIsCurrent, setEditIsCurrent] = useState(false);

  const editSyncKey = selectedRoute ? `${selectedRoute.id}:${selectedRoute.revision}` : "";
  const [lastEditSyncKey, setLastEditSyncKey] = useState("");
  if (editSyncKey !== lastEditSyncKey) {
    setLastEditSyncKey(editSyncKey);
    if (selectedRoute) {
      setEditName(selectedRoute.name);
      setEditFromPinId(selectedRoute.fromPinId ?? "");
      setEditToPinId(selectedRoute.toPinId ?? "");
      setEditDistanceValue(
        selectedRoute.distanceValue !== null ? String(selectedRoute.distanceValue) : "",
      );
      setEditDistanceUnit(selectedRoute.distanceUnit);
      setEditDurationDays(
        selectedRoute.durationDays !== null ? String(selectedRoute.durationDays) : "",
      );
      setEditTravelType(selectedRoute.travelType);
      setEditStatus(selectedRoute.status);
      setEditRevealScope(selectedRoute.revealScope);
      setEditRevealedMembers(selectedRoute.revealedToUserIds ?? []);
      setEditColor(selectedRoute.color);
      setEditPublicNotes(selectedRoute.publicNotes);
      setEditPrivateHazards(selectedRoute.privateHazards ?? "");
      setEditPrivateNotes(selectedRoute.privateNotes ?? "");
      setEditIsCurrent(selectedRoute.isCurrentRoute);
    }
  }

  const toggleMember = (list: string[], id: string) =>
    list.includes(id) ? list.filter((x) => x !== id) : [...list, id];

  async function handleCreateRoute(e: React.FormEvent) {
    e.preventDefault();
    const resolvedFromId = newFromPinId || draftFromPinId || null;
    const resolvedToId = newToPinId || draftToPinId || null;

    let waypoints: GmWorldMapPoint[] = draftWaypoints;
    if (waypoints.length < 2) {
      const fromPin = resolvedFromId ? pinById.get(resolvedFromId) : null;
      const toPin = resolvedToId ? pinById.get(resolvedToId) : null;
      if (fromPin && toPin) {
        waypoints = [
          { x: fromPin.x, y: fromPin.y },
          { x: toPin.x, y: toPin.y },
        ];
      }
    }
    if (waypoints.length < 2) {
      onError(
        "Desenhe ao menos 2 pontos no mapa ou selecione um pin de partida e um pin de destino.",
      );
      return;
    }

    const parsedDist = newDistanceValue.trim() ? Number(newDistanceValue) : null;
    const parsedDays = newDurationDays.trim() ? Number(newDurationDays) : null;
    if (parsedDist !== null && (!Number.isFinite(parsedDist) || parsedDist < 0)) {
      onError("Distância fictícia deve ser um número válido ≥ 0.");
      return;
    }
    if (parsedDays !== null && (!Number.isFinite(parsedDays) || parsedDays < 0)) {
      onError("Duração em dias deve ser um número válido ≥ 0.");
      return;
    }

    onBusyChange(true);
    onError(null);
    onFeedback(null);
    try {
      const created = await gmFetch<GmWorldMapRoute>(
        `/api/mesa/${campaignId}/world-map/routes`,
        {
          method: "POST",
          json: {
            worldMapId,
            name: newName.trim(),
            fromPinId: resolvedFromId,
            toPinId: resolvedToId,
            waypoints,
            distanceValue: parsedDist,
            distanceUnit: newDistanceUnit.trim(),
            durationDays: parsedDays,
            travelType: newTravelType,
            status: newStatus,
            revealScope: newRevealScope,
            revealedToUserIds: newRevealScope === "members" ? newRevealedMembers : [],
            color: newColor,
            publicNotes: newPublicNotes.trim(),
            privateHazards: newPrivateHazards.trim() || null,
            privateNotes: newPrivateNotes.trim() || null,
            isCurrentRoute: newIsCurrent,
          },
        },
      );
      setShowCreateForm(false);
      setNewName("");
      setNewFromPinId("");
      setNewToPinId("");
      setNewDistanceValue("");
      setNewDurationDays("");
      setNewPublicNotes("");
      setNewPrivateHazards("");
      setNewPrivateNotes("");
      setNewIsCurrent(false);
      onCancelDrawRoute();
      onSelectRoute(created.id);
      onFeedback(`Rota "${created.name}" criada.`);
      await onReload();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Falha ao criar rota.");
    } finally {
      onBusyChange(false);
    }
  }

  async function handleUpdateRoute(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedRoute) return;
    const parsedDist = editDistanceValue.trim() ? Number(editDistanceValue) : null;
    const parsedDays = editDurationDays.trim() ? Number(editDurationDays) : null;

    onBusyChange(true);
    onError(null);
    onFeedback(null);
    try {
      await gmFetch(`/api/mesa/${campaignId}/world-map/routes/${selectedRoute.id}`, {
        method: "PATCH",
        json: {
          expectedRevision: selectedRoute.revision,
          name: editName.trim(),
          fromPinId: editFromPinId || null,
          toPinId: editToPinId || null,
          distanceValue: parsedDist,
          distanceUnit: editDistanceUnit.trim(),
          durationDays: parsedDays,
          travelType: editTravelType,
          status: editStatus,
          revealScope: editRevealScope,
          revealedToUserIds: editRevealScope === "members" ? editRevealedMembers : [],
          color: editColor,
          publicNotes: editPublicNotes.trim(),
          privateHazards: editPrivateHazards.trim() || null,
          privateNotes: editPrivateNotes.trim() || null,
          isCurrentRoute: editIsCurrent,
        },
      });
      onFeedback("Rota atualizada.");
      await onReload();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Falha ao atualizar rota.");
    } finally {
      onBusyChange(false);
    }
  }

  async function handleDeleteRoute(routeId: string) {
    onBusyChange(true);
    onError(null);
    onFeedback(null);
    try {
      await gmFetch(`/api/mesa/${campaignId}/world-map/routes/${routeId}`, {
        method: "DELETE",
      });
      onSelectRoute(null);
      onFeedback("Rota removida.");
      await onReload();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Falha ao remover rota.");
    } finally {
      onBusyChange(false);
    }
  }

  if (selectedRoute) {
    const fromPin = selectedRoute.fromPinId ? pinById.get(selectedRoute.fromPinId) : null;
    const toPin = selectedRoute.toPinId ? pinById.get(selectedRoute.toPinId) : null;
    const metric = formatRouteMetricLabel(selectedRoute);
    const travelMeta =
      WORLD_MAP_ROUTE_TRAVEL_META[selectedRoute.travelType] ?? WORLD_MAP_ROUTE_TRAVEL_META.road;

    return (
      <div className="space-y-4">
        <div className="flex items-start justify-between gap-2 border-b border-[#3a2a1c] pb-3">
          <div className="min-w-0 space-y-1">
            <button
              type="button"
              onClick={() => onSelectRoute(null)}
              className="text-[11px] text-[#d4a054] hover:underline"
            >
              ← Todas as rotas ({routes.length})
            </button>
            <h2 className="break-words text-base font-semibold text-[#f3e6d0]">
              {selectedRoute.name}
            </h2>
            <div className="flex flex-wrap gap-1.5">
              <span className="rounded-full bg-[#2a1e16] px-2 py-0.5 text-[10px] text-[#f0c36a]">
                {travelMeta.label}
              </span>
              <span className="rounded-full bg-[#140f0c] px-2 py-0.5 text-[10px] text-[#b9a48a]">
                {WORLD_MAP_ROUTE_STATUS_LABELS[selectedRoute.status]}
              </span>
              {selectedRoute.isCurrentRoute && (
                <span className="rounded-full bg-amber-950/80 px-2 py-0.5 text-[10px] font-semibold text-amber-200">
                  ⚑ Rota atual
                </span>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => onSelectRoute(null)}
            aria-label="Fechar detalhes da rota"
            className="text-[#8f7b65] hover:text-white"
          >
            ✕
          </button>
        </div>

        {/* Resumo geográfico/narrativo */}
        <div className="space-y-2 rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-3">
          {(fromPin || toPin) && (
            <p className="text-[11px] text-[#f3e6d0]">
              <strong>Trajeto:</strong>{" "}
              {fromPin ? resolvePinDisplayLabel(fromPin, visibleLocationById) : "Partida livre"} →{" "}
              {toPin ? resolvePinDisplayLabel(toPin, visibleLocationById) : "Destino livre"}
            </p>
          )}
          {metric && (
            <p className="text-[11px] text-[#f0c36a]">
              <strong>Estimativa de viagem:</strong> {metric}
            </p>
          )}
          {selectedRoute.publicNotes ? (
            <p className="whitespace-pre-wrap text-[11px] text-[#d6c3a9]">
              {selectedRoute.publicNotes}
            </p>
          ) : (
            !isEditingAllowed && (
              <p className="text-[11px] text-[#8f7b65]">Sem anotações públicas sobre esta rota.</p>
            )
          )}
          {selectedRoute.waypoints.length > 0 && (
            <button
              type="button"
              onClick={() => {
                const mid =
                  selectedRoute.waypoints[Math.floor(selectedRoute.waypoints.length / 2)]!;
                onFocusPoint(mid.x, mid.y, 2);
              }}
              className="text-[11px] font-medium text-[#d4a054] hover:underline"
            >
              Centralizar rota no mapa
            </button>
          )}
        </div>

        {/* Editor da rota (GM) */}
        {isEditingAllowed && (
          <form onSubmit={handleUpdateRoute} className="space-y-3">
            <label className="flex flex-col gap-1 text-[#b9a48a]">
              Nome da rota
              <input
                required
                minLength={2}
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className="rounded-lg border border-[#3a2a1c] bg-[#120d0a] px-2.5 py-1.5 text-[#f3e6d0]"
              />
            </label>

            <div className="grid grid-cols-2 gap-2">
              <label className="flex flex-col gap-1 text-[#b9a48a]">
                Partida (pin)
                <select
                  value={editFromPinId}
                  onChange={(e) => setEditFromPinId(e.target.value)}
                  className="rounded-lg border border-[#3a2a1c] bg-[#120d0a] px-2 py-1.5 text-[#f3e6d0]"
                >
                  <option value="">Livre</option>
                  {pins.map((p) => (
                    <option key={p.id} value={p.id}>
                      {resolvePinDisplayLabel(p, visibleLocationById)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-[#b9a48a]">
                Destino (pin)
                <select
                  value={editToPinId}
                  onChange={(e) => setEditToPinId(e.target.value)}
                  className="rounded-lg border border-[#3a2a1c] bg-[#120d0a] px-2 py-1.5 text-[#f3e6d0]"
                >
                  <option value="">Livre</option>
                  {pins.map((p) => (
                    <option key={p.id} value={p.id}>
                      {resolvePinDisplayLabel(p, visibleLocationById)}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <label className="flex flex-col gap-1 text-[#b9a48a]">
                Distância fictícia
                <input
                  type="number"
                  step="any"
                  min={0}
                  value={editDistanceValue}
                  onChange={(e) => setEditDistanceValue(e.target.value)}
                  placeholder="Ex.: 45"
                  className="rounded-lg border border-[#3a2a1c] bg-[#120d0a] px-2 py-1.5 text-[#f3e6d0]"
                />
              </label>
              <label className="flex flex-col gap-1 text-[#b9a48a]">
                Unidade
                <input
                  value={editDistanceUnit}
                  onChange={(e) => setEditDistanceUnit(e.target.value)}
                  placeholder="léguas / milhas"
                  className="rounded-lg border border-[#3a2a1c] bg-[#120d0a] px-2 py-1.5 text-[#f3e6d0]"
                />
              </label>
              <label className="flex flex-col gap-1 text-[#b9a48a]">
                Duração (dias)
                <input
                  type="number"
                  step="any"
                  min={0}
                  value={editDurationDays}
                  onChange={(e) => setEditDurationDays(e.target.value)}
                  placeholder="Ex.: 3"
                  className="rounded-lg border border-[#3a2a1c] bg-[#120d0a] px-2 py-1.5 text-[#f3e6d0]"
                />
              </label>
            </div>
            <p className="text-[10px] text-[#8f7b65]">
              Distância e dias são narrativos (nunca calculados automaticamente por pixels).
            </p>

            <div className="grid grid-cols-2 gap-2">
              <label className="flex flex-col gap-1 text-[#b9a48a]">
                Tipo de viagem
                <select
                  value={editTravelType}
                  onChange={(e) =>
                    setEditTravelType(e.target.value as GmWorldMapRouteTravelType)
                  }
                  className="rounded-lg border border-[#3a2a1c] bg-[#120d0a] px-2 py-1.5 text-[#f3e6d0]"
                >
                  {Object.entries(WORLD_MAP_ROUTE_TRAVEL_META).map(([k, meta]) => (
                    <option key={k} value={k}>
                      {meta.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-[#b9a48a]">
                Status
                <select
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value as GmWorldMapRouteStatus)}
                  className="rounded-lg border border-[#3a2a1c] bg-[#120d0a] px-2 py-1.5 text-[#f3e6d0]"
                >
                  {Object.entries(WORLD_MAP_ROUTE_STATUS_LABELS).map(([k, lbl]) => (
                    <option key={k} value={k}>
                      {lbl}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="grid grid-cols-[1fr_auto] gap-2">
              <label className="flex flex-col gap-1 text-[#b9a48a]">
                Visibilidade / Revelação
                <select
                  value={editRevealScope}
                  onChange={(e) =>
                    setEditRevealScope(e.target.value as GmWorldMapRevealScope)
                  }
                  className="rounded-lg border border-[#3a2a1c] bg-[#120d0a] px-2 py-1.5 text-[#f3e6d0]"
                >
                  {Object.entries(WORLD_MAP_REVEAL_SCOPE_LABELS).map(([k, lbl]) => (
                    <option key={k} value={k}>
                      {lbl}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-[#b9a48a]">
                Cor
                <input
                  type="color"
                  value={editColor}
                  onChange={(e) => setEditColor(e.target.value)}
                  className="h-8 w-12 cursor-pointer rounded-lg border border-[#3a2a1c] bg-[#120d0a] p-0.5"
                />
              </label>
            </div>

            {editRevealScope === "members" && playerMembers.length > 0 && (
              <div className="space-y-1 rounded-xl border border-sky-900/50 bg-[#120d0a] p-2.5">
                {playerMembers.map((m) => (
                  <label key={m.userId} className="flex items-center gap-2 text-[11px]">
                    <input
                      type="checkbox"
                      checked={editRevealedMembers.includes(m.userId)}
                      onChange={() =>
                        setEditRevealedMembers((cur) => toggleMember(cur, m.userId))
                      }
                    />
                    <span>{m.alias}</span>
                  </label>
                ))}
              </div>
            )}

            <label className="flex items-center gap-2 text-[11px] text-[#f0c36a]">
              <input
                type="checkbox"
                checked={editIsCurrent}
                onChange={(e) => setEditIsCurrent(e.target.checked)}
              />
              Destacar como rota atual de viagem do grupo
            </label>

            <label className="flex flex-col gap-1 text-[#b9a48a]">
              Notas públicas da rota
              <textarea
                rows={2}
                value={editPublicNotes}
                onChange={(e) => setEditPublicNotes(e.target.value)}
                placeholder="Condições conhecidas da estrada, estalagens, clima..."
                className="rounded-lg border border-[#3a2a1c] bg-[#120d0a] px-2.5 py-1.5 text-[#f3e6d0]"
              />
            </label>

            <label className="flex flex-col gap-1 text-purple-200">
              Perigos privados da estrada (Só Mestre)
              <textarea
                rows={2}
                value={editPrivateHazards}
                onChange={(e) => setEditPrivateHazards(e.target.value)}
                placeholder="Emboscadas, patrulhas, neblina tóxica, encontros planejados..."
                className="rounded-lg border border-purple-900/60 bg-[#120d0a] px-2.5 py-1.5 text-[#f3e6d0]"
              />
            </label>

            <label className="flex flex-col gap-1 text-purple-200">
              Notas privadas do mestre (Só Mestre)
              <textarea
                rows={2}
                value={editPrivateNotes}
                onChange={(e) => setEditPrivateNotes(e.target.value)}
                className="rounded-lg border border-purple-900/60 bg-[#120d0a] px-2.5 py-1.5 text-[#f3e6d0]"
              />
            </label>

            <div className="flex items-center justify-between gap-2 pt-1">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleDeleteRoute(selectedRoute.id)}
                className="rounded-lg border border-red-900/70 px-3 py-1.5 text-red-300 hover:bg-red-950/40 disabled:opacity-50"
              >
                Remover rota
              </button>
              <button
                type="submit"
                disabled={busy}
                className="rounded-lg bg-[#c45c26] px-4 py-1.5 font-semibold text-white hover:bg-[#d9692f] disabled:opacity-50"
              >
                {busy ? "Salvando..." : "Salvar rota"}
              </button>
            </div>
          </form>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-[#f0c36a]">Rotas de Viagem ({routes.length})</h2>
        {isEditingAllowed && !routeDrawMode && (
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={() => {
                setShowCreateForm(true);
                onStartDrawRoute();
              }}
              className="rounded-lg bg-[#c45c26] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#d9692f]"
            >
              + Desenhar rota
            </button>
          </div>
        )}
      </div>

      {/* Formulário / Assistente de criação de rota (GM) */}
      {isEditingAllowed && (routeDrawMode || showCreateForm) && (
        <form
          onSubmit={handleCreateRoute}
          className="space-y-2.5 rounded-xl border border-sky-700/60 bg-[#121920] p-3"
        >
          <div className="flex items-center justify-between">
            <span className="font-semibold text-sky-200">Nova rota de viagem</span>
            <button
              type="button"
              onClick={() => {
                setShowCreateForm(false);
                onCancelDrawRoute();
              }}
              className="text-[#8f7b65] hover:text-white"
            >
              Cancelar ✕
            </button>
          </div>
          <p className="text-[11px] text-sky-100/80">
            Clique nos pontos do mapa para traçar o caminho ({draftWaypoints.length} waypoint
            {draftWaypoints.length === 1 ? "" : "s"}) ou escolha partida e destino abaixo. Começa
            como rascunho privado do mestre.
          </p>
          {draftWaypoints.length > 0 && (
            <button
              type="button"
              onClick={onUndoDraftWaypoint}
              className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1 text-[11px] text-[#f0c36a]"
            >
              Desfazer último ponto ({draftWaypoints.length})
            </button>
          )}

          <input
            required
            minLength={2}
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Ex.: Estrada de Lotharan ao Pântano de Neruun"
            className="w-full rounded-lg border border-[#3a2a1c] bg-[#120d0a] px-2.5 py-1.5 text-[#f3e6d0]"
          />

          <div className="grid grid-cols-2 gap-2">
            <select
              aria-label="Pin de partida da nova rota"
              value={newFromPinId || draftFromPinId || ""}
              onChange={(e) => setNewFromPinId(e.target.value)}
              className="rounded-lg border border-[#3a2a1c] bg-[#120d0a] px-2 py-1.5 text-[#f3e6d0]"
            >
              <option value="">Partida (opcional)</option>
              {pins.map((p) => (
                <option key={p.id} value={p.id}>
                  {resolvePinDisplayLabel(p, visibleLocationById)}
                </option>
              ))}
            </select>
            <select
              aria-label="Pin de destino da nova rota"
              value={newToPinId || draftToPinId || ""}
              onChange={(e) => setNewToPinId(e.target.value)}
              className="rounded-lg border border-[#3a2a1c] bg-[#120d0a] px-2 py-1.5 text-[#f3e6d0]"
            >
              <option value="">Destino (opcional)</option>
              {pins.map((p) => (
                <option key={p.id} value={p.id}>
                  {resolvePinDisplayLabel(p, visibleLocationById)}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <input
              type="number"
              step="any"
              min={0}
              value={newDistanceValue}
              onChange={(e) => setNewDistanceValue(e.target.value)}
              placeholder="Distância"
              aria-label="Distância fictícia"
              className="rounded-lg border border-[#3a2a1c] bg-[#120d0a] px-2 py-1.5 text-[#f3e6d0]"
            />
            <input
              value={newDistanceUnit}
              onChange={(e) => setNewDistanceUnit(e.target.value)}
              placeholder="Unidade"
              aria-label="Unidade de distância"
              className="rounded-lg border border-[#3a2a1c] bg-[#120d0a] px-2 py-1.5 text-[#f3e6d0]"
            />
            <input
              type="number"
              step="any"
              min={0}
              value={newDurationDays}
              onChange={(e) => setNewDurationDays(e.target.value)}
              placeholder="Dias"
              aria-label="Duração em dias"
              className="rounded-lg border border-[#3a2a1c] bg-[#120d0a] px-2 py-1.5 text-[#f3e6d0]"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <select
              value={newTravelType}
              onChange={(e) => {
                const next = e.target.value as GmWorldMapRouteTravelType;
                setNewTravelType(next);
                setNewColor(WORLD_MAP_ROUTE_TRAVEL_META[next].defaultColor);
              }}
              className="rounded-lg border border-[#3a2a1c] bg-[#120d0a] px-2 py-1.5 text-[#f3e6d0]"
            >
              {Object.entries(WORLD_MAP_ROUTE_TRAVEL_META).map(([k, meta]) => (
                <option key={k} value={k}>
                  {meta.label}
                </option>
              ))}
            </select>
            <select
              value={newStatus}
              onChange={(e) => setNewStatus(e.target.value as GmWorldMapRouteStatus)}
              className="rounded-lg border border-[#3a2a1c] bg-[#120d0a] px-2 py-1.5 text-[#f3e6d0]"
            >
              {Object.entries(WORLD_MAP_ROUTE_STATUS_LABELS).map(([k, lbl]) => (
                <option key={k} value={k}>
                  {lbl}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-[1fr_auto] gap-2">
            <select
              value={newRevealScope}
              onChange={(e) => setNewRevealScope(e.target.value as GmWorldMapRevealScope)}
              className="rounded-lg border border-[#3a2a1c] bg-[#120d0a] px-2 py-1.5 text-[#f3e6d0]"
            >
              {Object.entries(WORLD_MAP_REVEAL_SCOPE_LABELS).map(([k, lbl]) => (
                <option key={k} value={k}>
                  {lbl}
                </option>
              ))}
            </select>
            <input
              type="color"
              value={newColor}
              onChange={(e) => setNewColor(e.target.value)}
              aria-label="Cor da rota"
              className="h-8 w-12 cursor-pointer rounded-lg border border-[#3a2a1c] bg-[#120d0a] p-0.5"
            />
          </div>

          {newRevealScope === "members" && playerMembers.length > 0 && (
            <div className="space-y-1 rounded-lg border border-sky-900/50 bg-[#120d0a] p-2">
              {playerMembers.map((m) => (
                <label key={m.userId} className="flex items-center gap-2 text-[11px]">
                  <input
                    type="checkbox"
                    checked={newRevealedMembers.includes(m.userId)}
                    onChange={() =>
                      setNewRevealedMembers((cur) => toggleMember(cur, m.userId))
                    }
                  />
                  <span>{m.alias}</span>
                </label>
              ))}
            </div>
          )}

          <label className="flex items-center gap-2 text-[11px] text-[#f0c36a]">
            <input
              type="checkbox"
              checked={newIsCurrent}
              onChange={(e) => setNewIsCurrent(e.target.checked)}
            />
            Marcar como rota de viagem atual
          </label>

          <textarea
            rows={2}
            value={newPublicNotes}
            onChange={(e) => setNewPublicNotes(e.target.value)}
            placeholder="Notas públicas da estrada..."
            className="w-full rounded-lg border border-[#3a2a1c] bg-[#120d0a] px-2.5 py-1.5 text-[#f3e6d0]"
          />
          <textarea
            rows={2}
            value={newPrivateHazards}
            onChange={(e) => setNewPrivateHazards(e.target.value)}
            placeholder="Perigos privados da viagem (Só GM)..."
            className="w-full rounded-lg border border-purple-900/60 bg-[#120d0a] px-2.5 py-1.5 text-[#f3e6d0]"
          />
          <textarea
            rows={2}
            value={newPrivateNotes}
            onChange={(e) => setNewPrivateNotes(e.target.value)}
            placeholder="Notas privadas do mestre (Só GM)..."
            className="w-full rounded-lg border border-purple-900/60 bg-[#120d0a] px-2.5 py-1.5 text-[#f3e6d0]"
          />

          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-lg bg-[#c45c26] px-3 py-2 font-semibold text-white hover:bg-[#d9692f] disabled:opacity-50"
          >
            {busy ? "Salvando rota..." : "Criar rota"}
          </button>
        </form>
      )}

      {/* Lista de rotas */}
      {routes.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[#3a2a1c] bg-[#140f0c] p-5 text-center text-[#8f7b65]">
          {isEditingAllowed
            ? "Nenhuma rota cadastrada. Desenhe caminhos entre cidades com distância fictícia, dias de viagem e perigos privados."
            : "Nenhuma rota de viagem revelada para esta campanha ainda."}
        </div>
      ) : (
        <div className="space-y-1.5">
          {routes.map((route) => {
            const metric = formatRouteMetricLabel(route);
            const travelMeta =
              WORLD_MAP_ROUTE_TRAVEL_META[route.travelType] ?? WORLD_MAP_ROUTE_TRAVEL_META.road;
            return (
              <button
                key={route.id}
                type="button"
                onClick={() => {
                  onSelectRoute(route.id);
                  if (route.waypoints.length > 0) {
                    const mid = route.waypoints[Math.floor(route.waypoints.length / 2)]!;
                    onFocusPoint(mid.x, mid.y, 1.8);
                  }
                }}
                className="flex w-full items-center justify-between gap-2 rounded-xl border border-[#3a2a1c] bg-[#140f0c] px-3 py-2 text-left hover:border-[#d4a054]/70"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    aria-hidden="true"
                    style={{ backgroundColor: route.color }}
                    className="h-3 w-3 shrink-0 rounded-full border border-black/60"
                  />
                  <div className="min-w-0">
                    <p className="truncate font-medium text-[#f3e6d0]">
                      {route.isCurrentRoute && <span className="mr-1 text-[#f5c469]">⚑</span>}
                      {route.name}
                    </p>
                    <p className="truncate text-[10px] text-[#8f7b65]">
                      {[travelMeta.label, metric || null].filter(Boolean).join(" · ")}
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {route.isCurrentRoute && (
                    <span className="rounded bg-amber-950/75 px-1.5 py-0.5 text-[9px] text-amber-200">
                      Atual
                    </span>
                  )}
                  {isEditingAllowed && route.status === "draft" && (
                    <span className="rounded bg-purple-950/75 px-1.5 py-0.5 text-[9px] text-purple-200">
                      Rascunho
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
