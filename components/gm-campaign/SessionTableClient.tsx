"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArenaBoard3D, type ArenaBoardHandle } from "@/components/ArenaBoard3D";
import { CombatLogBody } from "@/components/arena/CombatLog";
import {
  disposeSceneAudio,
  panForBoardOrigin,
  playSceneCueSound,
  setAmbientLoopVolume,
  startAmbientLoop,
  stopAmbientLoop,
  unlockSceneAudio,
} from "@/lib/audio/scene-cues";
import { combatantFromBuild } from "@/lib/game/build-character";
import type {
  GmSessionCommand,
  GmSessionSnapshot,
  PlayerSessionSnapshot,
} from "@/lib/game/gm-campaign/types";
import { currentActor } from "@/lib/rules/combat/engine";
import type { CombatAction, CombatState, HighlightSquare, Position } from "@/lib/rules/types";
import {
  isCellWalkableInScene,
  type HeroSceneStance,
  type TableSceneState,
} from "@/lib/tabletop/scene";
import { GmSessionControlPanel } from "./GmSessionControlPanel";
import { GmApiClientError, gmFetch, newIdempotencyKey } from "./client-api";

type AnySnapshot = GmSessionSnapshot | PlayerSessionSnapshot;

const STANCE_LABELS: Record<HeroSceneStance, string> = {
  watch: "De guarda",
  awake: "Acordado",
  sleeping: "Dormindo",
};

function buildPreviewCombatFromScene(scene: AnySnapshot["scene"]): CombatState {
  const combatants = scene.party.map((hero) => {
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
  return {
    seed: 0,
    rngState: 0,
    round: 0,
    turnIndex: 0,
    initiative: [],
    combatants,
    map: scene.map,
    log: [],
    status: "active",
    actionLog: [],
    holds: [],
    nextHoldSeq: 1,
  };
}

function actionLabel(action: CombatAction, combat: CombatState): string {
  const target = action.targetId
    ? combat.combatants.find((c) => c.id === action.targetId)?.name
    : undefined;
  switch (action.type) {
    case "attack":
      return `Atacar ${target ?? ""}`;
    case "full-attack":
      return `Ataque total ${target ?? ""}`;
    case "charge":
      return `Investida em ${target ?? ""}`;
    case "cast":
      return `Magia ${action.spellId ?? ""}${target ? ` → ${target}` : ""}`;
    case "stand-up":
      return "Levantar-se";
    case "total-defense":
      return "Defesa total";
    case "withdraw":
      return "Retirada";
    case "rage":
      return "Fúria";
    case "lay-on-hands":
      return `Impor Mãos ${target ?? ""}`;
    case "stabilize":
      return `Estabilizar ${target ?? ""}`;
    case "climb":
      return "Escalar";
    case "grapple-start":
      return `Agarrar ${target ?? ""}`;
    case "grapple-escape":
      return "Soltar-se";
    case "grapple-damage":
      return "Dano no agarrar";
    case "grapple-release":
      return "Soltar alvo";
    case "end-turn":
      return "Encerrar turno";
    default:
      return action.type;
  }
}

export function SessionTableClient({
  campaignId,
  sessionId,
}: {
  campaignId: string;
  sessionId: string;
}) {
  const [snapshot, setSnapshot] = useState<AnySnapshot | null>(null);
  const [viewAsPlayer, setViewAsPlayer] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [mobilePanelOpen, setMobilePanelOpen] = useState(true);
  const [sideTab, setSideTab] = useState<"actions" | "party" | "gm" | "log">("actions");

  const [selectedHeroId, setSelectedHeroId] = useState<string | null>(null);
  const [pickingMoveTargetId, setPickingMoveTargetId] = useState<string | null>(null);
  const [pickingSoundOrigin, setPickingSoundOrigin] = useState(false);
  const [customSoundOrigin, setCustomSoundOrigin] = useState<Position>({ x: 7, y: 1 });
  const [audioUnlocked, setAudioUnlocked] = useState(false);
  const [perceptionReady, setPerceptionReady] = useState(false);
  const [freeDiceExpr, setFreeDiceExpr] = useState("1d20");

  const boardRef = useRef<ArenaBoardHandle | null>(null);
  const revisionRef = useRef(0);
  const activeLoopsRef = useRef<Set<string>>(new Set());
  const playedCueRef = useRef<Set<string>>(new Set());

  const loadSnapshot = useCallback(
    async (asPlayer = viewAsPlayer) => {
      try {
        const qs = asPlayer ? "?viewAs=player" : "";
        const data = await gmFetch<AnySnapshot>(
          `/api/mesa/${campaignId}/sessoes/${sessionId}/snapshot${qs}`,
        );
        revisionRef.current = data.revision;
        setSnapshot(data);
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Falha ao sincronizar a mesa.");
      } finally {
        setLoading(false);
      }
    },
    [campaignId, sessionId, viewAsPlayer],
  );

  useEffect(() => {
    let active = true;
    const qs = viewAsPlayer ? "?viewAs=player" : "";
    gmFetch<AnySnapshot>(`/api/mesa/${campaignId}/sessoes/${sessionId}/snapshot${qs}`)
      .then((data) => {
        if (!active) return;
        revisionRef.current = data.revision;
        setSnapshot(data);
        setError(null);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Falha ao sincronizar a mesa.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [campaignId, sessionId, viewAsPlayer]);

  // SSE adaptativo: recarrega snapshot sempre que a revisão no servidor avançar
  useEffect(() => {
    const source = new EventSource(
      `/api/mesa/${campaignId}/sessoes/${sessionId}/stream`,
    );
    source.onmessage = (ev) => {
      const nextRev = Number(ev.data);
      if (Number.isFinite(nextRev) && nextRev > revisionRef.current) {
        void loadSnapshot(viewAsPlayer);
      }
    };
    return () => {
      source.close();
    };
  }, [campaignId, sessionId, loadSnapshot, viewAsPlayer]);

  // Sincronização de áudio de ambiente e estímulos efêmeros (toca 1x por cueOccurrenceId)
  useEffect(() => {
    if (!snapshot || !audioUnlocked) return;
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
        await loadSnapshot(viewAsPlayer);
      } catch (err) {
        if (err instanceof GmApiClientError && err.status === 409) {
          setToast("Mesa atualizada por outro participante — sincronizado.");
          await loadSnapshot(viewAsPlayer);
        } else {
          setError(err instanceof Error ? err.message : "Comando recusado.");
        }
      } finally {
        setBusy(false);
      }
    },
    [campaignId, sessionId, snapshot, loadSnapshot, viewAsPlayer],
  );

  const isTrueGm = Boolean(
    snapshot && (snapshot.viewerRole === "gm" || snapshot.viewingAsPlayer),
  );
  const isGmUi = snapshot?.viewerRole === "gm";
  const myMember = snapshot?.members.find((m) => m.userId === snapshot.you);
  const myHeroId = myMember?.heroId ?? null;
  const effectiveSceneHeroId = isGmUi ? (selectedHeroId ?? snapshot?.scene.party[0]?.id ?? null) : myHeroId;

  const boardCombat = useMemo(() => {
    if (!snapshot) return null;
    if (snapshot.encounter) return snapshot.encounter.combat;
    return buildPreviewCombatFromScene(snapshot.scene);
  }, [snapshot]);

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
    if (snapshot.encounter && !snapshot.encounter.paused) {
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
    if (snapshot.encounter && !snapshot.encounter.paused) {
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

  if (loading || !snapshot || !boardCombat) {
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

  const activeActor =
    snapshot.encounter && snapshot.encounter.combat.initiative.length > 0
      ? currentActor(snapshot.encounter.combat)
      : null;
  const pendingAoo = snapshot.encounter?.combat.pendingAoo;
  const canResolvePendingAoo = Boolean(
    pendingAoo &&
      snapshot.encounter &&
      snapshot.encounter.legalActions.some((a) => a.type === "aoo" || a.type === "decline-aoo"),
  );
  const nonMoveActions = (snapshot.encounter?.legalActions ?? []).filter(
    (a) =>
      a.type !== "move" &&
      a.type !== "five-foot-step" &&
      a.type !== "face" &&
      a.type !== "aoo" &&
      a.type !== "decline-aoo",
  );
  const isActorNonPlayer = Boolean(
    activeActor && !(activeActor.team === "party" && activeActor.ownerId),
  );
  const currentUnitMode =
    isGmUi && snapshot.encounter && activeActor
      ? (snapshot.encounter.unitControl[activeActor.id] ?? "auto")
      : null;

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
                ? `Combate · Rodada ${snapshot.encounter.combat.round}${activeActor ? ` · Vez de ${activeActor.name}` : ""}`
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
            onClick={() => boardRef.current?.resetCamera()}
            className="rounded border border-[#3a2a1c] px-2 py-1 text-[11px] text-[#b9a48a]"
          >
            Câmera
          </button>
          {isTrueGm && (
            <>
              <button
                type="button"
                onClick={() => setViewAsPlayer((v) => !v)}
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
          <button
            type="button"
            onClick={() => setMobilePanelOpen((v) => !v)}
            className="rounded bg-[#3a2a1c] px-2.5 py-1 text-[11px] text-[#f3e6d0] lg:hidden"
          >
            {mobilePanelOpen ? "Ocultar painel" : "Painel"}
          </button>
        </div>
      </header>

      {/* Corpo principal: Tabuleiro 3D + Painel lateral (desktop) / Bottom sheet (mobile) */}
      <div className="relative flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* Tabuleiro 3D */}
        <div className="relative min-h-[42dvh] flex-1">
          <ArenaBoard3D
            ref={boardRef}
            combat={boardCombat}
            scenePreset={
              snapshot.encounter ? snapshot.encounter.scenePreset : snapshot.scene.scenePreset
            }
            sceneMode={snapshot.encounter ? "combat" : "exploration"}
            heroStances={snapshot.encounter ? undefined : heroStances}
            liveCue={snapshot.scene.liveCue}
            showEnemyHpNumbers={isGmUi}
            currentId={activeActor?.id}
            selectedId={effectiveSceneHeroId ?? undefined}
            highlights={combatHighlights}
            canDragCurrent={!snapshot.encounter && Boolean(effectiveSceneHeroId)}
            fx={[]}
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
          />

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
                onClick={() => {
                  setError(null);
                  setToast(null);
                }}
                className="text-[#8f7b65] hover:text-white"
              >
                ✕
              </button>
            </div>
          )}

          {/* Prompt de Ataque de Oportunidade */}
          {canResolvePendingAoo && pendingAoo && (
            <div className="absolute left-1/2 top-4 z-40 w-[min(360px,calc(100%-24px))] -translate-x-1/2 rounded-2xl border border-[#c45c26] bg-[#1a120e]/95 p-4 shadow-2xl">
              <p className="text-sm font-semibold text-[#f0c36a]">
                Ataque de Oportunidade disponível!
              </p>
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
                        Formação & Postura na Cena 3D
                      </p>
                      <p className="text-[11px] text-[#b9a48a]">
                        Toque em um quadrado destacado para mover seu token no mapa 3D.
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
                                setPerceptionReady(false);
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
                      <p className="text-[11px] text-[#8f7b65]">
                        Rodada {snapshot.encounter.combat.round} · Turno atual
                      </p>
                      <p className="text-sm font-semibold text-[#f0c36a]">
                        {activeActor?.name ?? "—"}
                      </p>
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

                    {/* Ações legais do motor */}
                    {nonMoveActions.length > 0 ? (
                      <div className="space-y-1.5">
                        <p className="text-[11px] text-[#b9a48a]">
                          Toque num quadrado verde/azul no tabuleiro para mover ou escolha uma ação:
                        </p>
                        <div className="grid grid-cols-1 gap-1.5">
                          {nonMoveActions.slice(0, 18).map((act, idx) => (
                            <button
                              key={`${act.type}-${act.targetId ?? ""}-${act.attackId ?? ""}-${idx}`}
                              type="button"
                              disabled={busy || snapshot.encounter?.paused}
                              onClick={() => void sendCommand({ type: "combat_action", action: act })}
                              className={`rounded-xl px-3 py-2.5 text-left text-xs font-medium transition ${
                                act.type === "end-turn"
                                  ? "border border-[#3a2a1c] bg-[#221812] text-[#b9a48a]"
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
                          : `Aguardando a ação de ${activeActor?.name ?? "outro participante"}.`}
                      </p>
                    )}
                  </>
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
                    const c = snapshot.encounter!.combat.combatants.find(
                      (item) => item.id === entry.id,
                    );
                    if (!c) return null;
                    const active = idx === snapshot.encounter!.combat.turnIndex;
                    const playerVitality =
                      snapshot.viewerRole === "player"
                        ? snapshot.encounter!.enemyVitality[c.id]
                        : null;
                    const mode = isGmUi ? snapshot.encounter!.unitControl[c.id] : undefined;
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
                          <p className="truncate font-semibold text-[#f3e6d0]">
                            <span className="mr-1.5 text-[#d4a054]">{entry.total}</span>
                            {c.name}
                          </p>
                          <p className="text-[11px] text-[#b9a48a]">
                            {c.team === "party" || isGmUi || snapshot.settings.showEnemyHpToPlayers
                              ? `${c.hp}/${c.maxHp} PV`
                              : (playerVitality?.label ?? "Ativo")}
                            {c.conditions.length > 0 && ` · ${c.conditions.join(", ")}`}
                          </p>
                        </div>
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
                  snapshot.members.map((m) => (
                    <div
                      key={m.userId}
                      className="rounded-xl border border-[#3a2a1c] bg-[#17110d] p-2.5"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-[#f3e6d0]">{m.alias}</span>
                        <span className="text-[10px] text-[#8f7b65]">
                          {m.role === "gm" ? "Mestre" : m.online ? "● Online" : "Offline"}
                        </span>
                      </div>
                      {m.heroName && (
                        <p className="text-[11px] text-[#b9a48a]">
                          {m.heroName} · Nv {m.heroLevel} · PV{" "}
                          <strong>
                            {m.vitals?.currentHp ?? "?"}/{m.vitals?.maxHpSnapshot ?? "?"}
                          </strong>
                        </p>
                      )}
                    </div>
                  ))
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
    </div>
  );
}
