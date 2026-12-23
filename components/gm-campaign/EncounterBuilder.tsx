"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArenaBoard3D } from "@/components/ArenaBoard3D";
import { playAiUnitTurn, stepAiAction } from "@/lib/ai/tactics";
import { listMonsterCatalog } from "@/lib/game/gm-campaign/creatures";
import { evaluateEncounterDifficulty } from "@/lib/game/gm-campaign/difficulty";
import { validateEncounterDraft } from "@/lib/game/gm-campaign/engine";
import {
  resolvedMapFromRevision,
  type GmCustomMapSummary,
  type GmMapRevisionData,
} from "@/lib/game/gm-campaign/map-draft";
import {
  DEFAULT_BLANK_GRID_MAP_REF,
  legacyMapPresetIdOf,
  normalizeMapRef,
  resolveMapRef,
  type ResolvedGmMap,
} from "@/lib/game/gm-campaign/map-ref";
import type {
  GmCreatureSpec,
  GmDifficultyAssessment,
  GmEncounterDraft,
  GmEncounterRunData,
  GmEncounterUnitSpec,
  GmMapRef,
} from "@/lib/game/gm-campaign/types";
import { currentActor } from "@/lib/rules/combat/engine";
import { elevationAt } from "@/lib/rules/terrain";
import type { AiDifficulty, CharacterBuild, CombatState } from "@/lib/rules/types";
import { MapRefPicker } from "./MapRefPicker";
import { gmFetch } from "./client-api";

export interface SavedEncounterSummary {
  id: string;
  title: string;
  draft: GmEncounterDraft;
  latestRevisionId: string | null;
  latestRevisionNumber: number;
  updatedAt: string;
}

interface EncounterBuilderProps {
  campaignId: string;
  partyBuilds: CharacterBuild[];
  creatures: GmCreatureSpec[];
  encounters: SavedEncounterSummary[];
  customMaps?: GmCustomMapSummary[];
  onChanged: () => Promise<void>;
}

const RATING_STYLE: Record<GmDifficultyAssessment["rating"], string> = {
  trivial: "border-emerald-700/60 bg-emerald-950/40 text-emerald-200",
  favorable: "border-sky-700/60 bg-sky-950/40 text-sky-200",
  challenging: "border-amber-600/60 bg-amber-950/40 text-amber-200",
  hard: "border-orange-600/60 bg-orange-950/40 text-orange-200",
  deadly: "border-red-700/60 bg-red-950/50 text-red-200",
  incomplete: "border-stone-600 bg-stone-900 text-stone-300",
};

export function EncounterBuilder({
  campaignId,
  partyBuilds,
  creatures,
  encounters,
  customMaps = [],
  onChanged,
}: EncounterBuilderProps) {
  const catalog = useMemo(() => listMonsterCatalog(), []);
  const creaturesMap = useMemo(
    () => Object.fromEntries(creatures.map((c) => [c.id, c])),
    [creatures],
  );

  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [objective, setObjective] = useState("");
  const [publicDescription, setPublicDescription] = useState("");
  const [privateNotes, setPrivateNotes] = useState("");
  const [mapRef, setMapRef] = useState<GmMapRef>(DEFAULT_BLANK_GRID_MAP_REF);
  const [aiDifficulty, setAiDifficulty] = useState<AiDifficulty>("heroic");
  const [units, setUnits] = useState<GmEncounterUnitSpec[]>([]);
  const unitSeqRef = useRef(1);
  const [selectedUnitId, setSelectedUnitId] = useState<string | null>(null);
  const [srdSearch, setSrdSearch] = useState("");
  const [srdPickId, setSrdPickId] = useState("wolf");
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [savedSnapshotJson, setSavedSnapshotJson] = useState<string | null>(null);
  const [customMapCache, setCustomMapCache] = useState<Record<string, ResolvedGmMap>>({});
  const [customMapLoadError, setCustomMapLoadError] = useState<string | null>(null);

  const customMapKey =
    mapRef.kind === "custom" ? `${mapRef.mapId}:${mapRef.revisionId ?? "latest"}` : null;

  useEffect(() => {
    if (mapRef.kind !== "custom" || !customMapKey) return;
    if (customMapCache[customMapKey]) return;
    let active = true;
    const revId =
      mapRef.revisionId ??
      customMaps.find((m) => m.id === mapRef.mapId)?.latestRevisionId ??
      null;
    if (!revId) return;

    gmFetch<{ id: string; mapId: string; data: GmMapRevisionData }>(
      `/api/mesa/${campaignId}/maps/${mapRef.mapId}/revisions/${revId}`,
    )
      .then((res) => {
        if (!active) return;
        const resolved = resolvedMapFromRevision(res.mapId, res.id, res.data);
        setCustomMapCache((prev) => ({ ...prev, [customMapKey]: resolved }));
        setCustomMapLoadError(null);
      })
      .catch((err) => {
        if (!active) return;
        setCustomMapLoadError(
          err instanceof Error ? err.message : "Revisão do mapa customizado indisponível.",
        );
      });
    return () => {
      active = false;
    };
  }, [campaignId, customMapCache, customMapKey, customMaps, mapRef]);

  // Dry-run modal state (completamente em memória, sem gravar na campanha!)
  const [dryRun, setDryRun] = useState<{
    title: string;
    simulatedParty: boolean;
    combat: CombatState;
    scenePreset?: GmEncounterRunData["scenePreset"];
  } | null>(null);

  const mapResolution = useMemo<{
    resolved: ResolvedGmMap | null;
    error: string | null;
  }>(() => {
    if (mapRef.kind === "custom") {
      const cached = customMapKey ? customMapCache[customMapKey] : undefined;
      if (cached) return { resolved: cached, error: null };
      if (customMapLoadError) return { resolved: null, error: customMapLoadError };
      const summary = customMaps.find((m) => m.id === mapRef.mapId);
      if (summary && !summary.latestRevisionId && !mapRef.revisionId) {
        return {
          resolved: null,
          error: `O mapa "${summary.title}" ainda não possui uma revisão publicada. Publique-o em Mapas e Cenas.`,
        };
      }
      return { resolved: null, error: null };
    }
    try {
      return {
        resolved: resolveMapRef(mapRef, { requireTactical: true }),
        error: null,
      };
    } catch (err) {
      return {
        resolved: null,
        error: err instanceof Error ? err.message : "Mapa indisponível.",
      };
    }
  }, [customMapCache, customMapKey, customMapLoadError, customMaps, mapRef]);

  const resolvedMap = mapResolution.resolved;
  const wallSet = useMemo(
    () => new Set(resolvedMap?.map.walls ?? []),
    [resolvedMap],
  );

  const currentDraft: GmEncounterDraft = useMemo(
    () => ({
      schemaVersion: 1,
      title: title.trim() || "Novo Encontro",
      objective,
      publicDescription,
      privateNotes: privateNotes || undefined,
      mapRef,
      mapPresetId: legacyMapPresetIdOf(mapRef),
      aiDifficulty,
      units,
    }),
    [title, objective, publicDescription, privateNotes, mapRef, aiDifficulty, units],
  );

  const draftJson = useMemo(() => JSON.stringify(currentDraft), [currentDraft]);
  const isDirty = savedSnapshotJson !== null && draftJson !== savedSnapshotJson;

  const draftValidationErrors = useMemo(
    () =>
      validateEncounterDraft(
        currentDraft,
        creaturesMap,
        resolvedMap ? { customResolver: () => resolvedMap } : undefined,
      ),
    [currentDraft, creaturesMap, resolvedMap],
  );

  const assessment = useMemo(
    () =>
      evaluateEncounterDifficulty(
        currentDraft,
        partyBuilds,
        creaturesMap,
        resolvedMap?.map ?? { width: 16, height: 12, walls: [] },
      ),
    [currentDraft, partyBuilds, creaturesMap, resolvedMap],
  );

  const filteredSrd = useMemo(() => {
    const q = srdSearch.trim().toLowerCase();
    const list = q
      ? catalog.filter(
          (m) => m.name.toLowerCase().includes(q) || m.id.toLowerCase().includes(q),
        )
      : catalog;
    return list.slice(0, 50);
  }, [catalog, srdSearch]);

  function loadEncounter(enc: SavedEncounterSummary) {
    const normalizedRef = normalizeMapRef(
      { mapRef: enc.draft.mapRef, mapPresetId: enc.draft.mapPresetId },
      DEFAULT_BLANK_GRID_MAP_REF,
    );
    const clonedUnits = structuredClone(enc.draft.units);
    setEditingId(enc.id);
    setTitle(enc.draft.title);
    setObjective(enc.draft.objective);
    setPublicDescription(enc.draft.publicDescription);
    setPrivateNotes(enc.draft.privateNotes ?? "");
    setMapRef(normalizedRef);
    setAiDifficulty(enc.draft.aiDifficulty);
    setUnits(clonedUnits);
    setSelectedUnitId(clonedUnits[0]?.unitId ?? null);
    setSavedSnapshotJson(
      JSON.stringify({
        schemaVersion: 1,
        title: enc.draft.title,
        objective: enc.draft.objective,
        publicDescription: enc.draft.publicDescription,
        privateNotes: enc.draft.privateNotes || undefined,
        mapRef: normalizedRef,
        mapPresetId: legacyMapPresetIdOf(normalizedRef),
        aiDifficulty: enc.draft.aiDifficulty,
        units: clonedUnits,
      }),
    );
    setFeedback(null);
    setError(null);
  }

  function resetNewEncounter() {
    setEditingId(null);
    setTitle("");
    setObjective("");
    setPublicDescription("");
    setPrivateNotes("");
    setMapRef(DEFAULT_BLANK_GRID_MAP_REF);
    setAiDifficulty("heroic");
    setUnits([]);
    setSelectedUnitId(null);
    setSavedSnapshotJson(null);
    setFeedback(null);
    setError(null);
  }

  function handleMapRefChange(nextRef: GmMapRef) {
    setMapRef(nextRef);
    setCustomMapLoadError(null);
    if (nextRef.kind === "custom") return;
    try {
      const nextResolved = resolveMapRef(nextRef, { requireTactical: true });
      const nextWalls = new Set(nextResolved.map.walls);
      setUnits((prev) =>
        prev.map((u) => {
          const inRange =
            u.position.x >= 0 &&
            u.position.y >= 0 &&
            u.position.x < nextResolved.map.width &&
            u.position.y < nextResolved.map.height &&
            !nextWalls.has(`${u.position.x},${u.position.y}`);
          if (inRange) return u;
          const clampedX = Math.max(0, Math.min(nextResolved.map.width - 1, u.position.x));
          const clampedY = Math.max(0, Math.min(nextResolved.map.height - 1, u.position.y));
          return { ...u, position: { x: clampedX, y: clampedY } };
        }),
      );
    } catch {
      // Erro será exibido explicitamente no banner de resolução de mapa.
    }
  }

  function nextFreeSpawn() {
    const map = resolvedMap?.map ?? { width: 16, height: 12, walls: [] };
    const defaultSpawns = resolvedMap?.defaultEnemySpawns ?? [];
    const taken = new Set([
      ...map.walls,
      ...units.map((u) => `${u.position.x},${u.position.y}`),
    ]);
    for (const spot of defaultSpawns) {
      if (!taken.has(`${spot.x},${spot.y}`)) return { ...spot };
    }
    for (let x = map.width - 2; x >= 1; x -= 1) {
      for (let y = 1; y < map.height - 1; y += 1) {
        if (!taken.has(`${x},${y}`)) return { x, y };
      }
    }
    return { x: Math.max(0, Math.floor(map.width / 2)), y: Math.max(0, Math.floor(map.height / 2)) };
  }

  function addSrdUnit() {
    const entry = catalog.find((m) => m.id === srdPickId) ?? catalog[0];
    if (!entry) return;
    unitSeqRef.current += 1;
    const id = `u-${unitSeqRef.current}`;
    const pos = nextFreeSpawn();
    const next: GmEncounterUnitSpec = {
      unitId: id,
      label: `${entry.name} ${units.length + 1}`,
      source: { kind: "srd", templateId: entry.id },
      team: "monsters",
      position: pos,
      control: "auto",
    };
    setUnits((prev) => [...prev, next]);
    setSelectedUnitId(id);
  }

  function addCampaignCreature(cr: GmCreatureSpec) {
    unitSeqRef.current += 1;
    const id = `u-${unitSeqRef.current}`;
    const pos = nextFreeSpawn();
    const next: GmEncounterUnitSpec = {
      unitId: id,
      label: cr.name,
      source: { kind: "creature", creatureId: cr.id },
      team: cr.teamDefault,
      position: pos,
      control: cr.kind === "npc-class" ? "manual" : "auto",
    };
    setUnits((prev) => [...prev, next]);
    setSelectedUnitId(id);
  }

  function handleCellClick(x: number, y: number) {
    if (wallSet.has(`${x},${y}`)) return;
    const existing = units.find((u) => u.position.x === x && u.position.y === y);
    if (existing) {
      setSelectedUnitId(existing.unitId);
      return;
    }
    if (!selectedUnitId) return;
    setUnits((prev) =>
      prev.map((u) => (u.unitId === selectedUnitId ? { ...u, position: { x, y } } : u)),
    );
  }

  async function handleSaveDraft(): Promise<string | null> {
    if (!title.trim()) {
      setError("Informe um nome para o encontro antes de salvar.");
      return null;
    }
    setSaving(true);
    setError(null);
    setFeedback(null);
    try {
      const url = editingId
        ? `/api/mesa/${campaignId}/encontros/${editingId}`
        : `/api/mesa/${campaignId}/encontros`;
      const saved = await gmFetch<{ id: string }>(url, {
        method: editingId ? "PATCH" : "POST",
        json: currentDraft,
      });
      setEditingId(saved.id);
      setSavedSnapshotJson(draftJson);
      setFeedback("Rascunho salvo.");
      await onChanged();
      return saved.id;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao salvar rascunho.");
      return null;
    } finally {
      setSaving(false);
    }
  }

  async function handlePublish(targetId?: string) {
    if (!title.trim()) {
      setError("Informe um nome para o encontro antes de publicar.");
      return;
    }
    if (units.length === 0) {
      setError("Adicione ao menos uma unidade antes de publicar.");
      return;
    }
    setSaving(true);
    setError(null);
    setFeedback(null);
    try {
      let id = targetId ?? editingId;
      if (!id) {
        const created = await gmFetch<{ id: string }>(`/api/mesa/${campaignId}/encontros`, {
          method: "POST",
          json: currentDraft,
        });
        id = created.id;
        setEditingId(id);
      }
      // Envia o draft atual do formulário para salvar e publicar atomicamente a última edição!
      const res = await gmFetch<{ revisionNumber: number }>(
        `/api/mesa/${campaignId}/encontros/${id}`,
        {
          method: "POST",
          json: { action: "publish", draft: currentDraft },
        },
      );
      setSavedSnapshotJson(draftJson);
      setFeedback(
        `Revisão v${res.revisionNumber} salva e publicada com a edição atual — pronta para a sessão!`,
      );
      await onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao publicar encontro.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDryRun(targetId?: string) {
    if (units.length === 0) {
      setError("Adicione ao menos uma unidade para ensaiar o encontro.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const id = targetId ?? editingId;
      // Sempre ensaia a edição atual do formulário (cópia descartável em memória, sem usar rascunho velho!).
      const res = id
        ? await gmFetch<{
            simulatedParty: boolean;
            run: GmEncounterRunData;
          }>(`/api/mesa/${campaignId}/encontros/${id}`, {
            method: "POST",
            json: { action: "dry-run", draft: currentDraft },
          })
        : await gmFetch<{
            simulatedParty: boolean;
            run: GmEncounterRunData;
          }>(`/api/mesa/${campaignId}/encontros/dry-run`, {
            method: "POST",
            json: currentDraft,
          });
      setDryRun({
        title: res.run.title,
        simulatedParty: res.simulatedParty,
        combat: res.run.combat,
        scenePreset: res.run.scenePreset,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao gerar ensaio.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      {encounters.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-[#8f7b65]">Encontros salvos:</span>
          {encounters.map((enc) => (
            <button
              key={enc.id}
              type="button"
              onClick={() => loadEncounter(enc)}
              className={`rounded-lg border px-3 py-1.5 text-xs ${
                editingId === enc.id
                  ? "border-[#d4a054] bg-[#2e2012] text-[#f0c36a]"
                  : "border-[#3a2a1c] bg-[#1b130f] text-[#b9a48a]"
              }`}
            >
              {enc.title}
              {enc.latestRevisionNumber > 0 ? ` · v${enc.latestRevisionNumber}` : " · rascunho"}
            </button>
          ))}
          <button
            type="button"
            onClick={resetNewEncounter}
            className="rounded-lg border border-dashed border-[#3a2a1c] px-3 py-1.5 text-xs text-[#d4a054]"
          >
            + Novo
          </button>
        </div>
      )}

      {isDirty && (
        <div className="rounded-xl border border-amber-700/60 bg-amber-950/35 px-4 py-2 text-xs text-amber-200">
          Alterações não salvas no formulário — publicar ou ensaiar usará esta edição atual.
        </div>
      )}

      {mapResolution.error && (
        <div className="rounded-xl border border-red-700/60 bg-red-950/40 px-4 py-2.5 text-xs text-red-200">
          {mapResolution.error}
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-red-700/60 bg-red-950/40 px-4 py-2.5 text-xs text-red-200">
          {error}
        </div>
      )}
      {feedback && (
        <div className="rounded-xl border border-emerald-700/60 bg-emerald-950/40 px-4 py-2.5 text-xs text-emerald-200">
          {feedback}
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-[1.15fr_1fr]">
        {/* Coluna esquerda: Metadados, Mapa e Grid Interativo */}
        <div className="space-y-4 rounded-2xl border border-[#3a2a1c] bg-[#221812] p-5">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-xs text-[#b9a48a]">
              Nome do encontro *
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ex.: Emboscada na Ponte Quebrada"
                className="rounded-lg border border-[#3a2a1c] bg-[#16100c] px-3 py-2 text-sm text-[#f3e6d0]"
              />
            </label>
            <MapRefPicker
              value={mapRef}
              onChange={handleMapRefChange}
              customMaps={customMaps}
              allowTheater={false}
              label="Mapa do encontro (quadro vazio, mapa da campanha ou modelo opcional)"
            />
          </div>
          {resolvedMap && (
            <p className="text-xs text-[#8f7b65]">{resolvedMap.description}</p>
          )}

          {/* Grid tático 2D interativo */}
          {resolvedMap ? (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#b9a48a]">
                <span>
                  Clique em uma unidade e depois em um quadrado livre para posicionar (
                  {resolvedMap.map.width}×{resolvedMap.map.height})
                </span>
                <span className="text-[#8f7b65]">
                  Azul: spawn heróis · Vermelho: inimigos · Roxo: oculto · Amarelo: terreno elevado
                </span>
              </div>
              <div
                className="grid gap-0.5 overflow-x-auto rounded-xl border border-[#3a2a1c] bg-[#120d0a] p-2"
                style={{
                  gridTemplateColumns: `repeat(${resolvedMap.map.width}, minmax(22px, 1fr))`,
                }}
              >
                {Array.from({ length: resolvedMap.map.height }, (_, y) =>
                  Array.from({ length: resolvedMap.map.width }, (_, x) => {
                    const key = `${x},${y}`;
                    const isWall = wallSet.has(key);
                    const elev = elevationAt(resolvedMap.map, { x, y });
                    const unit = units.find((u) => u.position.x === x && u.position.y === y);
                    const isPartySpawn = resolvedMap.defaultPartySpawns.some(
                      (p) => p.x === x && p.y === y,
                    );
                    const isSelected = unit && unit.unitId === selectedUnitId;
                    return (
                      <button
                        key={key}
                        type="button"
                        disabled={isWall}
                        onClick={() => handleCellClick(x, y)}
                        title={`(${x},${y})${elev > 0 ? ` · ${elev} pés` : ""}${unit ? ` · ${unit.label}` : ""}`}
                        className={`relative flex h-6 items-center justify-center rounded text-[10px] font-bold transition ${
                          isWall
                            ? "cursor-not-allowed bg-[#3a2a1c]/80 text-[#6e5642]"
                            : unit
                              ? unit.hidden
                                ? "bg-purple-800/80 text-purple-100"
                                : unit.team === "party"
                                  ? "bg-emerald-700 text-white"
                                  : "bg-[#c45c26] text-white"
                              : elev > 0
                                ? "bg-amber-900/45 text-amber-200 hover:bg-amber-800/60"
                                : isPartySpawn
                                  ? "bg-sky-950/60 text-sky-300 hover:bg-sky-900/60"
                                  : "bg-[#1e1510] text-[#6d5948] hover:bg-[#2c2017]"
                        } ${isSelected ? "ring-2 ring-[#f0c36a]" : ""}`}
                      >
                        {isWall
                          ? "■"
                          : unit
                            ? unit.label.slice(0, 2).toUpperCase()
                            : elev > 0
                              ? `${elev}'`
                              : isPartySpawn
                                ? "H"
                                : ""}
                      </button>
                    );
                  }),
                )}
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-red-800/60 bg-red-950/20 p-6 text-center text-xs text-red-200">
              Mapa indisponível para edição. Escolha um quadro vazio ou outro mapa válido acima.
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-xs text-[#b9a48a]">
              Descrição pública da cena
              <textarea
                rows={2}
                value={publicDescription}
                onChange={(e) => setPublicDescription(e.target.value)}
                className="rounded-lg border border-[#3a2a1c] bg-[#16100c] px-3 py-2 text-xs text-[#f3e6d0]"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs text-[#b9a48a]">
              Notas privadas do mestre (ocultas)
              <textarea
                rows={2}
                value={privateNotes}
                onChange={(e) => setPrivateNotes(e.target.value)}
                className="rounded-lg border border-[#3a2a1c] bg-[#16100c] px-3 py-2 text-xs text-[#f3e6d0]"
              />
            </label>
          </div>
        </div>

        {/* Coluna direita: Dificuldade NE, Unidades e Ações */}
        <div className="space-y-4">
          {/* Painel Advisory de Dificuldade (NE/ND) */}
          <div className={`rounded-2xl border p-4 ${RATING_STYLE[assessment.rating]}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-[11px] uppercase tracking-wider opacity-80">
                  Estimativa Advisory · SRD 3.5
                </p>
                <p className="text-base font-semibold">{assessment.ratingLabel}</p>
              </div>
              <div className="text-right text-xs">
                <p>
                  NE visível: <strong>{assessment.visibleEl ?? "Incompleto"}</strong>
                  {assessment.hiddenEnemyCount > 0 && (
                    <> · Total: <strong>{assessment.totalEl ?? "?"}</strong></>
                  )}
                </p>
                <p className="opacity-80">
                  Grupo: {assessment.partyCount || "0 (base 1)"} herói(s) · Nv méd{" "}
                  {assessment.averagePartyLevel}
                </p>
              </div>
            </div>
            {assessment.warnings.length > 0 && (
              <ul className="mt-2.5 space-y-1 border-t border-current/20 pt-2 text-xs">
                {assessment.warnings.map((w, idx) => (
                  <li key={`${w.code}-${idx}`}>• {w.message}</li>
                ))}
              </ul>
            )}
          </div>

          {/* Adicionar inimigos / vilões */}
          <div className="space-y-3 rounded-2xl border border-[#3a2a1c] bg-[#221812] p-4">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-[#d4a054]">
              Adicionar unidades ao encontro
            </h4>
            {creatures.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {creatures.map((cr) => (
                  <button
                    key={cr.id}
                    type="button"
                    onClick={() => addCampaignCreature(cr)}
                    className="rounded-lg border border-[#d4a054]/50 bg-[#2a1d14] px-2.5 py-1 text-xs text-[#f0c36a] hover:bg-[#38271b]"
                  >
                    + {cr.name}
                  </button>
                ))}
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              <input
                value={srdSearch}
                onChange={(e) => setSrdSearch(e.target.value)}
                placeholder="Filtrar SRD..."
                className="w-32 rounded-lg border border-[#3a2a1c] bg-[#16100c] px-2.5 py-1.5 text-xs text-[#f3e6d0]"
              />
              <select
                value={srdPickId}
                onChange={(e) => setSrdPickId(e.target.value)}
                className="min-w-0 flex-1 rounded-lg border border-[#3a2a1c] bg-[#16100c] px-2 py-1.5 text-xs text-[#f3e6d0]"
              >
                {filteredSrd.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} (ND {m.cr} · {m.supportStatus})
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={addSrdUnit}
                className="rounded-lg bg-[#3a2a1c] px-3 py-1.5 text-xs font-medium text-[#f3e6d0] hover:bg-[#4c3725]"
              >
                + SRD
              </button>
            </div>

            {/* Lista de unidades colocadas */}
            <div className="max-h-60 space-y-2 overflow-y-auto pr-1">
              {units.length === 0 && (
                <p className="rounded-xl border border-dashed border-[#3a2a1c] bg-[#16100c] p-3 text-xs text-[#8f7b65]">
                  Nenhuma unidade adicionada ainda. Escolha uma criatura da campanha ou do bestiário SRD acima.
                </p>
              )}
              {units.map((u) => (
                <div
                  key={u.unitId}
                  onClick={() => setSelectedUnitId(u.unitId)}
                  className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border p-2.5 text-xs ${
                    selectedUnitId === u.unitId
                      ? "border-[#f0c36a] bg-[#2c1f16]"
                      : "border-[#3a2a1c] bg-[#17110d]"
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <input
                      value={u.label}
                      onChange={(e) =>
                        setUnits((prev) =>
                          prev.map((item) =>
                            item.unitId === u.unitId ? { ...item, label: e.target.value } : item,
                          ),
                        )
                      }
                      className="w-full bg-transparent font-medium text-[#f3e6d0] focus:outline-none"
                    />
                    <p className="text-[10px] text-[#8f7b65]">
                      ({u.position.x}, {u.position.y}) ·{" "}
                      {u.source.kind === "srd" ? `SRD: ${u.source.templateId}` : "Criatura da campanha"}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setUnits((prev) =>
                          prev.map((item) =>
                            item.unitId === u.unitId
                              ? { ...item, control: item.control === "manual" ? "auto" : "manual" }
                              : item,
                          ),
                        );
                      }}
                      className={`rounded px-2 py-0.5 text-[10px] font-medium ${
                        u.control === "manual"
                          ? "bg-[#c45c26] text-white"
                          : "bg-sky-900/60 text-sky-200"
                      }`}
                    >
                      {u.control === "manual" ? "Manual (GM)" : "IA Auto"}
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setUnits((prev) =>
                          prev.map((item) =>
                            item.unitId === u.unitId ? { ...item, hidden: !item.hidden } : item,
                          ),
                        );
                      }}
                      className={`rounded px-2 py-0.5 text-[10px] ${
                        u.hidden
                          ? "bg-purple-900/70 text-purple-200"
                          : "bg-[#2a1f18] text-[#b9a48a]"
                      }`}
                    >
                      {u.hidden ? "Reforço Oculto" : "Visível"}
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setUnits((prev) => prev.filter((item) => item.unitId !== u.unitId));
                      }}
                      className="rounded px-1.5 py-0.5 text-[10px] text-red-300 hover:bg-red-950/60"
                    >
                      ✕
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {draftValidationErrors.length > 0 && (
              <div className="rounded-lg border border-amber-700/60 bg-amber-950/35 px-3 py-2 text-[11px] text-amber-200">
                {draftValidationErrors[0]}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 border-t border-[#3a2a1c] pt-3">
              <button
                type="button"
                disabled={saving || !resolvedMap || draftValidationErrors.length > 0}
                onClick={() => void handleSaveDraft()}
                className="rounded-lg border border-[#d4a054]/60 px-3.5 py-2 text-xs font-medium text-[#f0c36a] disabled:opacity-50"
              >
                Salvar rascunho
              </button>
              <button
                type="button"
                disabled={saving || !resolvedMap || units.length === 0 || draftValidationErrors.length > 0}
                onClick={() => void handlePublish()}
                className="rounded-lg bg-[#c45c26] px-4 py-2 text-xs font-semibold text-white hover:bg-[#d9692f] disabled:opacity-50"
              >
                Publicar revisão
              </button>
              <button
                type="button"
                disabled={saving || !resolvedMap || units.length === 0 || draftValidationErrors.length > 0}
                onClick={() => void handleDryRun()}
                className="rounded-lg border border-emerald-700/60 bg-emerald-950/40 px-3.5 py-2 text-xs font-medium text-emerald-200 hover:bg-emerald-900/50 disabled:opacity-50"
              >
                Ensaiar encontro (Dry-run)
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Modal interativo de Dry-run (ensaio em memória sem alterar campanha) */}
      {dryRun && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 sm:p-6">
          <div className="flex h-[88vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-[#d4a054]/60 bg-[#1a120e]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#3a2a1c] bg-[#221812] px-4 py-3">
              <div>
                <h3 className="text-sm font-semibold text-[#f0c36a]">
                  Ensaio (Dry-run) · {dryRun.title}
                </h3>
                <p className="text-[11px] text-[#b9a48a]">
                  Simulação descartável (não altera PV nem salva progresso).{" "}
                  {dryRun.simulatedParty
                    ? "Usando grupo sintético Nv 3 pois ainda não há jogadores na campanha."
                    : "Usando cópia do grupo atual da campanha."}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setDryRun((cur) => {
                      if (!cur) return cur;
                      const actor = currentActor(cur.combat);
                      return {
                        ...cur,
                        combat: stepAiAction(cur.combat, actor.id, { singleAction: true }),
                      };
                    })
                  }
                  className="rounded-lg bg-[#3a2a1c] px-3 py-1.5 text-xs text-[#f3e6d0]"
                >
                  Simular 1 ação (IA)
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setDryRun((cur) => {
                      if (!cur) return cur;
                      const actor = currentActor(cur.combat);
                      return {
                        ...cur,
                        combat: playAiUnitTurn(cur.combat, actor.id),
                      };
                    })
                  }
                  className="rounded-lg bg-[#c45c26] px-3 py-1.5 text-xs font-medium text-white"
                >
                  Simular turno atual (IA)
                </button>
                <button
                  type="button"
                  onClick={() => setDryRun(null)}
                  className="rounded-lg border border-[#3a2a1c] px-3 py-1.5 text-xs text-[#b9a48a]"
                >
                  Fechar ensaio
                </button>
              </div>
            </div>
            <div className="grid min-h-0 flex-1 lg:grid-cols-[1fr_290px]">
              <div className="relative min-h-[300px]">
                <ArenaBoard3D
                  combat={dryRun.combat}
                  scenePreset={dryRun.scenePreset}
                  showEnemyHpNumbers={true}
                  currentId={currentActor(dryRun.combat).id}
                  highlights={[]}
                  canDragCurrent={false}
                  fx={[]}
                  onSquare={() => {}}
                  onToken={() => {}}
                  onDrop={() => false}
                />
              </div>
              <div className="flex flex-col gap-2 overflow-y-auto border-l border-[#3a2a1c] bg-[#16100c] p-3 text-xs">
                <p className="font-semibold text-[#f0c36a]">
                  Rodada {dryRun.combat.round} · Vez de {currentActor(dryRun.combat).name}
                </p>
                <div className="space-y-1">
                  {dryRun.combat.combatants.map((c) => (
                    <div
                      key={c.id}
                      className="flex items-center justify-between rounded bg-[#221812] px-2 py-1"
                    >
                      <span className={c.team === "party" ? "text-sky-200" : "text-orange-200"}>
                        {c.name}
                      </span>
                      <span className="text-[#b9a48a]">
                        {c.hp}/{c.maxHp} PV
                      </span>
                    </div>
                  ))}
                </div>
                <div className="mt-2 space-y-1 border-t border-[#3a2a1c] pt-2 text-[11px] text-[#b9a48a]">
                  {dryRun.combat.log.slice(-12).map((ev, i) => (
                    <p key={i}>• {ev.message}</p>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
