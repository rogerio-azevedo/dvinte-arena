"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  GmContentVisibility,
  GmLocation,
  GmLocationKind,
  GmNpc,
  GmNpcAttitude,
  GmNpcStatus,
} from "@/lib/game/gm-campaign/organizer";
import type { GmCreatureSpec } from "@/lib/game/gm-campaign/types";
import { gmFetch } from "./client-api";

interface NpcLocationPanelProps {
  campaignId: string;
  isGm: boolean;
  creatures: GmCreatureSpec[];
  initialNpcId?: string;
  onOpenCreature?: (creatureId: string) => void;
  onOverviewChanged: () => Promise<void>;
}

const LOCATION_KIND_LABELS: Record<GmLocationKind, string> = {
  region: "Região",
  settlement: "Cidade / Vilarejo",
  dungeon: "Masmorra / Ruína",
  landmark: "Marco / Ponto",
  "faction-hq": "Sede de Facção",
  other: "Outro",
};

const ATTITUDE_LABELS: Record<GmNpcAttitude, string> = {
  ally: "Aliado",
  friendly: "Amigável",
  neutral: "Neutro",
  suspicious: "Desconfiado",
  hostile: "Hostil",
  unknown: "Desconhecida",
};

const NPC_STATUS_LABELS: Record<GmNpcStatus, string> = {
  alive: "Vivo",
  missing: "Desaparecido",
  dead: "Morto",
  unknown: "Desconhecido",
};

export function NpcLocationPanel({
  campaignId,
  isGm,
  creatures,
  initialNpcId,
  onOpenCreature,
  onOverviewChanged,
}: NpcLocationPanelProps) {
  const initialNpcOpenedRef = useRef(false);
  const [subView, setSubView] = useState<"npcs" | "locations">("npcs");
  const [npcs, setNpcs] = useState<GmNpc[]>([]);
  const [locations, setLocations] = useState<GmLocation[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [includeArchived, setIncludeArchived] = useState(false);

  // Form NPC
  const [showNpcForm, setShowNpcForm] = useState(false);
  const [editingNpc, setEditingNpc] = useState<GmNpc | null>(null);
  const [npcName, setNpcName] = useState("");
  const [npcRole, setNpcRole] = useState("");
  const [npcFaction, setNpcFaction] = useState("");
  const [npcLocationId, setNpcLocationId] = useState("");
  const [npcCreatureId, setNpcCreatureId] = useState("");
  const [npcAttitude, setNpcAttitude] = useState<GmNpcAttitude>("neutral");
  const [npcStatus, setNpcStatus] = useState<GmNpcStatus>("alive");
  const [npcVisibility, setNpcVisibility] = useState<GmContentVisibility>("public");
  const [npcPublicDesc, setNpcPublicDesc] = useState("");
  const [npcSecrets, setNpcSecrets] = useState("");
  const [npcGoals, setNpcGoals] = useState("");
  const [npcInventory, setNpcInventory] = useState("");

  // Form Local
  const [showLocForm, setShowLocForm] = useState(false);
  const [editingLoc, setEditingLoc] = useState<GmLocation | null>(null);
  const [locName, setLocName] = useState("");
  const [locKind, setLocKind] = useState<GmLocationKind>("settlement");
  const [locParentId, setLocParentId] = useState("");
  const [locVisibility, setLocVisibility] = useState<GmContentVisibility>("public");
  const [locPublicDesc, setLocPublicDesc] = useState("");
  const [locPrivateNotes, setLocPrivateNotes] = useState("");

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const qs = includeArchived ? "?includeArchived=true" : "";
      const [npcList, locList] = await Promise.all([
        gmFetch<GmNpc[]>(`/api/mesa/${campaignId}/npcs${qs}`),
        gmFetch<GmLocation[]>(`/api/mesa/${campaignId}/locations${qs}`),
      ]);
      setNpcs(npcList);
      setLocations(locList);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao carregar NPCs e locais.");
    } finally {
      setLoading(false);
    }
  }, [campaignId, includeArchived]);

  useEffect(() => {
    let active = true;
    const qs = includeArchived ? "?includeArchived=true" : "";
    Promise.all([
      gmFetch<GmNpc[]>(`/api/mesa/${campaignId}/npcs${qs}`),
      gmFetch<GmLocation[]>(`/api/mesa/${campaignId}/locations${qs}`),
    ])
      .then(([npcList, locList]) => {
        if (!active) return;
        setNpcs(npcList);
        setLocations(locList);
        setError(null);
        if (isGm && initialNpcId && !initialNpcOpenedRef.current) {
          const hit = npcList.find((n) => n.id === initialNpcId);
          if (hit) {
            initialNpcOpenedRef.current = true;
            setSubView("npcs");
            setEditingNpc(hit);
            setNpcName(hit.name);
            setNpcRole(hit.titleRole);
            setNpcFaction(hit.faction);
            setNpcLocationId(hit.locationId ?? "");
            setNpcCreatureId(hit.creatureId ?? "");
            setNpcAttitude(hit.attitude);
            setNpcStatus(hit.status);
            setNpcVisibility(hit.visibility);
            setNpcPublicDesc(hit.publicDescription);
            setNpcSecrets(hit.secrets ?? "");
            setNpcGoals(hit.goals ?? "");
            setNpcInventory(hit.inventoryNotes ?? "");
            setShowNpcForm(true);
          }
        }
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Falha ao carregar NPCs e locais.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [campaignId, includeArchived, initialNpcId, isGm]);

  const locationById = useMemo(
    () => new Map(locations.map((l) => [l.id, l])),
    [locations],
  );
  const creatureById = useMemo(
    () => new Map(creatures.map((c) => [c.id, c])),
    [creatures],
  );

  function openNewNpc() {
    setEditingNpc(null);
    setNpcName("");
    setNpcRole("");
    setNpcFaction("");
    setNpcLocationId("");
    setNpcCreatureId("");
    setNpcAttitude("neutral");
    setNpcStatus("alive");
    setNpcVisibility("public");
    setNpcPublicDesc("");
    setNpcSecrets("");
    setNpcGoals("");
    setNpcInventory("");
    setShowNpcForm(true);
    setError(null);
    setFeedback(null);
  }

  function openEditNpc(npc: GmNpc) {
    setEditingNpc(npc);
    setNpcName(npc.name);
    setNpcRole(npc.titleRole);
    setNpcFaction(npc.faction);
    setNpcLocationId(npc.locationId ?? "");
    setNpcCreatureId(npc.creatureId ?? "");
    setNpcAttitude(npc.attitude);
    setNpcStatus(npc.status);
    setNpcVisibility(npc.visibility);
    setNpcPublicDesc(npc.publicDescription);
    setNpcSecrets(npc.secrets ?? "");
    setNpcGoals(npc.goals ?? "");
    setNpcInventory(npc.inventoryNotes ?? "");
    setShowNpcForm(true);
    setError(null);
    setFeedback(null);
  }

  async function handleSaveNpc(e: React.FormEvent) {
    e.preventDefault();
    if (!npcName.trim()) return;
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      const payload = {
        name: npcName.trim(),
        titleRole: npcRole.trim(),
        faction: npcFaction.trim(),
        locationId: npcLocationId || null,
        creatureId: npcCreatureId || null,
        attitude: npcAttitude,
        status: npcStatus,
        visibility: npcVisibility,
        publicDescription: npcPublicDesc,
        secrets: npcSecrets.trim() || undefined,
        goals: npcGoals.trim() || undefined,
        inventoryNotes: npcInventory.trim() || undefined,
        ...(editingNpc ? { expectedRevision: editingNpc.revision } : {}),
      };
      if (editingNpc) {
        await gmFetch(`/api/mesa/${campaignId}/npcs/${editingNpc.id}`, {
          method: "PATCH",
          json: payload,
        });
        setFeedback("NPC atualizado.");
      } else {
        await gmFetch(`/api/mesa/${campaignId}/npcs`, {
          method: "POST",
          json: payload,
        });
        setFeedback("NPC criado.");
      }
      setShowNpcForm(false);
      await Promise.all([load(), onOverviewChanged()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao salvar NPC.");
    } finally {
      setBusy(false);
    }
  }

  function openNewLoc() {
    setEditingLoc(null);
    setLocName("");
    setLocKind("settlement");
    setLocParentId("");
    setLocVisibility("public");
    setLocPublicDesc("");
    setLocPrivateNotes("");
    setShowLocForm(true);
    setError(null);
    setFeedback(null);
  }

  function openEditLoc(loc: GmLocation) {
    setEditingLoc(loc);
    setLocName(loc.name);
    setLocKind(loc.kind);
    setLocParentId(loc.parentLocationId ?? "");
    setLocVisibility(loc.visibility);
    setLocPublicDesc(loc.publicDescription);
    setLocPrivateNotes(loc.privateNotes ?? "");
    setShowLocForm(true);
    setError(null);
    setFeedback(null);
  }

  async function handleSaveLoc(e: React.FormEvent) {
    e.preventDefault();
    if (!locName.trim()) return;
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      const payload = {
        name: locName.trim(),
        kind: locKind,
        parentLocationId: locParentId || null,
        visibility: locVisibility,
        publicDescription: locPublicDesc,
        privateNotes: locPrivateNotes.trim() || undefined,
        ...(editingLoc ? { expectedRevision: editingLoc.revision } : {}),
      };
      if (editingLoc) {
        await gmFetch(`/api/mesa/${campaignId}/locations/${editingLoc.id}`, {
          method: "PATCH",
          json: payload,
        });
        setFeedback("Local atualizado.");
      } else {
        await gmFetch(`/api/mesa/${campaignId}/locations`, {
          method: "POST",
          json: payload,
        });
        setFeedback("Local criado.");
      }
      setShowLocForm(false);
      await Promise.all([load(), onOverviewChanged()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao salvar local.");
    } finally {
      setBusy(false);
    }
  }

  async function toggleArchive(kind: "npcs" | "locations", id: string, archived: boolean) {
    setBusy(true);
    setError(null);
    try {
      if (archived) {
        await gmFetch(`/api/mesa/${campaignId}/${kind}/${id}`, {
          method: "POST",
          json: { action: "restore" },
        });
      } else {
        await gmFetch(`/api/mesa/${campaignId}/${kind}/${id}`, { method: "DELETE" });
      }
      await Promise.all([load(), onOverviewChanged()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha na operação.");
    } finally {
      setBusy(false);
    }
  }

  const q = search.trim().toLowerCase();
  const filteredNpcs = npcs.filter(
    (n) =>
      !q ||
      n.name.toLowerCase().includes(q) ||
      n.faction.toLowerCase().includes(q) ||
      n.titleRole.toLowerCase().includes(q),
  );
  const filteredLocations = locations.filter(
    (l) => !q || l.name.toLowerCase().includes(q) || l.publicDescription.toLowerCase().includes(q),
  );

  if (loading) {
    return <p className="text-xs text-[#b9a48a]">Carregando NPCs e locais...</p>;
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl border border-[#3a2a1c] bg-[#16100c] p-1 text-xs">
          <button
            type="button"
            onClick={() => setSubView("npcs")}
            className={`rounded-lg px-3.5 py-1.5 font-medium ${
              subView === "npcs" ? "bg-[#c45c26] text-white" : "text-[#b9a48a]"
            }`}
          >
            NPCs ({npcs.filter((n) => !n.archivedAt).length})
          </button>
          <button
            type="button"
            onClick={() => setSubView("locations")}
            className={`rounded-lg px-3.5 py-1.5 font-medium ${
              subView === "locations" ? "bg-[#c45c26] text-white" : "text-[#b9a48a]"
            }`}
          >
            Locais ({locations.filter((l) => !l.archivedAt).length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar..."
            className="w-40 rounded-lg border border-[#3a2a1c] bg-[#16100c] px-2.5 py-1.5 text-xs text-[#f3e6d0]"
          />
          {isGm && (
            <>
              <label className="flex items-center gap-1.5 text-xs text-[#b9a48a]">
                <input
                  type="checkbox"
                  checked={includeArchived}
                  onChange={(e) => setIncludeArchived(e.target.checked)}
                  className="accent-[#c45c26]"
                />
                Arquivados
              </label>
              <button
                type="button"
                onClick={subView === "npcs" ? openNewNpc : openNewLoc}
                className="rounded-lg bg-[#c45c26] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#d9692f]"
              >
                {subView === "npcs" ? "+ Novo NPC" : "+ Novo Local"}
              </button>
            </>
          )}
        </div>
      </div>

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

      {/* Formulário NPC */}
      {subView === "npcs" && isGm && showNpcForm && (
        <form
          onSubmit={handleSaveNpc}
          className="space-y-3 rounded-2xl border border-[#d4a054]/50 bg-[#221812] p-5 text-xs"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[#f0c36a]">
              {editingNpc ? `Editar NPC · ${editingNpc.name}` : "Novo NPC"}
            </h3>
            <button
              type="button"
              onClick={() => setShowNpcForm(false)}
              className="text-[#8f7b65] hover:text-white"
            >
              ✕
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <label className="flex flex-col gap-1 text-[#b9a48a]">
              Nome *
              <input
                required
                minLength={2}
                value={npcName}
                onChange={(e) => setNpcName(e.target.value)}
                placeholder="Ex.: Irmã Calista"
                className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1.5 text-[#f3e6d0]"
              />
            </label>
            <label className="flex flex-col gap-1 text-[#b9a48a]">
              Papel / Título
              <input
                value={npcRole}
                onChange={(e) => setNpcRole(e.target.value)}
                placeholder="Ex.: Guardiã da Relíquia"
                className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1.5 text-[#f3e6d0]"
              />
            </label>
            <label className="flex flex-col gap-1 text-[#b9a48a]">
              Facção
              <input
                value={npcFaction}
                onChange={(e) => setNpcFaction(e.target.value)}
                placeholder="Ex.: Ordem da Cinza"
                className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1.5 text-[#f3e6d0]"
              />
            </label>
          </div>

          <div className="grid gap-3 sm:grid-cols-4">
            <label className="flex flex-col gap-1 text-[#b9a48a]">
              Localização
              <select
                value={npcLocationId}
                onChange={(e) => setNpcLocationId(e.target.value)}
                className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2 py-1.5 text-[#f3e6d0]"
              >
                <option value="">Sem local fixo</option>
                {locations
                  .filter((l) => !l.archivedAt)
                  .map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-[#b9a48a]">
              Atitude
              <select
                value={npcAttitude}
                onChange={(e) => setNpcAttitude(e.target.value as GmNpcAttitude)}
                className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2 py-1.5 text-[#f3e6d0]"
              >
                {Object.entries(ATTITUDE_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>
                    {lbl}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-[#b9a48a]">
              Estado
              <select
                value={npcStatus}
                onChange={(e) => setNpcStatus(e.target.value as GmNpcStatus)}
                className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2 py-1.5 text-[#f3e6d0]"
              >
                {Object.entries(NPC_STATUS_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>
                    {lbl}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-[#b9a48a]">
              Visibilidade
              <select
                value={npcVisibility}
                onChange={(e) => setNpcVisibility(e.target.value as GmContentVisibility)}
                className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2 py-1.5 text-[#f3e6d0]"
              >
                <option value="public">Visível para jogadores</option>
                <option value="gm-secret">Oculto (Só Mestre)</option>
              </select>
            </label>
          </div>

          <label className="flex flex-col gap-1 text-[#b9a48a]">
            Ficha tática associada (opcional — reutiliza Vilões & Monstros sem duplicar)
            <select
              value={npcCreatureId}
              onChange={(e) => setNpcCreatureId(e.target.value)}
              className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1.5 text-[#f3e6d0]"
            >
              <option value="">Apenas NPC narrativo (sem ficha de combate)</option>
              {creatures.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.kind === "npc-class" ? "Classe" : "Monstro SRD Custom"})
                </option>
              ))}
            </select>
          </label>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-[#b9a48a]">
              Descrição pública
              <textarea
                rows={3}
                value={npcPublicDesc}
                onChange={(e) => setNpcPublicDesc(e.target.value)}
                className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1.5 text-[#f3e6d0]"
              />
            </label>
            <label className="flex flex-col gap-1 text-[#b9a48a]">
              Segredos (só GM)
              <textarea
                rows={3}
                value={npcSecrets}
                onChange={(e) => setNpcSecrets(e.target.value)}
                className="rounded-lg border border-purple-900/50 bg-[#140f0c] px-2.5 py-1.5 text-[#f3e6d0]"
              />
            </label>
            <label className="flex flex-col gap-1 text-[#b9a48a]">
              Objetivos (só GM)
              <input
                value={npcGoals}
                onChange={(e) => setNpcGoals(e.target.value)}
                className="rounded-lg border border-purple-900/50 bg-[#140f0c] px-2.5 py-1.5 text-[#f3e6d0]"
              />
            </label>
            <label className="flex flex-col gap-1 text-[#b9a48a]">
              Inventário / Itens relevantes (só GM)
              <input
                value={npcInventory}
                onChange={(e) => setNpcInventory(e.target.value)}
                className="rounded-lg border border-purple-900/50 bg-[#140f0c] px-2.5 py-1.5 text-[#f3e6d0]"
              />
            </label>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowNpcForm(false)}
              className="rounded-lg border border-[#3a2a1c] px-3 py-1.5 text-[#b9a48a]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-[#c45c26] px-4 py-1.5 font-semibold text-white hover:bg-[#d9692f] disabled:opacity-50"
            >
              {busy ? "Salvando..." : editingNpc ? "Salvar NPC" : "Criar NPC"}
            </button>
          </div>
        </form>
      )}

      {/* Formulário Local */}
      {subView === "locations" && isGm && showLocForm && (
        <form
          onSubmit={handleSaveLoc}
          className="space-y-3 rounded-2xl border border-[#d4a054]/50 bg-[#221812] p-5 text-xs"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[#f0c36a]">
              {editingLoc ? `Editar Local · ${editingLoc.name}` : "Novo Local"}
            </h3>
            <button
              type="button"
              onClick={() => setShowLocForm(false)}
              className="text-[#8f7b65] hover:text-white"
            >
              ✕
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <label className="flex flex-col gap-1 text-[#b9a48a]">
              Nome do local *
              <input
                required
                minLength={2}
                value={locName}
                onChange={(e) => setLocName(e.target.value)}
                placeholder="Ex.: Santuário das Cinzas"
                className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1.5 text-[#f3e6d0]"
              />
            </label>
            <label className="flex flex-col gap-1 text-[#b9a48a]">
              Tipo
              <select
                value={locKind}
                onChange={(e) => setLocKind(e.target.value as GmLocationKind)}
                className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2 py-1.5 text-[#f3e6d0]"
              >
                {Object.entries(LOCATION_KIND_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>
                    {lbl}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-[#b9a48a]">
              Local pai (opcional)
              <select
                value={locParentId}
                onChange={(e) => setLocParentId(e.target.value)}
                className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2 py-1.5 text-[#f3e6d0]"
              >
                <option value="">Nenhum (raiz)</option>
                {locations
                  .filter((l) => !l.archivedAt && l.id !== editingLoc?.id)
                  .map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
              </select>
            </label>
          </div>

          <label className="flex flex-col gap-1 text-[#b9a48a]">
            Visibilidade
            <select
              value={locVisibility}
              onChange={(e) => setLocVisibility(e.target.value as GmContentVisibility)}
              className="w-52 rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2 py-1.5 text-[#f3e6d0]"
            >
              <option value="public">Visível para jogadores</option>
              <option value="gm-secret">Oculto (Só Mestre)</option>
            </select>
          </label>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-[#b9a48a]">
              Descrição pública
              <textarea
                rows={3}
                value={locPublicDesc}
                onChange={(e) => setLocPublicDesc(e.target.value)}
                className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1.5 text-[#f3e6d0]"
              />
            </label>
            <label className="flex flex-col gap-1 text-[#b9a48a]">
              Notas privadas do mestre (só GM)
              <textarea
                rows={3}
                value={locPrivateNotes}
                onChange={(e) => setLocPrivateNotes(e.target.value)}
                className="rounded-lg border border-purple-900/50 bg-[#140f0c] px-2.5 py-1.5 text-[#f3e6d0]"
              />
            </label>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowLocForm(false)}
              className="rounded-lg border border-[#3a2a1c] px-3 py-1.5 text-[#b9a48a]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-[#c45c26] px-4 py-1.5 font-semibold text-white hover:bg-[#d9692f] disabled:opacity-50"
            >
              {busy ? "Salvando..." : editingLoc ? "Salvar Local" : "Criar Local"}
            </button>
          </div>
        </form>
      )}

      {/* Lista NPCs */}
      {subView === "npcs" && (
        <div className="grid gap-3 md:grid-cols-2">
          {filteredNpcs.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#3a2a1c] bg-[#1b130f] p-6 text-center text-xs text-[#8f7b65] md:col-span-2">
              Nenhum NPC cadastrado ainda.
            </div>
          ) : (
            filteredNpcs.map((npc) => {
              const loc = npc.locationId ? locationById.get(npc.locationId) : null;
              const cr = npc.creatureId ? creatureById.get(npc.creatureId) : null;
              return (
                <div
                  key={npc.id}
                  className={`space-y-2 rounded-2xl border p-4 text-xs ${
                    npc.archivedAt
                      ? "border-stone-800 bg-[#16100c]/60 opacity-70"
                      : "border-[#3a2a1c] bg-[#221812]"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h4 className="text-sm font-semibold text-[#f3e6d0]">{npc.name}</h4>
                        <span className="rounded-full bg-[#3a2a1c] px-2 py-0.5 text-[10px] text-[#f0c36a]">
                          {ATTITUDE_LABELS[npc.attitude]}
                        </span>
                        <span className="rounded-full bg-[#140f0c] px-2 py-0.5 text-[10px] text-[#b9a48a]">
                          {NPC_STATUS_LABELS[npc.status]}
                        </span>
                        {isGm && npc.visibility === "gm-secret" && (
                          <span className="rounded-full bg-purple-950/70 px-2 py-0.5 text-[10px] text-purple-200">
                            Só GM
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-[11px] text-[#8f7b65]">
                        {[npc.titleRole, npc.faction, loc ? `Local: ${loc.name}` : ""]
                          .filter(Boolean)
                          .join(" · ") || "NPC da campanha"}
                      </p>
                    </div>
                    {isGm && (
                      <div className="flex gap-1.5 text-[11px]">
                        <button
                          type="button"
                          onClick={() => openEditNpc(npc)}
                          className="rounded border border-[#3a2a1c] px-2 py-0.5 text-[#b9a48a] hover:text-[#f3e6d0]"
                        >
                          Editar
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void toggleArchive("npcs", npc.id, Boolean(npc.archivedAt))
                          }
                          className="rounded border border-[#3a2a1c] px-2 py-0.5 text-[#b9a48a] hover:text-red-300"
                        >
                          {npc.archivedAt ? "Restaurar" : "Arquivar"}
                        </button>
                      </div>
                    )}
                  </div>

                  {npc.publicDescription && (
                    <p className="text-[#d6c3a9]">{npc.publicDescription}</p>
                  )}
                  {isGm && cr && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-900/50 bg-emerald-950/20 px-2.5 py-1.5 text-[11px] text-emerald-300">
                      <span>
                        Ficha combatente vinculada: <strong>{cr.name}</strong>
                      </span>
                      {onOpenCreature && (
                        <button
                          type="button"
                          onClick={() => onOpenCreature(cr.id)}
                          className="rounded border border-emerald-700/60 bg-emerald-950/60 px-2 py-0.5 text-[10px] font-medium text-emerald-200 hover:bg-emerald-900/60"
                        >
                          Abrir ficha completa →
                        </button>
                      )}
                    </div>
                  )}
                  {isGm && (npc.secrets || npc.goals || npc.inventoryNotes) && (
                    <div className="space-y-1 rounded-xl border border-purple-900/50 bg-purple-950/20 p-2.5 text-[11px] text-purple-200">
                      {npc.secrets && (
                        <p>
                          <strong>Segredos:</strong> {npc.secrets}
                        </p>
                      )}
                      {npc.goals && (
                        <p>
                          <strong>Objetivos:</strong> {npc.goals}
                        </p>
                      )}
                      {npc.inventoryNotes && (
                        <p>
                          <strong>Inventário:</strong> {npc.inventoryNotes}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Lista Locais */}
      {subView === "locations" && (
        <div className="grid gap-3 md:grid-cols-2">
          {filteredLocations.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#3a2a1c] bg-[#1b130f] p-6 text-center text-xs text-[#8f7b65] md:col-span-2">
              Nenhum local cadastrado ainda.
            </div>
          ) : (
            filteredLocations.map((loc) => {
              const parent = loc.parentLocationId ? locationById.get(loc.parentLocationId) : null;
              return (
                <div
                  key={loc.id}
                  className={`space-y-2 rounded-2xl border p-4 text-xs ${
                    loc.archivedAt
                      ? "border-stone-800 bg-[#16100c]/60 opacity-70"
                      : "border-[#3a2a1c] bg-[#221812]"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h4 className="text-sm font-semibold text-[#f3e6d0]">{loc.name}</h4>
                        <span className="rounded-full bg-[#3a2a1c] px-2 py-0.5 text-[10px] text-[#f0c36a]">
                          {LOCATION_KIND_LABELS[loc.kind]}
                        </span>
                        {isGm && loc.visibility === "gm-secret" && (
                          <span className="rounded-full bg-purple-950/70 px-2 py-0.5 text-[10px] text-purple-200">
                            Só GM
                          </span>
                        )}
                      </div>
                      {parent && (
                        <p className="mt-0.5 text-[11px] text-[#8f7b65]">Dentro de: {parent.name}</p>
                      )}
                    </div>
                    {isGm && (
                      <div className="flex gap-1.5 text-[11px]">
                        <button
                          type="button"
                          onClick={() => openEditLoc(loc)}
                          className="rounded border border-[#3a2a1c] px-2 py-0.5 text-[#b9a48a] hover:text-[#f3e6d0]"
                        >
                          Editar
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void toggleArchive("locations", loc.id, Boolean(loc.archivedAt))
                          }
                          className="rounded border border-[#3a2a1c] px-2 py-0.5 text-[#b9a48a] hover:text-red-300"
                        >
                          {loc.archivedAt ? "Restaurar" : "Arquivar"}
                        </button>
                      </div>
                    )}
                  </div>
                  {loc.publicDescription && (
                    <p className="text-[#d6c3a9]">{loc.publicDescription}</p>
                  )}
                  {isGm && loc.privateNotes && (
                    <div className="rounded-xl border border-purple-900/50 bg-purple-950/20 p-2.5 text-[11px] text-purple-200">
                      <strong>[Notas GM]</strong> {loc.privateNotes}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
