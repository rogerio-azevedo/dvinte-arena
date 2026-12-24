"use client";

import { useEffect, useMemo, useState } from "react";
import type { GmNpc } from "@/lib/game/gm-campaign/organizer";
import type { GmCreatureSpec } from "@/lib/game/gm-campaign/types";
import {
  CreatureAdminTable,
  type CreatureSortDirection,
  type CreatureSortField,
} from "./CreatureAdminTable";
import { CreatureCreateForm } from "./CreatureCreateForm";
import {
  CreatureDetailDrawer,
  type CreatureDrawerTab,
} from "./CreatureDetailDrawer";
import { describeCreatureClassLevel } from "./CreatureSheetView";
import { NpcPortraitLightbox } from "./NpcPortraitAvatar";
import { gmFetch } from "./client-api";

interface CreatureBuilderProps {
  campaignId: string;
  creatures: GmCreatureSpec[];
  initialCreatureId?: string;
  onOpenNpc?: (npcId: string) => void;
  onOpenNpcsSection?: () => void;
  onChanged: () => Promise<void>;
}

interface PersistedCreatureUiState {
  search: string;
  kindFilter: "all" | "monster-override" | "npc-class";
  teamFilter: "all" | "monsters" | "party";
  showNpcSheets: boolean;
  sortField: CreatureSortField;
  sortDirection: CreatureSortDirection;
}

const DEFAULT_CREATURE_UI_STATE: PersistedCreatureUiState = {
  search: "",
  kindFilter: "all",
  teamFilter: "all",
  showNpcSheets: false,
  sortField: "name",
  sortDirection: "asc",
};

function creatureUiStorageKey(campaignId: string): string {
  return `dvinte:creature-table-state:${campaignId}`;
}

function readPersistedCreatureUiState(campaignId: string): PersistedCreatureUiState {
  if (typeof window === "undefined") return DEFAULT_CREATURE_UI_STATE;
  try {
    const raw = window.sessionStorage.getItem(creatureUiStorageKey(campaignId));
    if (!raw) return DEFAULT_CREATURE_UI_STATE;
    const parsed = JSON.parse(raw) as Partial<PersistedCreatureUiState>;
    return {
      search: typeof parsed.search === "string" ? parsed.search : "",
      kindFilter:
        parsed.kindFilter === "monster-override" || parsed.kindFilter === "npc-class"
          ? parsed.kindFilter
          : "all",
      teamFilter:
        parsed.teamFilter === "monsters" || parsed.teamFilter === "party"
          ? parsed.teamFilter
          : "all",
      showNpcSheets: Boolean(parsed.showNpcSheets),
      sortField:
        parsed.sortField === "name" ||
        parsed.sortField === "power" ||
        parsed.sortField === "side"
          ? parsed.sortField
          : "name",
      sortDirection: parsed.sortDirection === "desc" ? "desc" : "asc",
    };
  } catch {
    return DEFAULT_CREATURE_UI_STATE;
  }
}

export function CreatureBuilder({
  campaignId,
  creatures,
  initialCreatureId,
  onOpenNpc,
  onOpenNpcsSection,
  onChanged,
}: CreatureBuilderProps) {
  const initialUi = useMemo(
    () => readPersistedCreatureUiState(campaignId),
    [campaignId],
  );

  const [campaignNpcs, setCampaignNpcs] = useState<GmNpc[]>([]);
  const [npcsLoaded, setNpcsLoaded] = useState(false);

  const [search, setSearch] = useState(initialUi.search);
  const [kindFilter, setKindFilter] = useState<"all" | "monster-override" | "npc-class">(
    initialUi.kindFilter,
  );
  const [teamFilter, setTeamFilter] = useState<"all" | "monsters" | "party">(
    initialUi.teamFilter,
  );
  const [showNpcSheets, setShowNpcSheets] = useState(initialUi.showNpcSheets);
  const [sortField, setSortField] = useState<CreatureSortField>(initialUi.sortField);
  const [sortDirection, setSortDirection] = useState<CreatureSortDirection>(
    initialUi.sortDirection,
  );

  const [showCreateForm, setShowCreateForm] = useState(false);
  const [selectedCreatureId, setSelectedCreatureId] = useState<string | null>(
    () => initialCreatureId ?? null,
  );
  const [drawerTab, setDrawerTab] = useState<CreatureDrawerTab>("sheet");
  const [startEditingSelected, setStartEditingSelected] = useState(false);

  const [lightboxTarget, setLightboxTarget] = useState<{
    name: string;
    titleRole?: string;
    url: string;
  } | null>(null);

  const [pendingDelete, setPendingDelete] = useState<{
    creature: GmCreatureSpec;
    linkedNpc: GmNpc | null;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [prevInitialCreatureId, setPrevInitialCreatureId] = useState(initialCreatureId);
  if (initialCreatureId !== prevInitialCreatureId) {
    setPrevInitialCreatureId(initialCreatureId);
    if (initialCreatureId) {
      setSelectedCreatureId(initialCreatureId);
      setDrawerTab("sheet");
      setStartEditingSelected(false);
    }
  }

  useEffect(() => {
    let active = true;
    gmFetch<GmNpc[]>(`/api/mesa/${campaignId}/npcs?includeArchived=true`)
      .then((list) => {
        if (!active) return;
        setCampaignNpcs(Array.isArray(list) ? list : []);
      })
      .catch(() => {
        if (active) setCampaignNpcs([]);
      })
      .finally(() => {
        if (active) setNpcsLoaded(true);
      });
    return () => {
      active = false;
    };
  }, [campaignId, creatures]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const payload: PersistedCreatureUiState = {
        search,
        kindFilter,
        teamFilter,
        showNpcSheets,
        sortField,
        sortDirection,
      };
      window.sessionStorage.setItem(
        creatureUiStorageKey(campaignId),
        JSON.stringify(payload),
      );
    } catch {
      // ignora restrições de storage privado
    }
  }, [
    campaignId,
    search,
    kindFilter,
    teamFilter,
    showNpcSheets,
    sortField,
    sortDirection,
  ]);

  const linkedNpcByCreatureId = useMemo(() => {
    const map = new Map<string, GmNpc>();
    for (const npc of campaignNpcs) {
      if (!npc.creatureId) continue;
      // Prefere NPC ativo se houver mais de um vínculo
      const existing = map.get(npc.creatureId);
      if (!existing || (existing.archivedAt && !npc.archivedAt)) {
        map.set(npc.creatureId, npc);
      }
    }
    return map;
  }, [campaignNpcs]);

  const standaloneCount = useMemo(
    () => creatures.filter((c) => !linkedNpcByCreatureId.has(c.id)).length,
    [creatures, linkedNpcByCreatureId],
  );
  const npcLinkedCount = creatures.length - standaloneCount;

  const selectedCreature = useMemo(
    () =>
      selectedCreatureId
        ? creatures.find((c) => c.id === selectedCreatureId) ?? null
        : null,
    [creatures, selectedCreatureId],
  );

  const selectedLinkedNpc = selectedCreature
    ? linkedNpcByCreatureId.get(selectedCreature.id) ?? null
    : null;

  function handleToggleSort(field: CreatureSortField) {
    if (sortField === field) {
      setSortDirection((cur) => (cur === "asc" ? "desc" : "asc"));
    } else {
      setSortField(field);
      setSortDirection(field === "power" ? "desc" : "asc");
    }
  }

  const hasActiveFilters =
    Boolean(search.trim()) || kindFilter !== "all" || teamFilter !== "all";

  function clearFilters() {
    setSearch("");
    setKindFilter("all");
    setTeamFilter("all");
  }

  const filteredAndSortedCreatures = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = creatures.filter((cr) => {
      const linkedNpc = linkedNpcByCreatureId.get(cr.id) ?? null;
      if (!showNpcSheets && linkedNpc) return false;
      if (kindFilter !== "all" && cr.kind !== kindFilter) return false;
      if (teamFilter !== "all" && cr.teamDefault !== teamFilter) return false;
      if (q) {
        const classInfo = describeCreatureClassLevel(cr);
        const matches =
          cr.name.toLowerCase().includes(q) ||
          classInfo.fullLabel.toLowerCase().includes(q) ||
          Boolean(linkedNpc?.name.toLowerCase().includes(q)) ||
          Boolean(cr.privateNotes?.toLowerCase().includes(q)) ||
          Boolean(cr.monsterOverride?.baseTemplateId.toLowerCase().includes(q));
        if (!matches) return false;
      }
      return true;
    });

    const dir = sortDirection === "asc" ? 1 : -1;
    return [...filtered].sort((a, b) => {
      if (sortField === "name") {
        return a.name.localeCompare(b.name, "pt-BR") * dir;
      }
      if (sortField === "power") {
        const infoA = describeCreatureClassLevel(a);
        const infoB = describeCreatureClassLevel(b);
        const valA = infoA.totalLevel ?? infoA.cr ?? -1;
        const valB = infoB.totalLevel ?? infoB.cr ?? -1;
        if (valA !== valB) return (valA - valB) * dir;
        return a.name.localeCompare(b.name, "pt-BR");
      }
      const sideA = a.teamDefault === "monsters" ? 0 : 1;
      const sideB = b.teamDefault === "monsters" ? 0 : 1;
      if (sideA !== sideB) return (sideA - sideB) * dir;
      return a.name.localeCompare(b.name, "pt-BR");
    });
  }, [
    creatures,
    linkedNpcByCreatureId,
    showNpcSheets,
    kindFilter,
    teamFilter,
    search,
    sortField,
    sortDirection,
  ]);

  async function confirmDeleteCreature() {
    if (!pendingDelete) return;
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      await gmFetch(
        `/api/mesa/${campaignId}/creatures/${pendingDelete.creature.id}`,
        { method: "DELETE" },
      );
      if (selectedCreatureId === pendingDelete.creature.id) {
        setSelectedCreatureId(null);
      }
      setFeedback(`Ficha "${pendingDelete.creature.name}" removida da biblioteca.`);
      setPendingDelete(null);
      await onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao remover ficha.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      {/* Cabeçalho e barra principal */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-semibold text-[#f0c36a]">
              Monstros &amp; Tropas da Campanha
            </h2>
            <span className="rounded-full bg-[#2a1d14] px-2 py-0.5 text-[11px] font-medium tabular-nums text-[#f0c36a]">
              {standaloneCount} {standaloneCount === 1 ? "monstro/tropa" : "monstros/tropas"}
            </span>
            {npcLinkedCount > 0 && (
              <span className="rounded-full border border-[#3a2a1c] bg-[#16100c] px-2 py-0.5 text-[11px] tabular-nums text-[#a58e74]">
                +{npcLinkedCount} {npcLinkedCount === 1 ? "ficha de NPC" : "fichas de NPCs"} em Encontros
              </span>
            )}
          </div>
          <p className="text-xs text-[#a58e74]">
            Monstros SRD customizados e arquétipos reutilizáveis para Encontros &amp; Ensaio.
            Personagens nomeados ficam centralizados em{" "}
            {onOpenNpcsSection ? (
              <button
                type="button"
                onClick={onOpenNpcsSection}
                className="text-[#d4a054] underline decoration-[#d4a054]/50 underline-offset-2 hover:text-[#f0c36a]"
              >
                História &amp; Mundo → NPCs e locais
              </button>
            ) : (
              <strong className="text-[#d6c3a9]">História &amp; Mundo → NPCs e locais</strong>
            )}
            .
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setShowCreateForm((v) => !v);
            setError(null);
            setFeedback(null);
          }}
          className="rounded-lg bg-[#c45c26] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#d9692f] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d4a054]"
        >
          {showCreateForm ? "Fechar formulário" : "+ Novo monstro ou tropa"}
        </button>
      </div>

      {/* Barra de busca, filtros e toggle opcional para fichas vinculadas a NPCs */}
      <div
        aria-label="Filtros da biblioteca de combatentes"
        className="flex flex-wrap items-center gap-2 rounded-xl border border-[#3a2a1c] bg-[#17110d] px-3 py-2.5 text-xs"
      >
        <input
          id="creature-search"
          name="creatureSearch"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Buscar monstro, classe, NPC ou notas..."
          aria-label="Buscar combatente"
          className="w-48 rounded-lg border border-[#3a2a1c] bg-[#120d0a] px-2.5 py-1.5 text-xs text-[#f3e6d0] placeholder:text-[#7c6955] focus-visible:border-[#d4a054] focus-visible:outline-none sm:w-56"
        />

        <select
          id="creature-filter-kind"
          name="creatureKindFilter"
          aria-label="Filtrar por tipo de ficha"
          value={kindFilter}
          onChange={(e) =>
            setKindFilter(e.target.value as "all" | "monster-override" | "npc-class")
          }
          className="rounded-lg border border-[#3a2a1c] bg-[#120d0a] px-2 py-1 text-xs text-[#f3e6d0]"
        >
          <option value="all">Tipo: todos</option>
          <option value="monster-override">Monstro SRD Custom</option>
          <option value="npc-class">Classe 3.5</option>
        </select>

        <select
          id="creature-filter-team"
          name="creatureTeamFilter"
          aria-label="Filtrar por lado padrão"
          value={teamFilter}
          onChange={(e) =>
            setTeamFilter(e.target.value as "all" | "monsters" | "party")
          }
          className="rounded-lg border border-[#3a2a1c] bg-[#120d0a] px-2 py-1 text-xs text-[#f3e6d0]"
        >
          <option value="all">Lado: todos</option>
          <option value="monsters">Adversário</option>
          <option value="party">Aliado</option>
        </select>

        <label className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#3a2a1c] bg-[#120d0a] px-2.5 py-1 text-xs text-[#d6c3a9]">
          <input
            id="creature-show-npc-sheets"
            name="showNpcSheets"
            type="checkbox"
            checked={showNpcSheets}
            onChange={(e) => setShowNpcSheets(e.target.checked)}
            className="accent-[#c45c26]"
          />
          <span>Mostrar fichas de NPCs ({npcLinkedCount})</span>
        </label>

        <div className="flex items-center gap-1.5 sm:ml-auto">
          <label className="flex items-center gap-1.5 text-[#a58e74]">
            <span>Ordenar</span>
            <select
              id="creature-sort"
              name="creatureSort"
              aria-label="Ordenar combatentes por"
              value={`${sortField}:${sortDirection}`}
              onChange={(e) => {
                const [f, d] = e.target.value.split(":") as [
                  CreatureSortField,
                  CreatureSortDirection,
                ];
                setSortField(f);
                setSortDirection(d);
              }}
              className="rounded-lg border border-[#3a2a1c] bg-[#120d0a] px-2 py-1 text-xs text-[#f3e6d0]"
            >
              <option value="name:asc">Nome (A → Z)</option>
              <option value="name:desc">Nome (Z → A)</option>
              <option value="power:desc">Nível / ND (maior → menor)</option>
              <option value="power:asc">Nível / ND (menor → maior)</option>
              <option value="side:asc">Lado padrão</option>
            </select>
          </label>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="rounded-lg border border-[#3a2a1c] px-2 py-1 text-[11px] text-[#f0c36a] hover:border-[#d4a054]"
            >
              Limpar
            </button>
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

      {/* Confirmação segura de remoção */}
      {pendingDelete && (
        <div
          role="alertdialog"
          aria-label={`Confirmar remoção de ${pendingDelete.creature.name}`}
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-700/60 bg-red-950/35 px-4 py-3 text-xs text-red-100"
        >
          <p>
            Remover a ficha <strong>{pendingDelete.creature.name}</strong> da biblioteca?
            {pendingDelete.linkedNpc && (
              <>
                {" "}
                Ela está vinculada ao NPC{" "}
                <strong>{pendingDelete.linkedNpc.name}</strong> (o NPC permanecerá como
                narrativo sem ficha de combate).
              </>
            )}
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPendingDelete(null)}
              className="rounded-lg border border-[#3a2a1c] bg-[#16100c] px-3 py-1 text-[#d6c3a9]"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void confirmDeleteCreature()}
              className="rounded-lg bg-red-700 px-3 py-1 font-semibold text-white hover:bg-red-600 disabled:opacity-50"
            >
              {busy ? "Removendo..." : "Confirmar remoção"}
            </button>
          </div>
        </div>
      )}

      {/* Formulário recolhível de criação */}
      {showCreateForm && (
        <CreatureCreateForm
          campaignId={campaignId}
          defaultKind="monster-override"
          title="Novo Monstro SRD Custom ou Tropa da Campanha"
          submitLabel="Salvar na biblioteca"
          onCancel={() => setShowCreateForm(false)}
          onCreated={async (created) => {
            setShowCreateForm(false);
            setFeedback(`Ficha "${created.name}" adicionada à biblioteca.`);
            await onChanged();
          }}
        />
      )}

      {/* Tabela densa ou estado vazio orientativo */}
      {!npcsLoaded && creatures.length > 0 ? (
        <p className="text-xs text-[#b9a48a]">Carregando biblioteca tática...</p>
      ) : filteredAndSortedCreatures.length === 0 ? (
        <div className="space-y-3 rounded-2xl border border-dashed border-[#3a2a1c] bg-[#1b130f] p-7 text-center text-xs">
          {!showNpcSheets && !hasActiveFilters && npcLinkedCount > 0 ? (
            <>
              <p className="text-sm font-medium text-[#f3e6d0]">
                Nenhum monstro SRD customizado ou tropa genérica cadastrado ainda.
              </p>
              <p className="mx-auto max-w-xl text-[#a58e74]">
                As <strong>{npcLinkedCount}</strong> fichas de combate vinculadas aos seus
                NPCs nomeados ficam organizadas em{" "}
                <strong className="text-[#d6c3a9]">História &amp; Mundo → NPCs e locais</strong>{" "}
                (e já aparecem automaticamente em <strong>Encontros &amp; Ensaio</strong>).
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowCreateForm(true)}
                  className="rounded-lg bg-[#c45c26] px-3.5 py-2 font-semibold text-white hover:bg-[#d9692f]"
                >
                  + Criar monstro ou tropa
                </button>
                <button
                  type="button"
                  onClick={() => setShowNpcSheets(true)}
                  className="rounded-lg border border-[#d4a054]/55 bg-[#251a12] px-3.5 py-2 font-medium text-[#f0c36a] hover:bg-[#312217]"
                >
                  Mostrar fichas de NPCs ({npcLinkedCount})
                </button>
                {onOpenNpcsSection && (
                  <button
                    type="button"
                    onClick={onOpenNpcsSection}
                    className="rounded-lg border border-[#3a2a1c] px-3.5 py-2 text-[#b9a48a] hover:border-[#d4a054]/60 hover:text-[#f3e6d0]"
                  >
                    Ir para NPCs e locais →
                  </button>
                )}
              </div>
            </>
          ) : (
            <p className="text-[#8f7b65]">
              {hasActiveFilters
                ? "Nenhuma ficha encontrada com os filtros atuais."
                : "Nenhuma ficha de monstro ou tropa cadastrada nesta campanha."}
            </p>
          )}
        </div>
      ) : (
        <CreatureAdminTable
          creatures={filteredAndSortedCreatures}
          linkedNpcByCreatureId={linkedNpcByCreatureId}
          sortField={sortField}
          sortDirection={sortDirection}
          busy={busy}
          onToggleSort={handleToggleSort}
          onOpenDrawer={(cr, tab, startEditing = false) => {
            setSelectedCreatureId(cr.id);
            setDrawerTab(tab);
            setStartEditingSelected(startEditing);
          }}
          onOpenNpc={onOpenNpc}
          onDeleteCreature={(creature, linkedNpc) =>
            setPendingDelete({ creature, linkedNpc })
          }
          onZoomPortrait={setLightboxTarget}
        />
      )}

      {/* Drawer lateral de ficha + notas do mestre */}
      <CreatureDetailDrawer
        campaignId={campaignId}
        creature={selectedCreature}
        linkedNpc={selectedLinkedNpc}
        activeTab={drawerTab}
        startEditing={startEditingSelected}
        onTabChange={(tab) => {
          setDrawerTab(tab);
          if (tab !== "sheet") setStartEditingSelected(false);
        }}
        onStartEditSheet={() => setStartEditingSelected(true)}
        onChanged={onChanged}
        onClose={() => {
          setSelectedCreatureId(null);
          setStartEditingSelected(false);
        }}
        onOpenNpc={onOpenNpc}
        onZoomPortrait={setLightboxTarget}
      />

      <NpcPortraitLightbox
        target={lightboxTarget}
        onClose={() => setLightboxTarget(null)}
      />
    </div>
  );
}
