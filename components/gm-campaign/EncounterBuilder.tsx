"use client";

import { useMemo, useRef, useState } from "react";
import { ArenaBoard3D } from "@/components/ArenaBoard3D";
import { playAiUnitTurn, stepAiAction } from "@/lib/ai/tactics";
import { listMonsterCatalog } from "@/lib/game/gm-campaign/creatures";
import { evaluateEncounterDifficulty } from "@/lib/game/gm-campaign/difficulty";
import { GM_MAP_PRESETS, getGmMapPreset } from "@/lib/game/gm-campaign/presets";
import type {
  GmCreatureSpec,
  GmDifficultyAssessment,
  GmEncounterDraft,
  GmEncounterRunData,
  GmEncounterUnitSpec,
} from "@/lib/game/gm-campaign/types";
import { currentActor } from "@/lib/rules/combat/engine";
import { elevationAt } from "@/lib/rules/terrain";
import type { AiDifficulty, CharacterBuild, CombatState } from "@/lib/rules/types";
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
  onChanged,
}: EncounterBuilderProps) {
  const catalog = useMemo(() => listMonsterCatalog(), []);
  const creaturesMap = useMemo(
    () => Object.fromEntries(creatures.map((c) => [c.id, c])),
    [creatures],
  );

  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState("Emboscada no Patamar");
  const [objective, setObjective] = useState("Derrotar ou repelir a patrulha");
  const [publicDescription, setPublicDescription] = useState("");
  const [privateNotes, setPrivateNotes] = useState("");
  const [mapPresetId, setMapPresetId] = useState("vertical-arena");
  const [aiDifficulty, setAiDifficulty] = useState<AiDifficulty>("heroic");
  const [units, setUnits] = useState<GmEncounterUnitSpec[]>([
    {
      unitId: "u-1",
      label: "Hobgoblin Vigia 1",
      source: { kind: "srd", templateId: "hobgoblin-1st-level-warrior" },
      team: "monsters",
      position: { x: 9, y: 2 },
      control: "auto",
    },
    {
      unitId: "u-2",
      label: "Lobo de Caça",
      source: { kind: "srd", templateId: "wolf" },
      team: "monsters",
      position: { x: 8, y: 6 },
      control: "auto",
    },
  ]);
  const unitSeqRef = useRef(10);
  const [selectedUnitId, setSelectedUnitId] = useState<string | null>("u-1");
  const [srdSearch, setSrdSearch] = useState("");
  const [srdPickId, setSrdPickId] = useState("wolf");
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Dry-run modal state (completamente em memória, sem gravar na campanha!)
  const [dryRun, setDryRun] = useState<{
    title: string;
    simulatedParty: boolean;
    combat: CombatState;
    scenePreset?: GmEncounterRunData["scenePreset"];
  } | null>(null);

  const preset = useMemo(() => getGmMapPreset(mapPresetId), [mapPresetId]);
  const wallSet = useMemo(() => new Set(preset.map.walls), [preset.map.walls]);

  const currentDraft: GmEncounterDraft = useMemo(
    () => ({
      schemaVersion: 1,
      title,
      objective,
      publicDescription,
      privateNotes: privateNotes || undefined,
      mapPresetId,
      aiDifficulty,
      units,
    }),
    [title, objective, publicDescription, privateNotes, mapPresetId, aiDifficulty, units],
  );

  const assessment = useMemo(
    () => evaluateEncounterDifficulty(currentDraft, partyBuilds, creaturesMap, preset.map),
    [currentDraft, partyBuilds, creaturesMap, preset.map],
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
    setEditingId(enc.id);
    setTitle(enc.draft.title);
    setObjective(enc.draft.objective);
    setPublicDescription(enc.draft.publicDescription);
    setPrivateNotes(enc.draft.privateNotes ?? "");
    setMapPresetId(enc.draft.mapPresetId);
    setAiDifficulty(enc.draft.aiDifficulty);
    setUnits(structuredClone(enc.draft.units));
    setSelectedUnitId(enc.draft.units[0]?.unitId ?? null);
    setFeedback(null);
    setError(null);
  }

  function nextFreeSpawn() {
    const taken = new Set([
      ...preset.map.walls,
      ...units.map((u) => `${u.position.x},${u.position.y}`),
    ]);
    for (const spot of preset.defaultEnemySpawns) {
      if (!taken.has(`${spot.x},${spot.y}`)) return { ...spot };
    }
    for (let x = preset.map.width - 2; x >= 1; x -= 1) {
      for (let y = 1; y < preset.map.height - 1; y += 1) {
        if (!taken.has(`${x},${y}`)) return { x, y };
      }
    }
    return { x: 8, y: 5 };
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
    const id = targetId ?? editingId ?? (await handleSaveDraft());
    if (!id) return;
    setSaving(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await gmFetch<{ revisionNumber: number }>(
        `/api/mesa/${campaignId}/encontros/${id}`,
        {
          method: "POST",
          json: { action: "publish" },
        },
      );
      setFeedback(`Revisão v${res.revisionNumber} publicada e pronta para iniciar em sessão!`);
      await onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao publicar encontro.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDryRun(targetId?: string) {
    const id = targetId ?? editingId ?? (await handleSaveDraft());
    if (!id) return;
    setSaving(true);
    setError(null);
    try {
      const res = await gmFetch<{
        simulatedParty: boolean;
        run: GmEncounterRunData;
      }>(`/api/mesa/${campaignId}/encontros/${id}`, {
        method: "POST",
        json: { action: "dry-run" },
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
            onClick={() => {
              setEditingId(null);
              setTitle("Novo Encontro");
              setFeedback(null);
            }}
            className="rounded-lg border border-dashed border-[#3a2a1c] px-3 py-1.5 text-xs text-[#d4a054]"
          >
            + Novo
          </button>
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
                className="rounded-lg border border-[#3a2a1c] bg-[#16100c] px-3 py-2 text-sm text-[#f3e6d0]"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs text-[#b9a48a]">
              Mapa Preset (inclui verticalidade e 3D)
              <select
                value={mapPresetId}
                onChange={(e) => setMapPresetId(e.target.value)}
                className="rounded-lg border border-[#3a2a1c] bg-[#16100c] px-3 py-2 text-sm text-[#f3e6d0]"
              >
                {GM_MAP_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.hasVerticality ? "⛰ " : ""}
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <p className="text-xs text-[#8f7b65]">{preset.description}</p>

          {/* Grid tático 2D interativo */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#b9a48a]">
              <span>
                Clique em uma unidade e depois em um quadrado livre para posicionar ({preset.map.width}×{preset.map.height})
              </span>
              <span className="text-[#8f7b65]">
                Azul: spawn heróis · Vermelho: inimigos · Roxo: oculto · Amarelo: terreno elevado
              </span>
            </div>
            <div
              className="grid gap-0.5 overflow-x-auto rounded-xl border border-[#3a2a1c] bg-[#120d0a] p-2"
              style={{
                gridTemplateColumns: `repeat(${preset.map.width}, minmax(22px, 1fr))`,
              }}
            >
              {Array.from({ length: preset.map.height }, (_, y) =>
                Array.from({ length: preset.map.width }, (_, x) => {
                  const key = `${x},${y}`;
                  const isWall = wallSet.has(key);
                  const elev = elevationAt(preset.map, { x, y });
                  const unit = units.find((u) => u.position.x === x && u.position.y === y);
                  const isPartySpawn = preset.defaultPartySpawns.some(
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

            <div className="flex flex-wrap items-center gap-2 border-t border-[#3a2a1c] pt-3">
              <button
                type="button"
                disabled={saving || units.length === 0}
                onClick={() => void handleSaveDraft()}
                className="rounded-lg border border-[#d4a054]/60 px-3.5 py-2 text-xs font-medium text-[#f0c36a] disabled:opacity-50"
              >
                Salvar rascunho
              </button>
              <button
                type="button"
                disabled={saving || units.length === 0}
                onClick={() => void handlePublish()}
                className="rounded-lg bg-[#c45c26] px-4 py-2 text-xs font-semibold text-white hover:bg-[#d9692f] disabled:opacity-50"
              >
                Publicar revisão
              </button>
              <button
                type="button"
                disabled={saving || units.length === 0}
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
