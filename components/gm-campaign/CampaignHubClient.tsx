"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { VerifiedPrestigeAlignmentException } from "@/lib/game/alignment";
import type {
  PlayerArtifactsPayload,
} from "@/lib/game/gm-campaign/artifacts";
import type { GmCustomMapSummary } from "@/lib/game/gm-campaign/map-draft";
import { DEFAULT_THEATER_MAP_REF } from "@/lib/game/gm-campaign/map-ref";
import type { GmCampaignOverview } from "@/lib/game/gm-campaign/organizer";
import type { GmPrestigeAlignmentExceptionSummary } from "@/lib/game/gm-campaign/prestige-alignment-exception";
import {
  DEFAULT_GM_SHOP_POLICY,
  type GmCampaignSettings,
  type GmCreatureSpec,
  type GmMapRef,
  type GmShopPolicySettings,
} from "@/lib/game/gm-campaign/types";
import {
  DEFAULT_GM_PC_RESOURCE_PERMISSIONS,
  normalizeCampaignAbsencePolicy,
  normalizeMemberAbsencePreference,
  PC_AI_TACTIC_LABELS,
  PC_RESOURCE_LABELS,
  type GmCampaignAbsencePolicy,
  type GmMemberAbsencePreference,
  type GmPcTacticalPosture,
} from "@/lib/game/gm-campaign/pc-control";
import {
  ABSENCE_LOOT_POLICY_LABELS,
  ABSENCE_XP_POLICY_LABELS,
  DEFAULT_SUGGESTED_ABSENCE_REWARD_POLICY,
  normalizeCampaignAbsenceRewardPolicy,
  type GmAbsenceLootPolicy,
  type GmAbsenceXpPolicy,
  type GmCampaignAbsenceRewardPolicy,
} from "@/lib/game/gm-campaign/session-participation";
import { summarizeBuild } from "@/lib/game/build-character";
import { formatClassSummaryPt } from "@/lib/game/multiclass";
import { isInstantaneousOrExpiredEffect } from "@/lib/rules/effect-duration";
import type { CharacterBuild, HeroVitals } from "@/lib/rules/types";
import { CharacterSheet } from "@/components/sheet/CharacterSheet";
import { createCampaignHeroSheetCallbacks } from "@/lib/client/gm-hero-sheet";
import { CampaignArtifactsPanel } from "./CampaignArtifactsPanel";
import { CampaignCompanionEquipmentPanel } from "./CampaignCompanionEquipmentPanel";
import { CampaignJournalPanel } from "./CampaignJournalPanel";
import { CampaignOverviewPanel } from "./CampaignOverviewPanel";
import { ChapterOrganizer } from "./ChapterOrganizer";
import { CreatureBuilder } from "./CreatureBuilder";
import { EncounterBuilder, type SavedEncounterSummary } from "./EncounterBuilder";
import { MapLibraryPanel } from "./MapLibraryPanel";
import { MapRefPicker } from "./MapRefPicker";
import { NpcLocationPanel } from "./NpcLocationPanel";
import { safeClassName } from "./RosterHeroDetailDrawer";
import { SceneCreatorPanel } from "./SceneCreatorPanel";
import { SessionPrepPanel } from "./SessionPrepPanel";
import { WorldMapHubCard } from "./WorldMapHubCard";
import { GmApiClientError, gmFetch } from "./client-api";

interface CampaignDetail {
  id: string;
  title: string;
  description: string;
  status: "draft" | "active" | "archived";
  revision: number;
  settings: GmCampaignSettings;
  artifactsEnabled?: boolean;
  heroBindingEnabled?: boolean;
  pcTemporaryControlEnabled?: boolean;
  absentPcCopilotEnabled?: boolean;
  peerDelegationEnabled?: boolean;
  myAbsencePreference?: GmMemberAbsencePreference;
  role: "gm" | "player";
  you: string;
  privateNotes?: string;
  members: Array<{
    userId: string;
    role: "gm" | "player";
    alias: string;
    joinedAt: string;
    absencePreference?: GmMemberAbsencePreference;
    hero: {
      id: string;
      name: string;
      classId: string;
      level: number;
      revision?: number;
      vitals: HeroVitals;
      build?: CharacterBuild;
    } | null;
  }>;
  sessions: Array<{
    id: string;
    title: string;
    phase: string;
    revision: number;
    openedAt: string;
    updatedAt: string;
    closedAt: string | null;
  }>;
  invites?: Array<{
    id: string;
    maxUses: number;
    usesCount: number;
    expiresAt: string;
    revokedAt: string | null;
    createdAt: string;
  }>;
  creatures?: GmCreatureSpec[];
  encounters?: SavedEncounterSummary[];
  alignmentExceptions?: GmPrestigeAlignmentExceptionSummary[];
  myHero?: {
    id: string;
    name: string;
    classId: string;
    level: number;
    build: CharacterBuild;
    vitals: HeroVitals;
    approvedPrestigeAlignmentExceptions?: VerifiedPrestigeAlignmentException[];
  } | null;
}

type HubGroup = "table" | "story" | "prep";
type HubSection =
  | "overview"
  | "sessions"
  | "chapters"
  | "world"
  | "artifacts"
  | "journal"
  | "creatures"
  | "encounters"
  | "maps"
  | "session-prep";

function groupForSection(section: HubSection): HubGroup {
  if (section === "overview" || section === "sessions") return "table";
  if (
    section === "chapters" ||
    section === "world" ||
    section === "artifacts" ||
    section === "journal"
  ) {
    return "story";
  }
  return "prep";
}

const VALID_HUB_SECTIONS = new Set<HubSection>([
  "overview",
  "sessions",
  "chapters",
  "world",
  "artifacts",
  "journal",
  "creatures",
  "encounters",
  "maps",
  "session-prep",
]);

function resolveInitialSection(params: {
  initialSection?: string;
  initialMapId?: string;
  initialSceneId?: string;
  initialChapterId?: string;
  initialLocationId?: string;
  initialPlanId?: string;
  initialEntryId?: string;
  initialNpcId?: string;
  initialCreatureId?: string;
  initialRosterId?: string;
  initialEncounterId?: string;
}): HubSection {
  if (
    params.initialSection &&
    VALID_HUB_SECTIONS.has(params.initialSection as HubSection)
  ) {
    return params.initialSection as HubSection;
  }
  if (params.initialMapId || params.initialSceneId) return "maps";
  if (params.initialChapterId) return "chapters";
  if (params.initialNpcId || params.initialLocationId) return "world";
  if (params.initialPlanId) return "session-prep";
  if (params.initialEntryId) return "journal";
  if (params.initialCreatureId) return "creatures";
  if (params.initialEncounterId) return "encounters";
  if (params.initialRosterId) return "overview";
  return "overview";
}

export function CampaignHubClient({
  campaignId,
  wizardStudiesEnabled = false,
  initialSection,
  initialView,
  initialMapId,
  initialSceneId,
  initialChapterId,
  initialLocationId,
  initialPlanId,
  initialEntryId,
  initialNpcId,
  initialCreatureId,
  initialRosterId,
  initialEncounterId,
}: {
  campaignId: string;
  wizardStudiesEnabled?: boolean;
  initialSection?: string;
  initialView?: string;
  initialMapId?: string;
  initialSceneId?: string;
  initialChapterId?: string;
  initialLocationId?: string;
  initialPlanId?: string;
  initialEntryId?: string;
  initialNpcId?: string;
  initialCreatureId?: string;
  initialRosterId?: string;
  initialEncounterId?: string;
}) {
  const router = useRouter();
  const [detail, setDetail] = useState<CampaignDetail | null>(null);
  const [overview, setOverview] = useState<GmCampaignOverview | null>(null);
  const [organizerNotice, setOrganizerNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [section, setSection] = useState<HubSection>(() =>
    resolveInitialSection({
      initialSection,
      initialMapId,
      initialSceneId,
      initialChapterId,
      initialLocationId,
      initialPlanId,
      initialEntryId,
      initialNpcId,
      initialCreatureId,
      initialRosterId,
      initialEncounterId,
    }),
  );
  const [focusedCreatureId, setFocusedCreatureId] = useState<string | undefined>(
    initialCreatureId,
  );
  const [focusedNpcId, setFocusedNpcId] = useState<string | undefined>(initialNpcId);
  const [mapsSubView, setMapsSubView] = useState<"maps" | "scenes">(() =>
    initialView === "scenes" || Boolean(initialSceneId) ? "scenes" : "maps",
  );
  const initialRouteKey = `${initialSection ?? ""}|${initialView ?? ""}|${initialMapId ?? ""}|${initialSceneId ?? ""}|${initialChapterId ?? ""}|${initialLocationId ?? ""}|${initialPlanId ?? ""}|${initialEntryId ?? ""}|${initialNpcId ?? ""}|${initialCreatureId ?? ""}|${initialRosterId ?? ""}|${initialEncounterId ?? ""}`;
  const [prevInitialRouteKey, setPrevInitialRouteKey] = useState(initialRouteKey);
  if (initialRouteKey !== prevInitialRouteKey) {
    setPrevInitialRouteKey(initialRouteKey);
    if (
      initialSection ||
      initialView ||
      initialMapId ||
      initialSceneId ||
      initialChapterId ||
      initialLocationId ||
      initialPlanId ||
      initialEntryId ||
      initialNpcId ||
      initialCreatureId ||
      initialRosterId ||
      initialEncounterId
    ) {
      setSection(
        resolveInitialSection({
          initialSection,
          initialMapId,
          initialSceneId,
          initialChapterId,
          initialLocationId,
          initialPlanId,
          initialEntryId,
          initialNpcId,
          initialCreatureId,
          initialRosterId,
          initialEncounterId,
        }),
      );
      if (initialView === "scenes" || initialSceneId) {
        setMapsSubView("scenes");
      } else if (initialMapId) {
        setMapsSubView("maps");
      }
      if (initialCreatureId) {
        setFocusedCreatureId(initialCreatureId);
      }
      if (initialNpcId) {
        setFocusedNpcId(initialNpcId);
      }
    }
  }
  const [customMaps, setCustomMaps] = useState<GmCustomMapSummary[]>([]);
  const [journalInitialSubView, setJournalInitialSubView] = useState<"entries" | "import">(
    "entries",
  );
  const [inviteLink, setInviteLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [sessionTitle, setSessionTitle] = useState("");
  const [sessionMapRef, setSessionMapRef] = useState<GmMapRef>(DEFAULT_THEATER_MAP_REF);
  const [openingParticipation, setOpeningParticipation] = useState<
    Record<string, "available" | "absent_excluded" | "absent_covered_gm" | "absent_covered_ai">
  >({});
  const [busy, setBusy] = useState(false);
  const [shopNotice, setShopNotice] = useState<string | null>(null);
  const [combatSettingsNotice, setCombatSettingsNotice] = useState<string | null>(null);
  const [playerArtifacts, setPlayerArtifacts] = useState<PlayerArtifactsPayload | null>(null);
  const [showMySheet, setShowMySheet] = useState(false);

  const loadPlayerArtifacts = useCallback(async () => {
    try {
      const data = await gmFetch<PlayerArtifactsPayload>(`/api/mesa/${campaignId}/artifacts`);
      if (data.viewerRole === "player") {
        setPlayerArtifacts(data);
      }
    } catch {
      setPlayerArtifacts(null);
    }
  }, [campaignId]);

  useEffect(() => {
    if (detail?.role !== "player" || detail.artifactsEnabled === false) return;
    let active = true;
    gmFetch<PlayerArtifactsPayload>(`/api/mesa/${campaignId}/artifacts`)
      .then((data) => {
        if (active && data.viewerRole === "player") {
          setPlayerArtifacts(data);
        }
      })
      .catch(() => {
        if (active) setPlayerArtifacts(null);
      });
    return () => {
      active = false;
    };
  }, [campaignId, detail?.role, detail?.artifactsEnabled]);

  async function handleSaveCombatSettings(patch: Partial<GmCampaignSettings>) {
    if (!detail) return;
    setBusy(true);
    setCombatSettingsNotice(null);
    setError(null);
    try {
      await gmFetch(`/api/mesa/${campaignId}`, {
        method: "PATCH",
        json: {
          settings: {
            ...detail.settings,
            ...patch,
          },
        },
      });
      await load();
      setCombatSettingsNotice("Configurações de combate atualizadas.");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Falha ao salvar configurações de combate.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveShopPolicy(nextPolicy: GmShopPolicySettings) {
    if (!detail) return;
    setBusy(true);
    setShopNotice(null);
    setError(null);
    try {
      await gmFetch(`/api/mesa/${campaignId}`, {
        method: "PATCH",
        json: {
          settings: {
            ...detail.settings,
            shopPolicy: nextPolicy,
          },
        },
      });
      await load();
      setShopNotice(`Política de loja atualizada (${nextPolicy.settlementLabel ?? "Customizada"}).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao salvar política de loja.");
    } finally {
      setBusy(false);
    }
  }

  const loadOverview = useCallback(async () => {
    try {
      const ov = await gmFetch<GmCampaignOverview>(`/api/mesa/${campaignId}/overview`);
      setOverview(ov);
      setOrganizerNotice(null);
    } catch (err) {
      if (err instanceof GmApiClientError && err.status === 503) {
        setOrganizerNotice(err.message);
        setOverview(null);
        setSection((cur) => (cur === "overview" ? "sessions" : cur));
      }
    }
    if (detail?.role === "gm") {
      gmFetch<GmCustomMapSummary[]>(`/api/mesa/${campaignId}/maps`)
        .then((list) => {
          if (Array.isArray(list)) setCustomMaps(list);
        })
        .catch(() => undefined);
    }
  }, [campaignId, detail?.role]);

  const load = useCallback(async () => {
    let loadedRole: "gm" | "player" | null = null;
    try {
      const data = await gmFetch<CampaignDetail>(`/api/mesa/${campaignId}`);
      setDetail(data);
      loadedRole = data.role;
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao carregar campanha.");
    } finally {
      setLoading(false);
    }
    try {
      const ov = await gmFetch<GmCampaignOverview>(`/api/mesa/${campaignId}/overview`);
      setOverview(ov);
      setOrganizerNotice(null);
    } catch (err) {
      if (err instanceof GmApiClientError && err.status === 503) {
        setOrganizerNotice(err.message);
        setOverview(null);
        setSection((cur) => (cur === "overview" ? "sessions" : cur));
      }
    }
    if (loadedRole === "gm") {
      gmFetch<GmCustomMapSummary[]>(`/api/mesa/${campaignId}/maps`)
        .then((list) => {
          if (Array.isArray(list)) setCustomMaps(list);
        })
        .catch(() => undefined);
    }
  }, [campaignId]);

  useEffect(() => {
    let active = true;
    Promise.allSettled([
      gmFetch<CampaignDetail>(`/api/mesa/${campaignId}`),
      gmFetch<GmCampaignOverview>(`/api/mesa/${campaignId}/overview`),
    ])
      .then(([detailRes, overviewRes]) => {
        if (!active) return;
        if (detailRes.status === "fulfilled") {
          setDetail(detailRes.value);
          setError(null);
          if (detailRes.value.role === "gm") {
            gmFetch<GmCustomMapSummary[]>(`/api/mesa/${campaignId}/maps`)
              .then((list) => {
                if (active && Array.isArray(list)) setCustomMaps(list);
              })
              .catch(() => undefined);
          }
        } else {
          setError(
            detailRes.reason instanceof Error
              ? detailRes.reason.message
              : "Falha ao carregar campanha.",
          );
        }
        if (overviewRes.status === "fulfilled") {
          setOverview(overviewRes.value);
          setOrganizerNotice(null);
        } else if (
          overviewRes.reason instanceof GmApiClientError &&
          overviewRes.reason.status === 503
        ) {
          setOrganizerNotice(overviewRes.reason.message);
          setSection((cur) => (cur === "overview" ? "sessions" : cur));
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [campaignId]);

  async function handleCreateInvite() {
    setBusy(true);
    setError(null);
    try {
      const res = await gmFetch<{ token: string }>(`/api/mesa/${campaignId}/invites`, {
        method: "POST",
        json: { expiresInHours: 72, maxUses: 6 },
      });
      const url = `${window.location.origin}/mesa/convite/${res.token}`;
      setInviteLink(url);
      setCopied(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao gerar convite.");
    } finally {
      setBusy(false);
    }
  }

  async function handleRevokeInvite(inviteId: string) {
    try {
      await gmFetch(`/api/mesa/${campaignId}/invites`, {
        method: "DELETE",
        json: { inviteId },
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao revogar convite.");
    }
  }

  async function handleOpenSession(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const initialParticipation = (detail?.members ?? [])
        .filter((m) => m.role === "player" && m.hero)
        .map((m) => {
          const heroId = m.hero!.id;
          const choice = openingParticipation[heroId] ?? "available";
          if (choice === "absent_excluded") {
            return {
              heroId,
              mode: "absent_excluded" as const,
              reason: "Ausência total registrada na abertura da sessão",
            };
          }
          if (choice === "absent_covered_gm" || choice === "absent_covered_ai") {
            const pref = normalizeMemberAbsencePreference(m.absencePreference);
            return {
              heroId,
              mode: "absent_covered" as const,
              coverage: {
                controller:
                  choice === "absent_covered_gm"
                    ? ("gm_manual" as const)
                    : ("game_ai" as const),
                aiTactic: pref.preferredAiTactic,
                allowedResources: { ...DEFAULT_GM_PC_RESOURCE_PERMISSIONS },
              },
              reason: "Ausência total com cobertura autorizada na abertura da sessão",
            };
          }
          return { heroId, mode: "available" as const, reason: "" };
        });
      const res = await gmFetch<{ sessionId: string }>(`/api/mesa/${campaignId}/sessoes`, {
        method: "POST",
        json: {
          title: sessionTitle.trim() || undefined,
          mapRef: sessionMapRef,
          ...(initialParticipation.some((p) => p.mode !== "available")
            ? { initialParticipation }
            : {}),
        },
      });
      router.push(`/mesa/${campaignId}/sessao/${res.sessionId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao abrir sessão.");
      setBusy(false);
    }
  }

  async function handleToggleArchive() {
    if (!detail) return;
    setBusy(true);
    try {
      await gmFetch(`/api/mesa/${campaignId}`, {
        method: "PATCH",
        json: {
          status: detail.status === "archived" ? "active" : "archived",
          expectedRevision: detail.revision,
        },
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao atualizar status.");
    } finally {
      setBusy(false);
    }
  }

  const partyBuilds: CharacterBuild[] = useMemo(() => {
    if (!detail) return [];
    const joined = detail.members
      .filter((m) => m.hero)
      .map(
        (m) =>
          m.hero!.build ?? {
            id: m.hero!.id,
            name: m.hero!.name,
            raceId: "human",
            classId: m.hero!.classId,
            level: m.hero!.level,
            alignment: "N" as const,
            baseScores: { str: 12, dex: 12, con: 12, int: 10, wis: 10, cha: 10 },
            skillRanks: {},
            feats: [],
            weaponId: "longsword",
            armorId: null,
            shieldId: null,
            spells: [],
            xp: 0,
          },
      );
    const linkedIds = new Set(joined.map((b) => b.id));
    const preRegistered = (overview?.roster ?? [])
      .filter((r) => !r.linkedHeroId || !linkedIds.has(r.linkedHeroId))
      .map((r) => r.build);
    return [...joined, ...preRegistered];
  }, [detail, overview]);

  const handleWorldCountsSynced = useCallback(
    (counts: { npcs: number; locations: number }) => {
      setOverview((prev) => {
        if (!prev) return prev;
        if (
          prev.counts.npcs === counts.npcs &&
          prev.counts.locations === counts.locations
        ) {
          return prev;
        }
        return {
          ...prev,
          counts: {
            ...prev.counts,
            npcs: counts.npcs,
            locations: counts.locations,
          },
        };
      });
    },
    [],
  );

  if (loading) {
    return (
      <main className="mx-auto max-w-6xl px-4 py-12 text-sm text-[#b9a48a]">
        Carregando campanha...
      </main>
    );
  }

  if (!detail) {
    return (
      <main className="mx-auto max-w-3xl space-y-4 px-4 py-12">
        <p className="text-sm text-red-300">{error ?? "Campanha indisponível."}</p>
        <Link href="/mesa" className="text-sm text-[#d4a054] hover:underline">
          ← Voltar às campanhas
        </Link>
      </main>
    );
  }

  const isGm = detail.role === "gm";
  const effectiveSection: HubSection =
    !isGm &&
    (section === "artifacts" ||
      section === "creatures" ||
      section === "encounters" ||
      section === "maps" ||
      section === "session-prep")
      ? overview
        ? "overview"
        : "sessions"
      : section;
  const activeGroup = groupForSection(effectiveSection);

  const primaryGroups: ReadonlyArray<readonly [HubGroup, string]> = isGm
    ? [
        ["table", "Mesa & Visão Geral"],
        ["story", "História & Mundo"],
        ["prep", "Tático & Preparo"],
      ]
    : [
        ["table", "Mesa & Visão Geral"],
        ["story", "História & Mundo"],
      ];

  const groupItems: Record<
    HubGroup,
    Array<{ id: HubSection; label: string; count?: number; gmOnly?: boolean }>
  > = {
    table: [
      { id: "overview", label: "Visão geral" },
      { id: "sessions", label: "Sessões & Grupo", count: detail.sessions.length },
    ],
    story: [
      { id: "chapters", label: "História e capítulos", count: overview?.counts.chapters },
      {
        id: "world",
        label: "NPCs e locais",
        count:
          overview !== null ? overview.counts.npcs + overview.counts.locations : undefined,
      },
      ...(detail.artifactsEnabled !== false
        ? [{ id: "artifacts" as const, label: "Artefatos", gmOnly: true }]
        : []),
      { id: "journal", label: "Diário e arquivos", count: overview?.counts.entries },
    ],
    prep: [
      {
        id: "creatures",
        label: "Vilões & Monstros",
        count: detail.creatures?.length ?? 0,
        gmOnly: true,
      },
      {
        id: "encounters",
        label: "Encontros & Ensaio",
        count: detail.encounters?.length ?? 0,
        gmOnly: true,
      },
      { id: "maps", label: "Mapas e Cenas", gmOnly: true },
      { id: "session-prep", label: "Preparar sessões", gmOnly: true },
    ],
  };

  const visibleSubItems = groupItems[activeGroup].filter((item) => !item.gmOnly || isGm);

  function selectGroup(group: HubGroup) {
    const first = groupItems[group].find((item) => !item.gmOnly || isGm);
    if (first) setSection(first.id);
  }

  function handlePrimaryTabKeyDown(
    e: React.KeyboardEvent<HTMLButtonElement>,
    idx: number,
  ) {
    if (
      e.key !== "ArrowRight" &&
      e.key !== "ArrowLeft" &&
      e.key !== "Home" &&
      e.key !== "End"
    ) {
      return;
    }
    e.preventDefault();
    let nextIdx = idx;
    if (e.key === "ArrowRight") nextIdx = (idx + 1) % primaryGroups.length;
    else if (e.key === "ArrowLeft")
      nextIdx = (idx - 1 + primaryGroups.length) % primaryGroups.length;
    else if (e.key === "Home") nextIdx = 0;
    else if (e.key === "End") nextIdx = primaryGroups.length - 1;
    const nextGroup = primaryGroups[nextIdx]?.[0];
    if (nextGroup) {
      selectGroup(nextGroup);
      const nextEl = document.getElementById(`campaign-group-tab-${nextGroup}`);
      nextEl?.focus();
    }
  }

  function handleSubTabKeyDown(
    e: React.KeyboardEvent<HTMLButtonElement>,
    idx: number,
  ) {
    if (
      e.key !== "ArrowRight" &&
      e.key !== "ArrowLeft" &&
      e.key !== "Home" &&
      e.key !== "End"
    ) {
      return;
    }
    e.preventDefault();
    let nextIdx = idx;
    if (e.key === "ArrowRight") nextIdx = (idx + 1) % visibleSubItems.length;
    else if (e.key === "ArrowLeft")
      nextIdx = (idx - 1 + visibleSubItems.length) % visibleSubItems.length;
    else if (e.key === "Home") nextIdx = 0;
    else if (e.key === "End") nextIdx = visibleSubItems.length - 1;
    const nextItem = visibleSubItems[nextIdx];
    if (nextItem) {
      if (nextItem.id === "journal") setJournalInitialSubView("entries");
      setSection(nextItem.id);
      const nextEl = document.getElementById(`campaign-sub-tab-${nextItem.id}`);
      nextEl?.focus();
    }
  }

  function handleNavigateFromOverview(
    target:
      | "sessions"
      | "chapters"
      | "world"
      | "journal"
      | "import"
      | "encounters"
      | "creatures",
  ) {
    if (target === "import") {
      setJournalInitialSubView("import");
      setSection("journal");
      return;
    }
    if (target === "journal") {
      setJournalInitialSubView("entries");
    }
    setSection(target);
  }

  return (
    <main className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1.5">
          <Link
            href="/mesa"
            className="text-xs uppercase tracking-[0.2em] text-[#b9a48a] hover:text-[#d4a054]"
          >
            ← Minhas campanhas
          </Link>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-semibold text-[#f3e6d0] sm:text-3xl">{detail.title}</h1>
            <span className="rounded-full bg-[#d4a054]/20 px-2.5 py-0.5 text-xs font-medium text-[#f0c36a]">
              {isGm ? "Mestre" : "Jogador"}
            </span>
            {detail.status === "archived" && (
              <span className="rounded-full bg-stone-800 px-2.5 py-0.5 text-xs text-stone-300">
                Arquivada
              </span>
            )}
          </div>
          {detail.description && (
            <p className="max-w-3xl text-sm text-[#b9a48a]">{detail.description}</p>
          )}
        </div>
        {isGm && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleToggleArchive()}
            className="rounded-lg border border-[#3a2a1c] px-3 py-1.5 text-xs text-[#b9a48a] hover:border-[#d4a054]"
          >
            {detail.status === "archived" ? "Desarquivar" : "Arquivar campanha"}
          </button>
        )}
      </div>

      {error && (
        <div className="rounded-xl border border-red-700/60 bg-red-950/40 px-4 py-3 text-sm text-red-200">
          {error}
        </div>
      )}

      {organizerNotice && (
        <div className="rounded-xl border border-amber-700/60 bg-amber-950/35 px-4 py-2.5 text-xs text-amber-200">
          {organizerNotice} As abas de Sessões, Vilões e Encontros seguem funcionando normalmente.
        </div>
      )}

      {/* Navegação em abas hierárquicas (abas principais conectadas + sub-abas com indicador) */}
      <nav aria-label="Navegação da campanha" className="w-full">
        <div
          role="tablist"
          aria-label="Áreas da campanha"
          className="flex flex-wrap items-end gap-1 border-b border-[#3a2a1c] px-0.5"
        >
          {primaryGroups.map(([groupId, label], idx) => {
            const isSelected = activeGroup === groupId;
            return (
              <button
                key={groupId}
                id={`campaign-group-tab-${groupId}`}
                type="button"
                role="tab"
                aria-selected={isSelected}
                tabIndex={isSelected ? 0 : -1}
                onClick={() => selectGroup(groupId)}
                onKeyDown={(e) => handlePrimaryTabKeyDown(e, idx)}
                className={`relative -mb-px shrink-0 whitespace-nowrap rounded-t-xl border px-2.5 py-2 text-[11px] font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#d4a054]/75 sm:px-4 sm:py-2.5 sm:text-sm ${
                  isSelected
                    ? "border-[#3a2a1c] border-t-2 border-t-[#c45c26] border-b-[#1c140f] bg-[#1c140f] text-[#f0c36a]"
                    : "border-transparent bg-transparent text-[#b9a48a] hover:bg-[#1a120e]/70 hover:text-[#f3e6d0]"
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>

        <div
          role="tablist"
          aria-label="Seções da área selecionada"
          className="flex flex-wrap items-center gap-x-1 gap-y-1 rounded-b-xl border-x border-b border-[#3a2a1c] bg-[#1c140f] px-2.5 sm:px-4"
        >
          {visibleSubItems.map((item, idx) => {
            const isSelected = effectiveSection === item.id;
            return (
              <button
                key={item.id}
                id={`campaign-sub-tab-${item.id}`}
                type="button"
                role="tab"
                aria-selected={isSelected}
                tabIndex={isSelected ? 0 : -1}
                onClick={() => {
                  if (item.id === "journal") setJournalInitialSubView("entries");
                  setSection(item.id);
                }}
                onKeyDown={(e) => handleSubTabKeyDown(e, idx)}
                className={`-mb-px inline-flex items-center gap-1.5 border-b-2 px-3 py-2.5 text-xs font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#d4a054]/75 sm:text-[13px] ${
                  isSelected
                    ? "border-[#c45c26] text-[#f0c36a]"
                    : "border-transparent text-[#b9a48a] hover:border-[#4b3726] hover:text-[#f3e6d0]"
                }`}
              >
                <span>{item.label}</span>
                {item.count !== undefined && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums ${
                      isSelected
                        ? "bg-[#c45c26]/25 text-[#f0c36a]"
                        : "bg-[#2a1d15] text-[#a58e74]"
                    }`}
                  >
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
          {wizardStudiesEnabled && detail.status !== "archived" && (
            <Link
              href={`/mesa/${detail.id}/grimorio-estudos`}
              className="my-1.5 inline-flex items-center gap-1 rounded-lg border border-[#d4a054]/50 bg-[#261b13] px-3 py-1 text-xs font-semibold text-[#f0c36a] transition hover:border-[#d4a054] hover:bg-[#312217] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d4a054]/75"
            >
              Grimório físico · Estudos →
            </Link>
          )}
          {isGm && detail.status !== "archived" && (activeGroup === "table" || activeGroup === "prep") && (
            <Link
              href={`/mesa/${detail.id}/acampamento`}
              className="my-1.5 inline-flex items-center gap-1 rounded-lg border border-[#d4a054]/50 bg-[#261b13] px-3 py-1 text-xs font-semibold text-[#f0c36a] transition hover:border-[#d4a054] hover:bg-[#312217] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d4a054]/75 sm:ml-auto"
            >
              Mesa 3D · Ensaio de ambientação →
            </Link>
          )}
          {activeGroup === "story" && (
            <Link
              href={`/mesa/${detail.id}/mundo`}
              className="my-1.5 inline-flex items-center gap-1 rounded-lg border border-[#d4a054]/50 bg-[#261b13] px-3 py-1 text-xs font-semibold text-[#f0c36a] transition hover:border-[#d4a054] hover:bg-[#312217] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d4a054]/75 sm:ml-auto"
            >
              Mapa-múndi →
            </Link>
          )}
        </div>
      </nav>

      {/* VISÃO GERAL */}
      {effectiveSection === "overview" && overview && (
        <CampaignOverviewPanel
          campaignId={detail.id}
          isGm={isGm}
          heroBindingEnabled={detail.heroBindingEnabled === true}
          alignmentExceptions={detail.alignmentExceptions}
          overview={overview}
          joinedMembers={detail.members}
          initialRosterId={initialRosterId}
          onRefresh={load}
          onNavigate={handleNavigateFromOverview}
        />
      )}

      {/* SESSÕES & GRUPO (preservada) */}
      {effectiveSection === "sessions" && (
        <div className="grid gap-6 lg:grid-cols-2">
          {/* Sessões */}
          <section className="min-w-0 space-y-4 rounded-2xl border border-[#3a2a1c] bg-[#221812] p-5">
            <h2 className="text-lg font-semibold text-[#f0c36a]">Sessões da Mesa</h2>
            {isGm && detail.status !== "archived" && (
              <form
                onSubmit={handleOpenSession}
                className="space-y-3 rounded-xl border border-[#3a2a1c] bg-[#18110d] p-4"
              >
                <p className="text-xs font-medium text-[#d4a054]">Abrir nova sessão ao vivo</p>
                <input
                  value={sessionTitle}
                  onChange={(e) => setSessionTitle(e.target.value)}
                  placeholder="Ex.: Sessão 01 · Prólogo ou Improviso"
                  className="w-full rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 py-2 text-xs text-[#f3e6d0]"
                />
                <MapRefPicker
                  value={sessionMapRef}
                  onChange={setSessionMapRef}
                  customMaps={customMaps}
                  allowTheater={true}
                  disabled={busy}
                  compact={true}
                  label="Espaço inicial (opcional — pode trocar a qualquer momento na mesa)"
                />
                {detail.members.some((m) => m.role === "player" && m.hero) && (
                  <div className="space-y-1.5 rounded-lg border border-[#3a2a1c] bg-[#140f0c] p-3 text-[11px]">
                    <p className="font-semibold text-[#d4a054]">
                      Participação inicial do grupo (preserva o roster da campanha)
                    </p>
                    {detail.members
                      .filter((m) => m.role === "player" && m.hero)
                      .map((m) => {
                        const heroId = m.hero!.id;
                        const absPolicy = normalizeCampaignAbsencePolicy(
                          detail.settings.absenceControlPolicy,
                        );
                        const pref = normalizeMemberAbsencePreference(m.absencePreference);
                        const canManual =
                          detail.pcTemporaryControlEnabled === true &&
                          absPolicy.allowTemporaryControl &&
                          absPolicy.allowGmManual &&
                          pref.allowGmManual;
                        const canAi =
                          detail.pcTemporaryControlEnabled === true &&
                          absPolicy.allowTemporaryControl &&
                          absPolicy.allowLocalAi &&
                          pref.allowLocalAi;
                        return (
                          <div
                            key={heroId}
                            className="flex flex-wrap items-center justify-between gap-2"
                          >
                            <span className="text-[#e6d7be]">
                              <strong>{m.hero!.name}</strong>{" "}
                              <span className="text-[#8f7b65]">({m.alias})</span>
                            </span>
                            <select
                              aria-label={`Participação inicial de ${m.hero!.name}`}
                              value={openingParticipation[heroId] ?? "available"}
                              onChange={(e) =>
                                setOpeningParticipation((prev) => ({
                                  ...prev,
                                  [heroId]: e.target.value as
                                    | "available"
                                    | "absent_excluded"
                                    | "absent_covered_gm"
                                    | "absent_covered_ai",
                                }))
                              }
                              className="w-full min-w-0 max-w-full rounded border border-[#3a2a1c] bg-[#1d140f] px-2 py-1 text-[11px] text-[#f3e6d0] sm:w-auto"
                            >
                              <option value="available">Disponível na sessão</option>
                              <option value="absent_excluded">
                                Fora da sessão (seguir sem)
                              </option>
                              <option value="absent_covered_gm" disabled={!canManual}>
                                Cobertura autorizada · Mestre
                                {!canManual ? " (sem opt-in)" : ""}
                              </option>
                              <option value="absent_covered_ai" disabled={!canAi}>
                                Cobertura autorizada · IA local
                                {!canAi ? " (sem opt-in)" : ""}
                              </option>
                            </select>
                          </div>
                        );
                      })}
                  </div>
                )}
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full rounded-lg bg-[#c45c26] px-4 py-2 text-sm font-medium text-white hover:bg-[#d9692f] disabled:opacity-50"
                >
                  {busy ? "Abrindo..." : "Abrir sessão ao vivo"}
                </button>
              </form>
            )}

            <div className="space-y-2">
              {detail.sessions.length === 0 ? (
                <p className="text-xs text-[#8f7b65]">Nenhuma sessão aberta ainda.</p>
              ) : (
                detail.sessions.map((s) => (
                  <div
                    key={s.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#3a2a1c] bg-[#18110d] p-3"
                  >
                    <div>
                      <p className="text-sm font-medium text-[#f3e6d0]">{s.title}</p>
                      <p className="text-[11px] text-[#8f7b65]">
                        Fase: {s.phase} · Rev. {s.revision}
                      </p>
                    </div>
                    <Link
                      href={`/mesa/${detail.id}/sessao/${s.id}`}
                      className="rounded-lg bg-[#c45c26] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#d9692f]"
                    >
                      {s.closedAt ? "Ver histórico" : "Entrar na mesa"}
                    </Link>
                  </div>
                ))
              )}
            </div>
          </section>

          {/* Grupo e Convites */}
          <section className="min-w-0 space-y-4 rounded-2xl border border-[#3a2a1c] bg-[#221812] p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-semibold text-[#f0c36a]">
                Grupo ({detail.members.length})
              </h2>
              {isGm && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleCreateInvite()}
                  className="rounded-lg border border-[#d4a054]/60 px-3 py-1.5 text-xs font-medium text-[#f0c36a] hover:bg-[#d4a054]/10"
                >
                  + Gerar link de convite
                </button>
              )}
            </div>

            {inviteLink && (
              <div className="space-y-2 rounded-xl border border-emerald-700/50 bg-emerald-950/30 p-3 text-xs">
                <p className="font-medium text-emerald-200">
                  Link de convite gerado (envie para seus jogadores):
                </p>
                <div className="flex gap-2">
                  <input
                    readOnly
                    value={inviteLink}
                    className="min-w-0 flex-1 rounded bg-[#140f0c] px-2.5 py-1.5 text-[11px] text-[#f3e6d0]"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard.writeText(inviteLink);
                      setCopied(true);
                    }}
                    className="rounded bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white"
                  >
                    {copied ? "Copiado!" : "Copiar"}
                  </button>
                </div>
              </div>
            )}

            <div className="space-y-2">
              {detail.members.map((m) => (
                <div
                  key={m.userId}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#3a2a1c] bg-[#18110d] p-3"
                >
                  <div>
                    <p className="text-sm font-medium text-[#f3e6d0]">
                      {m.alias}{" "}
                      <span className="text-xs text-[#8f7b65]">
                        ({m.role === "gm" ? "Mestre" : "Jogador"})
                      </span>
                    </p>
                    {m.hero ? (
                      <p className="text-xs text-[#b9a48a]">
                        {m.hero.name} ·{" "}
                        {m.hero.build
                          ? formatClassSummaryPt(m.hero.build)
                          : `${safeClassName(m.hero.classId)} ${m.hero.level}`}{" "}
                        · PV{" "}
                        <strong className="text-emerald-300">
                          {m.hero.vitals.currentHp}/{m.hero.vitals.maxHpSnapshot ?? "?"}
                        </strong>
                        {m.hero.vitals.conditions.length > 0 && (
                          <span className="ml-1 text-amber-300">
                            · {m.hero.vitals.conditions.join(", ")}
                          </span>
                        )}
                      </p>
                    ) : (
                      <p className="text-xs text-[#8f7b65]">
                        {m.role === "gm" ? "Direção da mesa (sem herói)" : "Sem herói vinculado"}
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {isGm && detail.invites && detail.invites.length > 0 && (
              <div className="space-y-1.5 border-t border-[#3a2a1c] pt-3">
                <p className="text-xs font-medium text-[#8f7b65]">Convites recentes</p>
                {detail.invites.map((inv) => (
                  <div
                    key={inv.id}
                    className="flex items-center justify-between text-[11px] text-[#b9a48a]"
                  >
                    <span>
                      Usos {inv.usesCount}/{inv.maxUses} ·{" "}
                      {inv.revokedAt
                        ? "Revogado"
                        : `Expira ${new Date(inv.expiresAt).toLocaleDateString("pt-BR")}`}
                    </span>
                    {!inv.revokedAt && (
                      <button
                        type="button"
                        onClick={() => void handleRevokeInvite(inv.id)}
                        className="text-red-300 hover:underline"
                      >
                        Revogar
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Política de Participação e Ausência (Mestre + Opt-in individual do Jogador) */}
          <section className="min-w-0 space-y-3 rounded-2xl border border-[#3a2a1c] bg-[#221812] p-5 lg:col-span-2">
            {(() => {
              const absPolicy = normalizeCampaignAbsencePolicy(
                detail.settings.absenceControlPolicy,
              );
              const rewardPolicy = normalizeCampaignAbsenceRewardPolicy(
                detail.settings.absenceRewardPolicy,
              );
              const myPref = normalizeMemberAbsencePreference(detail.myAbsencePreference);

              async function saveCampaignRewardPolicy(
                nextRewardPolicy: GmCampaignAbsenceRewardPolicy,
              ) {
                if (!detail) return;
                setBusy(true);
                setError(null);
                try {
                  await gmFetch(`/api/mesa/${detail.id}`, {
                    method: "PATCH",
                    json: {
                      settings: {
                        ...detail.settings,
                        absenceRewardPolicy: nextRewardPolicy,
                      },
                      expectedRevision: detail.revision,
                    },
                  });
                  await load();
                } catch (err) {
                  setError(
                    err instanceof Error
                      ? err.message
                      : "Falha ao salvar política de recompensas para ausentes.",
                  );
                } finally {
                  setBusy(false);
                }
              }

              async function saveCampaignAbsencePolicy(nextPolicy: GmCampaignAbsencePolicy) {
                if (!detail) return;
                setBusy(true);
                setError(null);
                try {
                  await gmFetch(`/api/mesa/${detail.id}`, {
                    method: "PATCH",
                    json: {
                      settings: { ...detail.settings, absenceControlPolicy: nextPolicy },
                      expectedRevision: detail.revision,
                    },
                  });
                  await load();
                } catch (err) {
                  setError(
                    err instanceof Error ? err.message : "Falha ao salvar política de ausência.",
                  );
                } finally {
                  setBusy(false);
                }
              }

              async function saveMyAbsencePref(nextPref: GmMemberAbsencePreference) {
                if (!detail) return;
                setBusy(true);
                setError(null);
                try {
                  await gmFetch(`/api/mesa/${detail.id}/absence-preference`, {
                    method: "PATCH",
                    json: {
                      allowGmManual: nextPref.allowGmManual,
                      allowLocalAi: nextPref.allowLocalAi,
                      allowExternalCopilot: Boolean(nextPref.allowExternalCopilot),
                      resources: nextPref.resources,
                      preferredAiTactic: nextPref.preferredAiTactic,
                    },
                  });
                  await load();
                } catch (err) {
                  setError(
                    err instanceof Error ? err.message : "Falha ao salvar sua preferência.",
                  );
                } finally {
                  setBusy(false);
                }
              }

              return (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-base font-semibold text-[#f0c36a]">
                        Controle Temporário em Caso de Ausência
                      </h2>
                      <p className="text-xs text-[#b9a48a]">
                        A ausência nunca ativa controle sozinha: exige política ativa da campanha,
                        autorização explícita do jogador dono e presença comprovadamente ausente na
                        sessão. A posse da ficha nunca muda.
                      </p>
                    </div>
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                        absPolicy.allowTemporaryControl
                          ? "border-emerald-700/60 bg-emerald-950/40 text-emerald-200"
                          : "border-[#3a2a1c] bg-[#18110d] text-[#b9a48a]"
                      }`}
                    >
                      {absPolicy.allowTemporaryControl
                        ? "Permitido com opt-in do jogador"
                        : "Desativado (somente Pular turno / Pausar)"}
                    </span>
                  </div>

                  {isGm && (
                    <div className="space-y-2.5 rounded-xl border border-[#3a2a1c] bg-[#18110d] p-4 text-xs">
                      <p className="font-semibold text-[#d4a054]">Política da campanha (Mestre)</p>
                      <div className="flex flex-wrap gap-4 text-[#e6d7be]">
                        <label className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            disabled={busy}
                            checked={absPolicy.allowTemporaryControl}
                            onChange={(e) =>
                              void saveCampaignAbsencePolicy({
                                ...absPolicy,
                                allowTemporaryControl: e.target.checked,
                              })
                            }
                            className="accent-[#c45c26]"
                          />
                          Permitir controle temporário de PC ausente
                        </label>
                        <label className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            disabled={busy || !absPolicy.allowTemporaryControl}
                            checked={absPolicy.allowGmManual}
                            onChange={(e) =>
                              void saveCampaignAbsencePolicy({
                                ...absPolicy,
                                allowGmManual: e.target.checked,
                              })
                            }
                            className="accent-[#c45c26]"
                          />
                          Permitir Manual — Mestre
                        </label>
                        <label className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            disabled={busy || !absPolicy.allowTemporaryControl}
                            checked={absPolicy.allowLocalAi}
                            onChange={(e) =>
                              void saveCampaignAbsencePolicy({
                                ...absPolicy,
                                allowLocalAi: e.target.checked,
                              })
                            }
                            className="accent-[#c45c26]"
                          />
                          Permitir Automático — IA local
                        </label>
                        {detail.absentPcCopilotEnabled && (
                          <label className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              disabled={busy || !absPolicy.allowTemporaryControl}
                              checked={absPolicy.allowExternalCopilot}
                              onChange={(e) =>
                                void saveCampaignAbsencePolicy({
                                  ...absPolicy,
                                  allowExternalCopilot: e.target.checked,
                                })
                              }
                              className="accent-[#c45c26]"
                            />
                            Permitir Copiloto MCP (1 turno por concessão)
                          </label>
                        )}
                      </div>
                      <p className="text-[11px] text-[#8f7b65]">
                        Para testar encontros sozinho, use{" "}
                        <strong>Encontros &amp; Ensaio (Simulação isolada)</strong>.
                      </p>
                      {detail.members.filter((m) => m.role === "player").length > 0 && (
                        <div className="space-y-1 border-t border-[#2c2017] pt-2 text-[11px] text-[#b9a48a]">
                          <p className="font-medium text-[#d4a054]">Preferências dos jogadores:</p>
                          {detail.members
                            .filter((m) => m.role === "player")
                            .map((m) => {
                              const p = normalizeMemberAbsencePreference(m.absencePreference);
                              return (
                                <p key={m.userId}>
                                  <strong className="text-[#f3e6d0]">{m.alias}:</strong>{" "}
                                  {p.allowGmManual ? "Manual OK" : "Manual bloqueado"} ·{" "}
                                  {p.allowLocalAi ? "IA local OK" : "IA bloqueada"}
                                  {detail.absentPcCopilotEnabled
                                    ? ` · ${p.allowExternalCopilot ? "Copiloto MCP OK" : "Copiloto MCP bloqueado"}`
                                    : ""}
                                </p>
                              );
                            })}
                        </div>
                      )}

                      <div className="space-y-2 border-t border-[#2c2017] pt-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="font-semibold text-[#d4a054]">
                            Política de Recompensas para Ausentes (XP &amp; Espólio)
                          </p>
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] ${
                              rewardPolicy
                                ? "border-emerald-700/60 bg-emerald-950/35 text-emerald-200"
                                : "border-amber-700/60 bg-amber-950/35 text-amber-200"
                            }`}
                          >
                            {rewardPolicy
                              ? "Configurada"
                              : "Não configurada (pedirá confirmação ao encerrar)"}
                          </span>
                        </div>
                        {!rewardPolicy ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void saveCampaignRewardPolicy({
                                ...DEFAULT_SUGGESTED_ABSENCE_REWARD_POLICY,
                              })
                            }
                            className="rounded-lg border border-[#d4a054]/60 px-3 py-1.5 text-[11px] font-medium text-[#f0c36a] hover:bg-[#d4a054]/10 disabled:opacity-50"
                          >
                            Configurar regra de XP e espólio da campanha
                          </button>
                        ) : (
                          <div className="grid gap-2.5 sm:grid-cols-3 text-[11px]">
                            {(
                              [
                                ["Fora da sessão", "excludedXp", "excludedLoot"],
                                ["Cobertura autorizada", "coveredXp", "coveredLoot"],
                                ["Chegada tardia", "lateJoinXp", "lateJoinLoot"],
                              ] as const
                            ).map(([label, xpField, lootField]) => (
                              <div
                                key={xpField}
                                className="space-y-1.5 rounded-lg border border-[#2c2017] bg-[#140f0c] p-2.5"
                              >
                                <p className="font-medium text-[#f0c36a]">{label}</p>
                                <select
                                  disabled={busy}
                                  value={rewardPolicy[xpField]}
                                  onChange={(e) =>
                                    void saveCampaignRewardPolicy({
                                      ...rewardPolicy,
                                      [xpField]: e.target.value as GmAbsenceXpPolicy,
                                    })
                                  }
                                  className="w-full rounded border border-[#3a2a1c] bg-[#1d140f] px-1.5 py-1 text-[11px] text-[#f3e6d0]"
                                >
                                  {(
                                    Object.keys(ABSENCE_XP_POLICY_LABELS) as GmAbsenceXpPolicy[]
                                  ).map((k) => (
                                    <option key={k} value={k}>
                                      {ABSENCE_XP_POLICY_LABELS[k]}
                                    </option>
                                  ))}
                                </select>
                                <select
                                  disabled={busy}
                                  value={rewardPolicy[lootField]}
                                  onChange={(e) =>
                                    void saveCampaignRewardPolicy({
                                      ...rewardPolicy,
                                      [lootField]: e.target.value as GmAbsenceLootPolicy,
                                    })
                                  }
                                  className="w-full rounded border border-[#3a2a1c] bg-[#1d140f] px-1.5 py-1 text-[11px] text-[#f3e6d0]"
                                >
                                  {(
                                    Object.keys(
                                      ABSENCE_LOOT_POLICY_LABELS,
                                    ) as GmAbsenceLootPolicy[]
                                  ).map((k) => (
                                    <option key={k} value={k}>
                                      {ABSENCE_LOOT_POLICY_LABELS[k]}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {!isGm && (
                    <div className="space-y-3 rounded-xl border border-[#3a2a1c] bg-[#18110d] p-4 text-xs">
                      <p className="font-semibold text-[#d4a054]">
                        Minha autorização quando eu estiver ausente (versão {myPref.policyVersion})
                      </p>
                      <div className="flex flex-wrap gap-4 text-[#e6d7be]">
                        <label className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            disabled={busy}
                            checked={myPref.allowGmManual}
                            onChange={(e) =>
                              void saveMyAbsencePref({
                                ...myPref,
                                allowGmManual: e.target.checked,
                              })
                            }
                            className="accent-[#c45c26]"
                          />
                          Autorizar Mestre jogar manualmente meu turno
                        </label>
                        <label className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            disabled={busy}
                            checked={myPref.allowLocalAi}
                            onChange={(e) =>
                              void saveMyAbsencePref({
                                ...myPref,
                                allowLocalAi: e.target.checked,
                              })
                            }
                            className="accent-[#c45c26]"
                          />
                          Autorizar IA local conservadora do DVinte
                        </label>
                        {detail.absentPcCopilotEnabled && (
                          <label className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              disabled={busy}
                              checked={myPref.allowExternalCopilot}
                              onChange={(e) =>
                                void saveMyAbsencePref({
                                  ...myPref,
                                  allowExternalCopilot: e.target.checked,
                                })
                              }
                              className="accent-[#c45c26]"
                            />
                            Autorizar Copiloto MCP (1 turno quando ausente confirmado)
                          </label>
                        )}
                      </div>

                      <div className="space-y-1.5 border-t border-[#2c2017] pt-2.5">
                        <p className="text-[11px] font-medium text-[#f0c36a]">
                          Recursos consumíveis opcionais (todos bloqueados por padrão)
                        </p>
                        <div className="grid gap-1.5 sm:grid-cols-2">
                          {(
                            [
                              ["allowConsumables", "consumables"],
                              ["allowSpellSlots", "spell_slots"],
                              ["allowDailyAbilities", "daily_abilities"],
                              ["allowArtifactPowers", "artifact_powers"],
                            ] as const
                          ).map(([field, key]) => (
                            <label
                              key={field}
                              className="flex items-center gap-2 text-[11px] text-[#d6c3a9]"
                            >
                              <input
                                type="checkbox"
                                disabled={busy}
                                checked={myPref.resources[field]}
                                onChange={(e) =>
                                  void saveMyAbsencePref({
                                    ...myPref,
                                    resources: {
                                      ...myPref.resources,
                                      [field]: e.target.checked,
                                    },
                                  })
                                }
                                className="accent-[#c45c26]"
                              />
                              {PC_RESOURCE_LABELS[key]}
                            </label>
                          ))}
                        </div>
                      </div>

                      <label className="flex flex-wrap items-center gap-2 text-[11px] text-[#d6c3a9]">
                        <span>Tática preferida da IA local:</span>
                        <select
                          disabled={busy}
                          value={myPref.preferredAiTactic}
                          onChange={(e) =>
                            void saveMyAbsencePref({
                              ...myPref,
                              preferredAiTactic: e.target.value as GmPcTacticalPosture,
                            })
                          }
                          className="rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1 text-xs text-[#f3e6d0]"
                        >
                          {(Object.keys(PC_AI_TACTIC_LABELS) as GmPcTacticalPosture[]).map((t) => (
                            <option key={t} value={t}>
                              {PC_AI_TACTIC_LABELS[t]}
                            </option>
                          ))}
                        </select>
                      </label>
                      <p className="text-[10px] text-[#8f7b65]">
                        Alterar sua preferência revoga imediatamente qualquer controle temporário
                        em andamento. Ao retornar à mesa, você retoma o controle automaticamente.
                      </p>
                    </div>
                  )}
                </>
              );
            })()}
          </section>

          {/* Política de Loja da Campanha (Fase 6) */}
          {isGm && (
            <section className="space-y-3 rounded-2xl border border-[#3a2a1c] bg-[#221812] p-5 lg:col-span-2">
              {(() => {
                const policy: GmShopPolicySettings = {
                  ...DEFAULT_GM_SHOP_POLICY,
                  ...(detail.settings.shopPolicy ?? {}),
                };
                const presets: Array<{ label: string; value: GmShopPolicySettings }> = [
                  {
                    label: "Livre (SRD completo)",
                    value: {
                      ...DEFAULT_GM_SHOP_POLICY,
                      settlementLabel: "Livre",
                    },
                  },
                  {
                    label: "Aldeia (≤ 100 PO, sem mágicos)",
                    value: {
                      shopEnabled: true,
                      settlementLabel: "Aldeia",
                      maxItemPriceGp: 100,
                      allowMagicItems: false,
                      allowScrolls: false,
                      allowCustomForge: false,
                      resaleRatio: 0.5,
                      blockedItemIds: policy.blockedItemIds,
                    },
                  },
                  {
                    label: "Vila (≤ 800 PO)",
                    value: {
                      shopEnabled: true,
                      settlementLabel: "Vila",
                      maxItemPriceGp: 800,
                      allowMagicItems: true,
                      allowScrolls: true,
                      allowCustomForge: false,
                      resaleRatio: 0.5,
                      blockedItemIds: policy.blockedItemIds,
                    },
                  },
                  {
                    label: "Cidade (≤ 3.000 PO)",
                    value: {
                      shopEnabled: true,
                      settlementLabel: "Cidade",
                      maxItemPriceGp: 3000,
                      allowMagicItems: true,
                      allowScrolls: true,
                      allowCustomForge: true,
                      resaleRatio: 0.5,
                      blockedItemIds: policy.blockedItemIds,
                    },
                  },
                  {
                    label: "Loja Fechada (em masmorra)",
                    value: {
                      ...policy,
                      shopEnabled: false,
                      settlementLabel: "Masmorra (fechada)",
                    },
                  },
                ];
                return (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h2 className="text-base font-semibold text-[#f0c36a]">
                          Política de Loja da Campanha
                        </h2>
                        <p className="text-xs text-[#b9a48a]">
                          Atual:{" "}
                          <strong className="text-[#f3e6d0]">
                            {policy.shopEnabled
                              ? `${policy.settlementLabel ?? "Customizada"} · ${
                                  policy.maxItemPriceGp
                                    ? `teto ${policy.maxItemPriceGp.toLocaleString("pt-BR")} PO`
                                    : "sem teto de PO"
                                } · revenda ${Math.round(policy.resaleRatio * 100)}%`
                              : "Loja fechada"}
                          </strong>
                        </p>
                      </div>
                      {shopNotice && (
                        <span className="text-xs text-emerald-300">{shopNotice}</span>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {presets.map((preset) => (
                        <button
                          key={preset.label}
                          type="button"
                          disabled={busy}
                          onClick={() => void handleSaveShopPolicy(preset.value)}
                          className="rounded-lg border border-[#3a2a1c] bg-[#18110d] px-3 py-1.5 text-xs text-[#f3e6d0] hover:border-[#d4a054]/70 disabled:opacity-50"
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                    <div className="flex flex-wrap gap-4 pt-1 text-xs text-[#d6c3a9]">
                      <label className="flex items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={policy.allowMagicItems}
                          disabled={busy}
                          onChange={(e) =>
                            void handleSaveShopPolicy({
                              ...policy,
                              allowMagicItems: e.target.checked,
                            })
                          }
                          className="accent-[#c45c26]"
                        />
                        Permitir itens mágicos
                      </label>
                      <label className="flex items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={policy.allowScrolls}
                          disabled={busy}
                          onChange={(e) =>
                            void handleSaveShopPolicy({
                              ...policy,
                              allowScrolls: e.target.checked,
                            })
                          }
                          className="accent-[#c45c26]"
                        />
                        Permitir pergaminhos
                      </label>
                      <label className="flex items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={policy.allowCustomForge}
                          disabled={busy}
                          onChange={(e) =>
                            void handleSaveShopPolicy({
                              ...policy,
                              allowCustomForge: e.target.checked,
                            })
                          }
                          className="accent-[#c45c26]"
                        />
                        Permitir forja sob medida
                      </label>
                    </div>
                  </>
                );
              })()}
            </section>
          )}

          {/* Configurações de Combate da Mesa (AoO opcional pausável + regras de HUD) */}
          {isGm && (
            <section className="space-y-3 rounded-2xl border border-[#3a2a1c] bg-[#221812] p-5 lg:col-span-2">
              {(() => {
                const aooTimer = detail.settings.aooTimerSeconds ?? null;
                const aooOptions: Array<{ label: string; value: number | null }> = [
                  { label: "Desligado (padrão · sem recusa automática)", value: null },
                  { label: "10s", value: 10 },
                  { label: "15s", value: 15 },
                  { label: "30s", value: 30 },
                  { label: "60s", value: 60 },
                ];
                return (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h2 className="text-base font-semibold text-[#f0c36a]">
                          Configurações de Combate da Mesa
                        </h2>
                        <p className="text-xs text-[#b9a48a]">
                          Ataque de Oportunidade:{" "}
                          <strong className="text-[#f3e6d0]">
                            {aooTimer
                              ? `Timer opcional de ${aooTimer}s (congela ao pausar a sessão)`
                              : "Sem recusa automática (aguarda a decisão do jogador/Mestre)"}
                          </strong>
                        </p>
                      </div>
                      {combatSettingsNotice && (
                        <span className="text-xs text-emerald-300">{combatSettingsNotice}</span>
                      )}
                    </div>
                    <div className="space-y-1.5">
                      <p className="text-xs font-medium text-[#d6c3a9]">
                        Timer opcional de Ataque de Oportunidade (AoO)
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {aooOptions.map((opt) => {
                          const selected = aooTimer === opt.value;
                          return (
                            <button
                              key={String(opt.value)}
                              type="button"
                              disabled={busy}
                              aria-pressed={selected}
                              onClick={() =>
                                void handleSaveCombatSettings({ aooTimerSeconds: opt.value })
                              }
                              className={`rounded-lg border px-3 py-1.5 text-xs transition disabled:opacity-50 ${
                                selected
                                  ? "border-[#f0c36a] bg-[#3a2414] font-semibold text-[#f0c36a]"
                                  : "border-[#3a2a1c] bg-[#18110d] text-[#f3e6d0] hover:border-[#d4a054]/70"
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-4 pt-1 text-xs text-[#d6c3a9]">
                      <label className="flex items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={Boolean(detail.settings.showEnemyHpToPlayers)}
                          disabled={busy}
                          onChange={(e) =>
                            void handleSaveCombatSettings({
                              showEnemyHpToPlayers: e.target.checked,
                            })
                          }
                          className="accent-[#c45c26]"
                        />
                        Mostrar PV exato de inimigos aos jogadores
                      </label>
                      <label className="flex items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={Boolean(detail.settings.allowPlayerFreeRoll)}
                          disabled={busy}
                          onChange={(e) =>
                            void handleSaveCombatSettings({
                              allowPlayerFreeRoll: e.target.checked,
                            })
                          }
                          className="accent-[#c45c26]"
                        />
                        Permitir rolagem livre de dados pelos jogadores
                      </label>
                      <label className="flex items-center gap-1.5">
                        <input type="checkbox" checked={detail.settings.fallImpactEnabled === true}
                          disabled={busy}
                          onChange={(e) => void handleSaveCombatSettings({ fallImpactEnabled: e.target.checked })}
                          className="accent-[#c45c26]" />
                        Impacto de criaturas em queda (regra opcional DVinte, fogo amigo; novos encontros)
                      </label>
                    </div>
                  </>
                );
              })()}
            </section>
          )}

          {/* Estado transitório válido: jogador ativo sem ficha vinculada */}
          {!isGm && !detail.myHero && (
            <section className="space-y-2 rounded-2xl border border-amber-700/50 bg-[#221812] p-5 lg:col-span-2">
              <h2 className="text-base font-semibold text-amber-200">
                Participação ativa · sem ficha vinculada
              </h2>
              <p className="text-xs text-[#b9a48a]">
                Você continua como membro ativo desta campanha, mas não possui um herói vinculado no
                elenco ativo no momento. Aguarde o Mestre vincular sua ficha ou enviar um link de
                vinculação. Suas fichas globais e outras campanhas permanecem intactas.
              </p>
            </section>
          )}

          {/* Ficha & Equipamentos do Jogador (artefatos integrados diretamente no inventário, sem inventário paralelo) */}
          {!isGm && detail.myHero && (
            <section className="space-y-3 rounded-2xl border border-[#3a2a1c] bg-[#221812] p-5 lg:col-span-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-[#f0c36a]">
                    Minha Ficha & Equipamentos ({detail.myHero.name})
                  </h2>
                  <p className="text-xs text-[#b9a48a]">
                    Consulte e equipe seus itens e artefatos da campanha diretamente no seu inventário.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowMySheet((v) => !v)}
                  className="rounded-lg border border-[#d4a054]/60 px-3 py-1.5 text-xs font-medium text-[#f0c36a]"
                >
                  {showMySheet
                    ? "Ocultar ficha"
                    : (() => {
                        const effCount =
                          (detail.myHero.vitals?.activeEffects ?? []).filter(
                            (e) => !isInstantaneousOrExpiredEffect(e),
                          ).length +
                          (detail.myHero.vitals?.activeTransformation ? 1 : 0) +
                          ((detail.myHero.vitals?.tempHp ?? 0) > 0 ? 1 : 0);
                        return effCount > 0
                          ? `Abrir minha ficha (${effCount} ${effCount === 1 ? "efeito" : "efeitos"})`
                          : "Abrir minha ficha";
                      })()}
                </button>
              </div>
              {showMySheet && (() => {
                const heroCallbacks = createCampaignHeroSheetCallbacks(detail.id, {
                  onSynced: async () => {
                    await loadPlayerArtifacts();
                  },
                });
                const hubVitals = detail.myHero.vitals;
                const hubBaseHp = summarizeBuild(detail.myHero.build).hp;
                return (
                  <>
                    <CharacterSheet
                      build={detail.myHero.build}
                      editable
                      featsEditable
                      alignmentEditable
                      tokenEditable
                      approvedPrestigeAlignmentExceptions={
                        detail.myHero.approvedPrestigeAlignmentExceptions
                      }
                      combat={
                        hubVitals
                          ? {
                              hp: hubVitals.currentHp,
                              maxHp: hubVitals.maxHpSnapshot ?? hubBaseHp,
                              spells: [],
                              vitals: hubVitals,
                              context: "campaign-hub",
                              viewerRole: "owner",
                              revision: hubVitals.updatedAt,
                            }
                          : null
                      }
                      campaignArtifacts={playerArtifacts?.ownedArtifacts}
                      campaignRevelations={playerArtifacts?.revelations}
                      {...heroCallbacks}
                      onChanged={(nextBuild) => {
                        setDetail((prev) =>
                          prev && prev.myHero
                            ? {
                                ...prev,
                                myHero: {
                                  ...prev.myHero,
                                  name: nextBuild.name,
                                  level: nextBuild.level,
                                  build: nextBuild,
                                },
                              }
                            : prev,
                        );
                      }}
                    />
                    {detail.id === campaignId && (
                      <CampaignCompanionEquipmentPanel
                        key={`${detail.id}:${detail.myHero.id}:${detail.you}`}
                        heroId={detail.myHero.id}
                        ownerUserId={detail.you}
                        onOwnerEconomyChanged={() => { void load(); }}
                      />
                    )}
                  </>
                );
              })()}
            </section>
          )}
        </div>
      )}

      {/* HISTÓRIA E CAPÍTULOS */}
      {effectiveSection === "chapters" && (
        <ChapterOrganizer
          campaignId={detail.id}
          isGm={isGm}
          encounters={(detail.encounters ?? []).map((e) => ({ id: e.id, title: e.title }))}
          initialChapterId={initialChapterId}
          onOverviewChanged={loadOverview}
        />
      )}

      {/* NPCS E LOCAIS */}
      {effectiveSection === "world" && (
        <div className="space-y-5">
          <WorldMapHubCard campaignId={detail.id} isGm={isGm} />
          <NpcLocationPanel
            campaignId={detail.id}
            isGm={isGm}
            creatures={detail.creatures ?? []}
            initialNpcId={focusedNpcId}
            initialLocationId={initialLocationId}
            onOpenCreature={(creatureId) => {
              setFocusedCreatureId(creatureId || undefined);
              setSection("creatures");
            }}
            onCreaturesChanged={load}
            onCountsSynced={handleWorldCountsSynced}
            onOverviewChanged={loadOverview}
          />
        </div>
      )}

      {/* ARTEFATOS DA CAMPANHA (Caixa exclusiva do Mestre em História & Mundo) */}
      {effectiveSection === "artifacts" && isGm && detail.artifactsEnabled !== false && (
        <CampaignArtifactsPanel campaignId={detail.id} onChanged={load} />
      )}

      {/* DIÁRIO E ARQUIVOS */}
      {effectiveSection === "journal" && (
        <CampaignJournalPanel
          campaignId={detail.id}
          isGm={isGm}
          initialSubView={journalInitialSubView}
          initialEntryId={initialEntryId}
          onOverviewChanged={loadOverview}
        />
      )}

      {/* VILÕES & MONSTROS (preservada + visualização/edição de ficha completa) */}
      {effectiveSection === "creatures" && isGm && (
        <CreatureBuilder
          campaignId={detail.id}
          creatures={detail.creatures ?? []}
          initialCreatureId={focusedCreatureId}
          onOpenNpc={(npcId) => {
            setFocusedNpcId(npcId);
            setSection("world");
          }}
          onOpenNpcsSection={() => {
            setFocusedNpcId(undefined);
            setSection("world");
          }}
          onChanged={load}
        />
      )}

      {/* ENCONTROS & ENSAIO (preservada + suporte a mapas próprios da campanha) */}
      {effectiveSection === "encounters" && isGm && (
        <EncounterBuilder
          campaignId={detail.id}
          campaignSettings={detail.settings}
          partyBuilds={partyBuilds}
          creatures={detail.creatures ?? []}
          encounters={detail.encounters ?? []}
          customMaps={customMaps}
          initialEncounterId={initialEncounterId}
          onChanged={load}
        />
      )}

      {/* MAPAS E CENAS (Biblioteca própria + Editor Manual C1/C2 + Criador de Cenas D) */}
      {effectiveSection === "maps" && isGm && (
        <div className="space-y-4">
          <div className="inline-flex rounded-xl border border-[#3a2a1c] bg-[#16100c] p-1 text-xs">
            <button
              type="button"
              onClick={() => setMapsSubView("maps")}
              className={`rounded-lg px-3.5 py-1.5 font-medium ${
                mapsSubView === "maps" ? "bg-[#c45c26] text-white" : "text-[#b9a48a]"
              }`}
            >
              Biblioteca de Mapas ({customMaps.length})
            </button>
            <button
              type="button"
              onClick={() => setMapsSubView("scenes")}
              className={`rounded-lg px-3.5 py-1.5 font-medium ${
                mapsSubView === "scenes" ? "bg-[#c45c26] text-white" : "text-[#b9a48a]"
              }`}
            >
              Cenas da Campanha
            </button>
          </div>

          {mapsSubView === "maps" ? (
            <MapLibraryPanel
              campaignId={detail.id}
              initialMapId={initialMapId}
              onMapsChanged={loadOverview}
            />
          ) : (
            <SceneCreatorPanel
              campaignId={detail.id}
              encounters={(detail.encounters ?? []).map((e) => ({ id: e.id, title: e.title }))}
              initialSceneId={initialSceneId}
              onChanged={loadOverview}
            />
          )}
        </div>
      )}

      {/* PREPARAR SESSÕES (Onda D — Planos de sessão salváveis e abertura ao vivo) */}
      {effectiveSection === "session-prep" && isGm && (
        <SessionPrepPanel
          campaignId={detail.id}
          encounters={(detail.encounters ?? []).map((e) => ({
            id: e.id,
            title: e.title,
            latestRevisionNumber: e.latestRevisionNumber,
          }))}
          initialPlanId={initialPlanId}
          onJumpToSection={(target) => {
            if (target === "scenes") {
              setMapsSubView("scenes");
              setSection("maps");
            } else {
              setSection(target);
            }
          }}
          onSessionsChanged={load}
        />
      )}
    </main>
  );
}
