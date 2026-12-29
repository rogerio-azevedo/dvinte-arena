"use client";
import {SnaGmPilotPanel,SnaOwnerPilotPanel} from "./SnaPilotPanel";
import { EnlargeSelfGmPanel, EnlargeSelfOwnerPanel } from "./EnlargeSelfPanel";
import {SpellStoragePilotPanel} from "./SpellStoragePilotPanel";
import {SpellStorageCustodyPanel} from "./SpellStorageCustodyPanel";
import type {PrivateSpellStorageCommand} from "@/lib/server/gm-campaign/spell-storage-pilot";
import { PurgeGmPanel, PurgeOwnerPanel } from "./PurgePilotPanel";
import { HideWardOwnerPanel } from "./HideWardOwnerPanel";
import type { ExtendedEquipmentCommand } from "@/lib/client/equipment";
import {R4GmPilotPanel,R4OwnerPilotPanel} from "./R4PilotPanel";
import { UnseenPresenceBadge } from "@/components/arena/UnseenPresenceBadge";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArenaBoard3D, type ArenaBoardHandle } from "@/components/ArenaBoard3D";
import { ActionBar } from "@/components/arena/ActionBar";
import {AlignWeaponControl} from "@/components/arena/AlignWeaponControl";
import {MajorCloakControl} from "@/components/arena/MajorCloakControl";
import {projectMajorCloakOwnerView} from "@/lib/rules/equipment-property-runtime/major-cloak-runtime";
import { useScopedFallImpactPreview } from "@/components/arena/useScopedFallImpactPreview";
import { AooPrompt } from "@/components/arena/AooPrompt";
import { InteractiveRollPrompt } from "@/components/arena/InteractiveRollPrompt";
import {
  DEFAULT_INTERACTIVE_ROLL_TIMEOUT_MS,
  hasBlockingPendingRolls,
  isInitiativePending,
  type PendingRollRequest,
} from "@/lib/rules/interactive-rolls";
import { BottomSheet } from "@/components/arena/BottomSheet";
import { ClimbPrompt } from "@/components/arena/ClimbPrompt";
import { CombatLogBody } from "@/components/arena/CombatLog";
import { DamageMeter } from "@/components/arena/DamageMeter";
import { DiceResultCard, DiceResultLine } from "@/components/arena/DiceResultCard";
import { HeroCard, HeroLine } from "@/components/arena/HeroCard";
import { InitiativeStrip } from "@/components/arena/InitiativeTracker";
import { TurnBanner } from "@/components/arena/TurnBanner";
import { useCombatPresentation } from "@/components/arena/useCombatPresentation";
import { DiceCustomizerButton } from "@/components/dice/DiceCustomizerContext";
import {
  useDynamicMusic,
  useRegisterMusicSurface,
} from "@/components/audio/DynamicMusicProvider";
import { MusicMixerControl } from "@/components/audio/MusicMixerControl";
import {
  resolveSafeMusicSessionPreset,
  type MusicSessionPresetId,
} from "@/lib/audio/music-catalog";
import { filterPublicMusicCombatants, resolveCombatMusicTrack } from "@/lib/audio/music-context-map";
import type { DiceCustomization } from "@/lib/dice3d/styles";
import { usePhone } from "@/components/arena/usePhone";
import { useTacticalControls } from "@/components/arena/useTacticalControls";
import {
  FlightControls,
  StackedColumnPicker,
  getFlightStallWarning,
} from "@/components/arena/FlightControls";
import { CharacterSheet, type SheetTab } from "@/components/sheet/CharacterSheet";
import { isInstantaneousOrExpiredEffect } from "@/lib/rules/effect-duration";
import type { AnyspellPreparePayload } from "@/components/sheet/AnyspellDomainSlotCard";
import {
  disposeSceneAudio,
  panForBoardOrigin,
  playSceneCueSound,
  setAmbientLoopVolume,
  setSceneMuted,
  startAmbientLoop,
  stopAmbientLoop,
  unlockSceneAudio,
} from "@/lib/audio/scene-cues";
import { createCampaignHeroSheetCallbacks } from "@/lib/client/gm-hero-sheet";
import { combatantFromBuild, findSkillLine, summarizeBuild } from "@/lib/game/build-character";
import { ANIMAL_COMPANION_TRICKS, chooseCompanionAction } from "@/lib/rules/companions";
import { CampaignPresentationCursor } from "@/lib/game/campaign-presentation";
import { tallyDamage } from "@/lib/game/damage-meter";
import { isCampaignArtifactInstance } from "@/lib/game/gm-campaign/artifacts";
import { parseCellString } from "@/lib/game/gm-campaign/event-dice";
import { DEFAULT_BLANK_GRID_MAP_REF } from "@/lib/game/gm-campaign/map-ref";
import {
  normalizeCampaignAbsencePolicy,
  normalizeMemberAbsencePreference,
  PC_LEASE_CONTROLLER_LABELS,
  PC_LEASE_SCOPE_LABELS,
  PC_RESOURCE_LABELS,
  type GmPcLeaseScopeKind,
  type GmPcResourcePermissions,
  type GmPcTacticalPosture,
  type PublicPcControlLeaseView,
} from "@/lib/game/gm-campaign/pc-control";
import {
  SESSION_PRESENCE_HEARTBEAT_INTERVAL_MS,
  SESSION_PRESENCE_LABELS,
  type GmSessionPresenceState,
} from "@/lib/game/gm-campaign/presence";
import type {
  GmEventEntry,
  GmSessionCommand,
  GmSessionSnapshot,
  PlayerSessionSnapshot,
} from "@/lib/game/gm-campaign/types";
import type { BoardExplorationMarker } from "@/lib/minis/board-scene";
import { effectiveBinderProgression } from "@/lib/game/multiclass";
import { getVestige, VESTIGES } from "@/lib/rules/binder";
import { currentActor, publicAc } from "@/lib/rules/combat/engine";
import type {
  CharacterBuild,
  CombatAction,
  CombatState,
  Combatant,
  CombatantArtifactPowerSnapshot,
  HighlightSquare,
  Position,
  SaveType,
} from "@/lib/rules/types";
import { LIGHT_SOURCE_PRESETS } from "@/lib/rules/vision";
import {
  type HeroSceneStance,
  type PerceptionQuizChoice,
} from "@/lib/tabletop/scene";
import { ArtifactPowerModal } from "./ArtifactPowerModal";
import { GmSessionControlPanel, type GmVisionBoardTool } from "./GmSessionControlPanel";
import { SceneBuffPanel } from "./SceneBuffPanel";
import {
  PcTemporaryControlModal,
  type AuthorizedAbsentPcCopilotClientOption,
} from "./PcTemporaryControlModal";
import { PeerDelegationActorSelector } from "./PeerDelegationActorSelector";
import { PeerDelegationBanner } from "./PeerDelegationBanner";
import { PeerDelegationInviteModal } from "./PeerDelegationInviteModal";
import type { PeerDelegationScopeKind } from "@/lib/game/gm-campaign/peer-delegation";
import { resolveControllableActorsForPlayer } from "@/lib/game/gm-campaign/peer-delegation-projection";
import {
  participationBadgeClasses,
  participationShortLabel,
  SessionParticipationPanel,
} from "./SessionParticipationPanel";
import { SessionWrapUpModal } from "./SessionWrapUpModal";
import { GmApiClientError, gmFetch, newIdempotencyKey } from "./client-api";
import { useSceneDicePresentation } from "./useSceneDicePresentation";

type AnySnapshot = GmSessionSnapshot | PlayerSessionSnapshot;

const STANCE_LABELS: Record<HeroSceneStance, string> = {
  watch: "De guarda",
  awake: "Acordado",
  seated: "Sentado",
  sleeping: "Dormindo",
};

function presenceBadgeClasses(state: GmSessionPresenceState): string {
  if (state === "online") {
    return "border-emerald-700/60 bg-emerald-950/50 text-emerald-300";
  }
  if (state === "absent") {
    return "border-amber-700/60 bg-amber-950/45 text-amber-200";
  }
  return "border-stone-600/60 bg-stone-900/70 text-stone-300";
}

function resolveMemberPresenceState(member: {
  online: boolean;
  presenceState?: GmSessionPresenceState;
}): GmSessionPresenceState {
  if (member.presenceState) return member.presenceState;
  return member.online ? "online" : "indeterminate";
}

function getOrCreateTabId(sessionId: string): string {
  if (typeof window === "undefined") return "tab-ssr-fallback";
  const storageKey = `dvinte:session-tab:${sessionId}`;
  try {
    const existing = window.sessionStorage.getItem(storageKey);
    if (existing && /^[a-zA-Z0-9_-]{8,64}$/.test(existing)) return existing;
    const created = `tab_${Math.random().toString(36).slice(2, 10)}_${Date.now().toString(36)}`;
    window.sessionStorage.setItem(storageKey, created);
    return created;
  } catch {
    return `tab_${Math.random().toString(36).slice(2, 10)}_${Date.now().toString(36)}`;
  }
}

const CONDITION_LABELS: Record<string, string> = {
  dead: "Morto",
  dying: "Morrendo",
  disabled: "Debilitado",
  staggered: "Cambaleante",
  unconscious: "Inconsciente",
  helpless: "Indefeso",
  pinned: "Imobilizado",
  prone: "Caído",
  grappled: "Agarrado",
  sleeping: "Dormindo",
  dazed: "Aturdido",
  laughing: "Gargalhando",
  fatigued: "Fatigado",
  exhausted: "Exausto",
  raging: "Fúria",
  entangled: "Enredado",
  shaken: "Abalado",
  frightened: "Assustado",
  panicked: "Em pânico",
  blinded: "Cego",
  deafened: "Surdo",
  diseased: "Doente",
  confused: "Confuso",
  paralyzed: "Paralisado",
  petrified: "Petrificado",
  stunned: "Atordoado",
  "total-defense": "Defesa total",
};

function formatConditionsPt(conditions: string[]): string {
  return conditions.map((c) => CONDITION_LABELS[c] ?? c).join(", ");
}

function buildPreviewCombatFromScene(scene: AnySnapshot["scene"]): CombatState {
  const heroCombatants = scene.party.map((hero) => {
    const placement = scene.placements[hero.id] ?? {
      heroId: hero.id,
      position: { x: 6, y: 6 },
      facing: 180,
      stance: "awake" as const,
    };
    const c = combatantFromBuild(hero, placement.position);
    c.facing = placement.facing;
    return c;
  });
  const npcCombatants = (scene.sceneNpcs ?? []).map((npc) => ({
    id: npc.id,
    name: npc.hidden ? `${npc.name} (oculto)` : npc.name,
    team: npc.team,
    kind: "monster" as const,
    miniId: npc.miniId ?? "goblin",
    size: npc.size,
    reachFeet: 5,
    abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
    hp: 10,
    maxHp: 10,
    armorBonus: 0,
    shieldBonus: 0,
    naturalArmor: 0,
    deflection: 0,
    dodge: 0,
    maxDex: null,
    bab: 0,
    initiativeBonus: 0,
    saves: { fort: 0, ref: 0, will: 0 },
    speed: 30,
    attacks: [],
    position: { ...npc.position },
    facing: 180,
    conditions: [],
    feats: [],
    sneakAttackDice: 0,
    spells: [],
    spellSlots: [],
    casterLevel: 0,
    spellcasting: "none" as const,
    spellAbility: "int" as const,
    creatureType: "humanoid" as const,
    level: 1,
    rageRemaining: 0,
    rageRounds: 0,
    rageHpBonus: 0,
    smiteRemaining: 0,
    smiteArmed: false,
    layOnHands: 0,
    uncannyDodge: false,
    intelligence: 10,
    cr: 1,
    damageReduction: 0,
    undead: false,
    construct: false,
    aooRemaining: 0,
    usedStandard: false,
    usedMove: false,
    usedFullRound: false,
    fiveFootStepUsed: false,
    movedThisTurn: false,
    movedFeet: 0,
    flatFooted: false,
  }));
  return {
    seed: 0,
    rngState: 0,
    round: 0,
    turnIndex: 0,
    initiative: [],
    combatants: [...heroCombatants, ...npcCombatants],
    map: scene.map,
    log: [],
    status: "active",
    actionLog: [],
    holds: [],
    nextHoldSeq: 1,
  };
}

function viewerScopeFor(snapshot: AnySnapshot): string {
  if (snapshot.viewerRole === "gm") return "gm";
  const heroKey = snapshot.viewingAsHeroId ?? snapshot.encounter?.yourHeroId ?? snapshot.you;
  return `player:${heroKey}`;
}

type CommandReceipt = {
  message?: string;
  matched?: boolean;
  summary?: string;
  cueOccurrenceId?: string;
  quizChoices?: PerceptionQuizChoice[];
};

function signedMod(value: number): string {
  return value >= 0 ? `+${value}` : `−${Math.abs(value)}`;
}

function renderSessionEventCard(ev: GmEventEntry) {
  const payload = ev.payload as
    | {
        messageStyle?: "narration" | "npc" | "ic" | "whisper" | "chat";
        speakerName?: string;
        speakerPortraitUrl?: string;
        text?: string;
      }
    | undefined;
  const style = payload?.messageStyle;
  if (ev.kind === "narration" && style) {
    if (style === "narration") {
      return (
        <div
          key={ev.id}
          className="rounded-lg border border-[#d4a054]/55 bg-[#261a10] px-3 py-2 text-[11px] leading-relaxed text-[#f6e4c4]"
        >
          <p className="mb-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#f0c36a]">
            Narração
          </p>
          <p className="whitespace-pre-line">{payload.text ?? ev.summary}</p>
        </div>
      );
    }
    if (style === "npc") {
      return (
        <div
          key={ev.id}
          className="flex items-start gap-2 rounded-lg border border-amber-700/50 bg-[#1e1510] px-2.5 py-2 text-[11px] text-[#efe0c6]"
        >
          {payload.speakerPortraitUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={`${payload.speakerPortraitUrl}?variant=thumb`}
              alt={payload.speakerName ?? "NPC"}
              className="h-9 w-9 shrink-0 rounded-full border border-[#d4a054]/60 object-cover"
            />
          )}
          <div className="min-w-0 flex-1">
            <p className="font-semibold text-[#f0c36a]">{payload.speakerName ?? "NPC"}</p>
            <p className="mt-0.5 whitespace-pre-line italic">“{payload.text ?? ev.summary}”</p>
          </div>
        </div>
      );
    }
    if (style === "whisper") {
      return (
        <div
          key={ev.id}
          className="rounded-lg border border-teal-700/60 bg-teal-950/35 px-2.5 py-1.5 text-[11px] text-teal-100"
        >
          <span className="mr-1 font-bold text-teal-300">[SUSSURRO]</span>
          <strong>{payload.speakerName ?? "Participante"}:</strong>{" "}
          <span className="whitespace-pre-line">{payload.text ?? ev.summary}</span>
        </div>
      );
    }
    if (style === "ic") {
      return (
        <div
          key={ev.id}
          className="rounded-lg border border-sky-800/50 bg-sky-950/25 px-2.5 py-1.5 text-[11px] text-sky-100"
        >
          <strong className="text-sky-300">{payload.speakerName ?? "Herói"}:</strong>{" "}
          <span className="whitespace-pre-line">{payload.text ?? ev.summary}</span>
        </div>
      );
    }
  }
  return (
    <div
      key={ev.id}
      className={`rounded-lg border px-2.5 py-1.5 text-[11px] ${
        ev.visibility === "gm-secret"
          ? "border-purple-800/60 bg-purple-950/30 text-purple-200"
          : ev.visibility === "actor-private"
            ? "border-teal-800/60 bg-teal-950/30 text-teal-200"
            : "border-[#3a2a1c] bg-[#16100c] text-[#d6c3a9]"
      }`}
    >
      {ev.visibility === "gm-secret" && (
        <span className="mr-1 font-bold text-purple-300">[SECRETO]</span>
      )}
      {ev.visibility === "actor-private" && (
        <span className="mr-1 font-bold text-teal-300">[PRIVADO]</span>
      )}
      {ev.summary}
    </div>
  );
}

export function SessionTableClient({
  campaignId,
  sessionId,
}: {
  campaignId: string;
  sessionId: string;
}) {
  const [snapshot, setSnapshot] = useState<AnySnapshot | null>(null);
  const [presentationEpoch, setPresentationEpoch] = useState(0);
  const [viewAsPlayer, setViewAsPlayer] = useState(false);
  const [viewAsHeroId, setViewAsHeroId] = useState<string | null>(null);
  const [captionsEnabled, setCaptionsEnabled] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return window.localStorage.getItem("dvinte:scene-captions") === "1";
  });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [proposalsSignal, setProposalsSignal] = useState(0);
  const [delegationSignal, setDelegationSignal] = useState(0);
  const [pendingProposalsBadge, setPendingProposalsBadge] = useState(0);

  const toggleCaptions = useCallback(() => {
    setCaptionsEnabled((prev) => {
      const next = !prev;
      if (typeof window !== "undefined") {
        window.localStorage.setItem("dvinte:scene-captions", next ? "1" : "0");
      }
      return next;
    });
  }, []);

  const revisionRef = useRef(0);
  const fetchSeqRef = useRef(0);
  const sseDisconnectedRef = useRef(false);
  const presentationCursorRef = useRef(new CampaignPresentationCursor());

  const applyFetchedSnapshot = useCallback(
    (data: AnySnapshot) => {
      const hidden = typeof document !== "undefined" ? document.hidden : false;
      const decision = presentationCursorRef.current.accept({
        sessionId,
        runId: data.encounter?.runId ?? (data.encounter ? data.encounter.title : null),
        viewerScope: viewerScopeFor(data),
        revision: data.revision,
        combat: data.encounter?.combat ?? null,
        hidden,
      });
      if (!decision.apply) {
        // Presence/opt-in/lease metadata is invalidated via SSE independently of
        // the combat revision. A duplicate combat snapshot must not suppress it
        // (nor replay old dice). Older revisions and changed perspectives still
        // cannot overwrite the current view.
        if (data.revision === revisionRef.current) {
          setSnapshot((previous) => {
            if (
              !previous ||
              previous.revision !== data.revision ||
              viewerScopeFor(previous) !== viewerScopeFor(data) ||
              previous.encounter?.runId !== data.encounter?.runId
            ) return previous;
            return {
              ...previous,
              members: data.members,
              pcTemporaryControlEnabled: data.pcTemporaryControlEnabled,
              activePcControlLeases: data.activePcControlLeases,
              recentlyReclaimedNotices: data.recentlyReclaimedNotices,
              peerDelegation: data.peerDelegation,
              sessionParticipation: data.sessionParticipation,
            };
          });
        }
        return;
      }
      revisionRef.current = data.revision;
      setPresentationEpoch(decision.epoch);
      setSnapshot(data);
      setError(null);
    },
    [sessionId],
  );

  const loadSnapshot = useCallback(
    async (
      asPlayer = viewAsPlayer,
      asHeroId = viewAsHeroId,
      captions = captionsEnabled,
    ) => {
      const seq = ++fetchSeqRef.current;
      try {
        const params = new URLSearchParams();
        if (asPlayer) {
          params.set("viewAs", "player");
          if (asHeroId) params.set("asHeroId", asHeroId);
        }
        if (captions) {
          params.set("captions", "1");
        }
        const qs = params.toString() ? `?${params.toString()}` : "";
        const data = await gmFetch<AnySnapshot>(
          `/api/mesa/${campaignId}/sessoes/${sessionId}/snapshot${qs}`,
        );
        if (seq !== fetchSeqRef.current) return;
        applyFetchedSnapshot(data);
      } catch (err) {
        if (seq !== fetchSeqRef.current) return;
        presentationCursorRef.current.suspend();
        setError(err instanceof Error ? err.message : "Falha ao sincronizar a mesa.");
      } finally {
        if (seq === fetchSeqRef.current) setLoading(false);
      }
    },
    [campaignId, sessionId, viewAsPlayer, viewAsHeroId, captionsEnabled, applyFetchedSnapshot],
  );

  useEffect(() => {
    void loadSnapshot(viewAsPlayer, viewAsHeroId, captionsEnabled);
  }, [loadSnapshot, viewAsPlayer, viewAsHeroId, captionsEnabled]);

  // SSE adaptativo + ciclo de vida da aba/rede:
  // ressincroniza sem replay após aba oculta, reconexão ou queda do stream.
  useEffect(() => {
    const source = new EventSource(
      `/api/mesa/${campaignId}/sessoes/${sessionId}/stream`,
    );
    source.onopen = () => {
      if (sseDisconnectedRef.current) {
        sseDisconnectedRef.current = false;
        presentationCursorRef.current.suspend();
        void loadSnapshot(viewAsPlayer, viewAsHeroId);
      }
    };
    source.onmessage = (ev) => {
      const nextRev = Number(ev.data);
      if (
        Number.isFinite(nextRev) &&
        (nextRev > revisionRef.current || sseDisconnectedRef.current)
      ) {
        sseDisconnectedRef.current = false;
        void loadSnapshot(viewAsPlayer, viewAsHeroId);
      }
    };
    source.onerror = () => {
      sseDisconnectedRef.current = true;
      presentationCursorRef.current.suspend();
    };
    const onProposals = (ev: MessageEvent) => {
      const countPart = Number(String(ev.data ?? "").split(":")[0]);
      if (Number.isFinite(countPart) && countPart >= 0) {
        setPendingProposalsBadge(countPart);
      }
      setProposalsSignal((n) => n + 1);
    };
    const onDelegation = () => {
      setDelegationSignal((n) => n + 1);
    };
    const onPresence = () => {
      void loadSnapshot(viewAsPlayer, viewAsHeroId);
    };
    const onVisibilityChange = () => {
      presentationCursorRef.current.suspend();
      if (!document.hidden) {
        void loadSnapshot(viewAsPlayer, viewAsHeroId);
      }
    };
    const onOffline = () => {
      presentationCursorRef.current.suspend();
    };
    const onOnline = () => {
      presentationCursorRef.current.suspend();
      void loadSnapshot(viewAsPlayer, viewAsHeroId);
    };
    source.addEventListener("proposals", onProposals as EventListener);
    source.addEventListener("delegation", onDelegation as EventListener);
    source.addEventListener("presence", onPresence as EventListener);
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("offline", onOffline);
    window.addEventListener("online", onOnline);
    return () => {
      source.removeEventListener("proposals", onProposals as EventListener);
      source.removeEventListener("delegation", onDelegation as EventListener);
      source.removeEventListener("presence", onPresence as EventListener);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("online", onOnline);
      source.close();
    };
  }, [campaignId, sessionId, loadSnapshot, viewAsPlayer, viewAsHeroId]);

  // Heartbeat de presença autenticada da aba na sessão (nunca confunde falta de ação com ausência)
  useEffect(() => {
    const tabId = getOrCreateTabId(sessionId);
    let stopped = false;

    const sendHeartbeat = async (status: "active" | "leave", useKeepalive = false) => {
      if (stopped && status === "active") return;
      const visibilityState =
        typeof document !== "undefined" && document.visibilityState === "hidden"
          ? "hidden"
          : "visible";
      const url = `/api/mesa/${campaignId}/sessoes/${sessionId}/presence`;
      try {
        if (useKeepalive) {
          await fetch(url, {
            method: "POST",
            credentials: "same-origin",
            keepalive: true,
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ clientTabId: tabId, status, visibilityState }),
          });
          return;
        }
        const res = await gmFetch<{
          reclaimedLeases?: Array<{ heroName: string; controller: string }>;
        }>(url, {
          method: "POST",
          json: { clientTabId: tabId, status, visibilityState },
        });
        if (!stopped && res.reclaimedLeases && res.reclaimedLeases.length > 0) {
          void loadSnapshot(viewAsPlayer, viewAsHeroId);
        }
      } catch {
        // Silencia erro transitório de rede; próximo tick revalida.
      }
    };

    void sendHeartbeat("active");
    const timer = window.setInterval(() => {
      void sendHeartbeat("active");
    }, SESSION_PRESENCE_HEARTBEAT_INTERVAL_MS);

    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        void sendHeartbeat("active");
      }
    };
    const onFocus = () => {
      void sendHeartbeat("active");
    };
    const onPageHide = () => {
      void sendHeartbeat("leave", true);
    };

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("focus", onFocus);
    window.addEventListener("pagehide", onPageHide);

    return () => {
      stopped = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("pagehide", onPageHide);
      void sendHeartbeat("leave", true);
    };
  }, [campaignId, sessionId, loadSnapshot, viewAsPlayer, viewAsHeroId]);
  const sendCommand = useCallback(
    async (command: GmSessionCommand|PrivateSpellStorageCommand): Promise<CommandReceipt | undefined> => {
      if (!snapshot) return undefined;
      // Canonical interactive banner uses the private route only for the
      // exact owner-projected item RM request, never arbitrary roll IDs.
      const view=snapshot.spellStoragePilot;
      if(command.type==="combat_action"&&view?.kind==="owner"&&view.rollId&&view.hitId&&
        ((command.action.type==="resolve-roll"&&command.action.rollRequestId===view.rollId)||
         (command.action.type==="resolve-rolls-batch"&&command.action.rollRequestIds?.length===1&&command.action.rollRequestIds[0]===view.rollId)))
        command={type:"private_spell_storage_sr_roll",instanceId:view.instanceId,hitId:view.hitId,rollId:view.rollId};
      const route=command.type.startsWith("private_spell_storage_")?"spell-storage-pilot":"commands";
      setBusy(true);
      setError(null);
      try {
        const res = await gmFetch<CommandReceipt>(
          `/api/mesa/${campaignId}/sessoes/${sessionId}/${route}`,
          {
            method: "POST",
            json: {
              expectedRevision: snapshot.revision,
              idempotencyKey: newIdempotencyKey(command.type.slice(0, 12)),
              command,
            },
          },
        );
        if (command.type === "scene_declare_perceived") {
          if (res.message) setToast(res.message);
        } else if (res.summary) {
          setToast(res.summary);
        }
        await loadSnapshot(viewAsPlayer, viewAsHeroId, captionsEnabled);
        return res;
      } catch (err) {
        if (err instanceof GmApiClientError && err.status === 409) {
          setToast("Mesa atualizada por outro participante — sincronizado.");
          await loadSnapshot(viewAsPlayer, viewAsHeroId, captionsEnabled);
        } else {
          setError(err instanceof Error ? err.message : "Comando recusado.");
        }
        return undefined;
      } finally {
        setBusy(false);
      }
    },
    [campaignId, sessionId, snapshot, loadSnapshot, viewAsPlayer, viewAsHeroId, captionsEnabled],
  );

  const performCampaignHeroEquipment = useCallback(
    async (
      id: string,
      command: ExtendedEquipmentCommand,
    ) => {
      const res = await gmFetch<{ build: CharacterBuild }>(
        `/api/mesa/${campaignId}/hero/equipment`,
        { method: "POST", json: command.action === "attach-clasp" || command.action === "detach-clasp" ? { ...command, heroId: id } : command },
      );
      await loadSnapshot(viewAsPlayer, viewAsHeroId);
      return res.build;
    },
    [campaignId, loadSnapshot, viewAsPlayer, viewAsHeroId],
  );

  const handleGrantPcLease = useCallback(
    async (payload: {
      combatantId: string;
      controller: "gm_manual" | "game_ai" | "copilot";
      authorizedClientId?: string;
      reason: string;
      scopeKind: GmPcLeaseScopeKind;
      maxRoundsCount?: number;
      aiTactic: GmPcTacticalPosture;
      allowedResources: GmPcResourcePermissions;
    }) => {
      if (!snapshot) return;
      setBusy(true);
      setError(null);
      try {
        await gmFetch(`/api/mesa/${campaignId}/sessoes/${sessionId}/pc-control`, {
          method: "POST",
          json: {
            ...payload,
            expectedRevision: snapshot.revision,
            idempotencyKey: newIdempotencyKey("pclease"),
          },
        });
        setToast("Controle temporário ativado com auditoria.");
        await loadSnapshot(viewAsPlayer, viewAsHeroId);
      } catch (err) {
        if (err instanceof GmApiClientError && err.status === 409) {
          await loadSnapshot(viewAsPlayer, viewAsHeroId);
        }
        throw err;
      } finally {
        setBusy(false);
      }
    },
    [campaignId, sessionId, snapshot, loadSnapshot, viewAsPlayer, viewAsHeroId],
  );

  const handleRevokeOrReclaimLease = useCallback(
    async (leaseId: string, action: "revoke" | "reclaim") => {
      setBusy(true);
      setError(null);
      try {
        await gmFetch(
          `/api/mesa/${campaignId}/sessoes/${sessionId}/pc-control/${leaseId}`,
          {
            method: "POST",
            json: { action },
          },
        );
        setToast(
          action === "reclaim"
            ? "Controle retomado imediatamente."
            : "Controle devolvido ao jogador dono.",
        );
        await loadSnapshot(viewAsPlayer, viewAsHeroId);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Não foi possível atualizar o controle.");
      } finally {
        setBusy(false);
      }
    },
    [campaignId, sessionId, loadSnapshot, viewAsPlayer, viewAsHeroId],
  );

  if (loading || !snapshot) {
    return (
      <main className="flex h-screen items-center justify-center bg-[#140f0c] p-6 text-sm text-[#b9a48a]">
        {error ? (
          <div className="space-y-3 text-center">
            <p className="text-red-300">{error}</p>
            <Link href={`/mesa/${campaignId}`} className="text-[#d4a054] underline">
              Voltar à campanha
            </Link>
          </div>
        ) : (
          "Conectando à mesa 3D..."
        )}
      </main>
    );
  }

  return (
    <SessionTableLive
      campaignId={campaignId}
      sessionId={sessionId}
      snapshot={snapshot}
      presentationEpoch={presentationEpoch}
      viewAsPlayer={viewAsPlayer}
      viewAsHeroId={viewAsHeroId}
      onChangeViewAsPlayer={setViewAsPlayer}
      onChangeViewAsHeroId={setViewAsHeroId}
      busy={busy}
      error={error}
      toast={toast}
      onDismissBanner={() => {
        setError(null);
        setToast(null);
      }}
      captionsEnabled={captionsEnabled}
      onToggleCaptions={toggleCaptions}
      proposalsSignal={proposalsSignal}
      delegationSignal={delegationSignal}
      pendingProposalsBadge={pendingProposalsBadge}
      onPendingProposalsChange={setPendingProposalsBadge}
      onReload={() => void loadSnapshot(viewAsPlayer, viewAsHeroId, captionsEnabled)}
      onSendCommand={sendCommand}
      onSendSpellStorage={sendCommand}
      onPerformHeroEquipment={performCampaignHeroEquipment}
      onGrantPcLease={handleGrantPcLease}
      onRevokeOrReclaimLease={handleRevokeOrReclaimLease}
    />
  );
}

function SessionTableLive({
  campaignId,
  sessionId,
  snapshot,
  presentationEpoch,
  viewAsPlayer,
  viewAsHeroId,
  onChangeViewAsPlayer,
  onChangeViewAsHeroId,
  busy,
  error,
  toast,
  onDismissBanner,
  captionsEnabled,
  onToggleCaptions,
  proposalsSignal,
  delegationSignal,
  pendingProposalsBadge,
  onPendingProposalsChange,
  onReload,
  onSendCommand,
  onSendSpellStorage,
  onPerformHeroEquipment,
  onGrantPcLease,
  onRevokeOrReclaimLease,
}: {
  campaignId: string;
  sessionId: string;
  snapshot: AnySnapshot;
  presentationEpoch: number;
  viewAsPlayer: boolean;
  viewAsHeroId: string | null;
  onChangeViewAsPlayer: (value: boolean) => void;
  onChangeViewAsHeroId: (value: string | null) => void;
  busy: boolean;
  error: string | null;
  toast: string | null;
  onDismissBanner: () => void;
  captionsEnabled: boolean;
  onToggleCaptions: () => void;
  proposalsSignal: number;
  delegationSignal: number;
  pendingProposalsBadge: number;
  onPendingProposalsChange: (count: number) => void;
  onReload: () => void;
  onSendCommand: (command: GmSessionCommand) => Promise<CommandReceipt | undefined>;
  onSendSpellStorage:(command:PrivateSpellStorageCommand)=>Promise<unknown>;
  onPerformHeroEquipment: (
    id: string,
    command: ExtendedEquipmentCommand,
  ) => Promise<CharacterBuild>;
  onGrantPcLease: (payload: {
    combatantId: string;
    controller: "gm_manual" | "game_ai" | "copilot";
    authorizedClientId?: string;
    reason: string;
    scopeKind: GmPcLeaseScopeKind;
    maxRoundsCount?: number;
    aiTactic: GmPcTacticalPosture;
    allowedResources: GmPcResourcePermissions;
  }) => Promise<void>;
  onRevokeOrReclaimLease: (leaseId: string, action: "revoke" | "reclaim") => Promise<void>;
}) {
  const [gmFogContour, setGmFogContour] = useState(true);
  const [visionTool, setVisionTool] = useState<GmVisionBoardTool>(null);
  const [mobilePanelOpen, setMobilePanelOpen] = useState(true);
  const [mobileSheet, setMobileSheet] = useState<"party" | "log" | "gm" | "table" | null>(null);
  const [sideTab, setSideTab] = useState<"actions" | "party" | "gm" | "log">("actions");
  const [hoverId, setHoverId] = useState<string | undefined>(undefined);
  const [aooNowMs, setAooNowMs] = useState<number>(() => Date.now());
  const [closedForAoo, setClosedForAoo] = useState<string | null>(null);

  const [selectedHeroId, setSelectedHeroId] = useState<string | null>(null);
  const [pickingMoveTargetId, setPickingMoveTargetId] = useState<string | null>(null);
  const [pickingSoundOrigin, setPickingSoundOrigin] = useState(false);
  const [customSoundOrigin, setCustomSoundOrigin] = useState<Position>({ x: 7, y: 1 });
  const [audioUnlocked, setAudioUnlocked] = useState(false);
  const [freeDiceExpr, setFreeDiceExpr] = useState("1d20");
  const [sheetRollSelection, setSheetRollSelection] = useState("skill:spot");
  const [pendingPerceptionQuiz, setPendingPerceptionQuiz] = useState<{
    heroId: string;
    skillId: "listen" | "spot" | "search";
    cueOccurrenceId?: string;
    choices: PerceptionQuizChoice[];
    pickedId: string | null;
  } | null>(null);
  const [inspectedMarkerId, setInspectedMarkerId] = useState<string | null>(null);
  const [dismissedHandoutId, setDismissedHandoutId] = useState<string | null>(null);
  const [msgStyle, setMsgStyle] = useState<"narration" | "npc" | "ic" | "whisper" | "chat">(
    snapshot.viewerRole === "gm" ? "narration" : "ic",
  );
  const [msgSpeaker, setMsgSpeaker] = useState("");
  const [msgAudienceUserId, setMsgAudienceUserId] = useState("");
  const [msgText, setMsgText] = useState("");
  const [showWrapUp, setShowWrapUp] = useState(false);
  const [showMySheetModal, setShowMySheetModal] = useState(false);
  const [mySheetInitialTab, setMySheetInitialTab] = useState<SheetTab>("bag");
  const [mySheetOpenSeq, setMySheetOpenSeq] = useState(0);
  const [leaseModalTarget, setLeaseModalTarget] = useState<{
    heroId: string;
    heroName: string;
    ownerUserId: string;
    ownerAlias: string;
    isPendingAoo?: boolean;
  } | null>(null);
  const [absentPcCopilotMeta, setAbsentPcCopilotMeta] = useState<{
    enabled: boolean;
    clients: AuthorizedAbsentPcCopilotClientOption[];
  }>({ enabled: false, clients: [] });
  const [showPeerInviteModal, setShowPeerInviteModal] = useState(false);
  const [peerBusy, setPeerBusy] = useState(false);
  const [selectedPeerActorId, setSelectedPeerActorId] = useState<string | null>(null);
  const [dismissedReclaimIds, setDismissedReclaimIds] = useState<Record<string, boolean>>({});
  const [gmInspectedId, setGmInspectedId] = useState<string | null>(null);
  const [gmInspectedInitialTab, setGmInspectedInitialTab] = useState<SheetTab>("bag");
  const [gmInspectedOpenSeq, setGmInspectedOpenSeq] = useState(0);

  const openMySheet = useCallback((initialTab: SheetTab = "bag") => {
    setMySheetInitialTab(initialTab);
    setMySheetOpenSeq((seq) => seq + 1);
    setShowMySheetModal(true);
  }, []);

  const openGmInspectSheet = useCallback((id: string, initialTab: SheetTab = "bag") => {
    setGmInspectedInitialTab(initialTab);
    setGmInspectedOpenSeq((seq) => seq + 1);
    setGmInspectedId(id);
  }, []);
  const [showTransferModal, setShowTransferModal] = useState(false);
  const [transferTargetHeroId, setTransferTargetHeroId] = useState("");
  const [transferGoldGp, setTransferGoldGp] = useState("");
  const [transferItemKey, setTransferItemKey] = useState("");
  const [transferBusy, setTransferBusy] = useState(false);
  const [transferFeedback, setTransferFeedback] = useState<string | null>(null);
  const [activeArtifactModal, setActiveArtifactModal] = useState<{
    actor: Combatant;
    power: CombatantArtifactPowerSnapshot;
  } | null>(null);

  const phone = usePhone();
  const boardRef = useRef<ArenaBoardHandle | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const activeLoopsRef = useRef<Set<string>>(new Set());
  const playedCueRef = useRef<Set<string>>(new Set());
  const aooAutoDeclinedKeyRef = useRef<string | null>(null);

  const offerDeadline=snapshot.spellStoragePilot?.kind==="owner"&&!snapshot.spellStoragePilot.rollId?snapshot.spellStoragePilot.offerDeadlineMs:undefined;
  useEffect(()=>{
    if(offerDeadline===undefined||snapshot.phase==="paused")return;
    const timer=window.setTimeout(onReload,Math.max(0,offerDeadline-(snapshot.serverNowMs??Date.now()))+50);
    return ()=>window.clearTimeout(timer);
  },[offerDeadline,snapshot.serverNowMs,snapshot.phase,onReload]);
  const sendCommand = onSendCommand;
  const performCampaignHeroEquipment = onPerformHeroEquipment;
  const handleGrantPcLease = useCallback(
    async (payload: {
      combatantId: string;
      controller: "gm_manual" | "game_ai" | "copilot";
      authorizedClientId?: string;
      reason: string;
      scopeKind: GmPcLeaseScopeKind;
      maxRoundsCount?: number;
      aiTactic: GmPcTacticalPosture;
      allowedResources: GmPcResourcePermissions;
    }) => {
      await onGrantPcLease(payload);
      setLeaseModalTarget(null);
    },
    [onGrantPcLease],
  );
  const handleRevokeOrReclaimLease = onRevokeOrReclaimLease;

  // Sincronização de áudio de ambiente e estímulos efêmeros (toca 1x por cueOccurrenceId)
  useEffect(() => {
    if (!audioUnlocked) return;
    const desired = new Set(snapshot.scene.activeAmbientLoops);
    for (const id of desired) {
      if (!activeLoopsRef.current.has(id)) {
        if (startAmbientLoop(id, snapshot.scene.ambientVolume)) {
          activeLoopsRef.current.add(id);
        }
      }
    }
    for (const id of Array.from(activeLoopsRef.current)) {
      if (!desired.has(id)) {
        stopAmbientLoop(id);
        activeLoopsRef.current.delete(id);
      }
    }
    for (const id of desired) {
      setAmbientLoopVolume(id, snapshot.scene.ambientVolume);
    }

    const cue = snapshot.scene.liveCue;
    if (cue?.soundId && !playedCueRef.current.has(cue.cueOccurrenceId)) {
      playedCueRef.current.add(cue.cueOccurrenceId);
      const pan = panForBoardOrigin(cue.origin, snapshot.scene.map.width);
      playSceneCueSound(cue.soundId, { pan, eventId: cue.cueOccurrenceId });
    }
  }, [snapshot, audioUnlocked]);

  useEffect(() => {
    const loopsRef = activeLoopsRef;
    return () => {
      disposeSceneAudio();
      loopsRef.current.clear();
    };
  }, []);

  const isTrueGm = snapshot.viewerRole === "gm" || snapshot.viewingAsPlayer;
  const isGmUi = snapshot.viewerRole === "gm";
  const myMember = snapshot.members.find((m) => m.userId === snapshot.you);
  const myHeroId = myMember?.heroId ?? null;
  const myHeroExcludedFromScene = !isGmUi && myMember?.participation?.mode === "absent_excluded";
  const effectiveSceneHeroId = isGmUi
    ? (selectedHeroId ?? snapshot.scene.party[0]?.id ?? null)
    : myHeroExcludedFromScene
      ? null
      : myHeroId;
  const encounter = snapshot.encounter;
  const gmEncounter = snapshot.viewerRole === "gm" ? snapshot.encounter : null;
  const playerEncounter = snapshot.viewerRole === "player" ? snapshot.encounter : null;
  const isTheaterMode = !encounter && snapshot.scene.sceneMode === "theater";
  const paused = snapshot.phase === "paused" || Boolean(encounter?.paused);
  const blockingRolls = Boolean(encounter && hasBlockingPendingRolls(encounter.combat));
  const initiativePending = Boolean(encounter && isInitiativePending(encounter.combat));
  const currentActorHidden = Boolean(playerEncounter?.currentActorHidden);
  const snaPublicPolicy=encounter?.summonManagedTurn!==undefined;
  const summonManagedTurn=Boolean(encounter?.summonManagedTurn);
  const activeActor =
    encounter && encounter.combat.initiative.length > 0 && !currentActorHidden && !initiativePending
      ? encounter.displayCurrentActorId
       ? encounter.combat.combatants.find(c=>c.id===encounter.displayCurrentActorId)??null
       : summonManagedTurn?null:currentActor(encounter.combat)
      : null;
  const isActorNonPlayer = Boolean(
    activeActor && !(activeActor.team === "party" && activeActor.ownerId),
  );
  const currentUnitMode =
    gmEncounter && activeActor ? (gmEncounter.unitControl[activeActor.id] ?? "auto") : null;
  const pendingAoo = encounter?.combat.pendingAoo;
  const pendingHellfireShield = encounter?.combat.pendingHellfireShield;
  const legalActions = useMemo(
    () => encounter?.legalActions ?? [],
    [encounter?.legalActions],
  );
  const canResolvePendingAoo = Boolean(
    pendingAoo &&
      encounter &&
      legalActions.some((a) => a.type === "aoo" || a.type === "decline-aoo"),
  );
  const canResolvePendingShield = Boolean(
    pendingHellfireShield &&
      encounter &&
      legalActions.some(
        (a) => a.type === "hellfire-shield-react" || a.type === "decline-hellfire-shield",
      ),
  );
  const campaignAbsencePolicy = normalizeCampaignAbsencePolicy(
    snapshot.settings.absenceControlPolicy,
  );
  const activeLeaseByCombatantId = new Map<string, PublicPcControlLeaseView>(
    (snapshot.activePcControlLeases ?? []).map((l) => [l.combatantId, l]),
  );
  const activeActorLease = activeActor
    ? (activeLeaseByCombatantId.get(activeActor.id) ?? null)
    : null;
  const peerDelegation = snapshot.peerDelegation;
  const peerActiveLeases = useMemo(
    () => peerDelegation?.activeLeases ?? [],
    [peerDelegation?.activeLeases],
  );
  const peerPendingInvites = useMemo(
    () => peerDelegation?.pendingInvites ?? [],
    [peerDelegation?.pendingInvites],
  );
  const peerLeaseByCombatantId = useMemo(
    () => new Map(peerActiveLeases.map((l) => [l.combatantId, l])),
    [peerActiveLeases],
  );
  const activeActorPeerLease = activeActor
    ? (peerLeaseByCombatantId.get(activeActor.id) ?? null)
    : null;
  const ownsCurrentActor=Boolean(encounter&&activeActor&&(isGmUi
        ? isActorNonPlayer || activeActorLease?.controller === "gm_manual"
        : activeActorPeerLease
          ? activeActorPeerLease.recipientUserId === snapshot.you
          : activeActor.ownerId === snapshot.you));
  const ownCombatTurn = Boolean(ownsCurrentActor&&!paused&&!summonManagedTurn&&!blockingRolls&&!pendingAoo&&!pendingHellfireShield&&legalActions.length>0);

  useEffect(() => {
    if (!leaseModalTarget || !isGmUi) return;
    let cancelled = false;
    void gmFetch<{
      absentPcCopilotEnabled?: boolean;
      authorizedAbsentPcClients?: AuthorizedAbsentPcCopilotClientOption[];
    }>(`/api/mesa/${campaignId}/sessoes/${sessionId}/pc-control`)
      .then((res) => {
        if (cancelled) return;
        setAbsentPcCopilotMeta({
          enabled: Boolean(res.absentPcCopilotEnabled),
          clients: res.authorizedAbsentPcClients ?? [],
        });
      })
      .catch(() => {
        if (!cancelled) setAbsentPcCopilotMeta({ enabled: false, clients: [] });
      });
    return () => {
      cancelled = true;
    };
  }, [leaseModalTarget, isGmUi, campaignId, sessionId]);

  const peerIncomingInvites = useMemo(
    () => peerPendingInvites.filter((i) => i.recipientUserId === snapshot.you),
    [peerPendingInvites, snapshot.you],
  );
  const peerOutgoingInvites = useMemo(
    () => peerPendingInvites.filter((i) => i.ownerUserId === snapshot.you),
    [peerPendingInvites, snapshot.you],
  );

  const handlePeerOfferSubmit = useCallback(
    async (payload: {
      gmHeroId: string;
      recipientUserId: string;
      scopeKind: PeerDelegationScopeKind;
      maxRoundsCount?: number;
      ttlMinutes: number;
      inviteTtlMinutes: number;
      allowedResources: GmPcResourcePermissions;
      note?: string;
    }) => {
      setPeerBusy(true);
      try {
        await gmFetch(`/api/mesa/${campaignId}/sessoes/${sessionId}/peer-delegation`, {
          method: "POST",
          json: {
            ...payload,
            expectedRevision: snapshot.revision,
            idempotencyKey: newIdempotencyKey("peeroffer"),
          },
        });
        setShowPeerInviteModal(false);
        onReload();
      } finally {
        setPeerBusy(false);
      }
    },
    [campaignId, sessionId, snapshot.revision, onReload],
  );

  const handleRespondPeerInvite = useCallback(
    async (inviteId: string, action: "accept" | "decline" | "cancel") => {
      setPeerBusy(true);
      try {
        await gmFetch(
          `/api/mesa/${campaignId}/sessoes/${sessionId}/peer-delegation/invites/${inviteId}`,
          {
            method: "POST",
            json: {
              action,
              expectedRevision: snapshot.revision,
              idempotencyKey: newIdempotencyKey(`peerinv_${action}`),
            },
          },
        );
        onReload();
      } finally {
        setPeerBusy(false);
      }
    },
    [campaignId, sessionId, snapshot.revision, onReload],
  );

  const handleTerminatePeerLease = useCallback(
    async (leaseId: string, action: "reclaim" | "return" | "revoke") => {
      setPeerBusy(true);
      try {
        await gmFetch(
          `/api/mesa/${campaignId}/sessoes/${sessionId}/peer-delegation/leases/${leaseId}`,
          {
            method: "POST",
            json: {
              action,
              expectedRevision: snapshot.revision,
              idempotencyKey: newIdempotencyKey(`peerterm_${action}`),
            },
          },
        );
        onReload();
      } finally {
        setPeerBusy(false);
      }
    },
    [campaignId, sessionId, snapshot.revision, onReload],
  );
  const canResolveCombatRoll = useCallback(
    (req: PendingRollRequest): boolean => {
      if (paused) return false;
      const unit = encounter?.combat.combatants.find((c) => c.id === req.actorId);
      const isPlayerOwned = unit
        ? Boolean(unit.ownerId || unit.kind === "pc" || unit.companionMeta)
        : req.authorizedController === "player";
      const nowMs = snapshot.serverNowMs ?? Date.now();
      const lease = (snapshot.activePcControlLeases ?? []).find(
        (l) => l.combatantId === req.actorId && Date.parse(l.expiresAt) > nowMs,
      );
      if (isGmUi) {
        if (isPlayerOwned) {
          return lease?.controller === "gm_manual";
        }
        const liveCtrl = gmEncounter?.unitControl?.[req.actorId];
        if (liveCtrl !== undefined) {
          return liveCtrl === "manual";
        }
        return req.authorizedController === "gm";
      }
      if (!isPlayerOwned) return false;
      if (lease?.controller === "gm_manual" || lease?.controller === "game_ai") {
        return false;
      }
      const liveOwnerId = unit ? (unit.ownerId ?? null) : (req.authorizedOwnerUserId ?? null);
      if (liveOwnerId) return liveOwnerId === snapshot.you;
      if (myHeroId && req.actorId === myHeroId) return true;
      if (myHeroId && unit?.companionMeta?.ownerCombatantId === myHeroId) return true;
      return false;
    },
    [
      paused,
      isGmUi,
      snapshot.activePcControlLeases,
      snapshot.serverNowMs,
      snapshot.you,
      myHeroId,
      encounter?.combat.combatants,
      gmEncounter?.unitControl,
    ],
  );
  const canActInCombat = ownCombatTurn && !busy;

  const myMemberVitals = myHeroId
    ? (snapshot.members.find((m) => m.heroId === myHeroId)?.vitals ?? null)
    : null;
  const mySheetBuild =
    showMySheetModal && snapshot.viewerRole === "player" && myHeroId
      ? (snapshot.scene.party.find((h) => h.id === myHeroId) ?? null)
      : null;
  const mySheetCombatant = mySheetBuild
    ? (encounter?.combat.combatants.find((c) => c.id === myHeroId) ??
      combatantFromBuild(mySheetBuild, { x: 0, y: 0 }))
    : null;

  const boardCombat = useMemo(() => {
    if (encounter) return encounter.combat;
    return buildPreviewCombatFromScene(snapshot.scene);
  }, [encounter, snapshot.scene]);

  const diceStylesByUserId = useMemo(() => {
    const map: Record<string, DiceCustomization | null | undefined> = {};
    for (const member of snapshot.members) {
      map[member.userId] = member.diceStyle ?? null;
    }
    return map;
  }, [snapshot.members]);

  const heroOwnerByHeroId = useMemo(() => {
    const map: Record<string, string> = {};
    for (const member of snapshot.members) {
      if (member.heroId) map[member.heroId] = member.userId;
    }
    for (const hero of snapshot.scene.party) {
      if (hero.ownerId) map[hero.id] = hero.ownerId;
    }
    return map;
  }, [snapshot.members, snapshot.scene.party]);

  const gmUserId = useMemo(
    () => snapshot.members.find((m) => m.role === "gm")?.userId ?? null,
    [snapshot.members],
  );

  const presentation = useCombatPresentation({
    combat: boardCombat,
    phone,
    skipInitialPlayback: true,
    presentationEpoch,
    boardRef,
    stageRef,
    you: snapshot.you,
    diceStylesByUserId,
  });

  const sceneDice = useSceneDicePresentation({
    events: snapshot.events,
    inCombat: Boolean(encounter),
    has3dBoard: !isTheaterMode,
    muted: presentation.muted,
    presentationEpoch,
    you: snapshot.you,
    diceStylesByUserId,
    heroOwnerByHeroId,
    gmUserId,
  });

  const activeBoardDice =
    encounter && presentation.view.playing
      ? presentation.boardDice
      : sceneDice.boardDice ?? (encounter ? presentation.boardDice : undefined);
  const activeDiceCardView =
    encounter && presentation.view.batch
      ? presentation.view
      : sceneDice.view.batch
        ? sceneDice.view
        : presentation.view;
  const handleBoardDiceSettled = useCallback(() => {
    if (encounter && presentation.view.playing) {
      presentation.notifySettled();
    } else if (sceneDice.view.playing) {
      sceneDice.notifySettled();
    } else if (encounter) {
      presentation.notifySettled();
    }
  }, [encounter, presentation, sceneDice]);

  useEffect(() => {
    setSceneMuted(presentation.muted);
  }, [presentation.muted]);

  const playerSheetCallbacks = useMemo(
    () =>
      createCampaignHeroSheetCallbacks(campaignId, {
        onSynced: () => {
          onReload();
        },
      }),
    [campaignId, onReload],
  );

  const gmInspectedSheetCallbacks = useMemo(
    () =>
      gmInspectedId
        ? createCampaignHeroSheetCallbacks(campaignId, {
            heroId: gmInspectedId,
            onSynced: () => {
              onReload();
            },
          })
        : null,
    [campaignId, gmInspectedId, onReload],
  );

  // Atalho "C" para abrir/fechar a ficha do jogador (igual à Arena) e Escape para fechar modais
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target;
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        (target instanceof HTMLElement && target.isContentEditable)
      ) {
        return;
      }
      if (event.key === "Escape") {
        setShowMySheetModal(false);
        setGmInspectedId(null);
        setShowTransferModal(false);
        setLeaseModalTarget(null);
        return;
      }
      if (
        event.key.toLowerCase() === "c" &&
        !event.metaKey &&
        !event.ctrlKey &&
        !event.altKey &&
        !leaseModalTarget &&
        snapshot.viewerRole === "player" &&
        myHeroId
      ) {
        event.preventDefault();
        setShowMySheetModal((open) => {
          if (!open) {
            setMySheetInitialTab("bag");
            setMySheetOpenSeq((seq) => seq + 1);
          }
          return !open;
        });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [snapshot.viewerRole, myHeroId, leaseModalTarget]);

  const sendCombatAction = useCallback(
    (action: CombatAction) => {
      void sendCommand({ type: "combat_action", action });
    },
    [sendCommand],
  );

  const snapshotMembers = snapshot.members;
  const memberVitalsByHeroId = useMemo(() => {
    const map = new Map<string, (typeof snapshotMembers)[number]["vitals"]>();
    for (const member of snapshotMembers) {
      if (member.heroId && member.vitals) {
        map.set(member.heroId, member.vitals);
      }
    }
    return map;
  }, [snapshotMembers]);

  const handlePrepareAnyspellSession = useCallback(
    async (heroId: string, payload: AnyspellPreparePayload): Promise<boolean> => {
      const receipt = await sendCommand({
        type: "anyspell_prepare",
        heroId,
        domainSlotCircle: payload.domainSlotCircle,
        spellId: payload.spellId,
        entryId: payload.entryId,
        progressionId: payload.progressionId,
        ...(payload.arcaneListId ? { arcaneListId: payload.arcaneListId } : {}),
        sourceKind: payload.sourceKind,
        ...(payload.sourceInstanceId ? { sourceInstanceId: payload.sourceInstanceId } : {}),
        ...(payload.gmAuditNote ? { gmAuditNote: payload.gmAuditNote } : {}),
      });
      return Boolean(receipt);
    },
    [sendCommand],
  );

  const handleCastManualAnyspellSession = useCallback(
    async (heroId: string, entryId: string): Promise<boolean> => {
      const receipt = await sendCommand({
        type: "anyspell_cast_manual",
        heroId,
        entryId,
      });
      return Boolean(receipt);
    },
    [sendCommand],
  );

  const waitingHint = paused
    ? "Combate pausado pelo mestre"
    : initiativePending
      ? "Rolagem de iniciativa em andamento"
      : blockingRolls
        ? "Aguardando rolagem interativa"
        : summonManagedTurn
          ? activeActor
            ?"Subturno da invocação: "+activeActor.name
            :snapshot.viewerRole==="player"&&snapshot.snaPilot?.stage==="placement"
              ?snapshot.snaPilot.activeCast?.needsCountRoll
                ?"Conjuração concluída: role a quantidade oficial no painel"
                :"Conjuração concluída: escolha a posição da invocação no painel"
              :"Aguardando resolução da invocação"
          : currentActorHidden
          ? "Movimento nas sombras..."
          : isGmUi && activeActor && !isActorNonPlayer
            ? activeActorLease?.controller === "game_ai"
              ? `IA local temporária ativa para ${activeActor.name}`
              : `Vez de ${activeActor.name} (jogador)`
            : `Aguardando a vez de ${activeActor?.name ?? "outro participante"}`;

  const fallImpactScope = useScopedFallImpactPreview(
    `${snapshot.sessionId}:${encounter?.runId ?? ""}:${snapshot.viewerRole}:${snapshot.you}:${snapshot.viewingAsPlayer}:${snapshot.viewingAsHeroId ?? ""}:${viewAsHeroId ?? ""}:${activeActor?.id ?? ""}:${encounter?.combat.round ?? ""}:${encounter?.combat.turnIndex ?? ""}:${presentationEpoch}`,
    Boolean(encounter?.combat.fallImpactEnabled && canActInCombat && !presentation.presenting),
  );

  const tactical = useTacticalControls({
    combat: encounter?.combat ?? null,
    actor: activeActor,
    legal: legalActions,
    ownTurn: ownCombatTurn,
    canActNow: canActInCombat,
    busy,
    presenting: presentation.presenting,
    phone,
    hasPendingAoo: Boolean(pendingAoo),
    canReactAoo: canResolvePendingAoo,
    waitingHint,
    onAction: sendCombatAction,
  });

  const boardDisplayCombat = useMemo(() => {
    if (!encounter) return boardCombat;
    if (tactical.previewFacing === null || !activeActor) return presentation.displayCombat;
    return {
      ...presentation.displayCombat,
      combatants: presentation.displayCombat.combatants.map((c) =>
        c.id === activeActor.id ? { ...c, facing: tactical.previewFacing! } : c,
      ),
    };
  }, [encounter, boardCombat, presentation.displayCombat, tactical.previewFacing, activeActor]);

  const aooInstanceKey =
    pendingAoo && encounter
      ? (encounter.clock?.aooKey ??
        `${encounter.combat.round}:${encounter.combat.log.length}:${pendingAoo.reactorId}:${pendingAoo.moverId}`)
      : null;

  // AoO com prioridade sobre modais/bottom sheets abertos
  if (
    canResolvePendingAoo &&
    aooInstanceKey &&
    closedForAoo !== aooInstanceKey &&
    (showMySheetModal || gmInspectedId || showTransferModal || activeArtifactModal || mobileSheet)
  ) {
    setClosedForAoo(aooInstanceKey);
    if (showMySheetModal) setShowMySheetModal(false);
    if (gmInspectedId) setGmInspectedId(null);
    if (showTransferModal) setShowTransferModal(false);
    if (activeArtifactModal) setActiveArtifactModal(null);
    if (mobileSheet) setMobileSheet(null);
  }

  // Timer opcional de AoO (desligado por padrão — pausa congela o saldo restante)
  const aooTimerSeconds = snapshot.settings.aooTimerSeconds ?? null;
  const aooTotalMs = aooTimerSeconds && aooTimerSeconds > 0 ? aooTimerSeconds * 1000 : 0;
  const aooClock = encounter?.clock;
  const aooDeadlineMs =
    pendingAoo && aooTimerSeconds && aooTimerSeconds > 0 && !paused && aooClock?.aooDeadlineAt
      ? Date.parse(aooClock.aooDeadlineAt)
      : null;

  useEffect(() => {
    if (aooDeadlineMs === null || !Number.isFinite(aooDeadlineMs)) return;
    const id = window.setInterval(() => {
      setAooNowMs(Date.now());
    }, 100);
    return () => window.clearInterval(id);
  }, [aooDeadlineMs]);

  const aooLeftMs: number | null =
    !pendingAoo || !aooTimerSeconds || aooTimerSeconds <= 0
      ? null
      : paused
        ? typeof aooClock?.aooRemainingMs === "number"
          ? Math.max(0, aooClock.aooRemainingMs)
          : aooTotalMs
        : aooDeadlineMs !== null && Number.isFinite(aooDeadlineMs)
          ? Math.min(aooTotalMs, Math.max(0, aooDeadlineMs - aooNowMs))
          : typeof aooClock?.aooRemainingMs === "number"
            ? Math.max(0, aooClock.aooRemainingMs)
            : null;

  useEffect(() => {
    if (
      !pendingAoo ||
      !canResolvePendingAoo ||
      paused ||
      busy ||
      presentation.presenting ||
      aooLeftMs === null ||
      aooLeftMs > 0 ||
      !aooInstanceKey
    ) {
      return;
    }
    if (aooAutoDeclinedKeyRef.current === aooInstanceKey) return;
    aooAutoDeclinedKeyRef.current = aooInstanceKey;
    void sendCommand({
      type: "combat_action",
      action: { type: "decline-aoo", actorId: pendingAoo.reactorId },
    });
  }, [
    pendingAoo,
    canResolvePendingAoo,
    paused,
    busy,
    presentation.presenting,
    aooLeftMs,
    aooInstanceKey,
    sendCommand,
  ]);

  const heroStances = useMemo(() => {
    const out: Record<string, HeroSceneStance> = {};
    for (const [id, p] of Object.entries(snapshot.scene.placements)) {
      out[id] = p.stance;
    }
    return out;
  }, [snapshot.scene.placements]);

  // Cena 3D: movimento livre por todo o mapa (sem trava artificial de ±2 células)
  const sceneHighlights: HighlightSquare[] = useMemo(() => {
    if (encounter || snapshot.phase !== "scene") return [];
    if (pickingSoundOrigin) {
      return [{ x: customSoundOrigin.x, y: customSoundOrigin.y, tone: "ranged" }];
    }
    return [];
  }, [encounter, snapshot.phase, pickingSoundOrigin, customSoundOrigin]);

  const sceneExplorationMarkers: BoardExplorationMarker[] = useMemo(() => {
    if (encounter || isTheaterMode) return [];
    const markers: BoardExplorationMarker[] = [];
    for (const clue of snapshot.scene.sceneClues) {
      const pos = parseCellString(clue.cell);
      if (!pos) continue;
      markers.push({
        id: `clue:${clue.id}`,
        x: pos.x,
        y: pos.y,
        kind: "clue",
        label: clue.title,
      });
    }
    for (const trap of snapshot.scene.sceneTraps) {
      const pos = parseCellString(trap.cell);
      if (!pos) continue;
      markers.push({
        id: `trap:${trap.id}`,
        x: pos.x,
        y: pos.y,
        kind: "mechanism",
        label: trap.name,
        looted: trap.triggered,
      });
    }
    return markers;
  }, [encounter, isTheaterMode, snapshot.scene.sceneClues, snapshot.scene.sceneTraps]);

  const inspectedMarkerDetail = useMemo(() => {
    if (!inspectedMarkerId) return null;
    if (inspectedMarkerId.startsWith("clue:")) {
      const clueId = inspectedMarkerId.slice(5);
      const clue = snapshot.scene.sceneClues.find((c) => c.id === clueId);
      if (!clue) return null;
      return {
        kind: "Pista" as const,
        title: clue.title,
        text: clue.text,
        badge: clue.checkLabel,
      };
    }
    if (inspectedMarkerId.startsWith("trap:")) {
      const trapId = inspectedMarkerId.slice(5);
      const trap = snapshot.scene.sceneTraps.find((t) => t.id === trapId);
      if (!trap) return null;
      return {
        kind: "Mecanismo / Perigo" as const,
        title: trap.name,
        text: trap.triggered
          ? "Já disparada."
          : isGmUi
            ? `${trap.saveOrSkill} · ${trap.damageOrEffect}`
            : "Perigo detectado neste ponto do terreno.",
        badge: trap.cell ? `Célula ${trap.cell}` : undefined,
      };
    }
    return null;
  }, [inspectedMarkerId, snapshot.scene.sceneClues, snapshot.scene.sceneTraps, isGmUi]);

  const partyIds = useMemo(() => snapshot.scene.party.map((h) => h.id), [snapshot.scene.party]);
  const currentDamage = useMemo(
    () =>
      encounter
        ? tallyDamage(encounter.combat.log.slice(0, presentation.view.logSeen), partyIds, encounter.combat.combatants)
        : {},
    [encounter, presentation.view.logSeen, partyIds],
  );

  function handleSquareClick(pos: Position) {
    if (busy) return;
    if (pickingSoundOrigin) {
      setCustomSoundOrigin(pos);
      setPickingSoundOrigin(false);
      return;
    }
    if (visionTool && isGmUi) {
      if (visionTool.kind === "place-light") {
        const preset = LIGHT_SOURCE_PRESETS[visionTool.lightKind];
        void sendCommand({
          type: "vision_upsert_light",
          source: {
            id: `gm-light-${Date.now().toString(36)}`,
            label: preset.label,
            kind: preset.kind,
            anchor: { kind: "cell", position: pos },
            brightFeet: preset.brightFeet,
            dimFeet: preset.dimFeet,
            active: true,
            colorHex: preset.colorHex,
          },
        });
        setVisionTool(null);
      } else {
        const map = encounter ? encounter.combat.map : snapshot.scene.map;
        const cells: Position[] = [];
        for (let dy = -1; dy <= 1; dy += 1) {
          for (let dx = -1; dx <= 1; dx += 1) {
            const cx = pos.x + dx;
            const cy = pos.y + dy;
            if (cx >= 0 && cy >= 0 && cx < map.width && cy < map.height) {
              cells.push({ x: cx, y: cy });
            }
          }
        }
        void sendCommand({
          type: "vision_gm_brush",
          action: visionTool.kind === "brush-reveal" ? "reveal" : "hide",
          cells,
        });
      }
      return;
    }
    if (pickingMoveTargetId && isGmUi) {
      void sendCommand({
        type: "gm_intervene",
        intervention: {
          kind: "move_token",
          combatantId: pickingMoveTargetId,
          position: pos,
          reason: "Reposicionado pelo mestre no tabuleiro",
        },
      });
      setPickingMoveTargetId(null);
      return;
    }
    if (snapshot.phase === "scene" && !encounter && effectiveSceneHeroId) {
      void sendCommand({
        type: "scene_move_hero",
        heroId: effectiveSceneHeroId,
        position: pos,
      });
      return;
    }
    if (encounter) {
      tactical.handleSquare(pos);
    }
  }

  function handleTokenClick(tokenId: string) {
    if (busy) return;
    if (snapshot.phase === "scene" && !encounter) {
      if (isGmUi || tokenId === myHeroId) {
        setSelectedHeroId(tokenId);
      }
      return;
    }
    if (encounter) {
      tactical.handleToken(tokenId);
    }
  }

  function handleBoardDrop(pos: Position): boolean {
    if (busy) return false;
    if (encounter) {
      return tactical.tryMove(pos);
    }
    handleSquareClick(pos);
    return true;
  }

  const activeActorOwnerMember =
    activeActor?.team === "party" && activeActor.ownerId
      ? (snapshot.members.find((m) => m.userId === activeActor.ownerId) ?? null)
      : null;
  const activeActorOwnerPresence = activeActorOwnerMember
    ? resolveMemberPresenceState(activeActorOwnerMember)
    : null;
  const activeActorOwnerPref = activeActorOwnerMember
    ? normalizeMemberAbsencePreference(activeActorOwnerMember.absencePreference)
    : null;
  const pendingAooReactor = pendingAoo
    ? (boardCombat.combatants.find((c) => c.id === pendingAoo.reactorId) ?? null)
    : null;
  const pendingAooLease = pendingAooReactor
    ? (activeLeaseByCombatantId.get(pendingAooReactor.id) ?? null)
    : null;
  const pendingAooOwnerMember =
    pendingAooReactor?.team === "party" && pendingAooReactor.ownerId
      ? (snapshot.members.find((m) => m.userId === pendingAooReactor.ownerId) ?? null)
      : null;
  const pendingAooOwnerPresence = pendingAooOwnerMember
    ? resolveMemberPresenceState(pendingAooOwnerMember)
    : null;
  const pendingAooOwnerPref = pendingAooOwnerMember
    ? normalizeMemberAbsencePreference(pendingAooOwnerMember.absencePreference)
    : null;

  const canTakeOverAbsentPc = (
    ownerPresence: GmSessionPresenceState | null,
    ownerPref: ReturnType<typeof normalizeMemberAbsencePreference> | null,
  ): { allowed: boolean; reason: string | null } => {
    if (!snapshot.pcTemporaryControlEnabled) {
      return {
        allowed: false,
        reason: "Controle temporário desligado pela flag do ambiente.",
      };
    }
    if (!campaignAbsencePolicy.allowTemporaryControl) {
      return {
        allowed: false,
        reason: "Política da campanha não habilita controle temporário (configure em Sessões & Grupo).",
      };
    }
    if (ownerPresence === "online") {
      return {
        allowed: false,
        reason: "Jogador está Online na mesa — jogadores presentes não podem ser substituídos.",
      };
    }
    if (ownerPresence !== "absent") {
      return {
        allowed: false,
        reason: "Presença indeterminada — aguarde confirmação de ausência ou use Pular turno.",
      };
    }
    const manualOk = Boolean(campaignAbsencePolicy.allowGmManual && ownerPref?.allowGmManual);
    const aiOk = Boolean(campaignAbsencePolicy.allowLocalAi && ownerPref?.allowLocalAi);
    const copilotOk = Boolean(
      campaignAbsencePolicy.allowExternalCopilot && ownerPref?.allowExternalCopilot,
    );
    if (!manualOk && !aiOk && !copilotOk) {
      return {
        allowed: false,
        reason: "Jogador não autorizou Manual, IA local nem Copiloto durante ausência. Use Aguardar, Pular turno ou Ensaio.",
      };
    }
    return { allowed: true, reason: null };
  };

  const myActiveLease = myHeroId ? (activeLeaseByCombatantId.get(myHeroId) ?? null) : null;
  const visibleReclaimNotices = (snapshot.recentlyReclaimedNotices ?? []).filter(
    (n) => !dismissedReclaimIds[n.leaseId],
  );

  const eligibleArtifactPowers = useMemo(() => {
    if (!activeActor || !(isGmUi || activeActor.ownerId === snapshot.you)) return [];
    return (activeActor.artifactPowers ?? []).filter(
      (p) =>
        !p.secret &&
        (!p.requireIdentified || p.identified) &&
        (!p.requireEquipped || p.equipState === "equipped") &&
        (p.remainingUses === null || p.remainingUses > 0) &&
        (p.kind === "substitute-prepared-spell" ||
          (p.kind === "gm-adjudicated" &&
            (isGmUi || Boolean(p.adjudicatedConfig?.allowPlayerTrigger)))),
    );
  }, [activeActor, isGmUi, snapshot.you]);

  const ownerMajorCloakView=encounter&&activeActor?projectMajorCloakOwnerView(encounter.combat,activeActor):null;
  const ownerMajorCloak=Boolean(!isGmUi&&ownCombatTurn&&activeActor&&activeActor.ownerId===snapshot.you&&
    ownerMajorCloakView&&ownerMajorCloakView.remaining!==null);
  const ownerAlignWeapon=Boolean(!isGmUi&&ownCombatTurn&&activeActor?.ownerId===snapshot.you&&activeActor&&encounter?.combat.alignWeaponLocalEligibleEntries?.[activeActor.id]?.length);
  const actionBarExtraSlot =
    ownerAlignWeapon || ownerMajorCloak ||
    (ownCombatTurn && activeActor?.companionMeta && encounter) ||
    (ownCombatTurn && eligibleArtifactPowers.length > 0 && activeActor) ||
    (isGmUi && activeActorLease && (ownCombatTurn || activeActorLease.controller === "copilot")) ||
    (!isGmUi && myActiveLease) ? (
      <>
        {ownerAlignWeapon&&encounter&&activeActor&&<AlignWeaponControl combat={encounter.combat} actor={activeActor} legal={legalActions} disabled={busy||paused||presentation.presenting} onAction={sendCombatAction} hostLabel="Piloto Mesa"/>}
        {ownerMajorCloak&&encounter&&activeActor&&<MajorCloakControl combat={encounter.combat} actor={activeActor}
          legal={legalActions} disabled={busy||paused||presentation.presenting}
          onAction={action=>sendCombatAction({...action,roundItemEncounterId:encounter.combat.roundItemContext?.encounterId})}/>}
        {ownCombatTurn && activeActor?.companionMeta && encounter && (
          <button
            type="button"
            disabled={busy || paused || presentation.presenting}
            title={`Executa a IA conservadora do companheiro seguindo o comando ativo (${
              ANIMAL_COMPANION_TRICKS.find(
                (t) => t.id === activeActor.activeCompanionCommand?.trickId,
              )?.labelPt ?? "Defender"
            })`}
            onClick={() =>
              void sendCombatAction(chooseCompanionAction(encounter.combat, activeActor))
            }
            className={`shrink-0 rounded-xl border border-amber-400/55 bg-amber-950/85 px-3 font-semibold text-amber-100 hover:bg-amber-900/85 disabled:opacity-50 ${
              phone ? "h-10 text-xs" : "py-1.5 text-xs shadow-lg"
            }`}
          >
            Seguir comando (
            {ANIMAL_COMPANION_TRICKS.find(
              (t) => t.id === activeActor.activeCompanionCommand?.trickId,
            )?.labelPt ?? "Defender"}
            )
          </button>
        )}
        {isGmUi && activeActorLease && (ownCombatTurn || activeActorLease.controller === "copilot") && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleRevokeOrReclaimLease(activeActorLease.id, "revoke")}
            className={`shrink-0 rounded-xl border border-amber-500/70 bg-amber-950/75 px-3 font-semibold text-amber-200 hover:bg-amber-900/70 disabled:opacity-50 ${
              phone ? "h-10 text-xs" : "py-1.5 text-xs shadow-lg"
            }`}
          >
            {activeActorLease.controller === "copilot"
              ? "Copiloto MCP · Revogar / Assumir Manual"
              : `${PC_LEASE_CONTROLLER_LABELS[activeActorLease.controller]} · Devolver`}
          </button>
        )}
        {!isGmUi && myActiveLease && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleRevokeOrReclaimLease(myActiveLease.id, "reclaim")}
            className={`shrink-0 rounded-xl bg-emerald-700 px-3 font-semibold text-white hover:bg-emerald-600 disabled:opacity-50 ${
              phone ? "h-10 text-xs" : "py-1.5 text-xs shadow-lg"
            }`}
          >
            {myActiveLease.controller === "copilot"
              ? "Retomar controle agora"
              : "Retomar controle"}
          </button>
        )}
        {ownCombatTurn &&
          activeActor &&
          eligibleArtifactPowers.map((p) => (
            <button
              key={`${p.instanceId}:${p.powerId}`}
              type="button"
              disabled={busy || paused || presentation.presenting}
              onClick={() => setActiveArtifactModal({ actor: activeActor, power: p })}
              className={`shrink-0 rounded-xl border border-[#d4a054]/60 bg-[#321f12] px-3 font-semibold text-[#f0c36a] hover:bg-[#3f2716] disabled:opacity-50 ${
                phone ? "h-10 text-xs" : "py-1.5 text-xs shadow-lg"
              }`}
            >
              ✦ {p.powerName}
              {p.remainingUses !== null ? ` (${p.remainingUses}/${p.maxUses ?? "?"})` : ""}
            </button>
          ))}
      </>
    ) : null;

  const displayActiveActor = activeActor
    ? (boardDisplayCombat.combatants.find((c) => c.id === activeActor.id) ?? activeActor)
    : null;
  const myCombatant = myHeroId
    ? (boardDisplayCombat.combatants.find((c) => c.id === myHeroId) ?? null)
    : null;
  const heroCardActor = isGmUi
    ? displayActiveActor
    : displayActiveActor && displayActiveActor.ownerId === snapshot.you
      ? displayActiveActor
      : (myCombatant ??
        (displayActiveActor && displayActiveActor.team === "party" ? displayActiveActor : null));

  const myLiveEffectCount = useMemo(() => {
    if (encounter && myCombatant) {
      return (
        (myCombatant.activeEffects ?? []).filter((e) => !isInstantaneousOrExpiredEffect(e)).length +
        (myCombatant.activeTransformation ? 1 : 0) +
        ((myCombatant.tempHp ?? 0) > 0 ? 1 : 0)
      );
    }
    if (myMemberVitals) {
      return (
        (myMemberVitals.activeEffects ?? []).filter((e) => !isInstantaneousOrExpiredEffect(e)).length +
        (myMemberVitals.activeTransformation ? 1 : 0) +
        ((myMemberVitals.tempHp ?? 0) > 0 ? 1 : 0)
      );
    }
    return 0;
  }, [encounter, myCombatant, myMemberVitals]);

  const handleOpenHeroCardEffects = useMemo(() => {
    if (!heroCardActor) return undefined;
    if (isGmUi) {
      const partyHero = snapshot.scene.party.find((h) => h.id === heroCardActor.id);
      if (partyHero) return () => openGmInspectSheet(partyHero.id, "effects");
      return undefined;
    }
    if (snapshot.viewerRole === "player" && myHeroId && heroCardActor.id === myHeroId) {
      return () => openMySheet("effects");
    }
    return undefined;
  }, [heroCardActor, isGmUi, myHeroId, openGmInspectSheet, openMySheet, snapshot.scene.party, snapshot.viewerRole]);

  const turnBannerText = !encounter
    ? ""
    : paused
      ? ""
      : currentActorHidden
        ? "Movimento nas sombras..."
        : activeActor
          ? ownCombatTurn
            ? activeActorLease
              ? `Sua vez — ${activeActor.name} (${PC_LEASE_CONTROLLER_LABELS[activeActorLease.controller]})`
              : `Sua vez — ${activeActor.name}`
            : `Vez de ${activeActor.name}`
          : "";

  const combatActionBar = encounter ? (
    <ActionBar
      key={encounter.combat.fallImpactEnabled === true ? fallImpactScope.actionBarKey : undefined}
      actor={ownsCurrentActor ? activeActor : null}
      fallImpactMap={encounter.combat.fallImpactEnabled === true ? encounter.combat.map : undefined}
      onFallImpactPreview={fallImpactScope.onFallImpactPreview}
      mode={tactical.effectiveMode}
      spellId={tactical.effectiveSpellId}
      spellEntryId={tactical.effectiveSpellEntryId}
      legal={legalActions}
      hint={tactical.turnHint}
      result={
        phone && presentation.view.batch && presentation.view.visibleStages.length > 0 ? (
          <DiceResultLine batch={presentation.view.batch} stages={presentation.view.visibleStages} />
        ) : null
      }
      disabled={!canActInCombat || presentation.presenting}
      hotkeysEnabled={
        !showMySheetModal &&
        !gmInspectedId &&
        !showTransferModal &&
        !activeArtifactModal &&
        !showWrapUp &&
        !mobileSheet &&
        !leaseModalTarget
      }
      phone={phone}
      targets={tactical.targets}
      accessibleTargets={!phone && !presentation.presenting}
      combatantNames={tactical.combatantNames}
      attackChoice={tactical.activeAttackChoice}
      naturalManeuver={tactical.naturalManeuver}
      attackSequence={tactical.attackSequence}
      fullAttackBlockedReason={tactical.fullAttackBlockedReason}
      emptyAttackTargetsMessage={tactical.emptyAttackTargetsMessage}
      damageMode={tactical.activeDamageMode}
      defensiveCast={tactical.activeDefensiveCast}
      climbLabel={tactical.climbButtonLabel}
      onOpenClimb={
        tactical.climbGroups.length > 0
          ? () => tactical.setClimbPromptEdgeId(tactical.climbGroups[0]!.edgeId)
          : undefined
      }
      onTarget={tactical.handleToken}
      onMode={tactical.setMode}
      onAttackChoice={tactical.setAttackChoice}
      fleshrakerPrompt={tactical.fleshrakerPrompt}
      onFleshrakerChoice={tactical.onFleshrakerChoice}
      onDamageMode={tactical.setDamageMode}
      onDefensiveCast={tactical.setDefensiveCast}
      spellCastOptions={tactical.spellCastOptions}
      onSpellCastOptions={tactical.setSpellCastOptions}
      massCastSelection={tactical.massCastSelection}
      massCastCombat={encounter?.combat??null}
      onSpell={tactical.handleSpellSelect}
      onCastManualAnyspell={
        activeActor
          ? (entryId) => {
              void handleCastManualAnyspellSession(activeActor.id, entryId);
            }
          : undefined
      }
      onAction={sendCombatAction}
      onPreviewFacing={tactical.setPreviewFacing}
      movePreview={tactical.movePreview}
      canFlyMode={tactical.canFlyMode}
      flightPreview={tactical.flightPreview}
      flightStallWarning={
        activeActor && encounter ? getFlightStallWarning(encounter.combat, activeActor) : null
      }
      flightSlot={
        activeActor && (tactical.flightSummary || tactical.stackedColumnEntries.length > 1) ? (
          <div className="flex w-full max-w-full min-w-0 flex-col items-center gap-1.5">
            {tactical.stackedColumnEntries.length > 1 && (
              <StackedColumnPicker
                entries={tactical.stackedColumnEntries}
                mode={tactical.effectiveMode}
                phone={phone}
                onSelect={tactical.handleToken}
                onClose={tactical.clearStackedColumn}
              />
            )}
            {tactical.flightSummary && encounter && (
              <FlightControls
                combat={encounter.combat}
                actor={activeActor}
                legal={legalActions}
                mode={tactical.effectiveMode}
                targetElevationFeet={tactical.targetFlightElevationFeet}
                disabled={!canActInCombat || presentation.presenting}
                phone={phone}
                feedback={tactical.flightFeedback}
                onMode={tactical.setMode}
                onTargetElevationChange={tactical.setTargetFlightElevationFeet}
                onFlyAction={(action) => {
                  tactical.setFlightFeedback(null);
                  void sendCombatAction(action);
                }}
                onFeedback={tactical.setFlightFeedback}
              />
            )}
          </div>
        ) : undefined
      }
      extraContextSlot={actionBarExtraSlot}
    />
  ) : null;

  const isMobileCombat = phone && Boolean(encounter);

  const rawVision = snapshot.encounter ? snapshot.encounter.vision : snapshot.scene.vision;
  const boardVision = useMemo(
    () =>
      rawVision && isGmUi && !gmFogContour
        ? { ...rawVision, enabled: false }
        : (rawVision ?? null),
    [rawVision, isGmUi, gmFogContour],
  );

  // Trilha musical dinâmica isolada por sessão GM (Fatia A + Fatia B)
  const { duck: duckMusic } = useDynamicMusic();
  const sessionMusicMutedForAll = Boolean(snapshot.scene.musicMutedForAll);
  const sessionMusicPreset = resolveSafeMusicSessionPreset(snapshot.scene.musicPreset);
  const visibleSessionMusicCombatants = useMemo(() => {
    if (!encounter) return [];
    return filterPublicMusicCombatants(
      encounter.combat.combatants,
      "party",
      rawVision,
      new Set(gmEncounter?.hiddenUnits?.map(unit => unit.unitId) ?? []),
      gmEncounter?.visionState?.stealthedUnits,
    );
  }, [encounter, rawVision, gmEncounter?.hiddenUnits, gmEncounter?.visionState?.stealthedUnits]);

  const desiredSessionMusicTrack = useMemo(
    () =>
      resolveCombatMusicTrack({
        inCombat: Boolean(encounter) && snapshot.phase === "combat",
        combatStatus: encounter?.combat.status ?? null,
        sessionPreset: sessionMusicPreset,
        scenePreset: encounter?.scenePreset ?? snapshot.scene.scenePreset,
        map: encounter?.combat.map ?? snapshot.scene.map,
        ambientLight:
          rawVision?.ambientLight ??
          encounter?.customVisual?.ambientLight ??
          snapshot.scene.customVisual?.ambientLight ??
          null,
        floorStyle:
          encounter?.customVisual?.floorStyle ??
          snapshot.scene.customVisual?.floorStyle ??
          null,
        publicTitle: encounter?.title ?? snapshot.scene.title,
        restrictedVisibility: true,
        visibleCombatants: visibleSessionMusicCombatants,
      }),
    [
      encounter,
      snapshot.phase,
      sessionMusicPreset,
      snapshot.scene.scenePreset,
      snapshot.scene.map,
      snapshot.scene.customVisual?.ambientLight,
      snapshot.scene.customVisual?.floorStyle,
      snapshot.scene.title,
      rawVision?.ambientLight,
      visibleSessionMusicCombatants,
    ],
  );

  const handleToggleSessionGlobalMusicMute = useCallback(
    async (nextMuted: boolean) => {
      if (!isGmUi) return;
      await sendCommand({
        type: "session_set_music",
        musicMutedForAll: nextMuted,
      });
    },
    [isGmUi, sendCommand],
  );

  const handleChangeSessionMusicPreset = useCallback(
    async (preset: MusicSessionPresetId) => {
      if (!isGmUi) return;
      await sendCommand({
        type: "session_set_music",
        musicPreset: preset,
      });
    },
    [isGmUi, sendCommand],
  );

  useRegisterMusicSurface({
    realmKey: `gm-session:${snapshot.sessionId}`,
    realmKind: "gm-session",
    desiredTrackId: desiredSessionMusicTrack,
    globalMutedByGm: sessionMusicMutedForAll,
    sessionPaused: paused,
    canControlSessionMute: isGmUi,
    sessionPreset: sessionMusicPreset,
    sessionActionBusy: busy,
    onToggleGlobalMute: isGmUi ? handleToggleSessionGlobalMusicMute : undefined,
    onChangeSessionPreset: isGmUi ? handleChangeSessionMusicPreset : undefined,
  });

  // Atenuação suave durante narração, estímulos sonoros e impactos relevantes
  const lastDuckedCueIdRef = useRef<string | null>(null);
  useEffect(() => {
    const cueId = snapshot.scene.liveCue?.cueOccurrenceId;
    if (!cueId || lastDuckedCueIdRef.current === cueId) return;
    lastDuckedCueIdRef.current = cueId;
    duckMusic(0.4, 2400);
  }, [snapshot.scene.liveCue?.cueOccurrenceId, duckMusic]);

  const lastDuckedNarrationIdRef = useRef<string | null>(
    (() => {
      for (let i = snapshot.events.length - 1; i >= 0; i--) {
        if (snapshot.events[i]?.kind === "narration") {
          return snapshot.events[i]!.id;
        }
      }
      return null;
    })(),
  );
  useEffect(() => {
    for (let i = snapshot.events.length - 1; i >= 0; i--) {
      const ev = snapshot.events[i];
      if (ev?.kind === "narration") {
        if (lastDuckedNarrationIdRef.current !== ev.id) {
          lastDuckedNarrationIdRef.current = ev.id;
          duckMusic(0.35, 2800);
        }
        break;
      }
    }
  }, [snapshot.events, duckMusic]);

  const lastDuckedCombatFxRef = useRef<unknown>(null);
  useEffect(() => {
    const firstFx = presentation.view.fx[0];
    if (!firstFx || lastDuckedCombatFxRef.current === firstFx) return;
    lastDuckedCombatFxRef.current = firstFx;
    duckMusic(0.62, 950);
  }, [presentation.view.fx, duckMusic]);
  const myHeroBuild = myHeroId
    ? (snapshot.scene.party.find((h) => h.id === myHeroId) ?? null)
    : null;
  const perceptionHeroBuild = effectiveSceneHeroId
    ? (snapshot.scene.party.find((h) => h.id === effectiveSceneHeroId) ?? myHeroBuild)
    : myHeroBuild;
  const perceptionHeroSummary = useMemo(
    () => (perceptionHeroBuild ? summarizeBuild(perceptionHeroBuild) : null),
    [perceptionHeroBuild],
  );
  const myHeroSummary = useMemo(
    () => (myHeroBuild ? summarizeBuild(myHeroBuild) : null),
    [myHeroBuild],
  );
  const perceptionMods = useMemo(
    () => ({
      listen: perceptionHeroSummary
        ? (findSkillLine(perceptionHeroSummary.skills, "listen")?.total ?? 0)
        : 0,
      spot: perceptionHeroSummary
        ? (findSkillLine(perceptionHeroSummary.skills, "spot")?.total ?? 0)
        : 0,
      search: perceptionHeroSummary
        ? (findSkillLine(perceptionHeroSummary.skills, "search")?.total ?? 0)
        : 0,
    }),
    [perceptionHeroSummary],
  );

  const handlePerceptionClick = async (skillId: "listen" | "spot" | "search") => {
    if (!effectiveSceneHeroId) return;
    const receipt = await sendCommand({
      type: "scene_declare_perceived",
      heroId: effectiveSceneHeroId,
    });
    if (receipt?.matched) {
      const choices = receipt.quizChoices ?? [];
      if (choices.length > 0) {
        setPendingPerceptionQuiz({
          heroId: effectiveSceneHeroId,
          skillId,
          cueOccurrenceId: receipt.cueOccurrenceId,
          choices,
          pickedId: null,
        });
      } else {
        await sendCommand({
          type: "scene_resolve_perception",
          heroId: effectiveSceneHeroId,
          skillId,
          ...(receipt.cueOccurrenceId ? { cueOccurrenceId: receipt.cueOccurrenceId } : {}),
        });
      }
    }
  };

  const handlePlayerSheetRoll = () => {
    if (!myHeroId || !myHeroSummary) return;
    if (sheetRollSelection.startsWith("save:")) {
      const saveType = sheetRollSelection.slice(5) as SaveType;
      const saveLabel =
        saveType === "fort" ? "Fortitude" : saveType === "ref" ? "Reflexos" : "Vontade";
      void sendCommand({
        type: "roll_check",
        check: {
          mode: "save",
          targetId: myHeroId,
          saveType,
          sourceLabel: `Teste de ${saveLabel}`,
          visibility: "public",
        },
      });
      return;
    }
    const skillId = sheetRollSelection.startsWith("skill:")
      ? sheetRollSelection.slice(6)
      : sheetRollSelection;
    const line = findSkillLine(myHeroSummary.skills, skillId);
    void sendCommand({
      type: "roll_check",
      check: {
        mode: "skill",
        targetId: myHeroId,
        skillId,
        sourceLabel: line?.name ?? skillId,
        visibility: "public",
      },
    });
  };

  const myPendingCheckRequests = useMemo(() => {
    if (isGmUi || !myHeroId) return [];
    return (snapshot.scene.pendingCheckRequests ?? []).filter(
      (req) =>
        (req.targetHeroIds === "all" || req.targetHeroIds.includes(myHeroId)) &&
        !req.fulfilledHeroIds.includes(myHeroId),
    );
  }, [isGmUi, myHeroId, snapshot.scene.pendingCheckRequests]);

  // Relógio sincronizado para pedidos de teste / armadilhas de cena temporizados (10s)
  const sceneCheckClockOffsetRef = useRef(0);
  const [sceneCheckNowMs, setSceneCheckNowMs] = useState<number>(() => Date.now());
  const hasTimedSceneChecks = (snapshot.scene.pendingCheckRequests ?? []).some(
    (req) => typeof req.deadlineAtMs === "number",
  );
  useEffect(() => {
    if (typeof snapshot.serverNowMs === "number" && Number.isFinite(snapshot.serverNowMs)) {
      sceneCheckClockOffsetRef.current = snapshot.serverNowMs - Date.now();
      setSceneCheckNowMs(Date.now() + sceneCheckClockOffsetRef.current);
    }
  }, [snapshot.serverNowMs]);
  useEffect(() => {
    if (!hasTimedSceneChecks) return;
    const timer = window.setInterval(() => {
      setSceneCheckNowMs(Date.now() + sceneCheckClockOffsetRef.current);
    }, 100);
    return () => window.clearInterval(timer);
  }, [hasTimedSceneChecks]);
  const lastSceneCheckExpireRef = useRef<number>(0);
  useEffect(() => {
    if (!hasTimedSceneChecks || paused) return;
    const hasExpired = (snapshot.scene.pendingCheckRequests ?? []).some(
      (req) => typeof req.deadlineAtMs === "number" && sceneCheckNowMs >= req.deadlineAtMs,
    );
    if (!hasExpired) return;
    const realNow = Date.now();
    if (realNow - lastSceneCheckExpireRef.current < 1500) return;
    lastSceneCheckExpireRef.current = realNow;
    onReload();
  }, [hasTimedSceneChecks, paused, snapshot.scene.pendingCheckRequests, sceneCheckNowMs, onReload]);

  const activeHandout =
    snapshot.scene.activeHandout && snapshot.scene.activeHandout.id !== dismissedHandoutId
      ? snapshot.scene.activeHandout
      : null;

  const partyPlayerMembers = useMemo(
    () => snapshot.members.filter((m) => m.role === "player"),
    [snapshot.members],
  );

  const handleSendSessionMessage = () => {
    const trimmed = msgText.trim();
    if (!trimmed) return;
    if (msgStyle === "whisper" && isGmUi && !msgAudienceUserId) {
      return;
    }
    void sendCommand({
      type: "session_send_message",
      style: msgStyle,
      text: trimmed,
      ...(msgStyle === "npc" && msgSpeaker.trim() ? { speakerName: msgSpeaker.trim() } : {}),
      ...(msgStyle === "whisper" && isGmUi && msgAudienceUserId
        ? { audienceUserIds: [msgAudienceUserId] }
        : {}),
    }).then(() => setMsgText(""));
  };
  const sceneBinderHero = effectiveSceneHeroId
    ? (snapshot.scene.party.find((h) => h.id === effectiveSceneHeroId) ?? null)
    : null;
  const sceneBinderProg = sceneBinderHero
    ? effectiveBinderProgression(sceneBinderHero)
    : null;
  const sceneBinderActivePacts = sceneBinderHero?.binderState?.activePacts ?? [];
  const sceneBinderEligibleVestiges = sceneBinderProg
    ? VESTIGES.filter((v) => v.vestigeLevel <= sceneBinderProg.maxVestigeLevel)
    : [];
  const heroLightItems = (
    [
      { id: "torch", label: "Tocha (6m / 12m)" },
      { id: "lantern-hooded", label: "Lanterna coberta (9m / 18m)" },
      { id: "lantern-bullseye", label: "Lanterna furta-fogo (cone 18m)" },
      { id: "sunrod", label: "Pedra solar (9m / 18m)" },
    ] as const
  ).filter((item) => Boolean(myHeroBuild?.bag?.includes(item.id)));

  return (
    <div
      className="fixed inset-0 z-40 flex flex-col overflow-hidden bg-[#140f0c] text-[#f3e6d0] phone:touch-manipulation phone:pl-[env(safe-area-inset-left)] phone:pr-[env(safe-area-inset-right)] phone:pt-[env(safe-area-inset-top)]"
      onPointerDown={() => {
        if (!audioUnlocked) {
          unlockSceneAudio();
          // Defer state update until after click completes so removing "Ativar áudio"
          // does not shift adjacent header buttons under the user's finger on mobile.
          window.setTimeout(() => setAudioUnlocked(true), 0);
        }
      }}
    >
      {/* Barra superior compacta (funciona em 390px e desktop) */}
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[#3a2a1c] bg-[#1e1510] px-3 py-2 text-xs">
        <div className="flex min-w-0 items-center gap-2">
          <Link
            href={`/mesa/${campaignId}`}
            className="rounded border border-[#3a2a1c] px-2 py-1 text-[11px] text-[#b9a48a] hover:text-[#f0c36a]"
          >
            ← Campanha
          </Link>
          <div className="min-w-0">
            <p className="truncate font-semibold text-[#f0c36a]">{snapshot.campaignTitle}</p>
            <p className="truncate text-[10px] text-[#b9a48a]">
              {snapshot.encounter
                ? `Combate · Rodada ${snapshot.encounter.combat.round}${
                    currentActorHidden
                      ? " · Movimento nas sombras..."
                      : activeActor
                        ? ` · Vez de ${activeActor.name}`
                        : ""
                  }`
                : isTheaterMode
                  ? `Espaço livre · ${snapshot.scene.title}`
                  : `Cena 3D · ${snapshot.scene.title}`}
              {!snapshot.encounter &&
                (snapshot.scene.explorationClock?.elapsedMinutes ?? 0) > 0 &&
                ` · Relógio ${Math.floor(snapshot.scene.explorationClock!.elapsedMinutes)} min ${Math.round((snapshot.scene.explorationClock!.elapsedSeconds ?? snapshot.scene.explorationClock!.elapsedMinutes*60)%60)} s`}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <div className="hidden items-center gap-1 md:flex">
            <Link
              href={`/mesa/${campaignId}?section=world`}
              target="_blank"
              rel="noreferrer"
              className="rounded border border-[#3a2a1c] px-2 py-1 text-[11px] text-[#b9a48a] hover:border-[#d4a054]/60 hover:text-[#f0c36a]"
            >
              Atlas ↗
            </Link>
            <Link
              href={`/mesa/${campaignId}?section=journal`}
              target="_blank"
              rel="noreferrer"
              className="rounded border border-[#3a2a1c] px-2 py-1 text-[11px] text-[#b9a48a] hover:border-[#d4a054]/60 hover:text-[#f0c36a]"
            >
              Diário ↗
            </Link>
            <Link
              href={`/mesa/${campaignId}?section=world&view=npcs`}
              target="_blank"
              rel="noreferrer"
              className="rounded border border-[#3a2a1c] px-2 py-1 text-[11px] text-[#b9a48a] hover:border-[#d4a054]/60 hover:text-[#f0c36a]"
            >
              NPCs ↗
            </Link>
          </div>
          {snapshot.phase === "paused" && (
            <span className="rounded-full bg-amber-600/30 px-2.5 py-0.5 text-[11px] font-semibold text-amber-200">
              PAUSADO
            </span>
          )}
          {!audioUnlocked && (
            <button
              type="button"
              onClick={() => {
                unlockSceneAudio();
                setAudioUnlocked(true);
              }}
              className="rounded border border-[#d4a054]/50 bg-[#2a1d14] px-2 py-1 text-[11px] text-[#f0c36a]"
            >
              Ativar áudio
            </button>
          )}
          <button
            type="button"
            onClick={onToggleCaptions}
            aria-pressed={captionsEnabled}
            title="Alternar legendas acessíveis (CC) para estímulos da cena"
            className={`rounded border px-2 py-1 text-[11px] ${
              captionsEnabled
                ? "border-[#d4a054] bg-[#2e2012] font-semibold text-[#f0c36a]"
                : "border-[#3a2a1c] text-[#b9a48a] hover:text-[#f0c36a]"
            }`}
          >
            CC
          </button>
          <DiceCustomizerButton
            label="Dados"
            className="inline-flex items-center gap-1.5 rounded border border-[#3a2a1c] px-2 py-1 text-[11px] text-[#b9a48a] transition-colors hover:border-[#d4a054]/60 hover:text-[#f0c36a]"
          />
          {sessionMusicMutedForAll && (
            <span
              role="status"
              className="hidden rounded-full border border-amber-500/50 bg-amber-950/60 px-2 py-0.5 text-[10px] font-medium text-amber-200 md:inline-block"
            >
              Música silenciada pelo Mestre
            </span>
          )}
          <MusicMixerControl variant="session" />
          <button
            type="button"
            onClick={() => presentation.setMuted(!presentation.muted)}
            aria-pressed={presentation.muted}
            title={presentation.muted ? "Ativar som de dados e cena" : "Silenciar som"}
            className="rounded border border-[#3a2a1c] px-2 py-1 text-[11px] text-[#b9a48a] hover:text-[#f0c36a]"
          >
            {presentation.muted ? "Mudo" : "Som"}
          </button>
          {!isTheaterMode && (
            <button
              type="button"
              onClick={() => boardRef.current?.resetCamera()}
              className="rounded border border-[#3a2a1c] px-2 py-1 text-[11px] text-[#b9a48a]"
            >
              Câmera
            </button>
          )}
          {rawVision?.enabled && (
            <span className="rounded-full border border-[#5d7ba3]/60 bg-[#141d29] px-2 py-0.5 text-[10px] font-medium text-[#b8d2f4]">
              {isGmUi
                ? gmFogContour
                  ? "Fog (Contorno GM)"
                  : "Fog (GM Livre)"
                : `${rawVision.observerSummary.heroName ? `${rawVision.observerSummary.heroName} · ` : ""}${rawVision.observerSummary.badges.join(" · ")}`}
            </span>
          )}
          {!isGmUi && <UnseenPresenceBadge vision={rawVision} />}
          {isTrueGm && (
            <>
              <button
                type="button"
                onClick={() => {
                  if (viewAsPlayer) {
                    onChangeViewAsPlayer(false);
                    onChangeViewAsHeroId(null);
                  } else {
                    onChangeViewAsPlayer(true);
                  }
                }}
                className={`rounded border px-2 py-1 text-[11px] font-medium ${
                  viewAsPlayer
                    ? "border-sky-500 bg-sky-900/50 text-sky-100"
                    : "border-[#3a2a1c] text-[#b9a48a]"
                }`}
              >
                {viewAsPlayer ? "Sair visão jogador" : "Ver como jogador"}
              </button>
              {isGmUi && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void sendCommand(
                      snapshot.phase === "paused"
                        ? { type: "resume_session" }
                        : { type: "pause_session" },
                    )
                  }
                  className={`rounded px-2.5 py-1 text-[11px] font-semibold text-white ${
                    snapshot.phase === "paused" ? "bg-emerald-700" : "bg-amber-700"
                  }`}
                >
                  {snapshot.phase === "paused" ? "Retomar" : "Pausar"}
                </button>
              )}
            </>
          )}
          {(isTrueGm || snapshot.phase === "closed") && (
            <button
              type="button"
              onClick={() => setShowWrapUp(true)}
              className="rounded border border-[#d4a054]/50 bg-[#261a12] px-2 py-1 text-[11px] font-medium text-[#f0c36a]"
            >
              {snapshot.phase === "closed" ? "Ver Recap" : "Pós-sessão"}
            </button>
          )}
          {!isMobileCombat && (
            <button
              type="button"
              onClick={() => setMobilePanelOpen((v) => !v)}
              className="rounded bg-[#3a2a1c] px-2.5 py-1 text-[11px] text-[#f3e6d0] lg:hidden"
            >
              {mobilePanelOpen ? "Ocultar painel" : "Painel"}
            </button>
          )}
        </div>
      </header>

      {/* Alertas de chegada tardia (GM) ou aviso de exclusão (jogador ausente que entrou tarde) */}
      {isGmUi &&
        snapshot.viewerRole === "gm" &&
        snapshot.lateArrivalNotices &&
        snapshot.lateArrivalNotices.length > 0 && (
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-amber-700/60 bg-amber-950/60 px-3 py-2 text-xs text-amber-100">
            <div className="min-w-0">
              <strong className="text-amber-200">Chegada tardia:</strong>{" "}
              {snapshot.lateArrivalNotices
                .map((n) => `${n.ownerAlias} (${n.heroName})`)
                .join(", ")}{" "}
              conectou-se à sessão.
            </div>
            <button
              type="button"
              onClick={() => {
                if (isMobileCombat) {
                  setMobileSheet("party");
                } else {
                  setSideTab("party");
                  setMobilePanelOpen(true);
                }
              }}
              className="rounded-lg bg-amber-600 px-2.5 py-1 text-[11px] font-semibold text-[#140f0c] hover:bg-amber-500"
            >
              Revisar participação
            </button>
          </div>
        )}
      {!isGmUi &&
        (() => {
          const ownMember = snapshot.members.find((m) => m.userId === snapshot.you);
          const ownPart = ownMember?.participation;
          if (!ownPart || ownPart.mode !== "absent_excluded") return null;
          return (
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-sky-800/60 bg-sky-950/50 px-3 py-2 text-xs text-sky-100">
              <p>
                {ownPart.deferredExclusionActive
                  ? `${ownMember?.heroName ?? "Seu herói"} está no combate atual (você segue no controle), marcado como fora a partir do próximo encontro. O Mestre foi avisado do seu retorno.`
                  : `${ownMember?.heroName ?? "Seu herói"} está fora da formação atual desta sessão (ficha, PV e recursos preservados). O Mestre foi avisado da sua chegada para reinclusão segura.`}
              </p>
            </div>
          );
        })()}

      {/* Corpo principal: Tabuleiro 3D (ou Espaço Livre) + Painel lateral (desktop) / Dock Arena (mobile combate) */}
      <div className="relative flex min-h-0 flex-1 flex-col lg:flex-row">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          {isMobileCombat && (
            <InitiativeStrip
              combat={boardDisplayCombat}
              currentId={currentActorHidden ? undefined : activeActor?.id}
              viewerTeam={isGmUi ? (activeActor?.team ?? "party") : "party"}
              hoverId={hoverId}
              onHover={setHoverId}
            />
          )}

          {/* Tabuleiro 3D ou Espaço Livre (Teatro da Mente) */}
          <div
            ref={stageRef}
            className="relative min-h-0 flex-1 overflow-clip lg:min-h-[38dvh]"
            onScroll={(event) => {
              event.currentTarget.scrollLeft = 0;
              event.currentTarget.scrollTop = 0;
            }}
          >
          {isTheaterMode ? (
            <div className="flex h-full w-full flex-col justify-between overflow-y-auto bg-[radial-gradient(circle_at_top,#2a1d14_0%,#140f0c_68%)] p-5 sm:p-8">
              <div className="mx-auto flex w-full max-w-3xl flex-col gap-5">
                <div className="space-y-2 rounded-2xl border border-[#3a2a1c] bg-[#1d140f]/90 p-5 shadow-xl">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="rounded-full bg-[#d4a054]/20 px-3 py-0.5 text-[11px] font-medium text-[#f0c36a]">
                      Espaço livre · Interpretação (sem mapa)
                    </span>
                    {snapshot.scene.activeAmbientLoops.length > 0 && (
                      <span className="text-[11px] text-emerald-300">
                        ● Áudio ambiente ativo ({snapshot.scene.activeAmbientLoops.length})
                      </span>
                    )}
                  </div>
                  <h2 className="text-xl font-semibold text-[#f3e6d0] sm:text-2xl">
                    {snapshot.scene.title}
                  </h2>
                  <p className="whitespace-pre-line text-xs leading-relaxed text-[#b9a48a]">
                    {snapshot.scene.publicDescription ||
                      "Cena aberta para narração, diálogo, testes de perícia/resistência e soundboard sem grade tática obrigatória. Quando precisar de posicionamento, abra um quadro tático vazio ou um mapa da biblioteca."}
                  </p>
                  {snapshot.scene.sceneClues.length > 0 && (
                    <div className="space-y-1.5 border-t border-[#3a2a1c] pt-2.5">
                      <p className="text-[11px] font-semibold text-[#f0c36a]">Pistas descobertas</p>
                      {snapshot.scene.sceneClues.map((clue) => (
                        <div
                          key={clue.id}
                          className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] p-2 text-xs text-[#e6d7be]"
                        >
                          <strong>{clue.title}:</strong> {clue.text}
                        </div>
                      ))}
                    </div>
                  )}
                  {isGmUi && (
                    <div className="flex flex-wrap gap-2 pt-2">
                      <button
                        type="button"
                        disabled={busy || snapshot.phase === "paused"}
                        onClick={() =>
                          void sendCommand({
                            type: "scene_set_map",
                            mapRef: DEFAULT_BLANK_GRID_MAP_REF,
                          })
                        }
                        className="rounded-lg bg-[#c45c26] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#d9692f] disabled:opacity-50"
                      >
                        Abrir quadro tático vazio (16×12)
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSideTab("gm");
                          setMobilePanelOpen(true);
                        }}
                        className="rounded-lg border border-[#d4a054]/60 px-3.5 py-2 text-xs font-medium text-[#f0c36a] hover:bg-[#d4a054]/10"
                      >
                        Escolher mapa / iniciar encontro
                      </button>
                    </div>
                  )}
                </div>

                {/* Elenco na cena */}
                <div className="space-y-2.5">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[#d4a054]">
                    Grupo na mesa ({snapshot.members.filter((m) => m.heroId).length} herói(s))
                  </h3>
                  {snapshot.members.filter((m) => m.heroId).length === 0 ? (
                    <div className="rounded-xl border border-dashed border-[#3a2a1c] bg-[#18110d]/80 p-4 text-xs text-[#8f7b65]">
                      Nenhum herói vinculado ainda. Você pode usar o Soundboard, rolar dados ou
                      convidar jogadores no painel da campanha.
                    </div>
                  ) : (
                    <div className="grid gap-3 sm:grid-cols-2">
                      {snapshot.members
                        .filter((m) => m.heroId)
                        .map((m) => {
                          const stance =
                            (m.heroId && snapshot.scene.placements[m.heroId]?.stance) || "awake";
                          return (
                            <div
                              key={m.userId}
                              className="flex items-center justify-between gap-3 rounded-xl border border-[#3a2a1c] bg-[#1b130f]/90 p-3.5"
                            >
                              <div className="min-w-0">
                                <p className="truncate text-sm font-semibold text-[#f3e6d0]">
                                  {m.heroName}
                                </p>
                                <p className="text-[11px] text-[#b9a48a]">
                                  {m.alias} · Nv {m.heroLevel} · {STANCE_LABELS[stance]}
                                </p>
                              </div>
                              <div className="text-right text-xs">
                                <p className="font-semibold text-emerald-300">
                                  {m.vitals?.currentHp ?? "?"}/{m.vitals?.maxHpSnapshot ?? "?"} PV
                                </p>
                                <div className="mt-1 flex flex-wrap justify-end gap-1">
                                  {m.participation && m.participation.mode !== "available" && (
                                    <span
                                      className={`inline-block rounded-full border px-2 py-0.5 text-[10px] font-medium ${participationBadgeClasses(
                                        m.participation.mode,
                                        m.participation.deferredExclusionActive,
                                      )}`}
                                    >
                                      {participationShortLabel(m.participation)}
                                    </span>
                                  )}
                                  {(() => {
                                    const pState = resolveMemberPresenceState(m);
                                    return (
                                      <span
                                        className={`inline-block rounded-full border px-2 py-0.5 text-[10px] font-medium ${presenceBadgeClasses(pState)}`}
                                      >
                                        {pState === "online" ? "● " : ""}
                                        {SESSION_PRESENCE_LABELS[pState]}
                                      </span>
                                    );
                                  })()}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                    </div>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <ArenaBoard3D
              ref={boardRef}
              combat={boardDisplayCombat}
              flankingGmView={isGmUi}
              defeatedVisualIds={encounter ? presentation.defeatedVisualIds : undefined}
              scenePreset={
                encounter ? encounter.scenePreset : snapshot.scene.scenePreset
              }
              customVisual={
                encounter ? encounter.customVisual : snapshot.scene.customVisual
              }
              sceneMode={encounter ? "combat" : "exploration"}
              heroStances={encounter ? undefined : heroStances}
              liveCue={snapshot.scene.liveCue}
              explorationMarkers={encounter ? undefined : sceneExplorationMarkers}
              onClickMarker={encounter ? undefined : (id) => setInspectedMarkerId(id)}
              vision={boardVision}
              showEnemyHpNumbers={isGmUi || snapshot.settings.showEnemyHpToPlayers}
              resetEpoch={presentationEpoch}
              currentId={activeActor?.id}
              selectedId={encounter ? activeActor?.id : (effectiveSceneHeroId ?? undefined)}
              highlights={encounter ? tactical.highlights : sceneHighlights}
              pathPreview={encounter ? tactical.boardPathPreview : null}
              fallImpactPreview={fallImpactScope.fallImpactPreview}
              hoverId={hoverId}
              canDragCurrent={
                encounter
                  ? Boolean(
                      canActInCombat &&
                        !presentation.presenting &&
                        (tactical.effectiveMode === "move" || tactical.effectiveMode === "step"),
                    )
                  : Boolean(effectiveSceneHeroId)
              }
              fx={encounter ? presentation.view.fx : []}
              dice={activeBoardDice}
              holdFalls={encounter ? presentation.holdFalls : false}
              onSquare={handleSquareClick}
              onHoverSquare={encounter ? tactical.setHoveredSquare : undefined}
              onToken={handleTokenClick}
              onDrop={handleBoardDrop}
              onDropToken={(id, pos) => {
                if (!encounter && (isGmUi || id === myHeroId)) {
                  void sendCommand({ type: "scene_move_hero", heroId: id, position: pos });
                  return true;
                }
                return false;
              }}
              onAnimatingChange={presentation.setAnimating}
              onFxImpact={presentation.applyFxImpact}
              onFxDone={presentation.consumeFx}
              onDiceSettled={handleBoardDiceSettled}
            />
          )}

          {!phone && (
            <DiceResultCard
              batch={activeDiceCardView.batch}
              stages={activeDiceCardView.visibleStages}
              zone={presentation.zone}
              fading={activeDiceCardView.fading}
            />
          )}

          {!encounter &&
            phone &&
            activeDiceCardView.batch &&
            activeDiceCardView.visibleStages.length > 0 && (
              <div className="pointer-events-none absolute inset-x-2 bottom-2 z-30 rounded-xl border border-[#d4a054]/40 bg-[#1a120e]/92 px-3 py-1.5 shadow-xl backdrop-blur-sm">
                <DiceResultLine batch={activeDiceCardView.batch} stages={activeDiceCardView.visibleStages} />
              </div>
            )}

          {captionsEnabled && snapshot.scene.liveCue?.accessibleAmbientText && (
            <div
              role="status"
              data-testid="scene-cc-caption"
              className="pointer-events-none absolute left-1/2 top-3 z-30 max-w-[min(460px,calc(100%-24px))] -translate-x-1/2 rounded-full border border-[#d4a054]/50 bg-[#140f0c]/92 px-4 py-1.5 text-center text-xs text-[#f6e4c4] shadow-xl backdrop-blur-sm"
            >
              <span className="mr-1.5 font-bold text-[#f0c36a]">[CC]</span>
              {snapshot.scene.liveCue.accessibleAmbientText}
            </div>
          )}

          {inspectedMarkerDetail && !encounter && (
            <div
              role="dialog"
              aria-label={inspectedMarkerDetail.title}
              data-testid="marker-inspect-card"
              className="absolute bottom-4 left-1/2 z-30 w-[min(360px,calc(100%-24px))] -translate-x-1/2 rounded-2xl border border-[#d4a054]/60 bg-[#1a120e]/95 p-3.5 text-xs shadow-2xl backdrop-blur-md"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-[#d4a054]">
                    {inspectedMarkerDetail.kind}
                    {inspectedMarkerDetail.badge ? ` · ${inspectedMarkerDetail.badge}` : ""}
                  </p>
                  <p className="mt-0.5 text-sm font-semibold text-[#f3e6d0]">
                    {inspectedMarkerDetail.title}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setInspectedMarkerId(null)}
                  className="rounded px-2 py-0.5 text-[#8f7b65] hover:text-white"
                >
                  ✕
                </button>
              </div>
              <p className="mt-1.5 whitespace-pre-line text-[#d6c3a9]">
                {inspectedMarkerDetail.text}
              </p>
            </div>
          )}

          {/* Prompt de Pedido Interativo de Teste / Armadilha enviado pelo Mestre */}
          {myPendingCheckRequests.length > 0 && !canResolvePendingAoo && (
            <div
              role="dialog"
              aria-label="Teste pedido pelo Mestre"
              data-testid="check-request-prompt"
              className="absolute left-1/2 top-14 z-40 w-[min(390px,calc(100%-24px))] -translate-x-1/2 space-y-2 rounded-2xl border border-[#d4a054] bg-[#1a120e]/95 p-3.5 shadow-2xl backdrop-blur-md"
            >
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#f0c36a]">
                {myPendingCheckRequests.some((r) => r.sourceKind === "trap")
                  ? "Armadilha! Role para resistir"
                  : "O Mestre pediu um teste"}
              </p>
              {myPendingCheckRequests.map((req) => {
                const leftMs =
                  typeof req.deadlineAtMs === "number"
                    ? Math.max(0, req.deadlineAtMs - sceneCheckNowMs)
                    : null;
                const ratio =
                  leftMs !== null
                    ? Math.max(0, Math.min(1, leftMs / DEFAULT_INTERACTIVE_ROLL_TIMEOUT_MS))
                    : null;
                return (
                  <div
                    key={req.id}
                    className="space-y-1.5 rounded-xl border border-[#3a2a1c] bg-[#241a12] px-3 py-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-[#f3e6d0]">{req.label}</p>
                        <p className="text-[11px] text-[#b9a48a]">
                          {req.mode === "save"
                            ? req.saveType === "fort"
                              ? "Resistência de Fortitude"
                              : req.saveType === "ref"
                                ? "Resistência de Reflexos"
                                : "Resistência de Vontade"
                            : `Perícia (${
                                myHeroSummary
                                  ? (findSkillLine(myHeroSummary.skills, req.skillId ?? "")?.name ??
                                    req.skillId)
                                  : req.skillId
                              })`}
                          {req.showDcToPlayers && req.dc > 0
                            ? ` · CD ${req.dc}`
                            : !req.showDcToPlayers
                              ? " · CD secreta"
                              : ""}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={busy || paused}
                        onClick={() =>
                          void sendCommand({
                            type: "player_fulfill_check",
                            requestId: req.id,
                          })
                        }
                        className="shrink-0 rounded-lg bg-[#c45c26] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#d9692f] disabled:opacity-50"
                      >
                        Rolar agora
                      </button>
                    </div>
                    {leftMs !== null && ratio !== null && (
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[10px] text-[#cbb699]">
                          <span>
                            {paused
                              ? "Pausado pelo Mestre"
                              : leftMs <= 0
                                ? "Auto-rolando após 10s..."
                                : "Auto-rolagem se não clicar"}
                          </span>
                          <span className="font-mono font-semibold text-[#f3e6d0]">
                            {(leftMs / 1000).toFixed(1)}s
                          </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#3a2a1c]">
                          <div
                            className="h-full bg-[#d4a054] transition-[width] duration-100 motion-reduce:transition-none"
                            style={{ width: `${Math.round(ratio * 100)}%` }}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {encounter && !phone && heroCardActor && (
            <div className="pointer-events-none absolute inset-0 z-20">
              <HeroCard
                actor={heroCardActor}
                combat={boardDisplayCombat}
                viewerTeam={heroCardActor.team}
                onRect={presentation.rememberRect}
                onOpenEffects={handleOpenHeroCardEffects}
              />
            </div>
          )}

          {encounter && !phone && combatActionBar}

          {encounter && !canResolvePendingAoo && !paused && !(isTrueGm && viewAsPlayer) && (
            <TurnBanner text={turnBannerText} />
          )}

          {encounter &&
            activeActor &&
            tactical.activeClimbEdgeId &&
            canActInCombat &&
            !presentation.presenting && (
              <ClimbPrompt
                actor={activeActor}
                combat={encounter.combat}
                groups={tactical.climbGroups}
                selectedEdgeId={tactical.activeClimbEdgeId}
                phone={phone}
                onSelectEdge={tactical.setClimbPromptEdgeId}
                onConfirm={(climbAction) => {
                  tactical.setClimbPromptEdgeId(null);
                  sendCombatAction(climbAction);
                }}
                onCancel={() => tactical.setClimbPromptEdgeId(null)}
              />
            )}

          {/* Barra rápida quando o GM está vendo pelos olhos de um jogador */}
          {isTrueGm && viewAsPlayer && snapshot.scene.party.length > 0 && (
            <div className="absolute left-3 top-3 z-30 flex flex-wrap items-center gap-1.5 rounded-xl border border-sky-500/60 bg-[#101824]/92 px-3 py-1.5 text-[11px] text-sky-100 shadow-lg backdrop-blur-sm">
              <span className="font-semibold text-sky-300">Olhos de:</span>
              {snapshot.scene.party.map((hero) => {
                const active = (snapshot.viewingAsHeroId ?? viewAsHeroId) === hero.id;
                return (
                  <button
                    key={hero.id}
                    type="button"
                    onClick={() => onChangeViewAsHeroId(hero.id)}
                    className={`rounded-md px-2 py-0.5 text-[11px] ${
                      active
                        ? "bg-sky-600 font-semibold text-white"
                        : "bg-sky-950/70 text-sky-200 hover:bg-sky-800/70"
                    }`}
                  >
                    {hero.name}
                  </button>
                );
              })}
            </div>
          )}

          {/* Overlays de alerta / erro / pausa / AoO */}
          {snapshot.phase === "paused" && !isGmUi && (
            <div className="pointer-events-none absolute inset-x-4 top-4 z-30 mx-auto max-w-md rounded-xl border border-amber-500/70 bg-[#1a120e]/95 px-4 py-3 text-center text-xs text-amber-200 shadow-lg">
              <strong>Sessão pausada pelo mestre.</strong> O tabuleiro está congelado até a retomada.
            </div>
          )}

          {(error || toast) && (
            <div
              className={`absolute inset-x-3 z-30 mx-auto flex max-w-md items-center justify-between gap-2 rounded-xl border border-[#d4a054]/50 bg-[#1a120e]/95 px-3 py-2 text-xs shadow-xl ${
                encounter && !phone ? "bottom-24" : "bottom-3"
              }`}
            >
              <span className={error ? "text-red-300" : "text-[#f0c36a]"}>{error ?? toast}</span>
              <button
                type="button"
                onClick={onDismissBanner}
                className="text-[#8f7b65] hover:text-white"
              >
                ✕
              </button>
            </div>
          )}

          {/* Notificação de retorno automático / controle retomado para o jogador dono */}
          {!isGmUi && visibleReclaimNotices.length > 0 && (
            <div className="absolute inset-x-4 top-4 z-30 mx-auto max-w-lg rounded-xl border border-emerald-600/70 bg-[#112119]/95 px-4 py-3 text-xs text-emerald-100 shadow-xl">
              <div className="flex items-start justify-between gap-2">
                <div className="space-y-1">
                  <p className="font-semibold text-emerald-300">
                    Controle devolvido automaticamente ao retornar
                  </p>
                  {visibleReclaimNotices.map((n) => (
                    <p key={n.leaseId} className="text-[11px] text-emerald-100/90">
                      {n.heroName} esteve sob{" "}
                      <strong>{PC_LEASE_CONTROLLER_LABELS[n.controller]}</strong> durante sua
                      ausência. O controle já está de volta com você e ações já resolvidas foram
                      mantidas.
                    </p>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setDismissedReclaimIds((prev) => ({
                      ...prev,
                      ...Object.fromEntries(visibleReclaimNotices.map((n) => [n.leaseId, true])),
                    }))
                  }
                  className="text-emerald-300 hover:text-white"
                >
                  ✕
                </button>
              </div>
            </div>
          )}

          {/* Prompt de Escudo Infernal (consentimento explícito) */}
          {canResolvePendingShield && pendingHellfireShield && !presentation.presenting && (
            <div
              role="dialog"
              aria-label="Reação de Escudo Infernal"
              className="absolute left-1/2 top-4 z-40 w-[min(360px,calc(100%-24px))] -translate-x-1/2 rounded-2xl border border-red-500/80 bg-[#1a120e]/95 p-4 shadow-2xl"
            >
              <p className="text-sm font-semibold text-red-300">
                Escudo Infernal — Confirmação Necessária
              </p>
              <p className="mt-1 text-xs text-[#e6d7be]">
                {boardDisplayCombat.combatants.find((c) => c.id === pendingHellfireShield.attackerId)
                  ?.name ?? "Inimigo"}{" "}
                atacou{" "}
                {boardDisplayCombat.combatants.find((c) => c.id === pendingHellfireShield.defenderId)
                  ?.name ?? "Bruxo"}{" "}
                corpo a corpo. Retaliar automaticamente (Reflexos CD {pendingHellfireShield.saveDc}{" "}
                metade; custa 1 dano CON e ação rápida)?
              </p>
              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void sendCommand({
                      type: "combat_action",
                      action: {
                        type: "hellfire-shield-react",
                        actorId: pendingHellfireShield.defenderId,
                      },
                    })
                  }
                  className="flex-1 rounded-lg bg-red-700 py-2 text-xs font-semibold text-white hover:bg-red-600"
                >
                  Ativar (−1 CON)
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void sendCommand({
                      type: "combat_action",
                      action: {
                        type: "decline-hellfire-shield",
                        actorId: pendingHellfireShield.defenderId,
                      },
                    })
                  }
                  className="flex-1 rounded-lg bg-[#3a2a1c] py-2 text-xs text-[#f3e6d0]"
                >
                  Recusar
                </button>
              </div>
            </div>
          )}

          {/* Prompt de Rolagens Interativas de Combate (iniciativa, morrendo d%, saves, opostos) */}
          {encounter?.combat.interactiveRolls?.enabled && (
            <InteractiveRollPrompt
              interactiveRolls={encounter.combat.interactiveRolls}
              serverNowMs={snapshot.serverNowMs ?? null}
              canResolveRequest={canResolveCombatRoll}
              onResolveRoll={(req) =>
                sendCommand({
                  type: "combat_action",
                  action: {
                    type: "resolve-roll",
                    actorId: req.actorId,
                    rollRequestId: req.id,
                    expectedRollVersion: req.version,
                  },
                })
              }
              onResolveBatch={(reqs) =>
                sendCommand({
                  type: "combat_action",
                  action: {
                    type: "resolve-rolls-batch",
                    actorId: reqs[0]!.actorId,
                    rollRequestIds: reqs.map((r) => r.id),
                  },
                })
              }
              onTimeoutCheck={() => {
                if (!paused) onReload();
              }}
              busy={busy || paused}
              phone={phone}
              isGm={isGmUi}
              canResolveByAiLease={
                isGmUi
                  ? (req) => {
                      if (paused) return false;
                      const nowMs = snapshot.serverNowMs ?? Date.now();
                      const lease = (snapshot.activePcControlLeases ?? []).find(
                        (l) => l.combatantId === req.actorId && Date.parse(l.expiresAt) > nowMs,
                      );
                      return lease?.controller === "game_ai";
                    }
                  : undefined
              }
              onResolveByAiLease={
                isGmUi
                  ? (req) =>
                      sendCommand({
                        type: "ai_step_action",
                        actorId: req.actorId,
                      })
                  : undefined
              }
              reclaimLeaseForRequest={
                !isGmUi
                  ? (req) => {
                      const unit = encounter?.combat.combatants.find((c) => c.id === req.actorId);
                      const ownerId = unit ? unit.ownerId : req.authorizedOwnerUserId;
                      if (!ownerId || ownerId !== snapshot.you) return null;
                      const nowMs = snapshot.serverNowMs ?? Date.now();
                      const lease = (snapshot.activePcControlLeases ?? []).find(
                        (l) => l.combatantId === req.actorId && Date.parse(l.expiresAt) > nowMs,
                      );
                      if (!lease) return null;
                      return {
                        leaseId: lease.id,
                        controllerLabel:
                          lease.controller === "game_ai"
                            ? "IA local"
                            : lease.controller === "copilot"
                              ? "Copiloto MCP"
                              : "Mestre",
                      };
                    }
                  : undefined
              }
              onReclaimLease={
                !isGmUi
                  ? (leaseId) => onRevokeOrReclaimLease(leaseId, "reclaim")
                  : undefined
              }
              onGmRollControl={
                isGmUi
                  ? (control) =>
                      sendCommand({
                        type: "gm_roll_control",
                        action: control.action,
                        ...(control.extraMs !== undefined ? { extraMs: control.extraMs } : {}),
                        ...(control.mode !== undefined ? { mode: control.mode } : {}),
                      })
                  : undefined
              }
              hotkeysEnabled={!showMySheetModal}
            />
          )}

          {/* Prompt de Ataque de Oportunidade (sem recusa automática por padrão; timer opcional pausável) */}
          {canResolvePendingAoo && pendingAoo && !presentation.presenting && (
            <AooPrompt
              reactorName={
                boardDisplayCombat.combatants.find((c) => c.id === pendingAoo.reactorId)?.name ??
                "Defensor"
              }
              moverName={
                boardDisplayCombat.combatants.find((c) => c.id === pendingAoo.moverId)?.name ??
                "oponente"
              }
              leftMs={aooLeftMs}
              totalMs={aooTotalMs || 2500}
              paused={paused}
              reason={
                pendingAooLease
                  ? `${pendingAoo.reason} · ${PC_LEASE_CONTROLLER_LABELS[pendingAooLease.controller]}`
                  : pendingAoo.reason
              }
              disabled={busy}
              onAttack={() =>
                void sendCommand({
                  type: "combat_action",
                  action: {
                    type: "aoo",
                    actorId: pendingAoo.reactorId,
                    targetId: pendingAoo.moverId,
                  },
                })
              }
              onDecline={() =>
                void sendCommand({
                  type: "combat_action",
                  action: { type: "decline-aoo", actorId: pendingAoo.reactorId },
                })
              }
            />
          )}

          {/* Prompt GM quando há AoO pendente de PC ausente (sem lease manual ativa) */}
          {isGmUi &&
            pendingAoo &&
            !canResolvePendingAoo &&
            pendingAooReactor?.team === "party" &&
            pendingAooReactor.ownerId && (
              <div className="absolute left-1/2 top-4 z-40 w-[min(400px,calc(100%-24px))] -translate-x-1/2 rounded-2xl border border-amber-600/70 bg-[#1a120e]/95 p-4 shadow-2xl">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <p className="text-xs font-semibold text-amber-200">
                    AoO pendente de {pendingAooReactor.name}
                  </p>
                  {pendingAooOwnerPresence && (
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${presenceBadgeClasses(pendingAooOwnerPresence)}`}
                    >
                      {pendingAooOwnerMember?.alias ?? "Jogador"} ·{" "}
                      {SESSION_PRESENCE_LABELS[pendingAooOwnerPresence]}
                    </span>
                  )}
                </div>
                {pendingAooLease?.controller === "game_ai" ? (
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={busy || snapshot.encounter?.paused}
                      onClick={() =>
                        void sendCommand({
                          type: "ai_step_action",
                          actorId: pendingAooReactor.id,
                        })
                      }
                      className="flex-1 rounded-lg bg-sky-700 py-2 text-xs font-semibold text-white disabled:opacity-50"
                    >
                      Resolver AoO (IA local)
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleRevokeOrReclaimLease(pendingAooLease.id, "revoke")}
                      className="rounded-lg border border-[#3a2a1c] px-2.5 py-2 text-[11px] text-[#e6d7be]"
                    >
                      Devolver controle
                    </button>
                  </div>
                ) : (
                  <div className="mt-2.5 space-y-2">
                    {(() => {
                      const check = canTakeOverAbsentPc(
                        pendingAooOwnerPresence,
                        pendingAooOwnerPref,
                      );
                      return (
                        <>
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              disabled={busy || snapshot.encounter?.paused || !check.allowed}
                              onClick={() =>
                                setLeaseModalTarget({
                                  heroId: pendingAooReactor.id,
                                  heroName: pendingAooReactor.name,
                                  ownerUserId: pendingAooReactor.ownerId!,
                                  ownerAlias: pendingAooOwnerMember?.alias ?? "Jogador",
                                  isPendingAoo: true,
                                })
                              }
                              className="flex-1 rounded-lg bg-[#c45c26] px-2.5 py-2 text-[11px] font-semibold text-white disabled:opacity-45"
                            >
                              Assumir temporariamente
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                void sendCommand({
                                  type: "gm_intervene",
                                  intervention: {
                                    kind: "decline_pending_aoo",
                                    reason: `Fallback: ${pendingAooOwnerMember?.alias ?? "jogador"} não respondeu ao AoO`,
                                  },
                                })
                              }
                              className="rounded-lg border border-[#3a2a1c] bg-[#2a1d14] px-2.5 py-2 text-[11px] text-[#e6d7be]"
                            >
                              Recusar AoO
                            </button>
                          </div>
                          {!check.allowed && check.reason && (
                            <p className="text-[10px] text-[#b9a48a]">{check.reason}</p>
                          )}
                        </>
                      );
                    })()}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Dock compacto de combate no mobile (390px, paridade com a Arena) */}
        {isMobileCombat && (
          <section
            aria-label="Controles de combate móveis"
            className="flex shrink-0 flex-col border-t border-[#d4a054]/15 bg-[#1a120e]"
          >
            {heroCardActor && (
              <HeroLine
                hero={heroCardActor}
                combat={boardDisplayCombat}
                onOpenEffects={handleOpenHeroCardEffects}
              />
            )}
            {combatActionBar}
            <nav
              aria-label="Painéis da mesa"
              className="grid shrink-0 grid-cols-4 border-t border-[#d4a054]/15 bg-[#140f0c] pb-[env(safe-area-inset-bottom)] text-xs text-[#b9a48a]"
            >
              <button
                type="button"
                onClick={() => setMobileSheet("party")}
                className="h-10 font-medium hover:text-[#f0c36a]"
              >
                Iniciativa
              </button>
              <button
                type="button"
                onClick={() => setMobileSheet("log")}
                className="h-10 font-medium hover:text-[#f0c36a]"
              >
                Log
              </button>
              {isGmUi ? (
                <button
                  type="button"
                  onClick={() => setMobileSheet("gm")}
                  className="col-span-2 h-10 font-semibold text-[#f0c36a]"
                >
                  Mestre
                  {pendingProposalsBadge > 0 ? ` (${pendingProposalsBadge})` : ""}
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={!myHeroId}
                    onClick={() => openMySheet("bag")}
                    className="h-10 font-medium text-[#f0c36a] disabled:opacity-40"
                  >
                    Ficha{myLiveEffectCount > 0 ? ` (${myLiveEffectCount})` : ""}
                  </button>
                  <button
                    type="button"
                    onClick={() => setMobileSheet("table")}
                    className="h-10 font-medium hover:text-[#f0c36a]"
                  >
                    Mesa
                  </button>
                </>
              )}
            </nav>
          </section>
        )}

        {/* Painel lateral (Desktop 370px / Mobile em cena ou espaço livre) */}
        {!isMobileCombat && (
        <aside
          className={`${
            mobilePanelOpen ? "flex h-[48dvh] lg:h-auto" : "hidden lg:flex"
          } w-full shrink-0 flex-col border-t border-[#3a2a1c] bg-[#1a120e] lg:w-[370px] lg:border-l lg:border-t-0`}
        >
          <div className="flex shrink-0 border-b border-[#3a2a1c] bg-[#221812] p-1.5 text-xs">
            {(
              [
                ["actions", snapshot.encounter ? "Ações" : "Cena"],
                ["party", snapshot.encounter ? "Iniciativa" : "Grupo"],
                ...(isGmUi ? ([["gm", "Mestre"]] as const) : []),
                ["log", "Log"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setSideTab(id)}
                className={`flex-1 rounded-lg py-1.5 font-medium ${
                  sideTab === id
                    ? "bg-[#c45c26] text-white"
                    : "text-[#b9a48a] hover:text-[#f3e6d0]"
                }`}
              >
                {label}
                {id === "gm" && pendingProposalsBadge > 0 && (
                  <span className="ml-1 inline-flex items-center justify-center rounded-full bg-amber-500 px-1.5 py-0.2 text-[10px] font-bold text-[#140f0c]">
                    {pendingProposalsBadge}
                  </span>
                )}
              </button>
            ))}
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto p-3">
            {/* ABA AÇÕES / CENA */}
            {sideTab === "actions" && (
              <div className="space-y-3 text-xs">
                {snapshot.spellStoragePilot&&<SpellStoragePilotPanel view={snapshot.spellStoragePilot} busy={busy||paused} onSend={onSendSpellStorage}/>}
                {snapshot.spellStorageCustody&&<SpellStorageCustodyPanel view={snapshot.spellStorageCustody} busy={busy||paused} onSend={onSendSpellStorage}/>}
                {snapshot.viewerRole==="player"&&snapshot.snaPilot&&<SnaOwnerPilotPanel key={snapshot.revision} view={snapshot.snaPilot} busy={busy||paused} onSend={sendCommand}/>}
                {snapshot.viewerRole==="gm"&&snapshot.snaPilot&&<SnaGmPilotPanel key={snapshot.revision} view={snapshot.snaPilot} busy={busy||paused} onSend={sendCommand}/>}
                {snapshot.viewerRole==="player"&&snapshot.enlargeOwnerPilot&&<EnlargeSelfOwnerPanel view={snapshot.enlargeOwnerPilot} busy={busy||paused} onSend={sendCommand}/>}
                {snapshot.viewerRole==="gm"&&snapshot.enlargeOwnerRequest&&<EnlargeSelfGmPanel request={snapshot.enlargeOwnerRequest} busy={busy||paused} onSend={sendCommand}/>}
                {snapshot.viewerRole==="player"&&snapshot.r4Pilot&&<R4OwnerPilotPanel view={snapshot.r4Pilot} busy={busy||paused} onSend={sendCommand}/>}
                {snapshot.viewerRole==="player"&&snapshot.hideWardPilot&&<HideWardOwnerPanel view={snapshot.hideWardPilot} busy={busy||paused} onSend={sendCommand}/>}
                {snapshot.viewerRole === "player" && snapshot.purgePilot && (
                  <PurgeOwnerPanel view={snapshot.purgePilot} busy={busy || paused} onSend={sendCommand} />
                )}
                {snapshot.viewerRole === "gm" && snapshot.purgeRequest && (
                  <PurgeGmPanel request={snapshot.purgeRequest} busy={busy || paused} onSend={sendCommand} />
                )}
                {snapshot.viewerRole==="gm"&&snapshot.r4Pilot&&<R4GmPilotPanel key={snapshot.revision} revision={snapshot.revision} view={snapshot.r4Pilot} busy={busy||paused} onSend={sendCommand}/>}
                {!snapshot.encounter ? (
                  <>
                    <div className="space-y-2 rounded-xl border border-[#3a2a1c] bg-[#221812] p-3">
                      <p className="font-semibold text-[#f0c36a]">
                        {isTheaterMode
                          ? "Postura na Cena (Espaço livre)"
                          : "Formação & Postura na Cena 3D"}
                      </p>
                      <p className="text-[11px] text-[#b9a48a]">
                        {myHeroExcludedFromScene
                          ? "Seu herói está fora da formação atual desta sessão (ficha, PV e recursos preservados)."
                          : isTheaterMode
                            ? "Defina a postura do personagem durante a interpretação ou vigília."
                            : "Clique em qualquer célula caminhável ou arraste seu token livremente no mapa 3D."}
                      </p>
                      {effectiveSceneHeroId && (
                        <div className="flex gap-1.5 pt-1">
                          {(["watch", "awake", "sleeping"] as const).map((stance) => {
                            const active =
                              snapshot.scene.placements[effectiveSceneHeroId]?.stance === stance;
                            return (
                              <button
                                key={stance}
                                type="button"
                                disabled={busy || snapshot.phase === "paused"}
                                onClick={() =>
                                  void sendCommand({
                                    type: "scene_set_stance",
                                    heroId: effectiveSceneHeroId,
                                    stance,
                                  })
                                }
                                className={`flex-1 rounded-lg border py-1.5 text-[11px] font-medium ${
                                  active
                                    ? "border-[#d4a054] bg-[#2e2012] text-[#f0c36a]"
                                    : "border-[#3a2a1c] bg-[#140f0c] text-[#b9a48a]"
                                }`}
                              >
                                {STANCE_LABELS[stance]}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {/* Pacto de Alma (Pactuante — fora de combate) */}
                    {sceneBinderHero && sceneBinderProg && (
                      <div className="space-y-2 rounded-xl border border-teal-700/50 bg-[#14201f] p-3">
                        <div className="flex items-center justify-between gap-2">
                          <p className="font-semibold text-teal-300">
                            Pacto de Alma · NVE {sceneBinderProg.effectiveBinderLevel}
                          </p>
                          <span className="text-[10px] text-teal-200/80">
                            Até {sceneBinderProg.maxBoundVestiges} vestígio(s) · 24h
                          </span>
                        </div>
                        {sceneBinderActivePacts.length > 0 ? (
                          <div className="space-y-1 text-[11px] text-teal-100">
                            {sceneBinderActivePacts.map((pact) => {
                              const v = getVestige(pact.vestigeId);
                              return (
                                <p key={pact.vestigeId}>
                                  ✦ <strong>{v?.namePt ?? pact.vestigeId}</strong> ·{" "}
                                  {pact.pactQuality === "good" ? "Pacto Bom" : "Pacto Ruim"} (
                                  {pact.bindingCheckTotal} vs CD {pact.bindingDc}) · sinal/influência manuais
                                </p>
                              );
                            })}
                          </div>
                        ) : (
                          <p className="text-[11px] text-[#b9a48a]">
                            Nenhum vestígio vinculado. Ritual de 1 minuto fora de combate:
                          </p>
                        )}
                        <div className="grid grid-cols-1 gap-1.5">
                          {sceneBinderEligibleVestiges.map((v) => (
                            <button
                              key={v.id}
                              type="button"
                              disabled={busy || paused}
                              onClick={() =>
                                void sendCommand({
                                  type: "gm_bind_vestige",
                                  heroId: sceneBinderHero.id,
                                  vestigeId: v.id,
                                })
                              }
                              className="flex items-center justify-between gap-2 rounded-lg border border-teal-700/50 bg-[#1b2d2b] px-2.5 py-1.5 text-left text-[11px] text-teal-100 hover:bg-[#233b38] disabled:opacity-50"
                            >
                              <span>
                                Vincular {v.namePt} (CD {v.bindingDc})
                              </span>
                              <span className="shrink-0 text-[10px] opacity-80">
                                {v.support === "executable" ? "Executável" : v.support === "sheet-only" ? "Ficha" : "Manual"}
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Percepção ao vivo com modificadores reais da ficha + Quiz de confirmação */}
                    <div className="space-y-2 rounded-xl border border-[#3a2a1c] bg-[#221812] p-3">
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-semibold text-[#d4a054]">Percepção ao vivo</p>
                        {perceptionHeroBuild && (
                          <span className="text-[10px] text-[#8f7b65]">
                            {perceptionHeroBuild.name}
                          </span>
                        )}
                      </div>
                      <div className="grid grid-cols-3 gap-1.5">
                        <button
                          type="button"
                          disabled={busy || paused || !effectiveSceneHeroId}
                          onClick={() => void handlePerceptionClick("listen")}
                          className="rounded-lg border border-[#d4a054]/55 bg-[#2b1e14] px-2 py-2 text-[11px] font-medium text-[#f0c36a] hover:bg-[#3a2818] disabled:opacity-50"
                        >
                          👂 Ouvi ({signedMod(perceptionMods.listen)})
                        </button>
                        <button
                          type="button"
                          disabled={busy || paused || !effectiveSceneHeroId}
                          onClick={() => void handlePerceptionClick("spot")}
                          className="rounded-lg border border-[#d4a054]/55 bg-[#2b1e14] px-2 py-2 text-[11px] font-medium text-[#f0c36a] hover:bg-[#3a2818] disabled:opacity-50"
                        >
                          👁 Vi ({signedMod(perceptionMods.spot)})
                        </button>
                        <button
                          type="button"
                          disabled={busy || paused || !effectiveSceneHeroId}
                          onClick={() => void handlePerceptionClick("search")}
                          className="rounded-lg border border-[#d4a054]/55 bg-[#2b1e14] px-2 py-2 text-[11px] font-medium text-[#f0c36a] hover:bg-[#3a2818] disabled:opacity-50"
                        >
                          🔍 Procurar ({signedMod(perceptionMods.search)})
                        </button>
                      </div>
                    </div>
                  </>
                ) : (
                  <>
                    {/* Controles de Combate */}
                    <div className="space-y-2 rounded-xl border border-[#3a2a1c] bg-[#221812] p-3">
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <p className="text-[11px] text-[#8f7b65]">
                          Rodada {snapshot.encounter.combat.round} · Turno atual
                        </p>
                        {activeActorLease && (
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                              activeActorLease.controller === "gm_manual"
                                ? "border-amber-500/70 bg-amber-950/60 text-amber-200"
                                : "border-sky-500/70 bg-sky-950/60 text-sky-200"
                            }`}
                          >
                            {PC_LEASE_CONTROLLER_LABELS[activeActorLease.controller]}
                          </span>
                        )}
                      </div>
                      <p className="text-sm font-semibold text-[#f0c36a]">
                        {currentActorHidden
                          ? "Movimento nas sombras..."
                          : activeActor?.name ?? "—"}
                      </p>

                      {/* Jogador dono: botão imediato caso alguma lease ainda conste ativa */}
                      {!isGmUi && myActiveLease && (
                        <div className="space-y-1.5 rounded-lg border border-amber-600/60 bg-amber-950/35 p-2 text-[11px] text-amber-100">
                          <p>
                            Seu herói estava sob{" "}
                            <strong>{PC_LEASE_CONTROLLER_LABELS[myActiveLease.controller]}</strong>.
                          </p>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleRevokeOrReclaimLease(myActiveLease.id, "reclaim")}
                            className="w-full rounded-lg bg-emerald-700 py-1.5 text-xs font-semibold text-white hover:bg-emerald-600 disabled:opacity-50"
                          >
                            Retomar controle agora
                          </button>
                        </div>
                      )}

                      {/* Mestre em turno de PC de jogador */}
                      {isGmUi && !snaPublicPolicy && activeActor && !isActorNonPlayer && (
                        <div className="space-y-2 border-t border-[#3a2a1c] pt-2">
                          <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
                            <span className="text-[#b9a48a]">
                              Dono: <strong className="text-[#f3e6d0]">{activeActorOwnerMember?.alias ?? "Jogador"}</strong>
                            </span>
                            {activeActorOwnerPresence && (
                              <span
                                className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${presenceBadgeClasses(activeActorOwnerPresence)}`}
                              >
                                {activeActorOwnerPresence === "online" ? "● " : ""}
                                {SESSION_PRESENCE_LABELS[activeActorOwnerPresence]}
                              </span>
                            )}
                          </div>

                          {activeActorLease ? (
                            <div className="space-y-2 rounded-lg border border-amber-700/60 bg-[#1a120e] p-2.5 text-[11px]">
                              <p className="text-[#e6d7be]">
                                <strong>Escopo:</strong>{" "}
                                {PC_LEASE_SCOPE_LABELS[activeActorLease.scopeKind]}
                                {activeActorLease.maxRound
                                  ? ` (até rodada ${activeActorLease.maxRound})`
                                  : ""}
                              </p>
                              <p className="text-[10px] text-[#b9a48a]">
                                <strong>Recursos:</strong>{" "}
                                {activeActorLease.allowedResourceKinds.filter((r) => r !== "none")
                                  .length === 0
                                  ? "Conservador (sem poções, slots, diários ou artefatos)"
                                  : activeActorLease.allowedResourceKinds
                                      .filter((r): r is Exclude<typeof r, "none"> => r !== "none")
                                      .map((r) => PC_RESOURCE_LABELS[r])
                                      .join(", ")}
                              </p>
                              {activeActorLease.controller === "game_ai" && (
                                <div className="flex gap-1.5 pt-0.5">
                                  <button
                                    type="button"
                                    disabled={busy || snapshot.encounter.paused}
                                    onClick={() =>
                                      void sendCommand({
                                        type: "ai_step_action",
                                        actorId: activeActor.id,
                                      })
                                    }
                                    className="flex-1 rounded-lg border border-sky-700/60 bg-sky-950/50 py-1.5 text-xs font-medium text-sky-200 disabled:opacity-50"
                                  >
                                    1 ação IA (PC)
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busy || snapshot.encounter.paused}
                                    onClick={() =>
                                      void sendCommand({
                                        type: "ai_play_unit_turn",
                                        actorId: activeActor.id,
                                      })
                                    }
                                    className="flex-1 rounded-lg bg-sky-700 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                                  >
                                    Turno IA (PC)
                                  </button>
                                </div>
                              )}
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  void handleRevokeOrReclaimLease(activeActorLease.id, "revoke")
                                }
                                className="w-full rounded-lg border border-red-700/60 bg-red-950/35 py-1.5 text-[11px] font-semibold text-red-200 hover:bg-red-950/60 disabled:opacity-50"
                              >
                                Devolver controle ao jogador
                              </button>
                            </div>
                          ) : (
                            (() => {
                              const check = canTakeOverAbsentPc(
                                activeActorOwnerPresence,
                                activeActorOwnerPref,
                              );
                              return (
                                <div className="space-y-1.5">
                                  <p className="text-[11px] text-[#b9a48a]">
                                    Aguardando turno de {activeActor.name}.
                                  </p>
                                  <div className="flex flex-wrap gap-1.5">
                                    <button
                                      type="button"
                                      disabled={
                                        busy ||
                                        snapshot.encounter.paused ||
                                        !check.allowed ||
                                        !activeActor.ownerId
                                      }
                                      onClick={() =>
                                        setLeaseModalTarget({
                                          heroId: activeActor.id,
                                          heroName: activeActor.name,
                                          ownerUserId: activeActor.ownerId!,
                                          ownerAlias: activeActorOwnerMember?.alias ?? "Jogador",
                                        })
                                      }
                                      className="flex-1 rounded-lg bg-[#c45c26] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#d9692f] disabled:cursor-not-allowed disabled:opacity-45"
                                    >
                                      Assumir temporariamente
                                    </button>
                                    <button
                                      type="button"
                                      disabled={busy || snapshot.encounter.paused}
                                      onClick={() =>
                                        void sendCommand({
                                          type: "gm_intervene",
                                          intervention: {
                                            kind: "skip_turn",
                                            reason: `${activeActorOwnerMember?.alias ?? "Jogador"} ausente no turno`,
                                          },
                                        })
                                      }
                                      className="rounded-lg border border-[#3a2a1c] bg-[#16100c] px-2.5 py-1.5 text-[11px] text-[#e6d7be] hover:border-[#d4a054] disabled:opacity-50"
                                    >
                                      Pular turno
                                    </button>
                                  </div>
                                  {!check.allowed && check.reason && (
                                    <p className="text-[10px] text-[#8f7b65]">{check.reason}</p>
                                  )}
                                </div>
                              );
                            })()
                          )}
                        </div>
                      )}

                      {isGmUi && !snaPublicPolicy && activeActor && isActorNonPlayer && (
                        <div className="space-y-2 pt-1">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="text-[#b9a48a]">Modo desta unidade:</span>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                void sendCommand({
                                  type: "set_unit_control",
                                  combatantId: activeActor.id,
                                  control: currentUnitMode === "manual" ? "auto" : "manual",
                                })
                              }
                              className={`rounded px-2.5 py-0.5 text-[11px] font-semibold ${
                                currentUnitMode === "manual"
                                  ? "bg-[#c45c26] text-white"
                                  : "bg-sky-900/70 text-sky-200"
                              }`}
                            >
                              {currentUnitMode === "manual"
                                ? "Manual (Mestre)"
                                : "Automático (IA)"}
                            </button>
                          </div>
                          <div className="flex gap-1.5">
                            <button
                              type="button"
                              disabled={busy || snapshot.encounter.paused}
                              onClick={() =>
                                void sendCommand({
                                  type: "ai_step_action",
                                  actorId: activeActor.id,
                                })
                              }
                              className="flex-1 rounded-lg border border-sky-700/60 bg-sky-950/50 py-2 text-xs font-medium text-sky-200 disabled:opacity-50"
                            >
                              1 ação IA
                            </button>
                            <button
                              type="button"
                              disabled={busy || snapshot.encounter.paused}
                              onClick={() =>
                                void sendCommand({
                                  type: "ai_play_unit_turn",
                                  actorId: activeActor.id,
                                })
                              }
                              className="flex-1 rounded-lg bg-sky-700 py-2 text-xs font-semibold text-white disabled:opacity-50"
                            >
                              Turno IA
                            </button>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Poderes de artefato equipados/elegíveis (exibidos SOMENTE para o portador ou Mestre) */}
                    {activeActor && eligibleArtifactPowers.length > 0 && (
                      <div className="space-y-1.5 rounded-xl border border-[#d4a054]/55 bg-[#23170f] p-2.5">
                        <p className="text-[11px] font-semibold text-[#f0c36a]">
                          Artefatos de {activeActor.name}
                        </p>
                        {eligibleArtifactPowers.map((p) => (
                          <button
                            key={`${p.instanceId}:${p.powerId}`}
                            type="button"
                            disabled={busy || paused}
                            onClick={() => setActiveArtifactModal({ actor: activeActor, power: p })}
                            className="flex w-full items-center justify-between gap-2 rounded-lg border border-[#d4a054]/60 bg-[#321f12] px-3 py-2 text-left text-xs font-semibold text-[#f0c36a] hover:bg-[#3f2716] disabled:opacity-50"
                          >
                            <span className="truncate">
                              ✦ {p.powerName} ({p.artifactName})
                            </span>
                            <span className="shrink-0 text-[10px] text-[#e6d7be]">
                              {p.remainingUses === null
                                ? "∞"
                                : `${p.remainingUses}/${p.maxUses ?? "?"}`}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}

                    {/* Resumo tático — controles principais ficam na barra da Arena sobre o tabuleiro */}
                    <div className="rounded-xl border border-[#3a2a1c] bg-[#16100c] p-3 text-xs text-[#b9a48a]">
                      {ownCombatTurn ? (
                        <p>
                          <strong className="text-[#f0c36a]">Seu controle está ativo</strong> na
                          barra tática inferior: use Mover, Passo 1,5 m, Atacar, Magia, Táticas,
                          Itens, Trocar arma ou Girar (ou clique/arraste no tabuleiro 3D).
                        </p>
                      ) : (
                        <p>{tactical.turnHint}</p>
                      )}
                    </div>
                  </>
                )}

                {/* Fontes de luz da mochila do herói quando Cloud of War estiver ativo */}
                {!isGmUi && myHeroId && heroLightItems.length > 0 && rawVision?.enabled && (
                  <div className="space-y-1.5">
                    {heroLightItems.map((item) => {
                      const isLit = Boolean(
                        rawVision.visibleLightSources.some(
                          (s) => s.id === `hero-light:${myHeroId}:${item.id}`,
                        ),
                      );
                      return (
                        <button
                          key={item.id}
                          type="button"
                          disabled={busy || snapshot.phase === "paused"}
                          onClick={() =>
                            void sendCommand({
                              type: "hero_toggle_light",
                              heroId: myHeroId,
                              itemId: item.id,
                              active: !isLit,
                            })
                          }
                          className={`w-full rounded-xl border py-2 text-xs font-semibold transition ${
                            isLit
                              ? "border-[#d97736] bg-[#361d10] text-[#ffd4ad]"
                              : "border-[#3a2a1c] bg-[#221812] text-[#f0c36a] hover:border-[#d4a054]"
                          }`}
                        >
                          {isLit ? `🔥 Apagar ${item.label}` : `🔥 Acender ${item.label}`}
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Botão Minha Ficha & Artefatos do Jogador (sem inventário paralelo) */}
                {!isGmUi && snapshot.viewerRole === "player" && myHeroId && (
                  <div className="space-y-2">
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => openMySheet("bag")}
                        className="min-w-0 flex-1 rounded-xl border border-[#d4a054]/55 bg-[#221812] px-2.5 py-2 text-xs font-semibold text-[#f0c36a] hover:border-[#f0c36a]"
                      >
                        Minha Ficha & Equipamentos (C)
                        {snapshot.ownedArtifacts && snapshot.ownedArtifacts.length > 0
                          ? ` (${snapshot.ownedArtifacts.length} artefato${snapshot.ownedArtifacts.length > 1 ? "s" : ""})`
                          : ""}
                      </button>
                      {myLiveEffectCount > 0 && (
                        <button
                          type="button"
                          data-testid="session-effects-shortcut"
                          onClick={() => openMySheet("effects")}
                          className="shrink-0 rounded-xl border border-emerald-500/45 bg-emerald-950/50 px-2.5 py-2 text-xs font-semibold text-emerald-200 hover:border-emerald-400"
                        >
                          ✨ {myLiveEffectCount}
                        </button>
                      )}
                    </div>
                    {!encounter && snapshot.scene.party.length > 1 && (
                      <button
                        type="button"
                        disabled={busy || paused}
                        onClick={() => {
                          const firstAlly = snapshot.scene.party.find((h) => h.id !== myHeroId);
                          setTransferTargetHeroId(firstAlly?.id ?? "");
                          setTransferGoldGp("");
                          setTransferItemKey("");
                          setTransferFeedback(null);
                          setShowTransferModal(true);
                        }}
                        className="w-full rounded-xl border border-[#3a2a1c] bg-[#1b140e] py-1.5 text-xs font-medium text-[#e6d7be] hover:border-[#d4a054]/60 hover:text-[#f0c36a] disabled:opacity-50"
                      >
                        Trocar ouro / itens com aliado
                      </button>
                    )}
                    {snapshot.artifactRevelations && snapshot.artifactRevelations.length > 0 && (
                      <div className="space-y-1.5 rounded-xl border border-amber-700/50 bg-amber-950/25 p-2.5">
                        <p className="text-[11px] font-semibold text-amber-300">
                          Visões & Revelações ({snapshot.artifactRevelations.length})
                        </p>
                        {snapshot.artifactRevelations.map((rev) => (
                          <div key={rev.id} className="rounded-lg bg-[#140f0c] p-2 text-[11px]">
                            <p className="font-semibold text-[#f0c36a]">{rev.title}</p>
                            <p className="mt-0.5 whitespace-pre-wrap text-[#e6d7be]">{rev.text}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {!isGmUi && snapshot.phase === "scene" && !isTheaterMode && myHeroBuild && myMemberVitals && (
                  <SceneBuffPanel build={myHeroBuild} vitals={myMemberVitals}
                    targets={snapshot.scene.party.map(h=>({id:h.id,name:h.name}))}
                    busy={busy || paused} onSend={sendCommand} />
                )}

                {/* Delegação voluntária entre colegas (convites, seletor e retomada) */}
                {(peerDelegation?.featureEnabled ||
                  peerIncomingInvites.length > 0 ||
                  peerOutgoingInvites.length > 0 ||
                  peerActiveLeases.length > 0) && (
                  <div className="space-y-2">
                    <PeerDelegationBanner
                      viewerUserId={snapshot.you}
                      viewerRole={isGmUi ? "gm" : "player"}
                      pendingIncomingInvites={peerIncomingInvites}
                      pendingOutgoingInvites={peerOutgoingInvites}
                      activePeerLeases={peerActiveLeases}
                      busy={busy || peerBusy}
                      onAcceptInvite={(id) => void handleRespondPeerInvite(id, "accept")}
                      onDeclineInvite={(id) => void handleRespondPeerInvite(id, "decline")}
                      onCancelInvite={(id) => void handleRespondPeerInvite(id, "cancel")}
                      onReclaimDelegation={(id) => void handleTerminatePeerLease(id, "reclaim")}
                      onReturnDelegation={(id) => void handleTerminatePeerLease(id, "return")}
                      onRevokeDelegation={(id) => void handleTerminatePeerLease(id, "revoke")}
                    />
                    {!isGmUi &&
                      encounter &&
                      peerActiveLeases.some((l) => l.recipientUserId === snapshot.you) &&
                      (() => {
                        const myMember = snapshot.members.find((m) => m.userId === snapshot.you);
                        const resolution = resolveControllableActorsForPlayer({
                          viewerUserId: snapshot.you,
                          viewerAlias: myMember?.alias ?? "Jogador",
                          paused,
                          ownHero:
                            myHeroId && myMember?.heroName
                              ? { heroId: myHeroId, heroName: myMember.heroName }
                              : null,
                          combat: encounter.combat,
                          activePeerLeases: peerActiveLeases.map((l) => ({
                            id: l.id,
                            inviteId: l.inviteId,
                            campaignId,
                            sessionId,
                            encounterRunId: l.encounterRunId,
                            gmHeroId: l.gmHeroId,
                            combatantId: l.combatantId,
                            heroName: l.heroName,
                            grantedByUserId: l.ownerUserId,
                            ownerUserId: l.ownerUserId,
                            ownerAlias: l.ownerAlias,
                            recipientUserId: l.recipientUserId,
                            recipientAlias: l.recipientAlias,
                            controller: "peer_player",
                            grantOrigin: "voluntary_peer",
                            scopeKind: l.scopeKind,
                            allowedResources: l.allowedResources,
                            allowedActionKinds: [],
                            allowedResourceKinds: l.allowedResourceKinds,
                            note: l.note,
                            startRound: l.startRound,
                            startTurnIndex: null,
                            maxRound: l.maxRound,
                            status: "active",
                            terminationReason: null,
                            terminatedByUserId: null,
                            revision: l.revision,
                            createdAtMs: 0,
                            expiresAtMs: Date.parse(l.expiresAt),
                            revokedAtMs: null,
                            completedAtMs: null,
                          })),
                          featureEnabled: Boolean(peerDelegation?.featureEnabled),
                          nowMs: snapshot.serverNowMs ?? aooNowMs,
                          encounterRunId: encounter.runId ?? null,
                          preferredSelectedActorId: selectedPeerActorId,
                        });
                        return (
                          <PeerDelegationActorSelector
                            options={resolution.options}
                            selectedActorId={resolution.selectedActorId}
                            shouldShowSelector={resolution.shouldShowSelector}
                            otherActorUrgency={resolution.otherActorUrgency}
                            fellBackToOwnHero={resolution.fellBackToOwnHero}
                            disabled={busy || peerBusy}
                            onSelectActor={setSelectedPeerActorId}
                            onJumpToUrgentActor={
                              resolution.otherActorUrgency
                                ? () =>
                                    setSelectedPeerActorId(
                                      resolution.otherActorUrgency!.actorId,
                                    )
                                : undefined
                            }
                          />
                        );
                      })()}
                    {!isGmUi &&
                      peerDelegation?.featureEnabled &&
                      myHeroId &&
                      snapshot.phase !== "closed" &&
                      snapshot.members.some(
                        (m) => m.role === "player" && m.userId !== snapshot.you,
                      ) &&
                      !peerActiveLeases.some((l) => l.ownerUserId === snapshot.you) && (
                        <button
                          type="button"
                          disabled={busy || peerBusy}
                          onClick={() => setShowPeerInviteModal(true)}
                          className="w-full rounded-xl border border-sky-700/60 bg-sky-950/35 px-3 py-2 text-xs font-semibold text-sky-200 hover:bg-sky-950/55 disabled:opacity-50"
                        >
                          Delegar personagem a colega
                        </button>
                      )}
                  </div>
                )}

                {/* Perícias & Resistências da ficha do jogador (dado 3D autoritativo) */}
                {!isGmUi && myHeroId && myHeroSummary && (
                  <div className="space-y-1.5 rounded-xl border border-[#3a2a1c] bg-[#16100c] p-2.5">
                    <p className="text-[11px] font-semibold text-[#d4a054]">
                      Rolar Perícia / Resistência da Ficha
                    </p>
                    <div className="flex gap-1.5">
                      <select
                        aria-label="Escolher perícia ou resistência"
                        value={sheetRollSelection}
                        onChange={(e) => setSheetRollSelection(e.target.value)}
                        className="min-w-0 flex-1 rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1 text-xs text-[#f3e6d0]"
                      >
                        <optgroup label="Resistências">
                          <option value="save:fort">
                            Fortitude ({signedMod(myHeroSummary.saves.fort)})
                          </option>
                          <option value="save:ref">
                            Reflexos ({signedMod(myHeroSummary.saves.ref)})
                          </option>
                          <option value="save:will">
                            Vontade ({signedMod(myHeroSummary.saves.will)})
                          </option>
                        </optgroup>
                        <optgroup label="Perícias">
                          {myHeroSummary.skills.map((sk) => (
                            <option key={sk.id} value={`skill:${sk.id}`}>
                              {sk.name} ({signedMod(sk.total)})
                            </option>
                          ))}
                        </optgroup>
                      </select>
                      <button
                        type="button"
                        disabled={busy || paused}
                        onClick={handlePlayerSheetRoll}
                        className="rounded bg-[#c45c26] px-3 py-1 text-xs font-semibold text-white hover:bg-[#d9692f] disabled:opacity-50"
                      >
                        Rolar
                      </button>
                    </div>
                  </div>
                )}

                {/* Rolagem livre rápida para jogador */}
                {!isGmUi && snapshot.settings.allowPlayerFreeRoll && (
                  <div className="flex gap-1.5 rounded-xl border border-[#3a2a1c] bg-[#16100c] p-2.5">
                    <input
                      value={freeDiceExpr}
                      onChange={(e) => setFreeDiceExpr(e.target.value)}
                      placeholder="1d20+3"
                      className="min-w-0 flex-1 rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1 text-xs text-[#f3e6d0]"
                    />
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void sendCommand({
                          type: "roll_check",
                          check: {
                            mode: "dice",
                            expr: freeDiceExpr.trim() || "1d20",
                            label: `${myMember?.heroName ?? myMember?.alias ?? "Jogador"} rolou`,
                            visibility: "public",
                          },
                        })
                      }
                      className="rounded bg-[#3a2a1c] px-3 py-1 text-xs text-[#f0c36a]"
                    >
                      Rolar
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* ABA INICIATIVA / GRUPO */}
            {sideTab === "party" && (
              <div className="space-y-3 text-xs">
                {encounter ? (
                  <>
                    <div className="space-y-2">
                      {encounter.combat.initiative.map((entry, idx) => {
                        const c = boardDisplayCombat.combatants.find(
                          (item) => item.id === entry.id,
                        );
                        if (!c) return null;
                        const active = !currentActorHidden && idx === encounter.combat.turnIndex;
                        const playerVitality = playerEncounter
                          ? playerEncounter.enemyVitality[c.id]
                          : null;
                        const mode = gmEncounter ? gmEncounter.unitControl[c.id] : undefined;
                        const ownerMember =
                          c.team === "party" && c.ownerId
                            ? snapshot.members.find((m) => m.userId === c.ownerId)
                            : undefined;
                        const ownerPresence = ownerMember
                          ? resolveMemberPresenceState(ownerMember)
                          : null;
                        const unitLease = activeLeaseByCombatantId.get(c.id) ?? null;
                        return (
                          <div
                            key={c.id}
                            onMouseEnter={() => setHoverId(c.id)}
                            onMouseLeave={() => setHoverId(undefined)}
                            className={`flex items-center justify-between gap-2 rounded-xl border p-2.5 transition-colors ${
                              active
                                ? "border-[#f0c36a] bg-[#2c1f16]"
                                : hoverId === c.id
                                  ? "border-[#d4a054]/60 bg-[#221812]"
                                  : "border-[#3a2a1c] bg-[#17110d]"
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <p className="truncate font-semibold text-[#f3e6d0]">
                                  <span className="mr-1.5 text-[#d4a054]">{entry.total}</span>
                                  {c.name}
                                </p>
                                {ownerPresence && (
                                  <span
                                    title={
                                      ownerPresence === "indeterminate"
                                        ? "Presença indeterminada — não libera controle temporário"
                                        : undefined
                                    }
                                    className={`rounded-full border px-1.5 py-0.2 text-[9px] font-medium ${presenceBadgeClasses(ownerPresence)}`}
                                  >
                                    {SESSION_PRESENCE_LABELS[ownerPresence]}
                                  </span>
                                )}
                                {c.team === "party" && c.ownerId && (
                                  <span
                                    className={`rounded-full border px-1.5 py-0.2 text-[9px] font-medium ${
                                      unitLease
                                        ? unitLease.controller === "gm_manual"
                                          ? "border-amber-600/70 bg-amber-950/60 text-amber-200"
                                          : "border-sky-600/70 bg-sky-950/60 text-sky-200"
                                        : "border-[#3a2a1c] bg-[#221812] text-[#d6c3a9]"
                                    }`}
                                  >
                                    {unitLease
                                      ? PC_LEASE_CONTROLLER_LABELS[unitLease.controller]
                                      : "Jogador"}
                                  </span>
                                )}
                              </div>
                              <p className="text-[11px] text-[#b9a48a]">
                                {c.team === "party" || isGmUi || snapshot.settings.showEnemyHpToPlayers
                                  ? `${c.hp}/${c.maxHp} PV${(c.nonlethalDamage ?? 0) > 0 ? ` · Contusão ${c.nonlethalDamage}` : ""}`
                                  : (playerVitality?.label ?? "Ativo")}
                                {c.restraint && ` · Algemado (${c.restraint.label})`}
                                {c.conditions.length > 0 && ` · ${formatConditionsPt(c.conditions)}`}
                              </p>
                            </div>
                            <div className="flex shrink-0 items-center gap-1">
                              {isGmUi && (
                                <button
                                  type="button"
                                  onClick={() => setGmInspectedId(c.id)}
                                  className="rounded border border-[#3a2a1c] bg-[#221812] px-2 py-1 text-[10px] font-medium text-[#f0c36a] hover:border-[#d4a054]"
                                >
                                  Ficha
                                </button>
                              )}
                              {isGmUi && c.team === "party" && c.ownerId && unitLease && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() =>
                                    void handleRevokeOrReclaimLease(unitLease.id, "revoke")
                                  }
                                  className="shrink-0 rounded border border-red-700/60 bg-red-950/40 px-2 py-1 text-[10px] font-medium text-red-200 hover:bg-red-950/70"
                                >
                                  Devolver
                                </button>
                              )}
                              {!isGmUi && c.ownerId === snapshot.you && unitLease && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() =>
                                    void handleRevokeOrReclaimLease(unitLease.id, "reclaim")
                                  }
                                  className="shrink-0 rounded bg-emerald-700 px-2 py-1 text-[10px] font-semibold text-white"
                                >
                                  Retomar
                                </button>
                              )}
                              {isGmUi && !(c.team === "party" && c.ownerId) && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() =>
                                    void sendCommand({
                                      type: "set_unit_control",
                                      combatantId: c.id,
                                      control: mode === "manual" ? "auto" : "manual",
                                    })
                                  }
                                  className={`rounded px-2 py-1 text-[10px] font-medium ${
                                    mode === "manual"
                                      ? "bg-[#c45c26] text-white"
                                      : "bg-sky-900/60 text-sky-200"
                                  }`}
                                >
                                  {mode === "manual" ? "Manual" : "IA"}
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                    {snapshot.scene.party.length > 0 && (
                      <div className="rounded-xl border border-[#3a2a1c] bg-[#16100c] p-3">
                        <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[#d4a054]">
                          Dano do Grupo
                        </p>
                        <DamageMeter
                          builds={snapshot.scene.party}
                          current={currentDamage}
                          accumulated={currentDamage}
                        />
                      </div>
                    )}
                    {isGmUi && snapshot.viewerRole === "gm" && (
                      <SessionParticipationPanel
                        snapshot={snapshot}
                        busy={busy}
                        onUpdated={onReload}
                      />
                    )}
                  </>
                ) : (
                  <>
                    {isGmUi && snapshot.viewerRole === "gm" && (
                      <SessionParticipationPanel
                        snapshot={snapshot}
                        busy={busy}
                        onUpdated={onReload}
                      />
                    )}
                    {snapshot.members.map((m) => {
                      const pState = resolveMemberPresenceState(m);
                      return (
                        <div
                          key={m.userId}
                          className="rounded-xl border border-[#3a2a1c] bg-[#17110d] p-2.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-[#f3e6d0]">{m.alias}</span>
                            <div className="flex flex-wrap items-center justify-end gap-1.5">
                              {m.role === "gm" && (
                                <span className="text-[10px] text-[#d4a054]">Mestre</span>
                              )}
                              {m.participation && m.participation.mode !== "available" && (
                                <span
                                  className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${participationBadgeClasses(
                                    m.participation.mode,
                                    m.participation.deferredExclusionActive,
                                  )}`}
                                >
                                  {participationShortLabel(m.participation)}
                                </span>
                              )}
                              <span
                                className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${presenceBadgeClasses(pState)}`}
                              >
                                {pState === "online" ? "● " : ""}
                                {SESSION_PRESENCE_LABELS[pState]}
                              </span>
                            </div>
                          </div>
                          {m.heroName && (
                            <div className="mt-1 flex items-center justify-between gap-2">
                              <p className="text-[11px] text-[#b9a48a]">
                                {m.heroName} · Nv {m.heroLevel} · PV{" "}
                                <strong>
                                  {m.vitals?.currentHp ?? "?"}/{m.vitals?.maxHpSnapshot ?? "?"}
                                </strong>
                                {(m.vitals?.nonlethalDamage ?? 0) > 0 && (
                                  <span className="text-sky-300">
                                    {" "}
                                    · Contusão {m.vitals?.nonlethalDamage}
                                  </span>
                                )}
                              </p>
                              {isGmUi && m.heroId && (
                                <button
                                  type="button"
                                  onClick={() => setGmInspectedId(m.heroId!)}
                                  className="shrink-0 rounded border border-[#3a2a1c] bg-[#221812] px-2 py-0.5 text-[10px] font-medium text-[#f0c36a] hover:border-[#d4a054]"
                                >
                                  Ficha
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </>
                )}
              </div>
            )}

            {/* ABA MESTRE */}
            {sideTab === "gm" && isGmUi && snapshot.viewerRole === "gm" && (
              <GmSessionControlPanel
                snapshot={snapshot}
                busy={busy}
                pickingMoveTargetId={pickingMoveTargetId}
                onTogglePickMoveTarget={setPickingMoveTargetId}
                pickingSoundOrigin={pickingSoundOrigin}
                customSoundOrigin={customSoundOrigin}
                onTogglePickSoundOrigin={() => setPickingSoundOrigin((v) => !v)}
                gmFogContour={gmFogContour}
                onToggleGmFogContour={() => setGmFogContour((v) => !v)}
                visionTool={visionTool}
                onSelectVisionTool={(tool) => {
                  setPickingMoveTargetId(null);
                  setPickingSoundOrigin(false);
                  setVisionTool(tool);
                }}
                onInspectAsHero={(heroId) => {
                  setVisionTool(null);
                  onChangeViewAsHeroId(heroId);
                  onChangeViewAsPlayer(true);
                }}
                onOpenWrapUp={() => setShowWrapUp(true)}
                proposalsSignal={proposalsSignal}
                delegationSignal={delegationSignal}
                onPendingProposalsChange={onPendingProposalsChange}
                onProposalApproved={onReload}
                onSend={sendCommand}
              />
            )}

            {/* ABA LOG & NARRAÇÃO */}
            {sideTab === "log" && (
              <div className="flex h-full flex-col gap-3 text-xs">
                {snapshot.encounter && (
                  <div className="shrink-0 rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-2.5">
                    <CombatLogBody
                      combat={snapshot.encounter.combat}
                      builds={snapshot.scene.party}
                      listClassName="max-h-48 overflow-auto"
                    />
                  </div>
                )}

                {/* Compositor de Narração / Fala de NPC / IC / Sussurro */}
                <div className="shrink-0 space-y-1.5 rounded-xl border border-[#3a2a1c] bg-[#201610] p-2.5">
                  <div className="flex flex-wrap gap-1">
                    {(isGmUi
                      ? ([
                          ["narration", "Narração"],
                          ["npc", "Fala NPC"],
                          ["whisper", "Sussurro"],
                        ] as const)
                      : ([
                          ["ic", "Em personagem"],
                          ["whisper", "Sussurro ao Mestre"],
                        ] as const)
                    ).map(([st, lbl]) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setMsgStyle(st)}
                        className={`rounded px-2 py-0.5 text-[10px] font-medium ${
                          msgStyle === st
                            ? "bg-[#c45c26] text-white"
                            : "bg-[#140f0c] text-[#b9a48a]"
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                  {isGmUi && msgStyle === "npc" && (
                    <input
                      value={msgSpeaker}
                      onChange={(e) => setMsgSpeaker(e.target.value)}
                      placeholder="Nome do NPC"
                      className="w-full rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1 text-xs text-[#f3e6d0]"
                    />
                  )}
                  {isGmUi && msgStyle === "whisper" && (
                    <select
                      value={msgAudienceUserId}
                      onChange={(e) => setMsgAudienceUserId(e.target.value)}
                      className="w-full rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1 text-xs text-[#f3e6d0]"
                    >
                      <option value="">Escolha o jogador destinatário...</option>
                      {partyPlayerMembers.map((m) => (
                        <option key={m.userId} value={m.userId}>
                          {m.heroName ? `${m.heroName} (${m.alias})` : m.alias}
                        </option>
                      ))}
                    </select>
                  )}
                  <div className="flex gap-1.5">
                    <input
                      value={msgText}
                      onChange={(e) => setMsgText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.shiftKey) {
                          e.preventDefault();
                          handleSendSessionMessage();
                        }
                      }}
                      placeholder={
                        msgStyle === "narration"
                          ? "Descreva a cena para toda a mesa..."
                          : msgStyle === "npc"
                            ? "Fala do NPC..."
                            : msgStyle === "whisper"
                              ? "Mensagem privada..."
                              : "Fala ou ação do personagem..."
                      }
                      className="min-w-0 flex-1 rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1.5 text-xs text-[#f3e6d0]"
                    />
                    <button
                      type="button"
                      disabled={
                        busy ||
                        !msgText.trim() ||
                        (isGmUi && msgStyle === "whisper" && !msgAudienceUserId)
                      }
                      onClick={handleSendSessionMessage}
                      className="rounded bg-[#c45c26] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#d9692f] disabled:opacity-50"
                    >
                      Enviar
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <p className="text-[11px] font-semibold text-[#d4a054]">Histórico da sessão</p>
                  {snapshot.events.slice(-40).reverse().map((ev) => renderSessionEventCard(ev))}
                </div>
              </div>
            )}
          </div>
        </aside>
        )}
      </div>
      {isMobileCombat && mobileSheet && (
        <BottomSheet
          title={
            mobileSheet === "party"
              ? "Iniciativa & Dano"
              : mobileSheet === "log"
                ? "Registro de Combate"
                : mobileSheet === "gm"
                  ? "Painel do Mestre"
                  : "Mesa & Utilitários"
          }
          onClose={() => setMobileSheet(null)}
        >
          {mobileSheet === "party" && encounter && (
            <div className="space-y-3 text-xs">
              <div className="space-y-2">
                {encounter.combat.initiative.map((entry, idx) => {
                  const c = boardDisplayCombat.combatants.find((item) => item.id === entry.id);
                  if (!c) return null;
                  const active = !currentActorHidden && idx === encounter.combat.turnIndex;
                  const playerVitality = playerEncounter
                    ? playerEncounter.enemyVitality[c.id]
                    : null;
                  const mode = gmEncounter ? gmEncounter.unitControl[c.id] : undefined;
                  const ownerMember =
                    c.team === "party" && c.ownerId
                      ? snapshot.members.find((m) => m.userId === c.ownerId)
                      : undefined;
                  const ownerPresence = ownerMember
                    ? resolveMemberPresenceState(ownerMember)
                    : null;
                  const unitLease = activeLeaseByCombatantId.get(c.id) ?? null;
                  return (
                    <div
                      key={c.id}
                      onClick={() => setHoverId(hoverId === c.id ? undefined : c.id)}
                      className={`flex items-center justify-between gap-2 rounded-xl border p-2.5 ${
                        active ? "border-[#f0c36a] bg-[#2c1f16]" : "border-[#3a2a1c] bg-[#17110d]"
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="truncate font-semibold text-[#f3e6d0]">
                            <span className="mr-1.5 text-[#d4a054]">{entry.total}</span>
                            {c.name}
                          </p>
                          {ownerPresence && (
                            <span
                              className={`rounded-full border px-1.5 py-0.2 text-[9px] font-medium ${presenceBadgeClasses(ownerPresence)}`}
                            >
                              {SESSION_PRESENCE_LABELS[ownerPresence]}
                            </span>
                          )}
                          {c.team === "party" && c.ownerId && (
                            <span
                              className={`rounded-full border px-1.5 py-0.2 text-[9px] font-medium ${
                                unitLease
                                  ? unitLease.controller === "gm_manual"
                                    ? "border-amber-600/70 bg-amber-950/60 text-amber-200"
                                    : "border-sky-600/70 bg-sky-950/60 text-sky-200"
                                  : "border-[#3a2a1c] bg-[#221812] text-[#d6c3a9]"
                              }`}
                            >
                              {unitLease
                                ? PC_LEASE_CONTROLLER_LABELS[unitLease.controller]
                                : "Jogador"}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-[#b9a48a]">
                          {c.team === "party" || isGmUi || snapshot.settings.showEnemyHpToPlayers
                            ? `${c.hp}/${c.maxHp} PV${(c.nonlethalDamage ?? 0) > 0 ? ` · Contusão ${c.nonlethalDamage}` : ""}`
                            : (playerVitality?.label ?? "Ativo")}
                          {c.conditions.length > 0 && ` · ${formatConditionsPt(c.conditions)}`}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        {isGmUi && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setMobileSheet(null);
                              setGmInspectedId(c.id);
                            }}
                            className="rounded border border-[#3a2a1c] bg-[#221812] px-2 py-1 text-[10px] font-medium text-[#f0c36a]"
                          >
                            Ficha
                          </button>
                        )}
                        {isGmUi && c.team === "party" && c.ownerId && unitLease && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleRevokeOrReclaimLease(unitLease.id, "revoke");
                            }}
                            className="shrink-0 rounded border border-red-700/60 bg-red-950/40 px-2 py-1 text-[10px] font-medium text-red-200"
                          >
                            Devolver
                          </button>
                        )}
                        {!isGmUi && c.ownerId === snapshot.you && unitLease && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleRevokeOrReclaimLease(unitLease.id, "reclaim");
                            }}
                            className="shrink-0 rounded bg-emerald-700 px-2 py-1 text-[10px] font-semibold text-white"
                          >
                            Retomar
                          </button>
                        )}
                        {isGmUi && !(c.team === "party" && c.ownerId) && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={(e) => {
                              e.stopPropagation();
                              void sendCommand({
                                type: "set_unit_control",
                                combatantId: c.id,
                                control: mode === "manual" ? "auto" : "manual",
                              });
                            }}
                            className={`rounded px-2 py-1 text-[10px] font-medium ${
                              mode === "manual"
                                ? "bg-[#c45c26] text-white"
                                : "bg-sky-900/60 text-sky-200"
                            }`}
                          >
                            {mode === "manual" ? "Manual" : "IA"}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
              {snapshot.scene.party.length > 0 && (
                <div className="rounded-xl border border-[#3a2a1c] bg-[#16100c] p-3">
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[#d4a054]">
                    Dano do Grupo
                  </p>
                  <DamageMeter
                    builds={snapshot.scene.party}
                    current={currentDamage}
                    accumulated={currentDamage}
                  />
                </div>
              )}
              {isGmUi && snapshot.viewerRole === "gm" && (
                <SessionParticipationPanel
                  snapshot={snapshot}
                  busy={busy}
                  onUpdated={onReload}
                />
              )}
            </div>
          )}
          {mobileSheet === "log" && encounter && (
            <div className="space-y-3 text-xs">
              <CombatLogBody combat={encounter.combat} builds={snapshot.scene.party} />
              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold text-[#d4a054]">Histórico da sessão</p>
                {snapshot.events.slice(-25).reverse().map((ev) => (
                  <div
                    key={ev.id}
                    className={`rounded-lg border px-2.5 py-1.5 text-[11px] ${
                      ev.visibility === "gm-secret"
                        ? "border-purple-800/60 bg-purple-950/30 text-purple-200"
                        : "border-[#3a2a1c] bg-[#16100c] text-[#d6c3a9]"
                    }`}
                  >
                    {ev.summary}
                  </div>
                ))}
              </div>
            </div>
          )}
          {mobileSheet === "gm" && isGmUi && snapshot.viewerRole === "gm" && (
            <div className="space-y-3">
              {snapshot.spellStoragePilot?.kind==="gm"&&<SpellStoragePilotPanel view={snapshot.spellStoragePilot} busy={busy||paused} onSend={onSendSpellStorage}/>}
              {snapshot.snaPilot&&<SnaGmPilotPanel key={snapshot.revision} view={snapshot.snaPilot} busy={busy||paused} onSend={sendCommand}/>}
              {snapshot.purgeRequest && (
                <PurgeGmPanel request={snapshot.purgeRequest} busy={busy || paused} onSend={sendCommand} />
              )}
              {snapshot.enlargeOwnerRequest&&<EnlargeSelfGmPanel request={snapshot.enlargeOwnerRequest} busy={busy||paused} onSend={sendCommand}/>}
              {snapshot.r4Pilot&&<R4GmPilotPanel key={snapshot.revision} revision={snapshot.revision} view={snapshot.r4Pilot} busy={busy||paused} onSend={sendCommand}/>}
              {!snaPublicPolicy && activeActor && !isActorNonPlayer && (
                <div className="space-y-2 rounded-xl border border-[#3a2a1c] bg-[#221812] p-2.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="font-semibold text-[#f0c36a]">{activeActor.name}</span>
                    {activeActorOwnerPresence && (
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${presenceBadgeClasses(activeActorOwnerPresence)}`}
                      >
                        {activeActorOwnerMember?.alias ?? "Jogador"} ·{" "}
                        {SESSION_PRESENCE_LABELS[activeActorOwnerPresence]}
                      </span>
                    )}
                  </div>
                  {activeActorLease ? (
                    <div className="space-y-1.5">
                      {activeActorLease.controller === "game_ai" && (
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={busy || paused}
                            onClick={() => {
                              setMobileSheet(null);
                              void sendCommand({ type: "ai_step_action", actorId: activeActor.id });
                            }}
                            className="flex-1 rounded-lg border border-sky-700/60 bg-sky-950/50 py-2 text-xs font-medium text-sky-200"
                          >
                            1 ação IA (PC)
                          </button>
                          <button
                            type="button"
                            disabled={busy || paused}
                            onClick={() => {
                              setMobileSheet(null);
                              void sendCommand({ type: "ai_play_unit_turn", actorId: activeActor.id });
                            }}
                            className="flex-1 rounded-lg bg-sky-700 py-2 text-xs font-semibold text-white"
                          >
                            Turno IA (PC)
                          </button>
                        </div>
                      )}
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setMobileSheet(null);
                          void handleRevokeOrReclaimLease(activeActorLease.id, "revoke");
                        }}
                        className="w-full rounded-lg border border-red-700/60 bg-red-950/40 py-2 text-xs font-semibold text-red-200"
                      >
                        Devolver controle ao jogador
                      </button>
                    </div>
                  ) : (
                    (() => {
                      const check = canTakeOverAbsentPc(
                        activeActorOwnerPresence,
                        activeActorOwnerPref,
                      );
                      return (
                        <div className="space-y-1.5">
                          <div className="flex gap-2">
                            <button
                              type="button"
                              disabled={busy || paused || !check.allowed || !activeActor.ownerId}
                              onClick={() => {
                                setMobileSheet(null);
                                setLeaseModalTarget({
                                  heroId: activeActor.id,
                                  heroName: activeActor.name,
                                  ownerUserId: activeActor.ownerId!,
                                  ownerAlias: activeActorOwnerMember?.alias ?? "Jogador",
                                });
                              }}
                              className="flex-1 rounded-lg bg-[#c45c26] py-2 text-xs font-semibold text-white disabled:opacity-45"
                            >
                              Assumir temporariamente
                            </button>
                            <button
                              type="button"
                              disabled={busy || paused}
                              onClick={() => {
                                setMobileSheet(null);
                                void sendCommand({
                                  type: "gm_intervene",
                                  intervention: {
                                    kind: "skip_turn",
                                    reason: `${activeActorOwnerMember?.alias ?? "Jogador"} ausente no turno`,
                                  },
                                });
                              }}
                              className="rounded-lg border border-[#3a2a1c] bg-[#16100c] px-3 py-2 text-xs text-[#e6d7be]"
                            >
                              Pular turno
                            </button>
                          </div>
                          {!check.allowed && check.reason && (
                            <p className="text-[10px] text-[#8f7b65]">{check.reason}</p>
                          )}
                        </div>
                      );
                    })()
                  )}
                </div>
              )}
              {!snaPublicPolicy && activeActor && isActorNonPlayer && (
                <div className="flex gap-2 rounded-xl border border-[#3a2a1c] bg-[#221812] p-2.5">
                  <button
                    type="button"
                    disabled={busy || paused}
                    onClick={() => {
                      setMobileSheet(null);
                      void sendCommand({ type: "ai_step_action", actorId: activeActor.id });
                    }}
                    className="flex-1 rounded-lg border border-sky-700/60 bg-sky-950/50 py-2 text-xs font-medium text-sky-200"
                  >
                    1 ação IA
                  </button>
                  <button
                    type="button"
                    disabled={busy || paused}
                    onClick={() => {
                      setMobileSheet(null);
                      void sendCommand({ type: "ai_play_unit_turn", actorId: activeActor.id });
                    }}
                    className="flex-1 rounded-lg bg-sky-700 py-2 text-xs font-semibold text-white"
                  >
                    Turno IA
                  </button>
                </div>
              )}
              <GmSessionControlPanel
                snapshot={snapshot}
                busy={busy}
                pickingMoveTargetId={pickingMoveTargetId}
                onTogglePickMoveTarget={(id) => {
                  setPickingMoveTargetId(id);
                  if (id) setMobileSheet(null);
                }}
                pickingSoundOrigin={pickingSoundOrigin}
                customSoundOrigin={customSoundOrigin}
                onTogglePickSoundOrigin={() => {
                  setPickingSoundOrigin((v) => !v);
                  setMobileSheet(null);
                }}
                gmFogContour={gmFogContour}
                onToggleGmFogContour={() => setGmFogContour((v) => !v)}
                visionTool={visionTool}
                onSelectVisionTool={(tool) => {
                  setPickingMoveTargetId(null);
                  setPickingSoundOrigin(false);
                  setVisionTool(tool);
                  if (tool) setMobileSheet(null);
                }}
                onInspectAsHero={(heroId) => {
                  setVisionTool(null);
                  setMobileSheet(null);
                  onChangeViewAsHeroId(heroId);
                  onChangeViewAsPlayer(true);
                }}
                onOpenWrapUp={() => {
                  setMobileSheet(null);
                  setShowWrapUp(true);
                }}
                proposalsSignal={proposalsSignal}
                delegationSignal={delegationSignal}
                onPendingProposalsChange={onPendingProposalsChange}
                onProposalApproved={onReload}
                onSend={sendCommand}
              />
              {peerActiveLeases.length > 0 && (
                <PeerDelegationBanner
                  viewerUserId={snapshot.you}
                  viewerRole="gm"
                  pendingIncomingInvites={[]}
                  pendingOutgoingInvites={[]}
                  activePeerLeases={peerActiveLeases}
                  busy={busy || peerBusy}
                  onRevokeDelegation={(id) => void handleTerminatePeerLease(id, "revoke")}
                />
              )}
            </div>
          )}
          {mobileSheet === "table" && !isGmUi && (
            <div className="space-y-3 text-xs">
              {snapshot.viewerRole==="player"&&snapshot.snaPilot&&<SnaOwnerPilotPanel key={snapshot.revision} view={snapshot.snaPilot} busy={busy||paused} onSend={sendCommand} onStarted={()=>setMobileSheet(null)}/>}
              {(peerDelegation?.featureEnabled ||
                peerIncomingInvites.length > 0 ||
                peerOutgoingInvites.length > 0 ||
                peerActiveLeases.length > 0) && (
                <div className="space-y-2">
                  <PeerDelegationBanner
                    viewerUserId={snapshot.you}
                    viewerRole="player"
                    pendingIncomingInvites={peerIncomingInvites}
                    pendingOutgoingInvites={peerOutgoingInvites}
                    activePeerLeases={peerActiveLeases}
                    busy={busy || peerBusy}
                    onAcceptInvite={(id) => void handleRespondPeerInvite(id, "accept")}
                    onDeclineInvite={(id) => void handleRespondPeerInvite(id, "decline")}
                    onCancelInvite={(id) => void handleRespondPeerInvite(id, "cancel")}
                    onReclaimDelegation={(id) => void handleTerminatePeerLease(id, "reclaim")}
                    onReturnDelegation={(id) => void handleTerminatePeerLease(id, "return")}
                    onRevokeDelegation={(id) => void handleTerminatePeerLease(id, "revoke")}
                  />
                  {encounter &&
                    peerActiveLeases.some((l) => l.recipientUserId === snapshot.you) &&
                    (() => {
                      const myMember = snapshot.members.find((m) => m.userId === snapshot.you);
                      const resolution = resolveControllableActorsForPlayer({
                        viewerUserId: snapshot.you,
                        viewerAlias: myMember?.alias ?? "Jogador",
                        paused,
                        ownHero:
                          myHeroId && myMember?.heroName
                            ? { heroId: myHeroId, heroName: myMember.heroName }
                            : null,
                        combat: encounter.combat,
                        activePeerLeases: peerActiveLeases.map((l) => ({
                          id: l.id,
                          inviteId: l.inviteId,
                          campaignId,
                          sessionId,
                          encounterRunId: l.encounterRunId,
                          gmHeroId: l.gmHeroId,
                          combatantId: l.combatantId,
                          heroName: l.heroName,
                          grantedByUserId: l.ownerUserId,
                          ownerUserId: l.ownerUserId,
                          ownerAlias: l.ownerAlias,
                          recipientUserId: l.recipientUserId,
                          recipientAlias: l.recipientAlias,
                          controller: "peer_player",
                          grantOrigin: "voluntary_peer",
                          scopeKind: l.scopeKind,
                          allowedResources: l.allowedResources,
                          allowedActionKinds: [],
                          allowedResourceKinds: l.allowedResourceKinds,
                          note: l.note,
                          startRound: l.startRound,
                          startTurnIndex: null,
                          maxRound: l.maxRound,
                          status: "active",
                          terminationReason: null,
                          terminatedByUserId: null,
                          revision: l.revision,
                          createdAtMs: 0,
                          expiresAtMs: Date.parse(l.expiresAt),
                          revokedAtMs: null,
                          completedAtMs: null,
                        })),
                        featureEnabled: Boolean(peerDelegation?.featureEnabled),
                        nowMs: snapshot.serverNowMs ?? aooNowMs,
                        encounterRunId: encounter.runId ?? null,
                        preferredSelectedActorId: selectedPeerActorId,
                      });
                      return (
                        <PeerDelegationActorSelector
                          options={resolution.options}
                          selectedActorId={resolution.selectedActorId}
                          shouldShowSelector={resolution.shouldShowSelector}
                          otherActorUrgency={resolution.otherActorUrgency}
                          fellBackToOwnHero={resolution.fellBackToOwnHero}
                          phone
                          disabled={busy || peerBusy}
                          onSelectActor={setSelectedPeerActorId}
                          onJumpToUrgentActor={
                            resolution.otherActorUrgency
                              ? () =>
                                  setSelectedPeerActorId(
                                    resolution.otherActorUrgency!.actorId,
                                  )
                              : undefined
                          }
                        />
                      );
                    })()}
                  {peerDelegation?.featureEnabled &&
                    myHeroId &&
                    snapshot.phase !== "closed" &&
                    snapshot.members.some(
                      (m) => m.role === "player" && m.userId !== snapshot.you,
                    ) &&
                    !peerActiveLeases.some((l) => l.ownerUserId === snapshot.you) && (
                      <button
                        type="button"
                        disabled={busy || peerBusy}
                        onClick={() => {
                          setMobileSheet(null);
                          setShowPeerInviteModal(true);
                        }}
                        className="w-full rounded-xl border border-sky-700/60 bg-sky-950/35 px-3 py-2 text-xs font-semibold text-sky-200 hover:bg-sky-950/55 disabled:opacity-50"
                      >
                        Delegar personagem a colega
                      </button>
                    )}
                </div>
              )}
              {snapshot.spellStoragePilot?.kind==="owner"&&<SpellStoragePilotPanel view={snapshot.spellStoragePilot} busy={busy||paused} onSend={async command=>{
                const result=await onSendSpellStorage(command);
                if(command.type==="private_spell_storage_strike_decide"&&command.approve)setMobileSheet(null);
                return result;
              }}/>}
              {snapshot.viewerRole==="player"&&snapshot.enlargeOwnerPilot&&<EnlargeSelfOwnerPanel view={snapshot.enlargeOwnerPilot} busy={busy||paused} onSend={sendCommand}/>}
              {snapshot.viewerRole==="player"&&snapshot.r4Pilot&&<R4OwnerPilotPanel view={snapshot.r4Pilot} busy={busy||paused} onSend={sendCommand} onStarted={()=>setMobileSheet(null)}/>}
              {snapshot.viewerRole==="player"&&snapshot.hideWardPilot&&<HideWardOwnerPanel view={snapshot.hideWardPilot} busy={busy||paused} onSend={sendCommand}/>}
              {snapshot.viewerRole === "player" && snapshot.purgePilot && (
                <PurgeOwnerPanel view={snapshot.purgePilot} busy={busy || paused} onSend={sendCommand} />
              )}
              {snapshot.phase === "scene" && !isTheaterMode && myHeroBuild && myMemberVitals && (
                  <SceneBuffPanel build={myHeroBuild} vitals={myMemberVitals}
                    targets={snapshot.scene.party.map(h=>({id:h.id,name:h.name}))}
                    busy={busy || paused} onSend={sendCommand} />
                )}
              {myHeroId && heroLightItems.length > 0 && rawVision?.enabled && (
                <div className="space-y-1.5">
                  <p className="text-[11px] font-semibold text-[#d4a054]">Fontes de luz</p>
                  {heroLightItems.map((item) => {
                    const isLit = Boolean(
                      rawVision.visibleLightSources.some(
                        (s) => s.id === `hero-light:${myHeroId}:${item.id}`,
                      ),
                    );
                    return (
                      <button
                        key={item.id}
                        type="button"
                        disabled={busy || paused}
                        onClick={() =>
                          void sendCommand({
                            type: "hero_toggle_light",
                            heroId: myHeroId,
                            itemId: item.id,
                            active: !isLit,
                          })
                        }
                        className={`w-full rounded-xl border py-2.5 text-xs font-semibold ${
                          isLit
                            ? "border-[#d97736] bg-[#361d10] text-[#ffd4ad]"
                            : "border-[#3a2a1c] bg-[#221812] text-[#f0c36a]"
                        }`}
                      >
                        {isLit ? `🔥 Apagar ${item.label}` : `🔥 Acender ${item.label}`}
                      </button>
                    );
                  })}
                </div>
              )}
              {snapshot.settings.allowPlayerFreeRoll && (
                <div className="space-y-1.5">
                  <p className="text-[11px] font-semibold text-[#d4a054]">Rolagem livre</p>
                  <div className="flex gap-1.5">
                    <input
                      value={freeDiceExpr}
                      onChange={(e) => setFreeDiceExpr(e.target.value)}
                      placeholder="1d20+3"
                      className="min-w-0 flex-1 rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-2 text-xs text-[#f3e6d0]"
                    />
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void sendCommand({
                          type: "roll_check",
                          check: {
                            mode: "dice",
                            expr: freeDiceExpr.trim() || "1d20",
                            label: `${myMember?.heroName ?? myMember?.alias ?? "Jogador"} rolou`,
                            visibility: "public",
                          },
                        })
                      }
                      className="rounded-lg bg-[#c45c26] px-4 py-2 text-xs font-semibold text-white"
                    >
                      Rolar
                    </button>
                  </div>
                </div>
              )}
              {snapshot.viewerRole === "player" &&
                snapshot.artifactRevelations &&
                snapshot.artifactRevelations.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-semibold text-amber-300">
                      Visões & Revelações ({snapshot.artifactRevelations.length})
                    </p>
                    {snapshot.artifactRevelations.map((rev) => (
                      <div key={rev.id} className="rounded-lg bg-[#140f0c] p-2.5 text-[11px]">
                        <p className="font-semibold text-[#f0c36a]">{rev.title}</p>
                        <p className="mt-0.5 whitespace-pre-wrap text-[#e6d7be]">{rev.text}</p>
                      </div>
                    ))}
                  </div>
                )}
            </div>
          )}
        </BottomSheet>
      )}
      {/* Modal de Quiz de Percepção antes da rolagem */}
      {pendingPerceptionQuiz && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Confirmar percepção"
          data-testid="perception-quiz-modal"
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/75 p-4"
        >
          <div className="w-full max-w-md space-y-3 rounded-2xl border border-[#d4a054]/60 bg-[#1a120e] p-4 shadow-2xl">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#f0c36a]">
                Algo chamou sua atenção!
              </p>
              <p className="mt-1 text-xs text-[#b9a48a]">
                O que exatamente você percebeu? Selecione abaixo e role o teste de{" "}
                <strong>
                  {pendingPerceptionQuiz.skillId === "listen"
                    ? "Ouvir"
                    : pendingPerceptionQuiz.skillId === "spot"
                      ? "Observar"
                      : "Procurar"}
                </strong>
                .
              </p>
            </div>
            <div className="space-y-1.5">
              {pendingPerceptionQuiz.choices.map((choice) => (
                <button
                  key={choice.id}
                  type="button"
                  onClick={() =>
                    setPendingPerceptionQuiz((cur) =>
                      cur ? { ...cur, pickedId: choice.id } : null,
                    )
                  }
                  className={`w-full rounded-xl border px-3 py-2 text-left text-xs transition ${
                    pendingPerceptionQuiz.pickedId === choice.id
                      ? "border-[#f0c36a] bg-[#362314] font-semibold text-[#f0c36a]"
                      : "border-[#3a2a1c] bg-[#140f0c] text-[#e6d7be] hover:border-[#d4a054]/50"
                  }`}
                >
                  {choice.label}
                </button>
              ))}
            </div>
            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPendingPerceptionQuiz(null)}
                className="flex-1 rounded-lg bg-[#3a2a1c] py-2 text-xs text-[#f3e6d0]"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={busy || !pendingPerceptionQuiz.pickedId}
                onClick={() => {
                  const q = pendingPerceptionQuiz;
                  setPendingPerceptionQuiz(null);
                  void sendCommand({
                    type: "scene_resolve_perception",
                    heroId: q.heroId,
                    skillId: q.skillId,
                    ...(q.cueOccurrenceId ? { cueOccurrenceId: q.cueOccurrenceId } : {}),
                  });
                }}
                className="flex-1 rounded-lg bg-[#c45c26] py-2 text-xs font-semibold text-white hover:bg-[#d9692f] disabled:opacity-50"
              >
                Rolar teste
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal sincronizado de Handout / Retrato de NPC projetado pelo Mestre */}
      {activeHandout && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={activeHandout.title}
          data-testid="handout-modal"
          className="fixed inset-0 z-[65] flex items-center justify-center bg-black/80 p-4"
        >
          <div className="flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[#d4a054]/70 bg-[#1a120e] shadow-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-[#3a2a1c] bg-[#241912] px-4 py-3">
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-[#d4a054]">
                  {activeHandout.subtitle ?? "Handout projetado pelo Mestre"}
                </p>
                <h2 className="truncate text-base font-semibold text-[#f3e6d0]">
                  {activeHandout.title}
                </h2>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                {isGmUi && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void sendCommand({ type: "gm_dismiss_handout" })}
                    className="rounded-lg bg-red-900/70 px-2.5 py-1 text-xs font-medium text-red-100 hover:bg-red-800"
                  >
                    Encerrar para todos
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setDismissedHandoutId(activeHandout.id)}
                  className="rounded-lg border border-[#3a2a1c] px-2.5 py-1 text-xs text-[#b9a48a] hover:text-white"
                >
                  Fechar
                </button>
              </div>
            </div>
            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
              {activeHandout.imageUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={activeHandout.imageUrl}
                  alt={activeHandout.title}
                  className="mx-auto max-h-[58dvh] rounded-xl border border-[#3a2a1c] object-contain"
                />
              )}
              {activeHandout.caption && (
                <p className="whitespace-pre-line rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-3 text-xs leading-relaxed text-[#e6d7be]">
                  {activeHandout.caption}
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {showWrapUp && (
        <SessionWrapUpModal
          campaignId={campaignId}
          sessionId={sessionId}
          isGm={isTrueGm}
          sessionClosed={snapshot.phase === "closed"}
          chapters={snapshot.viewerRole === "gm" ? snapshot.campaignChapters : undefined}
          proposedRewards={
            snapshot.viewerRole === "gm" ? snapshot.planSnapshot?.proposedRewards : undefined
          }
          members={snapshot.members}
          absenceRewardPolicy={snapshot.settings.absenceRewardPolicy ?? null}
          onCloseSession={async () => {
            await sendCommand({ type: "close_session" });
          }}
          onDismiss={() => setShowWrapUp(false)}
        />
      )}
      {showMySheetModal &&
        snapshot.viewerRole === "player" &&
        mySheetBuild &&
        mySheetCombatant && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Minha ficha na campanha"
            className="fixed inset-0 z-[60] flex items-center justify-center bg-black/75 p-3"
          >
            <div className="flex max-h-[92dvh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-[#3a2a1c] bg-[#16100c] shadow-2xl">
              <div className="flex items-center justify-between border-b border-[#3a2a1c] bg-[#221812] px-4 py-3">
                <h2 className="text-sm font-semibold text-[#f0c36a]">
                  Minha Ficha & Equipamentos — {mySheetBuild.name}
                </h2>
                <button
                  type="button"
                  onClick={() => setShowMySheetModal(false)}
                  className="rounded-lg border border-[#3a2a1c] px-2.5 py-1 text-xs text-[#b9a48a] hover:text-white"
                >
                  Fechar
                </button>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto p-4">
                <CharacterSheet
                  key={mySheetOpenSeq}
                  build={mySheetBuild}
                  initialTab={mySheetInitialTab}
                  editable={!encounter}
                  featsEditable={!encounter}
                  alignmentEditable={!encounter}
                  tokenEditable={!encounter}
                  approvedPrestigeAlignmentExceptions={
                    snapshot.viewerRole === "player"
                      ? snapshot.myHeroAlignmentExceptions
                      : undefined
                  }
                  combat={
                    encounter && myCombatant
                      ? {
                          hp: myCombatant.hp,
                          maxHp: myCombatant.maxHp,
                          spells: myCombatant.spells,
                          combatant: myCombatant,
                          combatState: boardDisplayCombat,
                          context: "gm-combat",
                          viewerRole: "owner",
                          revision: String(snapshot.revision),
                        }
                      : myMemberVitals
                        ? {
                            hp: myMemberVitals.currentHp,
                            maxHp: myMemberVitals.maxHpSnapshot ?? mySheetCombatant.maxHp,
                            spells: mySheetCombatant.spells,
                            vitals: myMemberVitals,
                            context: "gm-scene",
                            viewerRole: "owner",
                            revision: String(snapshot.revision),
                          }
                        : null
                  }
                  liveAnyspellPreparations={
                    encounter
                      ? Object.fromEntries(
                          (mySheetCombatant.preparedEntries ?? [])
                            .filter((e) => Boolean(e.viaAnyspell))
                            .map((e) => [e.entryId, e.viaAnyspell!]),
                        )
                      : memberVitalsByHeroId.get(mySheetBuild.id)?.anyspellPreparations
                  }
                  spentPreparedEntryIds={
                    encounter
                      ? (mySheetCombatant.preparedEntries ?? [])
                          .filter((e) => e.spent)
                          .map((e) => e.entryId)
                      : memberVitalsByHeroId.get(mySheetBuild.id)?.spentPreparedEntryIds
                  }
                  anyspellSurface="campaign-session"
                  explorationClockMinutes={snapshot.scene.explorationClock?.elapsedMinutes ?? 0}
                  onPrepareAnyspell={
                    !encounter
                      ? (payload) => handlePrepareAnyspellSession(mySheetBuild.id, payload)
                      : undefined
                  }
                  onCastManualAnyspell={(entryId) =>
                    handleCastManualAnyspellSession(mySheetBuild.id, entryId)
                  }
                  campaignArtifacts={snapshot.ownedArtifacts}
                  campaignRevelations={snapshot.artifactRevelations}
                  {...playerSheetCallbacks}
                  perform={performCampaignHeroEquipment}
                  performClasp={performCampaignHeroEquipment}
                  onActivateArtifactPower={(art, p) => {
                    setShowMySheetModal(false);
                    setActiveArtifactModal({
                      actor: mySheetCombatant,
                      power: {
                        instanceId: art.instanceId,
                        definitionId: art.definitionId,
                        definitionRevision: art.definitionRevision,
                        artifactName: art.name,
                        powerId: p.id,
                        powerName: p.name,
                        kind: p.kind,
                        mode: p.mode,
                        activation: p.activation,
                        equipState: art.equipState,
                        identified: art.identified,
                        requireEquipped: p.conditions.requireEquipped,
                        disableWhenMelded: p.conditions.disableWhenMelded,
                        requireIdentified: p.conditions.requireIdentified,
                        remainingUses: p.remainingUses,
                        maxUses: p.maxUses,
                        recharge: p.recharge,
                        homebrew: p.homebrew,
                        descriptionPublic: p.descriptionPublic,
                        ...(p.substituteConfig ? { substituteConfig: p.substituteConfig } : {}),
                        ...(p.adjudicatedConfig ? { adjudicatedConfig: p.adjudicatedConfig } : {}),
                      },
                    });
                  }}
                />
              </div>
            </div>
          </div>
        )}
      {leaseModalTarget && isGmUi && (
        <PcTemporaryControlModal
          heroId={leaseModalTarget.heroId}
          heroName={leaseModalTarget.heroName}
          ownerAlias={leaseModalTarget.ownerAlias}
          campaignPolicy={campaignAbsencePolicy}
          ownerPreference={normalizeMemberAbsencePreference(
            snapshot.members.find((m) => m.userId === leaseModalTarget.ownerUserId)
              ?.absencePreference,
          )}
          absentPcCopilotEnabled={absentPcCopilotMeta.enabled}
          authorizedAbsentPcClients={absentPcCopilotMeta.clients}
          isPendingAoo={leaseModalTarget.isPendingAoo}
          busy={busy}
          onConfirm={handleGrantPcLease}
          onClose={() => setLeaseModalTarget(null)}
        />
      )}
      {showPeerInviteModal && !isGmUi && myHeroId && (
        <PeerDelegationInviteModal
          heroId={myHeroId}
          heroName={
            snapshot.members.find((m) => m.userId === snapshot.you)?.heroName ?? "Meu personagem"
          }
          ownerUserId={snapshot.you}
          members={snapshot.members.map((m) => ({
            userId: m.userId,
            alias: m.alias,
            role: m.role,
            heroName: m.heroName,
            online: m.online,
          }))}
          inActiveCombat={Boolean(encounter && encounter.combat.status === "active")}
          busy={busy || peerBusy}
          onSubmit={handlePeerOfferSubmit}
          onClose={() => setShowPeerInviteModal(false)}
        />
      )}
      {/* Modal de Inspeção de Ficha pelo Mestre (Herói da campanha ou Statblock de criatura) */}
      {isGmUi && gmInspectedId && (() => {
        const heroBuild = snapshot.scene.party.find((h) => h.id === gmInspectedId) ?? null;
        const liveCombatant =
          encounter?.combat.combatants.find((c) => c.id === gmInspectedId) ?? null;
        const memberVitals =
          snapshot.members.find((m) => m.heroId === gmInspectedId)?.vitals ?? null;
        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Inspeção de ficha pelo Mestre"
            data-testid="gm-inspect-sheet-modal"
            className="fixed inset-0 z-[60] flex items-center justify-center bg-black/75 p-3"
          >
            <div className="flex max-h-[92dvh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-[#d4a054]/50 bg-[#16100c] shadow-2xl">
              <div className="flex items-center justify-between border-b border-[#3a2a1c] bg-[#221812] px-4 py-3">
                <h2 className="text-sm font-semibold text-[#f0c36a]">
                  Inspeção do Mestre — {heroBuild?.name ?? liveCombatant?.name ?? "Unidade"}
                </h2>
                <button
                  type="button"
                  onClick={() => setGmInspectedId(null)}
                  className="rounded-lg border border-[#3a2a1c] px-2.5 py-1 text-xs text-[#b9a48a] hover:text-white"
                >
                  Fechar
                </button>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto p-4">
                {heroBuild && gmInspectedSheetCallbacks ? (
                  <CharacterSheet
                    key={gmInspectedOpenSeq}
                    build={heroBuild}
                    initialTab={gmInspectedInitialTab}
                    editable={!encounter}
                    featsEditable={!encounter}
                    alignmentEditable={!encounter}
                    tokenEditable={!encounter}
                    gmRitualEditable={!encounter}
                    gmAlignmentExceptions={
                      snapshot.viewerRole === "gm"
                        ? (snapshot.alignmentExceptions ?? []).filter(
                            (ex) =>
                              ex.status === "active" && !ex.stale && ex.heroId === heroBuild.id,
                          )
                        : undefined
                    }
                    combat={
                      liveCombatant
                        ? {
                            hp: liveCombatant.hp,
                            maxHp: liveCombatant.maxHp,
                            spells: liveCombatant.spells,
                            combatant: liveCombatant,
                            combatState: encounter?.combat ?? null,
                            context: "gm-combat",
                            viewerRole: "gm",
                            revision: String(snapshot.revision),
                          }
                        : memberVitals
                          ? {
                              hp: memberVitals.currentHp,
                              maxHp: memberVitals.maxHpSnapshot ?? summarizeBuild(heroBuild).hp,
                              spells: [],
                              vitals: memberVitals,
                              context: "gm-scene",
                              viewerRole: "gm",
                              revision: String(snapshot.revision),
                            }
                          : null
                    }
                    liveAnyspellPreparations={
                      liveCombatant
                        ? Object.fromEntries(
                            (liveCombatant.preparedEntries ?? [])
                              .filter((e) => Boolean(e.viaAnyspell))
                              .map((e) => [e.entryId, e.viaAnyspell!]),
                          )
                        : memberVitalsByHeroId.get(heroBuild.id)?.anyspellPreparations
                    }
                    spentPreparedEntryIds={
                      liveCombatant
                        ? (liveCombatant.preparedEntries ?? [])
                            .filter((e) => e.spent)
                            .map((e) => e.entryId)
                        : memberVitalsByHeroId.get(heroBuild.id)?.spentPreparedEntryIds
                    }
                    anyspellSurface="campaign-session"
                    explorationClockMinutes={snapshot.scene.explorationClock?.elapsedMinutes ?? 0}
                    onPrepareAnyspell={
                      !encounter
                        ? (payload) => handlePrepareAnyspellSession(heroBuild.id, payload)
                        : undefined
                    }
                    onCastManualAnyspell={(entryId) =>
                      handleCastManualAnyspellSession(heroBuild.id, entryId)
                    }
                    {...gmInspectedSheetCallbacks}
                  />
                ) : liveCombatant ? (
                  <div className="space-y-3 text-xs text-[#e6d7be]">
                    <div className="grid gap-2 sm:grid-cols-4">
                      <div className="rounded-xl border border-[#3a2a1c] bg-[#1e1510] p-3">
                        <p className="text-[10px] text-[#8f7b65]">Pontos de Vida</p>
                        <p className="text-base font-semibold text-emerald-300">
                          {liveCombatant.hp}/{liveCombatant.maxHp}
                        </p>
                        {(liveCombatant.nonlethalDamage ?? 0) > 0 && (
                          <p className="text-[10px] text-sky-300">
                            Contusão {liveCombatant.nonlethalDamage}
                          </p>
                        )}
                      </div>
                      <div className="rounded-xl border border-[#3a2a1c] bg-[#1e1510] p-3">
                        <p className="text-[10px] text-[#8f7b65]">Classe de Armadura</p>
                        <p className="text-base font-semibold text-[#f0c36a]">
                          CA {publicAc(liveCombatant, encounter?.combat)}
                        </p>
                      </div>
                      <div className="rounded-xl border border-[#3a2a1c] bg-[#1e1510] p-3">
                        <p className="text-[10px] text-[#8f7b65]">BBA · ND</p>
                        <p className="text-base font-semibold text-[#f3e6d0]">
                          +{liveCombatant.bab} · ND {liveCombatant.cr}
                        </p>
                      </div>
                      <div className="rounded-xl border border-[#3a2a1c] bg-[#1e1510] p-3">
                        <p className="text-[10px] text-[#8f7b65]">Resistências</p>
                        <p className="text-xs font-semibold text-[#f3e6d0]">
                          Fort {signedMod(liveCombatant.saves.fort)} · Ref{" "}
                          {signedMod(liveCombatant.saves.ref)} · Vont{" "}
                          {signedMod(liveCombatant.saves.will)}
                        </p>
                      </div>
                    </div>
                    <div className="rounded-xl border border-[#3a2a1c] bg-[#1e1510] p-3">
                      <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-[#d4a054]">
                        Atributos
                      </p>
                      <p>
                        FOR {liveCombatant.abilities.str} · DES {liveCombatant.abilities.dex} · CON{" "}
                        {liveCombatant.abilities.con} · INT {liveCombatant.abilities.int} · SAB{" "}
                        {liveCombatant.abilities.wis} · CAR {liveCombatant.abilities.cha}
                      </p>
                    </div>
                    {liveCombatant.attacks.length > 0 && (
                      <div className="space-y-1 rounded-xl border border-[#3a2a1c] bg-[#1e1510] p-3">
                        <p className="text-[10px] font-semibold uppercase tracking-wider text-[#d4a054]">
                          Ataques
                        </p>
                        {liveCombatant.attacks.map((atk) => (
                          <p key={atk.id}>
                            <strong>{atk.name}</strong> ({atk.kind}) · Dano {atk.damage}
                            {atk.damageBonus ? signedMod(atk.damageBonus) : ""} ({atk.damageType}) ·
                            Crít {atk.critRange}–20/×{atk.critMultiplier}
                          </p>
                        ))}
                      </div>
                    )}
                    {(liveCombatant.abilitiesSpec?.length ?? 0) > 0 && (
                      <div className="space-y-1 rounded-xl border border-[#3a2a1c] bg-[#1e1510] p-3">
                        <p className="text-[10px] font-semibold uppercase tracking-wider text-[#d4a054]">
                          Habilidades Especiais
                        </p>
                        {liveCombatant.abilitiesSpec!.map((ab) => (
                          <p key={ab.id}>
                            <strong>{ab.name}</strong> ({ab.trigger} · {ab.cost})
                          </p>
                        ))}
                      </div>
                    )}
                    {liveCombatant.conditions.length > 0 && (
                      <p className="text-amber-300">
                        <strong>Condições:</strong> {formatConditionsPt(liveCombatant.conditions)}
                      </p>
                    )}
                  </div>
                ) : (
                  <p className="text-xs text-[#8f7b65]">Unidade não encontrada na mesa.</p>
                )}
              </div>
            </div>
          </div>
        );
      })()}
      {/* Modal de transferência fora de combate entre heróis da campanha (gm_hero) */}
      {showTransferModal && !encounter && !isGmUi && myHeroBuild && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Trocar ouro ou itens com aliado"
          data-testid="party-transfer-modal"
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/75 p-4"
        >
          <div className="w-full max-w-md space-y-3 rounded-2xl border border-[#d4a054]/60 bg-[#1a120e] p-4 text-xs shadow-2xl">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-[#f0c36a]">
                Trocar com aliado da campanha
              </h2>
              <button
                type="button"
                onClick={() => setShowTransferModal(false)}
                className="rounded px-2 py-0.5 text-[#8f7b65] hover:text-white"
              >
                ✕
              </button>
            </div>
            <p className="text-[11px] text-[#b9a48a]">
              Seu saldo atual:{" "}
              <strong className="text-[#f0c36a]">
                {Math.floor((myHeroBuild.goldCp ?? 0) / 100)} PO
              </strong>
              . A transferência altera apenas as fichas desta campanha.
            </p>
            <label className="flex flex-col gap-1 text-[#b9a48a]">
              Aliado destinatário
              <select
                value={transferTargetHeroId}
                onChange={(e) => setTransferTargetHeroId(e.target.value)}
                className="rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1.5 text-xs text-[#f3e6d0]"
              >
                {snapshot.scene.party
                  .filter((h) => h.id !== myHeroId)
                  .map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.name} (Nv {h.level})
                    </option>
                  ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-[#b9a48a]">
              Ouro a transferir (PO, opcional)
              <input
                type="number"
                min={0}
                value={transferGoldGp}
                onChange={(e) => setTransferGoldGp(e.target.value)}
                placeholder="0"
                className="rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1.5 text-xs text-[#f3e6d0]"
              />
            </label>
            <label className="flex flex-col gap-1 text-[#b9a48a]">
              Item da mochila (opcional)
              <select
                value={transferItemKey}
                onChange={(e) => setTransferItemKey(e.target.value)}
                className="rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1.5 text-xs text-[#f3e6d0]"
              >
                <option value="">Nenhum item</option>
                {(myHeroBuild.inventoryInstances ?? [])
                  .filter((inst) => !isCampaignArtifactInstance(inst))
                  .map((inst) => (
                    <option key={inst.instanceId} value={`inst:${inst.instanceId}`}>
                      {inst.resolved?.namePt ?? inst.itemId}
                      {inst.charges ? ` (${inst.charges} cargas)` : ""}
                    </option>
                  ))}
                {(myHeroBuild.bag ?? [])
                  .filter(
                    (id) =>
                      !(myHeroBuild.inventoryInstances ?? []).some((inst) => inst.itemId === id),
                  )
                  .map((id, idx) => (
                    <option key={`${id}-${idx}`} value={`bag:${id}`}>
                      {id}
                    </option>
                  ))}
              </select>
            </label>
            {transferFeedback && <p className="text-[11px] text-amber-300">{transferFeedback}</p>}
            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowTransferModal(false)}
                className="flex-1 rounded-lg bg-[#3a2a1c] py-2 text-xs text-[#f3e6d0]"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={
                  transferBusy ||
                  !transferTargetHeroId ||
                  (!(Number(transferGoldGp) > 0) && !transferItemKey)
                }
                onClick={async () => {
                  setTransferBusy(true);
                  setTransferFeedback(null);
                  try {
                    const gold = Number(transferGoldGp) || 0;
                    const res = await gmFetch<{ summary: string }>(
                      `/api/mesa/${campaignId}/hero/transfer`,
                      {
                        method: "POST",
                        json: {
                          targetHeroId: transferTargetHeroId,
                          ...(gold > 0 ? { goldGp: gold } : {}),
                          ...(transferItemKey.startsWith("inst:")
                            ? { instanceId: transferItemKey.slice(5) }
                            : transferItemKey.startsWith("bag:")
                              ? { itemId: transferItemKey.slice(4) }
                              : {}),
                        },
                      },
                    );
                    setTransferFeedback(res.summary);
                    onReload();
                    setShowTransferModal(false);
                  } catch (err) {
                    setTransferFeedback(
                      err instanceof Error ? err.message : "Falha ao transferir.",
                    );
                  } finally {
                    setTransferBusy(false);
                  }
                }}
                className="flex-1 rounded-lg bg-[#c45c26] py-2 text-xs font-semibold text-white hover:bg-[#d9692f] disabled:opacity-50"
              >
                {transferBusy ? "Transferindo..." : "Confirmar envio"}
              </button>
            </div>
          </div>
        </div>
      )}
      {activeArtifactModal && (
        <ArtifactPowerModal
          mode="live"
          campaignId={campaignId}
          sessionId={sessionId}
          actor={activeArtifactModal.actor}
          power={activeArtifactModal.power}
          combatants={snapshot.encounter?.combat.combatants ?? []}
          busy={busy}
          onClose={() => setActiveArtifactModal(null)}
          onConfirmSubstitute={async (input) => {
            await sendCommand({
              type: "artifact_activate_power",
              instanceId: input.instanceId,
              powerId: input.powerId,
              sacrificedEntryId: input.sacrificedEntryId,
              targetSpellId: input.targetSpellId,
              ...(input.targetId ? { targetId: input.targetId } : {}),
              ...(input.defensive ? { defensive: true } : {}),
            });
            setActiveArtifactModal(null);
          }}
          onConfirmAdjudicated={async (input) => {
            await sendCommand({
              type: "artifact_activate_power",
              instanceId: input.instanceId,
              powerId: input.powerId,
              ...(input.note ? { note: input.note } : {}),
            });
            setActiveArtifactModal(null);
          }}
        />
      )}
    </div>
  );
}
