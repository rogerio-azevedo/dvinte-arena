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
import { describeCreatureClassLevel } from "./CreatureSheetView";
import {
  NpcAdminTable,
  type NpcSortDirection,
  type NpcSortField,
} from "./NpcAdminTable";
import { NpcDetailDrawer, type NpcDrawerTab } from "./NpcDetailDrawer";
import { NpcFormPanel, type NpcFormSubmitValues } from "./NpcFormPanel";
import { NpcPortraitLightbox } from "./NpcPortraitAvatar";
import { PlayerNpcGallery } from "./PlayerNpcGallery";
import { gmFetch } from "./client-api";

interface NpcLocationPanelProps {
  campaignId: string;
  isGm: boolean;
  creatures: GmCreatureSpec[];
  initialNpcId?: string;
  initialLocationId?: string;
  onOpenCreature?: (creatureId: string) => void;
  onCreaturesChanged?: () => Promise<void>;
  onCountsSynced?: (counts: { npcs: number; locations: number }) => void;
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

const ATTITUDE_SORT_ORDER: Record<GmNpcAttitude, number> = {
  ally: 0,
  friendly: 1,
  neutral: 2,
  suspicious: 3,
  hostile: 4,
  unknown: 5,
};

const STATUS_SORT_ORDER: Record<GmNpcStatus, number> = {
  alive: 0,
  missing: 1,
  dead: 2,
  unknown: 3,
};

interface PersistedNpcUiState {
  search: string;
  includeArchived: boolean;
  factionFilter: string;
  locationFilter: string;
  statusFilter: "all" | GmNpcStatus;
  attitudeFilter: "all" | GmNpcAttitude;
  visibilityFilter: "all" | GmContentVisibility;
  sortField: NpcSortField;
  sortDirection: NpcSortDirection;
}

const DEFAULT_NPC_UI_STATE: PersistedNpcUiState = {
  search: "",
  includeArchived: false,
  factionFilter: "all",
  locationFilter: "all",
  statusFilter: "all",
  attitudeFilter: "all",
  visibilityFilter: "all",
  sortField: "name",
  sortDirection: "asc",
};

function storageKeyForCampaign(campaignId: string): string {
  return `dvinte:npc-table-state:${campaignId}`;
}

function readPersistedNpcUiState(campaignId: string, isGm: boolean): PersistedNpcUiState {
  if (!isGm || typeof window === "undefined") return DEFAULT_NPC_UI_STATE;
  try {
    const raw = window.sessionStorage.getItem(storageKeyForCampaign(campaignId));
    if (!raw) return DEFAULT_NPC_UI_STATE;
    const parsed = JSON.parse(raw) as Partial<PersistedNpcUiState>;
    return {
      search: typeof parsed.search === "string" ? parsed.search : "",
      includeArchived: Boolean(parsed.includeArchived),
      factionFilter:
        typeof parsed.factionFilter === "string" ? parsed.factionFilter : "all",
      locationFilter:
        typeof parsed.locationFilter === "string" ? parsed.locationFilter : "all",
      statusFilter:
        parsed.statusFilter && parsed.statusFilter in NPC_STATUS_LABELS
          ? parsed.statusFilter
          : "all",
      attitudeFilter:
        parsed.attitudeFilter && parsed.attitudeFilter in ATTITUDE_LABELS
          ? parsed.attitudeFilter
          : "all",
      visibilityFilter:
        parsed.visibilityFilter === "public" || parsed.visibilityFilter === "gm-secret"
          ? parsed.visibilityFilter
          : "all",
      sortField:
        parsed.sortField === "name" ||
        parsed.sortField === "level" ||
        parsed.sortField === "status" ||
        parsed.sortField === "attitude"
          ? parsed.sortField
          : "name",
      sortDirection: parsed.sortDirection === "desc" ? "desc" : "asc",
    };
  } catch {
    return DEFAULT_NPC_UI_STATE;
  }
}

export function NpcLocationPanel({
  campaignId,
  isGm,
  creatures,
  initialNpcId,
  initialLocationId,
  onOpenCreature,
  onCreaturesChanged,
  onCountsSynced,
  onOverviewChanged,
}: NpcLocationPanelProps) {
  const lastOpenedInitialNpcIdRef = useRef<string | null>(null);
  const lastOpenedInitialLocationIdRef = useRef<string | null>(null);
  const initialUi = useMemo(
    () => readPersistedNpcUiState(campaignId, isGm),
    [campaignId, isGm],
  );

  const [subView, setSubView] = useState<"npcs" | "locations">(() =>
    initialLocationId && !initialNpcId ? "locations" : "npcs",
  );
  const [npcs, setNpcs] = useState<GmNpc[]>([]);
  const [locations, setLocations] = useState<GmLocation[]>([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState(initialUi.search);
  const [includeArchived, setIncludeArchived] = useState(initialUi.includeArchived);
  const [factionFilter, setFactionFilter] = useState(initialUi.factionFilter);
  const [locationFilter, setLocationFilter] = useState(initialUi.locationFilter);
  const [statusFilter, setStatusFilter] = useState<"all" | GmNpcStatus>(
    initialUi.statusFilter,
  );
  const [attitudeFilter, setAttitudeFilter] = useState<"all" | GmNpcAttitude>(
    initialUi.attitudeFilter,
  );
  const [visibilityFilter, setVisibilityFilter] = useState<"all" | GmContentVisibility>(
    initialUi.visibilityFilter,
  );
  const [sortField, setSortField] = useState<NpcSortField>(initialUi.sortField);
  const [sortDirection, setSortDirection] = useState<NpcSortDirection>(
    initialUi.sortDirection,
  );

  // Drawer lateral do Mestre (História, Ficha, Inventário)
  const [drawerNpcId, setDrawerNpcId] = useState<string | null>(null);
  const [drawerTab, setDrawerTab] = useState<NpcDrawerTab>("story");

  // Lightbox de retrato ampliado
  const [lightboxTarget, setLightboxTarget] = useState<{
    name: string;
    titleRole?: string;
    url: string;
  } | null>(null);

  // Form NPC
  const [showNpcForm, setShowNpcForm] = useState(false);
  const [editingNpc, setEditingNpc] = useState<GmNpc | null>(null);

  // Form Local (preservado)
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

  // Persiste busca/filtros/ordenação para retorno sem perda de contexto
  useEffect(() => {
    if (!isGm || typeof window === "undefined") return;
    try {
      const payload: PersistedNpcUiState = {
        search,
        includeArchived,
        factionFilter,
        locationFilter,
        statusFilter,
        attitudeFilter,
        visibilityFilter,
        sortField,
        sortDirection,
      };
      window.sessionStorage.setItem(
        storageKeyForCampaign(campaignId),
        JSON.stringify(payload),
      );
    } catch {
      // ignora restrições de storage privado
    }
  }, [
    campaignId,
    isGm,
    search,
    includeArchived,
    factionFilter,
    locationFilter,
    statusFilter,
    attitudeFilter,
    visibilityFilter,
    sortField,
    sortDirection,
  ]);

  const syncActiveCounts = useCallback(
    (npcList: GmNpc[], locList: GmLocation[]) => {
      if (!onCountsSynced) return;
      onCountsSynced({
        npcs: npcList.filter((n) => !n.archivedAt).length,
        locations: locList.filter((l) => !l.archivedAt).length,
      });
    },
    [onCountsSynced],
  );

  const load = useCallback(async () => {
    try {
      const qs = isGm && includeArchived ? "?includeArchived=true" : "";
      const [npcList, locList] = await Promise.all([
        gmFetch<GmNpc[]>(`/api/mesa/${campaignId}/npcs${qs}`),
        gmFetch<GmLocation[]>(`/api/mesa/${campaignId}/locations${qs}`),
      ]);
      setNpcs(npcList);
      setLocations(locList);
      syncActiveCounts(npcList, locList);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao carregar NPCs e locais.");
    } finally {
      setLoading(false);
    }
  }, [campaignId, includeArchived, isGm, syncActiveCounts]);

  useEffect(() => {
    let active = true;
    const qs = isGm && includeArchived ? "?includeArchived=true" : "";
    Promise.all([
      gmFetch<GmNpc[]>(`/api/mesa/${campaignId}/npcs${qs}`),
      gmFetch<GmLocation[]>(`/api/mesa/${campaignId}/locations${qs}`),
    ])
      .then(([npcList, locList]) => {
        if (!active) return;
        setNpcs(npcList);
        setLocations(locList);
        syncActiveCounts(npcList, locList);
        setError(null);
        if (
          isGm &&
          initialNpcId &&
          lastOpenedInitialNpcIdRef.current !== initialNpcId
        ) {
          const hit = npcList.find((n) => n.id === initialNpcId);
          if (hit) {
            lastOpenedInitialNpcIdRef.current = initialNpcId;
            setSubView("npcs");
            setDrawerNpcId(hit.id);
            setDrawerTab("story");
          }
        } else if (
          isGm &&
          initialLocationId &&
          lastOpenedInitialLocationIdRef.current !== initialLocationId
        ) {
          const locHit = locList.find((l) => l.id === initialLocationId);
          if (locHit) {
            lastOpenedInitialLocationIdRef.current = initialLocationId;
            setSubView("locations");
            setEditingLoc(locHit);
            setLocName(locHit.name);
            setLocKind(locHit.kind);
            setLocParentId(locHit.parentLocationId ?? "");
            setLocVisibility(locHit.visibility);
            setLocPublicDesc(locHit.publicDescription);
            setLocPrivateNotes(locHit.privateNotes ?? "");
            setShowLocForm(true);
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
  }, [campaignId, includeArchived, initialLocationId, initialNpcId, isGm, syncActiveCounts]);

  const locationById = useMemo(
    () => new Map(locations.map((l) => [l.id, l])),
    [locations],
  );
  const creatureById = useMemo(
    () => new Map(creatures.map((c) => [c.id, c])),
    [creatures],
  );

  const availableFactions = useMemo(() => {
    const set = new Set<string>();
    for (const n of npcs) {
      const f = n.faction.trim();
      if (f) set.add(f);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, "pt-BR"));
  }, [npcs]);

  const activeNpcCount = useMemo(
    () => npcs.filter((n) => !n.archivedAt).length,
    [npcs],
  );
  const activeLocationCount = useMemo(
    () => locations.filter((l) => !l.archivedAt).length,
    [locations],
  );

  const drawerNpc = useMemo(
    () => (drawerNpcId ? npcs.find((n) => n.id === drawerNpcId) ?? null : null),
    [drawerNpcId, npcs],
  );

  function openNewNpc() {
    setDrawerNpcId(null);
    setEditingNpc(null);
    setShowNpcForm(true);
    setError(null);
    setFeedback(null);
  }

  function openEditNpc(npc: GmNpc) {
    setDrawerNpcId(null);
    setEditingNpc(npc);
    setShowNpcForm(true);
    setError(null);
    setFeedback(null);
  }

  function handleOpenDrawer(npc: GmNpc, tab: NpcDrawerTab) {
    if (!isGm) return;
    setShowNpcForm(false);
    setDrawerNpcId(npc.id);
    setDrawerTab(tab);
  }

  async function handleSaveNpc(values: NpcFormSubmitValues) {
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      const payload = {
        ...values,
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
      setEditingNpc(null);
      await Promise.all([load(), onOverviewChanged()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao salvar NPC.");
    } finally {
      setBusy(false);
    }
  }

  async function handleLinkCreatureToNpc(npc: GmNpc, creatureId: string | null) {
    setBusy(true);
    setError(null);
    try {
      await gmFetch(`/api/mesa/${campaignId}/npcs/${npc.id}`, {
        method: "PATCH",
        json: {
          creatureId,
          expectedRevision: npc.revision,
        },
      });
      setFeedback("Ficha combatente vinculada ao NPC.");
      await Promise.all([load(), onOverviewChanged()]);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Erro ao vincular ficha.";
      setError(message);
      throw new Error(message);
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

  function handleToggleSort(field: NpcSortField) {
    if (sortField === field) {
      setSortDirection((cur) => (cur === "asc" ? "desc" : "asc"));
    } else {
      setSortField(field);
      setSortDirection(field === "level" ? "desc" : "asc");
    }
  }

  const hasActiveAdminFilters =
    Boolean(search.trim()) ||
    factionFilter !== "all" ||
    locationFilter !== "all" ||
    statusFilter !== "all" ||
    attitudeFilter !== "all" ||
    visibilityFilter !== "all";

  function clearAllFilters() {
    setSearch("");
    setFactionFilter("all");
    setLocationFilter("all");
    setStatusFilter("all");
    setAttitudeFilter("all");
    setVisibilityFilter("all");
  }

  const q = search.trim().toLowerCase();

  const filteredAndSortedNpcs = useMemo(() => {
    const filtered = npcs.filter((n) => {
      const loc = n.locationId ? locationById.get(n.locationId) : null;
      const cr = isGm && n.creatureId ? creatureById.get(n.creatureId) : null;
      const classSummary = cr ? describeCreatureClassLevel(cr).fullLabel.toLowerCase() : "";

      if (q) {
        const matchesText =
          n.name.toLowerCase().includes(q) ||
          n.titleRole.toLowerCase().includes(q) ||
          (isGm && n.faction.toLowerCase().includes(q)) ||
          (isGm && Boolean(loc?.name.toLowerCase().includes(q))) ||
          (isGm && classSummary.includes(q)) ||
          n.publicDescription.toLowerCase().includes(q);
        if (!matchesText) return false;
      }

      if (!isGm) return true;

      if (factionFilter === "__none__") {
        if (n.faction.trim()) return false;
      } else if (factionFilter !== "all" && n.faction.trim() !== factionFilter) {
        return false;
      }

      if (locationFilter === "__none__") {
        if (n.locationId) return false;
      } else if (locationFilter !== "all" && n.locationId !== locationFilter) {
        return false;
      }

      if (statusFilter !== "all" && n.status !== statusFilter) return false;
      if (attitudeFilter !== "all" && n.attitude !== attitudeFilter) return false;
      if (visibilityFilter !== "all" && n.visibility !== visibilityFilter) return false;
      return true;
    });

    if (!isGm) {
      return filtered.sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
    }

    const dir = sortDirection === "asc" ? 1 : -1;
    return [...filtered].sort((a, b) => {
      if (sortField === "name") {
        return a.name.localeCompare(b.name, "pt-BR") * dir;
      }
      if (sortField === "level") {
        const lvlA = describeCreatureClassLevel(
          a.creatureId ? creatureById.get(a.creatureId) : null,
        ).totalLevel;
        const lvlB = describeCreatureClassLevel(
          b.creatureId ? creatureById.get(b.creatureId) : null,
        ).totalLevel;
        if (lvlA === null && lvlB === null) {
          return a.name.localeCompare(b.name, "pt-BR");
        }
        if (lvlA === null) return 1;
        if (lvlB === null) return -1;
        if (lvlA !== lvlB) return (lvlA - lvlB) * dir;
        return a.name.localeCompare(b.name, "pt-BR");
      }
      if (sortField === "status") {
        const diff = STATUS_SORT_ORDER[a.status] - STATUS_SORT_ORDER[b.status];
        if (diff !== 0) return diff * dir;
        return a.name.localeCompare(b.name, "pt-BR");
      }
      const diff = ATTITUDE_SORT_ORDER[a.attitude] - ATTITUDE_SORT_ORDER[b.attitude];
      if (diff !== 0) return diff * dir;
      return a.name.localeCompare(b.name, "pt-BR");
    });
  }, [
    npcs,
    locationById,
    creatureById,
    isGm,
    q,
    factionFilter,
    locationFilter,
    statusFilter,
    attitudeFilter,
    visibilityFilter,
    sortField,
    sortDirection,
  ]);

  const filteredLocations = locations.filter(
    (l) => !q || l.name.toLowerCase().includes(q) || l.publicDescription.toLowerCase().includes(q),
  );

  if (loading) {
    return <p className="text-xs text-[#b9a48a]">Carregando NPCs e locais...</p>;
  }

  return (
    <div className="space-y-4">
      {/* Barra superior: abas NPCs/Locais + busca + Arquivados + Novo */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="NPCs e Locais"
          className="inline-flex rounded-xl border border-[#3a2a1c] bg-[#16100c] p-1 text-xs"
        >
          <button
            type="button"
            role="tab"
            aria-selected={subView === "npcs"}
            onClick={() => setSubView("npcs")}
            className={`rounded-lg px-3.5 py-1.5 font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d4a054] ${
              subView === "npcs"
                ? "bg-[#c45c26] text-white shadow-xs"
                : "text-[#b9a48a] hover:text-[#f3e6d0]"
            }`}
          >
            NPCs ({activeNpcCount})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subView === "locations"}
            onClick={() => setSubView("locations")}
            className={`rounded-lg px-3.5 py-1.5 font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d4a054] ${
              subView === "locations"
                ? "bg-[#c45c26] text-white shadow-xs"
                : "text-[#b9a48a] hover:text-[#f3e6d0]"
            }`}
          >
            Locais ({activeLocationCount})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            id="npc-search"
            name="npcSearch"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              subView === "npcs"
                ? isGm
                  ? "Buscar nome, título, facção ou classe..."
                  : "Buscar personagem..."
                : "Buscar local..."
            }
            aria-label="Buscar"
            className="w-48 rounded-lg border border-[#3a2a1c] bg-[#16100c] px-2.5 py-1.5 text-xs text-[#f3e6d0] placeholder:text-[#7c6955] focus-visible:border-[#d4a054] focus-visible:outline-none sm:w-56"
          />
          {isGm && (
            <>
              <label className="flex cursor-pointer items-center gap-1.5 text-xs text-[#b9a48a]">
                <input
                  id="npc-include-archived"
                  name="includeArchived"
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
                className="rounded-lg bg-[#c45c26] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#d9692f] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d4a054]"
              >
                {subView === "npcs" ? "+ Novo NPC" : "+ Novo Local"}
              </button>
            </>
          )}
        </div>
      </div>

      {/* Filtros e ordenação (exclusivo do Mestre na aba NPCs) */}
      {subView === "npcs" && isGm && (
        <div
          aria-label="Filtros e ordenação de NPCs"
          className="flex flex-wrap items-center gap-2 rounded-xl border border-[#3a2a1c] bg-[#17110d] px-3 py-2.5 text-xs"
        >
          <label className="flex items-center gap-1.5 text-[#a58e74]">
            <span className="sr-only sm:not-sr-only">Facção</span>
            <select
              id="npc-filter-faction"
              name="factionFilter"
              aria-label="Filtrar por facção"
              value={factionFilter}
              onChange={(e) => setFactionFilter(e.target.value)}
              className="rounded-lg border border-[#3a2a1c] bg-[#120d0a] px-2 py-1 text-xs text-[#f3e6d0]"
            >
              <option value="all">Todas as facções</option>
              <option value="__none__">Sem facção</option>
              {availableFactions.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
          </label>

          <label className="flex items-center gap-1.5 text-[#a58e74]">
            <span className="sr-only sm:not-sr-only">Local</span>
            <select
              id="npc-filter-location"
              name="locationFilter"
              aria-label="Filtrar por local"
              value={locationFilter}
              onChange={(e) => setLocationFilter(e.target.value)}
              className="rounded-lg border border-[#3a2a1c] bg-[#120d0a] px-2 py-1 text-xs text-[#f3e6d0]"
            >
              <option value="all">Todos os locais</option>
              <option value="__none__">Sem local</option>
              {locations
                .filter((l) => !l.archivedAt)
                .map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
            </select>
          </label>

          <select
            id="npc-filter-attitude"
            name="attitudeFilter"
            aria-label="Filtrar por atitude"
            value={attitudeFilter}
            onChange={(e) =>
              setAttitudeFilter(e.target.value as "all" | GmNpcAttitude)
            }
            className="rounded-lg border border-[#3a2a1c] bg-[#120d0a] px-2 py-1 text-xs text-[#f3e6d0]"
          >
            <option value="all">Atitude: todas</option>
            {Object.entries(ATTITUDE_LABELS).map(([k, lbl]) => (
              <option key={k} value={k}>
                {lbl}
              </option>
            ))}
          </select>

          <select
            id="npc-filter-status"
            name="statusFilter"
            aria-label="Filtrar por estado"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as "all" | GmNpcStatus)}
            className="rounded-lg border border-[#3a2a1c] bg-[#120d0a] px-2 py-1 text-xs text-[#f3e6d0]"
          >
            <option value="all">Estado: todos</option>
            {Object.entries(NPC_STATUS_LABELS).map(([k, lbl]) => (
              <option key={k} value={k}>
                {lbl}
              </option>
            ))}
          </select>

          <select
            id="npc-filter-visibility"
            name="visibilityFilter"
            aria-label="Filtrar por visibilidade"
            value={visibilityFilter}
            onChange={(e) =>
              setVisibilityFilter(e.target.value as "all" | GmContentVisibility)
            }
            className="rounded-lg border border-[#3a2a1c] bg-[#120d0a] px-2 py-1 text-xs text-[#f3e6d0]"
          >
            <option value="all">Visibilidade: todas</option>
            <option value="public">Público</option>
            <option value="gm-secret">Só GM</option>
          </select>

          <div className="flex items-center gap-1.5 sm:ml-auto">
            <label className="flex items-center gap-1.5 text-[#a58e74]">
              <span>Ordenar</span>
              <select
                id="npc-sort"
                name="npcSort"
                aria-label="Ordenar NPCs por"
                value={`${sortField}:${sortDirection}`}
                onChange={(e) => {
                  const [f, d] = e.target.value.split(":") as [
                    NpcSortField,
                    NpcSortDirection,
                  ];
                  setSortField(f);
                  setSortDirection(d);
                }}
                className="rounded-lg border border-[#3a2a1c] bg-[#120d0a] px-2 py-1 text-xs text-[#f3e6d0]"
              >
                <option value="name:asc">Nome (A → Z)</option>
                <option value="name:desc">Nome (Z → A)</option>
                <option value="level:desc">Nível (maior → menor)</option>
                <option value="level:asc">Nível (menor → maior)</option>
                <option value="status:asc">Estado</option>
                <option value="attitude:asc">Atitude</option>
              </select>
            </label>

            {hasActiveAdminFilters && (
              <button
                type="button"
                onClick={clearAllFilters}
                className="rounded-lg border border-[#3a2a1c] px-2 py-1 text-[11px] text-[#f0c36a] hover:border-[#d4a054]"
              >
                Limpar
              </button>
            )}
          </div>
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

      {/* Formulário NPC (somente Mestre) */}
      {subView === "npcs" && isGm && showNpcForm && (
        <NpcFormPanel
          key={editingNpc ? `${editingNpc.id}:${editingNpc.revision}` : "new-npc"}
          campaignId={campaignId}
          editingNpc={editingNpc}
          locations={locations}
          creatures={creatures}
          busy={busy}
          onCancel={() => {
            setShowNpcForm(false);
            setEditingNpc(null);
          }}
          onSubmit={handleSaveNpc}
        />
      )}

      {/* Formulário Local (somente Mestre, preservado) */}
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

      {/* Visão de NPCs: tabela administrativa (Mestre) vs galeria mínima (Jogador) */}
      {subView === "npcs" &&
        (isGm ? (
          <NpcAdminTable
            npcs={filteredAndSortedNpcs}
            locationById={locationById}
            creatureById={creatureById}
            sortField={sortField}
            sortDirection={sortDirection}
            busy={busy}
            onToggleSort={handleToggleSort}
            onOpenDrawer={handleOpenDrawer}
            onEditNpc={openEditNpc}
            onToggleArchive={(npc) =>
              void toggleArchive("npcs", npc.id, Boolean(npc.archivedAt))
            }
            onZoomPortrait={setLightboxTarget}
          />
        ) : (
          <PlayerNpcGallery
            npcs={filteredAndSortedNpcs}
            onZoomPortrait={setLightboxTarget}
          />
        ))}

      {/* Lista Locais (preservada) */}
      {subView === "locations" && (
        <div className="grid gap-3 md:grid-cols-2">
          {filteredLocations.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#3a2a1c] bg-[#1b130f] p-6 text-center text-xs text-[#8f7b65] md:col-span-2">
              Nenhum local cadastrado ainda.
            </div>
          ) : (
            filteredLocations.map((loc) => {
              const parent = loc.parentLocationId
                ? locationById.get(loc.parentLocationId)
                : null;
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
                        <p className="mt-0.5 text-[11px] text-[#8f7b65]">
                          Dentro de: {parent.name}
                        </p>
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

      {/* Drawer lateral exclusivo do Mestre */}
      {isGm && drawerNpc && (
        <NpcDetailDrawer
          campaignId={campaignId}
          npc={drawerNpc}
          activeTab={drawerTab}
          onTabChange={setDrawerTab}
          location={
            drawerNpc.locationId
              ? locationById.get(drawerNpc.locationId) ?? null
              : null
          }
          creature={
            drawerNpc.creatureId
              ? creatureById.get(drawerNpc.creatureId) ?? null
              : null
          }
          creatures={creatures}
          busy={busy}
          onClose={() => setDrawerNpcId(null)}
          onEditNpc={openEditNpc}
          onLinkCreature={handleLinkCreatureToNpc}
          onOpenCreatureLibrary={
            onOpenCreature
              ? (creatureId) => onOpenCreature(creatureId ?? "")
              : undefined
          }
          onCreaturesChanged={async () => {
            if (onCreaturesChanged) await onCreaturesChanged();
            else await onOverviewChanged();
          }}
          onZoomPortrait={setLightboxTarget}
        />
      )}

      {/* Lightbox de retrato ampliado */}
      <NpcPortraitLightbox
        target={lightboxTarget}
        onClose={() => setLightboxTarget(null)}
      />
    </div>
  );
}
