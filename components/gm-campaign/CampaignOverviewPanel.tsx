"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { CLASSES, RACES } from "@/lib/data/srd";
import type {
  GmHeroBindingStatePayload,
  HeroBindingInviteSummary,
} from "@/lib/game/gm-campaign/hero-binding";
import type { GmPrestigeAlignmentExceptionSummary } from "@/lib/game/gm-campaign/prestige-alignment-exception";
import type {
  GmCampaignOverview,
  GmContentVisibility,
  GmNarrativeHook,
  GmProgressionMethod,
  GmRosterHero,
} from "@/lib/game/gm-campaign/organizer";
import { HeroBindingModal, type HeroBindingModalMode } from "./HeroBindingModal";
import { RosterBlueprintImportModal } from "./RosterBlueprintImportModal";
import {
  RosterAdminTable,
  type RosterSortDirection,
  type RosterSortField,
} from "./RosterAdminTable";
import {
  RosterHeroDetailDrawer,
  buildCampaignRosterEntries,
  describeRosterHero,
  type CampaignJoinedMember,
  type CampaignRosterEntry,
  type RosterDrawerTab,
} from "./RosterHeroDetailDrawer";
import { gmFetch } from "./client-api";

interface CampaignOverviewPanelProps {
  campaignId: string;
  isGm: boolean;
  heroBindingEnabled?: boolean;
  alignmentExceptions?: GmPrestigeAlignmentExceptionSummary[];
  overview: GmCampaignOverview;
  joinedMembers: CampaignJoinedMember[];
  initialRosterId?: string;
  onRefresh: () => Promise<void>;
  onNavigate: (
    section:
      | "sessions"
      | "chapters"
      | "world"
      | "journal"
      | "import"
      | "encounters"
      | "creatures",
  ) => void;
}

const PROGRESSION_LABELS: Record<GmProgressionMethod, string> = {
  milestone: "Marcos narrativos (Milestone)",
  xp: "Pontos de Experiência (XP)",
  hybrid: "Híbrido (Marcos + XP)",
};

export function CampaignOverviewPanel({
  campaignId,
  isGm,
  heroBindingEnabled = false,
  alignmentExceptions,
  overview,
  joinedMembers,
  initialRosterId,
  onRefresh,
  onNavigate,
}: CampaignOverviewPanelProps) {
  const { profile, progress, currentChapter, counts, roster } = overview;

  const [editingProfile, setEditingProfile] = useState(false);
  const [mode, setMode] = useState(profile.mode);
  const [worldName, setWorldName] = useState(profile.worldName);
  const [rulesVariant, setRulesVariant] = useState(profile.rulesVariant);
  const [progressionMethod, setProgressionMethod] = useState<GmProgressionMethod>(
    profile.progressionMethod,
  );
  const [startingLevel, setStartingLevel] = useState(profile.startingLevel);
  const [currentWhereWeAre, setCurrentWhereWeAre] = useState(profile.currentWhereWeAre);
  const [nextSessionNote, setNextSessionNote] = useState(profile.nextSessionNote);
  const [premisePrivate, setPremisePrivate] = useState(profile.premisePrivate ?? "");

  // Nova pendência narrativa
  const [newHookText, setNewHookText] = useState("");
  const [newHookVisibility, setNewHookVisibility] = useState<GmContentVisibility>("gm-secret");

  // Novo personagem pré-cadastrado (elenco)
  const [showAddRoster, setShowAddRoster] = useState(false);
  const [showImportBlueprint, setShowImportBlueprint] = useState(false);
  const [heroName, setHeroName] = useState("");
  const [playerLabel, setPlayerLabel] = useState("");
  const [heroRace, setHeroRace] = useState("human");
  const [heroClass, setHeroClass] = useState("fighter");
  const [heroLevel, setHeroLevel] = useState(profile.startingLevel || 1);
  const [heroSummary, setHeroSummary] = useState("");
  const [heroNotes, setHeroNotes] = useState("");

  // Tabela e drawer do Elenco da Campanha (mesmo padrão dos NPCs)
  const [rosterSearch, setRosterSearch] = useState("");
  const [rosterStatusFilter, setRosterStatusFilter] = useState<
    "all" | "connected" | "pending"
  >("all");
  const [rosterSortField, setRosterSortField] = useState<RosterSortField>("name");
  const [rosterSortDirection, setRosterSortDirection] =
    useState<RosterSortDirection>("asc");
  const [drawerEntryKey, setDrawerEntryKey] = useState<string | null>(() =>
    initialRosterId && roster.some((r) => r.id === initialRosterId)
      ? initialRosterId
      : null,
  );
  const [drawerTab, setDrawerTab] = useState<RosterDrawerTab>("story");
  const [drawerStartEditing, setDrawerStartEditing] = useState(false);
  const [syncedInitialRosterId, setSyncedInitialRosterId] = useState<string | undefined>(
    initialRosterId,
  );
  if (initialRosterId !== syncedInitialRosterId) {
    setSyncedInitialRosterId(initialRosterId);
    if (initialRosterId && roster.some((r) => r.id === initialRosterId)) {
      setDrawerEntryKey(initialRosterId);
      setDrawerTab("story");
      setDrawerStartEditing(false);
    }
  }

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Estado de vinculação/desvinculação e convites direcionados (Fatia A/B)
  const [bindingState, setBindingState] = useState<GmHeroBindingStatePayload | null>(null);
  const [bindingModal, setBindingModal] = useState<{
    mode: HeroBindingModalMode;
    initialUserId?: string;
    initialRosterId?: string;
  } | null>(null);
  const [showArchivedRoster, setShowArchivedRoster] = useState(false);

  const loadBindingState = useCallback(async () => {
    if (!isGm || !heroBindingEnabled) {
      setBindingState(null);
      return;
    }
    try {
      const data = await gmFetch<GmHeroBindingStatePayload>(
        `/api/mesa/${campaignId}/hero-binding`,
      );
      setBindingState(data);
    } catch {
      setBindingState(null);
    }
  }, [campaignId, heroBindingEnabled, isGm]);

  useEffect(() => {
    if (!isGm || !heroBindingEnabled) return;
    let active = true;
    gmFetch<GmHeroBindingStatePayload>(`/api/mesa/${campaignId}/hero-binding`)
      .then((data) => {
        if (active) setBindingState(data);
      })
      .catch(() => {
        if (active) setBindingState(null);
      });
    return () => {
      active = false;
    };
  }, [campaignId, heroBindingEnabled, isGm, overview.roster.length, joinedMembers.length]);

  const effectiveBindingState = isGm && heroBindingEnabled ? bindingState : null;

  const playerMembers = useMemo(
    () => joinedMembers.filter((m) => m.role === "player"),
    [joinedMembers],
  );
  const unlinkedPlayerMembers = useMemo(
    () => playerMembers.filter((m) => !m.hero),
    [playerMembers],
  );
  const eligibleRoster = useMemo(
    () =>
      roster.filter(
        (r) =>
          r.archivedAt === null && r.linkedHeroId === null && r.claimedByUserId === null,
      ),
    [roster],
  );

  const pendingInviteByRosterId = useMemo(() => {
    const map = new Map<string, HeroBindingInviteSummary>();
    for (const inv of effectiveBindingState?.invites ?? []) {
      if (inv.effectiveStatus === "pending" && !map.has(inv.rosterId)) {
        map.set(inv.rosterId, inv);
      }
    }
    return map;
  }, [effectiveBindingState?.invites]);

  const pendingInviteByUserId = useMemo(() => {
    const map = new Map<string, HeroBindingInviteSummary>();
    for (const inv of effectiveBindingState?.invites ?? []) {
      if (inv.effectiveStatus === "pending" && !map.has(inv.intendedUserId)) {
        map.set(inv.intendedUserId, inv);
      }
    }
    return map;
  }, [effectiveBindingState?.invites]);

  const activeAlignmentExceptions = useMemo(() => {
    const source =
      effectiveBindingState?.alignmentExceptions ?? alignmentExceptions ?? [];
    return source.filter((ex) => ex.status === "active");
  }, [effectiveBindingState?.alignmentExceptions, alignmentExceptions]);

  const alignmentExceptionsByHeroId = useMemo(() => {
    const map = new Map<string, GmPrestigeAlignmentExceptionSummary[]>();
    for (const ex of activeAlignmentExceptions) {
      if (!ex.heroId) continue;
      const list = map.get(ex.heroId) ?? [];
      list.push(ex);
      map.set(ex.heroId, list);
    }
    return map;
  }, [activeAlignmentExceptions]);

  const alignmentExceptionsByRosterId = useMemo(() => {
    const map = new Map<string, GmPrestigeAlignmentExceptionSummary[]>();
    for (const ex of activeAlignmentExceptions) {
      if (ex.heroId || !ex.rosterId) continue;
      const list = map.get(ex.rosterId) ?? [];
      list.push(ex);
      map.set(ex.rosterId, list);
    }
    return map;
  }, [activeAlignmentExceptions]);

  async function handleRevokeBindingInvite(inviteId: string) {
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      await gmFetch(`/api/mesa/${campaignId}/hero-binding/invites`, {
        method: "DELETE",
        json: { inviteId },
      });
      setFeedback("Convite de vinculação revogado.");
      await loadBindingState();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Erro ao revogar convite de vinculação.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleRestoreArchivedRoster(rosterId: string, name: string) {
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      await gmFetch(`/api/mesa/${campaignId}/roster/${rosterId}`, {
        method: "POST",
        json: { action: "restore" },
      });
      setFeedback(`${name} foi restaurado para o elenco pré-cadastrado.`);
      await Promise.all([onRefresh(), loadBindingState()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao restaurar ficha arquivada.");
    } finally {
      setBusy(false);
    }
  }

  const unifiedRoster = useMemo(
    () => buildCampaignRosterEntries(joinedMembers, roster),
    [joinedMembers, roster],
  );

  const drawerEntry = useMemo(
    () =>
      drawerEntryKey
        ? unifiedRoster.find((entry) => entry.key === drawerEntryKey) ?? null
        : null,
    [drawerEntryKey, unifiedRoster],
  );

  const filteredAndSortedRoster = useMemo(() => {
    const q = rosterSearch.trim().toLowerCase();
    const filtered = unifiedRoster.filter((entry) => {
      if (rosterStatusFilter === "connected" && !entry.isConnected) return false;
      if (rosterStatusFilter === "pending" && entry.isConnected) return false;
      if (!q) return true;
      const info = describeRosterHero(entry);
      return (
        entry.name.toLowerCase().includes(q) ||
        entry.playerLabel.toLowerCase().includes(q) ||
        entry.publicSummary.toLowerCase().includes(q) ||
        info.raceName.toLowerCase().includes(q) ||
        info.fullClassLabel.toLowerCase().includes(q)
      );
    });

    const dir = rosterSortDirection === "asc" ? 1 : -1;
    return [...filtered].sort((a, b) => {
      if (rosterSortField === "level") {
        const diff = describeRosterHero(a).totalLevel - describeRosterHero(b).totalLevel;
        if (diff !== 0) return diff * dir;
        return a.name.localeCompare(b.name, "pt-BR");
      }
      if (rosterSortField === "status") {
        const scoreA = a.isConnected ? 0 : 1;
        const scoreB = b.isConnected ? 0 : 1;
        if (scoreA !== scoreB) return (scoreA - scoreB) * dir;
        return a.name.localeCompare(b.name, "pt-BR");
      }
      return a.name.localeCompare(b.name, "pt-BR") * dir;
    });
  }, [
    unifiedRoster,
    rosterSearch,
    rosterStatusFilter,
    rosterSortField,
    rosterSortDirection,
  ]);

  function handleToggleRosterSort(field: RosterSortField) {
    if (rosterSortField === field) {
      setRosterSortDirection((cur) => (cur === "asc" ? "desc" : "asc"));
    } else {
      setRosterSortField(field);
      setRosterSortDirection(field === "level" ? "desc" : "asc");
    }
  }

  function handleOpenRosterDrawer(
    entry: CampaignRosterEntry,
    tab: RosterDrawerTab,
    startEditing = false,
  ) {
    setShowAddRoster(false);
    setDrawerEntryKey(entry.key);
    setDrawerTab(tab);
    setDrawerStartEditing(startEditing);
  }

  function startEditProfile() {
    setMode(profile.mode);
    setWorldName(profile.worldName);
    setRulesVariant(profile.rulesVariant);
    setProgressionMethod(profile.progressionMethod);
    setStartingLevel(profile.startingLevel);
    setCurrentWhereWeAre(profile.currentWhereWeAre);
    setNextSessionNote(profile.nextSessionNote);
    setPremisePrivate(profile.premisePrivate ?? "");
    setEditingProfile(true);
    setError(null);
    setFeedback(null);
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      await gmFetch(`/api/mesa/${campaignId}/overview`, {
        method: "PATCH",
        json: {
          mode,
          worldName: worldName.trim(),
          rulesVariant: rulesVariant.trim() || "D&D 3.5 SRD",
          progressionMethod,
          startingLevel,
          currentWhereWeAre: currentWhereWeAre.trim(),
          nextSessionNote: nextSessionNote.trim(),
          premisePrivate,
          expectedRevision: profile.revision,
        },
      });
      setEditingProfile(false);
      setFeedback("Visão geral da campanha atualizada.");
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao salvar perfil da campanha.");
    } finally {
      setBusy(false);
    }
  }

  async function saveHooks(nextHooks: GmNarrativeHook[]) {
    setBusy(true);
    setError(null);
    try {
      await gmFetch(`/api/mesa/${campaignId}/overview`, {
        method: "PATCH",
        json: {
          narrativePending: nextHooks,
          expectedRevision: profile.revision,
        },
      });
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao atualizar pendências.");
    } finally {
      setBusy(false);
    }
  }

  async function handleAddHook(e: React.FormEvent) {
    e.preventDefault();
    const text = newHookText.trim();
    if (!text) return;
    const next: GmNarrativeHook[] = [
      ...profile.narrativePending,
      {
        id: `hook-${Date.now().toString(36)}`,
        text,
        resolved: false,
        visibility: newHookVisibility,
      },
    ];
    setNewHookText("");
    await saveHooks(next);
  }

  async function handleCreateRoster(e: React.FormEvent) {
    e.preventDefault();
    if (!heroName.trim()) return;
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      await gmFetch(`/api/mesa/${campaignId}/roster`, {
        method: "POST",
        json: {
          name: heroName.trim(),
          playerLabel: playerLabel.trim(),
          raceId: heroRace,
          classId: heroClass,
          level: heroLevel,
          publicSummary: heroSummary.trim(),
          privateNotes: heroNotes.trim() || undefined,
        },
      });
      setHeroName("");
      setPlayerLabel("");
      setHeroSummary("");
      setHeroNotes("");
      setShowAddRoster(false);
      setFeedback("Personagem adicionado ao elenco da campanha (sem gerar XP retroativo).");
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao cadastrar personagem.");
    } finally {
      setBusy(false);
    }
  }

  async function handleArchiveRoster(item: GmRosterHero) {
    setBusy(true);
    setError(null);
    try {
      await gmFetch(`/api/mesa/${campaignId}/roster/${item.id}`, {
        method: "DELETE",
      });
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao arquivar personagem.");
    } finally {
      setBusy(false);
    }
  }

  const pctCompleted =
    progress.totalChapters > 0
      ? Math.round((progress.completed / progress.totalChapters) * 100)
      : 0;

  return (
    <div className="space-y-6">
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

      {/* Faixa superior: Estado atual + Progresso + Atalhos */}
      <div className="grid gap-4 lg:grid-cols-3">
        <section className="space-y-3 rounded-2xl border border-[#3a2a1c] bg-[#221812] p-5 lg:col-span-2">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-semibold text-[#f0c36a]">Onde estamos</h2>
                <span className="rounded-full bg-[#3a2a1c] px-2.5 py-0.5 text-[11px] text-[#e6d7be]">
                  {profile.mode === "resumed" ? "Campanha em andamento" : "Campanha do zero"}
                </span>
                {profile.worldName && (
                  <span className="rounded-full border border-[#d4a054]/40 px-2.5 py-0.5 text-[11px] text-[#f0c36a]">
                    {profile.worldName}
                  </span>
                )}
              </div>
              <p className="mt-1 text-xs text-[#8f7b65]">
                {profile.rulesVariant} · {PROGRESSION_LABELS[profile.progressionMethod]} · Nível inicial{" "}
                {profile.startingLevel}
              </p>
            </div>
            {isGm && !editingProfile && (
              <button
                type="button"
                onClick={startEditProfile}
                className="rounded-lg border border-[#d4a054]/50 px-3 py-1.5 text-xs text-[#f0c36a] hover:bg-[#d4a054]/10"
              >
                Editar panorama
              </button>
            )}
          </div>

          {editingProfile ? (
            <form onSubmit={handleSaveProfile} className="space-y-3 border-t border-[#3a2a1c] pt-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="flex flex-col gap-1 text-xs text-[#b9a48a]">
                  Origem da campanha
                  <select
                    value={mode}
                    onChange={(e) => setMode(e.target.value as "fresh" | "resumed")}
                    className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1.5 text-xs text-[#f3e6d0]"
                  >
                    <option value="fresh">Criada do zero</option>
                    <option value="resumed">Já estamos jogando (retomada)</option>
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-xs text-[#b9a48a]">
                  Mundo / Cenário
                  <input
                    value={worldName}
                    onChange={(e) => setWorldName(e.target.value)}
                    placeholder="Ex.: Terras Cinzentas, Eberron, Mundo Próprio"
                    className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1.5 text-xs text-[#f3e6d0]"
                  />
                </label>
                <label className="flex flex-col gap-1 text-xs text-[#b9a48a]">
                  Progressão
                  <select
                    value={progressionMethod}
                    onChange={(e) =>
                      setProgressionMethod(e.target.value as GmProgressionMethod)
                    }
                    className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1.5 text-xs text-[#f3e6d0]"
                  >
                    <option value="milestone">Marcos narrativos (Milestone)</option>
                    <option value="xp">Pontos de Experiência (XP)</option>
                    <option value="hybrid">Híbrido</option>
                  </select>
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <label className="flex flex-col gap-1 text-xs text-[#b9a48a]">
                    Nível inicial
                    <input
                      type="number"
                      min={1}
                      max={20}
                      value={startingLevel}
                      onChange={(e) =>
                        setStartingLevel(Math.max(1, Math.min(20, Number(e.target.value) || 1)))
                      }
                      className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1.5 text-xs text-[#f3e6d0]"
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-xs text-[#b9a48a]">
                    Regras / Variante
                    <input
                      value={rulesVariant}
                      onChange={(e) => setRulesVariant(e.target.value)}
                      className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1.5 text-xs text-[#f3e6d0]"
                    />
                  </label>
                </div>
              </div>

              <label className="flex flex-col gap-1 text-xs text-[#b9a48a]">
                Onde estamos agora (resumo público do momento atual)
                <textarea
                  rows={2}
                  value={currentWhereWeAre}
                  onChange={(e) => setCurrentWhereWeAre(e.target.value)}
                  placeholder="Ex.: O grupo chegou ao santuário partido após cruzar o Vale das Cinzas..."
                  className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 py-2 text-xs text-[#f3e6d0]"
                />
              </label>

              <label className="flex flex-col gap-1 text-xs text-[#b9a48a]">
                Próxima sessão (data prevista / lembrete)
                <input
                  value={nextSessionNote}
                  onChange={(e) => setNextSessionNote(e.target.value)}
                  placeholder="Ex.: Após 10/01/2027 · Investigação do altar"
                  className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 py-2 text-xs text-[#f3e6d0]"
                />
              </label>

              <label className="flex flex-col gap-1 text-xs text-[#b9a48a]">
                Premissa privada do mestre (nunca visível para jogadores)
                <textarea
                  rows={2}
                  value={premisePrivate}
                  onChange={(e) => setPremisePrivate(e.target.value)}
                  placeholder="Verdades ocultas da campanha, plano do antagonista..."
                  className="rounded-lg border border-purple-900/50 bg-[#140f0c] px-3 py-2 text-xs text-[#f3e6d0]"
                />
              </label>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingProfile(false)}
                  className="rounded-lg border border-[#3a2a1c] px-3 py-1.5 text-xs text-[#b9a48a]"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-lg bg-[#c45c26] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#d9692f] disabled:opacity-50"
                >
                  {busy ? "Salvando..." : "Salvar panorama"}
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-3">
              {currentChapter ? (
                <div className="rounded-xl border border-[#d4a054]/40 bg-[#18110d] p-3.5">
                  <p className="text-[11px] uppercase tracking-wider text-[#d4a054]">
                    Capítulo atual · Cap. {currentChapter.chapterNumber}
                  </p>
                  <p className="mt-0.5 text-sm font-semibold text-[#f3e6d0]">
                    {currentChapter.title}
                  </p>
                  {currentChapter.objective && (
                    <p className="mt-1 text-xs text-[#b9a48a]">{currentChapter.objective}</p>
                  )}
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-[#3a2a1c] bg-[#18110d] p-3.5 text-xs text-[#8f7b65]">
                  Nenhum capítulo marcado como atual ainda.{" "}
                  {isGm && (
                    <button
                      type="button"
                      onClick={() => onNavigate("chapters")}
                      className="text-[#f0c36a] underline"
                    >
                      Organizar capítulos →
                    </button>
                  )}
                </div>
              )}

              {profile.currentWhereWeAre && (
                <p className="text-sm leading-relaxed text-[#e6d7be]">
                  {profile.currentWhereWeAre}
                </p>
              )}

              {profile.nextSessionNote && (
                <p className="text-xs text-emerald-300">
                  Próxima sessão: <strong>{profile.nextSessionNote}</strong>
                </p>
              )}

              {isGm && profile.premisePrivate && (
                <div className="rounded-xl border border-purple-900/50 bg-purple-950/20 p-3 text-xs text-purple-200">
                  <span className="font-semibold text-purple-300">[Premissa privada GM] </span>
                  {profile.premisePrivate}
                </div>
              )}
            </div>
          )}
        </section>

        {/* Card de Progresso e Atalhos */}
        <section className="flex flex-col justify-between gap-4 rounded-2xl border border-[#3a2a1c] bg-[#221812] p-5">
          <div className="space-y-3">
            <h3 className="text-sm font-semibold text-[#f0c36a]">Progresso & Números</h3>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs text-[#b9a48a]">
                <span>Capítulos concluídos</span>
                <strong className="text-[#f3e6d0]">
                  {progress.completed}/{progress.totalChapters} ({pctCompleted}%)
                </strong>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-[#140f0c]">
                <div
                  className="h-full bg-[#c45c26] transition-all"
                  style={{ width: `${pctCompleted}%` }}
                />
              </div>
              <p className="text-[11px] text-[#8f7b65]">
                {progress.inProgress} em andamento · {progress.notStarted} não começado(s)
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-lg border border-[#3a2a1c] bg-[#16100c] p-2">
                <p className="text-[10px] text-[#8f7b65]">NPCs / Locais</p>
                <p className="font-semibold text-[#f3e6d0]">
                  {counts.npcs} / {counts.locations}
                </p>
              </div>
              <div className="rounded-lg border border-[#3a2a1c] bg-[#16100c] p-2">
                <p className="text-[10px] text-[#8f7b65]">Diário / Recaps</p>
                <p className="font-semibold text-[#f3e6d0]">{counts.entries}</p>
              </div>
              {isGm && (
                <>
                  <div className="rounded-lg border border-[#3a2a1c] bg-[#16100c] p-2">
                    <p className="text-[10px] text-[#8f7b65]">Encontros / Vilões</p>
                    <p className="font-semibold text-[#f3e6d0]">
                      {counts.encounters} / {counts.creatures}
                    </p>
                  </div>
                  <div className="rounded-lg border border-[#3a2a1c] bg-[#16100c] p-2">
                    <p className="text-[10px] text-[#8f7b65]">Sessões</p>
                    <p className="font-semibold text-[#f3e6d0]">{counts.sessions}</p>
                  </div>
                </>
              )}
            </div>
          </div>

          {isGm && (
            <div className="flex flex-wrap gap-1.5 border-t border-[#3a2a1c] pt-3">
              <button
                type="button"
                onClick={() => onNavigate("sessions")}
                className="rounded-lg bg-[#c45c26] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#d9692f]"
              >
                Abrir sessão
              </button>
              <button
                type="button"
                onClick={() => onNavigate("import")}
                className="rounded-lg border border-[#d4a054]/60 px-3 py-1.5 text-xs text-[#f0c36a] hover:bg-[#d4a054]/10"
              >
                Importar histórico
              </button>
              <button
                type="button"
                onClick={() => onNavigate("chapters")}
                className="rounded-lg border border-[#3a2a1c] px-3 py-1.5 text-xs text-[#b9a48a] hover:text-[#f3e6d0]"
              >
                Capítulos
              </button>
            </div>
          )}
        </section>
      </div>

      {/* Elenco da Campanha (largura total, tabela administrativa + drawer lateral como NPCs) */}
      <section className="space-y-4 rounded-2xl border border-[#3a2a1c] bg-[#221812] p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-[#f0c36a]">
              Elenco da Campanha ({unifiedRoster.length})
            </h3>
            <p className="text-[11px] text-[#8f7b65]">
              Personagens do grupo — abra História, Ficha ou Inventário para inspecionar cada herói.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {unifiedRoster.length > 0 && (
              <>
                <input
                  id="roster-search"
                  name="rosterSearch"
                  value={rosterSearch}
                  onChange={(e) => setRosterSearch(e.target.value)}
                  placeholder="Buscar herói, jogador ou classe..."
                  aria-label="Buscar no elenco"
                  className="w-48 rounded-lg border border-[#3a2a1c] bg-[#16100c] px-2.5 py-1.5 text-xs text-[#f3e6d0] placeholder:text-[#7c6955] focus-visible:border-[#d4a054] focus-visible:outline-none sm:w-56"
                />
                <select
                  id="roster-status-filter"
                  name="rosterStatusFilter"
                  aria-label="Filtrar vínculo do elenco"
                  value={rosterStatusFilter}
                  onChange={(e) =>
                    setRosterStatusFilter(
                      e.target.value as "all" | "connected" | "pending",
                    )
                  }
                  className="rounded-lg border border-[#3a2a1c] bg-[#16100c] px-2 py-1.5 text-xs text-[#f3e6d0]"
                >
                  <option value="all">Vínculo: todos</option>
                  <option value="connected">Conectados</option>
                  <option value="pending">Pré-cadastrados</option>
                </select>
              </>
            )}

            {isGm && (
              <>
                <button
                  type="button"
                  onClick={() => setShowImportBlueprint(true)}
                  className="rounded-lg border border-[#d4a054]/60 px-3 py-1.5 text-xs font-medium text-[#f0c36a] hover:bg-[#d4a054]/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d4a054]"
                >
                  Importar JSON
                </button>
                <button
                  type="button"
                  onClick={() => setShowAddRoster((v) => !v)}
                  className="rounded-lg bg-[#c45c26] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#d9692f] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d4a054]"
                >
                  {showAddRoster ? "Fechar formulário" : "+ Pré-cadastrar herói"}
                </button>
              </>
            )}
          </div>
        </div>

        {isGm && showAddRoster && (
          <form
            onSubmit={handleCreateRoster}
            className="space-y-2.5 rounded-xl border border-[#d4a054]/40 bg-[#18110d] p-4 text-xs"
          >
            <div className="grid gap-2.5 sm:grid-cols-2">
              <input
                required
                minLength={2}
                value={heroName}
                onChange={(e) => setHeroName(e.target.value)}
                placeholder="Nome do personagem *"
                className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1.5 text-xs text-[#f3e6d0]"
              />
              <input
                value={playerLabel}
                onChange={(e) => setPlayerLabel(e.target.value)}
                placeholder="Jogador (opcional, ex.: Ana)"
                className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1.5 text-xs text-[#f3e6d0]"
              />
            </div>
            <div className="grid grid-cols-3 gap-2.5">
              <select
                value={heroRace}
                onChange={(e) => setHeroRace(e.target.value)}
                className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2 py-1.5 text-xs text-[#f3e6d0]"
              >
                {RACES.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
              <select
                value={heroClass}
                onChange={(e) => setHeroClass(e.target.value)}
                className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2 py-1.5 text-xs text-[#f3e6d0]"
              >
                {CLASSES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <input
                type="number"
                min={1}
                max={20}
                value={heroLevel}
                onChange={(e) =>
                  setHeroLevel(Math.max(1, Math.min(20, Number(e.target.value) || 1)))
                }
                placeholder="Nv"
                className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2 py-1.5 text-xs text-[#f3e6d0]"
              />
            </div>
            <input
              value={heroSummary}
              onChange={(e) => setHeroSummary(e.target.value)}
              placeholder="Resumo público / estado atual (opcional)"
              className="w-full rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1.5 text-xs text-[#f3e6d0]"
            />
            <input
              value={heroNotes}
              onChange={(e) => setHeroNotes(e.target.value)}
              placeholder="Notas privadas do mestre sobre este herói (opcional)"
              className="w-full rounded-lg border border-purple-900/50 bg-[#140f0c] px-2.5 py-1.5 text-xs text-[#f3e6d0]"
            />
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={busy}
                className="rounded-lg bg-[#c45c26] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#d9692f] disabled:opacity-50"
              >
                Salvar no elenco
              </button>
            </div>
          </form>
        )}

        <RosterAdminTable
          entries={filteredAndSortedRoster}
          isGm={isGm}
          heroBindingEnabled={heroBindingEnabled}
          hasPlayerMembers={playerMembers.length > 0}
          hasEligibleRoster={eligibleRoster.length > 0}
          pendingInviteByRosterId={pendingInviteByRosterId}
          pendingInviteByUserId={pendingInviteByUserId}
          alignmentExceptionsByHeroId={alignmentExceptionsByHeroId}
          alignmentExceptionsByRosterId={alignmentExceptionsByRosterId}
          highlightedRosterId={initialRosterId}
          sortField={rosterSortField}
          sortDirection={rosterSortDirection}
          busy={busy}
          onToggleSort={handleToggleRosterSort}
          onOpenDrawer={handleOpenRosterDrawer}
          onArchiveRoster={(item) => void handleArchiveRoster(item)}
          onBindEntry={(entry) =>
            setBindingModal({
              mode: "bind",
              initialUserId: entry.ownerUserId ?? undefined,
              initialRosterId: !entry.isConnected ? entry.rosterId ?? undefined : undefined,
            })
          }
          onInviteBindEntry={(entry) =>
            setBindingModal({
              mode: "invite",
              initialUserId: entry.ownerUserId ?? undefined,
              initialRosterId: !entry.isConnected ? entry.rosterId ?? undefined : undefined,
            })
          }
          onUnlinkEntry={(entry) =>
            setBindingModal({
              mode: "unlink",
              initialUserId: entry.ownerUserId ?? undefined,
            })
          }
        />

        {/* Membros ativos sem ficha vinculada (estado transitório válido) */}
        {unlinkedPlayerMembers.length > 0 && (
          <div className="space-y-2 rounded-xl border border-amber-700/40 bg-[#18110d] p-3.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-semibold text-amber-200">
                Jogadores ativos sem ficha vinculada ({unlinkedPlayerMembers.length})
              </p>
              <span className="text-[11px] text-[#8f7b65]">
                Participação ativa preservada · aguardando vinculação
              </span>
            </div>
            <div className="space-y-2">
              {unlinkedPlayerMembers.map((member) => {
                const pendingInv = pendingInviteByUserId.get(member.userId);
                return (
                  <div
                    key={member.userId}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 py-2"
                  >
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-semibold text-[#f3e6d0]">{member.alias}</span>
                        <span className="rounded-full border border-amber-700/60 bg-amber-950/40 px-2 py-0.5 text-[10px] text-amber-200">
                          Sem ficha vinculada
                        </span>
                        {isGm && pendingInv && (
                          <span className="rounded-full border border-sky-700/60 bg-sky-950/40 px-2 py-0.5 text-[10px] text-sky-200">
                            Convite pendente ({pendingInv.rosterName})
                          </span>
                        )}
                      </div>
                    </div>
                    {isGm && heroBindingEnabled && eligibleRoster.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            setBindingModal({
                              mode: "bind",
                              initialUserId: member.userId,
                            })
                          }
                          className="rounded-lg border border-[#d4a054]/60 bg-[#2a1d13] px-2.5 py-1 text-[11px] font-medium text-[#f0c36a] hover:bg-[#3a2819]"
                        >
                          Vincular ficha
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            setBindingModal({
                              mode: "invite",
                              initialUserId: member.userId,
                            })
                          }
                          className="rounded-lg border border-sky-800/60 bg-sky-950/35 px-2.5 py-1 text-[11px] font-medium text-sky-200 hover:bg-sky-950/55"
                        >
                          Gerar convite de vinculação
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Convites direcionados de vinculação (Mestre) */}
        {isGm &&
          heroBindingEnabled &&
          effectiveBindingState &&
          effectiveBindingState.invites.length > 0 && (
            <div className="space-y-2 rounded-xl border border-[#3a2a1c] bg-[#18110d] p-3.5 text-xs">
              <p className="font-semibold text-[#f0c36a]">
                Convites de vinculação ({effectiveBindingState.invites.length})
              </p>
              <div className="space-y-1.5">
                {effectiveBindingState.invites.slice(0, 8).map((inv) => {
                  const statusLabel =
                    inv.effectiveStatus === "pending"
                      ? "Convite pendente"
                      : inv.effectiveStatus === "accepted"
                        ? "Aceito"
                        : inv.effectiveStatus === "revoked"
                          ? "Revogado"
                          : "Expirado";
                  const statusClass =
                    inv.effectiveStatus === "pending"
                      ? "border-sky-700/60 bg-sky-950/40 text-sky-200"
                      : inv.effectiveStatus === "accepted"
                        ? "border-emerald-700/60 bg-emerald-950/40 text-emerald-200"
                        : "border-[#3a2a1c] bg-[#140f0c] text-[#8f7b65]";
                  return (
                    <div
                      key={inv.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#2c2016] bg-[#140f0c] px-3 py-2 text-[11px]"
                    >
                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-semibold text-[#f3e6d0]">
                            {inv.rosterName}
                          </span>
                          <span className="text-[#8f7b65]">→</span>
                          <span className="text-[#e6d7be]">{inv.intendedAlias}</span>
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] ${statusClass}`}
                          >
                            {statusLabel}
                          </span>
                        </div>
                        <p className="text-[10px] text-[#8f7b65]">
                          {inv.expectedActiveHeroName
                            ? `Substitui ${inv.expectedActiveHeroName} · `
                            : ""}
                          Expira em {new Date(inv.expiresAt).toLocaleString("pt-BR")}
                        </p>
                      </div>
                      {inv.effectiveStatus === "pending" && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleRevokeBindingInvite(inv.id)}
                          className="rounded border border-red-800/50 px-2.5 py-1 text-[11px] text-red-300 hover:bg-red-950/40 disabled:opacity-50"
                        >
                          Revogar
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

        {/* Fichas preservadas/arquivadas recuperáveis (Mestre) */}
        {isGm &&
          heroBindingEnabled &&
          effectiveBindingState &&
          effectiveBindingState.archivedRoster.length > 0 && (
            <div className="space-y-2 rounded-xl border border-[#3a2a1c] bg-[#18110d] p-3.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <p className="font-semibold text-[#d6c3a9]">
                  Fichas arquivadas / recuperáveis ({effectiveBindingState.archivedRoster.length})
                </p>
                <button
                  type="button"
                  onClick={() => setShowArchivedRoster((v) => !v)}
                  className="text-[11px] text-[#f0c36a] hover:underline"
                >
                  {showArchivedRoster ? "Ocultar" : "Mostrar"}
                </button>
              </div>
              {showArchivedRoster && (
                <div className="space-y-1.5 pt-1">
                  {effectiveBindingState.archivedRoster.map((arch) => (
                    <div
                      key={arch.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#2c2016] bg-[#140f0c] px-3 py-2 text-[11px]"
                    >
                      <div>
                        <p className="font-medium text-[#f3e6d0]">
                          {arch.name}{" "}
                          <span className="text-[#8f7b65]">
                            · {arch.classSummary} · Nv {arch.level}
                          </span>
                        </p>
                        {arch.publicSummary && (
                          <p className="text-[10px] text-[#8f7b65]">{arch.publicSummary}</p>
                        )}
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleRestoreArchivedRoster(arch.id, arch.name)}
                        className="rounded border border-[#d4a054]/60 px-2.5 py-1 text-[11px] text-[#f0c36a] hover:bg-[#2a1d13] disabled:opacity-50"
                      >
                        Restaurar para o elenco
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
      </section>

      {/* Pendências narrativas & Ganchos */}
      <section className="space-y-3 rounded-2xl border border-[#3a2a1c] bg-[#221812] p-5">
        <h3 className="text-base font-semibold text-[#f0c36a]">
          Pendências narrativas & Ganchos ({profile.narrativePending.length})
        </h3>
        {isGm && (
          <form onSubmit={handleAddHook} className="flex flex-wrap gap-2">
            <input
              value={newHookText}
              onChange={(e) => setNewHookText(e.target.value)}
              placeholder="Ex.: Quem roubou a relíquia da capela?"
              className="min-w-0 flex-1 rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 py-1.5 text-xs text-[#f3e6d0]"
            />
            <select
              value={newHookVisibility}
              onChange={(e) => setNewHookVisibility(e.target.value as GmContentVisibility)}
              className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2 py-1.5 text-xs text-[#f3e6d0]"
            >
              <option value="gm-secret">Só GM</option>
              <option value="public">Público</option>
            </select>
            <button
              type="submit"
              disabled={busy || !newHookText.trim()}
              className="rounded-lg bg-[#3a2a1c] px-3 py-1.5 text-xs font-medium text-[#f0c36a] hover:bg-[#4e3824] disabled:opacity-50"
            >
              + Adicionar
            </button>
          </form>
        )}

        {profile.narrativePending.length === 0 ? (
          <p className="text-xs text-[#8f7b65]">
            Nenhuma pendência narrativa registrada ainda.
          </p>
        ) : (
          <ul className="space-y-2">
            {profile.narrativePending.map((hook) => (
              <li
                key={hook.id}
                className="flex items-start justify-between gap-2 rounded-xl border border-[#3a2a1c] bg-[#18110d] p-2.5 text-xs"
              >
                <label className="flex items-start gap-2">
                  {isGm && (
                    <input
                      type="checkbox"
                      checked={hook.resolved}
                      disabled={busy}
                      onChange={() =>
                        void saveHooks(
                          profile.narrativePending.map((h) =>
                            h.id === hook.id ? { ...h, resolved: !h.resolved } : h,
                          ),
                        )
                      }
                      className="mt-0.5 accent-[#c45c26]"
                    />
                  )}
                  <span
                    className={
                      hook.resolved ? "text-[#8f7b65] line-through" : "text-[#e6d7be]"
                    }
                  >
                    {hook.text}
                  </span>
                </label>
                <div className="flex shrink-0 items-center gap-1.5">
                  {isGm && hook.visibility === "gm-secret" && (
                    <span className="rounded bg-purple-950/70 px-1.5 py-0.5 text-[10px] text-purple-200">
                      GM
                    </span>
                  )}
                  {isGm && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void saveHooks(
                          profile.narrativePending.filter((h) => h.id !== hook.id),
                        )
                      }
                      className="text-[11px] text-red-300 hover:text-red-200"
                    >
                      ✕
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Drawer lateral do personagem (História, Ficha, Inventário) */}
      <RosterHeroDetailDrawer
        campaignId={campaignId}
        isGm={isGm}
        entry={drawerEntry}
        activeTab={drawerTab}
        startEditing={drawerStartEditing}
        busy={busy}
        alignmentExceptions={
          drawerEntry
            ? [
                ...(drawerEntry.heroId
                  ? (alignmentExceptionsByHeroId.get(drawerEntry.heroId) ?? [])
                  : []),
                ...(!drawerEntry.heroId && drawerEntry.rosterId
                  ? (alignmentExceptionsByRosterId.get(drawerEntry.rosterId) ?? [])
                  : []),
              ]
            : []
        }
        onTabChange={(tab) => {
          setDrawerTab(tab);
          if (tab !== "story") setDrawerStartEditing(false);
        }}
        onClose={() => {
          setDrawerEntryKey(null);
          setDrawerStartEditing(false);
        }}
        onRefresh={async () => {
          await Promise.all([onRefresh(), loadBindingState()]);
        }}
        onArchiveRoster={isGm ? handleArchiveRoster : undefined}
      />

      {/* Modal transacional de vinculação / convite / desvinculação (Fatia A & B) */}
      {isGm && heroBindingEnabled && bindingModal && (
        <HeroBindingModal
          campaignId={campaignId}
          mode={bindingModal.mode}
          playerMembers={playerMembers}
          eligibleRoster={eligibleRoster}
          initialUserId={bindingModal.initialUserId}
          initialRosterId={bindingModal.initialRosterId}
          onClose={() => setBindingModal(null)}
          onCompleted={async (msg) => {
            setFeedback(msg);
            await Promise.all([onRefresh(), loadBindingState()]);
          }}
        />
      )}

      {/* Modal GM de importação de ficha blueprint JSON com prévia/hash/idempotência */}
      {isGm && showImportBlueprint && (
        <RosterBlueprintImportModal
          campaignId={campaignId}
          onClose={() => setShowImportBlueprint(false)}
          onImported={async (receipt) => {
            setFeedback(
              receipt.idempotentReplay
                ? `"${receipt.rosterHero.name}" confirmado por replay idempotente (sem duplicar).`
                : `"${receipt.rosterHero.name}" importado no elenco pré-cadastrado (sem dono inicial).`,
            );
            await onRefresh();
          }}
        />
      )}
    </div>
  );
}
