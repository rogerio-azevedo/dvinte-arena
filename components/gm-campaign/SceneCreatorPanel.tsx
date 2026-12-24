"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { GmCustomMapSummary } from "@/lib/game/gm-campaign/map-draft";
import { DEFAULT_THEATER_MAP_REF } from "@/lib/game/gm-campaign/map-ref";
import type {
  GmChapter,
  GmContentVisibility,
  GmLocation,
  GmNpc,
} from "@/lib/game/gm-campaign/organizer";
import type {
  GmScene,
  GmSceneClue,
  GmSceneCue,
  GmSceneKind,
  GmSceneStatus,
  GmSceneTrap,
} from "@/lib/game/gm-campaign/prep";
import type { GmMapRef } from "@/lib/game/gm-campaign/types";
import { MapRefPicker } from "./MapRefPicker";
import { gmFetch } from "./client-api";

interface SceneCreatorPanelProps {
  campaignId: string;
  encounters: Array<{ id: string; title: string }>;
  initialSceneId?: string;
  onChanged?: () => Promise<void>;
}

const KIND_LABELS: Record<GmSceneKind, string> = {
  narrative: "Narrativa / Diálogo",
  exploration: "Exploração",
  combat: "Combate",
  social: "Encontro social",
  interlude: "Interlúdio / Descanso",
};

const STATUS_LABELS: Record<GmSceneStatus, string> = {
  draft: "Rascunho",
  ready: "Pronta",
  played: "Jogada",
  skipped: "Pulada",
};

export function SceneCreatorPanel({
  campaignId,
  encounters,
  initialSceneId,
  onChanged,
}: SceneCreatorPanelProps) {
  const lastOpenedSceneIdRef = useRef<string | null>(null);
  const [scenes, setScenes] = useState<GmScene[]>([]);
  const [chapters, setChapters] = useState<GmChapter[]>([]);
  const [locations, setLocations] = useState<GmLocation[]>([]);
  const [npcs, setNpcs] = useState<GmNpc[]>([]);
  const [maps, setMaps] = useState<GmCustomMapSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [includeArchived, setIncludeArchived] = useState(false);

  // Editor state
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<GmScene | null>(null);
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState<GmSceneKind>("exploration");
  const [status, setStatus] = useState<GmSceneStatus>("ready");
  const [visibility, setVisibility] = useState<GmContentVisibility>("gm-secret");
  const [chapterId, setChapterId] = useState("");
  const [locationId, setLocationId] = useState("");
  const [linkedEncounterId, setLinkedEncounterId] = useState("");
  const [mapRef, setMapRef] = useState<GmMapRef>(DEFAULT_THEATER_MAP_REF);
  const [npcIds, setNpcIds] = useState<string[]>([]);
  const [publicDescription, setPublicDescription] = useState("");
  const [gmNotes, setGmNotes] = useState("");
  const [clues, setClues] = useState<GmSceneClue[]>([]);
  const [traps, setTraps] = useState<GmSceneTrap[]>([]);
  const [cues, setCues] = useState<GmSceneCue[]>([]);

  // Mini-forms inline para pista / armadilha / fala
  const [newClueTitle, setNewClueTitle] = useState("");
  const [newClueText, setNewClueText] = useState("");
  const [newClueCheck, setNewClueCheck] = useState("");

  const [newTrapName, setNewTrapName] = useState("");
  const [newTrapCell, setNewTrapCell] = useState("");
  const [newTrapTrigger, setNewTrapTrigger] = useState("");
  const [newTrapDc, setNewTrapDc] = useState(15);
  const [newTrapSave, setNewTrapSave] = useState("Reflexos CD 14");
  const [newTrapEffect, setNewTrapEffect] = useState("1d6 de dano perfurante");

  const [newCueLabel, setNewCueLabel] = useState("");
  const [newCueKind, setNewCueKind] = useState<GmSceneCue["kind"]>("read-aloud");
  const [newCueText, setNewCueText] = useState("");

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const qs = includeArchived ? "?includeArchived=true" : "";
      const [sc, ch, loc, np, mp] = await Promise.all([
        gmFetch<GmScene[]>(`/api/mesa/${campaignId}/scenes${qs}`),
        gmFetch<GmChapter[]>(`/api/mesa/${campaignId}/chapters`),
        gmFetch<GmLocation[]>(`/api/mesa/${campaignId}/locations`),
        gmFetch<GmNpc[]>(`/api/mesa/${campaignId}/npcs`),
        gmFetch<GmCustomMapSummary[]>(`/api/mesa/${campaignId}/maps`),
      ]);
      setScenes(sc);
      setChapters(ch);
      setLocations(loc);
      setNpcs(np);
      setMaps(mp);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao carregar cenas.");
    } finally {
      setLoading(false);
    }
  }, [campaignId, includeArchived]);

  useEffect(() => {
    let active = true;
    const qs = includeArchived ? "?includeArchived=true" : "";
    Promise.all([
      gmFetch<GmScene[]>(`/api/mesa/${campaignId}/scenes${qs}`),
      gmFetch<GmChapter[]>(`/api/mesa/${campaignId}/chapters`),
      gmFetch<GmLocation[]>(`/api/mesa/${campaignId}/locations`),
      gmFetch<GmNpc[]>(`/api/mesa/${campaignId}/npcs`),
      gmFetch<GmCustomMapSummary[]>(`/api/mesa/${campaignId}/maps`),
    ])
      .then(([sc, ch, loc, np, mp]) => {
        if (!active) return;
        setScenes(sc);
        setChapters(ch);
        setLocations(loc);
        setNpcs(np);
        setMaps(mp);
        setError(null);
        if (initialSceneId && lastOpenedSceneIdRef.current !== initialSceneId) {
          const hit = sc.find((s) => s.id === initialSceneId);
          if (hit) {
            lastOpenedSceneIdRef.current = initialSceneId;
            setEditing(hit);
            setTitle(hit.title);
            setKind(hit.kind);
            setStatus(hit.status);
            setVisibility(hit.visibility);
            setChapterId(hit.chapterId ?? "");
            setLocationId(hit.locationId ?? "");
            setLinkedEncounterId(hit.linkedEncounterId ?? "");
            setMapRef(structuredClone(hit.mapRef));
            setNpcIds([...hit.npcIds]);
            setPublicDescription(hit.publicDescription);
            setGmNotes(hit.gmNotes ?? "");
            setClues(structuredClone(hit.clues));
            setTraps(structuredClone(hit.traps));
            setCues(structuredClone(hit.cues));
            setShowForm(true);
          }
        }
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Erro ao carregar cenas.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [campaignId, includeArchived, initialSceneId]);

  function openNew() {
    setEditing(null);
    setTitle("");
    setKind("exploration");
    setStatus("ready");
    setVisibility("gm-secret");
    setChapterId("");
    setLocationId("");
    setLinkedEncounterId("");
    setMapRef(DEFAULT_THEATER_MAP_REF);
    setNpcIds([]);
    setPublicDescription("");
    setGmNotes("");
    setClues([]);
    setTraps([]);
    setCues([]);
    setShowForm(true);
    setError(null);
    setFeedback(null);
  }

  function openEdit(scene: GmScene) {
    setEditing(scene);
    setTitle(scene.title);
    setKind(scene.kind);
    setStatus(scene.status);
    setVisibility(scene.visibility);
    setChapterId(scene.chapterId ?? "");
    setLocationId(scene.locationId ?? "");
    setLinkedEncounterId(scene.linkedEncounterId ?? "");
    setMapRef(structuredClone(scene.mapRef));
    setNpcIds([...scene.npcIds]);
    setPublicDescription(scene.publicDescription);
    setGmNotes(scene.gmNotes ?? "");
    setClues(structuredClone(scene.clues));
    setTraps(structuredClone(scene.traps));
    setCues(structuredClone(scene.cues));
    setShowForm(true);
    setError(null);
    setFeedback(null);
  }

  function addClue() {
    if (!newClueTitle.trim() || !newClueText.trim()) return;
    setClues((prev) => [
      ...prev,
      {
        id: `clue-${Date.now().toString(36)}`,
        title: newClueTitle.trim(),
        text: newClueText.trim(),
        checkLabel: newClueCheck.trim() || undefined,
        revealed: false,
      },
    ]);
    setNewClueTitle("");
    setNewClueText("");
    setNewClueCheck("");
  }

  function addTrap() {
    if (!newTrapName.trim() || !newTrapTrigger.trim()) return;
    const trimmedCell = newTrapCell.trim();
    if (trimmedCell && !/^\d+,\d+$/.test(trimmedCell)) {
      setError("Célula da armadilha deve estar no formato x,y (ex.: 4,5).");
      return;
    }
    setTraps((prev) => [
      ...prev,
      {
        id: `trap-${Date.now().toString(36)}`,
        name: newTrapName.trim(),
        ...(trimmedCell ? { cell: trimmedCell } : {}),
        trigger: newTrapTrigger.trim(),
        detectionDc: newTrapDc,
        saveOrSkill: newTrapSave.trim() || "Reflexos CD 14",
        damageOrEffect: newTrapEffect.trim() || "1d6 de dano",
        hidden: true,
        triggered: false,
      },
    ]);
    setNewTrapName("");
    setNewTrapCell("");
    setNewTrapTrigger("");
    setError(null);
  }

  function addCue() {
    if (!newCueLabel.trim() || !newCueText.trim()) return;
    setCues((prev) => [
      ...prev,
      {
        id: `cue-${Date.now().toString(36)}`,
        label: newCueLabel.trim(),
        kind: newCueKind,
        text: newCueText.trim(),
      },
    ]);
    setNewCueLabel("");
    setNewCueText("");
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      const payload = {
        title: title.trim(),
        kind,
        status,
        visibility,
        chapterId: chapterId || null,
        locationId: locationId || null,
        linkedEncounterId: linkedEncounterId || null,
        mapRef,
        npcIds,
        publicDescription,
        gmNotes: gmNotes.trim() || undefined,
        clues,
        traps,
        cues,
        ...(editing ? { expectedRevision: editing.revision } : {}),
      };
      if (editing) {
        await gmFetch(`/api/mesa/${campaignId}/scenes/${editing.id}`, {
          method: "PATCH",
          json: payload,
        });
        setFeedback("Cena atualizada.");
      } else {
        await gmFetch(`/api/mesa/${campaignId}/scenes`, {
          method: "POST",
          json: payload,
        });
        setFeedback("Cena criada e pronta para vincular em sessões planejadas.");
      }
      setShowForm(false);
      await load();
      if (onChanged) await onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao salvar cena.");
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleArchive(scene: GmScene) {
    setBusy(true);
    setError(null);
    try {
      if (scene.archivedAt) {
        await gmFetch(`/api/mesa/${campaignId}/scenes/${scene.id}`, {
          method: "POST",
          json: { action: "restore" },
        });
      } else {
        await gmFetch(`/api/mesa/${campaignId}/scenes/${scene.id}`, {
          method: "DELETE",
        });
      }
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha na operação.");
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return <p className="text-xs text-[#b9a48a]">Carregando cenas da campanha...</p>;
  }

  return (
    <div className="space-y-4 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-semibold text-[#f0c36a]">Cenas da Campanha</h3>
          <p className="text-[#b9a48a]">
            Relacione narrativa, mapa (vazio, próprio ou modelo), NPCs, encontros, pistas e
            armadilhas. Cenas podem ser puladas, reordenadas e reutilizadas em qualquer sessão.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <label className="flex items-center gap-1.5 text-[#b9a48a]">
            <input
              type="checkbox"
              checked={includeArchived}
              onChange={(e) => setIncludeArchived(e.target.checked)}
              className="accent-[#c45c26]"
            />
            Arquivadas
          </label>
          <button
            type="button"
            onClick={openNew}
            className="rounded-lg bg-[#c45c26] px-3.5 py-2 font-semibold text-white hover:bg-[#d9692f]"
          >
            + Nova cena
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-700/60 bg-red-950/40 px-4 py-2.5 text-red-200">
          {error}
        </div>
      )}
      {feedback && (
        <div className="rounded-xl border border-emerald-700/60 bg-emerald-950/40 px-4 py-2.5 text-emerald-200">
          {feedback}
        </div>
      )}

      {showForm && (
        <form
          onSubmit={handleSave}
          className="space-y-4 rounded-2xl border border-[#d4a054]/50 bg-[#221812] p-5"
        >
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-semibold text-[#f0c36a]">
              {editing ? `Editar cena · ${editing.title}` : "Criar nova cena"}
            </h4>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="text-[#8f7b65] hover:text-white"
            >
              ✕
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-4">
            <label className="flex flex-col gap-1 text-[#b9a48a] sm:col-span-2">
              Título da cena *
              <input
                required
                minLength={2}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ex.: O Altar Rachado do Santuário"
                className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1.5 text-[#f3e6d0]"
              />
            </label>
            <label className="flex flex-col gap-1 text-[#b9a48a]">
              Tipo
              <select
                value={kind}
                onChange={(e) => setKind(e.target.value as GmSceneKind)}
                className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2 py-1.5 text-[#f3e6d0]"
              >
                {Object.entries(KIND_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>
                    {lbl}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-[#b9a48a]">
              Status
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as GmSceneStatus)}
                className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2 py-1.5 text-[#f3e6d0]"
              >
                {Object.entries(STATUS_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>
                    {lbl}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <label className="flex flex-col gap-1 text-[#b9a48a]">
              Capítulo (opcional)
              <select
                value={chapterId}
                onChange={(e) => setChapterId(e.target.value)}
                className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2 py-1.5 text-[#f3e6d0]"
              >
                <option value="">Sem capítulo vinculado</option>
                {chapters.map((c) => (
                  <option key={c.id} value={c.id}>
                    Cap. {c.chapterNumber} · {c.title}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-[#b9a48a]">
              Localidade (opcional)
              <select
                value={locationId}
                onChange={(e) => setLocationId(e.target.value)}
                className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2 py-1.5 text-[#f3e6d0]"
              >
                <option value="">Nenhuma</option>
                {locations.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-[#b9a48a]">
              Encontro vinculado (opcional)
              <select
                value={linkedEncounterId}
                onChange={(e) => setLinkedEncounterId(e.target.value)}
                className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2 py-1.5 text-[#f3e6d0]"
              >
                <option value="">Nenhum combate obrigatório</option>
                {encounters.map((enc) => (
                  <option key={enc.id} value={enc.id}>
                    {enc.title}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <MapRefPicker
              value={mapRef}
              onChange={setMapRef}
              customMaps={maps}
              allowTheater={true}
              compact={true}
              label="Mapa / Espaço da cena (pode ser em branco ou mapa próprio)"
            />
            <label className="flex flex-col gap-1 text-[#b9a48a]">
              Visibilidade na aba de cenas
              <select
                value={visibility}
                onChange={(e) => setVisibility(e.target.value as GmContentVisibility)}
                className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2 py-1.5 text-[#f3e6d0]"
              >
                <option value="gm-secret">Privada do Mestre (padrão)</option>
                <option value="public">Visível para jogadores</option>
              </select>
            </label>
          </div>

          {/* NPCs presentes */}
          {npcs.length > 0 && (
            <div className="space-y-1.5">
              <span className="text-[#b9a48a]">NPCs presentes na cena:</span>
              <div className="flex flex-wrap gap-1.5">
                {npcs.map((npc) => {
                  const active = npcIds.includes(npc.id);
                  return (
                    <button
                      key={npc.id}
                      type="button"
                      onClick={() =>
                        setNpcIds((prev) =>
                          active ? prev.filter((id) => id !== npc.id) : [...prev, npc.id],
                        )
                      }
                      className={`rounded-lg border px-2.5 py-1 text-[11px] ${
                        active
                          ? "border-[#d4a054] bg-[#3a2a1c] text-[#f0c36a]"
                          : "border-[#3a2a1c] bg-[#140f0c] text-[#8f7b65]"
                      }`}
                    >
                      {active ? "✓ " : "+ "}
                      {npc.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-[#b9a48a]">
              Descrição para os jogadores
              <textarea
                rows={3}
                value={publicDescription}
                onChange={(e) => setPublicDescription(e.target.value)}
                placeholder="O que os personagens veem, ouvem e sentem ao entrar..."
                className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 py-2 text-[#f3e6d0]"
              />
            </label>
            <label className="flex flex-col gap-1 text-[#b9a48a]">
              Notas privadas do mestre (nunca vazam para jogadores)
              <textarea
                rows={3}
                value={gmNotes}
                onChange={(e) => setGmNotes(e.target.value)}
                placeholder="Segredos, motivações, saídas alternativas..."
                className="rounded-lg border border-purple-900/50 bg-[#140f0c] px-3 py-2 text-[#f3e6d0]"
              />
            </label>
          </div>

          {/* Pistas */}
          <div className="space-y-2 rounded-xl border border-[#3a2a1c] bg-[#18110d] p-3">
            <p className="font-semibold text-[#d4a054]">Pistas ({clues.length})</p>
            {clues.map((c) => (
              <div
                key={c.id}
                className="flex items-start justify-between gap-2 rounded-lg border border-[#3a2a1c] bg-[#140f0c] p-2"
              >
                <div>
                  <p className="font-medium text-[#f3e6d0]">
                    {c.title}{" "}
                    {c.checkLabel && <span className="text-[#8f7b65]">({c.checkLabel})</span>}
                  </p>
                  <p className="text-[#b9a48a]">{c.text}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setClues((prev) => prev.filter((x) => x.id !== c.id))}
                  className="text-red-300"
                >
                  ✕
                </button>
              </div>
            ))}
            <div className="grid gap-2 sm:grid-cols-3">
              <input
                value={newClueTitle}
                onChange={(e) => setNewClueTitle(e.target.value)}
                placeholder="Título da pista"
                className="rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1 text-[#f3e6d0]"
              />
              <input
                value={newClueCheck}
                onChange={(e) => setNewClueCheck(e.target.value)}
                placeholder="Teste (ex.: Procurar CD 15)"
                className="rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1 text-[#f3e6d0]"
              />
              <div className="flex gap-1.5">
                <input
                  value={newClueText}
                  onChange={(e) => setNewClueText(e.target.value)}
                  placeholder="Descrição da pista..."
                  className="min-w-0 flex-1 rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1 text-[#f3e6d0]"
                />
                <button
                  type="button"
                  onClick={addClue}
                  className="rounded bg-[#3a2a1c] px-2.5 py-1 text-[#f0c36a]"
                >
                  +
                </button>
              </div>
            </div>
          </div>

          {/* Armadilhas */}
          <div className="space-y-2 rounded-xl border border-[#3a2a1c] bg-[#18110d] p-3">
            <p className="font-semibold text-[#d4a054]">
              Armadilhas & Perigos ocultos ({traps.length})
            </p>
            {traps.map((t) => (
              <div
                key={t.id}
                className="flex items-start justify-between gap-2 rounded-lg border border-purple-900/50 bg-[#140f0c] p-2"
              >
                <div>
                  <p className="font-medium text-[#f3e6d0]">
                    {t.name} {t.cell ? `[${t.cell}]` : ""} · Detectar CD {t.detectionDc} ·{" "}
                    {t.saveOrSkill}
                  </p>
                  <p className="text-[#b9a48a]">
                    Gatilho: {t.trigger} → {t.damageOrEffect}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setTraps((prev) => prev.filter((x) => x.id !== t.id))}
                  className="text-red-300"
                >
                  ✕
                </button>
              </div>
            ))}
            <div className="grid gap-2 sm:grid-cols-3">
              <input
                value={newTrapName}
                onChange={(e) => setNewTrapName(e.target.value)}
                placeholder="Nome (ex.: Lâmina na Placa)"
                className="rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1 text-[#f3e6d0]"
              />
              <input
                value={newTrapCell}
                onChange={(e) => setNewTrapCell(e.target.value)}
                placeholder="Célula opcional (ex.: 4,5)"
                className="rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1 text-[#f3e6d0]"
              />
              <input
                value={newTrapTrigger}
                onChange={(e) => setNewTrapTrigger(e.target.value)}
                placeholder="Gatilho (ex.: Pisar na placa)"
                className="rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1 text-[#f3e6d0]"
              />
              <label className="flex items-center gap-1.5 text-[#b9a48a]">
                CD Detectar:
                <input
                  type="number"
                  min={0}
                  max={40}
                  value={newTrapDc}
                  onChange={(e) => setNewTrapDc(Number(e.target.value) || 15)}
                  className="w-16 rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1 text-[#f3e6d0]"
                />
              </label>
              <input
                value={newTrapSave}
                onChange={(e) => setNewTrapSave(e.target.value)}
                placeholder="Teste/Resistência (ex.: Reflexos CD 14)"
                className="rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1 text-[#f3e6d0]"
              />
              <div className="flex gap-1.5">
                <input
                  value={newTrapEffect}
                  onChange={(e) => setNewTrapEffect(e.target.value)}
                  placeholder="Consequência / Dano"
                  className="min-w-0 flex-1 rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1 text-[#f3e6d0]"
                />
                <button
                  type="button"
                  onClick={addTrap}
                  className="rounded bg-[#3a2a1c] px-2.5 py-1 text-[#f0c36a]"
                >
                  +
                </button>
              </div>
            </div>
          </div>

          {/* Cues / Read-aloud */}
          <div className="space-y-2 rounded-xl border border-[#3a2a1c] bg-[#18110d] p-3">
            <p className="font-semibold text-[#d4a054]">
              Falas / Cues de Ambiente ({cues.length})
            </p>
            {cues.map((q) => (
              <div
                key={q.id}
                className="flex items-start justify-between gap-2 rounded-lg border border-[#3a2a1c] bg-[#140f0c] p-2"
              >
                <div>
                  <p className="font-medium text-[#f3e6d0]">
                    [{q.kind}] {q.label}
                  </p>
                  <p className="text-[#b9a48a]">{q.text}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setCues((prev) => prev.filter((x) => x.id !== q.id))}
                  className="text-red-300"
                >
                  ✕
                </button>
              </div>
            ))}
            <div className="grid gap-2 sm:grid-cols-3">
              <input
                value={newCueLabel}
                onChange={(e) => setNewCueLabel(e.target.value)}
                placeholder="Rótulo (ex.: Sussurro no corredor)"
                className="rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1 text-[#f3e6d0]"
              />
              <select
                value={newCueKind}
                onChange={(e) => setNewCueKind(e.target.value as GmSceneCue["kind"])}
                className="rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1 text-[#f3e6d0]"
              >
                <option value="read-aloud">Texto para ler em voz alta</option>
                <option value="ambient">Clima / Som ambiente</option>
                <option value="cue">Sinal de percepção (acessível)</option>
              </select>
              <div className="flex gap-1.5">
                <input
                  value={newCueText}
                  onChange={(e) => setNewCueText(e.target.value)}
                  placeholder="Texto..."
                  className="min-w-0 flex-1 rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1 text-[#f3e6d0]"
                />
                <button
                  type="button"
                  onClick={addCue}
                  className="rounded bg-[#3a2a1c] px-2.5 py-1 text-[#f0c36a]"
                >
                  +
                </button>
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="rounded-lg border border-[#3a2a1c] px-3 py-1.5 text-[#b9a48a]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-[#c45c26] px-4 py-1.5 font-semibold text-white hover:bg-[#d9692f] disabled:opacity-50"
            >
              {busy ? "Salvando..." : "Salvar cena"}
            </button>
          </div>
        </form>
      )}

      {scenes.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#3a2a1c] bg-[#1b130f] p-6 text-center text-[#8f7b65]">
          Nenhuma cena cadastrada ainda. Crie cenas narrativas, de exploração ou combate para
          organizar sua próxima sessão.
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {scenes.map((sc) => {
            const chapter = chapters.find((c) => c.id === sc.chapterId);
            const enc = encounters.find((e) => e.id === sc.linkedEncounterId);
            return (
              <article
                key={sc.id}
                className={`space-y-2 rounded-2xl border p-4 ${
                  sc.archivedAt
                    ? "border-stone-800 bg-[#16100c]/60 opacity-70"
                    : "border-[#3a2a1c] bg-[#221812]"
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h4 className="text-sm font-semibold text-[#f3e6d0]">{sc.title}</h4>
                      <span className="rounded-full bg-[#3a2a1c] px-2 py-0.5 text-[10px] text-[#f0c36a]">
                        {KIND_LABELS[sc.kind]}
                      </span>
                      <span className="rounded-full bg-[#16100c] px-2 py-0.5 text-[10px] text-[#b9a48a]">
                        {STATUS_LABELS[sc.status]}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-[#8f7b65]">
                      {chapter ? `Cap. ${chapter.chapterNumber} · ` : ""}
                      {sc.mapRef.kind === "blank"
                        ? sc.mapRef.mode === "theater"
                          ? "Espaço livre"
                          : `Quadro vazio ${sc.mapRef.width ?? 16}×${sc.mapRef.height ?? 12}`
                        : sc.mapRef.kind === "custom"
                          ? "Mapa próprio"
                          : `Modelo: ${sc.mapRef.presetId}`}
                      {enc ? ` · Combate: ${enc.title}` : ""}
                    </p>
                  </div>
                  <div className="flex gap-1.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => openEdit(sc)}
                      className="rounded border border-[#3a2a1c] px-2 py-0.5 text-[#b9a48a] hover:text-[#f3e6d0]"
                    >
                      Editar
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleToggleArchive(sc)}
                      className="rounded border border-[#3a2a1c] px-2 py-0.5 text-[#b9a48a] hover:text-red-300"
                    >
                      {sc.archivedAt ? "Restaurar" : "Arquivar"}
                    </button>
                  </div>
                </div>
                {sc.publicDescription && (
                  <p className="line-clamp-2 text-[#d6c3a9]">{sc.publicDescription}</p>
                )}
                <div className="flex flex-wrap gap-2 text-[10px] text-[#8f7b65]">
                  <span>{sc.npcIds.length} NPC(s)</span>
                  <span>· {sc.clues.length} pista(s)</span>
                  <span>· {sc.traps.length} armadilha(s)</span>
                  <span>· {sc.cues.length} cue(s)</span>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
