"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArenaBoard3D, type ArenaBoardHandle } from "@/components/ArenaBoard3D";
import { CombatLogBody } from "@/components/arena/CombatLog";
import { DiceResultCard, DiceResultLine } from "@/components/arena/DiceResultCard";
import { useCombatPresentation } from "@/components/arena/useCombatPresentation";
import { usePhone } from "@/components/arena/usePhone";
import { CharacterSheet } from "@/components/sheet/CharacterSheet";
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
import { combatantFromBuild } from "@/lib/game/build-character";
import { CampaignPresentationCursor } from "@/lib/game/campaign-presentation";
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
  GmSessionCommand,
  GmSessionSnapshot,
  PlayerSessionSnapshot,
} from "@/lib/game/gm-campaign/types";
import { currentActor } from "@/lib/rules/combat/engine";
import type {
  CharacterBuild,
  CombatAction,
  CombatState,
  Combatant,
  CombatantArtifactPowerSnapshot,
  HighlightSquare,
  Position,
} from "@/lib/rules/types";
import { LIGHT_SOURCE_PRESETS } from "@/lib/rules/vision";
import {
  isCellWalkableInScene,
  type HeroSceneStance,
  type TableSceneState,
} from "@/lib/tabletop/scene";
import { ArtifactPowerModal } from "./ArtifactPowerModal";
import { GmSessionControlPanel, type GmVisionBoardTool } from "./GmSessionControlPanel";
import { PcTemporaryControlModal } from "./PcTemporaryControlModal";
import { SessionWrapUpModal } from "./SessionWrapUpModal";
import { GmApiClientError, gmFetch, newIdempotencyKey } from "./client-api";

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

function actionLabel(action: CombatAction, combat: CombatState): string {
  const actor = combat.combatants.find((c) => c.id === action.actorId);
  const target = action.targetId
    ? combat.combatants.find((c) => c.id === action.targetId)?.name
    : undefined;
  const nonlethalSuffix =
    action.damageMode === "nonlethal"
      ? (actor?.justiciarLevel ?? 0) >= 1
        ? " [Sob Custódia · não letal]"
        : " [Não letal −4]"
      : "";
  switch (action.type) {
    case "attack":
      return `Atacar ${target ?? ""}${nonlethalSuffix}`;
    case "full-attack":
      return `Ataque total ${target ?? ""}${nonlethalSuffix}`;
    case "charge":
      return `Investida em ${target ?? ""}${nonlethalSuffix}`;
    case "cast":
      return `Magia ${action.spellId ?? ""}${target ? ` → ${target}` : ""}`;
    case "stand-up":
      return "Levantar-se";
    case "total-defense":
      return "Defesa total (+4 CA)";
    case "withdraw":
      return "Retirada";
    case "rage":
      return "Entrar em Fúria";
    case "smite":
      return "Destruir o Mal";
    case "power-attack":
      return action.amount
        ? `Ataque Poderoso (−${action.amount} atq / +${action.amount} dano)`
        : "Ataque Poderoso (Desligar)";
    case "combat-expertise":
      return action.amount
        ? `Especialização (−${action.amount} atq / +${action.amount} CA)`
        : "Especialização (Desligar)";
    case "swap-weapon":
      return action.drop ? "Largar e trocar arma" : "Trocar arma";
    case "use-item":
      return `Usar item (${action.itemId ?? "consumível"})`;
    case "monster-ability":
      return `Habilidade: ${action.abilityId ?? "especial"}${target ? ` → ${target}` : ""}`;
    case "lay-on-hands":
      return `Impor Mãos ${target ?? ""}`;
    case "stabilize":
      return `Estabilizar ${target ?? ""}`;
    case "climb":
      return "Escalar";
    case "grapple-start":
      return `Agarrar ${target ?? ""}`;
    case "grapple-escape":
      if (action.holdId === "restraint" && actor?.restraint) {
        return action.escapeMethod === "escape-artist"
          ? `Escapar das amarras (Arte da Fuga CD ${actor.restraint.useRopeDc})`
          : `Escapar das amarras (Força CD ${actor.restraint.strengthDc})`;
      }
      return action.escapeMethod === "escape-artist"
        ? "Soltar-se (Arte da Fuga)"
        : action.escapeMethod === "strength"
          ? "Soltar-se (Força)"
          : "Soltar-se (Agarrar)";
    case "grapple-damage":
      return "Dano no agarrar";
    case "grapple-pin":
      return `Imobilizar ${target ?? ""}`;
    case "grapple-hog-tie": {
      const restLabel =
        actor?.restraints?.find((r) => r.kind === action.restraintKind)?.label ??
        action.restraintKind;
      return `Algemar ${target ?? ""}${restLabel ? ` (${restLabel})` : ""}`;
    }
    case "grapple-release":
      return "Soltar alvo";
    case "end-turn":
      return "Encerrar turno";
    default:
      return action.type;
  }
}

function viewerScopeFor(snapshot: AnySnapshot): string {
  if (snapshot.viewerRole === "gm") return "gm";
  const heroKey = snapshot.viewingAsHeroId ?? snapshot.encounter?.yourHeroId ?? snapshot.you;
  return `player:${heroKey}`;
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
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [perceptionReady, setPerceptionReady] = useState(false);
  const [proposalsSignal, setProposalsSignal] = useState(0);
  const [delegationSignal, setDelegationSignal] = useState(0);
  const [pendingProposalsBadge, setPendingProposalsBadge] = useState(0);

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
      if (!decision.apply) return;
      revisionRef.current = data.revision;
      setPresentationEpoch(decision.epoch);
      setSnapshot(data);
      setError(null);
    },
    [sessionId],
  );

  const loadSnapshot = useCallback(
    async (asPlayer = viewAsPlayer, asHeroId = viewAsHeroId) => {
      const seq = ++fetchSeqRef.current;
      try {
        const params = new URLSearchParams();
        if (asPlayer) {
          params.set("viewAs", "player");
          if (asHeroId) params.set("asHeroId", asHeroId);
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
    [campaignId, sessionId, viewAsPlayer, viewAsHeroId, applyFetchedSnapshot],
  );

  useEffect(() => {
    void loadSnapshot(viewAsPlayer, viewAsHeroId);
  }, [loadSnapshot, viewAsPlayer, viewAsHeroId]);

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
    async (command: GmSessionCommand) => {
      if (!snapshot) return;
      setBusy(true);
      setError(null);
      try {
        const res = await gmFetch<{ message?: string; matched?: boolean; summary?: string }>(
          `/api/mesa/${campaignId}/sessoes/${sessionId}/commands`,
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
          setPerceptionReady(Boolean(res.matched));
          if (res.message) setToast(res.message);
        } else if (res.summary) {
          setToast(res.summary);
        }
        await loadSnapshot(viewAsPlayer, viewAsHeroId);
      } catch (err) {
        if (err instanceof GmApiClientError && err.status === 409) {
          setToast("Mesa atualizada por outro participante — sincronizado.");
          await loadSnapshot(viewAsPlayer, viewAsHeroId);
        } else {
          setError(err instanceof Error ? err.message : "Comando recusado.");
        }
      } finally {
        setBusy(false);
      }
    },
    [campaignId, sessionId, snapshot, loadSnapshot, viewAsPlayer, viewAsHeroId],
  );

  const performCampaignHeroEquipment = useCallback(
    async (
      _id: string,
      command:
        | { action: "equip"; itemId: string; slot?: string }
        | { action: "unequip"; slot: string },
    ) => {
      const res = await gmFetch<{ build: CharacterBuild }>(
        `/api/mesa/${campaignId}/hero/equipment`,
        { method: "POST", json: command },
      );
      await loadSnapshot(viewAsPlayer, viewAsHeroId);
      return res.build;
    },
    [campaignId, loadSnapshot, viewAsPlayer, viewAsHeroId],
  );

  const handleGrantPcLease = useCallback(
    async (payload: {
      combatantId: string;
      controller: "gm_manual" | "game_ai";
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
      perceptionReady={perceptionReady}
      onSetPerceptionReady={setPerceptionReady}
      proposalsSignal={proposalsSignal}
      delegationSignal={delegationSignal}
      pendingProposalsBadge={pendingProposalsBadge}
      onPendingProposalsChange={setPendingProposalsBadge}
      onReload={() => void loadSnapshot(viewAsPlayer, viewAsHeroId)}
      onSendCommand={sendCommand}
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
  perceptionReady,
  onSetPerceptionReady,
  proposalsSignal,
  delegationSignal,
  pendingProposalsBadge,
  onPendingProposalsChange,
  onReload,
  onSendCommand,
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
  perceptionReady: boolean;
  onSetPerceptionReady: (value: boolean) => void;
  proposalsSignal: number;
  delegationSignal: number;
  pendingProposalsBadge: number;
  onPendingProposalsChange: (count: number) => void;
  onReload: () => void;
  onSendCommand: (command: GmSessionCommand) => Promise<void>;
  onPerformHeroEquipment: (
    id: string,
    command:
      | { action: "equip"; itemId: string; slot?: string }
      | { action: "unequip"; slot: string },
  ) => Promise<CharacterBuild>;
  onGrantPcLease: (payload: {
    combatantId: string;
    controller: "gm_manual" | "game_ai";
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
  const [sideTab, setSideTab] = useState<"actions" | "party" | "gm" | "log">("actions");
  const [attackDamageMode, setAttackDamageMode] = useState<"lethal" | "nonlethal">("lethal");

  const [selectedHeroId, setSelectedHeroId] = useState<string | null>(null);
  const [pickingMoveTargetId, setPickingMoveTargetId] = useState<string | null>(null);
  const [pickingSoundOrigin, setPickingSoundOrigin] = useState(false);
  const [customSoundOrigin, setCustomSoundOrigin] = useState<Position>({ x: 7, y: 1 });
  const [audioUnlocked, setAudioUnlocked] = useState(false);
  const [freeDiceExpr, setFreeDiceExpr] = useState("1d20");
  const [showWrapUp, setShowWrapUp] = useState(false);
  const [showMySheetModal, setShowMySheetModal] = useState(false);
  const [leaseModalTarget, setLeaseModalTarget] = useState<{
    heroId: string;
    heroName: string;
    ownerUserId: string;
    ownerAlias: string;
    isPendingAoo?: boolean;
  } | null>(null);
  const [dismissedReclaimIds, setDismissedReclaimIds] = useState<Record<string, boolean>>({});
  const [activeArtifactModal, setActiveArtifactModal] = useState<{
    actor: Combatant;
    power: CombatantArtifactPowerSnapshot;
  } | null>(null);

  const phone = usePhone();
  const boardRef = useRef<ArenaBoardHandle | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const activeLoopsRef = useRef<Set<string>>(new Set());
  const playedCueRef = useRef<Set<string>>(new Set());

  const sendCommand = onSendCommand;
  const performCampaignHeroEquipment = onPerformHeroEquipment;
  const handleGrantPcLease = useCallback(
    async (payload: {
      combatantId: string;
      controller: "gm_manual" | "game_ai";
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
  const effectiveSceneHeroId = isGmUi ? (selectedHeroId ?? snapshot.scene.party[0]?.id ?? null) : myHeroId;

  const mySheetBuild =
    showMySheetModal && snapshot.viewerRole === "player" && myHeroId
      ? (snapshot.scene.party.find((h) => h.id === myHeroId) ?? null)
      : null;
  const mySheetCombatant = mySheetBuild
    ? (snapshot.encounter?.combat.combatants.find((c) => c.id === myHeroId) ??
      combatantFromBuild(mySheetBuild, { x: 0, y: 0 }))
    : null;

  const boardCombat = useMemo(() => {
    if (snapshot.encounter) return snapshot.encounter.combat;
    return buildPreviewCombatFromScene(snapshot.scene);
  }, [snapshot]);

  const presentation = useCombatPresentation({
    combat: boardCombat,
    phone,
    skipInitialPlayback: true,
    presentationEpoch,
    boardRef,
    stageRef,
  });

  useEffect(() => {
    setSceneMuted(presentation.muted);
  }, [presentation.muted]);

  const heroStances = useMemo(() => {
    if (!snapshot) return undefined;
    const out: Record<string, HeroSceneStance> = {};
    for (const [id, p] of Object.entries(snapshot.scene.placements)) {
      out[id] = p.stance;
    }
    return out;
  }, [snapshot]);

  const combatHighlights: HighlightSquare[] = useMemo(() => {
    if (!snapshot) return [];
    if (snapshot.phase === "scene" && !snapshot.encounter) {
      const cells: HighlightSquare[] = [];
      if (pickingSoundOrigin) {
        cells.push({ x: customSoundOrigin.x, y: customSoundOrigin.y, tone: "ranged" });
        return cells;
      }
      if (!effectiveSceneHeroId) return cells;
      const placement = snapshot.scene.placements[effectiveSceneHeroId];
      if (!placement) return cells;
      const fakeState = {
        map: snapshot.scene.map,
        placements: snapshot.scene.placements,
      } as TableSceneState;
      for (let dy = -2; dy <= 2; dy += 1) {
        for (let dx = -2; dx <= 2; dx += 1) {
          if (dx === 0 && dy === 0) continue;
          const pos = { x: placement.position.x + dx, y: placement.position.y + dy };
          if (isCellWalkableInScene(fakeState, pos, effectiveSceneHeroId)) {
            cells.push({ x: pos.x, y: pos.y, tone: "move" });
          }
        }
      }
      return cells;
    }

    if (!snapshot.encounter || snapshot.encounter.paused) return [];
    const seen = new Set<string>();
    const out: HighlightSquare[] = [];
    for (const act of snapshot.encounter.legalActions) {
      if ((act.type === "move" || act.type === "five-foot-step" || act.type === "climb") && act.destination) {
        const key = `${act.destination.x},${act.destination.y}`;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push({
          x: act.destination.x,
          y: act.destination.y,
          tone:
            act.type === "five-foot-step"
              ? "step"
              : act.type === "climb"
                ? "climb"
                : "move",
        });
      }
    }
    return out;
  }, [snapshot, effectiveSceneHeroId, pickingSoundOrigin, customSoundOrigin]);

  function handleSquareClick(pos: Position) {
    if (!snapshot || busy) return;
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
        const map = snapshot.encounter ? snapshot.encounter.combat.map : snapshot.scene.map;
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
    if (snapshot.phase === "scene" && !snapshot.encounter && effectiveSceneHeroId) {
      void sendCommand({
        type: "scene_move_hero",
        heroId: effectiveSceneHeroId,
        position: pos,
      });
      return;
    }
    if (snapshot.encounter && !snapshot.encounter.paused && !presentation.presenting) {
      const moveAction = snapshot.encounter.legalActions.find(
        (a) =>
          (a.type === "move" || a.type === "five-foot-step" || a.type === "climb") &&
          a.destination?.x === pos.x &&
          a.destination?.y === pos.y,
      );
      if (moveAction) {
        void sendCommand({ type: "combat_action", action: moveAction });
      }
    }
  }

  function handleTokenClick(tokenId: string) {
    if (!snapshot || busy) return;
    if (snapshot.phase === "scene" && !snapshot.encounter) {
      if (isGmUi || tokenId === myHeroId) {
        setSelectedHeroId(tokenId);
      }
      return;
    }
    if (snapshot.encounter && !snapshot.encounter.paused && !presentation.presenting) {
      const attackAct =
        snapshot.encounter.legalActions.find(
          (a) => a.type === "attack" && a.targetId === tokenId,
        ) ??
        snapshot.encounter.legalActions.find(
          (a) => a.type === "charge" && a.targetId === tokenId,
        );
      if (attackAct) {
        void sendCommand({ type: "combat_action", action: attackAct });
      }
    }
  }

  const isTheaterMode = !snapshot.encounter && snapshot.scene.sceneMode === "theater";
  const currentActorHidden = Boolean(
    snapshot.viewerRole === "player" && snapshot.encounter?.currentActorHidden,
  );
  const activeActor =
    snapshot.encounter &&
    snapshot.encounter.combat.initiative.length > 0 &&
    !currentActorHidden
      ? currentActor(snapshot.encounter.combat)
      : null;
  const pendingAoo = snapshot.encounter?.combat.pendingAoo;
  const canResolvePendingAoo = Boolean(
    pendingAoo &&
      snapshot.encounter &&
      snapshot.encounter.legalActions.some((a) => a.type === "aoo" || a.type === "decline-aoo"),
  );
  const allNonMoveActions = (() => {
    const seen = new Set<string>();
    const list: CombatAction[] = [];
    for (const a of snapshot.encounter?.legalActions ?? []) {
      if (
        a.type === "move" ||
        a.type === "five-foot-step" ||
        a.type === "face" ||
        a.type === "aoo" ||
        a.type === "decline-aoo"
      ) {
        continue;
      }
      const key = `${a.type}|${a.targetId ?? ""}|${a.attackId ?? ""}|${a.spellId ?? ""}|${a.itemId ?? ""}|${a.abilityId ?? ""}|${a.style ?? ""}|${a.amount ?? ""}|${a.edgeId ?? ""}|${a.defensive ? 1 : 0}|${a.damageMode ?? "lethal"}|${a.restraintKind ?? ""}|${a.escapeMethod ?? ""}|${a.holdId ?? ""}`;
      if (seen.has(key)) continue;
      seen.add(key);
      list.push(a);
    }
    const actionPriority = (t: CombatAction["type"]): number => {
      if (t === "attack" || t === "full-attack" || t === "charge") return 1;
      if (t === "cast" || t === "monster-ability" || t === "lay-on-hands" || t === "stabilize") return 2;
      if (t === "stand-up" || t === "total-defense" || t === "withdraw") return 3;
      if (t.startsWith("grapple-")) return 4;
      if (t === "rage" || t === "smite" || t === "use-item" || t === "climb") return 5;
      if (t === "end-turn") return 6;
      return 7; // power-attack / combat-expertise / swap-weapon
    };
    return list.sort((a, b) => actionPriority(a.type) - actionPriority(b.type));
  })();
  const hasNonlethalOption = allNonMoveActions.some((a) => a.damageMode === "nonlethal");
  const effectiveDamageMode: "lethal" | "nonlethal" = hasNonlethalOption
    ? attackDamageMode
    : "lethal";
  const nonMoveActions = allNonMoveActions.filter((a) => {
    if (a.type !== "attack" && a.type !== "full-attack" && a.type !== "charge") return true;
    const isWanted = (a.damageMode ?? "lethal") === effectiveDamageMode;
    if (isWanted) return true;
    // Se escolheu não letal, ainda permite ataques que só existem em modo letal (ex.: arco).
    if (effectiveDamageMode === "nonlethal") {
      return !allNonMoveActions.some(
        (other) =>
          other.type === a.type &&
          other.targetId === a.targetId &&
          other.attackId === a.attackId &&
          other.style === a.style &&
          other.damageMode === "nonlethal",
      );
    }
    return false;
  });
  const isActorNonPlayer = Boolean(
    activeActor && !(activeActor.team === "party" && activeActor.ownerId),
  );
  const currentUnitMode =
    isGmUi && snapshot.encounter && activeActor
      ? (snapshot.encounter.unitControl[activeActor.id] ?? "auto")
      : null;

  const campaignAbsencePolicy = normalizeCampaignAbsencePolicy(
    snapshot.settings.absenceControlPolicy,
  );
  const activeLeaseByCombatantId = new Map<string, PublicPcControlLeaseView>(
    (snapshot.activePcControlLeases ?? []).map((l) => [l.combatantId, l]),
  );
  const activeActorLease = activeActor
    ? (activeLeaseByCombatantId.get(activeActor.id) ?? null)
    : null;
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
    if (!manualOk && !aiOk) {
      return {
        allowed: false,
        reason: "Jogador não autorizou Manual nem IA local durante ausência. Use Aguardar, Pular turno ou Ensaio.",
      };
    }
    return { allowed: true, reason: null };
  };

  const myActiveLease = myHeroId ? (activeLeaseByCombatantId.get(myHeroId) ?? null) : null;
  const visibleReclaimNotices = (snapshot.recentlyReclaimedNotices ?? []).filter(
    (n) => !dismissedReclaimIds[n.leaseId],
  );

  const rawVision = snapshot.encounter ? snapshot.encounter.vision : snapshot.scene.vision;
  const boardVision =
    rawVision && isGmUi && !gmFogContour
      ? { ...rawVision, enabled: false }
      : (rawVision ?? null);
  const myHeroBuild = myHeroId
    ? (snapshot.scene.party.find((h) => h.id === myHeroId) ?? null)
    : null;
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
      className="flex h-[100dvh] w-full flex-col overflow-hidden bg-[#140f0c] text-[#f3e6d0]"
      onPointerDown={() => {
        if (!audioUnlocked) {
          unlockSceneAudio();
          setAudioUnlocked(true);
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
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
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
          <button
            type="button"
            onClick={() => setMobilePanelOpen((v) => !v)}
            className="rounded bg-[#3a2a1c] px-2.5 py-1 text-[11px] text-[#f3e6d0] lg:hidden"
          >
            {mobilePanelOpen ? "Ocultar painel" : "Painel"}
          </button>
        </div>
      </header>

      {/* Corpo principal: Tabuleiro 3D (ou Espaço Livre) + Painel lateral (desktop) / Bottom sheet (mobile) */}
      <div className="relative flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* Tabuleiro 3D ou Espaço Livre (Teatro da Mente) */}
        <div
          ref={stageRef}
          className="relative min-h-[42dvh] flex-1 overflow-clip"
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
                                {(() => {
                                  const pState = resolveMemberPresenceState(m);
                                  return (
                                    <span
                                      className={`mt-1 inline-block rounded-full border px-2 py-0.5 text-[10px] font-medium ${presenceBadgeClasses(pState)}`}
                                    >
                                      {pState === "online" ? "● " : ""}
                                      {SESSION_PRESENCE_LABELS[pState]}
                                    </span>
                                  );
                                })()}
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
              combat={snapshot.encounter ? presentation.displayCombat : boardCombat}
              scenePreset={
                snapshot.encounter ? snapshot.encounter.scenePreset : snapshot.scene.scenePreset
              }
              customVisual={
                snapshot.encounter ? snapshot.encounter.customVisual : snapshot.scene.customVisual
              }
              sceneMode={snapshot.encounter ? "combat" : "exploration"}
              heroStances={snapshot.encounter ? undefined : heroStances}
              liveCue={snapshot.scene.liveCue}
              vision={boardVision}
              showEnemyHpNumbers={isGmUi}
              resetEpoch={presentationEpoch}
              currentId={activeActor?.id}
              selectedId={effectiveSceneHeroId ?? undefined}
              highlights={combatHighlights}
              canDragCurrent={!snapshot.encounter && Boolean(effectiveSceneHeroId)}
              fx={snapshot.encounter ? presentation.view.fx : []}
              dice={snapshot.encounter ? presentation.boardDice : undefined}
              holdFalls={snapshot.encounter ? presentation.holdFalls : false}
              onSquare={handleSquareClick}
              onToken={handleTokenClick}
              onDrop={(pos) => {
                handleSquareClick(pos);
                return true;
              }}
              onDropToken={(id, pos) => {
                if (!snapshot.encounter && (isGmUi || id === myHeroId)) {
                  void sendCommand({ type: "scene_move_hero", heroId: id, position: pos });
                  return true;
                }
                return false;
              }}
              onAnimatingChange={presentation.setAnimating}
              onFxDone={presentation.consumeFx}
              onDiceSettled={presentation.notifySettled}
            />
          )}

          {snapshot.encounter && !phone && (
            <DiceResultCard
              batch={presentation.view.batch}
              stages={presentation.view.visibleStages}
              zone={presentation.zone}
              fading={presentation.view.fading}
            />
          )}

          {snapshot.encounter &&
            phone &&
            presentation.view.batch &&
            presentation.view.visibleStages.length > 0 && (
              <div className="pointer-events-none absolute inset-x-2 bottom-2 z-30 rounded-xl border border-[#d4a054]/40 bg-[#1a120e]/92 px-3 py-1.5 shadow-xl backdrop-blur-sm">
                <DiceResultLine stages={presentation.view.visibleStages} />
              </div>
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
            <div className="absolute inset-x-3 bottom-3 z-30 mx-auto flex max-w-md items-center justify-between gap-2 rounded-xl border border-[#d4a054]/50 bg-[#1a120e]/95 px-3 py-2 text-xs shadow-xl">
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
                      {n.heroName} esteve sob <strong>{PC_LEASE_CONTROLLER_LABELS[n.controller]}</strong>{" "}
                      durante sua ausência. O controle já está de volta com você e ações já
                      resolvidas foram mantidas.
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

          {/* Prompt de Ataque de Oportunidade */}
          {canResolvePendingAoo && pendingAoo && (
            <div className="absolute left-1/2 top-4 z-40 w-[min(380px,calc(100%-24px))] -translate-x-1/2 rounded-2xl border border-[#c45c26] bg-[#1a120e]/95 p-4 shadow-2xl">
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <p className="text-sm font-semibold text-[#f0c36a]">
                  Ataque de Oportunidade disponível!
                </p>
                {pendingAooLease && (
                  <span className="rounded-full border border-amber-500/70 bg-amber-950/60 px-2 py-0.5 text-[10px] font-semibold text-amber-200">
                    {PC_LEASE_CONTROLLER_LABELS[pendingAooLease.controller]}
                  </span>
                )}
              </div>
              <p className="mt-1 text-xs text-[#b9a48a]">
                {boardCombat.combatants.find((c) => c.id === pendingAoo.reactorId)?.name} pode
                atacar{" "}
                {boardCombat.combatants.find((c) => c.id === pendingAoo.moverId)?.name} (
                {pendingAoo.reason}).
              </p>
              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void sendCommand({
                      type: "combat_action",
                      action: { type: "aoo", actorId: pendingAoo.reactorId },
                    })
                  }
                  className="flex-1 rounded-lg bg-[#c45c26] py-2 text-xs font-semibold text-white"
                >
                  Atacar (AoO)
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void sendCommand({
                      type: "combat_action",
                      action: { type: "decline-aoo", actorId: pendingAoo.reactorId },
                    })
                  }
                  className="flex-1 rounded-lg bg-[#3a2a1c] py-2 text-xs text-[#f3e6d0]"
                >
                  Deixar passar
                </button>
              </div>
            </div>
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

        {/* Painel lateral (Desktop 360px / Mobile bottom-sheet expansível) */}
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
                {!snapshot.encounter ? (
                  <>
                    <div className="space-y-2 rounded-xl border border-[#3a2a1c] bg-[#221812] p-3">
                      <p className="font-semibold text-[#f0c36a]">
                        {isTheaterMode
                          ? "Postura na Cena (Espaço livre)"
                          : "Formação & Postura na Cena 3D"}
                      </p>
                      <p className="text-[11px] text-[#b9a48a]">
                        {isTheaterMode
                          ? "Defina a postura do personagem durante a interpretação ou vigília."
                          : "Toque em um quadrado destacado para mover seu token no mapa 3D."}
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

                    {/* Percepção ao vivo do jogador */}
                    <div className="space-y-2 rounded-xl border border-[#3a2a1c] bg-[#221812] p-3">
                      <p className="font-semibold text-[#d4a054]">Percepção ao vivo</p>
                      <button
                        type="button"
                        disabled={busy || snapshot.phase === "paused"}
                        onClick={() =>
                          void sendCommand({
                            type: "scene_declare_perceived",
                            heroId: effectiveSceneHeroId ?? undefined,
                          })
                        }
                        className="w-full rounded-lg border border-[#d4a054]/60 bg-[#2b1e14] py-2 text-xs font-medium text-[#f0c36a]"
                      >
                        Percebi algo!
                      </button>
                      {perceptionReady && effectiveSceneHeroId && (
                        <div className="flex gap-1.5 pt-1">
                          {(
                            [
                              ["listen", "Rolar Ouvir"],
                              ["spot", "Rolar Observar"],
                              ["search", "Rolar Procurar"],
                            ] as const
                          ).map(([skill, lbl]) => (
                            <button
                              key={skill}
                              type="button"
                              disabled={busy}
                              onClick={() => {
                                onSetPerceptionReady(false);
                                void sendCommand({
                                  type: "scene_resolve_perception",
                                  heroId: effectiveSceneHeroId,
                                  skillId: skill,
                                });
                              }}
                              className="flex-1 rounded bg-[#c45c26] py-1.5 text-[11px] font-medium text-white"
                            >
                              {lbl}
                            </button>
                          ))}
                        </div>
                      )}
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
                      {isGmUi && activeActor && !isActorNonPlayer && (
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

                      {isGmUi && activeActor && isActorNonPlayer && (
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
                    {activeActor &&
                      (isGmUi || activeActor.ownerId === snapshot.you) &&
                      (activeActor.artifactPowers ?? []).filter(
                        (p) =>
                          !p.secret &&
                          (!p.requireIdentified || p.identified) &&
                          (!p.requireEquipped || p.equipState === "equipped") &&
                          (p.remainingUses === null || p.remainingUses > 0) &&
                          (p.kind === "substitute-prepared-spell" ||
                            (p.kind === "gm-adjudicated" &&
                              (isGmUi || Boolean(p.adjudicatedConfig?.allowPlayerTrigger)))),
                      ).length > 0 && (
                        <div className="space-y-1.5 rounded-xl border border-[#d4a054]/55 bg-[#23170f] p-2.5">
                          <p className="text-[11px] font-semibold text-[#f0c36a]">
                            Artefatos de {activeActor.name}
                          </p>
                          {(activeActor.artifactPowers ?? [])
                            .filter(
                              (p) =>
                                !p.secret &&
                                (!p.requireIdentified || p.identified) &&
                                (!p.requireEquipped || p.equipState === "equipped") &&
                                (p.remainingUses === null || p.remainingUses > 0) &&
                                (p.kind === "substitute-prepared-spell" ||
                                  (p.kind === "gm-adjudicated" &&
                                    (isGmUi || Boolean(p.adjudicatedConfig?.allowPlayerTrigger)))),
                            )
                            .map((p) => (
                              <button
                                key={`${p.instanceId}:${p.powerId}`}
                                type="button"
                                disabled={busy || snapshot.encounter?.paused}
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

                    {/* Ações legais do motor */}
                    {nonMoveActions.length > 0 ? (
                      <div className="space-y-1.5">
                        {hasNonlethalOption && (
                          <div
                            role="group"
                            aria-label="Modo de dano do ataque"
                            className="grid grid-cols-2 gap-1 rounded-xl border border-[#3a2a1c] bg-[#16100c] p-1"
                          >
                            <button
                              type="button"
                              aria-pressed={effectiveDamageMode === "lethal"}
                              onClick={() => setAttackDamageMode("lethal")}
                              className={`rounded-lg py-1.5 text-[11px] font-semibold transition ${
                                effectiveDamageMode === "lethal"
                                  ? "bg-[#c45c26] text-white"
                                  : "text-[#b9a48a] hover:text-[#f3e6d0]"
                              }`}
                            >
                              Letal
                            </button>
                            <button
                              type="button"
                              aria-pressed={effectiveDamageMode === "nonlethal"}
                              onClick={() => setAttackDamageMode("nonlethal")}
                              className={`rounded-lg py-1.5 text-[11px] font-semibold transition ${
                                effectiveDamageMode === "nonlethal"
                                  ? "bg-sky-700 text-white"
                                  : "text-[#b9a48a] hover:text-[#f3e6d0]"
                              }`}
                            >
                              {(activeActor?.justiciarLevel ?? 0) >= 1
                                ? "Sob Custódia (não letal)"
                                : "Não letal (−4)"}
                            </button>
                          </div>
                        )}
                        <p className="text-[11px] text-[#b9a48a]">
                          Toque num quadrado verde/azul no tabuleiro para mover ou escolha uma ação:
                        </p>
                        <div className="grid grid-cols-1 gap-1.5">
                          {nonMoveActions.slice(0, 18).map((act, idx) => (
                            <button
                              key={`${act.type}-${act.targetId ?? ""}-${act.attackId ?? ""}-${act.damageMode ?? "lethal"}-${act.restraintKind ?? ""}-${idx}`}
                              type="button"
                              disabled={busy || presentation.presenting || snapshot.encounter?.paused}
                              onClick={() => void sendCommand({ type: "combat_action", action: act })}
                              className={`rounded-xl px-3 py-2.5 text-left text-xs font-medium transition ${
                                act.type === "end-turn"
                                  ? "border border-[#3a2a1c] bg-[#221812] text-[#b9a48a]"
                                  : act.damageMode === "nonlethal"
                                    ? "bg-sky-800 text-white hover:bg-sky-700"
                                    : act.type === "grapple-hog-tie" || act.type === "grapple-pin"
                                      ? "bg-teal-800 text-white hover:bg-teal-700"
                                      : "bg-[#c45c26] text-white hover:bg-[#d9692f]"
                              }`}
                            >
                              {actionLabel(act, snapshot.encounter!.combat)}
                            </button>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <p className="rounded-xl border border-[#3a2a1c] bg-[#16100c] p-3 text-xs text-[#8f7b65]">
                        {snapshot.encounter.paused
                          ? "Combate pausado."
                          : currentActorHidden
                            ? "Movimento nas sombras..."
                            : `Aguardando a ação de ${activeActor?.name ?? "outro participante"}.`}
                      </p>
                    )}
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
                    <button
                      type="button"
                      onClick={() => setShowMySheetModal(true)}
                      className="w-full rounded-xl border border-[#d4a054]/55 bg-[#221812] py-2 text-xs font-semibold text-[#f0c36a] hover:border-[#f0c36a]"
                    >
                      Minha Ficha & Equipamentos
                      {snapshot.ownedArtifacts && snapshot.ownedArtifacts.length > 0
                        ? ` (${snapshot.ownedArtifacts.length} artefato${snapshot.ownedArtifacts.length > 1 ? "s" : ""})`
                        : ""}
                    </button>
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
              <div className="space-y-2 text-xs">
                {snapshot.encounter ? (
                  snapshot.encounter.combat.initiative.map((entry, idx) => {
                    const c = presentation.displayCombat.combatants.find(
                      (item) => item.id === entry.id,
                    );
                    if (!c) return null;
                    const active = !currentActorHidden && idx === snapshot.encounter!.combat.turnIndex;
                    const playerVitality =
                      snapshot.viewerRole === "player"
                        ? snapshot.encounter!.enemyVitality[c.id]
                        : null;
                    const mode = isGmUi ? snapshot.encounter!.unitControl[c.id] : undefined;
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
                        className={`flex items-center justify-between gap-2 rounded-xl border p-2.5 ${
                          active
                            ? "border-[#f0c36a] bg-[#2c1f16]"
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
                            {c.conditions.length > 0 && ` · ${c.conditions.join(", ")}`}
                          </p>
                        </div>
                        {isGmUi && c.team === "party" && c.ownerId && unitLease && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleRevokeOrReclaimLease(unitLease.id, "revoke")}
                            className="shrink-0 rounded border border-red-700/60 bg-red-950/40 px-2 py-1 text-[10px] font-medium text-red-200 hover:bg-red-950/70"
                          >
                            Devolver
                          </button>
                        )}
                        {!isGmUi && c.ownerId === snapshot.you && unitLease && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleRevokeOrReclaimLease(unitLease.id, "reclaim")}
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
                    );
                  })
                ) : (
                  snapshot.members.map((m) => {
                    const pState = resolveMemberPresenceState(m);
                    return (
                      <div
                        key={m.userId}
                        className="rounded-xl border border-[#3a2a1c] bg-[#17110d] p-2.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-[#f3e6d0]">{m.alias}</span>
                          <div className="flex items-center gap-1.5">
                            {m.role === "gm" && (
                              <span className="text-[10px] text-[#d4a054]">Mestre</span>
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
                          <p className="text-[11px] text-[#b9a48a]">
                            {m.heroName} · Nv {m.heroLevel} · PV{" "}
                            <strong>
                              {m.vitals?.currentHp ?? "?"}/{m.vitals?.maxHpSnapshot ?? "?"}
                            </strong>
                            {(m.vitals?.nonlethalDamage ?? 0) > 0 && (
                              <span className="text-sky-300"> · Contusão {m.vitals?.nonlethalDamage}</span>
                            )}
                          </p>
                        )}
                      </div>
                    );
                  })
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

            {/* ABA LOG */}
            {sideTab === "log" && (
              <div className="space-y-3 text-xs">
                {snapshot.encounter && (
                  <div className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-2.5">
                    <CombatLogBody
                      combat={snapshot.encounter.combat}
                      builds={snapshot.scene.party}
                      listClassName="max-h-52 overflow-auto"
                    />
                  </div>
                )}
                <div className="space-y-1.5">
                  <p className="text-[11px] font-semibold text-[#d4a054]">Histórico da sessão</p>
                  {snapshot.events.slice(-40).reverse().map((ev) => (
                    <div
                      key={ev.id}
                      className={`rounded-lg border px-2.5 py-1.5 text-[11px] ${
                        ev.visibility === "gm-secret"
                          ? "border-purple-800/60 bg-purple-950/30 text-purple-200"
                          : "border-[#3a2a1c] bg-[#16100c] text-[#d6c3a9]"
                      }`}
                    >
                      {ev.visibility === "gm-secret" && (
                        <span className="mr-1 font-bold text-purple-300">[SECRETO]</span>
                      )}
                      {ev.summary}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </aside>
      </div>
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
            className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-3"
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
                  build={mySheetBuild}
                  editable={!snapshot.encounter}
                  featsEditable={false}
                  alignmentEditable={false}
                  tokenEditable={false}
                  campaignArtifacts={snapshot.ownedArtifacts}
                  campaignRevelations={snapshot.artifactRevelations}
                  perform={performCampaignHeroEquipment}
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
          isPendingAoo={leaseModalTarget.isPendingAoo}
          busy={busy}
          onConfirm={handleGrantPcLease}
          onClose={() => setLeaseModalTarget(null)}
        />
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
