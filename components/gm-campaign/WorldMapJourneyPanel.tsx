"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import type { GmContentVisibility, GmLocation } from "@/lib/game/gm-campaign/organizer";
import {
  WORLD_MAP_JOURNEY_KIND_META,
  WORLD_MAP_REVEAL_SCOPE_LABELS,
  resolvePinDisplayLabel,
  type GmWorldMapChapterSummary,
  type GmWorldMapEncounterOption,
  type GmWorldMapJourneyEvent,
  type GmWorldMapJourneyEventKind,
  type GmWorldMapMemberOption,
  type GmWorldMapPartyState,
  type GmWorldMapPin,
  type GmWorldMapRevealScope,
  type GmWorldMapRoute,
} from "@/lib/game/gm-campaign/world-map";
import { gmFetch } from "./client-api";

export interface WorldMapJourneyPanelProps {
  campaignId: string;
  worldMapId: string;
  partyState: GmWorldMapPartyState | null;
  journeyEvents: GmWorldMapJourneyEvent[];
  pins: GmWorldMapPin[];
  routes: GmWorldMapRoute[];
  chapters: GmWorldMapChapterSummary[];
  encounters?: GmWorldMapEncounterOption[];
  highlightedEventId?: string | null;
  members: GmWorldMapMemberOption[];
  visibleLocationById: ReadonlyMap<string, GmLocation>;
  isEditingAllowed: boolean;
  placePartyMode: boolean;
  onTogglePlacePartyMode: () => void;
  onFocusPoint: (x: number, y: number, zoom?: number) => void;
  busy: boolean;
  onBusyChange: (busy: boolean) => void;
  onError: (msg: string | null) => void;
  onFeedback: (msg: string | null) => void;
  onReload: () => Promise<void>;
}

export function WorldMapJourneyPanel({
  campaignId,
  worldMapId,
  partyState,
  journeyEvents,
  pins,
  routes,
  chapters,
  encounters = [],
  highlightedEventId = null,
  members,
  visibleLocationById,
  isEditingAllowed,
  placePartyMode,
  onTogglePlacePartyMode,
  onFocusPoint,
  busy,
  onBusyChange,
  onError,
  onFeedback,
  onReload,
}: WorldMapJourneyPanelProps) {
  const pinById = useMemo(() => new Map(pins.map((p) => [p.id, p])), [pins]);
  const routeById = useMemo(() => new Map(routes.map((r) => [r.id, r])), [routes]);
  const chapterById = useMemo(() => new Map(chapters.map((c) => [c.id, c])), [chapters]);
  const encounterById = useMemo(
    () => new Map(encounters.map((e) => [e.id, e])),
    [encounters],
  );
  const playerMembers = useMemo(() => members.filter((m) => m.role === "player"), [members]);

  // Editor do marcador do grupo
  const [showPartyForm, setShowPartyForm] = useState(false);
  const [partyLabel, setPartyLabel] = useState(partyState?.label ?? "Grupo");
  const [partyStatusNote, setPartyStatusNote] = useState(partyState?.statusNote ?? "");
  const [partyPinId, setPartyPinId] = useState(partyState?.currentPinId ?? "");
  const [partyRouteId, setPartyRouteId] = useState(partyState?.activeRouteId ?? "");
  const [partyVisibility, setPartyVisibility] = useState<GmContentVisibility>(
    partyState?.visibility ?? "public",
  );
  const [partyMarkVisited, setPartyMarkVisited] = useState(true);
  const [partyRecordHistory, setPartyRecordHistory] = useState(true);
  const [partyDayLabel, setPartyDayLabel] = useState("");

  const partySyncKey = partyState
    ? `${partyState.revision}:${partyState.x}:${partyState.y}`
    : "none";
  const [lastPartySyncKey, setLastPartySyncKey] = useState(partySyncKey);
  if (partySyncKey !== lastPartySyncKey) {
    setLastPartySyncKey(partySyncKey);
    if (partyState) {
      setPartyLabel(partyState.label);
      setPartyStatusNote(partyState.statusNote);
      setPartyPinId(partyState.currentPinId ?? "");
      setPartyRouteId(partyState.activeRouteId ?? "");
      setPartyVisibility(partyState.visibility);
    }
  }

  // Novo evento cronológico da jornada
  const [showEventForm, setShowEventForm] = useState(false);
  const [evKind, setEvKind] = useState<GmWorldMapJourneyEventKind>("camp");
  const [evTitle, setEvTitle] = useState("");
  const [evDayLabel, setEvDayLabel] = useState("");
  const [evPublicSummary, setEvPublicSummary] = useState("");
  const [evPrivateNotes, setEvPrivateNotes] = useState("");
  const [evPinId, setEvPinId] = useState("");
  const [evRouteId, setEvRouteId] = useState("");
  const [evChapterId, setEvChapterId] = useState("");
  const [evEncounterId, setEvEncounterId] = useState("");
  const [evRevealScope, setEvRevealScope] = useState<GmWorldMapRevealScope>("gm-secret");
  const [evRevealedMembers, setEvRevealedMembers] = useState<string[]>([]);
  const [evUsePartyCoords, setEvUsePartyCoords] = useState(true);

  const currentPin = partyState?.currentPinId ? pinById.get(partyState.currentPinId) : null;
  const activeRoute = partyState?.activeRouteId ? routeById.get(partyState.activeRouteId) : null;

  async function handleSavePartyState(e: React.FormEvent) {
    e.preventDefault();
    const targetPin = partyPinId ? pinById.get(partyPinId) : null;
    const nextX = targetPin ? targetPin.x : (partyState?.x ?? 0.5);
    const nextY = targetPin ? targetPin.y : (partyState?.y ?? 0.5);

    onBusyChange(true);
    onError(null);
    onFeedback(null);
    try {
      await gmFetch(`/api/mesa/${campaignId}/world-map/party`, {
        method: "PUT",
        json: {
          worldMapId,
          ...(partyState ? { expectedRevision: partyState.revision } : {}),
          x: nextX,
          y: nextY,
          currentPinId: partyPinId || null,
          activeRouteId: partyRouteId || null,
          label: partyLabel.trim() || "Grupo",
          statusNote: partyStatusNote.trim(),
          visibility: partyVisibility,
          markPinVisited: partyMarkVisited && Boolean(partyPinId),
          recordHistory: partyRecordHistory,
          historyDayLabel: partyDayLabel.trim(),
          historyKind: partyPinId ? "arrival" : "party_move",
        },
      });
      setShowPartyForm(false);
      setPartyDayLabel("");
      onFeedback("Posição do grupo atualizada na campanha.");
      await onReload();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Falha ao atualizar marcador do grupo.");
    } finally {
      onBusyChange(false);
    }
  }

  async function handleCreateJourneyEvent(e: React.FormEvent) {
    e.preventDefault();
    if (!evTitle.trim()) return;
    const chosenPin = evPinId ? pinById.get(evPinId) : null;
    const coordX = chosenPin
      ? chosenPin.x
      : evUsePartyCoords && partyState
        ? partyState.x
        : null;
    const coordY = chosenPin
      ? chosenPin.y
      : evUsePartyCoords && partyState
        ? partyState.y
        : null;

    onBusyChange(true);
    onError(null);
    onFeedback(null);
    try {
      await gmFetch(`/api/mesa/${campaignId}/world-map/journey`, {
        method: "POST",
        json: {
          worldMapId,
          kind: evKind,
          title: evTitle.trim(),
          dayLabel: evDayLabel.trim(),
          publicSummary: evPublicSummary.trim(),
          privateNotes: evPrivateNotes.trim() || null,
          pinId: evPinId || null,
          routeId: evRouteId || null,
          chapterId: evChapterId || null,
          encounterId: evEncounterId || null,
          x: coordX,
          y: coordY,
          revealScope: evRevealScope,
          revealedToUserIds: evRevealScope === "members" ? evRevealedMembers : [],
        },
      });
      setShowEventForm(false);
      setEvTitle("");
      setEvDayLabel("");
      setEvPublicSummary("");
      setEvPrivateNotes("");
      setEvEncounterId("");
      onFeedback("Registro adicionado ao diário cronológico da jornada.");
      await onReload();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Falha ao criar registro da jornada.");
    } finally {
      onBusyChange(false);
    }
  }

  async function handleDeleteJourneyEvent(eventId: string) {
    onBusyChange(true);
    onError(null);
    onFeedback(null);
    try {
      await gmFetch(`/api/mesa/${campaignId}/world-map/journey/${eventId}`, {
        method: "DELETE",
      });
      onFeedback("Registro removido da timeline.");
      await onReload();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Falha ao remover registro.");
    } finally {
      onBusyChange(false);
    }
  }

  const toggleMember = (list: string[], id: string) =>
    list.includes(id) ? list.filter((x) => x !== id) : [...list, id];

  return (
    <div className="space-y-4">
      {/* Cartão: Onde o grupo parou */}
      <section className="space-y-2.5 rounded-xl border border-[#d4a054]/45 bg-[#1f1610] p-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[#f0c36a]">
            ⚑ Onde o grupo parou
          </h2>
          {partyState && (
            <button
              type="button"
              onClick={() => onFocusPoint(partyState.x, partyState.y, 2.2)}
              className="text-[11px] font-medium text-[#d4a054] hover:underline"
            >
              Focar grupo
            </button>
          )}
        </div>

        {partyState ? (
          <div className="space-y-1 text-[11px]">
            <p className="font-semibold text-[#f3e6d0]">
              {partyState.label}
              {currentPin
                ? ` · ${resolvePinDisplayLabel(currentPin, visibleLocationById)}`
                : ""}
            </p>
            {activeRoute && (
              <p className="text-[#f0c36a]">Rota atual: {activeRoute.name}</p>
            )}
            {partyState.statusNote && (
              <p className="text-[#d6c3a9]">{partyState.statusNote}</p>
            )}
            {isEditingAllowed && partyState.visibility === "gm-secret" && (
              <p className="text-[10px] text-purple-300">Marcador oculto para jogadores (Só GM)</p>
            )}
          </div>
        ) : (
          <p className="text-[11px] text-[#8f7b65]">
            {isEditingAllowed
              ? "Posicione o marcador do grupo no mapa para acompanhar onde a campanha parou."
              : "O mestre ainda não posicionou o marcador do grupo no atlas."}
          </p>
        )}

        {isEditingAllowed && (
          <div className="flex flex-wrap gap-1.5 pt-1">
            <button
              type="button"
              onClick={onTogglePlacePartyMode}
              className={`rounded-lg px-2.5 py-1 text-[11px] font-medium ${
                placePartyMode
                  ? "bg-amber-500 text-[#140f0c]"
                  : "border border-[#d4a054]/60 text-[#f0c36a] hover:bg-[#2c1f16]"
              }`}
            >
              {placePartyMode ? "Cancelar clique no mapa" : "Posicionar no mapa"}
            </button>
            <button
              type="button"
              onClick={() => setShowPartyForm((v) => !v)}
              className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1 text-[11px] text-[#d6c3a9] hover:border-[#d4a054]"
            >
              {showPartyForm ? "Fechar edição" : "Editar parada"}
            </button>
          </div>
        )}

        {isEditingAllowed && showPartyForm && (
          <form onSubmit={handleSavePartyState} className="space-y-2 border-t border-[#3a2a1c] pt-2.5">
            <input
              required
              value={partyLabel}
              onChange={(e) => setPartyLabel(e.target.value)}
              placeholder="Rótulo do marcador (ex.: Grupo)"
              className="w-full rounded-lg border border-[#3a2a1c] bg-[#120d0a] px-2.5 py-1.5 text-[#f3e6d0]"
            />
            <select
              value={partyPinId}
              onChange={(e) => setPartyPinId(e.target.value)}
              className="w-full rounded-lg border border-[#3a2a1c] bg-[#120d0a] px-2 py-1.5 text-[#f3e6d0]"
            >
              <option value="">Sem pin fixo (mantém posição livre)</option>
              {pins.map((p) => (
                <option key={p.id} value={p.id}>
                  {resolvePinDisplayLabel(p, visibleLocationById)}
                </option>
              ))}
            </select>
            <select
              value={partyRouteId}
              onChange={(e) => setPartyRouteId(e.target.value)}
              className="w-full rounded-lg border border-[#3a2a1c] bg-[#120d0a] px-2 py-1.5 text-[#f3e6d0]"
            >
              <option value="">Sem rota ativa</option>
              {routes.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
            <input
              value={partyStatusNote}
              onChange={(e) => setPartyStatusNote(e.target.value)}
              placeholder="Nota de parada (ex.: Acampados no 2º dia rumo a Neruun)"
              className="w-full rounded-lg border border-[#3a2a1c] bg-[#120d0a] px-2.5 py-1.5 text-[#f3e6d0]"
            />
            <div className="grid grid-cols-2 gap-2">
              <select
                value={partyVisibility}
                onChange={(e) => setPartyVisibility(e.target.value as GmContentVisibility)}
                className="rounded-lg border border-[#3a2a1c] bg-[#120d0a] px-2 py-1.5 text-[#f3e6d0]"
              >
                <option value="public">Visível p/ jogadores</option>
                <option value="gm-secret">Só Mestre</option>
              </select>
              <input
                value={partyDayLabel}
                onChange={(e) => setPartyDayLabel(e.target.value)}
                placeholder="Dia (ex.: Dia 2)"
                className="rounded-lg border border-[#3a2a1c] bg-[#120d0a] px-2 py-1.5 text-[#f3e6d0]"
              />
            </div>
            {partyPinId && (
              <label className="flex items-center gap-2 text-[11px] text-[#b9a48a]">
                <input
                  type="checkbox"
                  checked={partyMarkVisited}
                  onChange={(e) => setPartyMarkVisited(e.target.checked)}
                />
                Marcar local selecionado como &quot;Visitado&quot;
              </label>
            )}
            <label className="flex items-center gap-2 text-[11px] text-[#b9a48a]">
              <input
                type="checkbox"
                checked={partyRecordHistory}
                onChange={(e) => setPartyRecordHistory(e.target.checked)}
              />
              Registrar parada no histórico cronológico
            </label>
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-lg bg-[#c45c26] px-3 py-1.5 font-semibold text-white hover:bg-[#d9692f] disabled:opacity-50"
            >
              {busy ? "Salvando..." : "Salvar posição do grupo"}
            </button>
          </form>
        )}
      </section>

      {/* Diário cronológico e timeline */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-[#f0c36a]">
            Timeline da Jornada ({journeyEvents.length})
          </h3>
          {isEditingAllowed && (
            <button
              type="button"
              onClick={() => setShowEventForm((v) => !v)}
              className="rounded-lg border border-[#d4a054]/60 px-2.5 py-1 text-[11px] font-medium text-[#f0c36a] hover:bg-[#2c1f16]"
            >
              {showEventForm ? "Fechar" : "+ Registrar evento"}
            </button>
          )}
        </div>

        <p className="text-[10px] text-[#8f7b65]">
          Registro narrativo persistido na campanha (não altera XP, combate nem inventário
          automaticamente).
        </p>

        {isEditingAllowed && showEventForm && (
          <form
            onSubmit={handleCreateJourneyEvent}
            className="space-y-2.5 rounded-xl border border-[#d4a054]/45 bg-[#140f0c] p-3"
          >
            <div className="grid grid-cols-2 gap-2">
              <select
                value={evKind}
                onChange={(e) => setEvKind(e.target.value as GmWorldMapJourneyEventKind)}
                className="rounded-lg border border-[#3a2a1c] bg-[#120d0a] px-2 py-1.5 text-[#f3e6d0]"
              >
                {Object.entries(WORLD_MAP_JOURNEY_KIND_META).map(([k, meta]) => (
                  <option key={k} value={k}>
                    {meta.glyph} {meta.label}
                  </option>
                ))}
              </select>
              <input
                value={evDayLabel}
                onChange={(e) => setEvDayLabel(e.target.value)}
                placeholder="Dia / Data (ex.: Dia 2 · Noite)"
                className="rounded-lg border border-[#3a2a1c] bg-[#120d0a] px-2 py-1.5 text-[#f3e6d0]"
              />
            </div>

            <input
              required
              minLength={2}
              value={evTitle}
              onChange={(e) => setEvTitle(e.target.value)}
              placeholder="Título do marco (ex.: Acampamento à beira do Pântano)"
              className="w-full rounded-lg border border-[#3a2a1c] bg-[#120d0a] px-2.5 py-1.5 text-[#f3e6d0]"
            />

            <textarea
              rows={2}
              value={evPublicSummary}
              onChange={(e) => setEvPublicSummary(e.target.value)}
              placeholder="Resumo público para a timeline..."
              className="w-full rounded-lg border border-[#3a2a1c] bg-[#120d0a] px-2.5 py-1.5 text-[#f3e6d0]"
            />

            <textarea
              rows={2}
              value={evPrivateNotes}
              onChange={(e) => setEvPrivateNotes(e.target.value)}
              placeholder="Notas privadas do mestre (Só GM)..."
              className="w-full rounded-lg border border-purple-900/60 bg-[#120d0a] px-2.5 py-1.5 text-[#f3e6d0]"
            />

            <div className="grid grid-cols-2 gap-2">
              <select
                value={evPinId}
                onChange={(e) => setEvPinId(e.target.value)}
                className="rounded-lg border border-[#3a2a1c] bg-[#120d0a] px-2 py-1.5 text-[#f3e6d0]"
              >
                <option value="">Local (opcional)</option>
                {pins.map((p) => (
                  <option key={p.id} value={p.id}>
                    {resolvePinDisplayLabel(p, visibleLocationById)}
                  </option>
                ))}
              </select>
              <select
                value={evRouteId}
                onChange={(e) => setEvRouteId(e.target.value)}
                className="rounded-lg border border-[#3a2a1c] bg-[#120d0a] px-2 py-1.5 text-[#f3e6d0]"
              >
                <option value="">Rota (opcional)</option>
                {routes.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </div>

            {chapters.length > 0 && (
              <select
                value={evChapterId}
                onChange={(e) => setEvChapterId(e.target.value)}
                className="w-full rounded-lg border border-[#3a2a1c] bg-[#120d0a] px-2 py-1.5 text-[#f3e6d0]"
              >
                <option value="">Capítulo (opcional)</option>
                {chapters.map((c) => (
                  <option key={c.id} value={c.id}>
                    Cap. {c.chapterNumber} · {c.title}
                  </option>
                ))}
              </select>
            )}

            {encounters.length > 0 && (
              <select
                value={evEncounterId}
                onChange={(e) => setEvEncounterId(e.target.value)}
                aria-label="Encontro vinculado (Só GM)"
                className="w-full rounded-lg border border-purple-900/50 bg-[#120d0a] px-2 py-1.5 text-[#f3e6d0]"
              >
                <option value="">⚔ Encontro preparado (opcional · Só GM)</option>
                {encounters.map((enc) => (
                  <option key={enc.id} value={enc.id}>
                    {enc.title} ({enc.unitCount} unid.)
                  </option>
                ))}
              </select>
            )}

            <select
              value={evRevealScope}
              onChange={(e) => setEvRevealScope(e.target.value as GmWorldMapRevealScope)}
              className="w-full rounded-lg border border-[#3a2a1c] bg-[#120d0a] px-2 py-1.5 text-[#f3e6d0]"
            >
              {Object.entries(WORLD_MAP_REVEAL_SCOPE_LABELS).map(([k, lbl]) => (
                <option key={k} value={k}>
                  {lbl}
                </option>
              ))}
            </select>

            {evRevealScope === "members" && playerMembers.length > 0 && (
              <div className="space-y-1 rounded-lg border border-sky-900/50 bg-[#120d0a] p-2">
                {playerMembers.map((m) => (
                  <label key={m.userId} className="flex items-center gap-2 text-[11px]">
                    <input
                      type="checkbox"
                      checked={evRevealedMembers.includes(m.userId)}
                      onChange={() =>
                        setEvRevealedMembers((cur) => toggleMember(cur, m.userId))
                      }
                    />
                    <span>{m.alias}</span>
                  </label>
                ))}
              </div>
            )}

            {!evPinId && partyState && (
              <label className="flex items-center gap-2 text-[11px] text-[#b9a48a]">
                <input
                  type="checkbox"
                  checked={evUsePartyCoords}
                  onChange={(e) => setEvUsePartyCoords(e.target.checked)}
                />
                Usar coordenadas atuais do grupo no mapa
              </label>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-lg bg-[#c45c26] px-3 py-1.5 font-semibold text-white hover:bg-[#d9692f] disabled:opacity-50"
            >
              {busy ? "Registrando..." : "Adicionar à timeline"}
            </button>
          </form>
        )}

        {journeyEvents.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#3a2a1c] bg-[#140f0c] p-5 text-center text-[#8f7b65]">
            Nenhum evento registrado na jornada ainda.
          </div>
        ) : (
          <ol className="space-y-2 border-l-2 border-[#3a2a1c] pl-3">
            {journeyEvents.map((ev) => {
              const kindMeta =
                WORLD_MAP_JOURNEY_KIND_META[ev.kind] ?? WORLD_MAP_JOURNEY_KIND_META.event;
              const linkedPin = ev.pinId ? pinById.get(ev.pinId) : null;
              const linkedRoute = ev.routeId ? routeById.get(ev.routeId) : null;
              const linkedChapter = ev.chapterId ? chapterById.get(ev.chapterId) : null;
              const linkedEncounter =
                isEditingAllowed && ev.encounterId ? encounterById.get(ev.encounterId) : null;
              const isHighlighted = highlightedEventId === ev.id;
              return (
                <li
                  key={ev.id}
                  className={`relative rounded-xl border bg-[#140f0c] p-2.5 ${
                    isHighlighted
                      ? "border-[#f5c469] ring-1 ring-[#f5c469]/40"
                      : "border-[#3a2a1c]"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-[#d4a054]">
                        <span>
                          {kindMeta.glyph} {kindMeta.label}
                        </span>
                        {ev.dayLabel && (
                          <span className="rounded bg-[#241a13] px-1.5 py-0.5 text-[#f3e6d0]">
                            {ev.dayLabel}
                          </span>
                        )}
                        {isEditingAllowed && ev.revealScope === "gm-secret" && (
                          <span className="rounded bg-purple-950/75 px-1.5 py-0.5 text-purple-200">
                            Só GM
                          </span>
                        )}
                      </div>
                      <p className="font-semibold text-[#f3e6d0]">{ev.title}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {ev.x !== null && ev.y !== null && (
                        <button
                          type="button"
                          onClick={() => onFocusPoint(ev.x!, ev.y!, 2.2)}
                          className="text-[10px] text-[#d4a054] hover:underline"
                        >
                          Ver
                        </button>
                      )}
                      {isEditingAllowed && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleDeleteJourneyEvent(ev.id)}
                          aria-label={`Remover evento ${ev.title}`}
                          className="text-[10px] text-[#8f7b65] hover:text-red-300"
                        >
                          ✕
                        </button>
                      )}
                    </div>
                  </div>
                  {ev.publicSummary && (
                    <p className="mt-1 whitespace-pre-wrap text-[11px] text-[#d6c3a9]">
                      {ev.publicSummary}
                    </p>
                  )}
                  {isEditingAllowed && ev.privateNotes && (
                    <p className="mt-1 rounded border border-purple-900/50 bg-purple-950/25 px-2 py-1 text-[10px] text-purple-200">
                      <strong>Nota GM:</strong> {ev.privateNotes}
                    </p>
                  )}
                  {isEditingAllowed && ev.encounterId && (
                    <div className="mt-1.5">
                      <Link
                        href={`/mesa/${campaignId}?section=encounters&encounterId=${ev.encounterId}`}
                        className="inline-flex items-center gap-1 rounded-md border border-purple-800/70 bg-purple-950/35 px-2 py-0.5 text-[10px] font-medium text-purple-200 hover:border-purple-400"
                      >
                        ⚔ Abrir encontro: {linkedEncounter?.title ?? "Ver no Hub"} →
                      </Link>
                    </div>
                  )}
                  {(linkedPin || linkedRoute || linkedChapter) && (
                    <p className="mt-1 text-[10px] text-[#8f7b65]">
                      {[
                        linkedPin
                          ? `Local: ${resolvePinDisplayLabel(linkedPin, visibleLocationById)}`
                          : null,
                        linkedRoute ? `Rota: ${linkedRoute.name}` : null,
                        linkedChapter ? `Cap. ${linkedChapter.chapterNumber}` : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </div>
  );
}
